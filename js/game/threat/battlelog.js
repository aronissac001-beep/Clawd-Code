// v0.9 CMB: battle reports (owner CMB; behind COMBAT2, js/game/threat/wear.js combat2On).
//
// A fight is a raid on the map that drew blood: the first blow between a colonist and one of its foes opens a battle
// record; when the raid leaves s.raids (raiders.js endRaid: repelled, fled or gone) battleStep closes it into a report:
// a short plain-words letter (kind 'minor', so the speed does not drop), a Chronicle line ('cmb2_chron') and a row in
// the Battles list (People > Squads, js/ui/battleui.js). Notes come from the sim as it happens:
//   noteBlow(s, att, def, part, dmg, side)  fight.js: a blow that landed (side 0 colonist on foe, 1 foe on colonist)
//   noteFled(s, foe)                         morale.js: a foe broke and ran
//   noteRout(s, col)                         morale.js: a colonist broke (a soldier fell back, a civilian fled)
//   noteBroke(s, col, k)                     fight.js: a piece of armour broke
//   BUS.kill                                 deaths on either side (kills by colonist)
// Saved state (plain JSON, made on the first blow with COMBAT2 on):
//   s.colony.battles2 = { v: 1, n: reports made, open: [Rec], list: [Report] (newest last, COMBAT2.report.keep), won: battles won (v0.9.4, optional) }
//   Rec = { r: raidId, inc, t0, fk: [[foeKind, n]], cols: [[colId, name]], blows: [[dmg, side, who, whom, part]],
//           wn: wounds on colonists, dead: [name], kills: [[colId, name, n]], fled, rt: [colId], broke: [[name, k]], loot, cap? (taken alive) }
//   Report = { id, day, inc, title, result, lines: [text] }
// Determinism: no stream draw; scans in s.raids, s.foes and id order.

import { BUS } from '../core/bus.js';
import { dayOf } from '../core/time.js';
import { PART_IDS } from '../core/schema.js';
import { def } from './defs.js';
import { sendLetter, fillText } from './letters.js';
import { addChron } from '../colony/chronicle.js';
import { addThought } from '../people/mood.js';
import { combat2On } from './wear.js';
import { COMBAT2, CMB2_WORDS as WD } from '../../data/combat2.js';
import { foeReportLine } from '../colony/knowsources.js';   // v0.9.9 SRC
import { ALCHF, ALCHF_WORDS } from '../../data/alchfight.js';   // v0.10.3 THROW

const R = COMBAT2.report;
/** The record, or null (never created by a read). */
export const battlesRec = (s) => (s && s.colony && s.colony.battles2) || null;
function ensure(s) {
  if (!s.colony.battles2 || typeof s.colony.battles2 !== 'object') s.colony.battles2 = { v: 1, n: 0, open: [], list: [] };
  return s.colony.battles2;
}
/** The battle reports, newest first (read only). */
export const battleReports = (s) => { const b = battlesRec(s); return b ? b.list.slice().reverse() : []; };
const raidOf = (s, id) => { for (const r of s.raids) if (r.id === id) return r; return null; };
export const foeName = (k) => { const d = def('raider', k); return ((d && d.name) || String(k).replace(/_/g, ' ')).toLowerCase(); };
const isCol = (e) => !!e && Array.isArray(e.sk);
const first = (n) => String(n).split(' ')[0];
/** A first name, or the whole name while another of `names` shares it. */
const called = (name, names) => (names.some((x) => x !== name && first(x) === first(name)) ? name : first(name));

/** The open record of a raid (made on demand). */
function recOf(s, raidId) {
  if (raidId === null || raidId === undefined) return null;
  const b = ensure(s);
  for (const r of b.open) if (r.r === raidId) return r;
  const raid = raidOf(s, raidId);
  const fk = [];
  if (raid) for (const f of s.foes) {
    if (f.raid !== raidId) continue;
    const e = fk.find((x) => x[0] === f.kind);
    if (e) e[1]++; else fk.push([f.kind, 1]);
  }
  const rec = { r: raidId, inc: raid ? raid.inc : null, t0: s.tick, fk, cols: [], blows: [], wn: 0, dead: [], kills: [], fled: 0, rt: [], broke: [], loot: 0 };
  b.open.push(rec);
  return rec;
}
const openRec = (s, raidId) => { const b = battlesRec(s); if (!b) return null; for (const r of b.open) if (r.r === raidId) return r; return null; };
function addCol(rec, col) { if (!rec.cols.some((x) => x[0] === col.id)) rec.cols.push([col.id, col.name]); }

/** A blow landed. side 0: colonist `att` on foe `dfd`; side 1: foe `att` on colonist `dfd`. */
export function noteBlow(s, att, dfd, part, dmg, side) {
  if (!combat2On()) return;
  const foe = side ? att : dfd, col = side ? dfd : att;
  const rec = recOf(s, foe.raid);
  if (!rec) return;
  addCol(rec, col);
  if (!rec.fk.some((x) => x[0] === foe.kind)) rec.fk.push([foe.kind, 1]);   // a foe that came late or fell at once
  if (side) rec.wn++;
  const fn = `the ${foeName(foe.kind)}`, cn = called(col.name, s.col.map((x) => x.name));
  const who = side ? fn : cn, whom = side ? cn : fn;
  const blow = [dmg | 0, side ? 1 : 0, who, whom, part === null || part === undefined ? -1 : part];
  // keep the hardest R.blows blows (ties: the first stays)
  let k = rec.blows.length;
  while (k > 0 && rec.blows[k - 1][0] < blow[0]) k--;
  if (k < R.blows) { rec.blows.splice(k, 0, blow); if (rec.blows.length > R.blows) rec.blows.length = R.blows; }
}
export function noteFled(s, foe) { if (!combat2On()) return; const rec = recOf(s, foe.raid); if (rec) rec.fled++; }
export function noteRout(s, col) {
  if (!combat2On()) return;
  const b = battlesRec(s);
  if (!b) return;
  for (const r of b.open) if (!r.rt.includes(col.id)) { r.rt.push(col.id); break; }
}
export function noteBroke(s, col, k, raidId) {
  if (!combat2On()) return;
  const rec = recOf(s, raidId);
  if (rec) rec.broke.push([col.name, k]);
}
/** v0.10.3 THROW: a mixture was used in this fight (Rec.mx [[name, n]], made with the first one). */
export function noteMix(s, raidId, name) {
  if (!combat2On()) return;
  const rec = recOf(s, raidId);
  if (!rec) return;
  if (!rec.mx) rec.mx = [];
  const e = rec.mx.find((x) => x[0] === name);
  if (e) e[1]++; else if (rec.mx.length < 12) rec.mx.push([name, 1]);
}
function onKill(s, victim, killer) {
  if (!combat2On() || !victim) return;
  if (isCol(victim)) {
    const b = battlesRec(s);
    let rec = killer && !isCol(killer) && killer.raid !== undefined ? openRec(s, killer.raid) : null;
    if (!rec && b) rec = b.open.find((r) => r.cols.some((x) => x[0] === victim.id)) || null;
    if (rec && !rec.dead.includes(victim.name)) rec.dead.push(victim.name);
    return;
  }
  if (victim.raid === undefined || victim.raid === null) return;
  if (!isCol(killer)) return;
  const rec = recOf(s, victim.raid);
  if (!rec) return;
  addCol(rec, killer);
  const e = rec.kills.find((x) => x[0] === killer.id);
  if (e) e[2]++; else rec.kills.push([killer.id, killer.name, 1]);
}
let hooked = false;
export function installBattleLog() { if (hooked && BUS.kill.includes(onKill)) return; hooked = true; if (!BUS.kill.includes(onKill)) BUS.kill.push(onKill); }

// ---- the report ---------------------------------------------------------------------------------------------------
const list = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
export const plural = (name, n) => (n === 1 ? `a ${name}` : `${n} ${/(s|sh|ch|x)$/.test(name) ? name + 'es' : name.endsWith('f') ? name.slice(0, -1) + 'ves' : name + 's'}`);
/** "3 reavers and a wolf". */
export const foesText = (rec) => (rec.fk.length ? list(rec.fk.map(([k, n]) => plural(foeName(k), n))) : 'raiders');
function resultOf(s, rec) {
  let res = 'ended';
  const h = s.st && s.st.history;
  if (h) for (let k = h.length - 1; k >= 0; k--) { const e = h[k]; if (e.inc === rec.inc && e.day >= dayOf(rec.t0)) { res = e.result; break; } }
  const total = rec.fk.reduce((a, x) => a + x[1], 0);
  if (res === 'repelled') return res;   // nobody got away, whoever ran
  if (rec.fled > 0 && rec.fled * 2 >= total) return 'routed';
  if (res === 'fled') return res;
  if (rec.dead.length && !rec.kills.length) return 'defeated';
  return res === 'ended' ? 'ended' : 'repelled';
}
/** The report's lines (plain words). */
export function reportLines(rec) {
  const out = [], all = [...rec.cols.map((x) => x[1]), ...rec.dead], nm = (n) => called(n, all);
  out.push(rec.cols.length ? fillText(WD.fought, { names: list(rec.cols.map((x) => nm(x[1]))) }) : WD.nobody);
  if (rec.dead.length) out.push(fillText(WD.dead, { names: list(rec.dead) }));
  if (rec.kills.length) out.push(fillText(WD.kills, { list: list(rec.kills.map((x) => `${nm(x[1])} ${x[2]}`)) }));
  if (rec.mx) out.push(fillText(ALCHF_WORDS.used, { list: list(rec.mx.slice().sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, ALCHF.report).map(([n, k]) => (k > 1 ? `${n} (${k})` : n))) }));   // v0.10.3
  if (rec.cap) out.push(fillText(WD.taken, { n: rec.cap }));
  if (rec.fled) out.push(fillText(WD.fled, { n: rec.fled }));
  if (rec.wn) out.push(fillText(WD.wounds, { n: rec.wn }));
  if (rec.broke.length) out.push(fillText(WD.broke, { list: list(rec.broke.map((x) => `${x[0].split(' ')[0]}'s ${((def('item', x[1]) || {}).name || x[1]).toLowerCase()}`)) }));
  if (rec.loot) out.push(fillText(WD.loot, { n: rec.loot }));
  for (const [dmg, , who, whom, part] of rec.blows) {
    const w = who.charAt(0).toUpperCase() + who.slice(1);
    out.push(part >= 0 ? fillText(WD.blow, { who: w, whom, part: WD.part[PART_IDS[part]], dmg }) : fillText(WD.hit, { who: w, whom, dmg }));
  }
  return out;
}
function close(s, b, rec) {
  const result = resultOf(s, rec);
  const lines = reportLines(rec);
  const learned = foeReportLine(s, rec.r);   // v0.9.9 SRC: what the hold learned from them
  if (learned) lines.push(learned);
  const title = fillText(WD.title, { foes: foesText(rec) });
  b.n++;
  const rep = { id: b.n, day: dayOf(s.tick), inc: rec.inc, title, result, lines };
  b.list.push(rep);
  if (result === 'repelled' || result === 'routed' || result === 'fled') b.won = (b.won | 0) + 1;   // v0.9.4 W9-SHIP: battles won (Goals)
  if (b.list.length > R.keep) b.list.splice(0, b.list.length - R.keep);
  sendLetter(s, 'minor', { title, text: `${WD.result[result] || WD.result.ended}.\n${lines.join('.\n')}.`, data: { k: 'cmb2Report', id: rep.id } });
  const tally = [rec.dead.length ? fillText(WD.dead, { names: list(rec.dead) }) : null, rec.kills.length ? fillText(WD.kills, { list: list(rec.kills.map((x) => `${called(x[1], rec.cols.map((y) => y[1]))} ${x[2]}`)) }) : null].filter(Boolean).join('. ');
  addChron(s, 'raid', 'cmb2_chron', { foes: foesText(rec), result: (WD.result[result] || WD.result.ended).toLowerCase(), tally: tally ? tally + '.' : '' });
  // those who fought and held feel it
  for (const [id] of rec.cols) {
    const c = s.col.find((x) => x.id === id);
    if (c && !c.hp.dead && !rec.rt.includes(id)) addThought(s, c, 'cmb2_held');
  }
}
/** Close every open record whose raid has left the map; keep the loot count of the rest current. */
export function battleStep(s) {
  const b = battlesRec(s);
  if (!b || !b.open.length) return;
  for (const rec of b.open.slice()) {
    const raid = raidOf(s, rec.r);
    if (raid && raid.stage !== 'ended') {
      const live = s.st.live && s.st.live[String(rec.r)];
      if (live && live.loot) rec.loot = live.loot.length;
      if (live && live.captives) rec.cap = live.captives.length;
      continue;
    }
    b.open.splice(b.open.indexOf(rec), 1);
    close(s, b, rec);
  }
}
