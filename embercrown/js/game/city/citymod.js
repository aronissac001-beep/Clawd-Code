// What a city type gives (EMBERCROWN-CITY.md 6.2): the one reader of the citytype rows' mods, kept light (data only) so
// any rule can ask without an import cycle (citytype.js scores the types and imports the rooms, the laws and the realm).
// Every reader is neutral in a hold without a type, so a young hold plays and hashes as before.
import { DATA } from '../../data/city/citytypes.js';

const ROW = new Map((DATA.citytype || []).map((r) => [r.id, r]));
const modOf = (id, key) => { const r = id ? ROW.get(id) : null; return ((r && r.mods && r.mods[key]) | 0); };
/** A bonus (CITY_MOD_KEYS): the primary type's value plus half the secondary's; 0 with no record or type. */
export function cityMod(s, key) {
  const r = s && s.colony && s.colony.city;
  return r && r.v && r.type ? modOf(r.type, key) + Math.trunc(modOf(r.second, key) / 2) : 0;
}
// The laws in force (5.7), read the same light way: laws.js sums the effects of the options in force at each dawn (book.fx).
const bookRec = (s) => { const p = s && s.colony && s.colony.polity; return (p && p.book) || null; };
/** One summed effect of the laws in force (LAW_EFFECTS key); 0 with no book. Changes only at a dawn. */
export const lawEffect = (s, key) => { const b = bookRec(s); return b && b.fx ? b.fx[key] | 0 : 0; };
/** Is this option of a law in force? (false with no book) */
export const lawIs = (s, lawId, opt) => { const b = bookRec(s); return !!b && !!b.cur && b.cur[lawId] === opt; };
/** n changed by a law's Pct effect (integer; n itself with no such law). */
export const lawScale = (s, key, n) => { const p = lawEffect(s, key); return p ? Math.max(0, Math.floor((n * (100 + p)) / 100)) : n; };
/** Is the colonist tied to a guild that is awake? */
export function inGuild(s, colId) {
  const p = s && s.colony && s.colony.polity, e = p && (p.ties || []).find((x) => x[0] === colId);
  if (!e) return false;
  for (let k = 1; k < e.length; k += 2) if ((p.circles || []).some((c) => c.id === e[k] && c.fam === 'guild' && c.low < 0)) return true;
  return false;
}
/** A Pct mod as a factor: 1 + cityMod / 100 (1 with no type). */
export const cityMul = (s, key) => 1 + cityMod(s, key) / 100;
/** n changed by a Pct mod (integer; n itself with no type). */
export const cityScale = (s, key, n) => { const p = cityMod(s, key); return p ? Math.max(0, Math.floor((n * (100 + p)) / 100)) : n; };
