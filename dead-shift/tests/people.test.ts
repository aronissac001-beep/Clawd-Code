// Who they are: characters, opinions, memories of people, wants and fears.
import { describe, expect, test } from 'vitest';
import { MAP, Phone, room, run } from './helpers.ts';
import { planOf } from '../sim/mind/plan.ts';
import { understand } from '../sim/mind/speech.ts';
import { CHARACTERS, FEARS, WANTS, characterOf } from '../sim/mind/nature.ts';
import { TOPICS, leaning, likes, pursuitOf } from '../sim/mind/banter.ts';
import { patter } from '../sim/mind/patter.ts';
import pursuits from '../content/ours/pursuits.json' with { type: 'json' };

const hear = (s: string) => understand(s, 'Bo Reed', 'Ursula Ibarra', ['Ada Quill', 'Bo Reed', 'Ursula Ibarra']);
/** A person and one of the crew, a step apart with nobody else about. */
function pair(seed: number) {
  const r = room({ seed, crew: 6 }), a = new Phone(r, 'a').join('Ann Teller'); run(r, 40); const bot = r.crewMinds.find((m) => !/Mime|Clown|Security|StationAi|Borg/.test(m.job))!, m = bot.mind; for (const o of r.crewMinds) if (o !== bot) { const [x, y] = [a.me.x, a.me.y]; if (Math.hypot(r.w.get(o.id)!.x - x, r.w.get(o.id)!.y - y) < 14) r.w.moveTo(r.w.get(o.id)!, x > 60 ? 20.5 : 90.5, y); }
  m.nature.quirks.length = 0; m.nature.style = 'plain'; const side = [1, -1].find((d) => !r.w.blocked(Math.floor(a.me.x) + d, Math.floor(a.me.y)) && !r.w.wallAt(Math.floor(a.me.x) + d, Math.floor(a.me.y)))!, near = () => r.w.moveTo(r.w.get(bot.id)!, a.me.x + side, a.me.y); // beside them, and not inside the wall near();
  const ask = (text: string, ticks = 160) => { near(); const n = a.all('chat').length; a.act({ t: 'say', ch: 'local', text }); let line = ''; run(r, ticks, () => { line ||= a.all('chat').slice(n).find((q) => q.n === bot.name && q.ch === 'local')?.x ?? ''; }); return line; };
  return { r, a, bot, m, ask, first: bot.name.split(' ')[0] };
}

describe('characters', () => {
  test('every one of them has their own words for the usual occasions', () => {
    expect(CHARACTERS.length).toBeGreaterThanOrEqual(18); const all = new Set<string>();
    for (const c of CHARACTERS) { for (const k of ['greet', 'greetBack', 'how', 'thanks', 'bye', 'order.yes', 'order.no', 'insulted', 'joke', 'unsure', 'news', 'doing', 'flee', 'idle', 'about', 'end']) expect(c.say[k]?.length, `${c.id} ${k}`).toBeGreaterThan(0); for (const l of Object.values(c.say).flat()) { expect(all.has(l), l).toBe(false); all.add(l); expect(l.length, l).toBeLessThan(110); } }
  });
  test('nothing they say hints at a hidden role or guesses at anybody', () => { for (const l of [...CHARACTERS.flatMap((c) => [c.look, ...Object.values(c.say).flat()]), ...TOPICS.flatMap((t) => [...t.like, ...t.hate])]) { expect(l).not.toMatch(/traitor|undersigned|cult|changeling|zombie/i); expect(l).not.toMatch(/\b(he|she|his|her|him|hers)\b/i); } });
  test('a colleague takes their hellos for hellos, with typing mistakes', () => {
    for (const c of CHARACTERS) for (const l of c.say.greet) { const s = l.replace(/\{first\}/g, 'Bo'), u = hear(s); expect(['greet', 'unknown', 'question', 'how', 'chat', 'no'], s).toContain(u.act); }
    expect(hear('another one. Bo, is it').act).toBe('greet'); expect(hear('hi Bo! am i standin in the wrng place').act).toBe('greet'); expect(patter('there is a fire in the kitchen')).toBeNull(); expect(patter('who has seen the captain')).toBeNull();
  });
  test('the same name is the same person, and a crew is not all one sort', () => {
    expect(characterOf('Ada Quill')).toBe(characterOf('Ada Quill')); const r = room({ seed: 9, crew: 18 }); run(r, 5); const ids = r.crewMinds.filter((m) => !/StationAi|Borg|Clown|Mime/.test(m.job) && !m.mind.body.kind).map((m) => m.mind.nature.character.id); expect(new Set(ids).size).toBeGreaterThan(ids.length * 0.8);
  });
});

describe('conversation about nothing', () => {
  test('they know for from against', () => { for (const t of TOPICS) { for (const l of t.like) expect(leaning(l, t), l).toBe(1); for (const l of t.hate) expect(leaning(l, t), l).toBe(-1); } const c = TOPICS.find((t) => t.id === 'coffee')!; expect(leaning('i love the coffee', c)).toBe(1); expect(leaning('the coffee is awful', c)).toBe(-1); expect(leaning('what about the coffee?', c)).toBe(0); });
  test('a person brings something up, gets an opinion back, and it is remembered', () => {
    const { a, m, ask, first } = pair(31), t = TOPICS.find((q) => q.id === 'soup')!, before = m.mem.of_(a.me.body!.name).like, agree = likes(m, t); const line = ask(`${first}, i love soup`); expect(line).not.toBe('');
    const f = m.mem.has('view', a.me.body!.name, 'soup', 0); expect(f?.s).toBe(agree ? 'same' : 'other'); if (agree) expect(m.mem.of_(a.me.body!.name).like).toBeGreaterThan(before); expect(ask(`${first}, do you remember me?`)).toMatch(/soup/i);
  });
});

describe('themselves', () => {
  test.each([['Bo, tell me about yourself', 'about'], ['what are you afraid of Bo?', 'afraid'], ['what do you want Bo', 'dream'], ['who are your friends', 'pals'], ['who do you hate', 'foes'], ['remember me?', 'remember']])('"%s"', (s, act) => { expect(hear(s).act).toBe(act); });
  test('asked about themselves, they say who they are', () => { const { m, ask, first } = pair(37), words = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, '').split(' ').filter(Boolean), own = m.nature.character.say.about.map(words) /* whole lines, so that one slip of the tongue does not hide them */; const line = ask(`${first}, tell me about yourself`).toLowerCase(); expect(own.some((l) => l.filter((x) => words(line).includes(x)).length >= l.length * 0.6), `${line} / ${m.nature.character.id}`).toBe(true); });
  test('a friend hears what they are afraid of and a stranger does not', () => {
    const { a, m, ask, first } = pair(33), o = m.mem.of_(a.me.body!.name); o.like = 40; o.trust = 35; m.nature.trait.honesty = 20; expect(ask(`${first}, what are you afraid of?`).toLowerCase()).not.toContain(m.nature.fear); o.like = 80; o.trust = 80; expect(ask(`${first}, what are you afraid of?`).toLowerCase()).toContain(m.nature.fear);
  });
  test('somebody who patched them up is thanked, liked, and remembered', () => {
    const { r, a, bot, m } = pair(35), name = a.me.body!.name, was = m.mem.of_(name).like; r.w.tell(bot.id, `${name} patched you up.`); run(r, 60); expect(m.mem.of_(name).like).toBeGreaterThan(was); expect(m.mem.has('deed', name, 'healed', 0)).toBeTruthy();
  });
  test('every want is something they go and do, and every fear shows', () => {
    const plan = planOf(MAP); for (const w of WANTS) { const p = pursuitOf(w); expect(p, w).toBeTruthy(); expect(p.got.length).toBeGreaterThan(0); if (!p.use) expect((p.at ?? []).some((q) => plan.tiles.has(q)), w).toBe(true); } for (const f of FEARS) expect((pursuits.fears as Record<string, unknown>)[f], f).toBeTruthy();
  });
  test('over a quarter of an hour some of them get what they came for', () => { const r = room({ seed: 12, crew: 12 }); new Phone(r, 'a').join('Ann Teller'); r.w.round!.story.force = 'calm'; r.w.round!.story.next = 1e9; let n = 0; for (const c of r.crewMinds) { const k = c.mind as any, note = k.mem.note.bind(k.mem); k.mem.note = (q: string, f: any) => { if (q === 'mine') n++; return note(q, f); }; } run(r, 1200 * 12); expect(n).toBeGreaterThan(2); }, 90_000);
});
describe('the talk menu', () => {
  test('every question it offers is understood', () => {
    for (const [s, act] of [['Bo, how are you?', 'how'], ['Bo, hello', 'greet'], ['Bo, what are you doing?', 'doing'], ['Bo, tell me about yourself', 'about'], ['Bo, what are you afraid of?', 'afraid'], ['Bo, what do you want?', 'dream'], ['Bo, who are your friends?', 'pals'], ['Bo, who do you not like?', 'foes'], ['Bo, do you remember me?', 'remember'], ['Bo, follow me', 'follow'], ['Bo, thanks', 'thanks']]) { const u = hear(s); expect(u.act, s).toBe(act); expect(u.named, s).toBe(true); }
    for (const t of TOPICS) { const s = `Bo, what do you think about ${t.name}?`, u = hear(s); expect(['opinion', 'question', 'unknown', 'chat'], s).toContain(u.act); expect(TOPICS.find((q) => q.find.test(s))?.id).toBe(t.id); }
  });
});

test('somebody chilled to the bone does not run out of a warm room, and does run out of a freezing one', () => {
  const r = room({ seed: 9 }); run(r, 300); const m = r.crewMinds.find((q) => q.job === 'Chef')!, e = r.w.get(m.id)!, k = () => r.w.at(Math.floor(e.x), Math.floor(e.y));
  e.body!.life.temp = 250; run(r, 60); expect(e.body!.life.alerts).toContain('cold'); expect(m.mind.f.alerts).not.toContain('bitter'); expect(m.mind.goal?.id).not.toBe('flee');
  let fled = false; for (let i = 0; i < 60 && !fled; i++) { for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) { const q = k() + y * r.w.w + x; if (r.w.gas.open[q]) r.w.gas.temp[q] = 120; } run(r, 1); fled = m.mind.goal?.id === 'flee'; } expect(fled).toBe(true);
});

test('people stop for somebody who speaks to them, and do not stop for ever', () => {
  const r = room({ seed: 21 }), a = new Phone(r, 'a').join('Ann Teller'); run(r, 400); let yes = 0, all = 0, longest = 0;
  for (const b of r.crewMinds.filter((m) => !/Mime|StationAi|Borg/.test(m.job)).slice(0, 8)) {
    const e = r.w.get(b.id)!; r.w.moveTo(a.me, e.x, e.y); run(r, 10); const n = a.all('chat').length; a.act({ t: 'say', ch: 'local', text: `${b.name.split(' ')[0]}, what are you afraid of?` }); run(r, 160); all++; if (a.all('chat').slice(n).some((l) => l.n === b.name && /local|emote/.test(l.ch))) yes++;
  } expect(yes).toBeGreaterThanOrEqual(all - 2);
  const b = r.crewMinds.find((m) => !/Mime|StationAi|Borg/.test(m.job))!; for (let i = 0; i < 30; i++) { const t = b.mind.now; b.mind.listen(i % 2 ? 'Ann Teller' : 'Bo Reed', 10); longest = Math.max(longest, (b.mind as any).heed.until - t); run(r, 100); } expect((b.mind as any).heed.spent).toBeLessThanOrEqual(45); expect(longest).toBeLessThanOrEqual(46);
});

test('told of a hole in the very room they stand in, they see there is none and trust the joker less', () => {
  const r = room({ seed: 21 }); run(r, 400); const b = r.crewMinds.find((q) => q.job === 'Chef')!, by = r.crewMinds.find((q) => q.job !== 'Chef')!.name, m = b.mind, was = m.mem.of_(by).trust;
  m.mem.note('breach', { area: m.area, src: 'told', by, sure: 60 }); run(r, 20 * 25); expect(m.mem.of('breach', 1).some((f) => f.by === by)).toBe(false); expect(m.mem.of_(by).trust).toBeLessThan(was);
});
