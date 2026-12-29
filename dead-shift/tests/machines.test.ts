// The small machines and hand tools: each one is worked the way a player works it, and has to change something.
import { describe, expect, it } from 'vitest';
import { PROTOS, UNUSED } from '../sim/content.ts';
import { RECIPES, TECHS } from '../sim/recipes.ts';
import { act } from '../sim/actions.ts';
import { panelOf } from '../sim/machines.ts';
import { breakTile, drop } from '../sim/combat.ts';
import { music } from '../sim/office.ts';
import { room, run } from './helpers.ts';
import type { Ent } from '../sim/world.ts';

const open = (seed = 5) => {
  const r: any = room({ seed, solo: true, bots: 0, threat: 'calm' } as any); Object.defineProperty(r, 'connected', { get: () => 1 }); const w = r.w; const k = [...w.map.floor.keys()].find((k: number) => w.map.areas[w.map.area[k] - 1]?.id === 'evac' && [0, 1, 2, 3, w.w, w.w + 1, w.w + 2, w.w * 2 + 1].every((d) => !w.blocked((k + d) % w.w, Math.floor((k + d) / w.w))))!, x = (k % w.w) + 0.5, y = Math.floor(k / w.w) + 0.5;
  const a: Ent = w.spawnBody('Test Hand', 'StationEngineer', { skin: '#f6d5bd', hair: 'afro', hairColor: '#1c1815', beard: '', body: 'm', eyes: '#3b2a1c' }, x, y);
  const give = (p: string) => { const h = w.get(a.body!.hands[a.body!.active]); if (h) w.remove(h); const e = w.create(p, x, y); w.put(e, a, `hand${a.body!.active}`); return e; }, use = () => { a.body!.nextUse = 0; return act(w, a, { t: 'use' } as any); }, tap = (e: Ent) => { a.body!.nextUse = 0; return act(w, a, { t: 'tap', id: e.id } as any); }, at = (dx: number, dy: number) => { a.body!.nextUse = 0; return act(w, a, { t: 'tile', x: x + dx, y: y + dy } as any); }, set = (e: Ent, d: string, v = 0, s = '') => act(w, a, { t: 'set', id: e.id, do: d, v, s } as any), put = (p: string, dx = 1, dy = 0) => { const e = w.create(p, x + dx, y + dy); e.powered = true; return e; };
  return { r, w, a, x, y, k, give, use, tap, at, set, put, sec: (n: number) => run(r, Math.ceil(n * 20)) };
};
const rows = (w: any, e: Ent, a: Ent) => (panelOf(w, e, a) as any);

describe('machines on the wall and floor', () => {
  it('every machine on the station answers to a tap or a tool, or is there to be looked at', () => {
    const { w, a } = open(); const dull = /^(Sign|Poster|Carpet|Cable|GasPipe|Potted|PottedPlant|Barricade|Railing|Catwalk|Grille|Window|Table|Chair|Stool|ComfyChair|.*Bench|Bed|Statue|Paint|SurveillanceCamera|TelecomServer|GasMiner|GasOutlet|GasVent|SolarPanel|AmeShielding|AltarSpace|CargoMail|WaterTank|Rack|Recycler|.*light|.*Light|LightP|Wardrobe|Closet|Crate|Locker|Holo|Rune|Sink|Puddle|Decal|Banner|Curtains|Crystal$|Mannequin|TargetDarts|Conveyor|Plastic|Anomaly|ChemistryHotplate|PowerCell|.*Recharger|SeedExtractor|Kudzu|Morgue|Crematorium|ExtinguisherCabinet|DisposalUnit|StasisBed|OperatingTable|SuitStorage|BorgCharger|HydroponicsTray|FireAlarm|Firelock|Spider|Asteroid|HighSec|TubaInstrument|PianoInstrument|ChurchOrgan|MinimoogInstrument)/;
    const seen = new Map<string, Ent>(); for (const e of w.ents.values() as Iterable<Ent>) if (!e.body && !e.holder && !e.def.item && !e.door && !e.locker && !seen.has(e.p)) seen.set(e.p, e); const mute: string[] = [], said: string[] = [], tell = w.tell.bind(w); w.tell = (id: number, t: string, n?: string) => { if (id === a.id) said.push(t); tell(id, t, n); };
    for (const [p, e] of seen) {
      if (dull.test(p) || e.def.seat) continue; let ok = false; const tx = Math.floor(e.x), ty = Math.floor(e.y), state = () => JSON.stringify([e.on, e.mode, a.body!.hands, a.body!.inside, a.body!.doing, a.body!.ui]);
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { if (ok || !w.floorAt(tx + dx, ty + dy) || w.wallAt(tx + dx, ty + dy)) continue; w.moveTo(a, tx + 0.5 + dx, ty + 0.5 + dy); e.powered = true; a.body!.ui = 0; a.body!.nextUse = 0; const was = state(); ok = act(w, a, { t: 'tap', id: e.id } as any) || state() !== was; for (const h of a.body!.hands) { const q = w.get(h); if (q) w.remove(q); } a.body!.inside = 0; a.body!.seat = 0; a.body!.doing = null; }
      if (!ok) mute.push(`${p}: ${said.at(-1)}`);
    }
    expect(mute).toEqual([]);
  });
  it('monitors read the real station', () => {
    const { w, a, put } = open(); const p = rows(w, put('ComputerPowerMonitoring'), a); expect(p.rows.length).toBeGreaterThan(10); const alert = put('ComputerAlert'); const n = rows(w, alert, a).rows.length; const alarm = w.get([...w.alarms][0]); void n;
    const all = rows(w, put('ComputerAtmosMonitoring'), a).rows; expect(all.length).toBeGreaterThan(5); alarm.powered = false; expect(rows(w, alert, a).rows.some((q: any) => q[1] === 'No answer')).toBe(true); const med = rows(w, put('ComputerMedicalRecords'), a); expect(med.kind).toBe('desk');
  });
  it('a heater warms the room and a scrubber cleans it', () => {
    const { w, put, tap, set, sec, k } = open(); const h = put('SpaceHeater'); w.powerless = true; const j = w.at(Math.floor(h.x), Math.floor(h.y)); for (const o of [0, 1, 2, -1, w.w, -w.w]) w.gas.temp[j + o] = 265; const was = w.gas.temp[j]; expect(tap(h)).toBe(true); set(h, 'on'); set(h, 'power', 2); h.powered = true; h.def = { ...h.def, power: undefined } as any; w.machines.delete(h.id); sec(6); expect(w.gas.temp[j]).toBeGreaterThan(was);
    const s = put('PortableScrubber', 0, 1); s.def = { ...s.def, power: undefined } as any; w.machines.delete(s.id); const q = w.at(Math.floor(s.x), Math.floor(s.y)); w.gas.moles[q * 9 + 4] += 20; tap(s); set(s, 'on'); sec(8); let held = 0; for (const v of s.air!.m) held += v; expect(held).toBeGreaterThan(1); void k;
  });
  it('the jukebox plays, the mirror cuts hair, the cooler pours and the sleeper takes you in', () => {
    const { w, a, put, tap, set, sec } = open(); const j = put('Jukebox'); expect(tap(j)).toBe(true); expect(set(j, 'tune', 2)).toBe(true); expect(w.playing.has(j.id)).toBe(true); expect(set(j, 'stop')).toBe(true);
    const m = put('Mirror'); tap(m); const p = rows(w, m, a), next = p.hairs.find((q: string) => q !== p.hair); expect(set(m, 'hair', 0, next)).toBe(true); sec(4); expect(a.body!.look.hair).toBe(next); expect(set(m, 'hair', 0, 'nonsense')).toBe(false);
    tap(put('WaterCooler', 0, 1)); expect(w.get(a.body!.hands[a.body!.active]).p).toBe('DrinkWaterCup'); const c = put('CryogenicSleepUnit'); a.body!.nextUse = 0; w.remove(w.get(a.body!.hands[a.body!.active])); tap(c); sec(3); expect(a.body!.inside).toBe(c.id);
  });
  it('gravity can be stopped, and comes back', () => { const { w, a, put, set, tap, sec } = open(); const g = [...w.gravity].map((i: number) => w.get(i))[0] ?? put('GravityGeneratorMini'); w.moveTo(a, g.x, g.y + 1); w.allowed = () => true; tap(g); expect(set(g, 'gravity')).toBe(true); sec(2); expect(w.floaty).toBe(true); set(g, 'gravity'); sec(15); expect(w.floaty).toBe(false); });
});
describe('nothing ends up inside a wall', () => {
  const inWall = (w: any) => [...w.ents.values()].filter((e: Ent) => e.def.item && !e.holder && w.buried(Math.floor(e.x), Math.floor(e.y))).map((e: Ent) => e.p);
  it('not what a wrecked machine, a smashed wall or a new wall leaves lying', () => {
    const { w, a, x, y } = open(); const W = w.map.w, solid = [...w.map.wall.keys()].filter((k: number) => w.wallAt(k % W, Math.floor(k / W)) && w.floorAt(k % W, Math.floor(k / W) + 1) && !w.wallAt(k % W, Math.floor(k / W) + 1)); expect(inWall(w)).toEqual([]);
    for (const k of solid.slice(0, 40)) drop(w, 'SheetSteel1', 1, (k % W) + 0.5, Math.floor(k / W) + 0.5); expect(inWall(w)).toEqual([]);
    for (const k of solid.slice(40, 60)) breakTile(w, k, a); expect(inWall(w)).toEqual([]);
    const glass = [...w.map.wall.keys()].find((q: number) => /Window/.test(w.wallId(q) ?? '') && w.floorAt(q % W, Math.floor(q / W)))!; const old = new Set(w.ents.keys()); breakTile(w, glass, a); const bits = ([...w.ents.values()] as Ent[]).filter((q) => /^Shard/.test(q.p) && !old.has(q.id)); expect(bits.length).toBeGreaterThan(0); expect(bits.every((q: Ent) => w.at(Math.floor(q.x), Math.floor(q.y)) === glass)).toBe(true); // not at the feet of whoever broke it
    const e = w.create('Wrench', x + 1, y), k = w.at(Math.floor(e.x), Math.floor(e.y)); w.setTile(k, { wall: 'WallSolid' }); expect(inWall(w)).toEqual([]); expect(Math.hypot(e.x - x - 1, e.y - y)).toBeLessThan(2.3);
  });
});
describe('music', () => {
  it('stops when the instrument or jukebox is destroyed, and nobody chokes on the silence', () => {
    const { w, a, x, y, give, use, put } = open(); const g = give('AcousticGuitarInstrument'); use(); expect(music(w, x, y)).toBe(true);
    const j = put('Jukebox'); j.powered = true; w.playing.add(j.id); w.remove(g); w.remove(j); expect([...w.playing]).toEqual([]); expect(music(w, x, y)).toBe(false); void a;
  });
});
describe('things in the hand', () => {
  it('nothing useless is lying about, on sale or on a lathe', () => { const { w } = open(); expect([...w.ents.values()].filter((e: any) => UNUSED.test(e.p)).map((e: any) => `${e.p} ${w.get(e.holder)?.p ?? w.areaAt?.(e.x, e.y)?.id}`)).toEqual([]); expect(Object.values(RECIPES).filter((q) => UNUSED.test(q.p))).toEqual([]); for (const t of TECHS.values()) expect(t.gives.length, t.id).toBeGreaterThan(0); });
  it('the rapid builder builds and takes apart, and runs out', () => {
    const { w, k, give, at, set, use, sec } = open(); const t = give('RCD'); use(); expect(set(t, 'pick', 0)).toBe(true); expect(at(1, 0)).toBe(true); sec(3); expect(w.wallId(k + 1)).toBe('WallSolid'); expect(t.charge).toBe(26); set(t, 'pick', 14); at(1, 0); sec(9); expect(w.wallId(k + 1)).toBeFalsy(); expect(t.charge).toBe(20); set(t, 'pick', 6); at(1, 0); sec(5); expect(w.doorAt((k + 1) % w.w, Math.floor(k / w.w))).toBeTruthy(); t.charge = 1; set(t, 'pick', 0); expect(at(0, 1)).toBe(false);
  });
  it('lights burn down, smokes need a flame, labels stick and stamps stamp', () => {
    const { w, a, give, use, tap, put, sec, set } = open(); const f = give('Flare'); use(); expect(f.on).toBe(true); f.level = 2; sec(3); expect(f.on).toBe(false); expect(f.level).toBe(0);
    const c = w.create('Cigarette', a.x, a.y); w.put(c, a, 'mask'); const l = give('CheapLighter'); use(); if (!c.on) use(); expect(c.on).toBe(true); sec(5); expect(c.level).toBeLessThan(60);
    const b = give('HandLabeler'); use(); set(b, 'label', 0, 'mine'); const q = put('Wrench', 0.5); tap(q); expect(q.label).toBe('mine'); const p = put('Paper', 0.5); p.text = 'x'; give('RubberStampApproved'); tap(p); expect(p.text).toContain('APPROVED');
  });
  it('projectors, portals, parcels and the light replacer work', () => {
    const { w, a, k, x, y, give, use, at, tap, put, sec } = open(); give('HoloprojectorSecurity'); expect(at(1, 0)).toBe(true); expect(w.blocked((k + 1) % w.w, Math.floor(k / w.w))).toBe(true); give('HolofanProjector'); expect(at(0, 1)).toBe(true); expect(w.gas.open[k + w.w]).toBeFalsy(); sec(181); expect([...w.ents.values()].some((e: any) => /^Holo(Fan|sign)/.test(e.p))).toBe(false); expect(w.gas.open[k + w.w]).toBeTruthy();
    w.moveTo(a, x, y); give('ParcelWrap'); const s = put('Screwdriver', 0.6); tap(s); sec(2); const p = [...w.ents.values()].find((e: any) => e.p === 'Parcel') as any; expect(p.items).toEqual([s.id]); give('LightReplacer'); const b = put('Poweredlight', 1); b.broken = true; tap(b); expect(b.broken).toBe(false);
    const t = give('HandTeleporter'); use(); sec(2); expect(t.ends!.length).toBe(1); w.moveTo(a, x + 2, y); use(); sec(2); expect(t.ends!.length).toBe(2); a.body!.portAt = 0; w.moveTo(a, x, y); sec(0.2); expect(Math.abs(a.x - x - 2)).toBeLessThan(0.6);
  });
  it('a door remote opens only its own doors', () => {
    const { w, a, give, use, tap } = open(); const d = [...w.doors].map((i: number) => w.get(i)).find((e: any) => !e.def.door.firelock && e.def.reader?.some((s: string[]) => s.length === 1 && s[0] === 'Cargo')) as any; const r = give('DoorRemoteCargo'); const spot = [[0, 2], [0, -2], [2, 0], [-2, 0]].find(([p, q]) => w.floorAt(Math.floor(d.x + p), Math.floor(d.y + q)) && !w.blocked(Math.floor(d.x + p), Math.floor(d.y + q)) && !w.opaque(Math.floor(d.x + p / 2), Math.floor(d.y + q / 2)))!; w.moveTo(a, d.x + spot[0], d.y + spot[1]); d.powered = true; expect(tap(d)).toBe(true); expect(d.door.state).not.toBe(0); void r; use(); void PROTOS;
    const e = [...w.doors].map((i: number) => w.get(i)).find((e: any) => e.def.reader?.some((s: string[]) => s.length === 1 && s[0] === 'Armory')) as any; if (e) { w.moveTo(a, e.x, e.y + 2); e.powered = true; expect(tap(e)).toBe(false); }
  });
});
describe('names', () => {
  it('nothing a player can read carries a name from the original', () => {
    const bad = Object.entries(PROTOS).filter(([, d]: any) => /syndicate|syndie|nano ?trasen|cent ?com|\bNT\b/i.test([d.name, d.desc, d.text].join(' '))).map(([k]) => k); expect(bad).toEqual([]);
  });
});
