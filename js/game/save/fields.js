// Entity field lists for the EC2 ENTITIES section (owner A; doc 11.3, contract C10).
//
// Entities travel as positional rows in schema field order (schema.js FIELDS, C2), with the field
// names written once per kind in the blob (`fl`), so a later build that appends fields (or a
// migration that renames one) still reads an older save by name. Movers' paths are NOT in the rows:
// they go to the binary RUNTIME section as u16 tile lists (save/rtsave.js).
//
// Item stacks are one flat int array (the bulk of a late save):
//   per slot: -1 for a free slot, else  k, m, q, n, x, y, hp, f, age   (k and m index `strs`; m -1 = null)
//   plus a side table `xs` of [id, { field: value }] for every other field that is not at its default
//   (name, maker, and any field added to the Stack schema later).

import { FIELDS, toRow, fromRow, fromPlain, make } from '../core/schema.js';

/** Entity kinds whose rows carry a path field that the RUNTIME section holds instead. */
export const PATH_KINDS = Object.freeze({ col: 'col', anim: 'anim', foes: 'foes' });
export const ITEM_FLAT = Object.freeze(['k', 'm', 'q', 'n', 'x', 'y', 'hp', 'f', 'age']);
const ITEM_W = ITEM_FLAT.length;

/** Field names per kind, as written in the blob. */
export function fieldLists() {
  const o = {};
  for (const k of Object.keys(FIELDS)) o[k] = FIELDS[k].map((f) => f.name);
  return o;
}

// Trailing fields at their default are left off a row (fromRow and entitiesOf fill them back in),
// which roughly halves a late save's building rows (finished walls carry no need, bills or owner).
const DEFAULTS = {};
function defaultsOf(kind) {
  if (!DEFAULTS[kind]) DEFAULTS[kind] = toRow(kind, make(kind)).map((v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v));
  return DEFAULTS[kind];
}
const emptyLike = (v, d) => (Array.isArray(v) ? v.length === 0 && d === '[]' : v.constructor === Object && d === '{}' && Object.keys(v).length === 0);
function isDefault(v, d) {
  if (v === null || typeof v !== 'object') return v === d;
  return typeof d === 'string' && emptyLike(v, d);
}

/**
 * A row for JSON.stringify straight away (snapshot): json fields are referenced, not cloned, since
 * the row is serialised before the sim runs again. Typed arrays become plain arrays; paths are
 * written by RUNTIME. Values are the same as schema.toRow's.
 */
function fastRow(spec, e) {
  const r = new Array(spec.length);
  for (let i = 0; i < spec.length; i++) {
    const f = spec[i], v = e[f.name];
    if (v === null || v === undefined) r[i] = null;
    else if (f.type === 'path') r[i] = { tiles: Array.from(v.tiles), i: v.i };
    else if (ArrayBuffer.isView(v)) r[i] = Array.from(v);
    else r[i] = v;
  }
  return r;
}

/** Rows of one collection (paths blanked for PATH_KINDS: RUNTIME carries them; trailing defaults trimmed). */
export function rowsOf(kind, list) {
  const pi = PATH_KINDS[kind] ? FIELDS[kind].findIndex((f) => f.name === 'path') : -1;
  const dflt = defaultsOf(kind), spec = FIELDS[kind];
  return list.map((e) => {
    if (e === null) return null;
    const r = fastRow(spec, e);
    if (pi >= 0) r[pi] = null;
    let n = r.length;
    while (n > 1 && (n - 1 === pi || isDefault(r[n - 1], dflt[n - 1]))) n--;
    if (n < r.length) r.length = n;
    return r;
  });
}

/**
 * Rows back to entities. `names` is the field list the blob was written with (null: the current one).
 * Fields the blob lacks take their defaults; fields the current schema lacks are dropped.
 */
export function entitiesOf(kind, rows, names = null) {
  if (!names) return rows.map((r) => fromRow(kind, r));
  const cur = FIELDS[kind].map((f) => f.name);
  const same = names.length <= cur.length && names.every((n, i) => n === cur[i]);
  if (same) return rows.map((r) => fromRow(kind, r));
  return rows.map((r) => {
    if (r === null) return null;
    const o = {};
    for (let i = 0; i < names.length && i < r.length; i++) o[names[i]] = r[i];
    return fromPlain(kind, o);
  });
}

// ---- Item stacks -----------------------------------------------------------------------------
const ITEM_DEFAULTS = () => make('items');
const SIDE_FIELDS = () => FIELDS.items.map((f) => f.name).filter((n) => n !== 'id' && !ITEM_FLAT.includes(n));

/** s.items -> { strs, a, xs } (deterministic: the string table is in first-use order). */
export function packItems(items) {
  const strs = [], at = new Map();
  const sid = (v) => { if (v === null || v === undefined) return -1; let k = at.get(v); if (k === undefined) { k = strs.length; strs.push(v); at.set(v, k); } return k; };
  const a = [], xs = [];
  const side = SIDE_FIELDS(), d = ITEM_DEFAULTS();
  for (let id = 0; id < items.length; id++) {
    const it = items[id];
    if (it === null) { a.push(-1); continue; }
    a.push(sid(it.k), sid(it.m), it.q, it.n, it.x, it.y, it.hp, it.f ? 1 : 0, it.age);
    let extra = null;
    for (const n of side) {
      const v = it[n];
      if (v !== d[n] && !(v === undefined)) { (extra || (extra = {}))[n] = v; }
    }
    if (extra) xs.push([id, extra]);
  }
  return { strs, a, xs };
}
/** { strs, a, xs } -> s.items (Stack objects with ids = index). */
export function unpackItems(p) {
  const out = [], { strs, a } = p;
  let o = 0;
  while (o < a.length) {
    if (a[o] === -1) { out.push(null); o++; continue; }
    const id = out.length;
    const e = make('items', { id, k: strs[a[o]], m: a[o + 1] < 0 ? null : strs[a[o + 1]], q: a[o + 2], n: a[o + 3], x: a[o + 4], y: a[o + 5], hp: a[o + 6], f: a[o + 7] === 1, age: a[o + 8] });
    out.push(e);
    o += ITEM_W;
  }
  for (const [id, extra] of p.xs || []) {
    const e = out[id];
    if (!e) continue;
    for (const n of Object.keys(extra)) if (n in e) e[n] = extra[n];
  }
  return out;
}

// ---- v0.8 MED (medicine) ----
// No codec change: the MEDICINE2 fields live in json fields that travel whole. On col.hp (C2 json): wounds of kind
// 'fracture' with set (0/1), sa (the age it was set at) and crooked; w.ib (internal bleeding), w.op (operated);
// hp.illness.known (0/1), hp.inc { id, at } (incubating), hp.qb (the bed held before quarantine), hp.immune [ids],
// hp.crooked [parts], hp.tc (the last chat tick read). On s.colony: med { v: 1, quarantine: [roomId], at: [tile], lt }.
export const MED_JSON_FIELDS = Object.freeze({ hp: ['inc', 'qb', 'immune', 'crooked', 'tc'], wound: ['set', 'sa', 'crooked', 'ib', 'op'], colony: ['med'] });

// ---- v0.8 GEM (gems and magma) ----
// Item field `set` (optional; js/game/core/schema.js items, default null): the gem settings of a finished piece,
// [[gemMat, gemQuality], ...] (docs/FEATURES-v08.md F3). It travels in the item side table `xs` (packItems: only while
// not null), so a hold with no set piece saves exactly as before; core/state.js leaves it out of the hash while null.
// Carried and worn pieces keep it (work/items.js take and put, work/outfit.js). On s.colony: rich { v: 1, p: [[voxel,
// deposit, left]] } (js/game/world/richveins.js; whole json, lazily).
export const GEM_ITEM_FIELDS = Object.freeze(['set']);
export const GEM_JSON_FIELDS = Object.freeze({ colony: ['rich'] });

// ---- v0.8 TRD (trade depot and haggling) ----
// No codec change: s.colony.trade is a json record that travels whole. A visit made while TRADE2 is on carries (plain JSON,
// docs/FEATURES-v08.md F4): depot (the trade depot's building id, or -1), road ([start voxel, ...path voxels]), arr (the tick
// it reaches the depot), wn (walkers), lots ([[itemId, n]]: its stock laid out, forbidden), sale ([[itemId, n]]: the hold's
// goods laid out for it, forbidden), bring ([[k, m, n]]: the bring list), haggle ([tries, fails, pct]). Old visits have none.
export const TRD_VISIT_FIELDS = Object.freeze(['depot', 'road', 'arr', 'wn', 'lots', 'sale', 'bring', 'haggle']);

// ---- v0.8 FARM (animals and farming) ----
// No codec change: the FARM2 fields live in json that travels whole, made only while FARM2 is on (docs/FEATURES-v08.md
// F5). On s.colony: farm { v: 1, z: { <growZoneId>: { fert, irr, it [irrigated voxels], d, n tiles, h tiles reaped since the last fertility step (v0.8.1) } } (zone fields fert, irr),
// a: { <animId>: { r role, c owner colId, z plough zone, b last foe barked at, n, kind } } (animal fields role, owner),
// p: { <penId>: { breed 0/1, cap } } (pen fields breed, cap) } (js/game/world/plants.js, animals/roles.js, pens.js). On
// col.gear (C2 json): pack (the id of the pack mule walking with the hauler; absent otherwise).
export const FARM_JSON_FIELDS = Object.freeze({ colony: ['farm'], gear: ['pack'], zone: ['fert', 'irr'], anim: ['role', 'owner'], pen: ['breed', 'cap'] });

// ---- v0.8 MIL (military depth) ----
// No codec change: the MIL2 fields live in json that travels whole, made only while MIL2 is on (docs/FEATURES-v08.md F6).
// On s.colony.mil (people/draft.js): plans [[id, name, [[q, k, r]]]], pseq, auto, plan (the raised plan), ps
// [[q, k, r, [voxels], seq]] (its stations, resolved once), pr (the civilians' refuge voxel), ar [raid ids met by the auto
// alert], wa { <animId>: { w war 0/1, d days trained, q squad, n, k } } (animal fields war, squad; animals/war.js); a squad
// entry of mil.sq gains [6] = { mode, ammo, sleep } (the kit). On col.gear (C2 json): ammo [kind, n]. On a military order
// job: stb (the station building id; a plan crew).
export const MIL_JSON_FIELDS = Object.freeze({ mil: ['plans', 'pseq', 'auto', 'plan', 'ps', 'pr', 'ar', 'wa'], squad: ['kit'], gear: ['ammo'], anim: ['war', 'squad'], job: ['stb'] });

// ---- v0.8 NOB (nobles' demands and strange moods) ----
// No codec change: the NOBLES2 fields live in json that travels whole, made only while NOBLES2 is on (docs/FEATURES-v08.md
// F7). On s.colony.ember: claim (the claimed workshop's building id, -1 none), got ([n] fetched per demand row). On a
// mandate (s.colony.mandates): kinds 'item' and 'room' with gem (0/1), need (a room demand's need id), why (a REASONS id
// of js/data/nobles2.js). On s.colony.officeRec: nob { seen: [itemId], vday }. On s.colony.people: artD [[itemId, day,
// description]]. On a bill: mp (1 while a mood's claim pauses it). On s.realm: arts [[key, name, maker, hold, year]]
// (colony/legends.js recordRealmArt; save/realmstore.js realmArtsOf reads an older record with none as []).
export const NOB_JSON_FIELDS = Object.freeze({ ember: ['claim', 'got'], mandate: ['gem', 'need', 'why'], officeRec: ['nob'], people: ['artD'], bill: ['mp'], realm: ['arts'] });

// ---- v0.8 CAV (exploring the caverns) ----
// No codec change: the CAVERNS2 fields live in json that travels whole, made only while CAVERNS2 is on (docs/FEATURES-v08.md
// F8). On s.colony: ruins { v: 1, found [[key, day]], looted [key], seen [`${band}:${id}`] } (world/ruins.js; key =
// `${dormant kind}@${voxel}`). On s.colony.herd.cav: reach (1 once the Reach's dens were filled), flora2 (puffballs and
// mirebloom planted; animals/caverns.js seedCaverns2). Pristine meta dormant rows of a new hold: ruin_shrine, ruin_vault,
// ruin_camp, ruin_drowned, and 'sealed_barrow' for the Reach's barrows (older worlds: 'husk_barrow', read the same way).
export const CAV_JSON_FIELDS = Object.freeze({ colony: ['ruins'], herdCav: ['reach', 'flora2'] });

// ---- v0.9 CMB (better combat) ----
// No codec change: the COMBAT2 state is json that travels whole, made only while COMBAT2 is on. On s.colony: battles2
// { v: 1, n, open: [Rec], list: [Report] } (js/game/threat/battlelog.js). Armour wear is the item's existing hp (wear =
// 100 - hp; js/game/threat/wear.js), so worn pieces (col.gear.slots) carry no new field. Orders and flight use existing
// job fields (an order's mk 'c2r' or 'rt'; a 'cmb2Flee' need job).
export const CMB_JSON_FIELDS = Object.freeze({ colony: ['battles2'] });
// v0.9.4 W9-SHIP (optional, json): battles2.won (battles won, counted from v0.9.4); s.colony.wsh2.rs (workshops seen, each
// taking repairs from the start); a foe's st.rt (routed by morale), st.lt and st.sk (its tile and ticks there while
// routed) and st.bay (cornered: it fights on; js/game/threat/raiders.js routedStuck). Foes' st travels whole already.

// ---- v0.9 ECO (trade and economy) ----
// No codec change: the ECON2 state is json that travels whole, made only while ECON2 is on. On s.colony: econ { v: 1,
// dev [[fac, cat, dev]], exp [[k, keep]], auto, led [[season, in, out, mint, auto]] } (js/game/colony/economy.js). On a
// visit (s.colony.trade.visits[]): exb, aub (1 once its export / auto-sell bring rows were set), aus (coins auto-sold).
export const ECO_JSON_FIELDS = Object.freeze({ colony: ['econ'], visit: ['exb', 'aub', 'aus'] });

// ---- v0.9 FLU (liquid physics polish) ----
// No codec change: the FLUIDS2 state is json that travels whole in the world record, made only by a Drain order while
// FLUIDS2 is on and dropped again when the last mark clears. On s.colony.world: flu2 { drain [[z, x0, y0, x1, y1]] }
// (js/game/world/fluids2.js). Steam puffs are runtime only (never saved).
export const FLU_JSON_FIELDS = Object.freeze({ world: ['flu2'] });

// ---- v0.9 HEAT (heat and temperature you can manage) ----
// No codec change: the HEAT2 state is json that travels whole, made only on the first heat2Mode command while HEAT2 is on.
// On s.colony: heat2 { v: 1, m: [[bId, def, mode 'cold' | 'off', banked 0/1]] } (sorted by bId; js/game/world/fuel.js
// fireMode, temperature.js thermostatSystem). On col.gear (C2 json): wc (the tick before which a cold colonist does not
// dress for warmth again; people/needjobs.js dressWarmJob).
export const HEAT_JSON_FIELDS = Object.freeze({ colony: ['heat2'], gear: ['wc'] });

// ---- v0.9 ATM (atmospherics) ----
// No codec change: the ATMOS2 state is json that travels whole in the world record, made only by the room air step while
// ATMOS2 is on and a room has smoke or damp. On s.colony.world: atm2 { v: 1, rm [[first voxel, smoke, damp]] }
// (js/game/world/atmos2.js).
export const ATM_JSON_FIELDS = Object.freeze({ world: ['atm2'] });

// ---- v0.9.9 TREE (the branching tree and learning by doing) ----
// No codec change: what the hold understands is json that travels whole, made on the first tick. On s.colony: know2
// { v: 1, u: { <tech>: 0-1000 }, n: { <tech>: [count x 100 per learn row] }, src: [[tech, from, label or learn row, amount,
// day]] (capped), bank?: { day, lore, done [tech], part [tech] } (an old hold's lore, turned into a head start) }. A known
// technology keeps only its src rows (js/game/colony/knowledge.js).
export const TREE_JSON_FIELDS = Object.freeze({ colony: ['know2'] });

// ---- v0.10.1 MEC (machines) ----
// No codec change: json that travels whole in the world record. In s.colony.world.mech: a sensor [id, on 0/1, at, dir (1 above,
// 0 below), act (SENSOR_ACTS index)], a treadwheel [id, walked 0/1], a gate waiting for someone to step out of it
// [id, mode, wanted mode], a fan or lamp held still [id, 2]. On s.colony.world: mech2 { v: 1, a [[bId, source]] links made by
// themselves, x [bId] parts the player unlinked, sh [[gateId, since tick, told 0/1]] gates with people shut behind them,
// rg [[bellId, tick]] last letters, bell: 1 while a bell holds the alert, told: 1 after the first automatic link's letter }.
export const MECH2_JSON_FIELDS = Object.freeze({ world: ['mech2'] });

// ---- v0.10.2 PIPE (pipes, tanks, valves, steam) ----
// No codec change: json that travels whole, made with the first piece of pipe or tank. On s.colony: pipes (where they lie; it
// changes when something is built or breaks) and pipeNets (what they hold; it changes while they run), both described at the top of
// js/game/world/pipes.js. On a building: steam { fuel, lit, p, warn, s? }, a boiler's fire (core/schema.js), which used to be lost.
export const PIPE_JSON_FIELDS = Object.freeze({ colony: ['pipes', 'pipeNets'], bld: ['steam'] });

// ---- v0.10.3 MIX (mixtures) ----
// No codec change: json that travels whole, made once the hold knows Mixtures. On s.colony: alch { v: 1,
// book: [key] (the mixtures the hold knows, oldest first), bad: [key] (those that spoil), st: 1 once the first recipes were
// given } (js/game/colony/alchemy.js). A key is 'base+ingredient[+ingredient]' and sits in a stack's own `m` (its material) on
// the four items potion, flask, coated and vessel; a bill of one carries ingredients: { mix: key }; its craft toil, mix.
export const MIX_JSON_FIELDS = Object.freeze({ colony: ['alch'], bill: ['ingredients'] });

// ---- v0.10.3 THROW (mixtures at work) ----
// No codec change: json that travels whole, made when a mixture is first used. On anyone's hp (a colonist, a
// foe, an animal, a guest's plain copy): mx [[effect, until, strength, held 0/1, key, by, from, hop x, hop y]], mxT the tick a
// thrower may throw again; on an animal's hp: mxSt, the mind it goes back to. On a colonist's gear: flask and coat, the bundles
// a soldier carries. On a foe's st: mix [key, n], the flask it brought. On a squad's kit: flask, coat (keys). On s.colony: alchw
// { v: 1, seq, on, fl (in the air), cl (clouds), li (lights), ch (cold), ice, load (engine -> key), mag (engine -> bundle), own,
// noHeal } (js/game/threat/mixstate.js, alchfight.js). On an open battle record: mx [[name, times]].
export const THROW_JSON_FIELDS = Object.freeze({ colony: ['alchw'], hp: ['mx', 'mxT', 'mxSt'], gear: ['flask', 'coat'], st: ['mix'] });

// ---- v0.10.3 SAFE (nobody shut in) ----
// No codec change: json that travels whole, made when someone is cut off from the hold and dropped when the last is home. On
// s.colony: cut { v: 1, p: [[colId, since tick, 1 once the player ordered it, next try tick]], all: 1 when the whole band stands
// off the hold's ground } (js/game/work/escape.js). A 'getout' job keeps its way in its one toil: { t: 'getout', p: [tile], st }.
export const SAFE_JSON_FIELDS = Object.freeze({ colony: ['cut'] });

// ---- v0.11 ELEC (dynamos, wire, accumulators, motors) ----
// No codec change: json that travels whole, made with the first electric machine or motor. On s.colony: current { v: 1, n (counts
// what changes the circuits), k (counts what changes who runs), t: tick the accumulators were last reckoned up, d: 0-2 work it out
// again, w: [[a, b, first voxel, steps 'nesWud', auto 0/1]], o: [[bId, order]], x: [bId] left alone, s: [[bId, stored x 600,
// units an hour in or out]], p: [[bId, percent]], i: [bId] idle dynamos, f: [bId] flooded, c: [[lowest bId, cut 0-2, hours short,
// hours enough, hours over, told bits, made, asked]], auto: 1 after the first letter } (js/game/world/current.js). On a building:
// motor 1 (core/schema.js).
export const ELEC_JSON_FIELDS = Object.freeze({ colony: ['current'], bld: ['motor'] });

// ---- v0.11 AUTO (the control desk) ----
// No codec change: json that travels whole in the world record, made with a desk's first rule. On s.colony.world: ctl { v: 1, nx: the
// next rule id, d: [[deskId, [rule]]], st: [[ruleId, on, since tick, told tick, condition 1 met, condition 2 met, fits]], h: [[bId * 2
// (+ 1: its number), ruleId, on, put to, was]] what the desks hold, lost: [[voxel, [rule]]] the rules of desks that were destroyed }.
// The shape of a rule, and `gone` [def, x, y, z] in one whose machine went, are described at the top of js/game/world/control.js.
export const AUTO_JSON_FIELDS = Object.freeze({ world: ['ctl'] });

// ---- v0.11 COLD (heater, chiller, grow lamp, compressor) ----
// No codec change: json that travels whole, made with the first of the four and dropped with the last. On s.colony: climate { v: 1,
// m: [[bId, number set (C), percent of its current at the last look, how far it has come up (0-100; a lamp: its light), 0 at work |
// 1 at its number | 2 nothing it can do, 1 once a chiller has settled which way it faces]] } by bId (js/game/world/climate.js).
export const COLD_JSON_FIELDS = Object.freeze({ colony: ['climate'] });

// ---- v0.11 CHEM (canisters, the sprayer) ----
// No codec change: json that travels whole, made with the first canister asked for. On s.colony: chem { v: 1, l: [[bId, the mixture in
// it | null, tick it was loaded (later than now while the rest of the last one runs), sprays left, the mixture it waits for | null,
// kept loaded 0/1, tick of the last spray, told that it is empty 0/1]] } in building order (js/game/colony/chemistry.js). A mist of a
// sprayer among the clouds of alchw has sp: 1. On alch: st 2 once the first of the second age were given.
export const CHEM_JSON_FIELDS = Object.freeze({ colony: ['chem'] });
