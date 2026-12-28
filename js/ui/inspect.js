// v0.9.7 UX (UX2): Inspect, the tap-and-hold card of a tile (owner request: make the game easier to understand quickly).
// Long-press any tile (shell.js, while UX2 is on) and a compact card says, one line each:
//   what is here (a colonist, building, item, zone or the ground), the temperature and why (temperature.js roomTempInfo
//   through heat2text.js), the air and the fix (atmos2.js roomAirInfo / airAt through atmos2text.js), the water depth and
//   flow (fluids2.js waterAt through fluids2text.js), the light, the room and who is here; then ONE suggested action where
//   one applies (Build a brazier here, Add a chimney, Drain, Show water) and the long-press menu's own actions below it,
//   so nothing the old menu offered is lost.
//   inspectInfo(s, i)                 -> { tile: [x, y, z], rows: [{ k, text, tone? }], suggest: null | { id, label } }
//   openInspect(ctx, i, items)        the card (a medium sheet); items: the long-press menu's [[label, fn, act]]
//   peekLine(s, i)                    the peek card's extra line: "12 C, Cool · Smoky · Water 3/7" ('' when nothing)
// UI only: reads the colony, writes nothing; actions go through ctx (startTool, send, overlays).
// t-keys: ux2.in.* ux2.act.* ov.c.light.* heat2.comfort.* atm2.level.*

import { h, onTap, icon } from './kit.js';
import { t } from './strings.js';
import { W, PLANE, TER_NAMES, TILE } from '../game/core/grid.js';
import { def, structDef } from '../game/core/content.js';
import { tempAt } from '../game/world/terrain.js';
import { roomTempInfo, comfortOf } from '../game/world/temperature.js';
import { roomAirInfo } from '../game/world/atmos2.js';
import { waterAt } from '../game/world/fluids2.js';
import { roomTempLine, roomName } from './heat2text.js';
import { roomAirLine, airLine } from './atmos2text.js';
import { waterLine } from './fluids2text.js';
import { roomWord, bldName } from './peek.js';
import { zoneLabel, zoneWord } from './zonesui.js';
import { HEAT2 } from '../data/heat2.js';
import { FLU2 } from '../data/fluids2.js';
import { roofLine } from './roofui.js';   // v0.12.1
import { oreAtTile, oreUse, oreTitle, openMinerals } from './ores.js';   // v0.9.8 ORE

const COMFORT = () => (HEAT2 && HEAT2.comfort) || 14;
const tileXYZ = (i) => [i % W, ((i % PLANE) / W) | 0, (i / PLANE) | 0];
const safe = (fn, d = null) => { try { return fn(); } catch (_) { return d; } };
const colTile = (c) => ((c.z | 0) * PLANE) + Math.floor(c.y / TILE) * W + Math.floor(c.x / TILE);

/** What stands on tile i, in a few words. */
export function hereText(s, i) {
  const out = [];
  const b = s.rt && s.rt.occ ? s.rt.occ[i] : -1;
  if (b >= 0 && s.bld[b]) { const d = structDef(s.bld[b].def); if (d) out.push(safe(() => bldName(s.bld[b], d), d.name)); }
  const it = s.rt && s.rt.itemAt ? s.rt.itemAt[i] : -1;
  const im = it >= 0 && s.items ? s.items[it] : null;
  if (im) { const d = def('item', im.k); if (d) out.push(im.n > 1 ? `${d.name} x${im.n}` : d.name); }
  const zid = s.L.zone ? s.L.zone[i] : 0;
  // v0.9.7: a stockpile reads "Stockpile (All · Normal)", not just its filter and priority
  if (zid) { const z = s.zones.find((x) => x.id === zid); if (z) out.push(safe(() => (z.type === 'grow' || z.type === 'pen' || z.type === 'home' ? zoneLabel(z) : `${zoneWord(z.type)} (${zoneLabel(z)})`), '')); }
  if (!out.length) { const o = safe(() => oreAtTile(s, i), null); out.push(o ? oreTitle(o) : TER_NAMES[s.L.terrain[i]] || t('ux2.in.ground')); }   // v0.9.8: 'Iron ore', not 'Rock'
  return out.filter(Boolean).join(', ');
}

/** The people on tile i or in its room (names; four at most, then "and N more"). */
export function whoText(s, i) {
  const room = s.rt.room ? s.rt.room[i] | 0 : 0;
  const names = [];
  for (const c of s.col) {
    if (!c || (c.hp && c.hp.dead)) continue;
    const j = colTile(c);
    if (j === i || (room && s.rt.room[j] === room)) names.push(c.name);
  }
  if (!names.length) return '';
  return names.length > 4 ? t('ux2.in.whoMore', { list: names.slice(0, 4).join(', '), n: names.length - 4 }) : names.join(', ');
}

/** The Inspect card's facts for voxel i. */
export function inspectInfo(s, i) {
  const rows = [], room = s.rt.room ? s.rt.room[i] | 0 : 0;
  rows.push({ k: 'here', text: hereText(s, i) });
  // v0.9.8 ORE: a known ore or gem says what it is and what it is for, in plain words
  const oreN = safe(() => oreAtTile(s, i), null);
  if (oreN) rows.push({ k: 'rock', text: oreUse(oreN) });
  // temperature, and why
  const temp = safe(() => tempAt(s, i), null);
  const info = room ? safe(() => roomTempInfo(s, room)) : null;
  const tv = info ? info.temp : temp;
  if (tv !== null && tv !== undefined) {
    const comfort = info ? info.comfort : comfortOf(tv);
    const why = info ? safe(() => roomTempLine(s, room), '') : t('ux2.in.tempOpen');
    rows.push({ k: 'temp', text: t('ux2.in.temp', { c: tv, word: t('heat2.comfort.' + comfort) }), sub: why, tone: tv < COMFORT() ? 'cold' : tv > 30 ? 'hot' : '' });
  }
  // air, and the fix
  const air = room ? safe(() => roomAirInfo(s, room)) : null;
  let airTxt = air ? safe(() => roomAirLine(s, room), '') : safe(() => airLine(s, i), '');
  // v0.9.7: the Room row names the room, so the air line drops its "Storeroom: " lead
  { const rn = air ? safe(() => roomName(s, room), '') : ''; if (rn && airTxt.startsWith(rn + ': ')) { airTxt = airTxt.slice(rn.length + 2); airTxt = airTxt.charAt(0).toUpperCase() + airTxt.slice(1); } }
  if (airTxt) rows.push({ k: 'air', text: airTxt, tone: air && air.level !== 'clear' ? 'bad' : '' });
  // water
  const w = safe(() => waterAt(s, i), { depth: 0, kind: 'none' });
  const wTxt = safe(() => waterLine(s, i), '');
  if (wTxt) rows.push({ k: 'water', text: wTxt, tone: w.kind === 'magma' || w.depth >= 4 ? 'bad' : '' });
  // light
  const lt = s.rt.light ? s.rt.light[i] | 0 : 0;
  rows.push({ k: 'light', text: t('ux2.in.light', { word: t('ov.c.light.' + Math.min(4, lt + 1)) }) });
  // v0.12.1: what is over it
  const rf = safe(() => roofLine(s, i), '');
  if (rf) rows.push({ k: 'roof', text: rf });
  // room and people
  const rw = safe(() => roomWord(s, i));
  rows.push({ k: 'room', text: rw || t('ux2.in.noRoom') });
  const who = whoText(s, i);
  if (who) rows.push({ k: 'who', text: who });
  // one suggestion: water first, then smoke, then cold
  let suggest = null;
  if (w.kind === 'water' && w.depth >= 2) suggest = { id: 'drain' };
  else if (oreN) suggest = { id: 'minerals' };   // v0.9.8 ORE
  else if (air && air.level !== 'clear' && !air.chimney) suggest = { id: 'chimney' };
  else if (air && air.reason === 'damp') suggest = { id: 'brazier' };
  else if (tv !== null && tv !== undefined && tv < COMFORT() && (s.L.terrain && TER_NAMES[s.L.terrain[i]] !== undefined)) suggest = { id: 'brazier' };
  if (suggest) suggest.label = suggest.id === 'minerals' ? t('ore.min.open') : t('ux2.act.' + suggest.id);
  return { tile: tileXYZ(i), room, rows, suggest };
}

/** The Drain mark of a suggestion: the room's box, else 7 x 7 round the tile (within FLU2.drain.maxTiles). */
export function drainRect(s, i) {
  const [x, y, z] = tileXYZ(i), room = s.rt.room ? s.rt.room[i] | 0 : 0, r = room && s.rt.rooms ? s.rt.rooms[room] : null;
  const max = (FLU2 && FLU2.drain && FLU2.drain.maxTiles) || 1024;
  if (r && (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1) <= max) return { x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1, z };
  return { x0: Math.max(0, x - 3), y0: Math.max(0, y - 3), x1: Math.min(W - 1, x + 3), y1: y + 3, z };
}

/** Run a suggestion. */
export function runSuggest(ctx, id, i) {
  if (id === 'brazier') return ctx.startTool({ kind: 'place', def: 'brazier' });
  if (id === 'chimney') return ctx.startTool({ kind: 'place', def: 'chimney' });
  if (id === 'minerals') return openMinerals(ctx);   // v0.9.8 ORE
  if (id === 'drain') return ctx.send({ t: 'flu2', op: 'drain', rect: drainRect(ctx.s, i) }, t('ux2.act.drained'));
  return null;
}

const ROW_IC = { rock: 'pick', here: 'search', temp: 'ov.heat', air: 'ov.air', water: 'ov.water', light: 'ov.light', roof: 'ov.roof', room: 'ov.rooms', who: 'pop' };

/** The Inspect card: a medium sheet with the facts, one suggestion and the long-press menu's actions. */
export function openInspect(ctx, i, items = []) {
  const s = ctx.s, inf = inspectInfo(s, i), [x, y] = inf.tile;
  ctx.openSheet(t('ux2.in.title', { x, y }), (el) => {
    el.classList.add('ec-ux2-inspect');
    const list = h('dl.ec-ux2-in');
    for (const r of inf.rows) {
      list.append(h('div.ec-ux2-in-row' + (r.tone ? '.' + r.tone : ''), { 'data-row': r.k },
        h('dt', null, h('span', { html: icon(ROW_IC[r.k] || 'info'), 'aria-hidden': 'true' }), h('span', { text: r.k === 'rock' ? t('ore.in.k') : t('ux2.in.k.' + r.k) })),
        h('dd', null, h('span', { text: r.text }), r.sub ? h('small', { text: r.sub }) : null)));
    }
    el.append(list);
    const acts = h('div.ec-ux2-in-acts');
    if (inf.suggest) {
      const b = h('button.ec-act.ec-ux2-suggest', { type: 'button', 'data-act': 'inspect-' + inf.suggest.id, text: inf.suggest.label });
      onTap(b, () => { ctx.closeSheet(); runSuggest(ctx, inf.suggest.id, i); });
      acts.append(b);
    }
    for (const [label, fn, act] of items) {
      const b = h('button.ec-act', { type: 'button', 'data-act': act || 'ctx', text: label });
      onTap(b, () => { ctx.closeSheet(); fn(); });
      acts.append(b);
    }
    if (acts.childNodes.length) el.append(acts);
  }, { detent: 'medium' });
  return inf;
}

/** The peek card's extra line for tile i: temperature, air when not clear, water when there is some. */
export function peekLine(s, i) {
  if (!(i >= 0)) return '';
  const room = s.rt.room ? s.rt.room[i] | 0 : 0, parts = [];
  const info = room ? safe(() => roomTempInfo(s, room)) : null;
  const tv = info ? info.temp : safe(() => tempAt(s, i), null);
  if (tv !== null && tv !== undefined) parts.push(t('ux2.in.temp', { c: tv, word: t('heat2.comfort.' + (info ? info.comfort : comfortOf(tv))) }));
  const air = room ? safe(() => roomAirInfo(s, room)) : null;
  if (air && air.level !== 'clear') parts.push(t('atm2.level.' + air.level));
  else if (air && air.damp >= 60) parts.push(t('ux2.in.damp'));
  const w = safe(() => waterAt(s, i), { depth: 0, kind: 'none' });
  if (w.depth) parts.push(t(w.kind === 'magma' ? 'ux2.in.magmaShort' : 'ux2.in.waterShort', { d: w.depth }));
  return parts.join(' · ');
}
