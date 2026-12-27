// v0.8 MED: "Hold / Hospital" (docs/FEATURES-v08.md F2; owner MED). Reached from the Hold sheet's Overview (a row,
// holdui.js), so the card is two taps from the map: Hold, then Hospital. Read-only views of state; the one change is the
// Quarantine switch (a 44 pt button, command roomCfg). Shown only while MEDICINE2 is on (disease.js med2On); the debug
// URL ?medicine2=1 turns the rules on for this page (never saved).
// t-keys: med.*
import { h, onTap, icon } from './kit.js';
import { colonistThumb } from './thumbs.js';   // v0.8.7
import { t } from './strings.js';
import { med2On, setMedicine2, hospitalsView, kitsOf, isDoctor, dangerOf, illDef } from '../game/people/disease.js';
import { surgeryNeed, needsSetting } from '../game/people/health.js';
import { PART_IDS, FIX, SKILL_IDS, WORK_IDS } from '../game/core/schema.js';
import { TICKS_PER_DAY } from '../game/core/time.js';
import { PEOPLE } from '../game/people/defs.js';

try { if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('medicine2') === '1') setMedicine2(true); } catch (_) { /* no location */ }

/** Is the hospital card on (the Overview row and the colonist's medicine lines)? */
export const hospitalOn = () => med2On();
const PART_KEY = { head: 'med.part.head', torso: 'med.part.torso', larm: 'med.part.larm', rarm: 'med.part.rarm', lleg: 'med.part.lleg', rleg: 'med.part.rleg' };
export const partName = (pi) => t(PART_KEY[PART_IDS[pi]] || 'med.part.torso');

/** What a patient waits for, in a few words ("set left leg", "surgery: torso", "tending"), or null. */
export function waitingFor(p) {
  const k = surgeryNeed(p);
  if (k >= 0) return t('med.wait.surgery', { part: partName(p.hp.wounds[k].part) });
  if (needsSetting(p)) { const w = p.hp.wounds.find((x) => x.kind === 'fracture' && !x.set); return t('med.wait.set', { part: partName(w.part) }); }
  if (p.hp.illness) return t('med.wait.ill');
  if (p.hp.wounds.some((w) => w.tended === 0 || (w.infected | 0) > 0)) return t('med.wait.tend');
  return null;
}
/** The name of an illness as the hold knows it: "Sick (unknown)" until a doctor has seen it. */
export function illnessName(ill) {
  if (!ill) return '';
  if (med2On() && !ill.known) return t('med.unknown');
  const d = illDef(ill.id);
  return d ? d.name : ill.id;
}
/** The day of the illness (immunity grows immPerDay a day from 0). */
export const sickDay = (ill) => Math.floor((ill.imm | 0) / (FIX * Math.max(1, (illDef(ill.id) || { immPerDay: 20 }).immPerDay))) + 1;

/** Who tends the hurt: first = Care is their main work (priority 1 or 2), help = they do it when nothing else waits. */
function docsOf(s) {
  const w = WORK_IDS.indexOf('care'), all = s.col.filter((c) => !c.hp.dead && isDoctor(c)), first = all.filter((c) => c.prio[w] <= 2).length;
  return { first, help: all.length - first };
}
const docWord = (s) => { const d = docsOf(s); return d.help ? t('med.docsHelp', { n: d.first, m: d.help }) : String(d.first); };

export function openHospital(ctx) {
  ctx.openSheet(t('med.title'), (el) => hospitalPane(el, ctx), { push: true });
}

function toggle(ctx, hos, redraw) {
  const on = hos.quarantine;
  const b = h('button.ec-med-q' + (on ? '.on' : ''), { type: 'button', 'data-act': 'med-quarantine', 'data-room': String(hos.id), 'aria-pressed': on ? 'true' : 'false' },
    h('span', { text: on ? t('med.qOn') : t('med.qOff') }), h('i.ec-med-sw', { 'aria-hidden': 'true' }));
  onTap(b, () => {
    const r = ctx.send({ t: 'roomCfg', room: hos.id, quarantine: !on }, on ? t('med.qCleared') : t('med.qSet'));
    if (r && r.ok === false && ctx.toast && !r.asked) ctx.toast(String(r.reason || ''), 'bad');
    redraw();
  });
  return b;
}

export function hospitalPane(el, ctx) {
  const s = ctx.s;
  const draw = () => {
    el.textContent = '';
    const hs = hospitalsView(s), kits = kitsOf(s);
    const docs = docWord(s);
    const waiting = s.col.filter((c) => !c.hp.dead && waitingFor(c)).sort((a, b) => dangerOf(a, surgeryNeed) - dangerOf(b, surgeryNeed) || a.id - b.id);
    if (!hs.length) el.append(h('p.ec-note', { 'data-med': 'none', text: t('med.none') }));
    for (const hos of hs) {
      const card = h('div.ec-med-card', { 'data-med': 'hospital', 'data-room': String(hos.id) });
      card.append(h('b.ec-med-h', { text: t('med.head', { tier: hos.tier.charAt(0).toUpperCase() + hos.tier.slice(1), beds: hos.beds, tables: hos.tables }) }));
      card.append(h('div.ec-facts', null,
        h('div.ec-fact', null, h('span', { text: t('med.patients') }), h('b', { text: String(hos.patients.length) })),
        h('div.ec-fact', null, h('span', { text: t('med.doctors') }), h('b', { text: docs })),
        h('div.ec-fact', null, h('span', { text: t('med.kits') }), h('b', { text: String(kits.kits) })),
        h('div.ec-fact', null, h('span', { text: t('med.splints') }), h('b', { text: String(kits.splints) }))));
      card.append(toggle(ctx, hos, draw));
      card.append(h('p.ec-note', { text: hos.quarantine ? t('med.qNote') : t('med.qOffNote') }));
      el.append(card);
    }
    if (!hs.length) el.append(h('div.ec-facts', null,
      h('div.ec-fact', null, h('span', { text: t('med.doctors') }), h('b', { text: docs })),
      h('div.ec-fact', null, h('span', { text: t('med.kits') }), h('b', { text: String(kits.kits) }))));
    el.append(waiting.length ? h('h3.ec-sub', { text: t('med.waiting') }) : h('p.ec-note', { text: t('med.nobody') }));
    for (const p of waiting.slice(0, 12)) {
      // v0.8.7: the patient's face beside the row, and a chevron: it opens their Health tab
      const b = h('button.ec-row.ec-med-row', { type: 'button', 'data-act': 'med-patient', 'data-col': String(p.id), style: { display: 'flex', alignItems: 'center', gap: '10px' } },
        colonistThumb(p, 36, { s: ctx.s, inset: 0 }), h('span.ec-row-n', { text: t('med.waitRow', { name: p.name, what: waitingFor(p) }), style: { flex: '1 1 auto' } }),
        h('span', { html: icon('chev'), 'aria-hidden': 'true', style: { color: 'var(--brass-hi)', display: 'inline-flex' } }));
      onTap(b, () => { if (ctx.openColonist) { ctx.closeSheet && ctx.closeSheet(); ctx.openColonist(p.id, t('colonistui.health')); } });
      el.append(b);
    }
  };
  draw();
}

/** Colonist > Health with MEDICINE2 on: broken limbs and their setting, surgery, the illness (known or not), the doctor. */
export function medLines(el, ctx, c) {
  const hp = c.hp || {}, s = ctx && ctx.s;
  const rows = h('div.ec-med-list', { role: 'list', 'data-med': 'health' });
  for (const w of hp.wounds || []) {
    if (w.kind !== 'fracture') continue;
    const left = w.set ? Math.max(1, Math.ceil((PEOPLE.health.setDays * TICKS_PER_DAY - (w.age - (w.sa | 0))) / TICKS_PER_DAY)) : 0;
    rows.append(h('div.ec-thought.bad', { role: 'listitem', 'data-med': 'broken' }, h('span.ec-thought-n', { text: t('med.broken', { part: partName(w.part) }) }),
      h('span.ec-thought-w', { text: w.set ? t('med.setDays', { n: left }) : t('med.setWaiting') })));
  }
  const k = surgeryNeed(c);
  if (k >= 0) {
    const w = hp.wounds[k];
    rows.append(h('div.ec-thought.bad', { role: 'listitem', 'data-med': 'surgery' }, h('span.ec-thought-n', { text: t('med.needsSurgery', { part: partName(w.part) }) }),
      h('span.ec-thought-w', { text: w.ib ? t('med.inside') : (w.infected | 0) > 0 ? t('med.infected', { n: w.infected | 0 }) : String(w.dmg) })));
  }
  if (hp.crooked && hp.crooked.length) rows.append(h('p.ec-note', { text: t('med.crooked', { parts: hp.crooked.map(partName).join(', ') }) }));
  const ill = hp.illness;
  if (ill) {
    const d = illDef(ill.id);
    rows.append(h('div.ec-thought.bad', { role: 'listitem', 'data-med': ill.known ? 'ill' : 'unknown' }, h('span.ec-thought-n', { text: ill.known ? illnessName(ill) : t('med.unknownDay', { n: sickDay(ill) }) }),
      h('span.ec-thought-w', { text: ill.known ? t('med.sevImm', { sev: Math.round((ill.sev | 0) / FIX), imm: Math.round((ill.imm | 0) / FIX) }) : t('med.unseen') })));
    if (ill.known && d) rows.append(h('p.ec-note', { text: contagiousRow(d) ? t('med.spreads') : t('med.noSpread') }));
  }
  if (!rows.childNodes.length) return;
  el.append(h('h3.ec-sub', { text: t('med.medicine') }), rows);
  // the best doctor of the hold (Care work on), a 44 pt row to them
  let doc = null, lv = -1;
  const mi = SKILL_IDS.indexOf('medicine');
  if (s) for (const x of s.col) { if (x === c || x.hp.dead || !isDoctor(x)) continue; const l = x.sk[mi][0]; if (l > lv) { lv = l; doc = x; } }
  if (doc) {
    const b = h('button.ec-row.ec-med-row', { type: 'button', 'data-act': 'med-doctor', 'data-col': String(doc.id) }, h('span.ec-row-n', { text: t('med.doctor', { name: doc.name, n: lv }) }));
    onTap(b, () => { if (ctx.openColonist) ctx.openColonist(doc.id); });
    el.append(b);
  } else el.append(h('p.ec-note', { text: t('med.noDoctor') }));
}
const contagiousRow = (d) => (d.contagionPct | 0) > 0;
/** The Overview row of the Hold sheet: "Hospital: 2 waiting, 1 doctor" (warn while someone waits for surgery or a splint). */
export function hospitalRow(s) {
  const waiting = s.col.filter((c) => !c.hp.dead && waitingFor(c));
  const urgent = waiting.some((c) => dangerOf(c, surgeryNeed) <= 2);
  return { text: hospitalsView(s).length ? t('med.row', { n: waiting.length, d: docsOf(s).first }) : t('med.rowNone', { n: waiting.length }), tone: urgent ? 'warn' : null };
}
