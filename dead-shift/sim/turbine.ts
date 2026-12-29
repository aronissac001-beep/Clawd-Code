// What hot gas can be put to: a turbine that turns pressure and heat into power, and a radiator that throws heat away.
// SS14 has no turbine. This one is plain thermodynamics on the gas that really goes through it: the gas swells from
// the pressure behind to the pressure ahead and cools, what it loses spins the rotor, and the rotor feeds the cable.
// The radiator's sums and figures are SS14's (HeatExchangerSystem).
import data from '../content/ours/pipes.json' with { type: 'json' };
import { KITCHEN } from './content.ts';
import { explode } from './blast.ts';
import type { Desk } from './consoles.ts';
import { ATM, CO2, GASES, N2, N2O, O2, R, TCMB, T20, heatCap, mix, pour, pressureOf, total } from './gas.ts';
import type { Mix } from './gas.ts';
import { even } from './pipes.ts';
import type { Ent, World } from './world.ts';

const T = data.turbine, X = data.radiator;
export interface Rotor { /** Joules in the spinning mass. */ j: number; rpm: number; /** Watts sent out last second. */ out: number; /** Kelvin and kPa coming in. */ hot: number; push: number }
const rotor = (e: Ent): Rotor => (e.rotor ??= { j: 0, rpm: 0, out: 0, hot: 0, push: 0 });
/** Half a second of gas through it. */
export function spin(w: World, e: Ent, a: Mix, b: Mix, dt: number) {
  const r = rotor(e), pa = pressureOf(a), pb = pressureOf(b); r.push = Math.max(0, pa - pb); r.hot = a.t;
  if (e.on && pa > pb + T.least) {
    const n = Math.min(even(a, b), total(a.m) * Math.min(1, (T.rate * dt) / a.v)), m = mix(200); if (n > 0) {
      m.t = a.t; e.tune!.n = pour(a, m, n); const c = heatCap(m.m), work = Math.max(0, c * m.t * (1 - Math.max(pb / pa, T.span) ** (T.gamma)) * T.efficiency);
      if (c > 0) m.t = Math.max(TCMB, m.t - work / c); r.j += work; pour(m, b, Infinity);
    }
  }
  r.j *= 1 - T.drag * dt; if (r.j < 1) r.j = 0; const was = Math.ceil(r.rpm / 2000); r.rpm = (Math.sqrt((2 * r.j) / T.mass) * 60) / (2 * Math.PI); if (Math.ceil(r.rpm / 2000) !== was) w.touch(e);
  if (r.rpm > 200 && w.tick % 40 < 10) w.sound('hum', e.x, e.y, Math.min(0.7, r.rpm / 12000), 9);
  if (r.rpm > T.top) { // it was never meant to go this fast
    e.hurt = (e.hurt ?? 0) + ((r.rpm - T.top) / 1000) * T.wear * dt; if (w.tick % 30 < 10) { w.sound('metal_hit', e.x, e.y, 0.9, 12); for (const i of w.bodies) { const q = w.get(i)!; if (Math.hypot(q.x - e.x, q.y - e.y) < 6) w.tell(i, 'The turbine is screaming.', 'warn'); } }
    if (e.hurt > e.def.hp!.n) { const { x, y } = e, power = Math.min(T.most, Math.sqrt(r.j)); w.remove(e); w.rewire = true; w.log(e.touchedBy ?? 0, 'ran the turbine until it flew apart'); explode(w, x, y, { type: 'Default', total: power, slope: 2, max: 20, vacuum: false }, w.get(e.touchedBy ?? 0)); }
  }
}
/** One second of its generator, in watts. */
export function turbineRun(e: Ent): number { const r = rotor(e); r.out = e.broken ? 0 : Math.min(T.limit, r.j * T.take); r.j -= r.out; return r.out; }
export function turbineSeen(e: Ent, o: Record<string, unknown>) { const n = Math.min(3, Math.ceil((e.rotor?.rpm ?? 0) / 2000)); o.la = [`own#GasTurbine${n || ''}`]; }
export function turbinePanel(w: World, e: Ent): Desk {
  const r = rotor(e), wired = !!(w.under[w.at(Math.floor(e.x), Math.floor(e.y))] & 1), hurt = Math.round((100 * (e.hurt ?? 0)) / e.def.hp!.n);
  return { kind: 'desk', title: e.def.name, note: 'Hot, high-pressure gas spins it. Open the intake once the burn is going, and shut it before the rotor passes 12,000 rpm.', rows: [['Rotor', `${Math.round(r.rpm).toLocaleString('en')} rpm`, r.rpm > T.top ? 1 : 0], ['Making', `${(r.out / 1000).toFixed(1)} kW`, 0], ['Intake', `${Math.round(r.hot - 273.15)} °C, ${Math.round(r.push).toLocaleString('en')} kPa over the exhaust`, r.push > T.least ? 0 : 1], ...(wired ? [] : [['Cable', 'It stands on no high-voltage cable', 1] as [string, string, number]]), ...(hurt ? [['Rotor damage', `${hurt}%`, 1] as [string, string, number]] : [])], btns: [['on', 0, '', e.on ? 'Shut the intake' : 'Open the intake', e.on ? 1 : 0], ['turn', 0, '', 'Turn it']] };
}

/** Half a second of a radiator: gas drifts through it towards the emptier side, giving its heat to the room, or to space. */
export function radiate(w: World, e: Ent, a: Mix, b: Mix, dt: number) {
  const p = pressureOf(a) - pressureOf(b), slope = R * (a.t / a.v + b.t / b.v), n = (p - p * Math.exp(-X.flow * slope * dt)) / slope, from = n > 0 ? a : b, to = n > 0 ? b : a, m = mix(200); m.t = from.t; pour(from, m, Math.abs(n)); const c = heatCap(m.m); if (c < 3e-4) return void pour(m, to, Infinity);
  const k = w.at(Math.floor(e.x), Math.floor(e.y)), air = w.gas.space[k] || !w.gas.open[k] ? null : w.gas.at(k), ca = air ? heatCap(air.m) : 0, there = ca > 3e-4, per = 1 / c + (there ? 1 / ca : 0), over = m.t - (there ? air!.t : TCMB), kr = X.radiate * (X.tile / T20 ** 4) * per;
  let q = (over - over * (1 + 3 * kr * dt * Math.abs(over) ** 3) ** (-1 / 3)) / per; m.t -= q / c; if (there) { air!.t += q / ca; const d = m.t - air!.t; q = (d - d * Math.exp(-X.convect * per * dt)) / per; m.t -= q / c; air!.t += q / ca; w.gas.put(k, air!); } m.t = Math.max(TCMB, m.t); e.tune!.n = Math.abs(n); pour(m, to, Infinity);
}

// ---- turning gases into other things (SS14's GasRecyclerSystem and GasCondenserSystem) ----------------------------
export function recycle(e: Ent, a: Mix, b: Mix, dt: number) {
  const pa = pressureOf(a), d = pa - pressureOf(b), C = data.recycler; e.level = a.t >= C.hot && pa >= C.push * ATM ? 1 : 0; if (d <= 0) return; const vol = ((data.rate * data.speed) / Math.sqrt(C.flow * ATM)) * Math.sqrt(d) * dt, m = mix(200); m.t = a.t; e.tune!.n = pour(a, m, total(a.m) * Math.min(0.5, vol / a.v));
  if (e.level) { m.m[O2] += m.m[CO2]; m.m[CO2] = 0; m.m[N2] += m.m[N2O]; m.m[N2O] = 0; } pour(m, b, Infinity);
}
const LIQUID = GASES.map((g) => (g === 'WaterVapor' ? 'Water' : g)), held = (e: Ent) => Object.values(e.soln ?? {}).reduce((n, v) => n + v, 0);
export function condense(w: World, e: Ent, p: Mix, dt: number) {
  const C = data.condenser; if (!e.on || e.powered === false) return; const room = C.max - held(e), n = total(p.m); if (room <= 0 || n <= 0) return; const take = Math.min(n, (C.load * dt) / (C.alpha * heatCap(p.m)), room / C.units), m = mix(200); m.t = p.t; e.tune!.n = pour(p, m, take); e.soln ??= {}; m.m.forEach((v, i) => { if (v > 0) e.soln![LIQUID[i]] = (e.soln![LIQUID[i]] ?? 0) + v * C.units; }); void w;
}
export const tapped = (e: Ent): [string, string, number][] => [['Tank', `${Math.round(held(e))} of ${data.condenser.max} units`, 0], ...Object.entries(e.soln ?? {}).filter(([, n]) => n >= 0.5).map(([k, n]) => [KITCHEN.reagents[k]?.name ?? k, `${Math.round(n)} units`, 0] as [string, string, number])];
