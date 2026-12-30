import { expect, test } from 'vitest';
import { Phone, room, run } from './helpers.ts';
import data from '../content/ours/medicine.json' with { type: 'json' };
import { act as perform, describe as look } from '../sim/actions.ts';
import { die, hurtBody, revive, wounds } from '../sim/life.ts';
import { sheetOf } from '../sim/sheet.ts';
import { cloneTick } from '../sim/clone.ts';
import { brew, infect } from '../sim/virus.ts';
import { wakeGene } from '../sim/genes.ts';
import { tire as tireOut } from '../sim/life.ts';
import { failed, glare, wear, weak } from '../sim/organs.ts';
import { View } from '../sim/perception.ts';
import type { Ent } from '../sim/world.ts';

/** A doctor and a patient, side by side by the operating table; everybody else stands still. */
function ward(job = 'MedicalDoctor') {
  const r = room({ seed: 6, crew: 6, threat: 'calm', solo: true } as any), a = new Phone(r, 'a').join('Ada Quill', job); run(r, 5); for (const m of r.crewMinds) { (m as any).tick = () => {}; m.walk(0, 0, false); }
  const w = r.w, find = (p: string): Ent => [...w.ents.values()].find((e) => e.p === p && !e.holder)!, table = find('OperatingTable'), t = w.spawnBody('Bo Marsh', 'Passenger', { ...a.me.body!.look }, table.x, table.y); const empty = () => { for (const h of [0, 1]) { const q = w.get(a.me.body!.hands[h]); if (q) w.remove(q); } };
  const beside = (e: Ent) => { for (const [i, j] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) if (!w.blocked(Math.floor(e.x + i), Math.floor(e.y + j)) && !w.wallAt(Math.floor(e.x + i), Math.floor(e.y + j))) { w.moveTo(a.me, e.x + i, e.y + j); a.me.body!.seat = 0; return; } }; beside(table); t.body!.seat = table.id; w.moveTo(t, table.x, table.y); empty();
  const act = (i: any, sec = 7) => { a.me.body!.nextUse = 0; const did = perform(w, a.me, i); run(r, sec * 20); return did; }, give = (id: string): Ent => { empty(); const q = w.create(id, a.me.x, a.me.y); w.put(q, a.me, `hand${a.me.body!.active}`); if (id === 'Cautery') q.on = true; return q; }, panel = () => sheetOf(w, a.me, w.get(a.me.body!.ui)!) as any;
  return { r, w, a, t, table, find, act, give, panel, beside, empty };
}
const sleep = (t: Ent) => { t.body!.life.asleep = 1e9; };

test('a heavy blow on somebody already bruised can break a bone; a light one never does', () => {
  const { w, t } = ward(), l = t.body!.life; for (let i = 0; i < 200; i++) { l.dmg = { Blunt: 40 }; hurtBody(w, t, { Blunt: 5 }, { armour: false }); } expect(l.sore).toBeUndefined();
  for (let i = 0; i < 200; i++) { l.dmg = {}; hurtBody(w, t, { Blunt: 15 }, { armour: false }); } expect(l.sore).toBeUndefined(); for (let i = 0; i < 60 && !l.sore; i++) { l.dmg = { Blunt: 50 }; hurtBody(w, t, { Blunt: 15 }, { armour: false }); } expect(Object.keys(l.sore!).length).toBe(1);
});
test('a broken leg slows somebody down, gauze takes half of it away, and an operation all of it', () => {
  const { w, a, t, act, give, panel, r } = ward(), l = t.body!.life; l.sore = { leg: 1 }; sleep(t); a.me.body!.scan = 0; expect(look(w, a.me, t)).toContain('wrong angle');
  give('Gauze'); act({ t: 'tap', id: t.id }); expect(l.sore!.leg).toBe(2); const knife = give('Scalpel'); act({ t: 'tap', id: t.id }, 1); expect(a.me.body!.ui).toBe(knife.id); expect(panel().btns.map((q: any) => q[3])).toContain('Set the broken leg');
  act({ t: 'set', id: knife.id, do: 'op', s: 'bone:leg' }); expect(l.cut?.at).toBe(1); give('Cautery'); give('Hemostat'); expect(act({ t: 'tap', id: t.id })).toBe(false); // out of turn
  for (const p of ['Retractor', 'Hemostat', 'Cautery']) { give(p); act({ t: 'tap', id: t.id }); } expect(l.cut).toBeUndefined(); expect(l.sore).toBeUndefined(); expect(l.state).toBe(0); void r;
});
test('surgery mends the dead far enough for the paddles', () => {
  const { w, t, act, give } = ward(), l = t.body!.life; hurtBody(w, t, { Slash: 160, Heat: 90 }, { armour: false }); expect(l.state).toBe(2); expect(revive(w, t)).toBe(false); const was = wounds(t);
  const k = give('Scalpel'); act({ t: 'tap', id: t.id }, 1); act({ t: 'set', id: k.id, do: 'op', s: 'mend:' }); for (let i = 0; i < 8 && !l.cut?.at; i++) act({ t: 'tap', id: t.id }); give('Retractor'); for (let i = 0; i < 8 && l.cut?.at === 1; i++) act({ t: 'tap', id: t.id }); /* a hand may slip */ give('Hemostat'); for (let i = 0; i < 20 && l.cut?.at === 2; i++) act({ t: 'tap', id: t.id }, 4); give('Cautery'); act({ t: 'tap', id: t.id }); expect(l.cut).toBeUndefined(); expect(wounds(t)).toBeLessThan(was - 100); expect(revive(w, t)).toBe(true);
});
test('a brain taken from the dead runs a cyborg under its own name, and leaves a body nobody can restart', () => {
  const { w, t, a, r, table, act, give } = ward(), l = t.body!.life; die(w, t); l.dmg = {}; t.body!.seat = table.id; const k = give('Scalpel'); act({ t: 'tap', id: t.id }, 1); act({ t: 'set', id: k.id, do: 'op', s: 'brain:' }); for (const p of ['Retractor', 'Saw', 'Hemostat']) { give(p); act({ t: 'tap', id: t.id }, 10); }
  const brain = [...w.ents.values()].find((e) => e.p === 'Brain')!; expect(brain.mind).toBe(t.id); expect(revive(w, t)).toBe(false); const mmi = w.create('MMI', a.me.x, a.me.y); w.put(brain, a.me, `hand${a.me.body!.active}`); act({ t: 'tap', id: mmi.id }); expect(mmi.mind).toBe(t.id);
  const f = w.create('CyborgEndoskeleton', a.me.x + 0.5, a.me.y); f.parts = { TorsoBorg: 1, LeftArmBorg: 1, RightArmBorg: 1, LeftLegBorg: 1, RightLegBorg: 1, LightHeadBorg: 1, wire: 1, Flash: 2, shut: 1 }; w.put(mmi, a.me, `hand${a.me.body!.active}`); act({ t: 'tap', id: f.id }); const borg = [...w.bodies].map((i) => w.get(i)!).find((e) => e.body!.chassis && e.body!.name === 'Bo Marsh'); expect(borg).toBeTruthy(); void r;
});
test('the pod grows a dead person back once they are copied, and never a second one of somebody alive', () => {
  const { w, t, a, find, act, panel, beside, empty, r } = ward(), s = find('MedicalScanner'), c = find('ComputerCloningConsole'), pod = find('CloningPod'); const scan = [...w.ents.values()].filter((e) => e.p === 'MedicalScanner').sort((p, q) => Math.hypot(p.x - c.x, p.y - c.y) - Math.hypot(q.x - c.x, q.y - c.y))[0]; void s;
  t.body!.seat = scan.id; w.moveTo(t, scan.x, scan.y); beside(c); empty(); for (const e of [scan, c, pod]) e.powered = true; act({ t: 'tap', id: c.id }, 1); act({ t: 'set', id: c.id, do: 'copy' }); expect(c.copies).toEqual([t.id]); act({ t: 'set', id: c.id, do: 'grow', v: t.id }, 1); expect(pod.vat?.who ?? 0).toBe(0);
  const gear = t.body!.slots.jumpsuit; die(w, t); expect(panel().btns.some((q: any) => q[0] === 'grow')).toBe(true); act({ t: 'set', id: c.id, do: 'grow', v: t.id }, 1); expect(pod.vat!.who).toBe(t.id); for (let i = 0; i < data.clone.sec + 2; i++) { pod.powered = true; cloneTick(w); }
  const l = t.body!.life; expect(l.state).toBe(0); expect(t.body!.seat).toBe(0); expect(Math.hypot(t.x - pod.x, t.y - pod.y)).toBeLessThan(2); expect(w.get(gear)!.holder).toBe(0); expect([...w.ents.values()].some((e) => e.p === 'Ash')).toBe(true); run(r, 40); expect(w.crew().filter((e) => e.body!.name === 'Bo Marsh').length).toBe(1); void a;
});
test('an illness goes round by coughing, a mask stops it, a swab names it, and its vaccine ends it', () => {
  const { w, t, a, r, find, act, give, beside } = ward(), s = brew(w, false); w.strains[s].signs = ['cough', 'cough', 'cough']; infect(w, t, s); t.body!.life.ill!.at = -1e6; t.body!.life.ill!.over = Infinity; const q = w.spawnBody('Cy Dell', 'Passenger', { ...a.me.body!.look }, t.x + 1, t.y); a.me.body!.life.proof = [s];
  q.body!.seat = 0; w.put(w.create('ClothingMaskSterile', q.x, q.y), q, 'mask'); for (let i = 0; i < 120; i++) { w.moveTo(q, t.x + 1, t.y); run(r, 20); } expect(q.body!.life.ill).toBeUndefined(); w.remove(w.get(q.body!.slots.mask)!); for (let i = 0; i < 400 && !q.body!.life.ill; i++) { w.moveTo(q, t.x + 1, t.y); run(r, 20); } expect(q.body!.life.ill?.s).toBe(s);
  const swab = give('DiseaseSwab'); act({ t: 'tap', id: t.id }); expect(swab.strain).toBe(s); const box = find('Vaccinator'); beside(box); box.powered = true; act({ t: 'tap', id: box.id }, 10); expect(w.strains[s].known).toBe(true); act({ t: 'set', id: box.id, do: 'make' }, data.virus.make + 2); const v = [...w.ents.values()].find((e) => e.p === 'Vaccine')!; expect(v.count).toBe(3);
  w.moveTo(t, a.me.x + 0.8, a.me.y); t.body!.seat = 0; w.put(v, a.me, `hand${a.me.body!.active}`); act({ t: 'tap', id: t.id }); expect(t.body!.life.ill).toBeUndefined(); expect(infect(w, t, s)).toBe(false);
});
test('the right letters wake a gene and the wrong ones burn; what the console shows never names an unread gene', () => {
  const { w, t, a, act, panel, beside, empty, find } = ward(), c = find('ComputerDna'), scan = [...w.ents.values()].filter((e) => e.p === 'MedicalScanner').sort((p, q) => Math.hypot(p.x - c.x, p.y - c.y) - Math.hypot(q.x - c.x, q.y - c.y))[0]; t.body!.seat = scan.id; w.moveTo(t, scan.x, scan.y); beside(c); empty(); for (const e of [scan, c]) e.powered = true; act({ t: 'tap', id: c.id }, 1);
  const no = panel().btns[0][2], id = [...w.spells].find(([, q]) => `#${q.no}` === no)![0], names = Object.values(data.genes.list).map((g) => g.name); expect(names.some((n) => JSON.stringify(panel()).includes(n))).toBe(false); expect(panel().btns.every((q: any) => /^#\d+$/.test(q[2]))).toBe(true); // the code on the button says nothing either
  const fill = (good: boolean) => { act({ t: 'set', id: c.id, do: 'read', s: no }, 0.2); const top = w.spells.get(id)!.top, other: any = { A: 'T', T: 'A', C: 'G', G: 'C' }; for (let n = 0; n < 20 && c.page; n++) { const p = c.page, i = [...p.top].findIndex((q, j) => q === '?' || p.low[j] === '?'), want = p.top[i] === '?' ? top[i] : other[top[i]]; act({ t: 'set', id: c.id, do: 'put', s: good ? want : other[want] }, 0.1); } };
  fill(false); expect(t.body!.life.genes).toBeUndefined(); expect(t.body!.life.dmg.Radiation).toBeGreaterThan(0); fill(true); expect(t.body!.life.genes).toEqual([id]); act({ t: 'set', id: c.id, do: 'print', s: id }, 1); expect([...w.ents.values()].some((e) => e.p === 'DnaInjector' && e.kind === id)).toBe(true); act({ t: 'set', id: c.id, do: 'hush', s: id }, 1); expect(t.body!.life.genes).toBeUndefined(); void a;
});
test('green fury: walls give way to fists, stuns do nothing, guns do not fit, and bad wounds end it', () => {
  const { r, w, a, act, give, empty } = ward(), me = a.me, b = me.body!; wakeGene(w, me, 'hulk'); empty(); hurtBody(w, me, {}, { armour: false }); for (let i = 0; i < 9; i++) tireOut(w, me, 60); w.fall(me, 5); expect(b.life.stunned).toBe(false); expect(b.downUntil).toBeLessThanOrEqual(w.tick);
  let k = -1; for (let i = 0; i < w.wall.length && k < 0; i++) if (w.wallId(i) === 'WallSolid' && w.floor[i + w.w] && !w.wall[i + w.w] && !w.blocked(i % w.w, Math.floor(i / w.w) + 1)) k = i; w.moveTo(me, (k % w.w) + 0.5, Math.floor(k / w.w) + 1.5); let n = 0; const tx = me.x, ty = me.y - 1; while (w.wallId(k) === 'WallSolid' && n < 12) { n++; w.moveTo(me, tx, ty + 1); act({ t: 'hit', id: 0, x: tx, y: ty }, 0.1); } expect(n).toBeGreaterThan(2); expect(n).toBeLessThan(7);
  const g = give('WeaponPistolMk58'), had = g.rounds; act({ t: 'hit', id: 0, x: me.x + 3, y: me.y }, 0.2); expect(g.rounds).toBe(had); hurtBody(w, me, { Blunt: 80 }, { armour: false }); run(r, 30); expect(b.life.genes).toBeUndefined();
});
test('far hands: loose things come to you and doors open from across the room, but not through walls or out of a pocket', () => {
  const { w, a, act, empty, t } = ward(), me = a.me, b = me.body!; empty(); let spot: [number, number] | null = null; for (let y = 2; y < w.h - 2 && !spot; y++) for (let x = 2; x < w.w - 8 && !spot; x++) if ([0, 1, 2, 3, 4, 5].every((i) => w.floor[w.at(x + i, y)] && !w.wallAt(x + i, y) && !w.blocked(x + i, y))) spot = [x + 0.5, y + 0.5]; const [x, y] = spot!; w.moveTo(me, x, y); const it = w.create('Crowbar', x + 5, y);
  expect(act({ t: 'tap', id: it.id }, 0.2)).toBe(false); wakeGene(w, me, 'far'); expect(act({ t: 'tap', id: it.id }, 0.2)).toBe(true); expect(it.holder).toBe(me.id); empty(); w.moveTo(t, x + 4, y); t.body!.seat = 0; const own = w.create('Crowbar', x, y); w.put(own, t, 'hand0'); act({ t: 'tap', id: own.id }, 0.2); expect(own.holder).toBe(t.id); const off = w.create('Wrench', 1.5, 1.5); expect(act({ t: 'tap', id: off.id }, 0.2)).toBe(false); void b;
});
test('a monkey cube, water, and the scanner: something to practise on', () => {
  const { r, w, act, give, find, panel, beside } = ward(), box = find('MonkeyCubeBox'); expect(box).toBeDefined(); const sink = find('Sink'); beside(sink); give('MonkeyCube'); act({ t: 'tap', id: sink.id }, 1); const m = [...w.ents.values()].find((e) => e.body?.beast === 'monkey')!; expect(m).toBeDefined();
  const c = find('ComputerDna'), s = [...w.ents.values()].filter((e) => e.p === 'MedicalScanner').sort((p, q) => Math.hypot(p.x - c.x, p.y - c.y) - Math.hypot(q.x - c.x, q.y - c.y))[0]; w.moveTo(m, s.x, s.y); m.body!.seat = s.id; beside(c); act({ t: 'tap', id: c.id }, 0.2); expect(panel().btns.length).toBeGreaterThan(2); run(r, 200); expect(m.body!.seat).toBe(s.id);
});

// ---- organs --------------------------------------------------------------------------------------------------------
test('organs wear by what is done to them, mend themselves while it is little, and are no trouble until then', () => {
  const { r, w, t } = ward(), l = t.body!.life; hurtBody(w, t, { Shock: 30 }, { armour: false }); expect(l.organ!.heart).toBeGreaterThan(10); expect(weak(l, 'heart')).toBe(false); l.dmg = {}; const was = l.organ!.heart!; run(r, 20 * 10); expect(l.organ!.heart).toBeLessThan(was);
  l.organ = undefined; for (let i = 0; i < 3; i++) glare(w, t, 3); expect(l.organ!.eyes).toBe(15); const g = w.create('ClothingHeadHatWelding', t.x, t.y); w.put(g, t, 'head'); glare(w, t, 3); expect(l.organ!.eyes).toBe(15); wear(w, t, 'eyes', 30); run(r, 30); expect(l.alerts).toContain('blur'); wear(w, t, 'eyes', 60); run(r, 30); expect(l.alerts).toContain('blind');
});
test('lungs that have stopped take in no air, a dead heart starves everything, a dead liver poisons', () => {
  for (const [k, d] of [['lungs', 'Asphyxiation'], ['heart', 'Asphyxiation'], ['liver', 'Poison']] as const) { const { r, w, t } = ward(), l = t.body!.life; wear(w, t, k, 200); expect(failed(l, k)).toBe(true); run(r, 20 * 25); expect(l.dmg[d] ?? 0, k).toBeGreaterThan(5); expect(l.alerts).toContain('failing'); }
});
test('a knife mends what is worn; what has stopped is swapped for one out of somebody dead', () => {
  const { r, w, a, t, table, act, give, panel, beside } = ward(), l = t.body!.life; sleep(t); l.organ = { lungs: 60 }; const knife = give('Scalpel'); act({ t: 'tap', id: t.id }, 1); expect(panel().btns.map((q: any) => q[3])).toContain('Mend the lungs'); act({ t: 'set', id: knife.id, do: 'op', s: 'organ:lungs' }); for (const p of ['Retractor', 'Hemostat', 'Cautery']) { give(p); act({ t: 'tap', id: t.id }); } expect(l.organ).toBeUndefined();
  const dead = w.spawnBody('Kit Voss', 'Passenger', { ...a.me.body!.look }, table.x + 2, table.y); die(w, dead); beside(dead); const k2 = give('Scalpel'); act({ t: 'tap', id: dead.id }, 1); expect(panel().btns.map((q: any) => q[3])).toContain('Take out the heart'); act({ t: 'set', id: k2.id, do: 'op', s: 'take:heart' }); for (const p of ['Retractor', 'Hemostat']) for (let i = 0; i < 8 && dead.body!.life.cut?.at === (p === 'Retractor' ? 1 : 2); i++) { give(p); act({ t: 'tap', id: dead.id }); }
  const heart = [...w.ents.values()].find((e) => e.p === 'OrganHeart')!; expect(heart).toBeDefined(); expect(failed(dead.body!.life, 'heart')).toBe(true); beside(table); for (const h of [0, 1]) { const q = w.get(a.me.body!.hands[h]); if (q && q !== heart) w.remove(q); } if (heart.holder !== a.me.id) w.put(heart, a.me, `hand${a.me.body!.active}`); a.me.body!.active = a.me.body!.hands.indexOf(heart.id) as 0 | 1; expect(act({ t: 'tap', id: t.id }, 0.2)).toBe(false); // theirs still works
  l.organ = { heart: 100 }; for (let i = 0; i < 6 && l.organ; i++) act({ t: 'tap', id: t.id }, 8); expect(l.organ).toBeUndefined(); expect(w.get(heart.id)).toBeUndefined(); void r;
});
test('the cloning pod grows one part out of one piece of meat', () => {
  const { r, w, act, give, find, panel, beside } = ward(), p = find('CloningPod'); beside(p); p.vat = { kg: 0, who: 0, left: 0 }; act({ t: 'tap', id: p.id }, 0.2); expect(act({ t: 'set', id: p.id, do: 'part', s: 'eyes' }, 0.2)).toBe(false); give('FoodMeat'); act({ t: 'tap', id: p.id }, 0.2); act({ t: 'tap', id: p.id }, 0.2); expect(panel().btns.length).toBe(4);
  expect(act({ t: 'set', id: p.id, do: 'part', s: 'eyes' }, 0.2)).toBe(true); expect(panel().btns.length).toBe(0); expect(act({ t: 'set', id: p.id, do: 'part', s: 'nose' }, 0.2)).toBe(false); run(r, 20 * 47); expect([...w.ents.values()].some((e) => e.p === 'OrganEyes')).toBe(true); expect(p.vat!.part).toBeUndefined();
});
test('failing eyes see less, and what they cannot see is never sent', () => {
  const { r, w, a } = ward(), me = a.me, far = (v: View) => Math.max(...v.tiles.map((k) => Math.hypot((k % w.w) + 0.5 - me.x, Math.floor(k / w.w) + 0.5 - me.y))), view = new View(); let spot = [0, 0]; view.update(w, me); const whole = far(view); expect(whole).toBeGreaterThan(5);
  for (const k of view.tiles) { const x = (k % w.w) + 0.5, y = Math.floor(k / w.w) + 0.5, d = Math.hypot(x - me.x, y - me.y); if (d > 4 && d < 6 && !w.blocked(Math.floor(x), Math.floor(y))) spot = [x, y]; } expect(spot[0]).toBeGreaterThan(0); const t = w.spawnBody('Kit Voss', 'Passenger', { ...me.body!.look }, spot[0], spot[1]);
  run(r, 4); const s = [...(r as any).sessions.values()].find((q: any) => q.body === me.id) as any; expect(s.view.sees(t)).toBe(true); expect(s.sent.has(t.id)).toBe(true); me.body!.life.organ = { eyes: 100 }; run(r, 10); expect(s.view.sees(t)).toBe(false); expect(s.sent.has(t.id)).toBe(false); expect(far(s.view)).toBeLessThan(4);
});
