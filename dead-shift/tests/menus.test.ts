import { expect, test } from 'vitest';
import { act } from '../sim/actions.ts';
import { PROTOS } from '../sim/content.ts';
import { IS_DEAD, hurtBody } from '../sim/life.ts';
import { sheetOf } from '../sim/sheet.ts';
import { Phone, clearing, room, run } from './helpers.ts';

test('a loose board is a board, not the machine it goes in', () => {
  const r = room({ seed: 3, crew: 2, threat: 'calm', solo: true }), a = new Phone(r, 'a').join('Ada Quill', 'StationEngineer'), w = r.w, [x, y] = clearing(r), faults: string[] = []; w.moveTo(a.me, x, y); let n = 0;
  for (const [p, d] of Object.entries(PROTOS)) { if (!d.board || !d.item) continue; n++; const t = w.create(p, x, y); a.me.body!.ui = t.id; if (sheetOf(w, a.me, t)) faults.push(`${p} opens a sheet`); if (t.charge || d.battery) faults.push(`${p} holds a charge`); if (w.machines.has(t.id)) faults.push(`${p} counts as a machine`); w.remove(t); } expect(n).toBeGreaterThan(30); expect(faults).toEqual([]);
});
test('something that calls for help has a sheet that says so, once', () => {
  const r = room({ seed: 3, crew: 2, threat: 'calm', solo: true }), a = new Phone(r, 'a').join('Ada Quill', 'Passenger'), w = r.w; let n = 0; for (const p of Object.keys(PROTOS).filter((q) => /^ReinforcementRadio/.test(q))) { const t = w.create(p, a.me.x, a.me.y), s: any = sheetOf(w, a.me, t); if (!s) continue; n++; expect(s.title, p).toBe('Ask for help'); w.remove(t); } expect(n).toBeGreaterThan(2);
});
test('a medic gives somebody poisoned the antidote before trying their heart again', () => {
  const r = room({ seed: 9, crew: 24, threat: 'calm', solo: true }), w = r.w; Object.defineProperty(r, 'connected', { get: () => 1 }); run(r, 300); const doc = r.crewMinds.find((m) => m.job === 'MedicalDoctor')!, v = r.crewMinds.find((m) => m.job === 'Passenger') ?? r.crewMinds.find((m) => m.job === 'Chef')!, e = w.get(v.id)!, d = w.get(doc.id)!; const at = w.map.areas.findIndex((q) => q.id === 'medbay') + 1, k = [...w.map.area.keys()].filter((q) => w.map.area[q] === at && !w.blocked(q % w.w, Math.floor(q / w.w)))[5]; w.moveTo(e, (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5); w.moveTo(d, (k % w.w) + 1.5, Math.floor(k / w.w) + 0.5); hurtBody(w, e, { Poison: 130 }); const was = e.body!.life.dmg.Poison!; let low = was; for (let i = 0; i < 60 && low > 60; i++) { run(r, 60); low = Math.min(low, e.body!.life.dmg.Poison ?? 0); } expect(low).toBeLessThan(80); expect(e.body!.life.state).not.toBe(IS_DEAD); void act;
}, 60000);
