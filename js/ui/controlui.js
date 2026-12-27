// The control desk on the screen (v0.11.0 MUI; docs/SYSTEMS-V10.md, Automatic control): a list of sentences. Ready-made rules come
// first; a tap on a sentence opens it, a tap on a part of it changes that part and shows the thing on the map. UI only: it reads
// js/game/world/control.js (whose ruleParts say what each part is) and sends the one command `rule`.
//   openDesk(ctx, b)               the desk's sheet
//   deskLine(s, b)                 '2 rules, 1 on now' for its card        deskNeeds(s, b)   the first rule that cannot work, or null
//   ruleLines(s, b)                what the sheet shows, as data (tests): [{ rule, words, other, state: { on, text, why } }]
//   draftOf(src, dst)              the rule that a source and a target make together, with the numbers people mean
//   addWhenBuilt(ctx, desk, preset, ids), tryPending(ctx)      a setup's rule waits here until its desk and machine stand
//   drawDeskMark(g, view, s, z)    the thing the last tapped part names, in gold (modernui.js mountModern draws it)
//   bindDeskUi(control)            tests: a stand-in for control.js
// t-keys: modern.r.*
import { h, onTap, icon } from './kit.js';
import { t, list } from './strings.js';
import { TILE as T, W, PLANE } from '../game/core/grid.js';
import { structDef, def } from '../game/core/content.js';
import { CTL, PRESETS, SOURCES } from '../data/control.js';
import { itemThumb } from './thumbs.js';
import * as CONTROL from '../game/world/control.js';
import { whyNow, machineThumb, deg } from './modernui.js';

let R = CONTROL;
export function bindDeskUi(control) { if (control) R = control; }
const safe = (fn, d = null) => { try { return fn(); } catch (_) { return d; } };
const clock = () => (typeof performance !== 'undefined' ? performance.now() : 0);
const cap = (x) => (x ? x.charAt(0).toUpperCase() + x.slice(1) : x);
const kindOf = (src) => String(src).split(':')[0];
const argOf = (src) => String(src).split(':')[1] || '';
const same = (a, b) => a.then.dst === b.then.dst && a.then.act === b.then.act && a.when[0].src === b.when[0].src && a.when[0].op === b.when[0].op;

// ---- what is on the map -------------------------------------------------------------------------------------------------------
let mark = null;
/** Show a thing (or a room by one of its tiles) on the map beside the sheet, ringed in gold. at: { x, y, z, id? } */
function show(ctx, at) {
  mark = at || null;
  if (!at) { ctx.redraw && ctx.redraw(); return; }
  if (ctx.deep && ctx.setLevel) ctx.setLevel(at.z | 0);
  if (ctx.sheets && ctx.sheets.setDetent) ctx.sheets.setDetent('medium');
  const d = at.id !== undefined && ctx.s.bld[at.id] ? structDef(ctx.s.bld[at.id].def) : null, [w, hh] = (d && d.size) || [1, 1];
  ctx.centerOn((at.x + w / 2) * T, (at.y + hh / 2) * T);
}
export const deskMark = () => mark;
export function drawDeskMark(g, view, s, z) {
  if (!mark || (mark.z | 0) !== z) return;
  const k = 1 / view.z, b = mark.id !== undefined ? s.bld[mark.id] : null, room = !b && s.rt.room ? s.rt.room[z * PLANE + mark.y * W + mark.x] | 0 : 0;
  g.save();
  if (room) {
    const x0 = Math.max(0, Math.floor(view.x0 / T)), y0 = Math.max(0, Math.floor(view.y0 / T)), x1 = Math.min(W - 1, Math.floor(view.x1 / T)), y1 = Math.floor(view.y1 / T);
    const is = (x, y) => x >= 0 && y >= 0 && x < W && s.rt.room[z * PLANE + y * W + x] === room;
    g.fillStyle = 'rgba(240, 200, 106, 0.26)'; g.beginPath();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (is(x, y)) g.rect(x * T, y * T, T, T);
    g.fill();
    g.beginPath();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (is(x, y)) {
      if (!is(x, y - 1)) { g.moveTo(x * T, y * T); g.lineTo((x + 1) * T, y * T); }
      if (!is(x, y + 1)) { g.moveTo(x * T, (y + 1) * T); g.lineTo((x + 1) * T, (y + 1) * T); }
      if (!is(x - 1, y)) { g.moveTo(x * T, y * T); g.lineTo(x * T, (y + 1) * T); }
      if (!is(x + 1, y)) { g.moveTo((x + 1) * T, y * T); g.lineTo((x + 1) * T, (y + 1) * T); }
    }
  } else { const d = b && structDef(b.def), [w, hh] = (d && d.size) || [1, 1], q = 3 * k; g.beginPath(); g.rect(mark.x * T - q, mark.y * T - q, w * T + 2 * q, hh * T + 2 * q); }
  g.strokeStyle = 'rgba(10, 8, 16, 0.9)'; g.lineWidth = 6 * k; g.stroke(); g.strokeStyle = 'rgb(255, 214, 107)'; g.lineWidth = 3 * k; g.stroke();
  g.restore();
}

// ---- a rule in words --------------------------------------------------------------------------------------------------------------
const words = (s, q) => deg(safe(() => R.ruleWords(s, q)));
/** What the numbers of a rule read now: '6 C', '6 C and 40%'. */
function reading(s, q, st) {
  const l = (st.values || [st.value]).map((v, k) => (v === null || v === undefined || !q.when[k] || q.when[k].op === 'is' ? '' : safe(() => R.valueWords(s, q.when[k].src, v)) || '')).filter(Boolean);
  return l.length ? ' ' + t('modern.r.reads', { v: list(l, 2) }) : '';
}
function stateOf(s, b, q) {
  const st = safe(() => R.ruleState(s, q, b)) || { on: false, why: null }, why = st.why ? cap(st.why.text || '') : '';
  const stuck = st.why && !st.on && !/holding|off$/.test(st.why.key || '');
  return { on: !!st.on, why: st.why || null, bad: !!stuck, text: stuck || (st.why && /\.off$/.test(st.why.key || '')) ? why : t(st.on ? 'modern.r.on' : 'modern.r.off') + reading(s, q, st) + (st.held ? ' ' + t('modern.r.held') : '') + (why ? ' ' + why : '') };
}
export const ruleLines = (s, b) => (safe(() => R.rulesOf(s, b)) || []).map((q) => ({ rule: q, words: words(s, q), other: safe(() => R.ruleElse(s, q)) || '', state: stateOf(s, b, q) }));
export function deskLine(s, b) {
  const l = ruleLines(s, b), on = l.filter((x) => x.state.on).length;
  return !l.length ? t('modern.r.none') : t('modern.r.line', { n: l.length }) + ', ' + t('modern.r.lineOn', { n: on });
}
/** The first rule that cannot work as it stands: { key, text, fix: 'rule' } or null. */
export function deskNeeds(s, b) {
  const x = ruleLines(s, b).find((q) => q.state.bad && q.state.why.fix && q.state.why.fix !== 'wire');
  return x ? { key: 'modern.r.need', text: x.state.why.text, fix: 'rule' } : null;
}

// ---- pictures ------------------------------------------------------------------------------------------------------------------------
const SRC_IC = Object.freeze({ temp: 'mach.sensorheat', air: 'mach.air', foes: 'sword', ours: 'pop', hour: 'sun', night: 'moon', season: 'ashfall', alert: 'alert', raid: 'horde', stock: 'crate', gauge: 'mach.gauge', tank: 'mach.tank', store: 'gear' });
const DST_IC = Object.freeze({ gates: 'gate', lamps: 'brazier', works: 'gear', me: 'mystery' });
const whereWords = (w) => (!w ? '' : w === 'here' ? t('modern.rule.close') : cap(w));
const pic = (id, ic) => { const d = id ? structDef(id) : null; return (d && machineThumb(d, 34)) || h('span.ec-alch-ic', { html: icon(ic), 'aria-hidden': 'true' }); };
const bldPic = (s, id, ic) => pic(s.bld[id] && s.bld[id].def, ic);
function srcPic(s, src) {
  const k = kindOf(src), a = argOf(src);
  if (k === 'stock') { const d = def('item', a); return (d && itemThumb(d, 32)) || pic(null, 'crate'); }
  return /^\d+$/.test(a) && SOURCES[k] && SOURCES[k].of === 'bld' ? bldPic(s, Number(a), SRC_IC[k]) : pic(null, SRC_IC[k] || 'mystery');
}
const dstPic = (s, dst) => (typeof dst === 'number' ? bldPic(s, dst, 'gear') : pic(null, DST_IC[dst] || 'gear'));
const PRE_ART = Object.freeze({ keeproom: ['chiller', 'mach.sensorheat'], fulltank: ['tank', 'mach.tank'], clearsmoke: ['bellowsfan', 'mach.air'], raidgates: ['gate', 'gate'], gascorridor: ['sprayer', 'alch.sleep'], flood: ['watergauge', 'mach.sensorwater'], nightlamps: ['lamppost', 'moon'], savetowers: ['arctower', 'tower'] });

/** One line of a list: a picture, a name, what it says; o: { act, art, name, sub, right, on, dim, fn } */
function row(o) {
  const x = h('button.ec-alch-row' + (o.on ? '.on' : '') + (o.dim ? '.dim' : ''), { type: 'button', 'data-act': o.act, 'data-id': o.id === undefined ? null : String(o.id), 'aria-pressed': o.on ? 'true' : null },
    h('span.ec-alch-pic', null, o.art), h('span.ec-alch-ot', null, h('b', { text: o.name }), o.sub ? h('span', { text: o.sub }) : null), o.right ? h('span.ec-rule-now', { text: o.right }) : o.on ? h('span.ec-alch-ic', { html: icon('check') }) : null);
  onTap(x, o.fn);
  return x;
}
const seg = (label, items) => h('div.ec-seg.ec-rule-seg', { role: 'group', 'aria-label': label }, ...items.map(([act, word, on, fn]) => { const x = h('button.ec-seg-b' + (on ? '.on' : ''), { type: 'button', 'data-act': act, 'aria-pressed': on ? 'true' : 'false', text: cap(word) }); onTap(x, fn); return x; }));

// ---- what a source and a target make together ------------------------------------------------------------------------------------------
/** src: a row of sourcesFor; dst: a row of targetsFor. The comparison people mean: a heater below, a chiller above, a pump while the tank is low. */
export function draftOf(src, dst, defId = null) {
  const c = { src: src.src, op: src.ops[0], v: src.def, not: false }, acts = dst.acts, pick = (...l) => l.find((a) => acts.includes(a)) || acts[0], k = src.kind;
  let act = acts[0];
  if (src.ops.includes('below') && src.ops.length > 1) {
    if (k === 'temp') c.op = defId === 'chiller' ? 'above' : 'below';
    else if (k === 'tank' || k === 'store' || k === 'stock') c.op = 'below';
  }
  if (k === 'foes' || k === 'raid' || k === 'alert') act = pick('lock', 'spray', 'ring', 'run', 'open', 'tell');
  else if (k === 'store') act = pick('stop', 'run', 'close', 'open');
  else act = pick('run', 'spray', 'ring', 'open', 'tell');
  return { on: true, when: [c], join: 'and', then: { dst: dst.dst, act }, hold: CTL.hold };
}

// ---- the sheet -----------------------------------------------------------------------------------------------------------------------------
/** What the open sheet remembers: the open rule, the part being set, the group of the last list, a rule just taken away. */
const fresh = (b) => ({ id: b.id, open: null, edit: null, gone: null, pend: new Map() });
/** The rules as the player last left them (the worker answers a moment later). */
function rules(s, b, st) {
  const l = ruleLines(s, b);
  for (const x of l) { const p = st.pend.get(x.rule.id); if (p && clock() < p.until) { x.rule = { ...p.rule, id: x.rule.id }; x.words = words(s, x.rule); x.other = safe(() => R.ruleElse(s, x.rule)) || ''; } }
  return l;
}
function send(ctx, st, cmd, ok, then) {
  if (cmd.rule && cmd.id) st.pend.set(cmd.id, { rule: cmd.rule, until: clock() + 1500 });
  const r = ctx.send({ t: 'rule', desk: st.id, ...cmd }, ok || null, !ok, (q) => {
    if (cmd.id) st.pend.delete(cmd.id);
    if (q && !q.ok) ctx.toast(cap(q.reason || t('modern.r.no')) + '.', 'bad'); else if (then) then(q || {});
    ctx.refreshSheet();
  });
  if (r && r.ok === false && !r.queued) st.pend.delete(cmd.id);
}
const clean = (q) => { const r = { on: q.on !== false, when: q.when.map((c) => ({ ...c })), join: q.join || 'and', then: { ...q.then }, hold: q.hold || CTL.hold }; return r; };
/** Change rule q: fn works on a copy, which goes to the hold whole. */
const change = (ctx, st, q, fn, ok = null) => { const r = clean(q); fn(r); send(ctx, st, { id: q.id, rule: r }, ok); };

export function openDesk(ctx, b) {
  const s = ctx.s, st = fresh(b), none = !(safe(() => R.rulesOf(s, b)) || []).length;
  mark = null;
  ctx.openSheet(t('modern.r.title'), (el) => deskView(el, ctx, st), { detent: none ? 'large' : 'medium', guide: 'rule.desk', onClose: () => { mark = null; } });
}
function deskView(el, ctx, st) {
  const s = ctx.s, b = s.bld[st.id];
  if (!b || b.st !== 'done') { el.append(h('p.ec-note', { text: t('modern.r.unbuilt') })); return; }
  const l = rules(s, b, st), why = whyNow(ctx, b), full = l.length >= CTL.max;
  if (why && why.fix && why.fix.id !== 'rule') {
    const x = h('button.ec-act.primary.ec-rule-fix', { type: 'button', 'data-act': 'modern-fix', text: why.fix.label }); onTap(x, () => { ctx.closeSheet(); why.fix.run(); });
    el.append(h('div.ec-rule-why', { role: 'status' }, h('span', { html: icon('alert'), 'aria-hidden': 'true' }), h('p', { text: why.text }), x));
  }
  if (!l.length) {   // nothing yet: the ready-made ones stand here at once
    el.append(h('p.ec-note', { text: t('modern.r.intro') }), h('h3.ec-sub', { text: t('modern.r.ready') }), ...presetRows(ctx, b, st, null), ownBtn(ctx, b, st));
    return;
  }
  if (!full) { const add = h('button.ec-act.primary.ec-rule-add', { type: 'button', 'data-act': 'rule-ready' }, h('span', { html: icon('plus'), 'aria-hidden': 'true' }), t('modern.r.addReady')); onTap(add, () => openReady(ctx, b, st)); el.append(add); }
  l.forEach((x, k) => el.append(ruleCard(ctx, b, st, x, k)));
  if (st.gone) { const x = h('button.ec-act', { type: 'button', 'data-act': 'rule-back', text: t('modern.r.putBack') }); onTap(x, () => { const q = st.gone; st.gone = null; send(ctx, st, { rule: clean(q) }, t('modern.r.isBack')); }); el.append(h('div.ec-rule-gone', { role: 'status' }, h('span', { text: t('modern.r.removed') }), x)); }
  if (full) el.append(h('p.ec-note', { text: t('modern.r.full', { n: CTL.max }) })); else el.append(ownBtn(ctx, b, st));
  live(el, ctx, st);
}
/** The state lines follow the hold while the sheet is open; nothing under a finger moves. */
function live(el, ctx, st) {
  const run = () => {
    if (!el.isConnected || !ctx.ui || !ctx.ui.sheet) return;
    const b = ctx.s.bld[st.id];
    if (b) for (const x of ruleLines(ctx.s, b)) { const q = el.querySelector(`[data-rule="${x.rule.id}"] .ec-rule-state`); if (q && q.children.length === 2 && q.children[1].textContent !== x.state.text) { q.children[1].textContent = x.state.text; q.className = stateClass(x.state); } }
    setTimeout(run, 800);
  };
  if (typeof document !== 'undefined' && el.isConnected !== undefined) setTimeout(run, 800);
}
const stateClass = (q) => 'ec-rule-state' + (q.on ? ' on' : '') + (q.bad ? ' bad' : '');
const ownBtn = (ctx, b, st) => { const x = h('button.ec-act.ec-rule-own', { type: 'button', 'data-act': 'rule-own', text: t('modern.r.own') }); onTap(x, () => pickSource(ctx, b, st, null, 0, (src) => pickTarget(ctx, b, st, null, (dst) => { const o = typeof dst.dst === 'number' ? ctx.s.bld[dst.dst] : null; add(ctx, st, draftOf(src, dst, o && o.def), 2); }))); return x; };
/** Add a rule and open it, so that its parts can be set at once. depth: how many lists stand over the desk's sheet. */
function add(ctx, st, rule, depth = 0) {
  if (depth && ctx.sheets && ctx.sheets.back) for (let k = 0; k < depth; k++) ctx.sheets.back();
  st.gone = null;
  send(ctx, st, { rule: clean(rule) }, t('modern.r.added'), (q) => { st.open = q.id === undefined ? null : q.id; st.edit = null; if (ctx.sheets && ctx.sheets.setDetent) ctx.sheets.setDetent('medium'); });
}

// ---- one rule --------------------------------------------------------------------------------------------------------------------------------
function ruleCard(ctx, b, st, x, k) {
  const q = x.rule, open = st.open === q.id, card = h('section.ec-rule' + (open ? '.open' : '') + (q.on === false ? '.off' : ''), { 'data-rule': String(q.id), 'aria-label': x.words });
  const state = h('p', { class: stateClass(x.state), role: 'status' }, h('i', { 'aria-hidden': 'true' }), h('span', { text: x.state.text }));
  if (!open) {
    const go = h('button.ec-rule-b', { type: 'button', 'data-act': 'rule-open', 'aria-expanded': 'false' }, h('span.ec-rule-w', { text: x.words }), h('span.ec-rule-chev', { html: icon('chevDown'), 'aria-hidden': 'true' }));
    onTap(go, () => { st.open = q.id; st.edit = null; ctx.refreshSheet(); });
    card.append(go, state);
    return card;
  }
  const say = h('p.ec-rule-s');
  for (const p of safe(() => R.ruleParts(ctx.s, q)) || []) {
    if (!p.part) { say.append(p.text); continue; }
    const on = st.edit && st.edit.part === p.part && st.edit.k === (p.k | 0), c = h('button.ec-rule-p' + (on ? '.on' : ''), { type: 'button', 'data-act': 'rule-part', 'data-part': p.part, 'data-k': String(p.k | 0), text: p.text });
    onTap(c, () => tapPart(ctx, b, st, q, p));
    say.append(c);
  }
  card.append(say);
  const ed = st.edit ? editor(ctx, b, st, q) : null;
  if (ed) card.append(ed);
  if (x.other) card.append(h('p.ec-rule-else', { text: x.other }));
  card.append(state);
  const btn = (act, label, fn, cls = '') => { const y = h('button.ec-act' + cls, { type: 'button', 'data-act': act, text: label }); onTap(y, fn); return y; };
  card.append(h('div.ec-rule-acts', null,
    btn('rule-switch', t(q.on === false ? 'modern.r.turnOn' : 'modern.r.turnOff'), () => change(ctx, st, q, (r) => { r.on = q.on === false; })),
    q.when.length < 2 ? btn('rule-and', t('modern.r.and'), () => pickSource(ctx, b, st, null, 1, (src) => { ctx.sheets.back(); change(ctx, st, q, (r) => { r.when.push({ src: src.src, op: src.ops[0], v: src.def, not: false }); }); })) : null,
    k > 0 ? btn('rule-up', t('modern.r.up'), () => send(ctx, st, { id: q.id, at: k - 1 })) : null,
    btn('rule-remove', t('modern.r.remove'), () => { st.gone = q; st.open = null; send(ctx, st, { id: q.id, rule: null }); }, '.bad')));
  return card;
}
/** A tap on a part: two-way parts turn over at once; numbers open a plus and a minus under the sentence; things open their list. */
function tapPart(ctx, b, st, q, p) {
  const k = p.k | 0;
  if (p.at) show(ctx, p.at);
  switch (p.part) {
    case 'not': change(ctx, st, q, (r) => { r.when[k].not = !r.when[k].not; }); return;
    case 'op': change(ctx, st, q, (r) => { r.when[k].op = r.when[k].op === 'above' ? 'below' : 'above'; r.when[k].not = false; }); return;
    case 'join': change(ctx, st, q, (r) => { r.join = r.join === 'or' ? 'and' : 'or'; }); return;
    case 'src': pickSource(ctx, b, st, q, k, (src) => { ctx.sheets.back(); if (src.at) show(ctx, src.at); change(ctx, st, q, (r) => { const o = r.when[k], alike = kindOf(o.src) === src.kind; r.when[k] = alike ? { src: src.src, op: o.op, v: o.v, not: o.not } : { src: src.src, op: src.ops[0], v: src.def, not: false }; }); }); return;
    case 'dst': pickTarget(ctx, b, st, q, (dst) => { ctx.sheets.back(); if (dst.at) show(ctx, dst.at); change(ctx, st, q, (r) => { r.then = { dst: dst.dst, act: dst.acts.includes(r.then.act) && r.then.act !== 'set' ? r.then.act : dst.acts[0] }; }); }); return;
    default: st.edit = st.edit && st.edit.part === p.part && st.edit.k === k ? null : { part: p.part, k }; ctx.refreshSheet();   // v, act, set
  }
}
/** Minus, the number, plus; five steps while held. */
function stepper(o) {
  const x = (act, ic, label, d) => { const go = (n) => { const v = Math.max(o.min, Math.min(o.max, o.v + d * n * o.step)); if (v !== o.v) o.set(v); }, y = h('button.ec-mech-c' + ((d < 0 ? o.v <= o.min : o.v >= o.max) ? '.dim' : ''), { type: 'button', 'data-act': act, 'aria-label': label }, h('span', { html: icon(ic) })); onTap(y, () => go(1), { longpress: () => go(5) }); return y; };
  return h('span.ec-mech-step.ec-mod-step', { role: 'group' }, x('rule-minus', 'minus', t('modern.a.less'), -1), h('b', { text: o.text, 'aria-live': 'polite' }), x('rule-plus', 'plus', t('modern.a.more'), 1));
}
/** What stands under the sentence for the part being set. */
function editor(ctx, b, st, q) {
  const s = ctx.s, e = st.edit;
  if (e.part === 'v') {
    const c = q.when[e.k], src = c && (safe(() => R.sourcesFor(s, b)) || []).find((x) => x.src === c.src);
    if (!src) return null;
    if (src.values) return seg(t('modern.r.when'), src.values.map((w, i) => ['rule-value-' + i, w, i === c.v, () => change(ctx, st, q, (r) => { r.when[e.k].v = i; })]));
    const now = src.now === null || src.now === undefined ? '' : safe(() => R.valueWords(s, src.src, src.now)) || '';
    return h('div.ec-rule-ed', null, stepper({ v: c.v, min: src.min, max: src.max, step: src.step, text: safe(() => R.valueWords(s, src.src, c.v)) || String(c.v), set: (v) => change(ctx, st, q, (r) => { r.when[e.k].v = v; }) }), now ? h('span.ec-rule-is', { text: t('modern.r.nowIs', { v: now }) }) : null);
  }
  const acts = safe(() => R.actsFor(s, q.then.dst)) || [];
  if (e.part === 'act') return seg(t('modern.r.do'), acts.map((a) => ['rule-act-' + a.act, a.words, a.act === q.then.act, () => { if (a.act !== q.then.act) change(ctx, st, q, (r) => { r.then = { dst: r.then.dst, act: a.act, ...(a.v ? { v: a.v.def } : {}) }; }); st.edit = a.v ? { part: 'set', k: 0 } : null; }]));
  if (e.part === 'set') { const a = acts.find((x) => x.act === 'set'); if (!a || !a.v || q.then.act !== 'set') return null; return h('div.ec-rule-ed', null, stepper({ v: q.then.v, min: a.v.min, max: a.v.max, step: a.v.step, text: t('modern.deg', { n: q.then.v }), set: (v) => change(ctx, st, q, (r) => { r.then.v = v; }) })); }
  return null;
}

// ---- the lists --------------------------------------------------------------------------------------------------------------------------------------
const GROUPS = Object.freeze(['room', 'gauge', 'store', 'stock', 'time', 'hold']);
/** What to ask: chips of what kind, then the things of that kind with what each reads now. */
function pickSource(ctx, b, st, q, k, fn) {
  const s = ctx.s, cur = q ? q.when[k].src : null, all = safe(() => R.sourcesFor(s, b)) || [], have = GROUPS.filter((g) => all.some((x) => x.group === g));
  let g = cur && all.find((x) => x.src === cur) ? all.find((x) => x.src === cur).group : have[0], kind = cur && SOURCES[kindOf(cur)] && SOURCES[kindOf(cur)].group === 'room' ? kindOf(cur) : 'temp';
  ctx.openSheet(t('modern.r.ask'), (el) => {
    el.append(h('div.ec-rule-tabs', { role: 'group', 'aria-label': t('modern.r.ask') }, ...have.map((x) => { const c = h('button.ec-rule-tab' + (x === g ? '.on' : ''), { type: 'button', 'data-act': 'rule-g-' + x, 'aria-pressed': x === g ? 'true' : 'false', text: t('modern.r.g.' + x) }); onTap(c, () => { g = x; ctx.refreshSheet(); }); return c; })));
    let l = all.filter((x) => x.group === g);
    if (g === 'room') {
      const kinds = [...new Set(l.map((x) => x.kind))];
      if (!kinds.includes(kind)) kind = kinds[0];
      el.append(seg(t('modern.r.g.room'), kinds.map((x) => ['rule-k-' + x, t('modern.r.k.' + x), x === kind, () => { kind = x; ctx.refreshSheet(); }])));
      l = l.filter((x) => x.kind === kind);
    }
    if (q && q.when.length > 1) el.append(row({ act: 'rule-src-none', art: pic(null, 'x'), name: t('modern.r.less'), sub: '', fn: () => { ctx.sheets.back(); change(ctx, st, q, (r) => { r.when.splice(k, 1); r.join = 'and'; }); } }));
    const box = h('div.ec-rule-list', { role: 'list' });
    for (const x of l) {
      const now = x.now === null || x.now === undefined ? '' : x.unit || x.values ? safe(() => R.valueWords(s, x.src, x.now)) || '' : t(x.now > 0 ? 'modern.r.yes' : 'modern.r.not');
      const item = x.kind === 'stock' ? def('item', argOf(x.src)) : null;
      box.append(row({ act: 'rule-src', id: x.src, art: srcPic(s, x.src), name: item ? item.name : x.name, sub: g === 'time' || g === 'hold' ? '' : [x.what, x.where === 'here' ? t('modern.rule.close').toLowerCase() : x.where].filter(Boolean).join(', '), right: now, on: x.src === cur, fn: () => fn(x) }));
    }
    el.append(box);
  }, { push: true, crumb: t('modern.r.ask') });
}
/** What to work: every machine in reach, nearest first, those that go together in one row at the top. */
function pickTarget(ctx, b, st, q, fn) {
  const s = ctx.s, all = safe(() => R.targetsFor(s, b)) || [], cur = q ? q.then.dst : null;
  ctx.openSheet(t('modern.r.work'), (el) => {
    const box = h('div.ec-rule-list', { role: 'list' });
    for (const x of all) box.append(row({ act: 'rule-dst', id: x.dst, art: dstPic(s, x.dst), name: x.name, sub: [cap(list((safe(() => R.actsFor(s, x.dst)) || []).map((a) => a.words), 3)), whereWords(x.where)].filter(Boolean).join('. '), on: x.dst === cur, fn: () => fn(x) }));
    el.append(all.length > 1 ? box : h('div', null, h('p.ec-note', { text: t('modern.r.noWork') }), box));
  }, { push: true, crumb: t('modern.r.work') });
}

// ---- ready-made ------------------------------------------------------------------------------------------------------------------------------------------
/** The ready-made rules, those that fit first: a tap adds one. */
function presetRows(ctx, b, st, depth) {
  const s = ctx.s, have = safe(() => R.rulesOf(s, b)) || [], l = PRESETS.map((p) => ({ p, fit: safe(() => R.presetFit(s, b, p)) || { ok: false, why: p.need } }));
  return [...l.filter((x) => x.fit.ok), ...l.filter((x) => !x.fit.ok)].map(({ p, fit }) => {
    const on = fit.ok && have.some((q) => same(q, fit.rule)), art = PRE_ART[p.id] || [null, 'gear'], own = fit.ok && typeof fit.rule.then.dst === 'number' ? s.bld[fit.rule.then.dst] : null;
    const name = p.id === 'keeproom' ? (fit.ok ? `${p.name} ${safe(() => R.valueWords(s, fit.rule.when[0].src, fit.rule.when[0].v)) || ''}` : t('modern.r.keeproom')) : p.name;   // ui-raw: a name and its number
    return row({ act: 'rule-preset', id: p.id, art: pic(own ? own.def : art[0], art[1]), name, sub: on ? t('modern.r.inUse') : fit.ok ? words(s, fit.rule) : fit.why, on, dim: !fit.ok, fn: () => { if (!fit.ok) ctx.toast(fit.why, 'bad'); else if (on) ctx.toast(t('modern.r.inUseTap')); else add(ctx, st, fit.rule, depth | 0); } });
  });
}
function openReady(ctx, b, st) { ctx.openSheet(t('modern.r.ready'), (el) => el.append(h('p.ec-note', { text: t('modern.r.readyNote') }), ...presetRows(ctx, b, st, 1)), { push: true, crumb: t('modern.r.ready'), detent: 'large' }); }

// ---- a setup's rule waits for its desk ---------------------------------------------------------------------------------------------------------------------
const PEND = 'ec2.modern.pend';
let waiting = null;
const seedOf = (s) => String(s.seed ?? '');
const load = () => { if (!waiting) waiting = safe(() => JSON.parse(localStorage.getItem(PEND) || '[]'), []) || []; if (!Array.isArray(waiting)) waiting = []; return waiting; };
const keep = () => { safe(() => localStorage.setItem(PEND, JSON.stringify(waiting.slice(-12)))); };
/** The desk is only planned: its rule is added by itself once the desk and what it works stand (on this device). */
export function addWhenBuilt(ctx, desk, preset, ids = []) { load().push([seedOf(ctx.s), desk, preset, ids]); keep(); tryPending(ctx); }
export function tryPending(ctx) {
  const s = ctx.s, l = load(), mine = l.filter((x) => Array.isArray(x) && x[0] === seedOf(s));
  if (!mine.length) return 0;
  let n = 0;
  for (const x of mine) {
    const b = s.bld[x[1]], drop = () => { const k = l.indexOf(x); if (k >= 0) l.splice(k, 1); keep(); };
    if (!b || b.def !== 'controldesk' || !(x[3] || []).every((id) => s.bld[id])) { drop(); continue; }   // taken away meanwhile
    if (b.st !== 'done' || !(x[3] || []).every((id) => s.bld[id].st === 'done')) continue;
    const fit = safe(() => R.presetFit(s, b, x[2]));
    if (!fit || !fit.ok) continue;
    drop();
    if ((safe(() => R.rulesOf(s, b)) || []).some((q) => same(q, fit.rule))) continue;
    n++;
    ctx.send({ t: 'rule', desk: b.id, rule: clean(fit.rule) }, null, true, (q) => { if (q && q.ok) ctx.toast(t('modern.r.auto', { rule: words(s, fit.rule) })); });
  }
  return n;
}
