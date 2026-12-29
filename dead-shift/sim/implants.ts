// Small things under the skin. Those that do something when asked appear among the wearer's other
// tricks; those that wait for the wearer to die are looked at once a second.
import looks from '../content/ours/looks.json' with { type: 'json' };
import names from '../content/ours/names.json' with { type: 'json' };
import data from '../content/ours/visitors.json' with { type: 'json' };
import D from '../content/ours/contraband.json' with { type: 'json' };
import { clean } from './actions.ts';
import { manifest } from './allies.ts';
import { PRECIOUS, explode, prime, pulse } from './blast.ts';
import { GIFTS, endow, whisk } from './gifts.ts';
import type { Gifts } from './gifts.ts';
import { IS_DEAD, die } from './life.ts';
import { shieldGoesIn } from './revolt.ts';
import type { Ent, Look, World } from './world.ts';

const M = data.implants as Record<string, { gift?: string; n: number; said: string }>;
export const planted = (id: string) => Object.values(M).some((m) => m.gift === id);
/** It goes in. Returns what they are told. */
export function settle(w: World, t: Ent, kind: string): string {
  if (kind === 'MindShieldImplant') return shieldGoesIn(w, t); const m = M[kind], b = t.body!, own = (b.implants ??= {}); own[kind] = (own[kind] ?? 0) + (m?.n ?? 1);
  if (m?.gift) { const g = b.gifts ?? endow(w, t, 'implant'); if (!g.has.includes(m.gift)) g.has.push(m.gift); g.level[m.gift] = 1; } if (kind === 'MicroBombImplant' || kind === 'DeathAcidifierImplant') w.wired.add(t.id); if (kind === 'MacroBombImplant' || kind === 'DeathRattleImplant') w.wired.add(t.id); if (kind === 'StorageImplant' && !b.slots._pouch) w.put(w.create('ImplantPouch', t.x, t.y), t, '_pouch'); if (kind === 'VoiceMaskImplant' && !b.slots._mask) w.put(w.create('ImplantMask', t.x, t.y), t, '_mask'); return m?.said ?? 'Something small is in there now.';
}
/** Sets one off. */
export function trigger(w: World, a: Ent, g: Gifts, id: string, no: (s: string) => boolean): boolean {
  const kind = Object.keys(M).find((k) => M[k].gift === id)!, b = a.body!, own = b.implants ?? {}; if (!own[kind]) return no('There is nothing left in it.');
  if (id === 'fuse' || id === 'melt') { if ((g.ready.sure ?? 0) < w.tick) { g.ready.sure = w.ticks(5); return no('This is the end of you, and of whatever you carry. Tap again if you mean it.'); } b.life.byId = 0; b.life.by = ''; b.life.dmg.Blunt = (b.life.dmg.Blunt ?? 0) + 400; die(w, a); spent(w, a); return true; }
  if (id === 'scram') { const [lo, hi] = GIFTS.scram.last as number[], l: [number, number][] = []; for (let i = 0; i < 400 && !l.length; i++) { const r = w.rng.range(lo, hi), t = w.rng.range(0, 6.28), x = Math.floor(a.x + Math.cos(t) * r), y = Math.floor(a.y + Math.sin(t) * r); if (w.inside(x, y) && w.floorAt(x, y) && !w.blocked(x, y) && !w.doorAt(x, y) && w.areaAt(x, y)) l.push([x + 0.5, y + 0.5]); } if (!l.length) return no('It clicks. Nothing happens.'); w.sound('blink', a.x, a.y, 0.9, 12); whisk(w, a, ...l[0]); w.sound('blink', a.x, a.y, 0.9, 12); }
  if (id === 'guardian') return manifest(w, a, g) || no('There is nobody there.');
  if (id === 'pouch' || id === 'mask') { const t = w.get(b.slots[id === 'pouch' ? '_pouch' : '_mask']); if (!t) return no('It is empty.'); b.ui = t.id; w.sound('rustle', a.x, a.y, 0.2, 2); return true; }
  if (id === 'glow') { g.on.glow = !g.on.glow; const old = w.get(b.slots._glow); if (old) w.remove(old); if (g.on.glow) { const t = w.create('ImplantLight', a.x, a.y); t.on = true; w.put(t, a, '_glow'); } b.lookVer++; b.invVer++; return true; }
  if (id === 'honk' || id === 'trombone') { w.sound(id === 'honk' ? 'horn' : 'tune_reed', a.x, a.y, 1, 14); return true; }
  if (id === 'macro') { if ((g.ready.sure ?? 0) < w.tick) { g.ready.sure = w.ticks(5); return no('Seven seconds, and then a very large hole. Tap again if you mean it.'); } b.life.byId = 0; w.sound('countdown', a.x, a.y, 1, 20); const t = w.create('MacroCharge', a.x, a.y); w.put(t, a, '_macro'); prime(w, t, a, D.macro.sec); }
  if (id === 'pulse') pulse(w, a.x, a.y, 2.75, 50000, 10, a.id);
  if (id === 'scramble') { const r = w.rng, body = r.chance(0.5) ? 'm' as const : 'f' as const, look: Look = { body, skin: r.pick(looks.skin), hair: r.pick(body === 'm' ? looks.hair_m : looks.hair_f), hairColor: r.pick(looks.hairColor), beard: body === 'm' && r.chance(0.35) ? r.pick(looks.beard.slice(1)) : '', eyes: r.pick(looks.eyes) }, name = `${r.pick(body === 'm' ? names.first_m : names.first_f)} ${r.pick(names.last)}`; b.guise = { name, look }; b.lookVer++; w.tell(a.id, `Your face is not your own any more. It belongs to a ${name}, who does not exist. Your ID still says who you were.`); }
  if (--own[kind] <= 0) { delete own[kind]; g.has = g.has.filter((h) => h !== id); if (g.kind === 'implant' && !g.has.length) { b.gifts = undefined; w.gifted.delete(a.id); } } else w.tell(a.id, `${own[kind]} left in it.`); w.log(a.id, `set off an implant: ${GIFTS[id].name}`); return true;
}
/** Whoever wears one of these takes everything with them. The things nobody may lose are left on the floor. */
function spent(w: World, e: Ent) {
  const b = e.body!, own = b.implants ?? {}, bomb = own.MicroBombImplant; if (own.MacroBombImplant) { delete own.MacroBombImplant; const t = w.create('MacroCharge', e.x, e.y); w.put(t, e, '_macro'); prime(w, t, e, D.macro.sec); w.sound('countdown', e.x, e.y, 1, 20); } if (!bomb && !own.DeathAcidifierImplant) return; w.wired.delete(e.id); delete own.MicroBombImplant; delete own.DeathAcidifierImplant;
  const o = w.where(e), x = o.x, y = o.y, lose = (t: Ent) => { for (const i of [...(t.items ?? [])]) { const q = w.get(i); if (q) lose(q); } if (PRECIOUS.test(t.p)) w.toFloor(t, x, y); else w.remove(t); }; for (const i of [...b.hands, ...Object.values(b.slots)]) { const t = w.get(i); if (t) lose(t); }
  b.ash = true; b.inside = -1; b.lookVer++; b.invVer++; if (bomb) explode(w, x, y, { type: 'MicroBomb', total: 120, slope: 5, max: 30, vacuum: false }, e); else { w.sound('sear', x, y, 0.9, 10); w.create('Ash', x, y); } w.round?.moment(`${b.name} left nothing behind.`);
}
export function implantTick(w: World) { for (const i of [...w.wired]) { const e = w.get(i); if (!e?.body) w.wired.delete(i); else { rattle(w, e); if (e.body.life.state === IS_DEAD && !e.body.ash) spent(w, e); } } }
/** Tells the rest of them, over their own channel. */
function rattle(w: World, e: Ent) { const b = e.body!, l = b.life, own = b.implants; if (!own?.DeathRattleImplant) return; const now = l.state; if (now && now !== (own.told ?? 0)) w.radio('Syndicate', (now === IS_DEAD ? D.rattle.dead : D.rattle.crit).replace('{who}', b.name).replace('{where}', w.areaAt(w.where(e).x, w.where(e).y)?.name ?? 'open space'), 'Death rattle'); own.told = now; }
/** Whoever they say they are. */
export const maskPanel = (w: World, e: Ent, a?: Ent): object | null => (e.p !== 'ImplantMask' ? null : { kind: 'desk', title: 'Somebody else', note: a?.body?.guise ? `You pass for ${a.body.guise.name}.` : 'You sound and pass for yourself.', ask: { do: 'pose', label: 'Name to go by', go: 'Be them', max: 30 }, btns: a?.body?.guise ? [['pose', 0, '', 'Be yourself', 0]] : [] });
export function maskRun(w: World, a: Ent, t: Ent, what: string, s: string): boolean | null { if (t.p !== 'ImplantMask' || what !== 'pose') return null; const b = a.body!, name = clean(s, 30); b.guise = name && name !== b.name ? { name, look: b.guise?.look ?? { ...b.look } } : undefined; b.lookVer++; w.touch(t); w.log(a.id, name ? `now passes for ${name}` : 'stopped pretending'); return true; }

// ---- the power sink ----------------------------------------------------------------------------
/** What it can swallow a second, and what it holds: SS14's. */
export const SINK = { draw: 10_000_000, full: 250_000_000 };
export const sinks = (w: World): Ent[] => [...w.sinks].map((i) => w.get(i)).filter((e): e is Ent => { return !!e && !e.pulledBy; });
export function sinkGets(w: World, e: Ent, got: number) {
  const on = got > 1; if (!!e.on !== on) { e.on = on; w.touch(e); if (on) w.sound('machine_start', e.x, e.y, 0.7, 10); } if (!on) return; const was = (e.charge ?? 0) / SINK.full; e.charge = Math.min(SINK.full, (e.charge ?? 0) + got * data.sink.scale); e.work = got; const now = e.charge / SINK.full; if (w.tick % 80 < 20) w.sound('hum', e.x, e.y, 0.5, 9);
  if (was < 0.7 && now >= 0.7) { const a = w.areaAt(e.x, e.y); w.announce('Station sensors', data.sink.say.replace('{where}', a?.name ?? 'the station'), 'bad', 'sink', a?.id); } for (const t of [0.8, 0.9, 0.95, 0.98]) if (was < t && now >= t) w.sound('sparks', e.x, e.y, 1, 22);
  if (now >= 1) { const x = e.x, y = e.y, by = w.get(e.level ?? 0); w.sinks.delete(e.id); w.remove(e); explode(w, x, y, { type: 'PowerSink', total: 2000, slope: 4, max: 20, vacuum: true }, by); w.round?.moment('A power sink burst.', true); }
}
