// What engineers do about the engines beyond the antimatter one: bring the crystal up once the station has power, look in
// on it, cool it when it cracks, keep the solar panels on the sun, and run the backup generator when the batteries sink.
import { claim, duty, engineFact, taken } from './jobs.ts';
import type { Offer } from './jobs.ts';
import type { Mind } from './mind.ts';
import { fetch, free, part, reach, stow, stowAll } from './tasks.ts';
import type { Task } from './tasks.ts';

const fact = (m: Mind) => m.mem.has('machine', '', 'crystal', 0);

export function reactor(m: Mind, add: Offer) {
  if (!m.plan.find(/^ComputerCrystal/).length) return; const c = fact(m), e = engineFact(m), lit = e?.s === 'running', mate = taken(m, 'crystal') > 0, busy = mate ? 40 : 0, fear = m.nature.fear === 'the engine' ? 25 : 0;
  if (c?.s === 'gone') { /* nothing left to run */ } else if (c && /cracking|going/.test(c.s)) add({ id: 'coolcrystal', name: 'Cool the crystal', score: 99 + (c.v < 40 ? 20 : 0) - busy - fear, why: `it is ${c.v}% whole and falling`, cites: [c], urgent: c.v < 60, run: (m) => part(m, 'Cool the crystal', control(m, true)), cool: 12 });
  else if (mate) { /* somebody is at the console already */ } else if (!c && lit && m.now > 150) add({ id: 'crystal', name: 'Start the crystal', score: 63 - busy - fear, why: 'the station has power to spare it now', cites: [e, duty(m)], run: (m) => part(m, 'Start the crystal', control(m, false)), cool: 60 });
  else if (c && m.now - c.t > 260 + (100 - m.trait('diligence')) * 3) add({ id: 'crystal', name: 'Look in on the crystal', score: 46 + Math.min(20, (m.now - c.t) / 40) - busy - fear, why: `nobody has read its gauges for ${Math.round((m.now - c.t) / 60)} minutes`, cites: [c, duty(m)], run: (m) => part(m, 'Read the crystal', control(m, false)), cool: 120 });
  if (m.can('solar') && lit && m.now > 240) { const s = m.mem.has('machine', '', 'solar', 0); if ((!s || m.now - s.t > 900) && !taken(m, 'solar')) add({ id: 'solar', name: 'Point the solar panels', score: 40, why: 'the sun has moved on', cites: [s, duty(m)], run: (m) => part(m, 'Set the solar panels', solar(m)), cool: 500 }); }
  const store = m.mem.has('machine', '', 'smes', 0), low = store && m.now - store.t < 400 && store.v < 25, dead = e?.s === 'cold' && m.now > 420;
  if (low || dead) add({ id: 'backup', name: 'Run the backup generator', score: 70 - (taken(m, 'backup') ? 40 : 0), why: low ? `the batteries are down to ${Math.round(store.v)}%` : 'the engine has been cold too long', cites: [low ? store : e], run: (m) => part(m, 'Run the generator', spare(m)), cool: 200 });
}
function* sitAt(m: Mind, re: RegExp, kind: string): Task<{ id: number; p: any } | null> {
  const id = yield* reach(m, re); if (!id) return null; m.body.act({ t: 'tap', id }); yield 8; const p = m.body.panel(); return p?.kind === kind && p.power !== false ? { id, p } : null;
}
/** One look at the console, and whatever it says needs doing. The careless leave it hot; the timid leave it off. */
function* control(m: Mind, alarm: boolean): Task {
  claim(m, 'crystal', 'crystal'); yield* stowAll(m); const at = yield* sitAt(m, /^ComputerCrystal/, 'crystal'); if (!at) return false; const { id } = at; let p = at.p; const set = (what: string, v?: number) => m.body.act({ t: 'set', id, do: what, v });
  const note = () => { m.mem.note('machine', { what: 'crystal', s: p.gone ? 'gone' : p.whole < 96 && p.why ? 'cracking' : p.beams ? 'running' : 'off', src: 'saw', v: p.gone ? 0 : p.whole }); };
  const poor = m.trait('competence') < 26; if (p.gone) { note(); m.body.act({ t: 'close' }); return false; }
  const bad = alarm || p.whole < 96 || p.c > 20;
  if (bad) { // Beams off, freezers on and as cold as they go.
    if (p.beams) { set('beams', 0); yield 8; } if (!p.cool) { set('cool'); yield 8; } if (p.want > -190) { set('want', -200); yield 8; }
    if (!alarm || !m.said(m.body.name)) m.tell(['crystal.cool'], {}, { ch: m.dept, quick: true });
    // Stand over it until it stops getting worse. The brave stay to the last few seconds.
    let last = p.whole; for (let i = 0; i < 40; i++) { yield 40; p = m.body.panel() ?? p; if (p.kind !== 'crystal' || p.gone) break; if (p.left && p.left < 4 + (100 - m.trait('bravery')) / 10) break; if (p.whole >= 97 && p.c < 20) { m.pride += 10; break; } if (p.whole > last + 2 && p.whole > 80) break; last = Math.min(last, p.whole); }
  } else {
    if (!p.cool) { set('cool'); yield 8; } const want = m.trait('competence') > 60 && m.trait('bravery') > 55 ? 2 : 1; if (p.beams < want) { set('beams', want); yield 60; }
    // Someone who does not know the console switches the freezers off, thinking it switches them on.
    if (poor && p.cool && m.dice(0.35)) { set('cool'); yield 8; }
    p = m.body.panel() ?? p; if (p.kind === 'crystal' && !p.gone && at.p.beams !== p.beams) { yield 160; p = m.body.panel() ?? p; if (p.kind === 'crystal') m.tell(['crystal.on'], { n: String(Math.round((p.out ?? 0) / 1000)), c: String(p.c) }, { ch: m.dept, quick: true }); m.pride += 6; }
  }
  if (p.kind === 'crystal' && !p.gone && !bad && at.p.beams === p.beams && m.dice(0.6)) m.tell(['crystal.ok'], { n: String(p.whole) }, { ch: m.dept });
  if (p.kind === 'crystal') note(); m.body.act({ t: 'close' }); return true;
}
function* solar(m: Mind): Task {
  claim(m, 'solar', 'solar'); const at = yield* sitAt(m, /^ComputerSolar/, 'solar'); if (!at) return false; m.body.act({ t: 'set', id: at.id, do: 'sun' }); yield 10; if (m.trait('competence') > 30) m.body.act({ t: 'set', id: at.id, do: 'follow' }); yield 20;
  const p = m.body.panel(); m.mem.note('machine', { what: 'solar', s: 'set', src: 'saw', v: Math.round((p?.out ?? 0) / 1000) }); m.body.act({ t: 'close' }); if (m.dice(0.6)) m.tell(['sun.on'], {}, { ch: m.dept }); return true;
}
/** Plasma sheets, and as many pulls of the cord as it takes. */
function* spare(m: Mind): Task {
  const at = yield* sitAt(m, /^PortableGenerator/, 'gen');
  const id = at?.id ?? (yield* reach(m, /^PortableGenerator/)); if (!id) return false; let p = m.body.panel(); if (p?.kind === 'gen' && p.on && p.fuel > 5) { m.body.act({ t: 'close' }); return true; }
  if (!p || p.kind !== 'gen' || p.fuel < 5) { m.body.act({ t: 'close' }); const s = yield* fetch(m, /^SheetPlasma/, 'plasma sheets'); if (!s) return false; if (!(yield* reach(m, /^PortableGenerator/))) return false; m.body.act({ t: 'tap', id }); yield 10; yield* stow(m); yield* free(m); m.body.act({ t: 'tap', id }); yield 8; p = m.body.panel(); }
  for (let i = 0; i < 8 && p?.kind === 'gen' && !p.on; i++) { m.body.act({ t: 'set', id, do: 'on' }); yield 14; p = m.body.panel(); } m.body.act({ t: 'close' }); if (p?.kind !== 'gen' || !p.on) return false; claim(m, 'backup', 'smes'); m.tell(['crystal.spare'], {}, { ch: m.dept, quick: true }); m.pride += 6; return true;
}
