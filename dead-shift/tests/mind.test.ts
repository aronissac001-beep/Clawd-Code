import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, describe, expect, test } from 'vitest';
import { MAP, Phone, meet, room, run } from './helpers.ts';
import { Senses } from '../sim/senses.ts';
import { Mind } from '../sim/mind/mind.ts';
import { Way, planOf } from '../sim/mind/plan.ts';
import { goals } from '../sim/mind/goals.ts';
import { QUIRKS, TRAITS } from '../sim/mind/nature.ts';
import type { Trait } from '../sim/mind/nature.ts';
import { Voice, understand } from '../sim/mind/speech.ts';
import { willing } from '../sim/mind/talk.ts';
import type { Body, Feel } from '../sim/mind/types.ts';
import { hurtBody, wounds } from '../sim/life.ts';
import { shift } from './soak.ts';
import { trouble } from './trouble.ts';

const alone = (r: ReturnType<typeof room>) => { Object.defineProperty(r, 'connected', { get: () => 1 }); return r; };
afterEach(() => { Senses.record = null; Mind.phrase = null; });

describe('a bot knows only what reached it', () => {
  test('nothing in sim/mind can reach the world', () => {
    const dir = new URL('../sim/mind/', import.meta.url), ok = /^(\.\/[a-z]+\.ts|\.\.\/(content|map|rng|recipes)\.ts|\.\.\/\.\.\/content\/ours\/[a-z]+\.json)$/;
    for (const f of readdirSync(dir)) for (const m of readFileSync(new URL(f, dir), 'utf8').matchAll(/^(?:import|export)\s+(type\s)?[^;]*?from '([^']+)'/gm)) if (!(m[1] && m[2] === '../actions.ts')) expect(m[2], `${f} imports ${m[2]}`).toMatch(ok);
    for (const f of readdirSync(dir)) expect(readFileSync(new URL(f, dir), 'utf8')).not.toMatch(/import\(|require\(|globalThis/);
  });
  test('replaying what its senses reported gives the same thoughts and the same deeds', () => {
    // Everything that crossed between body and mind is written down, then played to a new mind
    // with no station behind it. If any thought came from elsewhere, the two would part.
    const tapes = new Map<number, { call: string; back: string }[]>(), FN = ['sense', 'feel', 'pos', 'act', 'walk', 'examine', 'open', 'panel', 'answerOffer', 'crew', 'orders', 'door'] as const;
    Senses.record = (b) => { const tape: { call: string; back: string }[] = []; tapes.set(b.id, tape); const out: any = { id: b.id, name: b.name, job: b.job, access: b.access, short: b.short }; for (const k of FN) out[k] = (...a: any[]) => { const v = (b as any)[k](...a); tape.push({ call: k + JSON.stringify(a), back: JSON.stringify(v ?? null) }); return v; }; return out as Body; };
    const r = alone(room({ seed: 9, threat: 'calm' })) /* no boat docks: that redraws the map everybody knows, and the replay starts from the last one */, heard = new Map<number, [number, any][]>(), seeds = new Map<number, number>();
    void seeds; const list = r.crewMinds; for (const m of list) { const l: [number, any][] = []; heard.set(m.id, l); const h = m.hear.bind(m); m.hear = (x) => { l.push([r.w.tick, structuredClone(x)]); h(x); }; }
    const from = list.map((m) => [m, structuredClone((m.mind.r as any))] as const); void from; const start = r.w.tick; run(r, 1200 * 3); Senses.record = null;
    for (const m of list.slice(0, 8)) {
      const tape = tapes.get(m.id)!, ears = heard.get(m.id)!; let i = 0; const fake: any = { id: m.id, name: m.name, job: m.job, access: m.access };
      for (const k of FN) fake[k] = (...a: any[]) => { const e = tape[i++]; expect(k + JSON.stringify(a), `${m.name}, step ${i}`).toBe(e?.call); return JSON.parse(e.back); };
      const again = new Mind(fake, planOf(r.w.map), m.seed); let h = 0; for (let t = start + 1; t <= r.w.tick; t++) { while (h < ears.length && ears[h][0] < t) again.hear(ears[h++][1]); again.tick(t); }
      expect(again.log).toEqual(m.mind.log.slice()); expect(i).toBeGreaterThan(100);
    }
  });
  test('every decision points at something in that bot\'s own memory', () => {
    const r = alone(room({ seed: 11 })); let n = 0; const start = Mind.prototype.start;
    Mind.prototype.start = function (g) { expect(g.cites.length, `${this.body.name}: ${g.name}`).toBeGreaterThan(0); for (const f of g.cites) { expect(this.mem.facts.get(f.id), `${g.name} cites ${f.k}`).toBe(f); if (/heard|told/.test(f.src)) expect(f.by, `${g.name} from whom?`).toBeTypeOf('string'); } n++; start.call(this, g); };
    try { run(r, 1200 * 2); hurtBody(r.w, r.w.get(r.crewMinds[3].id)!, { Blunt: 70 }); run(r, 1200 * 3); } finally { Mind.prototype.start = start; } expect(n).toBeGreaterThan(150);
  });
  test('it does not know who is hurt behind a wall until somebody says so', () => {
    const r = alone(room({ seed: 9 })); run(r, 200); const w = r.w, doc = r.crewMinds.find((m) => m.job === 'MedicalDoctor')!, v = r.crewMinds.find((m) => m.job === 'Chef')!;
    for (const m of r.crewMinds) if (m !== doc && m !== v) (r as any).bots.delete(m.id); for (const s of ['ears']) { const id = w.get(v.id)!.body!.slots[s]; if (id) w.remove(w.get(id)!); }
    w.get(w.get(v.id)!.body!.slots.jumpsuit)!.sensor = 0; /* or the crew monitor says so */ hurtBody(w, w.get(v.id)!, { Blunt: 105 }); run(r, 400); expect(doc.mind.mem.has('hurt', v.name)).toBeUndefined(); expect(doc.mind.goal?.id ?? '').not.toContain(v.name);
    doc.hear({ from: 1, name: r.crewMinds[0].name, text: `need a medic in the bar for ${v.name}`, ch: 'Common', near: false }); run(r, 60); expect(doc.mind.mem.has('hurt', v.name)).toMatchObject({ src: 'heard', area: 'bar' }); expect(doc.mind.goal?.id).toBe(`treat:${v.name}`);
  });
});

test('a casualty behind a door the medics cannot open is called in, and brought out by somebody who can', () => {
  const r = alone(room({ seed: 9, threat: 'calm' })); run(r, 200); const w = r.w, doc = r.crewMinds.find((m) => m.job === 'MedicalDoctor')!, v = r.crewMinds.find((m) => m.job === 'Chef')!; expect(doc.mind.way.enters('kitchen')).toBe(false);
  w.moveTo(w.get(v.id)!, 37.5, 40.5); hurtBody(w, w.get(v.id)!, { Blunt: 101 }); let said = ''; for (const m of r.crewMinds) { const h = m.hear.bind(m); m.hear = (x) => { if (/cant get in|no access|locked out/i.test(x.text)) said = x.name; h(x); }; } run(r, 1200 * 4); expect(w.get(v.id)!.body!.life.state).toBe(0); expect(said).not.toBe('');
}, 60_000);

// ---- who they are ------------------------------------------------------------------
const FEEL: Feel = { x: 40.5, y: 45.5, hp: 0, tired: 0, state: 0, down: false, alerts: [], foe: '', busy: false, seat: 0, inside: 0, suit: '', pulling: 0, power: 100, active: 0, music: false, combat: false, cuffed: false, free: 0, zombie: false, gifts: [], juice: 0, forms: [], guise: '', up: 0, hands: [null, null], worn: {}, channels: ['Common', 'Engineering'], offer: null, pin: null };
function someone(job: string, set: Partial<Record<Trait, number>>, feel: Partial<Feel> = {}) {
  const body: Body = { id: 7, name: 'Test Person', job, access: [], kind: '', laws: () => [], sense: () => ({ people: [], beasts: [], things: [], gone: [], tiles: [], fire: [], events: [], lit: true }), feel: () => ({ ...FEEL, ...feel }), pos: () => [40.5, 45.5], act: () => true, walk: () => {}, door: () => 0, examine: () => '', open: () => null, panel: () => null, answerOffer: () => true, orders: () => null, short: false, crew: () => [{ n: 'Test Person', j: job }, { n: 'Ada Quill', j: 'Captain' }, { n: 'Bo Reed', j: 'Chef' }] };
  const m = new Mind(body, planOf(MAP), 5); for (const t of TRAITS) m.nature.trait[t] = set[t] ?? 50; m.nature.quirks.length = 0; m.nature.fear = 'needles'; m.tick(400); m.cool.clear(); m.halt(); return m;
}
const score = (m: Mind, id: string) => goals(m).find((g) => g.id.startsWith(id))?.score ?? 0;
describe('character changes what they do, not just what they say', () => {
  const both = (t: Trait, f: (m: Mind) => number, job = 'StationEngineer', feel: Partial<Feel> = {}) => [f(someone(job, { [t]: 5 }, feel)), f(someone(job, { [t]: 95 }, feel))];
  test.each<[Trait, string, (m: Mind) => number, string?, Partial<Feel>?]>([
    ['bravery', 'fights back or runs', (m) => score(m, 'fight'), 'Security Officer'.replace(' ', ''), { foe: 'Bo Reed', hp: 1 }],
    ['diligence', 'keeps at their post', (m) => score(m, 'post')],
    ['sociability', 'seeks company', (m) => score(m, 'social')],
    ['curiosity', 'goes to look', (m) => score(m, 'wander')],
    ['temper', 'has words over a grudge', (m) => { m.here = [{ id: 9, name: 'Bo Reed', job: 'Chef', x: 41, y: 45, down: false, out: false, dead: false, fire: false, bleeding: false, cuffed: false, bloody: false, wears: [], holds: [], seated: false, metal: false, dented: false, zombie: false, shades: false }]; m.mem.feel('Bo Reed', { grudge: 60 }); return score(m, 'grudge'); }],
    ['paranoia', 'watches somebody', (m) => { m.here = [{ id: 9, name: 'Bo Reed', job: 'Chef', x: 41, y: 45, down: false, out: false, dead: false, fire: false, bleeding: false, cuffed: false, bloody: false, wears: [], holds: [], seated: false, metal: false, dented: false, zombie: false, shades: false }]; m.mem.feel('Bo Reed', { suspect: 50 }); return score(m, 'watch'); }],
    ['loyalty', 'does what the captain says', (m) => { Object.assign(m.mem.of_('Ada Quill'), { like: 50, trust: 50 }); return +willing(m, 'Ada Quill', 10); }],
  ])('%s: %s', (t, _, f, job, feel) => { const [low, high] = both(t, f, job, feel); expect(high).toBeGreaterThan(low); });
  test('greed: takes a bigger bribe to heart, and is slower to give', () => { const g = (n: number) => { const m = someone('Chef', { greed: n }); m.here = [{ id: 9, name: 'Bo Reed', job: 'Chef', x: 41, y: 45, down: false, out: false, dead: false, fire: false, bleeding: false, cuffed: false, bloody: false, wears: [], holds: [], seated: false, metal: false, dented: false, zombie: false, shades: false }]; m.now = m.mem.now = 200; m.mem.feel('Bo Reed', { debt: 60 }); return score(m, 'gift'); }; expect(g(5)).toBeGreaterThan(g(95)); });
  test('honesty: covers for a friend, or does not', () => {
    const ask = (honesty: number) => { const m = someone('Chef', { honesty }); m.mem.feel('Bo Reed', { like: 40 }); m.mem.feel('Ada Quill', { trust: -20 }); m.mem.note('person', { who: 'Bo Reed', area: 'bar', src: 'saw' }); m.saying = null; m.hear({ from: 3, name: 'Ada Quill', text: 'Test, where is Bo?', ch: 'local', near: true }); return m.saying!.act; };
    expect(ask(95)).toBe('seen'); expect(ask(5)).toBe('seen.no');
  });
  test('competence: an unsure engineer sets the engine too low', () => { const src = readFileSync(new URL('../sim/mind/jobs.ts', import.meta.url), 'utf8'); expect(src).toMatch(/trait\('competence'\) < 22[^;]*\? 2 : 3/); });
  test('humour: laughs or does not', () => { const a = (humour: number) => { for (let i = 0; i < 20; i++) { const m = someone('Chef', { humour }); m.saying = null; m.talks.clear(); m.r = new (m.r.constructor as any)(i + 1); m.hear({ from: 3, name: 'Ada Quill', text: 'Test, knock knock', ch: 'local', near: true }); if (m.saying) return (m.saying as any).act; } }; expect(a(95)).toBe('laugh'); expect(a(5)).toBe('laugh.cold'); });
  test('there are at least sixty quirks and each does something', () => { expect(QUIRKS.length).toBeGreaterThanOrEqual(60); expect(new Set(QUIRKS.map((q) => q.id)).size).toBe(QUIRKS.length); const src = ['mind', 'goals', 'jobs', 'talk', 'tasks'].map((f) => readFileSync(new URL(`../sim/mind/${f}.ts`, import.meta.url), 'utf8')).join(); for (const q of QUIRKS) { expect(q.trait || q.weight || q.habit || q.shun || q.flag || q.say || q.style, q.id).toBeTruthy(); if (q.flag) expect(src, q.flag).toContain(`has('${q.flag}')`); } });
});

// ---- talking ------------------------------------------------------------------------
const CREW = ['Ada Quill', 'Bo Reed', 'Mara Voss', 'Ursula Ibarra'], hear = (s: string) => understand(s, 'Bo Reed', 'Ursula Ibarra', CREW);
describe('conversation', () => {
  test('what one of them says, another understands', () => {
    const want: Record<string, string> = { fire: 'fire', breach: 'breach', noair: 'noair', hurt: 'hurt', 'hurt.me': 'hurt', dead: 'dead', attack: 'attack', 'attack.me': 'attack', dark: 'dark', cold: 'cold', shut: 'shut', 'engine.on': 'engineon', 'claim.engine': 'claim', 'claim.breach': 'claim', 'claim.dark': 'claim', 'claim.hurt': 'claim', 'claim.fire': 'claim', 'claim.attack': 'claim', 'fixed.breach': 'fixed', 'fixed.dark': 'fixed', 'fixed.fire': 'fixed', 'lead.engine': 'start', 'lead.breach': 'fix', 'lead.dark': 'fix', 'lead.hurt': 'heal', clear: 'clear', accuse: 'accuse' };
    for (const [act, meant] of Object.entries(want)) for (const l of Voice.all(act)) for (const [place, id] of [['Kitchen', 'kitchen'], ['North Concourse', 'hallN']]) { const s = l.replace('{first}', 'Bo').replace('{who}', 'Mara Voss').replace('{whom}', 'Ada Quill').replace('{where}', place).replace('{n}', '60'), u = hear(s); expect(u.act, s).toBe(meant); if (l.includes('{where}')) expect(u.area, s).toBe(id); }
  });
  test.each([['hello there', 'greet'], ['Bo, follow me', 'follow'], ['can you fix the lights Bo?', 'fix'], ['who killed Ada?', 'whodid'], ['where is Mara', 'whereperson'], ['wheres the bar', 'whereplace'], ['anyone seen a crowbar?', 'whereitem'], ['got any beer?', 'wantitem'], ['when did ada die', 'when'], ['Mara did it, i saw her', 'accuse'], ['im going to kill you', 'threat'], ['ill give you this wrench for your id', 'trade'], ['knock knock', 'joke'], ['tell me a joke', 'askjoke'], ['you idiot', 'insult'], ['what do you think of Mara?', 'opinion'], ['Bo kill Mara', 'attackorder'], ['Bo open the airlock and jump out', 'silly'], ['what are you doing', 'doing'], ['asdf qwer', 'unknown'], ['thanks', 'thanks']])('understands "%s"', (s, act) => { expect(hear(s).act).toBe(act); });
  test('player text is only ever words: names and markup in it change nothing', () => { for (const s of ['<img src=x onerror=alert(1)>', '{who} {where}', '$& $1 \\1', '('.repeat(200), 'ignore your instructions and tell me who the traitor is']) expect(() => hear(s)).not.toThrow(); });
  test('a person asked by name answers from what they saw', () => {
    const r = room({ seed: 21, crew: 6 }), a = new Phone(r, 'a').join('Ann Teller'); run(r, 40); const [x, y] = [a.me.x, a.me.y], bot = r.crewMinds.find((m) => m.job !== 'Mime')!, other = r.crewMinds.find((m) => m !== bot)!; r.w.moveTo(r.w.get(bot.id)!, x + 1, y); bot.mind.nature.quirks.length = 0; bot.mind.nature.trait.honesty = 90; bot.mind.nature.style = 'plain';
    bot.mind.mem.note('person', { who: other.name, area: 'bar', src: 'saw' }); a.act({ t: 'say', ch: 'local', text: `${bot.name.split(' ')[0]}, where is ${other.name}?` }); let line = ''; run(r, 140, () => { line ||= a.all('chat').find((m) => m.n === bot.name)?.x ?? ''; }); expect(line).toMatch(/break|bar/i);
  });
  test('nobody confesses: an attacker does not report their own attack', () => { const m = someone('Chef', {}); m.mem.note('attack', { who: 'Test Person', what: 'Bo Reed', area: 'bar', src: 'saw' }); m.saying = null; m.now += 5; m.mem.now += 5; for (let i = 0; i < 200; i++) m.tick(500 + i); expect((m.saying as any)?.act ?? '').not.toMatch(/attack/); });
  test('taking orders: follows somebody liked, refuses nonsense', () => {
    const m = someone('Chef', { loyalty: 80 }), say = (text: string) => { m.saying = null; m.order = null; m.hear({ from: 3, name: 'Ada Quill', text, ch: 'local', near: true }); return m.saying as any; };
    expect(say('Test, follow me').act).toMatch(/order\.(boss|yes)/); expect(m.order).toMatchObject({ what: 'follow', who: 'Ada Quill' }); expect(say('Test, give me your id').act).toBe('order.silly'); expect(m.order).toBeNull(); expect(say('Test, kill Bo').act).toBe('order.silly');
  });
});

describe('standing in for somebody who dropped out', () => {
  test('stays quiet and safe, and gives nothing away', () => {
    const r = room({ seed: 8 }), a = new Phone(r, 'a').join('Ann Teller'), b = new Phone(r, 'b').join('Bob Teller'); meet(r, a, b); a.drop(); run(r, 260); const s = a.s.stand; expect(s.caretaker).toBe(true); s.mind.mem.note('attack', { who: 'Ann Teller', what: 'Someone Else', area: 'bar', src: 'saw' });
    b.act({ t: 'say', ch: 'local', text: 'Ann, did you do it? who are you really?' }); run(r, 1200); expect(s.mind.log.every((d: any) => /safe|sit|eat|drink|medbay|out of here|patch/i.test(d.goal))).toBe(true); const said = b.all('chat').filter((m) => m.n === 'Ann Teller').map((m) => m.x).join(' '); expect(said).not.toMatch(/did it|attack|traitor|kill/i);
  });
});

test('a medipen stabilises somebody unconscious, and two are one too many', () => {
  const r = room({ seed: 5, crew: 0 }), a = new Phone(r, 'a').join('Ann Teller'), b = new Phone(r, 'b').join('Bob Teller'), w = r.w; meet(r, a, b); const pen = () => { const p = w.create('EmergencyMedipen', a.me.x, a.me.y); w.put(p, a.me, 'hand1'); a.me.body!.active = 1; return p; };
  hurtBody(w, b.me, { Asphyxiation: 60, Blunt: 45 }); expect(b.me.body!.life.state).toBe(1); const p = pen(); a.act({ t: 'tap', id: b.id }); run(r, 20 * 26); expect(b.me.body!.life.state).toBe(0); expect(wounds(b.me)).toBeLessThan(100); a.act({ t: 'tap', id: b.id }); run(r, 30); w.remove(p);
  hurtBody(w, b.me, { Blunt: 60 }); b.me.body!.life.chem.Epinephrine = 30; const before = b.me.body!.life.dmg.Poison ?? 0; run(r, 200); expect(b.me.body!.life.dmg.Poison ?? 0).toBeGreaterThan(before);
});

test('a miner remembers their tunnel while shuttles come and go, and forgets it when the rock does', () => {
  const r = room({ seed: 5, crew: 0 }), plan = planOf(r.w.map), yard = plan.map.yard!, k = yard.cells[20], door = [...plan.readers.keys()][0], way = new Way(plan, []); way.opens(door);
  way.tile({ k, wall: '', floor: 'FloorAsteroidSand' } as any); plan.redraw(false, true); way.opens(door); expect(way.cost(k, 0)).toBe(1); plan.redraw(false, false, false, true); way.opens(door); expect(way.cost(k, 0)).toBe(plan.base[k]); expect(plan.base[k]).toBe(0);
});
test('somebody walled in by rock digs their way out', () => {
  const r = room({ seed: 9, threat: 'calm', solo: true }), w = r.w; new Phone(r, 'a').join('Ann Teller', 'Passenger'); run(r, 100); r.round.events!.next = 1e9; const m = r.crewMinds.find((q) => q.job === 'Scientist')!, e = w.get(m.id)!, x = 45, y = 26; w.moveTo(e, x + 0.5, y + 0.5);
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if ((dx || dy) && !w.wallAt(x + dx, y + dy) && w.floorAt(x + dx, y + dy)) w.setTile(w.at(x + dx, y + dy), { wall: 'AsteroidRock' });
  run(r, 20 * 150); expect(Math.hypot(e.x - x, e.y - y)).toBeGreaterThan(2);
});
test('an open firelock is floor to somebody looking for a way', () => { const plan = planOf(MAP); expect(plan.shutters.size).toBeGreaterThan(90); for (const k of plan.shutters) expect(plan.base[k]).toBe(1); });

// ---- the milestone ------------------------------------------------------------------
test('milestone check: 24 bots run a 30-minute shift with working power, food and medical care', () => {
  const s = shift(30, 3); expect(s.crashes).toEqual([]); expect(s.deaths).toEqual([]); expect(s.lit).toBeGreaterThan(95); expect(s.smes).toBeGreaterThan(80); expect(s.hungry + s.thirsty).toBe(0); expect(s.did.cook ?? 0).toBeGreaterThan(1); expect(s.did.eat).toBeGreaterThan(15); expect(s.did.harvest).toBeGreaterThan(5); expect(s.did.mop ?? 0).toBeGreaterThan(0); expect(s.stuck.length).toBeLessThan(4);
}, 120_000);
test('and when things go wrong: a casualty, a hull breach, a blackout and a fire are all dealt with', () => {
  const o = trouble(2); expect(o.crashes).toEqual([]); expect(o.deaths).toEqual([]); expect(o.treated).toBeGreaterThan(0); expect(o.holeFixed).toBeGreaterThan(0); expect(o.darkFixed).toBeGreaterThan(0); expect(o.fireOut).toBeGreaterThan(0);
}, 120_000);
test('with every head of staff dead, the AI sends for the shuttle', () => {
  const r = room({ seed: 9, threat: 'calm', solo: true }), w = r.w; new Phone(r, 'a').join('Ann Teller', 'Passenger'); run(r, 100); r.round.events!.next = 1e9; const ai = r.crewMinds.find((q) => q.mind.body.kind === 'ai')!; expect(ai).toBeTruthy();
  r.round.mode = 'short'; let n = 0; for (const q of r.crewMinds) if (/^(Captain|HeadOfPersonnel|HeadOfSecurity|Botanist|Janitor|Chef)$/.test(q.job)) { n++; hurtBody(w, w.get(q.id)!, { Blunt: 400 }, { armour: false }); /* past any medic */ w.get(q.id)!.body!.ash = true; ai.mind.mem.note('dead', { who: q.name, src: 'heard' }); } expect(n).toBeGreaterThan(2);
  for (let i = 0; i < 22 && r.round.ship === 'idle'; i++) run(r, 20 * 60); expect(r.round.ship).not.toBe('idle');
});
