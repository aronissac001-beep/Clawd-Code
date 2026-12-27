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
/** A Pct mod as a factor: 1 + cityMod / 100 (1 with no type). */
export const cityMul = (s, key) => 1 + cityMod(s, key) / 100;
/** n changed by a Pct mod (integer; n itself with no type). */
export const cityScale = (s, key, n) => { const p = cityMod(s, key); return p ? Math.max(0, Math.floor((n * (100 + p)) / 100)) : n; };
