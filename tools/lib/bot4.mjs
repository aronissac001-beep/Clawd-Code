// The colony bot v4 (Stage Z2, EMBERCROWN-FORTRESS.md 8.4 step Z2.11; owner J). Pure ESM with relative imports and
// no Node built-ins (runs in Node and in a browser page, like bots v2 and v3).
//
// v4 plays bot v3 (v2's policy on the surface of a 128 x 128 x 20 fortress plus v3's deep plan: the stair shaft to
// -6, bedrooms on -2, the workshop hall on -3, the store on -6) and adds a player's answers to every Z2 system:
//   halls     a hall level on -4 off the shaft: a corridor, a tavern (a dice table, a table and stools), a temple
//             (a shrine), a Lockup (a cell bed behind a door) and an office (a table and a chair), each with a door
//   offices   each player office as it opens goes to the best free colonist for it (Steward: Social; Reckoner:
//             Lore; Chief Healer: Medicine; Keeper of Records: Lore; Marshal: Melee), the Warden of Law likewise;
//             the Steward keeps 30 meals as a stock target
//   squads    every soldier joins squad 1 (squad 2 past 8); the alert goes to Muster while a raid is Sighted or on and
//             back to Peace when it ends
//   burial    a memorial slab once a colonist's body is lost (the mason engraves the name)
//   add-ons   a cutting yard beside the first mason bench once Masonry is known
//   winch     a channel column beside the shaft from -1 to -5 (mined, then channelled twice), and a winch over it on
//             the surface whose foot is the store level on -6
//   petitions a petition letter is answered yes while the hold has room (POP_CAP4) and 12 days of food
//   drink     the tavern needs drink: Brewing is researched, a brewery and a fermenting cask go in a brewhouse on -4, and
//             'until' bills keep a little wort and a dozen drinks (traders' drink is bought too: v2's Q.drinkWant)
//   seizures  a seizure's demand gets its bills (smelt, cut) and a vein of the ore it needs dug, once per demand
//   v2 knobs  joiners up to POP_CAP4 (Q.popCap) and fields x1.6 (Q.growMul: a fortress winters on its stores)
// The run plays Warden (DIFFICULTY4), as the soak does.
// Meters (read only): renown known, artifacts (seizures), noble satisfaction (the Thane's and Lord's needs met),
// births, cases and sentences, petitions, halls, soldiers, winch uses, Unrested days, mood at day 100.
// The same seed gives the same command log and the same final hash.
import { TICKS_PER_DAY, TICKS_PER_HOUR, START_TICK } from '../../js/game/core/time.js';
import { idx, W, TER, TER_MINEABLE, TER_PASSABLE, TER_UP, TER_DOWN, TER_BUILDABLE, inB } from '../../js/game/core/grid.js';
import { structDef, sizeOf, def, all } from '../../js/game/core/content.js';
import { SKILL_IDS, WORK_IDS, FIX } from '../../js/game/core/schema.js';
import { runBot2 } from './bot2.mjs';
import { foundFortress, makeDeep, makeMeter3, evaluate3, TARGETS_Z1 } from './bot3.mjs';
import { setBotLevel, oreRect, hearthOf } from './bot.mjs';
import { passable } from '../../js/game/world/terrain.js';
import { climateTable, climateOf } from '../../js/game/world/weather.js';
import { WORLD } from '../../js/data/worldgen.js';
import { dayOf, DAYS_PER_YEAR, hourOf } from '../../js/game/core/time.js';
import { totals, totalsMat } from '../../js/game/work/items.js';
import { depositId, stoneId } from '../../js/game/world/defs.js';
import { pendingLetters } from '../../js/game/threat/letters.js';
import { officesView } from '../../js/game/colony/offices.js';
import { justiceView, casesOf } from '../../js/game/colony/justice.js';
import { renownLines } from '../../js/game/colony/renown.js';
import { hallsOf } from '../../js/game/colony/visitors.js';
import { restingList, unrestedDays, slabNames } from '../../js/game/people/death.js';
import { hasTech, eraOpen } from '../../js/game/colony/research.js';
import { winchUses } from '../../js/game/colony/verbs/winch.js';
import { lifeStage, couples, sharedFineBedroom } from '../../js/game/people/family.js';
import { disabledWork } from '../../js/game/people/roles.js';
import { foodDays } from '../../js/game/work/givers/animals.js';
import { legendRecords } from '../../js/game/colony/legends.js';
import { MINE_GIVER } from '../../js/game/work/givers/mine.js';
import { CHOP_GIVER } from '../../js/game/work/givers/chop.js';
import { hearthFuelDays } from '../../js/game/world/fuel.js';

export const POP_CAP4 = 20;          // v2 keeps 16; v4 makes room for petitioners and children (Thane at 15, Lord at 20)
// The 200-day run plays Warden, as the soak does (the difficulty a careful player should never lose on): at Steadfast
// the v2 policy's line by the Hearth loses a colonist a week to raids and wounds over 200 days and two of five holds fell
export const DIFFICULTY4 = 'warden';
export const HALL_DAY = 20;          // the hall level is dug from day 20 (the first rooms and the shaft first)
export const WINCH_GIVEUP = 8;      // W0.5: days a winch column's neck may wait to be dug before the next column is tried
export const TARGETS_Z2 = Object.freeze({
  days: 200, artifacts: [2, 4], moodAt100: 45, thaneBy: 120, lordBy: 250, knownBy: 150, winchBy100: 50, soldiersBy120: 10,
  hallsBy150: 2, petitionsBy150: 2, wardenBy: 150, unrestedMax: 10, confinedMax: 5, saveKB: 110, tickP95: 1.0,
});

const OFFICE_SKILL = { steward: 'social', reckoner: 'lore', marshal: 'melee', healer: 'medicine', keeper: 'lore' };
const live = (s) => s.col.filter((c) => c && !c.hp.dead);
const rect = (x0, y0, x1, y1, z) => ({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z });

/** v3's deep player with the Z2 answers layered on (see the header). */
export function makeZ2(s, deep, base = null, opts = {}) {
  const zS = s.zS, T = s.L.terrain;
  const Z = { notes: [], planned: false, rooms: [], furnished: new Set(), winch: { st: 'wait', x: 0, y: 0 }, held: new Map(), alert: 'peace', slabs: 0, addon: false, stock: false, petitions: [0, 0] };
  const day = () => Math.floor((s.tick - START_TICK) / TICKS_PER_DAY) + 1;
  // (BIOME2) a realm hold's short growing season: a player sows wider fields while it lasts and winters on the harvest.
  // The fields scale by the legacy year's growing days (greenvale: 30 of 40) over the region's, x1 to x2.2 (Frostpine,
  // Rimefell and Windmoor grow 14 to 16 days: realm 1:20,9, taiga, had 3 colonists' fields, ate its larder to 2 days
  // each winter and turned every joiner away). A realm-less hold keeps x1.
  const seasonK = (() => { if (!s.realm) return 1; const g = climateTable(climateOf(s)).grow.days | 0; return g <= 0 ? 2.2 : Math.min(2.2, Math.max(1, 30 / g)); })();
  const setGrow = (m) => { base.Q.growMul = seasonK === 1 ? m : Math.min(2.8, Math.round(m * seasonK * 10) / 10); };
  if (base) { base.Q.popCap = POP_CAP4; setGrow(1.6); }   // v2's letters take joiners up to v4's cap; larger fields for the winter
  const note = (t) => { Z.notes.push(`d${day()} ${t}`); deep.notes.notes.push(`[v4] ${t}`); };
  const allRock = (r, m = 1) => { for (let y = r.y0 - m; y <= r.y1 + m; y++) for (let x = r.x0 - m; x <= r.x1 + m; x++) { if (!inB(x, y)) return false; const i = idx(x, y, r.z); if (!TER_MINEABLE[T[i]] || (s.L.fluid && s.L.fluid[i])) return false; } return true; };

  // the hall level on -4 (pushed into v3's room plan: v3 digs it once the stairs reach it and doors the necks)
  function planHalls() {
    const sh = deep.D3.shaft, x0 = sh.x0, y0 = sh.y0, z = zS - 4;
    const want = [
      { use: 'corridor4', rect: rect(x0 + 1, y0 + 1, x0 + 1, y0 + 13, z) },
      { use: 'tavern', rect: rect(x0 + 3, y0 + 2, x0 + 8, y0 + 6, z), neck: { x: x0 + 2, y: y0 + 4 } },
      { use: 'temple', rect: rect(x0 - 4, y0 + 2, x0 - 1, y0 + 5, z), neck: { x: x0, y: y0 + 3 } },
      { use: 'lockup', rect: rect(x0 - 3, y0 + 7, x0 - 1, y0 + 9, z), neck: { x: x0, y: y0 + 8 } },
      { use: 'office', rect: rect(x0 + 3, y0 + 8, x0 + 5, y0 + 10, z), neck: { x: x0 + 2, y: y0 + 9 } },
      { use: 'brewhouse', rect: rect(x0 - 4, y0 + 11, x0 - 1, y0 + 14, z), neck: { x: x0, y: y0 + 12 } },
    ];
    for (const q of want) {
      if (!allRock(q.rect, q.use === 'corridor4' ? 0 : 1)) { note(`hall level: no rock for the ${q.use}`); continue; }
      const room = { z, use: q.use, rect: q.rect, neck: q.neck };
      deep.D3.rooms.push(room); Z.rooms.push(room);
    }
    deep.D3.done = 0;   // v3's digger goes on to the new rooms
    note(`hall level on -4: ${Z.rooms.map((q) => q.use).join(', ')}`);
  }
  // furnish a dug hall room once (v3 has placed its door)
  const FURNISH = {
    tavern: (r) => [['dicetable', r.x0 + 1, r.y0 + 1], ['table', r.x0 + 3, r.y0 + 2], ['stool', r.x0 + 3, r.y0 + 1], ['stool', r.x0 + 4, r.y0 + 3], ['sconce', r.x1, r.y1]],
    temple: (r) => [['shrine', r.x0 + 1, r.y0 + 1], ['sconce', r.x1, r.y1]],
    lockup: (r) => [['cellbed', r.x0 + 1, r.y0]],
    office: (r) => [['table', r.x0 + 1, r.y0], ['chair', r.x0 + 1, r.y0 + 1], ['sconce', r.x1, r.y1]],
    // a couple's bedroom (Z2.8 births): 5 x 5, two beds, an end table, a wardrobe and a sconce on a flagstone floor
    // scores Fine (61; js/data/rooms.js); the door is on the west side, so the beds stand along the east
    couple: (r) => [['bed', r.x1, r.y0], ['bed', r.x1 - 2, r.y0], ['endtable', r.x1 - 1, r.y0], ['wardrobe', r.x1, r.y1], ['sconce', r.x0, r.y1]],
    // a dormitory (Z3b): 5 x 6, six beds in two rows across an aisle, a sconce
    dorm: (r, q) => [['bed', r.x0, r.y0], ['bed', r.x0 + 2, r.y0], ['bed', r.x0 + 4, r.y0], ['bed', r.x0, r.y1 - 1], ['bed', r.x0 + 2, r.y1 - 1], ['bed', r.x0 + 4, r.y1 - 1], ['sconce', q && q.neck && q.neck.x > r.x1 ? r.x0 : r.x1, r.y0 + 3]],
  };
  // floor tiles of a furnished room (every interior tile but the furniture's: beds are 1 x 2)
  const FLOOR = { couple: (r) => { const out = [], skip = new Set([`${r.x1},${r.y0}`, `${r.x1},${r.y0 + 1}`, `${r.x1 - 2},${r.y0}`, `${r.x1 - 2},${r.y0 + 1}`, `${r.x1 - 1},${r.y0}`, `${r.x1},${r.y1}`, `${r.x0},${r.y1}`]);
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) if (!skip.has(`${x},${y}`)) out.push([x, y, r.z]); return out; } };
  function furnish() {
    const cmds = [];
    for (const q of Z.rooms) {
      if (!q.dug || Z.furnished.has(q) || !FURNISH[q.use]) continue;
      Z.furnished.add(q);
      if (FLOOR[q.use] && structDef('f_flag')) {
        // (a placeLine path is a line of touching tiles: one command per run of a row)
        let run = [];
        const flush = () => { if (run.length) cmds.push({ t: 'placeLine', def: 'f_flag', path: run }); run = []; };
        for (const t of FLOOR[q.use](q.rect)) { const l = run[run.length - 1]; if (l && (l[1] !== t[1] || l[0] + 1 !== t[0])) flush(); run.push(t); }
        flush();
      }
      for (const [d, x, y] of FURNISH[q.use](q.rect, q)) if (structDef(d)) cmds.push({ t: 'place', def: d, x, y, z: q.z, rot: 0 });
      note(`${q.use} on ${q.z - zS} furnished`);
    }
    return cmds;
  }

  // dormitories (Z3b): v3's four bedrooms and v2's surface rooms gave 5 to 7 beds for 15 to 20 colonists, so the
  // infected and tainted found no bed to rest in (v4 soak seed 1: 6 beds for 15 on day 104, infection killed 3 joiners).
  // A player digs a dormitory: once the hold has fewer beds than colonists + 2, two 5 x 6 dorms off a corridor on -5.
  const isBedB = (b) => b && (b.def === 'bed' || b.def === 'cot' || b.def === 'bunk' || b.def === 'doublebed');
  function dorms() {
    if (!Z.planned || Z.dorm) return [];
    const beds = s.bld.filter(isBedB).length;
    if (beds >= live(s).length + 2) return [];
    const sh = deep.D3.shaft, x0 = sh.x0, y0 = sh.y0, z = zS - 5;
    const want = [
      // north of the shaft: the store on -6 lies south, under the -4 halls' side
      { use: 'corridor5', rect: rect(x0 + 1, y0 - 8, x0 + 1, y0 - 1, z) },
      { use: 'dorm', rect: rect(x0 - 5, y0 - 7, x0 - 1, y0 - 2, z), neck: { x: x0, y: y0 - 5 } },
      { use: 'dorm', rect: rect(x0 + 3, y0 - 7, x0 + 7, y0 - 2, z), neck: { x: x0 + 2, y: y0 - 5 } },
    ];
    Z.dorm = [];
    for (const q of want) {
      if (!allRock(q.rect, q.use === 'corridor5' ? 0 : 1)) { note(`dorm level: no rock for the ${q.use}`); if (q.use === 'corridor5') break; continue; }
      const room = { z, use: q.use, rect: q.rect, neck: q.neck };
      deep.D3.rooms.push(room); Z.rooms.push(room); Z.dorm.push(room);
    }
    if (Z.dorm.length) deep.D3.done = 0;
    note(`dorms on -5: ${Z.dorm.length - 1} (${beds} beds for ${live(s).length})`);
    return [];
  }

  // births (Z2.8): once a married couple lives, a couple's bedroom on -4 at the corridor's south end (east of it),
  // and both spouses' beds in it once built (a child needs both beds in one Fine bedroom)
  function coupleRoom() {
    const cmds = [];
    if (!Z.planned) return cmds;
    if (!Z.couple) {
      const pair = couples(s)[0];
      if (!pair) return cmds;
      const sh = deep.D3.shaft, x0 = sh.x0, y0 = sh.y0, z = zS - 4;
      const r = rect(x0 + 3, y0 + 12, x0 + 7, y0 + 16, z);
      if (!allRock(r, 1)) { Z.couple = { none: true }; note('couple room: no rock on -4'); return cmds; }
      const room = { z, use: 'couple', rect: r, neck: { x: x0 + 2, y: y0 + 13 } };
      deep.D3.rooms.push(room); Z.rooms.push(room); deep.D3.done = 0;
      Z.couple = { room, pair: [pair[0].id, pair[1].id] };
      note(`couple room on -4 for ${pair[0].name} and ${pair[1].name}`);
      return cmds;
    }
    if (Z.couple.none || !Z.couple.room.dug || s.tick % (6 * TICKS_PER_HOUR) !== 0) return cmds;
    // the couple: the first living pair (a widow's room goes to the next couple)
    const pair = couples(s)[0];
    if (!pair) return cmds;
    const r = Z.couple.room.rect;
    const beds = s.bld.filter((b) => b && b.def === 'bed' && b.st === 'done' && (b.z | 0) === r.z && b.x >= r.x0 && b.x <= r.x1 && b.y >= r.y0 && b.y <= r.y1);
    if (beds.length < 2 || sharedFineBedroom(s, pair[0], pair[1])) return cmds;
    for (let k = 0; k < 2; k++) if (pair[k].bed !== beds[k].id) cmds.push({ t: 'assign', bId: beds[k].id, colId: pair[k].id });
    if (cmds.length) note(`couple room: beds to ${pair[0].name} and ${pair[1].name}`);
    return cmds;
  }

  // (BIOME) would a winch on surface tile (x, y) cut the shaft's stair head off from the Hearth? A shaft dug from inside
  // a massif face reaches the open ground through a dug neck, and the first column beside it can be that neck (realm
  // 5:9,10, taiga: the winch sealed the stair head on day 35 and the hold starved by its full deep store on day 46).
  // A walk over the surface level from the stair head with and without the tile; a head that does not reach the
  // Hearth either way is not this column's doing.
  function sealsShaft(x, y) {
    const sh = deep.D3.shaft, h = hearthOf(s);
    if (!sh || !h.b) return false;
    const skip = idx(x, y, zS);
    const reach = (block) => {
      const start = idx(sh.x0, sh.y0, zS), seen = new Uint8Array(W * s.h), st = [start];
      seen[start - zS * W * s.h] = 1;
      while (st.length) {
        const i = st.pop(), c = i - zS * W * s.h, cx = c % W, cy = (c / W) | 0;
        if (Math.max(Math.abs(cx - h.x), Math.abs(cy - h.y)) <= 3) return true;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (!inB(nx, ny)) continue;
          const j = idx(nx, ny, zS), k = j - zS * W * s.h;
          if (seen[k] || (block && j === skip)) continue;
          seen[k] = 1;
          if (passable(s, j, 0)) st.push(j);
        }
      }
      return false;
    };
    return reach(false) && !reach(true);
  }

  // the winch column: (x0 + 3, y0) beside the shaft, from -1 down to -5, the winch on the surface over it
  function winchStep() {
    const w = Z.winch, sh = deep.D3.shaft;
    if (!sh || w.st === 'done' || w.st === 'none') return [];
    if (w.st === 'built') {
      // the deep store takes what the deep benches and the cellar use, ahead of the surface piles (priority one up):
      // ore, fuel, hides and bone, fibre, herbs, clay, ingots, leather, cloth, parts, drink and preserved food ride the
      // winch down; wood, blocks and fresh food stay
      // by the surface builds
      const wb = s.bld.find((b) => b && b.def === 'winch' && b.st === 'done');
      const store = deep.D3.rooms.find((q) => q.use === 'store' && q.dug);
      if (!wb || !store) return [];
      const zi = s.L.zone[idx(store.rect.x0 + 1, store.rect.y1, store.z)];
      const z = zi ? s.zones.find((q) => q.id === zi) : null;
      if (!z) return [];
      w.st = 'done';
      const f = z.filter || { mats: [], q: [0, 6] };
      note('winch built: the deep store takes the deep benches\' goods first');
      return [{ t: 'zoneCfg', zoneId: z.id, patch: { pri: Math.min(3, (z.pri | 0) + 1), filter: { cats: ['ore', 'fuel', 'animal', 'fibre', 'herbs', 'clay', 'ingots', 'leather', 'cloth', 'parts', 'drink', 'preserved', 'gems'], mats: (f.mats || []).slice(), q: (f.q || [0, 6]).slice() } } }];
    }
    if (w.st === 'wait') {
      // the shaft reaches -6 first; the column must be rock (no fluid) from -1 to -6, beside the shaft, with free
      // surface ground over it and for its landing (the first of a few columns east and west of the shaft that fits)
      if (!(TER_UP[T[idx(sh.x0 + 1, sh.y0, zS - 6)]] === 1)) return [];
      if (!structDef('winch')) { w.st = 'none'; return []; }
      const fits = (x, y) => {
        if (!inB(x, y) || !inB(x + 1, y)) return false;
        for (let z = zS - 6; z <= zS - 1; z++) { const i = idx(x, y, z); if (!TER_MINEABLE[T[i]] || (s.L.fluid && s.L.fluid[i]) || s.L.desig[i]) return false; }
        for (const xx of [x, x + 1]) { const i = idx(xx, y, zS); if (s.rt.occ[i] >= 0 || s.L.zone[i] || TER_MINEABLE[T[i]] || TER_UP[T[i]] || TER_DOWN[T[i]]) return false; }
        return !sealsShaft(x, y);
      };
      const cand = [[sh.x0 + 3, sh.y0], [sh.x0 - 2, sh.y0], [sh.x0 + 4, sh.y0], [sh.x0 - 3, sh.y0], [sh.x0 + 5, sh.y0], [sh.x0 - 4, sh.y0]];
      // (W0.5: a column given up, below, is not tried again)
      const at = cand.find(([x, y]) => !(w.tried || []).includes(`${x},${y}`) && fits(x, y));
      if (!at) { w.st = 'none'; note('winch: no rock column beside the shaft'); return []; }
      w.st = 'mine'; w.x = at[0]; w.y = at[1]; w.since = s.tick;
      note(`winch column at ${w.x},${w.y} from -1 to -5`);
      // a 1-tile neck from the shaft's stair on -1 to the column (the miner reaches it from the stairs)
      const nx = w.x > sh.x1 ? [sh.x1 + 1, w.x] : [w.x, sh.x0 - 1];
      return [{ t: 'designate', kind: 'mine', rect: rect(nx[0], w.y, nx[1], w.y, zS - 1), add: true }];
    }
    const x = w.x, y = w.y, col = (z) => T[idx(x, y, z)];
    // (W0.5) a column whose neck is still not dug after WINCH_GIVEUP days is given up for the next one beside
    // the shaft (bot v4 seed 4: the neck on -1 waited from day 13 to day 120 and the winch never stood)
    const giveUp = (why) => { (w.tried || (w.tried = [])).push(`${x},${y}`); note(`winch: column at ${x},${y} given up (${why})`); w.st = 'wait'; return []; };
    if (w.st === 'mine' && w.since !== undefined && s.tick - w.since > WINCH_GIVEUP * TICKS_PER_DAY) return giveUp(`its neck not dug in ${WINCH_GIVEUP} days`);
    if (w.st === 'mine') {
      if (TER_MINEABLE[col(zS - 1)]) return [];
      w.st = 'ch1';
      return [{ t: 'designate', kind: 'channel', rect: rect(x, y, x, y, zS - 1), levels: 5, add: true }];
    }
    if (w.st === 'ch1') {
      if (col(zS - 5) === TER.RAMP_TOP || col(zS - 5) === TER.AIR) { w.st = 'ch2'; return [{ t: 'designate', kind: 'channel', rect: rect(x, y, x, y, zS - 1), levels: 5, add: true }]; }
      return [];
    }
    if (w.st === 'ch2') {
      for (let z = zS - 5; z <= zS - 1; z++) if (col(z) !== TER.AIR) return [];
      w.st = 'place';
      note('winch column open: the winch goes over it');
    }
    if (w.st === 'place') {
      // (retried every 6 hours until it is planned)
      if (s.bld.some((b) => b && b.def === 'winch')) { w.st = 'built'; note('winch planned'); return []; }
      if (s.tick % (6 * TICKS_PER_HOUR) !== 0) return [];
      // the winch's tech (data: Carpentry) first, as a player would
      const wt = structDef('winch').tech;
      if (wt && !hasTech(s, wt)) { if (s.colony.research.cur !== wt && eraOpen(s, (def('tech', wt) || {}).era)) { note(`research ${wt} for the winch`); return [{ t: 'research', tech: wt }]; } return []; }
      // the hatch tile and a landing beside it must still be free (the surface plan may have built there since the
      // column was chosen: seed 5 asked 574 times for a tile a building stood on); else the column is given up
      const freeAt = (xx, yy) => { if (!inB(xx, yy)) return false; const i = idx(xx, yy, zS); return s.rt.occ[i] < 0 && !s.L.zone[i] && !TER_MINEABLE[T[i]] && !TER_UP[T[i]] && !TER_DOWN[T[i]]; };
      const LX = [0, -1, 0, 1], LY = [1, 0, -1, 0];
      const rot = [3, 1, 0, 2].find((r) => freeAt(x + LX[r], y + LY[r]));
      if (!freeAt(x, y) || rot === undefined) return giveUp('its tile on the surface was built over');
      if (sealsShaft(x, y)) return giveUp('a winch there would cut the stairs off from the Hearth');
      return [{ t: 'place', def: 'winch', x, y, z: zS, rot }];
    }
    return [];
  }

  // the tavern's drink (Z2.8: a tavern needs drink in store): research Brewing, a brewery and a fermenting cask in the
  // brewhouse on -4, and bills that keep a little wort and a dozen drinks (berry wine, ale or glowcap spirit)
  const BREW = { st: 'wait' };
  function brew() {
    const room = Z.rooms.find((q) => q.use === 'brewhouse' && q.dug);
    if (!room) return [];
    if (!hasTech(s, 'brewing')) {
      // (the winch's tech first while the winch waits for it)
      if (Z.winch.st === 'place' && structDef('winch').tech && !hasTech(s, structDef('winch').tech)) return [];
      const era = (def('tech', 'brewing') || {}).era;
      if (s.colony.research.cur !== 'brewing' && era && eraOpen(s, era) && s.tick % (6 * TICKS_PER_HOUR) === 0) { note('research Brewing for the tavern'); return [{ t: 'research', tech: 'brewing' }]; }
      return [];
    }
    const r = room.rect, cmds = [];
    const has = (d) => s.bld.find((b) => b && b.def === d && (b.z | 0) === room.z && b.x >= r.x0 && b.x <= r.x1 && b.y >= r.y0 && b.y <= r.y1);
    if (BREW.st === 'wait') { BREW.st = 'placed'; note('brewery and cask in the brewhouse'); return [{ t: 'place', def: 'brewery', x: r.x0, y: r.y0, z: room.z, rot: 0 }, { t: 'place', def: 'cask', x: r.x1, y: r.y1, z: room.z, rot: 0 }]; }
    const br = has('brewery'), ck = has('cask');
    if (BREW.st === 'placed' && br && br.st === 'done' && ck && ck.st === 'done') {
      BREW.st = 'billed';
      for (const rec of ['wine_wort', 'ale_wort', 'glowcap_spirit']) if (def('recipe', rec)) cmds.push({ t: 'bill', op: 'add', bId: br.id, bill: { recipe: rec, mode: 'until', n: rec === 'glowcap_spirit' ? 8 : 2 } });
      for (const rec of ['ferment_wine', 'ferment_ale']) if (def('recipe', rec)) cmds.push({ t: 'bill', op: 'add', bId: ck.id, bill: { recipe: rec, mode: 'until', n: 12 } });
      note('brew bills set');
    }
    return cmds;
  }

  // offices and the Warden: each open, empty player office to the best free colonist for its skill
  function offices() {
    const cmds = [];
    const v = officesView(s);
    const holding = new Set(v.filter((o) => o.holder).map((o) => o.holder.id));
    const jv = justiceView(s);
    if (jv.warden) holding.add(jv.warden.id);
    const free = live(s).filter((c) => !holding.has(c.id) && lifeStage(c) === 'adult' && !c.hp.down);
    const best = (sk) => { const k = SKILL_IDS.indexOf(sk); return free.slice().sort((a, b) => b.sk[k][0] - a.sk[k][0] || a.id - b.id)[0] || null; };
    for (const o of v) {
      if (o.by !== 'player' || !o.open || o.holder) continue;
      const c = best(OFFICE_SKILL[o.id] || 'social');
      if (!c) break;
      cmds.push({ t: 'office', id: o.id, colId: c.id });
      free.splice(free.indexOf(c), 1);
      note(`office ${o.id}: ${c.name}`);
    }
    if (jv.on && jv.open && !jv.warden) {
      const c = best('social');
      if (c) { cmds.push({ t: 'warden', colId: c.id }); note(`Warden of Law: ${c.name}`); }
    }
    if (!Z.stock && v.some((o) => o.id === 'steward' && o.holder)) { Z.stock = true; cmds.push({ t: 'stockTarget', k: 'meal', n: 30 }); note('the Steward keeps 30 meals'); }
    return cmds;
  }

  // squads: soldiers into squad 1 (2 past eight); the alert follows the raids
  function squads() {
    const cmds = [];
    // from 10 colonists every grown colonist is a soldier too (they work at Peace and stand to at Muster)
    // (W0.5) except a colonist in a seizure of craft: stood to at Muster mid-work they turn grey-raging and the artifact
    // is lost (bot v4 seed 1, day 38); they go back to the squads once the seizure is over
    const em = s.colony.ember, seized = em && em.colId !== undefined ? em.colId : -1;
    if (live(s).length >= 10) for (const c of live(s)) if (!c.soldier && c.id !== seized && lifeStage(c) === 'adult' && !c.hp.down) cmds.push({ t: 'soldier', colId: c.id, on: true });
    const sc = seized >= 0 ? live(s).find((c) => c.id === seized) : null;
    if (sc && sc.soldier) { cmds.push({ t: 'soldier', colId: sc.id, on: false }); if (sc.drafted) cmds.push({ t: 'draft', colIds: [sc.id], on: false }); }
    const sol = live(s).filter((c) => c.soldier && c.id !== seized && lifeStage(c) === 'adult');
    const add1 = sol.filter((c) => c.squad === null || c.squad === undefined).map((c) => c.id);
    if (add1.length) {
      const in1 = sol.filter((c) => c.squad === 1).length;
      const n1 = add1.slice(0, Math.max(0, 8 - in1)), n2 = add1.slice(n1.length);
      if (n1.length) cmds.push({ t: 'squad', id: 1, add: n1 });
      if (n2.length) cmds.push({ t: 'squad', id: 2, add: n2 });
    }
    const raid = s.raids.some((r) => r.stage === 'sighted' || r.stage === 'imminent' || r.stage === 'active');
    const want = raid ? 'muster' : 'peace';
    if (sol.length && want !== Z.alert) { Z.alert = want; cmds.push({ t: 'alert', level: want }); }
    return cmds;
  }

  // burial: a memorial slab for the lost (one slab names six)
  function slabs() {
    const lost = restingList(s).filter((r) => r.lost && r.days >= 1).length;
    const slabs = s.bld.filter((b) => b && b.def === 'memorial_slab'), have = slabs.length;
    // room left on the slabs (six names each; a slab not yet built has all six)
    const room = slabs.reduce((n, b) => n + 6 - (b.st === 'done' ? slabNames(s, b.id).length : 0), 0);
    if (!lost || room >= lost || Z.slabs > have || !structDef('memorial_slab') || s.tick % (6 * TICKS_PER_HOUR) !== 0) return [];
    const h = s.bld[s.colony.hearth.id];
    if (!h) return [];
    // a free, explored tile of open ground a few tiles from the Hearth (ring by ring)
    for (let r = 4; r < 14; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = h.x + dx, y = h.y + dy;
      if (!inB(x, y)) continue;
      const i = idx(x, y, zS);
      if (s.rt.occ[i] >= 0 || s.L.zone[i] || s.L.plant[i] || s.L.desig[i] || !TER_BUILDABLE[T[i]] || TER_UP[T[i]] || TER_DOWN[T[i]]) continue;
      Z.slabs++;
      note(`memorial slab for ${lost} lost at ${x},${y}`);
      return [{ t: 'place', def: 'memorial_slab', x, y, z: zS, rot: 0 }];
    }
    return [];
  }

  // a seizure's demand (3.3): a player looks at the demand card twice a day while it is unmet: a count bill for what
  // a bench makes (an ingot is smelted from ore in stock, blocks are cut, meals cooked), and a vein dug of the ore or
  // gem it names or its recipe needs (each vein once per seizure)
  function demandHand() {
    const em = s.colony.ember;
    if (!em || em.met >= 0 || em.kind === 'whispered' || !base) return [];
    if (Z.demand !== em.start) { Z.demand = em.start; Z.demandAt = 0; Z.demandDug = new Map(); Z.demandTiles = []; }
    if (s.tick < Z.demandAt) return [];
    Z.demandAt = s.tick + 12 * TICKS_PER_HOUR;
    const cmds = [], bits = [];
    const dig = (mat, stone = false) => {
      // (W0.5) dug again once the last tiles for it are out and the demand is still short: one vein's four tiles gave
      // 4 iron ore of the 10 a seizure asked (bot v4 seed 1, day 17), and the demand failed
      const prev = Z.demandDug.get(mat);
      if (!mat || (prev && (!prev.length || prev.some((i) => TER_MINEABLE[T[i]])))) return;
      const sid = stone ? stoneId(mat) : 0;
      const v = base.api.oreDig(stone ? (i) => T[i] === TER.ROCK && s.L.mat[i] === sid && !s.L.ore[i] : depositId(mat));
      Z.demandDug.set(mat, v && v.length ? v.slice() : []);
      if (v && v.length) { for (const i of v) { Z.demandTiles.push(i); cmds.push({ t: 'designate', kind: 'mine', rect: oreRect(s, i), add: true }); } bits.push(`dig ${mat} (${v.length})`); }
    };
    const stocked = (i) => (i.k ? (i.mat ? totalsMat(s, i.k, i.mat) : totals(s, i.k)) : 1) >= i.n;
    for (const d of em.demand || []) {
      if (!Array.isArray(d) || d[0] === 'token') continue;
      const [k, m, n] = d;
      const have = m ? totalsMat(s, k, m) : totals(s, k);
      if (have >= n) continue;
      if (k === 'ore' || k === 'gem') { dig(m); continue; }
      // (a recipe whose output takes its material from an input, cut_blocks, is billed with that material only)
      const fromIn = (x) => !!m && (x.in || []).length === 1 && !x.in[0].mat && (x.out || []).some((o) => o.k === k && o.matFrom === 0);
      const rs = all('recipe').filter((x) => (x.out || []).some((o) => o.k === k && (!m || !o.mat || o.mat === m)) && (!m || (x.in || []).some((i) => i.mat === m) || (x.out || []).some((o) => o.mat === m) || x.id.endsWith('_' + m) || fromIn(x))
        && (!x.tech || hasTech(s, x.tech)) && !x.addon && s.bld.some((b) => b && b.st === 'done' && x.bench.includes(b.def)));
      // (a recipe whose inputs are in stock first: copper ore on hand before iron still in the rock)
      const r = rs.find((x) => (x.in || []).every(stocked)) || rs[0];
      if (!r) continue;
      const per = Math.max(1, (r.out.find((o) => o.k === k) || { n: 1 }).n | 0), want = Math.ceil((n - have) / per);
      const b = s.bld.find((q) => q && q.st === 'done' && r.bench.includes(q.def) && q.bills && q.bills.length < 10);
      const mats = fromIn(r) ? [m] : null;
      if (b && !b.bills.some((bl) => bl.recipe === r.id && (bl.mode !== 'count' || bl.n > 0) && (!mats || (bl.ingredients && bl.ingredients.mats || []).includes(m)))) {
        cmds.push({ t: 'bill', op: 'add', bId: b.id, bill: { recipe: r.id, mode: 'count', n: want, ...(mats ? { ingredients: { mats } } : {}) } });
        bits.push(`${r.id}${mats ? ' of ' + m : ''} x${want}`);
      }
      const oreIn = (r.in || []).find((i) => i.k === 'ore' && i.mat);
      if (oreIn && totalsMat(s, 'ore', oreIn.mat) < oreIn.n * want) dig(oreIn.mat);
      // blocks of a named stone: rough stone of it mined first (four tiles of the nearest seam)
      if (mats && r.in[0].k === 'stone' && totalsMat(s, 'stone', m) < want) dig(m, true);
    }
    if (bits.length) note(`seizure demand: ${bits.join(', ')}`);
    return cmds;
  }

  // the demand's tunnel is dug now, as a player taps "dig this now": every 3 hours the best free miner (not one
  // already digging) is set on the next tile of it that is open to a floor
  const MINE_W = WORK_IDS.indexOf('mine'), MINING = SKILL_IDS.indexOf('mining');
  function demandDigger() {
    const em = s.colony.ember;
    if (!em || em.met >= 0 || !Z.demandTiles || !Z.demandTiles.length) return [];
    Z.demandTiles = Z.demandTiles.filter((i) => TER_MINEABLE[T[i]]);
    const i = Z.demandTiles.find((j) => [j - 1, j + 1, j - W, j + W].some((k) => k >= 0 && k < T.length && TER_PASSABLE[T[k]]));
    if (i === undefined || s.raids.some((r) => r.stage === 'active') || foodDays(s) < 3) return [];
    if (s.tick < (Z.demandDigAt | 0)) return [];
    Z.demandDigAt = s.tick + 3 * TICKS_PER_HOUR;   // (one tap every 3 hours: a tile takes a miner about that long)
    const fit = live(s).filter((c) => !c.hp.down && !c.drafted && !c.breakState && lifeStage(c) === 'adult' && c.need[0] > 5000 && c.need[1] > 4000
      && !disabledWork(c).includes(MINE_W) && !(c.job && (c.job.type === 'mine' || c.job.type === 'vdig')) && !(c.role && ['cook', 'grower', 'doctor'].includes(c.role[0])))
      .sort((a, b) => b.sk[MINING][0] - a.sk[MINING][0] || a.id - b.id);
    if (!fit.length) return [];
    // (Z3b) only a tile the game's Mine giver would take for this miner: designated, its face walkable (not flooded)
    // and reachable; v4 seed 1 tapped an unreachable vein tile every 3 hours for 300 days (3,364 refusals)
    for (const j of Z.demandTiles) {
      const r = oreRect(s, j), tg = { x: r.x0, y: r.y0, z: r.z };
      const c = fit.find((m) => { const t = MINE_GIVER.fromTarget(s, m, tg); return t && MINE_GIVER.valid(s, m, t); });
      if (c) return [{ t: 'prioritise', colId: c.id, target: tg, work: 'mine' }];
    }
    return [];
  }

  // add-ons: a cutting yard beside the first finished mason bench (Masonry)
  function addons() {
    if (Z.addon || !structDef('cutting_yard') || !hasTech(s, 'masonry')) return [];
    const m = s.bld.find((b) => b && b.def === 'mason' && b.st === 'done');
    if (!m) return [];
    const [w, h] = sizeOf(structDef(m.def), m.rot | 0);
    for (const [x, y] of [[m.x + w, m.y], [m.x - 1, m.y], [m.x, m.y + h], [m.x, m.y - 1]]) {
      const i = idx(x, y, m.z | 0);
      if (!inB(x, y) || s.rt.occ[i] >= 0 || s.L.zone[i] || TER_MINEABLE[T[i]] || TER_UP[T[i]] || TER_DOWN[T[i]]) continue;
      Z.addon = true;
      note(`cutting yard beside the mason at ${m.x},${m.y} (${(m.z | 0) - zS})`);
      return [{ t: 'place', def: 'cutting_yard', x, y, z: m.z | 0, rot: 0 }];
    }
    return [];
  }

  // (BIOME) the larder a realm hold wants before it takes more mouths: 12 days, or, out of the growing season, the
  // days to the next harvest (the next growing day and a crop's 6 days), at most 30. A realm-less hold keeps 12
  // (its winter is greenvale's). Realm 2:2,23 (moor) took 8 joiners on day 31 with 32 days for 5, and the 13 ate
  // the stores dry 6 days before the thaw (5 starved).
  // (BIOME2) the food a realm hold has: every unforbidden food stack on the map, stored or not (a player counts the
  // harvest lying in the field; foodDays reads the stockpiles only, and with the stockpiles full of logs realm 5:9,10,
  // taiga, read 0 days beside 2,100 hearthroot and turned every joiner away). A realm-less hold reads foodDays.
  function larderNow() {
    if (!s.realm) return foodDays(s);
    let nutr = 0;
    for (const it of s.items) { if (!it || it.f) continue; const d = def('item', it.k); if (d && d.food) nutr += (d.food.nutr | 0) * it.n; }
    const n = live(s).length;
    return n ? Math.floor(nutr / (n * 32)) : 99;
  }
  function larderDays() {
    if (!s.realm) return 12;
    const t = climateTable(climateOf(s)), gm = WORLD.weather.climate.growMin, d0 = dayOf(s.tick);
    let k = 0;
    while (k < DAYS_PER_YEAR && t.day[(d0 + k) % DAYS_PER_YEAR] < gm) k++;
    return k === 0 ? 12 : Math.min(30, Math.max(12, k + 6));
  }

  // (BIOME2) wood before the Hearth goes cold (a realm hold): every game hour while the wood on hand is under a day of
  // the Hearth's and lights' burn and its fuel is under a day, up to two fit colonists on their work
  // hours who are not felling are set on the nearest marked trees. A player sends hands to the axe when the fire is
  // low; the role slots leave Chop at priority 2 to 4, and with wide winter fields the growers sowed and harvested
  // while 104 marked pines stood (realm 4:28,7, taiga: no wood from day 20, a cold Hearth all winter, 7 of 9 dead).
  const CHOP_W = WORK_IDS.indexOf('chop');
  function woodcut() {
    if (!s.realm || !base || s.tick % TICKS_PER_HOUR !== 0 || s.raids.some((r) => r.stage === 'active')) return [];
    const burn = s.bld.reduce((a, b) => { const d = b && b.st === 'done' && b.fuel !== undefined && structDef(b.def); return a + (d && d.light && d.light.fuel ? d.light.fuel.perDay | 0 : 0); }, 10);
    if (base.api.woodStock() >= burn || hearthFuelDays(s) >= 1) return [];
    const cmds = [], taken = new Set();
    let n = s.col.filter((c) => !c.hp.dead && c.job && c.job.type === 'chop').length;
    for (const c of s.col) {
      if (n >= 2) break;
      if (c.hp.dead || c.hp.down || c.drafted || c.breakState || disabledWork(c).includes(CHOP_W) || c.sched[hourOf(s.tick)] !== 1) continue;
      if (c.job && /^(chop|eat|refuel|haul|tend|rescue)$/.test(c.job.type)) continue;
      const t = CHOP_GIVER.candidates(s, c, 4).find((q) => !taken.has(q.i));
      if (!t) break;
      taken.add(t.i); n++;
      cmds.push({ t: 'prioritise', colId: c.id, target: { x: t.i % W, y: ((t.i % (W * s.h)) / W) | 0, z: (t.i / (W * s.h)) | 0 }, work: 'chop' });
    }
    if (cmds.length && !Z.woodNote) { Z.woodNote = true; note('wood low: hands sent to fell trees'); }
    return cmds;
  }

  // petitions: yes while there is room and food
  function petitions() {
    const cmds = [];
    for (const l of pendingLetters(s)) {
      if (!l.data || l.data.k !== 'petition' || Z.held.has(l.id)) continue;
      const ok = live(s).length < POP_CAP4 && larderNow() >= larderDays();   // (Z3b: was 6; the joiners' larder rule, 12 days; BIOME: a realm winter's)
      Z.held.set(l.id, ok);
      Z.petitions[ok ? 0 : 1]++;
      cmds.push({ t: 'petition', visitorId: l.data.visitorId, accept: ok });
      note(`petition ${l.id}: ${ok ? 'yes' : 'no'}`);
    }
    return cmds;
  }

  return {
    notes: deep.notes,
    D3: deep.D3, Z,
    step() {
      const cmds = deep.step();
      if (s.tick % TICKS_PER_HOUR !== 0) return cmds.concat(petitions());
      // joiners only while the larder holds (a fortress winters on its stores: seed 1 took 8 joiners in autumn and
      // starved 5 in the winter)
      if (base) base.Q.popCap = larderNow() >= larderDays() ? POP_CAP4 : Math.min(POP_CAP4, live(s).length);
      // (Z3b) the larder sliding under 10 days widens the fields (x2.2: v2's 460-tile cap bit at 18+ colonists, and
      // seed 2's hold of 20 ate its stores down from 22 days to none by day 200 and starved); back to x1.6 over 20 days
      if (base) { const fd = foodDays(s); if (fd < 10) setGrow(2.2); else if (fd >= 20) setGrow(1.6); }
      // (BIOME2) a short season (seasonK > 1): the grower role while the season lasts (bot2 roleSlots, Q.sowNow)
      if (base && seasonK > 1) base.Q.sowNow = climateTable(climateOf(s)).day[dayOf(s.tick) % DAYS_PER_YEAR] >= WORLD.weather.climate.growMin;
      if (deep.D3.shaft && !Z.planned && day() >= HALL_DAY) { Z.planned = true; planHalls(); }
      if (base && Z.furnished.size && !base.Q.drinkWant) { base.Q.drinkWant = 15; note('the tavern wants drink: buy it from traders'); }
      cmds.push(...dorms(), ...demandHand(), ...demandDigger(), ...brew(), ...coupleRoom(), ...furnish(), ...winchStep(), ...offices(), ...(opts.squads === false ? [] : squads()), ...slabs(), ...addons(), ...woodcut(), ...petitions());
      return cmds;
    },
  };
}

// ---- measuring (read only) -------------------------------------------------------------------------------------
/** Per-day Z2 meters: the days things first happened and the mood at day 100. */
export function makeMeter4() {
  const X = { first: {}, mood100: null, maxConfinedDays: 0, maxUnrested: 0, soldiersMax: 0, series: [] };
  const firstAt = (k, d, ok) => { if (ok && X.first[k] === undefined) X.first[k] = d; };
  return {
    X,
    onDay(s, d) {
      const L = live(s);
      const v = officesView(s), jv = justiceView(s);
      firstAt('thane', d, v.some((o) => o.id === 'thane' && o.holder));
      firstAt('lord', d, v.some((o) => o.id === 'lord' && o.holder));
      firstAt('warden', d, !!jv.warden);
      firstAt('known', d, renownLines(s).some((r) => r[4]));
      let halls = []; try { halls = hallsOf(s); } catch (_) { halls = []; }
      const kinds = new Set(halls.map((x) => x.id));
      firstAt('tavern', d, kinds.has('tavern'));
      firstAt('hall2', d, kinds.has('tavern') && kinds.size >= 2);
      firstAt('winch50', d, winchUses(s) >= 50);
      const soldiers = L.filter((c) => c.squad !== null && c.squad !== undefined).length;
      X.soldiersMax = Math.max(X.soldiersMax, soldiers);
      firstAt('soldiers10', d, soldiers >= 10);
      if (d === 100) X.mood100 = L.length ? +(L.reduce((a, c) => a + c.mood, 0) / L.length / FIX).toFixed(1) : null;
      X.maxUnrested = Math.max(X.maxUnrested, unrestedDays(s));
      if (d % 25 === 0) X.series.push({ day: d, pop: L.length, kids: L.filter((c) => lifeStage(c) !== 'adult').length, winch: winchUses(s), soldiers, cases: casesOf(s).length });
    },
  };
}

/** The Z2 rows of one finished run (the gate reads `checks`; `info` rows are reported only). */
export function evaluate4(s, r, X4, z2, days) {
  const T = TARGETS_Z2, X = X4.X, f = X.first, out = {};
  const ppl = s.colony.people || {};
  const fam = s.colony.family || {};
  const v = officesView(s), jv = justiceView(s);
  const noble = v.filter((o) => (o.id === 'thane' || o.id === 'lord') && o.holder).map((o) => `${o.id} ${o.needs.filter((n) => n.met).length}/${o.needs.length} needs met`);
  const cases = casesOf(s);
  const sentenced = cases.filter((k) => k.sent);
  const known = renownLines(s).filter((x) => x[4]).map((x) => x[1]);
  let annals = 0; try { annals = legendRecords(s).length; } catch (_) { annals = 0; }
  const births = (fam.kids || []).length;
  // the confinement meter: a sentence's days (a sentence is pure; the table caps the Lockup at 5)
  const confined = sentenced.filter((k) => k.sent.kind !== 'fine' && !k.sent.commuted).map((k) => k.sent.days | 0);
  out.report = {
    renown: known, artifacts: ppl.seizeN | 0, nobles: noble, births, cases: cases.length, sentences: sentenced.length,
    petitions: { asked: z2.Z.petitions[0] + z2.Z.petitions[1], yes: z2.Z.petitions[0] }, winchUses: winchUses(s), soldiersMax: X.soldiersMax,
    annals, first: f, mood100: X.mood100, maxUnrested: +X.maxUnrested.toFixed(1), series: X.series,
  };
  const by = (k, dd) => f[k] !== undefined && f[k] <= dd;
  const rows = [
    // Z2.1 people
    ['2-4 artifacts by day 200 (Z2.1, 4 of 5)', (ppl.seizeN | 0) >= T.artifacts[0] && (ppl.seizeN | 0) <= T.artifacts[1], `${ppl.seizeN | 0} artifacts`, 'share'],
    [`average mood > ${T.moodAt100} at day 100 (Z2.1)`, X.mood100 === null || X.mood100 > T.moodAt100, `${X.mood100}`, days >= 100 ? null : 'na'],
    // Z2.2 offices
    [`a Thane by day ${T.thaneBy} (Z2.2, 3 of 5)`, by('thane', T.thaneBy), `Thane ${f.thane === undefined ? 'never' : 'day ' + f.thane}`, 'share'],
    [`a Lord by day ${T.lordBy} (Z2.2, 3 of 5)`, by('lord', T.lordBy), `Lord ${f.lord === undefined ? 'not yet' : 'day ' + f.lord} in ${days} days`, days >= T.lordBy ? 'share' : 'info'],
    // Z2.4 renown and the winch
    [`Known for something by day ${T.knownBy} (Z2.4, 4 of 5)`, by('known', T.knownBy), `${known.join(', ') || 'nothing'}${f.known !== undefined ? ` from day ${f.known}` : ''}`, 'share'],
    [`the winch used >= ${T.winchBy100} times by day 100 (Z2.4)`, by('winch50', 100), `${winchUses(s)} uses${f.winch50 !== undefined ? `, 50 on day ${f.winch50}` : ''}; column ${z2.Z.winch.st}`, days >= 100 ? 'share' : 'na'],
    // Z2.5 military
    [`soldiers reach ${T.soldiersBy120} by day 120 (Z2.5, 3 of 5)`, by('soldiers10', 120), `most in squads ${X.soldiersMax}`, days >= 120 ? 'share' : 'na'],
    // Z2.6 burial
    [`no colonist Unrested > ${T.unrestedMax} days (Z2.6)`, X.maxUnrested <= T.unrestedMax, `worst ${X.maxUnrested.toFixed(1)} days`, null],
    // Z2.8 families and halls
    [`a tavern and one other hall by day 150 (Z2.8, 4 of 5)`, by('hall2', 150), `tavern ${f.tavern === undefined ? 'never' : 'day ' + f.tavern}, two halls ${f.hall2 === undefined ? 'never' : 'day ' + f.hall2}`, days >= 150 ? 'share' : 'na'],
    [`>= ${T.petitionsBy150} petitioners accepted (Z2.8)`, z2.Z.petitions[0] >= T.petitionsBy150, `${z2.Z.petitions[0]} yes, ${z2.Z.petitions[1]} no`, days >= 150 ? 'share' : 'na'],
    ['population under the hard cap (Z2.8)', live(s).length < 40, `${live(s).length} living, ${births} born`, null],
    // Z2.12 justice
    [`a Warden by day ${T.wardenBy} (Z2.12, 3 of 5)`, by('warden', T.wardenBy), `Warden ${f.warden === undefined ? 'never' : 'day ' + f.warden}`, days >= T.wardenBy ? 'share' : 'na'],
    [`no colonist confined > ${T.confinedMax} days (Z2.12)`, confined.every((n) => n <= T.confinedMax), `${confined.length} confined, longest ${Math.max(0, ...confined)} days`, null],
    // Z2.3 the Annals
    ['the Annals hold records (Z2.3)', annals > 0, `${annals} records`, null],
  ];
  out.checks = rows.map(([name, ok, detail, kind]) => ({ name, ok: !!ok, detail, share: kind === 'share', info: kind === 'info', na: kind === 'na' }));
  return out;
}

/**
 * Run bot v4 on one seed: runBot2 with bot v3's fortress and deep plan and v4's Z2 answers. Returns runBot2's result
 * plus `z1` (v3's rows), `z2` (evaluate4) and the notes.
 */
export async function runBot4({ seed = 1, days = TARGETS_Z2.days, ticks = null, storyteller = null, difficulty = DIFFICULTY4, blobFn = null, blobEvery = 0, onDay = null, onTick = null, z2opts = {} } = {}) {
  let deep = null, X3 = null, z2 = null;
  const X4 = makeMeter4();
  const r = await runBot2({
    seed, days, ticks, storyteller, difficulty, blobFn, blobEvery,
    onDay: (s, d, row) => { X4.onDay(s, d); if (onDay) onDay(s, d, row); },
    found: (sd, o) => foundFortress(sd, o),
    wrap: (s, base) => { deep = makeDeep(s, base); X3 = makeMeter3(s); z2 = makeZ2(s, deep, base, z2opts); return z2; },
    onTick: (s, p) => { X3.onTick(s); if (onTick) onTick(s, p); },
  });
  const d = ticks !== null ? Math.floor(ticks / TICKS_PER_DAY) : days;
  r.z1 = evaluate3(r.s, r, X3.X, deep, d);
  r.z2 = evaluate4(r.s, r, X4, z2, d);
  r.deepNotes = deep.D3.notes.concat(z2.Z.notes);
  r.bot = 'v4';
  setBotLevel(0);
  return r;
}
export { TARGETS_Z1 };
