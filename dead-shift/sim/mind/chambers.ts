// What the atmospheric technicians do at the gas chambers: read the console, keep the station's air mixed as it should
// be, empty the chamber of odds and ends, and, if they know how and nobody needs them, burn plasma for tritium.
import { claim, duty, taken } from './jobs.ts';
import type { Offer } from './jobs.ts';
import type { Mind } from './mind.ts';
import { part, reach, stowAll } from './tasks.ts';
import type { Task } from './tasks.ts';

const CONSOLE = /^ComputerChambers/, TURBINE = /^GasTurbine$/, fact = (m: Mind, what = 'chambers') => m.mem.has('machine', '', what, 0);

export function chambers(m: Mind, add: Offer) {
  if (!m.plan.find(CONSOLE).length || taken(m, 'chambers')) return; const c = fact(m), old = c ? m.now - c.t : 1e9;
  // Bad air in room after room means it is coming down the pipes, and this is where it can be stopped.
  const foul = m.mem.of('machine', 4).filter((f) => /^air:/.test(f.what) && f.s === 'foul'); if (foul.length > 2 && old > 90) add({ id: 'chambers', name: 'Stop it at the gas chambers', score: 84, why: `the air is foul in ${foul.length} rooms at once`, cites: foul.slice(0, 2), urgent: true, run: (m) => part(m, 'Read the gas chambers', control(m)), cool: 60 });
  else if (old > 330 + (100 - m.trait('diligence')) * 3 && m.now > 60) add({ id: 'chambers', name: 'Look in on the gas chambers', score: c ? 47 + Math.min(16, (old - 330) / 40) : 64, why: c ? `nobody has read the gauges for ${Math.round(old / 60)} minutes` : 'nobody has looked at them this shift', cites: [c, duty(m)], run: (m) => part(m, 'Read the gas chambers', control(m)), cool: 90 });
  const o = fact(m, 'turbine'); if (o?.s === 'open' && m.now - o.t > 20) add({ id: 'burn', name: 'Shut the turbine', score: 70, why: 'they left it open when they were called away', cites: [o], run: (m) => part(m, 'Shut the turbine', shutOff(m)), cool: 40 });
  const b = fact(m, 'burn'); if (c?.s === 'fine' && old < 700 && m.now > 300 && m.trait('competence') > 40 && m.trait('bravery') > 25 && m.f.hp < 2 && (!b || m.now - b.t > 1500) && m.can('burn')) add({ id: 'burn', name: 'Burn plasma for tritium', score: 41 + (m.trait('curiosity') - 50) / 6, why: 'the chambers are full and there is nothing else wrong', cites: [c, duty(m)], run: (m) => part(m, 'Run a burn', burn(m)), cool: 900 });
}
function* sit(m: Mind): Task<{ id: number; p: any } | null> { yield* stowAll(m); const id = yield* reach(m, CONSOLE); if (!id) return null; m.body.act({ t: 'tap', id }); yield 10; const p = m.body.panel(); return p?.kind === 'tanks' && p.power !== false ? { id, p } : null; }

function* control(m: Mind): Task {
  claim(m, 'chambers', 'atmos'); const at = yield* sit(m); if (!at) return false; const { id } = at, set = (what: string, s = '', v?: number) => m.body.act({ t: 'set', id, do: what, v, s }); let p = at.p, put = 0;
  const bad = (p.main.mix as [string, number][]).find(([g, v]) => !/Oxygen|Nitrogen/.test(g) && v > 1), hand = 14 + Math.round((100 - m.trait('competence')) / 6);
  if (p.line.open) { set('valve'); put++; yield hand; } if (p.main.on === false) { set('mixer'); put++; yield hand; } if (p.main.one != null && Math.abs(p.main.one - 21) > 2) { set('oxygen', '', 21); put++; yield hand; } if (p.main.set != null && p.main.set < 300) { set('main', '', 500); put++; yield hand; }
  // Nothing is meant to be running into the gas line with nobody at the console.
  for (const t of p.l as any[]) { if (t.id === 'tankMix') continue; if (t.sieve === false) { set('sieve', t.id); put++; yield hand; } if (t.out && t.gas !== 'Burn') { set('out', t.id); put++; yield hand; } if (t.feed && !t.lit) { set('feed', t.id); put++; yield hand; } }
  const mixed = (p.l as any[]).find((t) => t.gas === 'Mix'); let dumped = false; if (mixed?.door === true) { set('door', mixed.id); yield hand; } else if (mixed && mixed.kpa > 2500 && mixed.door === false) { set('door', mixed.id); dumped = true; for (let i = 0; i < 30; i++) { yield 40; p = m.body.panel() ?? p; if (p.kind !== 'tanks' || (p.l as any[]).find((t) => t.id === mixed.id).kpa < 200) break; } set('door', mixed.id); yield 10; }
  p = m.body.panel() ?? p; const o2 = (p.l as any[] | undefined)?.find((t) => t.gas === 'Oxygen')?.kpa ?? 0, low = o2 < 700; m.mem.note('machine', { what: 'chambers', s: low ? 'low' : 'fine', src: 'saw', v: o2 }); m.body.act({ t: 'close' });
  if (bad) m.tell(['tanks.foul'], { gas: bad[0].toLowerCase() }, { ch: m.radio('Engineering', 'Common'), quick: true }); else if (put) { m.tell(['tanks.fixed'], {}, { ch: m.dept }); m.pride += 5; } else if (dumped) m.tell(['tanks.dump'], {}, { ch: m.dept }); else if (low) m.tell(['tanks.low'], { n: String(o2) }, { ch: m.dept }); else if (m.dice(0.5)) m.tell(['tanks.ok'], {}, { ch: m.dept }); return true;
}
/** Lets the fire through the turbine and stands by it, shutting it off when the rotor runs away or the chamber is spent. The hottest it read, or 0. */
function* generate(m: Mind): Task<number> {
  const s0 = m.body.panel()?.id; m.body.act({ t: 'close' }); const id = yield* reach(m, TURBINE); if (!id) return 0; m.body.act({ t: 'tap', id }); yield 10; const p0 = m.body.panel(); if (p0?.kind !== 'desk') return 0; void s0; if (!m.body.panel()?.btns?.[0]?.[4]) m.body.act({ t: 'set', id, do: 'on' }); m.mem.note('machine', { what: 'turbine', s: 'open', src: 'saw' });
  let top = 0, best = 0, on = true, kw = 0; const read = (n: number) => { const r = (m.body.panel()?.rows as [string, string, number][] | undefined)?.[n]?.[1] ?? ''; return Number(/-?[\d.,]+/.exec(r)?.[0].replace(/,/g, '') ?? 0); };
  for (let i = 0; i < 70; i++) { yield 40; if (m.body.panel()?.kind !== 'desk') break; const rpm = read(0), c = read(2); top = Math.max(top, c); kw = Math.max(kw, read(1)); best = Math.max(best, rpm); if (rpm > 11000 && on) { m.body.act({ t: 'set', id, do: 'on' }); on = false; } else if (rpm < 7000 && !on) { m.body.act({ t: 'set', id, do: 'on' }); on = true; } if (i > 25 && rpm < best * 0.4) break; }
  if (m.body.panel()?.btns?.[0]?.[4]) m.body.act({ t: 'set', id, do: 'on' }); m.mem.note('machine', { what: 'turbine', s: 'shut', src: 'saw' }); yield 6; m.body.act({ t: 'close' }); if (kw > 5) { m.tell(['turbine.done'], { n: String(Math.round(kw)) }, { ch: m.dept }); m.pride += 10; } return Math.max(1, top);
}
function* shutOff(m: Mind): Task { const id = yield* reach(m, TURBINE); if (!id) return false; m.body.act({ t: 'tap', id }); yield 10; const p = m.body.panel(); if (p?.kind !== 'desk') return false; if ((p as any).btns?.[0]?.[4]) m.body.act({ t: 'set', id, do: 'on' }); m.mem.note('machine', { what: 'turbine', s: 'shut', src: 'saw' }); yield 6; m.body.act({ t: 'close' }); return true; }
/** Oxygen and a little plasma behind the glass, a spark, a minute's wait, and everything back through the filters. */
function* burn(m: Mind): Task {
  claim(m, 'chambers', 'atmos'); const at = yield* sit(m); if (!at) return false; const { id } = at, l = () => { const p = m.body.panel(); return p?.kind === 'tanks' ? (p as any).l as any[] : null; }, get = (gas: string) => l()?.find((t) => t.gas === gas), set = (what: string, s: string, v?: number) => m.body.act({ t: 'set', id, do: what, v, s });
  const b = get('Burn'), o = get('Oxygen'), f = get('Plasma'); if (!b || !o || !f || b.spark == null || b.lit || b.kpa > 40 || b.door || o.kpa < 1500 || f.kpa < 300 || at.p.line.open || at.p.line.kpa > 60) { m.body.act({ t: 'close' }); return false; }
  m.tell(['burn.start'], {}, { ch: m.dept }); const rich = m.trait('competence') > 65; set('rate', o.id, rich ? 100 : 30); yield 12; set('rate', f.id, rich ? 5 : 10); yield 12; set('pull', b.id, 200); yield 8; set('out', o.id); yield 6; set('out', f.id); yield 6; set('feed', b.id); yield 90; set('out', o.id); yield 6; set('out', f.id); yield 20; set('feed', b.id); yield 10;
  set('spark', b.id); let hot = 0, gone = false; const spin = m.plan.find(TURBINE).length > 0 && m.trait('competence') > 55 && m.dice(0.7) ? yield* generate(m) : 0; if (spin) { if (!(yield* sit(m))) return true; hot = spin; } for (let i = 0; i < 55; i++) { yield 40; const t = get('Burn'); if (!t) { gone = true; break; } hot = Math.max(hot, t.c ?? 0); if ((i > 12 || spin) && !t.mix.some(([g, v]: [string, number]) => g === 'Plasma' && v > 0.4)) break; if (t.kpa > 3500) break; }
  if (gone) return false; // called away, or somebody else has the chair: the igniter is left on, as it would be
  set('spark', b.id); yield 12; const made = get('Burn')?.mix.find(([g]: [string, number]) => g === 'Tritium')?.[1] ?? 0; set('out', b.id); for (let i = 0; i < 40; i++) { yield 40; const t = get('Burn'); if (!t || t.kpa < 25) break; } if (get('Burn')?.out) set('out', b.id); yield 10;
  m.mem.note('machine', { what: 'burn', s: made ? 'made' : 'dud', src: 'saw', v: hot }); m.body.act({ t: 'close' }); m.tell([made ? 'burn.done' : 'burn.dud'], { c: String(hot) }, { ch: m.dept }); m.pride += made ? 14 : -4; return true;
}
