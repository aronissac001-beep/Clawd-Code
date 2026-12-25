// Lost ruins and what the caverns show (docs/FEATURES-v08.md F8; step CAV). Owner CAV. Behind flags.js CAVERNS2
// (setCaverns2 for tests and ?caverns2=1). With the flag off nothing here runs and no record is made.
//
//   Ruins   the pristine meta's dormant rows of a ruin kind (js/data/caverns2.js RUIN_KINDS): every fortress world has
//           its Old Crown vaults and the Reach's sealed barrows ('husk_barrow' rows of older worlds are the same
//           barrows: nothing ever rises from them); a hold made with the flag on also has 1-3 ruin_* rows per cavern
//           band (mapgen3's dormant step, js/data/worldgen.js GEN3.ruins2). A ruin is FOUND the first time its voxel
//           is explored (the fog bit a colonist's sight, a sounding or a survey writes): a letter, a Chronicle line, a
//           good thought for the colonist nearest it, its loot laid out (old coins and goods, by the row's hash a lost
//           book and an old-world artifact named from s.realm.arts) and, by hash, a guardian (the band's creature).
//           A vault keeps the chest and goods mapgen3 already placed. A found ruin is LOOTED once no item is left
//           within CAV2.lootR of it (any haul or order carries them off); a looted ruin that held a book gives
//           LOOT.lore research points and a Chronicle line.
//   Seen    s.colony.ruins.seen lists `${band}:${id}` for each cavern creature (animal id) and hazard (puffball,
//           deep_water, gas, cold) a colonist has been near (CAV2.seeR on its level); the cavern card lists only these.
//   Puffballs a colonist on a ripe puffball (js/data/plants.js) bursts it: thought cav_puffball, and by hash
//           CAV2.puffSick percent the Grey Cough. Grey bats near a colonist (CAV2.batR) give thought cav_bats.
// Saved: s.colony.ruins = { v: 1, found: [[key, day]], looted: [key], seen: [str] } (created on the first ruin found or
// thing seen; key = `${kind}@${voxel}`). Scans: the ruins (a few rows), the colonists below the surface and the
// cavern creatures, every CAV2.every ticks; no map scan, no stream draw (hashes only), so the order is the state's.

import { CAVERNS2 } from '../core/flags.js';
import { W, H, D, PLANE, zS, getBit } from '../core/grid.js';
import { TICKS_PER_DAY } from '../core/time.js';
import { hash32 } from '../core/rand.js';
import { def } from '../colony/defs.js';
import { pristineOf } from '../save/pristine.js';
import { LEVELS, bandOfRel } from '../../data/levels.js';
import { CAV2, CAV2_BANDS, cav2Band, RUIN_KINDS, RUIN_ADJ, LOOT, GUARD, CAV2_TEXT } from '../../data/caverns2.js';
import { PLANT_CODE } from '../../data/plants.js';
import { FL } from './pass.js';
import { gasAt } from './air.js';
import { setPlant } from './terrain.js';
import { spawnAt as spawnItemAt } from '../work/items.js';
import { addThought } from '../people/mood.js';
import { infect } from '../people/health.js';
import { addChron } from '../colony/chronicle.js';
import { addLore } from '../colony/research.js';
import { sendLetter } from '../threat/letters.js';
import { spawnAnimal } from '../animals/spawn.js';
import { srcOn, ruinDoc } from '../colony/knowsources.js';   // v0.9.9 SRC

// ---- the flag ------------------------------------------------------------------------------------------------
let FORCE = null;
/** Tests and the debug URL: true / false force the rules on or off; null follows flags.js CAVERNS2. */
export function setCaverns2(on) { FORCE = on === null || on === undefined ? null : !!on; }
export const cav2On = () => (FORCE === null ? CAVERNS2 === true : FORCE);

// ---- the record ----------------------------------------------------------------------------------------------
export const ruinsRec = (s) => (s && s.colony && s.colony.ruins) || null;
export function ensureRuins(s) { if (!s.colony.ruins) s.colony.ruins = { v: 1, found: [], looted: [], seen: [] }; return s.colony.ruins; }

/** The cavern band id ('hollows' | 'mere' | 'reach') of level z, or null. */
export function cavBandOfZ(z) { const b = bandOfRel((z | 0) - zS); return b.cavern && cav2Band(b.id) ? b.id : null; }
/** The levels of a band id (in range for this world). */
export function bandLevels(id) {
  const b = LEVELS.find((x) => x.id === id);
  if (!b || D === 1) return [];
  const out = [];
  for (let r = b.rel[1]; r >= b.rel[0]; r--) { const z = zS + r; if (z >= 0 && z < D) out.push(z); }
  return out;
}

const cache = new WeakMap();
/** Every ruin of the world: [{ key, kind, at (voxel), z, band (levels.js id), seed, name, def }] in dormant-row order. */
export function ruinsOf(s) {
  const p = pristineOf(s), rows = (p && p.meta && p.meta.dormant) || null;
  if (!rows) return [];
  const hit = cache.get(rows);
  if (hit) return hit;
  const out = [];
  for (const r of rows) {
    if (!Array.isArray(r) || !RUIN_KINDS[r[0]]) continue;
    const d = RUIN_KINDS[r[0]], at = r[1] | 0, z = (at / PLANE) | 0, seed = r[2] >>> 0;
    const name = d.fixed ? `the ${d.name}` : `the ${RUIN_ADJ[seed % RUIN_ADJ.length]} ${d.name}`;
    out.push({ key: `${r[0]}@${at}`, kind: r[0], at, z, band: bandOfRel(z - zS).id, seed, name, def: d });
  }
  cache.set(rows, out);
  return out;
}
export const isFound = (s, key) => { const r = ruinsRec(s); return !!r && r.found.some((f) => f[0] === key); };
export const isLooted = (s, key) => { const r = ruinsRec(s); return !!r && r.looted.includes(key); };
const hasSeen = (s, k) => { const r = ruinsRec(s); return !!r && r.seen.includes(k); };
function see(s, k) {
  if (hasSeen(s, k)) return false;
  const r = ensureRuins(s);
  r.seen.push(k); r.seen.sort();
  return true;
}

// ---- loot ----------------------------------------------------------------------------------------------------
/** What a ruin holds, a pure function of its row and the realm record: { goods: [[k, n]], book, art: [key, name] | null, guard }. */
export function lootOf(s, ruin) {
  const T = ruin.def.loot ? LOOT[ruin.def.loot] : null, h = hash32('cav2', ruin.kind, ruin.at, ruin.seed);
  const guard = (h % 100) < GUARD.pct;
  if (!T) return { goods: [], book: false, art: null, guard };
  const book = ((h >>> 7) % 100) < T.bookPct;
  let art = null;
  if (((h >>> 14) % 100) < T.artPct) {
    const arts = (s.realm && Array.isArray(s.realm.arts) ? s.realm.arts : []).filter((a) => Array.isArray(a) && a[3] !== s.name);
    if (arts.length) { const a = arts[(h >>> 3) % arts.length]; art = [a[0], String(a[1] || '')]; }
  }
  return { goods: T.goods.map((g) => [g[0], g[1]]), book, art, guard };
}
function layLoot(s, ruin, L) {
  for (const [k, n] of L.goods) if (def('item', k)) spawnItemAt(s, k, null, 0, n, ruin.at);
  const doc = L.book ? ruinDoc(s, ruin.seed ^ ruin.at) : null;   // v0.9.9 SRC: a book about a technology (KNOW2)
  if (doc) spawnItemAt(s, 'book', null, doc.q, 1, ruin.at, { name: doc.name });
  else if (L.book) spawnItemAt(s, 'book', null, 3, 1, ruin.at, { name: LOOT.bookName });
  if (L.art && def('item', LOOT.artItem)) spawnItemAt(s, LOOT.artItem, null, 5, 1, ruin.at, { name: L.art[1] || null });
}

// ---- finding -------------------------------------------------------------------------------------------------
const colTile = (c) => Math.max(0, Math.min(D - 1, c.z | 0)) * PLANE + Math.min(H - 1, Math.max(0, Math.floor(c.y / 32))) * W + Math.min(W - 1, Math.max(0, Math.floor(c.x / 32)));
const live = (c) => c && !(c.hp && c.hp.dead);
/** The colonist nearest voxel v (its level first), or null. */
function finderOf(s, v) {
  const z = (v / PLANE) | 0, x = v % W, y = ((v % PLANE) / W) | 0;
  let best = null, bd = Infinity;
  for (const c of s.col) {
    if (!live(c)) continue;
    const i = colTile(c), d = Math.max(Math.abs((i % W) - x), Math.abs((((i % PLANE) / W) | 0) - y)) + 1000 * Math.abs(((i / PLANE) | 0) - z);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}
const bandName = (id) => { const b = LEVELS.find((x) => x.id === id); return b ? (b.name.startsWith('The ') ? 'the ' + b.name.slice(4) : b.name) : id; };

/** Record ruin `ruin` as found (once): letter, Chronicle, thought, loot, guardian. Returns true when it was new. */
export function findRuin(s, ruin, finder = null) {
  if (isFound(s, ruin.key)) return false;
  const r = ensureRuins(s), day = Math.floor(s.tick / TICKS_PER_DAY);
  r.found.push([ruin.key, day]);
  const who = finder || finderOf(s, ruin.at), L = lootOf(s, ruin);
  const name = who ? who.name : 'A colonist', band = bandName(ruin.band);
  layLoot(s, ruin, L);
  let guard = false;
  if (L.guard) {
    const gb = cav2Band(ruin.band), kind = gb ? gb.guardian : null;
    if (kind && def('animal', kind)) {
      for (let k = 0; k < GUARD.n; k++) {
        const a = spawnAnimal(s, kind, ruin.at % W, ((ruin.at % PLANE) / W) | 0, { z: ruin.z, age: 10 * TICKS_PER_DAY });
        if (a) guard = true;
      }
    }
  }
  if (who) addThought(s, who, 'cav_ruin');
  addChron(s, 'ruin', 'chron_ruin_found', { name, ruin: ruin.name, band });
  const fill = (t) => t.replace('{name}', name).replace('{ruin}', ruin.name).replace('{band}', band);
  sendLetter(s, 'minor', { title: CAV2_TEXT.foundTitle, text: fill(CAV2_TEXT.found) + (guard ? CAV2_TEXT.guard : ''), data: { ruin: ruin.key, ...(who ? { colId: who.id } : {}) } });
  return true;
}
/** Has the ruin been emptied (no item left within CAV2.lootR on its level)? */
function emptied(s, ruin) {
  const x0 = ruin.at % W, y0 = ((ruin.at % PLANE) / W) | 0, R = CAV2.lootR, base = ruin.z * PLANE, ia = s.rt.itemAt;
  for (let y = Math.max(0, y0 - R); y <= Math.min(H - 1, y0 + R); y++) for (let x = Math.max(0, x0 - R); x <= Math.min(W - 1, x0 + R); x++) if (ia[base + y * W + x] >= 0) return false;
  return true;
}
/** Mark found ruins that have been emptied as looted (lore for a book). Returns the count newly looted. */
export function lootCheck(s) {
  const r = ruinsRec(s);
  if (!r || !r.found.length || !s.rt || !s.rt.itemAt) return 0;
  let n = 0;
  for (const ruin of ruinsOf(s)) {
    if (!isFound(s, ruin.key) || r.looted.includes(ruin.key) || !emptied(s, ruin)) continue;
    r.looted.push(ruin.key); n++;
    if (lootOf(s, ruin).book && s.colony.research && !srcOn()) addLore(s, LOOT.lore);
    addChron(s, 'ruin', 'chron_ruin_looted', { ruin: ruin.name });
  }
  return n;
}

// ---- sight: ruins, creatures and hazards -----------------------------------------------------------------------
/** Find every ruin whose voxel is explored. Returns the count newly found. */
export function sightRuins(s) {
  const fog = s.L.fog;
  if (!fog) return 0;
  let n = 0;
  for (const ruin of ruinsOf(s)) if (getBit(fog, ruin.at) && !isFound(s, ruin.key) && findRuin(s, ruin)) n++;
  return n;
}
const deepAt = (s, i) => { const f = s.L.fluid; return !!f && (f[i] & FL.EMBER) === 0 && (f[i] & FL.DEPTH) >= 4; };
/** What the colonists in the caverns see now: creatures, deep water, gas, puffballs and the Reach's cold. */
export function sightCaverns(s) {
  const puff = PLANT_CODE.puffball | 0, R = CAV2.seeR, R2 = R * R;
  let n = 0;
  for (const c of s.col) {
    if (!live(c) || (c.z | 0) >= zS) continue;
    const z = c.z | 0, band = cavBandOfZ(z);
    if (!band) continue;
    const i = colTile(c), x0 = i % W, y0 = ((i % PLANE) / W) | 0, base = z * PLANE;
    if (band === 'reach' && see(s, 'reach:cold')) n++;
    if (gasAt(s, i) > 0 && see(s, `${band}:gas`)) n++;
    let water = false, pb = false;
    for (let dy = -4; dy <= 4 && !(water && pb); dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = x0 + dx, y = y0 + dy;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const j = base + y * W + x;
      if (!water && deepAt(s, j)) water = true;
      if (!pb && puff && s.L.plant[j] === puff) pb = true;
    }
    if (water && see(s, `${band}:deep_water`)) n++;
    if (pb && see(s, `${band}:puffball`)) n++;
    for (const a of s.anim) {
      if ((a.z | 0) !== z || a.tame) continue;
      const d = def('animal', a.kind);
      if (!d || d.kind !== 'cave') continue;
      const dx = Math.floor(a.x / 32) - x0, dy = Math.floor(a.y / 32) - y0;
      if (dx * dx + dy * dy <= R2 && see(s, `${band}:${a.kind}`)) n++;
    }
  }
  return n;
}
/** Seen ids of a band: { creatures: [animal ids], hazards: [hazard ids] } in the band row's order. */
export function seenIn(s, band) {
  const b = cav2Band(band), out = { creatures: [], hazards: [] };
  if (!b) return out;
  for (const k of b.creatures) if (hasSeen(s, `${band}:${k}`)) out.creatures.push(k);
  const r = ruinsRec(s);
  if (r) for (const e of r.seen) { const [bb, k] = e.split(':'); if (bb === band && !b.creatures.includes(k) && def('animal', k)) out.creatures.push(k); }
  for (const k of b.hazards) if (hasSeen(s, `${band}:${k}`)) out.hazards.push(k);
  return out;
}

// ---- puffballs and bats --------------------------------------------------------------------------------------
/** A colonist standing on a ripe puffball bursts it. Returns the count burst. */
export function puffSteps(s) {
  const puff = PLANT_CODE.puffball | 0;
  if (!puff) return 0;
  let n = 0;
  for (const c of s.col) {
    if (!live(c) || (c.z | 0) >= zS) continue;
    const i = colTile(c);
    if (s.L.plant[i] !== puff || s.L.growth[i] < 128) continue;
    setPlant(s, i, 0, 0);
    addThought(s, c, 'cav_puffball');
    if ((hash32('puff', i, s.tick, c.id) % 100) < CAV2.puffSick) infect(s, c, 'grey_cough');
    n++;
  }
  return n;
}
/** Grey bats within CAV2.batR of a colonist on their level give it a fright. Returns the colonists frightened. */
export function batScare(s) {
  let n = 0;
  for (const c of s.col) {
    if (!live(c) || (c.z | 0) >= zS) continue;
    const z = c.z | 0, cx = Math.floor(c.x / 32), cy = Math.floor(c.y / 32);
    for (const a of s.anim) {
      if (a.kind !== 'grey_bat' || (a.z | 0) !== z) continue;
      if (Math.max(Math.abs(Math.floor(a.x / 32) - cx), Math.abs(Math.floor(a.y / 32) - cy)) > CAV2.batR) continue;
      addThought(s, c, 'cav_bats'); n++;
      break;
    }
  }
  return n;
}

// ---- the system ----------------------------------------------------------------------------------------------
/** Tick system (slot 'animals', after cavern life): off while CAVERNS2 is off or at D = 1. */
export function ruinsSystem(s) {
  if (D === 1 || !cav2On() || !s.rt || !s.L) return;
  puffSteps(s);
  if (s.tick % CAV2.every === 0) { sightRuins(s); sightCaverns(s); }
  if (s.tick % CAV2.batEvery === 7) batScare(s);
  if (s.tick % CAV2.lootEvery === 11) lootCheck(s);
}

// ---- the cavern card's data (js/ui/cavernui.js) ------------------------------------------------------------------
/** { band (levels.js row), levels: [z], seen: { creatures, hazards }, ruins: [{ key, name, kind, day, looted }] }. */
export function cavernCard(s, bandId) {
  const band = LEVELS.find((b) => b.id === bandId) || null, r = ruinsRec(s);
  const ruins = [];
  if (r) for (const ruin of ruinsOf(s)) {
    if (ruin.band !== bandId) continue;
    const f = r.found.find((x) => x[0] === ruin.key);
    if (f) ruins.push({ key: ruin.key, name: ruin.name, kind: ruin.def.kind, day: f[1], looted: r.looted.includes(ruin.key) });
  }
  return { band, levels: bandLevels(bandId), seen: seenIn(s, bandId), ruins };
}
export const CAV2_BAND_IDS = Object.freeze(CAV2_BANDS.map((b) => b.band));
