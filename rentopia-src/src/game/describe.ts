// Human-readable lines for the event feed.
import { TILES } from '../engine/board';
import type { GameEvent, GameState } from '../engine/types';

const nm = (s: GameState, p: number | null) => (p == null ? 'the bank' : s.players[p]?.name ?? '?');
const $ = (n: number) => `$${n.toLocaleString('en-US')}`;

export function describe(e: GameEvent, s: GameState): string | null {
  switch (e.t) {
    case 'turn': return `${nm(s, e.p)}'s turn`;
    case 'dice': {
      const sp = e.s == null ? '' : typeof e.s === 'number' ? ` + ${e.s}` : e.s === 'bus' ? ' + Bus' : ' + Express';
      return `${nm(s, e.p)} rolled ${e.d[0]} + ${e.d[1]}${sp}${e.doubles ? ' (doubles!)' : ''}`;
    }
    case 'bus-choice': return `${nm(s, e.p)} rides the bus ${e.steps} spaces`;
    case 'move': return null;
    case 'warp': return null;
    case 'money': {
      if (e.reason === 'payday') return `${nm(s, e.to)} collects ${$(e.amount)} on Payday`;
      if (e.reason.startsWith('rent:')) return `${nm(s, e.from)} pays ${$(e.amount)} rent to ${nm(s, e.to)}`;
      if (e.reason.startsWith('buy:')) return null;
      if (e.from != null && e.to != null) return `${nm(s, e.from)} pays ${nm(s, e.to)} ${$(e.amount)}`;
      if (e.from != null) return `${nm(s, e.from)} pays ${$(e.amount)}${e.reason === 'build' ? '' : ` (${e.reason})`}`;
      return `${nm(s, e.to)} receives ${$(e.amount)}`;
    }
    case 'buy': return `${nm(s, e.p)} bought ${TILES[e.tile].name}`;
    case 'build': return `${nm(s, e.p)} built ${e.houses === 5 ? 'a hotel' : 'a house'} on ${TILES[e.tile].name}`;
    case 'sell-house': return `${nm(s, e.p)} sold a building on ${TILES[e.tile].name}`;
    case 'mortgage': return `${nm(s, e.p)} ${e.on ? 'mortgaged' : 'lifted the mortgage on'} ${TILES[e.tile].name}`;
    case 'jail': return `${nm(s, e.p)} goes to the Lockup!`;
    case 'unjail': return `${nm(s, e.p)} is out of the Lockup`;
    case 'card': return null;
    case 'auction': return `Auction: ${TILES[e.tile].name}`;
    case 'bid': return `${nm(s, e.p)} bids ${$(e.amount)}`;
    case 'fold': return `${nm(s, e.p)} passes`;
    case 'auction-end': return e.winner == null ? `No bids for ${TILES[e.tile].name}` : `${nm(s, e.winner)} wins ${TILES[e.tile].name} for ${$(e.amount)}`;
    case 'debt': return `${nm(s, e.p)} owes ${$(e.amount)} and must raise cash`;
    case 'bankrupt': return `${nm(s, e.p)} is bankrupt!`;
    case 'transfer': return null;
    case 'trade': {
      const verb = { proposed: 'offers a trade to', accepted: 'accepted the trade from', rejected: 'turned down', countered: 'countered', cancelled: 'cancelled the trade with', expired: 'trade expired:', invalid: 'trade fell through:' }[e.status];
      if (e.status === 'accepted' || e.status === 'rejected' || e.status === 'countered') return `${nm(s, e.to)} ${verb} ${nm(s, e.from)}`;
      return `${nm(s, e.from)} ${verb} ${nm(s, e.to)}`;
    }
    case 'deal': return `${nm(s, e.p)} is dealt ${e.tiles.map((t) => TILES[t].name).join(' & ')}`;
    case 'gameover': return `${nm(s, e.winner)} wins!`;
    case 'note': return e.text;
  }
}
