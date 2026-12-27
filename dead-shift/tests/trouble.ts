// The same shift with accidents in it: does the crew notice, tell each other and put it right?
// node tests/trouble.ts [seed] [chat]
import { shift } from './soak.ts';
import { breakTile } from '../sim/combat.ts';
import { hurtBody, wounds } from '../sim/life.ts';
import type { World } from '../sim/world.ts';
import type { Senses } from '../sim/senses.ts';
import { pathToFileURL } from 'node:url';

export interface Trouble { hole: number; holeFixed: number; dark: number; darkFixed: number; hurt: number; treated: number; fires: number; fireOut: number; revived: number; deaths: string[]; crashes: string[]; notes: string[] }
export function trouble(seed: number, chat = false): Trouble {
  const o: Trouble = { hole: 0, holeFixed: 0, dark: 0, darkFixed: 0, hurt: 0, treated: 0, fires: 0, fireOut: 0, revived: 0, deaths: [], crashes: [], notes: [] }; let holes: number[] = [], patient = 0, corpse = 0, apc = 0, fire = 0, most = 0, calm = 0;
  const say = (t: number, s: string) => { o.notes.push(`${Math.floor(t / 1200)}:${String(Math.floor(t / 20) % 60).padStart(2, '0')} ${s}`); if (chat) console.log('=====', o.notes.at(-1)); };
  const r = shift(20, seed, { chat, each: (room, t) => {
    const w = room.w as World, in_ = (a: string) => { const id = w.map.areas.findIndex((q) => q.id === a) + 1; return [...w.map.area.keys()].filter((k) => w.map.area[k] === id && w.floorId(k)); };
    if (t === 1200 * 2) { // somebody is badly hurt, in a hallway
      const p = room.crewMinds.filter((m: Senses) => !/Medical|Paramedic|Intern/.test(m.job)).map((m: Senses) => w.get(m.id)!).find((e) => /hall|bar/.test(room.crewMinds.find((m: Senses) => m.id === e.id)!.mind.area)) ?? w.get(room.crewMinds.at(-1)!.id)!; patient = p.id; o.hurt = t; hurtBody(w, p, { Blunt: 60, Slash: 50 }); say(t, `${p.body!.name} badly hurt in ${room.crewMinds.find((m: Senses) => m.id === p.id)!.mind.area}`); }
    if (patient && !o.treated && t % 20 === 0) { const e = w.get(patient); if (!e || e.body!.life.state === 2) { say(t, 'the patient died'); corpse = patient; patient = 0; } else if (wounds(e) < 40) { o.treated = t; say(t, 'the patient is patched up'); patient = 0; } }
    if (corpse && !o.revived && t % 20 === 0 && w.get(corpse)?.body!.life.state !== 2) { o.revived = t; say(t, 'the dead patient was revived'); corpse = 0; }
    if (t === 1200 * 5) { // a hole in the outer wall of a public hall
      const ks = in_('hallE').concat(in_('evac')).flatMap((k) => [1, -1, w.w, -w.w].map((d) => k + d)).filter((k) => w.wallId(k) && [1, -1, w.w, -w.w].some((d) => !w.floorId(k + d) && !w.wallId(k + d))); holes = [ks[Math.floor(ks.length / 2)]]; for (const k of holes) breakTile(w, k); o.hole = t; say(t, `breach at ${holes[0] % w.w},${Math.floor(holes[0] / w.w)} (${ks.length} choices)`); }
    if (holes.length && !o.holeFixed && t > o.hole + 40 && t % 20 === 0 && holes.every((k) => [1, 2].includes(w.wallAt(k % w.w, Math.floor(k / w.w))))) { o.holeFixed = t; say(t, 'breach sealed'); }
    if (t === 1200 * 9) { const a = [...w.ents.values()].find((e) => /^APC/.test(e.p) && Math.hypot(e.x - 39.5, e.y - 36.5) < 1)!; apc = a.id; a.on = false; w.touch(a); o.dark = t; say(t, `breaker off at ${a.x},${a.y}`); }
    if (apc && !o.darkFixed && t > o.dark + 20 && t % 20 === 0 && w.get(apc)!.on !== false) { o.darkFixed = t; say(t, 'power back'); }
    // A nearly spent canister left open; INFERNO=1 for a full one.
    if (t === 1200 * 13) { const ks = in_('cargoLobby').filter((k) => ![...w.near((k % w.w) + 0.5, Math.floor(k / w.w) + 0.5, 0.9)].some((e) => e.body)); /* not on top of anybody */ fire = ks[Math.floor(ks.length / 2)]; const can = w.create('PlasmaCanister', fire % w.w + 0.5, Math.floor(fire / w.w) + 0.5); can.valve = true; can.level = 250; if (!process.env.INFERNO) for (let i = 0; i < can.air!.m.length; i++) can.air!.m[i] *= 0.15; calm = t; o.fires = t; say(t, 'fire'); }
    if (o.fires && t < o.fires + 600 && t % 20 === 0) w.gas.ignite(fire, 1000); // somebody's cigarette
    if (o.fires && !o.fireOut) { const n = w.gas.fire.reduce((q, v) => q + (v ? 1 : 0), 0); most = Math.max(most, n); if (n) calm = t; else if (t - calm > 200) { o.fireOut = calm; say(t, `fire out since ${Math.round((calm - o.fires) / 20)} s after it began, ${most} tiles at its worst`); } }
  } }); o.deaths = r.deaths; o.crashes = r.crashes; return o;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const o = trouble(+(process.argv[2] ?? 1), process.argv[3] === 'chat'); console.log(JSON.stringify(o, null, 1)); }
