// Whoever answers when one of the Undersigned asks for help: an agent, a cyborg, a clever ape, a cat
// with a bomb in it, or something that lives inside its owner and steps out when it is wanted.
import D from '../content/ours/contraband.json' with { type: 'json' };
import { spawnBeast } from './beasts.ts';
import { PROTOS } from './content.ts';
import type { Gifts } from './gifts.ts';
import { settle } from './implants.ts';
import { begin, IS_DEAD } from './life.ts';
import type { Goal } from './round.ts';
import { letGo, scatter } from './systems.ts';
import { anyLook, cast } from './visitors.ts';
import type { Eid, Ent, World } from './world.ts';
import { shell } from './xeno.ts';

type Helper = { who: string; of?: string[]; bomb?: number };
const HELP = D.helpers as Record<string, Helper>, KITS = D.kits as Record<string, { name: string; wear: Record<string, string>; bag: string[] }>;
export const radioOf = (e: Ent): Helper | undefined => HELP[e.p];
const sworn = (w: World, a: Ent) => { const r = w.round?.roles.get(a.id); return !!r && (!r.k || r.k === 'ops' || r.k === 'helper'); };
export function allyUse(w: World, a: Ent, t: Ent): boolean | null {
  const h = radioOf(t); if (h) { if (!sworn(w, a)) { w.tell(a.id, 'It crackles. Whoever is listening does not know your voice.'); return false; } if (h.who === 'agent' || (h.of?.length ?? 0) > 1) { a.body!.ui = t.id; w.sound('click', a.x, a.y, 0.3, 3); return true; } return answer(w, a, t, h.of?.[0] ?? ''); }
  if (/^Holo(parasite|Clown)Injector$|^GuardianDeck$/.test(t.p)) return begin(w, a, t.p === 'GuardianDeck' ? 'Drawing a card' : 'Injecting it', 5, () => { if (t.holder !== a.id) return; if (hostOf(w, a)) return void w.tell(a.id, 'There is no room for two.', 'warn'); const kind = t.p === 'HoloClownInjector' ? 'holoclown' : 'holoparasite'; w.remove(t); a.body!.invVer++; a.body!.lookVer++; house(w, a, kind); });
  if (t.p === 'MobGrenadePenguin') { w.remove(t); a.body!.invVer++; a.body!.lookVer++; const e = spawnBeast(w, 'penguinGrenade', ...scatter(w, a.x, a.y, 0.5), { boss: a.id }); e.body!.wits!.pal = true; e.body!.wits!.order = 'loose'; w.sound('mag_in', a.x, a.y, 0.7, 8); w.log(a.id, 'let a grenade penguin go'); return true; }
  return null;
}
export function allyPanel(w: World, e: Ent): object | null { const h = radioOf(e); if (!h) return null; void w; return { kind: 'desk', title: 'Ask for help', note: 'It works once. Somebody will be beside you a moment later.', btns: h.who === 'agent' ? Object.entries(KITS).map(([k, v]) => ['ask', 0, k, v.name, 0]) : h.of ? h.of.map((k) => ['ask', 0, k, `A ${k}`, 0]) : [['ask', 0, '', 'Call them', 1]] }; }
export const allyRun = (w: World, a: Ent, t: Ent, what: string, s: string): boolean | null => (what === 'ask' && radioOf(t) ? sworn(w, a) && answer(w, a, t, s) : null);
/** They step out of nowhere. One of the dead gets the first chance to be them. */
export function answer(w: World, a: Ent, t: Ent, pick: string): boolean {
  const h = radioOf(t)!, r = w.round; if (!r || t.holder !== a.id) return false; if ((h.who === 'agent' && !Object.hasOwn(KITS, pick)) || (h.who === 'beast' && !h.of!.includes(pick))) return false;
  const g = r.rng, [x, y] = scatter(w, a.x, a.y, 0.7), raider = r.teams.get(a.id)?.k === 'raider', taken = new Set([...w.bodies, ...w.beasts].map((i) => w.get(i)!.body!.name)), free = D.names.filter((n) => !taken.has(n)), name = free.length ? g.pick(free) : `Agent ${100 + g.int(900)}`; w.remove(t); a.body!.invVer++; a.body!.lookVer++; a.body!.ui = 0; let e: Ent;
  if (h.who === 'beast') {
    e = spawnBeast(w, pick, x, y, { name, boss: a.id }); e.body!.wits!.pal = true; e.body!.wits!.smart = true; if (h.bomb) settle(w, e, 'MicroBombImplant'); w.happenings.push({ k: 'offer', kind: pick });
  } else {
    if (h.who === 'borg') { e = shell(r, 'synd_sec', `Assault ${100 + g.int(900)}`, 'Borg', x, y); e.body!.laws = D.laws.map((l) => ({ ...l, t: l.t.replaceAll('{who}', a.body!.name), ...(l.k === 'only' && { v: a.body!.name }) })) as typeof w.laws; }
    else { e = w.spawnBody(h.who === 'ops' ? `Operative ${name}` : name, h.who === 'ops' ? 'Operative' : 'Helper', anyLook(r), x, y); e.body!.guest = true; if (h.who === 'agent') kit(w, e, pick); }
    if (raider) { if (h.who !== 'borg') r.roles.set(e.id, { id: e.id, name: e.body!.name, job: 'Operative', tc: 0, goals: [], words: [], bought: [], stock: {}, tally: {}, at: r.now, k: 'ops' }); r.join(e, 'raider', true); }
    else { const mine = r.roles.get(a.id)!, goals: Goal[] = mine.goals.filter((q) => q.k !== 'escape' && q.k !== 'die').map((q) => ({ ...q })); const o = cast(r, e, 'helper', [...goals, { k: 'escape', hard: 1, text: `Leave on the evacuation shuttle with ${a.body!.name}, both alive and neither in cuffs.` }]); o.with = [a.id]; w.tell(e.id, D.say.agent.replace('{who}', a.body!.name)); }
    w.happenings.push({ k: 'draft', from: 0, to: e.id }); w.happenings.push({ k: 'offer', kind: raider ? 'raider' : 'helper' });
  }
  e.dir = a.dir; w.sound('blink', x, y, 0.8, 10); w.happenings.push({ k: 'emote', who: e.id, name: w.nameOf(e), text: h.who === 'borg' ? D.say.borg : D.say.arrive, x, y }); w.log(a.id, `called in ${e.body!.name}`); r.moment(`${a.body!.name} called for help, and ${e.body!.name} came.`); return true;
}
function kit(w: World, e: Ent, id: string) {
  const k = KITS[id], b = e.body!, bag = w.get(b.slots.back); for (const [s, p] of Object.entries(k.wear)) { if (!PROTOS[p]) continue; const old = w.get(b.slots[s]); if (old) w.remove(old); w.put(w.create(p, e.x, e.y), e, s); }
  for (const p of k.bag) if (PROTOS[p]) { const it = w.create(p, e.x, e.y); if (!(bag && w.store(it, bag))) { if (!b.hands[1]) w.put(it, e, 'hand1'); else w.toFloor(it, ...scatter(w, e.x, e.y, 0.4)); } } b.invVer++; b.lookVer++;
}

// ---- something that lives in you ---------------------------------------------------------------
/** The guardian somebody carries. */
export const hostOf = (w: World, a: Ent): Ent | undefined => { const g = w.get(a.body!.guard ?? 0); return g?.body?.wits?.host === a.id ? g : undefined; };
function house(w: World, a: Ent, kind: string) {
  const e = spawnBeast(w, kind, a.x, a.y, { boss: a.id }), s = e.body!.wits!; s.pal = true; s.host = a.id; e.body!.inside = a.id; a.body!.guard = e.id; w.hosts.add(a.id); w.tell(a.id, settle(w, a, 'GuardianImplant')); w.log(a.id, `took in a ${e.body!.name}`); w.happenings.push({ k: 'offer', kind });
}
/** Steps out, or goes home. */
export function manifest(w: World, a: Ent, g?: Gifts): boolean {
  const e = hostOf(w, a); if (!e) return false; const b = e.body!, out = !!b.inside; if (out) { b.inside = 0; w.moveTo(e, ...scatter(w, a.x, a.y, 0.7)); w.tell(a.id, D.say.guardian); } else home(w, a, e); if (g) g.on.guardian = out; b.lookVer++; w.sound('blink', a.x, a.y, 0.7, 10); return true;
}
function home(w: World, a: Ent, e: Ent) { const b = e.body!; if (b.pulling) letGo(w, e); b.inside = a.id; b.wits!.way = []; b.wits!.prey = 0; w.moveTo(e, a.x, a.y); w.happenings.push({ k: 'emote', who: a.id, name: e.body!.name, text: D.say.home, x: a.x, y: a.y }); if (a.body!.gifts) a.body!.gifts.on.guardian = false; }
/** Every tick: they go where their owner goes, no further than the leash, and no longer than the owner lives. */
export function allyTick(w: World) {
  for (const id of w.hosts) { const a = w.get(id), e = a?.body && hostOf(w, a); if (!a?.body || !e) { w.hosts.delete(id); continue; } const b = e.body!;
    if (a.body.life.state === IS_DEAD || a.body.ash) { w.hosts.delete(id); a.body.guard = 0; if (b.inside) { b.inside = 0; } w.happenings.push({ k: 'emote', who: a.id, name: b.name, text: 'flickers, and goes out.', x: a.x, y: a.y }); b.life.state = IS_DEAD; b.diedBeast = w.tick; b.inside = -1; b.lookVer++; w.tell(e.id, D.say.lost, 'warn'); if (!b.played) w.remove(e); continue; }
    if (b.inside === a.id) { const o = w.where(a); w.moveTo(e, o.x, o.y); } else if (Math.hypot(e.x - a.x, e.y - a.y) > D.guardian.leash) home(w, a, e);
  }
}
/** What a guardian suffers, its owner feels. */
export const SHARE = D.guardian.share;
/** Tapping a creature that answers to you: follow, wait, or see to anybody you fight. */
export function order(w: World, a: Ent, t: Ent): boolean { const s = t.body!.wits!, l = ['follow', 'stay', 'kill'], n = l[(l.indexOf(s.order) + 1) % 3]; s.order = n; s.prey = 0; s.way = []; s.think = w.tick; w.sound('click', a.x, a.y, 0.3, 3); w.tell(a.id, `${t.body!.name} ${n === 'follow' ? 'will stay with you, and fight whoever you fight' : n === 'stay' ? 'will wait here' : 'will go for anybody who is not one of yours'}.`); return true; }
/** Whether these two are on the same side, as an animal sees it. */
export function mates(w: World, e: Ent, t: Ent): boolean {
  const boss = e.body!.wits!.boss as Eid; if (t.id === boss || t.body!.wits?.boss === boss) return true; const r = w.round, a = r?.roles.get(boss), b = r?.roles.get(t.id); if (r?.teams.get(boss)?.k === 'raider' && r.teams.get(t.id)?.k === 'raider') return true; return !!a?.with?.includes(t.id) || !!b?.with?.includes(boss);
}
