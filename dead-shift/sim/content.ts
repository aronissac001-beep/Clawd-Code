// Types for imported content, and the loaded data itself.
// Everything here is data: adding an item, job or tile needs no code change.
import gadgetsJson from '../content/ours/gadgets.json' with { type: 'json' };
import rites from '../content/ours/rites.json' with { type: 'json' };
import access from '../content/generated/access.json' with { type: 'json' };
import protoJson from '../content/generated/prototypes.json' with { type: 'json' };
import jobsJson from '../content/generated/jobs.json' with { type: 'json' };
import craftsJson from '../content/generated/crafts.json' with { type: 'json' };
import miscJson from '../content/generated/misc.json' with { type: 'json' };
import rolesJson from '../content/generated/roles.json' with { type: 'json' };
import visitJson from '../content/ours/visitors.json' with { type: 'json' };
import raidJson from '../content/ours/raid.json' with { type: 'json' };
import xenoJson from '../content/ours/xeno.json' with { type: 'json' };
import uplinkJson from '../content/generated/uplink.json' with { type: 'json' };
import touchJson from '../content/generated/touch.json' with { type: 'json' };
import kitchenJson from '../content/generated/kitchen.json' with { type: 'json' };
import ourThings from '../content/ours/things.json' with { type: 'json' };
import brandJson from '../content/ours/branding.json' with { type: 'json' };

export interface SpriteLayer { rsi: string; state: string; color?: string; offset?: [number, number]; glow?: boolean; key?: string }
export type FillTable =
  | { type: 'none'; prob?: number; weight?: number; rolls?: [number, number] }
  | { type: 'item'; id: string; prob?: number; weight?: number; rolls?: [number, number]; min?: number; max?: number }
  | { type: 'all' | 'pick'; children: FillTable[]; prob?: number; weight?: number; rolls?: [number, number] };

/** Damage by type. */
export type Hurt = Record<string, number>;
export interface Step { mat?: string; n?: number; tool?: string; time: number }
export interface Edge { to: string; steps: Step[]; give: { id: string; n: number }[]; gone: boolean; count?: number }
export interface Graph { start: string; nodes: Record<string, { entity?: string; edges: Edge[] }> }

export interface Proto {
  id: string; name: string; desc: string;
  sprite: SpriteLayer[]; tint?: string; offset?: [number, number]; depth?: string; layers?: string[]; occluder?: boolean;
  item?: { size: string; shape?: number[][]; heldPrefix?: string; sprite?: string };
  clothing?: { slots: string[]; sprite: string; quickEquip: boolean; prefix?: string; state?: string; visuals?: any };
  storage?: { grid: number[][]; maxSize?: string; whitelistTags?: string[]; whitelistComps?: string[]; blacklistTags?: string[] };
  tool?: string[]; melee?: { damage: Hurt; rate: number; range?: number; angle?: number; heavyRate?: number; heavyDamage?: number; heavyStamina?: number; stamina?: number; sound?: string; swing?: string };
  tags?: string[]; headset?: string[]; keyChannels?: string[];
  idCard?: { job?: string }; access?: string[]; pda?: { idCard?: string };
  reader?: string[][]; locker?: { base: string; closed: string; open: string; baseOpen?: string; capacity?: number; /** Slides out: what is in it lies this many tiles south, and the thing itself stays in the way. */ tray?: number }; /** Seconds it takes to turn what is inside to ash. */ burns?: number; lock?: { locked: boolean };
  door?: { firelock?: boolean }; vending?: { stock: Record<string, number>; eject: number; banned?: Record<string, number>; pack?: string }; wires?: string; panel?: boolean; board?: { makes: string; stacks: Record<string, number>; tags: Record<string, [number, string]>; screen?: boolean };
  light?: { radius: number; energy: number; color: string; toggle: boolean; cone?: boolean; on: boolean };
  useSound?: string; paper?: { text: string }; stack?: { type: string; count: number }; seat?: { lying: boolean };
  price?: number; /** Each, for things in stacks. */ unit?: number; /** Raw material in one of these. */ mats?: Record<string, number>; lathe?: { st: string[]; dy: string[]; time: number; use: number }; takes?: { tags: string[]; only?: string[] }; /** Research points on a disk. */ points?: number; fill?: FillTable; /** What is in an envelope, decided when it is opened. */ gift?: FillTable; comps?: string[];
  telecom?: string[]; hidesFace?: string; suitStore?: boolean; slip?: { stun: number; down: number; force: number };
  hp?: { n: number; mod?: string; drops?: { id: string; min: number; max: number }[]; becomes?: string; sound?: string }; graph?: { id: string; node: string }; weldable?: { time: number };
  /** A shield: how much it stops of each kind of blow. How fast you go with it in your hands. */ block?: { flat: Hurt; coef?: Hurt }; drag?: number;
  armor?: Hurt; pressure?: { high: number; highAdd: number; low: number; lowAdd: number }; insulation?: number; fireproof?: number; speed?: number; insulated?: boolean; /** Gloves that make a shock worse. */ conducts?: number; /** What it does to whoever it is thrown at. */ thrown?: Hurt; hood?: string;
  heal?: { damage: Hurt; bleed: number; blood: number; delay: number; self: number; sound?: string; done?: string }; scanner?: 'health' | 'gas'; probe?: 'anomaly' | 'node'; defib?: { heal: Hurt; delay: number; wait: number };
  tank?: { volume: number; moles: Record<string, number>; out: number }; /** Holds two gas tanks and a valve between them. */ pair?: true; canister?: { volume: number; moles: Record<string, number>; max: number }; breath?: boolean;
  power?: { load: number }; battery?: { max: number; start: number }; cell?: { out: number; in: number }; supply?: number; cable?: number;
  gun?: { rate: number; mode: string; burst: number; burstRate: number; min: number; max: number; up: number; down: number; speed: number; sound?: string; mags?: string[]; mag?: string; shot?: string; cost?: number };
  /** What holding it in both hands does: a steadier aim, a harder blow, or being able to fire it at all. */
  /** Harder to knock out of a hand: always, or while it is on. */ shove?: number; shoveOn?: number; grip?: { min?: number; max?: number; up?: number; down?: number; hurt?: Hurt; must?: boolean };
  ammo?: { cap: number; proto?: string; tags: string[] }; round?: string; bullet?: { damage: Hurt; stamina?: number; beam?: boolean; /** Sets people alight, goes off where it lands, and how many ticks it flies. */ fire?: number; boom?: { type: string; total: number; slope: number; max: number; vacuum: boolean }; life?: number; /** Breaks rock at a touch; leaves a mark for a crusher. */ digs?: boolean; dent?: boolean };
  /** Sprays this much at a time, this far. */ squirt?: { n: number; far: number };
  /** Bursts into these, or into pellets; what comes out when it gets wet; telecrystals of junk; goes off underfoot; cannot be put down once lit. */ scatters?: { id: string; n: number; after: number }; shrapnel?: { id: string; n: number }; hatch?: string[]; surplus?: number; mine?: boolean; sticks?: boolean;
  /** Moles of gas a second it burns to fly; makes of machine it refills; the blade inside; what is penned in it; tools it gives a cyborg. */ jet?: number; restock?: string[]; sheath?: string; herd?: [string, number][]; module?: string[]; spread?: { proto: string; n: number; angle: number };
  /** Liquids and nutrients inside, and what eating it is like. */
  /** A single-use pen. */ inject?: boolean;
  /** A refillable needle: doses it can give, seconds it takes, and more for every unit past five. */ needle?: { take: number[]; wait: number; per: number };
  /** Shows what is dissolved in things, a pill, and how fast a plate heats. */ reads?: boolean; pill?: boolean; heater?: number; flashproof?: boolean;
  /** What it makes for itself, a second. */ refill?: { charge?: number; soln?: Record<string, number> };
  soln?: { max: number; has: Record<string, number> }; food?: { drink: boolean; bite: number; delay: number; keep: boolean; trash: string[] };
  slice?: { id: string; n: number }[]; cook?: string; seed?: string; oven?: { cap: number; quick?: number; /** Recipes no other oven knows. */ book?: string[] }; mop?: { pick: number; hold: number }; grind?: { juice?: Record<string, number> };
  /** Not to be carried about: how serious, and whose departments and jobs may. */
  contraband?: { level: string; depts: string[]; jobs: string[] };
  bomb?: { type: string; total: number; slope: number; max: number; vacuum: boolean }; emp?: { range: number; drain: number; sec: number }; fuse?: { sec: number; beep: number; sound?: string; options?: number[]; stick?: number }; primeSound?: string; /** Goes off when it lands. */ impact?: boolean;
  emag?: { type: string; charges: number; refill: number }; cuff?: { on: number; off: number; out: number; bonus: number; breaks: boolean }; implant?: string; flash?: { charges: number; wait: number; sec: number; stun: number; wide: number; range: number; slow: number }; agent?: boolean; noSlip?: boolean; pry?: { speed: number; force: boolean; powered?: boolean }; unwrap?: string[];
  /** What it leaves on things it touches, whether it hides a fingerprint, and what cleans that off. */
  fibre?: string; gloved?: boolean; residue?: string; cleans?: number; forensic?: 'scan' | 'pad';
  stun?: number; lit?: { damage: Hurt; sound?: string }; toggle?: { on?: string; off?: string; tap?: boolean };
}
export interface Gear { equipment: Record<string, string>; back: string[]; hands: string[] }
export interface JobDef {
  id: string; name: string; desc: string; department: string; head: boolean; /** Implants everybody in this job starts with. */ implants?: string[]; weight: number; access: string[]; extra?: string[]; supervisors: string;
  base: Gear; gear: { group: string; optional: boolean; options: Gear[] }[];
}
export interface TileDef { id: string; name: string; sprite: string; variants: number; steps: string; friction?: number | null; subfloor: boolean }
export interface ChannelDef { id: string; key: string; color: string; longRange: boolean }

/** SS14's prototypes, with our own things and changes laid over them. */
export const PROTOS = { ...(protoJson as unknown as Record<string, Proto>) }; for (const [k, v] of Object.entries(ourThings as unknown as Record<string, Proto>)) PROTOS[k] = { ...PROTOS[k], ...v };
/** Things in SS14's data that this game has no use for. Nothing is to hold, sell or print one, so nobody is handed a dud. */
export const UNUSED = new RegExp(gadgetsJson.unused);
{ type Fill = { id?: string; children?: Fill[] }; const prune = (f: Fill): Fill => (f.children ? { ...f, children: f.children.map(prune).filter((c) => (c.children ? c.children.length : !UNUSED.test(c.id ?? ''))) } : f);
  for (const p of Object.values(PROTOS)) { if (p.fill) p.fill = (UNUSED.test((p.fill as Fill).id ?? '') ? undefined : prune(p.fill as Fill)) as typeof p.fill; if (p.vending) p.vending = { ...p.vending, stock: Object.fromEntries(Object.entries(p.vending.stock).filter(([k]) => !UNUSED.test(k))) }; } }
export const JOBS = jobsJson as unknown as JobDef[];
export const JOB: Record<string, JobDef> = Object.fromEntries(JOBS.map((j) => [j.id, j]));
/** People who are not on the crew list. They dress for the part, and nothing that lists jobs ever names them. */
for (const [id, j] of Object.entries(raidJson.jobs)) { const own = rolesJson[id as keyof typeof rolesJson] as unknown as Gear, all = rolesJson.Operative as unknown as Gear; JOB[id] = { id, name: j.name, desc: j.desc, department: '', head: false, weight: 0, access: [], supervisors: '', base: { equipment: { ...all.equipment, ...own.equipment }, back: ['BoxSurvivalSyndicate', ...own.back], hands: own.hands }, gear: [] }; }
for (const [id, j] of Object.entries(visitJson.jobs as Record<string, { name: string; equipment: Record<string, string> }>)) JOB[id] = { id, name: j.name, desc: '', department: '', head: false, weight: 0, access: [], supervisors: '', base: { equipment: j.equipment, back: [], hands: [] }, gear: [] };
for (const [id, j] of Object.entries(xenoJson.jobs)) JOB[id] = { id, name: j.name, desc: '', department: '', head: false, weight: 0, access: [], supervisors: '', base: { equipment: {}, back: [], hands: [] }, gear: [] };
/** It has a panel of its own (sim/xeno.ts), not a lathe's. */
delete PROTOS.MothershipCore.lathe; delete (PROTOS.MothershipCore as { takes?: unknown }).takes;
export const TILES = miscJson.tiles as unknown as Record<string, TileDef>;
export const SIZES = miscJson.sizes as unknown as Record<string, { weight: number; shape: number[][] }>;
export const CHANNELS = { ...miscJson.channels, ...rites.channels } as unknown as Record<string, ChannelDef>;
export const DEPARTMENTS = miscJson.departments as unknown as Record<string, { id: string; name: string; color: string; weight: number }>;
/** The insides of a machine, or one still in its box: it is named after the machine but does not work like it. */
export const isPart = (p: string) => /(Circuitboard|Electronics|Flatpack)$/.test(p) && p !== 'DoorElectronics';
export const MODS = miscJson.mods as unknown as Record<string, { coef: Hurt; flat: Hurt }>;
export const GRAPHS = miscJson.graphs as unknown as Record<string, Graph>;
export const MATERIALS = miscJson.materials as unknown as Record<string, { name: string; max: number; spawn?: string }>;
for (const m of Object.values(MATERIALS)) m.name = m.name.replace(/^Cable(..)$/, '$1 cable').replace(/^MetalRod$/, 'Metal rods').replace(/^PaperRolling$/, 'Rolling paper').replace(/^Manipulator$/, 'Machine parts').replace(/^Leaves(.*)Dried$/, 'Dried$1Leaves').replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`);
/** Things made by hand, and what goes into them. */
export interface Craft { id: string; cat: string; made: string; tile?: boolean; count?: number; steps: { mat?: string; n?: number; tag?: string; name?: string; tool?: string; time: number }[] }
export const CRAFTS: Craft[] = [...(craftsJson.list as unknown as Craft[]).filter((r) => !new RegExp(gadgetsJson.crafts.none).test(r.made)), ...(gadgetsJson.crafts.list as Craft[])];
for (const r of CRAFTS) for (const s of r.steps) if (s.tag) s.name = (gadgetsJson.crafts.words as Record<string, string>)[s.tag] ?? s.tag.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
/** "3 metal rods", "1 metal rod", "4 matchsticks", "an igniter". */
export const some = (n: number, name: string, thing = false) => { const s = name.replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase()); return thing ? (n > 1 ? `${n} ${s}${/s$|^(wheat|ectoplasm|ambrosia)$/.test(s) ? '' : 's'}` : /s$/.test(s) || /^(wheat|ectoplasm|ambrosia)$/.test(s) ? s : `${/^([aeio]|EVA)/i.test(s) ? 'an' : 'a'} ${s}`) : `${n} ${n === 1 ? s.replace(/(rod|plank|part)s$/, '$1') : /plank$/.test(s) ? `${s}s` : s}`; };
/** What people call the tool for a job. */
export const TOOL: Record<string, string> = { Welding: 'a lit welder', Screwing: 'a screwdriver', Anchoring: 'a wrench', Slicing: 'a blade', Cutting: 'wirecutters', Prying: 'a crowbar', Pulsing: 'a multitool' };
export const C = miscJson.constants;
export const BLASTS = miscJson.blasts as unknown as Record<string, { damage: Hurt; chance: number[]; at: number[]; reroll: number }>;
export const WORDS: string[] = Object.values(miscJson.names as unknown as { Adjectives: string[]; Verbs: string[] }).flat();
/** Something the uplink sells. */
export interface Listing { id: string; item: string; name: string; desc: string; cost: number; cat: string; stock?: number; jobs?: string[]; depts?: string[]; /** Only for those with this sort of order. */ goal?: string; /** 1 only for operatives, -1 for anybody but. */ ops?: number }
export const UPLINK = uplinkJson as unknown as { items: Listing[]; missing: string[] };
/** Whether somebody in this job may not have this thing, and how serious that is. */
export function banned(p: string, job: string): string { const c = PROTOS[p]?.contraband, j = JOB[job]; if (!c || c.jobs.includes(job) || c.depts.includes(j?.department ?? '') || (j?.head && c.depts.includes('Command'))) return ''; return c.level; }
export const BRAND = brandJson;
export interface Reagent { name: string; color: string; hunger?: number; thirst?: number; drunk?: number; toxin?: number; slip?: number; /** Units a second in the blood, and what each second of it does. */ rate?: number; med?: 1; /** Joules to warm a unit by a degree. */ heat?: number; plant?: [string, number, number, number][]; fx?: Fx[] }
/** One thing a drug does each second: `d` is wounds, otherwise `k` says what and `v` how much. The rest are conditions. */
export interface Fx { d?: Record<string, number>; /** Shared out among whichever wounds of a kind they have. */ g?: Record<string, number>; k?: string; v?: number; to?: string; say?: string | string[]; out?: boolean; p?: number; min?: number; max?: number; crit?: true; temp?: [number, number]; with?: [string, number, number][] }
export interface Reaction { id: string; /** Only in a machine that does this. */ mix?: string; from: Record<string, number>; to: Record<string, number>; cat?: string[]; min?: number; max?: number; rank?: number; spawn?: string; cloud?: string; secs?: number; gas?: string; mult?: number; flash?: 1; emp?: 1; warm?: number; boom?: { type: string; per: number; slope: number; max: number; total: number } }
export interface Cooking { id: string; to: string; time: number; /** Only ovens that say so know it. */ only?: boolean; /** Sheets, rods and the like, by kind. */ stacks?: Record<string, number>; solids: Record<string, number>; reagents: Record<string, number> }
export interface Plant { name: string; rsi: string; life: number; mature: number; produce: number; yield: number; stages: number; water: number; food: number; /** 0 once, 1 again and again, 2 drops by itself. */ again: number; gives: string; or?: string[]; packet: string; turns: string[]; potency: number; end: number; tox: number; cold: number; hot: number; thin: number; thick: number; weed: number; pest: number; traits: string[]; eats: Record<string, number>; breathes: Record<string, number>; chems: Record<string, [number, number, number]> }
export interface Mutation { odds: number; stat?: string; min?: number; max?: number; up?: number; down?: number; trait?: string; does?: string; chems?: [number, number, string[]][] }
interface Need { rate: number; max: number; steps: number[]; slow: number[]; start: number[] }
/** What each stuff does to somebody it lands on, for every unit. */
export const TOUCH = touchJson as unknown as Record<string, Fx[]>;
export const KITCHEN = kitchenJson as unknown as { hunger: Need; thirst: Need; reagents: Record<string, Reagent>; recipes: Cooking[]; reactions: Reaction[]; plants: Record<string, Plant>; mutations: Record<string, Mutation[]> };

/** Stable numbering for the wire. Client and server share the same file. */
export const PROTO_IDS = Object.keys(PROTOS);
export const PROTO_INDEX = new Map(PROTO_IDS.map((id, i) => [id, i]));

const TINY = 1;
/** Boxes an item covers in a grid, as [x0, y0, x1, y1] inclusive. */
export function shapeOf(p: Proto): number[][] {
  return p.item?.shape ?? SIZES[p.item?.size ?? 'Small']?.shape ?? [[0, 0, 0, 0]];
}
export const weightOf = (p: Proto) => SIZES[p.item?.size ?? 'Small']?.weight ?? TINY;

const SOLID = new Set(['SpecialWallLayer', 'MachineLayer', 'TableLayer', 'WallLayer', 'GlassLayer', 'MidImpassable', 'BulletImpassable', 'HalfWallLayer']);
/** Furniture and machines that a person cannot walk through. Doors are handled on their own. */
export const isSolid = (p: Proto | undefined) => !!p && !p.item && !p.door && !/^Gas(Vent|Outlet)/.test(p.id) && (p.layers ?? []).some((l) => SOLID.has(l));
/** Tops you can put things down on. */
export const isTable = (p: Proto | undefined) => !!p && !p.item && (p.layers ?? []).includes('TableLayer') && !/Altar/.test(p.id);

/** Every sort of access a door can ask for, with its name. */
export const ACCESS = access as [string, string][];
/** A door into maintenance that emergency access opens: every department's, but not the bridge's or security's. */
export const isMaint = (p: string, reader?: string[][]) => /^AirlockMaint/.test(p) && !!reader && !/Captain|HeadOf|Security|Detective|Armory/.test(JSON.stringify(reader));
