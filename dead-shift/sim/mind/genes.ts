// The genetics console, for whoever in Medical is curious enough: water on a monkey cube, the monkey in the
// scanner, and the letters filled in one by one. They read the same page a player does, and guess where a
// player would have to. What turns out useful gets printed, and the bold try it on themselves.
import { claim, duty, taken } from './jobs.ts';
import type { Offer } from './jobs.ts';
import type { Mind } from './mind.ts';
import { beat, busy, deptOf, fetch, free, go, goTo, has, hold, lying, part, reach, stow, stowAll, take } from './tasks.ts';
import type { Task } from './tasks.ts';

const DESK = /^ComputerDna$/, SCAN = /^MedicalScanner$/, CUBE = /^MonkeyCube(Wrapped)?$/, DOSE = /^DnaInjector$/, PAIR: Record<string, string> = { A: 'T', T: 'A', C: 'G', G: 'C' };
/** What they would put in themselves, best first. The loud ones are for people who do not think it through. */
const GOOD = ['Quick to mend', 'Long stride', 'Dense bones', 'Deep lungs', 'Thick hide', 'Heavy hands', 'Cold blood', 'Glow'], BOLD = ['Green fury', 'Far hands'];
type Btn = [string, number, string, string, number];
const mine = (m: Mind) => m.mem.of('machine', 0).filter((f) => f.what.startsWith('gene:')).length, seenAll = (m: Mind) => m.mem.has('machine', '', 'genes', 0);

export function splicer(m: Mind, add: Offer) {
  if (m.body.kind || m.f.hp >= 2 || !m.plan.tiles.has('genetics') || deptOf(m.body.job) !== 'Medical' || /Chem|Psych|Chief/.test(m.body.job) || m.trait('curiosity') < 30 || m.trait('competence') < 25) return;
  const f = seenAll(m), dose = has(m, DOSE); if (dose && m.can('gene:take')) add({ id: 'gene:take', name: 'Try the injector', score: 56 + m.trait('bravery') / 10, why: 'somebody has to go first', cites: [duty(m)], run: (m) => part(m, 'Try it on themselves', dosed(m)), cool: 60 });
  if (dose || taken(m, 'genes') || m.mem.of('hurt', 15).length || (f && f.v >= 6) || (f && m.now - f.t < 240)) return;
  add({ id: 'genes', name: 'Work on the genetics console', score: 40 + m.trait('curiosity') / 8, why: 'nobody knows what is folded up in there', cites: [duty(m), f], run: (m) => part(m, 'Read genes', splice(m)), cool: 260 });
}
const rows = (m: Mind) => (m.body.panel()?.rows ?? []) as [string, string, number][], btns = (m: Mind) => (m.body.panel()?.btns ?? []) as Btn[];
/** Out of the box on the table, or wherever else one is. */
function* cube(m: Mind): Task {
  if (has(m, CUBE)) return true; if (!(yield* goTo(m, 'genetics'))) return false; m.look(); const t = m.plan.fixtures.find((f) => f.area === 'genetics' && /^Table/.test(f.p)); if (t && !lying(m, /^MonkeyCubeBox$/).length && (yield* go(m, t.x, t.y, 1.3))) { m.body.act({ t: 'aim', a: Math.atan2(t.y - m.f.y, t.x - m.f.x), x: t.x, y: t.y, go: false }); yield 2; m.body.act({ t: 'aim', a: null }); m.look(); } const box = lying(m, /^MonkeyCubeBox$/)[0]; if (box && (yield* go(m, box.x, box.y, 1.3)) && (yield* take(m, box.id, CUBE))) return true; return !!(yield* fetch(m, CUBE, 'a monkey cube')) && (yield* goTo(m, 'genetics'));
}
/** A monkey in the scanner by the console: the one that is about, or a new one from a cube. */
function* load(m: Mind): Task {
  const ape = () => m.beasts.find((q) => q.kind === 'monkey' && !q.dead && m.placeOf(q.x, q.y) === 'genetics'); m.look();
  if (!ape()) { if (!(yield* cube(m))) return false; const s = yield* reach(m, /^Sink/); const it = s ? yield* hold(m, CUBE) : null; if (!it) return false; if (/Wrapped/.test(it.p)) { m.body.act({ t: 'use' }); yield 8; if (!(yield* hold(m, /^MonkeyCube$/))) return false; if (!(yield* reach(m, /^Sink/))) return false; } m.body.act({ t: 'tap', id: s }); yield 10; m.look(); }
  const desk = m.plan.find(DESK)[0]; for (let i = 0; i < 5; i++) {
    const q = ape(); if (!q) return false; yield* free(m); if (m.body.act({ t: 'verb', id: q.id, v: 'pull' })) { yield 4; const s = yield* reach(m, SCAN, desk); if (!s) return false; m.body.act({ t: 'tap', id: s }); yield* busy(m, 100); m.f = m.body.feel(); if (m.f.pulling) { m.body.act({ t: 'verb', id: m.f.pulling, v: 'pull' }); continue; } return true; }
    if (!(yield* go(m, q.x, q.y, 1.1))) yield 10; m.look();
  } return false;
}
/** Every unread gene on the page, letter by letter. Where neither letter shows, they guess like anybody else. */
function* solve(m: Mind, id: number): Task<number> {
  let n = 0; for (let g = 0; g < 9; g++) {
    const b = btns(m).find((q) => q[0] === 'read'); if (!b) break; yield* beat(m); if (!m.body.act({ t: 'set', id, do: 'read', s: b[2] })) break; yield 6;
    for (let i = 0; i < 40; i++) { const r = rows(m), next = /Pair (\d+), (top|bottom)/.exec(r.find((q) => q[0] === 'Next')?.[1] ?? ''); if (!next) break; const other = (r.find((q) => q[0] === (next[2] === 'top' ? 'Bottom' : 'Top'))?.[1] ?? '').split(' ')[+next[1] - 1]; yield* beat(m); if (!m.body.act({ t: 'set', id, do: 'put', s: PAIR[other] ?? m.r.pick(['A', 'T', 'C', 'G']) })) break; yield 4; }
    if (!btns(m).some((q) => q[0] === 'read' && q[2] === b[2])) n++;
  } return n;
}
function* splice(m: Mind): Task {
  claim(m, 'genes', 'genetics'); if (!(yield* goTo(m, 'genetics'))) return false; let c = yield* reach(m, DESK); if (!c) return false; m.body.act({ t: 'tap', id: c }); yield 8; if (!m.body.panel()) return false;
  const old = btns(m); if (old.length && !old.some((b) => b[0] === 'read')) { m.body.act({ t: 'close' }); const s = yield* reach(m, SCAN, m.plan.find(DESK)[0]); if (s) { m.body.act({ t: 'tap', id: s }); yield 6; m.body.act({ t: 'set', id: s, do: 'out' }); yield 6; m.body.act({ t: 'close' }); } m.mem.note('machine', { what: 'genes', v: (seenAll(m)?.v ?? 0) + 1, src: 'saw' }); }
  if (!btns(m).length) { m.body.act({ t: 'close' }); if (!(yield* load(m))) return false; c = yield* reach(m, DESK); if (!c) return false; m.body.act({ t: 'tap', id: c }); yield 8; }
  const n = yield* solve(m, c), awake = rows(m).filter((r) => r[0] !== 'Strain' && /^(Awake|Asleep)\. /.test(r[1])); m.mem.note('machine', { what: 'genes', v: (seenAll(m)?.v ?? 0) + 1, src: 'saw' }); if (!n) { m.body.act({ t: 'close' }); return false; }
  m.done.push({ act: 'research', t: m.now }); m.pride = Math.min(100, m.pride + 5); const wild = m.trait('bravery') > 72 && m.trait('curiosity') > 60, like = [...(wild ? BOLD : []), ...GOOD].filter((k) => !m.mem.has('machine', '', `gene:${k}`, 0)), best = awake.map((r) => r[0]).filter((k) => like.includes(k)).sort((a, b) => like.indexOf(a) - like.indexOf(b))[0];
  if (best) { m.tell(['gene.read'], { what: best.toLowerCase() }, { ch: m.radio('Medical', 'Common') }); const p = btns(m).find((q) => q[0] === 'print' && q[3].endsWith(best)); if (p && mine(m) < 2 && m.trait('bravery') + m.trait('curiosity') > 90) { m.body.act({ t: 'set', id: c, do: 'print', s: p[2] }); yield 10; m.body.act({ t: 'close' }); m.look(); if (yield* fetch(m, DOSE, 'the injector')) yield* stow(m); } }
  m.body.act({ t: 'close' }); return true;
}
function* dosed(m: Mind): Task {
  const i = yield* hold(m, DOSE); if (!i) return false; const what = /Labelled: ([^.]+)\./.exec(m.body.examine(i.id))?.[1] ?? '?'; m.body.act({ t: 'use' }); yield* busy(m, 100); m.f = m.body.feel(); if (has(m, DOSE)) { yield* stowAll(m); return false; }
  m.mem.note('machine', { what: `gene:${what}`, src: 'felt' }); m.tell(['gene.took'], { what: what.toLowerCase() }, {}); return true;
}
