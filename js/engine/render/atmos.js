// The atmosphere director (owner C; W5.3, EMBERCROWN-WORLD.md 6.4 and the 6.5 colour grade). Cosmetic only:
// it reads saved state and render time and never writes state (G15).
//
// Sky math (pure, also used by light.js):
//   ambientOf(tick)        the open-sky level 0-3 (NIGHT_AMB at night, 3 by day), eased through dawn and dusk
//   dawnOf(season), nightOf(season)   the hours the dawn ramp starts and the dusk ramp ends (season shifts the keys)
//   alphaOf(level)         darkness alpha of a light level (DARK_ALPHA, interpolated)
//   gradeKeyOf(tick)       the keyframe of the hour: GK.NIGHT, PREDAWN, DAWN, MORNING, NOON, GOLDEN, DUSK
//   cloudOf(s)             the sky cover 0-255 of the saved weather record (v2 `cloud`, else from the v1 kind)
//   gradeOf(s)             the look (palette.js GRADE_LOOKS index) of the hour and the cloud: the light texture's
//                          rebuild key. A clear day has 6 look changes, and a cloud spell's start and end add at
//                          most 2 (W5.3 oracle: <= 8 light-texture rebuilds per game day).
//
// The director (AtmosDirector; ATMOS is the renderer's one instance): once per frame
//   ATMOS.update(s, time, rel, zoom, settings)   time = render seconds, rel = view level - surface level (0 at D = 1)
// fills the preallocated ATMOS.out:
//   grade, gradeKey, gradeA   the look index, the keyframe index and the open-sky darkness alpha 0-255
//   wind, windX, windY, windDir   wind speed 0-1 (eased toward the sim wind), the unit-scaled vector it blows
//                             toward (screen axes: +y is south), the compass sector it blows from (0 N, clockwise)
//   gust                      0.6 + 0.4 sin(t 0.7 + sin(t 0.23)) (1 under Reduce motion)
//   rain, snowFall, cloud, fog, wet, snowCover   0-1, eased with the fixed time constant TAU (real seconds), so a
//                             front rolls in over real minutes; snapped on the first frame and after a jump
//   night, dawnDusk           0-1 from the clock (1 = deep night; 1 at the middle of a dawn or dusk ramp)
//   surface, rel, strategic, reduce, battery   the view band and the settings the effect layers read (6.7)
// The weather record is v2 (`cloud`, `fog`, `wet`, `snow`, `wind` u8 scalars; W5.1) or v1 ({ kind, since, until }):
// a v1 record stands in through the KIND table, so the effect layers run before W5.1 lands.
// Cost: a few dozen float operations, no allocation (checked by tools/render-check-atmos-grade.mjs).

import { hourOf, minuteOf, seasonOf, TICKS_PER_HOUR, TICKS_PER_DAY, TICKS_PER_MIN, DAYS_PER_SEASON } from '../../game/core/time.js';
import { GRADE_LOOKS } from '../art/palette.js';

/** Darkness alpha at light level 0, 1, 2, 3 (S2: readable 1-tile tunnels at level 1; light.js). */
export const DARK_ALPHA = [200, 160, 100, 0];
export const NIGHT_AMB = 0.85;
/** Darkness alpha of a light level 0-3. */
export function alphaOf(lv) {
  if (lv >= 3) return 0;
  if (lv <= 0) return DARK_ALPHA[0];
  const k = lv | 0, f = lv - k;
  return Math.round(DARK_ALPHA[k] + (DARK_ALPHA[k + 1] - DARK_ALPHA[k]) * f);
}

// ---- the day: season shifts the keys (Highsun long days, Deepcold short ones) ----------------------------
const DAWN0 = [5, 4.5, 5, 6], NIGHT0 = [21, 21.5, 21, 20];
export const dawnOf = (season) => DAWN0[season & 3];
export const nightOf = (season) => NIGHT0[season & 3];
const hoursOf = (tick) => hourOf(tick) + minuteOf(tick) / 60;
/** Daylight 0 (night) to 1 (day), before easing: the 2-hour dawn and dusk ramps. */
function dayU(tick) {
  const h = hoursOf(tick), se = seasonOf(tick), d0 = DAWN0[se], n0 = NIGHT0[se];
  if (h >= n0 || h < d0) return 0;
  if (h < d0 + 2) return (h - d0) / 2;
  if (h >= n0 - 2) return (n0 - h) / 2;
  return 1;
}
/** Ambient level 0-3 of open sky at this tick: 3 by day, NIGHT_AMB at night, eased through dawn and dusk. */
export function ambientOf(tick) {
  let u = dayU(tick);
  u = u * u * (3 - 2 * u);
  return NIGHT_AMB + (3 - NIGHT_AMB) * u;
}

// ---- the colour grade (6.5): keyframes of the hour, looks of the keyframe and the cloud ------------------
/** Grade keyframes. */
export const GK = Object.freeze({ NIGHT: 0, PREDAWN: 1, DAWN: 2, MORNING: 3, NOON: 4, GOLDEN: 5, DUSK: 6 });
export const GRADE_KEYS = Object.freeze(['night', 'predawn', 'dawn', 'morning', 'noon', 'golden', 'dusk']);
// integer day and season (time.js dayOf and seasonOf return Math.floor doubles, boxed when not inlined)
const dayI = (tick) => (tick / TICKS_PER_DAY) | 0;
const seasonI = (tick) => (((tick / TICKS_PER_DAY) | 0) / DAYS_PER_SEASON | 0) & 3;
const DAWN0M = [300, 270, 300, 360], NIGHT0M = [1260, 1290, 1260, 1200]; // the same hours in minutes (integers)
/** The keyframe at this tick (minutes from the season's dawn and dusk; integer math, no allocation). */
export function gradeKeyOf(tick) {
  const m = ((tick % TICKS_PER_DAY) / TICKS_PER_MIN) | 0, se = seasonI(tick), d0 = DAWN0M[se], n0 = NIGHT0M[se];
  if (m >= n0 || m < d0) return GK.NIGHT;
  if (m < d0 + 45) return GK.PREDAWN;
  if (m < d0 + 90) return GK.DAWN;
  if (m < 660) return GK.MORNING;
  if (m < n0 - 180) return GK.NOON;
  if (m < n0 - 75) return GK.GOLDEN;
  return GK.DUSK;
}
const LOOK = Object.freeze(Object.fromEntries(GRADE_LOOKS.map((l, i) => [l.id, i])));
// look by keyframe: clear sky, and overcast (cloud >= OVERCAST: slate by day, gloom in the twilights). One
// threshold, so a cloud spell adds at most 2 look changes to a day.
const LOOK_CLEAR = Object.freeze([LOOK.night, LOOK.predawn, LOOK.dawn, LOOK.day, LOOK.day, LOOK.golden, LOOK.dusk]);
const LOOK_OVER = Object.freeze([LOOK.night, LOOK.night, LOOK.gloom, LOOK.overcast, LOOK.overcast, LOOK.overcast, LOOK.gloom]);
export const OVERCAST = 160;

/**
 * Cosmetic stand-ins by weather kind (v1 kinds, and the v2 front kinds of 6.2): sky cover 0-255, rain and
 * snowfall 0-1, fog 0-1 and wind speed 0-1 for a v1 record; a v2 record's own scalars win for cloud, fog,
 * wet, snow and wind. Unknown kinds read as clear.
 */
export const KIND = Object.freeze({
  clear: Object.freeze({ cloud: 0, rain: 0, snow: 0, fog: 0, wind: 0.2 }),
  rain: Object.freeze({ cloud: 200, rain: 0.6, snow: 0, fog: 0, wind: 0.45 }),
  snow: Object.freeze({ cloud: 190, rain: 0, snow: 0.6, fog: 0, wind: 0.5 }),
  coldsnap: Object.freeze({ cloud: 70, rain: 0, snow: 0, fog: 0, wind: 0.35 }),
  drought: Object.freeze({ cloud: 0, rain: 0, snow: 0, fog: 0, wind: 0.25 }),
  storm: Object.freeze({ cloud: 240, rain: 1, snow: 0, fog: 0, wind: 0.85 }),
  blizzard: Object.freeze({ cloud: 235, rain: 0, snow: 1, fog: 0, wind: 0.9 }),
  fog: Object.freeze({ cloud: 120, rain: 0, snow: 0, fog: 0.8, wind: 0.05 }),
  heatwave: Object.freeze({ cloud: 0, rain: 0, snow: 0, fog: 0, wind: 0.1 }),
  ashfall: Object.freeze({ cloud: 200, rain: 0, snow: 0, fog: 0.15, wind: 0.25 }),
});
const wxOf = (s) => (s && s.colony && s.colony.world && s.colony.world.weather) || null;
/** The weather kind in force (as weather.js weatherKind: a spell that has run out is clear). */
export function kindOf(s, tick = s.tick) {
  const w = wxOf(s);
  if (!w || !w.kind || w.kind === 'clear') return 'clear';
  return typeof w.until === 'number' && tick >= w.until ? 'clear' : w.kind;
}
const kindRow = (k) => KIND[k] || KIND.clear;
/** Sky cover 0-255 of the saved weather record. */
export function cloudOf(s) {
  const w = wxOf(s);
  if (w && w.v >= 2 && typeof w.cloud === 'number') return w.cloud | 0;
  return kindRow(kindOf(s)).cloud;
}
/** The grade look (palette.js GRADE_LOOKS index) at s.tick: the light texture's rebuild key. */
export function gradeOf(s, tick = s.tick) {
  const c = cloudOf(s), k = gradeKeyOf(tick);
  return (c >= OVERCAST ? LOOK_OVER : LOOK_CLEAR)[k];
}
/** Open-sky darkness alpha of a look. */
export const lookAlpha = (look) => { const L = GRADE_LOOKS[look]; const a = alphaOf(L.amb); return a > L.floor ? a : L.floor; };

// ---- the director (6.4) ------------------------------------------------------------------------------------
/** Easing time constant (real seconds): about 95 % of a change in 3 TAU, so a front rolls in over a minute or more. */
export const TAU = 24;
const SNAP = 5; // a frame gap over this many seconds (load, resume) snaps to the target
// wind vector a sector blows TOWARD, for the sector it blows FROM (0 N, 1 NE ... clockwise; screen +y is south)
const R2 = Math.SQRT1_2;
const TOX = Object.freeze([0, -R2, -1, -R2, 0, R2, 1, R2]), TOY = Object.freeze([1, R2, 0, -R2, -1, -R2, 0, R2]);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const H = TICKS_PER_HOUR;

export class AtmosDirector {
  constructor() {
    this.out = {
      grade: 0, gradeKey: 0, gradeA: 0,
      wind: 0, windX: 0, windY: 0, windDir: 0, gust: 1,
      rain: 0, snowFall: 0, cloud: 0, fog: 0, wet: 0, snowCover: 0,
      night: 0, dawnDusk: 0,
      surface: 1, rel: 0, strategic: 0, reduce: 0, battery: 0,
    };
    // targets (scratch, reused every frame)
    this.tg = { wind: 0, windX: 0, windY: 0, rain: 0, snowFall: 0, cloud: 0, fog: 0, wet: 0, snowCover: 0 };
    this.t = -1; this.s = null; this.frames = 0;
  }
  /** Snap on the next frame (a new state, a level switch). */
  reset() { this.t = -1; }

  /** The targets from the saved weather record (no allocation). */
  targets(s) {
    const T = this.tg, w = wxOf(s), tick = s.tick | 0, k = kindOf(s), row = kindRow(k);
    const v2 = !!(w && w.v >= 2);
    T.rain = row.rain; T.snowFall = row.snow;
    T.cloud = (v2 && typeof w.cloud === 'number' ? w.cloud : row.cloud) / 255;
    T.fog = v2 && typeof w.fog === 'number' ? w.fog / 255 : row.fog;
    let speed, dir;
    if (v2 && w.wind && w.wind.length >= 2) { dir = w.wind[0] & 7; speed = (w.wind[1] | 0) / 255; }
    else { dir = (dayI(tick) * 5 + 3) & 7; speed = row.wind; }
    this.out.windDir = dir;
    T.wind = speed; T.windX = TOX[dir] * speed; T.windY = TOY[dir] * speed;
    if (v2 && typeof w.wet === 'number') T.wet = w.wet / 255;
    else if (w && (w.kind === 'rain' || w.kind === 'storm') && typeof w.since === 'number') {
      // v1: wet while it rains, drying over 6 hours after the spell
      const end = typeof w.until === 'number' ? w.until : tick;
      T.wet = tick < end ? clamp01((tick - w.since) / H) : clamp01(1 - (tick - end) / (6 * H));
    } else T.wet = 0;
    if (v2 && typeof w.snow === 'number') T.snowCover = w.snow / 255;
    else if (w && (w.kind === 'snow' || w.kind === 'blizzard') && typeof w.since === 'number') {
      // v1: cover builds over 4 hours of snowfall, then melts over 2 days in Deepcold, 12 hours otherwise
      const end = typeof w.until === 'number' ? w.until : tick, t1 = tick < end ? tick : end;
      const built = clamp01((t1 - w.since) / (4 * H)), melt = (seasonOf(tick) === 3 ? 48 : 12) * H;
      T.snowCover = tick < end ? built : built * clamp01(1 - (tick - end) / melt);
    } else T.snowCover = 0;
    return T;
  }

  /**
   * Once per frame. time: render seconds (monotonic); rel: view level - surface level; zoom: camera zoom;
   * settings: { reduceMotion, batterySaver }. Returns this.out (the same object every call).
   */
  update(s, time, rel = 0, zoom = 1, settings = null) {
    const O = this.out;
    if (!s) return O;
    if (time === this.t && s === this.s) return O; // already run this frame
    const dt = this.t < 0 || s !== this.s ? -1 : time - this.t;
    this.t = time; this.s = s; this.frames++;
    const tick = s.tick | 0;
    O.gradeKey = gradeKeyOf(tick);
    O.grade = gradeOf(s, tick);
    O.gradeA = lookAlpha(O.grade);
    // daylight u (as dayU, inline in integer minutes: no boxed doubles cross a call) and night = 1 - smoothstep(u)
    const m = ((tick % TICKS_PER_DAY) / TICKS_PER_MIN) | 0, se = seasonI(tick), d0 = DAWN0M[se], n0 = NIGHT0M[se];
    const u = m >= n0 || m < d0 ? 0 : m < d0 + 120 ? (m - d0) / 120 : m >= n0 - 120 ? (n0 - m) / 120 : 1;
    O.night = 1 - u * u * (3 - 2 * u);
    O.dawnDusk = u > 0 && u < 1 ? 4 * u * (1 - u) : 0;
    O.rel = rel | 0; O.surface = rel >= 0 ? 1 : 0;
    O.strategic = zoom < 0.5 ? 1 : 0;
    O.reduce = settings && settings.reduceMotion ? 1 : 0;
    O.battery = settings && settings.batterySaver ? 1 : 0;
    const T = this.targets(s);
    const k = dt < 0 || dt > SNAP ? 1 : 1 - Math.exp(-dt / TAU);
    O.wind += (T.wind - O.wind) * k; O.windX += (T.windX - O.windX) * k; O.windY += (T.windY - O.windY) * k;
    O.rain += (T.rain - O.rain) * k; O.snowFall += (T.snowFall - O.snowFall) * k;
    O.cloud += (T.cloud - O.cloud) * k; O.fog += (T.fog - O.fog) * k;
    O.wet += (T.wet - O.wet) * k; O.snowCover += (T.snowCover - O.snowCover) * k;
    O.gust = O.reduce ? 1 : 0.6 + 0.4 * Math.sin(time * 0.7 + Math.sin(time * 0.23));
    return O;
  }
}
/** The renderer's director (render/index.js calls ATMOS.update once per frame; effect layers read ATMOS.out). */
export const ATMOS = new AtmosDirector();
