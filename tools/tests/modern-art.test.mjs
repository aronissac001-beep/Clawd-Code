// v0.11.0 MART: the first electric age as it is drawn and heard (js/engine/art/modern.js, js/engine/art/goods.js,
// js/engine/render/modernfx.js, js/engine/audio/machines.js). No browser: the canvas is a small raster stub that really holds
// its pixels, so outlines can be compared, and it counts what is drawn to the screen. Rooms use the hold's own rules where the
// state matters (current.js) and stand-ins with the documented reads where only the picture does.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const HEX = new Map();
const rgb = (c) => { let v = HEX.get(c); if (!v) { const h = /^#([0-9a-f]{6})/i.exec(c || ''); HEX.set(c, (v = h ? [parseInt(h[1].slice(0, 2), 16), parseInt(h[1].slice(2, 4), 16), parseInt(h[1].slice(4, 6), 16)] : [1, 1, 1])); } return v; };
const COUNT = { draw: 0, fill: 0, at: null };
/** A canvas context that keeps its pixels (fillRect, getImageData, putImageData); on a screen, buf is null and calls are only counted. */
function raster(c, screen = false) {
  let buf = null, bw = 0, bh = 0;
  const px = () => { if (!buf || bw !== c.width || bh !== c.height) { bw = c.width; bh = c.height; buf = new Uint8ClampedArray(bw * bh * 4); } return buf; };
  const own = {
    canvas: c, globalAlpha: 1, fillStyle: '#000000',
    fillRect(x, y, w, h) {
      if (screen) { COUNT.fill++; return; }
      const d = px(), [r, g, b] = rgb(this.fillStyle), a = Math.round(255 * this.globalAlpha);
      for (let j = Math.max(0, y | 0); j < Math.min(bh, (y | 0) + h); j++) for (let i = Math.max(0, x | 0); i < Math.min(bw, (x | 0) + w); i++) { const k = (j * bw + i) * 4; d[k] = r; d[k + 1] = g; d[k + 2] = b; d[k + 3] = a; }
    },
    clearRect() { if (!screen) px().fill(0); },
    getImageData(x, y, w, h) { return { width: w, height: h, data: Uint8ClampedArray.from(px()) }; },
    createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData(im) { px().set(im.data); },
    drawImage(im, x, y) { if (screen) { COUNT.draw++; if (COUNT.at) COUNT.at.push([Math.round(x), Math.round(y)]); } },
  };
  return new Proxy(own, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
}
globalThis.document = { createElement: () => { const c = { width: 300, height: 150 }; let g = null; c.getContext = () => g || (g = raster(c)); return c; } };
const read = (sp) => sp.c.getContext('2d').getImageData(0, 0, sp.c.width, sp.c.height).data;
const pic = (sp) => sp.c.width + ':' + Buffer.from(read(sp)).toString('base64');
const shape = (sp) => { const d = read(sp); let o = sp.c.width + ':'; for (let i = 3; i < d.length; i += 4) o += d[i] > 40 ? 1 : 0; return o; };
const bits = (px) => px.map((c) => (c ? 1 : 0)).join('');

const { installSim } = await import('../../js/game/core/setup.js');
const { createColony, initRuntime, stateHash } = await import('../../js/game/core/state.js');
const GR = await import('../../js/game/core/grid.js');
const { idx, TER, TILE: T } = GR;
const { all, def } = await import('../../js/game/core/content.js');
const { addBuilding } = await import('../../js/game/core/apply.js');
const { applyCommand } = await import('../../js/game/core/commands.js');
const { completeBuilding } = await import('../../js/game/work/construct.js');
const { grantTech } = await import('../../js/game/colony/research.js');
const { newZone } = await import('../../js/game/core/schema.js');
const { spawn } = await import('../../js/game/work/items.js');
const { emit, dispatch } = await import('../../js/game/core/events.js');
const { ELECTRIC } = await import('../../js/data/modern.js');
const P = await import('../../js/game/world/power.js');
const C = await import('../../js/game/world/current.js');
const M = await import('../../js/engine/art/modern.js');
const X = await import('../../js/engine/render/modernfx.js');
const KIT = await import('../../js/engine/art/index.js');
const { ART } = await import('../../js/engine/art/keys.js');
const { TECH_ICONS } = await import('../../js/engine/art/techicons.js');
const { GOOD_ART } = await import('../../js/engine/art/goods.js');
const { iconBits, ICON_NAMES } = await import('../../js/ui/icons.js');
const { SFX_NAMES } = await import('../../js/engine/audio.js');
const AU = await import('../../js/engine/audio/machines.js');
installSim({ stage: '2', reset: true });

const LOOK = M.MODERN_STRUCTS.map(([id, , , w, h]) => ({ id, W: w * 16, H: h * 16 }));
const NAMES = ['dynamo', 'accumulator', 'heater', 'chiller', 'growlamp', 'compressor', 'controldesk', 'sprayer', 'arctower'];
const TOPV = { dynamo: 1, accumulator: 6, heater: 2, chiller: 2, growlamp: 1, compressor: 1, controldesk: 1, sprayer: 1, arctower: 2 };
const spr = (id, o = {}) => { const l = LOOK.find((q) => q.id === id), t = (o.rot | 0) & 1; return M.modernSprite(id, t ? l.H : l.W, t ? l.W : l.H, { v: 0, n: 0, rot: 0, hurt: false, ...o }); };

const Z = 3;
/** 64 x 64 x 5, grass on level Z, every technology known, copper and brass in a stockpile: as in current.test.mjs. */
function scene() {
  const s = createColony('MART', { w: 64, d: 5, zS: Z });
  s.L.fluid = new Uint8Array(GR.N);
  for (let i = 0; i < GR.N; i++) { const z = (i / GR.PLANE) | 0; s.L.terrain[i] = z < Z ? TER.ROCK : z === Z ? TER.GRASS : TER.AIR; }
  s.colony.centre = { x: 32, y: 32, z: Z };
  for (const t of all('tech')) grantTech(s, t.id);
  s.zones.push(newZone(1, 'stockpile'));
  for (let y = 1; y < 6; y++) for (let x = 1; x < 24; x++) s.L.zone[idx(x, y, Z)] = 1;
  initRuntime(s); s.tick = 1;
  spawn(s, 'ingot', 'copper', 0, 200, 2, 2, { z: Z }); spawn(s, 'brass', null, 0, 60, 18, 3, { z: Z });
  return s;
}
const put = (s, id, x, y, rot = 0) => { const b = addBuilding(s, id, x, y, rot, null, { z: Z }); completeBuilding(s, b); return b; };
/** Do it; machines that stand side by side may have been wired as they were built. */
const cmd = (s, c) => { const r = applyCommand(s, c); assert.ok(r.ok || (c.t === 'wire' && /one wire already/.test(r.reason)), `${c.t}: ${r.reason}`); };
const entry = new Map();
KIT.installKit((k, e) => entry.set(k, e), () => {}, { state: () => NOW.s });
const NOW = { s: null, t: 1 };
const g = raster({ width: 390, height: 664 }, true);
const ALL = { x0: 0, y0: 0, x1: 64 * T, y1: 64 * T, z: 1 }, FAR = { x0: 50 * T, y0: 50 * T, x1: 60 * T, y1: 60 * T, z: 1 };
/** One frame of the renderer's order: under, the buildings in view, over, dark. */
function frame(s, o = {}) {
  NOW.s = s; NOW.t += o.dt || 1 / 30; if (!o.held) s.tick++;
  const ctx = { time: NOW.t, alpha: 0, reduceMotion: !!o.still, lvl: Z, scale: 1, state: s, select: null, depth: o.depth || null }, v = o.view || ALL, d0 = COUNT.draw + COUNT.fill;
  X.drawModernUnder(g, s, v, ctx);
  for (const b of s.bld) { if (!b || b.st !== 'done' || b.x * T < v.x0 || b.x * T > v.x1 || b.y * T < v.y0 || b.y * T > v.y1) continue; const e = entry.get(def('structure', b.def).art) || entry.get(b.def); if (e && e.draw) e.draw(g, b, ctx, s); }
  X.drawModernOver(g, s, v, ctx); X.drawModernDark(g, s, v, ctx, () => o.light ?? 3);
  return { n: COUNT.draw + COUNT.fill - d0, st: { ...X.modernStats() }, shown: M.SHOWN.n };
}

test('the nine machines of the data each have a look, an art key and a picture; no two are alike', () => {
  assert.deepEqual([...LOOK.map((l) => l.id)].sort(), [...NAMES].sort());
  for (const id of NAMES) {
    const d = def('structure', id); assert.ok(d, id); assert.ok(ART[d.art], d.art);
    assert.equal(M.modernLook(id), id); assert.ok(entry.get(d.art) || entry.get(id), id + ' is drawn by the kit');
    assert.ok(shape(spr(id)).includes('1'), id);
  }
  assert.equal(new Set(NAMES.map((id) => shape(spr(id)))).size, NAMES.length, 'by outline');
  assert.equal(M.modernLook('wall'), null);
});

test('states, turns and damage: dark, at work and hurt all differ, a level shows, and the four turns are four pictures', () => {
  for (const id of NAMES) {
    const V = Array.from({ length: TOPV[id] + 1 }, (_, v) => pic(spr(id, { v })));
    if (id !== 'sprayer') assert.equal(new Set(V).size, V.length, id + ': every level its own picture');   // a sprayer's work is its mist
    for (let rot = 0; rot < 4; rot++) assert.notEqual(pic(spr(id, { v: TOPV[id], rot })), pic(spr(id, { v: TOPV[id], rot, hurt: true })), `${id} ${rot}: damage shows`);
    const turns = new Set([0, 1, 2, 3].map((rot) => pic(spr(id, { v: TOPV[id], rot }))));
    const want = def('structure', id).rot === false ? 1 : id === 'growlamp' ? 1 : id === 'arctower' ? 2 : 4;
    assert.ok(turns.size >= want, `${id}: ${turns.size} turns of ${want}`);
  }
  for (const id of ['dynamo', 'compressor']) { assert.ok(new Set([0, 1, 2, 3].map((n) => pic(spr(id, { v: 1, n })))).size > 1, id + ' moves'); }
  const mo = [[0, 0, false], [1, 0, false], [1, 1, false], [1, 0, true]].map((a) => pic(M.motorSprite(...a)));
  assert.equal(new Set(mo).size, 4, 'a motor: still, running, turning, on the other corner'); assert.notEqual(mo[1], pic(M.motorSprite(1, 0, false, true)));
});

test('wire: sixteen joints, thin enough to hide nothing, knobs on the bends, dull when dead', () => {
  const S = Array.from({ length: 15 }, (_, k) => shape(M.wireSprite(k + 1, false, 1)));
  assert.equal(new Set(S).size, 15);
  for (const m of [5, 10, 15]) { const n = [...shape(M.wireSprite(m, true, 1)).split(':')[1]].filter((c) => c === '1').length; assert.ok(n > 8 && n < 90, `mask ${m} covers ${n} of 256`); }
  assert.notEqual(pic(M.wireSprite(5, false, 1)), pic(M.wireSprite(5, false, 0)));
  assert.notEqual(shape(M.wireSprite(5, true, 1)), shape(M.wireSprite(5, false, 1)));
});

test('icons: eight technologies, five aspects and the canister, all apart by outline', () => {
  const ids = Object.keys(TECH_ICONS), rowsOf = (id) => TECH_ICONS[id].join('|').replace(/[^.|]/g, '#');
  for (const id of ['electricity', 'motors', 'growlamps', 'compressedair', 'refrigeration', 'automatic', 'chemistry', 'arcworks']) {
    assert.ok(ids.includes(id), id); assert.equal(TECH_ICONS[id].length, 9); assert.ok(TECH_ICONS[id].every((r) => r.length === 9), id);
    for (const o of ids) if (o !== id) assert.notEqual(rowsOf(id), rowsOf(o), `${id} and ${o}`);
  }
  const al = ICON_NAMES.filter((n) => n.startsWith('asp.') || n.startsWith('base.') || n.startsWith('alch.'));
  const key = (n) => iconBits(n).join(','); assert.equal(new Set(al.map(key)).size, al.length, 'aspects, bases and deliveries');
});

test('every item kind has a picture of its own, and no two kinds share an outline', () => {
  const kinds = all('item').map((d) => d.id), by = new Map();
  for (const k of kinds) { const key = KIT.itemKeyOf(k); assert.notEqual(k !== 'stone' && key, 'item.stone', k); by.set(key, [...(by.get(key) || []), k]); }
  assert.deepEqual([...by.values()].filter((l) => l.length > 1), [], 'one key, one kind');
  for (const k of ['honey', 'herbs', 'dimroot', 'salt', 'canister']) assert.ok(kinds.includes(k) && KIT.itemKeyOf(k), k);
  const same = new Map();
  for (const k of Object.keys(GOOD_ART)) { const q = shape(KIT.kitSprite ? KIT.kitSprite(KIT.itemKeyOf(k), 2, { mat: null, n: 2 }) : null); same.set(q, [...(same.get(q) || []), k]); }
  assert.deepEqual([...same.values()].filter((l) => l.length > 1), []);
});

test('what a machine shows comes from the hold: current, the jars, a motor, a wire on a wall, and the way the current runs', () => {
  const s = scene(), bo = put(s, 'boiler', 10, 10); bo.steam = { fuel: 48, lit: 1, p: 0, warn: -1 };
  put(s, 'gearbox', 12, 10); const d = put(s, 'dynamo', 13, 10), h = put(s, 'heater', 18, 10), a = put(s, 'accumulator', 13, 14), saw = put(s, 'poweredbellows', 22, 10);
  put(s, 'wall', 16, 10); P.markPowerDirty(s);
  assert.equal(M.stateOf(s, h).v, 0, 'no wire, no glow');
  cmd(s, { t: 'wire', a: d.id, b: h.id }); cmd(s, { t: 'wire', a: a.id, b: d.id }); cmd(s, { t: 'motor', id: saw.id, on: true }); cmd(s, { t: 'wire', a: h.id, b: saw.id });
  for (let k = 0; k < 400; k++) { s.tick++; C.currentSystem(s); }
  const before = stateHash(s), f = frame(s);
  assert.ok(M.stateOf(s, d).v > 0, 'the dynamo glows'); assert.equal(M.stateOf(s, a).v > 0, C.storedIn(s, a).stored > 0, 'the jars show what they hold');
  assert.ok(M.fitted(s).has(saw.id), 'the motor is seen'); assert.ok(f.st.wires > 4 && f.shown >= 3);
  const W = M.wiresOf(s, Z), wall = [...W.by.values()].filter((q) => q.wall);
  assert.ok(wall.length >= 1, 'a wire over a wall is the wall\'s to draw');
  const far = new Map([[d.id, 0]]); for (let k = 0; k < 9; k++) for (const w of W.list) for (const [i, j] of [[w.a, w.b], [w.b, w.a]]) if (far.has(i) && !far.has(j)) far.set(j, far.get(i) + 1);
  assert.ok([h, a, saw].every((b) => far.has(b.id)), 'one circuit');
  for (const w of W.list) assert.equal(w.flow, Math.sign(far.get(w.b) - far.get(w.a)), 'away from the dynamo');
  assert.ok(X.drawCurrent(g, ALL) > 3); assert.equal(X.drawCurrent(g, FAR), 0);
  assert.equal(X.drawCurrent(g, ALL, [...W.by.values()].map((q) => ({ x: q.x * T + 16, y: q.y * T + 30 }))), 0, 'no bead over a label');
  s.tick--; assert.equal(stateHash(s), before, 'drawing writes nothing to the hold');
  h.hp = 1; assert.equal(M.stateOf(s, h).hurt, true);
});

test('the lit parts of a machine, drawn again in the dark, are cut by whoever stands in front of it', () => {
  const s = scene(), bo = put(s, 'boiler', 10, 10); bo.steam = { fuel: 48, lit: 1, p: 0, warn: -1 };
  put(s, 'gearbox', 12, 10); const d = put(s, 'dynamo', 13, 10); put(s, 'heater', 18, 10); P.markPowerDirty(s);
  cmd(s, { t: 'wire', a: d.id, b: s.bld.at(-1).id });
  for (let k = 0; k < 400; k++) { s.tick++; C.currentSystem(s); }
  const box = raster({ width: 64, height: 64 }, true), asked = [], closed = [];
  const depth = (front) => ({ placeOf: (b) => b.id, covered: (j) => { asked.push(j); return front; }, open: () => box, close: (to, k) => closed.push([to === g, k]) });
  frame(s, { light: 0, depth: depth(-1) });
  assert.ok(asked.includes(d.id), 'the dynamo asks what stands in front of it'); assert.equal(closed.length, 0, 'nobody there: straight on the picture');
  frame(s, { light: 0, depth: depth(7) });
  assert.ok(closed.length >= 1 && closed.every(([to, k]) => to && k === 7), 'somebody there: first cut, then on the picture');
});

test('off screen: nothing drawn; an unpowered hold is still and dark', () => {
  const s = scene(); put(s, 'growlamp', 10, 10); put(s, 'heater', 12, 10); put(s, 'arctower', 14, 10);
  for (let k = 0; k < 5; k++) { const f = frame(s, { light: 0 }); assert.deepEqual([f.st.lamps, f.st.glows, f.st.arcs, f.st.mist], [0, 0, 0, 0]); }
  assert.equal(frame(s, { view: FAR }).n, 0);
});

test('one clock: turns and beads go with the sim, stand when it is paused and under Reduce motion', () => {
  const s = scene(); put(s, 'heater', 10, 10); frame(s);
  const at = () => M.turnOf(1, 0) + ':' + M.modernClock({ time: NOW.t }, s).now.toFixed(4);
  const go = (n, o) => { const seen = new Set(); for (let k = 0; k < n; k++) { frame(s, o); seen.add(at()); } return seen.size; };
  assert.ok(go(30) > 20); go(20, { held: true }); assert.equal(go(30, { held: true }), 1, 'paused');
  assert.ok(go(10) > 5); go(2, { still: true }); assert.equal(go(30, { still: true }), 1, 'Reduce motion'); assert.equal(M.turnOf(1, 0), 0);
});

test('an arc: seen from the tower to each it strikes, heard once, gone in half a second, and never on another level or off screen', () => {
  const s = scene(), b = put(s, 'arctower', 10, 10), strike = (data) => { emit(s, 'arc', data); dispatch(s); }; frame(s); AU.MV.cue.length = 0;
  strike({ b: b.id, pts: [[13 * T, 10 * T, Z], [15 * T, 11 * T, Z]] });
  const f = frame(s); assert.equal(f.st.arcs, 1); frame(s);
  assert.equal(AU.MV.cue.filter((q) => q.k === 'arcspark').length, 1);
  let n = 0; while (frame(s).st.arcs && n++ < 60); assert.ok(n > 4 && n < 20, `${n} frames`);
  strike({ b: b.id, pts: [[13 * T, 10 * T, Z]] }); assert.equal(frame(s, { view: FAR }).st.arcs, 0);
  strike({ b: b.id, pts: [[13 * T, 10 * T, Z]] }); for (let k = 0; k < 16; k++) frame(s, { still: true }); assert.equal(frame(s, { still: true }).st.arcs, 0, 'one still picture for a moment');
});

test('mist takes the mixture\'s colours and stays in its room; a cold room whitens; a lamp lights its fields', () => {
  const s = scene(), sp = put(s, 'sprayer', 10, 10, 1), l = put(s, 'growlamp', 20, 20); let on = true;
  M.bindModern({ current: { currentOf: () => 100, wires: () => [], circuitOf: () => null }, climate: { lampTiles: () => [idx(20, 19, Z), idx(21, 20, Z)], needPct: () => 100 }, chem: { loadOf: () => ({ key: 'water+frost', pct: 50 }), sprayState: () => ({ on }) } });
  try {
    AU.MV.cue.length = 0; on = false; frame(s, { dt: 1 }); on = true;
    const f = frame(s, { dt: 1 }); assert.ok(f.st.mist > 5); assert.equal(f.st.lamps, 1); assert.equal(M.stateOf(s, sp).col, 'water+frost'); assert.equal(M.stateOf(s, l).v, 1);
    assert.equal(AU.MV.cue.filter((q) => q.k === 'sprayhiss').length, 1);
    on = false; assert.equal(frame(s, { dt: 1 }).st.mist, 0);
  } finally { M.bindModern(); }
  for (const how of [0, 1, 2, 3]) assert.notEqual(pic(M.frostSprite(how, 1, 0)), pic(M.frostSprite(how, 2, 0)), 'hard frost is thicker');
});

test('the voices: known to the engine, quiet, capped, and nothing sounds when muted, saving battery or empty', () => {
  for (const k of AU.MODERN_SFX) assert.ok(SFX_NAMES.includes(k), k);
  assert.deepEqual([AU.humTarget(0), AU.chuffTarget(0)], [0, 0]);
  for (const n of [0.2, 1, 5, 60]) { assert.ok(AU.humTarget(n) > 0 && AU.humTarget(n) <= 0.05); assert.ok(AU.chuffTarget(n) > 0 && AU.chuffTarget(n) <= 0.05); }
  assert.ok(AU.chuffRate(1) > AU.chuffRate(0.2) && AU.chuffRate(9) < 1.3);
  const peaks = [], eng = { osc: (...a) => peaks.push(a[6]), noiseBurst: (...a) => peaks.push(a[3]) };
  for (const k of AU.MODERN_SFX) assert.ok(AU.modernVoice(eng, k, null, 0) > 0.1, k);
  assert.ok(Math.max(...peaks) <= 0.3); assert.equal(AU.modernVoice(eng, 'bell', null, 0), 0);
  let made = 0, now = 0; const node = () => ({ connect() {}, disconnect() {}, start() { made++; }, stop() {}, gain: { value: 0, setTargetAtTime() {} }, pan: { setTargetAtTime() {} }, playbackRate: { setTargetAtTime() {} } });
  const ctx = { get currentTime() { return (now += 0.5); }, createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }), createBufferSource: node, createGain: node, createStereoPanner: node };
  const E = (o) => ({ ready: true, muted: false, sfxBus: {}, ctx, play() {}, ...o }), hear = (e, saver) => { AU.DV.hum = 2; AU.DV.hx = 200; AU.DV.chuff = 1; AU.DV.cx = 100; AU.DV.top = 1; const m = made; AU.modernSound.tick(e, ALL, saver); return made - m; };
  assert.equal(hear(E({ muted: true }), false), 0); assert.equal(hear(E(), true), 0, 'Battery saver');
  assert.equal(hear(E(), false), 2, 'one hum and one chuff'); assert.equal(hear(E(), false), 0, 'and no more, however many machines');
  assert.deepEqual([AU.DV.hum, AU.DV.chuff], [0, 0], 'read once');
});

test('every row of the Build menu draws itself, planned, half built and finished, whatever row it shares its key with', () => {
  const s = scene(), ctx = { time: 1, alpha: 0, reduceMotion: false, lvl: Z, scale: 1, state: s, select: null };
  NOW.s = s;
  for (const d of all('structure')) {
    const e = entry.get(d.art) || entry.get(d.id); if (!e || !e.draw) continue;
    for (const st of ['bp', 'frame', 'done']) {
      const b = addBuilding(s, d.id, 30, 30, 0, null, { z: Z, st }), n = COUNT.draw + COUNT.fill;
      assert.doesNotThrow(() => e.draw(g, b, ctx, s), `${d.id} ${st}`);
      if (st === 'done' && d.id === 'panel_wall') assert.ok(COUNT.draw + COUNT.fill > n, 'a panelled wall is seen');
      s.bld[b.id] = null; s.rt.occ[idx(30, 30, Z)] = -1;
    }
  }
});
