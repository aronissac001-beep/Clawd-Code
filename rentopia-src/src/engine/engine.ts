// The rules engine. Pure and deterministic: (state, intent, now) -> (state, events).
// The host runs the only copy; clients just render the state it broadcasts.
import {
  BUYABLE, GO_SALARY, GROUPS, JAIL, JAIL_FINE, STATIONS, STATION_RENT, TILES, UTILITIES,
} from './board';
import { DECKS } from './cards';
import { int, seedFrom, shuffle } from './rng';
import type {
  Applied, ApplyResult, Continuation, Deck, GameEvent, GameState, Intent, Player, SeatSetup, Settings,
  Phase, SpeedFace, TradeOffer,
} from './types';

export const TRADE_TIMEOUT_MS = 30_000;
export const BID_EXTEND_MS = 3_000;
export const MAX_HOUSES = 32;
export const MAX_HOTELS = 12;

class Ctx {
  ev: GameEvent[] = [];
  constructor(public s: GameState, public now: number) {}
  emit(e: GameEvent) { this.ev.push(e); }
  get cur(): Player { return this.s.players[this.s.current]; }
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

// ---------------------------------------------------------------- queries

export const activePlayers = (s: GameState) => s.players.filter((p) => !p.bankrupt);

export function ownsGroup(s: GameState, p: number, tile: number): boolean {
  const g = TILES[tile].group;
  return !!g && GROUPS[g].every((i) => s.props[i].owner === p);
}

export function groupHasBuildings(s: GameState, tile: number): boolean {
  const g = TILES[tile].group;
  return !!g && GROUPS[g].some((i) => s.props[i].houses > 0);
}

export function rentFor(s: GameState, tile: number, diceTotal: number): number {
  const t = TILES[tile];
  const ps = s.props[tile];
  if (!ps || ps.owner == null || ps.mortgaged) return 0;
  if (t.kind === 'street') {
    if (ps.houses > 0) return t.rent![ps.houses];
    return ownsGroup(s, ps.owner, tile) ? t.rent![0] * 2 : t.rent![0];
  }
  if (t.kind === 'station') {
    const n = STATIONS.filter((i) => s.props[i].owner === ps.owner).length;
    return STATION_RENT[n];
  }
  if (t.kind === 'utility') {
    const n = UTILITIES.filter((i) => s.props[i].owner === ps.owner).length;
    return diceTotal * (n === 2 ? 10 : 4);
  }
  return 0;
}

export const mortgageValue = (tile: number) => Math.floor(TILES[tile].price! / 2);
export const unmortgageCost = (tile: number) => Math.ceil((mortgageValue(tile) * 11) / 10);
export const mortgageFee = (tile: number) => Math.ceil(mortgageValue(tile) / 10);

export function propertyWorth(s: GameState, tile: number): number {
  const t = TILES[tile];
  const ps = s.props[tile];
  let v = ps.mortgaged ? mortgageValue(tile) : t.price!;
  if (t.houseCost) v += ps.houses * t.houseCost;
  return v;
}

export function netWorth(s: GameState, p: number): number {
  let v = s.players[p].cash;
  for (const i of BUYABLE) if (s.props[i].owner === p) v += propertyWorth(s, i);
  return v;
}

/** Cash a player could raise right now by selling every building and mortgaging everything. */
export function liquidationValue(s: GameState, p: number): number {
  let v = s.players[p].cash;
  for (const i of BUYABLE) {
    const ps = s.props[i];
    if (ps.owner !== p) continue;
    if (ps.houses) v += (ps.houses * TILES[i].houseCost!) / 2;
    if (!ps.mortgaged) v += mortgageValue(i);
  }
  return v;
}

export function canBuild(s: GameState, p: number, tile: number): string | null {
  const t = TILES[tile];
  const ps = s.props[tile];
  if (t.kind !== 'street' || !ps) return 'Only streets can be built on';
  if (ps.owner !== p) return 'You do not own this';
  if (!ownsGroup(s, p, tile)) return 'You need the full colour set';
  const group = GROUPS[t.group!];
  if (group.some((i) => s.props[i].mortgaged)) return 'Lift the mortgages in this set first';
  if (ps.houses >= 5) return 'Already has a hotel';
  const min = Math.min(...group.map((i) => s.props[i].houses));
  if (ps.houses > min) return 'Build evenly across the set';
  if (ps.houses === 4 && s.hotelsLeft <= 0) return 'No hotels left in the bank';
  if (ps.houses < 4 && s.housesLeft <= 0) return 'No houses left in the bank';
  if (s.players[p].cash < t.houseCost!) return 'Not enough cash';
  return null;
}

export function canSell(s: GameState, p: number, tile: number): string | null {
  const t = TILES[tile];
  const ps = s.props[tile];
  if (t.kind !== 'street' || !ps || ps.owner !== p) return 'You do not own this';
  if (ps.houses === 0) return 'Nothing to sell';
  const max = Math.max(...GROUPS[t.group!].map((i) => s.props[i].houses));
  if (ps.houses < max) return 'Sell evenly across the set';
  if (ps.houses === 5 && s.housesLeft < 4) return 'Not enough houses in the bank to break the hotel';
  return null;
}

export function canMortgage(s: GameState, p: number, tile: number): string | null {
  const ps = s.props[tile];
  if (!ps || ps.owner !== p) return 'You do not own this';
  if (ps.mortgaged) return 'Already mortgaged';
  if (groupHasBuildings(s, tile)) return 'Sell the buildings in this set first';
  return null;
}

export function canUnmortgage(s: GameState, p: number, tile: number): string | null {
  const ps = s.props[tile];
  if (!ps || ps.owner !== p) return 'You do not own this';
  if (!ps.mortgaged) return 'Not mortgaged';
  if (s.players[p].cash < unmortgageCost(tile)) return 'Not enough cash';
  return null;
}

/** Can this player manage (build/sell/mortgage) right now? */
function canManage(s: GameState, p: number, raising: boolean): boolean {
  if (s.current !== p) return false;
  const k = s.phase.k;
  if (raising) return k === 'preroll' || k === 'postroll' || k === 'debt';
  return k === 'preroll' || k === 'postroll';
}

/** Who has to act for the game to move on (used for timers, bots and UI). */
export function pendingActors(s: GameState): number[] {
  const ph = s.phase;
  if (ph.k === 'gameover') return [];
  if (ph.k === 'auction') {
    return s.players.filter((p) => !p.bankrupt && !ph.folded.includes(p.id) && p.id !== ph.highBidder).map((p) => p.id);
  }
  return [s.current];
}

// ---------------------------------------------------------------- setup

export function createGame(seats: SeatSetup[], settings: Settings, seed: number, now: number): { state: GameState; events: GameEvent[] } {
  if (seats.length < 2 || seats.length > 6) throw new Error('2-6 players');
  const s: GameState = {
    v: 1,
    settings: { ...settings },
    players: seats.map((st, id) => ({
      id, name: st.name, token: st.token, cash: settings.startingCash, pos: 0,
      inJail: false, jailTurns: 0, bailPasses: [], bankrupt: false, outOrder: 0,
      bot: st.bot, connected: true, lastOfferTurn: 0,
    })),
    props: {},
    turn: 1,
    current: 0,
    phase: { k: 'preroll' },
    doubles: 0,
    rollAgain: false,
    pendingExpress: false,
    lastRoll: null,
    decks: { fortune: [], townhall: [] },
    housesLeft: MAX_HOUSES,
    hotelsLeft: MAX_HOTELS,
    trade: null,
    nextTradeId: 1,
    rng: seedFrom(seed),
    startedAt: now,
    endsAt: settings.timeLimitMin > 0 ? now + settings.timeLimitMin * 60_000 : null,
    deadline: null,
    seq: 0,
  };
  for (const i of BUYABLE) s.props[i] = { owner: null, houses: 0, mortgaged: false };
  s.decks.fortune = shuffle(s, DECKS.fortune.map((_, i) => i));
  s.decks.townhall = shuffle(s, DECKS.townhall.map((_, i) => i));
  const ctx = new Ctx(s, now);
  if (settings.dealProperties) {
    const pool = shuffle(s, [...BUYABLE]);
    for (const p of s.players) {
      const tiles = pool.splice(0, 2);
      for (const t of tiles) s.props[t].owner = p.id;
      ctx.emit({ t: 'deal', p: p.id, tiles });
    }
  }
  s.current = int(s, seats.length);
  ctx.emit({ t: 'turn', p: s.current });
  setDeadline(ctx);
  return { state: s, events: ctx.ev };
}

// ---------------------------------------------------------------- money

function credit(ctx: Ctx, p: number, amount: number, reason: string) {
  if (amount <= 0) return;
  ctx.s.players[p].cash += amount;
  ctx.emit({ t: 'money', from: null, to: p, amount, reason });
}

function transfer(ctx: Ctx, from: number, to: number | null, amount: number, reason: string) {
  if (amount <= 0) return;
  ctx.s.players[from].cash -= amount;
  if (to != null) ctx.s.players[to].cash += amount;
  ctx.emit({ t: 'money', from, to, amount, reason });
}

/**
 * Charge the current player. If they cannot pay, enter the debt phase and return true
 * (meaning: stop and wait for them to raise money or go bankrupt).
 */
function charge(ctx: Ctx, p: number, creditor: number | 'bank' | 'each', amount: number, reason: string, then: Continuation): boolean {
  const s = ctx.s;
  if (amount <= 0) return false;
  if (s.players[p].cash >= amount) {
    payOut(ctx, p, creditor, amount, reason);
    return false;
  }
  s.phase = { k: 'debt', amount, creditor, then };
  ctx.emit({ t: 'debt', p, amount });
  return true;
}

function payOut(ctx: Ctx, p: number, creditor: number | 'bank' | 'each', amount: number, reason: string) {
  if (creditor === 'each') {
    const others = activePlayers(ctx.s).filter((o) => o.id !== p);
    const per = others.length ? Math.floor(amount / others.length) : 0;
    for (const o of others) transfer(ctx, p, o.id, per, reason);
  } else {
    transfer(ctx, p, creditor === 'bank' ? null : creditor, amount, reason);
  }
}

/** For players who owe money outside their own turn: sell and mortgage automatically. */
function autoRaise(ctx: Ctx, p: number, amount: number) {
  const s = ctx.s;
  const pl = s.players[p];
  const owned = BUYABLE.filter((i) => s.props[i].owner === p);
  // Sell buildings evenly, most valuable first.
  let guard = 200;
  while (pl.cash < amount && guard-- > 0) {
    const sellable = owned.filter((i) => canSell(s, p, i) === null)
      .sort((a, b) => TILES[b].houseCost! - TILES[a].houseCost!);
    if (!sellable.length) break;
    sellHouse(ctx, p, sellable[0]);
  }
  // If a hotel can't be broken (no houses in the bank), sell whole sets down.
  for (const i of owned) {
    if (pl.cash >= amount) break;
    const g = TILES[i].group;
    if (!g || s.props[i].houses === 0) continue;
    for (const j of GROUPS[g]) bulkSell(ctx, p, j);
  }
  for (const i of owned.sort((a, b) => mortgageValue(a) - mortgageValue(b))) {
    if (pl.cash >= amount) break;
    if (canMortgage(s, p, i) === null) setMortgage(ctx, p, i, true);
  }
}

function bulkSell(ctx: Ctx, p: number, tile: number) {
  const s = ctx.s;
  const ps = s.props[tile];
  if (!ps.houses) return;
  const cost = TILES[tile].houseCost!;
  if (ps.houses === 5) s.hotelsLeft++;
  else s.housesLeft += ps.houses;
  credit(ctx, p, (ps.houses * cost) / 2, 'sold buildings');
  ps.houses = 0;
  ctx.emit({ t: 'sell-house', p, tile, houses: 0 });
}

function sellHouse(ctx: Ctx, p: number, tile: number) {
  const s = ctx.s;
  const ps = s.props[tile];
  if (ps.houses === 5) { s.hotelsLeft++; s.housesLeft -= 4; } else s.housesLeft++;
  ps.houses--;
  credit(ctx, p, TILES[tile].houseCost! / 2, 'sold a building');
  ctx.emit({ t: 'sell-house', p, tile, houses: ps.houses });
}

function setMortgage(ctx: Ctx, p: number, tile: number, on: boolean) {
  const ps = ctx.s.props[tile];
  ps.mortgaged = on;
  if (on) credit(ctx, p, mortgageValue(tile), 'mortgage');
  else transfer(ctx, p, null, unmortgageCost(tile), 'lift mortgage');
  ctx.emit({ t: 'mortgage', p, tile, on });
}

// ---------------------------------------------------------------- movement

function moveBy(ctx: Ctx, p: number, steps: number) {
  const pl = ctx.s.players[p];
  const from = pl.pos;
  const to = (((from + steps) % 40) + 40) % 40;
  const passGo = steps > 0 && from + steps >= 40;
  pl.pos = to;
  ctx.emit({ t: 'move', p, from, to, steps, passGo });
  if (passGo) credit(ctx, p, GO_SALARY, 'payday');
}

function moveTo(ctx: Ctx, p: number, to: number) {
  const from = ctx.s.players[p].pos;
  moveBy(ctx, p, (to - from + 40) % 40 || 40);
}

function sendToJail(ctx: Ctx, p: number, reason: 'tile' | 'card' | 'doubles') {
  const s = ctx.s;
  const pl = s.players[p];
  const from = pl.pos;
  pl.pos = JAIL;
  pl.inJail = true;
  pl.jailTurns = 0;
  ctx.emit({ t: 'warp', p, from, to: JAIL });
  ctx.emit({ t: 'jail', p, reason });
  if (p === s.current) {
    s.rollAgain = false;
    s.pendingExpress = false;
    s.doubles = 0;
  }
}

/**
 * Resolve the space the current player landed on. Returns true when the game is now
 * waiting for input (buy decision, debt) and the turn must not continue yet.
 */
function land(ctx: Ctx, p: number, diceTotal: number, opts: { stationMult?: number; utilityTen?: boolean } = {}): boolean {
  const s = ctx.s;
  const pl = s.players[p];
  const t = TILES[pl.pos];
  switch (t.kind) {
    case 'street': case 'station': case 'utility': {
      const ps = s.props[t.i];
      if (ps.owner == null) {
        s.phase = { k: 'buy', tile: t.i };
        return true;
      }
      if (ps.owner === p || ps.mortgaged || s.players[ps.owner].bankrupt) return false;
      let rent = rentFor(s, t.i, diceTotal);
      if (t.kind === 'station' && opts.stationMult) rent *= opts.stationMult;
      if (t.kind === 'utility' && opts.utilityTen) rent = diceTotal * 10;
      return charge(ctx, p, ps.owner, rent, `rent:${t.i}`, { k: 'finish' });
    }
    case 'tax':
      return charge(ctx, p, 'bank', t.tax!, t.name, { k: 'finish' });
    case 'fortune': case 'townhall':
      return drawCard(ctx, p, t.kind, diceTotal);
    case 'gotojail':
      sendToJail(ctx, p, 'tile');
      return false;
    default:
      return false;
  }
}

function drawCard(ctx: Ctx, p: number, deck: Deck, diceTotal: number): boolean {
  const s = ctx.s;
  const idx = s.decks[deck].shift()!;
  const card = DECKS[deck][idx];
  ctx.emit({ t: 'card', p, deck, text: card.text });
  if (card.fx.k === 'pass') s.players[p].bailPasses.push(deck);
  else s.decks[deck].push(idx);
  const pl = s.players[p];
  const fx = card.fx;
  switch (fx.k) {
    case 'advance':
      moveTo(ctx, p, fx.to);
      return land(ctx, p, diceTotal);
    case 'nearest': {
      const list = fx.kind === 'station' ? STATIONS : UTILITIES;
      const to = list.find((i) => i > pl.pos) ?? list[0];
      moveTo(ctx, p, to);
      if (fx.kind === 'station') return land(ctx, p, diceTotal, { stationMult: 2 });
      return land(ctx, p, diceTotal, { utilityTen: true });
    }
    case 'back':
      moveBy(ctx, p, -fx.n);
      return land(ctx, p, diceTotal);
    case 'jail':
      sendToJail(ctx, p, 'card');
      return false;
    case 'pass':
      return false;
    case 'collect':
      credit(ctx, p, fx.amount, 'card');
      return false;
    case 'pay':
      return charge(ctx, p, 'bank', fx.amount, 'card', { k: 'finish' });
    case 'repairs': {
      let total = 0;
      for (const i of BUYABLE) {
        const ps = s.props[i];
        if (ps.owner !== p) continue;
        total += ps.houses === 5 ? fx.hotel : ps.houses * fx.house;
      }
      return charge(ctx, p, 'bank', total, 'repairs', { k: 'finish' });
    }
    case 'payEach': {
      const n = activePlayers(s).length - 1;
      return charge(ctx, p, 'each', fx.amount * n, 'card', { k: 'finish' });
    }
    case 'collectEach': {
      for (const o of activePlayers(s)) {
        if (o.id === p) continue;
        if (o.cash < fx.amount) autoRaise(ctx, o.id, fx.amount);
        if (o.cash >= fx.amount) transfer(ctx, o.id, p, fx.amount, 'card');
        else bankrupt(ctx, o.id, p);
        if (s.phase.k === 'gameover') return true;
      }
      return false;
    }
  }
}

/** After the landing is fully resolved: Express face, then roll again or end. */
function finishLanding(ctx: Ctx) {
  const s = ctx.s;
  if (s.phase.k === 'gameover') return;
  const pl = ctx.cur;
  if (pl.bankrupt) return nextTurn(ctx);
  if (s.pendingExpress && !pl.inJail) {
    s.pendingExpress = false;
    const target = nextExpressTarget(s, pl.pos, pl.id);
    if (target != null) {
      ctx.emit({ t: 'note', text: `${pl.name} takes the Express` });
      moveTo(ctx, pl.id, target);
      const dice = s.lastRoll ? s.lastRoll.d[0] + s.lastRoll.d[1] : 7;
      if (land(ctx, pl.id, dice)) return;
      if ((s.phase as Phase).k === 'gameover') return;
    }
  }
  s.pendingExpress = false;
  s.phase = s.rollAgain && !pl.inJail ? { k: 'preroll' } : { k: 'postroll' };
}

/** Express: next unowned property ahead; if none, the next property you'd owe rent on. */
export function nextExpressTarget(s: GameState, from: number, p: number): number | null {
  for (let k = 1; k < 40; k++) {
    const i = (from + k) % 40;
    if (s.props[i] && s.props[i].owner == null) return i;
  }
  for (let k = 1; k < 40; k++) {
    const i = (from + k) % 40;
    const ps = s.props[i];
    if (ps && ps.owner != null && ps.owner !== p && !ps.mortgaged) return i;
  }
  return null;
}

function continueAfterDebt(ctx: Ctx, then: Continuation) {
  const s = ctx.s;
  if (then.k === 'move') {
    const pl = ctx.cur;
    pl.inJail = false;
    pl.jailTurns = 0;
    ctx.emit({ t: 'unjail', p: pl.id, how: 'fine' });
    moveBy(ctx, pl.id, then.steps);
    s.phase = { k: 'postroll' };
    if (land(ctx, pl.id, then.steps)) return;
  }
  finishLanding(ctx);
}

function nextTurn(ctx: Ctx) {
  const s = ctx.s;
  if (s.phase.k === 'gameover') return;
  s.doubles = 0;
  s.rollAgain = false;
  s.pendingExpress = false;
  let n = s.current;
  for (let k = 0; k < s.players.length; k++) {
    n = (n + 1) % s.players.length;
    if (!s.players[n].bankrupt) break;
  }
  s.current = n;
  s.turn++;
  s.phase = { k: 'preroll' };
  ctx.emit({ t: 'turn', p: n });
}

// ---------------------------------------------------------------- bankruptcy and end

function bankrupt(ctx: Ctx, p: number, to: number | null) {
  const s = ctx.s;
  const pl = s.players[p];
  if (pl.bankrupt) return;
  // Buildings go back to the bank at half price first.
  for (const i of BUYABLE) if (s.props[i].owner === p) bulkSell(ctx, p, i);
  if (to != null) {
    if (pl.cash > 0) transfer(ctx, p, to, pl.cash, 'bankruptcy');
    for (const i of BUYABLE) {
      if (s.props[i].owner !== p) continue;
      s.props[i].owner = to;
      ctx.emit({ t: 'transfer', tile: i, from: p, to });
    }
    s.players[to].bailPasses.push(...pl.bailPasses);
  } else {
    if (pl.cash > 0) transfer(ctx, p, null, pl.cash, 'bankruptcy');
    for (const i of BUYABLE) {
      if (s.props[i].owner !== p) continue;
      s.props[i] = { owner: null, houses: 0, mortgaged: false };
      ctx.emit({ t: 'transfer', tile: i, from: p, to: null });
    }
    for (const d of pl.bailPasses) s.decks[d].push(DECKS[d].findIndex((c) => c.fx.k === 'pass'));
  }
  pl.bailPasses = [];
  pl.cash = 0;
  pl.bankrupt = true;
  pl.inJail = false;
  pl.outOrder = s.players.filter((x) => x.bankrupt).length;
  ctx.emit({ t: 'bankrupt', p, to });
  if (s.trade && (s.trade.from === p || s.trade.to === p)) {
    ctx.emit({ t: 'trade', status: 'cancelled', from: s.trade.from, to: s.trade.to });
    s.trade = null;
  }
  const alive = activePlayers(s);
  if (alive.length <= 1) {
    endGame(ctx, alive[0]?.id ?? to ?? 0, 'last-standing');
    return;
  }
  if (s.phase.k === 'auction' && s.phase.highBidder === p) {
    s.phase.highBidder = null;
    s.phase.high = 0;
  }
  if (p === s.current && s.phase.k !== 'auction') nextTurn(ctx);
}

function endGame(ctx: Ctx, winner: number, reason: 'last-standing' | 'time-limit') {
  ctx.s.phase = { k: 'gameover', winner, reason };
  ctx.s.deadline = null;
  ctx.emit({ t: 'gameover', winner, reason });
}

/** Final standings: winner first, then by net worth, bankrupt players last (latest out first). */
export function standings(s: GameState): number[] {
  return [...s.players].sort((a, b) => {
    if (s.phase.k === 'gameover') {
      if (a.id === s.phase.winner) return -1;
      if (b.id === s.phase.winner) return 1;
    }
    if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
    if (a.bankrupt) return b.outOrder - a.outOrder;
    return netWorth(s, b.id) - netWorth(s, a.id);
  }).map((p) => p.id);
}

// ---------------------------------------------------------------- auction

function startAuction(ctx: Ctx, tile: number) {
  const s = ctx.s;
  const endsAt = ctx.now + (s.settings.quickAuction ? 10_000 : 25_000);
  s.phase = { k: 'auction', tile, high: 0, highBidder: null, endsAt, folded: [] };
  ctx.emit({ t: 'auction', tile, endsAt });
}

function maybeEndAuction(ctx: Ctx, force: boolean) {
  const s = ctx.s;
  const ph = s.phase;
  if (ph.k !== 'auction') return;
  const open = activePlayers(s).filter((p) => !ph.folded.includes(p.id) && p.id !== ph.highBidder);
  if (!force && open.length > 0) return;
  if (ph.highBidder != null) {
    const w = ph.highBidder;
    transfer(ctx, w, null, ph.high, 'auction');
    s.props[ph.tile].owner = w;
  }
  ctx.emit({ t: 'auction-end', tile: ph.tile, winner: ph.highBidder, amount: ph.high });
  s.phase = { k: 'postroll' };
  finishLanding(ctx);
}

// ---------------------------------------------------------------- trades

function validOffer(s: GameState, p: number, o: TradeOffer): string | null {
  if (!Number.isInteger(o.cash) || o.cash < 0) return 'Bad cash amount';
  if (o.cash > s.players[p].cash) return `${s.players[p].name} doesn't have that much cash`;
  if (!Number.isInteger(o.passes) || o.passes < 0 || o.passes > s.players[p].bailPasses.length) return 'Bad Bail Pass count';
  if (new Set(o.props).size !== o.props.length) return 'Duplicate property';
  for (const i of o.props) {
    if (!s.props[i] || s.props[i].owner !== p) return `${s.players[p].name} doesn't own ${TILES[i]?.name ?? i}`;
    if (groupHasBuildings(s, i)) return `Sell the buildings in ${TILES[i].name}'s set first`;
  }
  return null;
}

function validTrade(s: GameState, from: number, to: number, give: TradeOffer, get: TradeOffer): string | null {
  if (from === to) return 'Pick another player';
  const target = s.players[to];
  if (!target || target.bankrupt) return 'That player is out';
  if (!give.cash && !give.props.length && !give.passes && !get.cash && !get.props.length && !get.passes) return 'Empty trade';
  return validOffer(s, from, give) ?? validOffer(s, to, get);
}

function executeTrade(ctx: Ctx) {
  const s = ctx.s;
  const tr = s.trade!;
  const move = (a: number, b: number, o: TradeOffer) => {
    if (o.cash) transfer(ctx, a, b, o.cash, 'trade');
    for (const i of o.props) {
      s.props[i].owner = b;
      ctx.emit({ t: 'transfer', tile: i, from: a, to: b });
    }
    for (let k = 0; k < o.passes; k++) s.players[b].bailPasses.push(s.players[a].bailPasses.pop()!);
  };
  move(tr.from, tr.to, tr.give);
  move(tr.to, tr.from, tr.get);
  // Receiving a mortgaged property costs 10% interest to the bank.
  const fees = (who: number, props: number[]) => {
    for (const i of props) {
      if (!s.props[i].mortgaged) continue;
      const fee = mortgageFee(i);
      transfer(ctx, who, null, Math.min(fee, s.players[who].cash), 'mortgage interest');
    }
  };
  fees(tr.to, tr.give.props);
  fees(tr.from, tr.get.props);
}

// ---------------------------------------------------------------- deadline

/** Rough animation time for a batch of events, so timers and bots wait for the show. */
export function animEstimateMs(events: GameEvent[]): number {
  let ms = 0;
  for (const e of events) {
    switch (e.t) {
      case 'dice': ms += 1400; break;
      case 'move': ms += Math.min(Math.abs(e.steps), 40) * 230 + 300; break;
      case 'warp': ms += 900; break;
      case 'card': ms += 2400; break;
      case 'buy': ms += 1500; break;
      case 'money': ms += 250; break;
      case 'build': case 'sell-house': ms += 450; break;
      case 'jail': ms += 700; break;
      case 'bankrupt': ms += 1500; break;
      case 'deal': ms += 600; break;
      case 'turn': ms += 300; break;
      default: break;
    }
  }
  return ms;
}

function setDeadline(ctx: Ctx) {
  const s = ctx.s;
  const ph = s.phase;
  if (ph.k === 'gameover') s.deadline = null;
  else if (ph.k === 'auction') s.deadline = ph.endsAt;
  else if (s.settings.turnTimerSec > 0) s.deadline = ctx.now + animEstimateMs(ctx.ev) + s.settings.turnTimerSec * 1000;
  else s.deadline = null;
}

// ---------------------------------------------------------------- intents

const ROLL_FACES: SpeedFace[] = [1, 2, 3, 'bus', 'express', 'express'];

export function applyIntent(state: GameState, seat: number, intent: Intent, now: number): ApplyResult {
  const s = clone(state);
  const ctx = new Ctx(s, now);
  const err = handle(ctx, seat, intent);
  if (err) return { ok: false, error: err };
  // Auctions start after the decline animations; give everyone the full window.
  if (s.phase.k === 'auction' && ctx.ev.some((e) => e.t === 'auction')) {
    const extra = animEstimateMs(ctx.ev);
    s.phase.endsAt += extra;
    for (const e of ctx.ev) if (e.t === 'auction') e.endsAt = s.phase.endsAt;
  }
  setDeadline(ctx);
  s.seq++;
  return { ok: true, state: s, events: ctx.ev };
}

function handle(ctx: Ctx, seat: number, it: Intent): string | null {
  const s = ctx.s;
  const ph = s.phase;
  const me = s.players[seat];
  if (!me) return 'No such seat';
  if (ph.k === 'gameover') return 'The game is over';
  if (me.bankrupt) return 'You are out of the game';
  const myTurn = s.current === seat;

  switch (it.t) {
    case 'roll': {
      if (!myTurn || ph.k !== 'preroll') return 'You cannot roll now';
      return roll(ctx);
    }
    case 'bus': {
      if (!myTurn || ph.k !== 'bus') return 'No bus choice to make';
      const [a, b] = ph.d;
      const steps = it.choice === 0 ? a : it.choice === 1 ? b : a + b;
      ctx.emit({ t: 'bus-choice', p: seat, steps });
      s.phase = { k: 'postroll' };
      moveBy(ctx, seat, steps);
      if (!land(ctx, seat, a + b)) finishLanding(ctx);
      return null;
    }
    case 'buy': {
      if (!myTurn || ph.k !== 'buy') return 'Nothing to buy';
      const price = TILES[ph.tile].price!;
      if (me.cash < price) return 'Not enough cash';
      transfer(ctx, seat, null, price, `buy:${ph.tile}`);
      s.props[ph.tile].owner = seat;
      ctx.emit({ t: 'buy', p: seat, tile: ph.tile, price });
      s.phase = { k: 'postroll' };
      finishLanding(ctx);
      return null;
    }
    case 'decline': {
      if (!myTurn || ph.k !== 'buy') return 'Nothing to decline';
      startAuction(ctx, ph.tile);
      return null;
    }
    case 'bid': {
      if (ph.k !== 'auction') return 'No auction running';
      if (ph.folded.includes(seat)) return 'You already passed';
      if (!Number.isInteger(it.amount) || it.amount <= ph.high) return `Bid more than $${ph.high}`;
      if (it.amount > me.cash) return 'Not enough cash';
      if (ctx.now >= ph.endsAt) return 'The auction has closed';
      ph.high = it.amount;
      ph.highBidder = seat;
      ph.endsAt = Math.max(ph.endsAt, ctx.now + BID_EXTEND_MS);
      ctx.emit({ t: 'bid', p: seat, amount: it.amount });
      maybeEndAuction(ctx, false);
      return null;
    }
    case 'fold': {
      if (ph.k !== 'auction') return 'No auction running';
      if (ph.folded.includes(seat)) return 'You already passed';
      if (ph.highBidder === seat) return 'You are the high bidder';
      ph.folded.push(seat);
      ctx.emit({ t: 'fold', p: seat });
      maybeEndAuction(ctx, false);
      return null;
    }
    case 'pay-fine': {
      if (!myTurn || ph.k !== 'preroll' || !me.inJail) return 'You are not in the Lockup';
      if (me.cash < JAIL_FINE) return 'Not enough cash';
      transfer(ctx, seat, null, JAIL_FINE, 'bail');
      me.inJail = false;
      me.jailTurns = 0;
      ctx.emit({ t: 'unjail', p: seat, how: 'fine' });
      return null;
    }
    case 'use-pass': {
      if (!myTurn || ph.k !== 'preroll' || !me.inJail) return 'You are not in the Lockup';
      const d = me.bailPasses.pop();
      if (!d) return 'You have no Bail Pass';
      s.decks[d].push(DECKS[d].findIndex((c) => c.fx.k === 'pass'));
      me.inJail = false;
      me.jailTurns = 0;
      ctx.emit({ t: 'unjail', p: seat, how: 'pass' });
      return null;
    }
    case 'build': {
      if (!canManage(s, seat, false)) return 'Build on your turn';
      const e = canBuild(s, seat, it.tile);
      if (e) return e;
      const ps = s.props[it.tile];
      if (ps.houses === 4) { s.hotelsLeft--; s.housesLeft += 4; } else s.housesLeft--;
      ps.houses++;
      transfer(ctx, seat, null, TILES[it.tile].houseCost!, 'build');
      ctx.emit({ t: 'build', p: seat, tile: it.tile, houses: ps.houses });
      return null;
    }
    case 'sell': {
      if (!canManage(s, seat, true)) return 'Sell on your turn';
      const e = canSell(s, seat, it.tile);
      if (e) return e;
      sellHouse(ctx, seat, it.tile);
      return null;
    }
    case 'mortgage': {
      if (!canManage(s, seat, true)) return 'Mortgage on your turn';
      const e = canMortgage(s, seat, it.tile);
      if (e) return e;
      setMortgage(ctx, seat, it.tile, true);
      return null;
    }
    case 'unmortgage': {
      if (!canManage(s, seat, false)) return 'Lift mortgages on your turn';
      const e = canUnmortgage(s, seat, it.tile);
      if (e) return e;
      setMortgage(ctx, seat, it.tile, false);
      return null;
    }
    case 'pay-debt': {
      if (!myTurn || ph.k !== 'debt') return 'No debt to pay';
      if (me.cash < ph.amount) return 'Raise more cash first';
      payOut(ctx, seat, ph.creditor, ph.amount, 'debt');
      s.phase = { k: 'postroll' };
      continueAfterDebt(ctx, ph.then);
      return null;
    }
    case 'bankrupt': {
      if (!myTurn || ph.k !== 'debt') return 'You can only go bankrupt when you cannot pay';
      const to = typeof ph.creditor === 'number' ? ph.creditor : null;
      bankrupt(ctx, seat, to);
      return null;
    }
    case 'end-turn': {
      if (!myTurn || ph.k !== 'postroll') return 'You cannot end your turn now';
      nextTurn(ctx);
      return null;
    }
    case 'trade-propose': {
      if (s.trade) return 'Another trade is waiting for an answer';
      if (ph.k === 'auction') return 'Wait for the auction to end';
      const e = validTrade(s, seat, it.to, it.give, it.get);
      if (e) return e;
      s.trade = { id: s.nextTradeId++, from: seat, to: it.to, give: it.give, get: it.get, expiresAt: ctx.now + TRADE_TIMEOUT_MS };
      me.lastOfferTurn = s.turn;
      ctx.emit({ t: 'trade', status: 'proposed', from: seat, to: it.to });
      return null;
    }
    case 'trade-accept': {
      const tr = s.trade;
      if (!tr || tr.to !== seat) return 'No trade to accept';
      if (ph.k === 'auction') return 'Wait for the auction to end';
      const e = validTrade(s, tr.from, tr.to, tr.give, tr.get);
      if (e) {
        s.trade = null;
        ctx.emit({ t: 'trade', status: 'invalid', from: tr.from, to: tr.to });
        ctx.emit({ t: 'note', text: `Trade cancelled: ${e}` });
        return null;
      }
      executeTrade(ctx);
      s.trade = null;
      ctx.emit({ t: 'trade', status: 'accepted', from: tr.from, to: tr.to });
      return null;
    }
    case 'trade-reject': {
      const tr = s.trade;
      if (!tr || tr.to !== seat) return 'No trade to reject';
      s.trade = null;
      ctx.emit({ t: 'trade', status: 'rejected', from: tr.from, to: tr.to });
      return null;
    }
    case 'trade-counter': {
      const tr = s.trade;
      if (!tr || tr.to !== seat) return 'No trade to counter';
      const e = validTrade(s, seat, tr.from, it.give, it.get);
      if (e) return e;
      ctx.emit({ t: 'trade', status: 'countered', from: tr.from, to: tr.to });
      s.trade = { id: s.nextTradeId++, from: seat, to: tr.from, give: it.give, get: it.get, expiresAt: ctx.now + TRADE_TIMEOUT_MS };
      ctx.emit({ t: 'trade', status: 'proposed', from: seat, to: tr.from });
      return null;
    }
    case 'trade-cancel': {
      const tr = s.trade;
      if (!tr || tr.from !== seat) return 'No trade to cancel';
      s.trade = null;
      ctx.emit({ t: 'trade', status: 'cancelled', from: tr.from, to: tr.to });
      return null;
    }
  }
  return 'Unknown intent';
}

function roll(ctx: Ctx): string | null {
  const s = ctx.s;
  const pl = ctx.cur;
  const d1 = int(s, 6) + 1;
  const d2 = int(s, 6) + 1;
  const doubles = d1 === d2;

  if (pl.inJail) {
    s.lastRoll = { d: [d1, d2], s: null };
    ctx.emit({ t: 'dice', p: pl.id, d: [d1, d2], s: null, doubles });
    s.rollAgain = false;
    if (doubles) {
      pl.inJail = false;
      pl.jailTurns = 0;
      ctx.emit({ t: 'unjail', p: pl.id, how: 'doubles' });
      s.phase = { k: 'postroll' };
      moveBy(ctx, pl.id, d1 + d2);
      if (!land(ctx, pl.id, d1 + d2)) finishLanding(ctx);
      return null;
    }
    pl.jailTurns++;
    if (pl.jailTurns >= 3) {
      s.phase = { k: 'postroll' };
      if (charge(ctx, pl.id, 'bank', JAIL_FINE, 'bail', { k: 'move', steps: d1 + d2 })) return null;
      continueAfterDebt(ctx, { k: 'move', steps: d1 + d2 });
      return null;
    }
    s.phase = { k: 'postroll' };
    return null;
  }

  const face: SpeedFace | null = s.settings.speedDie ? ROLL_FACES[int(s, 6)] : null;
  s.lastRoll = { d: [d1, d2], s: face };
  ctx.emit({ t: 'dice', p: pl.id, d: [d1, d2], s: face, doubles });
  if (doubles) {
    s.doubles++;
    if (s.doubles >= 3) {
      sendToJail(ctx, pl.id, 'doubles');
      s.phase = { k: 'postroll' };
      return null;
    }
  }
  s.rollAgain = doubles;
  if (face === 'bus') {
    s.phase = { k: 'bus', d: [d1, d2] };
    return null;
  }
  s.pendingExpress = face === 'express';
  const steps = d1 + d2 + (typeof face === 'number' ? face : 0);
  s.phase = { k: 'postroll' };
  moveBy(ctx, pl.id, steps);
  if (!land(ctx, pl.id, d1 + d2)) finishLanding(ctx);
  return null;
}

// ---------------------------------------------------------------- time

/** Advance timers: auction close, trade expiry, game time limit. Returns null if nothing changed. */
export function tick(state: GameState, now: number): Applied | null {
  const ph = state.phase;
  if (ph.k === 'gameover') return null;
  const auctionDue = ph.k === 'auction' && now >= ph.endsAt;
  const tradeDue = !!state.trade && now >= state.trade.expiresAt;
  const timeUp = state.endsAt != null && now >= state.endsAt && ph.k !== 'auction';
  if (!auctionDue && !tradeDue && !timeUp) return null;
  const s = clone(state);
  const ctx = new Ctx(s, now);
  if (tradeDue) {
    ctx.emit({ t: 'trade', status: 'expired', from: s.trade!.from, to: s.trade!.to });
    s.trade = null;
  }
  if (auctionDue) maybeEndAuction(ctx, true);
  if (timeUp && s.phase.k !== 'gameover') {
    const best = activePlayers(s).sort((a, b) => netWorth(s, b.id) - netWorth(s, a.id))[0];
    endGame(ctx, best.id, 'time-limit');
  }
  setDeadline(ctx);
  s.seq++;
  return { ok: true, state: s, events: ctx.ev };
}

/** Host-side bookkeeping that is not a game action (connection flags). */
export function setConnected(state: GameState, seat: number, connected: boolean): GameState {
  const s = clone(state);
  if (s.players[seat]) s.players[seat].connected = connected;
  return s;
}
