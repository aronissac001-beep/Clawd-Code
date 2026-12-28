// The rules of the games played over a table: chess, draughts, poker and liar's dice, and how a person of
// middling skill thinks about them. Only the rules. Who is sitting there is sim/table.ts's business.

// ---- chess -----------------------------------------------------------------------------
/** 64 squares from the far left as white sees it, capitals white; whose turn; castling left; en passant square; moves without progress. */
export interface Chess { b: string; t: 'w' | 'b'; c: string; e: number; h: number }
export const CHESS: Chess = { b: 'rnbqkbnrpppppppp' + '.'.repeat(32) + 'PPPPPPPPRNBQKBNR', t: 'w', c: 'KQkq', e: -1, h: 0 };
const N8 = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]], ROOK = [[1, 0], [-1, 0], [0, 1], [0, -1]], BISH = [[1, 1], [1, -1], [-1, 1], [-1, -1]], ALL = [...ROOK, ...BISH];
const white = (p: string) => p !== '.' && p < 'a', mine = (p: string, t: string) => p !== '.' && white(p) === (t === 'w');
export function attacked(b: string | string[], sq: number, by: 'w' | 'b'): boolean {
  const x = sq % 8, y = sq >> 3, at = (i: number, j: number) => (i < 0 || j < 0 || i > 7 || j > 7 ? '' : b[j * 8 + i]), P = (c: string) => (by === 'w' ? c.toUpperCase() : c), d = by === 'w' ? 1 : -1;
  if (at(x - 1, y + d) === P('p') || at(x + 1, y + d) === P('p')) return true; for (const [i, j] of N8) if (at(x + i, y + j) === P('n')) return true; for (const [i, j] of ALL) if (at(x + i, y + j) === P('k')) return true;
  for (const [l, r] of [[ROOK, 'r'], [BISH, 'b']] as [number[][], string][]) for (const [i, j] of l) for (let n = 1; n < 8; n++) { const q = at(x + i * n, y + j * n); if (!q) break; if (q === '.') continue; if (q === P(r) || q === P('q')) return true; break; } return false;
}
const raw = (s: Chess, only = -1): [number, number][] => {
  const out: [number, number][] = [], b = s.b, t = s.t; for (let k = 0; k < 64; k++) {
    const p = b[k]; if (!mine(p, t) || (only >= 0 && k !== only)) continue; const x = k % 8, y = k >> 3, c = p.toLowerCase(), put = (i: number, j: number) => { if (i < 0 || j < 0 || i > 7 || j > 7) return false; const q = b[j * 8 + i]; if (mine(q, t)) return false; out.push([k, j * 8 + i]); return q === '.'; };
    if (c === 'p') { const d = t === 'w' ? -1 : 1, f = k + d * 8; if (b[f] === '.') { out.push([k, f]); if (y === (t === 'w' ? 6 : 1) && b[f + d * 8] === '.') out.push([k, f + d * 8]); } for (const i of [-1, 1]) if (x + i >= 0 && x + i < 8 && y + d >= 0 && y + d < 8) { const q = f + i; if ((b[q] !== '.' && !mine(b[q], t)) || q === s.e) out.push([k, q]); } }
    else if (c === 'n') for (const [i, j] of N8) put(x + i, y + j); else if (c === 'k') {
      for (const [i, j] of ALL) put(x + i, y + j); const o = t === 'w' ? 'b' : 'w', K = t === 'w' ? 'K' : 'k', Q = t === 'w' ? 'Q' : 'q', h = t === 'w' ? 60 : 4;
      if (k === h && (s.c.includes(K) || s.c.includes(Q)) && !attacked(b, k, o)) { if (s.c.includes(K) && b[k + 1] === '.' && b[k + 2] === '.' && !attacked(b, k + 1, o)) out.push([k, k + 2]); if (s.c.includes(Q) && b[k - 1] === '.' && b[k - 2] === '.' && b[k - 3] === '.' && !attacked(b, k - 1, o)) out.push([k, k - 2]); }
    } else for (const [i, j] of c === 'r' ? ROOK : c === 'b' ? BISH : ALL) for (let n = 1; put(x + i * n, y + j * n); n++); }
  return out;
};
/** The board after a move. A pawn that gets across becomes a queen. */
export function chessPlay(s: Chess, f: number, to: number): Chess {
  const b = [...s.b], p = b[f], took = b[to] !== '.', low = p.toLowerCase(); b[to] = p; b[f] = '.'; if (low === 'p') { if (to === s.e) b[to + (s.t === 'w' ? 8 : -8)] = '.'; if (to < 8) b[to] = 'Q'; else if (to > 55) b[to] = 'q'; }
  if (low === 'k' && Math.abs(to - f) === 2) { const r = to > f ? f + 3 : f - 4; b[(f + to) / 2] = b[r]; b[r] = '.'; } let c = s.c; if (f === 60 || to === 60) c = c.replace(/[KQ]/g, ''); if (f === 4 || to === 4) c = c.replace(/[kq]/g, ''); for (const [k, l] of [[63, 'K'], [56, 'Q'], [7, 'k'], [0, 'q']] as [number, string][]) if (f === k || to === k) c = c.replace(l, '');
  return { b: b.join(''), t: s.t === 'w' ? 'b' : 'w', c, e: low === 'p' && Math.abs(to - f) === 16 ? (f + to) / 2 : -1, h: low === 'p' || took ? 0 : s.h + 1 };
}
const safe = (s: Chess) => { const o = s.t; return !attacked(s.b, s.b.indexOf(o === 'w' ? 'k' : 'K'), o); }; // the one who has just moved is not in check
export const chessMoves = (s: Chess) => raw(s).filter(([f, t]) => safe(chessPlay(s, f, t)));
export const inCheck = (s: Chess) => attacked(s.b, s.b.indexOf(s.t === 'w' ? 'K' : 'k'), s.t === 'w' ? 'b' : 'w');
export function chessOver(s: Chess): '' | 'mate' | 'draw' { if (!chessMoves(s).length) return inCheck(s) ? 'mate' : 'draw'; return s.h >= 100 || /^[.Kk]*[BNbn]?[.Kk]*$/.test(s.b) ? 'draw' : ''; }
const WORTH: Record<string, number> = { p: 1, n: 3, b: 3.1, r: 5, q: 9, k: 0 };
function chessScore(b: string): number { let n = 0; for (let k = 0; k < 64; k++) { const p = b[k]; if (p === '.') continue; const x = k % 8, y = k >> 3, l = p.toLowerCase(), w = white(p), mid = 3.5 - Math.max(Math.abs(x - 3.5), Math.abs(y - 3.5)); n += (w ? 1 : -1) * (WORTH[l] + (l === 'p' ? (w ? 6 - y : y - 1) * 0.06 + mid * 0.03 : l === 'k' ? -mid * 0.05 : mid * 0.06)); } return n; }
/** Thinks one move and the answer to it, a little at a time. `skill` 0..1; the rest is the luck of what they notice. */
export function* chessThink(s: Chess, skill: number, luck: () => number): Generator<number, [number, number] | null, void> {
  const l = chessMoves(s), sign = s.t === 'w' ? 1 : -1; let best: [number, number] | null = null, top = -Infinity; for (let i = 0; i < l.length; i++) {
    const a = chessPlay(s, l[i][0], l[i][1]); let v = sign * chessScore(a.b); const rs = raw(a); if (luck() < 0.35 + skill * 0.65) { let worst = Infinity; for (const [f, t] of rs) { const c = chessPlay(a, f, t); if (!safe(c)) continue; const q = sign * chessScore(c.b); if (q < worst) worst = q; } if (worst === Infinity) worst = inCheck(a) ? 1000 : -3; v = worst; } v += (luck() - 0.5) * (1.5 - skill); if (v > top) { top = v; best = l[i]; } yield i; }
  return best;
}
const FILES = 'abcdefgh'; export const square = (k: number) => FILES[k % 8] + (8 - (k >> 3));

// ---- draughts --------------------------------------------------------------------------
/** o white men, x black; capitals are kings. White moves up the board. j: the piece that has to go on jumping. */
export interface Draughts { b: string; t: 'w' | 'b'; j: number; h: number }
export const DRAUGHTS: Draughts = { b: [...Array(64)].map((_, k) => ((k % 8) + (k >> 3)) % 2 === 0 ? '.' : k < 24 ? 'x' : k > 39 ? 'o' : '.').join(''), t: 'w', j: -1, h: 0 };
const side = (p: string) => (/o/i.test(p) ? 'w' : /x/i.test(p) ? 'b' : ''), steps = (p: string) => (p === 'o' ? [[-1, -1], [1, -1]] : p === 'x' ? [[-1, 1], [1, 1]] : BISH);
export function draughtMoves(s: Draughts): [number, number][] {
  const jump: [number, number][] = [], slide: [number, number][] = []; for (let k = 0; k < 64; k++) { const p = s.b[k]; if (side(p) !== s.t || (s.j >= 0 && s.j !== k)) continue; const x = k % 8, y = k >> 3; for (const [i, j] of steps(p)) { const at = (n: number) => (x + i * n < 0 || x + i * n > 7 || y + j * n < 0 || y + j * n > 7 ? -1 : (y + j * n) * 8 + x + i * n), a = at(1), c = at(2); if (a < 0) continue; if (s.b[a] === '.') slide.push([k, a]); else if (side(s.b[a]) !== s.t && c >= 0 && s.b[c] === '.') jump.push([k, c]); } }
  return jump.length ? jump : s.j >= 0 ? [] : slide;
}
export function draughtPlay(s: Draughts, f: number, to: number): Draughts {
  const b = [...s.b], leap = Math.abs((f >> 3) - (to >> 3)) === 2, p = b[f], king = (p === 'o' && to < 8) || (p === 'x' && to > 55); b[to] = king ? p.toUpperCase() : p; b[f] = '.'; if (leap) b[(f + to) / 2] = '.'; const n: Draughts = { b: b.join(''), t: s.t, j: to, h: leap || p === p.toLowerCase() ? 0 : s.h + 1 };
  if (leap && !king && draughtMoves(n).some(([, q]) => Math.abs((q >> 3) - (to >> 3)) === 2)) return n; return { ...n, t: s.t === 'w' ? 'b' : 'w', j: -1 };
}
export const draughtOver = (s: Draughts): '' | 'mate' | 'draw' => (!draughtMoves(s).length ? 'mate' : s.h >= 60 ? 'draw' : '');
const dScore = (b: string) => { let n = 0; for (let k = 0; k < 64; k++) { const p = b[k]; if (p === 'o') n += 1 + (7 - (k >> 3)) * 0.04; else if (p === 'x') n -= 1 + (k >> 3) * 0.04; else if (p === 'O') n += 1.7; else if (p === 'X') n -= 1.7; } return n; };
export function draughtThink(s: Draughts, skill: number, luck: () => number): [number, number] | null {
  const dig = (q: Draughts, d: number): number => { const l = draughtMoves(q); if (!l.length) return q.t === s.t ? -50 : 50; if (d <= 0 && q.j < 0) return (s.t === 'w' ? 1 : -1) * dScore(q.b); let v = q.t === s.t ? -Infinity : Infinity; for (const [f, t] of l) { const n = dig(draughtPlay(q, f, t), d - 1); v = q.t === s.t ? Math.max(v, n) : Math.min(v, n); } return v; };
  let best: [number, number] | null = null, top = -Infinity; for (const m of draughtMoves(s)) { const v = dig(draughtPlay(s, ...m), skill > 0.6 ? 2 : 1) + (luck() - 0.5) * (1.6 - skill * 1.4); if (v > top) { top = v; best = m; } } return best;
}

// ---- cards -----------------------------------------------------------------------------
/** A card is a number: rank 0 (two) to 12 (ace) times four, plus the suit. */
export const RANKS = '23456789TJQKA', SUITS = '♠♥♦♣', cardName = (c: number) => RANKS[c >> 2].replace('T', '10') + SUITS[c & 3];
const HANDS_ = ['a high card', 'a pair', 'two pair', 'three of a kind', 'a straight', 'a flush', 'a full house', 'four of a kind', 'a straight flush'];
/** The worth of the best five of up to seven cards. Higher wins. */
export function rankHand(cards: number[]): number {
  const n = Array(13).fill(0), suits: number[][] = [[], [], [], []]; for (const c of cards) { n[c >> 2]++; suits[c & 3].push(c >> 2); }
  const run = (l: number[]) => { const s = new Set(l); if (s.has(12)) s.add(-1); for (let t = 12; t >= 3; t--) if ([0, 1, 2, 3, 4].every((i) => s.has(t - i))) return t; return -1; }, pack = (k: number, l: number[]) => l.slice(0, 5).concat(Array(5).fill(0)).slice(0, 5).reduce((v, q) => v * 13 + q, k), by = (k: number) => [...Array(13).keys()].reverse().filter((r) => n[r] === k), rest = (not: number[]) => [...Array(13).keys()].reverse().filter((r) => n[r] && !not.includes(r));
  const fl = suits.find((s) => s.length >= 5)?.sort((a, b) => b - a); if (fl && run(fl) >= 0) return pack(8, [run(fl)]); const four = by(4), three = by(3), two = by(2); if (four.length) return pack(7, [four[0], rest([four[0]])[0] ?? 0]);
  if (three.length && (three.length > 1 || two.length)) return pack(6, [three[0], Math.max(three[1] ?? -1, two[0] ?? -1)]); if (fl) return pack(5, fl); const st = run([...Array(13).keys()].filter((r) => n[r])); if (st >= 0) return pack(4, [st]);
  if (three.length) return pack(3, [three[0], ...rest([three[0]]).slice(0, 2)]); if (two.length > 1) return pack(2, [two[0], two[1], rest([two[0], two[1]])[0] ?? 0]); if (two.length) return pack(1, [two[0], ...rest([two[0]]).slice(0, 3)]); return pack(0, rest([]).slice(0, 5));
}
export const handName = (v: number) => HANDS_[Math.floor(v / 13 ** 5)];
/** How good a hand feels, 0..1, to somebody who can only see their own cards and the table. */
export function handFeel(own: number[], table: number[], luck: () => number, tries = 24): number {
  const used = new Set([...own, ...table]), draw = (n: number) => { const l: number[] = []; while (l.length < n) { const c = Math.floor(luck() * 52); if (!used.has(c) && !l.includes(c)) l.push(c); } return l; }; let won = 0;
  for (let i = 0; i < tries; i++) { const l = draw(2 + 5 - table.length), t = [...table, ...l.slice(2)], a = rankHand([...own, ...t]), b = rankHand([...l.slice(0, 2), ...t]); won += a > b ? 1 : a === b ? 0.5 : 0; } return won / tries;
}

// ---- liar's dice -------------------------------------------------------------------------
/** The chance that at least `n` of `of` dice nobody can see show one face. */
export function atLeast(n: number, of: number): number { if (n <= 0) return 1; if (n > of) return 0; let p = 0; for (let k = n; k <= of; k++) { let c = 1; for (let i = 0; i < k; i++) c = (c * (of - i)) / (i + 1); p += c * (1 / 6) ** k * (5 / 6) ** (of - k); } return p; }
export const bidUp = (o: [number, number] | null, n: number, f: number) => Number.isInteger(n) && Number.isInteger(f) && f >= 1 && f <= 6 && n >= 1 && (!o || n > o[0] || (n === o[0] && f > o[1]));
/** What to say next: a bid, or null to call the last one a lie. */
export function diceThink(own: number[], total: number, bid: [number, number] | null, nerve: number, luck: () => number): [number, number] | null {
  const have = (f: number) => own.filter((d) => d === f).length, odds = (n: number, f: number) => atLeast(n - have(f), total - own.length); if (bid && odds(bid[0], bid[1]) < 0.18 + (1 - nerve) * 0.22 + (luck() - 0.5) * 0.1) return null;
  let best: [number, number] | null = null, top = -1; for (let f = 1; f <= 6; f++) { const n = !bid ? Math.max(1, have(f)) : f > bid[1] ? bid[0] : bid[0] + 1; if (n > total) continue; const v = odds(n, f) + luck() * 0.2 * (0.4 + nerve) + n * 0.01; if (v > top) { top = v; best = [n, f]; } } return best && (!bid || top > 0.12 || luck() < nerve) ? best : null;
}
