// Pipes and air on the screen (v0.10.2 FUI; docs/SYSTEMS-V10.md stage 3): lay a pipe in two taps, read a network on one card
// and the air at a glance. UI only: it reads js/game/world/gas.js and js/game/world/pipes.js and sends commands.
//   THE PIPES
//   isFlowPart(b), isFlowDef(d)  a machine a pipe may join; a def of the pipes and air group
//   netView(s, i | b)            a network in words: { net, pct, zone 'safe'|'high'|'danger'|'none'|'flows' (air passing), holds, amount, capacity, fills, uses }
//   dial(v)                      the pressure gauge: a drawn dial with a safe, a high and a danger part, its word under it
//   flowPeek(ctx, b)             what a machine's card gains (mechui.js mechPeek): the gauge, its one control, Connect; or null
//   flowFix(ctx, b | i, id)      the one button for a trouble pipes.js names
//   flowFam(id)                  'valve' (open, shut) or 'machine' (running, stopped) for a lever's words
//   pipePeek(ctx, i)             the card of a pipe on tile i: { head, body, acts } or null (peek.js)
//   startPipe(ctx, o)            the pipe tool: tap two machines and place the route, or draw by hand; o: { from: building id | { i: voxel } }
//   pipesOffered, pipesSummary, pipesLegend, pipesDetails      the Pipes row of the overlay picker
//   THE AIR
//   airView(s, i)                the air at voxel i in words: { node, level, word, text, fix, room }
//   airPeek(ctx, i)              the card of a room's air while the Air overlay is on (peek.js)
//   fillAir(s, z, out, st)       the Air overlay's classes (overlays.js), airSummary, airDetails
//   BOTH
//   mountFlow(ctx)               the drawing hooks: { tap(wpt), destroy() } (called by mechui.js mountMech)
//   FLOW_SETUPS, flowSetupCards(ctx, make), startFlowSetup(ctx, id)     the three ready-made setups
//   flowGuideArt(id)             the Guide articles' pictures
// t-keys: flow3.*
import { h, onTap, icon } from './kit.js';
import { t, has, list } from './strings.js';
import { TILE, W, H, N, PLANE, CW, CH, zS, TER_FLOOR, getBit } from '../game/core/grid.js';
import { BUS } from '../game/core/bus.js';
import { structDef, hasFlag, def } from '../game/core/content.js';
import { footprint, boilerState } from '../game/world/power.js';
import { roomInfo } from '../game/world/rooms.js';
import { layoutPipes, drawPipes, layoutAir, drawAir, airRank, FLOW_LOOK, AIR_LOOK } from '../engine/render/flow3.js';
import { partName, nearSpot } from './linkui.js';
import { ghost, anchorFor, nextRot, needsText } from '../game/tools/place.js';
import { levelText } from '../game/tools/levels.js';
import { lockedWhy } from './architect.js';
import { defThumb } from './thumbs.js';
import { FL } from '../game/world/pass.js';
import { GAS } from '../data/flow3.js';
import { isWell } from '../game/world/pumps.js';
import { mechWhy } from '../game/world/sensors.js';
import * as GAS_JS from '../game/world/gas.js';
import * as PIPES_JS from '../game/world/pipes.js';

// ---- what the sim answers ---------------------------------------------------------------------------------------------------
// gas.js (owner AIR) and pipes.js (owner PIPE). Every read goes through here, guarded: a part that is not there says nothing.
let G = GAS_JS, P = PIPES_JS;
/** Tests: stand-ins for the two sim modules. */
export function bindFlow(gas, pipes) { if (gas) G = gas; if (pipes) P = pipes; }
const ask = (M, fn, ...a) => (M && typeof M[fn] === 'function' ? safe(() => M[fn](...a)) : null);

const T = TILE;
const safe = (fn, d = null) => { try { return fn(); } catch (_) { return d; } };
const cap = (x) => (x ? x.charAt(0).toUpperCase() + x.slice(1) : x);
const low = (x) => (x ? x.charAt(0).toLowerCase() + x.slice(1) : x);
const clock = () => (typeof performance !== 'undefined' ? performance.now() : 0);
const xyz = (i) => [i % W, ((i % PLANE) / W) | 0, (i / PLANE) | 0];
const nameOf = (b) => { const d = b && structDef(b.def); return d ? d.name : ''; };

// ---- the air in words ------------------------------------------------------------------------------------------------------
const known = (L, i) => !L.fog || getBit(L.fog, i) === 1;
const roomIdAt = (s, i) => (s.rt.room ? s.rt.room[i] | 0 : 0);
/** "Forge room" for the room at i; the open air, or a cave, for the rest. */
function placeWord(s, i) {
  const id = roomIdAt(s, i), inf = id ? safe(() => roomInfo(s, id)) : null, r = inf ? def('room', inf.role) : null;
  if (id) return r && r.name ? r.name : t('flow3.air.room');
  return ((i / PLANE) | 0) >= zS ? t('flow3.air.outside') : t('flow3.air.cave');
}
const COUNT = ['zero', 'one', 'two', 'three', 'four', 'five', 'six'];
/** What can make air of this level bad: a fire makes smoke, people and refuse use the air up, firedamp seeps from the rock. */
const LIVING = Object.freeze(['people', 'refuse', 'corpse']);
const blames = (level, a, what) => (level === 'explosive' ? what === 'seep' : level === 'scalding' ? false : what === 'seep' ? false : (level === 'stale' || (level === 'choking' && (a.foul | 0) > (a.smoke | 0))) === LIVING.includes(what));
/** "two forges", "a forge", "14 people" */
function makers(what, n) {
  if (has('flow3.made.' + what)) return t('flow3.made.' + what, { n, c: COUNT[n] || n });
  const d = structDef(what), name = d ? low(d.name).split(' and ')[0] : what;   // 'Forge and anvil' is a forge here
  return n === 1 ? t(/^[aeio]/.test(name) ? 'flow3.made.oneAn' : 'flow3.made.one', { name }) : t('flow3.made.many', { c: COUNT[n] || String(n), name });
}
const LEVELS = Object.freeze(['fresh', 'stale', 'smoky', 'choking', 'scalding', 'explosive']);
const DAMP_AT = GAS.find((g) => g.id === 'firedamp').warn / 10;
/** The air at voxel i as the screen names it: firedamp shows from the moment its letter comes, before it can burn. */
function airOf(s, i) { const a = ask(G, 'gasAt', s, i); return a && a.level === 'fresh' && a.firedamp >= DAMP_AT ? { ...a, level: 'explosive' } : a; }
/** Does a pipe grille move the air of node id? */
const pipedAir = (s, id) => s.bld.some((b) => { if (!b || b.def !== 'grille' || b.st !== 'done') return false; const g = ask(P, 'grilleState', s, b); return !!(g && g.way && !g.shut) && ask(G, 'nodeOf', s, ((b.z | 0) * H + b.y) * W + b.x) === id; });
export const levelWord = (l) => t('flow3.lv.' + (LEVELS.includes(l) ? l : 'fresh'));

/**
 * The air at voxel i in words, or null: { node, level, word, room, text, fix, moves, amounts, pressure }.
 *   text   'Smoky: two forges and no way out.'     fix  { id, label } the one thing to do, or null
 */
export function airView(s, i) {
  const a = airOf(s, i);
  if (!a) return null;
  const n = ask(G, 'gasNode', s, a.node) || a, level = LEVELS.includes(a.level) ? a.level : 'fresh';
  const made = (n.made || []).filter((m) => m && m[1] > 0 && blames(level, a, m[0])).map((m) => makers(m[0], m[1]));
  const ways = waysOut(n.openings || []);
  const out = { node: a.node, level, word: levelWord(level), room: placeWord(s, i), pressure: a.pressure, amounts: a, openings: n.openings || [], made: n.made || [], fix: null };
  const cause = made.length ? list(made, 2) : t('flow3.air.cause.' + level);
  out.text = level === 'fresh' ? t(ways.n ? 'flow3.air.fine' : pipedAir(s, a.node) ? 'flow3.air.finePipe' : 'flow3.air.fineShut') : t('flow3.air.say', { word: out.word, cause, way: ways.text });
  const f = n.fix && typeof n.fix === 'object' ? n.fix.id || n.fix.k : n.fix;
  if (level !== 'fresh') out.fix = airFix(s, f || (level === 'explosive' ? 'vent' : ways.sky ? null : 'chimney'));
  return out;
}
/** How the air gets out of a node: { n, sky, text }. */
function waysOut(openings) {
  const open = openings.filter((o) => o && o.by !== 'shut' && o.by !== 'doorshut'), sky = open.some((o) => o.to === 'sky' || o.by === 'sky' || o.by === 'vent' || o.by === 'chimney');
  const shut = openings.some((o) => o && !open.includes(o));
  return { n: open.length, sky, text: sky ? t('flow3.way.little') : open.length ? t('flow3.way.inside') : t(shut ? 'flow3.way.shut' : 'flow3.way.none') };
}
/** A fix as one button: the part it places, or null. */
const AIR_FIX = Object.freeze({ chimney: 'chimney', vent: 'ventshaft', ventshaft: 'ventshaft', fan: 'bellowsfan', bellowsfan: 'bellowsfan', door: 'door' });
function airFix(s, id) {
  const defId = AIR_FIX[id], d = defId ? structDef(defId) : null;
  return d ? { id, def: defId, label: t('flow3.fix.' + (has('flow3.fix.' + id) ? id : 'build'), { name: low(d.name) }), locked: lockedWhy(s, d) } : null;
}

// ---- the pipes: what the sim has, as the screen needs it ----------------------------------------------------------------------
/** The rows pipes.js gives a building that a pipe may join (its PART table), or null. */
const partRow = (b) => (b ? ask(P, 'pipePart', b) : null);
export const isFlowPart = (b) => !!partRow(b);
/** A def of the pipes and air group: the wires of the Build menu, and the overlay that shows while one is placed. */
const FLOW_DEFS = Object.freeze(['pipe', 'valve', 'tank', 'grille', 'radiator', 'steamengine']);
export const isFlowDef = (d) => !!d && FLOW_DEFS.includes(d.id);
const tilesOfB = (b) => { const [x0, y0, x1, y1] = footprint(b), out = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push((b.z | 0) * PLANE + y * W + x); return out; };
const netAtI = (s, i) => ask(P, 'netAt', s, i);
/** The words a lever and a card use for it: a valve is open or shut, the rest run or stop. */
export const flowFam = (id) => (id === 'valve' ? 'valve' : id === 'grille' || id === 'radiator' || id === 'steamengine' ? 'machine' : null);
/** The network a building is on, or null. */
export function netOfB(s, b) {
  if (!b) return null;
  for (const i of tilesOfB(b)) { const n = netAtI(s, i); if (n) return n; }
  return null;
}
const GASSY = Object.freeze(['air', 'smoke', 'foul', 'firedamp']);
const ZONES = Object.freeze({ high: 80, danger: 100, top: 130 });
/** A network in words, or null. at: a voxel or a building. */
export function netView(s, at) {
  const net = typeof at === 'number' ? netAtI(s, at) : netOfB(s, at);
  if (!net) return null;
  const pct = net.limit > 0 ? Math.round((net.pressure * 100) / net.limit) : 0;
  const zone = !net.holds || !(net.amount > 0) ? (GASSY.includes(net.holds) && net.moved > 0 ? 'flows' : 'none') : pct >= ZONES.danger ? 'danger' : pct >= ZONES.high ? 'high' : 'safe';
  const names = (l) => [...new Set((l || []).map((e) => (Array.isArray(e) ? e[0] : e && typeof e === 'object' ? e.id : e)).filter((id) => s.bld[id]).sort((a, b) => a - b))].map((id) => s.bld[id]);
  return { net, id: net.id, pct, zone, holds: net.holds || null, holdsWord: holdsWord(net.holds), amount: net.amount | 0, capacity: net.capacity | 0, fills: names(net.sources), uses: names(net.uses), leaks: (net.leaks || []).length, flushing: !!net.flush };
}
/** A trouble the sim names, as one sentence. w: { key, args, why | text }. */
const airy = (n) => !!n && n.fix === 'pump' && GASSY.includes(n.holds);   // still air in a pipe is no trouble: a fan moves it, nothing 'fills' it
const sayWhy = (w) => { const a = { ...(w.args || {}) }; if (a.has) a.has = low(holdsWord(a.has)); return has(w.key) ? t(w.key, a) : cap(w.why || w.text || '') + '.'; };
export const holdsWord = (k) => (k ? (has('flow3.holds.' + k) ? t('flow3.holds.' + k) : k) : t('flow3.holds.none'));

// ---- the dial ----------------------------------------------------------------------------------------------------------------
const arc = (cx, cy, r, a, b) => { const p = (q) => { const w = Math.PI * (1 - q); return `${(cx + Math.cos(w) * r).toFixed(1)} ${(cy - Math.sin(w) * r).toFixed(1)}`; }; return `M${p(a)}A${r} ${r} 0 0 1 ${p(b)}`; };
/** The pressure gauge: green and whole while safe, amber and notched while high, red and toothed in danger, a needle, the word. */
export function dial(v) {
  const f = (x) => Math.max(0, Math.min(1, x / ZONES.top)), a = f(ZONES.high), b = f(ZONES.danger), q = f(v.pct), w = Math.PI * (1 - q);
  const nx = 58 + Math.cos(w) * 34, ny = 54 - Math.sin(w) * 34;
  const svg = `<svg viewBox="0 0 116 62" width="116" height="62" aria-hidden="true"><path d="${arc(58, 54, 44, 0, 1)}" stroke="rgba(0,0,0,.55)" stroke-width="16" fill="none"/>`
    + `<path d="${arc(58, 54, 44, 0, a - 0.012)}" stroke="#6fbf5e" stroke-width="11" fill="none"/><path d="${arc(58, 54, 44, a, b - 0.012)}" stroke="#f0b23c" stroke-width="11" fill="none" stroke-dasharray="7 2"/><path d="${arc(58, 54, 44, b, 1)}" stroke="#ef5b45" stroke-width="11" fill="none" stroke-dasharray="3 2"/>`
    + `<path d="M58 54L${nx.toFixed(1)} ${ny.toFixed(1)}" stroke="#fff6d8" stroke-width="3.5" stroke-linecap="round"/><circle cx="58" cy="54" r="5.5" fill="#fff6d8"/><circle cx="58" cy="54" r="2.2" fill="#2a1e18"/></svg>`;
  return h('div.ec-flow-dial.' + v.zone, { role: 'meter', 'aria-label': t('flow3.dial.a'), 'aria-valuenow': String(v.pct), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuetext': t('flow3.zone.' + v.zone) },
    h('span', { html: svg }), h('b', { text: t('flow3.zone.' + v.zone) }), h('small', { text: v.zone === 'none' || v.zone === 'flows' ? t('flow3.dial.' + v.zone) : t('flow3.dial.of', { n: v.pct }) }));
}
const ARMS = [[1, -1, 1], [2, 1, 0], [4, 1, 1], [8, -1, 0]];   // [join bit, step, along y]
/** The way air goes in a pipe: counted from what fills it now, as a fan may draw from it or push into it. */
function orient(s, pieces) {
  const nets = new Map();
  for (const p of pieces) if (GASSY.includes(p.holds) && p.net && !p.plan) { let l = nets.get(p.net); if (!l) nets.set(p.net, l = new Map()); l.set(p.i, p); }
  for (const l of nets.values()) {
    const v = netView(s, l.keys().next().value), q = [];
    for (const b of v ? v.fills : []) for (const i of tilesOfB(b)) for (const [, k, y] of [...ARMS, [0, 0, 0]]) { const p = l.get(i + k * (y ? W : 1)); if (p && !q.includes(p)) q.push(p); }
    if (!q.length) continue;
    for (const p of l.values()) p.d = -1;
    for (const p of q) p.d = 0;
    for (let n = 0; n < q.length; n++) for (const [bit, k, y] of ARMS) { const p = q[n].m & bit ? l.get(q[n].i + k * (y ? W : 1)) : null; if (p && p.d < 0) { p.d = q[n].d + 1; q.push(p); } }
  }
  return pieces;
}
const PI = {
  /** The pipe on voxel i, or null: { i, mat, st, net }. */
  at: (s, i) => ask(P, 'pipeAt', s, i),
  /** Every pipe on level z, joined up, as flow3.js layoutPipes wants them. */
  pieces: (s, z) => orient(s, ask(P, 'pipePieces', s, z) || []),
  nets: (s) => ask(P, 'pipeNets', s) || [],
  mats: (s) => ask(P, 'pipeMats', s) || [],
  /** { path, cost, holds } or { why }. */
  route: (s, from, to, mat) => ask(P, 'pipeRoute', s, from, to, mat),
  lay: (path, mat, holds = null) => ({ t: 'pipe', op: 'lay', path, ...(mat ? { mat } : {}), ...(holds ? { holds } : {}) }),
  take: (path) => ({ t: 'pipe', op: 'take', path }),
  /** 'mend', 'lag', 'relief' or 'flush' at a voxel or a machine. */
  op: (op, at) => ({ t: 'pipe', op, ...(typeof at === 'number' ? { i: at } : { bId: at.id }) }),
  valve: (bId, set, at) => ({ t: 'pipe', op: 'valve', bId, set, ...(at === undefined ? {} : { at }) }),
};

// ---- the cards -------------------------------------------------------------------------------------------------------------------
const btn = (cls, act, label, aria, fn) => { const x = h('button.ec-mech-c' + cls, { type: 'button', 'data-act': act, 'aria-label': aria || label }, h('span', { text: label })); onTap(x, fn); return x; };
export function goTo(ctx, b) {
  if (ctx.deep && ctx.setLevel) ctx.setLevel(b.z | 0);
  ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y, z: b.z | 0 });
  ctx.centerOn((b.x + 0.5) * T, (b.y + 0.5) * T);
}
/** Two machines as buttons, then '+2 more'. In landscape their names only: there a card has one short screen, and the map beside it shows them. */
function partList(ctx, items, none) {
  if (!items.length) return [h('span.ec-mech-w.ec-mech-none', { text: none })];
  if (ctx.ui && ctx.ui.landscape) return [h('span.ec-mech-w.ec-flow-names', { text: list([...items.slice(0, 2).map((x) => partName(ctx.s, x)), ...(items.length > 2 ? [t('mech2.s.more', { n: items.length - 2 })] : [])], 3) })];
  const out = items.slice(0, 2).map((x) => btn('.name', 'flow-go', partName(ctx.s, x), t('mech2.a.go', { name: partName(ctx.s, x) }), () => goTo(ctx, x)));
  if (items.length > 2) out.push(h('span.ec-mech-w', { text: t('mech2.s.more', { n: items.length - 2 }) }));
  return out;
}
/** The gauge beside what the network holds, what fills it and what uses it. self: the machine whose card this is. */
export function netBlock(ctx, v, self = null) {
  const others = (l) => l.filter((b) => !self || b.id !== self.id);
  const row = (what, all) => { const items = others(all); return h('div.ec-flow-row', null, h('span.ec-flow-k', { text: t(`flow3.net.${what}${items.length && items.length < all.length ? 'Too' : ''}`) }), partList(ctx, items, t('flow3.net.none'))); };
  const only = (l) => !!self && l.length === 1 && l[0] === self;   // its own card need not say so
  const fill = v.capacity > 0 ? Math.min(100, Math.round((v.amount * 100) / v.capacity)) : 0;
  return h('div.ec-flow', { 'data-zone': v.zone }, dial(v),
    h('div.ec-flow-facts', null,
      h('p.ec-flow-has', null, h('b', { text: v.holdsWord }), v.holds && v.zone !== 'flows' ? h('span', { text: t('flow3.net.full', { p: fill }) }) : null),
      v.zone === 'flows' ? null : h('span.ec-flow-tank', { 'aria-hidden': 'true' }, h('i.' + (v.holds || 'none'), { style: { width: fill + '%' } }))),
    h('div.ec-flow-rows', null, ...(GASSY.includes(v.holds) && !v.fills.length ? [row('joins', v.uses)]   // still air: only what the pipe joins
      : [only(v.fills) ? null : row('fills', v.fills), only(v.uses) || !(v.fills.length + v.uses.length) ? null : row('uses', v.uses)])));
}
/** Machines whose card always offers Connect; a bench or a bath does once the hold has a pipe. */
const OWN = Object.freeze([...FLOW_DEFS, 'pump', 'boiler', 'bellowsfan']);
/** 'Now: turning at 80%': what a pipe machine does, or null (then mechui.js says running or stopped). */
function nowOf(s, b, v) {
  if (b.def === 'steamengine') { const e = ask(P, 'engineState', s, b); return e ? t(e.pct > 0 ? 'flow3.now.turns' : 'flow3.now.still', { n: e.pct }) : null; }
  if (b.def === 'boiler') return v ? t(boilerState(b).lit ? 'flow3.now.steams' : 'flow3.now.cold') : null;
  if (b.def === 'radiator') return t(ask(P, 'radiatorOn', s, b) ? 'flow3.now.warm' : 'flow3.now.cold');
  if (b.def === 'grille') { const g = ask(P, 'grilleState', s, b); return g ? t('flow3.grille.' + (g.shut ? 'shut' : g.way || 'rest'), { what: v && v.holds ? low(v.holdsWord) : t('flow3.grille.what') }) : null; }
  return null;
}
/** What a pipe part adds to its machine card (mechui.js mechPeek): { sub, body, acts } or null. */
export function flowPeek(ctx, b) {
  if (!b || b.st !== 'done' || !isFlowPart(b)) return null;
  const s = ctx.s, v = safe(() => netView(s, b)), w = safe(() => mechWhy(s, b)), held = !!(w && w.key === 'mech2.why.sourceOff' && w.args && s.bld[w.args.src]);   // held: its lever or sensor has the say
  if (!v && !OWN.includes(b.def) && !PI.nets(s).length) return null;
  const ctl = safe(() => controlOf(ctx, b, v)), body = v || ctl ? h('div.ec-flow-box', null, v ? netBlock(ctx, v, b) : null, ctl && !held ? ctl.line : null) : null;
  return { sub: (ctl && ctl.word) || nowOf(s, b, v), piped: !!v, held, note: b.def === 'boiler' && !v ? t('flow3.boiler.alone') : null, body, acts: [[t('flow3.b.connect'), () => startPipe(ctx, { from: b.id }), 'flow-connect']] };
}
/** A def the menus leave out: the wrapping (a pipe's card asks for it). */
export const flowHidden = (d) => !!d && d.id === 'pipelag';
const place = (ctx, id) => { const d = structDef(id), why = d ? lockedWhy(ctx.s, d) : 'x'; if (why) ctx.toast(`${d ? d.name : ''}: ${why}`, 'bad'); else ctx.startTool({ kind: 'place', def: id }); };
const again = (ctx) => { const q = ctx.ui && ctx.ui.sel; if (q && !ctx.ui.sheet && !ctx.ui.tool) ctx.select(q, false, true); };
/** The one button that puts a pipe's, a valve's or a boiler's trouble right: { id, label, run } or null. at: a building or a voxel. */
export function flowFix(ctx, at, id) {
  const r = (run) => ({ id, label: t('flow3.fix.' + id), run });
  switch (id) {
    case 'mend': case 'lag': case 'relief': case 'flush': return r(() => ctx.send(PI.op(id, at), t('flow3.did.' + id), false, () => again(ctx)));
    case 'pipe': return r(() => startPipe(ctx, typeof at === 'number' ? {} : { from: at.id }));
    case 'pump': case 'boiler': {   // one stands on the pipe already: that is where to look
      const v = netView(ctx.s, at), have = v && v.fills.find((b) => b.def === id);
      return have ? { id, label: t('flow3.fix.see', { name: low(nameOf(have)) }), run: () => goTo(ctx, have) } : r(() => place(ctx, id));
    }
    case 'open': return r(() => ctx.send(PI.valve(at.id, 'open'), null, false, () => again(ctx)));
    case 'fuel': return r(() => { if (ctx.openSubject) ctx.openSubject(); else ctx.toast(t('flow3.did.fuel')); });
    default: return null;
  }
}
const stepBtns = (ctx, v, o) => {   // [- value +], 44 pt each
  const b = (act, ic, label, d) => { const n = Math.max(o.min, Math.min(o.max, v + d * o.step)), x = h('button.ec-mech-c' + (n === v ? '.dim' : ''), { type: 'button', 'data-act': act, 'aria-label': label }, h('span', { html: icon(ic) })); onTap(x, () => { if (n !== v) o.set(n); }); return x; };
  return h('span.ec-mech-step', { role: 'group', 'aria-label': o.label }, b('flow-minus', 'minus', t('mech2.a.less'), -1), h('b', { text: o.text(v), 'aria-live': 'polite' }), b('flow-plus', 'plus', t('mech2.a.moreAt'), 1));
};
const segment = (label, items) => h('span.ec-mech-seg', { role: 'group', 'aria-label': label }, ...items.map(([act, word, on, fn]) => { const x = btn(on ? '.on' : '', act, word, word, fn); x.setAttribute('aria-pressed', on ? 'true' : 'false'); return x; }));
// taps come faster than the worker's patches: what was just asked for stands until the hold answers (1.5 s at most)
let asked = null;
function sendSet(ctx, b, cmd, set) {
  asked = { id: b.id, set, until: clock() + 1500 };
  const r = ctx.send(cmd, null, false, (q) => { if (!q || !q.ok) asked = null; again(ctx); });
  if (r && r.ok === false && !r.queued) asked = null;
  again(ctx);
}
const now = (b, st) => (st && asked && asked.id === b.id && clock() < asked.until ? { ...st, ...asked.set } : st);
/** The one control of a valve, a grille or a fan on a pipe: { line, word } or null. */
function controlOf(ctx, b, v) {
  const s = ctx.s, line = h('div.ec-mech-s');
  if (b.def === 'valve') {
    const st = now(b, ask(P, 'valveState', s, b));
    if (!st) return null;
    const cur = st.shut ? 'shut' : st.over ? 'over' : 'open', at = st.at || 80, go = (set, n) => sendSet(ctx, b, PI.valve(b.id, set, set === 'over' ? n : undefined), { shut: set === 'shut', over: set === 'over', at: n });
    line.append(segment(t('flow3.valve.a'), ['open', 'shut', 'over'].map((k) => ['flow-valve-' + k, t('flow3.valve.' + k), k === cur, () => go(k, at)])));
    const box = h('div.ec-flow-ctl', null, line);
    if (cur === 'over') box.append(h('div.ec-mech-s', null, h('span.ec-mech-w', { text: t('flow3.valve.above') }), stepBtns(ctx, at, { min: 40, max: 95, step: 5, label: t('flow3.valve.above'), text: (n) => n + '%', set: (n) => go('over', n) })));
    return { line: box, word: t('flow3.valve.now.' + (st.blow ? 'blow' : cur)) };
  }
  if (b.def === 'grille' && v && v.holds !== 'steam' && !GASSY.includes(v.holds)) {
    const st = now(b, ask(P, 'grilleState', s, b));
    if (!st) return null;
    line.append(h('span.ec-mech-w', { text: t('flow3.grille.keep') }), stepBtns(ctx, st.depth | 0, { min: 0, max: 7, step: 1, label: t('flow3.grille.keep'), text: (n) => String(n), set: (n) => sendSet(ctx, b, { t: 'pipe', op: 'grille', bId: b.id, depth: n }, { depth: n }) }));
    return { line, word: null };
  }
  if (b.def === 'bellowsfan' && v) {
    const st = now(b, { way: ask(P, 'fanWay', s, b) });
    if (!st.way) return null;
    line.append(segment(t('flow3.fan.a'), ['draw', 'push'].map((k) => ['flow-fan-' + k, t('flow3.fan.' + k), k === st.way, () => sendSet(ctx, b, { t: 'pipe', op: 'fan', bId: b.id, set: k }, { way: k })])));
    return { line, word: null };
  }
  return null;
}

// ---- laying pipe ---------------------------------------------------------------------------------------------------------------------
const mem = { mat: null };   // the material last used (UI memory for the session)
const pathText = (r) => t('flow3.lay.cost', { n: r.n || r.path.length, cost: needsText(r.cost || {}) || t('flow3.lay.free') });
/** The machine under a tapped tile, or null. */
function partAt(s, tile, z) { const o = s.rt.occ[z * PLANE + tile.y * W + tile.x], b = o >= 0 ? s.bld[o] : null; return isFlowPart(b) ? b : null; }
/** Can a pipe between a and b carry anything? One gives what the other takes, or one takes whatever comes. */
export function fits(s, a, b) {
  const p = partRow(a), q = partRow(b);
  if (!p || !q || a === b) return false;
  const meets = (x, y) => (x || []).some((k) => (y || []).includes(k)), has1 = (n, r) => !!n && !!n.holds && (r.in || []).includes(n.holds) && (r.any || (p.in || []).includes(n.holds));
  return !!(p.any || q.any) || meets(p.out, q.in) || meets(q.out, p.in) || has1(netOfB(s, a), q);
}
/** Dim the map; the machines a pipe may join stand clear and outlined, the one it starts at is white. */
function drawTargets(g, view, s, z, from, valid, dim) {
  const k = 1 / view.z, box = (b) => { const [x0, y0, x1, y1] = footprint(b); return [x0 * T, y0 * T, (x1 - x0 + 1) * T, (y1 - y0 + 1) * T]; };
  const here = valid.filter((b) => (b.z | 0) === z), all = from && (from.z | 0) === z ? [...here, from] : here;
  g.save();
  g.beginPath(); g.rect(view.x0 - T, view.y0 - T, view.x1 - view.x0 + 2 * T, view.y1 - view.y0 + 2 * T);
  for (const b of all) g.rect(...box(b));
  g.fillStyle = `rgba(8, 6, 14, ${dim})`; g.fill('evenodd');
  for (const b of here) {
    const q = box(b);
    g.strokeStyle = 'rgba(10, 8, 16, 0.9)'; g.lineWidth = 5 * k; g.setLineDash([]); g.strokeRect(...q);
    g.strokeStyle = 'rgb(240, 200, 106)'; g.lineWidth = 2.5 * k; g.setLineDash([7 * k, 5 * k]); g.strokeRect(...q); g.setLineDash([]);
  }
  if (from && (from.z | 0) === z) { const [x, y, w, h0] = box(from); g.strokeStyle = '#ffffff'; g.lineWidth = 3.5 * k; g.strokeRect(x - 2 * k, y - 2 * k, w + 4 * k, h0 + 4 * k); }
  g.restore();
}
/** A planned run: a gold dashed line over a dark one, red where it may not go, a ring where it changes level. */
function drawPlan(g, view, path, z, ok = null, ends = []) {
  // the way on show runs into the two machines it joins
  const into = (i, b) => { const [x, y] = xyz(i), q = b ? tilesOfB(b).map(xyz).find((p) => p[2] === z && Math.abs(p[0] - x) + Math.abs(p[1] - y) === 1) : null; return q ? [x + 0.5, y + 0.5, x + 0.5 + (q[0] - x) * 0.8, y + 0.5 + (q[1] - y) * 0.8] : null; };
  const stubs = path.length ? [into(path[0], ends[0]), into(path[path.length - 1], ends[1])].filter(Boolean) : [];
  const k = 1 / view.z, at = path.map(xyz), wide = Math.max(9, 5 * k);
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  for (const pass of [0, 1]) {
    g.strokeStyle = pass ? FLOW_LOOK.plan : FLOW_LOOK.under; g.lineWidth = pass ? wide * 0.42 : wide; g.setLineDash(pass ? [6 * k, 5 * k] : []);
    for (let q = 0; q < at.length; q++) {
      const [x, y, zz] = at[q]; if (zz !== z) continue;
      const nx = at[q + 1]; g.beginPath(); g.moveTo((x + 0.5) * T, (y + 0.5) * T);
      if (nx && nx[2] === z) g.lineTo((nx[0] + 0.5) * T, (nx[1] + 0.5) * T); else g.lineTo((x + 0.5) * T + 0.01, (y + 0.5) * T);
      g.stroke();
    }
    for (const l of stubs) { g.beginPath(); g.moveTo(l[0] * T, l[1] * T); g.lineTo(l[2] * T, l[3] * T); g.stroke(); }
  }
  g.setLineDash([]);
  for (let q = 0; q < at.length; q++) {
    const [x, y, zz] = at[q]; if (zz !== z) continue;
    if (ok && !ok[q]) { g.fillStyle = 'rgba(240, 80, 70, 0.42)'; g.fillRect(x * T, y * T, T, T); g.strokeStyle = 'rgb(255, 130, 120)'; g.lineWidth = 2 * k; g.strokeRect(x * T + 1, y * T + 1, T - 2, T - 2); }
    for (const o of [at[q - 1], at[q + 1]]) if (o && o[2] !== z) { const r = 9 * k, cx = (x + 0.5) * T, cy = (y + 0.5) * T, d = o[2] > z ? -1 : 1; g.beginPath(); g.arc(cx, cy, r, 0, 6.3); g.fillStyle = FLOW_LOOK.under; g.fill(); g.strokeStyle = FLOW_LOOK.plan; g.lineWidth = 2 * k; g.stroke(); g.beginPath(); g.moveTo(cx, cy + d * r * 0.6); g.lineTo(cx - r * 0.55, cy - d * r * 0.4); g.lineTo(cx + r * 0.55, cy - d * r * 0.4); g.closePath(); g.fillStyle = FLOW_LOOK.plan; g.fill(); }
  }
  g.restore();
}
/** The finger's trail as touching tiles: it follows the finger, and going back over it takes the end off again. */
export function trailTo(trail, x, y) {
  const k = trail.findIndex((q) => q[0] === x && q[1] === y);
  if (k >= 0) { trail.length = k + 1; return trail; }
  let [cx, cy] = trail[trail.length - 1];
  while ((cx !== x || cy !== y) && trail.length < 200) {
    if (Math.abs(x - cx) >= Math.abs(y - cy)) cx += Math.sign(x - cx); else cy += Math.sign(y - cy);
    const j = trail.findIndex((q) => q[0] === cx && q[1] === cy);
    if (j >= 0) trail.length = j + 1; else trail.push([cx, cy]);
  }
  return trail;
}

/** Connect: tap a machine, tap the next one, see the route, Place. Or drag to draw pipe by hand. o.from: a building id or { i: voxel }. */
export function startPipe(ctx, o = {}) {
  const s = ctx.s;
  const locked = lockedWhy(s, structDef('pipe') || {});
  if (locked) { ctx.toast(`${t('flow3.lay.name')}: ${locked}`, 'bad'); return null; }
  const tl = ctx.startTool({ kind: 'pick', id: 'haul' });
  if (!tl) return null;
  const deep = !!ctx.deep, zv = () => (deep && ctx.z ? ctx.z() : 0), mats = () => PI.mats(s);
  let from = o.from === undefined ? null : o.from, to = null, trail = null, erase = false, busy = false, memo = null;
  const undo = [], bOf = (e) => (typeof e === 'number' ? s.bld[e] : null);
  const refresh = () => { ctx.refreshBar(); ctx.hint(); ctx.redraw(); };
  const targets = () => { const a = bOf(from); return s.bld.filter((b) => b && b.id !== from && isFlowPart(b) && (!a || fits(s, a, b))); };
  let shown = { at: -1e9, l: [] };
  const valid = () => { if (clock() - shown.at > 400) shown = { at: clock(), l: targets() }; return shown.l; };
  const look = () => {
    if (from === null || to === null) return;
    const r = PI.route(s, from, to, mem.mat);
    if (r && r.path && r.path.length && r.n !== 0) tl.pending = r;
    else { tl.pending = null; ctx.toast(r && r.path ? t('flow3.lay.already') : cap((r && r.why) || t('flow3.lay.noWay')) + '.', r && r.path ? undefined : 'bad'); to = null; }
    refresh();
  };
  const start = (e) => { from = e; to = null; tl.pending = null; shown.at = -1e9; refresh(); };
  const lay = (path, holds, mat, then) => {
    if (busy || !path.length) return;
    busy = true;
    const r = ctx.send(PI.lay(path, mat, holds), null, false, (q) => { busy = false; if (q && q.ok) { if (q.path === undefined || q.path.length) undo.push(q.path || path); if (then) then(q); } refresh(); });
    if (r && r.ok === false && !r.queued) busy = false;
  };
  Object.assign(tl, {
    kind: 'pipe', name: t('flow3.lay.name'), stroke: null, pending: null, doneLabel: () => (tl.pending ? t('flow3.lay.place') : null),
    chips: () => {
      const ms = mats(), id = tl.pending && tl.pending.mat ? tl.pending.mat : mem.mat, m = ms.find((x) => x.id === id) || ms[0];
      if (!m) return [];
      return [{ id: 'mat', icon: 'mach.pipe', label: m.name, on: false, act: () => {
        if (ms.length < 2) { ctx.toast(t('flow3.lay.oneMat', { name: low(m.name) })); return; }
        const n = ms[(ms.indexOf(m) + 1) % ms.length]; mem.mat = n.id;
        if (tl.pending) { look(); if (tl.pending && tl.pending.mat !== n.id) ctx.toast(t('flow3.lay.wrongMat', { what: low(holdsWord(tl.pending.holds)), name: low(n.name) })); }
        else ctx.toast(t('flow3.lay.matNow', { name: n.name, n: n.limit, have: n.have }));
        refresh();
      } }];
    },
    canUndo: () => !!tl.pending || undo.length > 0 || from !== null,
    doUndo: () => {
      if (tl.pending) { tl.pending = null; to = null; refresh(); return; }
      const p = undo.pop();
      if (!p) { start(null); return; }
      ctx.send(PI.take(p), null, true); ctx.toast(t('linkui.undone')); refresh();
    },
    tap: (tile) => {
      const z = deep ? zv() : 0, i = z * PLANE + tile.y * W + tile.x, b = partAt(s, tile, z), e = b ? b.id : PI.at(s, i) ? { i } : null;
      if (e === null) { ctx.toast(t(from === null ? 'flow3.lay.tapFirst' : 'flow3.lay.tapNext')); return; }
      if (from === null) { start(e); return; }
      if (b && b.id === from) { ctx.toast(t('flow3.lay.same')); return; }
      to = e; look();
    },
    strokeStart: (a, held) => { tl.pending = null; to = null; erase = !!held; memo = new Map(); trail = [[a.x, a.y]]; tl.stroke = { trail }; },
    strokeMove: (b) => { if (trail) trailTo(trail, b.x, b.y); },
    strokeEnd: (cancelled) => {
      const p = trail; trail = null; tl.stroke = null;
      if (cancelled || !p) return;
      // the ends may start and stop on a machine: the pipe runs between them
      const z = deep ? zv() : 0, path = p.map(([x, y]) => z * PLANE + y * W + x), on = (i) => { const q = s.rt.occ[i]; return q >= 0 && isFlowPart(s.bld[q]); };
      while (path.length && on(path[0])) path.shift();
      while (path.length && on(path[path.length - 1])) path.pop();
      if (erase) { if (path.length) ctx.send(PI.take(path), t('flow3.lay.taken')); } else lay(path, null, mem.mat);
      refresh();
    },
    label: () => (trail ? t('flow3.lay.n', { n: trail.length }) : ''),
    hintText: () => (tl.pending ? t('flow3.lay.ready', { what: tl.pending.holds ? holdsWord(tl.pending.holds) : t('flow3.lay.any'), cost: pathText(tl.pending) }) : t(from === null ? 'flow3.lay.hintFirst' : 'flow3.lay.hintNext')),
    done: () => { const r = tl.pending, b = bOf(from); tl.pending = null; if (r) lay(r.path, r.holds, r.mat, () => ctx.toast(t('flow3.lay.planned'))); if (b) setTimeout(() => ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y }), 0); },
    draw: (g, view) => {
      const z = deep ? zv() : 0;
      drawTargets(g, view, s, z, bOf(from), valid(), trail || tl.pending ? 0.35 : 0.5);
      if (tl.pending) drawPlan(g, view, tl.pending.path, z, null, [bOf(from), bOf(to)]);
      if (!trail) return;
      const path = trail.map(([x, y]) => z * PLANE + y * W + x);
      const ok = (i) => { if (!memo.has(i)) { const q = s.rt.occ[i]; memo.set(i, (q >= 0 && isFlowPart(s.bld[q])) || !!PI.at(s, i) || !ask(P, 'pipeRefuse', s, i, mem.mat)); } return memo.get(i); };
      drawPlan(g, view, path, z, erase ? path.map(() => false) : path.map(ok));
    },
  });
  refresh();
  return tl;
}

// ---- the card of a pipe --------------------------------------------------------------------------------------------------------------
const whyLine = (text, fix) => { const w = h('div.ec-mech-why', { role: 'status' }, h('span', { html: icon('alert'), 'aria-hidden': 'true' }), h('p', { text })); if (fix) w.append(btn('.fix', 'flow-fix', fix.label, fix.label, fix.run)); return w; };
const peekHead = (ic, name, sub) => h('div.ec-peek-head', null, h('span.ec-peek-ic', { html: icon(ic) }), h('div.ec-peek-txt', null, h('div.ec-peek-name', null, h('b', { text: name })), h('div.ec-peek-sub', { text: sub })));
/** The pipes from i to the next joint or machine each way: what "Take out" takes. */
export function runOf(s, i) {
  const all = PI.pieces(s, (i / PLANE) | 0), me = all.find((q) => q.i === i), by = new Map(all.filter((q) => me && !q.plan === !me.plan).map((q) => [q.i, q])), arms = (q) => [[1, -W], [2, 1], [4, W], [8, -1]].filter(([bit]) => q.m & bit).map(([, d]) => d);
  const out = [i], todo = by.has(i) && arms(by.get(i)).length <= 2 ? [i] : [], seen = new Set([i]);
  while (todo.length) {
    const k = todo.shift();
    for (const d of arms(by.get(k))) {
      const j = k + d, o = by.get(j);
      if (!o || seen.has(j)) continue;
      seen.add(j);
      if (arms(o).length <= 2) { out.push(j); todo.push(j); }
    }
  }
  return out.sort((a, b) => a - b);
}
/** A pipe shows its own card where it can be seen: while the Pipes overlay is on, or with no floor over it. */
export function pipePeek(ctx, i) {
  const s = ctx.s, p = PI.at(s, i), plan = p ? null : s.bld.find((b) => b && b.def === 'pipe' && b.st !== 'done' && (b.z | 0) * PLANE + b.y * W + b.x === i);
  if (!(p || plan) || !(pipesPicked(ctx) || !s.L.floor[i])) return null;
  const v = p ? netView(s, i) : null, mat = def('material', p ? p.mat : plan.mat || 'wood'), body = h('div.ec-mech'), name = t('flow3.pipe.name', { mat: mat ? mat.name : '' });
  const take = () => { const run = runOf(s, i); ctx.send(PI.take(run), t('flow3.lay.takenN', { n: run.length })); ctx.closePeek(); };
  const acts = [[t('flow3.b.connect'), () => startPipe(ctx, { from: { i } }), 'flow-connect'], [t('flow3.b.take'), take, 'flow-take']];
  if (!p) return { head: peekHead('mach.pipe', name, t('flow3.pipe.plan')), body: null, acts: [...acts, [t('peek.close'), () => ctx.closePeek(), 'close-peek']] };
  const net = v && v.net;
  if (v) body.append(netBlock(ctx, v));
  if (net && net.why && !airy(net)) body.append(whyLine(sayWhy(net), net.fix ? flowFix(ctx, i, net.fix) : null));
  else if (!v || !(v.fills.length + v.uses.length)) body.append(whyLine(t('flow3.why.alone'), null));
  acts.push(v && v.amount > 0 ? [t('flow3.fix.flush'), () => ctx.send(PI.op('flush', i), t('flow3.did.flush'), false, () => again(ctx)), 'flow-flush'] : [t('flow3.b.list'), () => pipesDetails(ctx), 'flow-list']);
  return { head: peekHead('mach.pipe', name, t('flow3.pipe.sub', { n: (net && net.size) || 1 })), body, acts };
}

// ---- the card of a room's air --------------------------------------------------------------------------------------------------------
export const airShown = (ctx) => !!(ctx.overlays && ctx.overlays.current && ctx.overlays.current() === 'air');
export function airPeek(ctx, i) {
  if (!airShown(ctx)) return null;
  const s = ctx.s, v = airView(s, i);
  if (!v) return null;
  const A = v.amounts, body = h('div.ec-mech.ec-air'), parts = [];
  if (v.level === 'fresh') body.append(h('p.ec-air-say', { text: v.text }));
  else body.append(whyLine(v.text, v.fix ? { label: v.fix.label, run: () => (v.fix.locked ? ctx.toast(`${(structDef(v.fix.def) || {}).name}: ${v.fix.locked}`, 'bad') : ctx.startTool({ kind: 'place', def: v.fix.def })) } : null));
  for (const k of ['smoke', 'foul', 'firedamp', 'steam']) if ((A[k] | 0) > 0) parts.push(h('span.ec-air-part', null, h('i.' + k, { 'aria-hidden': 'true' }), h('span', { text: t('flow3.part.' + k, { n: A[k] | 0 }) })));
  if (parts.length) body.append(h('div.ec-air-parts', null, ...parts));
  if (Number.isFinite(v.pressure) && Math.abs(v.pressure - 100) >= 10) body.append(h('p.ec-air-say', { text: t(v.pressure > 100 ? 'flow3.air.pushes' : 'flow3.air.draws', { n: v.pressure }) }));
  const sub = v.word + (Number.isFinite(A.temp) ? ' · ' + t('flow3.air.temp', { n: A.temp }) : '');
  return { head: peekHead('ov.air', v.room, sub), body, acts: [...(v.level === 'fresh' ? [] : [[t('flow3.b.vent'), () => startFlowSetup(ctx, 'smoke'), 'flow-vent']]), [t('peek.close'), () => ctx.closePeek(), 'close-peek']] };
}

// ---- the Pipes overlay ---------------------------------------------------------------------------------------------------------------
export const pipesOffered = (s) => PI.nets(s).length > 0 || s.bld.some((b) => b && isFlowPart(b));
/** Pipes show while their overlay is on, while one is laid or a pipe part is placed, and while one is selected. { on, focus } */
export function pipesWanted(ctx) {
  const u = ctx.ui || {}, tl = u.tool;
  if (tl) return { on: tl.kind === 'pipe' || tl.kind === 'flowsetup' || (tl.kind === 'place' && isFlowDef(structDef(tl.def))) || pipesPicked(ctx), focus: null };
  if (u.sel && !u.sheet) {
    const b = u.sel.kind === 'building' ? ctx.s.bld[u.sel.id] : null, n = b ? (isFlowPart(b) ? netOfB(ctx.s, b) : null) : u.sel.tile !== undefined && PI.at(ctx.s, u.sel.tile) && (pipesPicked(ctx) || !ctx.s.L.floor[u.sel.tile]) ? netAtI(ctx.s, u.sel.tile) : null;
    if (n) return { on: true, focus: n.id };
  }
  return { on: pipesPicked(ctx), focus: null };
}
const pipesPicked = (ctx) => !!(ctx.overlays && ctx.overlays.current && ctx.overlays.current() === 'pipes');
const pipesShown = (ctx) => pipesWanted(ctx).on;
const badNets = (s) => PI.nets(s).filter((n) => (n.why && !airy(n)) || (n.leaks && n.leaks.length));
export function pipesSummary(s) {
  const nets = PI.nets(s), bad = badNets(s);
  if (!nets.length) return t('flow3.ov.none');
  return t('flow3.ov.sum', { n: nets.length }) + (bad.length ? ' ' + t('flow3.ov.bad', { n: bad.length }) : '');
}
export const pipesLegend = () => [
  { word: t('flow3.holds.water'), css: `radial-gradient(circle at 5px 50%, ${FLOW_LOOK.water.bead} 0 2.5px, transparent 3px) 0 0 / 10px 100%, ${FLOW_LOOK.water.core}` },
  { word: t('flow3.holds.steam'), css: `radial-gradient(circle at 5px 50%, transparent 0 2px, ${FLOW_LOOK.steam.bead} 2.2px 3.4px, transparent 3.8px) 0 0 / 10px 100%, ${FLOW_LOOK.steam.core}` },
  { word: t('flow3.holds.gas'), css: `repeating-linear-gradient(60deg, ${FLOW_LOOK.gas.bead} 0 2px, transparent 2px 6px), ${FLOW_LOOK.gas.core}` },
  { word: t('flow3.holds.none'), css: `linear-gradient(${FLOW_LOOK.under} 35%, ${FLOW_LOOK.none.core} 35% 65%, ${FLOW_LOOK.under} 65%)` },
];
/** Every network: what is wrong first, a tap goes there. */
export function pipesDetails(ctx) {
  const s = ctx.s;
  ctx.openSheet(t('flow3.ov.name'), (el) => {
    const bad = new Set(badNets(s).map((n) => n.id)), nets = PI.nets(s).slice().sort((a, b) => (bad.has(b.id) ? 1 : 0) - (bad.has(a.id) ? 1 : 0) || a.id - b.id);
    if (!nets.length) el.append(h('p.ec-note', { text: t('flow3.ov.none') }));
    for (const n of nets.slice(0, 40)) {
      const v = netView(s, n.at), pick = v && (v.uses[0] || v.fills[0]);
      if (!v) continue;
      const row = h('button.ec-row.ec-mech-row', { type: 'button', 'data-act': 'flow-row', 'data-id': String(n.id) }, h('span.ec-flow-pip.' + (v.holds || 'none'), { 'aria-hidden': 'true' }),
        h('span.ec-row-n', null, pick ? t('flow3.ov.row', { what: v.holdsWord, name: low(partName(s, pick)) }) : v.holdsWord, h('span.ec-row-help' + (bad.has(n.id) ? '.bad' : ''), { text: n.why && !airy(n) ? sayWhy(n) : v.zone === 'none' || v.zone === 'flows' ? t(v.zone === 'none' ? 'flow3.ov.dry' : 'flow3.ov.flows', { what: v.holdsWord }) : t('flow3.ov.fine', { word: t('flow3.zone.' + v.zone), p: v.pct }) })), h('span', { html: icon('chev'), 'aria-hidden': 'true' }));
      onTap(row, () => { ctx.closeSheet(); if (pick) goTo(ctx, pick); else goTile(ctx, n.at); });
      el.append(row);
    }
  }, { detent: 'medium' });
}
function goTile(ctx, i) {
  const [x, y, z] = xyz(i);
  if (ctx.deep && ctx.setLevel) ctx.setLevel(z);
  ctx.select({ kind: 'tile', tile: i, x, y, z }); ctx.centerOn((x + 0.5) * T, (y + 0.5) * T);
}

// ---- the Air overlay -----------------------------------------------------------------------------------------------------------------
/** The Air details: each bad room with its sentence, worst first; a tap goes there. */
export function airDetails(ctx) {
  const s = ctx.s, z = ctx.deep && ctx.z ? ctx.z() : 0;
  ctx.openSheet(t('ux2.ov.name.air'), (el) => {
    const rows = airLines(s, z);
    if (!rows.length) el.append(h('p.ec-note', { text: t('flow3.air.sum.clean', { lv: levelText(z) }) }));
    for (const { i, v } of rows) {
      const row = h('button.ec-row.ec-mech-row', { type: 'button', 'data-act': 'air-row', 'data-i': String(i) }, h('span.ec-flow-pip.' + v.level, { 'aria-hidden': 'true' }), h('span.ec-row-n', null, v.room, h('span.ec-row-help', { text: v.text })), h('span', { html: icon('chev'), 'aria-hidden': 'true' }));
      onTap(row, () => { ctx.closeSheet(); goTile(ctx, i); });
      el.append(row);
    }
  }, { detent: 'medium' });
}
/** The space of air voxel i lies in (gas.js: a room > 0, a 16 x 16 cell < 0, the sky 0), or null in rock. */
const nodeOf = (s, i) => { if (G && G.nodeOf) return ask(G, 'nodeOf', s, i); const a = ask(G, 'gasAt', s, i); return a ? a.node : null; };
/** The spaces of level z that hold air: [{ node, room, i, n, x, y, cell }]. The word of one stands on its tile nearest the middle. */
export function airSpaces(s, z) {
  const R = s.rt.room, L = s.L, base = z * PLANE, got = new Map(), out = [];
  for (let p = 0; p < PLANE; p++) {
    const i = base + p;
    if (TER_FLOOR[L.terrain[i]] !== 1 || !known(L, i)) continue;
    const k = nodeOf(s, i);
    if (!k) continue;   // rock, or the sky: always fresh
    const x = p % W, y = (p / W) | 0;
    let g = got.get(k);
    if (!g) { g = { k, room: R ? R[i] | 0 : 0, i, n: 0, sx: 0, sy: 0, some: [] }; got.set(k, g); }
    if ((g.n++ & 3) === 0 && g.some.length < 160) g.some.push(p);
    g.sx += x; g.sy += y;
  }
  for (const g of got.values()) {
    const cx = g.sx / g.n, cy = g.sy / g.n; let best = g.some[0], bd = Infinity;
    for (const p of g.some) { const d = Math.abs(p % W - cx) + Math.abs(((p / W) | 0) - cy); if (d < bd) { bd = d; best = p; } }
    const c = -1 - g.k;
    out.push({ node: g.k, room: g.room, i: base + best, n: g.n, x: (best % W + 0.5) * T, y: (((best / W) | 0) + 0.5) * T, cell: g.k < 0 ? [c % CW, ((c / CW) | 0) % CH] : null });
  }
  return out;
}
/** What the overlay draws on level z: a word on each space whose air is not fresh, and arrows where the air moves. */
export function airLayout(s, z) {
  const nodes = [], arrows = [], cells = new Map();
  for (const q of airSpaces(s, z)) {
    const a = airOf(s, q.i);
    if (!a) continue;
    const bad = a.level && a.level !== 'fresh';
    if (q.cell && bad) {   // neighbouring stretches of the same air carry one word
      const near = [[-1, 0], [0, -1], [1, 0], [0, 1]].map(([dx, dy]) => cells.get(`${q.cell[0] + dx},${q.cell[1] + dy}`)).find((o) => o && o.level === a.level);
      const lead = near || { id: a.node, level: a.level, word: levelWord(a.level), n: 0, x: q.x, y: q.y };
      if (!near) nodes.push(lead); else if (q.n > lead.best) { lead.x = q.x; lead.y = q.y; }
      lead.n += q.n; lead.best = Math.max(lead.best || 0, q.n); cells.set(q.cell.join(','), lead);
    } else if (bad) nodes.push({ id: a.node, level: a.level, word: levelWord(a.level), n: q.n, x: q.x, y: q.y });
    if (bad || q.node > 0) for (const o of openingsAt(s, a.node, z)) if (bad || o.rate >= 5) arrows.push({ ...o, bad: !!bad });
  }
  return layoutAir(nodes, arrows);
}
/** "Pipe" on the card of a floor with a pipe under it: turns the Pipes overlay on and shows the pipe. */
export function pipeAct(ctx, i) {
  if (!PI.at(ctx.s, i) || pipesPicked(ctx)) return null;
  return [t('flow3.lay.name'), () => { if (ctx.overlays) ctx.overlays.set('pipes'); const [x, y, z] = xyz(i); ctx.select({ kind: 'tile', tile: i, x, y, z }); }, 'flow-show'];
}
/** The openings of a node the air goes out by, on level z: [{ x, y, ux, uy }] (each pair once, from the side it leaves). */
function openingsAt(s, node, z) {
  const n = ask(G, 'gasNode', s, node), out = [];
  for (const o of (n && n.openings) || []) {
    if (!(o.rate > 0) || !Number.isInteger(o.at)) continue;
    const [x, y, zz] = xyz(o.at);
    if (zz !== z) continue;
    const [ux, uy] = o.dir || [0, -1];
    out.push({ x: (x + 0.5) * T, y: (y + 0.5) * T, ux, uy, rate: o.rate });
  }
  return out;
}
const CLASS = Object.freeze({ fresh: 1, smoky: 2, choking: 3, stale: 4, explosive: 7, scalding: 8 });
/** The overlay's tint: one class a space (overlays.js fillField hands its reading st over: the worst space). */
export function fillAir(s, z, out, st) {
  const L = s.L, base = z * PLANE, memo = new Map();
  st.airLevel = ''; st.airBad = 0;
  for (let p = 0; p < PLANE; p++) {
    const i = base + p;
    if (TER_FLOOR[L.terrain[i]] !== 1 || !known(L, i)) continue;
    st.floor++;
    const k = nodeOf(s, i);
    if (k === null) continue;
    let c = memo.get(k);
    if (c === undefined) {
      const a = ask(G, 'gasAt', s, i), l = (a && a.level) || 'fresh'; c = CLASS[l] || 1; memo.set(k, c);
      if (airRank(l) > airRank(st.airLevel || 'fresh')) { st.airLevel = l; st.worstI = i; }
      if (l !== 'fresh') st.airBad = (st.airBad | 0) + 1;
    }
    out[p] = c; st.n[c]++;
  }
  return st;
}
export const airLegend = () => ['fresh', 'stale', 'smoky', 'explosive'].map((l) => ({ word: levelWord(l), level: l, cls: CLASS[l] }));
/** The strip's reading: the worst space of the level, in one sentence. */
export function airSummary(s, z, st, lv) {
  if (!st.airLevel || st.worstI < 0) { const l = airLines(s, z); return l.length ? t('flow3.air.sum.bad', { room: l[0].v.room, word: low(l[0].v.word), n: l.length - 1 }) : t('flow3.air.sum.clean', { lv }); }
  return t('flow3.air.sum.bad', { room: placeWord(s, st.worstI), word: low(levelWord(st.airLevel)), n: Math.max(0, (st.airBad | 0) - 1) });
}
/** The details sheet: each space whose air is not fresh, worst first, with its sentence. */
export function airLines(s, z) {
  const rows = [];
  for (const q of airSpaces(s, z)) { const a = airOf(s, q.i); if (a && a.level && a.level !== 'fresh') rows.push([airRank(a.level), q]); }
  rows.sort((a, b) => b[0] - a[0] || a[1].i - b[1].i);
  return rows.slice(0, 8).map(([, q]) => ({ i: q.i, v: airView(s, q.i) })).filter((r) => r.v);
}

// ---- the drawing hooks -----------------------------------------------------------------------------------------------------------------
const cur = { s: null, z: -1, at: -1e9, lay: null }, airCur = { s: null, z: -1, at: -1e9, lay: null };
const cached = (c, s, z, ms, make) => { const now = clock(); if (c.s !== s || c.z !== z || !c.lay || now - c.at > ms) { c.s = s; c.z = z; c.at = now; c.lay = make(); } return c.lay; };
// ---- v0.10.3 SAFE: the marks and words on the map keep clear of the buttons over it (the level buttons, the alerts, the overlay's strip) ----
const outCur = { at: -1e9, px: [] };
/** The buttons over the map now, in world units: [{ x0, y0, x1, y1 }]. The page is measured at most five times a second. */
export function keepOut(ctx, view) {
  if (typeof document === 'undefined' || !document.querySelectorAll || !document.querySelector('canvas.ec-world, #view')) return [];
  const now = clock();
  if (now - outCur.at > 200) {
    outCur.at = now; outCur.px = [];
    const cv = document.querySelector('canvas.ec-world, #view').getBoundingClientRect();
    if (cv.width) for (const e of document.querySelectorAll('.ec-lv-capsule > *, .ec-alerts > *, .ec-ov-legend:not([hidden])')) {
      const r = e.getBoundingClientRect();
      if (r.width && r.height) outCur.px.push([(r.left - cv.left) / cv.width, (r.top - cv.top) / cv.height, (r.right - cv.left) / cv.width, (r.bottom - cv.top) / cv.height]);
    }
  }
  const w = view.x1 - view.x0, hh = view.y1 - view.y0;
  return outCur.px.map(([a, b, c, d]) => ({ x0: view.x0 + a * w, y0: view.y0 + b * hh, x1: view.x0 + c * w, y1: view.y0 + d * hh }));
}
/** Item m { x, y } of half size (hw, hh), moved the shortest way out from under rects (the same object when it lies clear). It keeps where it belongs as fx, fy. */
export function clearOf(m, hw, hh, rects, view) {
  if (m.x < view.x0 || m.x > view.x1 || m.y < view.y0 || m.y > view.y1) return m;
  let x = m.x, y = m.y;
  for (let k = 0; k < 4; k++) {
    const r = rects.find((q) => x + hw > q.x0 && x - hw < q.x1 && y + hh > q.y0 && y - hh < q.y1);
    if (!r) break;
    const ways = [[r.x0 - hw - x, 0], [r.x1 + hw - x, 0], [0, r.y0 - hh - y], [0, r.y1 + hh - y]]
      .filter(([a, b]) => x + a - hw >= view.x0 && x + a + hw <= view.x1 && y + b - hh >= view.y0 && y + b + hh <= view.y1)
      .sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]));
    // the level buttons stand in a column: past the first step go sideways, never up and down between two of them
    const go = k ? ways.find((q) => q[1] === 0) || ways[0] : ways[0];
    if (!go) return m;
    x += go[0]; y += go[1];
  }
  return x === m.x && y === m.y ? m : { ...m, x, y, fx: m.x, fy: m.y };
}
/** A thin line from each moved mark back to its place. */
export function drawLeads(g, items, view) {
  const k = 1 / Math.max(0.05, view.z || 1);
  for (const m of items) if (m.fx !== undefined) { g.save(); g.strokeStyle = '#b9c7dc'; g.lineWidth = 2 * k; g.beginPath(); g.moveTo(m.fx, m.fy); g.lineTo(m.x, m.y); g.stroke(); g.restore(); }
}
/** A ready-made setup's card says 'Needs Watchtowers (research)'; which part needs it is on the tap (the toast and the spoken label). */
export function shortWhy(card, locked) {
  const w = locked && card.querySelector ? card.querySelector('.ec-card-why') : null, k = locked ? locked.indexOf(': ') : -1;
  if (w && k > 0) w.textContent = locked.slice(k + 2);
}
export function mountFlow(ctx) {
  const s = ctx.s, zv = () => (ctx.deep && ctx.z ? ctx.z() : 0);
  const still = () => { const set = (ctx.r && ctx.r.settings) || {}; return !!(set.reduceMotion || set.batterySaver); };
  let words = null;
  const hook = (g, st, view, time) => {
    const w = pipesWanted(ctx), z = zv();
    if (w.on) drawPipes(g, cached(cur, s, z, 200, () => layoutPipes(PI.pieces(s, z))), view, { time, reduce: still(), focus: w.focus });
    words = airShown(ctx) ? cached(airCur, s, z, 500, () => airLayout(s, z)) : null;
    if (words && words.words.length) { const rects = keepOut(ctx, view); if (rects.length) words = { ...words, words: words.words.map((q) => clearOf(q, (12 + q.word.length * 4) / view.z, 14 / view.z, rects, view)) }; }   // v0.10.3 SAFE
    if (words) { const q = ctx.ui && ctx.ui.sel, a = q && q.tile !== undefined ? ask(G, 'gasAt', s, q.tile) : null; drawAir(g, words, view, { time, reduce: still(), focus: a ? a.node : null }); }
  };
  BUS.draw.overlay.push(hook);
  return {
    /** While the Air overlay is on a tap reads the air of the room it lands in, a second one opens what stands there. Doors, walls and pipe machines keep their own cards. */
    tap(wpt) {
      const u = ctx.ui || {};
      if (!airShown(ctx) || u.tool || u.panel || u.sheet) return false;
      const x = Math.floor(wpt.x / T), y = Math.floor(wpt.y / T), z = zv();
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      let i = z * PLANE + y * W + x;
      const near = words && words.words.find((q) => Math.abs(q.x - wpt.x) * ctx.cam.zoom < 44 && Math.abs(q.y - wpt.y) * ctx.cam.zoom < 22);
      if (near) i = z * PLANE + ((near.y / T) | 0) * W + ((near.x / T) | 0);
      if (TER_FLOOR[s.L.terrain[i]] !== 1 || !known(s.L, i)) return false;
      const o = s.rt.occ[i], b = o >= 0 ? s.bld[o] : null;
      const q = u.sel && u.sel.tile !== undefined ? nodeOf(s, u.sel.tile) : null;
      if (!near && b && (hasFlag(structDef(b.def), 'door') || hasFlag(structDef(b.def), 'wall') || OWN.includes(b.def) || (q !== null && q === nodeOf(s, i)))) return false;
      const [tx, ty] = xyz(i);
      ctx.select({ kind: 'tile', tile: i, x: tx, y: ty, z });
      return true;
    },
    destroy() { const j = BUS.draw.overlay.indexOf(hook); if (j >= 0) BUS.draw.overlay.splice(j, 1); cur.s = null; cur.lay = null; airCur.s = null; airCur.lay = null; },
  };
}

// ---- the ready-made setups ---------------------------------------------------------------------------------------------------------------
/** Each setup: its machines in placing order, the pipe between them, and what is set at the end. */
export const FLOW_SETUPS = Object.freeze([
  { id: 'water', parts: ['pump', 'tank'], join: [0, 1] },
  { id: 'smoke', parts: ['grille', 'bellowsfan'], join: [0, 1] },
  { id: 'steam', parts: ['boiler', 'steamengine'], join: [0, 1], valve: true },
]);
/** Why a setup cannot be built yet ('Steam engine: Needs Steam (research)'), or null. */
export function flowSetupLocked(s, su) {
  for (const id of [...su.parts, 'pipe', ...(su.valve ? ['valve'] : [])]) { const d = structDef(id); if (!d) return t('mech2.su.later'); const w = lockedWhy(s, d); if (w) return `${d.name}: ${w}`; }
  return null;
}
/** Is there water a pump on voxel i could draw: under it, beside it, or a well beside it (as pipes.js looks). */
export function waterBy(s, i) {
  const wet = (j) => j >= 0 && j < N && !!s.L.fluid && (s.L.fluid[j] & FL.DEPTH) > 0 && !(s.L.fluid[j] & FL.EMBER);
  return wet(i - PLANE) || [i - 1, i + 1, i - W, i + W].some((j) => { const o = s.rt.occ[j]; return wet(j) || (o >= 0 && s.bld[o] && isWell(s.bld[o])); });
}
/** Place the machines one by one, look at the pipe that joins them, Place. */
export function startFlowSetup(ctx, id) {
  const su = FLOW_SETUPS.find((x) => x.id === id), s = ctx.s;
  if (!su) return null;
  const why = flowSetupLocked(s, su);
  if (why) { ctx.toast(why, 'bad'); return null; }
  const t0 = ctx.startTool({ kind: 'pick', id: 'haul' });
  if (!t0) return null;
  const deep = !!ctx.deep, zv = () => (deep && ctx.z ? ctx.z() : 0);
  const got = [];   // [{ id, made }] the machines chosen so far
  let g0 = null, rot = 0, busy = false;
  const name = (k) => (structDef(su.parts[k]) || {}).name || '';
  const refresh = () => { ctx.refreshBar(); ctx.hint(); ctx.redraw(); };
  const full = () => got.length >= su.parts.length;
  const at = (tile) => { const d = structDef(su.parts[got.length]), a = anchorFor(d, tile, rot); return { tile, ...a, ...ghost(s, d.id, a.x, a.y, rot, deep ? zv() : null) }; };
  const look = () => {
    const r = PI.route(s, got[su.join[0]].id, got[su.join[1]].id, mem.mat);
    t0.pending = r && r.path ? r : null;
    if (!t0.pending) ctx.toast(cap((r && r.why) || t('flow3.lay.noWay')) + '.', 'bad');
    refresh();
  };
  const take = (bid, made) => { got.push({ id: bid, made }); rot = 0; busy = false; if (full()) look(); else refresh(); };
  const put = (x, y, z) => {
    if (busy || full()) return;
    busy = true;
    const cmd = { t: 'place', def: su.parts[got.length], x, y, rot };
    if (deep) cmd.z = z;
    const r = ctx.send(cmd, null, false, (q) => { busy = false; if (q && q.ok && q.id !== undefined) take(q.id, true); else refresh(); });
    if (r && r.ok === false && !r.queued) busy = false;
  };
  Object.assign(t0, {
    kind: 'flowsetup', setup: su.id, name: t('flow3.su.' + su.id), stroke: null, pending: null, doneLabel: () => (t0.pending ? t('flow3.lay.place') : null),
    chips: () => {
      if (full()) return [];
      const out = [], d = structDef(su.parts[got.length]);
      if (nextRot(d, 0) !== 0) out.push({ id: 'rotate', label: t('toolbar.rotate'), icon: 'rotate', on: false, act: () => { rot = nextRot(d, rot); if (g0) g0 = at(g0.tile); ctx.redraw(); } });
      if (got.length === 1 && d.size[0] * d.size[1] === 1) out.push({ id: 'auto', icon: 'check', label: t('mech2.su.auto'), on: false, act: () => { const p = s.bld[got[0].id] && nearSpot(s, s.bld[got[0].id], d.id); if (p) put(p.x, p.y, p.z); else ctx.toast(t('mech2.ctl.noSpot'), 'bad'); } });
      return out;
    },
    canUndo: () => got.length > 0,
    doUndo: () => {
      const g1 = got.pop(); if (!g1) return;
      t0.pending = null;
      if (g1.made && s.bld[g1.id]) ctx.send({ t: 'deconstruct', ids: [g1.id] }, null, true);
      ctx.toast(t('linkui.undone')); refresh();
    },
    tap: (tile) => {
      g0 = null;
      if (full()) { ctx.toast(t('flow3.su.tapPlace')); return; }
      const o = s.rt.occ[(deep ? zv() : 0) * PLANE + tile.y * W + tile.x], b = o >= 0 ? s.bld[o] : null;
      if (b && b.def === su.parts[got.length] && !got.some((x) => x.id === b.id)) { take(b.id, false); return; }   // one that stands is used
      const g1 = at(tile);
      if (!g1.ok) { ctx.toast(cap(String(g1.why)) + '.', 'bad'); return; }
      if (su.parts[got.length] === 'pump' && !waterBy(s, zv() * PLANE + g1.y * W + g1.x)) { ctx.toast(t('flow3.su.noWater'), 'bad'); return; }
      put(g1.x, g1.y, zv());
    },
    strokeStart: (a) => { t0.stroke = { single: true }; if (!full()) g0 = at(a); },
    strokeMove: (b) => { if (!full()) g0 = at(b); },
    strokeEnd: (cancelled) => { const g1 = g0; t0.stroke = null; g0 = null; if (!cancelled && g1) t0.tap(g1.tile); },
    label: () => (g0 ? (g0.ok ? name(got.length) : g0.why) : ''),
    hintText: () => (t0.pending ? t('flow3.lay.ready', { what: holdsWord(su.id === 'smoke' ? 'gas' : su.id), cost: pathText(t0.pending) }) : full() ? t('flow3.su.noWay') : t('flow3.su.step.' + su.id + '.' + got.length, { i: got.length + 1, n: su.parts.length })),
    done: () => {
      const r = t0.pending; t0.pending = null;
      if (!r) return;
      ctx.send(PI.lay(r.path, r.mat, r.holds), null, false, (q) => { if (!q || !q.ok) return; if (su.valve) putValve(r.path); ctx.toast(t('flow3.su.done.' + su.id)); });
      const b = s.bld[got[su.join[1]].id]; if (b) setTimeout(() => ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y }), 0);
    },
    draw: (g, view) => {
      const k = 1 / view.z;
      if (g0) for (const i of g0.tiles) { const [x, y] = xyz(i); g.fillStyle = g0.ok ? 'rgba(120,230,120,0.30)' : 'rgba(240,80,70,0.38)'; g.fillRect(x * T, y * T, T, T); g.strokeStyle = g0.ok ? 'rgba(170,255,170,0.95)' : 'rgba(255,130,120,0.95)'; g.lineWidth = 2 * k; g.strokeRect(x * T + 1, y * T + 1, T - 2, T - 2); }
      if (t0.pending) drawPlan(g, view, t0.pending.path, deep ? zv() : 0, null, su.join.map((k) => got[k] && s.bld[got[k].id]));
    },
  });
  /** The relief valve of the steam setup: on the run, as near the boiler as it fits, set to open by itself. */
  function putValve(path, k = 0) {
    if (k >= Math.min(path.length, 6)) return;
    const [x, y, z] = xyz(path[k]);
    ctx.send({ t: 'place', def: 'valve', x, y, rot: 0, ...(deep ? { z } : {}) }, null, true, (q) => { if (q && q.ok && q.id !== undefined) ctx.send(PI.valve(q.id, 'over', 80), null, true); else putValve(path, k + 1); });
  }
  refresh();
  return t0;
}
/** The setup cards of the Build menu's Machines group. make(label, o): the menu's own buildCard. */
export function flowSetupCards(ctx, make) {
  return FLOW_SETUPS.map((su) => {
    const src = structDef(su.id === 'steam' ? 'boiler' : su.parts[0]), locked = flowSetupLocked(ctx.s, su);
    const c = make(t('flow3.su.' + su.id), { thumb: src ? defThumb(src, 32) : null, ic: 'gear', cost: t('flow3.su.sub.' + su.id), locked, act: 'setup-' + su.id, text: t('flow3.su.text.' + su.id), toast: ctx.toast, onPick: () => startFlowSetup(ctx, su.id) });
    c.classList.add('ec-mech-card');
    shortWhy(c, locked);   // v0.10.3 SAFE
    return c;
  });
}

// ---- the Guide's pictures -------------------------------------------------------------------------------------------------------------------
const FIGS = Object.freeze({
  'rule.air2': [['forge', 'chimney', 'gas', 'air'], ['grille', 'bellowsfan', 'gas', 'fan']],
  'rule.pipes': [['pump', 'tank', 'water', 'pump'], ['tank', 'grille', 'water', 'grille']],
  'rule.steam': [['boiler', 'steamengine', 'steam', 'engine'], ['boiler', 'radiator', 'steam', 'radiator']],
});
export function flowGuideArt(id) {
  if (!FIGS[id]) return null;
  const pic = (q) => { const d = structDef(q); return d ? h('span.ec-mech-gp', null, defThumb(d, 56) || h('span', { html: icon('gear') }), h('span', { text: d.name })) : null; };
  const box = h('div.ec-mech-figs');
  for (const [a, b, holds, words] of FIGS[id]) { const x = pic(a), y = pic(b); if (x && y) box.append(h('figure.ec-mech-fig', null, h('div', null, x, h('i.ec-flow-run.' + holds, { 'aria-hidden': 'true' }), y), h('figcaption', { text: t('flow3.g.' + words) }))); }
  if (id === 'rule.pipes' || id === 'rule.steam') box.prepend(h('figure.ec-mech-fig.ec-flow-dials', null, h('div', null, ...[['safe', 45], ['high', 88], ['danger', 112]].map(([zone, pct]) => dial({ zone, pct }))), h('figcaption', { text: t('flow3.g.dial') })));
  return box.children.length ? box : null;
}
export { AIR_LOOK };
