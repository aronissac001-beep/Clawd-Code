// The only things a bot's mind knows about the outside: what its senses report and what its
// body can do. Nothing in this folder may import the world. tests/mind.test.ts enforces that.
import type { Intent } from '../actions.ts';
import type { BoardView } from './teams.ts';
export type { Intent };

export interface Item { id: number; p: string; n: number; on: boolean; /** How full, in quarters. */ v: number; name: string }
/** A person as an onlooker sees them. */
export interface SeenPerson { id: number; name: string; job: string; x: number; y: number; down: boolean; out: boolean; dead: boolean; /** Dead long enough to smell. */ rotten?: boolean; fire: boolean; bleeding: boolean; cuffed: boolean; bloody: boolean; /** Worn in plain sight and not for everyone. */ wears: string[]; holds: string[]; /** Which parts anybody can see are missing. */ gone?: string[]; seated: boolean; /** A machine, and one that shows the damage. */ metal: boolean; /** A machine of a make nobody aboard uses: whose. */ alien?: string; dented: boolean; /** Dead, and up again. */ zombie: boolean; /** Plainly not themselves any more: a cultist, a heretic. */ mark?: string; /** Eyes covered by something dark. */ shades: boolean }
/** An animal or worse: whether it is the dangerous sort, somebody's pet, or vermin, and how much killing it takes. */
export interface SeenBeast { id: number; name: string; /** The sort of animal, in words. */ what: string; kind: string; x: number; y: number; out: boolean; dead: boolean; wild: boolean; pet: boolean; pest: boolean; tough: number; meat: boolean }
/** Something that is not a person. `s` is a set of the flags below. */
export interface SeenThing { id: number; p: string; x: number; y: number; s: number; n: number; v: number }
export const T = { open: 1, broken: 2, dark: 4, on: 8, ripe: 16, withered: 32, growing: 64, slick: 128, taken: 256, poorly: 512, panel: 1024, welded: 2048 } as const;
/** A tile that is not as the station plan has it. */
export interface SeenTile { k: number; floor: string; wall: string; under: number; cracks: number }
/** Something noticed as it happens. */
export type Event = { k: 'hit'; who: string; id: number; by: string; how: string } | { k: 'emote'; who: string; id: number; text: string } | { k: 'noise'; s: string; x: number; y: number } | { k: 'told'; text: string }
  /** Heard over the speakers, read off the records, seen in passing, or whispered to them alone. */
  | { k: 'news'; about: string; area: string; text: string } | { k: 'record'; name: string; status: string; why: string; by: string } | { k: 'took'; id: number; by: string; who: string; item: string } | { k: 'orders' } | { k: 'board'; from: string; to: string; what: string; how: string; by: string } | { k: 'cell'; at: number; open: boolean };

/** One look around: only what is new or different since the last. */
export interface Percepts { people: SeenPerson[]; beasts: SeenBeast[]; things: SeenThing[]; gone: number[]; tiles: SeenTile[]; fire: number[]; events: Event[]; lit: boolean }
/** How it feels to be this body right now: what a player reads off their own screen. */
export interface Feel {
  x: number; y: number; hp: number; tired: number; state: 0 | 1 | 2; down: boolean; alerts: string[]; foe: string; busy: boolean; seat: number; inside: number; /** The exosuit they are in. */ suit: string; pulling: number; /** What is left in a machine's battery, in per cent. */ power: number; active: 0 | 1; /** Somebody is playing within earshot. */ music: boolean; combat: boolean; cuffed: boolean; free: number; /** What they are now. */ zombie: boolean;
  /** The buttons only they have, what powers those, the shapes they know and the one they wear. */ gifts: { id: string; ready: boolean; on: boolean }[]; juice: number; forms: string[]; guise: string; up: number;
  hands: (Item | null)[]; /** Which of their own parts are gone. */ lost?: string[]; /** Who has hold of them. */ led?: string; worn: Record<string, Item>; channels: string[]; offer: { from: string; id: number; item: Item } | null; /** Which way a pinpointer points, and which of four marks its needle is on. */ pin: { a: number; d: 0 | 1 | 2 | 3 } | null;
}
export interface Heard { from: number; name: string; text: string; ch: string; near: boolean }
export interface Scan { name: string; state: number; total: number; dmg: Record<string, number>; blood: number; bleed: number }

/** What the other side wants of somebody. Goals carry only what a player reads on their own screen. */
export interface Orders { /** Neither crew nor the Undersigned's: which kind. */ k?: string; /** Whoever shares their orders. */ with?: string[]; /** The thin place they feel, and who is wanted in the ring. */ hole?: [number, number]; marks?: string[]; tc: number; words: string[]; goals: { k: string; item: string; who: string; at: string; done: boolean }[]; shop: { id: string; item: string; cost: number; left: number }[]; /** Whose side they have come down on, who else is on it as far as they were told, and for how long. */ side?: { k: 'infected' | 'zombie' | 'headrev' | 'rev' | 'raider' | 'xeno' | 'stray' | 'pirate' | 'cult'; /** How the cult is getting on. */ rite?: { given: number; names: string[]; shown: boolean; need: number; n: number; few: number; den: number; may: boolean; on: number }; mates: string[]; /** Who leads it. */ lead: string[]; ready: boolean; age: number } }

/** Everything a mind may do. Each of these goes through the same rules as a player's tap. */
export interface Body {
  readonly id: number; readonly name: string; readonly job: string; readonly kind: string; readonly access: string[];
  /** What a machine has to follow. Empty for people. */
  laws(): { t: string; k?: string; v?: string }[];
  sense(): Percepts;
  feel(): Feel;
  pos(): [number, number];
  act(i: Intent): boolean;
  walk(dx: number, dy: number, run: boolean): void;
  /** The text a player gets from Examine. */
  examine(id: number): string;
  /** The door standing on a tile next to them, or 0. */
  door(x: number, y: number): number;
  /** Opens a bag, box or shop within reach and reads what is inside. */
  open(id: number): Item[] | null;
  /** The sheet of the machine or patient in front of them. */
  panel(): Record<string, any> | null;
  answerOffer(yes: boolean): boolean;
  /** Is this a Short Shift? Printed on every noticeboard. */
  readonly short: boolean;
  /** The department board on everyone's PDA. */
  board?(): BoardView | null;
  /** Their own secret orders, if they have any. */
  orders(): Orders | null;
  /** The crew list on everyone's PDA. */
  crew(): { n: string; j: string }[];
}
