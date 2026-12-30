// Chemistry: mixing, heating, what drugs do in the blood, needles, pills, smoke and the cryo pod.
// Every recipe and effect comes from content/generated/kitchen.json, which is SS14's data.
import { cure } from './zombie.ts';
import { KITCHEN, PROTOS, TOUCH, some } from './content.ts';
import type { Fx, Reaction } from './content.ts';
import type { Ent, World } from './world.ts';
import { begin, heal, hurtBody, putOut, setAlight } from './life.ts';
import type { Life } from './life.ts';
import { handOver, pourInto, put, spill, volume } from './food.ts';
import type { Soln } from './food.ts';
import { scatter } from './systems.ts';
import { explode, pulse } from './blast.ts';
import { GASES, G, R } from './gas.ts';
import { TICK_RATE } from './move.ts';

const ROOM = 293.15, BODY_HEAT = 3000 * 70, MOST = 250;
const no = (w: World, a: Ent, t: string) => { w.tell(a.id, t, 'warn'); return false; };
export const changed = (w: World, e: Ent) => { w.touch(e); const o = w.owner(e); if (o.body) { o.body.invVer++; o.body.lookVer++; } };
export const isMixer = (p: string) => /^(Booze|Soda|Chem)Dispenser/.test(p);
/** Something liquid can be poured in and out of. */
export const isCup = (e: Ent | undefined) => !!e?.soln && !e.def.oven && !e.def.needle && !e.def.inject && !e.def.pill && !/^(Hydro|Puddle|Smoke|Foam|ChemMaster|CryoPod)/.test(e.p) && (!!e.def.food?.keep || !e.def.food);
const heatOf = (s: Soln) => { let n = 0; for (const k in s) n += s[k] * (KITCHEN.reagents[k]?.heat ?? 1); return n; };
/** Pours from one vessel to another, with the heat that goes along. */
export function pour2(from: Ent, to: Ent, n: number): number {
  const a = from.temp ?? ROOM, b = to.temp ?? ROOM, had = heatOf(to.soln!), moved = pourInto(from.soln!, to.soln!, n), all = heatOf(to.soln!);
  if (Math.abs(a - b) > 0.1 && all > 0) to.temp = (b * had + a * (all - had)) / all; if (!volume(from.soln)) from.temp = undefined; return moved;
}

// ---- reactions ---------------------------------------------------------------------
/** By an ingredient each one cannot do without, so a glass of water does not read the whole book. */
const BOOK = new Map<string, Reaction[]>(); for (const r of KITCHEN.reactions) { const k = Object.keys(r.from)[0]; let l = BOOK.get(k); if (!l) BOOK.set(k, (l = [])); l.push(r); }
const size = (r: Reaction) => Object.keys(r.from).length;
/** Runs every mixture that can happen at this heat, the most pressing first. */
export function react(w: World, e: Ent, mix?: Reaction['mix']) {
  const s = e.soln!;
  for (let i = 0; i < 12; i++) {
    let best: Reaction | null = null, times = 0; const t = e.temp ?? ROOM;
    for (const key in s) for (const r of BOOK.get(key) ?? []) {
      if ((r.mix && r.mix !== mix) || (r.min && t < r.min) || (r.max && t > r.max)) continue; let n = Infinity;
      for (const k in r.from) { const have = s[k] ?? 0; if (r.cat?.includes(k)) { if (have < r.from[k] * 0.01) { n = 0; break; } continue; } n = Math.min(n, have / r.from[k]); if (n <= 0) break; }
      if (r.spawn) n = Math.floor(n + 1e-6);
      if (n > 0.01 && n < Infinity && (!best || (r.rank ?? 0) > (best.rank ?? 0) || ((r.rank ?? 0) === (best.rank ?? 0) && size(r) > size(best)))) { best = r; times = n; }
    }
    if (!best) return;
    for (const k in best.from) if (!best.cat?.includes(k)) put(s, k, -best.from[k] * times); for (const k in best.to) put(s, k, best.to[k] * times);
    const o = w.owner(e), who = o.body ? o : w.get(e.touchedBy ?? 0);
    if (best.spawn) { for (let j = 0; j < Math.min(20, times); j++) w.create(best.spawn, ...scatter(w, o.x, o.y, 0.25)); w.sound('drop', o.x, o.y, 0.5, 6); }
    if (best.warm) e.temp = t + (best.warm * times) / Math.max(1, heatOf(s));
    if (best.gas) { const g = GASES.indexOf(best.gas as never), k = w.at(Math.floor(o.x), Math.floor(o.y)); if (g >= 0 && w.gas.open[k]) w.gas.moles[k * G + g] += (times * best.mult!) / 2; }
    if (best.emp) pulse(w, o.x, o.y, Math.min(10, times / 7), 50000, 15, who?.id ?? 0);
    if (best.flash) { w.sound('spark', o.x, o.y, 1, 14); for (const id of w.bodies) { const b = w.get(id)!; if (Math.hypot(b.x - o.x, b.y - o.y) < Math.min(7, times / 5 + 1) && !b.body!.life.state && !w.get(b.body!.slots.eyes)?.def.flashproof) { b.body!.life.dazed = w.ticks(6); w.tell(b.id, 'A blinding flash!', 'warn'); } } }
    if (best.cloud) { const q = { ...s }; for (const k in s) delete s[k]; e.temp = undefined; changed(w, e); cloud(w, o.x, o.y, best.cloud, q, times, best.secs ?? 10); w.log(who?.id ?? 0, `set off ${best.cloud.toLowerCase()} in a ${e.def.name}`); return; }
    if (best.boom) { const b = best.boom, { x, y } = o; changed(w, e); w.log(who?.id ?? 0, `blew up a ${e.def.name}`); explode(w, x, y, { type: b.type, total: Math.min(b.total, times * b.per), slope: b.slope, max: b.max, vacuum: true }, who); return; }
  }
}

// ---- on the skin ---------------------------------------------------------------------
/** The most anybody can throw over somebody in one go, as in SS14. */
const SPLASH = 20;
/** Something open with something in it, that will pour out when swung. */
export const sloshes = (e: Ent | undefined): e is Ent => isCup(e) && !e!.def.tool && !e!.def.gun && !e!.def.squirt && !!e!.def.item && volume(e!.soln) > 0.05;
/** So much of a mixture lands on somebody: acid burns, water puts them out, fuel waits for a flame. What does not soak in ends up on the floor. */
export function splash(w: World, t: Ent, s: Soln, by?: Ent) {
  const l = t.body!.life, say = (x: string) => w.happenings.push({ k: 'emote', who: t.id, name: w.nameOf(t), text: x, x: t.x, y: t.y }), bad: Soln = {}; let loud = '', wet = false;
  if (!t.body!.inside) for (const k in s) for (const q of TOUCH[k] ?? []) {
    if (!fits(q, l, s[k]) || (q.p && !w.rng.chance(q.p))) continue; const v = (q.v ?? 0) * s[k];
    if (q.d) { for (const d in q.d) if (d !== 'Holy') bad[d] = (bad[d] ?? 0) + q.d[d] * s[k]; continue; }
    if (q.k === 'fuel') l.fire = Math.min(10, l.fire + v); else if (q.k === 'ignite') setAlight(w, t, 1); else if (q.k === 'douse') wet = true; else if (q.k === 'bleed') l.bleed = Math.max(0, l.bleed + v);
    else if (q.k === 'heat') l.temp = Math.max(2.7, l.temp + v / BODY_HEAT); else if (q.k === 'emote') loud = FEEL[q.say as string] ?? loud; else if (q.k === 'feel') w.tell(t.id, w.rng.pick(q.say as string[]), 'warn');
  }
  if (wet) { if (l.burning) putOut(w, t); else l.fire = 0; } if (volume(bad)) { const got = hurtBody(w, t, bad, { by }); if (got > 1) w.tell(t.id, 'It burns!', 'warn'); if (got > 0 && loud && !l.state) say(loud); }
  spill(w, t.x, t.y, s);
}
const names = (s: Soln) => Object.keys(s).filter((k) => s[k] > 0.05).map((k) => KITCHEN.reagents[k]?.name.toLowerCase() ?? k).join(', ');
/** Swung at somebody: what is in it goes over them instead of the glass. */
export function douseWith(w: World, a: Ent, t: Ent, it: Ent) {
  const s: Soln = {}; pourInto(it.soln!, s, Math.min(SPLASH, volume(it.soln))); changed(w, it); w.sound('splash', t.x, t.y, 0.8, 10); w.happenings.push({ k: 'emote', who: a.id, name: w.nameOf(a), text: `splashes something from ${some(1, it.def.name, true)} over ${w.nameOf(t)}.`, x: a.x, y: a.y });
  w.log(a.id, `splashed ${t.body!.name} with ${names(s)}`); splash(w, t, s, a);
}
/** Thrown, it empties itself where it comes down, and whoever stands there gets some of it. */
export function burstOpen(w: World, it: Ent, by?: Ent) {
  const all = it.soln!; it.soln = {}; w.sound('splash', it.x, it.y, 0.8, 10); if (by) w.log(by.id, `threw a ${it.def.name} of ${names(all)}`); const total = volume(all);
  for (const t of [...w.near(it.x, it.y, 1)]) { if (!t.body || t.body.inside || t.body.eye) continue; const s: Soln = {}; pourInto(all, s, total * w.rng.range(0.05, 0.3)); w.tell(t.id, `The ${it.def.name} spills over you.`, 'warn'); splash(w, t, s, by); }
  spill(w, it.x, it.y, all); w.touch(it);
}
/** A spray bottle, pointed at something. */
export function squirt(w: World, a: Ent, it: Ent, ang: number): boolean {
  const { n, far } = it.def.squirt!, s: Soln = {}; if (volume(it.soln) < 0.05) { w.tell(a.id, 'It is empty.'); return false; } pourInto(it.soln!, s, n); changed(w, it); w.sound('spray', a.x, a.y, 0.6, 9); w.happenings.push({ k: 'shot', x: a.x, y: a.y, a: ang, d: far, kind: 4 });
  let hit: Ent | undefined, at = 0.4; for (; at < far && !hit; at += 0.3) { const x = a.x + Math.cos(ang) * at, y = a.y + Math.sin(ang) * at; if (w.wallAt(Math.floor(x), Math.floor(y)) || ((d) => d && d.door!.state !== 2)(w.doorAt(Math.floor(x), Math.floor(y)))) break; if ((s.Water ?? 0) > 4) w.gas.douse(w.at(Math.floor(x), Math.floor(y))); hit = [...w.near(x, y, 0.45)].find((t) => t.body && t !== a && !t.body.inside && !t.body.eye); }
  if (hit) { w.log(a.id, `sprayed ${hit.body!.name} with ${names(s)}`); splash(w, hit, s, a); } else spill(w, a.x + Math.cos(ang) * (at - 0.35), a.y + Math.sin(ang) * (at - 0.35), s); return true;
}

// ---- smoke and foam -----------------------------------------------------------------
/** Spreads a mixture out over the floor as smoke: one tile for every 2.5 units that reacted, everyone in it breathes a share. */
export function cloud(w: World, x: number, y: number, kind: string, s: Soln, units: number, secs: number) {
  const first = w.at(Math.floor(x), Math.floor(y)), most = Math.max(1, Math.min(60, Math.ceil(units / 2.5))), seen = new Set([first]), open = [first], spots: number[] = [];
  while (open.length && spots.length < most) { const k = open.shift()!; spots.push(k); for (const d of [1, -1, w.w, -w.w]) { const n = k + d, nx = n % w.w, ny = Math.floor(n / w.w); if (!seen.has(n) && w.inside(nx, ny) && !w.wallAt(nx, ny) && w.floorAt(nx, ny) && !(w.doorAt(nx, ny) && w.doorAt(nx, ny)!.door!.state !== 2)) { seen.add(n); open.push(n); } } }
  w.sound(kind === 'Foam' ? 'spray' : 'smoke', x, y, 1, 14);
  for (const k of spots) { const e = w.create(kind, (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5); e.still = true; e.soln = {}; for (const r in s) e.soln[r] = s[r] / spots.length; e.busyUntil = w.ticks(secs + w.rng.range(0, 2)); w.clouds.add(e.id); if (kind === 'Smoke') w.haze(k, 1); }
}
function smokeTick(w: World) {
  for (const id of w.clouds) {
    const c = w.get(id); if (!c || c.busyUntil! <= w.tick) { w.clouds.delete(id); if (c) { if (c.p === 'Foam') spill(w, c.x, c.y, { ...c.soln, Water: 5 }); else if (c.p === 'Smoke') w.haze(w.at(Math.floor(c.x), Math.floor(c.y)), -1); w.remove(c); } continue; }
    for (const b of w.near(c.x, c.y, 0.75)) { if (!b.body || b.body.life.state === 2) continue; const l = b.body.life, breath = c.p === 'Foam' || !(l.internals || w.get(b.body.slots.mask)?.def.breath); if (!breath || volume(c.soln) < 0.05) continue; pourInto(c.soln!, l.chem, Math.max(0.5, volume(c.soln) / 8)); if (c.p === 'Foam' && w.rng.chance(0.25) && !w.get(b.body.slots.shoes)?.def.noSlip) w.fall(b, 2); }
  }
}

// ---- in the blood ------------------------------------------------------------------------
const KINDS: Record<string, string[]> = { Brute: ['Blunt', 'Slash', 'Piercing'], Burn: ['Heat', 'Shock', 'Cold', 'Caustic'], Airloss: ['Asphyxiation', 'Bloodloss'], Toxin: ['Poison', 'Radiation'] };
const FEEL: Record<string, string> = { Scream: 'screams!', Cough: 'coughs.', Yawn: 'yawns.', Gasp: 'gasps!', Laugh: 'laughs.', Sneeze: 'sneezes.', Crying: 'cries.', Honk: 'honks.', Weh: 'wehs!' };
const fits = (f: Fx, l: Life, had: number) => had >= (f.min ?? 0) && had <= (f.max ?? Infinity) && (!f.crit || l.state === 1) && (!f.temp || (l.temp >= f.temp[0] && l.temp <= f.temp[1])) && (f.with ?? []).every(([k, lo, hi]) => { const n = l.chem[k] ?? 0; return n >= lo && n <= hi; });
/** Once a second: what is in the stomach seeps into the blood, and the blood works it off. */
export function metabolise(w: World, e: Ent, l: Life, flag: (a: string, on: boolean) => void) {
  for (const k of Object.keys(l.gut)) if (KITCHEN.reagents[k]?.fx) { const n = Math.min(1, l.gut[k], MOST - volume(l.chem)); if (n > 0) { put(l.gut, k, -n); put(l.chem, k, n); } }
  l.quick = 1; const say = (t: string) => w.happenings.push({ k: 'emote', who: e.id, name: w.nameOf(e), text: t, x: e.x, y: e.y });
  for (const k of Object.keys(l.chem)) {
    const r = KITCHEN.reagents[k], had = l.chem[k] ?? 0; if (!r?.fx || had <= 0) { delete l.chem[k]; continue; }
    const n = Math.min(r.rate ?? 0.5, had), f = n / (r.rate ?? 0.5);
    for (const q of r.fx) {
      if (!fits(q, l, had) || (q.p && !w.rng.chance(q.p))) continue; const v = (q.v ?? 0) * f;
      if (q.g) {
        for (const kind in q.g) {
          const types = KINDS[kind] ?? [kind]; let left = Math.abs(q.g[kind] * f); if (q.g[kind] > 0) { hurtBody(w, e, Object.fromEntries(types.map((t) => [t, left / types.length])), { armour: false, quiet: true }); continue; }
          for (let i = 0; i < types.length && left > 1e-3; i++) { const on = types.filter((t) => (l.dmg[t] ?? 0) > 0); if (!on.length) break; const each = left / on.length; for (const t of on) { const n = Math.min(each, l.dmg[t]); heal(w, e, { [t]: -n }); left -= n; } }
        } continue;
      }
      if (q.d) { const good: Soln = {}, bad: Soln = {}; for (const d in q.d) (q.d[d] < 0 ? good : bad)[d] = q.d[d] * f; heal(w, e, good); if (Object.keys(bad).length) hurtBody(w, e, bad, { armour: false, quiet: true }); continue; }
      switch (q.k) {
        case 'bleed': l.bleed = Math.max(0, l.bleed + v); break; case 'blood': l.blood = Math.max(0, Math.min(600, l.blood + v)); break;
        case 'heat': l.temp = Math.max(2.7, l.temp + v / BODY_HEAT); break; case 'adjust': put(l.chem, q.to!, v); break;
        case 'speed': l.quick *= q.v!; break; case 'oxygen': l.breath = Math.max(-2, Math.min(5, l.breath + v)); break;
        case 'vomit': vomit(w, e); break; case 'cure': cure(w, e, q.v === 2); break; case 'drunk': l.drunk = Math.max(0, Math.min(300, l.drunk + (q.v! < 0 ? v : 1 + 0.3 * v))); break;
        case 'fuel': l.fire = Math.min(10, l.fire + v); break; case 'ignite': setAlight(w, e, 1); break; case 'douse': putOut(w, e); break;
        case 'stam': l.stam = Math.min(120, l.stam + v); l.stamAt = w.tick; if (l.stam >= 100) w.fall(e, 5); break;
        case 'shock': w.fall(e, 2); w.sound('spark', e.x, e.y, 0.7); break;
        case 'stun': if (v < 0) e.body!.downUntil = Math.max(0, e.body!.downUntil - w.ticks(-v) + w.tick * 0); else w.fall(e, q.v!); break;
        case 'sleep': if (v < 0) l.asleep = 0; else { l.asleep = w.ticks(q.v!); w.fall(e, q.v!); } break;
        case 'drowsy': l.drowsy = Math.max(0, l.drowsy + q.v!); break; case 'mute': l.mute = w.ticks(q.v!); break;
        case 'rainbow': l.trip = Math.max(l.trip, w.ticks(q.v! + 2)); break; case 'blind': l.dazed = w.ticks(q.v!); break; case 'numb': l.numb = w.ticks(q.v! + 1); break;
        case 'emote': if (w.rng.chance(0.3)) say(FEEL[q.say as string] ?? 'shudders.'); break;
        case 'feel': if (w.rng.chance(q.p ? 1 : 0.05)) { const t = w.rng.pick(q.say as string[]); if (!/[{$]/.test(t)) w.tell(e.id, t); } break;
      }
    }
    if ((l.chem[k] ?? 0) > 0) put(l.chem, k, -n);
  }
  if (l.drowsy > 0) { l.drowsy -= 1; if (!l.state && l.asleep <= w.tick && w.rng.chance(0.03)) { say('nods off for a moment.'); l.asleep = w.ticks(3); w.fall(e, 3); } }
  flag('drowsy', l.drowsy > 0); flag('trip', l.trip > w.tick); flag('dazed', l.dazed > w.tick);
}
export function vomit(w: World, e: Ent) {
  const l = e.body!.life, out: Soln = { Vomit: 5 }; if (l.state === 2) return; pourInto(l.gut, out, volume(l.gut)); pourInto(l.chem, out, volume(l.chem) * 0.1); l.food = Math.max(0, l.food - 40); l.water = Math.max(0, l.water - 40);
  if (!KITCHEN.reagents.Vomit) delete out.Vomit; spill(w, e.x, e.y, out); w.sound('splat', e.x, e.y, 0.8, 9); e.body!.life.stam = Math.min(90, l.stam + 10); w.happenings.push({ k: 'emote', who: e.id, name: w.nameOf(e), text: 'is violently sick.', x: e.x, y: e.y });
}

// ---- needles ----------------------------------------------------------------------------
export const doseOf = (it: Ent) => Math.min(it.level ?? it.def.needle!.take.at(-1)!, it.def.soln!.max);
/** Syringe or hypospray on a container: fills up, or empties out when it is already full. */
export function draw(w: World, a: Ent, t: Ent, it: Ent): boolean {
  const room = it.def.soln!.max - volume(it.soln), to = t.def.soln?.max ? t.def.soln.max - volume(t.soln) : 0;
  if (room > 0.01 && volume(t.soln)) { const n = pour2(t, it, room); w.tell(a.id, `${Math.round(n)} units drawn up.`); }
  else if (volume(it.soln) && to > 0.01) { const n = pour2(it, t, Math.min(doseOf(it), to)); w.tell(a.id, `${Math.round(n)} units put in.`); t.touchedBy = a.id; react(w, t); }
  else return no(w, a, volume(it.soln) ? `The ${t.def.name} is full.` : `The ${t.def.name} is empty.`);
  w.sound('slosh', a.x, a.y, 0.25, 4); react(w, it); changed(w, t); changed(w, it); return true;
}
/** Into a person's blood, or a sample of theirs back out. */
export function prick(w: World, a: Ent, t: Ent, it: Ent): boolean {
  const l = t.body!.life, n = it.def.needle!, who = t === a ? 'yourself' : w.nameOf(t), have = volume(it.soln);
  if (!have && !n.wait) return no(w, a, `The ${it.def.name} is empty.`); if ((l.state === 2 || l.zombie) && have) return no(w, a, 'It is too late for that.');
  const amount = have ? Math.min(doseOf(it), have) : Math.min(doseOf(it), it.def.soln!.max), sec = n.wait ? n.wait * (t === a || l.state || t.body!.downUntil > w.tick ? 0.5 : 1) + n.per * Math.max(0, amount - 5) : 0.15;
  if (have && t !== a && n.wait) w.tell(t.id, `${w.nameOf(a)} is trying to inject you!`, 'warn');
  return begin(w, a, have ? `Injecting ${who}` : `Drawing blood from ${who}`, sec, () => {
    if (!w.get(it.id) || !it.soln) return;
    if (have) { const what = mainOf(it.soln), m = pourInto(it.soln, l.chem, Math.min(amount, MOST - volume(l.chem))); w.tell(t.id, 'You feel a tiny prick.'); w.log(a.id, `injected ${t.body!.name} with ${Math.round(m)}u from a ${it.def.name} (${what})`); }
    else { const f = amount / Math.max(1, l.blood + volume(l.chem)); l.blood = Math.max(0, l.blood - amount); put(it.soln, l.zombie ? 'ZombieBlood' : 'Blood', amount); for (const k in l.chem) { const q = l.chem[k] * Math.min(1, f * 20); put(it.soln, k, q * 0.05); } w.log(a.id, `drew blood from ${t.body!.name}`); }
    w.sound('hiss', t.x, t.y, 0.3, 5); changed(w, it);
  }, t.id);
}
export const mainOf = (s: Soln | undefined) => { let b = '', n = 0; for (const k in s) if (s[k] > n) { n = s[k]; b = k; } return KITCHEN.reagents[b]?.name ?? 'nothing'; };
/** What is in it, for eyes, machines and scanners allowed to know. */
export const listOf = (s: Soln | undefined) => Object.entries(s ?? {}).filter(([, v]) => v > 0.05).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, KITCHEN.reagents[k]?.name ?? k, KITCHEN.reagents[k]?.color ?? '#fff', Math.round(v * 10) / 10]);

// ---- the bench --------------------------------------------------------------------------
const BENCH = /^(ChemMaster|ChemistryHotplate|CryoPod)/, PILL = 20;
/** Setting a beaker on a machine that takes one, or lifting it off. */
export function bench(w: World, a: Ent, t: Ent, held: Ent | undefined): boolean | null {
  if (!BENCH.test(t.p)) return null; const cup = w.get(t.items?.[0] ?? 0), plate = /Hotplate/.test(t.p);
  if (isCup(held)) { if (cup) return no(w, a, `There is already a ${cup.def.name} in it.`); w.put(held!, t, 'store'); w.sound('mag_in', t.x, t.y, 0.4, 5); w.touch(t); if (!plate) a.body!.ui = t.id; return true; }
  if (plate) { if (!cup) return held ? null : no(w, a, 'Set a beaker on it to heat it.'); handOver(w, a, cup); w.sound('mag_out', t.x, t.y, 0.4, 5); w.touch(t); return true; }
  if (t.powered === false) return no(w, a, 'It has no power.'); a.body!.ui = t.id; w.sound('keyboard', t.x, t.y, 0.3, 5); return true;
}
export function benchPanel(w: World, e: Ent): object | null {
  if (!/^(ChemMaster|CryoPod)/.test(e.p)) return null; const cup = w.get(e.items?.[0] ?? 0), base = { power: e.powered !== false, cup: cup ? `${cup.def.name} ${Math.round(volume(cup.soln))}/${cup.def.soln!.max}` : '', in: listOf(cup?.soln), hot: cup?.temp ? Math.round(cup.temp - 273.15) : 20 };
  if (/^ChemMaster/.test(e.p)) return { kind: 'chemmaster', ...base, buf: listOf(e.soln) };
  const p = lying(w, e); return { kind: 'cryo', ...base, who: p ? w.nameOf(p) : '', state: p?.body!.life.state ?? 0, c: p ? Math.round(p.body!.life.temp - 273.15) : 0, hurt: p ? Math.round(Object.values(p.body!.life.dmg).reduce((n, v) => n + v, 0)) : 0, blood: listOf(p?.body!.life.chem) };
}
export function benchRun(w: World, a: Ent, t: Ent, what: string, v: number): boolean | null {
  if (!/^(ChemMaster|CryoPod)/.test(t.p)) return null; const cup = w.get(t.items?.[0] ?? 0), [verb, id] = what.split(':');
  if (verb === 'eject') { if (!cup) return false; handOver(w, a, cup); w.touch(t); return true; }
  if (t.powered === false) return no(w, a, 'It has no power.');
  if (/^CryoPod/.test(t.p)) { const p = lying(w, t); if (verb !== 'out' || !p) return false; p.body!.seat = 0; w.toFloor; w.moveTo(p, ...frontSpot(w, t)); w.touch(t); return true; }
  const buf = (t.soln ??= {}), n = Number.isFinite(v) && v > 0 ? v : 1e9; w.touch(t);
  if (verb === 'take' && cup && Object.hasOwn(cup.soln!, id)) { const q = Math.min(n, cup.soln![id]); put(cup.soln!, id, -q); put(buf, id, q); return true; }
  if (verb === 'back' && Object.hasOwn(buf, id)) { const room = cup ? cup.def.soln!.max - volume(cup.soln) : 0, q = Math.min(n, buf[id], room); if (q <= 0) return no(w, a, 'There is no beaker with room for it.'); put(buf, id, -q); put(cup!.soln!, id, q); react(w, cup!); return true; }
  if (verb === 'dump') { t.soln = {}; w.sound('slosh', t.x, t.y, 0.4, 5); return true; }
  if (verb === 'pills' || verb === 'bottle') {
    if (!volume(buf)) return no(w, a, 'Move something into the buffer first.'); const pill = verb === 'pills', dose = Math.max(1, Math.min(pill ? PILL : 30, Math.round(n))), count = pill ? Math.min(10, Math.ceil(volume(buf) / dose - 0.01)) : 1, name = mainOf(buf);
    for (let i = 0; i < count; i++) { const e = w.create(pill ? 'Pill' : 'ChemistryEmptyBottle01', ...scatter(w, a.x, a.y, 0.3)); e.soln = {}; const q = pourInto(buf, e.soln, dose); e.label = `${name} ${Math.round(q)}u`; if (i < 2) handOver(w, a, e); }
    w.sound('rustle', t.x, t.y, 0.5, 6); w.log(a.id, `made ${count} ${name} ${pill ? 'pills' : 'bottle'}`); w.round?.count('chem', a.id, count); return true;
  }
  return false;
}
const lying = (w: World, pod: Ent) => { for (const id of w.bodies) { const b = w.get(id)!; if (b.body!.seat === pod.id) return b; } return undefined; };
const frontSpot = (w: World, t: Ent): [number, number] => { for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) if (!w.blocked(Math.floor(t.x) + dx, Math.floor(t.y) + dy)) return [t.x + dx, t.y + dy]; return [t.x, t.y]; };
/** SS14: two seconds to load. In walks a volunteer, or in goes whoever you are dragging. */
export function intoPod(w: World, a: Ent, t: Ent): boolean {
  const who = a.body!.pulling ? w.get(a.body!.pulling) : a; if (!who?.body) return no(w, a, 'Only people go in there.'); if (lying(w, t)) return no(w, a, 'Someone is already inside.');
  return begin(w, a, who === a ? 'Climbing into the pod' : `Putting ${w.nameOf(who)} in the pod`, 2, () => { if (lying(w, t) || (who !== a && a.body!.pulling !== who.id)) return; if (who !== a) { a.body!.pulling = 0; who.pulledBy = 0; } who.body!.seat = t.id; who.body!.standAt = 0; w.moveTo(who, t.x, t.y); w.sound('locker_close', t.x, t.y, 0.5, 7); w.log(a.id, `put ${who.body!.name} in a cryo pod`); }, t.id);
}
/** Once a second: hotplates heat, pods chill and dose, smoke drifts. */
export function benchTick(w: World) {
  smokeTick(w);
  for (const id of w.benches) {
    const t = w.get(id); if (!t) { w.benches.delete(id); continue; } if (t.powered === false) continue; const cup = w.get(t.items?.[0] ?? 0);
    if (t.def.heater) { if (cup && volume(cup.soln)) { cup.temp = Math.min(1000, (cup.temp ?? ROOM) + t.def.heater / Math.max(1, heatOf(cup.soln!))); cup.touchedBy = 0; react(w, cup); if (!volume(cup.soln)) cup.temp = undefined; w.touch(t); } continue; }
    if (!/^CryoPod/.test(t.p)) continue; const p = lying(w, t); if (!p) continue; const l = p.body!.life; w.touch(t);
    l.temp = Math.max(170, l.temp - Math.max(1, (l.temp - 170) * 0.08)); if (l.state !== 2 && cup && w.tick % (2 * TICK_RATE) < TICK_RATE && volume(l.chem) < 10) pourInto(cup.soln!, l.chem, 1);
  }
  void R;
}
/** Knocking a full vessel over someone or something. */
export const known = (a: Ent, w: World) => ['eyes', 'head'].some((s) => w.get(a.body!.slots[s])?.def.reads);
export const protoLabel = (id: string) => PROTOS[id]?.name ?? id;
