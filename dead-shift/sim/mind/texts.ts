// What people use the PDA for between themselves: a word to a friend across the station, a warning,
// and asking after somebody nobody can find.
import type { Mind } from './mind.ts';
import { deptOf } from './tasks.ts';
import { news, tale } from './talk.ts';
import { sly } from './shift.ts';

/** Now and then, when there is a moment and the other one is not in front of them. True if something is being typed. */
export function texting(m: Mind): boolean {
  if (m.body.kind || m.caretaker || m.f.zombie || m.f.cuffed || !m.quiet(40) || !m.can('text') || !m.f.worn.id || !/PDA$/.test(m.f.worn.id.p)) return false;
  const near = new Set(m.here.map((p) => p.name)), gone = (n: string) => !!m.mem.has('dead', n, '', 1), t = m.nature.trait, send = (acts: string[], to: string, slots: Record<string, string> = {}, wait = 240) => { if (!m.tell(acts, slots, { ch: 'pda', to })) return false; m.rest('text', wait); m.mem.of_(to).talked = m.now; return true; };
  // Security asks the person themselves where they are, before turning the station over.
  if (/Security|Warden|Detective/.test(m.body.job)) { const c = m.mem.of('wanted', 5).find((f) => /suspected/.test(f.s ?? '') && !near.has(f.who) && !gone(f.who) && !m.mem.has('asked', '', `text:${f.who}`)); if (c && m.dice(0.02)) { m.mem.note('asked', { what: `text:${c.who}`, src: 'felt' }); return send(['text.where'], c.who, {}, 120); } }
  const f = m.mem.has('shuttle', '', '', 1); const pals = [...m.mem.people.values()].filter((o) => o.name !== m.body.name && o.like > 62 && !near.has(o.name) && !gone(o.name) && m.crew.some((c) => c.n === o.name)).sort((a, b) => b.like - a.like).slice(0, 4);
  if (!pals.length) return false; const o = m.r.pick(pals);
  if (f?.s === 'docked' && m.area === 'evacShuttle' && !m.mem.has('asked', '', 'text:late')) { if (!m.dice(0.2 + t.loyalty / 200)) return false; m.mem.note('asked', { what: 'text:late', src: 'felt' }); return send(['text.hurry'], o.name); }
  if (m.goal?.urgent || m.stress > 65 || !m.dice(0.0025 + t.sociability / 14000)) return false;
  const n = news(m, o.name); if (n && m.dice(0.6) && !(sly(m) && n.k === 'attack')) { n.told++; return send(['text.news'], o.name, { news: tale(m, n) }); }
  const team = m.crew.find((c) => c.n === o.name); return send(team && deptOf(team.j) === deptOf(m.body.job) ? ['text.work', 'text.hello'] : ['text.hello'], o.name, { where: m.where() });
}
