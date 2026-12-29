// Games people sit down to. A board, a pack of cards or a bag of dice lying anywhere in reach is a game anybody
// may join; the state lives on the thing itself. What is in somebody's hand is only ever sent to them.
import { SLOTS } from './world.ts';
import { BACK, CHESS, DRAUGHTS, backMoves, backOver, backPlay, backRoll, bidUp, cardName, chessMoves, chessOver, chessPlay, draughtMoves, draughtOver, draughtPlay, handName, inCheck, rankHand, square } from './mind/games.ts';
import type { Back, Chess, Draughts } from './mind/games.ts';
import { TICK_RATE } from './move.ts';
import type { Rng } from './rng.ts';
import data from '../content/ours/gather.json' with { type: 'json' };
import { HANDS } from './world.ts';
import type { Ent, World } from './world.ts';

export const GAMES: Record<string, { g: Kind; name: string; most: number }> = { ChessBoard: { g: 'chess', name: 'chess', most: 2 }, CheckerBoard: { g: 'draughts', name: 'draughts', most: 2 }, BackgammonBoard: { g: 'back', name: 'backgammon', most: 2 }, PlayingCards: { g: 'poker', name: 'poker', most: 6 }, DiceBag: { g: 'dice', name: "liar's dice", most: 6 } };
type Kind = 'chess' | 'draughts' | 'back' | 'poker' | 'dice';
interface Seat { id: number; name: string; gone: number; chips: number; loan: number; cards: number[]; in: boolean; bet: number; put: number; acted: boolean; dice: number[]; last: string }
export interface Table { g: Kind; seats: Seat[]; on: boolean; msg: string; at: number; turn: number; by: number; pos: Chess | Draughts | Back | null; from: number; to: number; deck: number[]; table: number[]; button: number; raises: number; bid: [number, number] | null; bidder: number; show: number[]; /** Hands played since it was set down. */ played: number }
const STAKE = 100, SMALL = 5, BIG = 10, THINK = 45, QUICK = 30;
export const tableOf = (e: Ent): Table | null => (GAMES[e.p] ? (e.game ??= { g: GAMES[e.p].g, seats: [], on: false, msg: '', at: 0, turn: 0, by: 0, pos: null, from: -1, to: -1, deck: [], table: [], button: 0, raises: 0, bid: null, bidder: -1, show: [], played: 0 }) : null);
const first = (s: string) => s.split(' ')[0];
const touch = (w: World, e: Ent) => { const t = e.game; e.on = !!t?.seats.length && t.seats.length < GAMES[e.p].most && (!t.on || t.g === 'poker'); /* an empty chair at it, for anybody to see */ w.touch(e); w.tables.add(e.id); };

export function tablePanel(w: World, e: Ent, a?: Ent): object | null {
  const t = tableOf(e); if (!t) return null; const you = a ? t.seats.findIndex((s) => s.id === a.id) : -1, left = t.on && t.by ? Math.max(0, Math.ceil(t.by - w.seconds)) : 0, base = { kind: 'game', g: t.g, title: GAMES[e.p].name, you, on: t.on, msg: t.msg, turn: t.on ? t.turn : -1, left, room: t.seats.length < GAMES[e.p].most, held: !!e.holder };
  if (t.g === 'chess' || t.g === 'draughts') { const go = t.on && t.pos && you === t.turn ? (t.g === 'chess' ? chessMoves(t.pos as Chess) : draughtMoves(t.pos as Draughts)) : []; return { ...base, seats: t.seats.map((s) => [s.name]), b: (t.pos as Chess | null)?.b ?? (t.g === 'chess' ? CHESS : DRAUGHTS).b, last: [t.from, t.to], go, check: t.on && t.g === 'chess' && inCheck(t.pos as Chess), pos: you >= 0 ? t.pos : null }; }
  if (t.g === 'back') { const p = (t.pos ?? BACK) as Back; return { ...base, seats: t.seats.map((s) => [s.name]), p: p.p, bar: p.bar, off: p.off, dice: t.on ? p.d : [], last: [t.from, t.to], go: t.on && you === t.turn ? backMoves(p) : [], pos: you >= 0 ? t.pos : null }; }
  if (t.g === 'poker') { const top = Math.max(0, ...t.seats.map((s) => s.bet)), me = t.seats[you]; return { ...base, seats: t.seats.map((s, i) => [s.name, s.chips, s.bet, s.in ? 1 : 0, s.last, i === you || t.show.includes(i) ? s.cards.map(cardName) : s.in && s.cards.length ? ['', ''] : []]), table: t.table.map(cardName), pot: t.seats.reduce((n, s) => n + s.put, 0), owe: me ? Math.min(me.chips, top - me.bet) : 0, raise: me && t.raises < 4 && me.chips > top - me.bet ? step(t) : 0, mine: me?.cards ?? [], board: t.table, button: t.button }; }
  return { ...base, seats: t.seats.map((s, i) => [s.name, s.dice.length, s.last, i === you || (!t.on && t.show.includes(i)) || t.show.includes(i) ? s.dice : []]), bid: t.bid, bidder: t.bidder, total: t.seats.reduce((n, s) => n + s.dice.length, 0) };
}
/** What there is to play with, put out on tables before anybody arrives, and a dartboard on a wall. */
export function props(w: World, g: Rng) {
  const room = (x: number, y: number) => { const a = w.map.area[w.at(Math.floor(x), Math.floor(y))]; return a ? w.map.areas[a - 1].id : ''; }, tables = [...w.ents.values()].filter((e) => /^Table(?!Frame)/.test(e.p)), used = new Set<number>(), by = (x: number, y: number, r: number) => [...w.near(x, y, r)].filter((q) => Math.hypot(q.x - x, q.y - y) < r);
  for (const [p, rooms] of data.props as [string, string[]][]) { const l = rooms.map((r) => tables.filter((t) => room(t.x, t.y) === r && !used.has(t.id) && !by(t.x, t.y, 0.6).some((q) => q.def.item))).find((q) => q.length); if (!l) continue; const sat = l.filter((t) => by(t.x, t.y, 1.2).some((q) => q.def.seat)), t = g.pick(sat.length ? sat : l); used.add(t.id); w.create(p, t.x, t.y); }
  const [b, at] = data.board as unknown as [string, string[]]; for (const r of at) { const l: number[] = []; for (let k = w.w; k < w.map.area.length; k++) { const x = k % w.w, y = Math.floor(k / w.w); if (room(x, y) === r && !w.wallId(k) && w.floor[k] && w.wallId(k - w.w) && !w.blocked(x, y) && !w.blocked(x, y + 1) && !w.blocked(x, y + 2) && !by(x + 0.5, y - 0.5, 0.6).some((q) => !q.body)) l.push(k); } if (!l.length) continue; const k = g.pick(l) - w.w; w.create(b, (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5).still = true; break; }
}
const step = (t: Table) => (t.table.length > 3 ? BIG * 2 : BIG);

/** Money about their person, wherever it is. */
function* cash(w: World, a: Ent): Generator<Ent> { const b = a.body!, dig = function* (i: number, d: number): Generator<Ent> { const e = w.get(i); if (!e) return; if (e.def.stack?.type === 'Credit') yield e; if (d < 3) for (const q of e.items ?? []) yield* dig(q, d + 1); }; for (const i of [...b.hands, ...SLOTS.map((s) => b.slots[s] ?? 0)]) if (i) yield* dig(i, 0); }
function spend(w: World, a: Ent, most: number): number { let got = 0; for (const e of [...cash(w, a)]) { const n = Math.min(most - got, e.count ?? 1); got += n; e.count = (e.count ?? 1) - n; if (e.count <= 0) w.remove(e); else w.touch(e); if (got >= most) break; } if (got) { a.body!.invVer++; a.body!.lookVer++; } return got; }
export function payOut(w: World, a: Ent | undefined, n: number, x: number, y: number) { if (n <= 0) return; const c = w.create('SpaceCash', x, y); c.count = n; const i = a?.body && !a.body.life.state ? a.body.hands.findIndex((h) => !h) : -1; if (i >= 0) { w.put(c, a!, HANDS[i]); a!.body!.invVer++; } else w.toFloor(c, x, y + 0.6); }

/** A button on the board. */
export function tableRun(w: World, a: Ent, e: Ent, what: string, v: number, s: string): boolean | null {
  const t = tableOf(e); if (!t) return null; const no = (m: string) => { w.tell(a.id, m); return false; }, you = t.seats.findIndex((q) => q.id === a.id), ok = () => { touch(w, e); return true; };
  if (a.body!.beast || a.body!.life.state) return false; if (e.holder && what !== 'pack') return no('Put it down on something first.');
  if (what === 'sit') {
    if (you >= 0) return false; if (t.seats.length >= GAMES[e.p].most) return no('There is no room.'); if (t.g !== 'poker' && t.on) return no('They have already started.'); let chips = 0, loan = 0;
    if (t.g === 'poker') { chips = spend(w, a, 500); if (!chips) { if (e.lent?.includes(a.body!.name)) return no('The bank has lent you all it is going to. Bring money.'); (e.lent ??= []).push(a.body!.name); chips = loan = STAKE; } }
    t.seats.push({ id: a.id, name: a.body!.name, gone: 0, chips, loan, cards: [], in: false, bet: 0, put: 0, acted: false, dice: [], last: '' }); t.msg = `${first(a.body!.name)} sits in.`; if (loan) w.tell(a.id, `You have no money on you, so the bank lends you ${STAKE} in chips. You keep whatever you make over that.`); if (!t.on) t.at = w.seconds + (GAMES[e.p].most === 2 ? 2 : 9); w.sound('drop', e.x, e.y, 0.4, 6); w.log(a.id, `sat down to ${GAMES[e.p].name}`); return ok();
  }
  if (what === 'pack') { if (t.seats.length) return no('Somebody is playing.'); if (e.holder) return false; const i = !a.body!.hands[a.body!.active] ? a.body!.active : a.body!.hands.findIndex((h) => !h); if (i < 0) return no('Your hands are full.'); delete e.game; w.tables.delete(e.id); w.put(e, a, HANDS[i]); a.body!.ui = 0; a.body!.invVer++; a.body!.lookVer++; w.sound('pickup', a.x, a.y, 0.5, 6); return true; }
  if (you < 0) return false; if (what === 'leave') { leave(w, e, t, you); return ok(); }
  if (!t.on || t.turn !== you) return false;
  if (what === 'move' && t.g === 'back') { const m = /^(\d+)-(\d+)$/.exec(s), p = t.pos as Back | null; if (!m || !p || !backMoves(p).some((q) => q[0] === +m[1] && q[1] === +m[2])) return false; const q = backPlay(p, +m[1], +m[2]), hit = q.bar[0] + q.bar[1] > p.bar[0] + p.bar[1], n = first(a.body!.name); t.pos = q; t.from = +m[1]; t.to = +m[2]; w.sound(hit ? 'pickup' : 'drop', e.x, e.y, 0.5, 6); if (backOver(q)) end(w, e, t, `${n} is all home. ${n} wins.`, you); else if (!backMoves(q).length) cast(w, e, t); else { t.by = w.seconds + THINK; t.msg = hit ? `${n} takes one off.` : `${n} has more to play.`; } return ok(); }
  if (what === 'move') { const m = /^(\d+)-(\d+)$/.exec(s); if (!m || !t.pos) return false; const f = +m[1], to = +m[2]; if (!(t.g === 'chess' ? chessMoves(t.pos as Chess) : t.g === 'draughts' ? draughtMoves(t.pos as Draughts) : []).some((q) => q[0] === f && q[1] === to)) return false; const pos = t.pos as Chess | Draughts, had = pos.b; t.pos = t.g === 'chess' ? chessPlay(t.pos as Chess, f, to) : draughtPlay(t.pos as Draughts, f, to); t.from = f; t.to = to; w.sound(had.replace(/\./g, '').length > (t.pos as Chess).b.replace(/\./g, '').length ? 'pickup' : 'drop', e.x, e.y, 0.5, 6); settle(w, e, t, you); return ok(); }
  if (t.g === 'poker') { const p = t.seats[you], top = Math.max(...t.seats.map((q) => q.bet)), owe = Math.min(p.chips, top - p.bet), pay = (n: number) => { p.chips -= n; p.bet += n; p.put += n; }; if (what === 'fold') { p.in = false; p.last = 'folds'; } else if (what === 'call') { pay(owe); p.last = !owe ? 'checks' : p.chips ? 'calls' : 'is all in'; } else if (what === 'raise') { if (t.raises >= 4 || p.chips <= owe) return false; pay(Math.min(p.chips, owe + step(t))); t.raises++; for (const q of t.seats) q.acted = false; p.last = p.chips ? `raises to ${p.bet}` : 'is all in'; } else return false; p.acted = true; t.msg = `${first(p.name)} ${p.last}.`; w.sound('drop', e.x, e.y, 0.35, 5); nextBet(w, e, t); return ok(); }
  if (t.g === 'dice') { if (what === 'bid') { const total = t.seats.reduce((n, q) => n + q.dice.length, 0), f = Number(s); if (!bidUp(t.bid, v, f) || v > total) return false; t.bid = [v, f]; t.bidder = you; t.seats[you].last = `${v} × ${f}`; t.msg = `${first(a.body!.name)} says ${v} ${v === 1 ? 'die shows' : 'dice show'} ${f}.`; onward(w, t); w.sound('drop', e.x, e.y, 0.35, 5); return ok(); } if (what === 'liar' && t.bid) { call(w, e, t, you); return ok(); } }
  return false;
}
const others = (t: Table, i: number) => t.seats.filter((_, k) => k !== i);
function won(w: World, e: Ent, t: Table, i: number) { const s = t.seats[i], l = others(t, i).map((q) => q.name), name = GAMES[e.p].name; w.log(s.id, `won a game of ${name}`); for (const q of others(t, i)) w.log(q.id, `lost a game of ${name}`); w.round?.count('games', s.id); w.round?.moment(`${s.name} beat ${l.length === 1 ? l[0] : `${l.length} others`} at ${name}.`); w.happenings.push({ k: 'game', g: t.g, x: e.x, y: e.y, who: s.name, whom: l }); }
function end(w: World, e: Ent, t: Table, msg: string, win = -1) { t.on = false; t.by = 0; t.msg = msg; t.played++; t.at = w.seconds + 14; if (win >= 0) won(w, e, t, win); touch(w, e); }
function settle(w: World, e: Ent, t: Table, by: number) { const p = t.pos!, o = t.g === 'chess' ? chessOver(p as Chess) : draughtOver(p as Draughts), n = first(t.seats[by].name); t.turn = p.t === 'w' ? 0 : 1; t.by = w.seconds + THINK; if (o === 'mate') return end(w, e, t, t.g === 'chess' ? `Checkmate. ${n} wins.` : `${n} wins.`, by); if (o) return end(w, e, t, 'A draw.'); t.msg = t.g === 'chess' ? `${n}: ${square(t.from)} to ${square(t.to)}.${inCheck(p as Chess) ? ' Check.' : ''}` : t.turn === by ? `${n} takes one, and is not finished.` : `${n} has moved.`; }

/** The other one's roll, and again for as long as nobody can move with what comes up. */
function cast(w: World, e: Ent, t: Table) { let stuck = ''; for (let i = 0; i < 40; i++) { const a = 1 + w.rng.int(6), b = 1 + w.rng.int(6), p = backRoll(t.pos as Back, a, b), n = first(t.seats[p.t === 'w' ? 0 : 1].name); t.pos = p; t.turn = p.t === 'w' ? 0 : 1; if (backMoves(p).length) { t.by = w.seconds + THINK; t.msg = `${stuck}${n} rolls ${a} and ${b}.`; return; } stuck = `${n} rolls ${a} and ${b} and cannot move. `; } end(w, e, t, 'Neither of them can move. A draw.'); }

function leave(w: World, e: Ent, t: Table, i: number) {
  const s = t.seats[i], a = w.get(s.id), n = first(s.name); if (t.g === 'poker') { payOut(w, a, s.chips - s.loan, e.x, e.y); if (s.loan && s.chips >= s.loan && e.lent) e.lent.splice(e.lent.indexOf(s.name), 1); if (t.on && s.put) t.deck.push(-s.put); }
  if (t.on && GAMES[e.p].most === 2) { end(w, e, t, `${n} gives up the game.`, 1 - i); t.seats.splice(i, 1); return; } const was = t.turn === i; t.seats.splice(i, 1); if (t.button >= i && t.button > 0) t.button--; if (t.bidder === i) t.bidder = -1; else if (t.bidder > i) t.bidder--; t.show = []; if (t.turn > i) t.turn--; t.turn = t.seats.length ? t.turn % t.seats.length : 0; t.msg = `${n} gets up.`; if (!t.on) return;
  if (t.g === 'dice') { if (t.seats.length < 2) return end(w, e, t, t.seats[0] ? `${first(t.seats[0].name)} has the table.` : '', -1); if (t.bidder < 0) t.bid = null; if (was) t.by = w.seconds + QUICK; return; }
  if (t.seats.filter((q) => q.in).length < 2) return showdown(w, e, t); if (was) { t.turn = (t.turn + t.seats.length - 1) % t.seats.length; nextBet(w, e, t); }
}

// ---- poker ---------------------------------------------------------------------------------------
function deal(w: World, e: Ent, t: Table) {
  t.show = []; t.table = []; t.raises = 0; t.deck = w.rng.shuffle([...Array(52).keys()]); for (const s of t.seats) { s.cards = []; s.bet = s.put = 0; s.acted = false; s.last = ''; s.in = s.chips > 0; if (s.in) s.cards = [t.deck.pop()!, t.deck.pop()!]; }
  t.on = true; t.button = after(t, t.button); const two = t.seats.filter((s) => s.in).length === 2, sb = two ? t.button : after(t, t.button), bb = after(t, sb), post = (i: number, n: number) => { const s = t.seats[i], q = Math.min(n, s.chips); s.chips -= q; s.bet = s.put = q; s.last = `puts in ${q}`; }; post(sb, SMALL); post(bb, BIG); t.turn = after(t, bb); t.by = w.seconds + QUICK; t.msg = 'Two cards each.'; if (!t.seats[t.turn].chips) nextBet(w, e, t); w.sound('page', e.x, e.y, 0.5, 6); touch(w, e);
}
const after = (t: Table, i: number, ok = (s: Seat) => s.in) => { for (let k = 1; k <= t.seats.length; k++) { const j = (i + k) % t.seats.length; if (ok(t.seats[j])) return j; } return i; };
function nextBet(w: World, e: Ent, t: Table) {
  const live = t.seats.filter((s) => s.in); if (live.length < 2) return showdown(w, e, t); const top = Math.max(...t.seats.map((s) => s.bet)), due = (s: Seat) => s.in && s.chips > 0 && (!s.acted || s.bet < top); t.by = w.seconds + QUICK;
  if (live.some(due) && !(live.filter((s) => s.chips > 0).length === 1 && live.every((s) => s.bet === top || !s.chips))) { t.turn = after(t, t.turn, due); return; }
  for (const s of t.seats) { s.bet = 0; s.acted = false; } t.raises = 0; if (t.table.length >= 5) return showdown(w, e, t); const n = t.table.length ? 1 : 3; const cards = t.deck.filter((c) => c >= 0); for (let i = 0; i < n; i++) { const c = cards.pop()!; t.deck.splice(t.deck.indexOf(c), 1); t.table.push(c); } w.sound('page', e.x, e.y, 0.5, 6); t.msg = ['', '', '', 'Three on the table.', 'The fourth card.', 'The last card.'][t.table.length];
  if (live.filter((s) => s.chips > 0).length < 2) return nextBet(w, e, t); t.turn = after(t, t.button, (s) => s.in && s.chips > 0);
}
/** Everybody still in shows. Somebody who ran out of chips can only win as much from each of the others as they put in. */
function showdown(w: World, e: Ent, t: Table) {
  const live = t.seats.map((_, i) => i).filter((i) => t.seats[i].in); let dead = 0; for (const c of t.deck) if (c < 0) dead -= c; const score = live.length > 1 ? live.map((i) => rankHand([...t.seats[i].cards, ...t.table])) : [1], got = t.seats.map(() => 0); if (!live.length) return end(w, e, t, 'Everybody has gone.');
  const levels = [...new Set(live.map((i) => t.seats[i].put))].sort((a, b) => a - b); let low = 0; for (const l of levels) { let pot = low === 0 ? dead : 0; for (const s of t.seats) pot += Math.max(0, Math.min(s.put, l) - low); if (l === levels.at(-1)) for (const s of t.seats) pot += Math.max(0, s.put - l); const can = live.filter((i) => t.seats[i].put >= l), best = Math.max(...can.map((i) => score[live.indexOf(i)])), win = can.filter((i) => score[live.indexOf(i)] === best); win.forEach((i, k) => { got[i] += Math.floor(pot / win.length) + (k < pot % win.length ? 1 : 0); }); low = l; }
  t.seats.forEach((s, i) => { s.chips += got[i]; s.put = s.bet = 0; }); const top = got.indexOf(Math.max(...got)), s = t.seats[top]; t.show = live.length > 1 ? live : []; end(w, e, t, `${first(s.name)} takes ${got[top]}${live.length > 1 ? ` with ${handName(score[live.indexOf(top)])}` : ''}.`); w.happenings.push({ k: 'game', g: 'poker', x: e.x, y: e.y, who: s.name, whom: others(t, top).map((q) => q.name) }); w.round?.count('games', s.id); w.log(s.id, `won ${got[top]} at poker`); if (got[top] >= 200) w.round?.moment(`${s.name} won ${got[top]} spesos at cards.`); t.at = w.seconds + 11;
}

// ---- liar's dice ----------------------------------------------------------------------------------
const roll = (w: World, t: Table) => { for (const s of t.seats) { s.dice = s.dice.map(() => 1 + w.rng.int(6)).sort(); s.last = ''; } t.bid = null; t.bidder = -1; t.show = []; };
const onward = (w: World, t: Table) => { t.turn = after(t, t.turn, (s) => s.dice.length > 0); t.by = w.seconds + QUICK; };
function call(w: World, e: Ent, t: Table, you: number) {
  const [n, f] = t.bid!, there = t.seats.reduce((c, s) => c + s.dice.filter((d) => d === f).length, 0), lie = there < n, loser = lie && t.bidder >= 0 ? t.bidder : you; t.show = t.seats.map((_, i) => i); t.msg = `${first(t.seats[you].name)} calls it a lie. There ${there === 1 ? 'is' : 'are'} ${there}. ${first(t.seats[loser].name)} loses a die.`; w.sound('drop', e.x, e.y, 0.7, 8); t.turn = loser; t.bid = null; t.by = 0; t.at = w.seconds + 7;
}

/** Once a second: games start, people who have wandered off lose their turn, and then their seat. */
export function tableTick(w: World) {
  if (w.tick % TICK_RATE !== 3) return; for (const id of w.tables) {
    const e = w.get(id), t = e?.game; if (!e || !t || e.holder) { if (e) { for (const s of t?.seats ?? []) payOut(w, w.get(s.id), s.chips - s.loan, e.x, e.y); delete e.game; } w.tables.delete(id); continue; }
    for (let i = t.seats.length - 1; i >= 0; i--) { const s = t.seats[i], a = w.get(s.id); if (a && !a.body!.life.state && Math.hypot(a.x - e.x, a.y - e.y) < 2.3) { s.gone = 0; continue; } if (++s.gone > 7) { leave(w, e, t, i); touch(w, e); } } if (!t.seats.length) { if (!t.on && !e.lent?.length) { delete e.game; e.on = false; w.touch(e); w.tables.delete(id); } else { t.on = false; if (e.on) { e.on = false; w.touch(e); } } continue; }
    if (t.on && t.g === 'dice' && !t.by) { if (w.seconds < t.at) continue; const s = t.seats[t.turn]; s.dice.pop(); const left = t.seats.map((q, i) => (q.dice.length ? i : -1)).filter((i) => i >= 0); if (left.length < 2) { end(w, e, t, `${first(t.seats[left[0]]?.name ?? 'Nobody')} is the last with any dice.`, left[0] ?? -1); continue; } roll(w, t); if (!s.dice.length) { t.msg = `${first(s.name)} is out.`; t.turn = after(t, t.turn, (q) => q.dice.length > 0); } t.by = w.seconds + QUICK; w.sound('drop', e.x, e.y, 0.6, 6); touch(w, e); continue; }
    if (t.on && w.seconds > t.by) { const s = t.seats[t.turn]; if (t.g === 'poker') { const top = Math.max(...t.seats.map((q) => q.bet)); if (s.bet < top) { s.in = false; s.last = 'folds'; } else s.last = 'checks'; s.acted = true; t.msg = `${first(s.name)} takes too long, and ${s.last}.`; nextBet(w, e, t); } else if (t.g === 'dice') { if (t.bid) call(w, e, t, t.turn); else { t.bid = [1, 1 + w.rng.int(6)]; t.bidder = t.turn; onward(w, t); } } else leave(w, e, t, t.turn); touch(w, e); continue; }
    if (t.on || w.seconds < t.at || t.seats.length < 2) continue;
    if (t.g === 'poker') { for (let i = t.seats.length - 1; i >= 0; i--) if (t.seats[i].chips <= 0) { t.msg = `${first(t.seats[i].name)} is out of chips.`; leave(w, e, t, i); } if (t.seats.length > 1) deal(w, e, t); continue; }
    if (t.g === 'dice') { for (const s of t.seats) s.dice = Array(5).fill(1); roll(w, t); t.on = true; t.turn = w.rng.int(t.seats.length); t.by = w.seconds + QUICK; t.msg = `Five dice each. ${first(t.seats[t.turn].name)} starts.`; w.sound('drop', e.x, e.y, 0.7, 7); touch(w, e); continue; }
    if (t.played) t.seats.reverse(); if (t.g === 'back') { t.pos = { ...BACK, t: 'b' }; t.from = t.to = -1; t.on = true; cast(w, e, t); w.sound('drop', e.x, e.y, 0.5, 6); touch(w, e); continue; } t.pos = t.g === 'chess' ? { ...CHESS } : { ...DRAUGHTS }; t.from = t.to = -1; t.on = true; t.turn = 0; t.by = w.seconds + THINK; t.msg = `${first(t.seats[0].name)} has the white pieces.`; touch(w, e);
  }
}
