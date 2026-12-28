import { describe, expect, test } from 'vitest';
import { room, run } from './helpers.ts';
import { CHESS, DRAUGHTS, atLeast, bidUp, chessMoves, chessOver, chessPlay, chessThink, draughtMoves, draughtOver, draughtPlay, draughtThink, handName, rankHand } from '../sim/mind/games.ts';
import type { Chess } from '../sim/mind/games.ts';
import { act } from '../sim/actions.ts';
import { sheetOf } from '../sim/sheet.ts';
import { TICK_RATE } from '../sim/move.ts';

const fen = (s: string): Chess => { const [b, t, c, e, h] = s.split(' '); return { b: b.replace(/\//g, '').replace(/\d/g, (d) => '.'.repeat(+d)), t: t as 'w', c: c.replace('-', ''), e: e === '-' ? -1 : 'abcdefgh'.indexOf(e[0]) + (8 - +e[1]) * 8, h: +(h ?? 0) }; };
/** Every line of play to a depth, counting under-promotions as the one queen this board knows. */
const count = (s: Chess, d: number): number => (d ? chessMoves(s).reduce((n, [f, t]) => n + count(chessPlay(s, f, t), d - 1), 0) : 1);
const c = (s: string) => s.split(' ').map((q) => '23456789TJQKA'.indexOf(q[0]) * 4 + 'shdc'.indexOf(q[1]));

describe('the rules of the games', () => {
  test('chess has as many lines of play as it should', () => { expect([1, 2, 3].map((d) => count(CHESS, d))).toEqual([20, 400, 8902]); expect([1, 2].map((d) => count(fen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0'), d))).toEqual([48, 2039]); expect([1, 2, 3].map((d) => count(fen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0'), d))).toEqual([14, 191, 2812]); });
  test('mate, stalemate and too few pieces are told apart', () => { expect(chessOver(fen('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1'))).toBe('mate'); expect(chessOver(fen('7k/5Q2/6K1/8/8/8/8/8 b - - 0'))).toBe('draw'); expect(chessOver(fen('7k/8/6K1/8/8/8/8/8 b - - 0'))).toBe('draw'); expect(chessOver(CHESS)).toBe(''); });
  test('somebody good takes a free queen and sees a mate in one', () => { const think = (s: Chess) => { const g = chessThink(s, 1, () => 0.5); for (;;) { const r = g.next(); if (r.done) return r.value; } }; expect(think(fen('4k3/8/8/3q4/4P3/8/8/4K3 w - - 0'))).toEqual([36, 27]); const m = think(fen('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0'))!; expect(chessOver(chessPlay(fen('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0'), ...m))).toBe('mate'); });
  test('draughts makes you take, and lets you go on taking', () => { expect(draughtMoves(DRAUGHTS)).toHaveLength(7); const b = [...'.'.repeat(64)]; b[42] = 'o'; b[33] = 'x'; b[17] = 'x'; b[46] = 'o'; let s = { b: b.join(''), t: 'w' as const, j: -1, h: 0 } as any; expect(draughtMoves(s)).toEqual([[42, 24]]); s = draughtPlay(s, 42, 24); expect(s.t).toBe('w'); expect(draughtMoves(s)).toEqual([[24, 10]]); s = draughtPlay(s, 24, 10); expect(s.t).toBe('b'); expect(draughtOver(s)).toBe('mate'); });
  test('two players who think finish a game of draughts', () => { let s = DRAUGHTS, n = 7, i = 0; const luck = () => (n = (n * 16807) % 2147483647) / 2147483647; while (!draughtOver(s) && i++ < 400) s = draughtPlay(s, ...draughtThink(s, 0.7, luck)!); expect(draughtOver(s)).not.toBe(''); });
  test('hands of cards are worth what they are worth', () => {
    const l = ['As Kh 9d 7c 4s 3h 2d', 'As Ah 9d 7c 4s 3h 2d', 'As Ah 9d 9c 4s 3h 2d', 'As Ah Ad 9c 4s 3h 2d', 'As 2h 3d 4c 5s 9h Kd', '6s 2h 3d 4c 5s 9h Kd', 'As Ks 9s 4s 2s 3h 2d', 'As Ah Ad 4c 4s 3h 2d', 'As Ah Ad Ac 4s 3h 2d', 'As 2s 3s 4s 5s 9h Kd'], v = l.map((x) => rankHand(c(x))); expect([...v].sort((a, b) => a - b)).toEqual(v); expect(v.map(handName)).toEqual(['a high card', 'a pair', 'two pair', 'three of a kind', 'a straight', 'a straight', 'a flush', 'a full house', 'four of a kind', 'a straight flush']);
    expect(rankHand(c('As Ah Kd 7c 4s 3h 2d'))).toBe(rankHand(c('Ad Ac Ks 7h 4d 2h 3c'))); });
  test('dice bids only go up', () => { expect(atLeast(0, 5)).toBe(1); expect(atLeast(1, 1)).toBeCloseTo(1 / 6); expect(atLeast(2, 1)).toBe(0); expect(bidUp([2, 3], 2, 4)).toBe(true); expect(bidUp([2, 3], 2, 3)).toBe(false); expect(bidUp([2, 3], 3, 1)).toBe(true); expect(bidUp(null, 1, 7)).toBe(false); });
});

const setup = (p: string, n: number) => { const r: any = room({ seed: 3, solo: true } as any), w = (Object.defineProperty(r, 'connected', { get: () => 1 }), r.w), l = w.crew().slice(0, n), t = w.create(p, 0, 0), a = w.map.areas.findIndex((q: any) => q.id === 'hallN') + 1, k = [...w.map.area.keys()].find((k: number) => [0, 1, 2, -1].every((o) => w.map.area[k + o] === a && w.map.area[k + w.w + o] === a && !w.blocked((k + o) % w.w, Math.floor(k / w.w))))!; for (const m of r.crewMinds) m.mind.tick = () => {}; const x = (k % w.w) + 0.5, y = Math.floor(k / w.w) + 0.5; w.moveTo(t, x, y); l.forEach((e: any, i: number) => { w.moveTo(e, x + (i % 2 ? 0.7 : -0.7), y + (i > 1 ? 0.6 : 0)); for (const h of e.body.hands) if (h) w.remove(w.get(h)); }); return { r, w, l, t, go: (e: any, what: string, v = 0, s = '') => { act(w, e, { t: 'tap', id: t.id } as any); return act(w, e, { t: 'set', id: t.id, do: what, v, s } as any); }, wait: (s: number) => { for (let i = 0; i < s * TICK_RATE; i++) { for (const e of l) e.body.life.state ||= 0; run(r, 1); } }, see: (e: any) => sheetOf(w, e, t) as any }; };

describe('sitting down to a game', () => {
  test('two people play chess to a mate, and only in turn', () => {
    const { l: [a, b], go, wait, see, t } = setup('ChessBoard', 2); expect(go(a, 'sit')).toBe(true); expect(go(b, 'sit')).toBe(true); wait(5); expect(see(a).on).toBe(true); expect(go(b, 'move', 0, '12-28')).toBe(false); for (const [e, m] of [[a, '53-45'], [b, '12-28'], [a, '54-38'], [b, '3-39']] as const) expect(go(e, 'move', 0, m), m).toBe(true);
    expect(t.game.on).toBe(false); expect(see(a).msg).toMatch(/Checkmate/); });
  test('cards in the hand are only ever sent to whoever holds them', () => {
    const { l: [a, b, z], go, wait, see, t } = setup('PlayingCards', 3); go(a, 'sit'); go(b, 'sit'); wait(11); expect(t.game.on).toBe(true); expect(see(a).seats[0][5].every(Boolean)).toBe(true); expect(see(a).seats[1][5]).toEqual(['', '']); act; go(z, 'nothing'); expect(see(z).seats.map((s: any) => s[5].join(''))).toEqual(['', '']); expect(JSON.stringify(see(z))).not.toMatch(/deck/); expect(see(z).mine).toEqual([]); });
  test('no hand of poker makes or loses money, however it is played', () => {
    const { w, l, go, wait, t } = setup('PlayingCards', 4); l.forEach((e: any, i: number) => { const c = w.create('SpaceCash', e.x, e.y); c.count = 60 + i * 130; w.put(c, e, 'hand0'); });
    const purse = () => [...w.ents.values()].filter((e: any) => e.def.stack?.type === 'Credit').reduce((n: number, e: any) => n + (e.count ?? 1), 0) + (t.game?.seats ?? []).reduce((n: number, s: any) => n + s.chips + s.put, 0), all = purse(); for (const e of l) expect(go(e, 'sit')).toBe(true); expect(purse()).toBe(all); wait(11); let hands = 0;
    for (let i = 0; i < 900 && hands < 14; i++) { const g = t.game; if (!g) break; expect(purse()).toBe(all); if (!g.on) { hands++; if (g.seats.length < 2) break; wait(12); continue; } const e = w.get(g.seats[g.turn].id); go(e, ['call', 'raise', 'call', 'call', 'fold', 'raise'][w.rng.int(6)]) || go(e, 'call'); }
    expect(hands).toBeGreaterThan(3); for (const e of l) go(e, 'leave'); expect(purse()).toBe(all); });
  test("liar's dice runs down to one", () => { const { w, l, go, wait, t } = setup('DiceBag', 3); for (const e of l) go(e, 'sit'); wait(11); expect(t.game.on).toBe(true); for (let i = 0; i < 400 && t.game.on; i++) { const g = t.game, e = w.get(g.seats[g.turn].id); if (!g.by) { wait(1); continue; } if (g.bid && g.bid[0] >= Math.min(3, g.seats.reduce((n: number, q: any) => n + q.dice.length, 0))) go(e, 'liar'); else go(e, 'bid', (g.bid?.[0] ?? 0) + 1, '3'); } expect(t.game.on).toBe(false); expect(t.game.msg).toMatch(/last with any dice/); });
  test('somebody who walks off gives up their seat', () => { const { w, l: [a, b], go, wait, t } = setup('CheckerBoard', 2); go(a, 'sit'); go(b, 'sit'); wait(4); w.moveTo(b, b.x + 9, b.y); wait(10); expect(t.game.on).toBe(false); expect(t.game.seats).toHaveLength(1); expect(t.game.msg).toMatch(/gives up/); });
});
