// The modern age on the screen (v0.11.0 MUI; docs/SYSTEMS-V10.md stage 5): wires, motors, heat, canisters and their setups, in the
// same ways as the Pipes view (flowui.js), the machine cards (mechui.js) and the Alchemist's bench (alchui.js). UI only: it reads
// js/game/world/{current,climate,control}.js and js/game/colony/chemistry.js and sends commands.
//   THE BUILD MENU
//   modernShown(s)                  electricity is well begun (or something modern stands): the group 'Modern' shows
//   isModernDef(d)                  one of the nine
//   modernPage(ctx, make, info)     the group: the four ready-made setups, then the nine, each with what it is for
//   MODERN_SETUPS, startModernSetup(ctx, id)      a plan at the best place, a tap moves it, Place puts it all down and wires it
//   THE CARDS (mechui.js mechPeek)
//   modernPeek(ctx, b, acts)        the card of a modern machine: { sub, body, acts } or null
//   modernRows(ctx, b)              what an older machine's card gains: a motor, its order, its canister: { rows, why } or null
//   openCanister(ctx, b)            what may be loaded, from stock or to be made
//   THE POWER VIEW (overlays.js, id 'current')
//   powerOffered(s), powerSummary(s), powerLegend(s), powerDetails(ctx), powerWanted(ctx)
//   startWire(ctx, o)               tap a machine, tap another: wired; o: { from: building id }
//   mountModern(ctx)                the drawing hook: { tap(wpt), destroy() } (called by mechui.js mountMech)
//   THE REST
//   modernIntro(ctx)                three lines, once, when the first dynamo runs
//   modernGuideArt(id)              the Guide articles' pictures
//   bindModern(parts)               tests: stand-ins for the sim's modules
// t-keys: modern.*
import { h, onTap, icon } from './kit.js';
import { t, has, list } from './strings.js';
import { TILE, W, H, PLANE, TER, TER_FLOOR, TER_WATER, TER_UP, TER_DOWN, getBit } from '../game/core/grid.js';
import { BUS } from '../game/core/bus.js';
import { structDef, hasFlag, def, sizeOf } from '../game/core/content.js';
import { ELECTRIC, MOTOR, ORDERS } from '../data/modern.js';
import { CHEM as CHEM_N } from '../data/alchemy.js';
import { footprint, netOf, isCarrier, accepts, POWER_ROW } from '../game/world/power.js';
import { roomInfo, roomById } from '../game/world/rooms.js';
import { ghost, sumNeeds } from '../game/tools/place.js';
import { stampPlan, stampCommand } from '../game/tools/stamp.js';
import { levelText } from '../game/tools/levels.js';
import { know } from '../game/colony/knowledge.js';
import { hasTech } from '../game/colony/research.js';
import { holdCentre } from '../game/colony/centre.js';
import { lockedWhy } from './architect.js';
import { partName, nearSpot } from './linkui.js';
import { goTo, keepOut, clearOf, drawLeads, shortWhy } from './flowui.js';
import { defThumb } from './thumbs.js';
import * as ALCH from './alchui.js';
import * as MIX from '../game/colony/alchemy.js';
import * as CUR from '../game/world/current.js';
import { drawCurrent } from '../engine/render/modernfx.js';   // v0.11.0 MART
import * as CLIMATE from '../game/world/climate.js';
import * as CHEM from '../game/colony/chemistry.js';
import { arcWhy } from '../game/defence/arctower.js';
import { openDesk, deskLine, deskNeeds, addWhenBuilt, tryPending, drawDeskMark, deskMark } from './controlui.js';

// ---- what the sim answers ---------------------------------------------------------------------------------------------------
let C = CUR, K = CLIMATE, M = CHEM;
/** The sim's modules (tests: stand-ins; controlui.js has its own): { current, climate, chemistry }. */
export function bindModern(p = {}) { if (p.current) C = p.current; if (p.climate) K = p.climate; if (p.chemistry) M = p.chemistry; }
const safe = (fn, d = null) => { try { return fn(); } catch (_) { return d; } };
const ask = (X, fn, ...a) => (X && typeof X[fn] === 'function' ? safe(() => X[fn](...a)) : null);
const T = TILE;
const clock = () => (typeof performance !== 'undefined' ? performance.now() : 0);
/** 'Copper 16, Iron 12, Brass 4': a metal by its own name, so that two kinds of ingot are told apart. */
export const needName = (k) => { const [id, m] = String(k).split(':'), mat = m ? def('material', m) : null, it = def('item', id); return mat && id === 'ingot' ? mat.name : mat ? `${mat.name} ${low(it ? it.name : id)}` : cap(it ? it.name : id); };   // ui-raw: the names of things
export const costWords = (need) => Object.keys(need || {}).filter((k) => need[k] > 0).sort().map((k) => `${needName(k)} ${need[k]}`).join(', ');   // ui-raw: names and numbers
/** '2 C' never breaks between its number and its C. */
export const deg = (x) => String(x || '').replace(/(\d) C\b/g, '$1\u00a0C');
const CROP = new Map();   // structure id -> [x, y, w, h] of what is painted, in parts of its picture
/** A machine's picture with its empty edges cut off, so that a small machine is told apart in a list. */
export function machineThumb(d, size) {
  const c = d ? defThumb(d, 64) : null;
  return (c && safe(() => {
    const W2 = c.width, H2 = c.height;
    let q = CROP.get(d.id);
    if (!q) {
      const a = c.getContext('2d').getImageData(0, 0, W2, H2).data; let x0 = W2, y0 = H2, x1 = -1, y1 = -1;
      for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) if (a[(y * W2 + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      if (x1 < 0) return null;
      CROP.set(d.id, (q = [x0, y0, x1 - x0 + 1, y1 - y0 + 1]));
    }
    const o = document.createElement('canvas'), px = Math.round(size * Math.min(3, globalThis.devicePixelRatio || 2)), g = (o.width = o.height = px, o.getContext('2d')), k = Math.min(px / q[2], px / q[3], (px / W2) * 2.2);
    o.className = 'ec-thumb'; o.style.width = o.style.height = size + 'px'; o.style.display = 'block'; g.imageSmoothingEnabled = false;
    g.drawImage(c, ...q, Math.round((px - q[2] * k) / 2), Math.round((px - q[3] * k) / 2), q[2] * k, q[3] * k);
    return o;
  })) || (d ? defThumb(d, size) : null);
}
const cap = (x) => (x ? x.charAt(0).toUpperCase() + x.slice(1) : x);
const low = (x) => (x ? x.charAt(0).toLowerCase() + x.slice(1) : x);
const xyz = (i) => [i % W, ((i % PLANE) / W) | 0, (i / PLANE) | 0];
const vox = (x, y, z) => (z | 0) * PLANE + y * W + x;
const nameOf = (b) => { const d = b && structDef(b.def); return d ? d.name : ''; };

/** The nine, in the order the menu shows them: what makes current, what keeps it, what uses it. */
export const MODERN_DEFS = Object.freeze(['dynamo', 'accumulator', 'heater', 'chiller', 'growlamp', 'compressor', 'controldesk', 'sprayer', 'arctower']);
export const MODERN_TECHS = Object.freeze(['electricity', 'motors', 'growlamps', 'compressedair', 'automatic', 'chemistry', 'refrigeration', 'arcworks']);
export const isModernDef = (d) => !!d && MODERN_DEFS.includes(d.id);
const isModernB = (b) => !!b && MODERN_DEFS.includes(b.def);
/** Electricity is this far along (of 1000) before the menu speaks of it. */
export const BEGUN = 300;
export function modernShown(s) {
  if (!s) return false;
  if (MODERN_TECHS.some((id) => def('tech', id) && hasTech(s, id))) return true;
  if (((safe(() => know(s, 'electricity')) || {}).u | 0) >= BEGUN) return true;
  return s.bld.some(isModernB);
}

// ---- small pieces, the same as on the other machine cards ----------------------------------------------------------------------
const btn = (cls, act, label, aria, fn) => { const x = h('button.ec-mech-c' + cls, { type: 'button', 'data-act': act, 'aria-label': aria || (typeof label === 'string' ? label : '') }, typeof label === 'string' ? h('span', { text: label }) : label); onTap(x, fn); return x; };
const segment = (label, items) => h('span.ec-mech-seg', { role: 'group', 'aria-label': label }, ...items.map(([act, word, on, fn]) => { const x = btn(on ? '.on' : '', act, word, word, fn); x.setAttribute('aria-pressed', on ? 'true' : 'false'); return x; }));
const again = (ctx) => { const q = ctx.ui && ctx.ui.sel; if (q && !ctx.ui.sheet && !ctx.ui.tool) ctx.select(q, false, true); };
const whyLine = (text, fix) => { const w = h('div.ec-mech-why', { role: 'status' }, h('span', { html: icon('alert'), 'aria-hidden': 'true' }), h('p', { text })); if (fix) w.append(btn('.fix', 'modern-fix', fix.label, fix.label, fix.run)); return w; };
const place = (ctx, id) => { const d = structDef(id), why = d ? lockedWhy(ctx.s, d) : t('modern.su.later'); if (why) ctx.toast(`${d ? d.name : ''}: ${why}`, 'bad'); else ctx.startTool({ kind: 'place', def: id }); };   // ui-raw: a name and its reason
// taps come faster than the worker's patches: what was just asked for stands until the hold answers (1.5 s at most)
let asked = null;
const now = (b, key, v) => (asked && asked.id === b.id && asked.key === key && clock() < asked.until ? asked.v : v);
function sendSet(ctx, b, key, v, cmd, okText = null) {
  asked = { id: b.id, key, v, until: clock() + 1500 };
  const r = ctx.send(cmd, okText, false, (q) => { if (!q || !q.ok) asked = null; again(ctx); });
  if (r && r.ok === false && !r.queued) asked = null;
  again(ctx);
}
/** 'Food store' for the room building b stands in (a chiller: the room it cools); null in the open or in a room with no name. */
function roomOf(s, b) {
  const at = b.def === 'chiller' ? (ask(K, 'sidesOf', s, b) || { front: -1 }).front : vox(b.x, b.y, b.z), id = s.rt.room && at >= 0 ? s.rt.room[at] | 0 : 0, inf = id ? safe(() => roomInfo(s, id)) : null, r = inf ? def('room', inf.role) : null;
  return r && r.name ? r.name : null;
}

// ---- a circuit in words --------------------------------------------------------------------------------------------------------
/** Shade and pattern of the n-th circuit: told apart without colour too. */
export const LOOKS = Object.freeze([
  { c: '#f3c44f', dash: [] }, { c: '#74c7ff', dash: [12, 7] }, { c: '#ff9f6e', dash: [3, 6] }, { c: '#a5e58f', dash: [16, 5, 3, 5] }, { c: '#dba6ff', dash: [7, 4] }, { c: '#ffd9e4', dash: [3, 4, 3, 10] },
].map((x) => Object.freeze(x)));
export const OUT = '#ff7a5c';
const lookAt = (k) => LOOKS[k % LOOKS.length];
/** A strip of the pattern for the legend and the list. */
const patternCss = (l) => {
  if (!l.dash.length) return l.c;
  let x = 0; const stops = [];
  l.dash.forEach((d, i) => { const w = d * 0.8; stops.push(`${i % 2 ? 'rgba(14,11,20,0.9)' : l.c} ${x.toFixed(1)}px ${(x + w).toFixed(1)}px`); x += w; });
  return `repeating-linear-gradient(90deg, ${stops.join(', ')})`;
};
/** Every circuit, in id order: { id, make, use, stored, cap, tripped, parts, short, n } (n: its number on the screen). */
export const circuitsOf = (s) => (ask(C, 'circuits', s) || []).slice().sort((a, b) => a.id - b.id).map((c, k) => ({ ...c, n: k + 1, look: lookAt(k) }));
const idOf = (x) => (Array.isArray(x) ? x[0] : x && typeof x === 'object' ? x.id : x);
const partsOf = (s, c) => [...new Set((c.parts || []).map(idOf))].filter((id) => s.bld[id]).sort((a, b) => a - b).map((id) => s.bld[id]);
const circOf = (s, b) => { const c = b ? ask(C, 'circuitOf', s, b) : null; return c ? circuitsOf(s).find((x) => x.id === c.id) || { ...c, n: 1, look: LOOKS[0] } : null; };
/** The share a circuit's machines get, percent: all of it while something is stored. */
const shareOf = (c) => (!c.use || c.stored > 0 ? 100 : Math.min(100, Math.floor((c.make * 100) / c.use)));
export const wired = (s, b) => !!ask(C, 'circuitOf', s, b);
/** What machine b needs an hour while it runs. */
const useOf = (s, b) => (ELECTRIC[b.def] ? ELECTRIC[b.def].use | 0 : (POWER_ROW(b.def) || {}).use | 0);
/** Does it run on current: one of the nine, or a machine with a motor. */
const onCurrent = (s, b) => (!!b && !!ELECTRIC[b.def] && !!ELECTRIC[b.def].use) || !!ask(C, 'hasMotor', s, b);
/** May a wire end here: a source, a store, anything that runs on current. */
export const takesWire = (s, b) => !!b && b.st === 'done' && (!!ELECTRIC[b.def] || !!ask(C, 'hasMotor', s, b));
/** A sim refusal ({ why, text }) as a sentence. */
const sentence = (q, other) => { const x = (q && (q.text || q.reason)) || other; return cap(x) + (/[.!?]$/.test(x) ? '' : '.'); };

// ---- why it does nothing, and the one button ---------------------------------------------------------------------------------------
const FIX_DEF = Object.freeze({ dynamo: 'dynamo', axle: 'axle', chiller: 'chiller', heater: 'heater', accumulator: 'accumulator' });
/** The one button for a trouble the sim names: { id, label, run } or null. */
export function modernFix(ctx, b, id, args = {}) {
  const s = ctx.s, r = (key, run) => ({ id, label: t('modern.fix.' + key), run });
  if (!id) return null;
  switch (id) {
    case 'wire': return r('wire', () => startWire(ctx, { from: b.id }));
    case 'breaker': return r('breaker', () => ctx.send({ t: 'breaker', id: b.id }, t('modern.did.breaker'), false, () => again(ctx)));
    case 'motor': return r('motor', () => fitMotor(ctx, b, true));
    case 'wheel': case 'engine': return r('wheel', () => place(ctx, lockedWhy(s, structDef('steamengine') || {}) ? 'boiler' : 'steamengine'));
    case 'axle': return r('axle', () => place(ctx, 'axle'));
    case 'power': case 'dynamo': { const c = circOf(s, b), src = c && partsOf(s, c).find((x) => x.def === 'dynamo'); return src && id === 'power' ? { id, label: t('modern.fix.see', { name: low(nameOf(src)) }), run: () => goTo(ctx, src) } : r('dynamo', () => place(ctx, 'dynamo')); }
    case 'coolant': case 'load': case 'canister': return r('load', () => openCanister(ctx, b));
    case 'desk': case 'rule': { const d = args && args.desk !== undefined ? s.bld[args.desk] : b; return d && d.def === 'controldesk' ? r('rule', () => openDesk(ctx, d)) : null; }
    case 'turn': return r('turn', () => ctx.send({ t: 'aim', id: b.id, turn: true }, t('modern.did.turn'), false, () => again(ctx)));
    case 'field': return r('field', () => ctx.startTool({ kind: 'zone', op: 'new', type: 'grow' }));
    case 'aim': return null;   // its own number stands right above
    default: { const d = FIX_DEF[id] || (structDef(id) ? id : null); return d ? { id, label: t('modern.fix.place', { name: low(structDef(d).name) }), run: () => place(ctx, d) } : null; }
  }
}
/** What the screen offers where the sim names no button. */
const KEY_FIX = Object.freeze({ 'climate.why.noField': 'field', 'climate.why.noWay': 'ventshaft' });
/** A sim reason as { text, fix }. w: { key, args, fix, text } or a plain sentence. */
function sayWhy(ctx, b, w) {
  if (!w) return null;
  if (typeof w === 'string') return { key: w, text: cap(w) + (/[.!?]$/.test(w) ? '' : '.'), fix: null };
  const text = w.text || (w.key && has(w.key) ? t(w.key, w.args || {}) : null) || t('modern.why.some'), id = !w.fix ? KEY_FIX[w.key] : w.fix && typeof w.fix === 'object' ? w.fix.id || w.fix.k : w.fix;
  return { key: w.key || '', text: cap(text) + (/[.!?]$/.test(text) ? '' : '.'), fix: modernFix(ctx, b, id, w.args) };
}
/** Is a canister of `key` on a bench's list? */
const making = (s, key) => s.bld.some((x) => x && x.bills && x.bills.some((l) => l && l.ingredients && l.ingredients.mix === key && l.recipe === 'mix_canister'));
const STUCK = Object.freeze({ way: 'modern.why.canWay', can: 'modern.why.canCan', kept: 'modern.why.canKept', who: 'modern.why.canWho' });
/** Why the canister that lies in the hold does not come: a sentence, with a button where one helps. */
function stuckWhy(ctx, key, how) {
  const s = ctx.s, it = s.items.find((x) => x && x.k === 'canister' && x.n > 0 && MIX.mixOf(x) === key);
  const fix = how === 'who' ? { id: 'work', label: t('modern.fix.work'), run: () => ctx.openColony(t('shell.work')) }
    : how === 'kept' ? { id: 'allow', label: t('modern.fix.allow'), run: () => ctx.send({ t: 'forbid', ids: s.items.filter((x) => x && x.f && x.k === 'canister' && MIX.mixOf(x) === key).map((x) => x.id), on: false }, t('peek.allowed'), false, () => again(ctx)) }
      : how === 'can' && it ? { id: 'see', label: t('modern.fix.see', { name: t('modern.can.word') }), run: () => showTile(ctx, it) } : null;
  return { key: 'can', text: t(STUCK[how], { mix: low(mixName(key)) }), fix };
}
/** Bring a stack into view, on its level. */
function showTile(ctx, it) { if (ctx.deep && ctx.setLevel) ctx.setLevel(it.z | 0); ctx.select({ kind: 'item', id: it.id, x: it.x, y: it.y, z: it.z | 0 }); ctx.centerOn((it.x + 0.5) * T, (it.y + 0.5) * T); }
/** The canister it waits for is not in the hold, or lies there and does not come: { key, text, fix } or null. */
function canWhy(ctx, b) {
  const s = ctx.s, key = ask(M, 'wantOf', s, b), how = key ? ask(M, 'loadStuck', s, b) : null;
  if (how) return stuckWhy(ctx, key, how);
  if (key && !inStock(s, key) && !ask(M, 'beingLoaded', s, b)) {
    const bench = ALCH.benchFor(s), v = ALCH.mixView(s, key, 'machine'), going = making(s, key);
    return { key: 'can', text: t(going ? 'modern.why.canBeing' : 'modern.why.can', { mix: low(mixName(key)) }), fix: going || !v ? null : bench ? { id: 'make', label: t('modern.can.make'), run: () => { ALCH.addMixBill(ctx, bench, key, 'machine', 2, false, v); again(ctx); } } : modernFix(ctx, b, 'alchemist') };
  }
  return null;
}
/** What stops machine b, the current first: { key, text, fix } or null. */
export function whyNow(ctx, b) {
  const s = ctx.s;
  return sayWhy(ctx, b, ask(C, 'currentWhy', s, b)) || canWhy(ctx, b) || sayWhy(ctx, b, ask(K, 'climateWhy', s, b)) || (b.def === 'controldesk' ? sayWhy(ctx, b, deskNeeds(s, b)) : null) || (b.def === 'arctower' ? sayWhy(ctx, b, arcWhy(s, b)) : null);
}

// ---- the state in one line ------------------------------------------------------------------------------------------------------------
const climate = (s, b) => ask(K, 'climateState', s, b);
/** 'Keeping the food store at 2 C', 'Waiting for current: 12 of 20': what machine b does now, in plain words. */
export function stateLine(ctx, b) {
  return deg(lineOf(ctx, b));
}
function lineOf(ctx, b) {
  const s = ctx.s, c = circOf(s, b), row = ELECTRIC[b.def] || {}, got = ask(C, 'currentOf', s, b), st = climate(s, b);
  if (b.def === 'dynamo') { const m = dynamoMake(s, b); return m > 0 ? t('modern.now.makes', { n: m, all: row.make }) : t(c && ask(C, 'dynamoIdle', s, b) ? 'modern.now.rests' : 'modern.now.still'); }
  if (b.def === 'accumulator') { const v = storedIn(s, b); return t('modern.now.stored', { n: v, all: row.store }); }
  if (row.use && !c && b.def !== 'sprayer') return t('modern.now.noWire');
  if (row.use && b.def !== 'sprayer' && c && c.tripped && !(got > 0)) return t('modern.now.out');
  if (row.use && b.def !== 'sprayer' && got !== null && got < 100 && ask(C, 'currentWhy', s, b)) return t('modern.now.waits', { n: Math.round((row.use * got) / 100), all: row.use });
  if (b.def === 'controldesk') return deskLine(s, b);
  if (b.def === 'sprayer') return t(loadOf(s, b) ? (got > 0 ? 'modern.now.ready' : 'modern.now.thin') : ask(M, 'wantOf', s, b) ? 'modern.now.can' : 'modern.now.empty', { n: CHEM_N.thin });   // how much is left stands on the canister's row
  if (b.def === 'arctower') { const n = c ? Math.floor(c.stored / Math.max(1, row.shot)) : 0; return n > 0 ? t('modern.now.shots', { n }) : t('modern.now.noShots'); }
  if (st && st.now !== null && ((b.def === 'chiller' && st.now < st.aim) || (b.def === 'heater' && st.now > st.aim))) {   // the number was just changed: it has nothing to do, whatever it did a moment ago
    const room = roomOf(s, b); return t('modern.now.' + (b.def === 'chiller' ? 'colder' : 'warmer'), { room: room ? low(room) : t('modern.now.room'), n: st.now });
  }
  if (st && st.words) { const room = roomOf(s, b); return cap(room ? st.words.replace('the room', 'the ' + low(room)) : st.words); }
  return t('modern.now.runs');
}
const dynamoMake = (s, b) => { const n = ask(C, 'dynamoIdle', s, b) ? null : safe(() => netOf(s, b)); return n ? Math.floor((ELECTRIC.dynamo.make * Math.min(100, n.share | 0)) / 100) : 0; };
/** Units in one accumulator. */
const storedIn = (s, b) => (ask(C, 'storedIn', s, b) || { stored: 0 }).stored | 0;

// ---- the one number to set ----------------------------------------------------------------------------------------------------------------
/** What the number of a machine may be: heat and cold, one degree a tap, five while the minus or plus is held down. */
function stepper(o) {
  const x = (act, ic, label, d) => {
    const go = (k) => { const n = Math.max(o.min, Math.min(o.max, o.v + d * k)); if (n !== o.v) o.set(n); };
    const q = h('button.ec-mech-c' + ((d < 0 ? o.v <= o.min : o.v >= o.max) ? '.dim' : ''), { type: 'button', 'data-act': act, 'aria-label': label }, h('span', { html: icon(ic) }));
    onTap(q, () => go(1), { longpress: () => go(5) });
    return q;
  };
  return h('span.ec-mech-step.ec-mod-step', { role: 'group', 'aria-label': o.label }, x('modern-minus', 'minus', t('modern.a.less'), -1), h('b', { text: o.text(o.v), 'aria-live': 'polite' }), x('modern-plus', 'plus', t('modern.a.more'), 1));
}
function aimRow(ctx, b) {
  const lim = ask(K, 'aimRange', ctx.s, b), a = lim ? ask(K, 'aimOf', ctx.s, b) : null;
  if (!lim || a === null) return null;
  const v = now(b, 'aim', a);
  return h('div.ec-mech-s', null, h('span.ec-mech-w', { text: t('modern.keep') }), stepper({ ...lim, v, label: t('modern.keep'), text: (n) => t('modern.deg', { n }), set: (n) => sendSet(ctx, b, 'aim', n, { t: 'aim', id: b.id, to: n }) }));
}

// ---- who comes first ----------------------------------------------------------------------------------------------------------------------------
const orderOf = (s, b) => { const o = ask(C, 'orderOf', s, b); return typeof o === 'string' ? o : (ELECTRIC[b.def] && ELECTRIC[b.def].order) || MOTOR.orders[b.def] || MOTOR.order; };
/** Three chips: who gets current first when there is too little. */
function orderRow(ctx, b) {
  if (!onCurrent(ctx.s, b)) return null;
  const cur = now(b, 'order', orderOf(ctx.s, b));
  return h('div.ec-mech-s.ec-mod-order', null, h('span.ec-mech-w', { text: t('modern.order') }),
    segment(t('modern.order.a'), ORDERS.map((o) => ['modern-order-' + o, t('modern.order.' + o), o === cur, () => { if (o !== cur) sendSet(ctx, b, 'order', o, { t: 'currentorder', id: b.id, to: o }); }])));
}

// ---- a motor ----------------------------------------------------------------------------------------------------------------------------------------
function fitMotor(ctx, b, on) {
  const q = on ? ask(C, 'canMotor', ctx.s, b) : { ok: true };
  if (q && !q.ok) { ctx.toast(sentence(q, t('modern.motor.no')), 'bad'); return; }
  ctx.send({ t: 'motor', id: b.id, on }, t(on ? 'modern.did.motor' : 'modern.did.motorOff', { name: low(nameOf(b)) }), false, () => again(ctx));
}
/** Refusals that pass: the machine takes a motor, the hold only lacks something now. */
const MAYBE = Object.freeze(['elec.no.stock', 'elec.no.unbuilt']);
const motorCost = (q) => costWords((q && q.cost) || MOTOR.cost);
/** The motor of a machine that a shaft may turn: { row, act } or null. act: the button of its card. */
function motorOf(ctx, b) {
  const s = ctx.s;
  if (ask(C, 'hasMotor', s, b)) return { on: true, act: [t('modern.b.motorOff'), () => fitMotor(ctx, b, false), 'modern-motor-off'] };
  const q = ask(C, 'canMotor', s, b);
  if (!q || !(q.ok || MAYBE.includes(q.why))) return null;   // it takes none, or nobody knows how
  const x = h('button.ec-alch-choice.ec-mod-motor' + (q.ok ? '' : '.dim'), { type: 'button', 'data-act': 'modern-motor', 'aria-label': t('modern.b.motor') + '. ' + motorCost(q) }, h('span.ec-alch-pic', null, h('span', { html: icon('gear') })),
    h('span.ec-alch-ot', null, h('b', { text: t('modern.b.motor') }), h('span', { text: q.ok ? t('modern.motor.sub', { cost: motorCost(q) }) : sentence(q, t('modern.motor.no')) })), h('span.ec-irow-chev', { html: icon('plus'), 'aria-hidden': 'true' }));
  onTap(x, () => fitMotor(ctx, b, true));
  return { on: false, row: x };
}

// ---- the canister ----------------------------------------------------------------------------------------------------------------------------------------
const loadOf = (s, b) => ask(M, 'loadOf', s, b);
const mixName = (key) => ALCH.mixNameOf(key);
/** Lies a canister of `key` in the hold? */
const inStock = (s, key) => s.items.some((it) => it && it.k === 'canister' && it.n > 0 && MIX.mixOf(it) === key);
/** What machine b may be loaded with: [{ aspect, why }]; none for a machine without a slot, or before Chemistry. */
const loadsFor = (s, b) => ask(M, 'loadsFor', s, b) || [];
const keepOf = (s, b) => { const l = loadOf(s, b); if (l && l.keep !== undefined) return l.keep !== false; const k = ask(M, 'keepOf', s, b); return k === null ? true : k !== false; };
/** 'Canister: Seal, 63% left' as a 54 pt row that opens the picker; null for a machine without a slot. */
function canisterRow(ctx, b) {
  const s = ctx.s;
  if (!loadsFor(s, b).length) return null;
  const l = loadOf(s, b), next = ask(M, 'wantOf', s, b), key = l ? l.key : next, got = next && (inStock(s, next) || ask(M, 'beingLoaded', s, b)), stuck = next ? ask(M, 'loadStuck', s, b) : null;
  const name = key ? mixName(key) : t('modern.can.none');
  const sub = !key ? t('modern.can.sub') : stuck ? t('modern.can.stuck.' + stuck) : next ? t(l ? 'modern.can.next' : got ? 'modern.can.coming' : making(s, next) ? 'modern.can.being' : 'modern.can.waits', { mix: low(mixName(next)) }) : l.left < 0 ? t('modern.can.sealed') : b.def === 'sprayer' ? t(keepOf(s, b) ? 'modern.can.spraysKept' : 'modern.can.sprays', { n: l.left }) : t(keepOf(s, b) ? 'modern.can.leftKept' : 'modern.can.left', { n: l.pct });
  const row = h('button.ec-alch-choice.ec-mod-can', { type: 'button', 'data-act': 'modern-can', 'aria-label': `${t('modern.can')} ${name}. ${sub}` }, h('span.ec-alch-pic', null, key ? ALCH.mixPic(key, 'machine', 32) : h('span', { html: icon('plus') })),
    h('span.ec-alch-ot', null, h('b', null, h('span', { text: t('modern.can') + ' ' }), h('em', { text: name })), h('span', { text: sub })), h('span.ec-irow-chev', { html: icon('chev'), 'aria-hidden': 'true' }));
  onTap(row, () => openCanister(ctx, b));
  return row;
}
/** The picker: in stock, then what the book can make; 'Keep it loaded' above. */
export function openCanister(ctx, b) {
  const s = ctx.s, cur = loadOf(s, b), fits = loadsFor(s, b), keep = { v: keepOf(s, b) };
  const said = (key) => { const how = ask(M, 'loadStuck', s, b, key); return t(how ? STUCK[how] : inStock(s, key) ? 'modern.did.load' : 'modern.did.loadWait', { mix: low(mixName(key)) }); };
  const send = (key) => ctx.send({ t: 'load', id: b.id, key, keep: keep.v }, key ? said(key) : t('modern.did.unload'));
  ALCH.openMixPicker(ctx, { title: t('modern.can.title', { name: low(nameOf(b)) }), way: 'machine', cur: cur ? cur.key : null, none: t('modern.can.none'), noneSub: '', fits: (key) => !ask(MIX, 'whyNot', 'canister', key, b),
    say: (v) => { const f = fits.find((x) => v.effects.some((e) => e.id === x.aspect)); return f && f.why ? cap(f.why) : null; },
    extra: () => {
      const x = h('button.ec-row.ec-toggle', { type: 'button', role: 'switch', 'aria-checked': keep.v ? 'true' : 'false', 'data-act': 'modern-keep' }, h('span.ec-row-n', { text: t('modern.can.keep') }), h('span.ec-row-s', { text: t(keep.v ? 'modern.can.keepOn' : 'modern.can.keepOff') }));
      onTap(x, () => { keep.v = !keep.v; x.setAttribute('aria-checked', keep.v ? 'true' : 'false'); x.querySelector('.ec-row-s').textContent = t(keep.v ? 'modern.can.keepOn' : 'modern.can.keepOff'); if (cur) send(cur.key); });
      return x;
    },
    onPick: send });
}

// ---- the cards ----------------------------------------------------------------------------------------------------------------------------------------------
/** The circuit on a dynamo's or an accumulator's card: what it makes against what it uses, as a bar, and what is stored. */
function circuitBar(ctx, b) {
  const c = circOf(ctx.s, b);
  if (!c) return null;
  const top = Math.max(1, c.make, c.use), bad = c.use > c.make && !(c.stored > 0);
  return h('div.ec-mech-pw' + (bad ? '.bad' : ''), null,
    h('span.ec-mech-bar', { role: 'meter', 'aria-label': t('modern.bar.a'), 'aria-valuenow': String(shareOf(c)), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('i', { style: { width: Math.min(100, (c.use * 100) / top) + '%' } }), h('u', { style: { left: Math.min(100, (c.make * 100) / top) + '%' } })),
    h('p', { text: t('modern.bar', { m: c.make, u: c.use }) + (c.cap ? ' ' + t('modern.bar.stored', { n: c.stored, all: c.cap }) : '') + (c.short && c.short.length ? ' ' + t('modern.bar.short', { who: low(list(c.short.map((x) => (typeof x === 'object' ? nameOf(s1(ctx, x)) : typeof x === 'number' ? partName(ctx.s, ctx.s.bld[x]) : String(x))), 3)) }) : '') }));
}
const s1 = (ctx, x) => ctx.s.bld[idOf(x)];
const wireAct = (ctx, b) => [t('modern.b.wire'), () => startWire(ctx, { from: b.id }), 'modern-wire'];
const LOADS = Object.freeze(['coolant', 'load', 'canister']);
const SIDE_KEYS = Object.freeze(['north', 'east', 'south', 'west']);   // t-keys: lit2.side.north lit2.side.east lit2.side.south lit2.side.west
/** The card of one of the nine: { sub, body, acts }, or null for anything else. acts: the card's own (Details stays last). */
export function modernPeek(ctx, b, acts = []) {
  if (!isModernB(b) || b.st !== 'done') return null;
  const s = ctx.s, why = whyNow(ctx, b), body = h('div.ec-mech.ec-mod', { 'data-mech': 'modern' }), out = [];
  if (b.def === 'dynamo' || b.def === 'accumulator') body.append(circuitBar(ctx, b) || h('p.ec-air-say', { text: t('modern.alone') }));
  const aim = aimRow(ctx, b), order = orderRow(ctx, b), can = canisterRow(ctx, b);
  // a low screen: number and order on one line, and no row that only says what the line under it says
  const low2 = !!(ctx.isLand && ctx.isLand()), fixId = why && why.fix ? why.fix.id : '', empty = can && !loadOf(s, b) && !ask(M, 'wantOf', s, b);
  if (aim || order) body.append(h('div.ec-mod-two' + (aim && order && low2 ? '.one' : ''), null, aim, order));
  if (ask(K, 'turnable', s, b) && fixId !== 'turn') body.append(h('div.ec-mod-turn', null, h('p', { text: t('modern.turn.sides', { side: t('lit2.side.' + SIDE_KEYS[b.rot & 3]).toLowerCase() }) }), btn('.fix', 'modern-turn', t('modern.fix.turn'), t('modern.fix.turn'), modernFix(ctx, b, 'turn').run)));
  if (can && !(low2 && empty && LOADS.includes(fixId))) body.append(can);
  if (b.def === 'compressor') { const n = reachOf(s, b); if (n) body.append(h('p.ec-air-say', { text: n })); }
  if (b.def === 'controldesk') out.push([t('modern.b.rules'), () => openDesk(ctx, b), 'modern-rules']);
  if (b.def === 'sprayer' && loadOf(s, b)) body.append(sprayRow(ctx, b));
  const moved = low2 && can && why && why.key === 'can';   // the canister row says it already: its button stands below
  if (moved) { if (why.fix) out.push([why.fix.label, why.fix.run, 'modern-fix']); } else if (why) body.append(whyLine(why.text, why.fix));
  if (fixId !== 'wire') out.push(wireAct(ctx, b));
  if (powerPicked(ctx)) { /* the list is one tap away on the strip */ } else if (wired(s, b)) out.push([t('modern.b.view'), () => { if (ctx.overlays) ctx.overlays.set('current'); again(ctx); }, 'modern-view']);
  for (const id of ['details', 'takedown', 'copy']) { const a = acts.find((x) => x[2] === id); if (a && out.length < 3 && !a[3]) out.push(a); }
  return { sub: stateLine(ctx, b), body: body.children.length ? body : null, acts: out.slice(0, 3) };
}
/** What an older machine's card gains once the hold has current or canisters: { rows, why, acts } or null. */
export function modernRows(ctx, b) {
  if (!b || b.st !== 'done' || isModernB(b)) return null;
  const s = ctx.s, m = motorOf(ctx, b), rows = [], acts = [];
  if (m && m.on) {
    const got = ask(C, 'currentOf', s, b);
    if (!ask(C, 'currentWhy', s, b)) rows.push(h('p.ec-air-say', { text: got === null || got >= 100 ? t('modern.motor.runs') : t('modern.motor.gets', { n: got }) }));   // the line with the fix says it otherwise
    rows.push(orderRow(ctx, b));
    acts.push(m.act);
  } else if (m) rows.push(m.row);
  const can = canisterRow(ctx, b);
  if (can) rows.push(can);
  return rows.length ? { rows: rows.filter(Boolean), acts, motor: !!(m && m.on), why: m && m.on ? sayWhy(ctx, b, ask(C, 'currentWhy', s, b)) : null } : null;
}
const reachOf = (s, b) => { const q = ask(K, 'compressorReach', s, b); return q ? t('modern.air.reach', { r: q.r }) + (q.miners ? ' ' + t('modern.air.now', { n: q.miners }) : '') : null; };
/** Spray now. While the mist would hurt one of ours, or burn, the row says so and its button wants a held finger. */
function sprayRow(ctx, b) {
  const st = ask(M, 'sprayState', ctx.s, b) || {}, held = !!st.danger, why = (st.why && st.why.text) || t('modern.spray.ours'), send = (sure) => ctx.send({ t: 'spray', id: b.id, ...(sure ? { sure: true } : {}) }, t('modern.did.spray'), false, () => again(ctx));
  const x = h('button.ec-act.ec-mod-spray' + (held ? '.bad.fix' : ''), { type: 'button', 'data-act': 'modern-spray', text: t(held ? 'modern.b.sprayHold' : 'modern.b.spray') });
  onTap(x, () => { if (held) ctx.toast(why, 'bad'); else send(false); }, { longpress: () => send(held), ms: 700 });
  return held ? h('div.ec-mech-why', { role: 'status' }, h('span', { html: icon('alert'), 'aria-hidden': 'true' }), h('p', { text: why.replace(/\. .*$/, '.') }), x) : x;
}

// ---- wiring: tap a machine, tap another ---------------------------------------------------------------------------------------------------------------------
/** The machine under a tapped tile (its whole footprint counts), or null. */
function machineAt(s, x, y, z) { const o = x >= 0 && y >= 0 && x < W && y < H ? s.rt.occ[vox(x, y, z)] : -1; if (o >= 0 && s.bld[o]) return s.bld[o]; return s.bld.find((b) => b && b.def === 'growlamp' && b.x === x && b.y === y && (b.z | 0) === z) || null; }   // a grow lamp hangs: it holds no tile
/** Is there a wire straight from a to b: { a, b, path } or null. */
const wireBetween = (s, a, b) => (ask(C, 'wires', s) || []).find((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a)) || null;
const wireCheck = (s, a, b) => ask(C, 'wireCheck', s, a, b) || { ok: false, text: t('modern.wire.no') };
const copperOf = (cost) => (cost && typeof cost === 'object' ? Object.values(cost).reduce((p, n) => p + (n | 0), 0) : cost | 0);
const boxOf = (b) => { const [x0, y0, x1, y1] = footprint(b); return [x0 * T, y0 * T, (x1 - x0 + 1) * T, (y1 - y0 + 1) * T]; };
/** Dim the map; what a wire may join stands clear: gold and dashed what can be wired, green and solid what is, white where it starts. */
function drawWireable(g, view, s, z, from, valid, dim) {
  const k = 1 / view.z, here = valid.filter((v) => (v.b.z | 0) === z), all = from && (from.z | 0) === z ? [...here.map((v) => v.b), from] : here.map((v) => v.b);
  g.save();
  g.beginPath(); g.rect(view.x0 - T, view.y0 - T, view.x1 - view.x0 + 2 * T, view.y1 - view.y0 + 2 * T);
  for (const b of all) g.rect(...boxOf(b));
  g.fillStyle = `rgba(8, 6, 14, ${dim})`; g.fill('evenodd');
  for (const { b, on } of here) {
    const q = boxOf(b);
    g.setLineDash([]); g.strokeStyle = 'rgba(10, 8, 16, 0.9)'; g.lineWidth = 5 * k; g.strokeRect(...q);
    g.strokeStyle = on ? 'rgb(158, 240, 130)' : 'rgb(240, 200, 106)'; g.lineWidth = 2.5 * k; if (!on) g.setLineDash([7 * k, 5 * k]); g.strokeRect(...q); g.setLineDash([]);
  }
  if (from && (from.z | 0) === z) { const [x, y, w, hh] = boxOf(from); g.strokeStyle = '#ffffff'; g.lineWidth = 3.5 * k; g.strokeRect(x - 2 * k, y - 2 * k, w + 4 * k, hh + 4 * k); }
  g.restore();
}
/** Wire: tap a machine, tap the next one: wired at once. One that is wired straight to the first says so; a second tap takes that wire away. */
export function startWire(ctx, o = {}) {
  const s = ctx.s;
  const tl = ctx.startTool({ kind: 'pick', id: 'haul' });
  if (!tl) return null;
  const deep = !!ctx.deep, zv = () => (deep && ctx.z ? ctx.z() : 0);
  let from = o.from === undefined || o.from === null ? null : o.from, memo = { at: -1e9, l: [] }, busy = false, last = '';
  let tags = { at: -1e9, l: [] }, sure = { id: -1, at: -1e9 };   // the wired machine tapped last
  const undo = [], bOf = (id) => (id === null ? null : s.bld[id] || null);
  const refresh = () => { memo.at = -1e9; ctx.refreshBar(); ctx.hint(); ctx.redraw(); };
  const valid = () => {
    if (clock() - memo.at > 500) memo = { at: clock(), l: s.bld.filter((b) => b && b.id !== from && takesWire(s, b)).map((b) => ({ b, on: from !== null && !!wireBetween(s, from, b.id) })).filter((v) => v.on || from === null || wireCheck(s, from, v.b.id).ok) };
    return memo.l;
  };
  const send = (cmd, then) => {
    if (busy) return;
    busy = true;
    const r = ctx.send(cmd, null, true, (q) => { busy = false; if (q && q.ok) then(q); else ctx.toast(sentence(q, t('modern.wire.no')), 'bad'); refresh(); });
    if (r && r.ok === false && !r.queued && busy) { busy = false; ctx.toast(sentence(r, t('modern.wire.no')), 'bad'); }
  };
  const lay = (b) => {
    const a = from, w = wireBetween(s, a, b.id);
    if (w && (sure.id !== b.id || clock() - sure.at > 8000)) { sure = { id: b.id, at: clock() }; ctx.toast(t('modern.wire.again', { name: low(partName(s, b)) })); return; }
    sure = { id: -1, at: -1e9 };
    if (w) { send({ t: 'unwire', a, b: b.id }, () => { undo.push({ t: 'wire', a, b: b.id }); last = t('modern.wire.cut', { name: low(partName(s, b)) }); ctx.toast(last); }); return; }
    const c = wireCheck(s, a, b.id);
    if (!c.ok) { ctx.toast(sentence(c, t('modern.wire.no')), 'bad'); return; }
    send({ t: 'wire', a, b: b.id }, () => { undo.push({ t: 'unwire', a, b: b.id }); last = t('modern.wire.done', { name: low(partName(s, b)), n: copperOf(c.cost) }); ctx.toast(last); });
  };
  Object.assign(tl, {
    kind: 'wire', name: t('modern.wire.name'), stroke: null, pending: null, from: () => from,
    chips: () => {
      const b = bOf(from);
      return b ? [{ id: 'wire-card', icon: 'info', label: t('modern.wire.card', { name: nameOf(b) }), on: false, act: () => { ctx.endTool(false); setTimeout(() => ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y }), 0); } }, { id: 'wire-other', icon: 'mach.wire', label: t('modern.wire.other'), on: false, act: () => { from = null; refresh(); } }] : [];
    },
    canUndo: () => undo.length > 0 || from !== null,
    doUndo: () => { const u = undo.pop(); if (!u) { from = null; refresh(); return; } ctx.send(u, null, true, () => refresh()); ctx.toast(t('linkui.undone')); refresh(); },
    tap: (tile) => {
      const b = machineAt(s, tile.x, tile.y, deep ? zv() : 0);
      if (!b) { ctx.toast(t(from === null ? 'modern.wire.tapFirst' : 'modern.wire.tapNext')); return; }
      if (from === null) { if (takesWire(s, b)) { from = b.id; refresh(); } else { const c = canTell(s, b); ctx.toast(c, 'bad'); } return; }
      if (b.id === from) { ctx.toast(t('modern.wire.same')); return; }
      lay(b);
    },
    strokeStart: () => { tl.stroke = { pan: true }; }, strokeMove: () => {}, strokeEnd: () => { tl.stroke = null; }, label: () => '',
    hintText: () => (from === null ? t('modern.wire.hintFirst') : t('modern.wire.hintNext', { name: low(nameOf(bOf(from))) })),
    done: () => { const b = bOf(from); if (b && !powerPicked(ctx)) setTimeout(() => ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y }), 0); },
    draw: (g, view) => {
      const z = deep ? zv() : 0, l = valid();
      drawWireable(g, view, s, z, bOf(from), l, from === null ? 0.3 : 0.45);
      if (clock() - tags.at > 250) { const ids = new Set(l.map((v) => v.b.id)); if (from !== null) ids.add(from); tags = { at: clock(), l: powerLayout(s, z).tags.filter((q) => ids.has(q.id)) }; }
      drawPower(g, { lines: [], marks: [], tags: tags.l }, view, { rects: tags.l.length ? keepOut(ctx, view) : null });   // the tags of what can be tapped stand over the dimmed map
    },
  });
  refresh();
  return tl;
}
/** Why a machine takes no wire: it is not finished, it runs on a shaft (a motor would do), or it runs on neither. */
const canTell = (s, b) => (b.st !== 'done' ? t('modern.wire.unbuilt') : !ELECTRIC[b.def] && useOf(s, b) > 0 ? t('modern.wire.motor', { name: low(nameOf(b)) }) : t('modern.wire.never', { name: low(nameOf(b)) }));

// ---- the Power view --------------------------------------------------------------------------------------------------------------------------------------------
export const powerPicked = (ctx) => !!(ctx.overlays && ctx.overlays.current && ctx.overlays.current() === 'current');
export const powerOffered = (s) => s.bld.some((b) => b && b.st === 'done' && (!!ELECTRIC[b.def] || b.motor));
/** The view shows while it is picked, while a wire is laid or a modern machine is placed, and while one is selected. { on, focus: circuit id } */
export function powerWanted(ctx) {
  const u = ctx.ui || {}, tl = u.tool;
  if (tl) return { on: tl.kind === 'wire' || tl.kind === 'modernsetup' || (tl.kind === 'place' && isModernDef(structDef(tl.def))) || powerPicked(ctx), focus: null };
  if (u.sel && u.sel.kind === 'building' && !u.sheet) {
    const b = ctx.s.bld[u.sel.id], c = b && b.st === 'done' && (ELECTRIC[b.def] || b.motor) ? ask(C, 'circuitOf', ctx.s, b) : null;
    if (c) return { on: true, focus: c.id };
  }
  return { on: powerPicked(ctx), focus: null };
}
/** What the view draws on level z: { lines: [{ pts, look, out, c }], marks: [{ x, y, dz, z, look }], tags: [{ x, y, text, kind, look }] }. */
export function powerLayout(s, z) {
  const cs = circuitsOf(s), by = new Map(), lay = { lines: [], marks: [], tags: [], cs };
  for (const c of cs) for (const p of c.parts || []) by.set(idOf(p), c);
  const mid = (v) => (v + 0.5) * T;
  for (const w of ask(C, 'wires', s, z) || []) {
    const c = by.get(w.a) || by.get(w.b);
    if (!c) continue;
    let run = [];
    const flush = () => { if (run.length > 1) lay.lines.push({ pts: run, look: c.look, out: !!c.tripped, c: c.id }); run = []; };
    const path = (w.path || []).map((i) => (typeof i === 'number' ? xyz(i) : i));
    for (let k = 0; k < path.length; k++) {
      const [x, y, zz] = path[k], n = path[k + 1];
      if ((zz | 0) !== z) { flush(); continue; }
      run.push([mid(x), mid(y)]);
      if (n && (n[2] | 0) !== z) lay.marks.push({ x: mid(x), y: mid(y), dz: n[2] > z ? 1 : -1, z: n[2], look: c.look, c: c.id });
      const p = path[k - 1]; if (p && (p[2] | 0) !== z) lay.marks.push({ x: mid(x), y: mid(y), dz: p[2] > z ? 1 : -1, z: p[2], look: c.look, c: c.id });
    }
    flush();
  }
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || (b.z | 0) !== z || !(ELECTRIC[b.def] || b.motor)) continue;
    const c = by.get(b.id) || null, [x, y, w] = boxOf(b), row = ELECTRIC[b.def] || {}, kind = !c ? 'none' : c.tripped && !(ask(C, 'currentOf', s, b) > 0) && !row.make && !row.store ? 'out' : row.make ? 'make' : row.store ? 'store' : 'use';
    const n = kind === 'make' ? dynamoMake(s, b) : kind === 'store' ? storedIn(s, b) : useOf(s, b);
    lay.tags.push({ id: b.id, c: c ? c.id : null, x: x + w / 2, y: y - 4, kind, n, look: c ? c.look : null, full: kind === 'store' ? n / ELECTRIC.accumulator.store : 0, short: kind === 'use' && !!ask(C, 'currentWhy', s, b), text: kind === 'none' ? t('modern.tag.none') : kind === 'out' ? t('modern.tag.out') : t('modern.tag.' + kind, { n }) });
  }
  return lay;
}
/** Draws a layout in world space. o: { reduce, time, focus, rects }. Every circuit has its own shade and its own dashes. */
export function drawPower(g, lay, view, o = {}) {
  const k = 1 / Math.max(0.05, view.z || 1), dim = (c) => (o.focus !== null && o.focus !== undefined && o.focus !== c ? 0.3 : 1);
  g.save(); g.lineCap = 'butt'; g.lineJoin = 'round';
  const path = (pts) => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.stroke(); };
  const wide = Math.max(4, 3.4 * k);
  for (const l of lay.lines) {
    g.globalAlpha = dim(l.c);
    g.setLineDash([]); g.strokeStyle = 'rgba(14, 11, 20, 0.88)'; g.lineWidth = wide + 3.5 * k; path(l.pts);
    g.strokeStyle = l.out ? OUT : l.look.c; g.lineWidth = l.out ? wide * 0.55 : wide; g.setLineDash(l.out ? [2 * k, 7 * k] : l.look.dash.map((d) => d * k)); g.lineDashOffset = o.reduce || l.out || !l.look.dash.length ? 0 : -((o.time || 0) * 14 * k) % (100 * k);
    path(l.pts);
    g.setLineDash([]); g.lineDashOffset = 0;
  }
  for (const m of lay.marks) {   // it goes on a level up or down
    const r = 9 * k, d = -m.dz;
    g.globalAlpha = dim(m.c); g.beginPath(); g.arc(m.x, m.y, r, 0, 6.3); g.fillStyle = 'rgba(14, 11, 20, 0.92)'; g.fill(); g.strokeStyle = m.look.c; g.lineWidth = 2 * k; g.stroke();
    g.beginPath(); g.moveTo(m.x, m.y + d * r * 0.6); g.lineTo(m.x - r * 0.55, m.y - d * r * 0.4); g.lineTo(m.x + r * 0.55, m.y - d * r * 0.4); g.closePath(); g.fillStyle = m.look.c; g.fill();
  }
  if (view.z >= 0.45) {
    const fs = 14 * k, hh = 11 * k; let tags = lay.tags;
    g.font = `700 ${fs}px system-ui, -apple-system, sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'left';
    tags = tags.map((q) => ({ ...q, w: g.measureText(q.text).width + (q.kind === 'store' ? 34 : 22) * k })).filter((q) => q.x + q.w > view.x0 && q.x - q.w < view.x1 && q.y > view.y0 - 40 && q.y < view.y1 + 40).map((q) => ({ ...q, y: q.y - hh }));
    // two tags never lie on one another: the lower one moves up over it
    tags.sort((a, b) => b.y - a.y || a.x - b.x);
    for (let i = 0; i < tags.length; i++) for (let j = 0; j < i; j++) if (Math.abs(tags[i].x - tags[j].x) < (tags[i].w + tags[j].w) / 2 && Math.abs(tags[i].y - tags[j].y) < hh * 2) tags[i].y = tags[j].y - hh * 2 - 2 * k;
    if (o.rects && o.rects.length) { tags = tags.map((q) => clearOf(q, q.w / 2 + 2 * k, hh + 2 * k, o.rects, view)); drawLeads(g, tags, view); }
    for (const q of tags) {
      const x = q.x - q.w / 2, y = q.y - hh, bad = q.kind === 'none' || q.kind === 'out' || q.short, c = bad ? OUT : q.look.c;
      g.globalAlpha = dim(q.c);
      g.fillStyle = 'rgba(14, 11, 20, 0.92)'; g.fillRect(x, y, q.w, hh * 2); g.strokeStyle = c; g.lineWidth = 1.8 * k; g.setLineDash(q.kind === 'none' ? [4 * k, 3 * k] : []); g.strokeRect(x, y, q.w, hh * 2); g.setLineDash([]);
      sign(g, x + 9 * k, q.y, q, c, k);
      g.fillStyle = '#fff6e4'; g.fillText(q.text, x + (q.kind === 'store' ? 28 : 17) * k, q.y + 0.5 * k);
    }
  }
  g.restore();
}
/** What a tag is, by its shape: a triangle up makes, a triangle down uses, a jar with its level stores, a cross has no current. */
function sign(g, x, y, q, c, k) {
  g.fillStyle = c; g.strokeStyle = c; g.lineWidth = 2 * k;
  if (q.kind === 'make' || q.kind === 'use') { const d = q.kind === 'make' ? -1 : 1; g.beginPath(); g.moveTo(x, y + d * 5 * k); g.lineTo(x - 5 * k, y - d * 4 * k); g.lineTo(x + 5 * k, y - d * 4 * k); g.closePath(); g.fill(); return; }
  if (q.kind === 'store') { g.strokeRect(x - 4 * k, y - 6 * k, 18 * k, 12 * k); g.fillRect(x - 2.5 * k, y - 4.5 * k, 15 * k * Math.max(0, Math.min(1, q.full)), 9 * k); return; }
  g.beginPath(); g.moveTo(x - 4 * k, y - 4 * k); g.lineTo(x + 4 * k, y + 4 * k); g.moveTo(x + 4 * k, y - 4 * k); g.lineTo(x - 4 * k, y + 4 * k); g.stroke();
}
const badOf = (c) => !!c.tripped || (c.use > c.make && !(c.stored > 0));
export function powerSummary(s) {
  const cs = circuitsOf(s), bad = cs.filter(badOf).length;
  if (!cs.length) return t('modern.ov.none');
  const sum = (k) => cs.reduce((p, c) => p + (c[k] | 0), 0);
  return t('modern.ov.sum', { n: cs.length, m: sum('make'), u: sum('use') }) + (sum('cap') ? ' ' + t('modern.ov.stored', { n: sum('stored') }) : '') + (bad ? ' ' + t('modern.ov.bad', { n: bad }) : '');
}
export function powerLegend(s) {
  const cs = s ? circuitsOf(s).slice(0, 3) : [];
  return [...(cs.length ? cs : [{ n: 1, look: LOOKS[0] }]).map((c) => ({ word: t('modern.ov.circuit', { n: c.n }), css: patternCss(c.look) })), ...(cs.some((c) => c.tripped) ? [{ word: t('modern.ov.out'), css: `repeating-linear-gradient(90deg, ${OUT} 0 2px, rgba(14,11,20,0.9) 2px 7px)` }] : [])];
}
/** Every circuit: what is wrong first; a tap goes there; the breaker is set with its own button. */
export function powerDetails(ctx) {
  const s = ctx.s;
  ctx.openSheet(t('modern.ov.name'), (el) => {
    const cs = circuitsOf(s).sort((a, b) => badOf(b) - badOf(a) || a.n - b.n), loose = s.bld.filter((b) => b && b.st === 'done' && (ELECTRIC[b.def] || b.motor) && !wired(s, b));
    if (!cs.length && !loose.length) el.append(h('p.ec-note', { text: t('modern.ov.none') }));
    for (const c of cs) {
      const ps = partsOf(s, c), go = ps.find((b) => b.def === 'dynamo') || ps[0], short = (c.short || []).map((x) => (typeof x === 'number' ? partName(s, s.bld[x]) : typeof x === 'object' ? nameOf(s.bld[idOf(x)]) : String(x)));
      const row = h('button.ec-row.ec-mech-row', { type: 'button', 'data-act': 'modern-row', 'data-id': String(c.id) }, h('span.ec-mod-look', { 'aria-hidden': 'true', style: { background: c.tripped ? OUT : patternCss(c.look) } }),
        h('span.ec-row-n', null, t('modern.ov.row', { n: c.n, m: c.make, u: c.use }), h('span.ec-row-help' + (badOf(c) ? '.bad' : ''), { text: c.tripped ? t('modern.ov.tripped') : short.length ? t('modern.bar.short', { who: low(list(short, 3)) }) : c.cap ? t('modern.bar.stored', { n: c.stored, all: c.cap }) : t('modern.ov.fine', { n: ps.length }) })), h('span', { html: icon('chev'), 'aria-hidden': 'true' }));
      onTap(row, () => { ctx.closeSheet(); if (go) goTo(ctx, go); });
      el.append(row);
      if (c.tripped && go) { const x = h('button.ec-act.primary.ec-mod-breaker', { type: 'button', 'data-act': 'modern-breaker', text: t('modern.fix.breaker') }); onTap(x, () => { ctx.send({ t: 'breaker', id: go.id }, t('modern.did.breaker'), false, () => ctx.refreshSheet && ctx.refreshSheet()); }); el.append(x); }
    }
    if (loose.length) el.append(h('h3.ec-sub', { text: t('modern.ov.loose') }));
    for (const b of loose.slice(0, 20)) {
      const row = h('button.ec-row.ec-mech-row', { type: 'button', 'data-act': 'modern-loose', 'data-id': String(b.id) }, h('span.ec-mech-pic', null, defThumb(structDef(b.def), 32) || h('span', { html: icon('gear') })), h('span.ec-row-n', null, partName(s, b), h('span.ec-row-help', { text: t('modern.now.noWire') })), h('span', { html: icon('mach.wire'), 'aria-hidden': 'true' }));
      onTap(row, () => { ctx.closeSheet(); if (ctx.deep && ctx.setLevel) ctx.setLevel(b.z | 0); ctx.centerOn((b.x + 0.5) * T, (b.y + 0.5) * T); startWire(ctx, { from: b.id }); });
      el.append(row);
    }
  }, { detent: 'medium', guide: 'rule.current' });
}
/** The selected machine's ground: the field a grow lamp lights, the rock a compressor's drills run in. */
function drawReach(g, view, s, ctx, z) {
  const q = ctx.ui && !ctx.ui.tool && !ctx.ui.sheet && ctx.ui.sel && ctx.ui.sel.kind === 'building' ? s.bld[ctx.ui.sel.id] : null;
  if (!q || q.st !== 'done' || (q.def !== 'growlamp' && q.def !== 'compressor')) return;
  const k = 1 / view.z;
  g.save();
  if (q.def === 'growlamp') { g.fillStyle = 'rgba(255, 220, 120, 0.28)'; for (const i of ask(K, 'lampTiles', s, q) || []) { const [x, y, zz] = xyz(i); if (zz === z) g.fillRect(x * T + 1, y * T + 1, T - 2, T - 2); } } else {
    for (const o of (ask(K, 'compressorReach', s, q) || { spots: [] }).spots) if ((o.z | 0) === z) {
      const box = [(o.x - o.r) * T, (o.y - o.r) * T, (2 * o.r + 1) * T, (2 * o.r + 1) * T];
      g.setLineDash([]); g.strokeStyle = 'rgba(14, 11, 20, 0.8)'; g.lineWidth = 5 * k; g.strokeRect(...box); g.setLineDash([9 * k, 6 * k]); g.strokeStyle = 'rgb(190, 226, 255)'; g.lineWidth = 2.5 * k; g.strokeRect(...box);
    }
  }
  g.restore();
}
export function mountModern(ctx) {
  const s = ctx.s, zv = () => (ctx.deep && ctx.z ? ctx.z() : 0), cur = { z: -1, at: -1e9, look: 0, lay: null };
  const still = () => { const set = (ctx.r && ctx.r.settings) || {}; return !!(set.reduceMotion || set.batterySaver); };
  const hook = (g, st, view, time) => {
    if (clock() - cur.look > 1500) { cur.look = clock(); tryPending(ctx); if (introDue(s)) setTimeout(() => modernIntro(ctx), 0); }
    const w = powerWanted(ctx), z = zv();
    if (deskMark() && ctx.ui && ctx.ui.sheet) drawDeskMark(g, view, s, z);
    drawReach(g, view, s, ctx, z);
    if (!w.on) { cur.lay = null; return; }
    if (!cur.lay || cur.z !== z || clock() - cur.at > 250) { cur.z = z; cur.at = clock(); cur.lay = powerLayout(s, z); }
    const wiring = ctx.ui && ctx.ui.tool && ctx.ui.tool.kind === 'wire';
    drawPower(g, wiring ? { ...cur.lay, tags: [] } : cur.lay, view, { time, reduce: still(), focus: w.focus, rects: cur.lay.tags.length ? keepOut(ctx, view) : null });
    drawCurrent(g, view, cur.lay.tags);   // v0.11.0 MART: the current that runs along them (render/modernfx.js)
  };
  BUS.draw.overlay.push(hook);
  return {
    /** In the Power view a tap on a machine takes up the wire there: the next tap wires it. A level mark goes to that level. */
    tap(wpt) {
      const u = ctx.ui || {};
      if (!powerPicked(ctx) || u.tool || u.panel || u.sheet || !cur.lay) return false;
      const m = cur.lay.marks.find((q) => Math.hypot(q.x - wpt.x, q.y - wpt.y) * ctx.cam.zoom < 20);
      if (m && ctx.setLevel) { ctx.setLevel(m.z); ctx.toast(t('modern.ov.jump', { z: levelText(m.z) })); return true; }
      const z = zv(), q = cur.lay.tags.find((k) => Math.abs(k.x - wpt.x) * ctx.cam.zoom < 30 && Math.abs(k.y - 11 / ctx.cam.zoom - wpt.y) * ctx.cam.zoom < 16), b = machineAt(s, Math.floor(wpt.x / T), Math.floor(wpt.y / T), z) || (q && s.bld[q.id]);
      if (!b || !takesWire(s, b)) return false;
      startWire(ctx, { from: b.id });
      return true;
    },
    destroy() { const j = BUS.draw.overlay.indexOf(hook); if (j >= 0) BUS.draw.overlay.splice(j, 1); cur.lay = null; },
  };
}

// ---- the ready-made setups ------------------------------------------------------------------------------------------------------------------------------------------
/** Each setup: what must be known for it. plan(s, z, tile): what stands where, near the best place or near a tapped one. */
export const MODERN_SETUPS = Object.freeze([
  { id: 'station', art: 'dynamo', needs: ['dynamo', 'accumulator'], plan: planStation },
  { id: 'cold', art: 'chiller', needs: ['chiller'], plan: planCold },
  { id: 'grow', art: 'growlamp', needs: ['growlamp', 'heater', 'planter'], plan: planGrow },
  { id: 'trap', art: 'sprayer', needs: ['sprayer', 'controldesk'], plan: planTrap },
].map((x) => Object.freeze(x)));
/** Why a setup cannot be planned yet ('Chiller: Needs Refrigeration (research)'), or null. */
export function modernSetupLocked(s, su) {
  for (const id of su.needs) { const d = structDef(id); if (!d) return t('modern.su.later'); const w = lockedWhy(s, d); if (w) return `${d.name}: ${w}`; }   // ui-raw: a name and its reason
  return null;
}
const inMap = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
const seen = (s, i) => !s.L.fog || getBit(s.L.fog, i) === 1;
/** Bare floor nobody uses: a part may stand here. */
const bare = (s, x, y, z) => { if (!inMap(x, y)) return false; const i = vox(x, y, z), q = s.L.terrain[i]; return TER_FLOOR[q] === 1 && !TER_WATER[q] && !(s.rt.occ[i] >= 0) && seen(s, i); };
/** Rock or a wall: a room may lean on it. */
const solid = (s, x, y, z) => { if (!inMap(x, y)) return false; const i = vox(x, y, z), q = s.L.terrain[i]; if (q === TER.ROCK || q === TER.RUBBLE) return true; const b = s.rt.occ[i] >= 0 ? s.bld[s.rt.occ[i]] : null; return !!b && hasFlag(structDef(b.def), 'wall') && !hasFlag(structDef(b.def), 'door'); };
const isDoor = (s, x, y, z) => { const b = inMap(x, y) && s.rt.occ[vox(x, y, z)] >= 0 ? s.bld[s.rt.occ[vox(x, y, z)]] : null; return !!b && hasFlag(structDef(b.def), 'door'); };
/** Filling the rectangle cuts no passage: the ground round it stays in one piece, and there is some. */
function keepsWay(s, x0, y0, x1, y1, z) {
  const ring = [];
  for (let x = x0 - 1; x <= x1 + 1; x++) ring.push([x, y0 - 1]);
  for (let y = y0; y <= y1 + 1; y++) ring.push([x1 + 1, y]);
  for (let x = x1; x >= x0 - 1; x--) ring.push([x, y1 + 1]);
  for (let y = y1; y >= y0; y--) ring.push([x0 - 1, y]);
  // a door that opens onto it would lead nowhere (a corner of the ring touches nothing)
  if (ring.some(([x, y]) => (x >= x0 && x <= x1) !== (y >= y0 && y <= y1) && isDoor(s, x, y, z))) return false;
  const open = ring.map(([x, y]) => bare(s, x, y, z));
  let turns = 0;
  for (let k = 0; k < open.length; k++) if (open[k] !== open[(k + 1) % open.length]) turns++;
  return turns <= 2 && open.some(Boolean);
}
/** The rectangle w x h nearest to (cx, cy) that test(x0, y0) makes a plan of, or null. */
function nearestRect(cx, cy, w, hh, test, R = 36) {
  for (let r = 0; r <= R; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 1 : Math.max(1, 2 * r)) {
    const x0 = cx + dx - ((w - 1) >> 1), y0 = cy + dy - ((hh - 1) >> 1);
    if (x0 < 1 || y0 < 1 || x0 + w >= W || y0 + hh >= H) continue;
    const p = test(x0, y0);
    if (p) return p;
  }
  return null;
}
/** Where to look first: by the current (what stands near a wired machine is wired by itself), else at the hold's middle. */
function startAt(s, z) {
  const c = holdCentre(s), l = s.bld.filter((b) => b && b.st === 'done' && ELECTRIC[b.def] && (b.z | 0) === z && wired(s, b)).sort((a, b) => Math.hypot(a.x - c[0], a.y - c[1]) - Math.hypot(b.x - c[0], b.y - c[1]) || a.id - b.id);
  return l.length ? [l[0].x, l[0].y] : [c[0], c[1]];
}
const bad = (why) => ({ ok: false, why });
const fitsAll = (s, z, parts) => parts.every((p) => ghost(s, p.def, p.x, p.y, p.rot | 0, z).ok);
const turned = (flip, x0, y0, parts) => parts.map((p) => ({ def: p.def, x: x0 + (flip ? p.dy : p.dx), y: y0 + (flip ? p.dx : p.dy), rot: 0 }));

/** Power station: a dynamo on a shaft that has power to spare, else with a boiler of its own; an accumulator beside it. */
function planStation(s, z, tile) {
  const at = tile ? [tile.x, tile.y] : holdCentre(s), far = tile ? 6 : 60;
  let best = null, bd = far;
  for (const b of s.bld) {
    if (!b || b.st !== 'done' || (b.z | 0) !== z || !isCarrier(b)) continue;
    const n = safe(() => netOf(s, b));
    if (!n || n.make - n.use < 10) continue;
    for (const [d, x, y] of [[1, b.x + 1, b.y], [1, b.x + 1, b.y - 1], [3, b.x - 2, b.y], [3, b.x - 2, b.y - 1], [2, b.x, b.y + 1], [2, b.x - 1, b.y + 1], [0, b.x, b.y - 2], [0, b.x - 1, b.y - 2]]) {
      if (!accepts(b, d)) continue;
      const q = Math.max(Math.abs(x - at[0]), Math.abs(y - at[1]));
      if (q >= bd || ![[0, 0], [1, 0], [0, 1], [1, 1]].every(([i, j]) => bare(s, x + i, y + j, z)) || !ghost(s, 'dynamo', x, y, 0, z).ok) continue;
      const a = besideRect(s, z, x, y, 2, 2, 'accumulator', b);
      if (a) { bd = q; best = { ok: true, parts: [{ def: 'dynamo', x, y, rot: 0 }, { def: 'accumulator', ...a, rot: 0 }], main: 0, note: t('modern.su.spare', { n: n.make - n.use }) }; }
    }
  }
  if (best) return best;
  const eng = 'boiler', w0 = lockedWhy(s, structDef(eng) || {});
  if (!structDef(eng) || w0) return bad(t('modern.su.noShaft'));
  const tpl = [{ def: eng, dx: 0, dy: 0 }, { def: 'gearbox', dx: 2, dy: 0 }, { def: 'dynamo', dx: 3, dy: 0 }, { def: 'accumulator', dx: 5, dy: 0 }];
  const test = (flip) => (x0, y0) => {
    const w = flip ? 2 : 6, hh = flip ? 6 : 2;
    for (let y = y0; y < y0 + hh; y++) for (let x = x0; x < x0 + w; x++) if (!bare(s, x, y, z)) return null;
    if (!keepsWay(s, x0, y0, x0 + w - 1, y0 + hh - 1, z)) return null;
    const parts = turned(flip, x0, y0, tpl);
    return fitsAll(s, z, parts) ? { ok: true, parts, main: 2, note: t('modern.su.boiler') } : null;
  };
  const R = tile ? 3 : 36, a = nearestRect(at[0], at[1], 6, 2, test(false), R), b = nearestRect(at[0], at[1], 2, 6, test(true), R);
  const d = (p) => (p ? Math.max(Math.abs(p.parts[2].x - at[0]), Math.abs(p.parts[2].y - at[1])) : Infinity);
  return (d(a) <= d(b) ? a : b) || bad(t('modern.su.noRoom'));
}
/** A bare tile that touches the rectangle and cuts no way, for a one-tile part. */
function besideRect(s, z, x0, y0, w, hh, id, not = null) {
  const out = [];
  for (let y = y0 - 1; y <= y0 + hh; y++) for (let x = x0 - 1; x <= x0 + w; x++) if ((x < x0 || x >= x0 + w) !== (y < y0 || y >= y0 + hh)) out.push([x, y]);
  const p = out.find(([x, y]) => bare(s, x, y, z) && !(not && Math.abs(x - not.x) + Math.abs(y - not.y) <= 1) && ghost(s, id, x, y, 0, z).ok);
  return p ? { x: p[0], y: p[1] } : null;
}
/** A room w x h with its border on bare ground, rock or walls: { rect, door, sides } or null. */
function roomAt(s, z, x0, y0, w, hh) {
  const x1 = x0 + w - 1, y1 = y0 + hh - 1;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const edge = x === x0 || x === x1 || y === y0 || y === y1; if (!(bare(s, x, y, z) || (edge && solid(s, x, y, z)))) return null; }
  return keepsWay(s, x0, y0, x1, y1, z) ? { x0, y0, x1, y1, z } : null;
}
const SIDES = Object.freeze([['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]]);
const midOf = (q, k) => (k === 'N' ? [(q.x0 + q.x1) >> 1, q.y0] : k === 'S' ? [(q.x0 + q.x1) >> 1, q.y1] : k === 'E' ? [q.x1, (q.y0 + q.y1) >> 1] : [q.x0, (q.y0 + q.y1) >> 1]);
/** The sides a door or a wall machine could stand in: bare itself, bare outside. */
const openSides = (s, z, q) => SIDES.map(([k, dx, dy]) => ({ k, dx, dy, at: midOf(q, k) })).filter((o) => bare(s, ...o.at, z) && bare(s, o.at[0] + o.dx, o.at[1] + o.dy, z));
/** The same test, but not inside a room that stands already (tried first: a room in a room is seldom what one wants). */
const outOfRooms = (s, z, test) => (x0, y0) => (s.rt.room && s.rt.room[vox(x0 + 2, y0 + 2, z)] > 0 ? null : test(x0, y0));
/** Cold store: a small food store with a chiller in its wall, the cold side in, the warm side out. */
function planCold(s, z, tile) {
  const at = tile ? [tile.x, tile.y] : startAt(s, z), c = holdCentre(s);
  const test = (w, hh) => (x0, y0) => {
    const q = roomAt(s, z, x0, y0, w, hh), sides = q ? openSides(s, z, q) : [];
    if (sides.length < 2) return null;
    const near = (o) => Math.hypot(o.at[0] + o.dx - c[0], o.at[1] + o.dy - c[1]);
    const door = sides.slice().sort((a, b) => near(a) - near(b))[0], opp = sides.find((o) => o.dx === -door.dx && o.dy === -door.dy) || sides.find((o) => o !== door);
    const parts = [{ def: 'chiller', x: opp.at[0], y: opp.at[1], rot: facing(opp) }];
    if (!fitsAll(s, z, parts)) return null;
    const st = { kind: 'foodstore', rect: q, furnish: true, door: { x: door.at[0], y: door.at[1] } }, sp = safe(() => stampPlan(s, st));
    return sp && sp.ok && !sp.walls.some((v) => v.st === 'blocked' && !(v.x === opp.at[0] && v.y === opp.at[1])) ? { ok: true, parts, stamp: st, sp, main: 0, note: null } : null;
  };
  const R = tile ? 2 : 36, both = (g) => nearestRect(at[0], at[1], 6, 5, g(test(6, 5)), R) || nearestRect(at[0], at[1], 5, 6, g(test(5, 6)), R);
  return (!tile && both((q) => outOfRooms(s, z, q))) || both((q) => q) || bad(t('modern.su.noRoom'));
}
/** The turn of a wall machine whose cold side looks into the room (climate.js sidesOf: rot 0 cools north of it, a quarter a step). */
const facing = (o) => (o.k === 'N' ? 2 : o.k === 'E' ? 3 : o.k === 'S' ? 0 : 1);
/** Grow room: planters along both walls, a grow lamp over the aisle, a heater at its end. */
function planGrow(s, z, tile) {
  const at = tile ? [tile.x, tile.y] : startAt(s, z), c = holdCentre(s);
  const test = (flip) => (x0, y0) => {
    const w = flip ? 5 : 6, hh = flip ? 6 : 5, q = roomAt(s, z, x0, y0, w, hh);
    if (!q) return null;
    const ends = openSides(s, z, q).filter((o) => (flip ? o.dy !== 0 : o.dx !== 0));
    if (!ends.length) return null;
    const near = (o) => Math.hypot(o.at[0] - c[0], o.at[1] - c[1]), door = ends.sort((a, b) => near(a) - near(b))[0], parts = [];
    for (let k = 1; k <= 4; k++) for (const j of [1, 3]) parts.push({ def: 'planter', x: x0 + (flip ? j : k), y: y0 + (flip ? k : j), rot: 0 });
    const aisle = (k) => (flip ? { x: x0 + 2, y: door.dy < 0 ? y0 + k : q.y1 - k } : { x: door.dx < 0 ? x0 + k : q.x1 - k, y: y0 + 2 });   // k steps in from the door
    parts.push({ def: 'heater', ...aisle(4), rot: 0 }, { def: 'growlamp', ...aisle(2), rot: 0 });
    if (!fitsAll(s, z, parts)) return null;
    const st = { kind: 'plain', rect: q, furnish: false, door: { x: door.at[0], y: door.at[1] } }, sp = safe(() => stampPlan(s, st));
    return sp && sp.ok && !sp.walls.some((v) => v.st === 'blocked') ? { ok: true, parts, stamp: st, sp, main: parts.length - 1, note: null } : null;
  };
  const R = tile ? 2 : 36;
  const both = (g) => nearestRect(at[0], at[1], 6, 5, g(test(false)), R) || nearestRect(at[0], at[1], 5, 6, g(test(true)), R);
  return (!tile && both((q) => outOfRooms(s, z, q))) || both((q) => q) || bad(t('modern.su.noRoom'));
}
/** What a trap may be planned in unasked: a hall or corridor first, else a room people only work or meet in. Never a store, a kitchen or a room
 *  people sleep, eat from or lie ill in (a tap may still put one there). */
const TRAP_ROOMS = Object.freeze({ hall: 0, workshop: 1, tavern: 1, dining: 1, temple: 1, tomb: 1 });
/** Does room `id` lead on: a second door to another room, or stairs or a ramp? */
function leadsOn(s, id, not, z) {
  const R0 = s.rt.room, r = roomById(s, id);
  if (!r) return false;
  for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) { const i = vox(x, y, z), q = s.L.terrain[i]; if (R0[i] === id && (TER_UP[q] || TER_DOWN[q])) return true; }
  return s.bld.some((b) => {
    if (!b || b === not || b.st !== 'done' || (b.z | 0) !== z || !hasFlag(structDef(b.def), 'door')) return false;
    const to = SIDES.map(([, dx, dy]) => (inMap(b.x + dx, b.y + dy) ? R0[vox(b.x + dx, b.y + dy, z)] | 0 : 0));
    return to.includes(id) && to.some((k) => k > 0 && k !== id);
  });
}
/** Where the sprayer stands: in the room behind the door, by a wall when it can, never where people come in. */
function trapSpot(s, door, room, z) {
  let best = null, bs = Infinity;
  for (let y = door.y - 6; y <= door.y + 6; y++) for (let x = door.x - 6; x <= door.x + 6; x++) {
    const d = Math.abs(x - door.x) + Math.abs(y - door.y);
    if (d < 2 || !bare(s, x, y, z) || (s.rt.room[vox(x, y, z)] | 0) !== room || !keepsWay(s, x, y, x, y, z)) continue;
    const walls = SIDES.filter(([, dx, dy]) => solid(s, x + dx, y + dy, z)).length, sc = d - 2 * Math.min(2, walls);
    if (sc < bs && ghost(s, 'sprayer', x, y, 0, z).ok) { bs = sc; best = { x, y, z }; }
  }
  return best;
}
/** Gas trap: a sprayer in the room foes come in by, a desk near by to set it off. */
function planTrap(s, z, tile) {
  const R0 = s.rt.room, roomIs = (x, y) => (inMap(x, y) && R0 ? R0[vox(x, y, z)] | 0 : 0), c = holdCentre(s);
  let spot = null;
  if (tile) { if (!roomIs(tile.x, tile.y)) return bad(t('modern.su.trapRoom')); const g = ghost(s, 'sprayer', tile.x, tile.y, 0, z); if (!g.ok) return bad(g.why); spot = { x: tile.x, y: tile.y }; } else {
    const doors = s.bld.filter((b) => b && b.st === 'done' && (b.z | 0) === z && hasFlag(structDef(b.def), 'door')).map((b) => { const sd = SIDES.map(([, dx, dy]) => [b.x + dx, b.y + dy]), in1 = sd.find(([x, y]) => roomIs(x, y) > 0 && bare(s, x, y, z)), out = sd.some(([x, y]) => roomIs(x, y) === 0 && bare(s, x, y, z)); return in1 && out ? { b, room: roomIs(...in1), d: Math.hypot(b.x - c[0], b.y - c[1]) } : null; }).filter(Boolean)
      .map((e) => { const kind = TRAP_ROOMS[(roomInfo(s, e.room) || {}).role]; return kind === undefined ? null : { ...e, kind: kind * 2 + (leadsOn(s, e.room, e.b, z) ? 0 : 1) }; }).filter(Boolean)
      .sort((a, b) => a.kind - b.kind || a.d - b.d || a.b.id - b.b.id);
    for (const e of doors.slice(0, 8)) if ((spot = trapSpot(s, e.b, e.room, z))) break;
    if (!spot) return bad(t('modern.su.noTrap'));
  }
  const old = s.bld.filter((b) => b && b.def === 'controldesk' && Math.max(Math.abs(b.x - spot.x), Math.abs(b.y - spot.y)) <= 28).sort((a, b) => Math.hypot(a.x - spot.x, a.y - spot.y) - Math.hypot(b.x - spot.x, b.y - spot.y))[0] || null;
  const parts = [{ def: 'sprayer', x: spot.x, y: spot.y, rot: 0 }];
  let desk = null;
  if (!old) {
    const from = s.bld.find((b) => b && b.st === 'done' && ELECTRIC[b.def] && (b.z | 0) === z && Math.max(Math.abs(b.x - spot.x), Math.abs(b.y - spot.y)) <= 24) || { x: spot.x, y: spot.y, z, def: 'sprayer', rot: 0 };
    desk = nearSpot(s, from, 'controldesk', 8);
    if (!desk || (desk.x === spot.x && desk.y === spot.y)) return bad(t('modern.su.noDesk'));
    parts.push({ def: 'controldesk', x: desk.x, y: desk.y, rot: 0 });
  }
  return { ok: true, parts, main: 0, desk: old ? old.id : null, preset: 'gascorridor', note: null };
}
/** What a plan costs: its parts and its room. */
function planNeed(p) {
  const need = sumNeeds(p.parts.map((q) => [q.def, null]));
  for (const [k, n] of Object.entries((p.sp && p.sp.need) || {})) need[k] = (need[k] || 0) + n;
  return need;
}
/** What of `need` is not in the stores, three names at most: 'Still to make: brass, glass.' or null. */
function lacking(s, need) {
  const have = (key) => { const [k, m] = key.split(':'); return def('item', k) ? s.items.reduce((n, it) => (it && !it.f && it.k === k && (!m || it.m === m) ? n + it.n : n), 0) : Infinity; };
  const l = Object.keys(need).filter((k) => need[k] > have(k)).sort().map((k) => low(needName(k)));
  return l.length ? t('modern.su.short', { list: list(l, 3) }) : null;
}
/** A setup: its plan stands at the best place at once; a tap moves it; Place puts it all down. */
export function startModernSetup(ctx, id) {
  const su = MODERN_SETUPS.find((x) => x.id === id), s = ctx.s;
  if (!su) return null;
  const why = modernSetupLocked(s, su);
  if (why) { ctx.toast(why, 'bad'); return null; }
  const tl = ctx.startTool({ kind: 'pick', id: 'haul' });
  if (!tl) return null;
  const deep = !!ctx.deep, zv = () => (deep && ctx.z ? ctx.z() : 0), refresh = () => { ctx.refreshBar(); ctx.hint(); ctx.redraw(); };
  // the whole plan in the middle of what the hint at the top leaves free
  const show = (p) => {
    const l = p.parts.map((q) => { const [w, hh] = sizeOf(structDef(q.def), q.rot | 0); return [q.x, q.y, q.x + w, q.y + hh]; });
    if (p.stamp) { const r = p.stamp.rect; l.push([r.x0, r.y0, r.x1 + 1, r.y1 + 1]); }
    const lo = (k) => Math.min(...l.map((b) => b[k])), hi = (k) => Math.max(...l.map((b) => b[k]));
    ctx.centerOn(((lo(0) + hi(2)) / 2) * T, ((lo(1) + hi(3)) / 2) * T - 40 / ((ctx.cam && ctx.cam.zoom) || 1));
  };
  const look = (tile) => {
    const p = safe(() => su.plan(s, zv(), tile)) || bad(t('modern.su.noRoom'));
    if (p.ok) { tl.pending = { ...p, z: zv(), need: planNeed(p) }; if (!tile) show(p); } else { if (tile) ctx.toast(cap(p.why) + (/[.!?]$/.test(p.why) ? '' : '.'), 'bad'); else tl.why = p.why; }
    refresh();
  };
  Object.assign(tl, {
    kind: 'modernsetup', setup: su.id, name: t('modern.su.' + su.id), stroke: null, pending: null, why: null,
    doneLabel: () => (tl.pending ? t('modern.su.place') : null),
    chips: () => (tl.pending ? [{ id: 'modern-see', icon: 'search', label: t('modern.su.see'), on: false, act: () => show(tl.pending) }] : []),
    canUndo: () => false, doUndo: () => {},
    tap: (tile) => look(tile),
    strokeStart: () => { tl.stroke = { pan: true }; }, strokeMove: () => {}, strokeEnd: () => { tl.stroke = null; }, label: () => '',
    hintText: () => (tl.pending ? t('modern.su.ready', { note: lacking(s, tl.pending.need) || tl.pending.note || t('modern.su.all') }) : tl.why ? t('modern.su.tap', { why: cap(tl.why) + (/[.!?]$/.test(tl.why) ? '' : '.') }) : t('modern.su.hint')),
    done: () => { const p = tl.pending; tl.pending = null; if (p) putAll(ctx, su, p); },
    draw: (g, view) => { if (tl.pending && tl.pending.z === (deep ? zv() : 0)) drawSetup(g, view, s, tl.pending); },
  });
  look(null);
  return tl;
}
/** Every command of a plan, one after the other (each waits for the last: the worker answers with its patch). */
function putAll(ctx, su, p) {
  const s = ctx.s, ids = [], z = ctx.deep ? { z: p.z } : {};
  const after = () => {
    if (p.preset) { const desk = p.desk !== null && p.desk !== undefined ? p.desk : ids[p.parts.findIndex((q) => q.def === 'controldesk')]; if (desk !== undefined) addWhenBuilt(ctx, desk, p.preset, ids.filter((x) => x !== undefined)); }
    ctx.toast(t('modern.su.done.' + su.id));
    const b = s.bld[ids[p.main]];
    if (b) setTimeout(() => ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y }), 0);
  };
  const next = (k) => {
    if (k < p.parts.length) { const q = p.parts[k]; ctx.send({ t: 'place', def: q.def, x: q.x, y: q.y, rot: q.rot | 0, ...z }, null, true, (r) => { if (r && r.ok) ids[k] = r.id; next(k + 1); }); return; }
    if (p.stamp) ctx.send(stampCommand(p.stamp, p.sp), null, true, after); else after();
  };
  next(0);
}
/** The plan on the map: its room in outline, each part in gold with its picture's place marked, the door as a gap. */
function drawSetup(g, view, s, p) {
  const k = 1 / view.z;
  g.save();
  if (p.stamp) {
    const q = p.stamp.rect, d = p.stamp.door;
    g.fillStyle = 'rgba(120, 230, 120, 0.16)'; g.fillRect(q.x0 * T, q.y0 * T, (q.x1 - q.x0 + 1) * T, (q.y1 - q.y0 + 1) * T);
    for (const w of p.sp.walls) { g.fillStyle = w.st === 'reuse' ? 'rgba(180, 180, 190, 0.35)' : 'rgba(170, 255, 170, 0.45)'; g.fillRect(w.x * T + 2, w.y * T + 2, T - 4, T - 4); }
    g.fillStyle = 'rgba(14, 11, 20, 0.45)'; g.fillRect(d.x * T, d.y * T, T, T); g.strokeStyle = 'rgb(240, 200, 106)'; g.lineWidth = 2.5 * k; g.setLineDash([5 * k, 4 * k]); g.strokeRect(d.x * T + 1, d.y * T + 1, T - 2, T - 2); g.setLineDash([]);
  }
  for (const q of p.parts) {
    const [w, hh] = sizeOf(structDef(q.def), q.rot | 0), x = q.x * T, y = q.y * T;
    g.fillStyle = 'rgba(240, 200, 106, 0.42)'; g.fillRect(x, y, w * T, hh * T);
    g.strokeStyle = 'rgba(10, 8, 16, 0.9)'; g.lineWidth = 5 * k; g.strokeRect(x + 1, y + 1, w * T - 2, hh * T - 2);
    g.strokeStyle = 'rgb(255, 214, 107)'; g.lineWidth = 2.5 * k; g.strokeRect(x + 1, y + 1, w * T - 2, hh * T - 2);
  }
  // names over the parts the player has not met before, where there is room for them
  if (view.z >= 0.7) {
    const fs = 14 * k; g.font = `700 ${fs}px system-ui, -apple-system, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const used = [];
    for (const q of [...(p.stamp ? [{ def: 'door', ...p.stamp.door }] : []), ...p.parts.filter((x) => x.def !== 'planter' && x.def !== 'gearbox')]) {
      const d = structDef(q.def), [w, hh] = sizeOf(d, q.rot | 0), tw = g.measureText(d.name).width + 10 * k, cx = (q.x + w / 2) * T;
      let cy = q.y * T - 11 * k;
      while (used.some((u) => Math.abs(u[0] - cx) < (u[2] + tw) / 2 && Math.abs(u[1] - cy) < 20 * k)) cy -= 21 * k;
      used.push([cx, cy, tw]);
      if (cy < q.y * T - 14 * k) { g.strokeStyle = 'rgb(255, 214, 107)'; g.lineWidth = 1.5 * k; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, (q.y + (hh > 1 ? 0.2 : 0.4)) * T); g.stroke(); }
      g.fillStyle = 'rgba(14, 11, 20, 0.92)'; g.fillRect(cx - tw / 2, cy - 10 * k, tw, 20 * k); g.fillStyle = '#ffe6a8'; g.fillText(d.name, cx, cy);
    }
  }
  g.restore();
}

// ---- the group 'Modern' of the Build menu ------------------------------------------------------------------------------------------------------------------------------
/** The group: four setups, then the nine, each with a sentence of what it is for. make(label, o): the menu's own buildCard; info(d): its card held down. */
export function modernPage(ctx, make, info = null) {
  const s = ctx.s, out = [h('h3.ec-sub.ec-span', { text: t('modern.su.head') })];
  for (const su of MODERN_SETUPS) {
    const locked = modernSetupLocked(s, su), d = structDef(su.art);
    const c = make(t('modern.su.' + su.id), { thumb: d ? machineThumb(d, 34) : null, ic: 'gear', cost: t('modern.su.sub.' + su.id), locked, act: 'setup-' + su.id, text: t('modern.su.text.' + su.id), toast: ctx.toast, onPick: () => startModernSetup(ctx, su.id) });
    c.classList.add('ec-mech-card'); shortWhy(c, locked);
    out.push(c);
  }
  out.push(h('h3.ec-sub.ec-span', { text: t('modern.parts') }));
  for (const id of MODERN_DEFS) {
    const d = structDef(id);
    if (!d) continue;
    const locked = lockedWhy(s, d), c = make(d.name, { thumb: machineThumb(d, 36), ic: 'gear', cost: costWords(d.cost), locked, act: 'build-' + id, text: d.text, toast: ctx.toast, info: info ? () => info(d) : null, onPick: () => ctx.startTool({ kind: 'place', def: id }) });
    c.classList.add('ec-mod-card', 'ec-span');
    const box = c.querySelector && c.querySelector('.ec-bc-t');
    if (box) box.append(h('span.ec-mod-for', { text: t('modern.for.' + id) }));
    out.push(c);
  }
  return out;
}

// ---- three lines when the first dynamo runs ----------------------------------------------------------------------------------------------------------------------------------
const INTRO = 'ec2.modern.intro';
const introSeen = () => { try { return !!localStorage.getItem(INTRO); } catch (_) { return true; } };
const introDone = () => { try { localStorage.setItem(INTRO, '1'); } catch (_) { /* private mode */ } };
/** The dynamo to speak of: the first that makes current, while nobody has read the intro on this device. */
export const introDue = (s) => (!introSeen() ? s.bld.find((b) => b && b.def === 'dynamo' && b.st === 'done' && dynamoMake(s, b) > 0) || null : null);
/** The first current: a short sheet, once. True when it opened. */
export function modernIntro(ctx) {
  const u = ctx.ui || {};
  if (u.tool || u.sheet || u.panel) return false;
  const b = introDue(ctx.s);
  if (!b) return false;
  introDone();
  ctx.openSheet(t('modern.intro.title'), (el) => {
    el.append(h('div.ec-alch-intro.ec-mod-intro', { role: 'note' }, h('p', { text: t('modern.intro.1') }), h('p', { text: t('modern.intro.2') }), h('p', { text: t('modern.intro.3') })));
    const go = h('button.ec-act.primary', { type: 'button', 'data-act': 'modern-intro-wire', text: t('modern.intro.go') });
    onTap(go, () => { ctx.closeSheet(); if (ctx.overlays) ctx.overlays.set('current'); goTo(ctx, b); startWire(ctx, { from: b.id }); });
    el.append(go);
  }, { detent: 'medium', guide: 'rule.current' });
  return true;
}

// ---- the Guide's pictures ------------------------------------------------------------------------------------------------------------------------------------------------------
const FIGS = Object.freeze({
  'rule.current': [['steamengine', 'dynamo', 'drive', 'shaft'], ['dynamo', 'heater', 'wire', 'wire'], ['dynamo', 'accumulator', 'wire', 'store']],
  'rule.climate': [['chiller', 'shelf', 'cold', 'cold'], ['heater', 'bed', 'warm', 'warm'], ['growlamp', 'planter', 'light', 'grow'], ['compressor', 'grille', 'air', 'air']],
  'rule.desk': [['heatgauge', 'controldesk', 'wire', 'ask'], ['controldesk', 'chiller', 'wire', 'act']],
  'rule.chemistry': [['alchemist', 'tank', 'can', 'can'], ['controldesk', 'sprayer', 'wire', 'spray']],
});
export function modernGuideArt(id) {
  if (!FIGS[id]) return null;
  const pic = (q) => { const d = structDef(q); return d ? h('span.ec-mech-gp', null, machineThumb(d, 52) || h('span', { html: icon('gear') }), h('span', { text: d.name })) : null; };
  const box = h('div.ec-mech-figs');
  for (const [a, b, how, words] of FIGS[id]) { const x = pic(a), y = pic(b); if (x && y) box.append(h('figure.ec-mech-fig', null, h('div', null, x, h('i.ec-mod-run.' + how, { 'aria-hidden': 'true' }), y), h('figcaption', { text: t('modern.g.' + words) }))); }
  return box.children.length ? box : null;
}
