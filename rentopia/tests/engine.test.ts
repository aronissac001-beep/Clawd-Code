import { describe, expect, test } from 'vitest';
import {
  applyIntent, canBuild, createGame, netWorth, rentFor, standings, tick, unmortgageCost,
} from '../src/engine/engine';
import { decide, wouldAccept } from '../src/engine/bots';
import { BUYABLE, TILES } from '../src/engine/board';
import { DEFAULT_SETTINGS, type GameState } from '../src/engine/types';
import { act, fails, forceDice, newGame, own, playOut, rollTo, T0 } from './helpers';

const totalCash = (s: GameState) => s.players.reduce((n, p) => n + p.cash, 0);

describe('rent', () => {
  test('base rent, doubled on an unimproved full set, zero when mortgaged', () => {
    const s = newGame();
    own(s, 1, 1);
    expect(rentFor(s, 1, 7)).toBe(2);
    own(s, 1, 3);
    expect(rentFor(s, 1, 7)).toBe(4);
    expect(rentFor(s, 3, 7)).toBe(8);
    s.props[1].mortgaged = true;
    expect(rentFor(s, 1, 7)).toBe(0);
    // The other lot of a set with a mortgaged member still collects double.
    expect(rentFor(s, 3, 7)).toBe(8);
  });

  test('houses and hotels', () => {
    const s = newGame();
    own(s, 1, 37, 39);
    for (const [h, r] of [[1, 200], [2, 600], [3, 1400], [4, 1700], [5, 2000]]) {
      s.props[39].houses = h;
      expect(rentFor(s, 39, 7)).toBe(r);
    }
  });

  test('stations scale 25/50/100/200', () => {
    const s = newGame();
    const st = [5, 15, 25, 35];
    st.forEach((t, k) => {
      own(s, 1, t);
      expect(rentFor(s, 5, 7)).toBe([25, 50, 100, 200][k]);
    });
  });

  test('utilities 4x or 10x the dice', () => {
    const s = newGame();
    own(s, 1, 12);
    expect(rentFor(s, 12, 9)).toBe(36);
    own(s, 1, 28);
    expect(rentFor(s, 12, 9)).toBe(90);
  });

  test('landing pays the owner', () => {
    let s = newGame();
    own(s, 1, 6, 8, 9);
    ({ state: s } = rollTo(s, 0, 2, 4)); // to 6, Willow Walk, full set => 12
    expect(s.players[0].cash).toBe(1500 - 12);
    expect(s.players[1].cash).toBe(1500 + 12);
    expect(s.phase.k).toBe('postroll');
  });
});

describe('building', () => {
  const setup = () => {
    const s = newGame();
    own(s, 0, 1, 3);
    return s;
  };

  test('needs the full set', () => {
    const s = newGame();
    own(s, 0, 1);
    expect(canBuild(s, 0, 1)).toMatch(/full colour set/);
  });

  test('even building rule', () => {
    let s = setup();
    ({ state: s } = act(s, 0, { t: 'build', tile: 1 }));
    expect(s.props[1].houses).toBe(1);
    expect(s.players[0].cash).toBe(1450);
    expect(fails(s, 0, { t: 'build', tile: 1 })).toMatch(/evenly/);
    ({ state: s } = act(s, 0, { t: 'build', tile: 3 }));
    ({ state: s } = act(s, 0, { t: 'build', tile: 1 }));
    expect(s.props[1].houses).toBe(2);
    expect(fails(s, 0, { t: 'sell', tile: 3 })).toMatch(/evenly/);
  });

  test('hotel replaces four houses and returns them to the bank', () => {
    let s = setup();
    s.props[1].houses = 4;
    s.props[3].houses = 4;
    s.housesLeft = 24;
    ({ state: s } = act(s, 0, { t: 'build', tile: 1 }));
    expect(s.props[1].houses).toBe(5);
    expect(s.housesLeft).toBe(28);
    expect(s.hotelsLeft).toBe(11);
    expect(fails(s, 0, { t: 'build', tile: 1 })).toMatch(/hotel/);
    ({ state: s } = act(s, 0, { t: 'sell', tile: 1 }));
    expect(s.props[1].houses).toBe(4);
    expect(s.housesLeft).toBe(24);
    expect(s.players[0].cash).toBe(1500 - 50 + 25);
  });

  test('house shortage', () => {
    const s = setup();
    s.housesLeft = 0;
    expect(canBuild(s, 0, 1)).toMatch(/No houses/);
  });

  test('no building on a set with a mortgage, or out of turn', () => {
    const s = setup();
    s.props[3].mortgaged = true;
    expect(canBuild(s, 0, 1)).toMatch(/mortgage/);
    s.props[3].mortgaged = false;
    expect(fails(s, 1, { t: 'build', tile: 1 })).toMatch(/turn|own/);
  });
});

describe('mortgages', () => {
  test('mortgage pays half, lifting costs 110%', () => {
    let s = newGame();
    own(s, 0, 39);
    ({ state: s } = act(s, 0, { t: 'mortgage', tile: 39 }));
    expect(s.players[0].cash).toBe(1700);
    expect(unmortgageCost(39)).toBe(220);
    ({ state: s } = act(s, 0, { t: 'unmortgage', tile: 39 }));
    expect(s.players[0].cash).toBe(1480);
  });

  test('cannot mortgage while the set has buildings', () => {
    const s = newGame();
    own(s, 0, 1, 3);
    s.props[3].houses = 1;
    expect(fails(s, 0, { t: 'mortgage', tile: 1 })).toMatch(/buildings/);
  });
});

describe('jail', () => {
  test('landing on Busted! sends you to the Lockup and ends the turn', () => {
    let s = newGame();
    s.players[0].pos = 25;
    ({ state: s } = rollTo(s, 0, 2, 3));
    expect(s.players[0].pos).toBe(10);
    expect(s.players[0].inJail).toBe(true);
    expect(s.phase.k).toBe('postroll');
  });

  test('three doubles in a row', () => {
    let s = newGame();
    ({ state: s } = rollTo(s, 0, 1, 1)); // 2 Town Hall... avoid cards: start elsewhere
    s = newGame();
    s.players[0].pos = 20;
    ({ state: s } = rollTo(s, 0, 1, 1)); // 22 fortune - set decks so it's harmless
    expect(s.phase.k === 'preroll' || s.phase.k === 'buy').toBe(true);
    s = newGame();
    s.players[0].pos = 11;
    own(s, 0, ...BUYABLE);
    ({ state: s } = rollTo(s, 0, 1, 1));
    expect(s.phase.k).toBe('preroll');
    ({ state: s } = rollTo(s, 0, 2, 2));
    expect(s.phase.k).toBe('preroll');
    const r = rollTo(s, 0, 3, 3);
    expect(r.state.players[0].inJail).toBe(true);
    expect(r.state.players[0].pos).toBe(10);
    expect(r.events.some((e) => e.t === 'jail' && e.reason === 'doubles')).toBe(true);
    expect(r.state.phase.k).toBe('postroll');
  });

  test('doubles get you out and move you, without another roll', () => {
    let s = newGame();
    own(s, 0, ...BUYABLE);
    Object.assign(s.players[0], { pos: 10, inJail: true });
    ({ state: s } = rollTo(s, 0, 3, 3));
    expect(s.players[0].inJail).toBe(false);
    expect(s.players[0].pos).toBe(16);
    expect(s.phase.k).toBe('postroll');
  });

  test('pay the fine, or use a Bail Pass', () => {
    let s = newGame();
    Object.assign(s.players[0], { pos: 10, inJail: true });
    ({ state: s } = act(s, 0, { t: 'pay-fine' }));
    expect(s.players[0].cash).toBe(1450);
    expect(s.players[0].inJail).toBe(false);
    expect(s.phase.k).toBe('preroll');

    s = newGame();
    Object.assign(s.players[0], { pos: 10, inJail: true, bailPasses: ['fortune'] });
    const deckLen = s.decks.fortune.length;
    ({ state: s } = act(s, 0, { t: 'use-pass' }));
    expect(s.players[0].inJail).toBe(false);
    expect(s.players[0].bailPasses).toEqual([]);
    expect(s.decks.fortune.length).toBe(deckLen + 1);
  });

  test('a failed roll keeps you in; the third failure forces the fine and moves you', () => {
    let s = newGame();
    own(s, 0, ...BUYABLE);
    Object.assign(s.players[0], { pos: 10, inJail: true });
    ({ state: s } = rollTo(s, 0, 1, 2));
    expect(s.players[0].inJail).toBe(true);
    expect(s.players[0].jailTurns).toBe(1);
    s.players[0].jailTurns = 2;
    s.phase = { k: 'preroll' };
    ({ state: s } = rollTo(s, 0, 2, 4));
    expect(s.players[0].inJail).toBe(false);
    expect(s.players[0].cash).toBe(1450);
    expect(s.players[0].pos).toBe(16);
  });
});

describe('cards', () => {
  const drawTop = (s: GameState, deck: 'fortune' | 'townhall', idx: number) => {
    s.decks[deck] = [idx, ...s.decks[deck].filter((i) => i !== idx)];
  };

  test('advance to Payday collects salary', () => {
    let s = newGame();
    s.players[0].pos = 3;
    drawTop(s, 'fortune', 0);
    ({ state: s } = rollTo(s, 0, 1, 3)); // 7 Fortune
    expect(s.players[0].pos).toBe(0);
    expect(s.players[0].cash).toBe(1700);
  });

  test('nearest station charges double', () => {
    let s = newGame();
    own(s, 1, 15);
    s.players[0].pos = 3;
    drawTop(s, 'fortune', 4);
    ({ state: s } = rollTo(s, 0, 1, 3));
    expect(s.players[0].pos).toBe(15);
    expect(s.players[0].cash).toBe(1500 - 50);
  });

  test('repairs per house and hotel', () => {
    let s = newGame();
    own(s, 0, 37, 39);
    s.props[37].houses = 2;
    s.props[39].houses = 5;
    s.players[0].pos = 30; // will move to 33 Town Hall
    s.players[0].pos = 31;
    drawTop(s, 'townhall', 13);
    ({ state: s } = rollTo(s, 0, 1, 1)); // 33
    expect(s.players[0].cash).toBe(1500 - (2 * 40 + 115));
  });

  test('pay each player and collect from each player', () => {
    let s = newGame(3);
    s.players[0].pos = 3;
    drawTop(s, 'fortune', 14);
    ({ state: s } = rollTo(s, 0, 1, 3));
    expect(s.players.map((p) => p.cash)).toEqual([1400, 1550, 1550]);
    s = newGame(3);
    s.players[0].pos = 15;
    drawTop(s, 'townhall', 8);
    ({ state: s } = rollTo(s, 0, 1, 1)); // 17
    expect(s.players.map((p) => p.cash)).toEqual([1520, 1490, 1490]);
  });

  test('Bail Pass is kept out of the deck', () => {
    let s = newGame();
    s.players[0].pos = 3;
    drawTop(s, 'fortune', 8);
    ({ state: s } = rollTo(s, 0, 1, 3));
    expect(s.players[0].bailPasses).toEqual(['fortune']);
    expect(s.decks.fortune).not.toContain(8);
  });

  test('go back three spaces', () => {
    let s = newGame();
    s.players[0].pos = 3;
    drawTop(s, 'fortune', 9);
    ({ state: s } = rollTo(s, 0, 1, 3)); // 7 -> 4 City Levy
    expect(s.players[0].pos).toBe(4);
    expect(s.players[0].cash).toBe(1300);
  });
});

describe('movement', () => {
  test('passing Payday pays $200', () => {
    let s = newGame();
    own(s, 1, ...BUYABLE.filter((i) => i !== 3));
    s.players[0].pos = 38;
    s.props[3].owner = 0;
    ({ state: s } = rollTo(s, 0, 2, 3)); // 38+5 = 43 -> 3
    expect(s.players[0].pos).toBe(3);
    expect(s.players[0].cash).toBe(1700);
  });

  test('speed die number adds to the move', () => {
    let s = newGame(2, { speedDie: true });
    own(s, 0, ...BUYABLE);
    ({ state: s } = rollTo(s, 0, 1, 2, 3));
    expect(s.players[0].pos).toBe(6);
  });

  test('bus lets you choose one die or the total', () => {
    let s = newGame(2, { speedDie: true });
    own(s, 0, ...BUYABLE);
    ({ state: s } = rollTo(s, 0, 1, 5, 'bus'));
    expect(s.phase.k).toBe('bus');
    ({ state: s } = act(s, 0, { t: 'bus', choice: 1 }));
    expect(s.players[0].pos).toBe(5);
  });

  test('express advances to the next unowned property after landing', () => {
    let s = newGame(2, { speedDie: true });
    own(s, 0, 1, 3, 5, 6, 8, 9);
    ({ state: s } = rollTo(s, 0, 2, 4, 'express')); // to 6 (own), then express to 11
    expect(s.players[0].pos).toBe(11);
    expect(s.phase).toEqual({ k: 'buy', tile: 11 });
    ({ state: s } = act(s, 0, { t: 'buy' }));
    expect(s.props[11].owner).toBe(0);
    expect(s.phase.k).toBe('postroll');
  });

  test('doubles give another roll', () => {
    let s = newGame();
    own(s, 0, ...BUYABLE);
    ({ state: s } = rollTo(s, 0, 3, 3));
    expect(s.phase.k).toBe('preroll');
    expect(s.current).toBe(0);
  });
});

describe('buying and auctions', () => {
  test('buy an unowned property', () => {
    let s = newGame();
    ({ state: s } = rollTo(s, 0, 2, 4));
    expect(s.phase).toEqual({ k: 'buy', tile: 6 });
    const r = act(s, 0, { t: 'buy' });
    expect(r.state.props[6].owner).toBe(0);
    expect(r.state.players[0].cash).toBe(1400);
    expect(r.events.some((e) => e.t === 'buy')).toBe(true);
  });

  test('declining starts an auction; folds end it early', () => {
    let s = newGame(3);
    ({ state: s } = rollTo(s, 0, 2, 4));
    ({ state: s } = act(s, 0, { t: 'decline' }));
    expect(s.phase.k).toBe('auction');
    ({ state: s } = act(s, 1, { t: 'bid', amount: 40 }));
    expect(fails(s, 2, { t: 'bid', amount: 40 })).toMatch(/more than/);
    ({ state: s } = act(s, 2, { t: 'bid', amount: 60 }));
    ({ state: s } = act(s, 0, { t: 'fold' }));
    const r = act(s, 1, { t: 'fold' });
    expect(r.state.props[6].owner).toBe(2);
    expect(r.state.players[2].cash).toBe(1440);
    expect(r.state.phase.k).toBe('postroll');
    expect(r.events.some((e) => e.t === 'auction-end' && e.winner === 2)).toBe(true);
  });

  test('the auction closes on the timer; no bids leaves it with the bank', () => {
    let s = newGame();
    ({ state: s } = rollTo(s, 0, 2, 4));
    ({ state: s } = act(s, 0, { t: 'decline' }));
    const ph = s.phase as Extract<GameState['phase'], { k: 'auction' }>;
    expect(tick(s, ph.endsAt - 1)).toBeNull();
    const r = tick(s, ph.endsAt)!;
    expect(r.state.props[6].owner).toBeNull();
    expect(r.state.phase.k).toBe('postroll');
  });

  test('quick auctions last 10 seconds plus the decline animation', () => {
    let s = newGame(2, { quickAuction: true });
    ({ state: s } = rollTo(s, 0, 2, 4));
    ({ state: s } = act(s, 0, { t: 'decline' }, T0));
    const ph = s.phase as Extract<GameState['phase'], { k: 'auction' }>;
    expect(ph.endsAt - T0).toBeGreaterThanOrEqual(10_000);
    expect(ph.endsAt - T0).toBeLessThan(12_000);
  });

  test('cannot bid more than you have', () => {
    let s = newGame();
    ({ state: s } = rollTo(s, 0, 2, 4));
    ({ state: s } = act(s, 0, { t: 'decline' }));
    expect(fails(s, 1, { t: 'bid', amount: 5000 })).toMatch(/cash/);
  });
});

describe('debt and bankruptcy', () => {
  test('cannot pay -> debt phase; raise money then pay', () => {
    let s = newGame();
    own(s, 1, 37, 39);
    s.props[39].houses = 5;
    own(s, 0, 1, 3);
    s.players[0].cash = 100;
    s.players[0].pos = 35;
    ({ state: s } = rollTo(s, 0, 1, 3)); // 39: 2000 rent
    expect(s.phase.k).toBe('debt');
    expect(fails(s, 0, { t: 'end-turn' })).toBeTruthy();
    expect(fails(s, 0, { t: 'pay-debt' })).toMatch(/Raise/);
    ({ state: s } = act(s, 0, { t: 'mortgage', tile: 1 }));
    expect(s.players[0].cash).toBe(130);
  });

  test('bankrupt to a player: buildings sold, everything else transfers', () => {
    let s = newGame(3);
    own(s, 1, 37, 39);
    s.props[39].houses = 5;
    own(s, 0, 1, 3, 5);
    s.props[1].houses = 1;
    s.props[3].houses = 1;
    s.props[5].mortgaged = true;
    s.players[0].cash = 100;
    s.players[0].bailPasses = ['townhall'];
    s.players[0].pos = 35;
    ({ state: s } = rollTo(s, 0, 1, 3));
    const r = act(s, 0, { t: 'bankrupt' });
    s = r.state;
    expect(s.players[0].bankrupt).toBe(true);
    expect(s.props[1]).toEqual({ owner: 1, houses: 0, mortgaged: false });
    expect(s.props[5]).toEqual({ owner: 1, houses: 0, mortgaged: true });
    expect(s.players[1].cash).toBe(1500 + 100 + 50);
    expect(s.players[1].bailPasses).toEqual(['townhall']);
    expect(s.current).toBe(1);
    expect(s.phase.k).toBe('preroll');
  });

  test('bankrupt to the bank returns properties unowned', () => {
    let s = newGame(3);
    own(s, 0, 6, 8);
    s.props[6].mortgaged = true;
    s.players[0].cash = 50;
    s.players[0].pos = 1;
    ({ state: s } = rollTo(s, 0, 1, 2)); // 4: City Levy 200
    expect(s.phase.k).toBe('debt');
    ({ state: s } = act(s, 0, { t: 'bankrupt' }));
    expect(s.props[6]).toEqual({ owner: null, houses: 0, mortgaged: false });
    expect(s.props[8].owner).toBeNull();
    expect(s.players[0].cash).toBe(0);
  });

  test('last player standing wins', () => {
    let s = newGame(2);
    s.players[0].cash = 50;
    s.players[0].pos = 1;
    ({ state: s } = rollTo(s, 0, 1, 2));
    const r = act(s, 0, { t: 'bankrupt' });
    expect(r.state.phase).toEqual({ k: 'gameover', winner: 1, reason: 'last-standing' });
    expect(standings(r.state)).toEqual([1, 0]);
  });
});

describe('trades', () => {
  test('propose and accept moves cash and properties', () => {
    let s = newGame();
    own(s, 0, 1);
    own(s, 1, 3);
    ({ state: s } = act(s, 0, { t: 'trade-propose', to: 1, give: { cash: 100, props: [1], passes: 0 }, get: { cash: 0, props: [3], passes: 0 } }));
    expect(s.trade).not.toBeNull();
    expect(fails(s, 0, { t: 'trade-accept' })).toBeTruthy();
    ({ state: s } = act(s, 1, { t: 'trade-accept' }));
    expect(s.props[1].owner).toBe(1);
    expect(s.props[3].owner).toBe(0);
    expect(s.players[0].cash).toBe(1400);
    expect(s.players[1].cash).toBe(1600);
    expect(s.trade).toBeNull();
  });

  test('reject, counter and cancel', () => {
    let s = newGame();
    own(s, 1, 3);
    const offer = { to: 1, give: { cash: 50, props: [], passes: 0 }, get: { cash: 0, props: [3], passes: 0 } };
    ({ state: s } = act(s, 0, { t: 'trade-propose', ...offer }));
    ({ state: s } = act(s, 1, { t: 'trade-reject' }));
    expect(s.trade).toBeNull();
    ({ state: s } = act(s, 0, { t: 'trade-propose', ...offer }));
    ({ state: s } = act(s, 1, { t: 'trade-counter', give: { cash: 0, props: [3], passes: 0 }, get: { cash: 120, props: [], passes: 0 } }));
    expect(s.trade).toMatchObject({ from: 1, to: 0 });
    ({ state: s } = act(s, 0, { t: 'trade-accept' }));
    expect(s.props[3].owner).toBe(0);
    expect(s.players[0].cash).toBe(1380);
    ({ state: s } = act(s, 0, { t: 'trade-propose', ...{ to: 1, give: { cash: 10, props: [], passes: 0 }, get: { cash: 0, props: [], passes: 0 } } }));
    ({ state: s } = act(s, 0, { t: 'trade-cancel' }));
    expect(s.trade).toBeNull();
  });

  test('cannot trade a set with buildings or property you do not own', () => {
    const s = newGame();
    own(s, 0, 1, 3);
    s.props[1].houses = 1;
    expect(fails(s, 0, { t: 'trade-propose', to: 1, give: { cash: 0, props: [3], passes: 0 }, get: { cash: 10, props: [], passes: 0 } })).toMatch(/buildings/);
    expect(fails(s, 0, { t: 'trade-propose', to: 1, give: { cash: 0, props: [6], passes: 0 }, get: { cash: 10, props: [], passes: 0 } })).toMatch(/own/);
  });

  test('receiving a mortgaged property costs 10% interest', () => {
    let s = newGame();
    own(s, 1, 39);
    s.props[39].mortgaged = true;
    ({ state: s } = act(s, 0, { t: 'trade-propose', to: 1, give: { cash: 100, props: [], passes: 0 }, get: { cash: 0, props: [39], passes: 0 } }));
    ({ state: s } = act(s, 1, { t: 'trade-accept' }));
    expect(s.players[0].cash).toBe(1500 - 100 - 20);
    expect(s.props[39]).toMatchObject({ owner: 0, mortgaged: true });
  });

  test('unanswered trades expire', () => {
    let s = newGame();
    ({ state: s } = act(s, 0, { t: 'trade-propose', to: 1, give: { cash: 10, props: [], passes: 0 }, get: { cash: 0, props: [], passes: 0 } }));
    const r = tick(s, s.trade!.expiresAt)!;
    expect(r.state.trade).toBeNull();
  });

  test('bots accept good deals and reject bad ones', () => {
    let s = newGame();
    own(s, 1, 3);
    ({ state: s } = act(s, 0, { t: 'trade-propose', to: 1, give: { cash: 400, props: [], passes: 0 }, get: { cash: 0, props: [3], passes: 0 } }));
    expect(wouldAccept(s, 1, 'normal')).toBe(true);
    s = newGame();
    own(s, 1, 39);
    ({ state: s } = act(s, 0, { t: 'trade-propose', to: 1, give: { cash: 10, props: [], passes: 0 }, get: { cash: 0, props: [39], passes: 0 } }));
    expect(wouldAccept(s, 1, 'normal')).toBe(false);
  });
});

describe('fast-game rules', () => {
  test('each player is dealt two properties', () => {
    const { state, events } = createGame(
      [0, 1, 2, 3].map((i) => ({ name: `P${i}`, token: i, bot: null })),
      { ...DEFAULT_SETTINGS }, 7, T0,
    );
    for (const p of state.players) {
      expect(BUYABLE.filter((i) => state.props[i].owner === p.id)).toHaveLength(2);
    }
    expect(events.filter((e) => e.t === 'deal')).toHaveLength(4);
  });

  test('time limit: highest net worth wins', () => {
    const s = newGame(3, { timeLimitMin: 25 });
    s.endsAt = T0 + 25 * 60_000;
    own(s, 2, 39);
    expect(tick(s, T0 + 60_000)).toBeNull();
    const r = tick(s, T0 + 25 * 60_000)!;
    expect(r.state.phase).toEqual({ k: 'gameover', winner: 2, reason: 'time-limit' });
    expect(netWorth(r.state, 2)).toBe(1900);
  });

  test('turn timer sets a deadline that includes the animation time', () => {
    let s = newGame(2, { turnTimerSec: 30 });
    own(s, 0, ...BUYABLE);
    const r = rollTo(s, 0, 2, 3);
    s = r.state;
    expect(s.deadline!).toBeGreaterThan(T0 + 30_000);
  });
});

describe('determinism and full games', () => {
  test('same seed and intents give the same game', () => {
    const run = () => {
      const { state } = createGame(
        [0, 1, 2].map((i) => ({ name: `B${i}`, token: i, bot: 'normal' as const })),
        { ...DEFAULT_SETTINGS, timeLimitMin: 0 }, 1234, T0,
      );
      return playOut(state).state;
    };
    expect(JSON.stringify(run())).toBe(JSON.stringify(run()));
  });

  for (const n of [2, 4, 6]) {
    test(`${n} bots play a full game to the end`, () => {
      for (const seed of [1, 2, 3]) {
        const { state } = createGame(
          Array.from({ length: n }, (_, i) => ({ name: `B${i}`, token: i, bot: (i % 2 ? 'easy' : 'normal') as 'easy' | 'normal' })),
          { ...DEFAULT_SETTINGS, timeLimitMin: 0 }, seed, T0,
        );
        const start = totalCash(state);
        const { state: end } = playOut(state, 60000);
        expect(end.phase.k).toBe('gameover');
        for (const p of end.players) expect(p.cash).toBeGreaterThanOrEqual(0);
        expect(start).toBeGreaterThan(0);
        expect(end.housesLeft).toBeGreaterThanOrEqual(0);
        expect(end.hotelsLeft).toBeGreaterThanOrEqual(0);
      }
    });
  }

  test('auto-play for humans never gets stuck', () => {
    const { state } = createGame(
      [0, 1, 2].map((i) => ({ name: `H${i}`, token: i, bot: null })),
      { ...DEFAULT_SETTINGS, timeLimitMin: 0 }, 99, T0,
    );
    let s = state;
    let now = T0;
    for (let k = 0; k < 3000 && s.phase.k !== 'gameover'; k++) {
      now += 1000;
      const t = tick(s, now);
      if (t) { s = t.state; continue; }
      const seat = s.trade ? s.trade.to : s.phase.k === 'auction' ? s.players.find((p) => !p.bankrupt && decide(s, p.id, 'auto'))?.id : s.current;
      if (seat == null) continue;
      const it = decide(s, seat, 'auto');
      if (!it) continue;
      const r = applyIntent(s, seat, it, now);
      expect(r.ok, JSON.stringify(it)).toBe(true);
      if (r.ok) s = r.state;
    }
  });

  test('rejects actions out of turn', () => {
    const s = newGame();
    expect(fails(s, 1, { t: 'roll' })).toBeTruthy();
    expect(fails(s, 0, { t: 'end-turn' })).toBeTruthy();
    expect(fails(s, 0, { t: 'buy' })).toBeTruthy();
    forceDice(s, 1, 2);
  });

  test('tile data is complete', () => {
    expect(TILES).toHaveLength(40);
    expect(BUYABLE).toHaveLength(28);
    TILES.forEach((t, i) => expect(t.i).toBe(i));
  });
});
