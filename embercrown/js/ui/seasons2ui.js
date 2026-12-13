// v0.9 SEA: the world map's season and weather layer (behind SEASONS2; js/game/world/seasons2.js). UI only: it reads
// the hold and the realm and never writes state.
//
//   worldWeather(s, realm)   { season, name, text, snow: Uint8Array(n * n) (1 where rain falls as snow this season),
//                            storms: [{ rx, ry }] } or null while SEASONS2 is off. The snow line is each region's season
//                            point (weather.js seasonPoint) against the snow limit; storms are the hold's own front when
//                            a storm, blizzard, rain or snow is in force, plus up to 3 wet regions picked by a hash of the
//                            realm seed and the day (a picture of the season's weather, not a forecast)
//   drawWeather(g, w, view, d, n)   paints it on the world map canvas (worldmap.js calls it after the marks): a pale
//                            wash on snowy regions, a bone line where the snow ends, a small cloud glyph per storm.
//                            Static pixels (nothing moves), so Reduce motion and Battery saver need nothing more.
// t-keys: sea2.*
import { t } from './strings.js';
import { PAL } from '../engine/art/palette.js';
import { seasonOf, dayOf } from '../game/core/time.js';
import { seasons2On, seasonPoint, snowsAt, weatherKind, packOf } from '../game/world/weather.js';
import { hash3 } from '../game/world/worldrec.js';

const STORMY = new Set(['storm', 'blizzard', 'rain', 'snow']);
const CLOUD = ['..ccc...', '.cwwwcc.', 'cwwwwwwc', 'cwwwwwwc', '.cccccc.', '..r.r.r.', '.r.r.r..'];

/** The world map weather of the hold now, or null while SEASONS2 is off (or with no realm fields). */
export function worldWeather(s, realm) {
  if (!seasons2On() || !s || !realm || !realm.fields || !realm.fields.temp) return null;
  const n = realm.n | 0, f = realm.fields, se = seasonOf(s.tick), snow = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) if (snowsAt(seasonPoint(f.temp[i], f.amp ? f.amp[i] : 0, se))) snow[i] = 1;
  const storms = [];
  const home = s.realm ? { rx: s.realm.rx | 0, ry: s.realm.ry | 0 } : null;
  let k = 'clear';
  try { k = weatherKind(s); } catch (_) { k = 'clear'; }
  if (home && STORMY.has(k)) storms.push(home);
  const day = dayOf(s.tick), seed = typeof realm.seed === 'number' ? realm.seed >>> 0 : (String(realm.seed || 'realm').length * 2654435761) >>> 0;
  for (let j = 0; j < 12 && storms.length < 4; j++) {
    const i = hash3(seed, day, 0x5ea0 + j) % (n * n);
    if (f.rain && f.rain[i] >= 120 && !storms.some((q) => q.ry * n + q.rx === i)) storms.push({ rx: i % n, ry: (i / n) | 0 });
  }
  const pk = packOf(s);
  const name = t('sea2.season.' + se);
  return { season: se, name, text: t('sea2.map.badge', { season: name, snow: pk >= 24 ? t('sea2.map.snowy') : '' }).trim(), snow, storms };
}

/** Paint the weather layer (device px; view: the world map camera; d: the device pixel ratio; n: regions a side). */
export function drawWeather(g, w, view, d, n) {
  if (!w) return;
  const S = view.scale * d, u = Math.max(1, Math.round(d)), W = g.canvas.width, H = g.canvas.height;
  const rx0 = Math.max(0, Math.floor(-view.ox / view.scale)), ry0 = Math.max(0, Math.floor(-view.oy / view.scale));
  const rx1 = Math.min(n - 1, Math.ceil((W / d - view.ox) / view.scale)), ry1 = Math.min(n - 1, Math.ceil((H / d - view.oy) / view.scale));
  const X = (rx) => Math.round((view.ox + rx * view.scale) * d), Y = (ry) => Math.round((view.oy + ry * view.scale) * d);
  g.save();
  g.globalAlpha = 0.32; g.fillStyle = PAL.mist;
  for (let ry = ry0; ry <= ry1; ry++) for (let rx = rx0; rx <= rx1; rx++) if (w.snow[ry * n + rx]) g.fillRect(X(rx), Y(ry), X(rx + 1) - X(rx), Y(ry + 1) - Y(ry));
  // the snow line: a bone edge on a snowy region's side that meets bare ground
  g.globalAlpha = 0.9; g.fillStyle = PAL.bone;
  for (let ry = ry0; ry <= ry1; ry++) for (let rx = rx0; rx <= rx1; rx++) {
    if (!w.snow[ry * n + rx]) continue;
    const x = X(rx), y = Y(ry), x2 = X(rx + 1), y2 = Y(ry + 1);
    if (ry > 0 && !w.snow[(ry - 1) * n + rx]) g.fillRect(x, y, x2 - x, u);
    if (ry < n - 1 && !w.snow[(ry + 1) * n + rx]) g.fillRect(x, y2 - u, x2 - x, u);
    if (rx > 0 && !w.snow[ry * n + rx - 1]) g.fillRect(x, y, u, y2 - y);
    if (rx < n - 1 && !w.snow[ry * n + rx + 1]) g.fillRect(x2 - u, y, u, y2 - y);
  }
  g.globalAlpha = 1;
  const p = Math.max(u, Math.min(3 * u, Math.round(S / 10)));
  for (const q of w.storms) {
    const cx = Math.round((view.ox + (q.rx + 0.5) * view.scale) * d), cy = Math.round((view.oy + (q.ry + 0.5) * view.scale) * d);
    if (cx < -40 || cy < -40 || cx > W + 40 || cy > H + 40) continue;
    const gw = CLOUD[0].length, gh = CLOUD.length, x0 = cx - ((gw * p) >> 1), y0 = cy - ((gh * p) >> 1);
    g.fillStyle = PAL.ink;
    for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) if (CLOUD[r][c] !== '.') g.fillRect(x0 + c * p - u, y0 + r * p - u, p + 2 * u, p + 2 * u);
    for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) {
      const ch = CLOUD[r][c];
      if (ch === '.') continue;
      g.fillStyle = ch === 'w' ? PAL.mist : ch === 'r' ? PAL.slate3 : PAL.slate2;
      g.fillRect(x0 + c * p, y0 + r * p, p, p);
    }
  }
  g.restore();
}
