// One round from first bell to last: who is secretly working for whom, what they are after, the
// evacuation shuttle, the criminal records, and the story told at the end. Everything here is
// server knowledge. Room decides which part of it each player may be told.
import U from '../content/ours/underhand.json' with { type: 'json' };
import { line } from './underhand.ts';
import { mix } from './gas.ts';
import { delivered, sold } from './contraband.ts';
import type { Growth } from './growth.ts';
import { growthOutcome, growthTick } from './growth.ts';
import type { Cult, Reader } from './rites.ts';
import { cultOutcome, riteTick } from './rites.ts';
import type { Loot } from './pirates.ts';
import { lootOutcome, lootTick } from './pirates.ts';
import type { Rogue } from './rogue.ts';
import { rogueOutcome, rogueTick } from './rogue.ts';
import type { Hive } from './xeno.ts';
import { hiveOutcome, hiveTick } from './xeno.ts';
import { KIND, deliver, met, stockOf } from './visitors.ts';
import type { Kind } from './visitors.ts';
import raidData from '../content/ours/raid.json' with { type: 'json' };
import type { Raid } from './ops.ts';
import { codes, onBoat, raidOutcome, raidTick } from './ops.ts';
import { JOB, PROTOS, UPLINK, WORDS } from './content.ts';
import type { Listing } from './content.ts';
import { TICK_RATE } from './move.ts';
import type { Rng } from './rng.ts';
import { Rng as Dice } from './rng.ts';
import { DOOR } from './world.ts';
import type { Eid, Ent, World } from './world.ts';
import { IS_DEAD } from './life.ts';
import { haulPlans } from './ship.ts';
import { planOf } from './mind/plan.ts';
import { direct, newStory } from './director.ts';
import type { Story } from './director.ts';
import { outbreak, verdict } from './zombie.ts';
import { outcome, uprising } from './revolt.ts';
import { stockScience } from './artifact.ts';
import { eventTick, newEvents } from './events.ts';
import { newBoard, results } from './board.ts';
import { props } from './table.ts';
import { deskTick, newDesk } from './hq.ts';
import type { Desk } from './hq.ts';
import type { Events } from './events.ts';
import data from '../content/ours/round.json' with { type: 'json' };

export type Mode = 'classic' | 'short';
export type Goal = { k: 'steal'; item: string; text: string; hard: number } | { k: 'kill' | 'head' | 'keep' | 'help'; who: Eid; name: string; text: string; hard: number } | { k: 'escape' | 'die' | 'live' | 'chaos' | 'hijack'; text: string; hard: number }
  /** What people from elsewhere want: things kept, somebody's pet, something done a number of times, few enough killed, or to leave as somebody else. */
  | { k: 'take'; item: string; n: number; text: string; hard: number } | { k: 'pet' | 'face'; who: Eid; name: string; text: string; hard: number } | { k: 'tally'; what: string; n: number; at?: string; text: string; hard: number } | { k: 'spare'; n: number; text: string; hard: number };
export interface Role { id: Eid; name: string; job: string; tc: number; goals: Goal[]; words: string[]; bought: [string, number][]; stock: Record<string, number>; at: number; /** What has been counted so far, and where they keep their takings. */ tally: Record<string, number>; beacon?: Eid; /** Whoever shares these orders. */ with?: Eid[]; /** An operative's account: a shop, and no private orders. Or somebody from sim/visitors.ts. */ k?: 'ops' | Kind }
/** Which side somebody has come down on, when it is not a matter of private orders. `n` is whom they brought over. */
export type Side = 'infected' | 'zombie' | 'headrev' | 'rev' | 'raider' | 'xeno' | 'stray' | 'pirate' | 'cult';
/** Sides that are really one side: the infected and the dead, the leaders and the led. */
export const family = (k: Side) => (/rev/.test(k) ? 'rev' : /^(raider|xeno|stray|pirate|cult)$/.test(k) ? k : 'dead');
export interface Team { id: Eid; name: string; job: string; k: Side; first: boolean; n: number; at: number }
export type Status = 'none' | 'suspected' | 'wanted' | 'detained' | 'paroled' | 'discharged';
export interface RecordCard { status: Status; why: string; by: string; at: number; notes: string[] }
export interface Moment { t: number; text: string; big: boolean }
/** An air canister, and the mixture in it: SS14's AirCanister. */
const AIR = 581.56 + 2187.79, OXY = 581.56 / AIR;
export type Ship = 'idle' | 'called' | 'docked' | 'flight' | 'done';
export interface Ending {
  time: number; aboard: number; left: number; dead: number; mode: Mode;
  traitors: { id: Eid; k?: Kind; name: string; job: string; bot: boolean; goals: { text: string; done: boolean }[]; bought: string[]; spent: number; fate: string; won: boolean; style: number }[];
  /** What kind of trouble it was, how that went, and who was on which side. */
  threat: string; head?: string; text?: string; sides: { name: string; job: string; bot: boolean; k: Side; first: boolean; n: number; fate: string }[];
  board: ReturnType<typeof results>; moments: Moment[]; facts: string[]; crew: { name: string; job: string; bot: boolean; fate: string; line: string }[];
}
const L = data.large, S = data.shuttle, T = data.traitors;
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '').trim();

export class Round {
  w: World; mode: Mode; rng: Rng; roles = new Map<Eid, Role>(); words: string[] = [];
  /** Who would like to be a traitor: 0 never, 1 if it falls to them, 2 asked for it. The crew count as 1. */
  wish = new Map<Eid, 0 | 1 | 2>(); certain = false;
  ship: Ship = 'idle'; due = 0; since = 0; picked = false; private trip: number = S.trip;
  /** What the director is up to, everybody on a side, and everybody who ever was. */
  story: Story; teams = new Map<Eid, Team>(); past: Team[] = []; skip = new Map<Eid, string[]>();
  plague = false; warned = false; uprising = false; revWon = false; revLost = false; /** The operatives' business, once there is any. */ raid: Raid | null = null; /** The mothership's, once there is one. */ hive: Hive | null = null; /** Pirates, from the moment they ask. */ loot: Loot | null = null; /** The AI, once it has stopped listening. */ rogue: Rogue | null = null; /** The cult, and whoever is reading. */ cult: Cult | null = null; /** What is growing in maintenance. */ growth: Growth | null = null; readers = new Map<Eid, Reader>(); over: Ending | null = null;
  records = new Map<string, RecordCard>(); /** People whose files a clerical error destroyed. */ lost = new Set<string>(); moments: Moment[] = []; stats = new Map<string, Map<string, number>>(); events: Events; /** What Head Office is up to. */ desk: Desk;
  /** Bodies that belong to the simulation rather than a player, kept up by whoever runs the room. */
  slots: Record<string, number> | null = null; bots = new Set<Eid>(); escaped = new Set<Eid>();
  constructor(w: World, seed: number, mode: Mode = 'classic', threat = '') {
    this.w = w; this.mode = mode; this.rng = new Dice(seed ^ 0x2f6e2b1); const f = this.scale;
    this.story = newStory(this, threat); this.events = newEvents(this.rng, f); stockScience(w); codes(w, seed); bar(w); props(w, new Dice(seed ^ 0x7a3)); w.board = newBoard(seed ^ 0x2f, f, w.map.areas.some((a) => a.tank) ? ['tanks'] : []); this.desk = newDesk(new Dice(seed ^ 0x41d), f);
  }
  /** Short Shift halves the large timers and nothing else. */
  get scale() { return this.mode === 'short' ? 0.5 : 1; }
  get now() { return this.w.seconds; }

  tick() {
    if (this.w.tick % TICK_RATE !== 7 || this.over) return; const now = this.now;
    direct(this); if (this.over) return; raidTick(this); hiveTick(this); lootTick(this); rogueTick(this); if (this.over) return; riteTick(this); if (this.over) return; growthTick(this); if (this.over) return; outbreak(this); uprising(this); if (this.over) return;
    eventTick(this.w, this); deskTick(this.w, this); this.shuttle(now); this.cabin();
  }

  // ---- hidden roles ---------------------------------------------------------------
  private people() { return this.w.crew(); }
  private get agents() { return [...this.roles.values()].filter((r) => !r.k); }
  /** People to carry something, drawn by what each of them asked for. Nobody who is already up to something, and none of the crew who are shielded. */
  choose(count: number, kind: string): Ent[] {
    const list = this.people().filter((e) => e.body!.life.state !== IS_DEAD && !e.body!.chassis && !e.body!.life.zombie && !this.roles.has(e.id) && !this.teams.has(e.id)), got: Ent[] = [], wish = (e: Ent) => (this.skip.get(e.id)?.includes(kind) ? 0 : this.wish.get(e.id) ?? 1);
    if (this.certain) for (const e of list) if (wish(e) === 2 && got.length < count) got.push(e); // alone with the crew, asking is enough, whatever the job
    const pool = list.filter((e) => wish(e) > 0 && !T.never.includes(e.body!.job) && !got.includes(e)); while (got.length < count && pool.length) { const e = this.rng.weighted(pool, (q) => [0, 1, 4][wish(q)]); pool.splice(pool.indexOf(e), 1); got.push(e); }
    return got;
  }
  /** Somebody is on a side now, and is told so. */
  join(e: Ent, k: Side, first = false) { const was = this.teams.get(e.id), t: Team = { id: e.id, name: e.body!.name, job: e.body!.job, k, first, n: was?.n ?? 0, at: this.now }; this.teams.set(e.id, t); this.past = this.past.filter((q) => q.id !== e.id || family(q.k) !== family(k)); this.past.push(t); this.w.happenings.push({ k: 'role', to: e.id }); }
  /** Those on the same side they would know about: the first to carry it know each other, and so does the revolution. */
  mates(id: Eid): string[] { const t = this.teams.get(id); if (!t) return []; const f = family(t.k); return [...this.teams.values()].filter((q) => q.id !== id && family(q.k) === f && (f !== 'dead' || q.k === 'zombie' || q.first)).map((q) => q.name); }
  leave(id: Eid) { this.teams.delete(id); this.w.happenings.push({ k: 'role', to: id }); }
  /** Chooses the traitors from whoever is here, players and bots alike. */
  activate(n?: number): Ent[] {
    this.picked = true; const list = this.people().filter((e) => e.body!.life.state !== IS_DEAD), all = list.length; if (all < T.minCrew && n == null) return [];
    const count = n ?? Math.max(1, Math.min(T.max, Math.floor(all / T.each))); if (!this.words.length) this.words = this.rng.shuffle([...WORDS]).slice(0, 4);
    const got = this.choose(count, 'traitor');
    for (const e of got) this.turn(e, got.map((q) => q.id));
    for (const e of got) { const r = this.roles.get(e.id)!; r.goals = this.goalsFor(e, got.map((q) => q.id)); this.w.happenings.push({ k: 'role', to: e.id }); }
    return got;
  }
  /** Head Office is not the only one who greets late arrivals. */
  lateComer(e: Ent) {
    if (!this.picked || e.body!.chassis || e.body!.guest || this.skip.get(e.id)?.includes('traitor')) return; const wish = this.wish.get(e.id) ?? 1, alive = this.agents.filter((q) => this.w.get(q.id)?.body!.life.state !== IS_DEAD).length, room = Math.max(1, Math.min(T.max, Math.floor(this.w.crew().length / T.each))) - alive;
    if (!wish || (!this.certain && (T.never.includes(e.body!.job) || room <= 0))) return; if (!(this.certain && wish === 2) && !(room > 0 && this.rng.chance(wish === 2 ? 0.6 : 0.2))) return;
    const r = this.turn(e); r.goals = this.goalsFor(e, this.agents.map((q) => q.id)); this.w.happenings.push({ k: 'role', to: e.id });
  }
  /** Somebody joins the other side. */
  turn(e: Ent, others: Eid[] = [...this.roles.keys()]) {
    const b = e.body!, r: Role = { id: e.id, name: b.name, job: b.job, tc: T.crystals, goals: [], words: this.words, bought: [], stock: {}, tally: {}, at: this.now }; this.roles.set(e.id, r); void others;
    this.w.log(e.id, 'was activated as a traitor'); return r;
  }
  private exists(item: string) { for (const e of this.w.ents.values()) if (e.p === item) return true; return false; }
  /** Something aboard worth stealing that none of these jobs already look after. */
  prize(jobs: string[]) { const l = data.steal.filter((s) => !jobs.includes(s.owner) && this.exists(s.item)); return l.length ? this.rng.weighted(l, (q) => q.weight) : null; }
  /** SS14: groups and their members are drawn by weight until the difficulty is used up. */
  private goalsFor(e: Ent, team: Eid[]): Goal[] {
    const r = this.rng, out: Goal[] = [], job = e.body!.job, D = data; let left: number = T.maxDifficulty, stolen = 0;
    // Every traitor gets an ending to aim for: leave alive, or go down in style.
    const end = r.weighted(['escape', 'die'] as const, (k) => D.ending[k].weight); left -= D.ending[end].hard;
    const others = this.people().filter((q) => q.id !== e.id && q.body!.life.state !== IS_DEAD), taken = new Set<Eid>();
    for (let i = 0; i < T.picks; i++) {
      const g = r.weighted(Object.keys(D.groups) as (keyof typeof D.groups)[], (k) => D.groups[k]);
      if (g === 'steal') {
        if (end === 'die' || stolen >= 2) continue; const list = D.steal.filter((s) => s.owner !== job && !out.some((o) => o.k === 'steal' && o.item === s.item) && this.exists(s.item)); if (!list.length) continue;
        const s = r.weighted(list, (q) => q.weight); if (s.hard > left) continue; left -= s.hard; stolen++; out.push({ k: 'steal', item: s.item, hard: s.hard, text: `Steal ${s.name} and still have it when the shift ends.` });
      } else if (g === 'kill') {
        const k = r.weighted(['any', 'head'] as const, (q) => D.kill[q].weight), t = D.kill[k]; if (t.hard > left) continue;
        const list = others.filter((q) => !taken.has(q.id) && !team.includes(q.id) && (k === 'any' || JOB[q.body!.job]?.head)); if (!list.length) continue; const v = r.pick(list), n = v.body!.name, j = JOB[v.body!.job].name; taken.add(v.id); left -= t.hard;
        out.push(k === 'head' ? { k: 'head', who: v.id, name: n, hard: t.hard, text: `See to it that ${n}, the ${j}, is dead when the shift ends.` } : { k: 'kill', who: v.id, name: n, hard: t.hard, text: `Kill ${n}, the ${j}, or make sure they miss the shuttle.` });
      } else if (g === 'other') {
        // One trade desk, so one of these a round, as on SS14.
        const t = D.other.hijack; if (t.hard > left || !this.w.map.areas.some((q) => q.id === U.hijack.area) || out.some((q) => q.k === 'hijack') || [...this.roles.values()].some((q) => q.goals.some((o) => o.k === 'hijack'))) continue; left -= t.hard; out.push({ k: 'hijack', hard: t.hard, text: 'Empty the station\'s accounts. The shop will give you one hijack beacon for it: switch it on in the cargo bay, and keep it running until it is done.' });
      } else {
        const k = r.weighted(['keep', 'help'] as const, (q) => D.social[q].weight), t = D.social[k]; if (t.hard > left) continue; const list = others.filter((q) => team.includes(q.id) && !taken.has(q.id)); if (!list.length) continue; const v = r.pick(list), n = v.body!.name; taken.add(v.id); left -= t.hard;
        out.push(k === 'keep' ? { k: 'keep', who: v.id, name: n, hard: t.hard, text: `${n} is one of ours. Make sure they live to the end of the shift.` } : { k: 'help', who: v.id, name: n, hard: t.hard, text: `${n} is one of ours. Help them finish at least half of their orders.` });
      }
    }
    out.push(end === 'escape' ? { k: 'escape', hard: D.ending.escape.hard, text: 'Leave on the evacuation shuttle, alive and not in cuffs.' } : { k: 'die', hard: D.ending.die.hard, text: 'Die a glorious death.' }); return out;
  }
  /** Everything a person has on them, bags inside bags included. */
  carries(e: Ent, item: string): boolean {
    const w = this.w, look = (ids: Iterable<Eid>, n: number): boolean => { for (const id of ids) { const q = w.get(id); if (!q) continue; if (q.p === item || (n < 6 && q.items?.length && look(q.items, n + 1))) return true; } return false; };
    return !!e.body && look([...e.body.hands, ...Object.values(e.body.slots)], 0);
  }
  aboard(e: Ent) { const o = this.w.where(e), d = this.w.map.dock; return (!!d && this.w.map.area[this.w.at(Math.floor(o.x), Math.floor(o.y))] === d.area) || this.podded(e); }
  /** In an escape pod, which goes when the shuttle does. */
  podded(e: Ent) { const o = this.w.where(e), a = this.w.map.area[this.w.at(Math.floor(o.x), Math.floor(o.y))]; return !!a && !!this.w.map.pods?.some((p) => p.area === a); }
  private away(e: Ent) { return d(this.w) ? this.aboard(e) : this.w.areaAt(e.x, e.y)?.id === 'evac' || this.podded(e); }
  done(r: Role, g: Goal, deep = 0): boolean {
    const w = this.w, me = w.get(r.id), gone = this.ship === 'flight' || this.ship === 'done';
    const v = met(this, r, g, gone, (e) => this.away(e)); if (v !== undefined) return v;
    switch (g.k) {
      case 'steal': return [r.id, ...(r.with ?? [])].some((i) => { const e = w.get(i); return !!e && this.carries(e, g.item); });
      case 'escape': return gone && [r.id, ...(r.with ?? [])].every((i) => { const e = w.get(i); return !!e && e.body!.life.state !== IS_DEAD && !e.body!.cuffs && this.away(e); });
      case 'hijack': return !!w.cargo.robbed;
      case 'die': return !me || me.body!.life.state === IS_DEAD;
      case 'keep': { const t = w.get(g.who); return !!t && t.body!.life.state !== IS_DEAD; }
      case 'help': { const o = this.roles.get(g.who); if (!o || deep) return false; const n = o.goals.filter((q) => this.done(o, q, 1)).length; return n * 2 >= o.goals.length; }
      case 'kill': case 'head': { const t = w.get(g.who), dead = !t || t.body!.life.state === IS_DEAD; return dead || (g.k === 'kill' && gone && !this.away(t!)); }
    } return false;
  }
  /** Somebody leaves the shift for good; nobody is left hunting a ghost. */
  left(id: Eid) {
    this.teams.delete(id); this.skip.delete(id); this.roles.delete(id); for (const r of this.roles.values()) if (r.with?.includes(id)) { r.with = r.with.filter((q) => q !== id); this.w.happenings.push({ k: 'role', to: r.id }); } this.wish.delete(id); this.bots.delete(id);
    for (const r of this.roles.values()) for (const g of r.goals) if ('who' in g && g.who === id) {
      if (g.k === 'pet' || g.k === 'face' || (r.k === 'clone' && g.name === r.name)) { r.goals = r.goals.filter((q) => q !== g); this.w.happenings.push({ k: 'role', to: r.id }); continue; }
      const team = g.k === 'keep' || g.k === 'help', list = this.people().filter((e) => e.id !== id && e.id !== r.id && e.body!.life.state !== IS_DEAD && (this.roles.has(e.id) && !this.roles.get(e.id)!.k) === team && (g.k !== 'head' || JOB[e.body!.job]?.head)); const v = list.length ? this.rng.pick(list) : null; if (!v) { r.goals = r.goals.filter((q) => q !== g); continue; }
      const n = v.body!.name; g.text = g.text.replace(/^(Kill |See to it that )?[^,]*?(?=,| is one)/, (_, a) => `${a ?? ''}${n}`).replace(/, the [^,]+,/, `, the ${JOB[v.body!.job].name},`); g.who = v.id; g.name = n; this.w.happenings.push({ k: 'role', to: r.id });
    }
  }

  // ---- the hidden shop --------------------------------------------------------------
  shop(r: Role): (Listing & { left: number })[] { if (r.k && r.k !== 'ops') return stockOf(r); const j = r.job, dept = JOB[j]?.department; return UPLINK.items.filter((i) => sold(i) && (!i.goal || r.goals.some((g) => g.k === i.goal)) && (r.k ? (i.ops ?? 0) >= 0 : (i.ops ?? 0) <= 0) && (!i.jobs || i.jobs.includes(j)) && (!i.depts || i.depts.includes(dept))).map((i) => ({ ...i, left: i.stock == null ? -1 : i.stock - (r.stock[i.id] ?? 0) })); }
  buy(me: Ent, id: string): string {
    const r = this.roles.get(me.id), i = r && this.shop(r).find((q) => q.id === id); if (!r || !i) return 'Nobody answers.'; if (!r.k && !line(this.w, me)) return 'You reach them through a PDA, and you do not have one on you.'; if (i.cost > r.tc) return r.k && r.k !== 'ops' ? `Not enough ${KIND[r.k].coin[1] ?? KIND[r.k].coin[0]}.` : 'Not enough telecrystals.'; if (i.left === 0) return 'They have no more of those.';
    r.tc -= i.cost; r.stock[id] = (r.stock[id] ?? 0) + 1; r.bought.push([i.name, i.cost]); if (r.k && r.k !== 'ops') { deliver(this.w, me, r.k, id); this.w.log(me.id, `chose ${i.name} for ${i.cost}`); return ''; } const w = this.w, b = me.body!, it = w.create(i.item, me.x, me.y), hand = b.hands[b.active] ? (b.hands[1 - b.active] ? -1 : 1 - b.active) : b.active;
    const bag = w.get(b.slots.back); if (delivered(w, me, it)) void 0; else if (hand >= 0) w.put(it, me, `hand${hand}`); else if (!(bag && w.store(it, bag))) w.toFloor(it, me.x, me.y);
    w.sound('pickup', me.x, me.y, 0.25, 3); w.log(me.id, `bought ${i.name} for ${i.cost}`); return '';
  }

  // ---- records -----------------------------------------------------------------------
  card(name: string): RecordCard { let c = this.records.get(name); if (!c) this.records.set(name, (c = { status: 'none', why: '', by: '', at: 0, notes: [] })); return c; }
  charge(name: string, status: Status, why: string, by: string) {
    const c = this.card(name); if (c.status === status && c.why === why) return; const was = c.status; c.status = status; c.why = why; c.by = by; c.at = this.now;
    this.w.happenings.push({ k: 'record', name, status, was, why, by }); if (/wanted|detained/.test(status)) this.moment(`${name} was ${status === 'wanted' ? 'declared wanted' : 'locked up'}${why ? `: ${why}` : ''}.`);
  }

  // ---- the shuttle ---------------------------------------------------------------------
  /** Why the shuttle cannot be called just now, or an empty string. */
  callProblem() { if (this.raid && this.raid.noShuttle > this.now) return raidData.say.noShuttle.replace('{min}', String(Math.ceil((this.raid.noShuttle - this.now) / 60))); const wait = L.mayCall * this.scale - this.now; return this.ship === 'called' ? 'It is already on its way.' : this.ship !== 'idle' ? 'Too late for that.' : wait > 0 ? `Head Office will not send a shuttle this early. Ask again in ${Math.ceil(wait / 60)} minutes.` : ''; }
  call(why: string, by = '', o: { trip?: number; say?: string; note?: string } = {}) {
    if (this.ship !== 'idle') return false; this.ship = 'called'; this.trip = o.trip ?? S.trip; this.since = this.now; this.due = this.now + this.trip; const at = this.w.map.dock?.at ?? 'Evacuation Lounge';
    this.w.announce('Evacuation shuttle', fill(o.say ?? data.say.called, { where: at, min: String(Math.round(this.trip / 60)), why }), 'warn', 'called', this.w.map.dock?.atId); this.moment(by ? `${by} called the evacuation shuttle.` : o.note ?? 'The evacuation shuttle was sent without being asked.', true); return true;
  }
  get canRecall() { return !this.hive?.forced && this.ship === 'called' && this.now - this.since < this.trip * S.recall; }
  recall(by: string) { if (!this.canRecall) return false; this.ship = 'idle'; this.w.announce('Evacuation shuttle', data.say.recalled, 'info', 'recalled'); this.moment(`${by} sent the shuttle back.`); return true; }
  /** Heads who have put their card to the shuttle's console, for it to go before its time. */
  signed = new Set<string>(); signs(by: string) { return [this.signed.size, S.signs, this.signed.has(by) ? 1 : 0, this.due - this.now > S.hurry ? 1 : 0]; }
  sign(by: string): boolean { if (this.ship !== 'docked' || this.signed.has(by) || this.due - this.now <= S.hurry) return false; this.signed.add(by); const left = S.signs - this.signed.size; if (left > 0) this.w.announce('Evacuation shuttle', fill(data.say.sign, { n: String(left), who: by }), 'warn', 'sign', 'evacShuttle'); else { this.due = this.now + S.hurry; this.w.announce('Evacuation shuttle', fill(data.say.hurry, { sec: String(S.hurry) }), 'warn', 'hurry', 'evacShuttle'); this.moment(`${[...this.signed].join(', ')} sent the shuttle off early.`, true); } return true; }
  unsign(by: string): boolean { if (this.ship !== 'docked' || this.due - this.now <= S.hurry || !this.signed.delete(by)) return false; this.w.announce('Evacuation shuttle', `${by} no longer wants the shuttle to leave early.`, 'info', 'sign', 'evacShuttle'); return true; }
  private shuttle(now: number) {
    if (this.ship === 'idle') {
      if (this.raid && this.raid.noShuttle > now) return; if (now >= L.autoCall * this.scale) return void this.call(data.say.auto);
      const all = this.people(), dead = all.filter((e) => e.body!.life.state === IS_DEAD).length; if (all.length >= 3 && dead / all.length >= S.deadShare) this.call(data.say.dead); return;
    }
    if (now < this.due) return;
    if (this.ship === 'called') this.dock(); else if (this.ship === 'docked') this.depart(); else if (this.ship === 'flight') this.finish();
  }
  /** What is left in the shuttle's own canisters. */
  private tanks = S.tanks * AIR;
  /** The shuttle brings its own air, let out only once its door is shut: until then it would all go overboard. */
  private cabin() {
    if (this.ship !== 'flight' || this.tanks <= 0) return; const w = this.w, l: number[] = []; for (let k = 0; k < w.wall.length; k++) if (w.map.areas[w.map.area[k] - 1]?.id === 'evacShuttle' && w.gas.open[k] && !w.gas.space[k] && w.gas.pressure(k) < 90) l.push(k);
    const each = Math.min(12, this.tanks / Math.max(1, l.length)); for (const k of l) { w.gas.add(k, mix(1, { Oxygen: each * OXY, Nitrogen: each * (1 - OXY) }), each); this.tanks -= each; }
  }
  private pair() { const m = this.w.map.dock!, door = (k: number) => this.w.doorAt(k % this.w.w, Math.floor(k / this.w.w)); return { gate: door(m.gate), ship: door(m.ship + m.off) ?? door(m.ship) }; }
  private dock() {
    const w = this.w; this.ship = 'docked'; this.since = this.now; this.due = this.now + S.wait; const m = w.map.dock;
    if (m) { haul(w, true); const p = this.pair(); for (const d of [p.gate, p.ship]) if (d) { d.bolt = 'open'; d.welded = false; d.door!.state = DOOR.open; d.door!.until = 0; w.refreshSolid(d); w.touch(d); } w.sound('ftl_end', (m.ship + m.off) % w.w, Math.floor((m.ship + m.off) / w.w), 1, 30); }
    w.announce('Evacuation shuttle', fill(data.say.docked, { where: m?.at ?? 'Evacuation Lounge', min: String(Math.round(S.wait / 60)) }), 'warn', 'docked', 'evacShuttle'); this.moment('The evacuation shuttle docked.', true);
  }
  private depart() {
    const w = this.w; this.ship = 'flight'; this.since = this.now; this.due = this.now + this.rng.range(S.flightMin, S.flightMax); const m = w.map.dock;
    if (m) {
      const p = this.pair(), shut = (d: Ent | undefined, tox: number, toy: number) => { if (!d) return; for (const e of w.doorway(d)) { if (e.body || e.def.item) w.moveTo(e, tox + 0.5, toy + 0.5); } d.bolt = undefined; d.door!.state = DOOR.closed; d.door!.until = 0; w.refreshSolid(d); w.touch(d); };
      const deck = m.ship + m.off + (m.off ? step(m.d, w.w) : 0); shut(p.gate, m.in % w.w, Math.floor(m.in / w.w)); shut(p.ship, deck % w.w, Math.floor(deck / w.w)); if (p.ship) p.ship.bolt = 'shut'; if (p.gate) p.gate.bolt = 'shut'; haul(w, false);
      for (const id of w.bodies) { const e = w.get(id)!; if (!this.aboard(e)) continue; w.sound('ftl_start', e.x, e.y, 0.8, 6); if (!e.body!.seat && !e.body!.inside && e.body!.life.state !== IS_DEAD) { w.fall(e, S.jolt, true); w.tell(e.id, `The ${this.podded(e) ? 'pod' : 'shuttle'} lurches away. You should have sat down.`, 'warn'); } }
    }
    this.launch();
    for (const e of this.people()) if (this.away(e) && e.body!.life.state !== IS_DEAD && !e.body!.life.zombie) this.escaped.add(e.id);
    w.announce('Evacuation shuttle', data.say.left, 'info', 'left'); this.moment(`The shuttle left with ${this.escaped.size} aboard.`, true);
  }

  /** Pods go with the shuttle, full or empty. What is left of the way in is bolted. */
  private launch() {
    const w = this.w; for (const m of w.map.pods ?? []) {
      const gate = w.doorAt(m.gate % w.w, Math.floor(m.gate / w.w)), deck = m.gate + step(m.d, w.w), n = [...w.bodies].filter((i) => { const e = w.get(i)!, o = w.where(e); return e.body!.life.state !== IS_DEAD && w.map.area[w.at(Math.floor(o.x), Math.floor(o.y))] === m.area; }).length;
      if (gate) { for (const e of w.doorway(gate)) if (e.body || e.def.item) w.moveTo(e, (deck % w.w) + 0.5, Math.floor(deck / w.w) + 0.5); gate.bolt = 'shut'; gate.door!.state = DOOR.closed; gate.door!.until = 0; w.refreshSolid(gate); w.touch(gate); } w.sound('ftl_start', m.gate % w.w, Math.floor(m.gate / w.w), 0.8, 12);
      haul(w, true, m); if (n) this.moment(`An escape pod left from ${m.at} with ${n} aboard.`, true);
    }
  }

  // ---- the story -------------------------------------------------------------------------
  moment(text: string, big = false) { if (this.moments.length < 240) this.moments.push({ t: Math.floor(this.now), text, big }); }
  count(key: string, who: Eid, n = 1) { const e = this.w.get(who); if (!e?.body) return; let m = this.stats.get(key); if (!m) this.stats.set(key, (m = new Map())); m.set(e.body.name, (m.get(e.body.name) ?? 0) + n); }
  private most(key: string): [string, number] | null { let best: [string, number] | null = null; for (const q of this.stats.get(key) ?? []) if (!best || q[1] > best[1]) best = q; return best; }
  private sum(key: string) { let n = 0; for (const v of this.stats.get(key)?.values() ?? []) n += v; return n; }
  /** Works out how it all ended. Room adds what each of the crew says about it. */
  finish(): Ending {
    if (this.over) return this.over; this.ship = 'done'; const w = this.w, all = this.people(), fate = (e: Ent | undefined) => { if (!e) return 'Went home early'; const on = this.escaped.has(e.id) || (!!e.body!.guest && (this.aboard(e) || (onBoat(w, e) && !w.raidIn))); if (e.body!.guest && e.body!.life.state !== IS_DEAD && !e.body!.life.zombie && !on) return 'Left behind'; return e.body!.life.zombie ? (e.body!.life.state === IS_DEAD ? 'Died twice' : 'Walks among the dead') : e.body!.life.state === IS_DEAD ? (on ? 'Died on the way home' : 'Died on the station') : on ? (e.body!.cuffs ? 'Left in handcuffs' : 'Got away') : 'Missed the shuttle'; };
    const traitors = [...this.roles.values()].filter((r) => r.k !== 'ops').map((r) => {
      const e = w.get(r.id), goals = r.goals.map((g) => ({ text: g.text, done: this.done(r, g) })), did = (k: string) => this.stats.get(k)?.get(r.name) ?? 0;
      const style = Math.round(did('hurt') / 25 + did('kills') * 6 + did('blasts') * 5 + did('emagged') * 3 + did('stolen') * 4 + new Set(r.bought.map((b) => b[0])).size * 2 + goals.filter((g) => g.done).length * 5);
      return { id: r.id, ...(r.k && { k: r.k as Kind }), name: r.name, job: JOB[r.job]?.name ?? r.job, bot: this.bots.has(r.id), goals, bought: r.bought.map((b) => b[0]), spent: r.bought.reduce((n, b) => n + b[1], 0), fate: fate(e), won: goals.length > 0 && goals.every((g) => g.done), style };
    });
    const facts: string[] = [], best = (k: string, say: (n: string, v: number) => string, min = 1) => { const m = this.most(k); if (m && m[1] >= min) facts.push(say(m[0], Math.round(m[1]))); };
    best('kills', (n, v) => `${n} killed ${v === 1 ? 'somebody' : `${v} people`}.`); best('hurt', (n, v) => `${n} did the most harm: ${v} points of it.`, 20); best('healed', (n, v) => `${n} did the most good: ${v} points of damage put right.`, 10);
    best('slips', (n, v) => `${n} slipped over ${v} times.`, 2); best('eaten', (n, v) => `${n} got through ${v} meals.`, 2); best('drunk', (n, v) => `${n} finished ${v} drinks.`, 2); best('denied', (n, v) => `${n} was refused by ${v} doors.`, 3); best('talk', (n, v) => `${n} said the most: ${v} remarks.`, 5); best('vends', (n, v) => `${n} bought ${v} things from machines.`, 3); best('mended', (n, v) => `${n} put ${v} things back together.`, 2);
    const broken = this.sum('broken'); if (broken) facts.push(`${broken} pieces of the station were broken.`); best('bitten', (n, v) => `${n} passed the infection to ${v === 1 ? 'one person' : `${v} people`}.`); if (!all.some((e) => e.body!.life.zombie || e.body!.life.state === IS_DEAD)) facts.push('Nobody died. Head Office suspects a clerical error.');
    this.over = { time: Math.floor(this.now), mode: this.mode, aboard: this.escaped.size, dead: all.filter((e) => e.body!.life.zombie || e.body!.life.state === IS_DEAD).length, left: all.filter((e) => !this.escaped.has(e.id) && e.body!.life.state !== IS_DEAD && !e.body!.life.zombie).length, traitors, threat: this.raid ? 'nukeops' : this.hive ? 'xenoborgs' : this.plague && this.story.major !== 'revolution' ? 'zombies' : this.story.major, ...(this.raid ? raidOutcome(this) : this.hive ? hiveOutcome(this) : this.plague ? verdict(this) : this.uprising ? outcome(this) : this.cult ? cultOutcome(this) : (growthOutcome(this) ?? rogueOutcome(this) ?? ((/^(none|)$/.test(this.story.major) && lootOutcome(this)) || {}))),
      sides: this.past.filter((t) => t.first || t.k === 'rev' || t.k === 'headrev').map((t) => ({ name: t.name, job: JOB[t.job]?.name ?? t.job, bot: this.bots.has(t.id), k: t.k, first: t.first, n: t.n, fate: fate(w.get(t.id)) })), moments: this.moments, facts, board: results(w), crew: all.map((e) => ({ name: e.body!.name, job: JOB[e.body!.job]?.name ?? e.body!.job, bot: this.bots.has(e.id), fate: fate(e), line: '' })) };
    w.happenings.push({ k: 'end' }); return this.over;
  }
}
const d = (w: World) => w.map.dock;
const step = (dir: number, w: number) => [w, -w, 1, -1][dir];

/** Moves the shuttle, its air and everything on it between its parking place and the dock. */
/** A gate with no shuttle behind it stays bolted: it would open onto nothing. */
export function bar(w: World) { for (const m of [w.map.dock, w.map.supply, w.map.raid]) { const d = m && w.doorAt(m.gate % w.w, Math.floor(m.gate / w.w)); if (d) d.bolt = 'shut'; } }
export function haul(w: World, out: boolean, m = w.map.dock!) {
  const off = out ? m.off : -m.off, dx = out ? m.dx : -m.dx, dy = out ? m.dy : -m.dy, from = out ? m.cells : m.cells.map((c) => c + m.off), on: Ent[] = [], squashed: Ent[] = [];
  for (const k of from) { for (const id of w.on(k % w.w, Math.floor(k / w.w))) on.push(w.get(id)!); for (const id of w.on((k + off) % w.w, Math.floor((k + off) / w.w))) squashed.push(w.get(id)!); }
  w.shift(from, off); haulPlans(w.map, out, m); for (const e of on) { w.moveTo(e, e.x + dx, e.y + dy); if (e.body) { e.body.trail = []; if (e.body.doing) { e.body.doing.x += dx; e.body.doing.y += dy; } } }
  // Anybody floating where it comes to rest is scooped up on deck.
  const deck = m.ship + (out ? m.off : 0) + step(m.d, w.w); for (const e of squashed) if (e.body || e.def.item) w.moveTo(e, (deck % w.w) + 0.5, Math.floor(deck / w.w) + 0.5);
  w.rewire = true; w.hauled++; if (w.map.pods?.includes(m)) w.podsOut = out; else if (m === w.map.supply) w.supplyIn = out; else if (m === w.map.raid) w.raidIn = out; else w.evacIn = out; planOf(w.map).redraw(w.evacIn, w.supplyIn, w.raidIn, false, w.podsOut);
}
