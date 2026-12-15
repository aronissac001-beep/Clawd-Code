// Pure data types for the rules engine. No DOM, rendering or networking here.

export type ColorGroup = 'brown' | 'lightblue' | 'pink' | 'orange' | 'red' | 'yellow' | 'green' | 'darkblue';
export type TileKind =
  | 'go' | 'street' | 'station' | 'utility' | 'tax'
  | 'fortune' | 'townhall' | 'jail' | 'parking' | 'gotojail';

export interface TileDef {
  i: number;
  kind: TileKind;
  name: string;
  price?: number;
  group?: ColorGroup;
  /** Streets: [base, 1 house, 2, 3, 4, hotel]. */
  rent?: number[];
  houseCost?: number;
  tax?: number;
}

export type BotLevel = 'easy' | 'normal';

export interface Settings {
  startingCash: number;
  /** Deal 2 random properties to each player at the start. */
  dealProperties: boolean;
  speedDie: boolean;
  /** Minutes; 0 disables the time limit. */
  timeLimitMin: number;
  /** Seconds per decision; 0 disables the turn timer. */
  turnTimerSec: number;
  /** 10 s auctions (otherwise 25 s). */
  quickAuction: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  startingCash: 1500,
  dealProperties: true,
  speedDie: true,
  timeLimitMin: 25,
  turnTimerSec: 30,
  quickAuction: true,
};

export interface Player {
  id: number;
  name: string;
  token: number;
  cash: number;
  pos: number;
  inJail: boolean;
  /** Failed doubles attempts while in jail. */
  jailTurns: number;
  bailPasses: Deck[];
  bankrupt: boolean;
  /** Order in which players went bankrupt (1 = first out); 0 while playing. */
  outOrder: number;
  bot: BotLevel | null;
  connected: boolean;
  /** Turn number of this player's last trade proposal (bots offer at most once a turn). */
  lastOfferTurn: number;
}

export interface PropState {
  owner: number | null;
  /** 0-4 houses, 5 = hotel. */
  houses: number;
  mortgaged: boolean;
}

export type Deck = 'fortune' | 'townhall';
export type SpeedFace = 1 | 2 | 3 | 'bus' | 'express';

export type Continuation =
  | { k: 'finish' }
  | { k: 'move'; steps: number };

export type Phase =
  | { k: 'preroll' }
  | { k: 'bus'; d: [number, number] }
  | { k: 'buy'; tile: number }
  | { k: 'auction'; tile: number; high: number; highBidder: number | null; endsAt: number; folded: number[] }
  | { k: 'debt'; amount: number; creditor: number | 'bank' | 'each'; then: Continuation }
  | { k: 'postroll' }
  | { k: 'gameover'; winner: number; reason: 'last-standing' | 'time-limit' };

export interface TradeOffer {
  cash: number;
  props: number[];
  passes: number;
}

export interface Trade {
  id: number;
  from: number;
  to: number;
  /** What `from` gives to `to`. */
  give: TradeOffer;
  /** What `from` asks for in return. */
  get: TradeOffer;
  expiresAt: number;
}

export interface GameState {
  v: 1;
  settings: Settings;
  players: Player[];
  props: Record<number, PropState>;
  turn: number;
  /** Index into players of whose turn it is. */
  current: number;
  phase: Phase;
  doubles: number;
  /** Doubles rolled this throw: the player rolls again after resolving. */
  rollAgain: boolean;
  /** Express face pending after the landing resolves. */
  pendingExpress: boolean;
  lastRoll: { d: [number, number]; s: SpeedFace | null } | null;
  decks: Record<Deck, number[]>;
  housesLeft: number;
  hotelsLeft: number;
  trade: Trade | null;
  nextTradeId: number;
  rng: number;
  startedAt: number;
  endsAt: number | null;
  /** When the current decision auto-acts (host clock), or null. */
  deadline: number | null;
  seq: number;
}

export type Intent =
  | { t: 'roll' }
  | { t: 'bus'; choice: 0 | 1 | 2 }
  | { t: 'buy' }
  | { t: 'decline' }
  | { t: 'bid'; amount: number }
  | { t: 'fold' }
  | { t: 'pay-fine' }
  | { t: 'use-pass' }
  | { t: 'build'; tile: number }
  | { t: 'sell'; tile: number }
  | { t: 'mortgage'; tile: number }
  | { t: 'unmortgage'; tile: number }
  | { t: 'pay-debt' }
  | { t: 'bankrupt' }
  | { t: 'end-turn' }
  | { t: 'trade-propose'; to: number; give: TradeOffer; get: TradeOffer }
  | { t: 'trade-accept' }
  | { t: 'trade-reject' }
  | { t: 'trade-counter'; give: TradeOffer; get: TradeOffer }
  | { t: 'trade-cancel' };

export type GameEvent =
  | { t: 'turn'; p: number }
  | { t: 'dice'; p: number; d: [number, number]; s: SpeedFace | null; doubles: boolean }
  | { t: 'bus-choice'; p: number; steps: number }
  | { t: 'move'; p: number; from: number; to: number; steps: number; passGo: boolean }
  | { t: 'warp'; p: number; from: number; to: number }
  | { t: 'money'; from: number | null; to: number | null; amount: number; reason: string }
  | { t: 'buy'; p: number; tile: number; price: number }
  | { t: 'build'; p: number; tile: number; houses: number }
  | { t: 'sell-house'; p: number; tile: number; houses: number }
  | { t: 'mortgage'; p: number; tile: number; on: boolean }
  | { t: 'jail'; p: number; reason: 'tile' | 'card' | 'doubles' }
  | { t: 'unjail'; p: number; how: 'doubles' | 'fine' | 'pass' }
  | { t: 'card'; p: number; deck: Deck; text: string }
  | { t: 'auction'; tile: number; endsAt: number }
  | { t: 'bid'; p: number; amount: number }
  | { t: 'fold'; p: number }
  | { t: 'auction-end'; tile: number; winner: number | null; amount: number }
  | { t: 'debt'; p: number; amount: number }
  | { t: 'bankrupt'; p: number; to: number | null }
  | { t: 'transfer'; tile: number; from: number | null; to: number | null }
  | { t: 'trade'; status: 'proposed' | 'accepted' | 'rejected' | 'countered' | 'cancelled' | 'expired' | 'invalid'; from: number; to: number }
  | { t: 'deal'; p: number; tiles: number[] }
  | { t: 'gameover'; winner: number; reason: 'last-standing' | 'time-limit' }
  | { t: 'note'; text: string };

export type Applied = { ok: true; state: GameState; events: GameEvent[] };
export type ApplyResult = Applied | { ok: false; error: string };

export interface SeatSetup {
  name: string;
  token: number;
  bot: BotLevel | null;
}
