// The crew and the thing in maintenance: whoever has the nerve fetches something hot, sharp or loud
// and cuts their way in. They only know where it is from the speakers and from what they have seen.
import { PROTOS } from '../content.ts';
import type { Offer } from './jobs.ts';
import type { Mind } from './mind.ts';
import { BLADE } from './sides.ts';
import { doorsOf } from './silicon.ts';
import { active, dist, fetch, free, go, goTo, has, hold, part, pause, stow } from './tasks.ts';
import type { Task } from './tasks.ts';

const GUN = (i: { p: string; v: number }) => !!PROTOS[i.p]?.gun && !/CHIMP|Taser/.test(i.p) && i.v > 0;
/** Nothing but deck and doorways between here and there. */
function clear(m: Mind, x: number, y: number): boolean { const n = Math.ceil(dist(m, x, y) * 3); for (let i = 1; i < n; i++) { const b = m.plan.base[Math.floor(m.f.y + ((y - m.f.y) * i) / n) * m.plan.w + Math.floor(m.f.x + ((x - m.f.x) * i) / n)]; if (b !== 1 && b !== 3) return false; } return true; }
export function prune(m: Mind, add: Offer) {
  if (m.body.kind || m.caretaker || m.f.cuffed) return; const f = m.mem.has('event', '', 'growth', 0), off = m.mem.has('event', '', 'growthOver', 0), told = !!f?.area && !(off && off.t >= f.t), seen = m.mem.all(/^Blob/).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))[0]; if (!told && !seen) return;
  const t = m.nature.trait, guard = /Security|Warden|Detective|Captain|Engineer|Atmos|Salvage/.test(m.body.job), gun = has(m, /^Weapon/, GUN), arms = gun || has(m, BLADE), keen = (guard ? 32 : 0) + t.bravery * 0.6 + t.loyalty * 0.2 + (arms ? 16 : 0) + (f && f.n > 1 ? 14 : 0) - m.f.hp * 26; const cite = f && told ? f : m.mem.note('event', { what: 'something growing', area: m.plan.areaAt(seen.x, seen.y), src: 'saw' });
  if (keen < 48) { if (seen && dist(m, seen.x, seen.y) < 2.2) add({ id: 'growth:run', name: 'Get away from it', about: 'nobody', score: 112, why: 'it is getting closer', cites: [cite], kind: 'safety', urgent: true, run: (m) => part(m, 'Get away', goTo(m, m.r.pick(['bar', 'arrivals', 'evac', 'hallS'].filter((a) => m.plan.tiles.has(a))), true)), cool: 4 }); return; }
  add({ id: 'growth', name: 'Cut the growth back', about: 'nobody', score: guard ? 100 : 90, why: 'it is eating the station', cites: [cite], kind: 'safety', urgent: true, run: (m) => part(m, 'Cut it back', (function* (): Task {
    if (!arms) { yield* fetch(m, /^(Welder|FireAxe)/, 'something hot or heavy'); yield* stow(m, false); } const area = f?.area || m.plan.areaAt(seen!.x, seen!.y); const near = () => { const heart = m.mem.all(/^BlobCore$/)[0], cost = (q: { p: string; x: number; y: number }) => dist(m, q.x, q.y) + (heart ? Math.hypot(q.x - heart.x, q.y - heart.y) * 0.8 : 0) - (/Core|Node/.test(q.p) ? 3 : 0) + (/Wall/.test(q.p) ? 1.5 : 0); return m.mem.all(/^Blob/).filter((q) => (m.missed.get(q.id) ?? 0) < m.now).sort((a, b) => cost(a) - cost(b))[0]; };
    if (!near()) { for (const k of doorsOf(m, area)) { m.way.broken.add(k); m.way.forget(k); } if (!(yield* goTo(m, area, true)) && !near()) { const l = m.plan.next(area).filter((a) => m.way.enters(a)); if (!l.length || !(yield* goTo(m, m.r.pick(l), true))) return false; } m.look(); if (!near()) return false; }
    let hits = 0, miss = 0; for (let i = 0; i < 90; i++) { m.look(); m.f = m.body.feel(); if (m.f.hp >= 2) return true; const b = near(); if (!b) return true; const d = dist(m, b.x, b.y), g = has(m, /^Weapon/, GUN) ? yield* hold(m, /^Weapon/, GUN) : null; if (!g && !(yield* hold(m, BLADE))) yield* free(m); const w = active(m); if (w && !w.on && (PROTOS[w.p]?.lit || /^Welder/.test(w.p)) && w.v !== 0) { m.body.act({ t: 'use' }); yield 4; }
      if (d > (g ? 5 : 1.5) || (g && d > 1.6 && !clear(m, b.x, b.y))) { if (!(yield* go(m, b.x, b.y, g && clear(m, b.x, b.y) ? 4 : 1.3, true))) { m.missed.set(b.id, m.now + 40); if (++miss > 8) return hits > 0; yield 6; } continue; } m.body.act({ t: 'hit', id: b.id, x: b.x, y: b.y }); hits++; yield g ? 12 : 16 + m.r.int(5); } return true;
  })()), cool: 3 });
}
/** Something drinking the station dry: whoever knows about wires, or has been told where, breaks it. */
export function unplug(m: Mind, add: Offer) {
  if (m.body.kind || m.caretaker || m.f.cuffed) return; const seen = m.mem.all(/^PowerSink$/)[0], f = m.mem.has('event', '', 'sink', 8), hand = /Engineer|Atmos|Technical|Security|Warden|Captain/.test(m.body.job); if (!(seen && (hand || m.nature.trait.loyalty > 45)) && !(f?.area && hand)) return; const cite = f ?? m.mem.note('event', { what: 'something drinking power', area: m.area, src: 'saw' });
  add({ id: 'unplug', name: 'Stop what is eating the power', about: 'nobody', score: 104, why: 'the lights are going', cites: [cite], kind: 'safety', urgent: true, run: (m) => part(m, 'Break it', (function* (): Task {
    const find = () => m.mem.all(/^PowerSink$/)[0]; if (!find() && f?.area) { yield* goTo(m, f.area, true); m.look(); } let t = find(); if (!t) return false; if (!(yield* go(m, t.x, t.y, 1.4, true))) return false; if (!(yield* hold(m, BLADE))) yield* free(m);
    for (let i = 0; i < 90; i++) { m.look(); m.f = m.body.feel(); t = find(); if (!t || m.f.hp >= 3) return true; const w = active(m); if (w && !w.on && PROTOS[w.p]?.lit) { m.body.act({ t: 'use' }); yield 4; } if (dist(m, t.x, t.y) > 1.6 && !(yield* go(m, t.x, t.y, 1.4, true))) return false; m.body.act({ t: 'hit', id: t.id, x: t.x, y: t.y }); yield 16; } return true;
  })()), cool: 4 });
}
