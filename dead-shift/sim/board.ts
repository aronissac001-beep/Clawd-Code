// The department board on everybody's PDA: what each department is after this shift, how they get on with one
// another, and what they have asked of each other. Drawn afresh every round from content/ours/board.json, and
// counted from the shift's own record of deeds, so nothing here can be ticked off without it having happened.
import rules from '../content/ours/board.json' with { type: 'json' };
import { TRITIUM } from './gas.ts';
import { JOB, PROTOS } from './content.ts';
import { Rng } from './rng.ts';
import { TICK_RATE } from './move.ts';
import { ASKS, SOUR, TEAMS, WARM, reOf, teamOf } from './mind/teams.ts';
import type { Ask, BoardView, Tie } from './mind/teams.ts';
import type { Ent, World } from './world.ts';
export { ASKS, SOUR, TEAMS, WARM, reOf, teamOf };
export type { Ask, BoardView, Tie };

interface Def { id: string; text: string; re?: string; k?: string; n: number[]; help?: string; any?: boolean; item?: string; needs?: string }
export interface Aim { id: string; text: string; n: number; k: string; re?: RegExp; any: boolean; item: string; help: string; have: number; paid: boolean; rooms: Set<number> }
/** An errand of Head Office's, with a clock on it. */
export interface Rush { id: string; text: string; n: number; have: number; until: number; dept: string; k: string; re?: RegExp; item?: RegExp; what: string; area: string; help: string; come: boolean }
const FEW = /^(dead|wanted|feuds|lit|record)$/; // things to have no more than so many of
const WORK = /^(built|mended|turned|laid|changed|treated|injected|defib|made|researched|extracted|scanned|approved|harvested|planted|mopped|started (making|the microwave)|pulled in|brought|published|cuffed)/;
const one = (s: string, n: number) => (n === 1 ? s.replace(/\b1 (\w+ )?(\w+?)(ies|s)\b/, (_, a, b, e) => `1 ${a ?? ''}${b}${e === 'ies' ? 'y' : ''}`) : s);
const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export class Board {
  aims = new Map<string, Aim[]>(); own = new Map<string, Aim>(); ties = new Map<string, Tie>(); asks: Ask[] = []; rush: Rush | null = null; words = new Map<string, number>(); /** How much everybody has got done, roughly. */ score = new Map<string, number>(); ver = 1;
  private rng: Rng; private scale: number; next = 1;
  constructor(seed: number, scale = 1, has: string[] = []) {
    this.rng = new Rng((seed ^ 0x6b0a2d) >>> 0); this.scale = scale; const r = this.rng;
    for (const d of TEAMS) this.aims.set(d, r.shuffle((rules.aims as Record<string, Def[]>)[d].filter((q) => !q.needs || has.includes(q.needs))).slice(0, 2).map((q) => this.set(q, scale)));
    for (let i = 0; i < TEAMS.length; i++) for (let j = i + 1; j < TEAMS.length; j++) this.ties.set(key(TEAMS[i], TEAMS[j]), { a: TEAMS[i], b: TEAMS[j], n: r.int(21) - 10, why: '' });
    const used = new Set<string>(); for (const [l, n] of [[rules.past.feuds, -45], [rules.past.friends, 45]] as [string[][], number][]) { let k = 0; for (const [a, b, why] of r.shuffle([...l])) { const t = this.ties.get(key(a, b))!; if (used.has(key(a, b))) continue; used.add(key(a, b)); t.n = n + r.int(11) - 5; t.why = why; if (++k >= 2) break; } }
  }
  private set(q: Def, scale: number): Aim { const [lo, hi] = q.n, v = lo + this.rng.int(hi - lo + 1), n = q.re || q.k === 'favours' || q.k === 'rooms' ? Math.max(1, Math.round(v * scale)) : hi > 999 ? Math.round(v / 500) * 500 : v; return { id: q.id, text: one(q.text.replace('{n}', String(n)), n), n, k: q.k ?? '', any: !!q.any, item: q.item ?? '', help: q.help ?? '', have: 0, paid: false, rooms: new Set(), ...(q.re && { re: new RegExp(q.re) }) }; }
  regard(a: string, b: string) { return a === b ? 60 : this.ties.get(key(a, b))?.n ?? 0; }
  shift(a: string, b: string, n: number, why: string) { const t = this.ties.get(key(a, b)); if (!t) return; t.n = Math.max(-100, Math.min(100, t.n + n)); t.why = why; this.ver++; }
  /** Their own small ambition, the first time anybody asks. */
  mine(e: Ent): Aim | null { const b = e.body!; if (b.guest || b.chassis || !JOB[b.job]) return null; let a = this.own.get(b.name); if (!a) { const l = (rules.own as Def[]).filter((q) => !(q.item && !PROTOS[q.item])); let h = 2166136261; for (const c of b.name) h = Math.imul(h ^ c.charCodeAt(0), 16777619); const r = this.rng; this.rng = new Rng((h ^ 0x51d) >>> 0); a = this.set(l[this.rng.int(l.length)], this.scale); this.rng = r; this.own.set(b.name, a); } return a; }
  /** Everything anybody does comes past here once, in the words of the shift's record. */
  deed(e: Ent | undefined, text: string) {
    const b = e?.body; if (!b || b.guest) return; const d = teamOf(b.job), mark = (a: Aim) => { const m = a.re?.exec(text); if (m) { a.have += Number(m[2] ?? (/^\d+$/.test(m[1] ?? '') ? m[1] : 1)) || 1; this.ver++; } };
    for (const [t, l] of this.aims) for (const a of l) if (a.re && (a.any || t === d)) mark(a); const own = this.mine(e!); if (own?.re) mark(own);
    if (WORK.test(text)) this.score.set(b.name, (this.score.get(b.name) ?? 0) + 1); const u = this.rush, m = u?.re?.exec(text); if (m && (!u!.dept || u!.dept === d)) { u!.have += Number(/^\d+$/.test(m[1] ?? '') ? m[1] : 1) || 1; this.ver++; }
  }
  favour(e: Ent, no: number) { const q = this.asks.find((x) => x.no === no); if (!q) return; for (const a of this.aims.get(q.to) ?? []) if (a.k === 'favours') a.have++; const own = this.mine(e); if (own?.k === 'favours') own.have++; }
}
export const newBoard = (seed: number, scale = 1, has: string[] = []) => new Board(seed, scale, has);

const aboard = (w: World, e: Ent) => w.round!.escaped.has(e.id);
/** Things that are weighed up rather than counted. */
function measure(w: World, b: Board, d: string, a: Aim, e?: Ent) {
  const all = w.crew(), r = w.round!; switch (a.k) {
    case 'dead': return all.filter((q) => q.body!.life.state === 2 || q.body!.life.zombie).length;
    case 'wanted': return [...r.records.values()].filter((c) => c.status === 'wanted').length;
    case 'record': return e && /wanted|detained|suspected/.test(r.records.get(e.body!.name)?.status ?? '') ? 1 : 0;
    case 'feuds': return [...b.ties.values()].filter((t) => t.n <= SOUR).length;
    case 'lit': { const dark = new Set<number>(), rooms = w.map.areas; for (const id of w.machines) { const q = w.get(id); if (q?.def.power && q.powered === false && !/^(APC|SMES|Sub)/.test(q.p)) { const k = w.map.area[w.at(Math.floor(q.x), Math.floor(q.y))]; if (k && !rooms[k - 1].maint) dark.add(k); } } return dark.size; }
    case 'engine': return [...w.machines].some((id) => { const q = w.get(id); return !!q && ((/^AmeController/.test(q.p) && !!q.on && (q.charge ?? 0) > 0) || /^(RadiationCollector|TeslaCoil)/.test(q.p) && (q.work ?? 0) > 0); }) ? 1 : 0;
    case 'tritium': return Math.floor(w.map.area.reduce((n, a, k) => n + (a && w.map.areas[a - 1].tank === 'Tritium' && w.gas.open[k] ? w.gas.at(k).m[TRITIUM] : 0), 0));
    case 'bank': return Math.round(w.cargo.bank.Cargo);
    case 'others': return TEAMS.filter((t) => t !== d && (b.aims.get(t) ?? []).every((q) => met(q))).length;
    case 'home': { const n = all.length; return n ? Math.floor((all.filter((q) => q.body!.life.state !== 2 && !q.body!.life.zombie && (r.ship === 'idle' || r.ship === 'called' || r.ship === 'docked' || aboard(w, q))).length / n) * 10) : 0; }
    case 'carry': return e && r.carries(e, a.item) ? 1 : 0;
    default: return a.have;
  }
}
export const met = (a: Aim) => (FEW.test(a.k) ? a.have <= a.n : a.have >= a.n);
/** Counted things can be called done at once. The rest are only settled when everybody goes home. */
const settled = (a: Aim) => !!a.re || a.k === 'favours' || a.k === 'rooms';

export function boardTick(w: World) {
  const b = w.board; if (w.tick % TICK_RATE !== 11 || !w.round) return;
  for (const e of w.crew()) { const q = e.body!; if (q.life.state) continue; const k = w.map.area[w.at(Math.floor(e.x), Math.floor(e.y))]; if (!k || w.map.areas[k - 1].maint) continue; const own = b.mine(e), seen = (a: Aim) => { if (a.k === 'rooms' && !a.rooms.has(k)) { a.rooms.add(k); a.have = a.rooms.size; b.ver++; } }; if (own) seen(own); const d = teamOf(q.job); for (const a of b.aims.get(d) ?? []) if (d !== 'Medical' || w.map.areas[k - 1].dept !== d) seen(a); }
  if (w.tick % (TICK_RATE * 5) !== 11) return; weigh(w);
  for (const [d, l] of b.aims) for (const a of l) if (!a.paid && settled(a) && met(a)) { a.paid = true; if (d in w.cargo.bank) w.cargo.bank[d] += rules.reward; b.ver++; w.radio(channelOf(d), `Objective met: ${a.text.charAt(0).toLowerCase()}${a.text.slice(1)}. ${d in w.cargo.bank ? `Head Office has put ${rules.reward} in the ${d} account.` : 'Head Office is pleased.'}`); w.round.moment(`${d} met an objective: ${a.text.charAt(0).toLowerCase()}${a.text.slice(1)}.`); }
  for (const q of [...b.asks]) if (!q.done && w.seconds - q.at > rules.patience) { b.asks.splice(b.asks.indexOf(q), 1); b.shift(q.from, q.to, -9, `${q.from} asked for ${q.name} and never got it`); w.happenings.push({ k: 'board', from: q.from, to: q.to, what: q.name, how: 'missed', by: q.by }); }
  if (b.asks.length > 14) b.asks.splice(0, b.asks.findIndex((q) => !q.done) > 0 ? 1 : 0);
}
export function weigh(w: World) { const b = w.board; for (const [d, l] of b.aims) for (const a of l) { const n = measure(w, b, d, a); if (n !== a.have) { a.have = n; b.ver++; } } for (const e of w.crew()) { const a = b.own.get(e.body!.name); if (a) { const n = measure(w, b, '', a, e); if (n !== a.have) { a.have = n; b.ver++; } } } }

/** Puts a request up, or takes one on. Anybody may, for their own department. */
export function post(w: World, a: Ent, id: string, to: string): string {
  const b = w.board, from = teamOf(a.body!.job), re = reOf(id), u = ASKS.find((x) => x.id === id), q = { name: u?.name ?? (PROTOS[id.slice(2)]?.name ?? '').toLowerCase() }; if (!from || !re || !TEAMS.includes(to) || (u && !u.from.includes(to)) || (!u && PROTOS[id.slice(2)].contraband) || to === from) return 'No department can help with that.';
  if (b.asks.some((x) => !x.done && x.from === from && x.id === id)) return 'Your department has already asked for that.'; if (b.asks.filter((x) => !x.done && x.from === from).length >= 2) return 'Two requests at a time is plenty.'; if (b.asks.filter((x) => !x.done).length >= rules.most) return 'The board is full.';
  b.asks.push({ no: b.next++, id, name: q.name, from, to, by: a.body!.name, at: w.seconds, taken: '', done: '' }); b.ver++; w.log(a.id, `asked ${to} for ${q.name}`); w.radio(channelOf(to), `${from} would like ${q.name}, if there is any. Asked by ${a.body!.name}.`); w.happenings.push({ k: 'board', from, to, what: q.name, how: 'asked', by: a.body!.name }); return '';
}
/** A kind word to another department, or the other sort. Not every minute. */
export function word(w: World, a: Ent, to: string, kind: boolean): string {
  const b = w.board, from = teamOf(a.body!.job), k = `${from}>${to}`; if (!from || !TEAMS.includes(to) || to === from) return 'Which department?'; const left = (b.words.get(k) ?? -1e9) + rules.word - w.seconds; if (left > 0) return 'Your department has said its piece for now.'; b.words.set(k, w.seconds); const head = JOB[a.body!.job].head ? 2 : 1;
  b.shift(from, to, (kind ? 7 : -7) * head, `${a.body!.name} of ${from} ${kind ? 'had a kind word for' : 'complained about'} ${to}`); w.radio(channelOf(to), `${a.body!.name} of ${from} ${kind ? 'sends their regards.' : 'has complained about you.'}`); w.log(a.id, `${kind ? 'thanked' : 'complained about'} ${to}`); w.happenings.push({ k: 'board', from, to, what: '', how: kind ? 'thank' : 'complain', by: a.body!.name }); return '';
}
export function accept(w: World, a: Ent, no: number): string { const q = w.board.asks.find((x) => x.no === no); if (!q || q.done) return 'That one is settled.'; if (teamOf(a.body!.job) !== q.to) return `${q.to} was asked, not you.`; if (q.taken && q.taken !== a.body!.name && w.crew().some((e) => e.body!.name === q.taken && !e.body!.life.state)) return `${q.taken} is on it.`; q.taken = a.body!.name; w.board.ver++; return ''; }
/** Something changed hands, or was left in somebody's front room: does it settle a request? */
export function delivered(w: World, a: Ent, it: Ent, to?: Ent): boolean {
  if (!w.get(it.id) || (it.holder && !to)) return false; // some things are gone, or back, the moment they leave the hand
  const b = w.board, ab = a.body; if (!ab || ab.guest) return false; const k = w.map.area[w.at(Math.floor(it.holder ? to!.x : it.x), Math.floor(it.holder ? to!.y : it.y))], room = k ? w.map.areas[k - 1].id : '', mine = teamOf(ab.job);
  const q = b.asks.find((x) => !x.done && mine === x.to && reOf(x.id)!.test(it.p) && (to ? teamOf(to.body?.job ?? '') === x.from : new RegExp((rules.drop as Record<string, string>)[x.from]).test(room))); if (!q) return false;
  q.done = ab.name; b.shift(q.from, q.to, 12, `${ab.name} of ${q.to} brought ${q.name}`); if (q.to in w.cargo.bank) w.cargo.bank[q.to] += rules.favour; b.favour(a, q.no); w.log(a.id, `brought ${q.from} ${q.name}`); w.tell(a.id, `${q.from} got what they asked for.`); w.radio(channelOf(q.from), `${ab.name} of ${q.to} brought ${q.name}.`); w.happenings.push({ k: 'board', from: q.from, to: q.to, what: q.name, how: 'done', by: ab.name }); return true;
}
/** Not on the screen while the shift lasts: it would say more than anybody has found out. */
const SECRET = /^(dead|home|record)$/;
export const channelOf = (d: string) => (d === 'Cargo' ? 'Supply' : d);
const line = (a: Aim): [string, number, number, boolean] => [a.text, a.have, a.n, met(a)], open = (a: Aim): [string, number, number, boolean] => (SECRET.test(a.k) ? [a.text, -1, a.n, false] : line(a));
export function viewOf(w: World, e: Ent): BoardView { const b = w.board, dept = teamOf(e.body!.job), own = b.mine(e), todo = (b.aims.get(dept) ?? []).filter((a) => !met(a)); return { dept, aims: Object.fromEntries([...b.aims].map(([d, l]) => [d, l.map(open)])), own: own && open(own), ties: [...b.ties.values()].filter((t) => t.why || Math.abs(t.n) >= 15).sort((x, y) => Math.abs(y.n) - Math.abs(x.n)), asks: b.asks, rush: b.rush && { text: b.rush.text, have: b.rush.have, n: b.rush.n, until: b.rush.until, dept: b.rush.dept, area: b.rush.area, come: b.rush.come, item: b.rush.item?.source ?? '', what: b.rush.what }, help: todo.map((a) => a.help).concat(b.rush && (!b.rush.dept || b.rush.dept === dept) ? [b.rush.help] : []).filter(Boolean).join('|'), ownHelp: own && !met(own) ? own.help : '', keep: own && !met(own) ? own.item : '' }; }
/** How it all came out, for the last screen. */
export function results(w: World) { weigh(w); const b = w.board; return { aims: [...b.aims].map(([d, l]) => ({ d, l: l.map(line) })), own: Object.fromEntries(w.crew().map((e) => [e.body!.name, b.mine(e)]).filter(([, a]) => a).map(([n, a]) => [n, line(a as Aim)])), ties: [...b.ties.values()].filter((t) => t.n <= SOUR || t.n >= WARM).map((t) => [t.a, t.b, t.n, t.why]) }; }
