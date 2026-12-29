// The growth: something that eats the station a tile at a time, and the mind that steers it. The mind
// is a creature like the revenant, which one of the dead can step into; without anybody in it, it
// spends what it has by the same rules. Behaviour and numbers are ours, in content/ours/growth.json.
import data from '../content/ours/growth.json' with { type: 'json' };
import type { Hurt } from './content.ts';
import { spawnBeast } from './beasts.ts';
import { hurtThing, hurtTile } from './combat.ts';
import { IS_DEAD, hurtBody } from './life.ts';
import { LEVELS } from './office.ts';
import { onBoat } from './ops.ts';
import type { Round } from './round.ts';
import type { Eid, Ent, World } from './world.ts';

const D = data, S = data.say, SIDES4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
type Organ = keyof typeof D.organs;
type Strain = keyof typeof D.strains;
interface Sort { name: string; desc: string; lash: Hurt; does?: string; takes: Hurt; col: string }
const sortOf = (q: Growth | null | undefined) => D.strains[q?.kind ?? 'tangle'] as Sort;
/** Every tile it covers and what stands there, the core, the mind, what it has to spend, and how far along the crew are in finding out. */
export interface Growth { tiles: Map<number, Eid>; core: Eid; mind: Eid; pts: number; goal: number; auto: boolean; told: number; again: number; next: number; /** What it is putting by for something better than more of itself. */ save: number; won: boolean; lost: boolean; most: number; spores: Eid[]; /** What sort of thing it is, and those of it with arms. */ kind?: Strain; hulks?: Eid[] }
export const isMind = (e: Ent | undefined) => e?.body?.beast === 'blob';
const xy = (w: World, k: number): [number, number] => [k % w.w, Math.floor(k / w.w)];
function put(w: World, q: Growth, p: string, k: number): Ent { const old = w.get(q.tiles.get(k) ?? 0); if (old) w.remove(old); const [x, y] = xy(w, k), e = w.create(p, x + 0.5, y + 0.5); e.still = true; if (q.kind && q.kind !== 'tangle') e.color = sortOf(q).col; q.tiles.set(k, e.id); q.most = Math.max(q.most, q.tiles.size); w.touch(e); return e; }

export function sprout(r: Round): boolean {
  if (r.growth) return false; const w = r.w, g = r.rng, folk = w.crew().filter((e) => e.body!.life.state !== IS_DEAD), quiet = new Set(w.map.areas.map((a, i) => (a.maint && !/^(rock|solar|yard|pod|raider)/.test(a.id) ? i + 1 : 0)).filter(Boolean)), l: number[] = [];
  for (let k = 0; k < w.map.area.length; k++) { if (!quiet.has(w.map.area[k])) continue; const [x, y] = xy(w, k); if (w.floorAt(x, y) && !w.blocked(x, y) && !w.doorAt(x, y) && !folk.some((e) => Math.hypot(e.x - x, e.y - y) < D.away)) l.push(k); } if (!l.length) return false;
  const k = g.pick(l), [x, y] = xy(w, k), q: Growth = { tiles: new Map(), core: 0, mind: 0, pts: D.start, goal: Math.round(w.map.area.filter(Boolean).length * D.share), auto: true, told: 0, again: 0, next: r.now + 3, save: 0, won: false, lost: false, most: 0, spores: [], hulks: [], kind: g.pick(Object.keys(D.strains) as Strain[]) }; q.core = put(w, q, 'BlobCore', k).id; r.growth = q;
  const m = spawnBeast(w, 'blob', x + 0.5, y + 0.5); q.mind = m.id; r.moment('Something took root in maintenance.', true); w.happenings.push({ k: 'offer', kind: 'blob' }); w.log(m.id, `took root in ${w.areaAt(x, y)?.name ?? 'the dark'}`); return true;
}
/** Fire is what it hates. */
export function soften(w: World, e: Ent, d: Hurt): Hurt {
  if (!/^Blob/.test(e.p)) return d; const q = w.round?.growth, s = sortOf(q); let out = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v * (s.takes[k] ?? 0)]));
  if (s.does === 'share' && q && !sharing) { const k = w.at(Math.floor(e.x), Math.floor(e.y)), l = SIDES4.map(([a, b]) => w.get(q.tiles.get(k + a + b * w.w) ?? 0)).filter((t): t is Ent => !!t), cut = Object.fromEntries(Object.entries(d).filter(([t]) => t !== 'Heat').map(([t, v]) => [t, v / (l.length + 1)])); if (l.length) { sharing = true; for (const t of l) hurtThing(w, t, cut); sharing = false; out = { ...out, ...Object.fromEntries(Object.entries(cut).map(([t, v]) => [t, v * (s.takes[t] ?? 0)])) }; } } return out;
}
let sharing = false;
const touching = (w: World, q: Growth, k: number) => SIDES4.some(([a, b]) => q.tiles.has(k + a + b * w.w));
/** One push at one tile: onto free floor, or into whatever is in the way. False if there is nothing there for it. */
function push(w: World, q: Growth, k: number): boolean {
  if (q.tiles.has(k) || !touching(w, q, k)) return false; const [x, y] = xy(w, k); if (!w.inside(x, y)) return false; const mind = w.get(q.mind);
  const here = [...w.near(x + 0.5, y + 0.5, 0.9)].filter((e) => Math.floor(e.x) === x && Math.floor(e.y) === y && !e.holder), man = here.find((e) => e.body && !e.body.inside && !isMind(e) && !/^(spore|hulk|revenant)$/.test(e.body.beast ?? '') && e.body.life.state !== IS_DEAD);
  if (man) { lash(w, q, man, mind); return true; }
  if (w.wallAt(x, y)) { hurtTile(w, k, D.gnaw, mind); return true; }
  const thing = here.find((e) => e.def.hp && !e.def.item && !e.broken && (e.door || w.blocked(x, y))); if (thing) { hurtThing(w, thing, D.gnaw, mind); return true; }
  if (!w.floorAt(x, y) || w.blocked(x, y)) return false; put(w, q, 'BlobTile', k); w.sound('slip', x, y, 0.2, 5); return true;
}
function lash(w: World, q: Growth, t: Ent, by?: Ent) {
  const s = sortOf(q); hurtBody(w, t, s.lash, { by, ...(s.does === 'numb' && { stamina: 25 }) }); w.sound('slash', t.x, t.y, 0.7, 9); const l = t.body!.life; if (s.does === 'fire' && !t.body!.beast) { l.fire = Math.min(4, l.fire + 0.8); l.burning = true; } else if (s.does === 'slow') t.body!.slowUntil = w.ticks(3);
}
/** Nothing for it outside: left to itself it does not chew through to the vacuum. */
const hull = (w: World, x: number, y: number) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (!w.inside(x + i, y + j) || (!w.floorAt(x + i, y + j) && !w.wallAt(x + i, y + j))) return true; return false; };
const organs = (w: World, q: Growth, re: RegExp) => [...q.tiles].filter(([, i]) => re.test(w.get(i)?.p ?? ''));
const gap = (w: World, a: number, b: number) => { const [x, y] = xy(w, a), [u, v] = xy(w, b); return Math.hypot(x - u, y - v); };
/** Why an organ cannot go there, or nothing. */
function refuse(w: World, q: Growth, what: Organ, k: number): string {
  const o = D.organs[what]; if (w.get(q.tiles.get(k) ?? 0)?.p !== 'BlobTile') return 'It has to grow out of a plain part of you.'; if (q.pts < o.cost) return `That takes ${o.cost}. You have ${Math.floor(q.pts)}.`;
  if (what === 'node' && organs(w, q, /^Blob(Core|Node)$/).some(([j]) => gap(w, j, k) < D.apart)) return 'Too close to another heart.'; if ((what === 'feeder' || what === 'nest') && !organs(w, q, /^Blob(Core|Node)$/).some(([j]) => gap(w, j, k) <= D.reach)) return 'Too far from a heart.'; if ((what === 'feeder' || what === 'nest') && organs(w, q, /^Blob(Feeder|Nest)$/).some(([j]) => gap(w, j, k) < 2)) return 'Too close to the last one.'; return '';
}
function build(w: World, q: Growth, what: Organ, k: number) { const o = D.organs[what]; q.pts -= o.cost; const e = put(w, q, o.is, k); w.sound('eat', e.x, e.y, 0.6, 9); }
/** Whoever is in it, tapping. */
export function urge(w: World, a: Ent, x: number, y: number): boolean {
  const q = w.round?.growth; if (!q || q.mind !== a.id || !Number.isFinite(x) || !Number.isFinite(y)) return false; const no = (s: string) => { w.tell(a.id, s, 'warn'); return false; }; const k = w.at(Math.floor(x), Math.floor(y)); if (q.tiles.has(k)) return no('That is you already.'); if (!w.inside(Math.floor(x), Math.floor(y)) || !touching(w, q, k)) return no('It has to be right beside you.'); if (q.pts < D.push) return no(`That takes ${D.push}. You have ${Math.floor(q.pts)}.`);
  if (!push(w, q, k)) return no('There is nothing there to hold on to.'); q.pts -= D.push; return true;
}
export function thought(w: World, a: Ent, what: string): boolean {
  const q = w.round?.growth; if (!q || q.mind !== a.id) return false; const no = (s: string) => { w.tell(a.id, s, 'warn'); return false; };
  if (what === 'auto') { q.auto = !q.auto; w.tell(a.id, q.auto ? 'You spread by yourself.' : 'You hold still, and save.'); return true; } if (what === 'heart') { const c = w.get(q.core); if (c) w.moveTo(a, c.x, c.y); return !!c; }
  if (what === 'strain') { if (q.pts < D.change) return no(`That takes ${D.change}. You have ${Math.floor(q.pts)}.`); const l = Object.keys(D.strains) as Strain[]; q.pts -= D.change; turn(w, q, l[(l.indexOf(q.kind ?? 'tangle') + 1) % l.length]); const s = sortOf(q); w.tell(a.id, S.strain.replace('{name}', s.name).replace('{desc}', s.desc)); w.log(a.id, `became ${s.name}`); return true; }
  if (what === 'hulk' || what === 'moveheart') { const k = w.at(Math.floor(a.x), Math.floor(a.y)), why = what === 'hulk' ? noHulk(w, q, k) : noMove(w, q, k); if (why) return no(why); if (what === 'hulk') arm(w, q, k); else shift(w, q, k); w.log(a.id, what === 'hulk' ? 'grew a bruiser' : 'moved its heart'); return true; }
  if (!Object.hasOwn(D.organs, what)) return false; const k = w.at(Math.floor(a.x), Math.floor(a.y)), why = refuse(w, q, what as Organ, k); if (why) return no(why); build(w, q, what as Organ, k); w.log(a.id, `grew a ${D.organs[what as Organ].name}`); return true;
}
export function state(w: World, e: Ent): object | undefined { const q = w.round?.growth; return q && q.mind === e.id ? { pts: Math.floor(q.pts), n: q.tiles.size, goal: q.goal, auto: q.auto ? 1 : 0, sort: sortOf(q).name, cost: { ...Object.fromEntries(Object.entries(D.organs).map(([k, o]) => [k, o.cost])), strain: D.change, moveheart: D.move, hulk: D.hulk.cost } } : undefined; }
function turn(w: World, q: Growth, kind: Strain) { q.kind = kind; for (const i of q.tiles.values()) { const e = w.get(i); if (e) { e.color = kind === 'tangle' ? undefined : sortOf(q).col; w.touch(e); } } }
const short = (q: Growth, n: number) => (q.pts < n ? `That takes ${n}. You have ${Math.floor(q.pts)}.` : '');
const noHulk = (w: World, q: Growth, k: number) => (w.get(q.tiles.get(k) ?? 0)?.p !== 'BlobNest' ? 'It has to climb out of a nest.' : hulks(w, q).length >= D.hulk.most ? `There are ${D.hulk.most} of them already.` : short(q, D.hulk.cost));
const noMove = (w: World, q: Growth, k: number) => (w.get(q.tiles.get(k) ?? 0)?.p !== 'BlobNode' ? 'It can only change places with a lesser heart.' : short(q, D.move));
const hulks = (w: World, q: Growth) => (q.hulks = (q.hulks ?? []).filter((i) => { const e = w.get(i); return e && e.body!.life.state !== IS_DEAD; }));
function arm(w: World, q: Growth, k: number) { q.pts -= D.hulk.cost; const [x, y] = xy(w, k), e = spawnBeast(w, 'hulk', x + 0.5, y + 0.5); e.body!.wits!.smart = true; q.hulks!.push(e.id); w.sound('eat', x, y, 0.9, 12); w.happenings.push({ k: 'offer', kind: 'hulk' }); }
/** The two hearts change places, with whatever has been done to them. */
function shift(w: World, q: Growth, k: number) { const c = w.get(q.core)!, n = w.get(q.tiles.get(k)!)!, j = w.at(Math.floor(c.x), Math.floor(c.y)), at = [c.x, c.y] as const; q.pts -= D.move; w.moveTo(c, n.x, n.y); w.moveTo(n, ...at); q.tiles.set(k, c.id); q.tiles.set(j, n.id); w.touch(c); w.touch(n); for (const e of [c, n]) w.sound('eat', e.x, e.y, 0.9, 12); }
/** Twenty times a second: the mind never strays far from the rest of itself. */
export function hover(w: World, e: Ent) {
  const q = w.round?.growth, s = e.body!.wits!; if (!q) return; if (!e.body!.played) { const c = w.get(q.core); if (c && w.tick % 20 === 0) w.moveTo(e, c.x, c.y); return; } if (w.tick % 4) return;
  const x = Math.floor(e.x), y = Math.floor(e.y); for (let j = -D.leash; j <= D.leash; j++) for (let i = -D.leash; i <= D.leash; i++) if (w.inside(x + i, y + j) && q.tiles.has(w.at(x + i, y + j))) { s.from = [e.x, e.y]; return; } w.moveTo(e, s.from[0], s.from[1]);
}

// ---- once a second ---------------------------------------------------------------------------------
export function growthTick(r: Round) {
  const q = r.growth, w = r.w; if (!q) return; for (const [k, i] of q.tiles) { const e = w.get(i); if (!e) q.tiles.delete(k); else if (w.gas.fire[k] && sortOf(q).takes.Heat > 0.5) hurtThing(w, e, { Heat: D.burn }); }
  if (q.won) return; const g = r.rng, core = w.get(q.core), mind = w.get(q.mind);
  if (!core) { if (!q.lost) { q.lost = true; for (const i of [...q.spores, ...(q.hulks ?? [])]) { const e = w.get(i); if (e && e.body!.life.state !== IS_DEAD) hurtBody(w, e, { Blunt: 200 }, { armour: false }); } if (mind && mind.body!.life.state !== IS_DEAD) { const b = mind.body!; b.life.state = IS_DEAD; b.life.diedAt = b.diedBeast = w.tick; b.inside = -1; b.lookVer++; w.log(mind.id, 'came apart'); } r.moment('The heart of the growth was destroyed.', true); if (q.told) { w.alert = 'blue'; w.announce(`Alert level ${LEVELS.blue.name}`, S.over, 'info', 'growthOver'); } } for (const [, i] of g.shuffle([...q.tiles]).slice(0, Math.max(6, Math.ceil(q.tiles.size * 0.12)))) { const e = w.get(i); if (e) w.remove(e); } return; }
  const hearts = organs(w, q, /^Blob(Core|Node)$/), feeders = organs(w, q, /^BlobFeeder$/), nests = organs(w, q, /^BlobNest$/); q.pts = Math.min(D.most, q.pts + D.income + feeders.length * D.feed);
  // Hearts keep what is around them whole, and push outwards a little without being asked.
  for (const [h] of hearts) { const near: number[] = [], [x, y] = xy(w, h), R = D.reach; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { if (Math.hypot(i, j) > R || !w.inside(x + i, y + j)) continue; const k = w.at(x + i, y + j), e = w.get(q.tiles.get(k) ?? 0); if (e) { if (e.hurt) e.hurt = Math.max(0, e.hurt - D.mend); } else if (touching(w, q, k) && !(w.wallAt(x + i, y + j) && hull(w, x + i, y + j))) near.push(k); } if (near.length && g.chance(D.creep)) push(w, q, g.pick(near)); }
  q.spores = q.spores.filter((i) => { const e = w.get(i); return e && e.body!.life.state !== IS_DEAD; }); if (nests.length && q.spores.length < nests.length * D.brood && g.chance(nests.length / D.hatch)) { const [x, y] = xy(w, g.pick(nests)[0]), out = SIDES4.map(([a, b]) => [x + a, y + b]).find(([a, b]) => w.floorAt(a, b) && !w.blocked(a, b)) ?? [x, y]; q.spores.push(spawnBeast(w, 'spore', out[0] + 0.5, out[1] + 0.5).id); }
  const edge = () => { const l = new Set<number>(); for (const [k] of q.tiles) for (const [a, b] of SIDES4) { const j = k + a + b * w.w; if (!q.tiles.has(j)) l.add(j); } return [...l]; };
  if (!mind?.body?.played) plan(r, q, hearts, feeders.length, nests.length);
  if (q.auto) { const l = edge().filter((k) => { const [x, y] = xy(w, k); return w.inside(x, y) && (w.wallAt(x, y) ? !hull(w, x, y) : w.floorAt(x, y)); }), man = l.filter((k) => { const [x, y] = xy(w, k); return [...w.near(x + 0.5, y + 0.5, 0.6)].some((e) => e.body && !e.body.beast && !e.body.inside && e.body.life.state === 0); }), at = mind?.body?.played ? w.at(Math.floor(mind.x), Math.floor(mind.y)) : 0;
    for (let i = 0; i < D.quick && q.pts >= D.push + (mind?.body?.played ? 0 : q.save) && l.length; i++) { const open = l.filter((k) => { const [x, y] = xy(w, k); return !q.tiles.has(k) && w.floorAt(x, y) && !w.blocked(x, y); }), pool = man.length && g.chance(0.7) ? man : at ? l.filter((k) => !q.tiles.has(k)).sort((a, b) => gap(w, a, at) - gap(w, b, at)).slice(0, 3) : open.length && g.chance(0.85) ? open : l; if (pool.length && push(w, q, g.pick(pool))) q.pts -= D.push; } }
  const n = q.tiles.size, where = w.areaAt(core.x, core.y); if (!q.told && n >= D.tell) { q.told = 1; q.again = r.now + D.repeat; w.alert = 'red'; w.announce('Station sensors', S.found.replace('{where}', where?.name ?? 'the station'), 'bad', 'growth', where?.id); r.moment('Everybody heard about the growth.', true); } else if (q.told === 1 && n >= q.goal * 0.6) { q.told = 2; q.again = r.now + D.repeat; w.alert = 'delta'; w.announce('Station sensors', S.half.replace('{where}', where?.name ?? 'the station'), 'bad', 'growth', where?.id); }
  else if (q.told && r.now >= q.again) { q.again = r.now + D.repeat; w.announce('Station sensors', S.still.replace('{n}', String(Math.floor((n / q.goal) * 100))).replace('{where}', where?.name ?? 'the station'), n > q.goal * 0.5 ? 'bad' : 'warn', 'growth', where?.id); }
  if (n < q.goal) return; q.won = true; w.announce('Station sensors', S.won, 'bad', 'growthWon'); r.moment('There was more growth than station.', true); for (const set of [w.bodies, w.beasts]) for (const i of [...set]) { const e = w.get(i); if (!e?.body || e.body.life.state === IS_DEAD || isMind(e) || /^(spore|hulk)$/.test(e.body.beast ?? '') || (r.ship === 'flight' && r.aboard(e)) || (onBoat(w, e) && !w.raidIn)) continue; hurtBody(w, e, { Blunt: 600 }, { armour: false }); } r.finish();
}
/** What it does with its savings when nobody is thinking for it. */
function plan(r: Round, q: Growth, hearts: [number, Eid][], feeders: number, nests: number) {
  const w = r.w, plain = [...q.tiles].filter(([, i]) => w.get(i)?.p === 'BlobTile').map(([k]) => k); if (!plain.length || r.now < q.next) return; q.next = r.now + 4; { const c = w.get(q.core)!, far = organs(w, q, /^BlobNode$/).filter(([, i]) => (w.get(i)!.hurt ?? 0) < 20).sort(([a], [b]) => gap(w, b, w.at(Math.floor(c.x), Math.floor(c.y))) - gap(w, a, w.at(Math.floor(c.x), Math.floor(c.y))))[0]; if ((c.hurt ?? 0) > 150 && far && q.pts >= D.move) return shift(w, q, far[0]); if (q.told && r.rng.chance(0.25)) { const n = organs(w, q, /^BlobNest$/).find(([k]) => !noHulk(w, q, k)); if (n) return arm(w, q, n[0]); } } const some = r.rng.shuffle(plain).slice(0, 24), core = w.get(q.core)!, sore = (core.hurt ?? 0) > 40;
  const want: Organ[] = sore ? ['wall'] : feeders < Math.min(D.fed, hearts.length * 2) ? ['feeder', 'node'] : plain.length > hearts.length * 28 ? ['node'] : nests < hearts.length && q.told ? ['nest', 'node'] : ['node']; const heart = w.at(Math.floor(core.x), Math.floor(core.y));
  q.save = 0; for (const o of want) { const had = q.pts; q.pts = 999; const fits = some.filter((k) => !refuse(w, q, o, k)); q.pts = had; if (fits.length && had < D.organs[o].cost) { if (sore || Math.floor(r.now / D.thrift) % 2) q.save = D.organs[o].cost; return; } const l = fits.sort((a, b) => (o === 'wall' ? gap(w, a, heart) - gap(w, b, heart) : 0)); if (l.length) { build(w, q, o, l[0]); return; } }
}
export function growthOutcome(r: Round): { head: string; text: string } | undefined { const q = r.growth; if (!q || (!q.told && !q.won)) return undefined; const l = D.end[q.won ? 0 : q.lost ? 2 : 1]; return { head: l[0], text: `${l[1]} At its largest it covered ${q.most} tiles.` }; }
