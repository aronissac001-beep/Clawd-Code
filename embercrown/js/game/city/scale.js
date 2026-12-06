// Scale: the second rank axis (EMBERCROWN-CITY.md 6.4, H21; step C5.2). Owner M. Data (G): js/data/city/citytypes.js
// DATA.scale (Hold < 40 adults, Town 40-89, City 90-179, Great City 180+) and SCALE_OPENS.
//
// Scale is read, never stored as a rule: it is the scale row the city's adults reach now. Adults are counted across the
// city's districts (H21): the live hold's living adults plus what setDistrictAdults' hook reports for the other districts
// (C7 wires the abstract districts; until then a city is one hold and the hook adds 0). The city record (citytype.js
// s.colony.city) keeps the last scale seen (`scale`) for the Character tab and the "now a Town" letter; nothing in the
// sim branches on that copy.
//
// Determinism: pure counting, no draws. Scale never gates a structure (F27): it opens offices, eras and Moot chambers
// through scaleOpens(s, token), read by M (the Moot), K (eras) and H (envoys) once their steps wire it.

import { DATA, SCALE_OPENS } from '../../data/city/citytypes.js';
import { lifeStage } from '../people/family.js';

const ROWS = Object.freeze(DATA.scale.slice().sort((a, b) => a.minAdults - b.minAdults || a.order - b.order));
export const SCALE_IDS = Object.freeze(ROWS.map((r) => r.id));
export const scaleRows = () => ROWS;
export const scaleRow = (id) => ROWS.find((r) => r.id === id) || null;

const alive = (c) => !!c && !(c.hp && c.hp.dead) && !c.gone;
let districtAdults = null;
/** C7: a hook (s) -> adults living in the city's other districts (whole number). null: none (a city of one hold). */
export function setDistrictAdults(fn) { districtAdults = typeof fn === 'function' ? fn : null; }

/** Living adults of the live hold (life stage adult). */
export function holdAdults(s) {
  let n = 0;
  for (const c of (s && s.col) || []) if (alive(c) && lifeStage(c) === 'adult') n++;
  return n;
}
/** Adults across the city (6.4): the live hold plus the other districts (the C7 hook). */
export function cityAdults(s) {
  let n = holdAdults(s);
  if (districtAdults) { const k = districtAdults(s) | 0; if (k > 0) n += k; }
  return n;
}
/** The scale row reached by `adults` (the highest whose minAdults it meets). */
export function scaleForAdults(adults) {
  let row = ROWS[0];
  for (const r of ROWS) if (adults >= r.minAdults) row = r;
  return row;
}
/** The city's scale row now. */
export const scaleOf = (s) => scaleForAdults(cityAdults(s));
/** The scale index (0 Hold .. 3 Great City). */
export const scaleIdx = (s) => ROWS.indexOf(scaleOf(s));
/** { row, adults, next, need }: the next scale row and the adults still needed (next null at Great City). */
export function nextScale(s) {
  const adults = cityAdults(s), row = scaleForAdults(adults), k = ROWS.indexOf(row), next = ROWS[k + 1] || null;
  return { row, adults, next, need: next ? next.minAdults - adults : 0 };
}
/** True when the city's scale (or a lower one) opens `token` (SCALE_OPENS): opens accumulate up the ladder. */
export function scaleOpens(s, token) {
  if (!SCALE_OPENS.includes(token)) return false;
  const k = scaleIdx(s);
  for (let j = 0; j <= k; j++) if ((ROWS[j].opens || []).includes(token)) return true;
  return false;
}
/** Districts the city may hold at its scale (6.4). */
export const districtsAllowed = (s) => scaleOf(s).districts | 0 || 1;
/** Gearwork cost change in percent at the city's scale (Great City: -20; else 0). */
export const gearworkCostPct = (s) => scaleOf(s).gearworkCostPct | 0;
