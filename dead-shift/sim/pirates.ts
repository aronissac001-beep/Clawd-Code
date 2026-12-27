// Pirates. They ask first: whoever runs the station can pay them to fly on. If nobody does, they tie
// up and take what they can carry. The boat is the operatives' berth, and a haul is worth what cargo
// would have paid for it. Behaviour is ours; prices are SS14's.
import data from '../content/ours/visitors.json' with { type: 'json' };
import { worth } from './cargo.ts';
import { IS_DEAD, begin } from './life.ts';
import type { Craft } from './ops.ts';
import { bolt, onBoat, sail } from './ops.ts';
import type { Round } from './round.ts';
import { anyLook, cast } from './visitors.ts';
import type { Eid, Ent, World } from './world.ts';

const P = data.pirate, S = data.say;
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
/** Before the boat comes, `until` is when their patience runs out; `ask` is what they want. */
export interface Loot extends Craft { stage: 'asked' | 'here'; ask: number; until: number; own: Set<Eid>; bank: number; got: number; goal: number; been: boolean; beaten: boolean }
const alive = (e: Ent | undefined) => !!e?.body && e.body.life.state !== IS_DEAD && !e.body.life.zombie;
export const pirates = (r: Round) => [...r.teams.values()].filter((t) => t.k === 'pirate');
const total = (w: World) => Object.values(w.cargo.bank).reduce((a, b) => a + b, 0);

/** The message. What happens next is up to whoever has a communications console. */
export function hail(r: Round): boolean {
  const w = r.w; if (!w.map.raid || r.raid || r.hive || r.loot) return false; const ask = Math.round(Math.max(P.askLeast, total(w) * P.ask) / 100) * 100, wait = P.wait * r.scale;
  r.loot = { stage: 'asked', ask, until: r.now + wait, boat: 'away', due: 0, hold: 0, own: new Set(), bank: 0, got: 0, goal: 0, been: false, beaten: false };
  w.announce('Unknown vessel', fill(S.pirates, { n: ask, min: Math.round(wait / 60) }), 'warn', 'ransom'); r.moment(`Pirates asked for ${ask} credits.`, true); return true;
}
/** What the communications console says about it. */
export const demand = (r: Round | null | undefined) => (r?.loot?.stage === 'asked' ? { ask: r.loot.ask, left: Math.max(0, Math.ceil(r.loot.until - r.now)), have: total(r.w) } : undefined);
export function payOff(w: World, a: Ent, t: Ent): boolean {
  const r = w.round, q = r?.loot, no = (s: string) => { w.sound('deny', t.x, t.y, 0.5); w.tell(a.id, s, 'warn'); return false; }; if (!r || q?.stage !== 'asked') return no('Nobody answers.'); const have = total(w); if (have < q.ask) return no('The station does not have that much.');
  let left = q.ask; const l = Object.keys(w.cargo.bank); for (const k of l) { const n = Math.min(w.cargo.bank[k], Math.ceil((q.ask * w.cargo.bank[k]) / have), left); w.cargo.bank[k] -= n; left -= n; }
  r.loot = null; w.announce('Unknown vessel', S.paid, 'info', 'ransomPaid'); r.moment(`${w.nameOf(a)} paid the pirates ${q.ask} credits.`, true); w.log(a.id, `paid the pirates ${q.ask}`); w.touch(t); return true;
}
function land(r: Round, q: Loot) {
  const w = r.w, g = r.rng, m = w.map.raid!; if (r.raid || r.hive) { r.loot = null; return; } const n = w.crew().filter(alive).length; q.stage = 'here';
  for (const e of [...w.ents.values()]) if (!e.holder && onBoat(w, e) && (/^(NuclearBomb|NukeCodePaper)$/.test(e.p) || /^SuitStorage/.test(e.p))) { for (const i of [...(e.items ?? [])]) { const c = w.get(i); if (c) w.remove(c); } w.nukes.delete(e.id); w.remove(e); }
  const deck = m.cells.filter((k) => w.map.area[k] === m.area && !w.wall[k] && ![...w.on(k % w.w, Math.floor(k / w.w))].some((i) => { const e = w.get(i)!; return e.body || (!e.def.item && !e.def.seat); })), count = Math.max(P.least, Math.min(P.most, Math.floor(n / P.each) + 1)); q.goal = P.haul * count;
  for (let i = 0; i < count && deck.length; i++) {
    const k = deck.splice(g.int(deck.length), 1)[0], job = i ? 'Pirate' : 'PirateCaptain', e = w.spawnBody(`${i ? '' : 'Captain '}${g.pick(data.names.pirate[0])} ${g.pick(data.names.pirate[1])}`, job, anyLook(r), (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5); e.body!.guest = true;
    const bag = w.get(e.body!.slots.back); for (const p of ['Crowbar', 'Gauze', 'AccessBreaker', ...(i ? ['SpeedLoaderMagnum'] : [])]) { const it = w.create(p, e.x, e.y); if (!(bag && w.store(it, bag))) w.toFloor(it, e.x, e.y); }
    cast(r, e, 'pirate', [{ k: 'tally', what: 'loot', n: q.goal, hard: 1, text: `Get ${q.goal} credits' worth aboard your boat, between you.` }, { k: 'tally', what: 'home', n: 1, hard: 1, text: 'Cast off with it, and be aboard when you do.' }]); r.join(e, 'pirate'); w.happenings.push({ k: 'draft', from: 0, to: e.id });
  }
  for (const e of w.ents.values()) if (onBoat(w, e)) q.own.add(e.id); bolt(w, 'shut'); r.moment('Nobody paid, so the pirates came.', true); w.announce('Unknown vessel', S.refused, 'bad', 'pirates', m.atId); w.happenings.push({ k: 'offer', kind: 'pirate' });
}
/** What something is worth that they did not bring themselves. */
function value(w: World, q: Loot, e: Ent): number { let n = q.own.has(e.id) ? 0 : worth(w, e); for (const i of e.items ?? []) { const c = w.get(i); if (c) n += value(w, q, c) - (q.own.has(e.id) ? 0 : worth(w, c)); } return n; }
function haulOf(w: World, q: Loot): number {
  const m = w.map.raid!; let n = 0; for (const c of m.cells) { const k = c + (w.raidIn ? m.off : 0); if (w.map.area[k] !== m.area) continue; for (const i of w.on(k % w.w, Math.floor(k / w.w))) { const e = w.get(i)!; if (e.def.door) continue; if (e.body) { if (w.round!.teams.get(e.id)?.k === 'pirate') for (const s of [...e.body.hands, ...Object.values(e.body.slots)]) { const c = w.get(s); if (c) n += value(w, q, c); } } else if (e.locker || e.def.item || e.def.price) n += value(w, q, e); } } return Math.round(n);
}
export function lootTick(r: Round) {
  const w = r.w, q = r.loot; if (!q) return; if (q.stage === 'asked') { if (r.now >= q.until) land(r, q); return; }
  if (q.due) { sail(r, q, ['The pirates tied up at the ', 'The pirates cast off.']); if (q.boat === 'docked') q.been = true; if (q.boat === 'away' && q.been && !q.due) { q.got = haulOf(w, q) + q.bank; if (q.got > 0) r.moment(fill(S.loot, { n: q.got }), true); } }
  if (w.tick % 40 < 20) q.got = haulOf(w, q) + q.bank;
  const all = pirates(r); for (const t of all) { const o = r.roles.get(t.id), e = w.get(t.id); if (!o) continue; o.tally.loot = q.got; o.tally.home = q.been && q.boat === 'away' && alive(e) && onBoat(w, e!) ? 1 : 0; }
  if (!q.beaten && all.length && !all.some((t) => alive(w.get(t.id)))) { q.beaten = true; r.moment('The last of the pirates fell.', true); }
}
/** Emptying the accounts takes a cargo computer, half a minute and a good deal of noise. */
export const canDrain = (w: World, a: Ent, t: Ent) => /^ComputerCargo/.test(t.p) && w.round?.teams.get(a.id)?.k === 'pirate';
export function drain(w: World, a: Ent, t: Ent): boolean {
  if (!canDrain(w, a, t)) return false; const q = w.round!.loot; if (!q) return false; if (t.powered === false || t.broken) { w.tell(a.id, 'It has no power.', 'warn'); return false; } if (total(w) < 1) { w.tell(a.id, 'There is nothing left in there.', 'warn'); return false; }
  w.sound('alarm', t.x, t.y, 0.8, 16); return begin(w, a, 'Emptying the accounts', P.drain, () => { let n = 0; for (const k of Object.keys(w.cargo.bank)) { const c = Math.floor(w.cargo.bank[k] * P.take); w.cargo.bank[k] -= c; n += c; } q.bank += n; q.got += n; w.touch(t); w.sound('machine_done', t.x, t.y, 0.8, 9); w.tell(a.id, `${n} credits, and nobody had to be shouted at.`); w.log(a.id, `drained ${n} from the accounts`); w.round!.moment(fill(S.drain, { n }), true); }, t.id);
}
/** How it went, for the end of the shift. */
export function lootOutcome(r: Round): { head: string; text: string } | null { const q = r.loot; if (!q || q.stage !== 'here') return null; const left = pirates(r).filter((t) => alive(r.w.get(t.id))).length, n = pirates(r).length; return { head: q.been && q.boat === 'away' && q.got >= q.goal ? 'The pirates got away with it' : !left ? 'The pirates were stopped' : 'The pirates left with less than they came for', text: `${q.got} credits' worth taken, of the ${q.goal} they wanted. ${left} of ${n} pirates lived.` }; }
