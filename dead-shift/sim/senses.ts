// The only bridge between a bot's mind and the station. It reports what a person standing there
// would perceive, and passes on what the mind wants to do through the same `act` players use.
import { failed } from './organs.ts';
import { rotten } from './rot.ts';
import { snagOf } from './handy.ts';
import { suitOf } from './exosuit.ts';
import { heldBy } from './grips.ts';
import { seem, vanished } from './contraband.ts';
import { allowed, nearestHole, progress } from './rites.ts';
import { maker } from './xeno.ts';
import { roundsIn } from './combat.ts';
import { needle } from './ops.ts';
import { kindOf, wild } from './beasts.ts';
import { tucked } from './morph.ts';
import { mayTurn } from './zombie.ts';
import { CHASSIS, holds, STRANGE, lawsOf, limits } from './silicon.ts';
import { poke } from './artifact.ts';
import { ACCESS, PROTOS } from './content.ts';
import { viewOf } from './board.ts';
import { act, canReach, channelsFor, describe, offerTo, takeOffer, verbsFor } from './actions.ts';
import { volume, slick } from './food.ts';
import { total } from './gas.ts';
import { shield, wounds } from './life.ts';
import { isDown, walk } from './systems.ts';
import { sheetOf } from './sheet.ts';
import { View } from './perception.ts';
import { T } from './mind/types.ts';
import { music } from './office.ts';
import { isStump, partName } from './limbs.ts';
import type { Body, Event, Feel, Heard, Item, Percepts, SeenPerson } from './mind/types.ts';
import { Mind } from './mind/mind.ts';
import { planOf } from './mind/plan.ts';
import type { Ent, World } from './world.ts';

/** Decor nobody would remark on. Broken or dark lights are noticed; working ones are not. */
const DULL = /^(Cable|GasPipe|GasVent|Sign|Poster|Carpet|SurveillanceCam|Intercom|Button|Barricade|Window|Wall|Railing)/, isDull = new Map<string, boolean>();
const dull = (p: string) => { let d = isDull.get(p); if (d === undefined) isDull.set(p, (d = DULL.test(p) && !PROTOS[p]?.item)); return d; };
const LIGHTS = /light/i;

export class Senses implements Body {
  readonly id: number; readonly name: string; /** Which sort of machine this is, if it is one. */ readonly kind: string;
  private w: World; private view = new View(); private known = new Map<number, string>(); private tiles = new Map<number, number>(); private events: Event[] = [];
  mind: Mind; readonly seed: number;
  constructor(w: World, id: number, seed: number, caretaker = false) {
    this.w = w; this.id = id; this.seed = seed; const e = w.get(id)!; this.name = e.body!.name; this.kind = e.body!.chassis ?? '';
    this.mind = new Mind(this.recorder?.(this) ?? this, planOf(w.map), seed, caretaker);
  }
  get job() { const b = this.me.body!; return CHASSIS[b.chassis ?? '']?.as ?? b.job; }
  /** What their cards open. The same list comes back until it changes. */
  private keys: string[] = []; private keysAt = -1;
  get access() { const e = this.me, b = e.body!; if (b.invVer !== this.keysAt) { this.keysAt = b.invVer; const l = this.kind ? (CHASSIS[this.kind]?.foe ? STRANGE : ACCESS.map((q) => q[0])) : [...new Set(this.w.idsOf(e).flatMap((c) => c.access ?? []))]; if (l.join() !== this.keys.join()) this.keys = l; } return this.keys; }
  /** Tests wrap a body here to write down everything that passes through it. */
  static record: ((b: Body) => Body) | null = null;
  private get recorder() { return Senses.record; }
  private get me(): Ent { return this.w.get(this.id)!; }
  /** Where they are looking from: the AI is wherever its view is. */
  private get at(): { x: number; y: number } { const e = this.me; return e.body!.eye ?? e; }
  laws() { const e = this.me; return e.body!.chassis ? lawsOf(this.w, e) : []; }
  get caretaker() { return this.mind.caretaker; }

  tick() { if (this.me?.body && !tucked(this.w, this.me)) this.mind.tick(this.w.tick); }
  hear(h: Heard) { this.mind.hear(h); }
  /** A line of a story on the PDA. */
  read(h: Heard) { this.mind.read(h); }

  /** Offered everything that happens; keeps what this person is placed to notice. */
  notice(ev: Event, x: number, y: number, range: number) {
    if (this.events.length > 14) return; const me = this.at; if (Math.abs(me.x - x) > range || Math.abs(me.y - y) > range) return;
    if (ev.k !== 'noise' && (ev as any).id !== this.id && !this.sees(x, y)) return; if (ev.k === 'noise' && Math.hypot(me.x - x, me.y - y) > (this.view.tile(Math.floor(x), Math.floor(y)) ? range : range * 0.55)) return;
    this.events.push(ev);
  }
  aware(ev: Event) { if (this.events.length < 24) this.events.push(ev); }
  /** One line about their shift, for the end of it. */
  account() { return this.mind.account(); }
  orders() { const r = this.w.round, o = r?.roles.get(this.id), t = r?.teams.get(this.id), side = r && t ? { k: t.k, mates: r.mates(this.id), lead: /rev/.test(t.k) ? [...r.teams.values()].filter((q) => q.k === 'headrev').map((q) => q.name) : [], ready: mayTurn(this.w, this.me), age: r.now - t.at, ...(t.k === 'cult' && r.cult && { rite: { ...progress(r), den: r.cult.den, may: allowed(r) === 'ok', on: r.cult.rite ? r.cult.rite.id : 0 } }) } : undefined; const hole = o?.k === 'reader' ? nearestHole(this.w, this.me) : undefined; return !r || (!o && !side) ? null : !o ? { tc: 0, words: [], goals: [], shop: [], side } : { side, ...(o.k && o.k !== 'ops' && { k: o.k }), ...(o.k === 'reader' && { hole, marks: (r.readers.get(this.id)?.marks ?? []).map((i) => this.w.get(i)?.body?.name ?? '') }), ...(o.with && { with: o.with.map((i) => this.w.get(i)?.body?.name ?? '').filter(Boolean) }), tc: o.tc, words: o.words, goals: o.goals.map((g) => ({ k: g.k, item: 'item' in g ? g.item : 'what' in g ? g.what : '', who: 'name' in g ? g.name : '', at: ('at' in g && g.at) || '', done: r.done(o, g) })), shop: r.shop(o).map((i) => ({ id: i.id, item: i.item, cost: i.cost, left: i.left })) }; }
  told(text: string) { if (this.events.length < 20) this.events.push({ k: 'told', text }); }
  private sees(x: number, y: number) { this.view.update(this.w, this.me); return this.view.tile(Math.floor(x), Math.floor(y)); }

  sense(): Percepts {
    const w = this.w, body = this.me, me = { x: this.at.x, y: this.at.y, dir: body.dir, body: body.body }, all = !!body.body!.eye, out: Percepts = { beasts: [], people: [], things: [], gone: [], tiles: [], fire: [], events: this.events, lit: true }; this.events = [];
    this.view.update(w, body); const lamp = [...me.body!.hands, ...Object.values(me.body!.slots)].some((i) => { const t = w.get(i); return t?.on && t.def.light; });
    if (me.body!.life.dazed > w.tick) { out.lit = false; return out; } // nothing but white
    out.lit = all || lamp || lit(w, me.x, me.y);
    // Eyes face forward. Behind them, and in the dark, people only catch what is close.
    const fx = [0, 0, 1, -1][me.dir & 3], fy = [1, -1, 0, 0][me.dir & 3], far = out.lit ? 12 : 3.5;
    const spot = (x: number, y: number) => { const dx = x - me.x, dy = y - me.y, d = Math.hypot(dx, dy); return all || d < 2.6 || (d < far && (dx * fx + dy * fy) / d > -0.35) || (d < 12 && !out.lit && (dx * fx + dy * fy) / d > -0.35 && lit(w, x, y)); };
    const g = w.gas, seen = new Set<number>();
    for (const k of this.view.tiles) {
      const tx = k % w.w, ty = Math.floor(k / w.w); if (!spot(tx + 0.5, ty + 0.5)) continue;
      if (g.fire[k]) out.fire.push(k); const v = w.edits.get(k); if (v !== undefined && this.tiles.get(k) !== v) { this.tiles.set(k, v); out.tiles.push({ k, floor: w.floorId(k) ?? '', wall: w.wallId(k) ?? '', under: w.under[k], cracks: w.cracks(k) }); }
      for (const id of w.on(tx, ty)) {
        const e = w.get(id)!; if (e.body || vanished(w, e) || (dull(e.p) && !(e.welded && /^GasVent/.test(e.p))) || (e.door && (e.def.door!.firelock ? e.door.state === 2 : e.powered !== false && !e.loom?.open))) continue; const light = LIGHTS.test(e.p) && !e.def.item; if (light && !e.broken && e.powered !== false && !this.known.has(id)) continue;
        seen.add(id); const s = (e.locker?.open ? T.open : 0) | (e.broken ? T.broken : 0) | (e.powered === false ? T.dark : 0) | (e.on ? T.on : 0) | (e.door && e.loom?.open ? T.panel : 0) | (e.welded && /^GasVent/.test(e.p) ? T.welded : 0) | (e.crop ? (e.crop.dead ? T.withered : e.crop.ready ? T.ripe : T.growing) : 0) | (e.p === 'Puddle' && slick(e) ? T.slick : 0) | (e.bed && (e.bed.weeds >= 5 || e.bed.pests >= 5 || e.level! <= 10 || e.charge! <= 10) ? T.poorly : 0) | (e.pulledBy && e.pulledBy !== this.id ? T.taken : 0);
        const n = e.count ?? 1, fill = e.def.tank && e.air ? gauge(e) : e.soln && e.def.soln ? Math.ceil((volume(e.soln) / e.def.soln.max) * 4) : e.p === 'Puddle' ? (volume(e.soln) > 15 ? 2 : 1) : 0, sig = `${s},${n},${fill},${Math.round(e.x * 4)},${Math.round(e.y * 4)}`;
        if (this.known.get(id) === sig) continue; this.known.set(id, sig); out.things.push({ id, p: seem(e), x: e.x, y: e.y, s, n, v: fill });
      }
    }
    // Things they remember here that are not here any more.
    for (const id of this.known.keys()) { if (seen.has(id)) continue; const e = w.get(id); if (e && !e.holder) { if (this.view.tile(Math.floor(e.x), Math.floor(e.y))) continue; } const at = this.known.get(id)!.split(','), x = +at[3] / 4, y = +at[4] / 4; if (this.view.tile(Math.floor(x), Math.floor(y)) && spot(x, y)) { this.known.delete(id); out.gone.push(id); } }
    for (const id of w.bodies) {
      if (id === this.id) continue; const e = w.get(id)!, b = e.body!; if (Math.abs(e.x - me.x) > 12 || Math.abs(e.y - me.y) > 12 || !this.view.sees(e) || !spot(e.x, e.y)) continue;
      out.people.push(this.person(e, b));
    }
    for (const id of w.beasts) { const e = w.get(id)!; if (e.body!.inside || Math.abs(e.x - me.x) > 12 || Math.abs(e.y - me.y) > 12 || !this.view.sees(e) || !spot(e.x, e.y)) continue; const k = kindOf(e)!; out.beasts.push({ id, name: e.body!.name, what: k.name, kind: k.key, x: e.x, y: e.y, out: e.body!.life.state === 1, dead: e.body!.life.state === 2, wild: wild(k), pet: k.side === 'pet', pest: k.side === 'vermin' && !e.body!.wits!.smart, tough: k.dead * (k.big ? 2 : 1), meat: k.drops.length > 0 }); }
    return out;
  }
  private person(e: Ent, b = e.body!): SeenPerson {
    const w = this.w, l = b.life; if (b.slots._mech) return { id: e.id, name: w.nameOf(e), job: w.wornId(e)?.idJob ?? '', x: e.x, y: e.y, down: false, out: false, dead: false, fire: false, bleeding: false, cuffed: false, bloody: false, wears: [], holds: [], seated: false, metal: false, dented: false, zombie: false, shades: true }; return { id: e.id, name: w.nameOf(e), job: w.wornId(e)?.idJob ?? '', x: e.x, y: e.y, down: isDown(w, e), out: l.state === 1, dead: l.state === 2, ...(rotten(l) && { rotten: true }), fire: l.burning, bleeding: l.bleed > 0.5, cuffed: !!b.cuffs, bloody: !!b.bloody?.length, wears: Object.values(b.slots).map((i) => { const t = w.get(i); return t && t.slot[0] !== '_' ? seem(t) : ''; }).filter((p) => PROTOS[p]?.contraband), holds: b.hands.map((h) => { const t = w.get(h); return t && !isStump(t) ? seem(t) : ''; }).filter(Boolean), ...(l.lost && { gone: l.lost.map(partName) }), seated: !!b.seat, metal: !!b.chassis, ...(b.chassis && maker(e) && { alien: maker(e) }), dented: !!b.chassis && wounds(e) >= 30, zombie: !!l.zombie, ...(b.mark && { mark: b.mark }), shades: Object.values(b.slots).some((i) => w.get(i)?.def.flashproof) };
  }
  feel(): Feel {
    const w = this.w, me = this.me, b = me.body!, l = b.life, n = wounds(me) * (maker(me) ? 80 / limits(me)[0] : b.chassis ? 0.6 : 1), worn: Record<string, Item> = {}, o = offerTo(w, this.id);
    for (const [s, id] of Object.entries(b.slots)) { const t = w.get(id); if (t) worn[s] = item(w, t); }
    return {
      x: this.at.x, y: this.at.y, hp: l.state === 2 ? 9 : n >= 100 ? 5 : Math.min(4, Math.ceil(n / 25)), tired: l.stam >= 100 || l.stunned ? 3 : l.stam >= 60 ? 2 : l.stam >= 25 ? 1 : 0, state: l.state, down: isDown(w, me), alerts: l.alerts.filter((a) => a !== 'internals').map((a) => (a === 'breath' && failed(l, 'lungs') ? 'gasp' : a)) /* it is their chest and not the room, and they can tell */.concat(heldBy(w, me) ? ['held'] : [], snagOf(w, me) ? ['snag'] : [], l.internals || b.chassis ? ['internals'] : [], !b.inside && !b.chassis && w.gas.open[w.at(Math.floor(me.x), Math.floor(me.y))] && w.gas.temp[w.at(Math.floor(me.x), Math.floor(me.y))] > 335 && shield(w, me) > 0.3 ? ['swelter'] : [], !b.inside && !b.chassis && w.gas.open[w.at(Math.floor(me.x), Math.floor(me.y))] && w.gas.temp[w.at(Math.floor(me.x), Math.floor(me.y))] < 265 && shield(w, me) > 0.3 ? ['bitter'] : []), foe: w.tick - b.hitAt < 160 && !w.get(l.byId ?? 0)?.body?.beast ? l.foe : '', busy: !!b.doing,
      seat: b.seat, inside: b.inside, suit: suitOf(w, me)?.p ?? '', pulling: b.pulling, active: b.active, power: b.chassis ? Math.round(((b.power ?? 0) / holds(me)) * 100) : 100, music: w.playing.size > 0 && music(w, me.x, me.y), combat: b.combat, cuffed: !!b.cuffs, free: b.implants?.FreedomImplant ?? 0, zombie: !!l.zombie, gifts: (b.gifts?.has ?? []).map((id) => ({ id, ready: (b.gifts!.ready[id] ?? 0) <= w.tick, on: !!b.gifts!.on[id] })), juice: b.gifts?.juice ?? 0, lost: l.lost?.map(partName) ?? [], led: leader(w, me), forms: b.gifts?.forms.map((q) => q.name) ?? [], guise: b.guise?.name ?? '', up: b.gifts?.stasis ?? 0, hands: b.hands.map((h) => { const t = w.get(h); return t ? item(w, t) : null; }), worn, channels: channelsFor(w, me), offer: o ? { from: w.nameOf(o.from), id: o.from.id, item: item(w, o.item) } : null, pin: needle(w, me),
    };
  }
  pos(): [number, number] { const e = this.at; return [e.x, e.y]; }
  act(i: Parameters<Body['act']>[0]) { return act(this.w, this.me, i); }
  walk(dx: number, dy: number, run: boolean) { walk(this.w, this.me, { dx, dy, run }); }
  door(x: number, y: number) { if (!this.me.body!.eye && Math.hypot(this.me.x - x, this.me.y - y) > 2.2) return 0; for (const i of this.w.on(Math.floor(x), Math.floor(y))) if (this.w.get(i)?.door) return i; return 0; }
  examine(id: number) { const t = this.w.get(id); if (!t) return ''; if (t.art && Math.hypot(t.x - this.me.x, t.y - this.me.y) < 3) poke(this.w, t, 'examine'); const o = this.w.owner(t); return o === this.me || (t === o && this.sees(t.x, t.y)) ? describe(this.w, this.me, t) : ''; }
  open(id: number): Item[] | null {
    const w = this.w, t = w.get(id), me = this.me; if (!t || !canReach(w, me, t)) return null;
    if (t.stock) { if (!act(w, me, { t: 'verb', id, v: 'shop' })) return null; return Object.entries(t.stock).map(([p, n]) => ({ id: 0, p, n, on: false, v: 0, name: PROTOS[p]?.name ?? p })); }
    if (!t.def.storage || !verbsFor(w, me, t).some((v) => v.v === 'openBag')) return null; act(w, me, { t: 'verb', id, v: 'openBag' }); return t.items!.map((i) => item(w, w.get(i)!));
  }
  panel() { const w = this.w, me = this.me, e = w.get(me.body!.ui); return e && canReach(w, me, e) ? sheetOf(w, me, e) : null; }
  get short() { return this.w.round?.mode === 'short'; }
  answerOffer(yes: boolean) { return takeOffer(this.w, this.me, yes); }
  board() { return this.me.body!.beast || this.me.body!.guest ? null : viewOf(this.w, this.me); }
  crew() { return this.w.crew().map((e) => e.body!).map((b) => ({ n: b.name, j: b.job })).sort((a, b) => a.n.localeCompare(b.n)); }
}
/** Whoever is pulling them along, by name. */
const leader = (w: World, me: Ent) => { for (const i of w.bodies) { const q = w.get(i); if (q?.body?.pulling === me.id) return w.nameOf(q); } return ''; };
/** What the needle on an air tank says, in quarters. */
const gauge = (e: Ent) => Math.max(0, Math.min(4, Math.ceil((total(e.air!.m) / Object.values(e.def.tank!.moles).reduce((a, b) => a + b, 0)) * 4 - 0.02)));
const item = (w: World, e: Ent): Item => ({ id: e.id, p: e.p, n: e.count ?? 1, on: !!e.on, v: e.def.tank && e.air ? gauge(e) : e.soln && e.def.soln ? Math.ceil((volume(e.soln) / e.def.soln.max) * 4) : e.def.gun ? roundsIn(w, e) : e.def.ammo ? (e.rounds ?? 0) : 0, name: e.idName ? `${e.idName}'s ID` : e.label ? `${e.def.name} (${e.label})` : e.def.name });

/** Rooms with a working light in them, looked over every two seconds and shared by everyone. */
const lights = new WeakMap<World, { at: number; lit: Set<number>; list: Ent[]; has: Set<number> }>();
function lit(w: World, x: number, y: number): boolean {
  let m = lights.get(w); if (!m || w.tick - m.at > 40) {
    const list = m?.list ?? [...w.ents.values()].filter((e) => LIGHTS.test(e.p) && !e.def.item && e.def.light); m = { at: w.tick, lit: new Set(), list, has: new Set() };
    for (const e of list) { const a = areaBy(w, e); m.has.add(a); if (e.powered !== false && !e.broken && e.on !== false) m.lit.add(a); } lights.set(w, m);
  }
  const a = w.map.area[w.at(Math.floor(x), Math.floor(y))]; return !a || !m.has.has(a) || m.lit.has(a);
}
function areaBy(w: World, e: Ent) { const k = w.at(Math.floor(e.x), Math.floor(e.y)); for (const o of [0, w.w, -w.w, 1, -1]) { const a = w.map.area[k + o]; if (a) return a; } return 0; }
