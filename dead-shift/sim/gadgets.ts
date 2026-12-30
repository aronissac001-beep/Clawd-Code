// Hand tools that do one clever thing each: the rapid builder, door remotes, projectors, labels, stamps, lights
// that burn down, smokes, parcels and the hand teleporter. Figures live in content/ours/gadgets.json.
import { toolsOf } from './handy.ts';
import { radsAt } from './yard.ts';
import data from '../content/ours/gadgets.json' with { type: 'json' };
import { clean } from './actions.ts';
import { worth } from './cargo.ts';
import { begin } from './life.ts';
import { PROTOS } from './content.ts';
import { TICK_RATE } from './move.ts';
import { whisk } from './gifts.ts';
import { rpdAt } from './rpd.ts';
import { joinTank } from './strain.ts';
import { closeDoor, openDoor } from './systems.ts';
import { DOOR } from './world.ts';
import type { Ent, World } from './world.ts';

const RCD = data.rcd, H = data.holo as unknown as Record<string, [string, number, number]>, BURN = Object.entries(data.burn) as [string, [number, number]][], P = data.portal;
const REMOTE = data.remote as Record<string, string[]>, MODES = ['open and close', 'bolt', 'emergency access'];
const smokable = (e: Ent) => !!e.def.comps?.includes('Smokable') || /^(Cigarette(?!Spent)|Cigar(?!arette|Case|Gold(Case)?$)|CigarGold$|Joint)/.test(e.p), holoOf = (p: string) => H[p.replace(/Empty$/, '')];
export const wax = (e: Ent) => BURN.find(([k]) => (k === 'Candle' ? /^Candle/ : k === 'CandleSmall' ? /^Candle.*Small$/ : new RegExp(`^${k}`)).test(e.p) && !/^Box|^Crate/.test(e.p) && (k !== 'Candle' || !/Small$/.test(e.p)))?.[1];
export const flame = (e: Ent | undefined) => !!e?.on && !e.fuse && (/Lighter|Welder|^Matchstick|^Candle/.test(e.p) || !!e.def.lit?.damage.Heat || smokable(e));
const tell = (w: World, a: Ent, s: string, warn = false) => { w.tell(a.id, s, warn ? 'warn' : undefined); return !warn; }, dirty = (a: Ent) => { a.body!.invVer++; a.body!.lookVer++; };
function light(w: World, a: Ent | null, e: Ent) { e.on = true; e.level ??= wax(e)?.[0] ?? data.smoke.puffs; w.burning.add(e.id); w.touch(e); w.sound('blade_on', e.x, e.y, 0.3, 5); const o = w.owner(e); if (o.body) dirty(o); void a; return true; }

/** Used in the hand. Null when it is nothing of ours. */
export function gadgetUse(w: World, a: Ent, t: Ent): boolean | null {
  const b = a.body!;
  if (t.p === 'RCD' || t.p === 'RPD' || t.def.pair || t.p === 'HandLabeler' || /^RadioHandheld/.test(t.p)) { b.ui = t.id; w.sound('click', a.x, a.y, 0.3, 4); return true; }
  if (/^DoorRemote/.test(t.p)) { t.mode = ((t.mode ?? 0) + 1) % 3; w.sound('click', a.x, a.y, 0.3, 4); dirty(a); return tell(w, a, `Set to ${MODES[t.mode]}.`); }
  if (/^RubberStamp/.test(t.p)) return tell(w, a, 'Tap a sheet of paper with it.');
  if (/^GeigerCounter/.test(t.p)) { const r = rads(w, a); w.sound(r > 0.1 ? 'chitter' : 'click', a.x, a.y, 0.6, 6); return tell(w, a, r > 0.02 ? `It ticks. ${r.toFixed(2)} rads here${r > 1 ? ', and you should not be' : ''}.` : 'It is quiet. Nothing here is glowing.'); }
  if (t.p === 'Binoculars') { const [dx, dy] = [[0, 1], [0, -1], [1, 0], [-1, 0]][a.dir & 3], l: string[] = []; for (const id of [...w.bodies, ...w.beasts]) { const q = w.get(id)!; const x = q.x - a.x, y = q.y - a.y, f = x * dx + y * dy; if (q === a || q.body!.inside || q.body!.eye || q.body!.cloak || f < 2 || f > 26 || Math.abs(x * dy - y * dx) > 3 + f * 0.35 || !clear(w, a, q)) continue; l.push(`${w.nameOf(q)}, ${Math.round(f)} steps`); } return tell(w, a, l.length ? `You can make out ${[...new Set(l)].slice(0, 6).join('; ')}.` : 'Nobody that way.'); }
  if (t.p === 'TRayScanner') { t.on = !t.on; dirty(a); w.sound('click', a.x, a.y, 0.4, 4); if (t.on) under(w, a); return t.on || tell(w, a, 'You switch it off.'); }
  if (t.p === 'HandTeleporter') return begin(w, a, 'Tuning the teleporter', P.make, () => { if (t.holder === a.id) portal(w, a, t); });
  if (/^(Bike)?CoinFlip|^d2/.test(t.p)) return null;
  { const x = wax(t); if (x && !/^(Candle|Matchstick)/.test(t.p)) { if (t.level === 0) return tell(w, a, 'It is burnt out.', true); if (t.on) return tell(w, a, 'It will burn until it stops.'); light(w, a, t); w.log(a.id, `lit a ${t.def.name}`); return true; } }
  if (/^Matchstick/.test(t.p)) { if (t.level === 0) return tell(w, a, 'It is burnt out.', true); if (t.on) { t.on = false; t.level = 0; dirty(a); w.touch(t); return true; } return light(w, a, t); }
  if (/^Candle/.test(t.p) && t.on) { t.on = false; w.burning.delete(t.id); dirty(a); w.touch(t); return true; }
  if (smokable(t) || /^Candle/.test(t.p)) { const f = [...b.hands, ...Object.values(b.slots)].map((i) => w.get(i)).find((q) => q && q !== t && flame(q)); if (!t.on) { if (!f) return smokable(t) && !b.slots.mask ? null : tell(w, a, 'You need a flame. A lighter will do.', true); return light(w, a, t); } }
  if (/Lighter/.test(t.p) && t.on) { const c = w.get(b.slots.mask); if (c && smokable(c) && !c.on) { light(w, a, c); w.log(a.id, 'lit a smoke'); return true; } }
  if (/Flatpack$/.test(t.p)) return tell(w, a, 'Put it on the floor and use a multitool on it.');
  if (t.p === 'ParcelWrap') return tell(w, a, 'Tap something small with it to wrap it up.'); if (t.p === 'Parcel') { const l = [...(t.items ?? [])]; if (l.length) for (const i of l) { const q = w.get(i); if (q) w.toFloor(q, a.x, a.y); } w.remove(t); dirty(a); w.sound('rustle', a.x, a.y, 0.5, 6); return true; }
  if (/^Box.*Light/i.test(t.p) && !t.items) { const k = Object.keys(data.bulbs).find((q) => t.p.toLowerCase().includes(q.toLowerCase())) as keyof typeof data.bulbs | undefined, f = b.hands.indexOf(0); if (!k) return null; if ((t.level ??= 10) < 1) return tell(w, a, 'It is empty.', true); if (f < 0) return tell(w, a, 'You need a free hand.', true); t.level--; w.put(w.create(data.bulbs[k], a.x, a.y), a, f ? 'hand1' : 'hand0'); dirty(a); w.sound('rustle', a.x, a.y, 0.4, 5); return true; }
  if (/^HandheldGPS/.test(t.p)) { const k = w.map.area[w.at(Math.floor(a.x), Math.floor(a.y))]; return tell(w, a, `${k ? w.map.areas[k - 1].name : 'Open space'}, ${Math.floor(a.x)} by ${Math.floor(a.y)}.`); }
  if (/^Toy(Figurine|Ripley|Fire|Death|Durand|Gygax|Marauder|Mauler|Odysseus|Phazon|Reticence|Seraph)/.test(t.p)) { if ((t.busyUntil ?? 0) > w.tick) return false; t.busyUntil = w.ticks(2); const say = w.rng.pick(data.toys); w.sound('squeak', a.x, a.y, 0.5, 7); for (const q of w.crew()) if (Math.hypot(q.x - a.x, q.y - a.y) < 5) w.tell(q.id, `${q === a ? 'You' : w.nameOf(a)} press${q === a ? '' : 'es'} the ${t.def.name}, and ${say}`); return true; }
  if (/^Balloon/.test(t.p)) { w.sound('squeak', a.x, a.y, 0.4, 5); return tell(w, a, 'You bat it about. It takes it well.'); }
  if (/^RCDAmmo/.test(t.p)) return tell(w, a, 'Tap an RCD with it.');
  if (/^(LightReplacer|AppraisalTool)/.test(t.p)) return tell(w, a, t.p === 'LightReplacer' ? `${t.level ?? 8} lights inside. Tap a dead light with it.` : 'Tap something with it to see what it would fetch.');
  { const h = holoOf(t.p); if (h) return tell(w, a, `Tap the floor to project. ${Math.floor((t.charge ?? data.holo.max) / h[1])} left.`); }
  return null;
}
/** Used on something. Null when it is nothing of ours. */
export function gadgetOn(w: World, a: Ent, it: Ent, t: Ent): boolean | null {
  const b = a.body!; if (t === it) return null;
  if (t.p === 'RCD' && it.p === 'RCDAmmo') { if ((t.charge ?? RCD.max) >= RCD.max) return tell(w, a, 'It is full.', true); t.charge = RCD.max; w.remove(it); dirty(a); w.sound('mag_in', a.x, a.y, 0.6, 6); return true; }
  if (it.p === 'RCD' && !t.def.item && !t.body) return build(w, a, it, t.x, t.y);
  if (it.p === 'RPD' && (!t.body || t === a) && !t.door && !t.def.item && !t.locker && !(t.def.power && !w.fittings.has(t.id) && !/light/i.test(t.p))) return rpdAt(w, a, it, t.x, t.y, t); { const did = joinTank(w, a, it, t); if (did != null) return did; }
  if (/^DoorRemote/.test(it.p) && t.door && !t.def.door!.firelock) return remote(w, a, it, t);
  if (it.p === 'HandLabeler' && !t.body && !t.door && (t.def.item || t.locker || t.def.storage)) { const text = it.text ?? ''; if (!text && !t.label) return tell(w, a, 'Use it in your hand first to set the label.', true); t.label = text || undefined; w.touch(t); dirty(a); w.sound('click', a.x, a.y, 0.4, 5); w.log(a.id, text ? `labelled ${t.def.name} "${text}"` : `took a label off ${t.def.name}`); return tell(w, a, text ? `Labelled: ${text}.` : 'You peel the label off.'); }
  if (/^RubberStamp/.test(it.p) && t.text != null) { const who = it.def.name.replace(/ rubber stamp| stamp/, '').replace(/'s$/, ''), line = `[${/Approved|Denied/.test(it.p) ? who.toUpperCase() : `Stamped: ${who}`}]`; if (t.text.includes(line)) return tell(w, a, 'It already has that stamp.', true); t.text = `${t.text}\n${line}`; w.touch(t); w.sound('clunk', a.x, a.y, 0.7, 7); w.log(a.id, `stamped a ${t.def.name} (${who})`); return true; }
  if (it.p === 'AppraisalTool' && !t.body) { const n = (e: Ent): number => worth(w, e) + (e.items ?? []).reduce((s, i) => { const q = w.get(i); return s + (q ? n(q) : 0); }, 0); w.sound('scanner', a.x, a.y, 0.4, 5); return tell(w, a, `The ${t.def.name} would fetch ${Math.round(n(t))} spesos.`); }
  if (it.p === 'LightReplacer') { if (/^LightTube|^LightBulb/.test(t.p)) { it.level = Math.min(16, (it.level ?? 8) + 1); w.remove(t); w.sound('click', a.x, a.y, 0.4, 5); return true; } if (/light/i.test(t.p) && !t.def.item) { if (!t.broken) return tell(w, a, 'That light works.', true); if ((it.level ??= 8) < 1) return tell(w, a, 'It is out of lights.', true); it.level--; t.broken = false; t.on = true; w.rewire = true; w.touch(t); w.sound('click', t.x, t.y, 0.6, 7); w.log(a.id, 'replaced a light'); return true; } }
  if (it.p === 'ParcelWrap' && t.def.item && !t.holder && !t.nuke && t.p !== 'Parcel') { if ((it.level ??= 30) < 1) return tell(w, a, 'The roll is finished.', true); return begin(w, a, 'Wrapping', 1, () => { if (t.holder || !w.get(t.id)) return; it.level!--; const p = w.create('Parcel', t.x, t.y); p.items = []; w.put(t, p, 'store'); w.sound('rustle', a.x, a.y, 0.5, 6); w.log(a.id, `wrapped up a ${t.def.name}`); }, t.id); }
  if (/Flatpack$/.test(t.p) && toolsOf(it).includes('Pulsing')) { const p = t.p.replace(/Flatpack$/, ''); if (t.holder) return tell(w, a, 'Put it on the floor first.', true); if (!PROTOS[p]) return null; return begin(w, a, `Unpacking ${PROTOS[p].name}`, 2, () => { const x = Math.floor(t.x), y = Math.floor(t.y); if (t.holder || !w.get(t.id)) return; if (w.blocked(x, y)) return void tell(w, a, 'There is no room for it there.', true); w.remove(t); const e = w.create(p, x + 0.5, y + 0.5); w.refreshSolid(e); w.rewire = true; w.sound('deconstruct', e.x, e.y, 0.8, 10); w.log(a.id, `unpacked a ${e.def.name}`); }, t.id); }
  if (flame(it) && (smokable(t) || /^(Candle|Matchstick)/.test(t.p)) && !t.on) return light(w, a, t);
  if (/^(Ashtray)$/.test(t.p) && /Cigarette|Cigar/.test(it.p)) { w.remove(it); dirty(a); return true; }
  void b; return null;
}
/** Used on bare floor or a wall. */
export function gadgetAt(w: World, a: Ent, it: Ent, x: number, y: number): boolean | null {
  const tx = Math.floor(x), ty = Math.floor(y); if (it.p === 'RCD') return build(w, a, it, x, y); if (it.p === 'RPD') return rpdAt(w, a, it, x, y); const h = holoOf(it.p); if (!h) return null; if (Math.hypot(tx + 0.5 - a.x, ty + 0.5 - a.y) > 2.1) return tell(w, a, 'Too far away.', true); if (w.wallId(w.at(tx, ty)) || w.blocked(tx, ty) || !w.floorAt(tx, ty)) return null; if ([...w.on(tx, ty)].some((i) => /^Holo/.test(w.get(i)!.p))) return tell(w, a, 'There is one there already.', true);
  if (h[0] === 'HolosignSecurity' && [...w.bodies].some((i) => { const q = w.get(i)!; return !q.body!.inside && Math.floor(q.x) === tx && Math.floor(q.y) === ty; })) return tell(w, a, 'Somebody is standing there.', true);
  if ((it.charge ??= data.holo.max) < h[1]) return tell(w, a, 'It needs a while to recharge.', true); it.charge -= h[1]; w.burning.add(it.id); const e = w.create(h[0], tx + 0.5, ty + 0.5); e.still = true; e.on = true; if (h[2]) { e.level = h[2]; w.burning.add(e.id); } w.refreshSolid(e); w.sound('sparks', e.x, e.y, 0.4, 7); w.log(a.id, `projected a ${e.def.name}`); return true;
}
function remote(w: World, a: Ent, it: Ent, t: Ent): boolean {
  if (Math.hypot(t.x - a.x, t.y - a.y) > 12 || !clear(w, a, t)) return tell(w, a, 'It cannot reach that from here.', true); if (t.powered === false) return tell(w, a, 'The door has no power.', true);
  const mine = REMOTE[it.p.slice(10)] ?? [], need = t.def.reader ?? []; if (need.length && !need.some((s) => s.every((q) => mine.includes(q)))) { w.sound('deny', a.x, a.y, 0.5, 5); return tell(w, a, 'The door does not answer this remote.', true); }
  const m = it.mode ?? 0; w.sound('click', a.x, a.y, 0.4, 5); if (m === 0) { if (t.bolt) return tell(w, a, 'It is bolted.', true); w.log(a.id, 'worked a door by remote'); return t.door!.state === DOOR.open ? closeDoor(w, t) : (openDoor(w, t), true); }
  if (m === 1) { t.bolt = t.bolt ? undefined : 'shut'; w.sound(t.bolt ? 'bolts_down' : 'bolts_up', t.x, t.y, 0.7, 9); w.touch(t); w.log(a.id, `${t.bolt ? 'bolted' : 'unbolted'} a door by remote`); return true; } t.free = !t.free; w.touch(t); w.log(a.id, `${t.free ? 'opened a door to everybody' : 'locked a door again'} by remote`); return tell(w, a, t.free ? 'Anybody can open it now.' : 'Back to normal.');
}
function build(w: World, a: Ent, it: Ent, x: number, y: number): boolean {
  const r = RCD.list[it.mode ?? 0] as [string, string, number, number, string], [p, name, cost, sec, kind] = r, tx = Math.floor(x), ty = Math.floor(y); if (!w.inside(tx, ty) || tx < 2 || ty < 2 || tx > w.w - 3 || ty > w.h - 3) return false; if (Math.hypot(tx + 0.5 - a.x, ty + 0.5 - a.y) > 2.1) return tell(w, a, 'Too far away.', true); const k = w.at(tx, ty);
  if ((it.charge ??= RCD.max) < cost) { w.sound('empty', a.x, a.y, 0.6, 5); return tell(w, a, 'It is out of matter.', true); }
  const things = () => [...w.on(tx, ty)].map((i) => w.get(i)!).filter((q) => !q.def.item && !/^(Cable|GasPipe|Puddle|Decal)/.test(q.p)), body = () => [...w.bodies, ...w.beasts].some((i) => { const q = w.get(i); return !!q?.body && !q.body.inside && !q.body.eye && Math.abs(q.x - tx - 0.5) < 0.78 && Math.abs(q.y - ty - 0.5) < 0.78; });
  const why = () => { const wall = w.wallId(k), floor = w.floor[k] && w.floorId(k) !== 'Lattice';
    if (kind === 'floor') return wall ? 'There is a wall there.' : floor && (p === 'Plating' || w.floorId(k) !== 'Plating') ? 'There is a floor there already.' : null; if (kind === 'gone') return wall ? (/Reinforced|Plastitanium|Shuttle/.test(wall) && !/Window/.test(wall) ? 'That is too much for it.' : null) : things().some((q) => q.door || /light/i.test(q.p)) ? null : 'Nothing there that it can take apart.'; if (!floor) return 'It needs a floor to stand on.';
    if (kind === 'cable') return null; if (kind === 'light') return things().some((q) => /light/i.test(q.p)) ? 'There is a light there.' : wall && !/Window|Grille/.test(wall) ? null : 'It goes on a wall.'; if (kind === 'window' && wall === 'Grille') return null; return wall || things().length ? 'Something is in the way.' : body() ? 'Somebody is standing there.' : null; };
  const bad = why(); if (bad) return tell(w, a, bad, true); w.sound('spark', a.x, a.y, 0.5, 8);
  return begin(w, a, kind === 'gone' ? 'Taking it apart' : `Building ${name.toLowerCase()}`, sec, () => {
    const no = why(); if (no || it.holder !== a.id || (it.charge ?? 0) < cost) return void (no && tell(w, a, no, true)); it.charge! -= cost; dirty(a);
    if (kind === 'wall') w.setTile(k, { wall: p }); else if (kind === 'floor') w.setTile(k, { floor: p }); else if (kind === 'window') w.setTile(k, { wall: p, grille: w.wallId(k) === 'Grille' ? 1 : 0 }); else if (kind === 'cable') w.setTile(k, { under: w.under[k] | (1 << Number(p)) });
    else if (kind === 'gone') { const d = things().find((q) => q.door || /light/i.test(q.p)); if (w.wallId(k)) w.setTile(k, { wall: null, grille: 0 }); else if (d) { w.remove(d); } }
    else { const e = w.create(p, tx + 0.5, ty + 0.5, kind === 'light' ? [0, 1, 2, 3].find((d) => { const j = k + [w.w, -w.w, 1, -1][d]; return !w.wallId(j) && w.floor[j]; }) ?? 0 : 0); e.still = true; w.refreshSolid(e); w.rewire = true; }
    w.sound('deconstruct', tx + 0.5, ty + 0.5, 0.7, 10); w.log(a.id, kind === 'gone' ? `took something apart at ${tx},${ty}` : `built a ${name.toLowerCase()} at ${tx},${ty}`);
  }, 0, 'build', true);
}
/** First one end, anywhere at all. Then the other, where they stand. Then neither. */
function portal(w: World, a: Ent, t: Ent) {
  const l = (t.ends ??= []).filter((i) => w.get(i)); if (l.length >= 2) { for (const i of l) { const q = w.get(i); if (q) w.remove(q); w.portals.delete(i); } t.ends = []; w.sound('blink', a.x, a.y, 0.6, 10); return void tell(w, a, 'Both portals fold up.'); }
  const e = w.create(l.length ? 'PortalRed' : 'PortalBlue', a.x, a.y); e.still = true; e.level = P.life; w.portals.add(e.id); t.ends = [...l, e.id]; a.body!.portAt = w.tick + P.wait * TICK_RATE; if (l.length) { w.get(l[0])!.link = e.id; e.link = l[0]; } w.sound('blink', a.x, a.y, 0.9, 14); w.log(a.id, 'opened a portal'); tell(w, a, l.length ? 'The two are joined.' : 'It opens on somewhere. It does not say where.');
}
const clear = (w: World, a: Ent, b: Ent) => { const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2); for (let i = 1; i < n; i++) { const x = Math.floor(a.x + ((b.x - a.x) * i) / n), y = Math.floor(a.y + ((b.y - a.y) * i) / n); if ((x !== Math.floor(b.x) || y !== Math.floor(b.y)) && w.opaque(x, y)) return false; } return true; };
/** What a counter would tick at here. */
export function rads(w: World, a: Ent): number { let n = radsAt(w, a.x, a.y); for (const id of w.cores) { const e = w.get(id); if (e?.core) n += e.core.e / 400 / (1 + ((a.x - e.x) ** 2 + (a.y - e.y) ** 2) / 6); } for (const q of w.near(a.x, a.y, 5)) if (/Uranium|^Anomaly(Pyro|Blue|Grav|Elec)/.test(q.p)) n += 0.3 / (1 + (q.x - a.x) ** 2 + (q.y - a.y) ** 2); return n; }
function under(w: World, a: Ent) { const k = w.at(Math.floor(a.x), Math.floor(a.y)), u = w.under[k], l = ['high-voltage cable', 'medium-voltage cable', 'low-voltage cable', 'an air supply pipe', 'a waste pipe', 'a grey gas pipe', 'an amber gas pipe', 'a green gas pipe'].filter((_, i) => u & (1 << i)); const s = l.join('+'); if (a.body!.tray === s) return; a.body!.tray = s; tell(w, a, l.length ? `Under the floor: ${l.join(', ')}.` : 'Nothing runs under here.'); }

export function gadgetPanel(w: World, e: Ent): object | null {
  if (e.p === 'RCD') return { kind: 'desk', title: 'Rapid builder', note: `${e.charge ?? RCD.max} of ${RCD.max} matter. Choose, then tap where it goes.`, btns: RCD.list.map((r, i) => ['pick', i, '', `${r[1]}\u00a0·\u00a0${r[2]}`, (e.mode ?? 0) === i ? 1 : 0]) };
  if (e.p === 'HandLabeler') return { kind: 'desk', title: 'Labeler', note: e.text ? `Set to "${e.text}". Tap things to label them.` : 'Type a label, then tap things to label them. An empty label peels them off.', ask: { do: 'label', label: 'Label', go: 'Set', max: 24 } };
  if (/^RadioHandheld/.test(e.p)) return { kind: 'desk', title: 'Handheld radio', note: `Speaks on ${/Security/.test(e.p) ? 'Security' : 'Common'}, no headset needed.`, ask: { do: 'speak', label: 'What to say', go: 'Say it', max: 200 } }; void w; return null;
}
export function gadgetRun(w: World, a: Ent, t: Ent, what: string, v: number, s: string): boolean | null {
  if (t.p === 'RCD' && what === 'pick' && RCD.list[v | 0]) { t.mode = v | 0; w.touch(t); w.sound('click', a.x, a.y, 0.3, 4); return true; }
  if (t.p === 'HandLabeler' && what === 'label') { t.text = clean(s, 24); w.touch(t); return true; }
  if (/^RadioHandheld/.test(t.p) && what === 'speak') { const text = clean(s, 200); if (!text || t.holder !== a.id || a.body!.life.state || (t.busyUntil ?? 0) > w.tick || jammed(w, a)) return false; t.busyUntil = w.ticks(3); w.radio(/Security/.test(t.p) ? 'Security' : 'Common', text, w.nameOf(a)); w.log(a.id, `[handheld] ${text}`); return true; } return null;
}
const jammed = (w: World, a: Ent) => [...w.jammers].some((i) => { const q = w.get(i); if (!q) return false; const o = w.owner(q); return Math.hypot(o.x - a.x, o.y - a.y) < 7; });

/** Once a second: whatever is lit burns down, projections fade, tools recharge, and portals take who steps in. */
export function gadgetTick(w: World) {
  for (const id of w.burning) {
    const e = w.get(id); if (!e) { w.burning.delete(id); continue; } const h = holoOf(e.p); if (h) { e.charge = Math.min(data.holo.max, (e.charge ?? data.holo.max) + 1); if (e.charge >= data.holo.max) w.burning.delete(id); continue; }
    if (!e.on) { w.burning.delete(id); continue; } const o = w.owner(e), k = w.at(Math.floor(o.x), Math.floor(o.y)), hot = flame(e); if (hot && w.gas.pressure(k) < 5) { e.on = false; w.touch(e); if (o.body) dirty(o); continue; }
    if (hot && !/^Candle/.test(e.p)) w.gas.ignite(k, 500, 50, false);
    if (smokable(e) && o.body && o.body.slots.mask === e.id && w.seconds % data.smoke.every < 1) { const l = o.body.life; l.chem.Nicotine = (l.chem.Nicotine ?? 0) + data.smoke.nicotine * data.smoke.every; for (const [c, n] of Object.entries(e.soln ?? {})) l.chem[c] = (l.chem[c] ?? 0) + n / (data.smoke.puffs / data.smoke.every); }
    if (--e.level! > 0) continue; e.on = false; e.level = 0; w.burning.delete(id);
    if (/^Holo/.test(e.p)) { w.remove(e); continue; } if (smokable(e)) { const { x, y } = o, s = e.slot, b = o.body; w.remove(e); const n = w.create('CigaretteSpent', x, y); if (b && s && !w.get(b.slots[s] ?? 0) && s === 'mask') w.put(n, o, s); if (b) dirty(o); continue; }
    w.touch(e); if (o.body) dirty(o); if (/^Candle/.test(e.p)) w.remove(e);
  }
  for (const id of w.bodies) { const b = w.get(id)!.body!; for (const h of b.hands) { const it = w.get(h); if (it?.p === 'TRayScanner' && it.on) under(w, w.get(id)!); } }
}
/** Ten times a second or so: stepping into a portal. */
export function portalTick(w: World) {
  for (const id of w.portals) {
    const e = w.get(id); if (!e) { w.portals.delete(id); continue; } if (w.tick % TICK_RATE < 2 && --e.level! <= 0) { w.portals.delete(id); w.remove(e); const o = w.get(e.link ?? 0); if (o) { w.portals.delete(o.id); w.remove(o); } continue; }
    for (const q of [...w.near(e.x, e.y, 1)]) { if (!q.body || q.body.inside || q.body.eye || q.body.seat || Math.hypot(q.x - e.x, q.y - e.y) > 0.5 || (q.body.portAt ?? 0) > w.tick) continue; q.body.portAt = w.tick + P.wait * TICK_RATE; const o = w.get(e.link ?? 0); let x = o?.x ?? 0, y = o?.y ?? 0; if (!o) for (let i = 0; i < 60; i++) { x = w.rng.int(w.w - 4) + 2.5; y = w.rng.int(w.h - 4) + 2.5; if (w.floorAt(Math.floor(x), Math.floor(y)) && !w.blocked(Math.floor(x), Math.floor(y)) && w.map.area[w.at(Math.floor(x), Math.floor(y))]) break; } w.sound('blink', e.x, e.y, 0.8, 12); whisk(w, q, x, y); w.sound('blink', x, y, 0.8, 12); w.log(q.id, 'stepped through a portal'); }
  }
}
