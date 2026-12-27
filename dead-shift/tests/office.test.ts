// The desk jobs' tools: ID computer, alert level, newsroom, Bible and instruments, and what the crew do with them.
import { describe, expect, it } from 'vitest';
import { understand } from '../sim/mind/speech.ts';
import type { Ent, World } from '../sim/world.ts';
import { Phone, room, run } from './helpers.ts';

const find = (w: World, re: RegExp) => [...w.ents.values()].find((e) => re.test(e.p) && !e.holder)!;
function start(job: string, others: string[] = []) {
  const r = room({ seed: 5, crew: 0 }), w = r.w, p = new Phone(r, 'a').join('Ann Teller', job), me = p.me, rest = others.map((j, i) => new Phone(r, `b${i}`).join(`Bo Carver ${'IVX'[i]}`, j));
  const hold = (e: Ent) => { me.body!.active = 1; const old = w.get(me.body!.hands[1]); if (old) w.remove(old); w.put(e, me, 'hand1'); }, at = (e: Ent, dx = 0, dy = 1) => w.moveTo(me, e.x + dx, e.y + dy); return { r, w, p, me, rest, hold, at };
}
const card = (w: World, name: string, job = 'Passenger') => { const c = w.create('PassengerIDCard', 0, 0); c.idName = name; c.idJob = job; c.access = ['Maintenance']; return c; };

describe('the ID computer', () => {
  it('changes a card and the crew list, but gives nothing the operator does not have', () => {
    const { r, w, p, rest, hold, at } = start('HeadOfPersonnel', ['Passenger']), pc = find(w, /^ComputerId$/), c = card(w, 'Bo Carver I'); at(pc); hold(c);
    p.act({ t: 'tap', id: pc.id }); run(r, 8); p.act({ t: 'set', id: pc.id, do: 'job', s: 'Janitor' }); run(r, 8); expect(c.idJob).toBe('Janitor'); expect(c.access).toContain('Janitor'); expect(rest[0].me.body!.job).toBe('Janitor');
    p.act({ t: 'set', id: pc.id, do: 'access', s: 'Armory' }); run(r, 8); expect(c.access).not.toContain('Armory'); p.act({ t: 'set', id: pc.id, do: 'job', s: 'Captain' }); run(r, 8); expect(c.access).not.toContain('Captain'); expect(c.access).toContain('Command');
    p.act({ t: 'set', id: pc.id, do: 'access', s: 'Command' }); run(r, 8); expect(c.access).not.toContain('Command');
  });
  it('lets a janitor write any title on a card, as SS14 does, but it opens nothing new', () => {
    const { r, w, p, hold, at } = start('Janitor'), pc = find(w, /^ComputerId$/), c = card(w, 'X'); at(pc); hold(c); p.act({ t: 'tap', id: pc.id }); run(r, 8); p.act({ t: 'set', id: pc.id, do: 'job', s: 'Captain' }); run(r, 8); expect(c.idJob).toBe('Captain'); expect(c.access).not.toContain('Captain'); p.act({ t: 'set', id: pc.id, do: 'access', s: 'Armory' }); run(r, 8); expect(c.access).not.toContain('Armory');
  });
});
describe('the bridge and the newsroom', () => {
  it('sets an alert everybody hears and sees', () => {
    const { r, w, p, rest, at } = start('Captain', ['Passenger']), pc = find(w, /^ComputerComms/); at(pc); p.act({ t: 'tap', id: pc.id }); run(r, 8); p.act({ t: 'set', id: pc.id, do: 'alert', s: 'red' }); run(r, 12); expect(w.alert).toBe('red');
    expect(rest[0].got.some((m) => m.t === 'chat' && m.ch === 'announce' && /red/i.test(m.n))).toBe(true); expect(rest[0].last('ship')?.alert).toBe('red'); p.act({ t: 'set', id: pc.id, do: 'alert', s: 'purple' }); run(r, 12); expect(w.alert).toBe('red');
  });
  it('prints what a reporter writes, once every 20 seconds, and hands late arrivals the back issues', () => {
    const { r, w, p, at } = start('Reporter'), pc = find(w, /^ComputerMassMedia/); at(pc); p.act({ t: 'tap', id: pc.id }); run(r, 8); const put = (s: string) => { p.act({ t: 'set', id: pc.id, do: 'publish', s }); run(r, 8); };
    put(`Fire in the bar${'!'.repeat(60)}\n<b>It was hot</b>`); expect(w.news).toHaveLength(1); expect(w.news[0].title.length).toBeLessThanOrEqual(25); put('Again\nToo soon'); expect(w.news).toHaveLength(1); run(r, 420); put('Later\nFine'); expect(w.news.map((n) => n.title)[0]).toBe('Later');
    const late = new Phone(r, 'z').join('Cy Late', 'Passenger'); run(r, 10); expect(late.last('news')?.l).toHaveLength(2);
  });
});
describe('the Bible and the band', () => {
  it('mends five of each from a chaplain when the head is covered, and burns anybody else', () => {
    for (const job of ['Chaplain', 'Passenger']) {
      const { r, w, p, me, rest, hold } = start(job, ['Clown']), t = rest[0].me; w.moveTo(t, me.x + 1, me.y); if (!t.body!.slots.head) w.put(w.create('ClothingHeadHatHardhatBlue', t.x, t.y), t, 'head'); t.body!.life.dmg.Blunt = 20; hold(w.create('Bible', me.x, me.y)); p.act({ t: 'tap', id: t.id }); run(r, 6);
      if (job === 'Chaplain') expect(t.body!.life.dmg.Blunt).toBeLessThanOrEqual(15); else { expect(me.body!.life.dmg.Heat).toBeGreaterThan(5); expect(t.body!.life.dmg.Blunt).toBeGreaterThan(18); }
      const now = t.body!.life.dmg.Blunt; p.act({ t: 'tap', id: t.id }); run(r, 6); expect(t.body!.life.dmg.Blunt).toBeCloseTo(now, 0); // ten seconds between readings
    }
  });
  it('plays while it is held, and stops when it is put down', () => {
    const { r, w, p, me, hold } = start('Musician'), i = w.create('AcousticGuitarInstrument', me.x, me.y); hold(i); p.act({ t: 'use' }); run(r, 20 * 9); expect(p.got.filter((m) => m.t === 'fx' && m.s.some((s: any) => s[0] === 'tune_strings')).length).toBeGreaterThanOrEqual(2); expect(w.playing.size).toBe(1); p.act({ t: 'drop' }); run(r, 20); expect(w.playing.size).toBe(0); expect(i.on).toBe(false);
  });
});
describe('the words that go with it', () => {
  const says = (t: string) => understand(t, 'Ann Teller', 'Bo Carver', ['Ann Teller', 'Bo Carver', 'Cy Late']);
  it('are understood from bots and people alike', () => {
    expect(says('service at the chapel now, everyone welcome')).toMatchObject({ act: 'invite', area: 'chapel' }); expect(says('it will pass. it always does').act).toBe('comfort'); expect(says('ann let me have your card').act).toBe('askcard'); expect(says('ann, any work going?')).toMatchObject({ act: 'needs', what: 'job' });
    expect(says('cy has sat long enough for theft').act).toBe('plea'); expect(says('ann, back to work please').act).toBe('work'); expect(says('ann, whats your status').act).toBe('doing');
  });
});
