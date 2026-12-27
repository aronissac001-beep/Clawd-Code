// The screen's age (owner K; the look of the ages): sets the hold's age on the page (<html data-era="1..5">), so that
// every colour token of css/style.css follows, and hands the age's frames (js/engine/art/ui.js eraVars) to the CSS as
// custom properties. All of it happens once per age, or once per screen density; nothing here runs per frame. The two
// instruments of the top row live here too: the day's dial (drawn again when the half hour changes) and the food gauge
// (when its step or its age changes).
//   showEra(age)        set the age (1..5) and paint its pieces
//   readEra(s)          the hold's age, or the one forced with ?era=1..5 or window.__ecEra
//   syncEra(s)          { era, up }: read it and show it; `up` is the new age when it rose since the last look at this hold
//   eraLine() agesArt()   the Hold panel's line on the age, and the Guide's five plates, each in its own age's frame
//   showTitleEra(card)  the title stands in the age of the hold last played (its save card, js/game/save/slots.js cardOf)
//   dayDial() foodGauge()   { node, set(...) }: small canvases, 34 x 34 and at most 28 x 28 pt
import { h } from './kit.js';
import { t } from './strings.js';
import { eraOf } from '../game/colony/era.js';
import { eraVars, drawDial, drawGauge, gaugeSize } from '../engine/art/ui.js';

export const TITLE_ERA = 3;
const forced = () => {
  if (typeof window === 'undefined') return 0;
  let v = window.__ecEra;
  if (v === undefined) { try { v = new URLSearchParams(window.location.search).get('era'); } catch (_) { v = null; } }
  v = Math.round(+v);
  return v >= 1 && v <= 5 ? v : 0;
};
/** The hold's age, 1..5, or the forced one (pictures and tests). */
export function readEra(s) { return forced() || (s ? eraOf(s) : TITLE_ERA); }

let shown = 0, watch = null;
export const eraNow = () => shown || TITLE_ERA;
/** Put an age on the page. Painting is once per age and screen density; showing the same age again costs nothing. */
export function showEra(age) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement, dpr = window.devicePixelRatio || 1, key = `${age}@${dpr}`;
  if (root.dataset.eraAt === key) return;
  root.dataset.era = String(age);
  shown = age;
  try { const v = eraVars(age, { k: 2, dpr }); for (const n in v) root.style.setProperty(n, v[n]); } catch (_) { /* no canvas: the plain borders stay */ }
  root.dataset.eraAt = key;
  if (window.matchMedia && (!watch || watch.dpr !== dpr)) {
    if (watch) watch.mq.removeEventListener?.('change', watch.fn);
    const mq = window.matchMedia(`(resolution: ${dpr}dppx)`), fn = () => showEra(shown);
    mq.addEventListener?.('change', fn, { once: true });
    watch = { mq, fn, dpr };
  }
}

let last = { s: null, tick: -1, era: 0, f: -1 };
/** The title's age: the hold last played, by its save card (cards saved before v0.12.0 name none), else the age of the crown. */
export function showTitleEra(card) {
  const age = forced() || (card && card.era >= 1 && card.era <= 5 ? card.era : TITLE_ERA);
  last = { s: null, tick: -1, era: 0, f: -1 };
  showEra(age);
  return age;
}
/** Read the hold's age and show it. A hold just opened never counts as a new age. */
export function syncEra(s) {
  const f = forced();
  // what a hold knows changes a few times a year: look again only when its set of technologies did
  const known = s && s.colony && s.colony.techs ? s.colony.techs.reduce((n, w) => (Math.imul(n, 31) + w) | 0, 7) : 0;
  if (last.s === s && last.known === known && last.f === f) return { era: last.era, up: 0 };
  const era = readEra(s), up = last.s === s && !f && !last.f && era > last.era ? era : 0;
  last = { s, known, era, f };
  showEra(era);
  return { era, up };
}

const ageNames = () => [t('era.timber'), t('era.forge'), t('era.crown'), t('era.steam'), t('era.electric')];
const ageHows = () => [t('era.how1'), t('era.how2'), t('era.how3'), t('era.how4'), t('era.how5')];
/** The hold panel's line: the age on the screen and what brings the next. */
export function eraLine() {
  const n = eraNow(), names = ageNames();
  return n >= names.length ? t('era.last') : t('era.line', { age: names[n - 1], next: names[n], how: ageHows()[n] });
}
/** Five plates, one an age, each in the wall and frame of its own age, with what brings it. */
export function agesArt() {
  const hows = ageHows(), box = h('div.ec-ages', { role: 'list' });
  ageNames().forEach((name, i) => {
    const row = h('div.ec-age', { role: 'listitem' }, h('b', { text: name }), h('span', { text: hows[i][0].toUpperCase() + hows[i].slice(1) }));
    try { const v = eraVars(i + 1, { k: 2, dpr: window.devicePixelRatio || 1 }); for (const n in v) if (/^--px-e-(wall|panel)(-|$)/.test(n)) row.style.setProperty(n, v[n]); } catch (_) { /* no canvas: the names alone */ }
    box.append(row);
  });
  return box;
}

const density = () => Math.max(1, Math.round(window.devicePixelRatio || 1));
function instrument(cls, w, hh, draw) {
  const cv = h('canvas.' + cls, { 'aria-hidden': 'true' });
  let key = '';
  return { node: cv, set(...a) {
    const age = eraNow(), d = density(), k = `${age}|${d}|${a.join('|')}`;
    if (k === key) return;
    key = k;
    const [W, H] = typeof w === 'function' ? w(age) : [w, hh];
    if (cv.width !== W * 2 * d || cv.height !== H * 2 * d) { cv.width = W * 2 * d; cv.height = H * 2 * d; cv.style.width = W * 2 + 'px'; cv.style.height = H * 2 + 'px'; }
    const g = cv.getContext('2d');
    if (g) draw(g, age, 2 * d, ...a);
  } };
}
/** The day's dial: set(hour) with the hour in halves (0..23.5). */
export const dayDial = () => instrument('ec-dial', 17, 17, (g, age, u, hour) => drawDial(g, age, hour, u));
/** The food gauge: set(level 0..5). */
export const foodGauge = () => instrument('ec-gauge', gaugeSize, 0, (g, age, u, level) => drawGauge(g, age, level, u));
/** Days of food as a step of the gauge: under 1 day 1, under 3 days 2, under 7 days 3, under 12 days 4, then 5. */
export function foodStep(days) { return !(days > 0) ? 0 : days < 1 ? 1 : days < 3 ? 2 : days < 7 ? 3 : days < 12 ? 4 : 5; }
