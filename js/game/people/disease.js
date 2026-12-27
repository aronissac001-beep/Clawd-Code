// v0.8 MED: medicine II (docs/FEATURES-v08.md F2; owner MED). Every rule here runs only while MEDICINE2 is on
// (flags.js; tests and ?medicine2=1 use setMedicine2), so a hold with it off plays and hashes as before.
//
//   Spread paths  an illness row (js/data/needs.js PEOPLE.illness) names its `paths`; a row without them keeps the old
//                 rule (room, when contagionPct > 0).
//                   room   at midnight, those who sleep in the same room as a sufferer (contagion2; the old pass,
//                          with the bathhouse halving it); a `foul` row is also caught fresh by a sleeper whose room's
//                          air is foul (js/game/world/air.js foulAt above AIR.levels.bad)
//                   touch  each chat with a sufferer (social.js stamps both talkers' chat tick; touchSpread finds the
//                          partner: the same tick, within chatR) rolls contagionPct
//                   water  an hour wading at untreated standing water (marsh, shallows) rolls contagionPct / 5
//                   food   foodExposure(s, col): eating a spoilt meal (also when food poisoning strikes)
//                 A caught illness incubates incD days (hp.inc = { id, at }) before it shows (health.js infect).
//   Diagnosis     hp.illness.known 1 once a doctor tends the patient (health.js tend); the UI shows "Sick (unknown)"
//                 before. A known contagious illness raises the letter "Sickness in the hold" (once per illness in
//                 5 days: med.lt).
//   Hospital      an infirmary that holds 2 infirmary beds, a surgery table and a medicine chest (js/data/rooms.js
//                 HOSPITAL): tend +10, heal x2.5, doctors pick its patients first.
//   Quarantine    command roomCfg { room, quarantine } on a hospital room. s.colony.med = { v: 1, quarantine: [roomId],
//                 at: [tile] } (made on first use; `at` is a tile inside each room so the id is found again after the
//                 rooms are relabelled). Every hour a known contagious patient is given a free infirmary bed there
//                 (hp.qb keeps the bed they had, given back when they are well). Inside, they spread only to doctors
//                 (Care work on), at quarantinePct of the rate.
// Saved: hp.inc, hp.illness.known, hp.qb, hp.immune, hp.tc (the last chat tick read), wound fields (health.js) and
// s.colony.med. All plain JSON in the json fields (col.hp, s.colony); none exists while the flag is off.

import { MEDICINE2 } from '../core/flags.js';
import { W, H, PLANE, TER } from '../core/grid.js';
import { WORK_IDS, PART_IDS } from '../core/schema.js';
import { TICKS_PER_HOUR, TICKS_PER_DAY } from '../core/time.js';
import { bldById } from '../core/state.js';
import { BUS } from '../core/bus.js';
import { COMMANDS, registerApplier } from '../core/commands.js';
import { PEOPLE } from './defs.js';
import { moveEffectPct } from './effects.js';   // v0.11.2
import { hash3, getKey, peopleRec } from './peoplerec.js';
import { addThought } from './mood.js';
import { roomInfo, roomById } from '../world/rooms.js';
import { workHooks, setWorkHooks } from '../work/jobs.js';
import { infect, hasBathhouse, BATH_CONTAGION_PCT } from './health.js';
import { HOSPITAL } from '../../data/rooms.js';
import { MED_LETTER } from '../../data/medicine.js';

// ---- the flag ------------------------------------------------------------------------------------------------
let FORCE = null;
/** Tests and the debug URL: true / false force the rules on or off; null follows flags.js MEDICINE2. */
export function setMedicine2(on) { FORCE = on === null || on === undefined ? null : !!on; }
export const med2On = () => (FORCE === null ? MEDICINE2 === true : FORCE);

const HP = () => PEOPLE.health;
const CARE_W = WORK_IDS.indexOf('care');
const tileOf = (c) => (c.z | 0) * PLANE + Math.min(H - 1, Math.max(0, Math.floor(c.y / 32))) * W + Math.min(W - 1, Math.max(0, Math.floor(c.x / 32)));
export const illDef = (id) => (PEOPLE.illness || []).find((x) => x.id === id) || null;
/** The spread paths of an illness row (an old row: room when contagious, else none). */
export const pathsOf = (d) => (!d ? [] : d.paths ? d.paths : (d.contagionPct | 0) > 0 ? ['room'] : []);
export const contagious = (d) => !!d && (d.contagionPct | 0) > 0 && pathsOf(d).some((p) => p === 'room' || p === 'touch');
/** A doctor for quarantine: Care work switched on. */
export const isDoctor = (c) => !!c && !!c.prio && CARE_W >= 0 && (c.prio[CARE_W] | 0) > 0;

// ---- the record ----------------------------------------------------------------------------------------------
export const medRec = (s) => (s.colony && s.colony.med) || null;
export function ensureMed(s) { if (!s.colony.med) s.colony.med = { v: 1, quarantine: [], at: [] }; return s.colony.med; }

// ---- rooms: hospital and quarantine --------------------------------------------------------------------------
/** Is room `id` a hospital (an infirmary holding HOSPITAL.needs)? Returns the room info or null. */
export function hospitalInfo(s, id) {
  if (!id) return null;
  const info = roomInfo(s, id);
  if (!info || info.role !== HOSPITAL.role) return null;
  const n = new Map();
  for (const bid of info.contents) { const b = bldById(s, bid); if (b) n.set(b.def, (n.get(b.def) | 0) + 1); }
  for (const [d, k] of HOSPITAL.needs) if ((n.get(d) | 0) < k) return null;
  return info;
}
export const isHospital = (s, id) => !!hospitalInfo(s, id);
/** The room id at a colonist's tile (0 outdoors). */
export const roomOfCol = (s, c) => (s.rt && s.rt.room ? s.rt.room[tileOf(c)] | 0 : 0);
/** The quarantine rooms now (ids re-found from their anchor tiles). */
export function quarantineRooms(s) {
  const m = medRec(s);
  if (!m || !m.quarantine.length) return [];
  for (let k = 0; k < m.at.length; k++) { const r = s.rt.room[m.at[k]] | 0; if (r) m.quarantine[k] = r; }
  return m.quarantine;
}
export const inQuarantine = (s, roomId) => !!roomId && quarantineRooms(s).includes(roomId);
/** The first tile of room id (its anchor), or -1. */
function anchorOf(s, id) {
  const r = roomById(s, id);
  if (!r) return -1;
  const b0 = (r.z | 0) * PLANE;
  for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) if (s.rt.room[b0 + y * W + x] === id) return b0 + y * W + x;
  return -1;
}
/** roomCfg { room, quarantine }: set or clear Quarantine on a hospital room. */
export function roomCfg(s, c) {
  if (!med2On()) return { ok: false, reason: 'medicine rules are off' };
  const id = c.room | 0;
  if (c.quarantine === undefined || c.quarantine === null) return { ok: true };
  if (c.quarantine) {
    if (!isHospital(s, id)) return { ok: false, reason: 'only a hospital room can be a quarantine' };
    const m = ensureMed(s);
    if (quarantineRooms(s).includes(id)) return { ok: true };
    const at = anchorOf(s, id);
    if (at < 0) return { ok: false, reason: 'no such room' };
    m.quarantine.push(id); m.at.push(at);
    return { ok: true };
  }
  const m = medRec(s);
  if (!m) return { ok: true };
  const k = quarantineRooms(s).indexOf(id);
  if (k >= 0) { m.quarantine.splice(k, 1); m.at.splice(k, 1); }
  return { ok: true };
}

// ---- catching an illness -------------------------------------------------------------------------------------
/** Catch illness `id` (incubating incD days first while the flag is on). false when already ill, incubating or immune. */
export function catchIll(s, col, id) {
  const d = illDef(id);
  if (!d || col.hp.dead || col.hp.illness || col.hp.inc) return false;
  if (col.hp.immune && col.hp.immune.includes(id)) return false;
  if ((d.incD | 0) > 0) {
    if (!infect(s, col, id, true)) return false;   // the checks of infect (ancestry, traits), no start
    col.hp.inc = { id, at: s.tick + d.incD * TICKS_PER_DAY };
    return true;
  }
  return infect(s, col, id);
}
/** The incubation is over: the illness shows (health.js, per colonist). */
export function incubate(s, col) {
  const inc = col.hp.inc;
  if (!inc || s.tick < inc.at) return;
  delete col.hp.inc;
  infect(s, col, inc.id);
}
/** A spoilt meal (eat code) or food poisoning: food-path illnesses roll contagionPct. */
export function foodExposure(s, col, seed = 0) {
  if (!med2On()) return;
  for (const d of PEOPLE.illness) if (d.id !== 'food_poisoning' && pathsOf(d).includes('food') && hash3(col.id, s.tick, 0xf00d + seed) % 100 < d.contagionPct) { catchIll(s, col, d.id); return; }
}

/** Chance a sufferer in room `roomId` passes it to `c` (percent), after quarantine: doctors only, at quarantinePct. */
function rateFor(s, pct, roomId, c) {
  if (!inQuarantine(s, roomId)) return pct;
  return isDoctor(c) ? Math.floor((pct * HP().quarantinePct) / 100) : 0;
}

// ---- room path (midnight) ------------------------------------------------------------------------------------
/** The midnight pass with the flag on: room-path illnesses by shared sleeping room (quarantine applies), damp air. */
export function contagion2(s) {
  const rooms = new Map();
  for (const c of s.col) {
    if (c.hp.dead || c.bed === null || c.bed === undefined) continue;
    const b = bldById(s, c.bed);
    if (!b) continue;
    const r = s.rt.room[(b.z | 0) * PLANE + b.y * W + b.x];
    if (!r) continue;
    if (!rooms.has(r)) rooms.set(r, []);
    rooms.get(r).push(c);
  }
  let bath = null;
  const foulRows = PEOPLE.illness.filter((d) => d.foul && pathsOf(d).includes('room'));
  for (const [r, list] of [...rooms.entries()].sort((a, b) => a[0] - b[0])) {
    const sick = list.filter((c) => c.hp.illness && pathsOf(illDef(c.hp.illness.id)).includes('room') && (illDef(c.hp.illness.id).contagionPct | 0) > 0);
    if (sick.length) {
      const d = illDef(sick[0].hp.illness.id);
      if (bath === null) bath = hasBathhouse(s);
      const pct = bath ? Math.floor((d.contagionPct * BATH_CONTAGION_PCT) / 100) : d.contagionPct;
      const q = inQuarantine(s, r);
      // in quarantine the sleepers are patients: the doctors at work there are the ones at risk
      const at = q ? s.col.filter((c) => !c.hp.dead && isDoctor(c) && roomOfCol(s, c) === r) : list;
      for (const c of at) if (!c.hp.illness && hash3(c.id, s.tick, r) % 100 < rateFor(s, pct, r, c)) catchIll(s, c, d.id);
    }
    // foul air: a sleeper in a room whose air is foul may take a `foul` illness fresh
    if (foulRows.length) {
      for (const c of list) {
        if (c.hp.illness || c.hp.inc) continue;
        const b = bldById(s, c.bed), i = (b.z | 0) * PLANE + b.y * W + b.x;
        if (!F_().foulAt || F_().foulAt(s, i) <= F_().AIR.levels.bad) continue;
        const d = foulRows[0];
        if (hash3(c.id, s.tick, 0xd1a9) % 100 < d.contagionPct) catchIll(s, c, d.id);
      }
    }
  }
}

// ---- touch path (per colonist, health.js slot) ---------------------------------------------------------------
/** A sufferer of a touch illness who chatted since the last look passes it to the one they talked with. */
export function touchSpread(s, col) {
  const ill = col.hp.illness;
  if (!ill) return;
  const d = illDef(ill.id);
  if (!d || !pathsOf(d).includes('touch') || !(d.contagionPct > 0)) return;
  const e = getKey(peopleRec(s).chat, col.id);
  if (!e || e[1] === (col.hp.tc | 0)) return;
  const t = e[1];
  col.hp.tc = t;
  const R = (PEOPLE.social.chatR + 1) * 32, r = roomOfCol(s, col);
  for (const c of s.col) {
    if (c === col || c.hp.dead || c.hp.illness || c.hp.inc || (c.z | 0) !== (col.z | 0)) continue;
    if (Math.abs(c.x - col.x) > R || Math.abs(c.y - col.y) > R) continue;
    const f = getKey(peopleRec(s).chat, c.id);
    if (!f || f[1] !== t) continue;
    if (hash3(c.id, t, col.id + 0x7c) % 100 < rateFor(s, d.contagionPct, r, c)) catchIll(s, c, d.id);
  }
}

// ---- hourly: water, quarantine beds, the rash ----------------------------------------------------------------
/** v0.11 CHEM (colony/chemistry.js fills this in): pure(s, i), a purified well, cistern or tank keeps the water round voxel i healthy. */
export const WATER_CHEM = { pure: null };
const WATER_T = new Set([TER.MARSH, TER.SHALLOW].filter((x) => x !== undefined));
export function diseaseHour(s) {
  const water = PEOPLE.illness.filter((d) => pathsOf(d).includes('water') && d.contagionPct > 0);
  for (const c of s.col) {
    if (c.hp.dead) continue;
    // water: wading in untreated standing water
    if (water.length && !c.hp.illness && !c.hp.inc && WATER_T.has(s.L.terrain[tileOf(c)]) && !(WATER_CHEM.pure && WATER_CHEM.pure(s, tileOf(c)))) {
      const d = water[0];
      if (hash3(c.id, s.tick, 0x3a7e) % 100 < Math.max(1, Math.ceil(d.contagionPct / 5))) catchIll(s, c, d.id);
    }
    const ill = c.hp.illness, d = ill ? illDef(ill.id) : null;
    if (d && d.thought) addThought(s, c, d.thought);
  }
  quarantineBeds(s);
}
const isInfBed = (b) => !!b && b.st === 'done' && b.def === 'infirmary';
/** Known contagious patients take a free infirmary bed in a quarantine room; the well give it back. */
export function quarantineBeds(s) {
  const qs = quarantineRooms(s);
  for (const c of s.col) {
    if (c.hp.dead) continue;
    const ill = c.hp.illness, sick = !!ill && !!ill.known && contagious(illDef(ill.id));
    if (!sick) {
      if (c.hp.qb !== undefined) {
        const qb = c.bed !== null ? bldById(s, c.bed) : null;
        if (qb && qb.owner === c.id) qb.owner = null;
        c.bed = null;
        const old = c.hp.qb >= 0 ? bldById(s, c.hp.qb) : null;
        if (old && old.owner === null) F_().ownBed(s, c, old);
        delete c.hp.qb;
      }
      continue;
    }
    if (!qs.length || !F_().ownBed) continue;
    const cur = c.bed !== null && c.bed !== undefined ? bldById(s, c.bed) : null;
    if (cur && qs.includes(s.rt.room[(cur.z | 0) * PLANE + cur.y * W + cur.x] | 0)) continue;
    let pick = null;
    for (const b of s.bld) if (isInfBed(b) && b.owner === null && qs.includes(s.rt.room[(b.z | 0) * PLANE + b.y * W + b.x] | 0)) { pick = b; break; }
    if (!pick) continue;
    if (c.hp.qb === undefined) c.hp.qb = cur ? cur.id : -1;
    if (cur && cur.owner === c.id) cur.owner = null;
    c.bed = null;
    F_().ownBed(s, c, pick);
  }
}

// ---- diagnosis -----------------------------------------------------------------------------------------------
/** A doctor tended the patient: the illness is known; a contagious one raises a letter (once per illness in 5 days). */
export function diagnose(s, patient) {
  const ill = patient.hp.illness;
  if (!ill || ill.known) return false;
  ill.known = 1;
  const d = illDef(ill.id);
  if (contagious(d)) {
    const m = ensureMed(s), lt = m.lt || (m.lt = []);
    const k = lt.findIndex((x) => x[0] === d.id);
    if (k < 0 || s.tick - lt[k][1] >= 5 * TICKS_PER_DAY) {
      if (k >= 0) lt[k][1] = s.tick; else lt.push([d.id, s.tick]);
      const how = pathsOf(d).map((p) => MED_LETTER.how[p]).filter(Boolean).join(' and ');
      const fill = (t) => t.replace('{name}', patient.name || '').replace('{ill}', d.name).replace('{how}', how);
      if (F_().sendLetter) F_().sendLetter(s, 'minor', { title: MED_LETTER.title, text: fill(MED_LETTER.text), data: { colId: patient.id } });
    }
  }
  return true;
}

// ---- bodies: broken limbs and crooked ones -------------------------------------------------------------------
const ARMS = [PART_IDS.indexOf('larm'), PART_IDS.indexOf('rarm')], LEGS = [PART_IDS.indexOf('lleg'), PART_IDS.indexOf('rleg')];
const brokenOn = (col, parts) => !!col.hp && col.hp.wounds.some((w) => w.kind === 'fracture' && parts.includes(w.part));
export const legBroken = (col) => brokenOn(col, LEGS);
export const armBroken = (col) => brokenOn(col, ARMS);
const crookedOn = (col, parts) => (col.hp && col.hp.crooked ? col.hp.crooked.filter((p) => parts.includes(p)).length : 0);
/** Work percent from broken and crooked arms (100 when none). */
export function workPctOf(col) {
  if (!col.hp || (!col.hp.crooked && !col.hp.wounds.some((w) => w.kind === 'fracture'))) return 100;
  let p = armBroken(col) ? HP().armWorkPct : 100;
  for (let k = crookedOn(col, ARMS); k > 0; k--) p = Math.floor((p * HP().crookedPct) / 100);
  return p;
}
/** Move percent from broken and crooked legs (100 when none). */
export function movePctOf(col) {
  if (!col.hp || (!col.hp.crooked && !col.hp.wounds.some((w) => w.kind === 'fracture'))) return 100;
  let p = legBroken(col) ? HP().legMovePct : 100;
  for (let k = crookedOn(col, LEGS); k > 0; k--) p = Math.floor((p * HP().crookedPct) / 100);
  return p;
}

// ---- hooks: work speed, move speed, hauling, the Care givers -------------------------------------------------
/** care.js hands over the surgery and bone-setting givers (put on the board only while the flag is on). A hoisted
 * function holds them: care.js may run first in an import cycle, before this module's `let`s exist. */
export function bindMedGivers(list, fns) { careExtra.list = list.slice(); careExtra.fn = Object.assign(careExtra.fn || {}, fns || {}); }
function careExtra() {}
careExtra.list = careExtra.list || [];
careExtra.fn = careExtra.fn || {};
/** The functions care.js hands over with the givers (heavier modules this file must not import: load order). */
const F_ = () => careExtra.fn;
const HAUL_WRAP = new WeakMap(), WRAPPED = new WeakSet();
const isCol = (e) => !!e && Array.isArray(e.sk) && !!e.hp;
/** Make sure the hooks are in (cheap; health.js calls it every tick while the flag is on). */
export function ensureMedHooks() {
  const list = BUS.workGivers;
  for (const g of careExtra.list || []) if (!list.includes(g)) list.push(g);
  for (let i = 0; i < list.length; i++) {
    const g = list[i];
    if (g.work !== 'haul' || WRAPPED.has(g)) continue;
    let w = HAUL_WRAP.get(g);
    if (!w) {
      w = Object.freeze({ ...g, candidates: (s, c, k) => (legBroken(c) ? [] : g.candidates(s, c, k)) });
      HAUL_WRAP.set(g, w); WRAPPED.add(w);
    }
    if (list.includes(w)) { list.splice(i, 1); i--; } else list[i] = w;
  }
  const h = workHooks();
  if (h.speed && !h.speed.med2) {
    const base = h.speed;
    const sp = (s, col, toil) => { const v = base(s, col, toil); const p = isCol(col) ? workPctOf(col) : 100; return p === 100 ? v : Math.max(1, Math.floor((v * p) / 100)); };
    sp.med2 = true;
    if (base.family) sp.family = true;
    setWorkHooks({ speed: sp, xp: h.xp });
  }
  if (!moveHooked && F_().setMoveSpeed) { moveHooked = true; F_().setMoveSpeed((s, e) => { if (!isCol(e)) return 100; const p = movePctOf(e), q = moveEffectPct(s, e); return q === 100 ? p : Math.floor((p * q) / 100); }); }   // v0.11.2: folk, armour, roads
}
let moveHooked = false;

/** Install (installPeople, through health.js loadHealthBalance): the roomCfg applier. */
export function installMedicine() {
  if ('roomCfg' in COMMANDS) registerApplier('roomCfg', roomCfg);
  moveHooked = false;
}

// ---- views (UI) ----------------------------------------------------------------------------------------------
/** The danger rank of a patient for the doctors (0 bleeding to death .. 4 other wounds; 5 nothing). */
export function dangerOf(p, surgeryNeed) {
  if (p.hp.wounds.some((w) => w.bleed > 0 && w.tended === 0) || p.hp.wounds.some((w) => w.ib)) return 0;
  if (surgeryNeed(p) >= 0) return 1;
  if (p.hp.wounds.some((w) => w.kind === 'fracture' && !w.set)) return 2;
  if (p.hp.illness) return 3;
  if (p.hp.wounds.some((w) => w.tended === 0 || (w.infected | 0) > 0)) return 4;
  return 5;
}
/** Every hospital in the hold: { id, tier, beds, tables, chests, quarantine, patients: [col], kits }. */
export function hospitalsView(s) {
  const out = [], rooms = s.rt.rooms || [];
  for (let id = 1; id < rooms.length; id++) {
    if (!rooms[id]) continue;
    const info = hospitalInfo(s, id);
    if (!info) continue;
    let beds = 0, tables = 0, chests = 0;
    for (const bid of info.contents) { const b = bldById(s, bid); if (!b) continue; if (b.def === 'infirmary') beds++; else if (b.def === 'surgery') tables++; else if (b.def === 'medchest') chests++; }
    const patients = s.col.filter((c) => !c.hp.dead && roomOfCol(s, c) === id && (c.job && (c.job.type === 'bedrest' || c.job.type === 'sleep')));
    out.push({ id, tier: info.tier, beds, tables, chests, quarantine: inQuarantine(s, id), patients });
  }
  return out;
}
/** Suture kits and splints in the hold's stock. */
export function kitsOf(s) {
  let kits = 0, splints = 0;
  for (const it of s.items) if (it) { if (it.k === 'suturekit') kits += it.n; else if (it.k === 'splint') splints += it.n; }
  return { kits, splints };
}
