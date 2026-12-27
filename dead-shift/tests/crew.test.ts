// Things the crew once could not put right, each of which ended whole shifts.
import { expect, it } from 'vitest';
import { spawnAnomaly } from '../sim/anomaly.ts';
import { DOOR } from '../sim/world.ts';
import { Phone, room, run } from './helpers.ts';

/** A solo shift with somebody connected, or the station would sleep. */
const shift = (seed: number) => { const r = room({ seed, solo: true }); new Phone(r, 'a').join('Ann Teller', 'Passenger'); run(r, 100); return r; };

it('medbay lets a patient out without a card, though not in', () => {
  const r = room({ seed: 5, crew: 0 }), w = r.w, p = new Phone(r, 'a').join('Ann Teller', 'Passenger'), d = [...w.ents.values()].find((e) => e.p === 'AirlockMedicalGlassLocked' && w.areaAt(e.x + 1, e.y)?.id === 'medbay' && w.areaAt(e.x - 1, e.y)?.id === 'medLobby')!;
  w.moveTo(p.me, d.x - 1, d.y); p.act({ t: 'tap', id: d.id }); run(r, 12); expect(d.door!.state).toBe(DOOR.closed);
  run(r, 30); w.moveTo(p.me, d.x + 1, d.y); p.act({ t: 'tap', id: d.id }); run(r, 12); expect(d.door!.state).not.toBe(DOOR.closed);
});
it('engineers close a hull wall that was blown back to its heavy girder', () => {
  const r = shift(12), w = r.w, x = 11, y = 26, k = w.at(x, y); expect(w.wallId(k)).toBe('WallReinforced'); w.setTile(k, { wall: 'ReinforcedGirder' });
  for (let i = 0; i < 16 && w.wallAt(x, y) !== 1; i++) run(r, 600); expect(w.wallAt(x, y)).toBe(1);
}, 60_000);
it('scientists find an anomaly out in the station and put an end to it', () => {
  const r = shift(12), w = r.w, a = spawnAnomaly(w, 45.5, 25.5, 'AnomalyElectricity'); a.anom!.stab = 0.55; const at = w.areaAt(a.x, a.y)!;
  w.announce('Research desk', `An anomaly in ${at.name}.`, 'warn', 'anomaly', at.id); for (let i = 0; i < 24 && w.get(a.id); i++) run(r, 600);
  expect(w.get(a.id)).toBeUndefined(); expect(r.w.round!.moments.some((m) => /went off/.test(m.text))).toBe(false);
}, 90_000);
