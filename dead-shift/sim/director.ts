// The director: a budget of trouble, spent by weight on whatever the crew is big enough for.
// It picks what kind of shift this is, then something more every few minutes. It works on the
// same numbers for players and stand-ins, and never says a word about what it chose.
import { sprout } from './growth.ts';
import { awaken, found } from './rites.ts';
import { hail } from './pirates.ts';
import { wakeUp } from './rogue.ts';
import { derelict, hive } from './xeno.ts';
import { clone, doorstep, lings, ninja, skeleton, spaceLing, swear, thieves, wizard } from './visitors.ts';
import { muster } from './ops.ts';
import { floorIn, outside, spawnBeast } from './beasts.ts';
import { LEVELS } from './office.ts';
import data from '../content/ours/threats.json' with { type: 'json' };
import { EVENT_IDS, earliest, startEvent } from './events.ts';
import { IS_DEAD } from './life.ts';
import { infect } from './zombie.ts';
import { enlist } from './revolt.ts';
import type { Round } from './round.ts';

export const MAJORS = data.major.map((m) => m.id);
/** Everything a shift can be told to be about, for tests and the host's own choice. */
export const THREATS = [...MAJORS, ...data.side.map((m) => m.id).filter((m) => m !== 'lateHive'), ...data.mid.map((m) => m.id).filter((m) => m !== 'calm')];
export interface Story { money: number; income: number; next: number; used: Set<string>; major: string; at: number; begun: boolean; force: string; /** Those with small private business of their own, and when it starts. */ side: { id: string; at: number }[] }
export function newStory(r: Round, force = ''): Story {
  const g = r.rng; return { money: g.range(data.budget[0], data.budget[1]), income: g.range(data.income[0], data.income[1]), next: g.range(data.every[0], data.every[1]) * r.scale, used: new Set(), major: '', at: 0, begun: false, force, side: [] };
}
const crewOf = (r: Round) => r.w.crew().filter((e) => e.body!.life.state !== IS_DEAD).length;

/** Once a second. */
export function direct(r: Round) {
  const d = r.story, now = r.now; d.money += d.income;
  if (!d.major && now >= data.decide * r.scale) decide(r);
  if (d.major && !d.begun && now >= d.at) { d.begun = true; if (!begin(r, d.major) && /^(nukeops|xenoborgs)$/.test(d.major)) begin(r, (d.major = 'traitor')); }
  for (const s of [...d.side]) if (now >= s.at) { d.side.splice(d.side.indexOf(s), 1); begin(r, s.id); }
  if (now < d.next) return; d.next = now + r.rng.range(data.every[0], data.every[1]) * r.scale;
  if (r.ship === 'docked' || r.ship === 'flight' || (r.ship === 'called' && !r.canRecall)) return; // too late to be worth starting anything
  const n = crewOf(r), may = data.mid.filter((m) => m.cost <= d.money && n >= m.crew && now >= m.from * 60 * r.scale && !d.used.has(m.id)); if (!may.length || d.force === 'calm') return;
  const m = r.rng.weighted(may, (q) => q.weight);
  if (m.id === 'calm') { const list = Object.entries(data.calm).filter(([id, c]) => c <= d.money && !(id === 'leak' && r.ship !== 'idle' && !r.canRecall) && EVENT_IDS.includes(id) && now >= earliest(id) * 60 * r.scale && !r.events.running.some((q) => q.def.id === id)); if (!list.length) return; const [id, cost] = r.rng.pick(list); if (startEvent(r.w, r, id)) d.money -= cost; return; }
  if (begin(r, m.id)) { d.money -= m.cost; d.used.add(m.id); }
}
/** What kind of shift this will be. The crew has to be large enough, and the budget has to stretch to it. */
function decide(r: Round) {
  const d = r.story, n = crewOf(r); let m = data.major.find((q) => q.id === d.force); if (!m && !d.force) { const may = data.major.filter((q) => n >= q.crew && q.cost <= d.money); if (may.length) m = r.rng.weighted(may, (q) => q.weight); }
  d.major = m?.id ?? 'none'; if (m) d.money -= m.cost; const only = !m && THREATS.includes(d.force);
  if (only) { d.begun = true; d.used.add(d.force); d.side.push({ id: d.force, at: r.now }); d.next = Infinity; return; }
  if (d.force !== 'calm' && !(d.force && m)) for (const s of data.side) if (n >= s.crew && s.cost <= d.money && r.rng.chance(s.odds)) { d.money -= s.cost; d.side.push({ id: s.id, at: r.rng.range(s.from[0], s.from[1]) * r.scale }); }
  if (!m) { d.begun = true; return; } d.at = r.rng.range(m.from[0], m.from[1]) * r.scale; r.w.log(0, `the director chose: ${m.id}`);
}
/** Sets one of them going. False if there was nobody for it. */
export function begin(r: Round, id: string): boolean {
  const n = crewOf(r), Z = data.zombie, V = data.revolt, own = id === r.story.force; // asked for by name: somebody aboard plays it
  switch (id) {
    case 'ratKing': { const l = r.w.map.areas.filter((a) => a.maint && !/^(rock|solar|yard)/.test(a.id)); for (const a of r.rng.shuffle(l)) { const at = floorIn(r.w, a.id, r.rng); if (!at) continue; const e = spawnBeast(r.w, 'ratKing', ...at); for (let i = 0; i < 3; i++) spawnBeast(r.w, 'mouse', at[0], at[1]); r.moment(`${e.body!.name}, king of the rats, moved in.`, true); r.w.happenings.push({ k: 'offer', kind: 'ratKing' }); return true; } return false; }
    case 'dragon': { const at = outside(r.w, r.rng), e = spawnBeast(r.w, 'dragon', ...at); r.w.sound('roar', at[0], at[1], 1, 60); r.moment(`${e.body!.name} the space dragon found the station.`, true); r.w.happenings.push({ k: 'offer', kind: 'dragon' }); return true; }
    case 'nukeops': return muster(r); case 'xenoborgs': case 'lateHive': return hive(r); case 'derelict': return derelict(r, doorstep(r), outside(r.w, r.rng), own);
    case 'cult': return found(r); case 'blob': return sprout(r); case 'reader': return awaken(r); case 'sworn': return swear(r); case 'rogue': return wakeUp(r); case 'pirates': return hail(r); case 'thief': return thieves(r); case 'ling': return lings(r); case 'wizard': case 'lateWizard': return wizard(r, id === 'wizard' || own); case 'clone': return clone(r, own); case 'skeleton': return skeleton(r, own); case 'ninja': return ninja(r, own); case 'spaceLing': return spaceLing(r, own);
    case 'revenant': { const at = outside(r.w, r.rng); spawnBeast(r.w, 'revenant', ...at); r.moment('Something cold drifted in from outside.', true); r.w.happenings.push({ k: 'offer', kind: 'revenant' }); return true; }
    case 'loneOp': if (!muster(r, true)) return false; r.w.happenings.push({ k: 'offer', kind: 'raider' }); return true;
    case 'traitor': r.activate(); return true;
    case 'sleepers': { const l = r.activate(1 + r.rng.int(2)); if (!l.length) return false; r.w.announce('Communications', data.say.sleepers, 'warn', 'sleepers'); if (r.w.alert === 'green') { r.w.alert = 'blue'; r.w.announce(`Alert level ${LEVELS.blue.name}`, LEVELS.blue.text, LEVELS.blue.tone as 'warn', 'alert:blue'); } r.moment('Head Office caught a message to sleeping agents.', true); return true; }
    case 'zombies': case 'outbreak': { const count = id === 'outbreak' ? 1 + r.rng.int(3) : Math.max(1, Math.min(Z.max, Math.floor(n / Z.each))), l = r.choose(count, 'zombies'); for (const e of l) { infect(r.w, e, r.rng.range(Z.grace[0], Z.grace[1]) * r.scale, true); r.join(e, 'infected', true); } if (l.length) r.plague = true; return l.length > 0; }
    case 'revolution': { const l = r.choose(Math.max(1, Math.min(V.max, Math.floor(n / V.each))), 'revolution'); for (const e of l) enlist(r, e); return l.length > 0; }
  }
  return false;
}
