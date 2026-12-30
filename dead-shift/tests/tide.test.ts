import { describe, expect, test } from 'vitest';
import data from '../content/ours/tide.json' with { type: 'json' };
import { MAP, Phone, room, run } from './helpers.ts';
import { PROTOS } from '../sim/content.ts';
import { Mind } from '../sim/mind/mind.ts';
import { goals } from '../sim/mind/goals.ts';
import { TRAITS } from '../sim/mind/nature.ts';
import type { Trait } from '../sim/mind/nature.ts';
import { planOf } from '../sim/mind/plan.ts';
import { Voice, understand } from '../sim/mind/speech.ts';
import { COVET, tideTalk } from '../sim/mind/tide.ts';
import { replies } from '../client/replies.ts';
import type { Body, Feel, SeenPerson } from '../sim/mind/types.ts';

const CREW = ['Ada Quill', 'Bo Reed', 'Mara Voss', 'Ursula Ibarra'], hear = (s: string) => understand(s, 'Bo Reed', 'Ursula Ibarra', CREW);
const FEEL: Feel = { x: 40.5, y: 45.5, hp: 0, tired: 0, state: 0, down: false, alerts: [], foe: '', busy: false, seat: 0, inside: 0, suit: '', pulling: 0, power: 100, active: 0, music: false, combat: false, cuffed: false, free: 0, zombie: false, gifts: [], juice: 0, forms: [], guise: '', up: 0, hands: [null, null], worn: {}, channels: ['Common', 'Engineering'], offer: null, pin: null };
const see = (name: string, job: string, more: Partial<SeenPerson> = {}): SeenPerson => ({ id: 9, name, job, x: 41, y: 45, down: false, out: false, dead: false, fire: false, bleeding: false, cuffed: false, bloody: false, wears: [], holds: [], seated: false, metal: false, dented: false, zombie: false, shades: false, ...more });
function someone(job: string, set: Partial<Record<Trait, number>> = {}, feel: Partial<Feel> = {}) {
  const body: Body = { id: 7, name: 'Test Person', job, access: [], kind: '', laws: () => [], sense: () => ({ people: [], beasts: [], things: [], gone: [], tiles: [], fire: [], events: [], lit: true }), feel: () => ({ ...FEEL, ...feel }), pos: () => [40.5, 45.5], act: () => true, walk: () => {}, door: () => 0, examine: () => '', open: () => null, panel: () => null, answerOffer: () => true, orders: () => null, short: false, crew: () => [{ n: 'Test Person', j: job }, { n: 'Ada Quill', j: 'Captain' }, { n: 'Bo Reed', j: 'Chef' }, { n: 'Mara Voss', j: 'StationEngineer' }, { n: 'Sam Cole', j: 'SecurityOfficer' }] } as Body;
  const m = new Mind(body, planOf(MAP), 5); for (const t of TRAITS) m.nature.trait[t] = set[t] ?? 50; m.nature.quirks.length = 0; m.nature.fear = 'needles'; m.tick(400); m.cool.clear(); m.halt(); m.saying = null; m.tide.set = true; m.now = m.mem.now = 500; return m;
}
const said = (m: Mind) => (m.saying as { act: string } | null)?.act ?? '', goal = (m: Mind, id: string) => goals(m).find((g) => g.id.startsWith(id));
const say = (m: Mind, name: string, text: string, ch = 'local') => { m.saying = null; m.hear({ from: 3, name, text, ch, near: ch === 'local' }); };
const bay = (() => { const p = planOf(MAP), t = p.tiles.get('engBay')![6]; return { x: (t % p.w) + 0.5, y: Math.floor(t / p.w) + 0.5 }; })();
/** A pair of gloves they knew about, gone, with these people seen in the room since. */
function robbed(callers: [string, string][], temper = 60) { const m = someone('StationEngineer', { bravery: 60, temper }); m.mem.things.set(50, { id: 50, p: 'ClothingHandsGlovesColorYellow', ...bay, s: 0, t: 490 } as any); for (const [n, j] of callers) { m.mem.of_(n).job = j; m.mem.met(see(n, j), 'engBay', ''); m.tide.callers.push({ who: n, area: 'engBay', t: 495 }); } (m.body as any).sense = () => ({ people: [], beasts: [], things: [], gone: [50], tiles: [], fire: [], events: [], lit: true }); m.look(); return m; }

describe('what is said about it is understood by everybody', () => {
  const want: Record<string, string> = { missing: 'missing', confront: 'confront', 'confront.air': 'confront', borrow: 'borrow', 'gripe.dark': 'gripe', 'gripe.breach': 'gripe', 'gripe.hungry': 'gripe', 'gripe.body': 'gripe', 'gripe.law': 'gripe', backed: 'backed', protest: 'protest', demand: 'demand', strike: 'strike', 'strike.end': 'strikeend', 'tip.missing': 'tip', 'invite.quiz': 'invite', 'law.where': 'whereperson' };
  test.each(Object.entries(want))('%s', (act, meant) => {
    for (const c of COVET) for (const l of Voice.all(act)) { const s = l.replace(/\{first\}/g, 'Bo').replace(/\{who\}/g, 'Mara Voss').replace(/\{where\}/g, 'Kitchen').replace(/\{what\}/g, c.name).replace(/\{mins\}/g, '6').replace(/\{n\}/g, '4').replace(/\{want\}/g, 'the power back'), u = hear(s); expect(u.act, s).toBe(meant); if (/missing|confront|borrow/.test(act) && l.includes('{what}') && act !== 'tip.missing') expect(u.what, s).toBe(c.id); if (act.startsWith('gripe.')) expect(u.what, s).toBe(act.slice(6)); if (l.includes('{where}')) expect(u.area, s).toBe('kitchen'); }
  });
  test.each([['Bo, did you steal my multitool', 'confront'], ['someone stole my toolbox', 'missing'], ['can i borrow your welder?', 'borrow'], ['im sick of this', 'gripe'], ['we are on strike!!', 'strike'], ['the strike is over', 'strikeend'], ['give us the lights back or we strike', 'demand']])('a player says %s', (s, act) => { expect(hear(s).act).toBe(act); });
  test('what can go missing exists, and is where people look for it', () => { const all = Object.keys(PROTOS); for (const c of COVET) { expect(all.some((p) => c.p.test(p)), c.id).toBe(true); for (const a of c.at) expect(planOf(MAP).tiles.has(planOf(MAP).real(a)), a).toBe(true); } for (const q of data.quiz) expect(q.a.toLowerCase(), q.q).toMatch(new RegExp(`\\b(${q.re})\\b`)); });
});

describe('things that walk', () => {
  test('whoever was last in the room is asked, and nobody else', () => { const m = robbed([['Bo Reed', 'Chef']]); expect(m.mem.of('missing')[0]).toMatchObject({ who: 'Bo Reed', what: 'gloves', area: 'engBay' }); expect(goal(m, 'confront')?.name).toContain('Bo Reed'); });
  test('nobody seen, nobody blamed', () => { expect(robbed([]).mem.of('missing').every((f) => !f.who)).toBe(true); });
  test('the wrong person can be asked', () => { const m = robbed([['Bo Reed', 'Chef']]); expect(m.mem.of_('Bo Reed').suspect).toBeGreaterThan(0); });
  test('an honest person hands it back, and somebody who does not have it is offended', () => {
    const m = someone('Chef', { honesty: 90 }); m.f.worn.gloves = { id: 50, p: 'ClothingHandsGlovesColorYellow', name: 'x' } as any; m.tide.lifted.push({ id: 50, c: COVET[0], lent: false }); say(m, 'Mara Voss', 'Test, did you take the insulated gloves from Engineering Bay?'); expect(said(m)).toBe('ownup'); expect(m.goal?.id).toBe('giveback');
    const n = someone('Chef', { honesty: 90 }); say(n, 'Mara Voss', 'Test, did you take the insulated gloves from Engineering Bay?'); expect(said(n)).toMatch(/^denied/); expect(n.mem.of_('Mara Voss').grudge).toBeGreaterThan(0);
  });
  test('a liar says no with them on', () => { const m = someone('Chef', { honesty: 5, greed: 90 }); m.f.worn.gloves = { id: 50, p: 'ClothingHandsGlovesColorYellow', name: 'x' } as any; m.tide.lifted.push({ id: 50, c: COVET[0], lent: false }); say(m, 'Mara Voss', 'Test, did you take the insulated gloves from Engineering Bay?'); expect(said(m)).toBe('denied'); });
  test('honest people do not help themselves, and officers never do', () => { const has = (job: string, honesty: number) => !!goal(someone(job, { honesty, greed: 80 }), 'covet'); expect(has('Passenger', 30)).toBe(true); expect(has('Chef', 20)).toBe(true); expect(has('Chef', 90)).toBe(false); expect(has('SecurityOfficer', 10)).toBe(false); });
  test('having something that is not theirs is never a sign of secret orders', () => {
    const r = room({ seed: 5, threat: 'calm', solo: true }); Object.defineProperty(r, 'connected', { get: () => 1 }); r.round.events!.next = 1e9; run(r, 1200 * 14); const thieves = r.crewMinds.filter((m) => m.mind.tide.lifted.length); expect(thieves.length).toBeGreaterThan(0); for (const m of thieves) expect(m.mind.orders?.goals?.length ?? 0).toBe(0);
  }, 60_000);
});

describe('fed up', () => {
  const dark = (m: Mind) => { const f = m.mem.note('dark', { what: 'dark', area: 'bar', src: 'saw' }); f.first = 100; return m; };
  test('people back a complaint they share more than one they do not', () => { const n = (own: boolean) => { let k = 0; for (let i = 0; i < 40; i++) { const m = someone('Chef', { loyalty: 60 }); if (own) dark(m); m.r = new (m.r.constructor as any)(i + 1); m.mem.note('gripe', { who: 'Mara Voss', what: 'dark', src: 'heard', by: 'Mara Voss' }); m.now += 4; m.mem.now += 4; tideTalk(m); k += +(said(m) === 'backed'); } return k; }; expect(n(true)).toBeGreaterThan(n(false) + 8); });
  test('two voices are enough to act on', () => { const m = dark(someone('Chef')); m.tide.cause = { k: 'dark', area: 'bar', t: 490, backers: new Set(), stage: 0 }; say(m, 'Mara Voss', 'Test is right, you know', 'Common'); say(m, 'Bo Reed', 'what Test said', 'Common'); expect(m.tide.cause!.backers.size).toBe(2); m.tide.cause!.t = 480; expect(goal(m, 'protest')?.id).toBe('protest'); });
  test('a head of staff answers to their title', () => { const m = someone('Captain'); say(m, 'Mara Voss', 'Captain, we want the power back, or we stop work', 'Common'); expect(said(m)).toMatch(/^demand\./); const n = someone('ChiefEngineer'); say(n, 'Mara Voss', 'Captain, we want the power back, or we stop work', 'Common'); expect(said(n)).toBe(''); });
  test('one voice is not a movement', () => { const m = dark(someone('Chef')); m.tide.cause = { k: 'dark', area: 'bar', t: 480, backers: new Set(['Bo Reed']), stage: 0 }; expect(goal(m, 'protest')).toBeUndefined(); });
  test('a head of staff answers a demand, and numbers count', () => { const yes = (n: number) => { let k = 0; for (let i = 0; i < 60; i++) { const m = someone('ChiefEngineer', { temper: 75, sociability: 30 }); m.r = new (m.r.constructor as any)(i * 7 + 1); say(m, 'Mara Voss', `Test, there are ${n} of us here. we want the power back, or we stop work`, 'Common'); k += +(said(m) === 'demand.yes'); } return k; }; expect(yes(6)).toBeGreaterThan(yes(1) + 10); });
  test('on strike the everyday work stops, and the wounded are still seen to', () => { const m = someone('Chef'); m.tide.strike = m.now + 100; const l = goals(m); expect(l.some((g) => g.id === 'post')).toBe(false); expect(l.some((g) => g.id === 'picket')).toBe(true); });
  test('medics and officers do not walk out', () => { for (const j of ['MedicalDoctor', 'SecurityOfficer', 'Captain']) { const m = someone(j, { loyalty: 5, diligence: 5 }); say(m, 'Mara Voss', 'tools down, everybody. we are on strike', 'Common'); expect(m.tide.strike, j).toBe(-1); } const m = someone('Chef', { loyalty: 5, diligence: 5 }); say(m, 'Mara Voss', 'tools down, everybody. we are on strike', 'Common'); expect(m.tide.strike).toBeGreaterThan(m.now); });
  test('a player can start one', () => { const m = someone('Janitor', { loyalty: 10, diligence: 10 }); say(m, 'Bo Reed', 'thats it, we are on strike', 'Common'); expect(m.tide.strike).toBeGreaterThan(m.now); say(m, 'Bo Reed', 'the strike is over', 'Common'); expect(m.tide.strike).toBe(-1); });
});

describe('having it out', () => {
  const pair = (feel: Partial<Feel> = {}, set: Partial<Record<Trait, number>> = {}) => { const m = someone('Chef', { temper: 75, bravery: 60, ...set }, feel); m.area = 'bar'; m.here = [see('Mara Voss', 'StationEngineer')]; m.mem.feel('Mara Voss', { grudge: 50 }); m.f.alerts = feel.alerts ?? []; return !!goal(m, 'brawl'); };
  test('takes a grudge and a temper', () => { expect(pair()).toBe(true); expect(pair({}, { temper: 5 })).toBe(false); });
  test('a real station brawl never kills anybody', () => {
    const r = room({ seed: 9, threat: 'calm', solo: true }), w = r.w; new Phone(r, 'a').join('Ann Teller', 'Passenger'); run(r, 100); r.round.events!.next = 1e9; const [a, b] = r.crewMinds.filter((m) => /Chef|Botanist|Janitor|Bartender|CargoTechnician/.test(m.job)), bar = planOf(r.w.map).tiles.get('bar')!, q = bar.findIndex((k, n) => n >= 20 && bar[n + 1] === k + 1), p = { 20: bar[q], 21: bar[q + 1] } as Record<number, number>, /* two tiles side by side */ W = r.w.map.w; for (const [i, m] of [a, b].entries()) { w.moveTo(w.get(m.id)!, (p[20 + i] % W) + 0.5, Math.floor(p[20 + i] / W) + 0.5); m.mind.nature.quirks.length = 0; Object.assign(m.mind.nature.trait, { temper: 95, bravery: 80, loyalty: 5 }); m.mind.cool.clear(); m.mind.tide.set = true; } a.mind.mem.feel(b.name, { grudge: 70 }); run(r, 30, () => { a.mind.halt(); w.moveTo(w.get(b.id)!, (p[21] % W) + 0.5, Math.floor(p[21] / W) + 0.5); }); /* a moment to see who is in the room */ a.mind.cool.clear(); a.mind.halt();
    let blows = 0; run(r, 1200 * 2, () => { if (a.mind.tally.get('brawls')) blows = 1; else w.moveTo(w.get(b.id)!, (p[21] % W) + 0.5, Math.floor(p[21] / W) + 0.5); /* no slipping into the kitchen */ }); expect(blows).toBe(1); for (const m of [a, b]) expect(w.get(m.id)!.body!.life.state).toBe(0);
  }, 60_000);
});

describe('a quiz', () => {
  test('whoever says it first has the point, bot or not', () => { const m = someone('Bartender'); m.tide.quiz = { re: /\bointment\b/, by: '' }; say(m, 'Bo Reed', 'is it bandages'); expect(m.tide.quiz!.by).toBe(''); say(m, 'Mara Voss', 'ointment!'); say(m, 'Bo Reed', 'ointment'); expect(m.tide.quiz!.by).toBe('Mara Voss'); });
  test('an answer is not taken for an emergency', () => { const m = someone('Chef'); say(m, 'Bo Reed', 'question 1. what does a red firelock mean'); say(m, 'Mara Voss', 'no air in the Bar'); expect(m.mem.of('noair').length).toBe(0); m.now += 60; m.mem.now += 60; say(m, 'Mara Voss', 'no air in the Bar'); expect(m.mem.of('noair').length).toBe(1); });
});

describe('answering with one tap', () => {
  const ask = (x: string, n = 'Mara Voss', id = 5) => replies([{ n, x, ch: 'Common', id, at: 0 }], { id: 1, name: 'Bo Reed' }, 'Kitchen', 5000).map((r) => r.text);
  test('what a tap says is understood', () => {
    const want: [string, string[]][] = [['i am fed up. a whole station and not one sandwich', ['backed']], ['tools down, everybody. we are on strike', ['strike', '']]]; for (const [x, acts] of want) { const l = ask(x); expect(l.length).toBeGreaterThan(0); for (const [i, a] of acts.entries()) if (a) expect(understand(l[i], 'Mara Voss', 'Bo Reed', [...CREW]).act, l[i]).toBe(a); }
    expect(ask('Bo, did you take the welder from Kitchen?')).toHaveLength(2); expect(ask('Ada, did you take the welder from Kitchen?')).toHaveLength(0);
    const own = (x: string) => ask(x, 'Bo Reed', 1); expect(hear(own('I am fed up with this. Is anybody in charge?')[0]).act).toBe('protest'); expect(hear(own('Enough is enough. Everybody who is fed up, Kitchen, now')[0]).act).toBe('demand'); expect(hear(own('we are on strike')[0]).act).toBe('strikeend');
  });
  test('a refusal and an admission are told apart', () => { for (const [i, act] of [[0, 'no'], [1, 'yes']] as const) { const m = someone('StationEngineer'); m.tide.query = { who: 'Bo Reed', k: 'confront', t: 500, said: '' }; say(m, 'Bo Reed', replies([{ n: 'Test Person', x: 'Bo, have you got our welder?', ch: 'local', id: 5, at: 0 }], { id: 1, name: 'Bo Reed' }, 'Kitchen', 5000)[i].text); expect(m.tide.query!.said).toBe(act); } });
  test('old news needs no answer', () => { expect(replies([{ n: 'Mara Voss', x: 'i am fed up', ch: 'Common', id: 5, at: 0 }], { id: 1, name: 'Bo Reed' }, 'Kitchen', 60_000)).toEqual([]); });
});
