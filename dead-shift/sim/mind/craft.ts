// Making things. Somebody who needs a thing and cannot find one makes it: by hand if it is only a matter of
// cutting something up, or at a fabricator their card lets them use, feeding it first if it has run dry. The
// same skills keep a department's shelves filled, put back machines that have been wrecked, and answer what
// other departments ask for. All of it is taps and buttons, as for anyone.
import rules from '../../content/ours/craft.json' with { type: 'json' };
import board from '../../content/ours/board.json' with { type: 'json' };
import { CRAFTS, MATERIALS, PROTOS, banned } from '../content.ts';
import { ASKS, SOUR, WARM, reOf, teamOf } from './teams.ts';
import type { BoardView } from './teams.ts';
import { MATS, RECIPES, canMake, costOf } from '../recipes.ts';
import { active, beat, busy, deptOf, dist, fetch, free, go, goTo, has, hold, lying, part, pause, pick, place, reach, seeing, spare, stow, stowAll } from './tasks.ts';
import type { Task } from './tasks.ts';
import { hand } from './goals.ts';
import { duty } from './jobs.ts';
import type { Offer } from './jobs.ts';
import { menace, trail } from './sides.ts';
import type { Mind } from './mind.ts';
import type { Fact, Known } from './memory.ts';
import type { Item } from './types.ts';
import { T } from './types.ts';

type Test = (i: { name?: string; p: string; v: number; n: number }) => boolean;
const NEVER = new RegExp(rules.never), KEEP = rules.keep.map((k) => ({ ...k, jobs: new RegExp(k.jobs), item: new RegExp(k.item) })), DROP = board.drop as Record<string, string>;
/** Which board makes which machine. */
const BOARDS = new Map<string, string>(); for (const [id, p] of Object.entries(PROTOS)) if (p.board && PROTOS[p.board.makes] && !BOARDS.has(p.board.makes)) BOARDS.set(p.board.makes, id);
export const boardOf = (p: string) => BOARDS.get(p.replace(/^TelecomServerFilled.*/, 'TelecomServer'));
const LATHE = /^(Autolathe|Protolathe|CircuitImprinter|ExosuitFabricator|SecurityTechFab|MedicalTechFab|OreProcessor)/;
/** What can be cut out of a sheet with nothing but patience: what, the recipe, and from which sheet. */
const HAND: [RegExp, string, RegExp, string][] = [[/^PartRodMetal/, 'rods', /^SheetSteel/, 'steel'], [/^FloorTileItemSteel$/, 'tiles', /^SheetSteel/, 'steel'], [/^Gauze/, 'gauze', /^MaterialCloth/, 'cloth']];
const nameOf = (p: string) => (PROTOS[p]?.name ?? 'thing').toLowerCase();
const fits = (re: RegExp, p: string) => re.test(p) && !!PROTOS[p]?.item;

/** The fabricators they could use that make something of the sort, nearest first, and what to press. */
export function makers(m: Mind, re: RegExp, ok: Test = () => true): { f: { p: string; x: number; y: number; k: number }; id: string }[] {
  const out: { f: any; id: string; d: number }[] = []; const law = /Security|Warden|Detective/.test(m.body.job);
  for (const f of m.plan.find(LATHE)) {
    if (!PROTOS[f.p]?.lathe || m.missed.has(-f.k - 1e6) || !m.way.enters(m.placeOf(f.x, f.y) || f.area)) continue; let best = '', cost = Infinity;
    for (const id of canMake(f.p, m.learnt)) { const p = RECIPES[id].p; if (!fits(re, p) || !ok({ p, v: 4, n: 1 }) || (NEVER.test(p) && !law) || banned(p, m.body.job)) continue; const c = Object.values(costOf(f.p, id)).reduce((a, b) => a + b, 0); if (c < cost) { cost = c; best = id; } }
    if (best) out.push({ f, id: best, d: dist(m, f.x, f.y) + (m.plan.dept(f.area) === deptOf(m.body.job) ? 0 : 12) });
  }
  return out.sort((a, b) => a.d - b.d);
}
/** Somebody with a life to save does not stop to print a mug. */
const hurried = (m: Mind) => !!m.goal && (!!m.goal.urgent || m.stress > 70 || /^(treat|fire|carry|case|arrest|dead|evac|tank|selfheal|eat|drink|plot|slip|strike)/.test(m.goal.id));

/** Makes one, if there is any way they can. The last thing tried when something cannot be found. */
export function* craft(m: Mind, re: RegExp, ok?: Test, n = 1): Task<Item | null> {
  if (m.body.kind || m.caretaker || m.crafting) return null;
  for (const [what, id, from, name] of HAND) { if (!what.test(Object.keys(PROTOS).find((p) => fits(re, p) && what.test(p)) ?? '')) continue; m.crafting++; try { const s = yield* fetch(m, from, name); if (!s || !(yield* spare(m, from))) break; for (let i = 0; i < 4; i++) { yield* beat(m); if (!m.body.act({ t: 'build', id, x: m.f.x, y: m.f.y })) break; yield 4; yield* busy(m); } const got = yield* hold(m, re, ok); if (got) return got; } finally { m.crafting--; } }
  if (hurried(m)) return null; const l = makers(m, re, ok); if (!l.length || l[0].f && dist(m, l[0].f.x, l[0].f.y) > 70) return null;
  m.crafting++; try { for (const q of l.slice(0, 2)) { const got = yield* part(m, `Make ${nameOf(RECIPES[q.id].p)}`, atLathe(m, q.f, q.id, n)); if (got) return got; } } finally { m.crafting--; } return null;
}
const sheet = (m: Mind, k: string) => m.body.panel()?.kind === 'lathe' ? Object.fromEntries(m.body.panel()!.mats as [string, number][])[k] ?? 0 : 0;
function* open(m: Mind, f: { p: string; x: number; y: number }): Task<number> {
  if (!(yield* go(m, f.x, f.y, 1.3)) && !(yield* go(m, f.x, f.y, 1.7))) return 0; m.look(); const t = m.mem.all(LATHE).find((q) => Math.abs(q.x - f.x) < 0.6 && Math.abs(q.y - f.y) < 0.6); if (!t || t.s & (T.dark | T.broken)) return 0;
  yield* free(m); yield* beat(m); m.body.act({ t: 'tap', id: t.id }); yield 8; const p = m.body.panel(); if (p?.kind !== 'lathe') return 0; m.learnt = p.done as string[]; return p.power ? t.id : 0;
}
function* atLathe(m: Mind, f: { p: string; x: number; y: number; k: number }, id: string, n: number): Task<Item | null> {
  const skip = () => { m.missed.set(-f.k - 1e6, m.now); return null; }, R = RECIPES[id]; let t = yield* open(m, f); if (!t) return skip(); if (m.quiet(20) && m.dice(0.4)) m.tell(['make.go'], {});
  // Feed it first, if it is short of something.
  for (const [k, c] of Object.entries(costOf(f.p, id))) {
    for (let i = 0; i < 2 && sheet(m, k) < c * n; i++) { const s = MATS[k]?.sheet, of = s && PROTOS[s]?.stack?.type; if (!s || !of) return skip(); m.body.act({ t: 'close' }); const re = new RegExp(`^${s.replace(/\d+$/, '')}\\d*$`), got = yield* fetch(m, re, MATS[k].name.toLowerCase(), { near: (q) => Math.hypot(q.x - f.x, q.y - f.y) < 60 }); if (!got) { if (m.quiet(60)) m.tell(['make.short'], { what: MATS[k].name.toLowerCase() }, { ch: m.dept }); return skip(); } if (!(yield* go(m, f.x, f.y, 1.4)) || !(yield* hold(m, re))) return null; yield* beat(m); m.body.act({ t: 'tap', id: t }); yield 6; t = yield* open(m, f); if (!t) return null; }
    if (sheet(m, k) < c * n) return skip();
  }
  const near = (q: Known) => q.p === R.p && Math.hypot(q.x - f.x, q.y - f.y) < 2.2; m.look(); const before = new Set(lying(m, /./, near).map((q) => q.id));
  if (!m.body.act({ t: 'set', id: t, do: `make:${id}`, v: n })) return skip(); m.body.act({ t: 'close' }); m.done.push({ act: 'make', t: m.now });
  for (let i = 0; i < 40; i++) { yield* pause(m, i ? 2 : Math.min(30, R.s * n + 1)); m.look(); if (!PROTOS[R.p].item && m.mem.all(new RegExp(`^${R.p}$`)).some(near)) return null; const q = lying(m, /./, near).filter((q) => !before.has(q.id)); if (q.length >= n || (q.length && i > 12)) { const got = yield* pick(m, q[0]); if (got && m.quiet(25) && m.dice(0.3)) m.tell(['make.done'], {}); return got; } } return null;
}

/** Prints something too big to be picked up. */
export function* fabricate(m: Mind, id: string): Task<Item | null> { const f = m.plan.find(LATHE).filter((q) => PROTOS[q.p]?.lathe && !m.missed.has(-q.k - 1e6) && canMake(q.p, m.learnt).includes(id)).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))[0] ?? m.plan.find(/^ExosuitFabricator/)[0]; return f ? yield* atLathe(m, f, id, 1) : null; }

// ---- keeping the shelves filled --------------------------------------------------------
function shelves(m: Mind, add: Offer, B: BoardView | null | undefined) {
  if (m.stress > 50 || !m.can('restock')) return; const want = KEEP.find((k) => k.jobs.test(m.body.job) && m.can(`keep:${k.item.source}`) && m.plan.tiles.has(k.at) && m.way.enters(k.at) && lying(m, k.item, (t) => m.placeOf(t.x, t.y) === k.at).length < k.keep && makers(m, k.item).length > 0); if (!want) return;
  add({ id: 'restock', name: `Make ${want.name} for ${m.where(want.at)}`, score: 34 + m.trait('diligence') * 0.1, why: 'the shelf is nearly bare', cites: [duty(m)], run: (m) => part(m, 'Fill the shelf', (function* (): Task { m.rest(`keep:${want.item.source}`, 600); m.rest('restock', 200); if (!(yield* goTo(m, want.at))) return false; m.look(); const n = want.keep - lying(m, want.item, (t) => m.placeOf(t.x, t.y) === want.at).length; if (n <= 0) return true; yield* stowAll(m); const got = yield* craft(m, want.item, undefined, Math.min(3, n)); if (!got) return false; const spare = () => lying(m, new RegExp(`^${got.p}$`), (t) => dist(m, t.x, t.y) < 2.5 && m.placeOf(t.x, t.y) !== want.at)[0]; let c: Item | null = got; for (let i = 0; i < n && c; i++) { yield* stow(m, false); m.f = m.body.feel(); const s = spare(); c = s ? yield* pick(m, s) : null; } if (!(yield* goTo(m, want.at))) return false; for (let i = 0; i < n; i++) if (!(yield* hold(m, new RegExp(`^${got.p}$`))) || !(yield* place(m, [want.at]))) break; return true; })()), cool: 150 });
}

/** Furniture one person can put back with a single kind of material: which recipe, what, and how much. */
const SEATS = new Map(CRAFTS.filter((r) => r.tile && r.steps.length === 1 && r.steps[0].mat && !/Light|Barricade|Crate/.test(r.made)).map((r) => [r.made, r] as const));
// ---- putting things back ---------------------------------------------------------------
/** A machine that was there and is not. Noted by whoever sees it go, or who sees the gap. */
export function vacated(m: Mind, t: Known) { if (m.f.zombie || m.body.kind === 'ai' || !(boardOf(t.p) || t.p === 'Table' || SEATS.has(t.p)) || !m.plan.fixtures.some((f) => f.p === t.p && Math.abs(f.x - t.x) < 0.6 && Math.abs(f.y - t.y) < 0.6)) return; const f = m.mem.note('wreck', { what: t.p, x: t.x, y: t.y, area: m.placeOf(t.x, t.y), src: 'saw', sure: 100 }); if (f.n === 1 && !/Engineer|Technical/.test(m.body.job) && m.quiet(8)) m.tell(['wreck'], { what: nameOf(t.p), where: m.where(f.area) }, { ch: m.radio('Engineering', 'Common'), facts: ['wreck'] }); }
/** Looks a room over against the plan. */
export function gaps(m: Mind, area: string) { if (!m.lit || m.area !== area) return; for (const f of m.plan.fixtures) if (f.area === area && (boardOf(f.p) || f.p === 'Table' || SEATS.has(f.p)) && dist(m, f.x, f.y) < 6 && m.way.clear(m.f.x, m.f.y, f.x, f.y) && !m.mem.all(/./).some((t) => !PROTOS[t.p]?.item && Math.abs(t.x - f.x) < 0.6 && Math.abs(t.y - f.y) < 0.6)) m.mem.note('wreck', { what: f.p, x: f.x, y: f.y, area, src: 'saw', sure: 100 }); }
const stackRe = (k: string) => new RegExp(`^(${Object.entries(PROTOS).filter(([, p]) => p.item && p.stack?.type === k).map(([i]) => i).join('|') || '-'})$`), tagRe = (k: string, p: string) => new RegExp(`^(${Object.entries(PROTOS).filter(([i, q]) => q.item && (i === p || q.tags?.includes(k))).map(([i]) => i).join('|') || '-'})$`);
const WIRE = /^CableApc/, STEEL = /^SheetSteel/, DRIVER = /^Screwdriver/, GLASS = /^SheetGlass/;
const five = (n: number): Test => (i) => i.n >= n;
function* rebuild(m: Mind, f: Fact): Task {
  const p = f.what, where = m.where(f.area), at = (re: RegExp) => m.mem.all(re).find((t) => Math.abs(t.x - f.x) < 0.6 && Math.abs(t.y - f.y) < 0.6), standing = () => at(new RegExp(`^${p}$`)), fail = (part: string) => { if (m.quiet(40)) m.tell(['rebuild.stuck'], { what: nameOf(p), where, part }, { ch: m.dept }); return false; };
  if (m.quiet(12)) m.tell(['rebuild.go'], { what: nameOf(p), where }, { ch: m.dept }); m.mem.note('claim', { who: m.body.name, what: 'rebuild', area: f.area, src: 'felt' });
  if (p === 'Table') { const r = yield* fetch(m, /^PartRodMetal/, 'rods', { ok: five(2) }); if (!r) return fail('rods'); if (!has(m, STEEL)) { yield* stow(m, false); if (!(yield* fetch(m, STEEL, 'steel'))) return fail('steel'); } if (!(yield* go(m, f.x, f.y, 1.4))) return false; if (!(yield* hold(m, /^PartRodMetal/)) || !m.body.act({ t: 'build', id: 'frame', x: f.x, y: f.y })) return false; yield* busy(m); yield 6; m.look(); const t = at(/^TableFrame$/); if (!t || !(yield* hold(m, STEEL))) return false; m.body.act({ t: 'tap', id: t.id }); yield* busy(m); yield 6; m.look(); if (standing()) m.mem.drop(f); return true; }
  const easy = SEATS.get(p); if (easy) { const s = easy.steps[0], re = stackRe(s.mat!), ok = five(s.n!); if (!has(m, re, ok) && !(yield* fetch(m, re, stackWord(s.mat!), { ok }))) return fail(stackWord(s.mat!)); if (!(yield* go(m, f.x, f.y, 1.4))) return false; m.look(); if (standing()) { m.mem.drop(f); return true; } if (dist(m, f.x, f.y) < 0.9) { yield* beat(m); yield* go(m, f.x + (m.f.x < f.x ? -1.3 : 1.3), f.y, 0.35); m.look(); } if (!(yield* hold(m, re, ok)) || !m.body.act({ t: 'build', id: easy.id, x: f.x, y: f.y })) return false; yield* busy(m); yield 6; m.look(); if (!standing()) return false; m.mem.drop(f); m.done.push({ act: 'rebuild', t: m.now }); m.pride = Math.min(100, m.pride + 4); return true; }
  const B = boardOf(p); if (!B) { m.mem.drop(f); return false; } const need = PROTOS[B].board!, screen = !!need.screen, frame = screen ? /^ComputerFrame$/ : /^(Unfinished)?MachineFrame$/;
  m.look(); let b = (yield* hold(m, new RegExp(`^${B}$`))) ?? (yield* fetch(m, new RegExp(`^${B}$`), nameOf(B)));
  if (!b) { const front = lobby(m, deptOf(m.body.job)); if (front && !at(frame) && (yield* goTo(m, front))) { m.look(); b = yield* fetch(m, new RegExp(`^${B}$`), nameOf(B)); } } // it may have been brought round
  if (!b && !at(/^(MachineFrame|ComputerFrame)$/)) { const from = supplier(m, B); if (from) m.body.act({ t: 'board', do: 'ask', s: `p:${B}`, to: from }); return fail(`a ${nameOf(B)}`); }
  yield* stow(m, false); const kit: [RegExp, string, Test][] = [[WIRE, 'cable', five(screen ? 5 : 1)], [DRIVER, 'a screwdriver', () => true]]; if (!at(frame)) kit.unshift([STEEL, 'steel', five(5)]); if (screen) kit.push([GLASS, 'glass', five(2)]);
  for (const [re, name, ok] of kit) { if (has(m, re, ok)) continue; if (!(yield* fetch(m, re, name, { ok }))) return fail(name); yield* stow(m, false); }
  if (!(yield* go(m, f.x, f.y, 1.4)) && !(yield* go(m, f.x, f.y, 1.8))) return false; m.look(); if (standing()) { m.mem.drop(f); return true; }
  if (!at(frame)) { if (!(yield* hold(m, STEEL, five(5))) || !m.body.act({ t: 'build', id: screen ? 'frame-computer' : 'frame-machine', x: f.x, y: f.y })) return false; yield* busy(m); yield 6; m.look(); }
  const use = function* (re: RegExp, ok?: Test): Task { const t = at(frame); if (!t || !(yield* hold(m, re, ok))) return false; yield* beat(m); m.body.act({ t: 'tap', id: t.id }); yield* busy(m); yield 6; m.look(); return true; };
  if (screen) { for (let i = 0; i < 6 && at(frame); i++) { const s = m.body.examine(at(frame)!.id); if (!(yield* use(/needs a computer board/.test(s) ? new RegExp(`^${B}$`) : /cable/.test(s) ? WIRE : /glass/.test(s) ? GLASS : DRIVER))) return fail('something'); } }
  else {
    if (at(/^UnfinishedMachineFrame$/) && !(yield* use(WIRE))) return false; if (/needs a machine board/.test(m.body.examine(at(frame)?.id ?? 0)) && !(yield* use(new RegExp(`^${B}$`)))) return false;
    for (let i = 0; i < 14 && at(frame); i++) {
      const s = m.body.examine(at(frame)!.id); if (/Everything is in/.test(s)) { yield* use(DRIVER); continue; } const list = [...Object.keys(need.stacks).map((k) => ({ re: stackRe(k), name: stackWord(k) })), ...Object.entries(need.tags).map(([k, [, q]]) => ({ re: tagRe(k, q), name: nameOf(q) }))].filter((q) => new RegExp(`\\d ${esc(q.name)}`).test(s.toLowerCase())); const q = list[0]; if (!q) return fail('something');
      if (!has(m, q.re)) { if (!(yield* fetch(m, q.re, q.name))) return fail(q.name); if (!(yield* go(m, f.x, f.y, 1.5))) return false; m.look(); } if (!(yield* use(q.re))) return false;
    }
  }
  m.look(); if (at(frame)) return false; m.mem.drop(f); m.done.push({ act: 'rebuild', t: m.now }); m.pride = Math.min(100, m.pride + 12); m.tell(['rebuild.done'], { what: nameOf(p), where }, { ch: m.radio('Common') }); return true;
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), stackWord = (k: string) => { const p = Object.values(PROTOS).find((q) => q.item && q.stack?.type === k); return STACKS[k] ?? p?.name.toLowerCase() ?? k.toLowerCase(); };
const STACKS: Record<string, string> = Object.fromEntries(Object.entries(MATERIALS).map(([k, v]) => [k, v.name.toLowerCase()]));
/** Who runs a machine that could make this. */
export function supplier(m: Mind, p: string): string { for (const f of m.plan.find(LATHE)) { const d = m.plan.dept(m.placeOf(f.x, f.y) || f.area); if (d !== deptOf(m.body.job) && teamOf(m.body.job) && canMake(f.p, m.learnt).some((r) => RECIPES[r].p === p) && /^(Science|Engineering|Cargo|Security|Medical)$/.test(d)) return d; } return ''; }
const lobby = (m: Mind, d: string) => { const re = new RegExp(DROP[d] ?? '^$'); return [...m.plan.tiles.keys()].find((a) => re.test(a) && m.way.enters(a)) ?? ''; };

// ---- between departments ---------------------------------------------------------------
/** Send what is in their hand down the tubes, when that is shorter than walking. False with the thing still in hand, or at their feet, if it will not go. */
function* post(m: Mind, re: RegExp, dept: string): Task {
  const to = m.plan.find(/^MailingUnit/).find((f) => new RegExp(DROP[dept] ?? '^$').test(f.area)), from = m.plan.find(/^MailingUnit/).filter((f) => f !== to).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))[0]; if (!to || !from || dist(m, from.x, from.y) > dist(m, to.x, to.y) * 0.6) return false;
  const id = yield* reach(m, /^MailingUnit/, from); if (!id || !(yield* hold(m, re))) return false; m.body.act({ t: 'tap', id }); yield 8; if (active(m) && re.test(active(m)!.p)) return false; m.body.act({ t: 'tap', id }); yield 10;
  const b = (m.body.panel()?.btns as any[] | undefined)?.find((q) => q[0] === 'to' && q[3] === m.plan.nameOf(to.area)); if (b) { m.body.act({ t: 'set', id, do: 'to', v: b[1] }); yield 6; m.body.act({ t: 'set', id, do: 'flush' }); yield 6; }
  const left = (m.body.panel()?.rows as any[] | undefined)?.find((q) => q[0] === 'Inside')?.[1] !== 'Nothing'; if (left) { m.body.act({ t: 'set', id, do: 'empty' }); yield 8; } m.body.act({ t: 'close' }); return !left;
}
function* favour(m: Mind, q: { no: number; id: string; name: string; from: string }): Task {
  if (!m.body.act({ t: 'board', do: 'take', no: q.no })) return false; const slots = { dept: q.from, what: q.name }; if (m.quiet(15)) m.tell(['favour.go'], slots, { ch: m.dept }); const re = reOf(q.id); if (!re) return false;
  const got = yield* fetch(m, re, q.name); if (!got) { if (m.quiet(30)) m.tell(['favour.fail'], slots, { ch: m.dept }); return false; } yield* stow(m, false);
  if (yield* post(m, re, q.from)) { m.done.push({ act: 'favour', t: m.now }); m.tell(['favour.post'], slots, { ch: m.radio(q.from === 'Cargo' ? 'Supply' : q.from, 'Common') }); return true; } if (!has(m, re) && !(yield* fetch(m, re, q.name))) return false;
  const at = lobby(m, q.from); if (!at || !(yield* goTo(m, at))) return false; m.look(); const mine = deptOf(m.body.job), who = m.here.find((p) => !p.down && !p.dead && teamOf(p.job.replace(/ /g, '')) === q.from && !p.holds.some(Boolean)); if (!(yield* hold(m, re))) return false; m.done.push({ act: 'favour', t: m.now });
  m.tell(['favour.here'], { ...slots, dept: mine }, { quick: true }); if (who && (yield* hand(m, who.name, active(m)!.id))) return true; m.body.act({ t: 'drop' }); yield 5; return true;
}
/** The room feels it when two departments are not speaking. */
function moods(m: Mind, add: Offer, B: BoardView) {
  const D = B.dept, ties = B.ties.filter((t) => t.a === D || t.b === D), other = (t: { a: string; b: string }) => (t.a === D ? t.b : t.a), worst = ties.find((t) => t.n <= SOUR), best = ties.find((t) => t.n >= WARM), t = m.nature.trait, head = /Captain|Head|Chief|Director|Quartermaster/.test(m.body.job);
  if (m.now > 120 + ((m.body.id * 97) % 900) && m.can('gossip') && m.quiet(30) && m.here.some((p) => !p.down && Math.hypot(p.x - m.f.x, p.y - m.f.y) < 5)) { m.rest('gossip', m.r.range(900, 2200)); const q = m.dice(0.6) ? worst ?? best : best ?? worst; if (q && (q === worst ? t.temper : t.sociability) > 35) { const o = other(q); m.tell([q.why && m.dice(0.35) ? 'dept.why' : q === worst ? 'dept.sour' : 'dept.warm'], { dept: o, why: q.why }); } }
  if (worst) { const o = other(worst), at = lobby(m, o); if (at && (head || t.sociability > 60) && t.temper < 60) add({ id: 'peace', about: 'nobody', name: `Make peace with ${o}`, score: 27 + (head ? 10 : 0) + t.loyalty * 0.08, why: worst.why || 'enough is enough', cites: [duty(m)], kind: 'social', run: (m) => part(m, `Speak to ${o}`, (function* (): Task { if (!(yield* goTo(m, at))) return false; const ok = m.body.act({ t: 'board', do: 'thank', to: o }); m.tell(['dept.peace'], { dept: o }); yield* pause(m, 10); return ok; })()), cool: 700 });
    if (t.temper > 66 && !head) add({ id: 'grumble', about: 'nobody', name: `Have a word with ${o}`, score: 22 + t.temper * 0.12, why: worst.why || 'they started it', cites: [duty(m)], kind: 'social', run: (m) => part(m, `Complain to ${o}`, (function* (): Task { const a = at || m.area; if (!(yield* goTo(m, a))) return false; m.body.act({ t: 'board', do: 'complain', to: o }); m.tell(['dept.complain'], { dept: o }); yield* pause(m, 6); return true; })()), cool: 1100 }); }
  if (best && t.sociability + t.humour > 105) { const o = other(best), at = lobby(m, o), dept = D; if (at) add({ id: 'treats', about: 'nobody', name: `Take ${o} something nice`, score: 21 + t.sociability * 0.1 + m.bored * 0.1, why: best.why || 'they are good company', cites: [duty(m)], kind: 'social', run: (m) => part(m, 'Take them something', (function* (): Task { const f = yield* fetch(m, /^(Food(Snack|Donut|Cake.*Slice|Pie|BreadPlainSlice)|DrinkCan|DrinkColaCan|DrinkEnergy)/, 'something nice', { ok: (i) => i.v > 0 }); if (!f || !(yield* stow(m, false)) || !(yield* goTo(m, at)) || !(yield* hold(m, f.id))) return false; m.look(); m.tell(['dept.lunch'], { dept }, { quick: true }); m.body.act({ t: 'board', do: 'thank', to: o }); const who = m.here.find((p) => !p.down && !p.dead && !p.holds.some(Boolean)); if (who && (yield* hand(m, who.name, f.id))) return true; m.body.act({ t: 'drop' }); return true; })()), cool: 1000 }); }
}

export function works(m: Mind, add: Offer) { if (/^cell/.test(m.area) || trail(m) || menace(m)) return;
  if (m.body.kind || m.caretaker) return; const B = m.board(), t = m.nature.trait, j = m.body.job, eng = /Engineer|Technical/.test(j);
  if (eng && m.t % 60 === m.body.id % 60) gaps(m, m.area);
  const w = m.mem.of('wreck', 30).filter((f) => m.way.enters(f.area) && !m.mem.of('noair', 30).some((q) => q.area === f.area) && (eng || (deptOf(j) === m.plan.dept(f.area) && t.competence > 55)) && !m.mem.of('claim', 35).some((c) => c.what === 'rebuild' && c.who !== m.body.name && c.area === f.area && m.now - c.t < 150)).sort((a, b) => a.t - b.t)[0];
  if (w) { if (!w.what) add({ id: `survey:${w.area}`, name: `See what is wrecked in ${m.where(w.area)}`, score: 48, why: 'somebody reported it', cites: [w], run: (m) => part(m, 'Look it over', (function* (): Task { if (!(yield* goTo(m, w.area))) return false; m.look(); m.mem.drop(w); gaps(m, w.area); return true; })()), cool: 90 }); else add({ id: `rebuild:${w.area}`, name: `Rebuild the ${nameOf(w.what)} in ${m.where(w.area)}`, score: (eng ? 52 : 40) + t.diligence * 0.08 + (m.goal?.id === `rebuild:${w.area}` ? 14 : 0), why: 'it is gone', cites: [w], run: (m) => part(m, `Rebuild the ${nameOf(w.what)}`, rebuild(m, w)), cool: 120 }); }
  if (B?.keep && !m.has(B.keep) && m.now > 240 + (m.body.id * 31) % 500) { const it = B.keep; add({ id: 'keepsake', about: 'nobody', name: `Find ${/^[aeiou]/i.test(PROTOS[it].name) ? 'an' : 'a'} ${PROTOS[it].name} to take home`, score: 24 + m.bored * 0.2, why: 'something to show for the shift', cites: [duty(m)], kind: 'social', run: (m) => part(m, 'Find a keepsake', (function* (): Task { return !!(yield* fetch(m, new RegExp(`^${it}$`), PROTOS[it].name)) && (yield* stow(m, false)); })()), cool: 420 }); }
  shelves(m, add, B); if (!B?.dept) return; moods(m, add, B);
  const ask = B.asks.filter((q) => !q.done && q.to === B.dept && (!q.taken || q.taken === m.body.name) && m.can(`favour:${q.no}`))[0]; if (ask && m.f.hp < 2) { const tie = B.ties.find((x) => (x.a === ask.from && x.b === B.dept) || (x.b === ask.from && x.a === B.dept))?.n ?? 0; add({ id: `favour:${ask.no}`, about: lobby(m, ask.from), name: `Take ${ask.name} to ${ask.from}`, score: 40 + t.loyalty * 0.1 + tie * 0.18 + (ask.taken === m.body.name ? 12 : 0), why: `${ask.from} asked`, cites: [duty(m)], kind: 'help', run: (m) => part(m, `Help ${ask.from}`, favour(m, ask)), cool: 170 }); }
  // What does not turn up on its own has to be asked for.
  if (m.can('request') && m.now > 90 + (m.body.id * 53) % 420 && m.stress < 50) { m.rest('request', m.r.range(260, 620)); const l = ASKS.filter((q) => q.to.includes(B.dept) && !B.asks.some((x) => x.id === q.id && (x.from === B.dept || m.now - x.at < 700)) && !lying(m, new RegExp(q.re), (t) => m.plan.dept(m.placeOf(t.x, t.y)) === B.dept).length); if (l.length && m.dice(0.35 + t.diligence / 300)) { const q = m.r.pick(l), to = q.from.map((d) => ({ d, n: (B.ties.find((x) => (x.a === d && x.b === B.dept) || (x.b === d && x.a === B.dept))?.n ?? 0) + m.r.range(0, 40) })).sort((a, b) => b.n - a.n)[0]; m.body.act({ t: 'board', do: 'ask', s: q.id, to: to.d }); } }
}
/** News from the board. */
export function heardBoard(m: Mind, e: { from: string; to: string; what: string; how: string; by: string }) {
  const mine = deptOf(m.body.job); if (e.by === m.body.name) return; if (e.how === 'done' && mine === e.from) { m.mem.feel(e.by, { like: 6, trust: 5 }); m.stress = Math.max(5, m.stress - 2); if (m.dice(0.18) && m.quiet(12)) m.tell(['favour.thanks'], { dept: e.to }, { ch: m.dept, to: e.by }); }
  else if (e.how === 'missed' && mine === e.from && m.trait('temper') > 55 && m.dice(0.15) && m.quiet(20)) m.tell(['dept.sour'], { dept: e.to }, { ch: m.dept });
  else if (e.how === 'complain' && mine === e.to) { m.anger = Math.min(100, m.anger + m.trait('temper') / 8); if (m.dice(0.12) && m.quiet(20)) m.tell(['dept.sour'], { dept: e.from }, { ch: m.dept }); }
}
