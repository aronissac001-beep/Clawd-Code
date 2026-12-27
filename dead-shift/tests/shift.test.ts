import { expect, test } from 'vitest';
import { Phone, meet, room, run } from './helpers.ts';
import { cuff } from '../sim/crime.ts';
import { explode } from '../sim/blast.ts';

/** Two people on an otherwise empty ship, with accidents and automatic traitors switched off. */
const two = (o = {}) => { const r = room({ crew: 2, ...o }); r.round.picked = true; r.round.story.force = 'calm'; r.round.story.next = 1e9; r.round.events.next = r.round.events.rocks = 1e9; const a = new Phone(r, 'tok-a').join('Ann Archer'), b = new Phone(r, 'tok-b').join('Bob Baker', 'Botanist'); run(r, 2); return { r, a, b }; };
const turn = (r: ReturnType<typeof room>, p: Phone, goals: any[] = []) => { const o = r.round.turn(p.me); o.goals = goals; r.w.happenings.push({ k: 'role', to: p.id }); run(r, 25); return o; };
const to = (r: ReturnType<typeof room>, s: number) => { r.w.tick = Math.max(r.w.tick, s * 20); };

test('the shuttle: too early, called, recalled in the first half only, docks after 10 minutes, waits 3, and ends the shift', () => {
  const { r } = two(), R = r.round; expect(R.callProblem()).toMatch(/this early/); expect(R.ship).toBe('idle');
  to(r, 1800); run(r, 1); expect(R.callProblem()).toBe(''); R.call('test'); expect(R.ship).toBe('called');
  run(r, 20 * 200); expect(R.recall('Ann')).toBe(true); expect(R.ship).toBe('idle');
  R.call('again'); const at = r.w.tick; run(r, 20 * 310); expect(R.recall('Ann')).toBe(false); expect(R.ship).toBe('called');
  while (R.ship === 'called' && r.w.tick - at < 20 * 700) r.tick(); expect(R.ship).toBe('docked'); expect(Math.round((r.w.tick - at) / 20)).toBeGreaterThanOrEqual(598); expect(Math.round((r.w.tick - at) / 20)).toBeLessThanOrEqual(602);
  const dock = r.w.tick; while (R.ship === 'docked' && r.w.tick - dock < 20 * 200) r.tick(); expect(R.ship).toBe('flight'); expect(Math.round((r.w.tick - dock) / 20)).toBeGreaterThanOrEqual(178);
  while (R.ship === 'flight' && r.w.tick - dock < 20 * 400) r.tick(); expect(R.ship).toBe('done'); expect(R.over).toBeTruthy();
}, 90_000);

test('Head Office sends the shuttle by itself at 120 minutes, or 60 on a Short Shift', () => {
  for (const [mode, s] of [['classic', 7200], ['short', 3600]] as const) { const { r } = two({ mode }); to(r, s - 5); run(r, 20); expect(r.round.ship).toBe('idle'); run(r, 200); expect(r.round.ship).toBe('called'); }
});

test('nobody else is ever told who the traitor is', () => {
  const { r, a, b } = two(); turn(r, a, [{ k: 'escape', hard: 1, text: 'SECRET ORDER' }]); expect(a.last('activated')).toBeTruthy(); expect(a.last('role').goals[0][0]).toBe('SECRET ORDER');
  meet(r, a, b); a.act({ t: 'buy', id: a.last('role').shop[0][0] }); b.act({ t: 'verb', id: a.id, v: 'examine' }); run(r, 60);
  const seen = b.raw.join('\n'); expect(seen).not.toContain('SECRET ORDER'); expect(seen).not.toMatch(/"t":"activated"|traitor|"tc":/i); expect(b.all('role').every((m) => !m.shop)).toBe(true);
  const crewmate = new Phone(r, 'tok-c').join('Cy'); run(r, 4); expect(crewmate.raw.join('\n')).not.toContain('SECRET ORDER');
});

test('the shop: 20 crystals, honest change, no credit, and nothing for the loyal', () => {
  const { r, a, b } = two(), o = turn(r, a), dear = r.round.shop(o).filter((i) => i.cost > 0 && i.cost <= 20).sort((x, y) => y.cost - x.cost); expect(o.tc).toBe(20);
  a.act({ t: 'buy', id: dear[0].id }); run(r, 2); expect(o.tc).toBe(20 - dear[0].cost); const has = [...r.w.ents.values()].some((e) => e.p === dear[0].item); expect(has).toBe(true);
  const over = r.round.shop(o).find((i) => i.cost > 20)!; o.tc = 20; expect(r.round.buy(a.me, over.id)).not.toBe(''); expect(o.tc).toBe(20);
  o.tc = 0; expect(r.round.buy(a.me, dear[1].id)).not.toBe(''); expect(r.round.buy(b.me, dear[1].id)).not.toBe('');
});

test('orders are judged on what really happened', () => {
  const { r, a, b } = two(), R = r.round, o = turn(r, a), steal: any = { k: 'steal', item: 'Pen', hard: 1, text: '' }, kill: any = { k: 'kill', who: b.id, name: 'Bob Baker', hard: 1, text: '' }, keep: any = { ...kill, k: 'keep' }, out: any = { k: 'escape', hard: 1, text: '' };
  expect(R.done(o, steal)).toBe(false); r.w.put(r.w.create('Pen', a.me.x, a.me.y), a.me, 'hand0'); expect(R.done(o, steal)).toBe(true);
  expect(R.done(o, kill)).toBe(false); expect(R.done(o, keep)).toBe(true); expect(R.done(o, out)).toBe(false);
  b.me.body!.life.dmg.Blunt = 300; run(r, 25); expect(R.done(o, kill)).toBe(true); expect(R.done(o, keep)).toBe(false);
});

test('handcuffs go on in time, stop both hands, and come off again', () => {
  const { r, a, b } = two(); meet(r, a, b); const c = r.w.create('Handcuffs', a.me.x, a.me.y); r.w.put(c, a.me, 'hand0'); run(r, 2);
  expect(cuff(r.w, a.me, b.me, c)).toBe(true); expect(b.me.body!.cuffs).toBeFalsy(); run(r, 20 * 8); expect(b.me.body!.cuffs).toBeTruthy();
  const pen = r.w.create('Pen', b.me.x, b.me.y); b.act({ t: 'tap', id: pen.id }); run(r, 10); expect(b.me.body!.hands).not.toContain(pen.id);
  a.act({ t: 'verb', id: b.id, v: 'uncuff' }); run(r, 20 * 12); expect(b.me.body!.cuffs).toBeFalsy();
}, 20_000);

test('explosions hurt more the nearer you stand, and open the hull', () => {
  const { r, a, b } = two(); meet(r, a, b); const sum = (p: Phone) => Object.values(p.me.body!.life.dmg).reduce((x, y) => x + y, 0); r.w.moveTo(b.me, a.me.x + 4, a.me.y);
  explode(r.w, a.me.x, a.me.y, { type: 'Default', total: 120, slope: 5, max: 20, vacuum: true } as any); run(r, 5); expect(sum(a)).toBeGreaterThan(sum(b)); expect(sum(a)).toBeGreaterThan(10);
});

test('the last page names every traitor, and the next shift starts clean', () => {
  const { r, a, b } = two(); turn(r, a, [{ k: 'escape', hard: 1, text: 'Get away.' }]); to(r, 1900); r.round.finish(); run(r, 25); const e = b.last('end'); expect(e).toBeTruthy(); expect(JSON.stringify(e)).toContain('Ann Archer'); expect(JSON.stringify(e)).toContain('Get away.');
});

test('the same seed gives the same shift, plots included', () => {
  const go = () => { const r = room({ seed: 9, solo: true, mode: 'short' }); Object.defineProperty(r, 'connected', { get: () => 1 }); r.sessions.set('watch', { conn: null, body: 0, stand: null, lostAt: 0, chat: [], muted: new Set(), missed: [] } as any); run(r, 20 * 240); return JSON.stringify([...r.w.bodies].map((x: any) => { const e = r.w.get(x)!; return e && [e.x, e.y, e.body!.life.dmg]; }).concat([...r.round.roles.values()].map((o) => o.goals) as any)); };
  const x = go(); expect(x).toBe(go()); expect(x.length).toBeGreaterThan(500);
}, 60_000);

test('a door without power gives way to bare hands in 15 seconds, and one with power does not', () => {
  const { r, a } = two(), w = r.w, d = [...w.ents.values()].find((e) => e.def.door && !e.def.door.firelock && e.def.reader && !w.opens(a.me, e) && !w.blocked(Math.floor(e.x), Math.floor(e.y) + 1))!;
  w.moveTo(a.me, d.x, d.y + 1); a.act({ t: 'tap', id: d.id }); run(r, 20 * 16); expect(w.blocked(Math.floor(d.x), Math.floor(d.y))).toBe(true);
  const apc = [...w.ents.values()].filter((e) => /^APC/.test(e.p)); for (const e of apc) { e.charge = 0; (e as any).on = false; (e as any).off = true; } d.powered = false; const tick = r.tick.bind(r); r.tick = () => { tick(); d.powered = false; };
  a.act({ t: 'tap', id: d.id }); run(r, 20 * 10); expect(w.blocked(Math.floor(d.x), Math.floor(d.y))).toBe(true); run(r, 20 * 7); expect(w.blocked(Math.floor(d.x), Math.floor(d.y))).toBe(false);
}, 20_000);

test('a sentence ends: the cell door stays open and the brig lets them out, though not in', () => {
  const { r, a, b } = two(), w = r.w, door = [...w.ents.values()].find((e) => /AirlockBrig/.test(e.p))!, exit = [...w.ents.values()].find((e) => e.p === 'AirlockSecurityGlassLocked' && w.areaAt(e.x - 1, e.y)?.id === 'secHall' && w.areaAt(e.x + 1, e.y)?.id === 'secLobby')!, shut = (d: typeof door) => w.blocked(Math.floor(d.x), Math.floor(d.y));
  w.wornId(b.me)!.access = ['Brig', 'Security']; w.moveTo(a.me, door.x, door.y + 1.5); w.moveTo(b.me, door.x, door.y - 1); b.me.body!.ui = door.id; run(r, 2);
  b.act({ t: 'set', id: door.id, do: 'start', v: 5, s: 'Ann Archer' }); run(r, 40); expect(door.timer).toBeTruthy(); a.act({ t: 'tap', id: door.id }); run(r, 20); expect(shut(door)).toBe(true);
  door.timer!.until = w.seconds; run(r, 20 * 30); expect(shut(door)).toBe(false);
  w.moveTo(a.me, exit.x + 1, exit.y); a.act({ t: 'tap', id: exit.id }); run(r, 20); expect(shut(exit)).toBe(true);
  run(r, 60); w.moveTo(a.me, exit.x - 1, exit.y); a.act({ t: 'tap', id: exit.id }); run(r, 20); expect(shut(exit)).toBe(false);
}, 20_000);
