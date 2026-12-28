// Contract C3 (owner A; reviewer I; frozen at the end of Stage 0, additions any time):
// command names, payloads and validators (doc 13.3). The UI never mutates state: it sends
// commands. A command is a plain JSON object { t: <name>, ...payload }. Invalid commands are
// dropped with a reason (the UI shows it as a toast). The determinism tool records [tick, cmd]
// logs. Speed is not a command (it is not sim state).
//
// Shared payload shapes (C3 v3, EMBERCROWN-FORTRESS.md 7.4: every rect and point carries a level z,
// 0 <= z < D; it is optional and reads as 0 when absent, which is the only level of a D = 1 map)
//   rect   { x0, y0, x1, y1, z? }  inclusive tile corners on one level, any order, inside the map
//   tile   { x, y, z? }            tile coordinates inside the map
//   target { x, y } | { id, kind }   kind: 'col' | 'anim' | 'foe' | 'bld' | 'item'
//   goods  [{ k, m?, q?, n }]  item kind, material, quality, count
//
// Appliers are owned by the systems that implement them and plug in with registerApplier(name, fn).
// Until then each command has a stub applier that validates and changes nothing.

import { W, H, D, N, cheb, DESIG_KINDS, ZONE_MAX } from './grid.js';
import { WORK_IDS } from './schema.js';
import { DELIVERY } from '../../data/alchemy.js';   // v0.10.3 MIX
import { ruleShape, CTL } from '../../data/control.js';   // v0.11 AUTO
import { colById, bldById, zoneById } from './state.js';

// ---- Content lookup (G's registry plugs in here; Stage 0 accepts any well-formed id) ---------
const ID_RE = /^[a-z][a-z0-9_:-]{0,47}$/;
let contentHas = null;
/** fn(kind, id) -> boolean; kinds: structure material role recipe tech stamp outfit item zonePreset crop town. */
export function setContentLookup(fn) { contentHas = fn; }
const known = (kind, id) => (contentHas ? contentHas(kind, id) : true);

// ---- Field checks: each returns null (ok) or a reason ----------------------------------------
const isInt = Number.isInteger;
const int = (lo, hi) => (v) => (isInt(v) && v >= lo && v <= hi ? null : `must be an integer ${lo}-${hi}`);
const bool = (v) => (typeof v === 'boolean' ? null : 'must be true or false');
const id = (kind) => (v) => (typeof v !== 'string' || !ID_RE.test(v) ? 'must be an id' : known(kind, v) ? null : `unknown ${kind} ${v}`);
// v0.10.3 MIX: a stack's material may be a mixture ('oil+glowcap+gem.garnet'), whose '+' and '.' no written id may hold
const MIX_RE = /^[a-z]+(\+[a-z]+(\.[a-z]+)?){1,2}$/;
const mixId = (v) => (typeof v === 'string' && MIX_RE.test(v) && known('material', v) ? null : 'no such mixture');
const matId = (v) => (typeof v === 'string' && v.includes('+') ? mixId(v) : id('material')(v));
const MIX_RECIPES = new Set(Object.values(DELIVERY).map((d) => d.recipe));
const oneOf = (list) => (v) => (list.includes(v) ? null : `must be one of ${list.join(', ')}`);
const opt = (f) => (v, s, c) => (v === undefined || v === null ? null : f(v, s, c));
const text = (max) => (v) => (typeof v === 'string' && v.length <= max ? null : `must be text up to ${max} characters`);
function tileXY(x, y) { return isInt(x) && isInt(y) && x >= 0 && y >= 0 && x < W && y < H; }
/** A level: absent (level 0) or an integer 0..D-1. */
const zOk = (z) => z === undefined || (isInt(z) && z >= 0 && z < D);
/** The level of a payload (rect, tile, command): its z, or 0. */
export const zOf = (v) => (v && isInt(v.z) ? v.z : 0);
const level = (v) => (zOk(v) ? null : `must be a level 0-${D - 1}`);
const rect = (v) => {
  if (!v || typeof v !== 'object') return 'must be a rectangle';
  for (const k of ['x0', 'y0', 'x1', 'y1']) if (!isInt(v[k])) return 'rectangle corners must be integers';
  if (!tileXY(v.x0, v.y0) || !tileXY(v.x1, v.y1)) return 'rectangle is off the map';
  if (!zOk(v.z)) return 'rectangle level is off the map';
  return null;
};
const tile = (v) => (v && tileXY(v.x, v.y) && zOk(v.z) ? null : 'must be a tile on the map');
/** `levels` (1-10) from the rect's level in `dir` ('down' default) must stay inside the map. */
const levelsIn = (c) => {
  if (c.levels === undefined) return null;
  const z = zOf(c.rect), n = c.levels;
  return (c.dir === 'up' ? z + n - 1 < D : z - n + 1 >= 0) ? null : 'those levels run off the map';
};
const TARGET_KINDS = ['col', 'anim', 'foe', 'bld', 'item'];
const target = (v) => {
  if (!v || typeof v !== 'object') return 'must be a target';
  if ('id' in v) return isInt(v.id) && v.id >= 0 && TARGET_KINDS.includes(v.kind) ? null : 'target needs an id and kind';
  return tile(v);
};
const colId = (v, s) => (isInt(v) && colById(s, v) ? null : 'no such colonist');
/** v0.10.3 THROW: who a mixture is for: { kind: 'col' | 'foe' | 'anim' | 'guest', id }. */
const mixTarget = (v) => (v && typeof v === 'object' && ['col', 'foe', 'anim', 'guest'].includes(v.kind) && isInt(v.id) && v.id >= 0 ? null : 'must be someone');
/** At most this many colonists in one draft, order or caravan command (EMBERCROWN-CITY.md 3.3 #6: the hard cap, 200). */
export const COL_IDS_MAX = 200;
const colIds = (v, s) => {
  if (!Array.isArray(v) || v.length === 0 || v.length > COL_IDS_MAX) return `must list 1-${COL_IDS_MAX} colonists`;
  if (new Set(v).size !== v.length) return 'colonist listed twice';
  for (const x of v) if (colId(x, s)) return 'no such colonist';
  return null;
};
const bId = (v, s) => (bldById(s, v) ? null : 'no such building');
const zoneId = (v, s) => (isInt(v) && v >= 1 && v <= ZONE_MAX && zoneById(s, v) ? null : 'no such zone');
const nonNegId = int(0, 0x7fffffff);
const ids = (v) => (Array.isArray(v) && v.length > 0 && v.length <= 4000 && v.every((x) => isInt(x) && x >= 0) ? null : 'must list ids');
const goods = (v) => {
  if (!Array.isArray(v) || v.length > 64) return 'must list goods';
  for (const g of v) {
    if (!g || typeof g !== 'object') return 'bad goods entry';
    if (id('item')(g.k)) return id('item')(g.k);
    if (g.m !== undefined && g.m !== null && matId(g.m)) return matId(g.m);
    if (g.q !== undefined && int(0, 6)(g.q)) return 'quality must be 0-6';
    if (int(1, 100000)(g.n)) return 'count must be 1-100000';
  }
  return null;
};
const linePath = (v) => {
  if (!Array.isArray(v) || v.length === 0 || v.length > 512) return 'must be a line of 1-512 tiles';
  for (let i = 0; i < v.length; i++) {
    const p = v[i];
    if (!Array.isArray(p) || !tileXY(p[0], p[1]) || !zOk(p[2])) return 'line tile off the map';
    if (i && zOf({ z: p[2] }) !== zOf({ z: v[0][2] })) return 'line tiles must be on one level';
    if (i && cheb(p[0], p[1], v[i - 1][0], v[i - 1][1]) !== 1) return 'line tiles must touch';
  }
  return null;
};
/** v0.10.2 PIPE: a run of pipe, as voxels. */
const pipePath = (v) => (Array.isArray(v) && v.length > 0 && v.length <= 200 && v.every((x) => isInt(x) && x >= 0 && x < N) ? null : 'must be a path of 1-200 tiles');
const exactlyOne = (a, b) => (c) => ((c[a] !== undefined) !== (c[b] !== undefined) ? null : `needs ${a} or ${b}`);

/** The vertical designation kinds (EMBERCROWN-FORTRESS.md 2.3, 4.4; E's vdig.js applies them): only on a map with levels. */
export const VERT_DESIG_NAMES = Object.freeze(['stairs', 'ramp', 'channel', 'floor', 'bstairs', 'removestairs', 'blast', 'openroof']);
export const DESIG_NAMES = Object.freeze([...Object.keys(DESIG_KINDS), ...VERT_DESIG_NAMES]);
export const CANCEL_KINDS = Object.freeze([...DESIG_NAMES, 'bp', 'zone', 'bill']);
export const ZONE_TYPES = Object.freeze(['stockpile', 'grow', 'pen', 'burial', 'home', 'area', 'dump']);
export const ZONE_OPS = Object.freeze(['new', 'expand', 'shrink', 'delete']);
export const BILL_OPS = Object.freeze(['add', 'edit', 'remove', 'move']);
export const BILL_MODES = Object.freeze(['count', 'until', 'forever']);
export const ORDER_KINDS = Object.freeze(['move', 'attack', 'hold', 'guard', 'retreat', 'sally']);
export const CARVE_PATTERNS = Object.freeze(['natural', 'pillar', 'prop']);
export const ROTS = Object.freeze([0, 1, 2, 3]);
/** Squad standing orders (Z2, 3.8; people/draft.js STANDING beyond ORDER_KINDS). */
/** The arrival classes a player may switch off (Settings > Threats; js/ui/threatsheet.js SWITCHES is this list). */
export const ARRIVAL_SWITCHES = Object.freeze(['sieges', 'raids', 'worldBeasts', 'deepBeasts', 'wildlife']);
export const SQUAD_ORDER_KINDS = Object.freeze(['station', 'patrol', 'defendRefuge']);
const objectOf = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? null : 'must be an object');
const voxels = (v) => (Array.isArray(v) && v.length >= 1 && v.length <= 4 && v.every((x) => isInt(x) && x >= 0 && x < N) ? null : 'must list 1-4 voxels');

const zoneCfgPatch = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return 'patch must be an object';
  for (const k of Object.keys(v)) {
    const val = v[k];
    if (k === 'name') { if (text(40)(val)) return text(40)(val); }
    else if (k === 'pri') { if (int(0, 3)(val)) return 'priority must be 0-3'; }
    else if (k === 'filter') {
      if (!val || !Array.isArray(val.cats) || !Array.isArray(val.mats) || !Array.isArray(val.q) || val.q.length !== 2) return 'bad filter';
      if (int(0, 6)(val.q[0]) || int(0, 6)(val.q[1]) || val.q[0] > val.q[1]) return 'bad quality range';
    } else if (k === 'crop') { if (opt(id('crop'))(val)) return opt(id('crop'))(val); }
    else if (k === 'area') { if (val !== null && typeof val !== 'object') return 'bad area'; }
    else return `zone has no setting ${k}`;
  }
  return null;
};
const billPayload = (v, s, c) => {
  if (!v || typeof v !== 'object') return 'needs a bill';
  const b = bldById(s, c.bId);
  const nb = b ? b.bills.length : 0;
  if (c.op === 'add') {
    if (nb >= 10) return 'a workbench holds at most 10 bills';
    if (id('recipe')(v.recipe)) return id('recipe')(v.recipe);
  } else {
    if (int(0, Math.max(0, nb - 1))(v.i) || nb === 0) return 'no such bill';
    if (c.op === 'move' && (int(0, Math.max(0, nb - 1))(v.to))) return 'bad bill position';
  }
  if (c.op === 'add' || c.op === 'edit') {
    if (v.mode !== undefined && oneOf(BILL_MODES)(v.mode)) return oneOf(BILL_MODES)(v.mode);
    if (v.n !== undefined && int(0, 9999)(v.n)) return 'count must be 0-9999';
    if (v.paused !== undefined && bool(v.paused)) return 'paused must be true or false';
    if (v.minSkill !== undefined && int(0, 20)(v.minSkill)) return 'skill must be 0-20';
    if (v.maxSkill !== undefined && int(0, 20)(v.maxSkill)) return 'skill must be 0-20';
    if (v.radius !== undefined && int(1, 999)(v.radius)) return 'radius must be 1-999';
    if (v.quality !== undefined && int(0, 6)(v.quality)) return 'quality must be 0-6';
    // v0.10.3 MIX: a bill of a mixture names it ({ ingredients: { mix: key } }; js/game/colony/alchemy.js mixBill)
    const mix = v.ingredients && typeof v.ingredients === 'object' ? v.ingredients.mix : undefined;
    if (mix !== undefined && mixId(mix)) return mixId(mix);
    if (c.op === 'add' && mix === undefined && MIX_RECIPES.has(v.recipe)) return 'pick a mixture first';   // by name: mortar is 'mix_mortar'
  }
  return null;
};
const hours = (v) => (Array.isArray(v) && v.length === 24 && v.every((h) => isInt(h) && h >= 0 && h <= 3) ? null : 'must be 24 hour cells of 0-3');

/**
 * Command specs: name -> { fields: { field: check }, rule?: (cmd, s) -> reason | null }.
 * Every field listed is required unless its check is wrapped in opt().
 * Stage 2.9 (EMBERCROWN-FORTRESS.md 1.2, 1.4; step S9.5a): no command makes a pick-1-of-N choice or
 * summons a threat. The charter, specialisation, perk and Pyre commands are gone: renown, add-ons and
 * perks are earned by what the hold does, and great beasts come only when a cause holds.
 */
export const COMMANDS = Object.freeze({
  designate: { fields: { kind: oneOf(DESIG_NAMES), rect, add: bool, levels: opt(int(1, 10)), dir: opt(oneOf(['down', 'up'])), ore: opt(int(0, 255)) }, rule: (c) => (D === 1 && VERT_DESIG_NAMES.includes(c.kind) ? 'this map has no levels' : levelsIn(c)) },
  cancelRect: { fields: { rect, kinds: (v) => (Array.isArray(v) && v.length && v.every((k) => CANCEL_KINDS.includes(k)) ? null : `kinds must be from ${CANCEL_KINDS.join(', ')}`), levels: opt(int(1, 10)), dir: opt(oneOf(['down', 'up'])) }, rule: levelsIn },
  place: { fields: { def: id('structure'), x: int(0, 65535), y: int(0, 65535), z: level, rot: oneOf(ROTS), mat: opt(id('material')) }, rule: (c) => (tileXY(c.x, c.y) ? null : 'off the map') },
  placeLine: { fields: { def: id('structure'), path: linePath, rot: opt(oneOf(ROTS)), mat: opt(id('material')) } },   // rot: a run of shafts (v0.10.1); else 0
  stamp: { fields: { kind: id('stamp'), rect, wallMat: opt(id('material')), floorMat: opt(id('material')), door: opt(tile), furnish: bool, bench: opt(id('structure')), doorSide: opt(oneOf(['N', 'E', 'S', 'W'])), layout: opt(oneOf(['sym'])) } },
  carve: { fields: { rect, pattern: oneOf(CARVE_PATTERNS), smooth: bool, levels: opt(int(1, 10)), dir: opt(oneOf(['down', 'up'])) }, rule: levelsIn },
  copyRoom: { fields: { roomId: int(1, 65535) } },
  paste: { fields: { templateId: nonNegId, x: int(0, 65535), y: int(0, 65535), z: level, rot: oneOf(ROTS) }, rule: (c) => (tileXY(c.x, c.y) ? null : 'off the map') },
  deconstruct: { fields: { ids: opt(ids), rect: opt(rect) }, rule: exactlyOne('ids', 'rect') },
  zone: {
    fields: { op: oneOf(ZONE_OPS), type: opt(oneOf(ZONE_TYPES)), rect: opt(rect), zoneId: opt(zoneId), preset: opt(id('zonePreset')) },
    rule: (c, s) => {
      if (c.op === 'new') { if (!c.type || !c.rect) return 'a new zone needs a type and a rectangle'; if (s.zones.length >= ZONE_MAX) return 'too many zones'; }
      else if (c.zoneId === undefined || c.zoneId === null) return 'needs a zone';
      if ((c.op === 'expand' || c.op === 'shrink') && !c.rect) return 'needs a rectangle';
      return null;
    },
  },
  zoneCfg: { fields: { zoneId, patch: zoneCfgPatch } },
  bill: { fields: { op: oneOf(BILL_OPS), bId, bill: billPayload } },
  role: { fields: { colId, primary: id('role'), secondary: opt(id('role')) }, rule: (c) => (c.secondary && c.secondary === c.primary ? 'second role must differ' : null) },
  prio: { fields: { colId, work: oneOf(WORK_IDS), p: int(0, 4) } },
  sched: { fields: { colId, hours } },
  soldier: { fields: { colId, on: bool } },
  draft: { fields: { colIds, on: bool } },
  // Z2 (7.4 C3 v3): an order goes to drafted colonists (colIds) or to a squad (squad, with voxel pts for station
  // and patrol, 1-4 of them)
  order: {
    fields: { colIds: opt(colIds), squad: opt(int(1, 9)), kind: oneOf([...ORDER_KINDS, ...SQUAD_ORDER_KINDS]), target: opt(target), pts: opt(voxels) },
    rule: (c) => (c.squad !== undefined && c.squad !== null
      ? (c.colIds !== undefined ? 'needs colIds or squad' : (c.kind === 'station' || c.kind === 'patrol') && !(c.pts && c.pts.length) && !c.target ? 'needs points' : null)
      : c.colIds === undefined ? 'needs colIds or squad' : SQUAD_ORDER_KINDS.includes(c.kind) ? 'that order is for a squad' : (c.kind === 'hold' || c.kind === 'retreat') || c.target ? null : 'needs a target'),
  },
  squad: { fields: { id: int(1, 9), uniform: opt(objectOf), sched: opt((v) => (Array.isArray(v) && v.length === 4 && v.every((n) => isInt(n) && n >= 0 && n <= 10) ? null : 'must be 4 season counts 0-10')), name: opt(text(40)), add: opt(ids), remove: opt(ids) } },
  alert: { fields: { level: oneOf(['peace', 'muster', 'shelter']) } },
  office: { fields: { id: (v) => (typeof v === 'string' && ID_RE.test(v) ? null : 'must be an office id'), colId: opt(colId) } },
  stockTarget: { fields: { k: id('item'), m: opt(matId), n: int(0, 9999) } },
  petition: { fields: { visitorId: nonNegId, accept: bool } },
  births: { fields: { on: bool } },
  laws: { fields: { on: bool } },
  warden: { fields: { colId: opt(colId) } },
  law: { fields: { law: id('law'), opt: (v) => (typeof v === 'string' && ID_RE.test(v) ? null : 'must be an option id') } },   // City C3.4
  petitionSteward: { fields: { on: bool } },        // City C3.3: let the Steward answer petitions
  quell: { fields: { cid: (v) => (typeof v === 'string' && v.length > 0 && v.length <= 48 ? null : 'must be a circle id') } },   // City C3.6
  speech: { fields: {} },                           // City C3.6
  bargain: { fields: { cid: (v) => (typeof v === 'string' && v.length > 0 && v.length <= 48 ? null : 'must be a circle id'), how: oneOf(['petition', 'office', 'gift']), pid: opt(nonNegId) } },   // City C3.5
  prioritise: { fields: { colId, target, work: oneOf(WORK_IDS) } },
  forbid: { fields: { ids: opt(ids), rect: opt(rect), on: bool }, rule: exactlyOne('ids', 'rect') },
  upgrade: { fields: { bId } },
  assign: { fields: { bId, colId: (v, s) => (v === null ? null : colId(v, s)) } },
  outfit: { fields: { colId, outfit: id('outfit') } },
  research: { fields: { tech: id('tech') } },
  letter: { fields: { id: nonNegId, choice: int(0, 9) } },
  trade: { fields: { visitId: nonNegId, buy: goods, sell: goods } },
  caravan: { fields: { colIds, goods, town: id('town') } },
  garrison: { fields: { colId, bId } },
  vigil: { fields: { colId, bId } },
  feast: { fields: { roomId: int(1, 65535) } },
  // Stage T (docs/TAVERN.md 4.2): the tavern location; appliers in colony/tavern.js installTavern
  tavDefine: { fields: { at: int(0, 0x7fffffff), name: opt(text(24)) } },
  tavName: { fields: { loc: int(1, 65535), name: text(24) } },
  tavRule: { fields: { loc: int(1, 65535), rule: oneOf(['open', 'perform', 'drunk', 'rent', 'hours']), value: int(0, 9) } },
  tavPost: { fields: { loc: int(1, 65535), post: oneOf(['keeper', 'perf']), colId, on: opt(bool) } },
  tavRoom: { fields: { loc: int(1, 65535), at: int(0, 0x7fffffff), on: opt(bool) } },
  // T.4: appliers in colony/festivals.js installFestivals (tavNight) and colony/visitors.js installVisitors (request)
  tavNight: { fields: { loc: int(1, 65535) } },
  request: { fields: { visitorId: nonNegId, button: oneOf(['yes', 'resident', 'hire', 'join', 'notnow']) } },
  // City C6.5: send a squad on an expedition; applier in colony/expeditions.js installExpeditions
  expedition: { fields: { kind: (v) => (isInt(v) && v >= 0 && v <= 63) || (typeof v === 'string' && ID_RE.test(v)) ? null : 'must be an expedition kind',
    site: opt(int(0, 65535)), beast: opt(int(0, 65535)), ids: opt(ids), squad: opt(int(1, 9)) } },
  // City C6.4: vassals and independence; appliers in colony/index.js (colony/vassals.js declareFree, takeVassal)
  declareFree: { fields: {} },
  takeVassal: { fields: { civ: int(0, 65535), beaten: opt(bool) } },
  // City C6.8: propose a pact, offer war terms, or declare free; applier in colony/index.js
  pact: { fields: { civ: int(0, 65535), act: oneOf(['propose', 'terms', 'free']), pact: opt((v) => typeof v === 'string' && ID_RE.test(v) ? null : 'must be a pact id'), how: opt(oneOf(['peace', 'tributeIn', 'tributeOut'])) } },
  // City C9.2: set a timer's hours, a counter's N or a pulse mode; applier in world/mechanisms.js installMechanisms
  mechset: { fields: { bId, every: opt(int(1, 24)), count: opt(int(1, 99)), mode: opt(oneOf([1, 2])) } },
  // C9.6: pull or set a lever, link a part to a source (to: null unlinks); appliers in world/mechanisms.js installMechanisms
  lever: { fields: { bId, mode: opt(oneOf([0, 1, 2])) } },
  link: { fields: { bId, to: opt(bId) } },
  // City C1.7 / v0.5.3: Settings > Threats. A switch { key, on } (an arrival class) or a cap { key: 'pop' | 'strict', n };
  // applier in threat/arrivals.js installArrivalCommand (s.st.sw, read by the planner and people/family.js)
  arrivalSet: { fields: { key: oneOf([...ARRIVAL_SWITCHES, 'pop', 'strict']), on: opt(bool), n: opt(int(20, 200)) },
    rule: (c) => (ARRIVAL_SWITCHES.includes(c.key) ? (c.on === undefined || c.n !== undefined ? 'arrivalSet: a switch takes on' : null)
      : (c.n === undefined || c.on !== undefined ? 'arrivalSet: a cap takes n' : null)) },
  // City C7.3: travel to another district of the city; applier (a no-op marker) in city/switch.js
  goDistrict: { fields: { to: int(1, 65535) } },
  // City C7.5: found a district (a party of 4-12 and goods leave this hold); applier in core/setup.js
  foundDistrict: { fields: { rx: int(0, 65535), ry: int(0, 65535), to: int(2, 65535), ids: (v) => (Array.isArray(v) && v.length >= 4 && v.length <= 12 && v.every((x) => isInt(x) && x > 0) ? null : 'ids must be 4-12 colonist ids'), goods: (v) => (Array.isArray(v) && v.length <= 64 && v.every((g) => Array.isArray(g) && typeof g[0] === 'string' && isInt(g[1]) && g[1] > 0) ? null : 'goods must be [kind, n] pairs') } },
  // City C7.4: a depot's send list (item kinds; replaces the list); applier in work/depot.js
  depotSend: { fields: { kinds: (v) => (Array.isArray(v) && v.length <= 64 && v.every((k) => typeof k === 'string' && ID_RE.test(k)) ? null : 'kinds must be a list of item kinds') } },
  // ---- v0.8 MED (medicine) ----
  // Set or clear Quarantine on a hospital room (room: its id); applier in people/disease.js installMedicine (MEDICINE2)
  roomCfg: { fields: { room: int(1, 65535), quarantine: opt(bool) } },
  // ---- v0.8 TRD (trade depot and haggling) ----
  // Mark n of an item (material m) to bring to the visit's trade depot (n 0 drops it); applier in work/tradedepot.js (TRADE2)
  depotBring: { fields: { visitId: nonNegId, k: id('item'), m: opt((v) => (typeof v === 'string' && (ID_RE.test(v) || !mixId(v)) ? null : 'must be a material id')), n: int(0, 9999) } },
  // Ask a visiting caravan for a better deal by pct percent; applier in colony/haggle.js (TRADE2)
  haggle: { fields: { visitId: nonNegId, pct: oneOf([5, 10, 20]) } },
  // ---- v0.8 FARM (animals and farming) ----
  // A tame animal's role (pet of col, pack with hauler col, plough grow zone `zone`, guard, none); applier in
  // animals/roles.js installRoles (FARM2). penCfg: a pen's Breed / No breeding and its cap (0 = no cap).
  animalRole: { fields: { animal: int(1, 65535), role: oneOf(['none', 'pet', 'pack', 'plough', 'guard']), col: opt(int(1, 65535)), zone: opt(int(1, 65535)) } },
  penCfg: { fields: { zoneId: int(1, 65535), breed: opt(bool), cap: opt(int(0, 40)) } },
  // ---- v0.8 MIL (military depth) ----
  // A defence plan: add (name?), edit (id, name?, row [q squad 0-9 (0 civilians), station kind, ref id], auto?), remove (id);
  // defAlert raises plan `plan` (null stands it down). Appliers in defence/plans.js installPlans (MIL2). warAnimal: train a
  // tame dog or wolf at the kennel and give it to squad `squad` (0 none); applier in animals/war.js installWar (MIL2).
  defPlan: { fields: { op: oneOf(['add', 'edit', 'remove']), id: opt(int(1, 9999)), name: opt(text(24)), auto: opt(bool),
    row: opt((v) => (Array.isArray(v) && v.length === 3 && isInt(v[0]) && v[0] >= 0 && v[0] <= 9 && typeof v[1] === 'string' && v[1].length <= 12 && isInt(v[2]) && v[2] >= 0 ? null : 'must be [squad, station, ref]')) },
    rule: (c) => (c.op !== 'add' && c.id === undefined ? 'needs a plan id' : null) },
  defAlert: { fields: { plan: opt(int(1, 9999)) } },
  warAnimal: { fields: { animal: int(1, 65535), squad: opt(int(0, 9)) } },
  // ---- v0.8 LIT (wall-mounted lights) ----
  // Hang wall light `def` (a structure row with mount 'wall') on the wall voxel (x, y, z), on its face `face` (0 north,
  // 1 east, 2 south, 3 west: the open side it lights); applier in tools/wallmount.js (LIGHTS2)
  wallMount: { fields: { def: id('structure'), x: int(0, 65535), y: int(0, 65535), z: level, face: oneOf(ROTS) }, rule: (c) => (tileXY(c.x, c.y) ? null : 'off the map') },
  // ---- v0.8 BRG (bridges over water) ----
  // Plan a bridge from bank (x0, y0) across the water to bank (x1, y1) on level z in wood, stone or metal; take one down
  // (id: the bridge, or bId: one of its decks). Appliers in work/bridges.js installBridges (BRIDGES2).
  bridgePlan: { fields: { x0: int(0, 65535), y0: int(0, 65535), x1: int(0, 65535), y1: int(0, 65535), z: level, mat: oneOf(['wood', 'stone', 'metal']) },
    rule: (c) => (tileXY(c.x0, c.y0) && tileXY(c.x1, c.y1) ? null : 'off the map') },
  bridgeTake: { fields: { id: opt(int(1, 0x7fffffff)), bId: opt(nonNegId) }, rule: (c) => (c.id === undefined && c.bId === undefined ? 'needs a bridge or a deck' : null) },
  // ---- v0.12.1 (roofs) ----
  // Take the roof off an area (on: false: a built roof at once, rock by a miner from below) or put it back (on: true).
  // tiles: these voxels instead of an area (a whole room, undo). Applier in work/roofing.js.
  roof: { fields: { on: bool, rect: opt(rect), tiles: opt(ids) }, rule: exactlyOne('rect', 'tiles') },
  // ---- v0.8 ZON (allowed areas) ----
  // Allowed areas (AREAS2): new / rename / delete / clear an area, paint (on) or erase a rectangle of it on rect.z, assign
  // colonists (colIds), a tame animal or a pen group to area id (0 Anywhere), Everyone inside on / off. Applier in
  // world/areas.js installAreas.
  area2: { fields: { op: oneOf(['new', 'rename', 'delete', 'clear', 'paint', 'assign', 'animal', 'pen', 'inside']), id: opt(int(0, 8)), name: opt(text(24)),
    rect: opt(rect), on: opt(bool), colIds: opt(colIds), animal: opt(int(1, 0x7fffffff)), zoneId: opt(int(1, 65535)) },
    rule: (c) => (c.op === 'paint' && !c.rect ? 'paint needs a rectangle' : c.op === 'assign' && !c.colIds ? 'assign needs colonists' : c.op === 'animal' && !c.animal ? 'needs an animal'
      : c.op === 'pen' && !c.zoneId ? 'needs a pen' : ['rename', 'delete', 'clear', 'paint'].includes(c.op) && !c.id ? 'needs an area' : null) },
  // ---- v0.8 ENG (Engrave and Prospect) ----
  // Mark (add) or clear the Engrave order on the rock walls and floors of rect (its z on a map with levels), or the Prospect
  // order on its rock. Appliers in work/engrave.js and work/prospect.js (ENGRAVE2).
  engrave: { fields: { rect, add: bool } },
  prospect: { fields: { rect, add: bool } },
  // ---- v0.8 FSH (fishing and the early-food advisor) ----
  // Mark (add) or clear the Fishing spot on the fishable water tiles of rect (its z on a map with levels). Applier in
  // work/fishing.js (FISH2).
  fish2: { fields: { rect, add: bool } },
  // ---- v0.9 WSH (deeper workshops) ----
  // Repair worn gear on / off (op 'auto'), or a workshop's repair bill on / off (op 'bill', bId). Applier in work/repair.js
  // installWorkshop2 (WORKSHOP2).
  wsh2: { fields: { op: oneOf(['auto', 'bill']), on: bool, bId: opt(nonNegId) }, rule: (c) => (c.op === 'bill' && c.bId === undefined ? 'needs a workshop' : null) },
  // ---- v0.9 ECO (trade and economy) ----
  // The Treasury: mark item k for export keeping `keep` at home (-1 drops it), set the auto-sell limit n (coins a visit),
  // or move n coffer coins to coin stacks by the Treasury chest. Applier in colony/economy.js installEconomy (ECON2).
  econ: { fields: { op: oneOf(['export', 'auto', 'vault']), k: opt(id('item')), keep: opt(int(-1, 9999)), n: opt(int(0, 99999)) },
    rule: (c) => (c.op === 'export' && (!c.k || c.keep === undefined) ? 'export needs goods and keep' : c.op !== 'export' && c.n === undefined ? 'needs n' : null) },
  // ---- v0.9 GOL (hold-wide goals) ----
  // Pin or unpin a hold goal (js/data/goals.js id). Applier in colony/goals.js installGoals2 (GOALS2).
  gol2: { fields: { op: oneOf(['pin', 'unpin']), id: text(48) } },
  // ---- v0.9 FLU (liquid physics polish) ----
  // Mark a flooded area for draining (the bucket line bails it; pumps with their intake there are listed), or clear the
  // marks a rect touches (undrain). Applier in world/fluids2.js installFluids2 (FLUIDS2).
  flu2: { fields: { op: oneOf(['drain', 'undrain']), rect: rect } },
  rebuildSet: { fields: { on: bool } },   // v0.9.8: rebuild destroyed buildings (work/rebuild.js)
  // ---- v0.9 HEAT (heat and temperature you can manage) ----
  // Set fire bId's mode: 'on' Keep lit, 'cold' Only when cold, 'off'. Applier in world/temperature.js installHeat2 (HEAT2).
  heat2Mode: { fields: { bId: nonNegId, mode: oneOf(['on', 'cold', 'off']) } },
  // ---- v0.10.1 MEC (sensors) ----
  // Set sensor bId: at = its threshold, dir = the side it is on at, act = what its targets do while it is on. Applier in
  // world/sensors.js installSensors.
  setSensor: { fields: { bId: nonNegId, at: opt(int(-99, 999)), dir: opt(oneOf(['above', 'below'])), act: opt(oneOf(['open', 'close', 'lock', 'run', 'stop', 'ring'])) } },
  // ---- v0.10.2 PIPE (pipes, valves, steam) ----
  // One command for the pipe layer. lay: a path of voxels in a material (holds: what for); route: the way between two machines, laid
  // at once; take: a path; flush, mend, lag, relief: the network at voxel i or machine bId; valve, grille, fan: set one. Applier in
  // world/pipes.js installPipes.
  pipe: { fields: { op: oneOf(['lay', 'route', 'take', 'flush', 'mend', 'lag', 'relief', 'valve', 'grille', 'fan']), path: opt(pipePath), mat: opt(id('material')),
    holds: opt(oneOf(['water', 'steam', 'air'])), i: opt(int(0, 0x7fffffff)), bId: opt(nonNegId), from: opt(nonNegId), to: opt(nonNegId),
    set: opt(oneOf(['open', 'shut', 'over', 'draw', 'push'])), at: opt(int(10, 95)), depth: opt(int(0, 7)) },
    rule: (c) => ((c.op === 'lay' || c.op === 'take') && !c.path ? 'needs a path' : c.op === 'route' && (c.from === undefined || c.to === undefined) ? 'needs two machines'
      : ['valve', 'grille', 'fan'].includes(c.op) && c.bId === undefined ? 'needs a machine' : null) },
  // ---- v0.10.3 THROW (using mixtures) ----
  // mixUse: colId throws the flask of `key` they carry at a tile or a target, or drinks (gives to `to`) a potion of `key` from
  // stock. engineLoad: engine bId shoots mixture `mix` (null: plain shot). mixRule: carers give healing potions unasked.
  // A squad's kit takes flask and coat through `squad` (uniform). Appliers in threat/mixuse.js installMixUse.
  mixUse: { fields: { how: oneOf(['drink', 'throw']), colId, key: text(80), at: opt(tile), to: opt(mixTarget) },
    rule: (c) => (c.how === 'throw' && !c.at && !c.to ? 'needs a place or someone' : null) },
  engineLoad: { fields: { bId: nonNegId, mix: opt(text(80)) } },
  mixRule: { fields: { on: bool } },
  // ---- v0.10.3 SAFE (nobody shut in) ----
  // Get someone who is shut in out now: the way is marked, barred doors on it open; applier in work/escape.js installEscape
  rescue: { fields: { colId } },
  // ---- v0.11 ELEC (current) ----
  // motor: fit one to machine id (on) or take it off. wire: lay a wire between machines a and b; unwire: take it away (b left out:
  // every wire of a). breaker: set the breaker of the circuit machine id is on. currentorder: who machine id comes with when there is
  // too little ('safety', 'food', 'work'; null: as it was made). Appliers in world/current.js installCurrent.
  motor: { fields: { id: nonNegId, on: bool } },
  wire: { fields: { a: nonNegId, b: nonNegId } },
  unwire: { fields: { a: nonNegId, b: opt(nonNegId) } },
  breaker: { fields: { id: nonNegId } },
  currentorder: { fields: { id: nonNegId, to: opt(oneOf(['safety', 'food', 'work'])) } },
  // ---- v0.11 AUTO (the control desk) ----
  // rule: at desk `desk` add a rule (no id), change rule id, move it to place `at` (0 the top), or take it away (id alone, or rule
  // null). A rule: { id?, on?, when: [{ src, op, v?, not? }] (1 or 2), join?, then: { dst, act, v? }, hold? }, described at the top of
  // world/control.js; whether it fits the hold is setRule's to say. Applier in world/control.js installControl.
  dropCopy: { fields: { templateId: nonNegId } },   // forget a copied room
  rule: { fields: { desk: nonNegId, id: opt(int(1, 0x7fffffff)), rule: opt(ruleShape), at: opt(int(0, CTL.max - 1)) },
    rule: (c) => ((c.id === undefined || c.id === null) && !c.rule ? 'needs a rule' : null) },
  // ---- v0.11 COLD (heater, chiller) ----
  // aim: heater or chiller `id` keeps its room at `to` C (kept inside what it can do); turn: a chiller cools its other side.
  // Applier in world/climate.js installClimate.
  aim: { fields: { id: nonNegId, to: opt(int(-60, 90)), turn: opt(bool) } },
  // ---- v0.11 CHEM (canisters, the sprayer) ----
  // load: machine or wall `id` gets a canister of mixture `key` (null: nothing any more), and is kept loaded unless keep is false.
  // spray: sprayer `id` sprays now; sure: a person held the button, so it may catch our own people or start a fire. Appliers in
  // colony/chemistry.js installChemistry.
  load: { fields: { id: nonNegId, key: opt(text(80)), keep: opt(bool) } },
  spray: { fields: { id: nonNegId, sure: opt(bool) } },
});
export const COMMAND_NAMES = Object.freeze(Object.keys(COMMANDS));

/** null when valid, else the reason (shown as a toast). */
export function validateCommand(s, cmd) {
  if (!cmd || typeof cmd !== 'object') return 'not a command';
  const spec = COMMANDS[cmd.t];
  if (!spec) return `unknown command ${cmd.t}`;
  for (const k of Object.keys(cmd)) if (k !== 't' && !(k in spec.fields)) return `${cmd.t}: unexpected field ${k}`;
  for (const [k, check] of Object.entries(spec.fields)) {
    const r = check(cmd[k], s, cmd);
    if (r) return `${cmd.t}.${k}: ${r}`;
  }
  return spec.rule ? spec.rule(cmd, s) : null;
}

// ---- Appliers ---------------------------------------------------------------------------------
const appliers = new Map();
/** Owner systems plug in: fn(s, cmd) -> { ok: true, ...result } | { ok: false, reason }. */
export function registerApplier(name, fn) {
  if (!(name in COMMANDS)) throw new Error(`commands: unknown command ${name}`);
  appliers.set(name, fn);
}
export const hasApplier = (name) => appliers.has(name);
export function resetAppliers() { appliers.clear(); }

/**
 * Validate and apply one command (between ticks). Returns { ok, reason?, stub? }.
 * `log`, when given, receives [s.tick, cmd] for every accepted command (determinism tool).
 */
export function applyCommand(s, cmd, log = null) {
  const reason = validateCommand(s, cmd);
  if (reason) return { ok: false, reason };
  if (log) log.push([s.tick, JSON.parse(JSON.stringify(cmd))]);
  const fn = appliers.get(cmd.t);
  if (!fn) return { ok: true, stub: true };
  const r = fn(s, cmd) || { ok: true };
  return r;
}

/** Map area guard for UI previews: the number of tiles a rect covers (validators keep it inside the map). */
export const rectTiles = (r) => (Math.abs(r.x1 - r.x0) + 1) * (Math.abs(r.y1 - r.y0) + 1);
export const MAX_RECT_TILES = () => N;
