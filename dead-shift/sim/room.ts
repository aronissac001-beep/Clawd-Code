// One shift and everyone connected to it. Knows nothing about sockets: the Node server
// and the offline worker both drive it with `tick()` and hand it messages.
import { isBola, snagOf } from './handy.ts';
import { isFrame, isSuit, suitLook, suitOf } from './exosuit.ts';
import { YARD, yardLook } from './yard.ts';
import { Board } from './board.ts';
import { isCar, isUnit } from './chute.ts';
import { Gas } from './gas.ts';
import { Net } from './power.ts';
import { Memory } from './mind/memory.ts';
import { Mind } from './mind/mind.ts';
import { Plan, Way } from './mind/plan.ts';
import { Voice } from './mind/speech.ts';
import { freeze, thaw } from './save.ts';
import { doll, isStump } from './limbs.ts';
import type { Kind } from './save.ts';
import { heldBy, nextGrip } from './grips.ts';
import { ownerOf, pdaOf, screen } from './texts.ts';
import { seem, vanished } from './contraband.ts';
import { glimpse } from './consoles.ts';
import { creed, progress, pull } from './rites.ts';
import { hiveOrders, strayText } from './xeno.ts';
import { KIND, VISITORS, along } from './visitors.ts';
import { giftsOf } from './gifts.ts';
import { unseen } from './revenant.ts';
/** The order the dead are offered roles in. */
/** What the dead can come back as from outside the crew: kind, name, what it does. */
const OUTSIDE = [['raider', 'Operative', 'Take the disk. Arm the bomb.'], ['xeno', 'Xenoborg', 'Bring the dead to the core.'], ['derelict', 'Derelict', 'A cyborg with strange laws.']];
const rank = (k: string) => KINDS[k]?.dead ?? (/^(raider|xeno|derelict)$/.test(k) || VISITORS.includes(k) ? 400 : 90);
import { needle, orders as raidOrders } from './ops.ts';
import { readout } from './glasses.ts';
import { grown } from './flesh.ts';
import { KINDS, brief, called, kindOf, selfOf, stock, vacant } from './beasts.ts';
import threats from '../content/ours/threats.json' with { type: 'json' };
import { Z, mayTurn } from './zombie.ts';
import { CELL, LIMBS, choose, flat, lawsOf, lensAt, numbered, onCamera, works } from './silicon.ts';
import laws from '../content/ours/laws.json' with { type: 'json' };
import { JOB, KITCHEN, PROTO_INDEX, PROTOS } from './content.ts';
import { tintOf, volume } from './food.ts';
import { lamps, stageOf } from './plants.ts';
import { DT, TICK_RATE } from './move.ts';
import type { MoveInput } from './move.ts';
import type { StationMap } from './map.ts';
import { Rng } from './rng.ts';
import { HANDS, World } from './world.ts';
import type { Ent, Happening, Look } from './world.ts';
import { laying } from './rpd.ts';
import { isDown, letGo, speedFactor, step, walk } from './systems.ts';
import { rotten } from './rot.ts';
import { panelOf } from './machines.ts';
import { recipesFor } from './build.ts';
import { craftable } from './crafts.ts';
import { braced, shieldOf } from './shields.ts';
import { MAX_LAG, roundsIn } from './combat.ts';
import { BLOOD, masked, tankOf, wounds } from './life.ts';
import { poke } from './artifact.ts';
import { act, canReach, channelsFor, clean, describe, labelOf, offerTo, takeOffer, verbsFor } from './actions.ts';
import { HEAR, Sound, View, garble } from './perception.ts';
import { HUMAN_INDEX, POS, Writer, decodeInputs, encodeSnapshot, stateOf } from './wire.ts';
import type { Delta } from './wire.ts';
import { crewJobs } from './bots.ts';
import { crewFor } from './station.ts';
import { moored } from './ship.ts';
import { teamOf, viewOf } from './board.ts';
import { Round } from './round.ts';
import type { Ending, Mode } from './round.ts';
import { Senses } from './senses.ts';
import { sheetOf } from './sheet.ts';
import { mask, rude } from './filter.ts';
import { CHARACTERS, characterOf } from './mind/nature.ts';
import names from '../content/ours/names.json' with { type: 'json' };
import looks from '../content/ours/looks.json' with { type: 'json' };

export interface Conn { send(data: string | Uint8Array): void; close(reason: string): void; buffered(): number }
export interface RoomOptions { code: string; seed: number; crew?: number; maxHumans?: number; isPublic?: boolean; name?: string; solo?: boolean; /** Classic timers, or Short Shift's halved ones. */ mode?: Mode; /** What sort of trouble: '' leaves it to the director. */ threat?: string; log?: (entry: Record<string, unknown>) => void; /** Told when a person, not one of the crew, says something. */ said?: (name: string, text: string) => void; /** The file of a station a player built, passed on to everyone who joins. */ plan?: string }
interface Rec { x: number; y: number; state: number; extra: string; still: boolean; tile: number; at: number; body: boolean }

const TAKEOVER = 10 * TICK_RATE, MAX_QUEUE = 10, BACKLOG = 60_000;

class Session {
  token: string; conn: Conn | null = null; body = 0; name = '';
  queue: MoveInput[] = []; expect = -1; ack = 0; credit = 3; last: MoveInput = { dx: 0, dy: 0, run: false };
  view = new View(); sent = new Map<number, Rec>(); invVer = -1; uiSent = 0; uiDirty = true; offered = 0; crewVer = -1;
  tiles = new Map<number, number>(); tileVer = 0; air = new Map<number, number>(); mine = ''; boat = false;
  lostAt = 0; stand: Senses | null = null; missed: string[] = []; chat: object[] = [];
  /** Would like to be a traitor; what they were last told of their orders and the shuttle; whom they watch once dead; done with the ending. */
  lawSent = ''; coverSent = '';
  wish: 0 | 1 | 2 = 1; roleSent = ''; /** A new part to be told about. */ hail = false; shipSent = ''; newsSent = -1; boardSent = ''; textSent = ''; watch = 0; ready = false;
  bucket = 12; chatBucket = 4; muted = new Set<string>();
  constructor(token: string) { this.token = token; }
}

/** SS14's Rainbow palette, for the creatures that come in any colour. */
const HUES = ['#1861d5', '#951710', '#d5188d', '#a05212', '#0e7f1b', '#18a2d5', '#d58c18'];
export class Room {
  readonly opt: Required<Omit<RoomOptions, 'log' | 'said'>> & Pick<RoomOptions, 'log' | 'said'>;
  w!: World;
  private map: StationMap; private overAt = 0; private ending: Ending | null = null; private shift = 0;
  sessions = new Map<string, Session>();
  private bots = new Map<number, Senses>();
  private rng!: Rng;
  private writer = new Writer();
  private crewVer = 1;
  private banned = new Set<string>();
  private vote: { target: number; name: string; yes: Set<string>; until: number } | null = null;
  private lastVote = new Map<string, number>();
  host = '';
  locked = false; private planId = 'home';
  emptyFor = 0;
  /** Extra cached per entity so its JSON is only built when it changes. */
  private extras = new Map<number, { ver: string; s: string }>();

  constructor(map: StationMap, opt: RoomOptions) {
    this.opt = { threat: '', crew: 24, maxHumans: 24, isPublic: false, name: '', solo: false, plan: '', mode: 'classic', ...opt }; if (opt.crew == null) this.opt.crew = map.id === 'custom' ? crewFor(map) : 24;
    if (opt.plan) { let h = 0; for (let i = 0; i < opt.plan.length; i++) h = (Math.imul(h, 31) + opt.plan.charCodeAt(i)) | 0; this.planId = `${opt.plan.length}.${h >>> 0}`; }
    this.map = moored(map); this.begin(opt.seed);
  }
  /** Opens a shift: a fresh station, a fresh crew, and somebody up to no good. */
  private begin(seed: number) {
    this.w = new World(this.map, seed); this.rng = new Rng(seed ^ 0x5bd1e995); this.bots.clear(); this.extras.clear(); this.vote = null; this.overAt = 0; this.ending = null; this.airSeen = null; this.shift++;
    this.w.round = new Round(this.w, seed, this.opt.mode, this.opt.threat); this.w.round.certain = this.opt.solo;
    stock(this.w, new Rng(seed ^ 0x2c1b3c6d)); for (const job of crewJobs(this.map.slots, this.opt.crew, this.rng)) this.addBot(job);
  }
  /** The shift as it stands, to go on with another time. `tag` is the build: no other can read it. */
  put(tag: string): string { return freeze(this, WHOLE, tag); }
  static take(text: string, tag: string): Room | null { return thaw<Room>(text, WHOLE, tag); }
  /** Back from being put away. Nobody is on the line yet, and no time has gone by. */
  private revive() { this.writer = new Writer(); this.extras.clear(); for (const s of this.sessions.values()) { s.conn = null; s.lostAt = this.w.tick; s.queue = []; } }
  get round() { return this.w.round!; }
  /** Everybody back to the lobby, and the bell rings again. */
  newRound(seed = this.rng.u32()) {
    this.begin(seed); this.crewVer++;
    for (const [token, s] of this.sessions) { if (!s.conn) { this.sessions.delete(token); continue; } Object.assign(s, { body: 0, stand: null, chat: [], missed: [], queue: [], expect: -1, view: new View(), roleSent: '', shipSent: '', watch: 0, ready: false }); this.send(s, { t: 'reset' }); this.lobby(s); }
  }

  // ---- people ----------------------------------------------------------------
  get humans() { let n = 0; for (const s of this.sessions.values()) if (s.conn && s.body) n++; return n; }
  /** For tests and the developer view. */
  get crewMinds() { return [...this.bots.values()]; }
  get connected() { let n = 0; for (const s of this.sessions.values()) if (s.conn) n++; return n; }

  private freshName(job: string, body: 'm' | 'f'): string {
    const r = this.rng, used = new Set([...this.w.bodies].map((id) => this.w.get(id)!.body!.name));
    if (job === 'StationAi' || job === 'Borg') { const l = laws.names[job === 'Borg' ? 'borg' : 'ai'], n = r.pick(l.filter((q) => !used.has(q)).concat(used.has(l[0]) && l.every((q) => used.has(q)) ? [`Unit ${this.w.bodies.size}`] : [])); return n; }
    const kinds = new Set([...used].map((q) => characterOf(q).id)); for (let i = 0; i < 40; i++) {
      const n = job === 'Clown' ? r.pick(names.clown) : job === 'Mime' ? r.pick(names.mime) : `${r.pick(body === 'm' ? names.first_m : names.first_f)} ${r.pick(names.last)}`;
      // Two of a kind on one shift only once every kind is taken.
      if (!used.has(n) && (i > 24 || kinds.size >= CHARACTERS.length || !kinds.has(characterOf(n).id))) return n;
    }
    return `Temp ${r.int(9000) + 1000}`;
  }
  private randomLook(): Look {
    const r = this.rng, body = r.chance(0.5) ? 'm' as const : 'f' as const;
    return { body, skin: r.pick(looks.skin), hair: r.pick(body === 'm' ? looks.hair_m : looks.hair_f), hairColor: r.pick(looks.hairColor), beard: body === 'm' && r.chance(0.35) ? r.pick(looks.beard.slice(1)) : '', eyes: r.pick(looks.eyes) };
  }
  private spot(job: string, late: boolean): [number, number] {
    const list = late ? this.w.map.lateSpawns : this.w.map.spawns[job]?.length ? this.w.map.spawns[job] : this.w.map.lateSpawns;
    const open = list.filter(([x, y]) => ![...this.w.bodies].some((id) => { const b = this.w.get(id)!; return Math.hypot(b.x - x - 0.5, b.y - y - 0.5) < 0.5; }));
    const [x, y] = this.rng.pick(open.length ? open : list);
    return [x + 0.5, y + 0.5];
  }
  /** Somebody's own brain is running this cyborg: they get it, and it goes by their name. */
  private embody(from: number, to: number) {
    const w = this.w, e = w.get(to)!, was = w.get(from); if (!was?.body) return; e.body!.name = was.body.name; e.body!.lookVer++; const s = [...this.sessions.values()].find((q) => q.body === from && q.conn); if (!s) return;
    this.bots.delete(to); this.round.bots.delete(to); s.stand = null; s.queue = []; s.last = { dx: 0, dy: 0, run: false }; s.body = to; s.name = e.body!.name; s.watch = 0; this.welcome(s, null); this.sys(s, 'You are in a cyborg now. Your laws are on the shell button.'); s.hail = true;
  }
  private addBot(job: string, at?: [number, number]) {
    const look = this.randomLook(), [x, y] = at ?? this.spot(job, false);
    this.w.short = this.humans < 15; const e = this.w.spawnBody(this.freshName(job, look.body), job, look, x, y);
    e.dir = job === 'StationAi' ? 0 : this.rng.int(4); if (job === 'Borg') choose(this.w, e, this.borgKind());
    this.bots.set(e.id, new Senses(this.w, e.id, this.rng.u32())); this.round.bots.add(e.id);
    this.crewVer++; return e.id;
  }
  /** Stand-ins fill whichever line of work has no cyborg yet. */
  private borgKind(): string { const have = [...this.w.bodies].map((i) => this.w.get(i)!.body!.chassis); return ['engineer', 'medical', 'janitor'].find((k) => !have.includes(k)) ?? this.rng.pick(['engineer', 'medical', 'janitor']); }
  /** A ghost steps into a cyborg, or the core, that a stand-in is running. */
  private takeOver(s: Session, kind = '') {
    if (/^(raider|xeno|derelict)$/.test(kind)) { const e = this.standins(kind)[0]; if (!e) return this.send(s, { t: 'toast', text: 'Somebody else got there first.' }); this.quit(s); this.bots.delete(e.id); this.round.bots.delete(e.id); this.log(s.body, `came back as ${e.body!.name}`); s.body = e.id; s.name = e.body!.name; s.watch = 0; this.welcome(s, null); s.hail = true; return; }
    if (VISITORS.includes(kind)) { const e = this.vacancy(kind); if (!e) return this.send(s, { t: 'toast', text: 'Somebody else got there first.' }); this.quit(s); this.bots.delete(e.id); this.round.bots.delete(e.id); this.log(s.body, `came back as ${e.body!.name}`); s.body = e.id; s.name = e.body!.name; s.watch = 0; this.welcome(s, null); s.hail = true; return; }
    if (kind && kind !== 'borg') {
      const l = vacant(this.w).filter((e) => e.body!.beast === kind), e = l.length ? this.rng.pick(l) : undefined; if (!e) return this.send(s, { t: 'toast', text: 'Somebody else got there first.' }); this.quit(s); e.body!.played = true; const m = e.body!.wits!; m.way = []; m.prey = 0; e.body!.aim = null;
      this.log(s.body, `came back as ${called(e)}`); s.body = e.id; s.name = e.body!.name; s.watch = 0; this.round.wish.set(e.id, 0); this.welcome(s, null); this.sys(s, brief(e)); return;
    }
    const e = this.spare(); if (!e) return this.send(s, { t: 'toast', text: 'There is no cyborg free just now.' }); this.quit(s); this.bots.delete(e.id); this.round.bots.delete(e.id); this.log(s.body, `came back as ${e.body!.name}`); s.body = e.id; s.name = e.body!.name; s.watch = 0; this.crewVer++; this.round.wish.set(e.id, 0);
    this.welcome(s, null); this.sys(s, `You are ${e.body!.name}, ${e.body!.eye ? 'the station AI' : 'a cyborg'}. What you knew before is behind you. Follow your laws.`);
  }
  /** Leaves an animal's body behind. */
  private quit(s: Session) { const b = this.w.get(s.body)?.body; if (b?.beast) { b.played = false; b.diedBeast ??= this.w.tick; if (b.inside < 0) this.w.remove(this.w.get(s.body)!); } }
  /** Everything one of the dead could come back as: what it is, and how many there are. */
  private roles(): [string, string, string, number][] {
    const out = new Map<string, [string, string, string, number]>(); if (this.spare()) out.set('borg', ['borg', 'Cyborg', 'Follow the laws. Mend, heal or mop.', 1]); for (const [k, name, what] of OUTSIDE) { const n = this.standins(k).length; if (n) out.set(k, [k, name, what, n]); }
    for (const k of VISITORS) if (KIND[k].ghost && this.vacancy(k)) out.set(k, [k, KIND[k].title, KIND[k].ghost!, 1]);
    for (const e of vacant(this.w)) { const k = kindOf(e)!, r = out.get(k.key); if (r) r[3]++; else out.set(k.key, [k.key, k.side === 'pet' ? e.body!.name : k.name, k.ghost ?? 'It can think, all of a sudden.', 1]); }
    return [...out.values()].sort((a, b) => rank(b[0]) - rank(a[0])).slice(0, 12);
  }
  /** Those of a kind from outside whom nobody is playing. */
  private standins(kind: string) { return [...this.bots.keys()].map((i) => this.w.get(i)!).filter((e) => e?.body?.guest && e.body.life.state !== 2 && (kind === 'derelict' ? !!e.body.worn : this.round.teams.get(e.id)?.k === kind)); }
  /** Somebody from outside the crew whom nobody is playing. */
  private vacancy(kind: string) { return [...this.bots.keys()].map((i) => this.w.get(i)!).find((e) => e?.body?.guest && e.body.life.state !== 2 && this.round.roles.get(e.id)?.k === kind); }
  private spare() { return [...this.bots.keys()].map((i) => this.w.get(i)!).filter((e) => e?.body?.chassis && !e.body.guest && e.body.life.state !== 2).sort((a, b) => Number(!!a.body!.eye) - Number(!!b.body!.eye))[0]; }
  /** Makes room for a player by sending one stand-in home, preferably one nobody is looking at. */
  private dismissBot(job: string) {
    const seen = (e: Ent) => [...this.sessions.values()].some((s) => s.conn && s.body && s.view.sees(e));
    const list = [...this.bots.keys()].map((id) => this.w.get(id)!).filter((e) => e.body!.life.state === 0 && !e.body!.guest);
    const score = (e: Ent) => (e.body!.job === job ? -8 : 0) + (seen(e) ? 4 : 0) + (e.body!.job === 'Passenger' ? -2 : 0) + (JOB[e.body!.job]?.head ? 1 : 0);
    const e = list.sort((a, b) => score(a) - score(b) || a.id - b.id)[0];
    if (e) { this.bots.delete(e.id); this.removeBody(e); }
  }
  private removeBody(e: Ent) { this.round.left(e.id); if (e.body!.pulling) letGo(this.w, e); if (e.pulledBy) { const p = this.w.get(e.pulledBy); if (p) letGo(this.w, p); } this.w.remove(e); this.extras.delete(e.id); this.crewVer++; }

  /** Places left in each job, counting only players: a stand-in always gives up its post. */
  private openings(): Record<string, number> {
    const out: Record<string, number> = { ...(this.round.slots ?? this.w.map.slots) };
    for (const s of this.sessions.values()) { const j = this.w.get(s.body)?.body?.job; if (j && out[j] != null && j !== 'Passenger') out[j]--; }
    return out;
  }
  private crew() { return this.w.crew().map((e) => e.body!).map((b) => ({ n: b.name, j: b.job })).sort((a, b) => a.n.localeCompare(b.n)); }

  // ---- connections -------------------------------------------------------------
  /** A device says hello. Returns null if it may not come in. */
  connect(token: string, conn: Conn, have = ''): Session | null {
    if (this.banned.has(token)) { this.refuse(conn, 'You were removed from this shift.'); return null; }
    let s = this.sessions.get(token);
    if (!s) {
      if (this.locked) { this.refuse(conn, 'The host has locked this shift.'); return null; }
      if (this.sessions.size >= this.opt.maxHumans) { this.refuse(conn, 'This shift is full.'); return null; }
      this.sessions.set(token, (s = new Session(token)));
    }
    if (s.conn && s.conn !== conn) s.conn.close('Opened somewhere else.'); // the newest screen wins
    s.conn = conn;
    if (!this.host || !this.sessions.get(this.host)?.conn) this.host = token;
    s.queue = []; s.expect = -1; s.credit = 3; s.last = { dx: 0, dy: 0, run: false };
    if (have !== this.planId) this.send(s, { t: 'station', id: this.planId, plan: this.opt.plan || null });
    if (s.body && this.w.get(s.body)) this.resume(s); else this.lobby(s);
    return s;
  }
  private refuse(conn: Conn, why: string) { conn.send(JSON.stringify({ t: 'refused', why })); conn.close(why); }
  private lobby(s: Session) { this.send(s, { t: 'lobby', code: this.opt.code, name: this.opt.name, crew: this.crew().length, humans: this.humans, open: this.openings(), clock: Math.floor(this.w.seconds), solo: this.opt.solo, mode: this.opt.mode, over: !!this.ending, station: this.w.map.name }); }

  disconnect(s: Session, conn: Conn) {
    if (s.conn !== conn) return;
    const b = this.w.get(s.body)?.body; if (b) { b.aim = b.queued = null; }
    s.conn = null; s.lostAt = this.w.tick; s.queue = []; s.last = { dx: 0, dy: 0, run: false };
    if (!s.body) this.sessions.delete(s.token);
    else this.log(s.body, 'connection lost');
    if (this.host === s.token) this.host = [...this.sessions.values()].find((o) => o.conn)?.token ?? s.token;
  }

  private welcome(s: Session, back: object | null) {
    s.sent.clear(); s.invVer = -1; s.uiDirty = true; s.uiSent = 0; s.offered = 0; s.crewVer = -1; s.newsSent = -1; s.roleSent = s.textSent = s.boardSent = s.shipSent = s.lawSent = s.coverSent = ''; s.tiles.clear(); s.tileVer = -1; s.air.clear(); s.mine = '';
    const b = this.w.get(s.body)!;
    this.send(s, { t: 'welcome', id: s.body, code: this.opt.code, room: this.opt.name, tick: this.w.tick, job: b.body!.job, name: b.body!.name, host: this.host === s.token, solo: this.opt.solo, back, log: s.chat });
  }
  private resume(s: Session) {
    const away = Math.round((this.w.tick - s.lostAt) * DT), b = this.w.get(s.body)!;
    const back = s.lostAt ? { away, stood: !!s.stand, where: this.w.areaAt(b.x, b.y)?.name ?? 'somewhere', missed: s.missed.slice(-4) } : null;
    s.stand = null; s.missed = []; s.lostAt = 0; if (b.body!.beast) b.body!.played = true;
    this.log(s.body, 'came back');
    this.welcome(s, back);
  }

  private join(s: Session, m: any) {
    if (s.body) return;
    const job = JOB[m.job] && this.w.map.slots[m.job] != null ? m.job : 'Passenger';
    if (this.openings()[job] <= 0) { this.lobby(s); return this.send(s, { t: 'toast', text: 'Someone else just took that job.' }); }
    const pick = (v: unknown, list: string[]) => (list.includes(v as string) ? (v as string) : list[0]);
    const l = m.look ?? {}, body = l.body === 'f' ? 'f' as const : 'm' as const;
    const look: Look = { body, skin: pick(l.skin, looks.skin), hair: pick(l.hair, [...looks.hair_m, ...looks.hair_f]), hairColor: pick(l.hairColor, looks.hairColor), beard: pick(l.beard, looks.beard), eyes: pick(l.eyes, looks.eyes) };
    let name = clean(m.name, 26).replace(/[^\p{L}\p{M}\p{N} .'\-]/gu, '').trim();
    if (name.length < 2 || rude(name) || job === 'StationAi' || job === 'Borg') name = this.freshName(job, body); // machines go by the name on the plate
    const used = new Set(this.crew().map((c) => c.n.toLowerCase()));
    for (const n of ['', ' II', ' III', ' IV', ' V']) if (!used.has((name + n).toLowerCase())) { name += n; break; }
    if (this.ending) return this.lobby(s);
    this.dismissBot(job);
    const late = this.w.seconds > 240, [x, y] = this.spot(job, late);
    this.w.short = this.humans < 15; const e = this.w.spawnBody(name, job, look, x, y);
    s.body = e.id; s.name = name; s.watch = 0; this.crewVer++;
    s.wish = m.wish === 2 ? 2 : m.wish === 0 ? 0 : 1; this.round.wish.set(e.id, s.wish); if (Array.isArray(m.skip)) this.round.skip.set(e.id, m.skip.filter((q: unknown) => typeof q === 'string').slice(0, 8));
    this.log(e.id, `joined as ${job}`);
    this.welcome(s, null);
    this.sys(s, `You are ${job === 'StationAi' ? 'the' : /^[AEIOU]/.test(JOB[job].name) ? 'an' : 'a'} ${JOB[job].name}. ${late ? 'You came in on the late shuttle.' : `You start in ${this.w.areaAt(x, y)?.name ?? 'your department'}.`}`);
    this.round.lateComer(e);
  }

  /** Any message from a player's device. Malformed or excessive traffic is dropped, not trusted. */
  receive(s: Session, data: string | Uint8Array) {
    if (typeof data !== 'string') return this.inputs(s, data);
    if (data.length > 6000) return;
    let m: any;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'ping') return this.send(s, { t: 'pong', n: Number(m.n) || 0 });
    const let_go = m.t === 'act' && m.i?.t === 'aim' && m.i.a == null; // a lifted finger must never be lost
    if (s.bucket < 1 && !let_go) return;
    s.bucket--;
    if (m.t === 'join') return this.join(s, m);
    if (m.t === 'lobby') { if (!s.body) this.lobby(s); return; }
    const me = this.w.get(s.body);
    if (!me) return;
    const dead = me.body!.life.state === 2;
    if (m.t === 'next') { s.ready = true; return; }
    if (m.t === 'watch') { if (dead) s.watch = this.nextToWatch(s, Number(m.d) < 0 ? -1 : 1); return; }
    if (m.t === 'take') { if (dead) this.takeOver(s, String(m.k ?? '')); return; }
    if (m.t === 'rejoin') { if (!dead) return; this.log(s.body, 'left their body to start again'); this.quit(s); s.body = 0; return this.lobby(s); }
    if (m.t === 'act' && m.i && typeof m.i === 'object') {
      if (m.i.t === 'say') {
        if (s.chatBucket < 1) return this.send(s, { t: 'toast', text: 'Slow down a little.' });
        s.chatBucket--; m.i.text = mask(clean(m.i.text));
        // The dead talk only to the dead.
        if (dead) { if (m.i.text) for (const o of this.sessions.values()) if (o.conn && this.w.get(o.body)?.body?.life.state === 2 && !o.muted.has(me.body!.name)) this.send(o, { t: 'chat', ch: 'dead', n: me.body!.name, x: m.i.text, at: Math.floor(this.w.seconds) }); if (m.i.text && this.w.thin) this.overheard(s, me, m.i.text); return; }
      }
      if (m.i.t === 'text') { if (s.chatBucket < 1) return this.send(s, { t: 'toast', text: 'Slow down a little.' }); s.chatBucket--; m.i.text = mask(clean(m.i.text)); this.opt.said?.(me.body!.name, m.i.text); }
      if (m.i.t === 'say') this.opt.said?.(me.body!.name, m.i.text);
      if (m.i.t === 'last') m.i.text = mask(clean(m.i.text));
      if (m.i.t === 'set' && m.i.s != null) m.i.s = mask(String(m.i.s).slice(0, m.i.do === 'publish' ? 2100 : 260));
      if (m.i.t === 'write') m.i.text = mask(String(m.i.text ?? ''));
      // Which moment their screen was showing: blows and shots look back that far, up to a cap.
      if (m.at != null) me.body!.lag = Math.max(0, Math.min(MAX_LAG, Math.round(this.w.tick - Number(m.at)) || 0));
      act(this.w, me, m.i);
    } else if (m.t === 'offer') takeOffer(this.w, me, m.yes === true);
    else if (m.t === 'verbs') this.verbs(s, me, Number(m.x), Number(m.y), Number(m.id) || 0);
    else if (m.t === 'examine') { const t = this.w.get(Number(m.id)); if (t?.art && Math.hypot(t.x - me.x, t.y - me.y) < 3) poke(this.w, t, 'examine'); if (t && this.knows(s, me, t)) this.send(s, { t: 'examine', id: t.id, p: t.p, text: describe(this.w, me, t) }); }
    else if (m.t === 'mute') { const n = String(m.name); s.muted.has(n) ? s.muted.delete(n) : s.muted.add(n); this.send(s, { t: 'muted', names: [...s.muted] }); }
    else if (m.t === 'report') { this.log(s.body, `REPORT ${clean(m.name, 40)}: ${clean(m.why, 200)}`); this.send(s, { t: 'toast', text: 'Reported. The host\'s log has a copy of the last few minutes.' }); }
    else if (m.t === 'votekick') this.startVote(s, String(m.name));
    else if (m.t === 'vote') this.castVote(s, m.yes === true);
    else if (m.t === 'host' && this.host === s.token) this.hostDo(s, m);
    else if (m.t === 'leave') { const c = s.conn; if (c) { s.lostAt = this.w.tick - TAKEOVER; s.conn = null; c.close('left'); } }
  }

  private inputs(s: Session, data: Uint8Array) {
    const m = decodeInputs(data);
    if (!m || !s.body) return;
    // The first run after connecting sets the numbering; the transport is ordered, so gaps mean a restart.
    if (s.expect < 0) s.expect = m.first;
    if (m.first !== s.expect) { s.queue = []; s.expect = m.first; }
    s.queue.push(...m.list);
    s.expect = (m.first + m.list.length) & 0xffff;
    if (s.queue.length > MAX_QUEUE) s.queue.splice(0, s.queue.length - MAX_QUEUE);
    s.ack = (s.expect - s.queue.length - 1) & 0xffff;
  }

  // ---- the tick ----------------------------------------------------------------
  tick() {
    const w = this.w;
    if (this.connected) this.emptyFor = 0; else this.emptyFor++;
    if (this.emptyFor > 60 * TICK_RATE) return; // nobody here: hold the shift where it is
    step(w);
    if (this.overAt && (w.tick - this.overAt > 75 * TICK_RATE || [...this.sessions.values()].every((s) => !s.conn || !s.body || s.ready))) return this.newRound();
    for (const s of this.sessions.values()) {
      s.bucket = Math.min(24, s.bucket + 12 * DT); s.chatBucket = Math.min(5, s.chatBucket + 0.8 * DT);
      const me = w.get(s.body);
      if (!me) continue;
      if (!s.conn) {
        if (me.body!.beast) { if (w.tick - s.lostAt >= TAKEOVER) me.body!.played = false; continue; }
        if (!s.stand && w.tick - s.lostAt >= TAKEOVER) { s.stand = new Senses(w, me.id, this.rng.u32(), true); this.log(me.id, 'a stand-in took over'); }
        s.stand?.tick();
        continue;
      }
      // One step a tick; late packets may catch up a little, never faster than real time on average.
      s.credit = Math.min(8, s.credit + 1);
      for (let n = 0; n < 3 && s.queue.length && s.credit >= 1; n++) {
        if (n && s.queue.length < 3) break; // keep a small cushion against jitter
        s.last = s.queue.shift()!; s.credit--; s.ack = (s.ack + 1) & 0xffff;
        walk(w, me, s.last);
      }
    }
    for (const b of this.bots.values()) b.tick();
    this.deliver();
    if (w.tick % 10 === 9) { this.airSeen = null; }
    if (this.vote && w.tick > this.vote.until) { this.all(`The vote to remove ${this.vote.name} failed.`); this.vote = null; }
    for (const s of this.sessions.values()) if (s.conn && s.body) this.update(s);
    w.touched.clear();
  }

  // ---- telling people what they perceive -----------------------------------------
  private update(s: Session) {
    const w = this.w, me = w.get(s.body)!;
    if (s.conn!.buffered() > BACKLOG) return; // slow line: skip, the next one carries the difference
    if (w.tick % 5 === 1 || !s.shipSent) this.orders(s, me);
    // The dead may look over anybody's shoulder.
    const eye = s.watch && me.body!.life.state === 2 ? w.get(s.watch) ?? me : me; if (eye === me) s.watch = 0;
    // Somebody at a camera desk sees what that camera sees.
    const desk = me.body!.cam && /^ComputerSurveillance/.test(w.get(me.body!.ui)?.p ?? '') && works(w, w.get(me.body!.cam) ?? me) ? lensAt(w, me.body!.cam) : undefined; if (!desk && me.body!.cam) me.body!.cam = 0;
    const from = desk ? { x: desk.x, y: desk.y, body: { inside: 0 } } as unknown as Ent : eye; s.view.update(w, from);
    s.conn!.send(this.snapshot(s, me, eye, from.body!.eye ?? from));
    const cover = eye.body!.eye ? JSON.stringify({ t: 'cover', x: s.view.ox, y: s.view.oy, m: s.view.mask() }) : ''; if (cover !== s.coverSent) { s.coverSent = cover; s.conn!.send(cover || '{"t":"cover"}'); }
    if (me.body!.chassis && w.tick % 5 === 2) { const l = JSON.stringify({ t: 'laws', l: numbered(lawsOf(w, me)) }); if (l !== s.lawSent) { s.lawSent = l; s.conn!.send(l); } }
    if (s.tileVer !== w.tileVer || w.tick % 5 === 0) this.tiles(s);
    if (w.tick % 10 === 9) this.air(s);
    if (w.tick % 2 === 0) { const m = JSON.stringify(this.mine(s, me)); if (m !== s.mine) { s.mine = m; s.conn!.send(m); } }
    const b = me.body!;
    if (s.invVer !== b.invVer) { s.invVer = b.invVer; this.send(s, this.inventory(me)); }
    if (s.newsSent !== w.newsVer) { s.newsSent = w.newsVer; if (w.news.length) this.send(s, { t: 'news', l: w.news }); }
    if (w.tick % 5 === 3 && b.life.state !== 2) { const p = b.beast ? undefined : pdaOf(w, me), key = p ? `${p.id}:${p.textVer ?? 0}:${ownerOf(w, p)}` : '-'; if (key !== s.textSent) { s.textSent = key; this.send(s, screen(w, me)); } }
    if (w.tick % 20 === 13 && !b.beast) { const l = JSON.stringify({ t: 'board', ...viewOf(w, me) }); if (l !== s.boardSent) { s.boardSent = l; s.conn!.send(l); } }
    if (s.crewVer !== this.crewVer + this.w.crewVer && w.tick % 10 === 0) { s.crewVer = this.crewVer + this.w.crewVer; this.send(s, { t: 'crew', list: this.crew(), open: this.opt.code }); }
    if (b.ui !== s.uiSent || (b.ui && (w.touched.has(b.ui) || s.uiDirty)) || (b.ui && w.tick % 5 === 0)) this.panel(s, me);
    if (w.tick % 4 === 0) {
      const o = offerTo(w, me.id), key = o ? o.item.id : 0;
      if (key !== s.offered) { s.offered = key; this.send(s, { t: 'offer', from: o && w.nameOf(o.from), item: o && this.item(o.item) }); }
    }
  }

  private nextToWatch(s: Session, d: number) { const l = [...this.w.bodies].filter((id) => id !== s.body && this.w.get(id)!.body!.life.state !== 2); if (!l.length) return 0; const i = l.indexOf(s.watch); return l[i < 0 ? (d > 0 ? 0 : l.length - 1) : (i + d + l.length) % l.length]; }
  /** Where the shuttle is, which is public, and somebody's secret orders, which go to nobody else. */
  private orders(s: Session, me: Ent) {
    const r = this.round, ship = JSON.stringify({ t: 'ship', state: r.ship, due: Math.round(r.due), at: this.w.map.dock?.atId ?? '', out: r.ship === 'docked' ? 1 : 0, ...(this.w.supplyIn && { sup: 1 }), ...(this.w.podsOut && { pods: 1 }), ...(this.knowsBoat(s, me) && { raid: 1 }), ...(this.w.alert !== 'green' && { alert: this.w.alert }), ...(s.watch && { watch: this.w.get(s.watch)?.body?.name }), ...(me.body!.life.state === 2 && { free: this.roles() }) }); if (ship !== s.shipSent) { s.shipSent = ship; s.conn!.send(ship); }
    const team = r.teams.get(me.id), side = me.body!.beast ? { k: 'beast', text: brief(me), mates: [] } : team && { k: team.k, text: team.k === 'raider' ? raidOrders(r) : team.k === 'xeno' ? hiveOrders : team.k === 'stray' ? strayText(false) : team.k === 'pirate' ? '' : team.k === 'cult' ? creed(r) : threats.say[team.k], mates: r.mates(me.id), ...(team.k === 'headrev' && { n: team.n }), ...(team.k === 'cult' && { rite: progress(r) }), ...(mayTurn(this.w, me) && { ready: 1 }) };
    const o = r.roles.get(me.id), role = o || side ? JSON.stringify({ t: 'role', side, ...(!o ? { tc: 0, words: [], goals: [], shop: [] } : { ...(o.k && o.k !== 'ops' && { k: o.k }), ...(o.with && { with: o.with.map((i) => this.w.get(i)?.body?.name).filter(Boolean) }), tc: o.tc, words: o.words, goals: o.goals.map((g) => { const n = along(r, o, g); return [n ? `${g.text} (${n[0]} of ${n[1]})` : g.text, r.done(o, g) ? 1 : 0]; }), shop: r.shop(o).map((i) => [i.id, i.left]) }) }) : ''; if (role !== s.roleSent) { s.roleSent = role; s.conn!.send(role || JSON.stringify({ t: 'role', goals: [] })); } if (s.hail) { s.hail = false; if (role) this.send(s, { t: 'activated' }); } // the news comes after what it is about
  }
  /** Walls, floors and cables that have changed, once this person can see that they have. */
  private tiles(s: Session) {
    const w = this.w, l: number[][] = [];
    for (const [k, ver] of w.edits) if (s.tiles.get(k) !== ver && s.view.tile(k % w.w, Math.floor(k / w.w))) { s.tiles.set(k, ver); const t = w.tile(k); l.push([k, t.f, t.w, t.g, t.u, t.c]); }
    s.tileVer = w.tileVer;
    if (l.length) this.send(s, { t: 'tiles', l });
  }
  /** Flames and coloured gas on tiles in view. Nothing about pressure or clear gases ever leaves here. */
  private airSeen: Map<number, number> | null = null;
  private air(s: Session) {
    const w = this.w, g = w.gas;
    if (!this.airSeen) { this.airSeen = new Map(); for (let k = 0; k < g.n; k++) if (g.open[k] && !g.space[k]) { const v = g.fire[k] * 32 + g.look(k); if (v) this.airSeen.set(k, v); } }
    if (!this.airSeen.size && !s.air.size) return;
    const l: number[] = [];
    for (const k of s.view.tiles) { const v = this.airSeen.get(k) ?? 0; if ((s.air.get(k) ?? 0) !== v) { l.push(k, v); if (v) s.air.set(k, v); else s.air.delete(k); } }
    for (const k of s.air.keys()) if (!s.view.tile(k % w.w, Math.floor(k / w.w))) { l.push(k, 0); s.air.delete(k); }
    if (l.length) this.send(s, { t: 'air', l });
  }
  /** How someone feels: rough levels only. Exact numbers take a scanner. */
  private mine(s: Session, me: Ent) {
    const w = this.w, hd = readout(w, me, (e) => s.view.sees(e)), b = me.body!, l = b.life, n = wounds(me), g = w.get(b.hands[b.active]), gun = g?.def.gun, d = b.doing;
    return {
      t: 'me', hp: l.state === 2 ? 9 : b.beast ? (l.state ? 5 : Math.min(4, Math.ceil((n / kindOf(me)!.crit) * 4))) : n >= 100 ? 5 + Math.min(3, Math.floor((n - 100) / 25)) : Math.min(4, Math.ceil(n / 25)), st: l.stam >= 100 || l.stunned ? 3 : l.stam >= 60 ? 2 : l.stam >= 25 ? 1 : 0, dead: l.state, ...(b.cuffs && { cuffs: 1, free: b.implants?.FreedomImplant ?? 0 }), ...(b.inside && { shut: isCar(w.get(b.inside)) ? 2 : isUnit(w.get(b.inside)) ? 3 : 1 }), ...(heldBy(w, me) && { held: 1 }), ...(snagOf(w, me) && { snag: isBola(snagOf(w, me)) ? 1 : snagOf(w, me)!.def.name }), ...(b.pulling && w.get(b.pulling)?.body && nextGrip(w, me, w.get(b.pulling)!) && { grip: [b.pulling, nextGrip(w, me, w.get(b.pulling)!)] }),
      al: l.alerts.slice().sort(), pale: l.blood < BLOOD * 0.7 ? 1 : 0, air: l.internals ? 2 : masked(w, me) && tankOf(w, me) ? 1 : 0, combat: b.combat ? 1 : 0, ...(b.zone && b.zone !== 'chest' && { zone: b.zone }), ...(doll(me)?.length && { parts: doll(me) }), ...(l.foe && w.tick - b.hitAt < 1200 && { foe: l.foe }),
      ...(d && { doing: [d.label, d.from, d.until] }), ...(gun && { gun: [roundsIn(w, g!), gun.cost ? Math.floor((g!.def.battery?.max ?? 0) / gun.cost) : (w.get(g!.items?.[0] ?? 0)?.def.ammo?.cap ?? g!.def.ammo?.cap ?? 0), gun.mode === 'SemiAuto' ? 0 : 1] }),
      ...(g?.def.stack && { make: recipesFor(w, me) }), ...(b.bench && { can: craftable(w, me) }), ...(!l.state && (braced(w, me) ? { sh: 2 } : shieldOf(w, me) ? { sh: 1 } : {})), ...((needle(w, me) ?? pull(w, me)) && { pin: needle(w, me) ?? pull(w, me) }), ...(b.beast && { bt: selfOf(w, me) }), ...(hd && { hd }), ...(b.gifts?.on.night && { nv: 1 }), ...(b.gifts && { gf: giftsOf(w, me) }), ...((b.phase ?? 0) > w.tick && { ph: 1 }), ...(b.cam && { desk: 1 }), ...(b.chassis && { si: b.chassis, bat: Math.ceil(((b.power ?? 0) / CELL) * 20) * 5, ...(b.fresh && { fresh: 1 }) }),
    };
  }

  private snapshot(s: Session, me: Ent, eye = me, at: { x: number; y: number } = eye): Uint8Array {
    const w = this.w, updates: Delta[] = [], removed: number[] = [], now = w.tick;
    const look = (e: Ent) => {
      const was = s.sent.get(e.id); if (was) { if (was.at === now) return; was.at = now; }
      // Fixtures and litter that nobody touched are compared a few times a second; it is most of the work.
      if (!e.body && !e.door && !e.fly && !e.pulledBy && (w.tick + e.id) % 4 && was && !w.touched.has(e.id)) return;
      const x = Math.round(e.x * POS), y = Math.round(e.y * POS), state = stateOf(w, e), extra = this.extra(e);
      const d: Delta = { id: e.id };
      if (!was) { d.proto = e.body ? HUMAN_INDEX : PROTO_INDEX.get(seem(e))!; d.x = x; d.y = y; d.state = state; if (extra) d.extra = extra; }
      else {
        if (was.x !== x || was.y !== y) { d.x = x; d.y = y; }
        if (was.state !== state) d.state = state;
        if (was.extra !== extra) d.extra = extra;
      }
      if (!was || d.x != null || d.state != null || d.extra != null) { updates.push(d); s.sent.set(e.id, { x, y, state, extra, still: !!e.still, at: now, body: !!e.body, tile: w.at(Math.floor(e.x), Math.floor(e.y)) }); }
    };
    look(me); if (eye !== me) look(eye);
    for (const k of s.view.tiles) for (const id of w.on(k % w.w, Math.floor(k / w.w))) { const e = w.get(id)!; if (!e.body && e.p !== 'TubeCar' && (!vanished(w, e) || me.body!.inside === id)) look(e); } // people and beasts only below, where it is asked whether they can be made out
    // People half behind a corner: their centre tile may be out of view while a shoulder is not.
    for (const set of [w.bodies, w.beasts]) for (const id of set) { const e = w.get(id)!; if (e === me || e.body!.inside) continue; if (Math.abs(e.x - at.x) < 14 && Math.abs(e.y - at.y) < 14 && s.view.sees(e)) look(e); }
    const all = !((now + s.body) % 3) || w.touched.size > 0; // people vanish at once; the rest of a long memory is checked less often
    for (const [id, rec] of s.sent) {
      if (rec.at === now || !(all || rec.body)) continue;
      // Fixtures stay on a player's mental map until they can see that they have gone.
      if (rec.still && !s.view.tile(rec.tile % w.w, Math.floor(rec.tile / w.w))) continue;
      s.sent.delete(id); removed.push(id);
    }
    return encodeSnapshot(this.writer, { tick: w.tick, ack: s.ack, x: at.x, y: at.y, factor: me.body!.cam ? 0 : speedFactor(w, me), dir: me.dir, updates, removed });
  }

  /** The parts of an entity that seldom change, as JSON. Only what an onlooker could see. */
  private extra(e: Ent): string {
    if (!e.body) {
      if (e.parts && e.p === 'CyborgEndoskeleton') return JSON.stringify({ bp: Object.keys(LIMBS).filter((k) => e.parts![k]).map((k) => LIMBS[k]) });
      if (isSuit(e) || isFrame(e)) return suitLook(e);
      if (e.crop) return JSON.stringify({ pl: [KITCHEN.plants[e.crop.id].rsi, stageOf(e.crop)], ...(lamps(e).length && { al: lamps(e) }) }); if (e.bed && lamps(e).length) return JSON.stringify({ al: lamps(e) });
      if (/^(Crystal|RadiationCollector)$/.test(e.p)) return e.level ? JSON.stringify({ is: `own#${e.p}${e.level}` }) : ''; if (YARD.test(e.p)) return yardLook(this.w, e); if (/^ParticleAccelerator/.test(e.p)) return e.mode ? JSON.stringify({ ov: `${e.def.sprite![0].rsi}#unlitp${e.mode - 1 || ''}` }) : ''; if (e.p === 'SolarPanel') return e.mode ? JSON.stringify({ rot: e.mode }) : '';
      { const x = glimpse(this.w, e); if (x) return x; }
      if (this.w.freezers.has(e.id)) return JSON.stringify({ is: `Structures/Piping/Atmospherics/thermomachine.rsi#freezer${e.on !== false && e.powered !== false ? 'On' : 'Off'}` }); if (e.p === 'Emitter' && e.on && e.powered !== false) return '{"ov":"Structures/Power/Generation/Singularity/emitter.rsi#beam"}'; if (/^PortableGenerator/.test(e.p) && e.on) return '{"is":"Structures/Power/Generation/portable_generator.rsi#portgen0on"}';
      if (e.nuke) return JSON.stringify({ is: `Objects/Devices/nuke.rsi#nuclearbomb_${e.nuke.armed ? (e.nuke.left <= 10 ? 'exploding' : 'timing') : e.nuke.fixed ? 'deployed' : 'base'}` });
      if (/Kudzu$/.test(e.p)) return JSON.stringify({ is: `Objects/Misc/kudzu.rsi#kudzu_${e.level ?? 1}${e.mode || 1}` });
      if (e.soln && e.p === 'Puddle') return JSON.stringify({ col: tintOf(e.soln), v: volume(e.soln) > 15 ? 1 : 0, m: e.mode });
      if (e.soln && e.def.food?.keep && e.def.food.drink) { const v = volume(e.soln); return v ? JSON.stringify({ fill: [Math.ceil((v / e.def.soln!.max) * 4), tintOf(e.soln)] }) : ''; }
      if (!e.color && !e.idName && (e.count ?? 1) < 2) return '';
      return JSON.stringify({ ...(e.color && { col: e.color }), ...(e.idName && { n: labelOf(e) }), ...((e.count ?? 1) > 1 && { c: e.count }) });
    }
    const ver = `${e.body.lookVer}`, hit = this.extras.get(e.id);
    if (hit?.ver === ver) return hit.s;
    { const m = suitOf(this.w, e); if (m) { const s = JSON.stringify({ n: e.body.beast ? e.body.name : this.w.nameOf(e), l: e.body.look, w: {}, h: [], sx: m.def.sprite[0].rsi, ...(m.on && { lit: m.p }) }); this.extras.set(e.id, { ver, s }); return s; } }
    if (e.body.beast) { const s = JSON.stringify({ n: e.body.name, bt: e.body.beast, ...(e.body.wits?.as && { as: e.body.wits.as }), ...(unseen(this.w, e) && { ck: 1 }), ...(/^(dragon|carp|shark)$/.test(e.body.beast) && { tc: HUES[e.id % HUES.length] }), ...(e.body.life.state && { d: e.body.life.state }), ...(rotten(e.body.life) && { rt: 1 }) }); this.extras.set(e.id, { ver, s }); return s; }
    const b = e.body, w = this.w, wear: Record<string, string> = {};
    for (const slot of ['jumpsuit', 'shoes', 'gloves', 'outer', 'belt', 'back', 'neck', 'ears', 'eyes', 'mask', 'head', 'id'])
      if (b.slots[slot]) wear[slot] = seem(w.get(b.slots[slot])!);
    { const l = grown(e); if (l) for (const slot in l) if (!wear[slot]) wear[slot] = l[slot]; }
    const hold = b.hands.map((h) => { const it = w.get(h); return it && !isStump(it) ? [seem(it), it.on ? 1 : 0] : 0; });
    const lit = [...b.hands, ...Object.values(b.slots)].map((id) => w.get(id)).find((i) => i?.on && i.def.light);
    if (b.chassis) { const s = JSON.stringify({ n: b.name, l: b.look, w: {}, h: [], c: b.chassis, ...(b.worn && { wn: 1 }), ...(b.cloak && { ck: 1 }), ...(b.life.state === 2 ? { d: 1 } : flat(e) && { d: 2 }), ...(lit && { lit: lit.p }) }); this.extras.set(e.id, { ver, s }); return s; }
    const s = JSON.stringify({ n: w.nameOf(e), l: b.life.zombie ? { ...b.look, skin: Z.skin, eyes: Z.eyes } : b.life.genes?.includes('hulk') ? { ...b.look, skin: '#4f9a3c' } : b.guise?.look ?? b.look, ...(b.life.zombie && { z: 1 }), ...(b.mark && { mk: b.mark }), ...(b.bones ? { bn: 1 } : rotten(b.life) && { rt: 1 }), ...(b.cloak && { ck: 1 }), ...((b.phase ?? 0) > w.tick && { ck: 1 }), w: wear, h: hold, ...(b.life.lost && { ls: b.life.lost }), ...(b.life.iron && { ir: b.life.iron }), ...(b.cuffs && { cuf: 1 }), ...(b.bloody?.length && { bl: 1 }), ...(lit && { lit: lit.p }) });
    this.extras.set(e.id, { ver, s });
    return s;
  }

  private item(e: Ent) { return { id: e.id, p: seem(e), n: labelOf(e), ...((e.count ?? 1) > 1 && { c: e.count }), ...(e.on && { on: 1 }), ...(e.def.storage && { s: 1 }), ...(e.p === 'RPD' && { rpd: laying(e) }), ...(e.soln && e.def.food?.keep && { v: Math.ceil((volume(e.soln) / e.def.soln!.max) * 4) }), ...(e.def.food && volume(e.soln) && { eat: e.def.food.drink ? 2 : 1 }) }; }
  private inventory(me: Ent) {
    const b = me.body!, w = this.w, slots: Record<string, object> = {};
    for (const [k, id] of Object.entries(b.slots)) { if (k[0] === '_') continue; const e = w.get(id); if (e) slots[k] = this.item(e); }
    const p = w.get(b.pulling);
    return { t: 'inv', active: b.active, hands: b.hands.map((h) => (h ? this.item(w.get(h)!) : null)), slots, ch: channelsFor(w, me), pull: p ? (p.body ? w.nameOf(p) : p.def.name) : null };
  }
  private panel(s: Session, me: Ent) {
    const w = this.w, b = me.body!, e = w.get(b.ui);
    if (b.ui && (!e || !canReach(w, me, e))) b.ui = 0;
    const live = !!e && w.tick % 20 === 0 && (!!e.body || !!panelOf(w, e)); // readings move by themselves
    const changed = b.ui !== s.uiSent || w.touched.has(b.ui) || s.uiDirty || live;
    if (!changed) return;
    s.uiSent = b.ui; s.uiDirty = false;
    if (!b.ui || !e) return this.send(s, { t: 'ui', id: 0 });
    const sheet = sheetOf(w, me, e); if (sheet) return this.send(s, { t: 'ui', ...sheet }); if (e.body) { b.ui = 0; return; }
    const base = { t: 'ui', id: e.id, p: e.p, n: e.def.name };
    if (e.def.storage) return this.send(s, { ...base, kind: 'bag', grid: e.def.storage.grid, items: e.items!.map((i) => w.get(i)!).map((i) => ({ ...this.item(i), x: i.gx, y: i.gy, r: i.rot })) });
    b.ui = 0;
  }

  /** May this player know this thing exists? In view, or carried, or inside a bag they have open. */
  private knows(s: Session, me: Ent, t: Ent): boolean {
    const o = this.w.owner(t);
    return o === me || (t === o ? s.view.sees(t) : t.holder === me.body!.ui && canReach(this.w, me, t));
  }
  private verbs(s: Session, me: Ent, x: number, y: number, id: number) {
    const w = this.w, out: object[] = [];
    const add = (e: Ent) => out.push({ ...(e.body ? { id: e.id, p: 'Human', n: w.nameOf(e) } : this.item(e)), v: verbsFor(w, me, e) });
    if (id) { const e = w.get(id); if (e && this.knows(s, me, e)) add(e); }
    else if (Number.isFinite(x) && Number.isFinite(y)) {
      const list = [...w.near(x, y, 1)].filter((e) => s.view.sees(e) && !e.body?.inside).map((e) => {
        const big = !e.def.item && !e.body, d = big ? (Math.floor(e.x) === Math.floor(x) && Math.floor(e.y) === Math.floor(y) ? 0.3 : 9) : Math.hypot(e.x - x, (e.y - y) * (e.body ? 0.8 : 1));
        return { e, d };
      }).filter((o) => o.d < 0.62).sort((a, b) => a.d - b.d).slice(0, 8);
      for (const o of list) add(o.e);
    }
    this.send(s, { t: 'verbs', list: out });
  }

  private deliver() {
    const w = this.w, list = w.happenings;
    w.happenings = [];
    const fx = new Map<Session, [string, number, number, number][]>();
    const live = [...this.sessions.values()].filter((s) => s.conn && s.body), seen = new Map<Session, unknown[]>();
    const byBody = new Map([...this.sessions.values()].filter((s) => s.body).map((s) => [s.body, s]));
    const minds = this.minds();
    for (const h of list) {
      this.inform(minds, h);
      if (h.k === 'log') this.log(h.who, h.text);
      else if (h.k === 'tell') { const s = byBody.get(h.to); if (s?.conn) this.send(s, { t: 'toast', text: h.text, tone: h.tone }); }
      else if (h.k === 'sound') for (const s of live) {
        const who = w.get(s.body)!, me = who.body!.eye ?? who, d = Math.hypot(me.x - h.x, me.y - h.y);
        const seen = s.view.tile(Math.floor(h.x), Math.floor(h.y)), range = seen ? h.range : h.range * 0.55;
        if (d > range) continue;
        if (!fx.has(s)) fx.set(s, []);
        fx.get(s)!.push([h.s, Math.round(h.x * 10) / 10, Math.round(h.y * 10) / 10, Math.round(h.vol * (1 - d / (range + 1)) * (seen ? 1 : 0.45) * 100)]);
      }
      else if (h.k === 'hit' || h.k === 'swing' || h.k === 'shot') {
        const e = h.k === 'shot' ? null : w.get(h.id); if (h.k !== 'shot' && !e) continue;
        const m = h.k === 'hit' ? ['h', h.id, h.kind] : h.k === 'swing' ? ['s', h.id, Math.round(h.a * 100) / 100, h.wide ? 1 : 0, h.p] : ['b', Math.round(h.x * 100) / 100, Math.round(h.y * 100) / 100, Math.round(h.a * 1000) / 1000, Math.round(h.d * 10) / 10, h.kind];
        for (const s of live) if (h.k === 'shot' ? s.view.tile(Math.floor(h.x), Math.floor(h.y)) : s.view.sees(e!) || e!.id === s.body) { if (!seen.has(s)) seen.set(s, []); seen.get(s)!.push(m); }
      }
      else if (h.k === 'announce') { const line = { t: 'chat', ch: 'announce', n: h.title, x: h.text, at: Math.floor(w.seconds), tone: h.tone }; for (const s of this.sessions.values()) if (s.body) { s.chat.push(line); if (s.chat.length > 40) s.chat.shift(); if (s.conn) this.send(s, line); } }
      else if (h.k === 'news') { for (const s of live) this.send(s, { t: 'chat', ch: 'announce', n: 'Station news', x: `${h.title}. Read it on your PDA.`, at: Math.floor(w.seconds), tone: 'info' }); }
      else if (h.k === 'boom') { for (const s of live) { const me = w.get(s.body)!; if (s.view.tile(Math.floor(h.x), Math.floor(h.y)) || Math.hypot(me.x - h.x, me.y - h.y) < 16) { if (!seen.has(s)) seen.set(s, []); seen.get(s)!.push(['x', Math.round(h.x * 10) / 10, Math.round(h.y * 10) / 10, Math.round(h.r * 10) / 10]); } } }
      else if (h.k === 'cell') { const d = w.get(h.door); if (d) for (const m of minds) { const e = w.get(m.id); if (e && Math.hypot(e.x - d.x, e.y - d.y) < 7) m.aware({ k: 'cell', at: Math.floor(d.y) * w.w + Math.floor(d.x), open: h.open }); } }
    else if (h.k === 'record') { if (h.status !== h.was) for (const s of live) if (channelsFor(w, w.get(s.body)!).includes('Security')) this.send(s, { t: 'chat', ch: 'Security', n: 'Records', x: h.status === 'none' ? `${h.name} is no longer on file.` : `${h.name} is now ${h.status}${h.why ? `: ${h.why}` : ''}. (${h.by})`, at: Math.floor(w.seconds) }); }
      else if (h.k === 'role') { const s = byBody.get(h.to); if (s?.conn) { s.roleSent = ''; s.hail = true; } }
      else if (h.k === 'vision') { const s = byBody.get(h.to); if (s?.conn) { const me = w.get(s.body)!, a = this.rng.range(0, 6.28); if (!fx.has(s)) fx.set(s, []); fx.get(s)!.push([this.rng.pick(['step_tile', 'glass_break', 'airlock_open', 'gunshot', 'sear', 'deathgasp', 'horn']), Math.round((me.x + Math.cos(a) * 6) * 10) / 10, Math.round((me.y + Math.sin(a) * 6) * 10) / 10, 55]); } }
      else if (h.k === 'laws') { const s = byBody.get(h.to); if (s?.conn) { s.lawSent = ''; this.sys(s, 'Your laws have changed. Read them again.'); } }
      else if (h.k === 'cloned') this.rose(h.who, byBody.get(h.who), true); else if (h.k === 'born') { const id = this.addBot('Borg', [h.x, h.y]); if (h.who) this.embody(h.who, id); for (const s of live) if (w.get(s.body)!.body!.life.state === 2) this.send(s, { t: 'toast', text: 'A new cyborg has been switched on. You can take it over.' }); }
      else if (h.k === 'end') this.finale();
      else if (h.k === 'draft') this.draft(h.from, h.to); else if (h.k === 'shape') this.reshape(h.from, h.to);
      else if (h.k === 'offer') { for (const s of live) if (w.get(s.body)!.body!.life.state === 2) this.send(s, { t: 'toast', text: h.kind === 'raider' ? 'You could be an operative. Tap Come back as.' : h.kind === 'derelict' ? 'You could be a cyborg from a wreck. Tap Come back as.' : KIND[h.kind] ? `You could be the ${KIND[h.kind].title.toLowerCase()}. Tap Come back as.` : `You could be the ${KINDS[h.kind].name}. Tap Come back as.` }); }
      else if (h.k === 'rose') this.rose(h.who, byBody.get(h.who));
      else if (h.k === 'glare') { for (const s of live) if (s.view.tile(Math.floor(h.x), Math.floor(h.y))) { if (!seen.has(s)) seen.set(s, []); seen.get(s)!.push(['f', Math.round(h.x * 10) / 10, Math.round(h.y * 10) / 10]); } }
      else if (h.k === 'text') { const s = byBody.get(h.to); if (s?.conn && !s.muted.has(w.get(h.from)?.body?.name ?? '')) this.send(s, { t: 'toast', text: `${h.name}${h.for === w.get(h.to)?.body?.name ? '' : ` to ${h.for}`}: ${h.text}`, tone: 'pda' }); }
      else if (h.k === 'took' || h.k === 'board' || h.k === 'game') continue;
      else if (h.k === 'point') { for (const s of live) if (s.view.sees(w.get(h.who)!)) this.send(s, { t: 'point', x: h.x, y: h.y }); }
      else this.speech(h, live, byBody);
    }
    for (const [s, l] of fx) this.send(s, { t: 'fx', s: l });
    for (const [s, l] of seen) this.send(s, { t: 'see', l });
  }

  /** Somebody turns out to have been one of the Undersigned's own all along. Whoever they were pretending to be goes on without them. */
  private draft(from: number, to: number) {
    const s = [...this.sessions.values()].find((q) => q.body === from && q.conn), mind = (id: number) => { if (!this.bots.has(id)) this.bots.set(id, new Senses(this.w, id, this.rng.u32())); this.round.bots.add(id); };
    if (!s) return mind(to); s.stand = null; s.queue = []; s.last = { dx: 0, dy: 0, run: false }; s.body = to; s.name = this.w.get(to)!.body!.name; s.watch = 0; if (!this.w.get(from)?.body!.ash) mind(from); this.round.wish.delete(from); this.welcome(s, null); s.hail = true;
  }
  /** The dead, once the veil is thin: heard by the living beside whoever they are watching, or beside their own body. */
  private overheard(s: Session, me: Ent, text: string) { const at = this.w.get(s.watch) ?? this.w.where(me); for (const o of this.sessions.values()) { const e = this.w.get(o.body); if (o.conn && e?.body && e.body.life.state !== 2 && Math.hypot(e.x - at.x, e.y - at.y) < 8 && !o.muted.has(me.body!.name)) this.send(o, { t: 'chat', ch: 'dead', n: `${me.body!.name}, who is dead`, x: text, at: Math.floor(this.w.seconds) }); } }
  /** Whoever was playing them goes along into what they have become, and back again. */
  private reshape(from: number, to: number) {
    const s = [...this.sessions.values()].find((q) => q.body === from), b = this.w.get(to)?.body; if (!s || !b) return; s.stand = null; s.queue = []; s.last = { dx: 0, dy: 0, run: false }; s.body = to; s.name = b.name; s.watch = 0; if (b.beast) b.played = !!s.conn; if (s.conn) { this.welcome(s, null); if (b.beast) this.sys(s, brief(this.w.get(to)!)); }
  }
  /** The boat shows on a player's plan only once they have laid eyes on it, or come on it, or are past caring. */
  private knowsBoat(s: Session, me: Ent) {
    const m = this.w.map.raid; if (!m || !this.w.raidIn) { s.boat = false; return false; } if (s.boat) return true; if (me.body!.life.state === 2 || me.body!.guest) return (s.boat = true); const k = m.ship + m.off, x = k % this.w.w, y = Math.floor(k / this.w.w); return (s.boat = Math.hypot(me.x - x, me.y - y) < 14 && m.cells.some((c) => s.view.tile((c + m.off) % this.w.w, Math.floor((c + m.off) / this.w.w))));
  }
  /** Somebody got up again. Whoever they were playing goes on in there; an empty one is run by the station. */
  private rose(id: number, s?: Session, well = false) {
    if (s) { s.watch = 0; if (s.conn) this.sys(s, well ? 'You have been cloned. Everything you knew, you still know.' : threats.say.zombie); return; } if (!this.bots.has(id)) { this.bots.set(id, new Senses(this.w, id, this.rng.u32())); this.round.bots.add(id); }
  }
  /** The curtain: every role, every order, and what each of the crew has to say about it. */
  private finale() {
    const o = this.round.over; if (!o || this.ending) return; const lines = new Map(this.minds().map((m) => [m.name, m.account()])); for (const c of o.crew) c.line = lines.get(c.name) ?? '';
    this.ending = o; this.overAt = this.w.tick; for (const s of this.sessions.values()) if (s.conn) this.send(s, { t: 'end', ...o, you: this.w.get(s.body)?.body?.name ?? '', id: s.body });
  }
  /** Every mind at work: the crew, and the stand-ins for players who dropped out. */
  private minds() { return [...this.bots.values(), ...[...this.sessions.values()].flatMap((s) => (!s.conn && s.stand ? [s.stand] : []))]; }
  /** Bots learn of things the same way: what they are told, see and hear. */
  private inform(minds: Senses[], h: Happening) {
    const w = this.w;
    if (h.k === 'tell') minds.find((m) => m.id === h.to)?.told(h.text);
    else if (h.k === 'sound' && /^(glass_break|smash|gunshot|shotgun|metal_break|wind)$/.test(h.s)) for (const m of minds) m.notice({ k: 'noise', s: h.s, x: h.x, y: h.y }, h.x, h.y, h.range);
    else if (h.k === 'announce') for (const m of minds) m.aware({ k: 'news', about: h.about, area: h.area, text: h.text });
    else if (h.k === 'board') for (const m of minds) { const d = teamOf(w.get(m.id)!.body!.job); if (d === h.from || d === h.to) m.aware({ k: 'board', from: h.from, to: h.to, what: h.what, how: h.how, by: h.by }); }
    else if (h.k === 'news') { for (const m of minds) if (m.id !== h.who && !w.get(m.id)!.body!.life.state) for (const line of h.text.split(/[.\n]+/).filter((q) => q.trim()).slice(0, 6)) m.read({ from: h.who, name: h.name, text: line.trim(), ch: 'news', near: false }); }
    else if (h.k === 'glare') { if (h.who && h.by) { const v = w.get(h.who), a = w.get(h.by); if (v?.body && a?.body) for (const m of minds) if (m.id !== a.id && m.id !== v.id) m.notice({ k: 'hit', who: w.nameOf(v), id: v.id, by: w.nameOf(a), how: 'Flash' }, h.x, h.y, 9); } }
    else if (h.k === 'text') { const b = minds.find((m) => m.id === h.to); if (b && w.get(b.id)?.body?.name === h.for) b.hear({ from: h.from, name: h.name, text: h.text, ch: 'pda', near: true }); }
    else if (h.k === 'role') minds.find((m) => m.id === h.to)?.aware({ k: 'orders' });
    else if (h.k === 'record') { for (const m of minds) if (channelsFor(w, w.get(m.id)!).includes('Security')) m.aware({ k: 'record', name: h.name, status: h.status, why: h.why, by: h.by }); }
    else if (h.k === 'took') { const e = w.get(h.who), v = w.get(h.from); if (e?.body && v?.body) for (const m of minds) if (m.id !== h.who) m.notice({ k: 'took', id: e.id, by: w.nameOf(e), who: w.nameOf(v), item: h.item }, e.x, e.y, 9); }
    else if (h.k === 'boom') { for (const m of minds) m.notice({ k: 'noise', s: 'explosion', x: h.x, y: h.y }, h.x, h.y, 24); }
    else if (h.k === 'hit' && h.kind !== 'Drip') { const e = w.get(h.id); if (!e?.body || e.body.beast || w.tick - e.body.hitAt > 1 || !e.body.life.foe || w.get(e.body.life.byId ?? 0)?.body?.beast) return; for (const m of minds) m.notice({ k: 'hit', who: w.nameOf(e), id: e.id, by: e.body.life.foe, how: h.kind }, e.x, e.y, 12); }
  }

  private speech(h: Extract<Happening, { k: 'say' | 'emote' }>, live: Session[], byBody: Map<number, Session>) {
    const w = this.w, who = w.get(h.who)!, author = who?.body?.name ?? '';
    const chat = (s: Session, m: { ch: string; n: string; x: string; id?: number }) => {
      if (s.muted.has(author)) return;
      const line = { t: 'chat', ...m, at: Math.floor(w.seconds) };
      s.chat.push(line); if (s.chat.length > 40) s.chat.shift();
      if (s.conn) this.send(s, line); else if (m.n) s.missed.push(`${m.n}: ${m.x}`);
    };
    const all = [...live, ...[...this.sessions.values()].filter((s) => !s.conn && s.body)];
    if (h.k === 'emote') {
      for (const s of all) { const me = w.get(s.body); if (!me) continue; if (s.conn ? me === who || (!!who && s.view.sees(who)) : Math.hypot(me.x - h.x, me.y - h.y) < 4) chat(s, { ch: 'emote', n: h.name, x: h.text, id: h.who }); }
      return;
    }
    const radio = h.ch !== 'local' && h.ch !== 'whisper', got = new Set<number>();
    const bots = this.minds();
    if (radio) {
      for (const s of all) { const me = w.get(s.body); if (me && channelsFor(w, me).includes(h.ch)) { got.add(me.id); chat(s, { ch: h.ch, n: h.name, x: h.text, ...(s.conn && (who && (me === who || s.view.sees(who))) ? { id: h.who } : {}) }); } }
      for (const b of bots) { const me = w.get(b.id); if (me?.body && channelsFor(w, me).includes(h.ch)) { got.add(me.id); b.hear({ from: h.who, name: h.name, text: h.text, ch: h.ch, near: false }); } }
    }
    const [clear, max] = h.ch === 'local' ? HEAR.local : HEAR.whisper; // talking into a headset is done quietly
    if (!who) return; const sound = new Sound(w, h.x, h.y, max), voice = w.nameOf(who);
    let nearest = Infinity;
    // The AI's cameras have microphones: it hears what is said near where it is looking.
    const ear = (me: Ent) => { const y = me.body!.eye; return y && onCamera(w, h.x, h.y) ? Math.min(sound.to(me.x, me.y), sound.to(y.x, y.y)) : sound.to(me.x, me.y); };
    const near = bots.map((b) => { const me = w.get(b.id)!, c = ear(me); if (c < nearest && b.id !== h.who && !got.has(b.id)) nearest = c; return { b, c }; });
    for (const { b, c } of near) if (c <= max && b.id !== h.who && !got.has(b.id)) b.hear({ from: h.who, name: voice, text: c <= clear ? h.text : garble(h.text, 0.5), ch: radio ? 'whisper' : h.ch, near: c === nearest && c < 3.6 });
    for (const s of all) {
      const me = w.get(s.body); if (!me || got.has(me.id)) continue;
      const c = me === who ? 0 : ear(me);
      if (c > max) continue;
      const seen = me === who || (s.conn && s.view.sees(who));
      chat(s, { ch: radio ? 'whisper' : h.ch, n: seen || c <= clear ? voice : 'Someone', x: c <= clear ? h.text : garble(h.text, Math.min(0.75, (c - clear) / (max - clear) + 0.2)), ...(seen ? { id: h.who } : {}) });
    }
  }

  // ---- keeping order ---------------------------------------------------------------
  private startVote(s: Session, name: string) {
    // The list never says who is a person. Voting out a stand-in simply sends them home.
    const id = [...this.w.bodies].find((b) => this.w.get(b)!.body!.name === name);
    if (!id || id === s.body || this.vote) return;
    if ((this.lastVote.get(s.token) ?? -Infinity) > this.w.tick - 120 * TICK_RATE) return this.send(s, { t: 'toast', text: 'You can start another vote in a couple of minutes.' });
    if (this.humans < 2) return this.send(s, { t: 'toast', text: 'A vote needs at least two players.' });
    this.lastVote.set(s.token, this.w.tick);
    this.vote = { target: id, name, yes: new Set([s.token]), until: this.w.ticks(30) };
    for (const o of this.sessions.values()) if (o.conn && o.body && o !== s) this.send(o, { t: 'vote', name });
    this.all(`A vote to remove ${name} has started.`);
    this.log(s.body, `started a vote to remove ${name}`);
    this.castVote(s, true);
  }
  private castVote(s: Session, yes: boolean) {
    const v = this.vote;
    if (!v) return;
    if (yes) v.yes.add(s.token); else v.yes.delete(s.token);
    if (v.yes.size > this.humans / 2) { this.vote = null; this.all(`${v.name} was voted off the shift.`); this.expel(v.target, 'You were voted off this shift.'); }
  }
  private hostDo(s: Session, m: any) {
    if (m.do === 'lock') { this.locked = !!m.on; this.all(this.locked ? 'The host locked the shift. No new arrivals.' : 'The host unlocked the shift.'); }
    if (m.do === 'kick') { const id = [...this.w.bodies].find((b) => this.w.get(b)!.body!.name === m.name); if (id && id !== s.body) { this.all(`${m.name} was removed by the host.`); this.expel(id, 'The host removed you from this shift.'); } }
  }
  private expel(id: number, why: string) {
    const s = [...this.sessions.values()].find((o) => o.body === id), e = this.w.get(id);
    this.log(id, `removed: ${why}`);
    if (s) { this.banned.add(s.token); if (s.conn) this.refuse(s.conn, why); this.sessions.delete(s.token); }
    this.bots.delete(id);
    if (e) { const job = e.body!.job; this.removeBody(e); this.addBot(job); }
  }

  private send(s: Session, m: object) { s.conn?.send(JSON.stringify(m)); }
  private sys(s: Session, text: string) { this.send(s, { t: 'chat', ch: 'system', n: '', x: text, at: Math.floor(this.w.seconds) }); }
  private all(text: string) { for (const s of this.sessions.values()) if (s.conn && s.body) this.sys(s, text); }
  private log(who: number, text: string) {
    if (!this.opt.log) return;
    const e = this.w.get(who);
    this.opt.log({ tick: this.w.tick, who: e?.body?.name ?? who, bot: this.bots.has(who), at: e ? [Math.round(e.x), Math.round(e.y)] : undefined, text });
  }
}
export type { Session };
void HANDS; void PROTOS; void isDown;

const WHOLE: Kind[] = [
  { is: Room, skip: ['writer', 'extras'], back: (r) => { r.extras = new Map(); r.revive(); } }, { is: Session, skip: ['conn'] }, { is: World, back: (w) => w.revive() }, { is: Gas, back: (g) => { g.onRush = () => {}; } }, { is: Mind, skip: ['task', 'goal'], back: (m) => m.revive() },
  { is: Senses }, { is: View }, { is: Sound }, { is: Round }, { is: Board }, { is: Rng }, { is: Net }, { is: Memory }, { is: Voice }, { is: Way }, { is: Plan },
];
