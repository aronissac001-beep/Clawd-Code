// One bot's mind: senses in, memory, needs, a choice of what to do, a plan to do it, and
// reflexes that interrupt all of that. It can reach nothing but its Body (see types.ts).
import { freshTide, notice, ringside, vanished } from './tide.ts';
import { hostile, ready } from './sides.ts';
import { PROTOS, isSolid } from '../content.ts';
import rules from '../../content/ours/round.json' with { type: 'json' };
import { wallKindOf } from '../map.ts';
import { Rng } from '../rng.ts';
import { account, aware, eye, overBody } from './shift.ts';
import type { Orders } from './types.ts';
import type { Body, Feel, Heard, Item, Percepts, SeenBeast, SeenPerson } from './types.ts';
import { T } from './types.ts';
import { Way } from './plan.ts';
import type { Plan } from './plan.ts';
import { Memory } from './memory.ts';
import type { Fact } from './memory.ts';
import { FEELS, born, ties, ways } from './nature.ts';
import type { Nature, Trait } from './nature.ts';
import { Voice, SMALL } from './speech.ts';
import type { Act } from './speech.ts';
import { vacated } from './craft.ts';
import type { Gig, Night } from './gather.ts';
import type { BoardView } from './teams.ts';
import { goals } from './goals.ts';
import { listen, reads, openTalk, pipeUp } from './talk.ts';
import { deed, react, thank } from './banter.ts';
import type { Task } from './tasks.ts';
import { has as carries } from './tasks.ts';

/** Something worth doing, why, and which memories say so. */
export interface Goal { id: string; name: string; kind: string; score: number; why: string; cites: Fact[]; run: (m: Mind) => Task; cool?: number; urgent?: boolean; about?: string }
export interface Decision { t: number; goal: string; score: number; why: string; cites: { id: number; k: string; src: string }[]; beat: [string, number][] }
export interface Phrase { act: string; slots: Record<string, string>; facts: string[]; mood: string; style: string; to: string; line: string }
const HZ = 20;

export class Mind {
  body: Body; plan: Plan; way: Way; mem = new Memory(); r: Rng; nature: Nature; voice: Voice; caretaker: boolean;
  t = 0; now = 0; routed = -1; f!: Feel; here: SeenPerson[] = []; beasts: SeenBeast[] = []; crew: { n: string; j: string }[] = []; area = ''; lit = true;
  route: [number, number][] = []; run = false; arrived = false; brave = false;
  goal: Goal | null = null; task: Task | null = null; private wake = 0; steps: string[] = []; log: Decision[] = []; lastGoals: [string, number][] = [];
  /** Dishes tried this shift, and the next they have in mind. */ cooked = new Set<string>(); nextDish: unknown = null; ideaAt = 0;
  /** Holes closed on the last job. */ mended = 0;
  cool = new Map<string, number>(); own = new Map<number, Item & { in: number }>(); searched = false; missed = new Map<number, number>();
  /** Since when they have been behind doors that do not open for them. */ shutIn = 0; triedDoor = 0; /** Rock on every side, and no way round it. */ walledIn = false;
  /** Not backing off before this: the others are right beside them. */ bold = -1;
  /** The biggest pack they have faced lately. */ swarm = { t: -999, n: 0 };
  /** Where something gave them the creeps, and when. */ creeps: { t: number; area: string } | null = null;
  /** What they want, miss and are fed up with: tide.ts. */ tide = freshTide();
  stress = 10; bored = 0; pride = 50; anger = 0; lonely = 0; rested = 0; appetite = 0; thirst = 0;
  /** Which part of the last plan went wrong. */
  fell = ''; toast = ''; toastAt = -99; saying: { text: string; ch: string; at: number; act: string; ph?: Phrase; /** Whose PDA it goes to. */ to?: string } | null = null; spoke = -99; heardAt: number[] = []; first: boolean;
  /** Optional outside help with wording. It never decides anything; see server/wit.ts. */
  /** Optional second opinion on words the offline reader could not place. */
  static classify: ((text: string, done: (act: Act) => void) => boolean) | null = null;
  static phrase: ((p: Phrase, done: (text: string | null) => void) => void) | null = null;
  /** Secret orders, if any: known to them and nobody else. */
  orders: Orders | null = null; plotAt = 0; checked = -99; got: string[] = []; /** Where the loot is until it is time to go. */ stash: { item: string; x: number; y: number; area: string } | null = null; fails = new Map<string, number>(); bloodyAt = 0;
  /** People looked into and let go, bought off by, and the question they last put to somebody. */
  cleared = new Map<string, number>(); bought = new Set<string>(); asked: { who: string; t: number; area: string } | null = null; tally = new Map<string, number>(); halted: { by: string; t: number; run: boolean } | null = null; came = ''; alibi = '';
  /** Busy making something, so that making its parts does not go on for ever; and what the station has learnt to make, as last read. */ crafting = 0; learnt: string[] = []; private boardAt = -9; private seenBoard: BoardView | null = null;
  /** The department board, looked at every few seconds. */
  board(): BoardView | null { if (this.now - this.boardAt > 4) { this.boardAt = this.now + (this.body.id % 7) / 7; this.seenBoard = this.body.board?.() ?? null; } return this.seenBoard; }
  /** What they are at or running, what they have a mind to run, what there has been, and when they last asked people along. */ night: Night | null = null; gig: Gig | null = null; had = new Set<string>(); gigAt = -1; /** What has been said near them lately. */ aired = new Set<string>();
  done: { act: string; t: number }[] = []; talks = new Map<string, { n: number; t: number }>(); led = -99; private toldAt = new Map<string, number>(); offerAt = -1; order: Fact | null = null;

  constructor(body: Body, plan: Plan, seed: number, caretaker = false) {
    this.body = body; this.plan = plan; this.r = new Rng(seed); this.caretaker = caretaker; this.way = new Way(plan, body.access); this.keys = body.access;
    this.nature = born(this.r, body.job, body.name); this.voice = new Voice(this.r, this.nature.style, this.nature.character.say); this.voice.self = !caretaker; this.first = !caretaker;
    this.cool.set('engine', this.r.range(1, 14) - this.trait('diligence') / 25);
    this.appetite = this.r.range(500, 1300); this.thirst = this.r.range(260, 900); this.rested = this.r.range(-200, 100); if (caretaker) this.appetite = this.thirst = Infinity; // they only spend what is not theirs when they must
  }
  /** Back from being put away: whatever they were in the middle of is gone, and what it had them hold to with it. */
  /** Times they have had to play dead in a row, and when last. */ falls = 0; fellAt = -999;
  revive() { ways(this.nature); this.task = null; this.goal = null; this.steps = []; this.route = []; this.brave = false; this.crafting = 0; this.night = null; this.way.mending = this.way.burgle = this.way.last = false; }
  trait(t: Trait) { return this.nature.trait[t]; }
  dice(p: number) { return this.r.chance(p); }
  can(id: string) { return this.now >= (this.cool.get(id) ?? 0); }
  rest(id: string, sec: number) { this.cool.set(id, this.now + sec); }
  has(p: string) { return Object.values(this.f.worn).concat(this.f.hands.filter(Boolean) as Item[], [...this.own.values()]).some((i) => i.p === p); }
  count(k: string) { this.tally.set(k, (this.tally.get(k) ?? 0) + 1); }
  /** Decides where they will say they were. */
  tellLater(_: 'alibi') { this.alibi = this.r.pick(['bar', 'library', 'dorms', 'chapel', 'cargoLobby'].filter((a) => this.plan.tiles.has(a))) ?? ''; }
  account() { return account(this); }
  get speaking() { return !!this.saying; }

  // ---- the beat --------------------------------------------------------------------
  tick(t: number) {
    this.t = t; this.now = this.mem.now = t / HZ; const beat = t + this.body.id;
    if (!this.f || beat % 10 === 0) {
      this.f = this.body.feel(); if (this.f.state) { if (!this.f.up && this.f.gifts.some((g) => g.id === 'stasis') && this.can('stasis') && this.dice(0.2) && this.body.act({ t: 'power', s: 'stasis' })) { /* whatever killed them last time may still be sniffing about: lie still for longer each time */ this.falls = this.now - this.fellAt < 400 ? this.falls + 1 : 0; this.fellAt = this.now; this.rest('stasis', 45 * 2 ** Math.min(4, this.falls)); } this.halt(); this.here = []; this.beasts = []; return; }
      if (this.first) this.arrive();
      if (beat % 20 === 0 || this.stress > 45 || this.here.length > 1) this.look();
      if (!this.f.zombie && this.reflex()) return;
    }
    if (this.f.state) return;
    if (this.saying && t >= this.saying.at) this.speak();
    if (this.route.length) this.walk();
    else if (this.task && t >= this.wake) this.step();
    if (beat % 20 === 5 && !this.f.down) this.think();
    if (beat % 600 === 300) this.settle();
  }
  /** Runs the plan until it next needs to wait. */
  private step() {
    this.f = this.body.feel(); if (this.f.down || this.f.state) return;
    let r: IteratorResult<number | void, boolean>; try { r = this.task!.next(); } catch (e) { this.finish(false); throw e; }
    if (r.done) this.finish(r.value); else this.wake = this.t + Math.max(1, r.value ?? 5);
  }
  private finish(ok: boolean) {
    const g = this.goal; this.task = null; this.steps.length = 0; this.route = []; this.goal = null; if (!g) return; if (ok) this.count(g.name);
    this.rest(g.id, ok ? g.cool ?? 15 : /^(evac|flee|run|suitout)$/.test(g.id) ? 2 : /* nobody gives up on getting out alive */ g.id.startsWith('treat') ? 20 : Math.max(45, (g.cool ?? 15) * 1.5)); if (g.kind === 'duty') this.pride = Math.max(0, Math.min(100, this.pride + (ok ? 3 : -4)));
  }
  halt() { const t = this.task; this.task = null; this.goal = null; this.route = []; this.steps.length = 0; t?.return(false); }

  /** What everybody starts a shift with: the crew list, their duties and old acquaintances. */
  private arrive() {
    this.first = false; if (!this.caretaker) this.orders = this.body.orders(); this.crew = this.body.crew(); for (const c of this.crew) if (c.n !== this.body.name) this.mem.of_(c.n).job = c.j;
    for (const t of ties(this.body.name, this.crew.map((c) => c.n))) { const o = this.mem.of_(t.name); o.tie = t.tie; this.mem.feel(t.name, FEELS[t.tie]); }
    this.mem.note('job', { what: this.body.job, src: 'read', by: 'the job sheet' });
    this.mem.note('machine', { what: 'engine', s: 'cold', src: 'read', by: 'the handover note', sure: 100, v: 0 });
  }
  private settle() {
    const m = 0.5; this.mem.settle(m, this.trait('temper')); this.stress = Math.max(5, this.stress - 9); this.anger = Math.max(0, this.anger - 7 + this.trait('temper') / 25);
    if (this.nature.has('forgives')) for (const o of this.mem.people.values()) o.grudge = Math.max(0, o.grudge - 20); this.bored = Math.min(100, this.bored + (this.goal?.kind === 'duty' ? 1 : 5)); this.lonely = Math.min(100, this.lonely + this.trait('sociability') / 20);
    if (this.f.music) { this.stress = Math.max(5, this.stress - 6); this.bored = Math.max(0, this.bored - 12); this.lonely = Math.max(0, this.lonely - 6); }
    for (const [id, t] of this.missed) if (this.now - t > 180) this.missed.delete(id); if (this.nature.has('forgets')) for (const f of [...this.mem.facts.values()]) if (!/^(job|shuttle|orders)$/.test(f.k) && this.dice(0.04)) this.mem.drop(f); /* nobody forgets the way home */
  }

  // ---- senses -----------------------------------------------------------------------
  private keys: string[];
  look(): Percepts {
    if (this.body.access !== this.keys) { this.keys = this.body.access; this.way.regrant(this.keys); }
    const p = this.body.sense(), m = this.mem, [x, y] = [this.f.x, this.f.y]; this.lit = p.lit; const at = this.plan.areaAt(x, y) || this.area; this.way.inside = this.f.cuffed ? -1 : rules.latch.findIndex((l) => l.inside.includes(at)); if (at !== this.area && !/^hall|^maint/.test(this.area)) this.came = this.area; this.area = at;
    this.here = p.people; if (this.nature.has('faceblind')) for (const q of this.here) if (!q.job) q.name = 'Someone';
    for (const q of p.people) {
      if (q.zombie) { // whoever that was, it is not them any more
        if (this.f.zombie) continue; const a = this.plan.areaAt(q.x, q.y) || this.area, f = m.note('undead', { who: q.name, x: q.x, y: q.y, area: a, src: 'saw', s: q.dead ? 'dead' : q.out ? 'out' : 'up', v: q.id }); if (f.n === 1) this.shock(30); for (const k of ['dead', 'hurt', 'person', 'wanted']) { const o = m.has(k, q.name, '', 0); if (o) m.drop(o); } continue;
      }
      const area = this.plan.areaAt(q.x, q.y); if (this.f.zombie) { m.met(q, area, 'warm'); continue; } const bad = hostile(this, q); if (bad) { m.met(q, area, 'armed'); if (!q.dead && !q.out) { const f = m.note('beast', { who: bad, what: bad === 'cyborg' ? 'hostile cyborg' : bad, x: q.x, y: q.y, area, src: 'saw', s: 'up', v: q.id }); if (f.n === 1) this.shock(30); } continue; } eye(this, q, area); const doing = q.dead ? 'dead' : q.out ? 'out cold' : q.down ? 'on the floor' : q.holds[0] ? `holding ${PROTOS[q.holds[0]]?.name ?? 'something'}` : q.seated ? 'sitting' : 'walking about';
      if (q.name !== 'Someone' && q.name !== 'Unknown') m.met(q, area, doing); notice(this, q, area);
      if (q.metal) { if (q.dead || q.out || q.dented) m.note('scrap', { who: q.name, x: q.x, y: q.y, area, src: 'saw', s: q.dead || q.out ? 'out' : 'dented' }); else { const s = m.has('scrap', q.name, '', 1); if (s) m.drop(s); } continue; }
      if (q.dead) { const f = m.note('dead', { who: q.name, x: q.x, y: q.y, area, src: 'saw', v: q.id }); if (q.rotten) f.s = 'rotten'; if (f.n === 1) { this.shock(25); overBody(this, q); } const h = m.has('hurt', q.name); if (h) m.drop(h); }
      else if (q.out || q.bleeding || q.fire) { const f = m.note('hurt', { who: q.name, x: q.x, y: q.y, area, src: 'saw', v: q.id, s: q.out ? 'out' : 'bleeding' }); if (f.n === 1) this.shock(q.out ? 14 : 5); }
      else { const h = m.has('hurt', q.name, '', 5); if (h && this.now - h.t > 8 && !this.goal?.id.startsWith('treat')) m.drop(h); const d = m.has('dead', q.name, '', 5); if (d) m.drop(d); }
      if (q.gone?.length && !q.dead && q.name !== 'Unknown' && q.name !== 'Someone') { const f = m.note('case', { who: q.name, what: 'limb', s: q.gone[0], x: q.x, y: q.y, area, src: 'saw' }); if (f.n === 1) this.shock(18); } else { const h = m.has('case', q.name, 'limb', 0); if (h && !q.gone?.length) m.drop(h); }
      if (q.fire) m.note('fire', { what: 'someone burning', x: q.x, y: q.y, area, src: 'saw' });
    }
    this.beasts = p.beasts; for (const q of p.beasts) if (q.wild && !this.f.zombie) { const f = m.note('beast', { who: q.kind, what: q.what, x: q.x, y: q.y, area: this.plan.areaAt(q.x, q.y) || this.area, src: 'saw', s: q.dead ? 'dead' : 'up', v: q.id }); if (f.n === 1 && !q.dead) this.shock(q.tough > 150 ? 26 : 12); }
    const darkIn = new Map<string, number>();
    for (const t of p.things) {
      const was = m.things.get(t.id); if (was && !PROTOS[t.p]?.item && (Math.floor(was.x) !== Math.floor(t.x) || Math.floor(was.y) !== Math.floor(t.y))) this.way.forget(Math.floor(was.y) * this.plan.w + Math.floor(was.x)); // it was moved, so where it stood is clear
      m.see(t); const d = PROTOS[t.p]; if (!d || d.door) continue; const k = Math.floor(t.y) * this.plan.w + Math.floor(t.x);
      if (!d.item && isSolid(d) && this.plan.base[k]) this.way.learn(k, t.s & T.open ? 1 : /^Crate/.test(t.p) ? 6 : 0, this.now + (/^Crate/.test(t.p) ? 25 : 150));
      if (d.power && !/^(APC|SMES|Sub)/.test(t.p)) { const a = this.placeOf(t.x, t.y); darkIn.set(a, Math.max(darkIn.get(a) ?? 0, t.s & T.dark ? 1 : 2)); }
      if (t.p === 'Puddle') m.note('mess', { x: t.x, y: t.y, area: this.plan.areaAt(t.x, t.y), src: 'saw', s: t.s & T.slick ? 'slippery' : 'small', v: t.id });
    }
    for (const [a, v] of darkIn) if (a) { const f = m.of('dark', 1).find((q) => q.area === a); if (v === 1) { const [px, py] = this.plan.middle(a), n = m.note('dark', { area: a, x: px, y: py, src: 'saw' }); if (n.n === 1) this.shock(6); } else if (f) m.drop(f); }
    for (const id of p.gone) { const t = m.things.get(id); if (t && PROTOS[t.p]?.item) vanished(this, t); if (t && !PROTOS[t.p]?.item) vacated(this, t); if (t && !PROTOS[t.p]?.item) this.way.forget(Math.floor(t.y) * this.plan.w + Math.floor(t.x)); m.lose(id); }
    for (const t of p.tiles) this.fabric(t);
    this.way.hot.clear(); this.way.thin.clear(); for (const q of ['fire', 'heat', 'noair', 'breach']) for (const f of this.mem.of(q, q === 'fire' ? 30 : 25)) if (f.area && this.now - f.t < (q === 'fire' || q === 'heat' ? 120 : 540)) ((q === 'breach' && /^(told|heard)$/.test(f.src) && this.now - f.t > 240) || (q === 'noair' && (f.s === 'thin' || (!this.plan.maint(f.area) && (this.now - f.t > (f.s === 'bad' && f.src === 'felt' && !/Hardsuit|SuitEmergency|SuitSpaceNinja/.test(this.f.worn.outer?.p ?? '') ? 300 : 120) /* once is enough, without a suit */ || (!f.s && f.src !== 'felt'))))) ? this.way.thin : this.way.hot).add(this.plan.map.areas.findIndex((a) => a.id === f.area) + 1);
    if (!ready(this)) for (const f of this.mem.of('beast', 40)) if (f.area && f.s !== 'dead' && /^(dragon|ratKing|bear)$/.test(f.who) && this.now - f.t < 150) this.way.hot.add(this.plan.map.areas.findIndex((a) => a.id === f.area) + 1);
    if (p.fire.length) p.fire = p.fire.filter((k) => !this.plan.map.areas[this.plan.map.area[k] - 1]?.tank); // what burns behind that glass is meant to
    if (p.fire.length) { for (const k of p.fire) for (const o of [0, 1, -1, this.plan.w, -this.plan.w]) this.way.hazard.set(k + o, this.now + 9); const k = p.fire[0], fx = (k % this.plan.w) + 0.5, fy = Math.floor(k / this.plan.w) + 0.5, f = m.note('fire', { x: fx, y: fy, area: this.placeOf(fx, fy), src: 'saw', v: p.fire.length }); if (f.n === 1) this.shock(25); }
    else { const f = m.of('fire', 1).find((q) => q.area === this.area && this.now - q.t > 6); if (f && Math.hypot(f.x - x, f.y - y) < 6 && this.lit) m.drop(f); }
    for (const e of p.events) {
      if (e.k === 'told') { this.toast = e.text; this.toastAt = this.now; if (/^You slip on/.test(e.text)) this.wary = this.now + 90; thank(this, e.text); }
      else if (e.k === 'emote') { if (/^(coughs|sneezes)\.$/.test(e.text) && /Medical|Paramedic/.test(this.body.job) && e.who !== this.body.name) this.mem.note('case', { who: e.who, what: 'ill', src: 'heard', area: this.area }); react(this, e); }
      else if (e.k === 'news' || e.k === 'record' || e.k === 'orders' || e.k === 'took' || e.k === 'cell') aware(this, e);
      else if (e.k === 'hit' && e.id !== this.body.id) {
        if (!e.by || e.by === e.who || (this.mem.has('event', '', 'doom', 0) && this.crew.some((q) => q.n === e.who && q.j === 'StationAi'))) continue; const area = this.area, f = m.note('attack', { who: e.by, what: e.who, x, y, area, src: 'saw' }); if (f.n === 1) this.shock(18); ringside(this, e.by, e.who);
        const o = m.of_(e.who); m.feel(e.by, { trust: -14, suspect: 18, fear: 22 - this.trait('bravery') / 6, like: o.like > 60 ? -20 : -8 });
      }
      else if (e.k === 'noise' && /explosion|glass_break|smash|gunshot|shotgun|metal_break|wind/.test(e.s)) { m.note('noise', { what: e.s, x: e.x, y: e.y, area: this.placeOf(e.x, e.y), src: 'heard', sure: 70 }); if (this.nature.has('jumpy')) this.shock(12); }
    }
    return p;
  }
  shock(n: number) { this.stress = Math.min(100, this.stress + n * (1.4 - this.trait('bravery') / 130)); }
  /** The door they are standing at, if it is one that will not move by itself. */
  placeOf(x: number, y: number) { for (const [a, b] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0], [0, 2], [0, -2], [2, 0], [-2, 0]]) { const p = this.plan.areaAt(x + a, y + b); if (p) return p; } return ''; }
  /** A tile that is not as drawn: a hole, a missing wall, a cut cable, or something put right again. */
  private fabric(t: Percepts['tiles'][number]) {
    const { plan, mem: m } = this, map = plan.map, old = m.tiles.get(t.k), wall = map.walls[map.wall[t.k] - 1] ?? '', tight = (w: string) => { const v = wallKindOf(w || undefined); return v === 1 || v === 2; };
    m.tiles.set(t.k, { ...t, t: this.now }); if (!old || old.wall !== t.wall || !old.floor !== !t.floor || t.floor === 'Lattice') this.way.tile(t);
    const x = (t.k % plan.w) + 0.5, y = Math.floor(t.k / plan.w) + 0.5, area = this.placeOf(x, y), worse = (map.floor[t.k] && !t.floor) || (map.floor[t.k] && t.floor === 'Lattice' && !plan.bare(t.k)) || (tight(wall) && !tight(t.wall));
    if (worse) { const outside = [1, -1, plan.w, -plan.w].some((o) => !map.floor[t.k + o]) || !t.floor || t.floor === 'Lattice'; const f = m.note(outside ? 'breach' : 'broken', { area, x, y, src: 'saw', v: t.k }); if (f.n === 1) this.shock(outside ? 25 : 6); }
    else if (old) for (const k of ['breach', 'broken']) for (const f of m.of(k, 1)) if (f.area === area && !this.damage(area, k === 'breach').length) m.drop(f);
  }
  /** Tiles near a room that they have seen to be wrong. */
  damage(area: string, hull = true): number[] {
    const map = this.plan.map, out: number[] = [];
    for (const t of this.mem.tiles.values()) {
      const want = wallKindOf(map.walls[map.wall[t.k] - 1]), have = wallKindOf(t.wall || undefined), hole = !!map.floor[t.k] && (!t.floor || (t.floor === 'Lattice' && !this.plan.bare(t.k)));
      if (!hole && !((want === 1 || want === 2) && have !== 1 && have !== 2)) continue; const x = t.k % this.plan.w, y = Math.floor(t.k / this.plan.w);
      if (!area || this.placeOf(x + 0.5, y + 0.5) === area) out.push(t.k);
    }
    void hull; return out;
  }

  // ---- reflexes ----------------------------------------------------------------------
  private maskAt = -99; private calledAt = -999; private hitSeen = -99;
  private reflex(): boolean {
    const f = this.f, al = f.alerts;
    // Out of the flames first: rolling about in a burning room, however good the suit, only lights them again.
    const amid = [0, 1, -1, this.plan.w, -this.plan.w].some((o) => this.way.risky(Math.floor(f.y) * this.plan.w + Math.floor(f.x) + o, this.now));
    if (al.includes('fire') && !f.down && !al.includes('swelter') && !amid) { this.mem.note('need', { what: 'on fire', src: 'felt' }); this.halt(); this.body.act({ t: 'roll' }); return true; }
    if (f.inside) { if (this.t % 40 < 10) this.body.walk(127, 0, false); return true; }
    // Air that burns to breathe, flames or none: keep out of there for a while.
    if (al.includes('swelter')) { const n = this.mem.note('heat', { area: this.area, x: f.x, y: f.y, src: 'felt' }); n.t = this.now; } else { const n = this.mem.of('heat', 1).find((q) => q.area === this.area && this.now - q.t > 3); if (n) this.mem.drop(n); }
    const air = al.includes('breath') || al.includes('toxin') || al.includes('lowpressure') || al.includes('lowpressure2');
    if (air) {
      const n = this.mem.note('noair', { area: this.area, x: f.x, y: f.y, src: 'felt' }); if (al.includes('lowpressure2') || al.includes('toxin')) { n.s = 'bad'; n.v = this.now; } else if (n.s !== 'bad' || this.now - n.v > 90) n.s = 'thin'; /* the last breath on the way out does not make it better */ if (n.n === 1) this.shock(20);
      if (!al.includes('internals') && this.now - this.maskAt > 12) { this.maskAt = this.now; this.dress(); }
      if (n.n > 1 && this.now - n.t > 1) n.t = this.now;
    } else if (al.includes('internals') && !this.brave && this.orders?.k !== 'ninja' && this.now - this.maskAt > 25 && !/^(breach|air|fire)/.test(this.goal?.id ?? '')) { this.maskAt = this.now; this.body.act({ t: 'internals' }); }
    // Told of a hole right where they are, and breathing perfectly well: so much for that, and for whoever said so.
    if (!air && !al.includes('internals') && !al.includes('bitter') && this.t % 40 < 10 && !/Engineer|Atmos/.test(this.body.job)) for (const q of this.mem.of('breach', 1)) if (q.area === this.area && /^(told|heard)$/.test(q.src) && this.now - q.t > 9) { this.mem.drop(q); if (q.by && q.by !== 'somebody') this.mem.feel(q.by, { trust: -7 }); }
    if (!air && !al.includes('internals') && this.t % 40 < 10) { const n = this.mem.of('noair', 1).find((q) => q.area === this.area && this.now - q.t > 8); if (n && !f.alerts.includes('bitter')) this.mem.drop(n); }
    if (f.foe && this.now - this.hitSeen > 3) {
      this.hitSeen = this.now; const w = this.mem.note('attack', { who: f.foe, what: this.body.name, x: f.x, y: f.y, area: this.area, src: 'felt' }); this.shock(w.n === 1 ? 25 : 8);
      this.mem.feel(f.foe, { trust: -30, like: -25, fear: 30 - this.trait('bravery') / 5, suspect: 30, grudge: 15 + this.trait('temper') / 3 }); deed(this, f.foe, 'hit'); this.anger = Math.min(100, this.anger + this.trait('temper') / 4);
    }
    if (this.nature.has('clumsy') && this.route.length > 4 && (this.run || this.stress > 40) && f.hands[f.active] && this.dice(0.012)) { this.body.act({ t: 'drop' }); if (this.quiet(10)) this.tell(['oops']); this.halt(); }
    // Shout for help once, in the words of whatever is wrong.
    if (f.alerts.includes('snag') && !f.down && !f.cuffed && !f.foe && this.t % HZ === 0) this.body.act({ t: 'resist' });
    if (f.alerts.includes('held') && !f.down && this.t % HZ === 0 && !(f.cuffed && !f.foe)) this.body.act({ t: 'resist' });
    if ((air || f.foe) && this.now - this.calledAt > 45) { this.calledAt = this.now; const where = this.where(); this.tell(f.foe ? ['attack.me'] : ['noair'], { who: f.foe, where }, { ch: this.radio('Common'), quick: true }); }
    return false;
  }
  /** Mask and tank from the survival box everyone is issued. */
  dress() {
    const b = this.body; this.f = b.feel(); this.maskAt = this.now; const f = this.f; let mask = f.worn.mask && PROTOS[f.worn.mask.p]?.breath ? f.worn.mask : undefined, full = (i: Item | null) => !!i && !!PROTOS[i.p]?.tank && i.v > 0, spent = Object.entries(f.worn).find(([, i]) => PROTOS[i.p]?.tank && !i.v), tank = Object.values(f.worn).find(full) ?? f.hands.find(full) ?? undefined;
    if (!mask || !tank) { this.rummage(); for (const i of this.own.values()) { if (!mask && PROTOS[i.p]?.breath && PROTOS[i.p].clothing?.slots.includes('mask')) mask = i; if (!tank && full(i)) tank = i; } }
    if (tank && spent && !Object.values(f.worn).some((i) => i.id === tank!.id)) { b.act({ t: 'move', id: spent[1].id, to: { k: 'floor', x: f.x, y: f.y } }); delete f.worn[spent[0]]; }
    if (mask && f.worn.mask?.id !== mask.id) { if (f.worn.mask) b.act({ t: 'move', id: f.worn.mask.id, to: { k: 'floor', x: f.x, y: f.y } }); b.act({ t: 'move', id: mask.id, to: { k: 'slot', s: 'mask' } }); }
    if (tank && !Object.values(f.worn).some((i) => i.id === tank!.id)) { const s = ['suitstorage', 'pocket1', 'pocket2', 'belt'].find((q) => !f.worn[q] && b.act({ t: 'move', id: tank!.id, to: { k: 'slot', s: q } })); if (!s) b.act({ t: 'move', id: tank.id, to: { k: 'hand', i: f.hands[0] ? 1 : 0 } }); }
    if (tank && !b.feel().alerts.includes('internals')) b.act({ t: 'internals' });
  }
  /** How much air is left in the best tank they carry, in quarters. */
  air() { if (this.body.kind) return 99; let n = 0; const on = [...Object.values(this.f.worn), ...this.f.hands]; for (const i of [...on, ...[...this.own.values()].filter((q) => !on.some((w) => w?.id === q.id))]) if (i && PROTOS[i.p]?.tank) n = Math.max(n, i.v); return n; }
  /** Goes through their own bags so they know what they are carrying. */
  rummage() {
    this.own.clear(); this.searched = true; const go = (id: number, deep: number) => { for (const i of this.body.open(id) ?? []) { this.own.set(i.id, { ...i, in: id }); if (deep < 2 && PROTOS[i.p]?.storage) go(i.id, deep + 1); } };
    for (const [s, i] of Object.entries(this.f.worn)) if (s !== 'id' && PROTOS[i.p]?.storage) go(i.id, 0); for (const i of this.f.hands) if (i && PROTOS[i.p]?.storage) go(i.id, 0); this.body.act({ t: 'close' });
  }

  // ---- walking ------------------------------------------------------------------------
  /** Stopping to talk: with whom, until when, and how much of it there has been lately. */ private heed = { who: '', until: -99, spent: 0, since: -999, seen: -99 };
  /** Somebody spoke to them face to face. They stop for it, within reason. */
  listen(who: string, secs: number) { const h = this.heed; if (this.now - h.since > 180) { h.spent = 0; h.since = this.now; } h.who = who; h.seen = this.now; const add = Math.min(secs, 45 - h.spent); if (add <= 0) return; h.spent += add; h.until = Math.max(h.until, this.now + add); if (this.f && !this.f.state) this.look(); /* and look round to see who it is */ }
  private stopped(): boolean {
    const h = this.heed; if (this.now >= h.until) return false; const p = this.here.find((q) => q.name === h.who && !q.down && !q.dead), [x, y] = this.body.pos(), d = p ? Math.hypot(p.x - x, p.y - y) : 99; if (p) h.seen = this.now;
    if ((p ? d > 6 : this.now - h.seen > 1.5) || this.run || this.brave || this.f.foe || this.f.hp > 2 || this.stress > 80 || this.goal?.urgent || /^(evac|flee|dead:)/.test(this.goal?.id ?? '')) { h.until = -99; return false; }
    if (this.t % 10 === 0 && p && d > 0.3) { const k = 2 / d; this.body.walk(Math.round((p.x - x) * k), Math.round((p.y - y) * k), false); } /* turned towards them */ return true;
  }
  /** Having just gone over once, they watch the floor for a while and take the wet bits at a walk. */
  private wary = -99;
  private wet(x: number, y: number): boolean { if (this.now >= this.wary) return false; for (const t of this.mem.things.values()) if (Math.abs(t.x - x) < 1.6 && Math.abs(t.y - y) < 1.6 && (t.p === 'Puddle' ? t.s & T.slick : PROTOS[t.p]?.slip)) return true; return false; }
  private lx = 0; private ly = 0; private still = 0; blockedBy = 0; why = '';
  private walk() {
    const [x, y] = this.body.pos(), [gx, gy] = this.route[0], dx = gx - x, dy = gy - y, d = Math.hypot(dx, dy); if (this.f.down || this.stopped()) return;
    if (d < (this.route.length > 1 ? 0.3 : 0.14)) { this.route.shift(); if (!this.route.length) { this.arrived = true; this.wake = this.t; } return; }
    const k = 127 / Math.max(Math.abs(dx), Math.abs(dy)); this.body.walk(Math.round(dx * k), Math.round(dy * k), (this.run || this.route.length > 9) && d > 0.35 && !this.wet(x, y));
    if (Math.hypot(x - this.lx, y - this.ly) > 0.06) { this.lx = x; this.ly = y; this.still = 0; return; }
    if (++this.still < 34) return; this.still = 0;
    // Something is in the way. What they were just told says what.
    const q = Math.floor(gy) * this.plan.w + Math.floor(gx), said = this.now - this.toastAt < 4 ? this.toast : ''; for (const e of this.body.sense().events) if (e.k === 'told') { this.toast = e.text; this.toastAt = this.now; if (/^You slip on/.test(e.text)) this.wary = this.now + 90; }
    const why = said || (this.now - this.toastAt < 4 ? this.toast : ''); this.blockedBy = q; this.why = /denied|bolted/.test(why) ? 'locked' : /No power/.test(why) ? 'dead' : /Danger/.test(why) ? 'danger' : /welded/.test(why) ? 'welded' : 'stuck';
    this.way.learn(q, 0, this.now + (this.why === 'locked' ? (this.way.burgle ? 1 : /bolted/.test(why) ? 60 : 1e9) : this.why === 'welded' ? 300 : this.why === 'stuck' ? 12 : 40)); if (/dead|danger/.test(this.why)) this.way.sealed.set(q, this.now + 240); this.route = []; this.arrived = false; this.wake = this.t;
  }

  private aimAt = -9; private aimed = 'chest';
  /** Hits somebody, minding where: hot heads go for the head, careful ones for the hand with the weapon in it, and whoever is paid to stop people for the legs. */
  strike(i: Extract<Parameters<Body['act']>[0], { t: 'hit' }>): boolean {
    if (this.now - this.aimAt > 7) { this.aimAt = this.now; const p = this.here.find((q) => q.id === i.id); if (p) {
      const armed = p.holds.length > 0 && !p.gone?.includes('right arm'), z = p.down || p.out ? 'chest' : /Security|Warden|Detective/.test(this.body.job) && this.dice(0.35) ? this.r.pick(['legR', 'legL']) : armed && this.dice(this.trait('competence') / 200) ? this.r.pick(['armR', 'armL']) : this.dice(this.trait('temper') / 250) ? 'head' : 'chest';
      if (z !== this.aimed && this.body.act({ t: 'zone', z })) this.aimed = z; } } return this.body.act(i);
  }

  // ---- choosing ----------------------------------------------------------------------
  private think() {
    if (!this.f.zombie) pipeUp(this);
    if (this.task && this.t % 40 < 20 && this.stress < 40 && !this.beasts.some((b) => b.wild && !b.dead)) return; // busy people look up less often
    let list = goals(this); if (this.f.hp >= 3 && !this.body.kind) list = list.filter((g) => g.urgent || !/^(duty|help)$/.test(g.kind)); /* nobody reads a gauge holding their insides in */ if (!list.length) return; const cur = this.goal; for (const g of list) if (!g.urgent) g.score += this.r.range(-2, 2) * (1.2 - this.trait('competence') / 100);
    list.sort((a, b) => b.score - a.score); this.lastGoals = list.slice(0, 6).map((g) => [g.name, Math.round(g.score)]);
    const best = list[0], same = cur && list.find((g) => g.id === cur.id); if (same) cur!.score = same.score; else if (cur) cur.score *= 0.985;
    if (cur && (best.id === cur.id || (best.score < cur.score * 1.2 + 8 && !((best.id === 'flee' || /^dead:(fight|run)$/.test(best.id)) && cur.score < 110)))) return;
    if (best.score < 12) return; this.start(best);
  }
  start(g: Goal) {
    if (this.task) { const old = this.goal; this.halt(); if (old) this.rest(old.id, /rest|social|look|friend/.test(old.kind) ? (old.cool ?? 20) * 0.5 : 4); }
    this.goal = g; this.log.push({ t: this.now, goal: g.name, score: Math.round(g.score), why: g.why, cites: g.cites.map((f) => ({ id: f.id, k: f.k, src: f.src })), beat: this.lastGoals }); if (this.log.length > 60) this.log.shift();
    this.fell = ''; this.task = g.run(this); this.wake = this.t; if (g.kind !== 'rest') this.bored = Math.max(0, this.bored - 8);
  }

  // ---- speaking ----------------------------------------------------------------------
  hear(h: Heard) { if (this.f?.state || this.f?.zombie || this.first) return; this.heardAt.push(this.now); if (this.heardAt.length > 8) this.heardAt.shift(); this.voice.heard(h.text); listen(this, h); }
  read(h: Heard) { if (!this.f?.state && !this.first) reads(this, h); }
  where(id = this.area) { const n = this.plan.nameOf(id); return n === 'outside' ? 'outside' : n; }
  /** The channel to use: a department's own if they have it, otherwise everyone's, otherwise their own voice. */
  radio(...want: string[]) { for (const c of want) if (this.f.channels.includes(c)) return c; return this.f.channels.includes('Common') ? 'Common' : 'local'; }
  get dept() { return this.f.channels.find((c) => c !== 'Common') ?? 'Common'; }
  /** Queues a line for one of these occasions, if there is anything fresh to say. */
  tell(acts: string[], slots: Record<string, string> = {}, o: { ch?: string; to?: string; quick?: boolean; pause?: number; extra?: string[]; facts?: string[] } = {}): boolean {
    if (this.saying && !o.quick) return false; const first = o.to && !/^(Unknown|Someone)$/.test(o.to) ? o.to.split(' ')[0] : '';
    const s = { ...slots, first, me: this.body.name, job: (this.crew.find((c) => c.n === this.body.name)?.j ?? this.body.job).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase() };
    this.voice.self = !this.caretaker && !this.body.kind; const line = this.voice.line(acts, s, o.extra); if (!line) return false;
    const text = this.body.kind ? line : this.voice.style(line, this.stress / 100, [slots.who, slots.whom, slots.where, first, this.body.name].filter(Boolean) as string[]);
    if (o.to) this.toldAt.set(o.to, this.now); return this.utter(text, o.ch ?? 'local', acts[0] ?? 'small', o.quick ? 0.4 : 0.8 + (o.pause ?? 0) + text.length * 0.05 + this.r.range(0, 1.2), { act: acts[0] ?? 'small', slots: s, facts: o.facts ?? [], mood: this.mood(), style: this.voice.self ? `${this.nature.style}; ${this.nature.character.name.toLowerCase()}` : this.nature.style, to: first, line }, o.to);
  }
  utter(text: string, ch: string, act: string, delay: number, ph?: Phrase, to?: string) { text = text.replace(/\b(the) the\b/gi, '$1'); this.saying = { text, ch, at: this.t + Math.round(delay * HZ), act, ph, to }; const s = this.saying; if (ph && Mind.phrase && delay > 0.6) { s.at += HZ * 2; Mind.phrase(ph, (x) => { if (this.saying === s) { if (x) s.text = x; s.at = Math.min(s.at, this.t + 10); } }); } return true; }
  private speak() {
    const s = this.saying!; this.saying = null; this.spoke = this.now; this.lonely = Math.max(0, this.lonely - 12); let ch = s.ch; if (ch === 'pda') { if (s.to) this.body.act({ t: 'text', to: s.to, text: s.text.replace(/\*/g, '') }); return; } if (ch !== 'local' && ch !== 'whisper' && ch !== 'emote' && !this.f.channels.includes(ch)) ch = 'local'; if (this.body.kind === 'ai' && ch === 'local') ch = this.radio('Common');
    if (this.body.job === 'Mime') { this.body.act({ t: 'say', ch: 'emote', text: this.r.pick(['nods slowly.', 'shrugs.', 'waves with both hands.', 'leans on an invisible wall.', 'points, very urgently.', 'pretends to be stuck in a box.']) }); return; }
    if (s.text.startsWith('*')) { this.body.act({ t: 'say', ch: 'emote', text: s.text.replace(/\*/g, '') }); return; }
    if (!this.body.act({ t: 'say', ch, text: s.text }) && ch !== 'local') this.body.act({ t: 'say', ch: 'local', text: s.text });
  }
  /** When they last spoke to somebody. */
  said(who: string) { return this.toldAt.get(who) ?? -999; }
  openTalk(who: string) { openTalk(this, who); }
  emote(text: string) { this.body.act({ t: 'say', ch: 'emote', text }); }
  /** Has it been quiet enough round here to say something unasked? */
  quiet(gap = 25) { return !this.saying && this.now - this.spoke > gap && this.heardAt.filter((t) => this.now - t < 9).length < 2; }
  mood() { const f = this.f; return f.hp >= 2 ? 'hurt' : this.anger > 55 ? 'angry' : this.stress > 55 ? 'scared' : f.alerts.some((a) => /peckish|starving|thirsty|parched/.test(a)) ? 'hungry' : this.pride > 65 ? 'good' : this.stress > 30 || this.nature.attitude === 'hates the job' ? 'bad' : 'ok'; }
  small() { return SMALL; }
}
