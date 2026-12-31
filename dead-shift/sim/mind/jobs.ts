// The routines of each job. Every one of these does the real work with the real tools, so if it
// stops, the station feels it.
import { mechanic } from './exosuit.ts';
import { yard } from './yard.ts';
import { bake, bread, dish, dishName, idea } from './cooking.ts';
import { letIn, letOut } from './locked.ts';
import { prowled } from './sides.ts';
import { chart, undertake, ward } from './ward.ts';
import { chambers } from './chambers.ts';
import { reactor } from './reactor.ts';
import { callings, level } from './duties.ts';
import { machinist } from './silicon.ts';
import { salvager, scientist } from './science.ts';
import { customer, freight } from './freight.ts';
import { garden, weeds } from './garden.ts';
import { chemist, pillFor, pillGoal } from './crafts.ts';
import { PROTOS } from '../content.ts';
import { works } from './craft.ts';
import type { Goal, Mind } from './mind.ts';
import type { Fact } from './memory.ts';
import { T } from './types.ts';
import { FITTING, wallKindOf } from '../map.ts';
import { away, monitor, active, beat, breathe, busy, deptOf, dist, dressed, fetch, find, free, go, goTo, has, hold, lying, mendTile, part, pause, pick, place, reach, seat, seeing, sit, stow, stowAll, fireproof, suitUp } from './tasks.ts';
import type { Task } from './tasks.ts';

export type Offer = (g: Omit<Goal, 'kind' | 'cites'> & { cites: (Fact | undefined)[]; kind?: string }) => void;
export const duty = (m: Mind) => m.mem.has('job', '', '', 0)!;
/** Is somebody else already seeing to it? */
export const taken = (m: Mind, what: string, area = '') => m.mem.of('claim', 35).filter((f) => f.what === what && f.who !== m.body.name && (!area || !f.area || f.area === area)).length;
/** A call on the radio takes a moment to sink in, longer for some than others, so not everybody answers at once. */
const sunk = (m: Mind, f: Fact) => f.src === 'saw' || f.src === 'felt' || m.now - f.first > 0.5 + (((m.body.id * 7919 + f.id * 31) % 97) / 97) * (6 - m.trait('diligence') / 40);
/** One pair of hands helps, two is plenty: how much less it needs them. */
const crowded = (m: Mind, what: string, area = '') => { const n = taken(m, what, area), mine = m.mem.of('claim', 35).some((f) => f.who === m.body.name && f.what === what && (!area || f.area === area)); return mine ? Math.min(6, n * 2) : n === 0 ? 0 : n === 1 ? 8 : 60; };
export const claim = (m: Mind, what: string, area: string, slots: Record<string, string> = {}) => { const ch = m.dept, key = `${what} ${slots.who ?? area}`, said = m.mem.has('asked', m.body.name, key); if (said && m.now - said.t < 120) { m.mem.note('claim', { who: m.body.name, what, area, src: 'felt' }); return; } m.mem.note('asked', { who: m.body.name, what: key, src: 'felt' }); m.mem.note('claim', { who: m.body.name, what, area, src: 'felt' }); m.tell([`claim.${what}`], { where: m.where(area), ...slots }, { ch, quick: what === 'hurt' }); };

export function duties(m: Mind, add: Offer) {
  const j = m.body.job, d = deptOf(j); shared(m, add);
  if (d === 'Engineering') engineer(m, add, /Atmos/.test(j)); else if (/Medical|Paramedic/.test(j)) medic(m, add); else if (j === 'Chemist') chemist(m, add); else if (j === 'Chef') chef(m, add); else if (j === 'Bartender') bartender(m, add); else if (j === 'Botanist') botanist(m, add); else if (j === 'Janitor') janitor(m, add);
  else if (d === 'Security') security(m, add); else if (j === 'SalvageSpecialist') salvager(m, add); else if (d === 'Cargo') freight(m, add); else if (d === 'Science') scientist(m, add);
  weeds(m, add); machinist(m, add); mechanic(m, add); if (d === 'Engineering' && m.can('yard')) yard(m, add); if (!m.body.kind) customer(m, add); works(m, add); callings(m, add);
  post(m, add);
}

/** Somewhere that would only make another casualty of whoever went in. */
const oven = (m: Mind, area: string) => !!area && ['fire', 'heat'].some((k) => m.mem.of(k, 30).some((f) => f.area === area && m.now - f.t < 100));
/** Things anyone might do for the station, if they are the sort. */
function shared(m: Mind, add: Offer) {
  for (const f of m.mem.of('shut', 40).slice(0, 2)) if (f.who !== m.body.name && sunk(m, f) && !oven(m, f.area) && m.now - f.t < 120 && m.way.enters(f.area)) add({ id: `carry:${f.who}`, name: `Get ${f.who} to medbay`, score: 58 + m.mem.of_(f.who).like / 6 + m.trait('loyalty') / 10 - crowded(m, 'carry', f.area), why: 'the medics cannot get in, and their card works', cites: [f], run: (m) => part(m, `Drag ${f.who} to medbay`, carry(m, f.who)), cool: 40 });
  for (const f of m.mem.of('hurt', 30).slice(0, 2)) {
    if (f.who === m.body.name || m.nature.has('squeamish') && f.s === 'bleeding' || f.s !== 'out' || oven(m, f.area) || prowled(m, f.area)) continue; const med = deptOf(m.body.job) === 'Medical'; if (med || m.goal?.id === `treat:${f.who}`) continue;
    const near = f.src === 'saw' && Math.hypot(f.x - m.f.x, f.y - m.f.y) < 14; if (!near) continue; const o = m.mem.of_(f.who);
    add({ id: `carry:${f.who}`, name: `Get ${f.who} to medbay`, score: 40 + o.like / 4 + m.trait('bravery') / 5 + m.trait('loyalty') / 8, why: 'they will die there', cites: [f, m.mem.has('person', f.who)], run: (m) => part(m, `Drag ${f.who} to medbay`, carry(m, f.who)), cool: 60 });
  }
  const lit = m.here.find((p) => p.fire && !p.dead && dist(m, p.x, p.y) < 9); if (lit && !m.body.kind && !m.f.cuffed && m.f.hp < 3 && !m.f.alerts.includes('fire') && m.can('douse') && (has(m, WETS) || wetter(m))) add({ id: 'douse', name: `Put ${lit.name} out`, about: 'nobody', score: 104 + m.trait('bravery') / 20, why: 'they are on fire', cites: [m.mem.note('need', { what: 'someone burning', src: 'saw' })], kind: 'help', urgent: true, run: (m) => part(m, 'Put them out', douse(m, lit.name)), cool: 6 });
  const fire = m.mem.of('fire', 40)[0]; if (fire && sunk(m, fire) && /Engineer|Atmos|Technical/.test(m.body.job)) add({ id: `fire:${fire.area}`, name: `Put out the fire in ${m.where(fire.area)}`, score: 70 + m.trait('bravery') / 3 - crowded(m, 'fire', fire.area) - (m.f.hp >= 2 ? 40 : 0), why: 'fire spreads', cites: [fire], run: (m) => part(m, 'Fight the fire', firefight(m, fire)), cool: 5 });
}
/** Do they think the air in there is bad? */
const thin = (m: Mind, area: string) => !!area && ['noair', 'breach'].some((k) => m.mem.of(k, 25).some((f) => f.area === area));
/** Into bad air for somebody: mask on first, and only for as long as it takes. */
function* reachPatient(m: Mind, who: string, run: boolean, foul: boolean): Task { if (!foul) return yield* find(m, who, 1.2, run); if (m.trait('bravery') < 30 && m.f.hp > 0) { m.rest(`treat:${who}`, 60); m.rest(`carry:${who}`, 60); return false; } yield* breathe(m, true); m.f = m.body.feel(); if (!m.f.alerts.includes('internals') || m.f.hp > 1) { m.rest(`treat:${who}`, 60); m.rest(`carry:${who}`, 60); return false; } /* two patients is worse than one */ m.brave = true; try { return yield* find(m, who, 1.2, true); } finally { m.brave = false; } }
/** Drags somebody to where there is air. */
function* outOf(m: Mind, id: number): Task { yield* free(m); m.body.act({ t: 'verb', id, v: 'pull' }); yield 3; const ok = yield* away(m); m.f = m.body.feel(); if (m.f.pulling) m.body.act({ t: 'verb', id: m.f.pulling, v: 'pull' }); yield 3; m.look(); return ok; }
function* carry(m: Mind, who: string): Task {
  if (!(yield* reachPatient(m, who, true, thin(m, m.mem.has('hurt', who)?.area ?? '')))) return false; if (m.f.alerts.some((a) => /lowpress|breath/.test(a))) { const q = seeing(m, who); if (q) yield* outOf(m, q.id); } const p = seeing(m, who); if (!p) return false; yield* free(m); if (p.out && m.trait('competence') > 30 && !/needle mark/.test(m.body.examine(p.id))) { const pen = yield* hold(m, /Medipen$/, (q) => q.v > 0); if (pen) { m.body.act({ t: 'tap', id: p.id }); yield* busy(m); yield* free(m); } } if (!m.body.act({ t: 'verb', id: p.id, v: 'pull' })) return false; m.tell(['hurt'], { who, where: m.where() }, { ch: m.radio('Medical', 'Common'), quick: true });
  yield 4; const ok = yield* goTo(m, 'medbay'); if (!ok) yield* goTo(m, 'medLobby'); m.f = m.body.feel(); if (m.f.pulling) m.body.act({ t: 'verb', id: m.f.pulling, v: 'pull' }); m.mem.feel(who, { like: 4 }); return ok;
}
/** Fire comes back while something feeds it: shut any open canister near the flames. */
function* shutValves(m: Mind, x: number, y: number, done: Set<number>): Task {
  for (const c of m.mem.all(/^(?!Box|Pill).*Canister$/).filter((q) => !done.has(q.id) && Math.hypot(q.x - x, q.y - y) < 5).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)).slice(0, 3)) {
    m.brave = true; const ok = yield* go(m, c.x, c.y, 1.4, true); m.brave = false; if (!ok) continue; const h = m.body.feel().hands.findIndex((q) => !q); if (h >= 0) m.body.act({ t: 'hand', i: h as 0 | 1 }); else yield* free(m);
    m.body.act({ t: 'tap', id: c.id }); yield 4; const p = m.body.panel(); if (p?.kind === 'can') { done.add(c.id); if (p.open) { m.body.act({ t: 'set', id: c.id, do: 'valve' }); yield 4; m.body.act({ t: 'close' }); return true; } } m.body.act({ t: 'close' });
  }
  return false;
}
const WETS = /^(FireExt|DrinkWaterBottleFull|SprayBottleWater)/;
/** An extinguisher or a cabinet close enough to matter to somebody who is burning now. */
const wetter = (m: Mind) => lying(m, /^FireExt/, (t) => dist(m, t.x, t.y) < 8)[0] ?? m.plan.find(/^ExtinguisherCabinet/).find((f) => dist(m, f.x, f.y) < 8);
function* douse(m: Mind, who: string): Task {
  let e = yield* hold(m, WETS); if (!e) { const t = lying(m, /^FireExt/, (q) => dist(m, q.x, q.y) < 8)[0]; if (t) e = yield* pick(m, t); else { const c = yield* reach(m, /^ExtinguisherCabinet/); if (!c) return false; yield* free(m); m.body.act({ t: 'tap', id: c }); yield 5; m.f = m.body.feel(); e = active(m); } } if (!e || !WETS.test(e.p)) return false;
  for (let i = 0; i < 10; i++) { m.look(); const p = seeing(m, who); if (!p?.fire) return true; const gas = /^FireExt/.test(e.p), far = gas ? 3 : /^Spray/.test(e.p) ? 2 : 1.2; if (dist(m, p.x, p.y) > far) { if (!(yield* go(m, p.x, p.y, far, true))) return false; continue; } m.body.act(gas ? { t: 'tile', x: p.x, y: p.y } : { t: 'hit', id: p.id, x: p.x, y: p.y }); yield 11; if (/empty/i.test(m.toast) && m.now - m.toastAt < 2) return false; }
  return true;
}
function* firefight(m: Mind, f: Fact): Task {
  const looked = new Set<number>(); if (f.v >= 3 || f.src !== 'saw') yield* fireproof(m); // told of a fire, assume the worst
  claim(m, 'fire', f.area); let e = yield* fetch(m, /^FireExt/, 'an extinguisher'); if (!e) { const c = yield* reach(m, /^ExtinguisherCabinet/); if (c) { yield* free(m); m.body.act({ t: 'tap', id: c }); yield 5; m.f = m.body.feel(); e = active(m); } } if (!e || !/^FireExt/.test(e.p)) return false;
  for (let i = 0; i < 24; i++) {
    m.look(); const now = m.mem.of('fire', 60).find((q) => q.area === f.area) ?? f; if (dist(m, now.x, now.y) > 3.6) { m.brave = true; const ok = yield* go(m, now.x, now.y, 3.4, true); m.brave = false; if (!ok) return false; continue; }
    if (i % 3 === 2 || !m.mem.of('fire', 60).some((q) => q.area === f.area && m.now - q.t < 3)) { yield* shutValves(m, now.x, now.y, looked); const x = yield* hold(m, /^FireExt/); if (!x) return false; m.look(); }
    if (!m.mem.of('fire', 60).some((q) => q.area === f.area && m.now - q.t < 3)) { m.tell(['fixed.fire'], { where: m.where(f.area) }, { ch: m.radio('Common') }); m.mem.drop(now); return true; }
    m.body.act({ t: 'tile', x: now.x, y: now.y }); yield 14; if (/empty/i.test(m.toast) && m.now - m.toastAt < 2) { const w = yield* reach(m, /WaterTank|^Sink/); if (!w) return false; m.body.act({ t: 'tap', id: w }); yield 6; }
  }
  return false;
}

// ---- engineering --------------------------------------------------------------------------
export const engineFact = (m: Mind) => m.mem.has('machine', '', 'engine', 0);
function engineer(m: Mind, add: Offer, atmos: boolean) {
  if (!atmos) reactor(m, add); else chambers(m, add);
  const e = engineFact(m), eng = !atmos || !m.crew.some((c) => /StationEngineer|ChiefEng/.test(c.j));
  if (e && eng) {
    const age = (m.now - e.t) / 60, left = e.v - (e.s === 'running' ? (m.now - e.t) * 0.03 : 0); const cold = e.s !== 'running', low = !cold && left < 25;
    if (cold || low) add({ id: 'engine', name: cold ? 'Start the engine' : 'Refuel the engine', score: 88 - (taken(m, 'engine') ? 45 : 0), why: cold ? 'the station runs on batteries until it is lit' : `about ${Math.round(left)}% fuel left by now`, cites: [e, m.mem.of('claim').find((f) => f.what === 'engine')], run: (m) => part(m, 'Start the engine', engine(m)), cool: 30 });
    else if (age > 5) add({ id: 'power', name: 'Check the power', score: 42 + Math.min(20, age * 2) - (taken(m, 'rounds') ? 15 : 0), why: `nobody has read the gauges for ${Math.round(age)} minutes`, cites: [e, duty(m)], run: (m) => part(m, 'Read the engine', engine(m)), cool: 200 });
  }
  if (m.f.hp < 3) for (const f of m.mem.of('breach', 25).slice(0, 2)) if (sunk(m, f)) add({ id: `breach:${f.area}`, name: `Repair the breach in ${m.where(f.area)}`, score: 72 + m.trait('bravery') / 5 - crowded(m, 'breach', f.area) + (m.goal?.id === `breach:${f.area}` ? 12 : 0) - (m.f.hp >= 2 ? 25 : 0), why: 'air is getting out', cites: [f], run: (m) => part(m, 'Repair the breach', breach(m, f)), cool: 8 });
  if (!m.body.kind && !atmos && m.can('goggles') && !Object.values(m.f.worn).some((i) => PROTOS[i.p]?.flashproof)) add({ id: 'goggles', name: 'Find something for their eyes', score: m.f.alerts.includes('blur') ? 72 : 47, why: 'a welding arc is no friend to anybody', cites: [duty(m)], run: (m) => part(m, 'Find a welding mask', (function* (): Task { const i = yield* fetch(m, /^(ClothingHeadHatWelding|ClothingMaskWeldingGas)/, 'a welding mask'); if (!i) return false; const old = m.f.worn.head; if (/^ClothingHead/.test(i.p) && old) { m.body.act({ t: 'move', id: old.id, to: { k: 'floor', x: m.f.x, y: m.f.y } }); yield 4; } m.body.act({ t: 'use' }); yield 8; m.f = m.body.feel(); return Object.values(m.f.worn).some((q) => PROTOS[q.p]?.flashproof); })()), cool: 900 });
  for (const f of m.mem.of('broken', 30).slice(0, 1)) add({ id: `broken:${f.area}`, name: `Mend the damage in ${m.where(f.area)}`, score: 50, why: 'something is broken there', cites: [f], run: (m) => part(m, 'Mend the wall', mendAll(m, f)), cool: 20 });
  if (!atmos) { const d = agape(m)[0]; if (d) add({ id: 'panel', name: 'Close up a door panel', score: 46 - crowded(m, 'panel', m.placeOf(d.x, d.y)), why: 'somebody has left the wiring of a door hanging out', cites: [duty(m)], run: (m) => part(m, 'Close up the door', shutPanel(m, d)), cool: 40 }); }
  { const v = sealedOff(m)[0], a = v && m.placeOf(v.x, v.y); if (v) add({ id: 'vent', name: `Open the vent in ${m.where(a)}`, score: 48 + (m.mem.of('noair', 25).some((f) => f.area === a) ? 22 : 0) - crowded(m, 'vent', a), why: 'somebody has welded it shut', cites: [duty(m)], run: (m) => part(m, 'Cut the weld', unweld(m, v)), cool: 40 }); }
  { const k = cutPipe(m); if (k != null) add({ id: 'pipes', name: `Join the pipes in ${m.where(piped(m, k))}`, score: 40 - crowded(m, 'pipes', piped(m, k)), why: 'somebody has cut the air pipes', cites: [duty(m)], run: (m) => part(m, 'Lay the pipe again', rejoin(m)), cool: 60 }); }
  for (const f of m.mem.of('dark', 30).slice(0, 2)) if (sunk(m, f) && !/maint|^solar/.test(f.area)) add({ id: `dark:${f.area}`, name: `Restore power in ${m.where(f.area)}`, score: 62 - crowded(m, 'dark', f.area) * 1.2, why: 'the power is out there', cites: [f, e], run: (m) => part(m, 'Restore the power', repower(m, f)), cool: 70 });
  const empty = m.mem.of('noair', 25).filter((f) => m.plan.maint(f.area) || !m.plan.find(/^AirAlarm/).some((a) => m.placeOf(a.x, a.y) === f.area)).concat(m.mem.of('noair', 40)).filter((f) => !/^(crystal|solar|yard)$/.test(f.area)); // neither is meant to have air to breathe
  if (empty[0] && !m.mem.of('breach', 25).some((f) => m.damage(f.area).length || f.src !== 'saw')) { const f = empty[0]; add({ id: 'leakhunt', name: `Find the hole near ${m.where(f.area)}`, score: 68 + m.trait('bravery') / 6 - crowded(m, 'breach', f.area) - (m.f.hp >= 2 ? 30 : 0), why: 'the air is going somewhere', cites: [f], run: (m) => part(m, 'Find the hole', leakhunt(m, f.area)), cool: 20 }); }
  const lost = m.mem.of('noair', 30).filter((f) => f.area && !/^(crystal|solar|yard)$/.test(f.area) && !m.damage(f.area).length && m.mem.has('machine', '', `air:${f.area}`)?.s !== 'thin' && m.plan.find(/^AirAlarm/).some((a) => m.placeOf(a.x, a.y) === f.area)); if (m.f.hp < 3) for (const f of lost.slice(0, 3)) add({ id: `air:${f.area}`, name: `See to the air in ${m.where(f.area)}`, score: (atmos ? 76 : 58) - dist(m, f.x || m.f.x, f.y || m.f.y) / 12, why: 'somebody could not breathe there', cites: [f], run: (m) => part(m, 'Put the air right', airfix(m, f.area)), cool: 45 });
  if (atmos && m.can('airround')) { const r = m.mem.of('machine', 1).filter((f) => /^air:/.test(f.what)); add({ id: 'airround', name: 'Check the air alarms', score: 46 - (r[0] && m.now - r[0].t < 120 ? 12 : 0), why: 'the air is their job', cites: [duty(m)], run: (m) => part(m, 'Air alarm rounds', airround(m)), cool: 60 }); }
  if (!(has(m, /^SheetSteel/) && has(m, /^PartRodMetal/) && has(m, /^SheetGlass/)) && m.can('stock')) add({ id: 'stock', name: 'Pick up materials', score: 38, why: 'they carry nothing to mend with', cites: [duty(m)], run: (m) => part(m, 'Pick up materials', stock(m, [/^SheetSteel/, /^PartRodMetal/, /^SheetGlass/])), cool: 400 });
}
function* stock(m: Mind, list: RegExp[]): Task { let n = 0; for (const re of list) { if (has(m, re)) { n++; continue; } const i = yield* fetch(m, re, PROTOS[Object.keys(PROTOS).find((p) => re.test(p))!]?.name ?? 'supplies'); if (i) { n++; yield* stow(m); } } return n > 0; }
/** Fuel, flow and switch: the whole start-up, or as much of it as is still needed. */
export function* engine(m: Mind): Task {
  const e = engineFact(m); if (e?.s !== 'running') claim(m, 'engine', 'engine'); yield* stowAll(m); let id = yield* reach(m, /^AmeController/); if (!id) return false;
  yield* free(m); m.body.act({ t: 'tap', id }); yield 6; let p = m.body.panel(); if (p?.kind !== 'ame') return false; let fuel = p.fuel as number;
  if (fuel <= 9) {
    m.body.act({ t: 'close' }); if (fuel === 0) m.mem.note('machine', { what: 'engine', s: 'cold', src: 'saw', v: 0 }); const jar = yield* fetch(m, /^AmeJar/, 'a fuel jar'); if (!jar) { m.tell(['engine.low'], {}, { ch: m.dept }); return false; }
    id = yield* reach(m, /^AmeController/); if (!id) return false; m.body.act({ t: 'tap', id }); yield 12; yield* free(m); m.body.act({ t: 'tap', id }); yield 6; p = m.body.panel(); if (p?.kind !== 'ame') return false; fuel = p.fuel;
  }
  // Three cores carry the whole station at 3. Somebody unsure of themselves leaves it at 2, and the batteries slowly drain.
  const want = m.trait('competence') < 22 || m.nature.has('hasty') && m.dice(0.4) ? 2 : 3; let level = p.level as number; const low = m.mem.has('machine', '', 'smes', 20); const need = low && low.v < 60 ? 3 : want;
  if (level < need) { m.body.act({ t: 'set', id, do: 'level', v: need }); yield 8; } if (!p.on) { m.body.act({ t: 'set', id, do: 'on' }); yield 12; }
  p = m.body.panel(); level = p?.level ?? 0; const on = !!p?.on && (p?.fuel ?? 0) > 0; m.mem.note('machine', { what: 'engine', s: on ? 'running' : 'cold', src: 'saw', v: p?.fuel ?? 0 }); m.body.act({ t: 'close' }); if (!on) return false;
  if (e?.s !== 'running') { m.tell(['engine.on'], { n: String(Math.round((p?.power ?? 0) / 1000)) }, { ch: m.dept, quick: true }); m.pride += 8; }
  const s = yield* reach(m, /^SMES/); if (s) { m.body.act({ t: 'tap', id: s }); yield 8; const q = m.body.panel(); if (q?.kind === 'smes') { m.mem.note('machine', { what: 'smes', s: q.in && q.out ? 'on' : 'off', src: 'saw', v: q.pct }); if (!q.in) m.body.act({ t: 'set', id: s, do: 'in' }); if (!q.out) m.body.act({ t: 'set', id: s, do: 'out' }); } m.body.act({ t: 'close' }); }
  return true;
}
/** What to bring: what the holes they have seen call for, or steel when they have only heard of one. The rest can wait until it is needed. */
const needs = (m: Mind, area: string): RegExp[] => { const map = m.plan.map, out = new Set<RegExp>(); for (const k of m.damage(area)) { const t = m.mem.tiles.get(k); if (map.floor[k] && !t?.floor) { out.add(RODS); out.add(STEEL); } /* rods to bridge it, steel to cut the plating from */ else if (wallKindOf(map.walls[map.wall[k] - 1]) === 2) out.add(GLASS); else out.add(STEEL); } return out.size ? [...out] : [STEEL]; };
const STEEL = /^SheetSteel/, RODS = /^PartRodMetal/, GLASS = /^SheetGlass/;
function* breach(m: Mind, f: Fact): Task {
  claim(m, 'breach', f.area); yield* stock(m, needs(m, f.area)); const suited = yield* part(m, 'Suit up', suitUp(m)); if (!suited && m.trait('bravery') < 70 && !m.nature.has('hasty')) { m.tell(['order.scared'], {}, { ch: m.dept }); return false; }
  if (!m.f.alerts.includes('internals')) yield* breathe(m, true); if (m.air() < 1) return no(m, 'no air to breathe'); m.brave = true; m.way.mending = dressed(m) || !!m.body.kind; try { const ok = yield* mendAll(m, f); if (ok && !m.mended) return true; if (ok) { m.tell(['fixed.breach'], { where: m.where(f.area) }, { ch: m.radio('Common'), quick: true }); m.pride += 10; for (const q of m.mem.of('noair', 1)) if (q.area === f.area) m.mem.drop(q); yield* airfix(m, f.area); } if (m.area && m.area === f.area && !m.way.enters(m.area)) yield* letOut(m); return ok; } finally { m.brave = m.way.mending = false; }
}
function* mendAll(m: Mind, f: Fact): Task {
  if (f.area && m.area !== f.area && !m.way.enters(f.area) && !(yield* letIn(m, f.area, 'breach.door'))) return no(m, 'nobody opened the door');
  if (!(yield* goTo(m, f.area, true))) { if (!f.x || !(yield* go(m, f.x, f.y, 3, true))) return no(m, `could not get there (${m.why})`); } m.look(); if (f.x && !m.damage(f.area).length) { yield* go(m, f.x, f.y, 3); m.look(); }
  // A hall is longer than the eye reaches: walk the length of it before saying there is nothing wrong with it.
  if (!m.damage(f.area).length) { const W = m.plan.w, t = m.plan.tiles.get(f.area) ?? [], ends = [0, 0.25, 0.5, 0.75, 1].map((q) => t[Math.round(q * (t.length - 1))]).filter((k) => k != null); while (ends.length && !m.damage(f.area).length) { ends.sort((a, b) => dist(m, a % W, Math.floor(a / W)) - dist(m, b % W, Math.floor(b / W))); const k = ends.shift()!; if (dist(m, (k % W) + 0.5, Math.floor(k / W) + 0.5) < 6) continue; yield* go(m, (k % W) + 0.5, Math.floor(k / W) + 0.5, 3, true); m.look(); m.f = m.body.feel(); if (m.f.hp >= 2 || m.air() < 2) return no(m, 'had to turn back'); } }
  let mended = 0;
  for (let i = 0; i < 14; i++) { const list = m.damage(f.area).filter((k) => !m.missed.has(-1e6 - k)).sort((a, b) => dist(m, a % m.plan.w, Math.floor(a / m.plan.w)) - dist(m, b % m.plan.w, Math.floor(b / m.plan.w))); if (!list.length) break; if (yield* mendTile(m, list[0])) mended++; else m.missed.set(-1e6 - list[0], m.now); }
  const left = m.damage(f.area).length; if (!left) { m.mem.drop(f); m.mended = mended; return true; } return false;
}
/** Vents and scrubbers they have seen welded over: no air goes in or out of the room that way. */
const sealedOff = (m: Mind) => m.mem.all(/^GasVent/).filter((t) => t.s & T.welded && !m.missed.has(t.id)).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y));
function* unweld(m: Mind, v: { id: number; x: number; y: number }): Task {
  const area = m.placeOf(v.x, v.y); claim(m, 'vent', area); m.missed.set(v.id, m.now); const it = yield* fetch(m, /^Welder/, 'a welder', { ok: (i) => i.v > 0 }); if (!it) return no(m, 'no welder'); if (!(yield* go(m, v.x, v.y, 1.3)) || !(yield* hold(m, it.id))) return false;
  if (!m.f.hands[m.f.active]?.on) { m.body.act({ t: 'use' }); yield 6; m.f = m.body.feel(); } const ok = active(m)?.on && m.body.act({ t: 'tap', id: v.id }); if (ok) { yield* busy(m); yield 4; } m.f = m.body.feel(); if (active(m)?.on) { m.body.act({ t: 'use' }); yield 4; } yield* stow(m); m.look();
  if (!ok || (m.mem.things.get(v.id)?.s ?? 0) & T.welded) return false; m.done.push({ act: 'mend', t: m.now }); m.pride = Math.min(100, m.pride + 4); m.tell(['fixed.vent'], { where: m.where(area) }, { ch: m.dept }); return true;
}
/** Doors they have seen with the wiring panel hanging open. */
const agape = (m: Mind) => m.mem.all(/^Airlock/).filter((t) => t.s & T.panel && !m.missed.has(t.id)).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y));
/** Joins whatever wires were cut, and screws the cover back on. */
function* shutPanel(m: Mind, d: { id: number; x: number; y: number }): Task {
  claim(m, 'panel', m.placeOf(d.x, d.y)); m.missed.set(d.id, m.now); const cut = yield* fetch(m, /^Wirecutter/, 'wirecutters'); const screw = yield* fetch(m, /^Screwdriver/, 'a screwdriver'); if (!screw || !(yield* go(m, d.x, d.y, 1.4))) return false; m.look(); if (!((m.mem.things.get(d.id)?.s ?? 0) & T.panel)) return true;
  if (cut && (yield* hold(m, cut.id))) { m.body.act({ t: 'tap', id: d.id }); yield 8; const p = m.body.panel(); if (p?.kind === 'wires') for (let i = 0; i < p.wires.length; i++) if (p.wires[i][2]) { yield* beat(m); m.body.act({ t: 'set', id: d.id, do: `mend:${i}` }); yield 8; } m.body.act({ t: 'close' }); }
  if (!(yield* hold(m, screw.id))) return false; m.body.act({ t: 'tap', id: d.id }); yield* busy(m, 60); m.look(); if ((m.mem.things.get(d.id)?.s ?? 0) & T.panel) return false; m.done.push({ act: 'mend', t: m.now }); return true;
}
/** A length of the station's own piping that they have seen is gone. */
const piped = (m: Mind, k: number) => m.placeOf((k % m.plan.w) + 0.5, Math.floor(k / m.plan.w) + 0.5);
const cutPipe = (m: Mind): number | undefined => { const W = m.plan.w, fit = new Set(m.mem.all(FITTING).map((t) => Math.floor(t.y) * W + Math.floor(t.x))); let best: number | undefined, d = 1e9; for (const t of m.mem.tiles.values()) if (m.plan.map.under[t.k] & 24 & ~t.under && t.floor && !t.wall && !fit.has(t.k) && !m.missed.has(-2e6 - t.k)) { const q = dist(m, (t.k % W) + 0.5, Math.floor(t.k / W) + 0.5); if (q < d) { d = q; best = t.k; } } return best; };
function* rejoin(m: Mind): Task {
  let n = 0, area = ''; const W = m.plan.w; for (let i = 0; i < 12; i++) {
    const k = cutPipe(m); if (k == null) break; area = piped(m, k); claim(m, 'pipes', area); const x = (k % W) + 0.5, y = Math.floor(k / W) + 0.5, gun = has(m, /^RPD$/) || m.mem.all(/^RPD$/).some((t) => dist(m, t.x, t.y) < 30), s = (gun ? yield* fetch(m, /^RPD$/, 'a pipe dispenser') : null) ?? (yield* fetch(m, STEEL, 'steel')); if (!s || !(yield* go(m, x, y, 1.3)) || !(yield* hold(m, s.id))) { m.missed.set(-2e6 - k, m.now); continue; }
    const was = m.mem.tiles.get(k)!.under; for (const [bit, id] of [[8, 'pipe-air'], [16, 'pipe-waste']] as [number, string][]) if (m.plan.map.under[k] & bit & ~was) { if (/^RPD$/.test(s.p)) { m.body.act({ t: 'use' }); yield 8; const p = m.body.panel(); if (p?.kind !== 'rpd') break; if (p.what !== bit) m.body.act({ t: 'set', id: s.id, do: 'pipe', v: bit }); yield 6; m.body.act({ t: 'close' }); m.body.act({ t: 'tile', x, y }); yield 10; } else { m.body.act({ t: 'build', id, x, y }); yield 28; } } m.look(); if (m.mem.tiles.get(k)?.under === was) m.missed.set(-2e6 - k, m.now); else n++;
  }
  if (n) m.tell(['fixed.pipes'], { where: m.where(area) }, { ch: m.dept }); return n > 0;
}
/** Why is a room dark? The breaker, the feed behind it, or a cut cable. */
function* repower(m: Mind, f: Fact): Task {
  claim(m, 'dark', f.area); const [cx, cy] = m.plan.middle(f.area), apcs = m.plan.find(/^APC/).filter((a) => m.placeOf(a.x, a.y) === f.area); const box = apcs[0] ?? m.plan.find(/^APC/).sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0]; if (!box) return false;
  yield* free(m); const id = yield* reach(m, /^APC/, box); if (!id) return false; m.body.act({ t: 'tap', id }); yield 10; const p = m.body.panel(); if (p?.kind !== 'apc') return false; if (!p.on) { m.body.act({ t: 'set', id, do: 'breaker' }); yield 30; } m.body.act({ t: 'close' });
  const W = m.plan.w, cut = [...m.mem.tiles.values()].filter((t) => (m.plan.map.under[t.k] & 7 & ~t.under) && Math.hypot((t.k % W) - box.x, Math.floor(t.k / W) - box.y) < 26);
  for (const t of cut) for (const [bit, re] of [[1, /^CableHV/], [2, /^CableMV/], [4, /^CableApc/]] as [number, RegExp][]) if (m.plan.map.under[t.k] & bit & ~t.under) { const c = yield* fetch(m, re, 'cable'); if (c && (yield* go(m, (t.k % W) + 0.5, Math.floor(t.k / W) + 0.5, 1.3))) { m.body.act({ t: 'tile', x: (t.k % W) + 0.5, y: Math.floor(t.k / W) + 0.5 }); yield 6; } }
  if (p.main === 0 && !cut.length) { const e = engineFact(m); if (e) { e.t = Math.min(e.t, m.now - 400); if (p.pct < 10) e.s = 'doubtful'; } } // the trouble is further up
  yield 40; m.look(); if (f.src !== 'saw' || m.area !== f.area) { if (p.on !== false && m.dice(0.5) && m.way.enters(f.area) && !thin(m, f.area)) { yield* goTo(m, f.area); m.look(); } if ((p.main as number) > 0 || (p.pct as number) > 4) { const q = m.mem.of('dark', 1).find((q) => q.area === f.area); if (q && q.src !== 'saw') m.mem.drop(q); } }
  const still = m.mem.of('dark', 1).find((q) => q.area === f.area); if (!still || p.on === false) { if (still) m.mem.drop(still); m.tell(['fixed.dark'], { where: m.where(f.area) }, { ch: m.radio('Common') }); return true; } return false;
}
function* readAlarm(m: Mind, a: { x: number; y: number }): Task { yield* free(m); const id = yield* reach(m, /^AirAlarm/, a); if (!id) return false; m.body.act({ t: 'tap', id }); yield 10; const p = m.body.panel(); if (p?.kind !== 'alarm') return false; const area = m.placeOf(a.x, a.y);
  const kpa = p.kpa as number, foul = (p.mix as [string, number][]).some(([g, v]) => /Plasma|Carbon|Nitrous|Ammonia|Tritium/.test(g) && v > 1), hot = p.c > 45, want = foul || kpa > 125 || hot ? 2 : kpa < 88 ? 1 : 0; m.mem.note('machine', { what: `air:${area}`, s: want === 2 ? 'foul' : want ? 'thin' : 'fine', src: 'saw', v: Math.round(kpa) });
  const holed = m.damage(area).length > 0; if (p.mode !== want && !(want === 1 && holed)) { m.body.act({ t: 'set', id, do: 'mode', v: want }); yield 10; } m.body.act({ t: 'close' }); return true; }
/** Nobody has said where the hole is, only that the air has gone. Suit up, go in and look for it, following the empty rooms. */
function* leakhunt(m: Mind, first: string): Task {
  claim(m, 'breach', first); m.dress(); m.brave = true; try { yield* stock(m, [/^SheetSteel/, /^PartRodMetal/, /^SheetGlass/]); if (!(yield* part(m, 'Suit up', suitUp(m))) && m.trait('bravery') < 75) return false; } finally { m.brave = false; } if (!m.f.alerts.includes('internals')) yield* breathe(m, true); if (m.air() < 1) return no(m, 'no air to breathe'); m.brave = true;
  try {
    const done = new Set<string>(), empty = new Set(m.mem.of('noair', 20).map((q) => q.area)), todo = [first]; for (let i = 0; i < 11; i++) {
      const mid = (a: string) => { const [x, y] = m.plan.middle(a); return dist(m, x, y); }, next = todo.shift() ?? [...new Set([...empty].flatMap((a) => [a, ...m.plan.next(a)]))].filter((a) => !done.has(a) && !/^(space|engine|crystal|solar|yard)/.test(a)).sort((p, q) => (m.plan.maint(q) ? 25 : 0) + (empty.has(q) ? 12 : 0) - mid(q) - (m.plan.maint(p) ? 25 : 0) - (empty.has(p) ? 12 : 0) + mid(p))[0]; if (!next) break; done.add(next);
      const tiles = m.plan.tiles.get(next) ?? [], ends = [tiles[0], tiles[tiles.length >> 1], tiles[tiles.length - 1]].filter((k) => k != null).sort((a, b) => dist(m, a % m.plan.w, Math.floor(a / m.plan.w)) - dist(m, b % m.plan.w, Math.floor(b / m.plan.w)));
      for (const k of ends) { if (!(yield* go(m, (k % m.plan.w) + 0.5, Math.floor(k / m.plan.w) + 0.5, 2.5, true))) continue; m.look(); m.f = m.body.feel(); const f = m.mem.of('breach', 20).find((q) => m.damage(q.area).length); if (f) return yield* breach(m, f); if (m.f.hp >= 3) return false; if (m.air() < 2) return no(m, 'the tank is low'); if (m.f.alerts.some((a) => /lowpress/.test(a))) empty.add(m.area); else if (m.area === next) { const q = m.mem.of('noair', 1).find((q) => q.area === next); if (q) m.mem.drop(q); break; } }
    } return no(m, 'found no hole');
  } finally { m.brave = false; }
}
const no = (m: Mind, why: string) => { m.fell ||= why; return false; };
function* airfix(m: Mind, area: string): Task { const a = m.plan.find(/^AirAlarm/).filter((f) => m.placeOf(f.x, f.y) === area || f.area === area)[0]; if (!a) return no(m, 'there is no alarm'); let ok = false; const harsh = !m.brave && m.mem.of('noair', 5).some((q) => q.s !== 'thin');
  if (harsh) { if (!(yield* suitUp(m)) && m.trait('bravery') < 60) return no(m, 'no suit'); m.dress(); if (!m.f.alerts.includes('internals')) yield* breathe(m, true); if (m.air() < 2) return no(m, 'no air to breathe'); m.brave = true; }
  try { ok = yield* readAlarm(m, a); } finally { if (harsh) m.brave = false; } if (!ok) no(m, 'could not get to the alarm'); const f = m.mem.of('noair', 1).find((q) => q.area === area); if (ok && f && m.mem.has('machine', '', `air:${area}`)?.s === 'fine') m.mem.drop(f); if (ok) m.rest(`air:${area}`, 40); return ok; }
function* airround(m: Mind): Task { const l = m.plan.find(/^AirAlarm/).filter((f) => !/maint|vault|ai$|cell|crystal$/.test(m.placeOf(f.x, f.y))), seen = (f: { x: number; y: number }) => m.mem.has('machine', '', `air:${m.placeOf(f.x, f.y)}`, 0)?.t ?? -1e9; let n = 0; for (let i = 0; i < 3; i++) { const a = l.sort((p, q) => seen(p) - seen(q) + (dist(m, p.x, p.y) - dist(m, q.x, q.y)) * 6 + m.r.range(-60, 60))[0]; if (a && (yield* readAlarm(m, a))) n++; yield 20; } return n > 0; }

// ---- medical --------------------------------------------------------------------------------
const MEDS: [RegExp, string][] = [[/^Brutepack$/, 'bruise packs'], [/^Ointment$/, 'ointment'], [/^Gauze$/, 'gauze'], [/HealthAnalyzer/, 'an analyzer'], [/^Bloodpack$/, 'a blood pack'], [/Medipen$/, 'a medipen']];
function medic(m: Mind, add: Offer) {
  pillGoal(m, add); ward(m, add); undertake(m, add, 57);
  if (m.can('monitor') && (m.area === 'medbay' || has(m, /^HandheldCrewMonitor/)) && !m.mem.of('hurt', 15).length) add({ id: 'monitor', name: 'Check the crew monitor', score: 58, why: 'somebody may be lying somewhere', cites: [duty(m)], run: (m) => part(m, 'Read it', monitor(m)), cool: 150 });
  const short = MEDS.filter(([re]) => !has(m, re)); if (short.length > 1 && m.can('meds')) add({ id: 'meds', name: 'Stock up on medicine', score: 60, why: `no ${short[0][1]} on them`, cites: [duty(m)], run: (m) => part(m, 'Stock up', medstock(m)), cool: 240 });
  for (const f of [...m.mem.of('hurt', 15), ...m.mem.of('dead', 40)].slice(0, 5)) {
    if (f.who === m.body.name || !f.who || oven(m, f.area) || prowled(m, f.area) || (f.k === 'dead' && (f.s === 'rotten' || !m.can(`treat:${f.who}`) || m.now - f.first > 900))) continue; const o = m.mem.of_(f.who), near = Math.hypot(f.x - m.f.x, f.y - m.f.y) < 12 || !f.x;
    add({ id: `treat:${f.who}`, name: `Treat ${f.who}`, score: (f.s === 'out' ? 92 : f.k === 'dead' ? 74 : 70) + (near ? 6 : 0) + (o.like - 50) / 8 - (taken(m, 'hurt') && m.mem.has('claim', '', 'hurt')?.s === f.who ? 18 : 0), why: f.k === 'dead' ? 'dead, but perhaps not for long' : `hurt, ${f.src === 'saw' ? 'saw it' : `heard from ${f.by || 'the radio'}`}`, cites: [f], run: (m) => part(m, `Treat ${f.who}`, treat(m, f)), cool: 12 });
  }
  if (!/^med/.test(m.area)) add({ id: 'medpost', name: 'Go back to medbay', score: 30, why: 'patients come to medbay', cites: [duty(m)], run: (m) => goTo(m, 'medbay'), cool: 40 });
}
function* medstock(m: Mind): Task { let n = 0; for (const [re, name] of MEDS) if (!has(m, re)) { const i = yield* fetch(m, re, name); if (i) { n++; yield* stow(m); } } return n > 0; }
/** Look, then dress the worst wound, then look again. */
/** Fifteen units of dylovene, by needle, for somebody who cannot swallow. */
function* jab(m: Mind, who: string, id: number): Task {
  const full = (i: { v: number }) => i.v > 0; if (!has(m, /^Syringe$/, full)) { const jar = yield* fetch(m, /^ChemistryBottleDylovene$/, 'an antidote', { ok: full }); if (!jar) return false; yield* stow(m); const pin = yield* fetch(m, /^Syringe$/, 'a syringe', { ok: (i) => !i.v }); if (!pin) return false; const two = yield* hold(m, jar.id); if (!two) return false; yield* hold(m, pin.id); m.body.act({ t: 'tap', id: jar.id }); yield 8; }
  const pin = yield* hold(m, /^Syringe$/, full); if (!pin || !(yield* find(m, who, 1.25))) return false; const ok = m.body.act({ t: 'tap', id }); yield* busy(m); yield 4; return ok;
}
export function* treat(m: Mind, f: Fact): Task {
  const who = f.who; if (f.src !== 'saw') claim(m, 'hurt', f.area, { who }); const cl = m.mem.of('claim', 1).find((q) => q.who === m.body.name && q.what === 'hurt'); if (cl) cl.s = who; const foul = thin(m, f.area), got = yield* reachPatient(m, who, f.s === 'out' || f.k === 'dead', foul); if (!got) {
    // Shut out: say so, and somebody whose card works can bring them.
    if (f.area && f.area !== m.area && !m.way.enters(f.area) && !m.mem.has('asked', who, 'way in')) { m.mem.note('asked', { who, what: 'way in', src: 'felt' }); m.tell(['shut'], { who, where: m.where(f.area) }, { ch: m.radio('Common'), quick: true }); }
    return false;
  } let p = seeing(m, who); if (!p) { m.mem.drop(f); return false; } const id = p.id; if (!p.out && !p.dead) m.tell(['treat'], {}, { to: who });
  if (m.f.alerts.some((a) => /lowpress|breath/.test(a))) { yield* outOf(m, id); p = seeing(m, who); if (!p) return false; }
  let did = 0, dmg: Record<string, number> = {}, bleed = 0, blood = 100, dead = p.dead, scanned = false, loose = false, chill = false, antidote = 0, jabs = 0, jabbed = 0, learned = false; const most = dead || p.out ? 44 : 10; /* whoever they wake is still theirs to finish */
  for (let i = 0; i < most; i++) {
    if (!(yield* find(m, who, 1.25))) break; const an = yield* hold(m, /HealthAnalyzer/);
    if (an) { m.body.act({ t: 'tap', id }); yield* busy(m); yield 4; const s = m.body.panel(); if (s?.kind === 'scan') { chart(m, who, s); loose = (s.sore as string[]).some((k) => /^Broken/.test(k) && !/skull|bound/.test(k)); scanned = true; dmg = Object.fromEntries(s.dmg); bleed = s.bleed; blood = s.blood; chill = s.temp < 0; dead = s.state === 2; if (s.state === 2 && !learned && m.trait('competence') <= 30) dmg = {}; /* straight for the paddles, until those have failed them once */ } m.body.act({ t: 'close' }); }
    if (!scanned) { const text = m.body.examine(id); dmg = {}; if (/bruis|broken/.test(text)) dmg.Blunt = 30; if (/cuts|wounds/.test(text)) dmg.Slash = 30; if (/burn/.test(text)) dmg.Heat = 30; bleed = /bleeding/.test(text) ? 2 : 0; blood = /pale/.test(text) ? 60 : 100; dead = /are dead/.test(text); }
    const brute = (dmg.Blunt ?? 0) + (dmg.Slash ?? 0) + (dmg.Piercing ?? 0), burn = (dmg.Heat ?? 0) + (dmg.Shock ?? 0) + (dmg.Cold ?? 0) + (dmg.Caustic ?? 0), total = Object.values(dmg).reduce((a, b) => a + b, 0);
    let want: RegExp | null = bleed > 0.6 ? /^Gauze$/ : burn > brute && burn >= 3 ? /^Ointment$/ : brute >= 3 ? /^Brutepack$/ : blood < 85 ? /^Bloodpack$/ : loose && !dead ? /^Gauze$/ : null;
    // An unsure pair of hands sometimes reaches for the wrong box.
    if (want && m.trait('competence') < 25 && m.dice(0.2)) want = m.r.pick([/^Ointment$/, /^Brutepack$/, /^Gauze$/]);
    // Poisoned: the shock only restarts a heart that the poison stops again, so the antidote comes first and goes in the moment they can take it.
    if ((dmg.Poison ?? 0) > 25 && !antidote && m.trait('competence') > 20) { antidote = 1; const pen = yield* fetch(m, /^AntiPoisonMedipen$/, 'an antidote'); if (pen) yield* stow(m); if (!(yield* find(m, who, 1.25))) break; }
    if (p?.out && !dead && (dmg.Poison ?? 0) > 25 && antidote < 2) { const pen = yield* hold(m, /^AntiPoisonMedipen$/, (q) => q.v > 0); if (pen && (yield* find(m, who, 1.25))) { antidote = 2; m.body.act({ t: 'tap', id }); yield* busy(m); yield* stow(m); did++; continue; } }
    // One pen is not enough for a bad case: after it, or without one, a needle and the bottle from the medicine locker, with time between for it to work.
    if (!dead && (dmg.Poison ?? 0) > 25 && m.trait('competence') > 20 && jabs < 4 && i < most - 1) { if (jabbed && m.now - jabbed < 24) { yield* pause(m, 6); m.look(); p = seeing(m, who); continue; } jabs++; if (yield* jab(m, who, id)) { jabbed = m.now; did++; continue; } jabs = 9; if (!(yield* find(m, who, 1.25))) break; }
    // Mended first: somebody woken a scratch short of dead only dies again.
    if (dead && (total - Math.min(40, dmg.Asphyxiation ?? 0) < 112 || !want || (i > 26 && total < 185))) { const d = yield* fetch(m, /^Defibrillator$/, 'a defibrillator'); if (!d || !(yield* find(m, who, 1.25))) return false; m.body.act({ t: 'tap', id }); yield* busy(m); yield 6; m.look(); p = seeing(m, who); if (p?.dead) { if (!learned) { learned = true; continue; } m.mem.note('case', { who, what: 'lost', x: m.f.x, y: m.f.y, area: m.area, src: 'saw' }); m.rest(`treat:${who}`, 90); return false; } dead = false; did++; m.mem.note('hurt', { who, x: p?.x ?? m.f.x, y: p?.y ?? m.f.y, area: m.area, src: 'saw', v: id, s: 'out' }); continue; }
    // Out cold and not breathing: the pen from a survival box buys them half a minute.
    if (p?.out && !dead && (dmg.Asphyxiation ?? 0) > 22 && !m.missed.has(-id) && !/needle mark/.test(m.body.examine(id))) { const pen = yield* hold(m, /Medipen$/, (q) => q.v > 0); if (pen && (yield* find(m, who, 1.25))) { m.body.act({ t: 'tap', id }); yield* busy(m); m.missed.set(-id, m.now - 140); yield* stow(m); continue; } }
    // Awake and able to swallow: a pill works on while they dress the rest.
    if (!dead && !p?.out && total >= 14) { const w = yield* pillFor(m, who, dmg, id); if (w) did++; }
    if (!want) break; const it = yield* fetch(m, want, 'the right dressing'); if (!it || !(yield* find(m, who, 1.25))) { if (did) break; return false; } yield* hold(m, it.id); m.body.act({ t: 'tap', id }); yield* busy(m, 1200); did++; yield 3;
  }
  yield* stowAll(m); for (const k of ['hurt', 'dead']) { const h = m.mem.has(k, who, '', 0); if (h && !dead && !chill) m.mem.drop(h); } if (chill && !dead) m.rest(`treat:${who}`, 40); /* frozen through: it goes on hurting them until they thaw, so look in again */ if (did) { m.done.push({ act: 'treat', t: m.now }); m.pride = Math.min(100, m.pride + 6); m.mem.feel(who, { like: 3 }); m.tell(['treated'], {}, { to: who }); } return did > 0 || !dead;
}

// ---- kitchen, bar and garden --------------------------------------------------------------
const FOOD = /^Food(Bread(?!.*Bun)|MeatCooked|MeatCutletCooked|Snack|Donut|Banana$|Carrot|Tomato|Apple|Orange|Pie|Cake)/, OUT = /^(bar|kitchen|hall)/;
const larder = (m: Mind, area = OUT) => lying(m, FOOD, (t) => t.v > 0 && area.test(m.placeOf(t.x, t.y))).length;
function chef(m: Mind, add: Offer) {
  const n = larder(m, /^bar/), hungry = m.mem.of('want', 30).find((f) => f.what === 'food'), loaf = lying(m, /^FoodBreadPlain$|^FoodMeatCooked$/, (t) => /^kitchen/.test(m.placeOf(t.x, t.y)))[0];
  if (n < 10 && !loaf) add({ id: 'cook', name: 'Cook a meal', score: 58 - n * 2 + (hungry ? 14 : 0), why: n ? `only ${n} portions left in the bar` : 'there is nothing to eat', cites: [duty(m), hungry], run: (m) => part(m, 'Cook', m.dice(0.7) ? bread(m) : steak(m)), cool: 20 });
  else if (!loaf && m.now > 120) { const r = idea(m); if (r) add({ id: 'dish', name: `Try making ${dishName(r)}`, score: 33 + m.trait('diligence') / 12, why: `there is bread enough, and nobody has had ${dishName(r)} yet`, cites: [duty(m)], run: (m) => part(m, 'Cook something different', dish(m, r)), cool: 100 }); }
  if (loaf) add({ id: 'serve', name: 'Take food out to the bar', score: 66, why: 'food is no use in a kitchen', cites: [duty(m)], run: (m) => part(m, 'Serve food', serveFood(m)), cool: 5 });
}
function* steak(m: Mind): Task { for (let i = 0; i < 2; i++) { const k = yield* fetch(m, /^FoodMeat$/, 'meat'); if (!k) break; yield* stow(m, false); } return yield* bake(m, /^FoodMeat$/, 2); }
function* serveFood(m: Mind): Task {
  const knife = yield* fetch(m, /^(KitchenKnife|ButchCleaver)$/, 'a knife'); if (knife) yield* stow(m, false); let n = 0;
  for (let i = 0; i < 3; i++) { const t = lying(m, /^FoodBreadPlain$|^FoodMeatCooked$/, (q) => /^kitchen/.test(m.placeOf(q.x, q.y)))[0]; if (!t) break; const it = yield* pick(m, t); if (!it) break; yield* place(m, ['bar']); yield 4; m.look(); const on = m.mem.things.get(it.id); n++; if (on && PROTOS[on.p]?.slice && /Bread/.test(on.p)) { if (yield* hold(m, /^(KitchenKnife|ButchCleaver)$/)) { m.body.act({ t: 'verb', id: on.id, v: 'slice' }); yield* busy(m); m.look(); yield* stow(m, false); } } }
  if (n && m.can('announce')) { m.rest('announce', 240); m.tell(['food.up'], {}, { ch: m.radio('Common') }); } return n > 0;
}
const POUR = ['Beer', 'Cola', 'Water', 'Whiskey', 'Coffee', 'Ale', 'Wine', 'SpaceUp', 'IcedTea', 'Tea', 'Gin', 'Rum', 'DrGibb', 'RootBeer', 'JuiceOrange', 'LemonLime', 'GreenTea', 'SpaceMountainWind', 'Milk', 'Mead', 'Vodka'];
function bartender(m: Mind, add: Offer) {
  const n = lying(m, /^Drink(Glass|Mug)/, (t) => t.v > 0 && /^bar/.test(m.placeOf(t.x, t.y))).length; if (n < 7) add({ id: 'pour', name: 'Pour some drinks', score: 56 - n * 3, why: n ? `${n} full glasses on the bar` : 'the bar is dry', cites: [duty(m)], run: (m) => part(m, 'Pour drinks', pour(m)), cool: 25 });
  const old = lying(m, /^Drink(Glass|Mug)/, (t) => t.v === 0 && /^(bar|hall)/.test(m.placeOf(t.x, t.y)))[0]; if (old && n < 9) add({ id: 'glasses', name: 'Collect glasses', score: 34, why: 'empties everywhere', cites: [duty(m)], run: (m) => part(m, 'Collect glasses', (function* () { const i = yield* pick(m, old); return i ? yield* fill(m) : false; })()), cool: 20 });
}
function* fill(m: Mind, want?: RegExp): Task { for (const re of m.dice(0.5) ? [/^BoozeDispenser/, /^SodaDispenser/] : [/^SodaDispenser/, /^BoozeDispenser/]) { const id = yield* reach(m, re); if (!id) continue; yield* hold(m, /^Drink(Glass|Mug)/); m.body.act({ t: 'tap', id }); yield 6; const p = m.body.panel(); if (p?.kind !== 'taps' || !p.power) continue; const l = (p.taps as [string, string, string, number][]).filter(([k, , , v]) => v >= 30 && (want ? want.test(k) : POUR.includes(k))); if (!l.length) continue; const [k] = m.r.pick(l); for (let i = 0; i < 3; i++) { m.body.act({ t: 'set', id, do: k }); yield 9; } m.body.act({ t: 'close' }); yield* place(m, ['bar']); m.done.push({ act: 'pour', t: m.now }); return true; } return false; }
function* pour(m: Mind): Task { let n = 0; for (let i = 0; i < 3; i++) { const g = yield* fetch(m, /^Drink(Glass|Mug)/, 'a glass', { ok: (t) => t.v === 0 || t.v === undefined }); if (!g) break; if (yield* fill(m)) n++; } if (n && m.can('announce')) { m.rest('announce', 420); m.tell(['drink.up'], {}, { ch: m.radio('Service', 'Common') }); } return n > 0; }
export function* pourFor(m: Mind, re: RegExp): Task { const g = yield* fetch(m, /^Drink(Glass|Mug)/, 'a glass', { ok: (t) => t.v === 0 }); if (!g) return false; for (const d of [/^BoozeDispenser/, /^SodaDispenser/]) { const id = yield* reach(m, d); if (!id) continue; yield* hold(m, g.id); m.body.act({ t: 'tap', id }); yield 6; const p = m.body.panel(), hit = (p?.taps as [string, string, string, number][] | undefined)?.find(([k, , , v]) => re.test(k) && v >= 10); if (!hit) continue; for (let i = 0; i < 3; i++) { m.body.act({ t: 'set', id, do: hit[0] }); yield 8; } m.body.act({ t: 'close' }); return true; } return false; }
const CROPS = /^(Tomato|Carrot|Banana|Apple|Orange|Wheat|Berry|Corn)Seeds$/;
function botanist(m: Mind, add: Offer) {
  const trays = m.mem.all(/^HydroponicsTray$/), ripe = trays.filter((t) => t.s & T.ripe), bare = trays.filter((t) => !(t.s & (T.ripe | T.growing | T.withered))), dead = trays.filter((t) => t.s & T.withered), known = trays.length > 3;
  if (ripe.length + dead.length) add({ id: 'harvest', name: 'Harvest', score: 60 + ripe.length, why: `${ripe.length} trays are ready`, cites: [duty(m)], run: (m) => part(m, 'Harvest', harvest(m)), cool: 5 });
  if (!known || bare.length) add({ id: 'plant', name: 'Plant the trays', score: 52, why: known ? `${bare.length} trays are empty` : 'the trays need seeing to', cites: [duty(m)], run: (m) => part(m, 'Plant', plant(m)), cool: 30 });
  garden(m, add);
  add({ id: 'water', name: 'Water the plants', score: 38 + (trays.some((t) => t.s & T.poorly) ? 16 : 0), why: 'they dry out', cites: [duty(m)], run: (m) => part(m, 'Water the plants', water(m)), cool: 150 });
}
const trays = (m: Mind, s: (t: { s: number }) => boolean) => m.mem.all(/^HydroponicsTray$/).filter((t) => s(t) && !m.missed.has(t.id)).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y));
function* plant(m: Mind): Task {
  if (!(yield* goTo(m, 'hydro'))) return false; m.look(); let n = 0; for (let i = 0; i < 6; i++) { const seed = yield* fetch(m, CROPS, 'seeds'); if (!seed) break; const t = trays(m, (q) => !(q.s & (T.ripe | T.growing | T.withered)))[0]; if (!t) { yield* stow(m); break; } if (!(yield* go(m, t.x, t.y, 1.3)) || !(yield* hold(m, seed.id))) { m.missed.set(t.id, m.now); continue; } yield* beat(m); if (m.body.act({ t: 'tap', id: t.id })) n++; else m.missed.set(t.id, m.now); yield 5; m.look(); } return n > 0;
}
function* harvest(m: Mind): Task {
  let n = 0; for (let i = 0; i < 8; i++) { const t = trays(m, (q) => !!(q.s & (T.ripe | T.withered)))[0]; if (!t || !(yield* go(m, t.x, t.y, 1.3))) break; yield* free(m); yield* beat(m); m.body.act({ t: 'tap', id: t.id }); yield 5; m.look(); m.missed.set(t.id, m.now - 170); n++; }
  if (!n) return false; let got = 0; for (let i = 0; i < 9; i++) { const c = lying(m, /^Food(?!.*(Trash|Seed))/, (q) => /^hydro/.test(m.placeOf(q.x, q.y)))[0]; if (!c) break; const it = yield* pick(m, c); if (!it) continue; if (!(yield* stow(m, false))) { got++; break; } got++; }
  m.done.push({ act: 'harvest', t: m.now }); let sour = 0; for (let i = 0; i < 16 && sour < 3; i++) { const it = yield* hold(m, /^Food(?!.*(Trash|Seed))/); if (!it) break; if (!(yield* place(m, ['bar']))) { sour++; if (sour > 1) m.body.act({ t: 'drop' }); } yield 5; } if (got && m.can('announce')) { m.rest('announce', 400); m.tell(['crop.up'], {}, { ch: m.radio('Service') }); } return true;
}
function* water(m: Mind): Task { const b = yield* fetch(m, /^(Bucket|LargeBeaker|Pitcher)$/, 'a bucket'); if (!b) return false; let n = 0; const sink = yield* reach(m, /^Sink/, { x: 53, y: 39 }); if (!sink) return false; yield* hold(m, b.id); m.body.act({ t: 'tap', id: sink }); yield 6; const done = new Set<number>(); for (let i = 0; i < 9; i++) { const t = trays(m, (q) => !!(q.s & T.growing)).find((q) => !done.has(q.id)); if (!t || !(yield* go(m, t.x, t.y, 1.3))) break; done.add(t.id); yield* beat(m); if (m.body.act({ t: 'tap', id: t.id })) n++; } yield* place(m, ['hydro']); m.done.push({ act: 'water', t: m.now }); return n > 0 || done.size > 0; }

// ---- cleaning ---------------------------------------------------------------------------------
const LITTER = /Trash$|^Eggshells|^TrashBanana|^FoodPacket.*Trash|^FoodPlateTrash|^DrinkGlass$|^LightTube$|^LightBulb$/;
function janitor(m: Mind, add: Offer) {
  const mess = m.mem.of('mess', 12).filter((f) => (m.mem.things.has(f.v) && !m.missed.has(f.v)) || f.src !== 'saw'), lamps = m.mem.all(/light/i).filter((t) => t.s & T.broken && !PROTOS[t.p]?.item && !m.missed.has(t.id)), rubbish = lying(m, LITTER, (t) => t.v === 0);
  if (mess.length) add({ id: 'mop', name: 'Mop up', score: 56 + (mess[0].s === 'slippery' ? 8 : 0), why: `a spill in ${m.where(mess[0].area)}`, cites: [mess[0]], run: (m) => part(m, 'Mop up', mop(m)), cool: 6 });
  if (rubbish.length) add({ id: 'rubbish', name: 'Collect rubbish', score: 44 + Math.min(10, rubbish.length), why: `${rubbish.length} bits of litter`, cites: [duty(m)], run: (m) => part(m, 'Collect rubbish', rubbishRun(m)), cool: 12 });
  if (lamps.length) add({ id: 'lamps', name: 'Change dead lights', score: 47, why: `${lamps.length} dead lights`, cites: [duty(m)], run: (m) => part(m, 'Change lights', lampRun(m)), cool: 15 });
  add({ id: 'sweep', name: 'Walk the halls for mess', score: 36, why: 'mess does not report itself', cites: [duty(m)], run: (m) => goTo(m, m.r.pick(['hallN', 'hallS', 'hallW', 'hallE', 'bar', 'medLobby', 'arrivals', 'kitchen', 'engLobby', 'lockers', 'cargoLobby', 'evac'])), cool: 4 });
}
function* mop(m: Mind): Task {
  const it = yield* fetch(m, /^Mop/, 'a mop'); if (!it) return false; let n = 0;
  for (let i = 0; i < 12; i++) { m.look(); const p = m.mem.all(/^Puddle$/).filter((t) => !m.missed.has(t.id)).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))[0]; if (!p) { const f = m.mem.of('mess', 10)[0]; if (!f || n || !(yield* goTo(m, f.area))) break; m.mem.drop(f); continue; } if (!(yield* go(m, p.x, p.y, 1.2))) { m.missed.set(p.id, m.now); continue; } yield* hold(m, it.id); m.body.act({ t: 'tap', id: p.id }); yield* busy(m); yield 2; m.look(); if (/soaked/.test(m.toast) && m.now - m.toastAt < 3) { m.toast = ''; const s = yield* reach(m, /^(Sink|Bucket)/); if (!s) break; m.body.act({ t: 'tap', id: s }); yield 6; continue; } n++; const q = m.mem.things.get(p.id); if (!q || !(q.s & T.slick) || (q.v < 2 && i > 4)) m.missed.set(p.id, m.now - 60); }
  for (const f of m.mem.of('mess', 1)) if (!m.mem.things.has(f.v) && f.src === 'saw') m.mem.drop(f); if (n) m.done.push({ act: 'mop', t: m.now }); return n > 0;
}
function* rubbishRun(m: Mind): Task {
  const bag = yield* fetch(m, /^TrashBag$/, 'a rubbish bag'); if (!bag) return false; let n = 0; for (let i = 0; i < 9; i++) { const t = lying(m, LITTER, (q) => q.v === 0)[0]; if (!t || dist(m, t.x, t.y) > 40) break; if (!(yield* go(m, t.x, t.y, 1.2))) { m.missed.set(t.id, m.now); continue; } yield* hold(m, bag.id); m.body.act({ t: 'tap', id: t.id }); yield 6; m.look(); if (m.mem.things.has(t.id)) m.missed.set(t.id, m.now); else n++; } if (!n) return false;
  const d = yield* reach(m, /^DisposalUnit/); if (!d) return false; yield* hold(m, bag.id); m.body.act({ t: 'tap', id: d }); yield 8; m.done.push({ act: 'clean', t: m.now }); return true;
}
function* lampRun(m: Mind): Task { const r = yield* fetch(m, /^LightReplacer/, 'the light replacer'); if (!r) return false; let n = 0; for (let i = 0; i < 4; i++) { const t = m.mem.all(/light/i).filter((q) => q.s & T.broken && !PROTOS[q.p]?.item && !m.missed.has(q.id)).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))[0]; if (!t) break; if (!(yield* go(m, t.x, t.y, 1.35))) { m.missed.set(t.id, m.now); continue; } yield* hold(m, r.id); m.body.act({ t: 'tap', id: t.id }); yield* busy(m); yield 3; m.look(); if ((m.mem.things.get(t.id)?.s ?? 0) & T.broken) m.missed.set(t.id, m.now); else { n++; m.done.push({ act: 'lamp', t: m.now }); } } return n > 0; }

// ---- security -----------------------------------------------------------------------------------
const BEAT = ['hallN', 'hallE', 'hallS', 'hallW', 'arrivals', 'bar', 'evac', 'medLobby', 'cargoLobby', 'engLobby', 'lockers', 'secLobby', 'maintC', 'dorms', 'foyer'];
function security(m: Mind, add: Offer) {
  const f = m.mem.of('attack', 35).filter((q) => m.now - q.t < 90 && q.who !== m.body.name)[0]; if (f) add({ id: `respond:${f.who || f.area}`, name: `Respond to ${f.who || 'an attack'}`, score: 76 + m.trait('bravery') / 6 - crowded(m, 'attack', f.area) * 0.6, why: `${f.who || 'someone'} attacked ${f.what || 'someone'}`, cites: [f], run: (m) => part(m, 'Respond', respond(m, f)), cool: 20 });
  if (m.body.job !== 'Detective') add({ id: 'patrol', name: 'Patrol', score: (/Head/.test(m.body.job) ? 38 : 44) + (/red|blue/.test(level(m)) ? 6 : 0) + (m.trait('diligence') - 50) / 8, why: 'nobody is watching the halls', cites: [duty(m)], run: (m) => part(m, 'Patrol', patrol(m)), cool: 8 });
}
function* patrol(m: Mind): Task { for (let i = 0; i < 3; i++) { const a = m.plan.real(m.r.pick(BEAT)); if (!a) continue; if (m.dice(0.12) && m.quiet(90)) m.tell(['patrol'], { where: m.where(a) }, { ch: m.dept }); yield* goTo(m, a); for (let k = 0; k < 2; k++) { m.look(); yield* pause(m, m.r.range(1.5, 4)); } const p = m.here.find((q) => !q.dead && m.dice(m.trait('paranoia') / 160)); if (p) m.body.examine(p.id); } return true; }
/** Go there, see for themselves, tell them to stop; the baton only if it goes on. */
function* respond(m: Mind, f: Fact): Task {
  claim(m, 'attack', f.area); if (!(f.x ? yield* go(m, f.x, f.y, 3.5, true) : yield* goTo(m, f.area, true))) return false;
  for (let i = 0; i < 14; i++) {
    m.look(); const p = seeing(m, f.who), again = m.mem.has('attack', f.who, '', 60); if (!p) { if (i > 3) { m.tell(['clear'], { where: m.where() }, { ch: m.dept }); m.mem.drop(f); return true; } yield 20; continue; }
    if (p.down) { m.tell(['warn'], {}, { to: f.who }); m.body.act({ t: 'combat', on: false }); return true; } if (i === 0 || (i % 5 === 0 && m.dice(0.5))) m.tell(i ? ['warn'] : ['stop'], { who: f.who.split(' ')[0] }, { to: f.who, quick: true });
    if (again && again.src !== 'told' && m.now - again.t < 6 && i > 0) { // seen or felt it happen again, just now
      const b = yield* hold(m, /^Stunbaton/); if (b && !b.on) { m.body.act({ t: 'use' }); yield 10; } if (!(yield* go(m, p.x, p.y, 1.1, true))) return false; m.look(); const q = seeing(m, f.who); if (q && b) { m.strike({ t: 'hit', id: q.id, x: q.x, y: q.y }); yield 16; continue; }
    }
    yield 20;
  }
  yield* stow(m, false); m.mem.drop(f); return true;
}

// ---- everyone else --------------------------------------------------------------------------------
const POSTS: Record<string, string[]> = { Captain: ['bridge', 'captain'], HeadOfPersonnel: ['hop', 'foyer'], HeadOfSecurity: ['hos', 'secOffice'], ChiefEngineer: ['ce', 'engBay', 'smes'], ChiefMedicalOfficer: ['cmo', 'medbay'], ResearchDirector: ['rd', 'rnd'], Quartermaster: ['qm', 'cargo'], Scientist: ['rnd', 'anomaly', 'robotics'], ResearchAssistant: ['rnd', 'sciHall'], CargoTechnician: ['cargo', 'cargoLobby'], SalvageSpecialist: ['salvage', 'cargo'], Chemist: ['chem'], Psychologist: ['psych'], Warden: ['warden', 'secHall'], Detective: ['detective'], SecurityOfficer: ['secOffice'], SecurityCadet: ['secOffice'], StationEngineer: ['engBay', 'smes'], TechnicalAssistant: ['engBay'], AtmosphericTechnician: ['atmos'], MedicalDoctor: ['medbay'], MedicalIntern: ['medbay'], Paramedic: ['medbay'], Chef: ['kitchen'], Bartender: ['bar'], Botanist: ['hydro'], Janitor: ['janitor'], Chaplain: ['chapel'], Librarian: ['library'], Lawyer: ['law'], Clown: ['theatre', 'bar'], Mime: ['theatre', 'bar'], Musician: ['theatre', 'bar'], Reporter: ['news', 'hallN'], ServiceWorker: ['bar', 'kitchen'], Passenger: ['hallN', 'bar', 'arrivals', 'library'] };
export const postOf = (job: string) => POSTS[job] ?? ['hallN'];
function post(m: Mind, add: Offer) { add({ id: 'post', name: 'Work at their post', score: 31 + (m.body.job === 'Passenger' ? -10 : 0), why: 'it is what they are paid for', cites: [duty(m)], run: (m) => part(m, 'Work at their post', atPost(m)), cool: 14 }); }
const BUSYWORK: Record<string, string[]> = { Science: ['peers at a readout.', 'writes down a number, then crosses it out.', 'adjusts something by half a turn.'], Cargo: ['checks a label against a list.', 'stacks a form on other forms.', 'kicks a crate to see if it sounds full.'], Command: ['signs something.', 'reads a screen with great attention.', 'straightens a stack of forms.'], Service: ['wipes down a surface.', 'straightens things that were straight.'], Engineering: ['taps a gauge until it moves.', 'listens to the hum.'], Medical: ['checks the dates on a box.', 'washes their hands.'], Security: ['checks the clip on their belt.', 'reads the board.'], Civilian: ['looks about.', 'reads a notice.'] };
/** Real presence at a real machine, though these jobs have no working machines of their own yet. */
function* atPost(m: Mind): Task {
  const a = m.r.pick(postOf(m.body.job)); if (!(yield* goTo(m, a))) return false; const f = m.r.pick(m.plan.fixtures.filter((q) => q.area === a && /Computer|Rack|Cabinet|Machine|lathe|Imprinter|Bookshelf|Table|Fabricator|Dispenser/.test(q.p))); if (f && (yield* go(m, f.x, f.y, 1.3))) { if (m.dice(0.14)) m.emote(m.r.pick(BUSYWORK[deptOf(m.body.job)])); yield* pause(m, m.r.range(15, 45)); } else if (m.dice(0.5) && seat(m)) { yield* sit(m, /./); yield* pause(m, m.r.range(10, 30)); } else yield* pause(m, m.r.range(8, 20)); return true;
}

