// The machines nobody needs until they do: monitors, the jukebox, heaters, mirrors, scanners, sleepers and taps.
// Every one of them reads or changes the same station everything else does. They all share one plain sort of
// screen, 'desk': rows to read, switches, steppers and at most one line to type.
import { chuteTap } from './chute.ts';
import { switchTap } from './switches.ts';
import { cloneTap } from './clone.ts';
import { dnaTap } from './genes.ts';
import { analyserTap } from './virus.ts';
import { fittingSeen } from './pipes.ts';
import data from '../content/ours/gadgets.json' with { type: 'json' };
import looks from '../content/ours/looks.json' with { type: 'json' };
import { clean } from './actions.ts';
import { begin } from './life.ts';
import { JOB } from './content.ts';
import { heatCap, mix, pour, pressureOf, total } from './gas.ts';
import { IS_DEAD, wounds } from './life.ts';
import { ductSeen, gridOf, readAir } from './power.ts';
import { readings } from './sensors.ts';
import { tanksPanel, tanksRun } from './tanks.ts';
import { isDown, letGo } from './systems.ts';
import { drawerSeen } from './rot.ts';
import { HANDS } from './world.ts';
import type { Ent, World } from './world.ts';

export interface Desk { kind: 'desk'; title?: string; note?: string; rows?: [string, string, number?][]; btns?: [string, number, string, string, number?][]; steps?: [string, string, string, number, number][]; ask?: { do: string; label: string; go: string; max: number }; map?: 1; /** Letters that must stand in columns. */ mono?: 1 }
const HT = data.heater, SC = data.scrub, at = (w: World, e: Ent) => w.at(Math.floor(e.x), Math.floor(e.y)), kw = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)} kW` : `${Math.round(n)} W`);
const WORKS = /^(ComputerPowerMonitoring|ComputerAtmosMonitoring|ComputerAlert|ComputerChambers|ComputerMedicalRecords|ComputerRadar|Jukebox|SpaceHeater|PortableScrubber|Mirror|MedicalScanner|GravityGeneratorMini|RadiationCollector|StationMap|Intercom)/;
const areaName = (w: World, k: number) => { const a = w.map.area[k]; return a ? w.map.areas[a - 1].name : 'Outside'; };
/** The room somebody floating outside is nearest to. */
function bearing(w: World, e: Ent): string { let best = '', d = 1e9; for (let b = -14; b <= 14; b++) for (let a = -14; a <= 14; a++) { const x = Math.floor(e.x) + a, y = Math.floor(e.y) + b; if (!w.inside(x, y) || !w.map.area[w.at(x, y)]) continue; const q = a * a + b * b; if (q < d) { d = q; best = areaName(w, w.at(x, y)); } } return best ? `${Math.round(Math.sqrt(d))} m off ${best}` : 'a long way out'; }
export const lying = (w: World, t: Ent) => [...w.bodies, ...w.beasts].map((i) => w.get(i)!).find((q) => q.body!.seat === t.id);

/** Tapping one. Null when it is not one of these. */
export function consoleTap(w: World, a: Ent, t: Ent, held?: Ent): boolean | null {
  const b = a.body!, no = (s: string) => { w.tell(a.id, s, 'warn'); return false; }; { const did = switchTap(w, a, t) ?? chuteTap(w, a, t, held) ?? cloneTap(w, a, t, held) ?? (held && !/^(DiseaseSwab|Vaccine)$/.test(held.p) && !/Dna/.test(t.p) ? null : dnaTap(w, a, t) ?? analyserTap(w, a, t, held)); if (did != null) return did; }
  if (/^WaterCooler/.test(t.p) && !held) { const h = b.hands.indexOf(0); if (h < 0) return no('Your hands are full.'); if ((t.level ??= 25) <= 0) return no('There are no cups left.'); t.level--; const c = w.create('DrinkWaterCup', a.x, a.y); c.soln = { Water: 10 }; w.put(c, a, HANDS[b.hands[b.active] ? h : b.active]); b.invVer++; b.lookVer++; w.sound('splash', t.x, t.y, 0.4, 6); return true; }
  if (/^Sink/.test(t.p) && !held) { const had = !!b.bloody?.length; b.bloody = []; b.lookVer++; w.sound('splash', t.x, t.y, 0.5, 7); w.tell(a.id, had ? 'You wash your hands. The water runs pink, and then it does not.' : 'You wash your hands.'); return true; }
  if (/^CryogenicSleepUnit/.test(t.p)) { if (b.inside === t.id) { b.inside = 0; w.moveTo(a, t.x, t.y + 1); return true; } if (b.pulling) { const q = w.get(b.pulling); if (q?.body) return begin(w, a, `Putting ${w.nameOf(q)} to sleep`, 5, () => { if (b.pulling === q.id) { letGo(w, a); tuck(w, q, t); } }, t.id); } return begin(w, a, 'Climbing in', 2, () => tuck(w, a, t), t.id); }
  if (/^MedicalScanner/.test(t.p) && b.pulling) { const q = w.get(b.pulling); if (q?.body) { if (lying(w, t)) return no('Somebody is already in it.'); return begin(w, a, `Laying ${w.nameOf(q)} in the scanner`, 2, () => { if (b.pulling !== q.id || lying(w, t)) return; letGo(w, a); q.body!.seat = t.id; q.body!.standAt = 0; w.moveTo(q, t.x, t.y); b.ui = t.id; w.touch(t); w.sound('locker_close', t.x, t.y, 0.5, 7); w.log(a.id, `scanned ${q.body!.name}`); }, t.id); } }
  if (/^Emitter$/.test(t.p) && !held) { if (!w.opens(a, t, t.def.reader?.length ? t.def.reader : [['Engineering']])) { w.sound('deny', t.x, t.y, 0.5); return no('Access denied.'); } if (t.powered === false) return no('It has no power.'); t.on = !t.on; w.touch(t); w.sound(t.on ? 'power_on' : 'power_off', t.x, t.y, 0.7, 12); w.log(a.id, `${t.on ? 'lit' : 'shut off'} an emitter`); return true; }
  if (/^GasThermoMachineFreezer/.test(t.p) && !held) { b.ui = t.id; w.sound('keyboard', t.x, t.y, 0.3, 5); return true; }
  if (t.def.storage && !t.def.item && !t.holder) { if (held) return null; b.ui = t.id; w.sound('rustle', t.x, t.y, 0.4, 6); return true; }
  if (!WORKS.test(t.p) || (held && !/^(Computer|Jukebox|Mirror|StationMap|Intercom)/.test(t.p))) return null;
  if (t.powered === false && !/^(Mirror|StationMap|PortableScrubber|SpaceHeater)/.test(t.p)) return no('It has no power.');
  b.ui = t.id; w.sound('keyboard', t.x, t.y, 0.3, 5); return true;
}
function tuck(w: World, e: Ent, t: Ent) { const b = e.body!; if (b.inside) return; if (b.pulling) letGo(w, e); b.seat = 0; b.inside = t.id; w.moveTo(e, t.x, t.y); w.sound('locker_close', t.x, t.y, 0.5, 8); w.tell(e.id, 'Cold, quiet, and out of the way. Tap it to climb out.'); w.log(e.id, 'climbed into a sleeper'); }

/** What is loose outside, on the big screen or on the one that fits in a pocket. */
function radar(w: World): object { const l: [string, string, number][] = []; for (const id of new Set([...w.bodies, ...w.beasts])) { const q = w.get(id); if (!q?.body || q.body.inside || q.body.eye || q.body.cloak || !w.adrift(q.x, q.y)) continue; l.push([q.body.beast ? (/dragon|shark/.test(q.body.beast) ? 'Something large' : 'Something small, moving') : q.body.life.state === IS_DEAD ? 'A body' : 'A person', bearing(w, q), q.body.beast ? 1 : 0]); } return desk({ note: l.length ? 'Loose in space near the station:' : 'Nothing is adrift near the station.', rows: l.slice(0, 40) }); }
export function consolePanel(w: World, e: Ent, a?: Ent): object | null {
  if (/^GasThermoMachineFreezer/.test(e.p)) return desk({ note: 'Cools the pipe running through it.', rows: [['State', e.powered === false ? 'No power' : e.on ? 'Running' : 'Off', e.on ? 0 : 1]], btns: [['on', 0, '', e.on ? 'Switch off' : 'Switch on', e.on ? 1 : 0]], steps: [['Set to', `${Math.round((e.mode ?? 120) - 273.15)} °C`, 'temp', (e.mode ?? 120) - 10, (e.mode ?? 120) + 10]] });
  if (/^HandHeldMassScanner/.test(e.p)) return radar(w); if (/^HandheldStationMap/.test(e.p)) return desk({ title: 'Station map', map: 1 });
  if (!WORKS.test(e.p) || e.def.item) return null; const dead = e.powered === false;
  if (/^ComputerPower/.test(e.p)) { const g = gridOf(w), pct = (q: Ent) => Math.round(((q.charge ?? 0) / q.def.battery!.max) * 100), low = g.apcs.map((q) => ({ q, p: pct(q) })).sort((x, y) => x.p - y.p);
    return desk({ note: `${g.engines.filter((q) => q.on && (q.charge ?? 0) > 0).length ? 'The engine is running.' : 'The engine is not running.'} ${low.filter((q) => q.p < 5).length || 'No'} rooms dark.`, rows: [...g.smes.map((q, i) => [`Battery bank ${i + 1}`, `${pct(q)}%, in ${kw(q.work ?? 0)}, out ${kw(q.level ?? 0)}`, pct(q) < 20 ? 1 : 0] as [string, string, number]), ...low.map(({ q, p }) => [areaName(w, front(w, q)), `${p}%, ${q.on === false ? 'breaker off' : kw(q.level ?? 0)}`, p < 20 || q.on === false ? 1 : 0] as [string, string, number])] }); }
  if (e.p === 'ComputerChambers') return tanksPanel(w, e);
  if (/^Computer(Atmos|Alert)/.test(e.p)) { const all = /Atmos/.test(e.p), l: [string, string, number][] = []; for (const id of w.alarms) { const q = w.get(id); if (!q) continue; const k = front(w, q), r = readAir(w, k); if (!all && !r.bad && q.powered !== false) continue; l.push([areaName(w, k), q.powered === false ? 'No answer' : `${Math.round(r.kpa)} kPa, ${r.c} °C`, r.bad || q.powered === false ? 1 : 0]); }
    l.sort((x, y) => y[2] - x[2] || (x[0] < y[0] ? -1 : 1)); return desk({ note: l.some((q) => q[2]) ? `${l.filter((q) => q[2]).length === 1 ? 'One room needs' : `${l.filter((q) => q[2]).length} rooms need`} somebody.` : 'Every room is breathable.', rows: l }); }
  if (/^ComputerMedical/.test(e.p)) { if (a && !w.opens(a, e, [['Medical'], ['Detective']])) return desk({ note: 'Medical staff only.' }); const s = new Map(readings(w).map((r) => [r.n, r])), say = { ok: 'Well', hurt: 'Hurt', bad: 'Badly hurt', out: 'Unconscious', dead: 'Dead', alive: 'Alive' } as Record<string, string>; const lost = w.round?.lost;
    return desk({ note: 'What each suit last reported, and who has been on the table.', rows: w.crew().filter((q) => !q.body!.guest).map((q) => { const b = q.body!, r = s.get(b.name) as any, st = lost?.has(b.name) ? 'dead' : r?.s; return [`${b.name}, ${JOB[b.job]?.name ?? b.job}`, `${say[st] ?? 'No reading'}${b.treated ? `, treated ${b.treated}×` : ''}`, /bad|out|dead/.test(st ?? '') ? 1 : 0] as [string, string, number]; }) }); }
  if (/^ComputerRadar/.test(e.p)) return radar(w);
  if (/^Jukebox/.test(e.p)) return { kind: 'juke', on: !!e.on && !dead, now: e.mode ?? 0, tunes: data.tunes.map((q) => q[0]) };
  if (/^SpaceHeater/.test(e.p)) return desk({ rows: [['Room', `${readAir(w, at(w, e)).c} °C`], ['State', dead ? 'No power here' : !e.on ? 'Off' : ['Standing by', 'Heating', 'Cooling'][e.work ?? 0]]], btns: [['on', 0, '', e.on ? 'Switch off' : 'Switch on', e.on ? 1 : 0], ...['Auto', 'Heat', 'Cool'].map((n, i) => ['mode', i, '', n, (e.level ?? 0) === i ? 1 : 0] as [string, number, string, string, number]), ...['Low', 'Medium', 'High'].map((n, i) => ['power', i, '', n, (e.alert ?? 1) === i ? 1 : 0] as [string, number, string, string, number])], steps: [['Set to', `${Math.round((e.mode ?? 293.15) - 273.15)} °C`, 'temp', (e.mode ?? 293.15) - 5, (e.mode ?? 293.15) + 5]] });
  if (/^PortableScrubber/.test(e.p)) { const p = e.air ? pressureOf(e.air) : 0; return desk({ note: 'Pulls anything but nitrogen and oxygen out of the air around it.', rows: [['Tank', `${Math.round(p)} of ${SC.max} kPa`, p > SC.max * 0.9 ? 1 : 0], ['State', dead ? 'No power here' : !e.on ? 'Off' : p >= SC.max ? 'Full' : 'Running']], btns: [['on', 0, '', e.on ? 'Switch off' : 'Switch on', e.on ? 1 : 0], ['vent', 0, '', 'Empty it here', 0]] }); }
  if (/^Mirror/.test(e.p)) { const l = a?.body?.look; if (!l || a!.body!.chassis) return desk({ note: 'It is you, more or less.' }); return { kind: 'mirror', hair: l.hair, color: l.hairColor, beard: l.beard, hairs: (looks as any)[`hair_${l.body}`], colors: looks.hairColor, beards: l.body === 'm' ? looks.beard : [''] }; }
  if (/^MedicalScanner/.test(e.p)) { const q = lying(w, e); if (!q) return desk({ note: 'Empty. Drag somebody to it and tap it to lay them in.' }); const d = q.body!.life; return desk({ note: `${w.nameOf(q)}: ${['alive', 'in critical condition', 'dead'][d.state]}.`, rows: [['All damage', String(Math.round(wounds(q))), wounds(q) > 50 ? 1 : 0], ...Object.entries(d.dmg).filter(([, v]) => v >= 0.5).map(([k, v]) => [k, String(Math.round(v)), v > 30 ? 1 : 0] as [string, string, number]), ['Bleeding', d.bleed > 0.5 ? d.bleed.toFixed(1) : 'None', d.bleed > 0.5 ? 1 : 0]], btns: [['out', 0, '', 'Let them out', 0]] }); }
  if (/^GravityGen/.test(e.p)) return desk({ rows: [['State', dead ? 'No power' : w.floaty ? (e.on === false ? 'Off' : 'Coming back') : 'Holding everything down', w.floaty ? 1 : 0]], btns: [['gravity', 0, '', e.on === false ? 'Switch on' : 'Switch off', e.on === false ? 0 : 1]] });
  if (/^RadiationCollector/.test(e.p)) return desk({ note: 'Turns what a crystal or a singularity gives off into power.', rows: [['Collecting', kw(e.work ?? 0), e.work ? 0 : 1], ['Plasma left', `${Math.round(Math.min(1, (e.charge ?? 1.0257) / 1.0257) * 100)}%`]] });
  if (/^StationMap/.test(e.p)) return desk({ title: 'Station map', map: 1 });
  return desk({ note: 'Open to everybody on Common. It says where it was used, not who by.', ask: { do: 'speak', label: 'What to say', go: 'Say it', max: 200 } });
}
const desk = (d: Omit<Desk, 'kind'>): Desk => ({ kind: 'desk', ...d }), front = (w: World, e: Ent) => { const k = at(w, e); return w.wallAt(Math.floor(e.x), Math.floor(e.y)) ? k + [w.w, -w.w, 1, -1][e.dir & 3] : k; };

export function consoleRun(w: World, a: Ent, t: Ent, what: string, v: number, s: string): boolean | null {
  if ((!WORKS.test(t.p) && !/^GasThermoMachineFreezer/.test(t.p)) || t.def.item) return null; const eng = () => { if (w.opens(a, t, [['Engineering'], ['Atmospherics']])) return true; w.sound('deny', t.x, t.y, 0.5); w.tell(a.id, 'Access denied.', 'warn'); return false; }, ok = (text: string) => { w.touch(t); w.sound('click', t.x, t.y, 0.5, 6); if (text) w.log(a.id, text); return true; };
  if (t.p === 'ComputerChambers') return tanksRun(w, a, t, what, v, s);
  if (/^Jukebox/.test(t.p)) { if (t.powered === false) return false; if (what === 'tune' && data.tunes[v | 0]) { t.mode = v | 0; t.on = true; t.busyUntil = 0; w.playing.add(t.id); return ok(`put on "${data.tunes[v | 0][0]}"`); } if (what === 'stop') { t.on = false; w.playing.delete(t.id); return ok('stopped the jukebox'); } return false; }
  if (/^(SpaceHeater|PortableScrubber|GasThermo)/.test(t.p)) {
    if (/^GasThermo/.test(t.p) && !eng()) return false;
    if (what === 'on') { t.on = !t.on; if (!/^GasThermo/.test(t.p)) { if (t.on) w.busyAir.add(t.id); else w.busyAir.delete(t.id); t.air ??= /Scrub/.test(t.p) ? mix(SC.v) : undefined; } w.sound(t.on ? 'power_on' : 'power_off', t.x, t.y, 0.6, 9); return ok(`switched ${t.on ? 'on' : 'off'} a ${t.def.name}`); }
    if (what === 'temp' && Number.isFinite(v)) { const f = /^GasThermo/.test(t.p); t.mode = Math.max(f ? 73.15 : HT.min, Math.min(f ? 293.15 : HT.max, v)); return ok(''); }
    if (what === 'mode' && [0, 1, 2].includes(v)) { t.level = v; return ok(''); } if (what === 'power' && [0, 1, 2].includes(v)) { t.alert = v; return ok(''); }
    if (what === 'vent' && t.air) { const n = total(t.air.m); if (!n) return false; w.gas.add(at(w, t), t.air, n); w.sound('hiss', t.x, t.y, 0.8, 10); return ok('emptied a scrubber'); } return false;
  }
  if (/^Mirror/.test(t.p)) { const l = a.body!.look; if (a.body!.chassis) return false; const set = (k: 'hair' | 'hairColor' | 'beard', list: string[]) => list.includes(s) && begin(w, a, 'Tidying up', 3, () => { a.body!.look = { ...a.body!.look, [k]: s }; a.body!.lookVer++; w.sound('rustle', a.x, a.y, 0.4, 5); w.touch(t); }, t.id); return what === 'hair' ? set('hair', (looks as any)[`hair_${l.body}`]) : what === 'color' ? set('hairColor', looks.hairColor) : what === 'beard' && l.body === 'm' ? set('beard', looks.beard) : false; }
  if (/^MedicalScanner/.test(t.p)) { const q = what === 'out' ? lying(w, t) : undefined; if (!q) return false; q.body!.seat = 0; w.moveTo(q, t.x, t.y + 1); return ok(''); }
  if (/^GravityGen/.test(t.p)) { if (what !== 'gravity' || !eng()) return false; t.on = t.on === false; t.busyUntil = w.ticks(data.gravity.back); w.sound(t.on ? 'power_on' : 'power_off', t.x, t.y, 1, 30); return ok(`switched the gravity ${t.on ? 'on' : 'off'}`); }
  if (/^Intercom/.test(t.p)) { const text = clean(s, 200); if (what !== 'speak' || !text || t.powered === false || (t.busyUntil ?? 0) > w.tick || a.body!.life.state) return false; t.busyUntil = w.ticks(4); w.radio('Common', text, `Intercom, ${areaName(w, front(w, t))}`); w.log(a.id, `[intercom] ${text}`); return ok(''); }
  return false;
}

/** Once a second: heaters and scrubbers work, the jukebox plays, sleepers mend slowly, and gravity stays or goes. */
export function consoleTick(w: World) {
  for (const id of w.busyAir) {
    const e = w.get(id); if (!e?.on) { w.busyAir.delete(id); continue; } if (e.powered === false || e.holder || e.broken) continue; const k = at(w, e), g = w.gas; if (!g.open[k] || g.space[k]) { e.work = 0; continue; }
    if (/^SpaceHeater/.test(e.p)) { const m = g.at(k), cap = heatCap(m.m), want = e.mode ?? 293.15, gap = want - m.t, mode = e.level ?? 0, way = mode === 1 ? (gap > 0 ? 1 : 0) : mode === 2 ? (gap < 0 ? 2 : 0) : Math.abs(gap) > (e.work ? 0.1 : HT.swing) ? (gap > 0 ? 1 : 2) : 0; if (e.work !== way) { e.work = way; w.touch(e); } if (!way || cap < 1) continue; const q = HT.w * [0.5, 1, 2][e.alert ?? 1] * (way === 2 ? 0.9 : 1), d = Math.min(Math.abs(gap), q / cap); m.t += way === 1 ? d : -d; g.put(k, m); continue; }
    const air = (e.air ??= mix(SC.v)); if (pressureOf(air) >= SC.max) continue; for (const o of [0, 1, -1, w.w, -w.w]) { const j = k + o; if (!g.open[j] || g.space[j]) continue; const m = g.at(j), n = total(m.m), foul = m.m.map((v, i) => (i > 1 && v > 1e-4 ? v : 0)), f = foul.reduce((x, y) => x + y, 0); if (!f || !n) continue; const share = Math.min(1, SC.rate / 5 / m.v), out = { m: foul.map((v) => v * share), t: m.t, v: m.v }; m.m = m.m.map((v, i) => v - out.m[i]) as typeof m.m; pour(out, air, Infinity); g.put(j, m); }
  }
  for (const id of w.playing) { const t = w.get(id); if (!t || t.p !== 'Jukebox') continue; if (t.powered === false || t.broken) { t.on = false; w.playing.delete(id); w.touch(t); } }
  let some = false, held = false; for (const id of w.gravity) { const e = w.get(id); if (!e) continue; some = true; e.work = e.powered === false ? (e.work ?? 0) + 1 : 0; if (e.on !== false && e.work < data.gravity.hold && !e.broken && (e.busyUntil ?? 0) <= w.tick) held = true; } const off = w.gravity.size > 0 && !(some && held);
  if (off !== w.floaty) { w.floaty = off; for (const e of w.crew()) if (!w.adrift(e.x, e.y)) e.body!.driftX = e.body!.driftY = 0; w.sound(off ? 'power_off' : 'power_on', w.w / 2, w.h / 2, 1, 200); w.announce('Gravity', off ? 'The gravity generator has stopped. Hold on to something.' : 'The gravity is back. Mind your feet.', off ? 'warn' : 'info', off ? 'gravity' : 'gravityback'); if (!off) for (const e of w.crew()) if (w.rng.chance(0.3) && !e.body!.inside && !e.body!.seat && !isDown(w, e)) w.fall(e, 1.5); }
}
export const musicOf = (e: Ent): [string, number] => { const q = data.tunes[e.mode ?? 0] ?? data.tunes[0]; return [`tune_${q[1]}`, q[2] as number]; };

/** What a passer-by can see such a thing is doing, as the change to its picture. '' when nothing. */
export function glimpse(w: World, e: Ent): string {
  const on = !!e.on, is = (s: string) => JSON.stringify({ is: s }), p = e.p, smoke = e.def.sprite[0]?.rsi ?? ''; if (e.tune) return fittingSeen(e); if (p === 'Morgue') return drawerSeen(w, e); if (/^GasVent/.test(p)) return ductSeen(e);
  if (/^SpaceHeater$/.test(p)) return on ? is(`Structures/Piping/Atmospherics/Portable/portable_sheater.rsi#sheater${e.powered === false ? 'Off' : ['Standby', 'Heat', 'Cool'][e.work ?? 0]}`) : '';
  if (p === 'PortableScrubber') return on && e.powered !== false ? is('Structures/Piping/Atmospherics/Portable/portable_scrubber.rsi#icon-running') : ''; if (p === 'Jukebox') return on ? is('Structures/Machines/jukebox.rsi#on') : ''; if (p === 'DisposalUnit' || p === 'MailingUnit') return e.items?.length || e.chute?.at ? '{"ov":"Structures/Piping/disposal.rsi#dispover-full"}' : ''; if (p === 'CloningPod') return e.vat?.who ? is('Structures/Machines/cloning.rsi#pod_1') : ''; if (p === 'Vaccinator') return on ? is('Structures/Machines/vaccinator.rsi#running') : ''; if (p === 'MMI') return e.mind ? is('Objects/Specific/Robotics/mmi.rsi#mmi_brain') : ''; if (p === 'MedicalScanner') return lying(w, e) ? is('Structures/Machines/scanner.rsi#occupied') : '';
  if (p === 'Flare') return on ? '{"ov":"Objects/Misc/flare.rsi#flare_burn"}' : e.level === 0 ? is('Objects/Misc/flare.rsi#flare_spent') : ''; if (/^Glowstick/.test(p)) return on ? '{"ov":"Objects/Misc/glowstick.rsi#glowstick_lit"}' : ''; if (/^Candle/.test(p)) return on ? `{"ov":"Objects/Misc/candles.rsi#fire-${/Small$/.test(p) ? 'small' : 'big'}"}` : '';
  if (p === 'Matchstick') return on ? is('Objects/Tools/matches.rsi#match_lit') : ''; if (on && /Smokeables/.test(smoke)) return is(`${smoke}#lit-icon`); return '';
}
