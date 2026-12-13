// v0.9 WSH: named masterwork furniture (owner WSH; behind WORKSHOP2, js/game/core/flags.js).
//
// A piece of furniture crafted at Masterwork quality (q 4, the 'masterwork' event of work/bills.js) gets a name, "The
// {adj} {noun}" (js/data/workshops2.js MW_WORDS: the noun by the kind of piece), drawn from a hash of the seed, the
// stack id, the tick and the kind (no stream draw, so the rest of the game is untouched), the next adjective when the
// name is already taken. The piece keeps the name on the stack and, once placed, on the building (work/construct.js
// copies name and maker). Its record row in s.colony.wsh2.mw holds [name, kind, material, maker's name, day, decoration];
// the decoration is drawn from the hold's history like an engraving: a Chronicle line (the founding, a death, a raid
// thrown back, a tier, an artifact or masterwork), else a plain motif. A Chronicle line names the piece.
// Pure of everything but the record, the stack's name and the Chronicle; called from repair.js's events tap.

import { hash32 } from '../core/rand.js';
import { def } from '../core/content.js';
import { dayOf } from '../core/time.js';
import { addChron } from '../colony/chronicle.js';
import { WORKSHOP2, MW_WORDS } from '../../data/workshops2.js';

const lower = (t) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : '');
const colName = (s, id) => { for (const c of s.col) if (c.id === id) return c.name; return null; };
const fill = (t, a) => t.replace(/\{(\w+)\}/g, (m, k) => (a && a[k] !== undefined && a[k] !== null ? String(a[k]) : ''));

/** The noun of a piece by its kind. */
function nounOf(k, h) {
  const n = MW_WORDS.noun[k];
  return n || MW_WORDS.nounElse[h % MW_WORDS.nounElse.length];
}
/** A decoration from the hold's history (the last 40 fitting Chronicle lines), else a motif. */
export function decorationOf(s, h) {
  const fit = [];
  for (let j = (s.chron || []).length - 1; j >= 0 && fit.length < 40; j--) {
    const e = s.chron[j];
    const t = MW_WORDS.hist[e[2]];
    if (!t) continue;
    const txt = fill(t, e[3]).trim();
    if (txt && !/\{\w+\}/.test(txt) && !/^the memory of $/.test(txt)) fit.push(txt);
  }
  if (fit.length && h % 4 !== 0) return fit[(h >>> 3) % fit.length];
  return MW_WORDS.motif[(h >>> 5) % MW_WORDS.motif.length];
}
/** The name the piece would get (deterministic; skips names already in the record). */
export function masterworkName(s, itemId, k) {
  const h = hash32(s.seed, 'mw', itemId, s.tick, k);
  const taken = new Set(((s.colony.wsh2 && s.colony.wsh2.mw) || []).map((r) => r[0]));
  const A = MW_WORDS.adj, noun = nounOf(k, h);
  for (let j = 0; j < A.length; j++) {
    const name = `The ${A[(h + j) % A.length]} ${noun}`;
    if (!taken.has(name)) return name;
  }
  return `The ${A[h % A.length]} ${noun} ${(((s.colony.wsh2 && s.colony.wsh2.mw) || []).length + 1)}`;
}

/**
 * Name a masterwork piece of furniture (the stack itemId, made by colId). Needs the record (repair.js ensureRec).
 * @returns {string|null} the name, or null when the stack is not unnamed furniture of Masterwork quality or better
 */
export function nameMasterwork(s, rec, itemId, colId) {
  const it = itemId >= 0 ? s.items[itemId] : null;
  if (!it || it.name || (it.q | 0) < 4) return null;
  const d = def('item', it.k);
  if (!d || d.cat !== 'furniture') return null;
  const name = masterworkName(s, itemId, it.k);
  const h = hash32(s.seed, 'mwd', itemId, s.tick);
  const maker = colName(s, colId) || '';
  const row = [name, it.k, it.m || null, maker, dayOf(s.tick), decorationOf(s, h)];
  if (!Array.isArray(rec.mw)) rec.mw = [];
  rec.mw.push(row);
  if (rec.mw.length > WORKSHOP2.namedCap) rec.mw.splice(0, rec.mw.length - WORKSHOP2.namedCap);
  it.name = name;
  addChron(s, 'craft', 'wsh2_chron_named', { maker, item: lower(d.name), name });
  return name;
}

/** The record row of a named masterwork as an object, or null. */
export function masterworkOf(s, name) {
  if (!name) return null;
  const mw = (s.colony && s.colony.wsh2 && s.colony.wsh2.mw) || [];
  for (const r of mw) if (r[0] === name) return { name: r[0], k: r[1], m: r[2], maker: r[3], day: r[4], deco: r[5] };
  return null;
}
