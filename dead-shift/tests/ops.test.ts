import { expect, test } from 'vitest';
import { begin } from '../sim/director.ts';
import { vine } from '../sim/plants.ts';
import { diskOf, muster, operatives } from '../sim/ops.ts';
import { hurtBody } from '../sim/life.ts';
import { JOBS } from '../sim/content.ts';
import type { Room } from '../sim/room.ts';
import { Phone, room, run } from './helpers.ts';

const set = (r: Room, id: number, what: string, o: object = {}) => ({ t: 'set', id, do: what, v: 0, s: '', ...o }) as any;
/** Nobody but the operatives is on the move. */
function raid(o: object = {}, lone = false) { const r = room({ seed: 5, crew: 24, threat: 'calm', ...o }); r.round.wish.clear(); expect(muster(r.round, lone)).toBe(true); return r; }
const still = (r: Room) => { run(r, 2); for (const m of r.crewMinds) { (m as any).tick = () => {}; m.walk(0, 0, false); } };
const theirs = (r: Room) => operatives(r.round).map((t) => r.w.get(t.id)!);

test('a team arrives on a boat of its own, and no list on the station names them', () => {
  const r = raid(), a = new Phone(r, 'a'); a.join('Ada Quill', 'HeadOfPersonnel'); run(r, 10); const ops = theirs(r); expect(ops.length).toBe(4); expect(ops.map((e) => e.body!.job).sort()).toEqual(['Operative', 'Operative', 'OperativeLeader', 'OperativeMedic']);
  for (const e of ops) { expect(r.w.map.area[r.w.at(Math.floor(e.x), Math.floor(e.y))]).toBe(r.w.map.raid!.area); expect(r.round.roles.get(e.id)!.tc).toBe(40); expect(e.body!.slots.outer).toBeTruthy(); expect(r.w.crew()).not.toContain(e); expect(a.raw.join('')).not.toContain(e.body!.name); }
  expect(a.raw.join('')).not.toMatch(/raider|nukeops|"raid":/); for (const j of JOBS) expect(j.id).not.toMatch(/Operative/); const shop = r.round.shop(r.round.roles.get(ops[0].id)!).map((i) => i.id); expect(shop).toContain('UplinkC20RBundle'); expect(shop).not.toContain('UplinkC20R');
});
test('a player who is chosen becomes an operative, and whoever they were carries on without them', () => {
  const r = room({ seed: 5, crew: 24, solo: true, threat: 'calm' }), a = new Phone(r, 'a'); a.join('Ada Quill', 'Botanist'); run(r, 5); const was = a.id; r.round.certain = true; r.round.wish.set(was, 2); muster(r.round); run(r, 10);
  expect(a.id).not.toBe(was); expect(r.w.get(a.id)!.body!.guest).toBe(true); expect(r.w.get(was)!.body!.name).toBe('Ada Quill'); expect(r.crewMinds.some((m) => m.id === was)).toBe(true); const role = a.last('role'); expect(role.side.k).toBe('raider'); expect(role.side.mates.length).toBe(3); expect(role.shop.length).toBeGreaterThan(20);
});
test('whoever would rather not is left alone', () => { const r = room({ seed: 5, crew: 24, solo: true, threat: 'calm' }), a = new Phone(r, 'a'); a.join('Ada Quill', 'Botanist'); r.round.certain = true; r.round.wish.set(a.id, 2); r.round.skip.set(a.id, ['nukeops']); muster(r.round); run(r, 10); expect(r.w.get(a.id)!.body!.guest).toBeFalsy(); });

test('the bomb wants the disk, the code, solid floor and bolts, in that order', () => {
  const r = raid(); still(r); const w = r.w, a = theirs(r)[0], bomb = [...w.nukes].map((i) => w.get(i)!).find((e) => !e.nuke!.fixed)!, act = (i: any) => (r as any).constructor && actAs(r, a.id, i); w.moveTo(a, 40.5, 28.5); w.moveTo(bomb, 41.5, 28.5); a.body!.ui = bomb.id;
  expect(act(set(r, bomb.id, 'code', { s: bomb.nuke!.code }))).toBe(false); const d = diskOf(w)!; w.toFloor(d, a.x, a.y); for (const h of a.body!.hands) if (h) w.toFloor(w.get(h)!, a.x, a.y); w.put(d, a, 'hand0'); a.body!.active = 0; act({ t: 'tap', id: bomb.id }); expect(bomb.items).toEqual([d.id]);
  expect(act(set(r, bomb.id, 'code', { s: '0' }))).toBe(false); expect(act(set(r, bomb.id, 'fix'))).toBe(false); run(r, 50); a.body!.ui = bomb.id; expect(act(set(r, bomb.id, 'code', { s: bomb.nuke!.code }))).toBe(true); expect(act(set(r, bomb.id, 'arm'))).toBe(false); expect(act(set(r, bomb.id, 'fix'))).toBe(true); expect(act(set(r, bomb.id, 'arm'))).toBe(true);
  expect(w.alert).toBe('delta'); expect(act(set(r, bomb.id, 'eject'))).toBe(false); run(r, 20 * 5); expect(bomb.nuke!.left).toBeLessThan(297);
  // Half a minute with both hands in it stops the clock.
  a.body!.ui = bomb.id; expect(act(set(r, bomb.id, 'disarm'))).toBe(true); run(r, 20 * 31); expect(bomb.nuke!.armed).toBe(false); expect(w.alert).toBe('green'); expect(bomb.nuke!.left).toBeGreaterThanOrEqual(180); expect(act(set(r, bomb.id, 'arm'))).toBe(false);
});
test('nobody can read the code off the bomb', () => {
  const r = raid(), a = new Phone(r, 'a'); a.join('Ada Quill', 'Captain'); still(r); const w = r.w, me = w.get(a.id)!, vault = [...w.nukes].map((i) => w.get(i)!).find((e) => e.nuke!.fixed)!; w.moveTo(me, vault.x + 1, vault.y); run(r, 10); a.act({ t: 'tap', id: vault.id } as any); run(r, 10); expect(a.last('ui')?.kind ?? JSON.stringify(a.got.slice(-6))).toBe('bomb'); expect(a.raw.join('')).not.toContain(vault.nuke!.code);
});
test('left alone it takes the station with it', () => {
  const r = raid(); still(r); const w = r.w, bomb = [...w.nukes].map((i) => w.get(i)!).find((e) => !e.nuke!.fixed)!; w.moveTo(bomb, 41.5, 28.5); Object.assign(bomb.nuke!, { armed: true, fixed: true, left: 3 }); const q = r.round, ops = theirs(r); run(r, 20 * 9);
  expect(q.over).toBeTruthy(); expect(q.over!.head).toMatch(/blew up the station/); expect(w.crew().every((e) => e.body!.life.state === 2)).toBe(true); expect(ops.every((e) => e.body!.life.state !== 2)).toBe(true); expect(q.over!.sides.length).toBe(4);
});
test('when the last of them falls a shuttle is sent, and the crew have won', () => {
  const r = raid(); still(r); for (const e of theirs(r)) hurtBody(r.w, e, { Blunt: 600 }); run(r, 40); expect(r.round.ship).toBe('called'); expect(r.round.finish().head).toMatch(/stopped/);
});
test('war buys crystals with time, and no shuttle comes through it', () => {
  const r = raid(); still(r); const w = r.w, a = theirs(r).find((e) => e.body!.job === 'OperativeLeader')!, t = [...w.ents.values()].find((e) => e.p === 'NukeOpsDeclarationOfWar')!, helm = [...w.ents.values()].find((e) => e.p === 'ComputerShuttleSyndie')!;
  w.put(t, a, 'hand0'); a.body!.ui = t.id; expect(actAs(r, a.id, set(r, t.id, 'war', { s: 'boo' }))).toBe(true); expect(r.round.roles.get(a.id)!.tc).toBe(80); expect(r.round.callProblem()).toMatch(/war/); w.moveTo(a, helm.x, helm.y + (w.floorAt(Math.floor(helm.x), Math.floor(helm.y) + 1) && !w.wallAt(Math.floor(helm.x), Math.floor(helm.y) + 1) ? 1 : -1)); a.body!.ui = helm.id; expect(actAs(r, a.id, set(r, helm.id, 'go'))).toBe(false); r.round.raid!.hold = 0; expect(actAs(r, a.id, set(r, helm.id, 'go'))).toBe(true); run(r, 20 * 32); expect(w.raidIn).toBe(true); expect(w.areaAt(a.x, a.y)?.id).toBe('raider');
});
test('one on their own is sent for the bomb in the vault', () => {
  const r = raid({}, true); const w = r.w; expect(theirs(r).length).toBe(1); expect(r.round.roles.get(theirs(r)[0].id)!.tc).toBe(60); const l = [...w.nukes].map((i) => w.get(i)!); expect(l.length).toBe(1); expect([...w.ents.values()].find((e) => e.p === 'NukeCodePaper')!.text).toContain(l[0].nuke!.code);
  const a = new Phone(r, 'a'); a.join('Ada Quill', 'Botanist'); run(r, 5); hurtBody(w, w.get(a.id)!, { Blunt: 500 }); run(r, 30); expect(a.last('ship').free.map((f: any) => f[0])).toContain('raider'); a.tell({ t: 'take', k: 'raider' }); run(r, 5); expect(w.get(a.id)!.body!.guest).toBe(true);
});
test('the director sends them only when there is a crew to send them to', () => { const r = room({ seed: 3, crew: 24, threat: 'calm' }); expect(begin(r.round, 'nukeops')).toBe(true); expect(begin(r.round, 'loneOp')).toBe(false); });
import { act as perform } from '../sim/actions.ts';
const actAs = (r: Room, id: number, i: any) => perform(r.w, r.w.get(id)!, i);
test('a boat full of weeds is swept, and everybody aboard is somewhere', () => {
  const r = room({ seed: 5, crew: 24, threat: 'calm' }), w = r.w, m = w.map.raid!; for (const k of m.cells) vine(w, 'Kudzu', k % w.w, Math.floor(k / w.w)); expect(w.vines.size).toBeGreaterThan(20); expect(muster(r.round, true)).toBe(true);
  for (const e of w.bodies) expect(Number.isFinite(w.get(e)!.x)).toBe(true); expect(m.cells.filter((k) => w.map.area[k] === m.area && w.vines.has(k))).toEqual([]);
  const e = w.get([...w.bodies][0])!, x = e.x; w.moveTo(e, NaN, 3); expect(e.x).toBe(x);
});
