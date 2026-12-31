// The whole station: entities, the tile grids they live on, and the containers
// they can be inside. No browser or Node code is allowed in this folder.
import type { Part } from './limbs.ts';
import type { Chute, Ride } from './chute.ts';
import type { Vat } from './clone.ts';
import type { Page, Spell } from './genes.ts';
import type { Bug } from './virus.ts';
import { KIT, newYard, YARD } from './yard.ts';
import type { Hole } from './yard.ts';
import { ENDING, FITTING } from './map.ts';
import type { Teg } from './teg.ts';
import { newTune } from './pipes.ts';
import type { Tune } from './pipes.ts';
import type { Pal } from './underhand.ts';
import type { Text } from './texts.ts';
import type { Form, Gifts } from './gifts.ts';
import type { Ghost } from './revenant.ts';
import type { Nuke } from './ops.ts';
import type { Rift, Wits } from './beasts.ts';
import type { Level, Story } from './office.ts';
import { CHASSIS, STRANGE, retract, startLaws, wake } from './silicon.ts';
import type { Law } from './silicon.ts';
import { out } from './wires.ts';
import type { Loom, Wire } from './wires.ts';
import { newCargo } from './cargo.ts';
import type { Table } from './table.ts';
import { newBoard } from './board.ts';
import type { Board } from './board.ts';
import { newScience } from './lathe.ts';
import type { Science, Shop } from './lathe.ts';
import type { Anomaly } from './anomaly.ts';
import type { Artifact } from './artifact.ts';
import { newPull } from './salvage.ts';
import type { Pull } from './salvage.ts';
import type { Cargo } from './cargo.ts';
import { JOB, KITCHEN, PROTOS, SIZES, isMaint, isSolid, shapeOf } from './content.ts';
import { CELL, CELL_MOLES, Gas, R, T20, mix } from './gas.ts';
import { commission } from './tanks.ts';
import type { Rotor } from './turbine.ts';
import type { Rpd } from './rpd.ts';
import type { Mix } from './gas.ts';
import { newLife } from './life.ts';
import type { Life } from './life.ts';
import { knockDown } from './systems.ts';
import { liveWire } from './power.ts';
import { spill } from './food.ts';
import { ROOM, flood, isGen, newCore, newSun } from './engines.ts';
import type { Core, Sun } from './engines.ts';
import type { Bed, Crop, Strain } from './plants.ts';
import type { FillTable, Proto } from './content.ts';
import { TICK_RATE } from './move.ts';
import type { StationMap } from './map.ts';
import type { Fuse } from './blast.ts';
import type { Marks } from './crime.ts';
import type { Round, Status } from './round.ts';
import { WINDOW_WALLS, wallKindOf } from './map.ts';
import visitors from '../content/ours/visitors.json' with { type: 'json' };
import { Rng } from './rng.ts';

export type Eid = number;
export interface Look { skin: string; hair: string; hairColor: string; beard: string; body: 'm' | 'f'; eyes: string }

const WANDS = visitors.wands as Record<string, { n: number }>;
const FAN = /^(HoloFan|HolosignForcefield|MetalFoam|InflatableWall)$/;
/** A person. `hands` and `slots` hold entity ids, 0 for empty. */
/** A held attack: which way, at whom if anybody was picked, at what spot, and whether it strikes or only takes aim. */
export interface Aim { a: number; id: Eid; x?: number; y?: number; go: boolean }
export interface Body {
  /** When they last moved something without touching it. */ wavedAt?: number;
  /** How often they have been treated, when a portal will take them again, and what the floor scanner last said. */ treated?: number; portAt?: number; tray?: string; /** Not on the crew list: somebody who came from outside. */ guest?: true; name: string; job: string; look: Look; hands: [Eid, Eid]; active: 0 | 1; slots: Record<string, Eid>;
  /** Made of metal: which kind, what is left in its battery, where the AI is looking, laws of its own, not yet chosen a kind, which camera they are watching. */
  /** What anybody can see is wrong with them. */ mark?: string; /** How much of a blow gets through, for whoever has braced themselves. */ shell?: number; chassis?: string; /** The cell in it, if not the one it came with. */ cell?: string; /** Out of a wreck, and looks it. */ worn?: boolean; /** Not a person at all: which creature, what is on its mind, somebody is playing it, when it died, running from something. */ beast?: string; wits?: Wits; played?: boolean; diedBeast?: number; fled?: number; power?: number; eye?: { x: number; y: number }; laws?: Law[]; fresh?: boolean; cam?: Eid;
  /** What only they can do; not to be seen from afar; out of the world until; the face they wear; cannot do harm; nothing but bones; already eaten. */
  /** Their guardian, the jetpack holding them up, and until when a crusher's mark lasts. */ guard?: Eid; /** Modules a cyborg has been fitted with. */ extra?: string[]; jet?: Eid; dent?: number; /** Whom they last fought, and when. */ foe?: Eid; foeAt?: number;
  gifts?: Gifts; cloak?: boolean; phase?: number; guise?: Form; mild?: boolean; bones?: boolean; eaten?: boolean; /** Cremated. */ ash?: boolean; /** Cursed, and since when; and an arm that is growing into something. */ cluwne?: number; sprout?: { at: number; last: number; item?: Eid }; ghost?: Ghost;
  downUntil: number; seat: Eid; inside: Eid; pulling: Eid; /** The shield they are standing behind, and whether the crafting list is open. */ braced?: Eid; bench?: boolean; /** How hard: 1 a hold, 2 by the throat. And when they may next try to wriggle out of one. */ grip?: 0 | 1 | 2; freeAt?: number; ui: Eid; wiring?: Eid; resistAt: number; /** Whom they mean to operate on. */ knife?: Eid; standAt: number; /** Leaning on a crate: which, and since when. */ lean?: { id: Eid; at: number; last: number };
  slideX: number; slideY: number; slideUntil: number; stepped: number; lookVer: number; invVer: number; nextUse: number;
  /** Handcuffs in place, whose blood is on them, and what is under their skin. */
  cuffs?: string; slowUntil?: number; bloody?: string[]; implants?: Record<string, number>;
  life: Life; doing: Doing | null; hitAt: number; combat: boolean; /** Where their blows are aimed; the chest when they have not said. */ zone?: Part; driftX: number; driftY: number; aim: Aim | null; queued: { a: number; id: Eid; x: number; y: number; wide: boolean; until: number } | null; lag: number; recoil: number; trail: [number, number][]; scan: Eid;
}
/** Something that takes a moment: it stops if you move, get hurt or let go of the tool. */
export interface Doing { label: string; from: number; until: number; x: number; y: number; item: Eid; target: Eid; sound?: string; done: () => void; brittle?: boolean }
export interface DoorState { state: 0 | 1 | 2 | 3; until: number; denyUntil: number }
export const DOOR = { closed: 0, opening: 1, open: 2, closing: 3 } as const;

/** Components are optional fields. A system works on whatever has the fields it needs. */
export interface Ent {
  id: Eid; p: string; def: Proto; x: number; y: number; dir: number;
  holder: Eid; slot: string; gx: number; gy: number; rot: number;
  body?: Body; door?: DoorState; rift?: Rift; locker?: { open: boolean; locked: boolean; /** What goes in here comes out of another. */ warp?: boolean };
  /** Built into this body and not to be parted from it; a door the AI has put current through. */ fixed?: Eid; live?: boolean; items?: Eid[]; loom?: Loom; /** A game under way on it, and who the bank has lent chips to. */ game?: Table; lent?: string[]; hidden?: Record<string, number>; parts?: Record<string, number>; reader?: string[][]; stock?: Record<string, number>; busyUntil?: number;
  on?: boolean; broken?: boolean; text?: string; count?: number; idName?: string; idJob?: string; access?: string[];
  /** What it passes for; a bomb that will not go off any more. */ as?: string; dud?: boolean; fly?: { vx: number; vy: number; left: number; by?: Eid }; /** What a PDA has sent and been sent. */ texts?: Text[]; textVer?: number; pulledBy?: Eid; color?: string; still?: boolean;
  /** Damage taken so far, and how far along its next building step is. */
  hurt?: number; work?: number; /** The one colour of pipe it joins, if somebody chose. */ lay?: number; /** A turbine's insides, and how a pipe dispenser is set. */ rotor?: Rotor; rpd?: Rpd; /** Burning until then, and by whose hand. */ pyre?: [number, Eid];
  /** False when a machine that needs power has none. */
  powered?: boolean; /** What a uniform tells the crew monitors, once somebody has set it. */ sensor?: number; charge?: number; air?: Mix; valve?: boolean; mode?: number; level?: number; welded?: boolean;
  /** Rounds left in a magazine or tube. */
  rounds?: number; /** Rounds put in by hand, the next to fire last. Beneath them are the kind it came with. */ shells?: string[]; alert?: number;
  /** What a cup, a meal or a puddle holds, in units. */
  soln?: Record<string, number>; crop?: Crop; core?: Core; hole?: Hole; /** The soil of a tray. */ bed?: Bed; /** Seeds, fruit and swabs: the plant they came from and its own numbers. */ gene?: Strain;
  /** Held open or shut by the shuttle, no longer asks for an ID, knocked out until, counting down. */
  /** Set by a remote to let anybody through. */ free?: boolean; /** A teleporter's two ends. */ ends?: Eid[]; bolt?: 'open' | 'shut'; /** Hostile code is holding the bolts, and can be told to let go. */ jam?: boolean; /** A firelock right beside another door. */ sill?: boolean; emagged?: boolean; dead?: number; fuse?: Fuse;
  /** A cloning pod's tank, the bodies a console keeps, the page of a gene it is showing, whose brain it is, which strain or gene is in it. */ vat?: Vat; /** A disposal unit's workings, and the way its load is going. */ chute?: Chute; ride?: Ride; copies?: Eid[]; page?: Page; mind?: Eid; strain?: number; kind?: string;
  /** Evidence on it, who has opened it, and what a scanner last read. */
  marks?: Marks; uses?: [number, string][]; note?: { of: string; marks: Marks; log?: [number, string][] };
  /** A cell door's sentence. */ timer?: { until: number; who: string }; /** The bomb's insides. */ nuke?: Nuke;
  /** Extra radio keys in a headset. */
  keys?: string[];
  /** How hot what it holds is, what is written on the label, and who last mixed in it. */
  /** Somebody small who lives in it. */ pal?: Pal; /** How a pump, filter or mixer is set, and the port a canister is fastened to. */ tune?: Tune; /** What a signaller sets off, and a thermoelectric generator's insides. */ tied?: Eid[]; teg?: Teg; port?: Eid; temp?: number; label?: string; /** A bounty label's number, and whose name is on the envelope. */ bounty?: number; post?: string; shop?: Shop; anom?: Anomaly; art?: Artifact; /** The anomaly a scanner or vessel is following. */ link?: Eid; /** Which particle an emitter fires. */ particle?: string; born?: number; lit?: boolean; touchedBy?: Eid;
}
/** One tile's hidden state: what is built on it and under it. */
export interface Tile { f: number; w: number; g: number; u: number; c: number }

/** Something that happened, for whoever is in a position to perceive it. */
export type Happening =
  | { k: 'hit'; id: Eid; kind: string }
  | { k: 'swing'; id: Eid; a: number; wide: boolean; p: string }
  | { k: 'shot'; x: number; y: number; a: number; d: number; kind: number }
  | { k: 'sound'; s: string; x: number; y: number; vol: number; range: number }
  | /** To one PDA: who carries it, or nobody, and whose it is. */ { k: 'text'; from: Eid; name: string; to: Eid; for: string; text: string; x: number; y: number }
  | { k: 'say'; who: Eid; name: string; text: string; ch: string; x: number; y: number }
  | { k: 'emote'; who: Eid; name: string; text: string; x: number; y: number }
  | { k: 'point'; who: Eid; x: number; y: number }
  | { k: 'tell'; to: Eid; text: string; tone?: 'info' | 'warn' }
  | { k: 'announce'; title: string; text: string; tone: 'info' | 'warn' | 'bad'; about: string; area: string }
  | { k: 'news'; who: Eid; name: string; title: string; text: string }
  | { k: 'boom'; x: number; y: number; r: number }
  | { k: 'took'; who: Eid; from: Eid; item: string } | { k: 'cell'; door: Eid; open: boolean }
  | { k: 'record'; name: string; status: Status; was: Status; why: string; by: string }
  | { k: 'vision'; to: Eid } | { k: 'role'; to: Eid } | { k: 'end' } | { k: 'offer'; kind: string } | { k: 'draft'; from: Eid; to: Eid } | { k: 'shape'; from: Eid; to: Eid } | { k: 'rose'; who: Eid } | { k: 'glare'; x: number; y: number; who?: Eid; by?: Eid } | { k: 'laws'; to: Eid } | { k: 'born'; x: number; y: number; by: Eid; /** Whose brain is in it. */ who?: Eid } | { k: 'cloned'; who: Eid }
  | { k: 'log'; who: Eid; text: string } | /** Something between two departments. */ { k: 'board'; from: string; to: string; what: string; how: 'asked' | 'done' | 'missed' | 'thank' | 'complain'; by: string } | /** A game won over a table. */ { k: 'game'; g: string; x: number; y: number; who: string; whom: string[] };

export const HANDS = ['hand0', 'hand1'] as const;
export const SLOTS = ['head', 'eyes', 'ears', 'mask', 'neck', 'jumpsuit', 'outer', 'gloves', 'shoes', 'back', 'belt', 'id', 'pocket1', 'pocket2', 'suitstorage'] as const;
const NEEDS_JUMPSUIT = ['pocket1', 'pocket2', 'id'];

export class World {
  tick = 0;
  rng: Rng;
  map: StationMap;
  ents = new Map<Eid, Ent>();
  bodies = new Set<Eid>();
  /** Animals and worse, never counted among the crew; tears in space; and fire on its way somewhere. */
  beasts = new Set<Eid>(); rifts = new Set<Eid>(); flames: { x: number; y: number; vx: number; vy: number; at: number; left: number; by: Eid; ball?: boolean }[] = [];
  /** What stands in the engine yard, and what has come out of it. */ yard = new Set<Eid>();
  jammers = new Set<Eid>(); /** Power sinks; and those whose implants wait for them to die. */ sinks = new Set<Eid>(); wired = new Set<Eid>(); /** Those with gifts, and things that will not be here long. */ gifted = new Set<Eid>(); fleeting = new Map<Eid, number>(); /** Staffs that fill up again, cocoons with somebody in them, and whether the dead can be heard. */ wands = new Set<Eid>(); cocoons = new Set<Eid>(); thin = false; /** Fires with a door on. */ pyres = new Set<Eid>();
  /** Beacons at work on the trade desk; small assistants that are awake. */ hijacks = new Set<Eid>(); /** What sits on the pipes. */ fittings = new Set<Eid>(); /** Tiles where a machine has just taken the place of a pipe, so what was in it stays in the rest. */ capped = new Set<number>(); /** Tanks that may not hold, and dispensers laying pipe as they go. */ strained = new Set<Eid>(); layers = new Set<Eid>(); pals = new Set<Eid>();
  /** Mines, turrets, leaks and wells; people made to look like things; things hooked to a fulton, and when each goes; those with a guardian in them. */ fields = new Set<Eid>(); hiding = new Set<Eid>(); flights = new Map<Eid, number>(); hosts = new Set<Eid>();
  doors = new Set<Eid>();
  moving = new Set<Eid>(); // thrown or dragged things
  servers = new Set<Eid>(); /** Illnesses met so far this round, how its genes are spelt, pods growing somebody, analysers making vaccine. */ strains: Bug[] = []; spells = new Map<string, Spell>(); vats = new Set<Eid>(); brewing = new Map<Eid, number>(); /** Disposal units about to go off, and loads on their way. */ bins = new Set<Eid>(); tubes = new Set<Eid>();
  happenings: Happening[] = [];
  /** How many solid things stand on each tile, not counting walls. */
  private solid: Uint8Array;
  wallKind: Uint8Array; // see wallKindOf
  /** This shift's own copy of the station: people can take it apart. */
  floor: Uint8Array; wall: Uint8Array; under: Uint8Array;
  /** Grille standing under a window: 1 whole, 2 broken. */
  grille: Uint8Array;
  tileHurt = new Map<number, number>(); tileWork = new Map<number, { to: string; step: number }>();
  /** Tiles that differ from the plans, with the moment they last changed. */
  edits = new Map<number, number>(); tileVer = 0;
  /** Set when cables, pipes or machines change, so the networks are traced again. */
  rewire = true;
  gas: Gas;
  machines = new Set<Eid>(); // everything that draws or carries power
  shots: Shot[] = [];
  fuses = new Set<Eid>(); /** Radio channels that are only static just now. */ jammed = new Set<string>();
  /** The story of this shift, when somebody is keeping one. */
  round: Round | null = null;
  /** Counts the shuttle's comings and goings, so routes are worked out afresh. */
  hauled = 0;
  machinesOn = new Set<Eid>(); crops = new Set<Eid>(); puddles = new Set<Eid>(); /** Kudzu, by the tile it covers. */ vines = new Map<number, Eid>(); cores = new Set<Eid>(); freezers = new Set<Eid>(); sun: Sun;
  board: Board; cargo: Cargo; sci: Science = newScience(); shops = new Set<Eid>(); pull: Pull; anomalies = new Set<Eid>(); artifacts = new Set<Eid>(); apes = new Set<Eid>(); /** Which shuttles are at the station. */ evacIn = false; podsOut = false; supplyIn = false; raidIn = false; /** Every bomb there is, and the disk they want. */ nukes = new Set<Eid>(); disk: Eid = 0;
  /** The alert level, what has been printed, and who is playing what. */ /** Machines blowing or sucking air, things burning down, open portals, gravity generators and whether they have stopped, and floors sealed by hard light. */ busyAir = new Set<Eid>(); burning = new Set<Eid>(); portals = new Set<Eid>(); gravity = new Set<Eid>(); floaty = false; /** Every maintenance door stands unlocked, by order of the bridge. */ maintOpen = false; fans = new Set<number>(); alert: Level = 'green'; news: Story[] = []; newsVer = 0; crewVer = 0; playing = new Set<Eid>();
  clouds = new Set<Eid>(); benches = new Set<Eid>(); canisters = new Set<Eid>(); alarms = new Set<Eid>();
  private buckets: (Set<Eid> | undefined)[];
  private nextId = 1;
  readonly w: number;
  readonly h: number;

  /** What the machines are told to do, and when that last changed. */ laws: Law[] = startLaws(); lawVer = 0; seed: number; looms = new Map<string, Wire[]>(); hacked = new Set<number>(); /** Boards and packs with somebody sitting at them. */ tables = new Set<number>();
  constructor(map: StationMap, seed: number) {
    // The shuttle moves, so this shift needs its own copy of the plans.
    if (map.dock || map.supply || map.raid) map = { ...map, floor: map.floor.slice(), wall: map.wall.slice(), area: map.area.slice() };
    this.map = map; this.seed = seed; this.rng = new Rng(seed); this.board = newBoard(seed); this.cargo = newCargo(this); this.pull = newPull(this); this.sun = newSun(this); this.w = map.w; this.h = map.h;
    const n = map.w * map.h;
    this.solid = new Uint8Array(n); this.buckets = new Array(n);
    this.floor = Uint8Array.from(map.floor); this.wall = Uint8Array.from(map.wall); this.under = Uint8Array.from(map.under);
    this.wallKind = Uint8Array.from(map.wall, (v) => wallKindOf(map.walls[v - 1]));
    this.grille = Uint8Array.from(map.wall, (v) => (v && WINDOW_WALLS.has(map.walls[v - 1]) ? 1 : 0));
    this.dark = Uint8Array.from(this.wallKind, (v) => (v === 1 ? 1 : 0));
    this.gas = new Gas(map.w, map.h);
    for (let k = 0; k < n; k++) {
      const shut = this.wallKind[k] === 1 || this.wallKind[k] === 2;
      this.gas.open[k] = shut ? 0 : 1; const bare = !this.floor[k] || map.floors[this.floor[k] - 1] === 'Lattice'; this.gas.space[k] = bare ? 1 : 0;
      if (!bare && !shut) this.gas.fill(k, { Oxygen: CELL_MOLES * 0.21, Nitrogen: CELL_MOLES * 0.79 }); if (!bare && !shut && map.areas[map.area[k] - 1]?.id === ROOM) flood(this, k);
      const tank = map.areas[map.area[k] - 1]; if (tank?.tank && !bare && !shut) this.gas.fill(k, tank.kpa ? { [tank.tank]: (tank.kpa * CELL) / (R * T20) } : {}, T20);
    }
    for (const e of map.entities) this.placeFromMap(e.p, e.x, e.y, e.d ?? 0, e.color);
    this.vary(); commission(this);
  }

  get seconds() { return this.tick / TICK_RATE; }
  ticks(sec: number) { return this.tick + Math.max(1, Math.round(sec * TICK_RATE)); }
  get(id: Eid): Ent | undefined { return this.ents.get(id); }

  // ---- grid ----------------------------------------------------------------
  at(tx: number, ty: number) { return ty * this.w + tx; }
  inside(tx: number, ty: number) { return tx >= 0 && ty >= 0 && tx < this.w && ty < this.h; }
  floorAt(tx: number, ty: number) { return this.inside(tx, ty) ? this.floor[this.at(tx, ty)] : 0; }
  /** A wall nothing can be seen or fetched from. Broken glass lies in its window frame, and is no trouble there. */
  buried(tx: number, ty: number) { return !!this.wallAt(tx, ty) && !/Window|Grille/.test(this.wallId(this.at(tx, ty)) ?? ''); }
  /** Where something put at x, y can really lie: there, or beside a wall that is in the way, as near as can be to where it came from. */
  clear(x: number, y: number, fx = x, fy = y): [number, number] {
    const tx = Math.floor(x), ty = Math.floor(y); if (!this.buried(tx, ty)) return [x, y]; let best: [number, number] | null = null, d = 1e9;
    for (let r = 1; r < 3 && !best; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (this.wallAt(tx + i, ty + j) || !this.floorAt(tx + i, ty + j)) continue; const cx = tx + i + 0.5, cy = ty + j + 0.5, n = Math.hypot(cx - fx, cy - fy) - (j > 0 ? 0.05 : 0); /* things on a wall mostly face down the screen */ if (n < d) { d = n; best = [cx, cy]; } }
    return best ?? [x, y];
  }
  wallAt(tx: number, ty: number) { return this.inside(tx, ty) ? this.wallKind[this.at(tx, ty)] : 0; }
  areaAt(x: number, y: number) { const a = this.inside(x | 0, y | 0) ? this.map.area[this.at(x | 0, y | 0)] : 0; return a ? this.map.areas[a - 1] : null; }
  /** Walls, furniture, closed doors and the edge of the map. Open space does not stop anyone. */
  blocked = this.stops();
  /** Everybody who works here, dead or alive. Uninvited guests are nobody's crew. */
  crew(): Ent[] { const l: Ent[] = []; for (const i of this.bodies) { const e = this.ents.get(i)!; if (!e.body!.guest) l.push(e); } return l; }
  wallId(k: number): string | undefined { return this.map.walls[this.wall[k] - 1]; }
  floorId(k: number): string | undefined { return this.map.floors[this.floor[k] - 1]; }
  /** Nothing to stand on or hold within a tile: you float. */
  adrift(x: number, y: number) { const tx = Math.floor(x), ty = Math.floor(y); if (this.floorAt(tx, ty)) return false; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (this.floorAt(tx + a, ty + b)) return false; return true; }
  /** Changes what is built on a tile. Air, sight, movement and power all follow from here. */
  setTile(k: number, t: { wall?: string | null; floor?: string | null; grille?: number; under?: number }) {
    const was = this.wallKind[k];
    if (t.wall !== undefined) { this.wall[k] = t.wall ? this.map.walls.indexOf(t.wall) + 1 : 0; this.wallKind[k] = wallKindOf(t.wall ?? undefined); this.tileHurt.delete(k); this.tileWork.delete(k); }
    if (t.grille !== undefined) this.grille[k] = t.grille;
    if (t.under !== undefined && t.under !== this.under[k]) { this.under[k] = t.under; this.rewire = true; }
    if (t.floor !== undefined) { this.floor[k] = t.floor ? this.map.floors.indexOf(t.floor) + 1 : 0; this.gas.setSpace(k, !this.floor[k] || t.floor === 'Lattice'); }
    const now = this.wallKind[k];
    if (was !== now) { this.airtight(k); this.relight(k); }
    if (!was && now) for (const id of [...this.on(k % this.w, Math.floor(k / this.w))]) { const e = this.get(id); if (e?.def.item && !e.holder && !e.fixed) { const [x, y] = this.clear(e.x, e.y); this.moveTo(e, x, y); this.touch(e); } } // nobody bricks up the spanner
    this.mark(k);
  }
  /** Carries tiles, air and all, `off` places along. The places they came from are left to space. */
  shift(from: number[], off: number) {
    const g = this.gas;
    for (const k of from) {
      const n = k + off; for (const l of [this.floor, this.wall, this.wallKind, this.under, this.grille, this.dark]) { l[n] = l[k]; l[k] = 0; }
      const h = this.tileHurt.get(k); this.tileHurt.delete(k); this.tileWork.delete(k); if (h) this.tileHurt.set(n, h); else this.tileHurt.delete(n);
      const shut = this.wallKind[n] === 1 || this.wallKind[n] === 2, air = g.at(k); g.setSpace(n, !this.floor[n]); g.setOpen(n, !shut); if (!shut && this.floor[n]) g.put(n, air); g.setSpace(k, true); g.setOpen(k, true); this.mark(k); this.mark(n);
    }
    this.sightVer++;
  }
  mark(k: number) { this.edits.set(k, ++this.tileVer); }
  private airtight(k: number) {
    const kind = this.wallKind[k], d = this.doorAt(k % this.w, Math.floor(k / this.w));
    this.gas.setOpen(k, kind !== 1 && kind !== 2 && !this.fans.has(k) && (!d || d.door!.state === DOOR.open || d.door!.state === DOOR.opening), true);
  }
  cracks(k: number): number { const h = this.tileHurt.get(k); if (!h) return 0; const n = PROTOS[this.wallId(k)!]?.hp?.n ?? 100; return Math.min(3, 1 + Math.floor((h / n) * 3)); }
  tile(k: number): Tile { return { f: this.floor[k], w: this.wall[k], g: this.grille[k], u: this.under[k], c: this.cracks(k) }; }
  /** Why a firelock is shut: bad air or fire on one side of it. */
  trouble(d: Ent): boolean {
    const k = this.at(Math.floor(d.x), Math.floor(d.y)), g = this.gas; let lo = Infinity, hi = -Infinity, hot = false;
    for (const o of [1, -1, this.w, -this.w]) { const n = k + o; if (!g.open[n]) continue; const p = g.pressure(n); lo = Math.min(lo, p); hi = Math.max(hi, p); if (g.fire[n] || (g.temp[n] > 330 && p > 5)) hot = true; }
    // One on the step of a doorway minds only lost air: there is a door there for the rest, and nobody should be shut in with a fire.
    d.sill ??= [1, -1, this.w, -this.w].some((o) => { const n = this.doorAt((k + o) % this.w, Math.floor((k + o) / this.w)); return !!n && !n.def.door!.firelock; });
    if (d.sill) return lo < 60;
    return hot || (hi > -Infinity && (hi - lo > 20 || lo < 60));
  }
  doorAt(tx: number, ty: number): Ent | undefined {
    for (const id of this.on(tx, ty)) { const e = this.ents.get(id)!; if (e.door) return e; }
    return undefined;
  }
  /** Stops sight: solid walls, and closed doors without glass. */
  opaque = this.hides();
  private stops() { return (tx: number, ty: number): boolean => tx < 1 || ty < 1 || tx >= this.w - 1 || ty >= this.h - 1 || this.wallKind[this.at(tx, ty)] > 0 || this.solid[this.at(tx, ty)] > 0; }
  private hides() { return (tx: number, ty: number): boolean => this.inside(tx, ty) && this.dark[this.at(tx, ty)] > 0; }
  /** Back from being put away. */
  revive() { this.blocked = this.stops(); this.opaque = this.hides(); for (const e of this.ents.values()) if (e.body) e.body.doing = null; }
  private dark!: Uint8Array;
  /** Smoke, by tile: how many clouds of it. */ private fog = new Map<number, number>();
  haze(k: number, n: number) { const v = (this.fog.get(k) ?? 0) + n; if (v > 0) this.fog.set(k, v); else this.fog.delete(k); this.relight(k); }
  private relight(k: number) { const d = this.doorAt(k % this.w, Math.floor(k / this.w)), v = this.wallKind[k] === 1 || this.fog.has(k) || (d && d.def.occluder !== false && (d.door!.state === DOOR.closed || d.door!.state === DOOR.closing)) ? 1 : 0; if (this.dark[k] !== v) { this.dark[k] = v; this.sightVer++; } }
  /** Goes up whenever a door changes what can be seen, so views can be cached. */
  sightVer = 0;
  on(tx: number, ty: number): Iterable<Eid> { return (this.inside(tx, ty) && this.buckets[this.at(tx, ty)]) || []; }
  *near(x: number, y: number, r: number): Iterable<Ent> {
    for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++) for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) for (const id of this.on(tx, ty)) yield this.ents.get(id)!;
  }

  private isSolidNow(e: Ent): boolean {
    if (e.door) return e.door.state !== DOOR.open; // SS14: passable only once the opening delay has passed
    if (e.pulledBy || (e.locker?.open && !e.def.locker!.tray)) return false;
    return isSolid(e.def);
  }
  private solidMark = new Map<Eid, number>();
  /** Call after anything that changes whether, or where, an entity blocks the way. */
  refreshSolid(e: Ent) {
    if (e.door) {
      const k = this.at(Math.floor(e.x), Math.floor(e.y)), v = e.def.occluder !== false && (e.door.state === DOOR.closed || e.door.state === DOOR.closing) ? 1 : 0;
      const dim = v || this.fog.has(k) || this.wallKind[k] === 1 ? 1 : 0; if (this.dark[k] !== dim) { this.dark[k] = dim; this.sightVer++; }
      this.gas.setOpen(k, this.ents.has(e.id) && e.door.state !== DOOR.open && e.door.state !== DOOR.opening ? false : !this.wallAt(Math.floor(e.x), Math.floor(e.y)));
    }
    const was = this.solidMark.get(e.id);
    const now = !e.holder && this.ents.has(e.id) && this.isSolidNow(e) ? this.at(Math.floor(e.x), Math.floor(e.y)) : undefined;
    if (was === now) return;
    if (was !== undefined) this.solid[was]--;
    if (now !== undefined) { this.solid[now]++; this.solidMark.set(e.id, now); } else this.solidMark.delete(e.id);
  }

  // ---- creating and moving things ------------------------------------------
  private bucketOf = new Map<Eid, number>();
  private track(e: Ent) {
    const was = this.bucketOf.get(e.id), now = e.holder || !this.ents.has(e.id) || !this.inside(Math.floor(e.x), Math.floor(e.y)) ? undefined : this.at(Math.floor(e.x), Math.floor(e.y));
    if (was !== now) {
      if (was !== undefined) this.buckets[was]!.delete(e.id);
      if (now !== undefined) { (this.buckets[now] ??= new Set()).add(e.id); this.bucketOf.set(e.id, now); } else this.bucketOf.delete(e.id);
    }
    this.refreshSolid(e);
  }

  create(p: string, x: number, y: number, dir = 0): Ent {
    const def = p === 'Human' ? HUMAN : PROTOS[p];
    if (!def) throw new Error(`unknown prototype ${p}`);
    const e: Ent = { id: this.nextId++, p, def, x, y, dir, holder: 0, slot: '', gx: 0, gy: 0, rot: 0 };
    this.ents.set(e.id, e); if (p === 'RoomSwitch') e.on = true; if (p === 'GravityGeneratorMini') this.gravity.add(e.id); if (FAN.test(p)) { const k = this.at(Math.floor(x), Math.floor(y)); this.fans.add(k); this.airtight(k); } if (p === 'PowerSink') this.sinks.add(e.id); if (YARD.test(p)) newYard(this, e);
    if (def.door) { e.door = { state: def.door.firelock ? DOOR.open : DOOR.closed, until: 0, denyUntil: 0 }; this.doors.add(e.id); }
    if (def.locker) { if (def.locker.tray) e.still = true; e.locker = { open: false, locked: def.lock?.locked ?? false }; e.items = []; }
    if (def.storage) e.items = [];
    if (def.vending) e.stock = { ...def.vending.stock };
    if (def.light) e.on = def.light.on;
    if (def.paper) e.text = def.paper.text;
    if (def.stack) e.count = def.stack.count;
    if (def.telecom) this.servers.add(e.id);
    if (def.idCard) { e.idJob = def.idCard.job; e.access = def.idCard.job ? [...(JOB[def.idCard.job]?.access ?? []), ...(this.short ? JOB[def.idCard.job]?.extra ?? [] : [])] : (def.access ?? []).slice(); }
    if (def.tank ?? def.canister) { const t = (def.tank ?? def.canister)!; e.air = mix(t.volume, t.moles, T20); }
    if (def.canister) this.canisters.add(e.id); if (def.heater || /^CryoPod/.test(p)) this.benches.add(e.id); if (/^(ChemMaster|CryoPod)/.test(p) || def.heater) e.items = [];
    if (/^AirAlarm/.test(p)) this.alarms.add(e.id);
    if (KIT.test(p) && this.tick === 0) e.still = true; if (p === 'Crystal') { e.core = newCore(); this.cores.add(e.id); } if (/^GasThermoMachineFreezer/.test(p)) { e.mode = 120; e.on = true; this.freezers.add(e.id); } if (p === 'Emitter') e.on = false; if (isGen(p)) { e.on = false; e.charge = 0; e.mode = 30000; }
    if (FITTING.test(p) || (ENDING.test(p) && !/Vent(Pump|Scrubber)/.test(p) && (!/Outlet/.test(p) || this.map.areas[this.map.area[this.at(Math.floor(x), Math.floor(y))] - 1]?.tank))) { this.fittings.add(e.id); e.tune = newTune(p); if (/Heater/.test(p)) { e.mode = 293.15; e.on = false; } if (/Outlet/.test(p)) e.on = true; }
    if (/^AmeController/.test(p)) { e.charge = 0; e.on = false; e.level = 2; } // the engine is cold until an engineer fuels it, as in SS14
    if (def.battery) e.charge = def.battery.start;
    if (def.soln && !/^(Booze|Soda|Chem)D/.test(p)) e.soln = { ...def.soln.has };
    if (def.oven || /ReagentGrinder|^SmartFridge|^MachineCentrifuge|^MachineElectrolysis/.test(p)) e.items = [];
    if (def.ammo) e.rounds = def.ammo.proto ? def.ammo.cap : 0; if (WANDS[p]) e.rounds = WANDS[p].n;
    if (def.gun?.mags) { e.items = []; if (def.gun.mag) this.put(this.create(def.gun.mag, x, y), e, 'mag'); }
    if (/Recharger/.test(p)) e.items = [];
    if ((def.power || def.cell || def.supply != null || /^Gas(Miner|Outlet)/.test(p)) && !def.item) { this.machines.add(e.id); this.rewire = true; if (def.power) e.powered = true; }
    if (def.pda) {
      e.items = [];
      if (def.pda.idCard && PROTOS[def.pda.idCard]) { const c = this.create(def.pda.idCard, x, y); this.put(c, e, 'pda'); }
    }
    this.track(e);
    if (def.fill && e.items) this.fill(def.fill, e);
    return e;
  }

  private placeFromMap(p: string, tx: number, ty: number, d: number, color?: string) {
    const e = this.create(p, tx + 0.5, ty + 0.5, d);
    if (color) e.color = color;
    e.still = !e.def.item;
    if (e.def.item && [...this.on(tx, ty)].some((id) => this.ents.get(id)!.def.layers?.includes('TableLayer'))) { e.x += this.rng.range(-0.15, 0.15); e.y += this.rng.range(-0.15, 0.1); this.track(e); }
  }

  /** Small differences every shift: dead lights, missing stock, things left lying about. */
  private vary() {
    const r = this.rng;
    const junk = ['TrashBananaPeel', 'CrowbarRed', 'Paper', 'FlashlightLantern', 'Pen', 'CigPackRed', 'Lighter', 'Wrench', 'Screwdriver', 'BookRandom'].filter((p) => PROTOS[p]?.item);
    for (const e of [...this.ents.values()]) {
      if (/light/i.test(e.p) && e.still && e.def.light) {
        const maint = this.areaAt(e.x, e.y)?.maint;
        if (r.chance(maint ? 0.3 : 0.04)) { e.on = false; e.broken = true; }
      }
      if (e.stock) for (const k of Object.keys(e.stock)) if (r.chance(0.4)) e.stock[k] = Math.max(0, e.stock[k] - r.int(3));
    }
    const maint: [number, number][] = [];
    this.map.area.forEach((a, k) => { if (a && this.map.areas[a - 1].maint && !this.blocked(k % this.w, Math.floor(k / this.w))) maint.push([k % this.w, Math.floor(k / this.w)]); });
    for (let i = 0; i < 26 && maint.length; i++) { const [tx, ty] = r.pick(maint); this.create(r.pick(junk), tx + r.range(0.3, 0.7), ty + r.range(0.3, 0.7)); }
    // What the last crew left behind: spills in the corridors and wrappers on the floor.
    const halls: [number, number][] = [];
    this.map.area.forEach((a, k) => { if (a && /^(hall|bar|arrivals|lockers|kitchen|medLobby|engLobby)/.test(this.map.areas[a - 1].id) && !this.blocked(k % this.w, Math.floor(k / this.w)) && !this.doorAt(k % this.w, Math.floor(k / this.w))) halls.push([k % this.w, Math.floor(k / this.w)]); });
    for (let i = 0; i < 9 && halls.length; i++) { const [tx, ty] = r.pick(halls); spill(this, tx + 0.5, ty + 0.5, r.pick([{ Cola: 9 }, { Coffee: 12 }, { Blood: 5 }, { Milk: 10 }, { JuiceTomato: 8 }] as Record<string, number>[])); }
    const litter = ['FoodPacketRaisinsTrash', 'FoodPacketChocolateTrash', 'TrashBananaPeel', 'DrinkColaCanTrash', 'FoodPacketCnDsTrash', 'Eggshells', 'FoodPlateTrash'].filter((p) => PROTOS[p]?.item);
    for (let i = 0; i < 12 && halls.length; i++) { const [tx, ty] = r.pick(halls); this.create(r.pick(litter), tx + r.range(0.2, 0.8), ty + r.range(0.2, 0.8)); }
    // A crate or two dragged into the tunnels, never sealing one.
    for (let i = 0; i < 5 && maint.length; i++) {
      const [tx, ty] = r.pick(maint);
      const ways = [[0, 1], [0, -1], [1, 0], [-1, 0]].filter(([dx, dy]) => !this.blocked(tx + dx, ty + dy)).length;
      const door = [...this.near(tx + 0.5, ty + 0.5, 1.2)].some((e) => e.door);
      if (ways === 3 && !door) this.create('CrateGenericSteel', tx + 0.5, ty + 0.5);
    }
  }

  remove(e: Ent) {
    if (FAN.test(e.p)) { const k = this.at(Math.floor(e.x), Math.floor(e.y)); this.fans.delete(k); this.airtight(k); }
    for (const id of e.items ?? []) { const c = this.ents.get(id); if (c) { c.holder = 0; this.remove(c); } }
    if (e.body?.slots._snag) { const m = this.ents.get(e.body.slots._snag); if (m) this.toFloor(m, e.x, e.y); }
    if (e.body?.slots._mech) { const m = this.ents.get(e.body.slots._mech); if (m) this.toFloor(m, e.x, e.y); }
    if (e.body) for (const id of [...e.body.hands, ...Object.values(e.body.slots)]) { const c = this.ents.get(id); if (c) { c.holder = 0; this.remove(c); } }
    if (e.holder) this.detach(e);
    this.ents.delete(e.id); this.bodies.delete(e.id); this.beasts.delete(e.id); this.rifts.delete(e.id); this.nukes.delete(e.id); this.yard.delete(e.id); this.doors.delete(e.id); this.moving.delete(e.id); this.fuses.delete(e.id); this.playing.delete(e.id); this.servers.delete(e.id); if (this.machines.delete(e.id)) this.rewire = true;
    this.track(e);
  }

  moveTo(e: Ent, x: number, y: number) { if (!Number.isFinite(x + y)) return this.log(e.id, 'was sent nowhere'); /* one bad sum must never hang a round */ e.x = x; e.y = y; this.track(e); }

  /** Takes an entity out of whatever holds it, without deciding where it goes next. */
  detach(e: Ent) {
    const h = this.ents.get(e.holder);
    if (h?.body) {
      const i = HANDS.indexOf(e.slot as any);
      if (i >= 0) h.body.hands[i] = 0; else delete h.body.slots[e.slot];
      h.body.lookVer++; h.body.invVer++;
    }
    if (h?.items) { h.items = h.items.filter((id) => id !== e.id); this.touch(h); }
    e.holder = 0; e.slot = '';
  }

  /** Puts an entity in a hand, a clothing slot or a container. Callers check the rules first. */
  put(e: Ent, holder: Ent, slot: string) {
    if (e.fixed && holder.id !== e.fixed && holder.fixed !== e.fixed && retract(this, e)) return;
    if (e.holder) this.detach(e);
    if (e.pulledBy) { const p = this.ents.get(e.pulledBy); if (p?.body) p.body.pulling = p.body.grip = 0; e.pulledBy = undefined; }
    delete e.fly; this.moving.delete(e.id);
    e.holder = holder.id; e.slot = slot;
    if (holder.body) {
      const i = HANDS.indexOf(slot as any);
      if (i >= 0) holder.body.hands[i] = e.id; else holder.body.slots[slot] = e.id;
      holder.body.lookVer++; holder.body.invVer++;
    } else { holder.items!.push(e.id); this.touch(holder); }
    this.track(e);
  }

  /** Marks a container as changed for everyone who has it open or is carrying it. */
  touched = new Set<Eid>();
  touch(e: Ent) { this.touched.add(e.id); const o = this.owner(e); if (o?.body) o.body.invVer++; }

  toFloor(e: Ent, x: number, y: number) {
    if (e.fixed && retract(this, e)) return;
    if (e.holder) this.detach(e);
    e.x = x; e.y = y;
    this.track(e);
  }

  /** The outermost thing holding this one: a person, a locker, or itself. */
  owner(e: Ent): Ent { let o = e; for (let i = 0; i < 12 && o.holder; i++) o = this.ents.get(o.holder)!; return o; }
  /** Where something is in the world, even inside a bag. */
  where(e: Ent): Ent { const o = this.owner(e); if (o.body?.inside) return this.ents.get(o.body.inside) ?? o; return o; }

  // ---- containers ----------------------------------------------------------
  private fill(t: FillTable, into: Ent) { this.roll(t, (id) => this.store(this.create(id, into.x, into.y), into, true)); }
  /** Rolls a table of things and names what came up. */
  roll(t: FillTable, got?: (id: string) => void, depth = 0): string[] {
    const r = this.rng, out: string[] = [], put = got ?? ((id) => { out.push(id); }); this.rollInto(t, put, depth, r); return out;
  }
  private rollInto(t: FillTable, put: (id: string) => void, depth: number, r: World['rng']) {
    if (depth > 12 || t.type === 'none' || (t.prob != null && !r.chance(t.prob))) return;
    const rolls = t.rolls ? t.rolls[0] + r.int(t.rolls[1] - t.rolls[0] + 1) : 1;
    for (let i = 0; i < rolls; i++) {
      if ('children' in t) {
        if (t.type === 'all') for (const c of t.children) this.rollInto(c, put, depth + 1, r);
        else if (t.children.length) this.rollInto(r.weighted(t.children, (c) => c.weight ?? 1), put, depth + 1, r);
      }
      else if (PROTOS[t.id]) {
        const n = (t.min ?? 1) + r.int(Math.max(0, (t.max ?? t.min ?? 1) - (t.min ?? 1)) + 1);
        for (let j = 0; j < n; j++) put(t.id);
      }
    }
  }

  /** Free position for an item in a bag's grid, trying each rotation, or null. */
  fit(e: Ent, bag: Ent): { gx: number; gy: number; rot: number } | null {
    const grid = bag.def.storage!.grid, taken = new Set<number>();
    for (const id of bag.items!) { const o = this.ents.get(id)!; if (o === e) continue; for (const [x, y] of cells(shapeOf(o.def), o.rot)) taken.add((o.gy + y) * 64 + o.gx + x); }
    const free = (x: number, y: number) => grid.some(([a, b, c, d]) => x >= a && x <= c && y >= b && y <= d) && !taken.has(y * 64 + x);
    const [w, h] = gridSize(grid);
    for (let rot = 0; rot < 4; rot++) {
      const shape = cells(shapeOf(e.def), rot);
      for (let gy = 0; gy < h; gy++) for (let gx = 0; gx < w; gx++) if (shape.every(([x, y]) => free(gx + x, gy + y))) return { gx, gy, rot };
    }
    return null;
  }

  /** Why an item cannot go in a bag, or null if it can. */
  storeProblem(e: Ent, bag: Ent): string | null {
    if (e.fixed && bag.fixed !== e.fixed) return 'It is built in.';
    if (!e.def.item) return 'That does not go in there.';
    for (let o: Ent | undefined = bag; o; o = this.ents.get(o.holder)) if (o === e) return 'It cannot hold itself.';
    if (bag.locker) return bag.locker.open ? 'Put it on the floor inside instead.' : 'It is closed.';
    const s = bag.def.storage;
    if (!s) return 'That is not a container.';
    const tags = e.def.tags ?? [];
    if ((s.whitelistTags || s.whitelistComps) && !s.whitelistTags?.some((t) => tags.includes(t)) && !s.whitelistComps?.some((c) => e.def.comps?.includes(c))) return `The ${bag.def.name} does not take that.`;
    if (s.blacklistTags?.some((t) => tags.includes(t))) return `The ${bag.def.name} does not take that.`;
    if (sizeRank(e.def.item.size) > maxRank(bag.def)) return `The ${e.def.name} is too big.`;
    if (e.def.storage && maxRank(e.def) >= maxRank(bag.def)) return `The ${e.def.name} is too big.`;
    if (!this.fit(e, bag)) return `No room left in the ${bag.def.name}.`;
    return null;
  }

  /** Stores an item. At round start `force` lets a filled box hold what SS14 packs in it. */
  store(e: Ent, bag: Ent, force = false): boolean {
    if (bag.def.storage) {
      if (!force && this.storeProblem(e, bag)) return false;
      const spot = this.fit(e, bag);
      if (!spot) { if (force) this.remove(e); return false; }
      Object.assign(e, spot);
    }
    this.put(e, bag, 'store');
    return true;
  }

  // ---- people --------------------------------------------------------------
  /** SS14 widens some jobs' access while fewer than 15 people play. */
  short = true;
  newBody(name: string, job: string, look: Look): Body { return { name, job, look, hands: [0, 0], active: 0, slots: {}, downUntil: 0, seat: 0, inside: 0, pulling: 0, ui: 0, resistAt: 0, standAt: 0, slideX: 0, slideY: 0, slideUntil: 0, stepped: 0, lookVer: 1, invVer: 1, nextUse: 0, life: newLife(), doing: null, hitAt: 0, combat: false, driftX: 0, driftY: 0, aim: null, queued: null, lag: 0, recoil: 0, trail: [], scan: 0 }; }
  spawnBody(name: string, job: string, look: Look, x: number, y: number): Ent {
    const e = this.create('Human', x, y);
    e.body = this.newBody(name, job, look);
    this.bodies.add(e.id); const [H, T] = [KITCHEN.hunger.start, KITCHEN.thirst.start]; e.body.life.food = this.rng.range(H[0], H[1]); e.body.life.water = this.rng.range(T[0], T[1]);
    const def = JOB[job];
    if (def) {
      const packs: string[] = [];
      const wear = (g: { equipment: Record<string, string>; back: string[]; hands: string[] }) => {
        for (const [slot, id] of Object.entries(g.equipment)) if (PROTOS[id] && !e.body!.slots[slot]) this.put(this.create(id, x, y), e, slot);
        packs.push(...g.back, ...g.hands);
      };
      for (const g of def.gear) if (!g.optional || this.rng.chance(0.4)) wear(look.body === 'm' || g.options.length < 2 ? g.options[0] : this.rng.pick(g.options));
      wear(def.base);
      const bag = this.get(e.body.slots.back);
      for (const id of packs) if (PROTOS[id] && bag) this.store(this.create(id, x, y), bag, true);
      const pda = this.get(e.body.slots.id);
      const card = pda?.def.idCard ? pda : pda?.items?.length ? this.get(pda.items[0]) : undefined;
      if (card) { card.idName = name; card.idJob = job; }
    }
    if (def?.implants?.some((i) => /MindShield/.test(i))) e.body.implants = { MindShieldImplant: 1 };
    if (job === 'StationAi' || job === 'Borg') wake(this, e);
    return e;
  }

  /** The ID a person is showing: worn, in the PDA, or in a hand. */
  idsOf(e: Ent): Ent[] {
    const out: Ent[] = [];
    for (const id of [e.body!.slots.id, ...e.body!.hands]) {
      const it = this.get(id); if (!it) continue;
      if (it.def.idCard) out.push(it);
      if (it.def.pda) for (const c of it.items ?? []) { const card = this.get(c); if (card?.def.idCard) out.push(card); }
    }
    return out;
  }
  wornId(e: Ent): Ent | undefined { const it = this.get(e.body!.slots.id); return it?.def.idCard ? it : it?.items?.map((i) => this.get(i)!).find((c) => c.def.idCard); }
  /** What onlookers call someone: their face, or their ID when the face is covered. */
  nameOf(e: Ent): string { if (e.pal) return e.pal.name;
    const b = e.body!; if (b.chassis || b.beast) return b.name; if (b.life.lost?.includes('head')) return this.wornId(e)?.idName ?? 'Unknown';
    const hidden = ['mask', 'head'].some((s) => { const c = this.get(b.slots[s])?.def.hidesFace; return c === 'full'; }) ||
      (['mask', 'head', 'eyes'].map((s) => this.get(b.slots[s])?.def.hidesFace).filter((c) => c && c !== 'none').length > 1);
    return hidden ? this.wornId(e)?.idName ?? 'Unknown' : b.guise?.name ?? b.name;
  }
  /** Whether a door, locker or panel gives way to somebody. */
  opens(e: Ent, t: Ent, reader = t.reader ?? t.def.reader): boolean { return !!t.emagged || !!t.free || (this.maintOpen && !t.reader && reader === t.def.reader && isMaint(t.p, reader)) || (!!t.loom && out(this, t, 'access')) || this.allowed(e, reader); }
  allowed(e: Ent, reader: string[][] | undefined): boolean {
    if (e.body?.chassis && !CHASSIS[e.body.chassis]?.foe) return true;
    if (!reader?.length) return true;
    const have = new Set(e.body?.chassis ? STRANGE : [...this.idsOf(e).flatMap((c) => c.access ?? []), ...(e.body?.slots._mech ? this.ents.get(e.body.slots._mech)?.def.access ?? [] : [])]);
    return reader.some((set) => set.every((t) => have.has(t)));
  }

  /** Can this container's contents be dropped when a jumpsuit comes off. */
  loseDependents(e: Ent, slot: string) {
    const deps = slot === 'jumpsuit' ? NEEDS_JUMPSUIT : slot === 'outer' ? ['suitstorage'] : [];
    for (const s of deps) { const it = this.get(e.body!.slots[s]); if (it) this.toFloor(it, e.x + this.rng.range(-0.3, 0.3), e.y + this.rng.range(-0.2, 0.3)); }
    if (slot === 'outer') { const h = this.get(e.body!.slots.head); if (h?.mode === 7) this.remove(h); } // a hardsuit's helmet goes with it
  }

  /** Drops someone where they stand. `keep` leaves things in their hands. */
  fall(e: Ent, sec: number, keep = false) { if ((e.body?.slots._mech || e.body?.life.genes?.includes('hulk')) && !e.body.life.state) return; /* a ton of steel does not trip */ knockDown(this, e, sec, keep); }
  live(k: number, bit: number) { return liveWire(this, k, bit); }

  sound(s: string, x: number, y: number, vol = 1, range = 9) { this.happenings.push({ k: 'sound', s, x, y, vol, range }); }
  /** A machine speaking on the radio. */
  radio(ch: string, text: string, name = 'Automatic notice') { this.happenings.push({ k: 'say', who: 0, name, text, ch, x: -9, y: -9 }); }
  announce(title: string, text: string, tone: 'info' | 'warn' | 'bad' = 'info', about = '', area = '') { this.happenings.push({ k: 'announce', title, text, tone, about, area }); }
  tell(to: Eid, text: string, tone?: 'info' | 'warn') { this.happenings.push({ k: 'tell', to, text, tone }); }
  /** Everybody with even a shoulder in a doorway, and whatever lies in it, so a door that must shut can clear it first. */
  doorway(d: Ent): Ent[] { return [...new Set([...[...this.bodies, ...this.beasts].map((i) => this.get(i)!).filter((b) => Math.abs(b.x - d.x) < 1 && Math.abs(b.y - d.y) < 1), ...[...this.on(Math.floor(d.x), Math.floor(d.y))].map((i) => this.get(i)!)])].filter((e) => e !== d); }
  log(who: Eid, text: string) { if (who) this.board.deed(this.ents.get(who), text); this.happenings.push({ k: 'log', who, text }); }
}

/** A bullet in flight. */
export interface Shot { /** What magic is in it, if any. */ hex?: string; /** Whose doing it was, when it can hit them too. */ own?: Eid; fire?: number; boom?: { type: string; total: number; slope: number; max: number; vacuum: boolean }; shell?: string; digs?: boolean; dent?: boolean; x: number; y: number; vx: number; vy: number; left: number; by: Eid; lag: number; at: Eid; damage: Record<string, number>; stamina: number; /** An anomalous particle. */ part?: string; /** Which part of somebody it was aimed at. */ zone?: Part }

export const HUMAN: Proto = { id: 'Human', name: 'person', desc: '', sprite: [] };

/** Cells a shape covers after turning it by `rot` quarter turns, moved back to start at 0,0. */
export function cells(shape: number[][], rot: number): [number, number][] {
  let out: [number, number][] = [];
  for (const [a, b, c, d] of shape) for (let y = b; y <= d; y++) for (let x = a; x <= c; x++) out.push([x, y]);
  for (let i = 0; i < rot; i++) out = out.map(([x, y]) => [-y, x]);
  const mx = Math.min(...out.map((c) => c[0])), my = Math.min(...out.map((c) => c[1]));
  return out.map(([x, y]) => [x - mx, y - my]);
}
export const gridSize = (g: number[][]): [number, number] => [Math.max(...g.map((b) => b[2])) + 1, Math.max(...g.map((b) => b[3])) + 1];
const RANKS = Object.entries(SIZES).sort((a, b) => a[1].weight - b[1].weight).map(([k]) => k);
const sizeRank = (s: string) => Math.max(0, RANKS.indexOf(s));
/** SS14: a bag with no stated limit takes items one size smaller than itself. */
const maxRank = (p: Proto) => (p.storage?.maxSize ? sizeRank(p.storage.maxSize) : p.item ? Math.max(0, sizeRank(p.item.size) - 1) : sizeRank('Normal'));
export const fitsPocket = (p: Proto) => !!p.item && (sizeRank(p.item.size) <= sizeRank('Small') || !!p.clothing?.slots.includes('pocket'));
