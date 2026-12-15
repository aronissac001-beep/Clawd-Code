// Bot decisions. Pure functions of the state; deterministic (easy bots add
// state-derived noise, not Math.random), so the host stays reproducible.
import { BUYABLE, GROUPS, JAIL_FINE, TILES } from './board';
import {
  canBuild, canMortgage, canSell, canUnmortgage, liquidationValue, mortgageValue, ownsGroup,
  pendingActors, rentFor, unmortgageCost,
} from './engine';
import type { BotLevel, GameState, Intent, TradeOffer } from './types';

/** 'auto' plays for a human whose timer ran out or who disconnected: safe and passive. */
export type Brain = BotLevel | 'auto';

const noise = (s: GameState, seat: number, salt: number) => {
  let h = (s.seq * 2654435761) ^ (seat * 40503) ^ (salt * 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

function reserve(s: GameState, brain: Brain): number {
  // Keep enough cash to survive a typical bad landing, more when the board is built up.
  const built = BUYABLE.reduce((n, i) => n + s.props[i].houses, 0);
  const base = brain === 'normal' ? 120 : brain === 'easy' ? 60 : 150;
  return base + Math.min(built * 12, 300);
}

/** How many of a property's group (or stations/utilities) this player would own with it. */
function setProgress(s: GameState, seat: number, tile: number): { have: number; size: number } {
  const t = TILES[tile];
  const list = t.group ? GROUPS[t.group] : BUYABLE.filter((i) => TILES[i].kind === t.kind);
  return { have: list.filter((i) => s.props[i].owner === seat).length, size: list.length };
}

/** What a tile is worth to `seat`, in dollars, for buying, bidding and trading. */
export function valueTo(s: GameState, seat: number, tile: number): number {
  const t = TILES[tile];
  const price = t.price!;
  const { have, size } = setProgress(s, seat, tile);
  const ownedHere = s.props[tile].owner === seat ? 1 : 0;
  const after = have + (1 - ownedHere);
  let v = price;
  if (after === size) v *= t.group ? 2.2 : 1.5;
  else if (after === size - 1) v *= 1.3;
  // Blocking someone else's set matters too.
  for (const p of s.players) {
    if (p.id === seat || p.bankrupt) continue;
    const o = setProgress(s, p.id, tile);
    if (o.have === o.size - 1 && s.props[tile].owner !== p.id) v = Math.max(v, price * 1.6);
  }
  return Math.round(v);
}

function offerValue(s: GameState, receiver: number, o: TradeOffer, giverSide: boolean): number {
  let v = o.cash + o.passes * 40;
  for (const i of o.props) {
    const base = giverSide ? valueTo(s, receiver, i) : valueTo(s, receiver, i);
    v += s.props[i].mortgaged ? base - mortgageValue(i) * 1.1 : base;
  }
  return v;
}

/** Would `seat` accept the trade currently on the table? */
export function wouldAccept(s: GameState, seat: number, brain: Brain): boolean {
  const tr = s.trade;
  if (!tr || tr.to !== seat || brain === 'auto') return false;
  const me = s.players[seat];
  if (me.cash - tr.get.cash < 0) return false;
  const gain = offerValue(s, seat, tr.give, true);
  // What we give up is worth what it's worth to us, plus what it'd be worth to them.
  let loss = tr.get.cash + tr.get.passes * 40;
  for (const i of tr.get.props) {
    loss += Math.max(valueTo(s, seat, i), valueTo(s, tr.from, i) * (brain === 'normal' ? 0.9 : 0.6));
  }
  const margin = brain === 'normal' ? 1.1 : 0.95 + noise(s, seat, 7) * 0.2;
  return gain >= loss * margin && me.cash - tr.get.cash >= 0;
}

/** A set-completing offer: a swap if both sides complete a set, otherwise cash. */
function tradeIdea(s: GameState, seat: number): Intent | null {
  const me = s.players[seat];
  const keep = reserve(s, 'normal');
  for (const g of Object.values(GROUPS)) {
    const mine = g.filter((i) => s.props[i].owner === seat);
    if (mine.length !== g.length - 1) continue;
    const missing = g.find((i) => s.props[i].owner !== seat)!;
    const owner = s.props[missing].owner;
    if (owner == null || s.players[owner].bankrupt) continue;
    if (g.some((i) => s.props[i].houses > 0)) continue;
    // Swap: something of mine that completes one of their sets.
    for (const t of BUYABLE) {
      if (s.props[t].owner !== seat || g.includes(t) || !TILES[t].group || s.props[t].houses) continue;
      const theirs = GROUPS[TILES[t].group!];
      if (theirs.some((i) => s.props[i].houses > 0)) continue;
      if (theirs.filter((i) => s.props[i].owner === owner).length === theirs.length - 1) {
        const diff = Math.max(0, Math.round((TILES[missing].price! - TILES[t].price!) / 10) * 10);
        if (me.cash - diff < keep) continue;
        return { t: 'trade-propose', to: owner, give: { cash: diff, props: [t], passes: 0 }, get: { cash: 0, props: [missing], passes: 0 } };
      }
    }
    // Cash: offers grow as the game drags on.
    const mult = 1.9 + Math.min(1.2, s.turn / 120);
    const cash = Math.round((TILES[missing].price! * mult) / 10) * 10;
    if (me.cash - cash < keep) continue;
    return { t: 'trade-propose', to: owner, give: { cash, props: [], passes: 0 }, get: { cash: 0, props: [missing], passes: 0 } };
  }
  // Untangle split sets: buy a lone piece of a set I've started.
  if (s.turn < 30) return null;
  for (const g of Object.values(GROUPS)) {
    if (!g.some((i) => s.props[i].owner === seat) || g.some((i) => s.props[i].houses > 0)) continue;
    for (const i of g) {
      const owner = s.props[i].owner;
      if (owner == null || owner === seat || s.players[owner].bankrupt) continue;
      if (g.filter((j) => s.props[j].owner === owner).length !== 1) continue;
      const cash = Math.round((TILES[i].price! * (1.5 + Math.min(1.5, s.turn / 100))) / 10) * 10;
      if (me.cash - cash < keep * 2) continue;
      return { t: 'trade-propose', to: owner, give: { cash, props: [], passes: 0 }, get: { cash: 0, props: [i], passes: 0 } };
    }
  }
  return null;
}

function raiseCash(s: GameState, seat: number): Intent {
  const owned = BUYABLE.filter((i) => s.props[i].owner === seat);
  const sellable = owned.filter((i) => canSell(s, seat, i) === null)
    .sort((a, b) => TILES[a].houseCost! - TILES[b].houseCost!);
  if (sellable.length) return { t: 'sell', tile: sellable[0] };
  // Mortgage the least useful first: not part of a full set, cheapest.
  const mortgageable = owned.filter((i) => canMortgage(s, seat, i) === null)
    .sort((a, b) => (ownsGroup(s, seat, a) ? 1 : 0) - (ownsGroup(s, seat, b) ? 1 : 0) || mortgageValue(a) - mortgageValue(b));
  if (mortgageable.length) return { t: 'mortgage', tile: mortgageable[0] };
  return { t: 'bankrupt' };
}

function improve(s: GameState, seat: number, brain: Brain): Intent | null {
  if (brain === 'auto') return null;
  const me = s.players[seat];
  const keep = reserve(s, brain);
  // Lift mortgages on full sets first, then build evenly, cheapest set first... but
  // prefer the orange/red sweet spot when possible.
  const owned = BUYABLE.filter((i) => s.props[i].owner === seat);
  for (const i of owned) {
    if (s.props[i].mortgaged && ownsGroup(s, seat, i) && canUnmortgage(s, seat, i) === null && me.cash - unmortgageCost(i) > keep) {
      return { t: 'unmortgage', tile: i };
    }
  }
  const buildable = owned.filter((i) => canBuild(s, seat, i) === null && me.cash - TILES[i].houseCost! > keep)
    .sort((a, b) => s.props[a].houses - s.props[b].houses || TILES[b].rent![3] - TILES[a].rent![3]);
  if (buildable.length && (brain === 'normal' || noise(s, seat, 3) < 0.6)) return { t: 'build', tile: buildable[0] };
  if (brain === 'normal') {
    for (const i of owned) {
      if (s.props[i].mortgaged && canUnmortgage(s, seat, i) === null && me.cash - unmortgageCost(i) > keep * 2.5) {
        return { t: 'unmortgage', tile: i };
      }
    }
  }
  return null;
}

/** Bus face: pick the move whose landing looks best. */
function busChoice(s: GameState, seat: number, d: [number, number]): 0 | 1 | 2 {
  const pos = s.players[seat].pos;
  const opts = [d[0], d[1], d[0] + d[1]];
  const score = (steps: number) => {
    const i = (pos + steps) % 40;
    const t = TILES[i];
    const ps = s.props[i];
    if (t.kind === 'gotojail') return -400;
    if (t.kind === 'tax') return -t.tax!;
    if (ps) {
      if (ps.owner == null) return valueTo(s, seat, i) / 4;
      if (ps.owner === seat) return 5;
      return -rentFor(s, i, d[0] + d[1]);
    }
    return 0;
  };
  let best = 2;
  for (let k = 0; k < 3; k++) if (score(opts[k]) > score(opts[best])) best = k;
  return best as 0 | 1 | 2;
}

/** The next intent for `seat`, or null if it has nothing to do right now. */
export function decide(s: GameState, seat: number, brain: Brain): Intent | null {
  const ph = s.phase;
  const me = s.players[seat];
  if (!me || me.bankrupt || ph.k === 'gameover') return null;

  if (s.trade && s.trade.to === seat && ph.k !== 'auction') {
    return wouldAccept(s, seat, brain) ? { t: 'trade-accept' } : { t: 'trade-reject' };
  }

  if (ph.k === 'auction') {
    if (!pendingActors(s).includes(seat)) return null;
    if (brain === 'auto') return { t: 'fold' };
    const wiggle = brain === 'easy' ? 0.7 + noise(s, seat, 11) * 0.5 : 1;
    const limit = Math.min(valueTo(s, seat, ph.tile) * wiggle, me.cash - reserve(s, brain) / 2);
    const step = ph.high < 100 ? 10 : 20;
    const bid = ph.high + step;
    if (bid <= limit) return { t: 'bid', amount: bid };
    return { t: 'fold' };
  }

  if (s.current !== seat) return null;

  switch (ph.k) {
    case 'preroll': {
      if (me.inJail) {
        if (me.bailPasses.length && brain !== 'auto') return { t: 'use-pass' };
        // Early on, getting out to buy is worth it; late game, the Lockup is a safe spot.
        const unowned = BUYABLE.filter((i) => s.props[i].owner == null).length;
        if (brain === 'normal' && unowned > 6 && me.cash > JAIL_FINE + reserve(s, brain)) return { t: 'pay-fine' };
        return { t: 'roll' };
      }
      return improve(s, seat, brain) ?? { t: 'roll' };
    }
    case 'bus':
      return { t: 'bus', choice: brain === 'auto' ? 2 : busChoice(s, seat, ph.d) };
    case 'buy': {
      const price = TILES[ph.tile].price!;
      if (me.cash < price) return { t: 'decline' };
      const value = valueTo(s, seat, ph.tile);
      const spare = me.cash - price;
      if (brain === 'auto') return spare >= 200 ? { t: 'buy' } : { t: 'decline' };
      if (value > price * 1.2 && spare >= 0 && liquidationValue(s, seat) - price > 50) return { t: 'buy' };
      if (brain === 'easy') return spare >= 40 + noise(s, seat, 5) * 120 ? { t: 'buy' } : { t: 'decline' };
      return spare >= reserve(s, brain) ? { t: 'buy' } : { t: 'decline' };
    }
    case 'debt':
      if (me.cash >= ph.amount) return { t: 'pay-debt' };
      return raiseCash(s, seat);
    case 'postroll': {
      const imp = improve(s, seat, brain);
      if (imp) return imp;
      if (brain === 'normal' && !s.trade && me.lastOfferTurn !== s.turn) {
        const idea = tradeIdea(s, seat);
        if (idea) return idea;
      }
      return { t: 'end-turn' };
    }
  }
  return null;
}
