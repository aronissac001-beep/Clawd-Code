// Machines on the screen (v0.10.1 MUI; docs/SYSTEMS-V10.md stage 2): see what works what, change it with two taps. UI only:
// it reads mechGraph, sensorState and mechWhy (js/game/world/mechanisms.js) and sends commands.
//   machineKind(b)              'lever' | 'sensor' | 'plate' | 'source' | 'target' | 'power' | null
//   sentence(s, b)              the machine as one sentence, in pieces: { before, dir, value, act, targets, now, text }
//   mechPeek(ctx, b, acts)      the peek card's body and actions for a machine: { sub, body, acts } or null (peek.js hook)
//   whyOf(s, b)                 { text, fix: { id, label, run } | null } from mechWhy: why it does nothing, and the one fix
//   powerView(s, b)             { make, use, pct, slowed: [b], joined } of its shaft
//   mountMech(ctx)              the wires overlay (draw hook, level marks). { tap(wpt), destroy() }
//   wiresOffered(s), wiresSummary(s, z), wiresLegend(), wiresDetails(ctx)      the overlay picker's Wires row
//   SETUPS, startSetup(ctx, id), setupCards(ctx)      the ready-made setups: a short guided placement each
//   mechGuideArt()              the Guide article's pictures, from the game's own art
// t-keys: mech2.*
import { h, onTap, icon } from './kit.js';
import { t, has, list } from './strings.js';
import { TILE, W, H } from '../game/core/grid.js';
import { BUS } from '../game/core/bus.js';
import { structDef, hasFlag } from '../game/core/content.js';
import { isLever, isPlate, linksOf, mechState, mechGraph, mechWhy, sensorState, sensorActs, bellRinging, linkInfo } from '../game/world/mechanisms.js';
import { POWER, footprint, netOf, useNow, sourceMake } from '../game/world/power.js';
import { sitePlaceWhy } from '../game/work/addons.js';
import { SENSOR, LINK } from '../data/structures/utility.js';
import { layoutWires, drawWires, markAt, WIRE } from '../engine/render/wires.js';
import { isLinkSource, isLinkTarget, startLinking, startControl, leverHere, targetAt, partName, nearSpot, mechLine } from './linkui.js';
import { ghost, anchorFor, nextRot } from '../game/tools/place.js';
import { levelText } from '../game/tools/levels.js';
import { lockedWhy } from './architect.js';
import { defThumb } from './thumbs.js';
import { openPeople } from './peopleui.js';
import { isFlowDef, flowFam, flowPeek, flowFix, mountFlow, keepOut, clearOf, drawLeads, shortWhy } from './flowui.js';   // v0.10.2 FUI: pipes, steam and air
import { isModernDef, modernPeek, modernRows, modernFix, mountModern, whyNow } from './modernui.js';   // v0.11.0 MUI: current, heat, canisters and desks

const T = TILE;
const safe = (fn, d = null) => { try { return fn(); } catch (_) { return d; } };
const linked = (b) => !!b && b.link !== null && b.link !== undefined;
const cap = (x) => (x ? x.charAt(0).toUpperCase() + x.slice(1) : x);

// ---- what a building is ---------------------------------------------------------------------------------------------
/** The sensor's data row (utility.js SENSOR, by id), or null. */
export const sensorRow = (b) => { const id = typeof b === 'string' ? b : b && b.def; return (id && SENSOR[id]) || null; };
/** The sensor def that senses `what`, or null. */
export const sensorFor = (what) => Object.keys(SENSOR).sort().find((k) => SENSOR[k].senses === what) || null;
/** A part's drive row (utility.js POWER), or null. */
const rowOf = (b) => (b && POWER[b.def]) || null;
export function machineKind(b) {
  if (!b) return null;
  if (sensorRow(b)) return 'sensor';
  if (isLever(b)) return 'lever';
  if (isPlate(b)) return 'plate';
  if (isLinkSource(b)) return 'source';
  if (isLinkTarget(b)) return 'target';
  return rowOf(b) ? 'power' : null;
}
/** A def of the Machines group (the Build menu, and the wires that show while one is placed). */
export function isMachineDef(d) {
  if (!d) return false;
  if (isFlowDef(d) || isModernDef(d)) return true;   // v0.10.2 FUI, v0.11.0 MUI
  if (sensorRow(d.id) || LINK[d.id] || (POWER[d.id] && !(d.workbench && !d.workbench.workplace))) return true;
  return ['lever', 'plate', 'liftbridge', 'floodgate', 'pump', 'fan'].some((f) => hasFlag(d, f)) || (d.cat === 'utility' && hasFlag(d, 'door'));   // the last: the timber gate
}
/** Targets a source works, finished or planned, in id order. */
const targetsOf = (s, b) => linksOf(s, b.id);

// ---- the sentence -----------------------------------------------------------------------------------------------------
// taps come faster than the worker's patches: what was just asked for stands until the hold answers (1.5 s at most)
let pend = null;
const clock = () => (typeof performance !== 'undefined' ? performance.now() : 0);
function sensorView(s, b) {
  const st = safe(() => sensorState(s, b));
  if (!st) return null;
  if (pend && pend.id === b.id && clock() < pend.until) return { ...st, ...pend.set };
  return st;
}
const valueText = (senses, n) => t('mech2.v.' + senses, { n });
/** What acts a sensor may be given, by the parts it works. */
export const actsFor = (s, b) => sensorActs(s, b);
/** What a sensor tells its targets to do: a valve opens or closes, the rest run or stop. */
const actWord = (ts, a) => { const k = ts.length && ts.every((x) => flowFam(x.def) === 'valve') ? { run: 'open', stop: 'close' }[a] || a : a; return t('mech2.act.' + (has('mech2.act.' + k) ? k : 'close')); };   // v0.10.2 FUI
/** The kind of thing a target is, for its words: a door, a bridge, a sluice, a machine or a bell. */
function famOf(b) {
  const d = structDef(b.def);
  return flowFam(b.def) || (hasFlag(d, 'liftbridge') ? 'bridge' : hasFlag(d, 'floodgate') ? 'sluice' : hasFlag(d, 'pump') || hasFlag(d, 'fan') || hasFlag(d, 'light') ? 'machine' : b.def === 'alarmbell' ? 'bell' : 'door');
}
/** The words of what a lever, gate or machine does now. */
export function stateWord(s, b) {
  const m = b.def === 'alarmbell' ? (safe(() => bellRinging(s, b)) ? 2 : 0) : mechState(s, b.id);
  return t(`mech2.st.${famOf(b)}.${m === 1 ? 'open' : m === 2 ? 'lock' : 'closed'}`);
}
/** A lever's positions, in the words of what it works: [[mode, word]]. */
export function leverModes(s, b) {
  const fams = new Set(targetsOf(s, b).map((x) => { const d = structDef(x.def); return flowFam(x.def) || (hasFlag(d, 'liftbridge') ? 'bridge' : hasFlag(d, 'floodgate') ? 'sluice' : hasFlag(d, 'pump') || hasFlag(d, 'fan') || hasFlag(d, 'light') ? 'machine' : 'door'); }));
  const f = fams.size === 1 ? [...fams][0] : 'door';
  const w = (m) => t(`mech2.st.${f}.${m === 1 ? 'open' : m === 2 ? 'lock' : 'closed'}`);
  return f === 'bridge' || f === 'machine' || f === 'valve' ? [[0, w(0)], [2, w(2)]] : f === 'sluice' ? [[0, w(0)], [1, w(1)]] : [[0, w(0)], [1, w(1)], [2, w(2)]];
}
export function sentence(s, b) {
  const kind = machineKind(b), ts = kind && kind !== 'target' && kind !== 'power' ? targetsOf(s, b) : [];
  const names = ts.map((x) => partName(s, x)), who = names.length ? list(names, 4) : t('mech2.s.nothing');
  if (kind === 'sensor') {
    const row = sensorRow(b), v = sensorView(s, b) || { on: false, value: null, at: row.def, dir: row.dir, act: actsFor(s, b)[0] };
    const o = { kind, row, senses: row.senses, dirId: v.dir, at: v.at, actId: v.act, on: !!v.on, targets: ts,
      before: t('mech2.s.when.' + row.senses), dir: t(`mech2.s.${row.senses}.${v.dir}`), value: valueText(row.senses, v.at), act: actWord(ts, v.act) };
    o.now = v.value === null || v.value === undefined ? t(v.on ? 'mech2.now.onBare' : 'mech2.now.offBare') : t(v.on ? 'mech2.now.on' : 'mech2.now.off', { v: t('mech2.r.' + row.senses, { n: v.value }) });
    o.text = t('mech2.s.full', { cond: [o.before, o.dir, o.value].join(' '), act: o.act, who, now: o.now });
    return o;
  }
  if (kind === 'lever') {
    const m = mechState(s, b.id), modes = leverModes(s, b), cur = modes.find((x) => x[0] === m) || (m === 1 ? modes[0] : modes[0]);
    return { kind, targets: ts, modes, mode: cur[0], now: '', text: t('mech2.s.lever', { st: cur[1], who }) };
  }
  if (kind === 'plate') {
    const rest = (mechState(s, b.id) | 0) > s.tick;
    return { kind, targets: ts, now: t(rest ? 'mech2.now.rest' : 'mech2.now.ready'), text: t('mech2.s.plate', { who }) };
  }
  if (kind === 'source') return { kind, targets: ts, now: safe(() => mechLine(s, b), '') || '', text: t('mech2.s.source', { who }) };
  if (kind === 'target') {
    const src = linked(b) ? s.bld[b.link] : null;
    return { kind, targets: [], src, now: t('mech2.now.is', { st: stateWord(s, b) }), text: src ? t('mech2.s.target', { src: partName(s, src) }) : t('mech2.s.free') };
  }
  return null;
}

// ---- why it does nothing ------------------------------------------------------------------------------------------------
/** Fixes by id: each is one button. Ids the sim may name; an unknown one shows the line without a button. */
function fixOf(ctx, b, id, args = {}) {
  const s = ctx.s, r = (label, run) => ({ id, label: t(label), run });
  const src = linked(b) ? s.bld[b.link] : null;
  switch (id) {
    case 'link': return isLinkTarget(b) && !isLinkSource(b) ? r('mech2.fix.control', () => startControl(ctx, b.id)) : r('mech2.fix.link', () => startLinking(ctx, b.id));
    case 'control': case 'source': return src && id === 'source' ? r('mech2.fix.source', () => goTo(ctx, src)) : r('mech2.fix.control', () => startControl(ctx, b.id));
    case 'lever': return r('mech2.ctl.newLever', () => leverHere(ctx, b));
    case 'power': case 'wheel': return r('mech2.fix.wheel', () => placeWheel(ctx, b));
    case 'axle': case 'shaft': return r('mech2.fix.axle', () => place(ctx, 'axle'));
    case 'on': return !src && b.def === 'valve' ? flowFix(ctx, b, 'open') : r(b.def === 'valve' ? 'flow3.fix.open' : 'mech2.fix.on', () => turnOn(ctx, src || b));   // v0.10.2 FUI: a valve shut by hand
    case 'water': return r('mech2.fix.water', () => { if (ctx.overlays) ctx.overlays.set('water'); ctx.toast(t('mech2.fix.waterTip')); });
    case 'work': return r('mech2.fix.work', () => openPeople(ctx, { view: 'Grid' }));   // v0.10.2: nobody hauls
    case 'body': case 'clear': return r('mech2.fix.look', () => goTo(ctx, b));
    case 'desk': case 'wire': case 'breaker': case 'dynamo': case 'load': case 'motor': return modernFix(ctx, b, id, args);   // v0.11.0 MUI
    default: return flowFix(ctx, b, id) || modernFix(ctx, b, id, args);   // v0.10.2 FUI: pipes and boilers
  }
}
export function whyOf(ctx, b) {
  if (b.motor === 1) { const q = whyNow(ctx, b); if (q && q.key.startsWith('elec.')) return q; }   // v0.11.0: a machine on a motor waits for a wire or for current, not for a shaft
  const w = safe(() => mechWhy(ctx.s, b));
  if (!w) return null;
  let key = typeof w === 'string' ? w : w.key;
  if (key === 'mech2.why.sourceOff' && !(w.args && ctx.s.bld[w.args.src])) key = 'mech2.why.selfOff';
  if (key.endsWith('Off') && b.def === 'valve') key = key.replace('mech2.why.', 'flow3.why.');   // v0.10.2 FUI: a valve is shut, not still
  const k = has(key) ? key : has('mech2.why.' + key) ? 'mech2.why.' + key : null;
  const args = { ...(w.args || {}) };
  for (const q of Object.keys(args)) if ((q === 'id' || q === 'src') && ctx.s.bld[args[q]]) { const nm = partName(ctx.s, ctx.s.bld[args[q]]); args.name = nm.charAt(0).toLowerCase() + nm.slice(1); }
  return { key, text: k ? t(k, args) : w.text || t('mech2.why.unknown'), fix: fixOf(ctx, b, w.fix && typeof w.fix === 'object' ? w.fix.id || w.fix.k : w.fix, w.args || {}) };
}
function turnOn(ctx, src) {
  if (isLever(src)) ctx.send({ t: 'lever', bId: src.id, mode: 0 }, null, false, () => repeek(ctx));
  else goTo(ctx, src);
}
const place = (ctx, id) => { const d = structDef(id), why = d ? lockedWhy(ctx.s, d) : 'x'; if (why) ctx.toast(`${d ? d.name : ''}: ${why}`, 'bad'); else ctx.startTool({ kind: 'place', def: id }); };
/** The wheels a hold can build now, best first. */
export function wheelDefs(s) { return ['waterwheel', 'windmill', 'treadwheel', 'boiler'].filter((id) => { const d = structDef(id); return d && POWER[id] && POWER[id].make > 0 && !lockedWhy(s, d); }); }
/** The best wheel for machine b: a water wheel only where water runs within 12 tiles of it (v0.12.0: it must stand beside some). */
export function wheelFor(s, b) {
  const d = structDef('waterwheel'), z = b ? b.z | 0 : 0, ids = wheelDefs(s);
  const wet = () => { for (let y = b.y - 12; y <= b.y + 12; y++) for (let x = b.x - 12; x <= b.x + 12; x++) if (!sitePlaceWhy(s, d, x, y, 0, z)) return true; return false; };
  return (b && ids.length > 1 && ids[0] === 'waterwheel' && !wet() ? ids[1] : ids[0]) || 'waterwheel';
}
const placeWheel = (ctx, b) => place(ctx, wheelFor(ctx.s, b));
function goTo(ctx, b) {
  if (ctx.deep && ctx.setLevel) ctx.setLevel(b.z | 0);
  ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y, z: b.z | 0 });
  ctx.centerOn((b.x + 0.5) * T, (b.y + 0.5) * T);
}
function repeek(ctx) { const q = ctx.ui && ctx.ui.sel; if (q && q.kind === 'building' && ctx.s.bld[q.id] && !ctx.ui.sheet && !ctx.ui.tool) ctx.select(q, false, true); }

// ---- power -------------------------------------------------------------------------------------------------------------
export function powerView(s, b) {
  if (!b || b.st !== 'done' || !rowOf(b)) return null;
  const net = safe(() => netOf(s, b));
  if (!net) return { joined: false, make: safe(() => sourceMake(s, b), 0) | 0, use: rowOf(b).use | 0, pct: 0, slowed: [], users: [] };
  const users = net.consumers.map((id) => s.bld[id]).filter((c) => c && useNow(s, c) > 0), pct = net.use > 0 ? net.share : 100;
  return { joined: true, make: net.make | 0, use: net.use | 0, pct, slowed: pct < 100 ? users : [], users };
}

// ---- the peek card -------------------------------------------------------------------------------------------------------
/** A machine's body in the peek card, or null. acts: the card's own actions (Details stays last). */
export function mechPeek(ctx, b, acts) {
  if (!b || b.st !== 'done') return null;
  { const m5 = modernPeek(ctx, b, acts); if (m5) return m5; }   // v0.11.0 MUI: one of the nine has a card of its own
  const s = ctx.s, kind = machineKind(b), flow = flowPeek(ctx, b), modern = modernRows(ctx, b);   // v0.10.2 FUI: { body, acts } of a part pipes may join; v0.11.0 MUI: a motor, a canister
  if (!kind && !flow && !modern) return null;
  // a plain door says nothing of machines until the hold has one to work it
  if (kind === 'target' && !flow && !modern && !linked(b) && !hasFlag(structDef(b.def), 'lockable') && !s.bld.some((o) => o && o.st === 'done' && isLinkSource(o))) return null;
  const st = sentence(s, b), body = h('div.ec-mech', { 'data-mech': kind || 'flow' }), why = whyOf(ctx, b) || (modern && modern.why), pw = modern && modern.motor ? null : powerView(s, b);   // v0.11.0 MUI: a motor turns it, not a shaft
  const line = h('div.ec-mech-s', { role: 'group', 'aria-label': st ? st.text : '' });
  const word = (x) => (x ? h('span.ec-mech-w', { text: x }) : null);
  const btn = (act, label, aria, fn, cls = '') => { const x = h('button.ec-mech-c' + cls, { type: 'button', 'data-act': act, 'aria-label': aria }, typeof label === 'string' ? h('span', { text: label }) : label); onTap(x, fn); return x; };
  const swap = (label) => h('span.ec-mech-swap', null, h('span', { text: label }), h('span', { html: icon('chevDown'), 'aria-hidden': 'true' }));
  const targets = (ts) => {
    if (!ts.length) return why ? [] : [h('span.ec-mech-w.ec-mech-none', { text: t('mech2.s.nothing') })];
    const out = ts.slice(0, 2).map((x) => btn('mech-go', partName(s, x), t('mech2.a.go', { name: partName(s, x) }), () => goTo(ctx, x), '.name'));
    if (ts.length > 2) out.push(btn('mech-more', t('mech2.s.more', { n: ts.length - 2 }), t('mech2.a.more'), () => startLinking(ctx, b.id), '.name'));
    return out;
  };
  if (kind === 'sensor') {
    const set = (o) => {
      pend = { id: b.id, set: { ...(pend && pend.id === b.id && clock() < pend.until ? pend.set : {}), ...o }, until: clock() + 1500 };
      const cmd = { t: 'setSensor', bId: b.id, at: st.at, dir: st.dirId, act: st.actId, ...pend.set };
      if (!has('mech2.act.' + cmd.act)) delete cmd.act;
      const r = ctx.send(cmd, null, false, (q) => { if (!q || !q.ok) pend = null; repeek(ctx); });
      if (r && r.ok === false && !r.queued) pend = null;
      repeek(ctx);
    };
    const R = st.row, step = R.step || 1, acts2 = actsFor(s, b);
    const inc = (d) => { const v = Math.max(R.min, Math.min(R.max, st.at + d * step)); if (v !== st.at) set({ at: v }); };
    const stepper = h('span.ec-mech-step', { role: 'group', 'aria-label': t('mech2.a.at') },
      btn('mech-minus', h('span', { html: icon('minus') }), t('mech2.a.less'), () => inc(-1), st.at <= R.min ? '.dim' : ''), h('b', { text: st.value, 'aria-live': 'polite' }),
      btn('mech-plus', h('span', { html: icon('plus') }), t('mech2.a.moreAt'), () => inc(1), st.at >= R.max ? '.dim' : ''));
    line.append(...[word(st.before), btn('mech-dir', swap(st.dir), t('mech2.a.dir', { v: st.dir }), () => set({ dir: st.dirId === 'below' ? 'above' : 'below' })), stepper].filter(Boolean));
    line.append(acts2.length > 1 ? btn('mech-act', swap(cap(st.act)), t('mech2.a.act', { v: st.act }), () => set({ act: acts2[(acts2.indexOf(st.actId) + 1) % acts2.length] })) : word(cap(st.act)), ...targets(st.targets));
    body.append(line);
  } else if (kind === 'lever') {
    const seg = h('span.ec-mech-seg', { role: 'group', 'aria-label': t('mech2.a.lever') });
    for (const [m, w] of st.modes) {
      const x = btn('mech-mode-' + m, w, w, () => ctx.send({ t: 'lever', bId: b.id, mode: m }, null, false, () => repeek(ctx)), m === st.mode ? '.on' : '');
      x.setAttribute('aria-pressed', m === st.mode ? 'true' : 'false'); seg.append(x);
    }
    line.append(seg);
    const tg = targets(st.targets);
    body.append(line); if (tg.length) body.append(h('div.ec-mech-s', null, ...tg));
  } else if (kind === 'plate' || kind === 'source') {
    line.append(word(t(kind === 'plate' ? 'mech2.s.plateHead' : 'mech2.s.sourceHead')), ...targets(st.targets));
    if (st.targets.length || !why) body.append(line);
  } else if (kind === 'target') {
    line.append(...(st.src ? [word(t('mech2.s.targetHead')), btn('mech-go', partName(s, st.src), t('mech2.a.go', { name: partName(s, st.src) }), () => goTo(ctx, st.src), '.name')] : [word(t('mech2.s.free'))]));
    const li = st.src ? safe(() => linkInfo(s, b)) : null;
    if (li && li.auto) line.append(h('span.ec-mech-w.ec-mech-none', { text: t('mech2.s.auto') }));
    if ((hasFlag(structDef(b.def), 'lockable') && !flow) || b.def === 'alarmbell' || (st.src && !(flow && flow.held))) body.append(line);
  }
  if (pw && (pw.joined || (kind === 'power' && !why && !(flow && flow.piped && b.def === 'boiler')))) {   // a boiler on a pipe turns no axle of its own
    const slow = pw.slowed.length ? t('mech2.pw.slow', { p: pw.pct, who: list([...new Set(pw.slowed.map((x) => (structDef(x.def) || {}).name || x.def))], 3) }) : pw.joined && pw.users && !pw.users.length ? t('mech2.pw.noUser') : pw.joined ? t('mech2.pw.fine') : '';
    body.append(h('div.ec-mech-pw' + (pw.joined && pw.pct < 100 ? '.bad' : ''), null,
      pw.joined ? h('span.ec-mech-bar', { role: 'meter', 'aria-label': t('mech2.pw.a'), 'aria-valuenow': String(pw.pct), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('i', { style: { width: Math.min(100, pw.make ? (pw.use * 100) / Math.max(pw.make, pw.use) : 0) + '%' } }), h('u', { style: { left: Math.min(100, (pw.make * 100) / Math.max(1, pw.make, pw.use)) + '%' } })) : null,
      h('p', { text: pw.joined ? t('mech2.pw.line', { m: pw.make, u: pw.use }) + ' ' + slow : (flow && flow.note) || t('mech2.pw.alone') })));
  }
  if (modern) body.append(...modern.rows);   // v0.11.0 MUI
  if (why) {
    const w = h('div.ec-mech-why', { role: 'status' }, h('span', { html: icon('alert'), 'aria-hidden': 'true' }), h('p', { text: why.text }));
    if (why.fix) w.append(btn('mech-fix', why.fix.label, why.fix.label, why.fix.run, '.fix'));
    body.append(w);
  }
  // the actions: the one that links, then the wheel, then Details
  const keep = (id) => (acts || []).find((a) => a[2] === id);
  const out = [];
  const fixes = why && why.fix ? why.fix.id : '';
  if (flow) { if (flow.body) body.prepend(flow.body); out.push(...flow.acts.filter(() => fixes !== 'pipe')); }   // v0.10.2 FUI
  if (kind === 'target') { if (fixes !== 'control') out.push([t('mech2.b.control'), () => startControl(ctx, b.id), 'mech-control']); }
  else if (kind && kind !== 'power' && fixes !== 'link') out.push([t('mech2.b.link'), () => startLinking(ctx, b.id), 'link-start']);
  if (keep('mech-set')) out.push(keep('mech-set'));
  if (modern) out.push(...modern.acts);   // v0.11.0 MUI
  if (pw && !(flow && (out.length > 1 || flow.piped || kind === 'target')) && !['power', 'wheel', 'axle', 'shaft'].includes(fixes)) out.push([t(pw.joined ? 'mech2.fix.wheel' : 'mech2.fix.axle'), () => (pw.joined ? placeWheel(ctx, b) : place(ctx, 'axle')), 'mech-wheel']);
  for (const id of ['bills', 'details', 'upgrade', 'takedown', 'copy']) { const a = keep(id); if (a && out.length < 3 && !a[3]) out.push(a); }
  if ((flow || modern) && out.length > 3) out.length = 3;
  const halted = kind === 'target' && why && fixes !== 'control' && famOf(b) === 'machine';   // no water, no power: it stands, whatever its lever says
  const sub = flow && flow.sub ? flow.sub : kind === 'power' && pw ? t('mech2.now.is', { st: t(pw.make > 0 ? 'mech2.st.machine.open' : 'mech2.st.machine.lock') }) : halted ? t('mech2.now.is', { st: t('mech2.st.machine.lock') }) : st && st.now ? st.now : kind === 'lever' ? t('mech2.now.is', { st: (st.modes.find((x) => x[0] === st.mode) || ['', ''])[1] }) : null;
  return { sub, body: body.children.length ? body : null, acts: out };
}

// ---- the wires overlay ---------------------------------------------------------------------------------------------------
const EMPTY = Object.freeze({ nodes: [], wires: [] });
const graphOf = (s) => safe(() => mechGraph(s)) || EMPTY;
const placeOf = (s) => (id) => { const b = s.bld[id]; if (!b) return null; const [x0, y0, x1, y1] = footprint(b); return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, z: b.z | 0 }; };
export const wiresOffered = (s) => s.bld.some((b) => b && b.st === 'done' && isLinkSource(b));
const cur = { s: null, z: -1, at: -1e9, tick: -1, n: -1, lay: null, g: EMPTY };
/** The layout of level z, worked out again at most four times a second. */
function layoutNow(s, z, force = false) {
  const now = clock();
  if (!force && cur.s === s && cur.z === z && cur.lay && now - cur.at < 250) return cur.lay;
  cur.s = s; cur.z = z; cur.at = now; cur.g = graphOf(s); cur.lay = layoutWires(cur.g, placeOf(s), z);
  return cur.lay;
}
/** What the overlay's strip says of level z. */
export function wiresSummary(s, z) {
  const lay = layoutNow(s, z, true), bad = cur.g.nodes.filter((n) => n.why).length;
  const on = cur.g.wires.filter((w) => w.on).length;
  return cur.g.wires.length ? t('mech2.ov.sum', { n: cur.g.wires.length, on, here: lay.lines.length }) + (bad ? ' ' + t('mech2.ov.bad', { n: bad }) : '') : t('mech2.ov.none');
}
export const wiresLegend = () => [{ word: t('mech2.ov.on'), css: WIRE.on }, { word: t('mech2.ov.off'), css: `repeating-linear-gradient(90deg, ${WIRE.off} 0 4px, transparent 4px 7px)` }];
/** The Wires details sheet: each source with what it works; what does nothing first, with its fix. */
export function wiresDetails(ctx) {
  const s = ctx.s;
  ctx.openSheet(t('mech2.ov.name'), (el) => {
    const src = s.bld.filter((b) => b && b.st === 'done' && isLinkSource(b)), rows = [];
    const bad = new Map();
    for (const n of graphOf(s).nodes) if (n.why && s.bld[n.id]) bad.set(n.id, whyOf(ctx, s.bld[n.id]) || { text: t('mech2.why.unknown') });
    for (const [id, w] of bad) rows.push([s.bld[id], w.text, true]);
    for (const b of src) if (!bad.has(b.id)) { const q = sentence(s, b); rows.push([b, q ? q.text : '', false]); }
    if (!rows.length) el.append(h('p.ec-note', { text: t('mech2.ov.none') }));
    for (const [b, txt, isBad] of rows.slice(0, 40)) {
      const row = h('button.ec-row.ec-mech-row', { type: 'button', 'data-act': 'mech-row', 'data-id': String(b.id) }, h('span.ec-mech-pic', null, defThumb(structDef(b.def), 32) || h('span', { html: icon('gear') })),
        h('span.ec-row-n', null, partName(s, b), h('span.ec-row-help' + (isBad ? '.bad' : ''), { text: txt })), h('span', { html: icon('chev'), 'aria-hidden': 'true' }));
      onTap(row, () => { ctx.closeSheet(); goTo(ctx, b); });
      el.append(row);
    }
  }, { detent: 'medium' });
}
/** Is the overlay on now, and which parts does it favour? { on, focus } */
export function wiresWanted(ctx) {
  const u = ctx.ui || {}, tl = u.tool;
  if (tl) {
    if (tl.kind === 'link') return { on: true, focus: new Set([tl.srcId !== undefined ? tl.srcId : tl.tgtId]) };
    if (tl.kind === 'setup' || (tl.kind === 'place' && isMachineDef(structDef(tl.def)) && !isModernDef(structDef(tl.def)))) return { on: true, focus: null };   // v0.11.0 MUI: those show their own wires
  } else if (u.sel && u.sel.kind === 'building' && !u.sheet) {
    const b = ctx.s.bld[u.sel.id], k = machineKind(b);
    if (k && k !== 'power' && (k !== 'target' || linked(b))) return { on: true, focus: new Set([b.id]) };
  }
  return { on: !!(ctx.overlays && ctx.overlays.current() === 'wires'), focus: null };
}
export function mountMech(ctx) {
  const s = ctx.s, zv = () => (ctx.deep && ctx.z ? ctx.z() : 0), flow = mountFlow(ctx), modern = mountModern(ctx);   // v0.10.2 FUI, v0.11.0 MUI
  let shown = null;
  const hook = (g, st, view, time) => {
    const w = wiresWanted(ctx);
    shown = w.on ? layoutNow(s, zv(), !!(ctx.ui.tool && ctx.ui.tool.kind === 'link')) : null;
    if (!shown) return;
    const set = (ctx.r && ctx.r.settings) || {};
    // v0.10.3 SAFE: no mark hides under the level buttons; a thin line leads from a moved one to its place
    if (shown.marks.length || shown.bad.length) {
      const rects = keepOut(ctx, view), z = view.z || 1, aside = (q, r) => q.map((m) => clearOf(m, r / z, r / z, rects, view));
      if (rects.length) { shown = { ...shown, marks: aside(shown.marks, 24), bad: aside(shown.bad, 16) }; drawLeads(g, [...shown.marks, ...shown.bad], view); }
    }
    drawWires(g, shown, view, { time, reduce: !!(set.reduceMotion || set.batterySaver), focus: w.focus, levelWord: (z) => levelText(z) });
  };
  BUS.draw.overlay.push(hook);
  return {
    /** A tap on an up or down mark: go to that level (and to the part there). True when it took the tap. */
    tap(wpt) {
      if (modern.tap(wpt)) return true;   // v0.11.0 MUI: the Power view
      if (!shown || !shown.marks.length || (ctx.ui.tool && ctx.ui.tool.kind !== 'link')) return flow.tap(wpt);
      const m = markAt(shown, wpt.x, wpt.y, ctx.cam.zoom);
      if (!m) return flow.tap(wpt);
      if (Math.hypot(m.x - wpt.x, m.y - wpt.y) * ctx.cam.zoom > 14) { const o = targetAt(s, { x: Math.floor(wpt.x / T), y: Math.floor(wpt.y / T), z: zv() }); if (o) return false; }
      const w = cur.g.wires.find((q) => { const other = q.from === m.id ? q.to : q.to === m.id ? q.from : -1; return other >= 0 && s.bld[other] && (s.bld[other].z | 0) === m.z; });
      ctx.setLevel(m.z);
      const o = w ? s.bld[w.from === m.id ? w.to : w.from] : null;
      if (o) ctx.centerOn((o.x + 0.5) * T, (o.y + 0.5) * T);
      ctx.toast(t('mech2.ov.jump', { z: levelText(m.z) }));
      return true;
    },
    shown: () => shown,
    destroy() { flow.destroy(); modern.destroy(); const j = BUS.draw.overlay.indexOf(hook); if (j >= 0) BUS.draw.overlay.splice(j, 1); cur.s = null; cur.lay = null; },
  };
}

// ---- the ready-made setups -----------------------------------------------------------------------------------------------
const firstOpen = (s, ids) => { const ok = ids.filter((id) => id && structDef(id)); return ok.find((id) => !lockedWhy(s, structDef(id))) || ok[0] || null; };
const GATES = Object.freeze(['woodgate', 'gate', 'stonedoor', 'door']);
/** Each setup: its two parts in placing order; src: which of them works the other; set: a sensor's first setting. */
export const SETUPS = Object.freeze([
  { id: 'gate', src: 1, parts: (s) => [firstOpen(s, GATES), 'lever'] },
  { id: 'flood', src: 0, set: { dir: 'above', act: 'ring' }, parts: () => [sensorFor('water'), 'alarmbell'] },
  { id: 'safe', src: 0, set: { dir: 'above', act: 'lock' }, parts: (s) => [firstOpen(s, [sensorFor('foe'), 'plate']), firstOpen(s, GATES)] },
]);
/** Why a setup cannot be built yet, or null. */
export function setupLocked(s, su) {
  for (const id of su.parts(s)) { const d = id ? structDef(id) : null; if (!d) return t('mech2.su.later'); const w = lockedWhy(s, d); if (w) return `${d.name}: ${w}`; }
  return null;
}
/** The same family of part: tapping one that stands uses it instead of building another. */
const sameKind = (b, id) => !!b && (b.def === id || (hasFlag(structDef(id), 'door') && hasFlag(structDef(b.def), 'door')));

export function startSetup(ctx, id) {
  const su = SETUPS.find((x) => x.id === id);
  if (!su) return null;
  const s = ctx.s, why = setupLocked(s, su);
  if (why) { ctx.toast(why, 'bad'); return null; }
  const parts = su.parts(s), t0 = ctx.startTool({ kind: 'pick', id: 'haul' });
  if (!t0) return null;
  const deep = !!ctx.deep, zv = () => (deep && ctx.z ? ctx.z() : 0);
  const got = [];   // [{ id, made }] the parts chosen so far
  let g0 = null, rot = 0, busy = false;
  const name = (i) => (structDef(parts[i]) || {}).name || '';
  const refresh = () => { ctx.refreshBar(); ctx.hint(); ctx.redraw(); };
  const at = (tile) => { const d = structDef(parts[got.length]), a = anchorFor(d, tile, rot); return { tile, ...a, ...ghost(s, parts[got.length], a.x, a.y, rot, deep ? zv() : null) }; };
  const take = (bid, made) => {
    got.push({ id: bid, made }); rot = 0; busy = false;
    if (got.length < parts.length) { refresh(); return; }
    const src = got[su.src].id, tg = got[1 - su.src].id;
    ctx.send({ t: 'link', bId: tg, to: src }, null, true, (r) => {
      if (!r || !r.ok) { ctx.toast(t('linkui.cannot', { why: (r && r.reason) || '' }), 'bad'); refresh(); return; }
      const row = sensorRow(parts[su.src]), used = !got[su.src].made && s.bld.some((o) => o && o.link === src && o.id !== tg);
      if (su.set && row && !used) ctx.send({ t: 'setSensor', bId: src, at: row.def, dir: row.dir || su.set.dir, act: su.set.act }, null, true);
      ctx.toast(t('mech2.su.done.' + su.id)); refresh();
    });
  };
  const put = (x, y, z) => {
    if (busy || got.length >= parts.length) return;
    busy = true;
    const cmd = { t: 'place', def: parts[got.length], x, y, rot };
    if (deep) cmd.z = z;
    const d = structDef(cmd.def);
    if (d.costByMat && d.costByMat.some((e) => e.cat === 'wood')) cmd.mat = 'wood';
    const r = ctx.send(cmd, null, false, (q) => { busy = false; if (q && q.ok && q.id !== undefined) take(q.id, true); else refresh(); });
    if (r && r.ok === false && !r.queued) busy = false;
  };
  const spot = () => (got.length === 1 && s.bld[got[0].id] ? nearSpot(s, s.bld[got[0].id], parts[1]) : null);
  Object.assign(t0, {
    kind: 'setup', setup: su.id, name: t('mech2.su.' + su.id), stroke: null, pending: null,
    chips: () => {
      const out = [];
      if (got.length >= parts.length) return [{ id: 'setup-ok', icon: 'check', label: t('mech2.su.linked'), on: true, act: () => ctx.endTool(true) }];
      if (nextRot(structDef(parts[got.length]), 0) !== 0) out.push({ id: 'rotate', label: t('toolbar.rotate'), icon: 'rotate', on: false, act: () => { rot = nextRot(structDef(parts[got.length]), rot); if (g0) g0 = at(g0.tile); ctx.redraw(); } });
      if (got.length === 1 && sizeOne(parts[1])) out.push({ id: 'auto', icon: 'check', label: t('mech2.su.auto'), on: false, act: () => { const p = spot(); if (p) put(p.x, p.y, p.z); else ctx.toast(t('mech2.ctl.noSpot'), 'bad'); } });
      return out;
    },
    canUndo: () => got.length > 0,
    doUndo: () => {
      const g1 = got.pop(); if (!g1) return;
      if (g1.made && s.bld[g1.id]) ctx.send({ t: 'deconstruct', ids: [g1.id] }, null, true);
      else if (got.length === 1 && s.bld[g1.id] && isLinkTarget(s.bld[g1.id])) ctx.send({ t: 'link', bId: g1.id, to: null }, null, true);
      ctx.toast(t('linkui.undone')); refresh();
    },
    tap: (tile) => {
      g0 = null;
      if (got.length >= parts.length) { ctx.toast(t('mech2.su.tapDone')); return; }
      const o = s.rt.occ[(deep ? zv() : 0) * W * H + tile.y * W + tile.x], b = o >= 0 ? s.bld[o] : null;
      if (sameKind(b, parts[got.length]) && !got.some((x) => x.id === b.id)) { take(b.id, false); return; }
      const g1 = at(tile);
      if (!g1.ok) { ctx.toast(cap(String(g1.why)) + '.', 'bad'); return; }
      put(g1.x, g1.y, zv());
    },
    strokeStart: (a) => { t0.stroke = { single: true }; if (got.length < parts.length) g0 = at(a); },
    strokeMove: (b) => { if (got.length < parts.length) g0 = at(b); },
    strokeEnd: (cancelled) => { const g1 = g0; t0.stroke = null; g0 = null; if (!cancelled && g1) t0.tap(g1.tile); },
    label: () => (g0 ? (g0.ok ? name(got.length) : g0.why) : ''),
    hintText: () => (got.length >= parts.length ? t('mech2.su.end') : t('mech2.su.step', { i: got.length + 1, n: parts.length, name: name(got.length).toLowerCase() })),
    done: () => { const b = got.length >= parts.length ? s.bld[got[su.src].id] : null; if (b) setTimeout(() => ctx.select({ kind: 'building', id: b.id, x: b.x, y: b.y }), 0); },
    draw: (g, view) => {
      const k = 1 / view.z, box = (i, fill, line, dash) => { const p = i % (W * H), x = (p % W) * T, y = ((p / W) | 0) * T; g.fillStyle = fill; g.fillRect(x, y, T, T); g.strokeStyle = line; g.lineWidth = 2 * k; g.setLineDash(dash ? [5 * k, 4 * k] : []); g.strokeRect(x + 1, y + 1, T - 2, T - 2); g.setLineDash([]); };
      g.save();
      if (g0) for (const i of g0.tiles) box(i, g0.ok ? 'rgba(120,230,120,0.30)' : 'rgba(240,80,70,0.38)', g0.ok ? 'rgba(170,255,170,0.95)' : 'rgba(255,130,120,0.95)', false);
      else if (got.length === 1 && sizeOne(parts[1])) { const p = memoSpot(); if (p && p.z === zv()) box(p.y * W + p.x, 'rgba(240,200,106,0.22)', 'rgb(240,200,106)', true); }
      g.restore();
    },
  });
  let ms = { n: -1, p: null };
  const memoSpot = () => { if (ms.n !== got[0].id) ms = { n: got[0].id, p: spot() }; return ms.p; };
  refresh();
  return t0;
}
const sizeOne = (id) => { const d = structDef(id); return !!d && d.size && d.size[0] * d.size[1] === 1 && !hasFlag(d, 'door'); };

/** The three setup cards for the Build menu's Machines group. make(label, o): the menu's own buildCard. */
export function setupCards(ctx, make) {
  const head = h('h3.ec-sub.ec-span', { text: t('mech2.su.head') });
  return [head, ...SETUPS.map((su) => {
    const [a, b] = su.parts(ctx.s), locked = setupLocked(ctx.s, su), src = structDef(su.src ? b : a) || structDef(b) || structDef(a);
    const c = make(t('mech2.su.' + su.id), { thumb: src ? defThumb(src, 48) : null, ic: 'gear', cost: t('mech2.su.sub.' + su.id), locked, act: 'setup-' + su.id, text: t('mech2.su.text.' + su.id), toast: ctx.toast, onPick: () => startSetup(ctx, su.id) });
    c.classList.add('ec-mech-card');
    shortWhy(c, locked);   // v0.10.3 SAFE
    return c;
  }), h('h3.ec-sub.ec-span', { text: t('mech2.su.parts') })];
}

// ---- the Guide's pictures ------------------------------------------------------------------------------------------------
export function mechGuideArt() {
  const pic = (id) => { const d = id ? structDef(id) : null; return h('span.ec-mech-gp', null, (d && defThumb(d, 56)) || h('span', { html: icon('gear') }), h('span', { text: d ? d.name : '' })); };
  const row = (a, b, on, words) => h('figure.ec-mech-fig', null, h('div', null, pic(a), h('i.ec-mech-wire' + (on ? '.on' : ''), { 'aria-hidden': 'true' }), pic(b)), h('figcaption', { text: words }));
  const box = h('div.ec-mech-figs');
  box.append(row('lever', 'woodgate', true, t('mech2.g.lever')));
  box.append(row(sensorFor('water'), 'alarmbell', true, t('mech2.g.flood')));
  box.append(row(sensorFor('foe'), 'woodgate', false, t('mech2.g.off')));
  return box;
}
