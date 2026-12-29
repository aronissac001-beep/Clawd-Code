// Disposal units, the people who end up in them, and the mail.
import { expect, test } from 'vitest';
import { act } from '../sim/actions.ts';
import { post } from '../sim/board.ts';
import { ridersOf, tubeTo } from '../sim/chute.ts';
import { Phone, room, run } from './helpers.ts';

function start() {
  const r = room({ seed: 3, crew: 2, threat: 'calm' }), p = new Phone(r, 'a').join('Ada Quill', 'Passenger'), w = r.w, me = p.me, all = (n: string) => [...w.ents.values()].filter((e) => e.p === n), unit = all('DisposalUnit').find((e) => w.areaAt(e.x, e.y)!.id === 'evac')!, out = all('DisposalOutlet')[0];
  unit.powered = true; const by = (e = unit) => { w.moveTo(me, ...w.clear(e.x, e.y - 0.9, e.x, e.y)); me.body!.nextUse = 0; me.body!.doing = null; }, empty = () => { for (const i of me.body!.hands) if (i) w.remove(w.get(i)!); }; by(); empty(); const go = (m: object, s = 0.3) => { me.body!.nextUse = 0; act(w, me, m as any); run(r, Math.round(s * 20)); };
  return { r, w, me, all, unit, out, by, empty, go, where: (e = me) => w.areaAt(e.x, e.y)?.id };
}
test('every disposal unit has a tube to the outlet, and the mail reaches every other mailing unit', () => {
  const { w, all, out } = start(), mail = all('MailingUnit'); expect(all('DisposalUnit').length).toBeGreaterThan(6); for (const e of all('DisposalUnit')) expect(tubeTo(w, e, out).length, `${e.x},${e.y}`).toBeGreaterThan(1); expect(mail.length).toBeGreaterThan(4); for (const a of mail) for (const b of mail) if (a !== b) expect(tubeTo(w, a, b).length).toBeGreaterThan(1);
});
test('rubbish goes in, the unit goes off by itself, trash is gone and the rest lands by the recycler', () => {
  const { r, w, me, go, unit, where } = start(), wr = w.create('Wrench', me.x, me.y); w.put(wr, me, 'hand0'); me.body!.active = 0; go({ t: 'tap', id: unit.id }); expect(wr.holder).toBe(unit.id); const cup = w.create('BrokenBottle', me.x, me.y); w.put(cup, me, 'hand0'); if (cup.def.tags?.includes('Trash')) go({ t: 'tap', id: unit.id }); run(r, 20 * 25); expect(wr.holder).toBeFalsy(); expect(where(wr)).toBe('cargo'); expect(w.get(cup.id)).toBeUndefined(); expect(w.tubes.size).toBe(0);
});
test('climbing in, thinking better of it, and then going all the way', () => {
  const { r, w, me, go, unit, where, by } = start(); go({ t: 'tap', id: unit.id }); go({ t: 'set', id: unit.id, do: 'in' }, 2); expect(me.body!.inside).toBe(unit.id); go({ t: 'set', id: unit.id, do: 'out' }); expect(me.body!.inside).toBe(0); by(); go({ t: 'tap', id: unit.id }); go({ t: 'set', id: unit.id, do: 'in' }, 2); go({ t: 'set', id: unit.id, do: 'flush' }, 0.5);
  const car = w.get(me.body!.inside)!; expect(car.p).toBe('TubeCar'); expect(ridersOf(w, car)).toEqual([me]); act(w, me, { t: 'set', id: unit.id, do: 'out' } as any); expect(me.body!.inside).toBe(car.id); run(r, 20 * 15); expect(me.body!.inside).toBe(0); expect(where()).toBe('cargo'); expect(me.body!.life.dmg.Blunt).toBeGreaterThan(0); expect(w.get(car.id)).toBeUndefined();
});
test('something dropped while inside stays in the unit and goes along', () => {
  const { r, w, me, go, unit, where } = start(); go({ t: 'tap', id: unit.id }); go({ t: 'set', id: unit.id, do: 'in' }, 2); const it = w.create('Wrench', me.x, me.y); w.put(it, me, 'hand0'); me.body!.active = 0; go({ t: 'drop' }); expect(it.holder).toBe(unit.id); go({ t: 'set', id: unit.id, do: 'flush' }, 15); void r; expect(where(it)).toBe('cargo');
});
test('somebody can be pushed in, not into the mail, and a hole in the way lets them out there', () => {
  const { r, w, me, go, unit, out, all, by } = start(), t = w.spawnBody('Bo Tan', 'Chef', { ...me.body!.look }, me.x, me.y); go({ t: 'verb', id: t.id, v: 'pull' }); expect(me.body!.pulling).toBe(t.id); const m = all('MailingUnit')[0], at = [me.x, me.y]; by(m); w.moveTo(t, me.x, me.y); go({ t: 'tap', id: m.id }, 4); expect(t.body!.inside).toBe(0);
  w.moveTo(me, at[0], at[1]); w.moveTo(t, at[0], at[1]); if (!me.body!.pulling) go({ t: 'verb', id: t.id, v: 'pull' }); go({ t: 'tap', id: unit.id }, 4); expect(t.body!.inside).toBe(unit.id); const path = tubeTo(w, unit, out), k = path[path.length >> 1]; w.setTile(k, { floor: '', wall: '' } as any); if (!w.floor[k] && !w.wall[k]) { run(r, 20 * 20); expect(t.body!.inside).toBe(0); expect(Math.hypot(t.x - (k % w.w), t.y - Math.floor(k / w.w))).toBeLessThan(6); } else throw new Error('no hole');
});
test('a parcel goes where the sender chose', () => {
  const { r, w, me, go, all, by, where } = start(), mail = all('MailingUnit'), from = mail.find((e) => where(e) === 'cargo')!, to = mail.find((e) => where(e) === 'secLobby')!; for (const e of mail) e.powered = true; by(from); const it = w.create('Crowbar', me.x, me.y); w.put(it, me, 'hand0'); me.body!.active = 0; go({ t: 'tap', id: from.id }); go({ t: 'tap', id: from.id }); go({ t: 'set', id: from.id, do: 'to', v: to.id }); go({ t: 'set', id: from.id, do: 'flush' }, 20); expect(where(it)).toBe('secLobby'); expect(it.holder).toBeFalsy(); void r;
});
test('somebody asked for a thing two departments away posts it, and it counts', () => {
  const r = room({ seed: 11, threat: 'calm', solo: true }), w = r.w; Object.defineProperty(r, 'connected', { get: () => 1 }); r.round.events!.next = 1e9; run(r, 40);
  const s = r.crewMinds.find((q) => q.job === 'CargoTechnician')!, m = s.mind as any, e = w.get(s.id)!, sec = w.crew().find((q) => /Security/.test(q.body!.job))!; w.moveTo(e, 23.5, 52.5); w.board.asks.length = 0; const err = post(w, sec, 'steel', 'Cargo'); expect(err).toBe('');
  const it = w.create('SheetSteel', e.x, e.y); for (const i of e.body!.hands) if (i) w.remove(w.get(i)!); w.put(it, e, 'hand0'); let tubes = 0; for (let i = 0; i < 20 * 120 && !w.board.asks[0].done; i++) { r.tick(); tubes = Math.max(tubes, w.tubes.size); } void m; expect(w.board.asks[0].done).toBeTruthy(); expect(tubes).toBeGreaterThan(0);
});
test('something dropped in a sleeping pod lands on the floor', () => {
  const { w, me, all, go } = start(), pod = all('CryogenicSleepUnit')[0], it = w.create('Wrench', me.x, me.y); w.put(it, me, 'hand0'); me.body!.active = 0; w.moveTo(me, pod.x, pod.y); me.body!.inside = pod.id; go({ t: 'drop' }); expect(it.holder).toBeFalsy(); expect(Math.hypot(it.x - pod.x, it.y - pod.y)).toBeLessThan(1.5);
});
