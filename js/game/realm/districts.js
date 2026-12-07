// Districts on the world map (EMBERCROWN-CITY.md 4.1, 4.8, 4.10; step C7.5). Owner L.
//
// Which regions a city may found its next district on, and which of them can hold a stronghold:
//   ADJ4                                   the four sides (a city is 4-adjacent and contiguous, 4.1)
//   cityRegions(rec, sRealm)               [{ rx, ry, id }] the city's districts (a single hold: its own region, id 1)
//   livingSiteAt(realm, sRealm, rx, ry)    the living NPC site at a region (the hold's realm deltas applied), or null
//   strongholdKind(realm, rx, ry)          'pass' | 'ford' | 'bridge' | 'crossing' | null (4.8: what a stronghold holds)
//   districtRefusal(realm, sRealm, regions, rx, ry, { role, max }) -> null | { why, text }   (why: a short key)
//   foundableRegions(realm, sRealm, regions, { role, max }) -> [{ rx, ry, stronghold, kind, ruin }]   (index order)
//
// Rules (4.10, R4 Q9): inside the world and embarkable; 4-adjacent to a district of the city; not a district already;
// no living NPC site (a ruin can be chosen); at most `max` districts (6, H12; the city's scale may allow fewer, the
// caller passes it). A stronghold (4.8) also needs a pass, ford, bridge or road crossing.
//
// Determinism: pure reads of the world record and the hold's realm deltas; no draws.

import { inside, idx, isEmbarkable, isSea, riverClass, isLake } from './query.js';
import { BAND, bandOf } from './biomes.js';

export const MAX_CITY_DISTRICTS = 6;
export const ADJ4 = Object.freeze([[1, 0], [-1, 0], [0, 1], [0, -1]]);
export const STRONGHOLD_KINDS = Object.freeze(['pass', 'ford', 'bridge', 'crossing']);

export const DISTRICT_REFUSALS = Object.freeze({
  world: 'That region is outside the world.',
  embark: 'No hold can be founded in that region.',
  taken: 'That region is already a district of the city.',
  apart: 'A new district must share a side with one of the city\'s districts.',
  site: 'People already live there. Choose open land or a ruin.',
  full: 'The city already has as many districts as it can hold.',
  hold: 'A stronghold must stand on a pass, a ford, a bridge or a road crossing.',
});

/** The city's district regions: from its record, else the single hold's own region (district 1). */
export function cityRegions(rec, sRealm = null) {
  if (rec && Array.isArray(rec.districts) && rec.districts.length) return rec.districts.map((d) => ({ rx: d.rx | 0, ry: d.ry | 0, id: d.id | 0 }));
  return sRealm && Number.isInteger(sRealm.rx) ? [{ rx: sRealm.rx | 0, ry: sRealm.ry | 0, id: 1 }] : [];
}

/** The site at a region as it stands now (the hold's s.realm.sites delta rows applied): { site, id, living } or null. */
export function siteNowAt(realm, sRealm, rx, ry) {
  if (!inside(realm, rx, ry)) return null;
  const k = realm.fields.site[idx(realm, rx, ry)];
  if (!k) return null;
  const id = k - 1, site = realm.tables.sites[id];
  if (!site) return null;
  let civ = site.razed === null || site.razed === undefined ? site.civ : null;
  if (site.kind === 'ruin') civ = null;
  for (const d of (sRealm && sRealm.sites) || []) if (Array.isArray(d) && d[0] === id) civ = Number.isInteger(d[1]) && d[1] >= 0 ? d[1] : null;
  return { site, id, living: civ !== null && civ !== undefined };
}
/** The living NPC site at a region, or null (a ruin, or no site). */
export function livingSiteAt(realm, sRealm, rx, ry) {
  const x = siteNowAt(realm, sRealm, rx, ry);
  return x && x.living ? x.site : null;
}

const bandAt = (realm, rx, ry) => (inside(realm, rx, ry) ? bandOf(realm.fields.elev[idx(realm, rx, ry)], realm.bands) : BAND.PEAK);
const blocked = (realm, rx, ry) => !inside(realm, rx, ry) || isSea(realm, idx(realm, rx, ry)) || bandAt(realm, rx, ry) === BAND.PEAK;
const roadAt = (realm, rx, ry) => inside(realm, rx, ry) && !!realm.fields.road[idx(realm, rx, ry)];

/**
 * What a stronghold on this region would hold (4.8), or null:
 *   bridge    a road over a river; ford: a river (not a lake) with land on both banks;
 *   pass      upland or highland with higher or impassable land (peak or sea) on both sides of one axis and land no
 *             higher on both sides of the other (the way through);
 *   crossing  a road region where three or more roads meet (of its four sides).
 */
export function strongholdKind(realm, rx, ry) {
  if (!inside(realm, rx, ry)) return null;
  const i = idx(realm, rx, ry);
  if (isSea(realm, i)) return null;
  const river = riverClass(realm, i) > 0 && !isLake(realm, i), road = roadAt(realm, rx, ry);
  if (river && road) return 'bridge';
  if (river) {
    const ew = !blocked(realm, rx - 1, ry) && !blocked(realm, rx + 1, ry), ns = !blocked(realm, rx, ry - 1) && !blocked(realm, rx, ry + 1);
    if (ew || ns) return 'ford';
  }
  const b = bandAt(realm, rx, ry);
  if (b === BAND.UP || b === BAND.HIGH) {
    const wall = (x, y) => blocked(realm, x, y) || bandAt(realm, x, y) > b, open = (x, y) => !blocked(realm, x, y) && bandAt(realm, x, y) <= b;
    const wallEW = wall(rx - 1, ry) && wall(rx + 1, ry), wallNS = wall(rx, ry - 1) && wall(rx, ry + 1);
    const openEW = open(rx - 1, ry) && open(rx + 1, ry), openNS = open(rx, ry - 1) && open(rx, ry + 1);
    if ((wallEW && openNS) || (wallNS && openEW)) return 'pass';
  }
  if (road) {
    let n = 0;
    for (const [dx, dy] of ADJ4) if (roadAt(realm, rx + dx, ry + dy)) n++;
    if (n >= 3) return 'crossing';
  }
  return null;
}

const refuse = (why) => ({ why, text: DISTRICT_REFUSALS[why] });

/** Why the city cannot found a district (role 'district' or 'stronghold') at (rx, ry); null when it can. */
export function districtRefusal(realm, sRealm, regions, rx, ry, { role = 'district', max = MAX_CITY_DISTRICTS } = {}) {
  const list = regions || [];
  if (list.length >= Math.min(MAX_CITY_DISTRICTS, Math.max(1, max | 0))) return refuse('full');
  if (!realm || !realm.fields || !Number.isInteger(rx) || !Number.isInteger(ry) || !inside(realm, rx, ry)) return refuse('world');
  if (list.some((r) => r.rx === rx && r.ry === ry)) return refuse('taken');
  if (!list.some((r) => ADJ4.some(([dx, dy]) => r.rx + dx === rx && r.ry + dy === ry))) return refuse('apart');
  if (!isEmbarkable(realm, idx(realm, rx, ry))) return refuse('embark');
  if (livingSiteAt(realm, sRealm, rx, ry)) return refuse('site');
  if (role === 'stronghold' && !strongholdKind(realm, rx, ry)) return refuse('hold');
  return null;
}

/** Every region the city may found its next district on, in region-index order (deterministic). */
export function foundableRegions(realm, sRealm, regions, { role = 'district', max = MAX_CITY_DISTRICTS } = {}) {
  const seen = new Set(), out = [];
  for (const r of regions || []) for (const [dx, dy] of ADJ4) {
    const rx = r.rx + dx, ry = r.ry + dy;
    if (!realm || !inside(realm, rx, ry)) continue;
    const i = idx(realm, rx, ry);
    if (seen.has(i)) continue;
    seen.add(i);
    if (districtRefusal(realm, sRealm, regions, rx, ry, { role, max })) continue;
    const kind = strongholdKind(realm, rx, ry), at = siteNowAt(realm, sRealm, rx, ry);
    out.push({ rx, ry, i, stronghold: !!kind, kind, ruin: !!at });
  }
  return out.sort((a, b) => a.i - b.i);
}
