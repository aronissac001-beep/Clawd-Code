// Stand-in crew until milestone 3. They walk, sit, greet, answer and take things handed to
// them, using only the intents and senses a player has. The real minds come in milestone 3.
import { DEPARTMENTS, JOB } from './content.ts';
import { act, channelsFor, clearLine, offerTo, takeOffer } from './actions.ts';
import type { Intent } from './actions.ts';
import { walk } from './systems.ts';
import { findPath } from './path.ts';
import { Rng } from './rng.ts';
import { TICK_RATE } from './move.ts';
import type { Ent, World } from './world.ts';
import talk from '../content/ours/smalltalk.json' with { type: 'json' };

/** What reached this person's ears or eyes. The only news of the world a bot gets. */
export interface Heard { from: number; name: string; text: string; ch: string; near: boolean }
type Lines = keyof typeof talk;
type Then = 'sit' | 'locker' | 'look' | 'vend';

const HOME: Record<string, string[]> = {
  Bartender: ['bar'], Chef: ['kitchen'], Botanist: ['hydro'], Janitor: ['janitor', 'hallN', 'hallS'], Chaplain: ['chapel'], Librarian: ['library'], Lawyer: ['law'],
  Clown: ['theatre', 'bar'], Mime: ['theatre', 'bar'], Musician: ['theatre', 'bar'], Reporter: ['news'], ServiceWorker: ['bar', 'kitchen'],
  Chemist: ['chem'], Psychologist: ['psych'], Warden: ['warden', 'secHall'], Detective: ['detective'], HeadOfSecurity: ['hos'], Captain: ['captain', 'bridge'], HeadOfPersonnel: ['hop'],
  ChiefEngineer: ['ce', 'engBay'], AtmosphericTechnician: ['atmos'], ChiefMedicalOfficer: ['cmo', 'medbay'], ResearchDirector: ['rd'], Quartermaster: ['qm', 'cargo'], SalvageSpecialist: ['salvage'],
};
const SOCIAL = ['bar', 'hallN', 'hallS', 'hallE', 'hallW', 'library', 'dorms', 'chapel', 'arrivals', 'lockers', 'tools'];

const areaTiles = new WeakMap<object, Map<string, [number, number][]>>();
function tilesOf(w: World, id: string): [number, number][] {
  let m = areaTiles.get(w.map);
  if (!m) {
    areaTiles.set(w.map, (m = new Map()));
    w.map.area.forEach((a, k) => { if (a) { const id = w.map.areas[a - 1].id; if (!m!.has(id)) m!.set(id, []); m!.get(id)!.push([k % w.w, Math.floor(k / w.w)]); } });
  }
  return m.get(id) ?? [];
}

export class Bot {
  id: number;
  private rng: Rng;
  private path: [number, number][] = [];
  private then?: Then; private target = 0;
  private waitUntil: number;
  private sayAt = 0; private saying?: { text: string; ch: string };
  private offerAt = 0;
  private lastSpoke = -9999;
  private met = new Map<number, number>();
  private replies = new Map<number, number[]>();
  private px = 0; private py = 0; private stuck = 0;
  private chatty: number; private brisk: number;
  /** True while standing in for a player who dropped out: careful, quiet, stays put. */
  caretaker: boolean;

  constructor(w: World, id: number, seed: number, caretaker = false) {
    this.id = id; this.rng = new Rng(seed); this.caretaker = caretaker;
    this.chatty = this.rng.range(0.15, 1); this.brisk = this.rng.next();
    this.waitUntil = w.ticks(this.rng.range(1, 14));
  }

  tick(w: World) {
    const me = w.get(this.id);
    if (!me?.body) return;
    if (me.body.life.state) { this.path = []; return; }
    this.speak(w, me);
    if ((w.tick + this.id) % 10 === 0) this.survive(w, me);
    this.considerOffer(w, me);
    if (me.body.downUntil > w.tick) return;
    if (me.body.inside) { if (w.tick % 40 === 0) walk(w, me, { dx: 127, dy: 0, run: false }); return; }
    if (this.path.length) return this.follow(w, me);
    if ((w.tick + this.id) % 10) return; // plans twice a second, spread across ticks
    if (this.caretaker) return this.keepClear(w, me);
    this.greet(w, me);
    if (w.tick >= this.waitUntil) this.plan(w, me);
  }

  // ---- staying alive ------------------------------------------------------------
  private fleeing = 0; private calledAt = -99999; private dressed = false;
  /** Works only from what this person feels and sees, like the alerts on a player's screen. */
  private survive(w: World, me: Ent) {
    const b = me.body!, l = b.life, feel = (a: string) => l.alerts.includes(a), k = w.at(Math.floor(me.x), Math.floor(me.y));
    if (l.burning && b.downUntil <= w.tick) { act(w, me, { t: 'roll' }); return; }
    const noAir = feel('lowpressure') || feel('lowpressure2') || feel('breath') || feel('toxin'), hit = b.hitAt && w.tick - b.hitAt < TICK_RATE * 3;
    let fire = false; for (let y = -3; y <= 3 && !fire; y++) for (let x = -3; x <= 3; x++) if (w.gas.fire[k + y * w.w + x] && clearLine(w, me.x, me.y, me.x + x, me.y + y)) { fire = true; break; }
    if (!noAir && !fire && !hit) { if (l.internals && !feel('lowpressure')) act(w, me, { t: 'internals' }); return; }
    if (noAir && !l.internals && !this.dressed) this.mask(w, me);
    if (w.tick - this.calledAt > TICK_RATE * 40) {
      this.calledAt = w.tick; const where = w.areaAt(me.x, me.y)?.name ?? 'out here';
      const text = hit && !noAir && !fire ? (l.foe ? `${l.foe} attacked me!` : `Someone is attacking me in ${where}!`) : fire ? `Fire in ${where}!` : `Help, ${where}! There is no air!`;
      const ch = channelsFor(w, me).find((c) => c !== 'Common') ?? channelsFor(w, me)[0];
      act(w, me, { t: 'say', ch: this.rng.chance(0.6) && ch ? (channelsFor(w, me).includes('Common') ? 'Common' : ch) : 'local', text });
    }
    if (this.fleeing > w.tick && this.path.length) return;
    if (b.seat) act(w, me, { t: 'verb', id: b.seat, v: 'sit' });
    this.fleeing = w.ticks(8);
    const danger = (q: number) => w.gas.fire[q] > 0 && Math.hypot((q % w.w) - me.x, Math.floor(q / w.w) - me.y) < 6;
    for (let i = 0; i < 5; i++) {
      const [x, y] = this.rng.pick(tilesOf(w, this.rng.pick(SOCIAL)).filter(([a, c]) => Math.hypot(a - me.x, c - me.y) > 8).concat([[Math.floor(me.x), Math.floor(me.y)]]));
      if (w.blocked(x, y)) continue; const p = findPath(w, me, x, y, false, undefined, danger); if (p?.length) { this.path = p; this.then = undefined; this.stuck = 0; return; }
    }
  }
  /** Puts on the mask and tank from the survival box everyone carries. */
  private mask(w: World, me: Ent) {
    this.dressed = true; const b = me.body!, bag = w.get(b.slots.back), all: Ent[] = [];
    const look = (e: Ent | undefined, d = 0) => { for (const id of e?.items ?? []) { const c = w.get(id); if (!c) continue; all.push(c); if (d < 2) look(c, d + 1); } }; look(bag);
    const m = all.find((e) => e.def.breath && e.def.clothing?.slots.includes('mask')), t = all.find((e) => e.def.tank);
    if (m && !b.slots.mask) act(w, me, { t: 'move', id: m.id, to: { k: 'slot', s: 'mask' } });
    if (t) { const s = !b.slots.pocket1 ? 'pocket1' : !b.slots.pocket2 ? 'pocket2' : !b.slots.belt ? 'belt' : ''; act(w, me, s ? { t: 'move', id: t.id, to: { k: 'slot', s } } : { t: 'move', id: t.id, to: { k: 'hand', i: b.hands[0] ? 1 : 0 } }); }
    if (!l_on(me)) act(w, me, { t: 'internals' });
  }

  // ---- walking ---------------------------------------------------------------
  private follow(w: World, me: Ent) {
    const [tx, ty] = this.path[0], dx = tx - me.x, dy = ty - me.y, d = Math.hypot(dx, dy);
    if (d < 0.18) { this.path.shift(); if (!this.path.length) this.arrive(w, me); return; }
    if (me.body!.pulling) act(w, me, { t: 'drop' });
    const k = 127 / Math.max(Math.abs(dx), Math.abs(dy));
    const far = this.path.length > 6;
    walk(w, me, { dx: Math.round(dx * k), dy: Math.round(dy * k), run: this.fleeing > w.tick || (far && this.brisk > 0.35) });
    if (Math.hypot(me.x - this.px, me.y - this.py) > 0.3) { this.px = me.x; this.py = me.y; this.stuck = 0; }
    else if (++this.stuck > TICK_RATE * 3) { this.stuck = 0; this.path = []; this.waitUntil = w.ticks(this.rng.range(1, 4)); }
  }
  private go(w: World, me: Ent, x: number, y: number, beside = false, then?: Then, target = 0): boolean {
    const p = findPath(w, me, x, y, beside);
    if (!p) return false;
    this.path = p; this.then = then; this.target = target; this.stuck = 0;
    if (!p.length) this.arrive(w, me);
    return true;
  }
  private arrive(w: World, me: Ent) {
    const r = this.rng, t = w.get(this.target), then = this.then;
    this.then = undefined; this.target = 0;
    this.waitUntil = w.ticks(r.range(8, 45));
    if (!t) { if (r.chance(0.5)) me.dir = r.int(4); return; }
    if (then === 'sit' && Math.hypot(t.x - me.x, t.y - me.y) < 1.4) { act(w, me, { t: 'verb', id: t.id, v: 'sit' }); this.waitUntil = w.ticks(r.range(25, 110)); }
    else if (then === 'locker') { act(w, me, { t: 'verb', id: t.id, v: 'locker' }); this.closeLater = { id: t.id, at: w.ticks(r.range(2, 5)) }; }
    else if (then === 'vend') act(w, me, { t: 'tap', id: t.id });
    else if (then === 'look') me.dir = Math.abs(t.x - me.x) > Math.abs(t.y - me.y) ? (t.x > me.x ? 2 : 3) : t.y > me.y ? 0 : 1;
  }
  private closeLater?: { id: number; at: number };

  // ---- deciding what to do ----------------------------------------------------
  private plan(w: World, me: Ent) {
    const r = this.rng, job = me.body!.job;
    if (this.closeLater) { const l = w.get(this.closeLater.id); this.closeLater = undefined; if (l?.locker?.open) act(w, me, { t: 'verb', id: l.id, v: 'locker' }); }
    this.waitUntil = w.ticks(r.range(3, 10));
    const own = HOME[job] ?? w.map.areas.filter((a) => a.dept === JOB[job]?.department && !a.maint).map((a) => a.id);
    const area = r.pick(own.length && job !== 'Passenger' && r.chance(0.66) ? own : SOCIAL);
    const tiles = tilesOf(w, area);
    if (!tiles.length) return;
    // Look for something to do there: a free seat, a locker of our own, a machine to look at.
    if (r.chance(0.55)) {
      const [ax, ay] = r.pick(tiles);
      const near = [...w.near(ax + 0.5, ay + 0.5, 4)].filter((e) => w.areaAt(e.x, e.y)?.id === area);
      const seats = near.filter((e) => e.def.seat && !e.def.seat.lying && !e.pulledBy && ![...w.bodies].some((b) => w.get(b)!.body!.seat === e.id));
      const lockers = near.filter((e) => e.locker && !e.locker.open && w.allowed(me, e.def.reader) && !/Crate/.test(e.p));
      const things = near.filter((e) => e.still && !e.def.seat && !e.door && !/light|sign|poster|cable|pipe/i.test(e.p));
      if (seats.length && r.chance(0.6)) { const s = r.pick(seats); if (this.go(w, me, Math.floor(s.x), Math.floor(s.y), w.blocked(Math.floor(s.x), Math.floor(s.y)), 'sit', s.id)) return; }
      if (lockers.length && r.chance(0.3)) { const l = r.pick(lockers); if (this.go(w, me, Math.floor(l.x), Math.floor(l.y), true, 'locker', l.id)) return; }
      if (things.length) { const t = r.pick(things); if (this.go(w, me, Math.floor(t.x), Math.floor(t.y), true, 'look', t.id)) return; }
    }
    for (let i = 0; i < 4; i++) { const [x, y] = r.pick(tiles); if (!w.blocked(x, y) && !w.doorAt(x, y) && this.go(w, me, x, y)) return; }
  }

  /** A stand-in only steps out of doorways, then waits. */
  private keepClear(w: World, me: Ent) {
    const tx = Math.floor(me.x), ty = Math.floor(me.y);
    if (!w.doorAt(tx, ty)) return;
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0], [0, 2], [0, -2], [2, 0], [-2, 0]]) if (!w.blocked(tx + dx, ty + dy) && !w.doorAt(tx + dx, ty + dy) && this.go(w, me, tx + dx, ty + dy)) return;
  }

  // ---- talking ----------------------------------------------------------------
  private line(k: Lines, to?: string): string { return this.fill(this.rng.pick(talk[k] as string[]), to); }
  private fill(s: string, to?: string) { const f = to?.split(' ')[0]; return f && f !== 'Unknown' ? s.replace('{first}', f) : s.replace(/ ?\{first\}/, ''); }
  private queue(w: World, text: string, ch = 'local', pause = 0) {
    if (this.saying) return;
    this.saying = { text, ch };
    this.sayAt = w.ticks(0.9 + pause + text.length * 0.055 + this.rng.range(0, 1.4)); // reads, thinks, types with thumbs
  }
  private speak(w: World, me: Ent) {
    if (!this.saying || w.tick < this.sayAt) return;
    const s = this.saying; this.saying = undefined; this.lastSpoke = w.tick;
    if (me.body!.job === 'Mime') { act(w, me, { t: 'say', ch: 'emote', text: this.rng.pick(['nods slowly.', 'shrugs.', 'waves with both hands.', 'leans on an invisible wall.']) }); return; }
    act(w, me, s.text.startsWith('*') ? { t: 'say', ch: 'emote', text: s.text.replace(/\*/g, '') + 's.' } : { t: 'say', ch: s.ch, text: s.text });
  }
  private greet(w: World, me: Ent) {
    if (this.saying || w.tick - this.lastSpoke < TICK_RATE * 12) return;
    const hurt = me.body!.life.hurtAt; if (hurt && w.tick - hurt < TICK_RATE * 60) return; // nobody makes small talk while bleeding
    for (const o of w.near(me.x, me.y, 2.6)) {
      if (!o.body || o === me || o.body.inside || !clearLine(w, me.x, me.y, o.x, o.y) || (this.met.get(o.id) ?? -99999) > w.tick - TICK_RATE * 240) continue;
      this.met.set(o.id, w.tick);
      if (this.rng.chance(this.chatty * 0.5)) { me.dir = Math.abs(o.x - me.x) > Math.abs(o.y - me.y) ? (o.x > me.x ? 2 : 3) : o.y > me.y ? 0 : 1; this.queue(w, this.line('greet', w.nameOf(o))); return; }
    }
    const dept = JOB[me.body!.job]?.department ?? 'Civilian';
    if (this.rng.chance(0.002 * this.chatty)) this.queue(w, this.rng.pick(this.rng.chance(0.5) ? talk.idle : (talk.dept as Record<string, string[]>)[dept] ?? talk.idle));
    else if (this.rng.chance(0.0007 * this.chatty)) {
      const chans = channelsFor(w, me).filter((c) => (talk.radio as Record<string, string[]>)[c]);
      if (chans.length) { const c = this.rng.pick(chans); this.queue(w, this.rng.pick((talk.radio as Record<string, string[]>)[c]), c); }
    }
  }
  hear(w: World, h: Heard) {
    const me = w.get(this.id);
    if (!me?.body || h.from === this.id || this.saying || h.text.includes('~')) return;
    const t = h.text.toLowerCase(), first = me.body.name.split(' ')[0].toLowerCase();
    const named = new RegExp(`(^|[^\\p{L}])${first.replace(/[^\p{L}]/gu, '')}($|[^\\p{L}])`, 'u').test(t);
    if (!named && (!h.near || w.tick - this.lastSpoke < TICK_RATE * 4)) return;
    // Nobody chats for ever: a few answers a minute to any one person, a few more if called by name.
    const past = (this.replies.get(h.from) ?? []).filter((k) => k > w.tick - TICK_RATE * 60);
    if (past.length >= (named ? 6 : 3)) return;
    past.push(w.tick); this.replies.set(h.from, past);
    const ch = h.ch;
    if (this.caretaker) { if (named) this.queue(w, this.line('caretaker'), ch, 1); return; }
    if (!named && !this.rng.chance(0.35 + this.chatty * 0.5)) return;
    const say = (k: Lines) => this.queue(w, this.line(k, h.name), ch);
    if (/\b(thanks|thank you|cheers|ta)\b/.test(t)) return say('thanks');
    if (/\b(sorry|my bad)\b/.test(t)) return say('sorry');
    if (/how (are|r) (you|u)|you ok|how's it/.test(t)) return say('howareyou');
    if (/\b(hi|hey|hello|yo|morning|sup)\b/.test(t)) return say('greetBack');
    if (/\bwhere\b/.test(t)) return say('where');
    if (/\b(follow|come with|come here|help me)\b/.test(t)) return say('follow');
    if (/^(do|are|is|can|will|did|have) /.test(t)) return say(this.rng.chance(0.5) ? 'yes' : 'no');
    if (t.includes('?')) return say('question');
    if (named) say('named');
  }

  private considerOffer(w: World, me: Ent) {
    const o = offerTo(w, this.id);
    if (!o) { this.offerAt = 0; return; }
    if (!this.offerAt) { this.offerAt = w.ticks(this.rng.range(1.2, 2.6)); return; }
    if (w.tick < this.offerAt) return;
    const name = w.nameOf(o.from), room = me.body!.hands.includes(0);
    this.offerAt = 0;
    if (this.caretaker) return;
    takeOffer(w, me, room);
    this.queue(w, this.line(room ? 'takeOffer' : 'refuse', name));
    if (room) { const bag = w.get(me.body!.slots.back); if (bag && !w.storeProblem(o.item, bag)) act(w, me, { t: 'move', id: o.item.id, to: { k: 'store', id: bag.id } } as Intent); }
  }
}

const l_on = (e: Ent) => e.body!.life.internals;

/** Jobs for a full crew, heads and key posts first, then a spread. */
export function crewJobs(slots: Record<string, number>, n: number, rng: Rng): string[] {
  const key = ['Captain', 'SecurityOfficer', 'StationEngineer', 'MedicalDoctor', 'Scientist', 'CargoTechnician', 'Bartender', 'HeadOfPersonnel', 'Janitor', 'Chef', 'ChiefEngineer', 'HeadOfSecurity'];
  const pool = Object.entries(slots).filter(([j]) => j !== 'Passenger' && DEPARTMENTS).flatMap(([j, k]) => Array(k).fill(j) as string[]);
  const out: string[] = [];
  for (const j of key) if (out.length < n && pool.includes(j)) { out.push(j); pool.splice(pool.indexOf(j), 1); }
  while (out.length < n) { if (!pool.length || rng.chance(0.12)) out.push('Passenger'); else out.push(...pool.splice(rng.int(pool.length), 1)); }
  return out;
}
