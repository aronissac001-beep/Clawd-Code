// Objectives, requests between departments, Head Office, and the things people get up of an evening.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { room, run } from './helpers.ts';
import { NOTICES, notice, deskTick } from '../sim/hq.ts';
import { delivered, met, post, viewOf, word } from '../sim/board.ts';
import { teamOf } from '../sim/mind/teams.ts';
import { GIGS, LINES, gigHeard, gigIn } from '../sim/mind/gather.ts';
import { goals as wants } from '../sim/mind/goals.ts';
import { understand } from '../sim/mind/speech.ts';
import { JOB, PROTOS } from '../sim/content.ts';

const live = (o: any = {}) => { const r: any = room({ seed: 5, solo: true, ...o }); Object.defineProperty(r, 'connected', { get: () => 1 }); return r; };
const texts = (f: string) => readFileSync(new URL(`../content/ours/${f}.json`, import.meta.url), 'utf8');
describe('objectives', () => {
  it('differ from round to round, are the same for the same seed, and cover every department aboard', () => {
    const look = (s: number) => { const w = live({ seed: s }).w; return JSON.stringify([...w.board.aims].map(([d, l]: any) => [d, l.map((a: any) => [a.text, a.n])])); }; expect(look(5)).toBe(look(5)); const all = new Set([1, 2, 3, 4, 5, 6].map(look)); expect(all.size).toBe(6);
    const w = live().w; for (const d of new Set(w.crew().map((e: any) => teamOf(e.body.job)).filter(Boolean))) expect(w.board.aims.get(d)?.length).toBeGreaterThan(0);
    for (const e of w.crew()) if (teamOf(e.body.job)) expect(viewOf(w, e).own, e.body.job).toBeTruthy(); let done = 0; for (const [, l] of w.board.aims) for (const a of l) if (met(a)) done++; expect(done).toBeLessThan(6);
  });
  it('a request that is met warms the two departments, and a complaint cools them', () => {
    const { w } = live(); const by = (d: string) => w.crew().find((e: any) => teamOf(e.body.job) === d), a = by('Medical'), b = by('Cargo'); post(w, a, 'steel', 'Cargo'); const q = w.board.asks.at(-1); if (!q || q.from !== 'Medical') { post(w, a, 'p:Welder', 'Cargo'); } const ask = w.board.asks.at(-1)!; expect(ask.from).toBe('Medical');
    const tie = () => viewOf(w, a).ties.find((t) => [t.a, t.b].includes('Medical') && [t.a, t.b].includes('Cargo'))?.n ?? 0, was = tie(), e = w.create(ask.id === 'steel' ? 'SheetSteel10' : 'Welder', a.x, a.y); w.toFloor(e, a.x, a.y); b.x = a.x; b.y = a.y; delivered(w, b, e); if (ask.done) expect(tie()).toBeGreaterThan(was); const mid = tie(); word(w, a, 'Cargo', false); expect(tie()).toBeLessThanOrEqual(mid);
  });
});
describe('objectives and danger', () => {
  it('an objective never makes work matter more than staying alive', () => {
    const r = live({ seed: 9 }), w = r.w; run(r, 200); const cop = r.crewMinds.find((q: any) => /SecurityOfficer|SecurityCadet|Warden/.test(q.job)).mind, board = cop.board.bind(cop); const best = (id: RegExp) => wants(cop).filter((g) => id.test(g.id)).reduce((n, g) => Math.max(n, g.score), 0); const plain = (() => { cop.board = () => null; return best(/^(post|patrol|look)/); })();
    cop.board = () => ({ ...board(), help: '^', ownHelp: '^' }); const keen = best(/^(post|patrol|look)/); expect(keen).toBeGreaterThanOrEqual(plain); expect(keen).toBeLessThanOrEqual(Math.max(62, plain)); cop.board = board; void w;
  });
});
describe('Head Office', () => {
  it('every notice can go out, and every rush ends', { timeout: 60000 }, () => {
    expect(NOTICES.length).toBeGreaterThan(25); const r = live({ bots: 0 }), w = r.w; for (const n of NOTICES) { r.round.desk.rush = null; w.board.rush = null; const ok = notice(w, r.round, n.id); expect(typeof ok).toBe('boolean'); if (r.round.desk.rush) { r.round.desk.rush.until = w.seconds - 1; deskTick(w, r.round); expect(r.round.desk.rush, n.id).toBeNull(); } }
  });
  it('uses our own names and never guesses at anybody', () => { for (const f of ['hq', 'board', 'gather', 'craft', 'gadgets']) { const t = texts(f); expect(t).not.toMatch(/nanotrasen|syndicate|centcom|space station 1[34]/i); expect(t.replace(/"comment": "[^"]*"/g, ''), f).not.toMatch(/\b(he|she|his|her|him|hers|himself|herself)\b/i); } });
});
describe('get-togethers', () => {
  it('every invitation says where and what, so that whoever hears it can come', () => {
    expect(GIGS.length).toBeGreaterThan(30); for (const g of GIGS) for (const l of g.invite) { const u = understand(l.replace('{where}', 'the Library').replace('{job}', 'chef'), 'Bo Reed', 'Ursula Ibarra', ['Bo Reed', 'Ursula Ibarra']); expect(u.act, `${g.id}: ${l}`).toBe('invite'); expect(u.area, l).toBe('library'); expect(gigIn(l), l).toBe(g.id); }
  });
  it('what the host calls out is what the guests listen for', () => {
    const m: any = { night: { id: 'x', host: 'Ada Quill', area: 'bar', over: false, mine: false, cue: null }, aired: new Set(), now: 5, body: { id: 1, name: 'Bo Reed' }, plan: { tiles: new Map([['library', [1]]]), nameOf: () => 'Library' }, where: () => 'the Library' }; const say = (t: string) => { m.night.cue = null; gigHeard(m, { from: 2, text: t, ch: 'local' } as any, 'Ada Quill'); return m.night.cue?.k; }, all = (k: string, want: string, f: Record<string, string>) => { for (const l of LINES[k]) expect(say(l.replace(/\{(\w+)\}/g, (_, q) => f[q] ?? '')), l).toBe(want); };
    all('gig.toast', 'toast', {}); all('gig.up', 'turn', { first: 'Bo' }); all('gig.race', 'race', { where: 'the Library' }); all('gig.hunt', 'hunt', { what: 'a mop' }); all('gig.hide', 'hide', {}); all('gig.found', 'found', { who: 'Bo' }); all('gig.pair', 'pair', { who: 'Bo', whom: 'Mara' }); for (const g of GIGS) for (const l of g.say.end ?? []) { m.night.over = false; say(l); expect(m.night.over, l).toBe(true); }
  });
  it('asks only for things and jobs that exist', () => { for (const g of GIGS) { for (const [re] of g.needs) expect(Object.keys(PROTOS).some((p) => new RegExp(re).test(p)), re).toBe(true); if (g.jobs) expect(Object.keys(JOB).some((j) => new RegExp(g.jobs).test(j)), g.jobs).toBe(true); } });
  it('happens, and people go', { timeout: 60000 }, () => { const r = live({ seed: 7 }), w = r.w; let ran = 0, went = 0; for (let s = 0; s < 480; s += 2) { run(r, 40); for (const m of r.crewMinds) if (m.mind.night) m.mind.night.mine ? ran++ : went++; } expect(ran).toBeGreaterThan(0); expect(went).toBeGreaterThan(0); void w; });
});
