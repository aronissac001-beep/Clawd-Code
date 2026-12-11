// v0.8 FARM: the animal sheet and the pen's breeding settings (docs/FEATURES-v08.md F5; owner FARM). Shown only while
// FARM2 is on (world/plants.js farm2On); the debug URL ?farm2=1 turns the rules on for that page (setFarm2), as tests do.
//   animalSheet     facts, then Role as a 44 pt segmented row (the roles the kind can take: None, Pet, Pack, Plough,
//                   Guard) and, for Pet and Pack, the colonist picker ("Pet of ..", "Walks with ..")
//   penBreeding     the pen card's Breed switch and cap stepper (command penCfg)
//   workingAnimals  the pets and working animals of the hold (rows that open their sheets)
// t-keys: farm2.roleHelp.*
// Commands: animalRole { animal, role, col?, zone? }, penCfg { zoneId, breed?, cap? } (animals/roles.js).
import { h, onTap, icon } from './kit.js';
import { def } from '../game/core/content.js';
import { t } from './strings.js';
import { farm2On, setFarm2, farmRec } from '../game/world/plants.js';
import { roleOf, roleRec, rolesFor } from '../game/animals/roles.js';
import { penBreed } from '../game/animals/pens.js';
import { isOld } from '../game/animals/breeding.js';
import { TICKS_PER_DAY } from '../game/core/time.js';

try { if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('farm2') === '1') setFarm2(true); } catch (_) { /* no location */ }

export const farmUiOn = () => farm2On();
const ROLE_LABEL = () => ({ none: t('farm2.roleNone'), pet: t('farm2.rolePet'), pack: t('farm2.rolePack'), plough: t('farm2.rolePlough'), guard: t('farm2.roleGuard') });
const kindName = (a) => (def('animal', a.kind) || { name: a.kind }).name;
const animName = (a) => a.name || kindName(a);
const colName = (s, id) => { const c = s.col.find((x) => x && x.id === id); return c ? c.name : '?'; };

/** Open the FARM animal sheet for animal a (the pen card and the list call it). */
export function openAnimalSheet(ctx, a) {
  const ui = {};   // kept between refreshes (the role waiting for its owner)
  ctx.openSheet(animName(a), (el) => animalSheet(el, ctx, a, ui), { subject: { kind: 'animal', id: a.id }, guide: 'animal.' + a.kind });
}

/** The animal sheet body: facts, the Role row and its owner or zone picker. ui: { pick } (the role waiting for an owner). */
export function animalSheet(el, ctx, a, ui = {}) {
  const s = ctx.s;
  const live = s.anim.find((x) => x.id === a.id);
  if (!live) { el.append(h('p.ec-note', { text: t('farm2.gone') })); return; }
  a = live;
  const role = roleOf(s, a), rec = roleRec(s, a.id), L = ROLE_LABEL();
  const facts = h('div.ec-facts');
  const row = (k, v) => facts.append(h('div.ec-fact', null, h('span', { text: k }), h('b', { text: v })));
  row(t('farm2.kind'), kindName(a));
  row(t('farm2.age'), t('farm2.days', { n: Math.floor((a.age | 0) / TICKS_PER_DAY) }) + (isOld(a) ? ' · ' + t('farm2.old') : ''));
  row(t('farm2.role'), role === 'pet' && rec ? t('farm2.petOf', { name: colName(s, rec.c) }) : role === 'pack' && rec ? t('farm2.walksWith', { name: colName(s, rec.c) })
    : role === 'plough' && rec ? t('farm2.ploughs', { zone: ((s.zones.find((z) => z.id === rec.z) || {}).name) || '?' }) : L[role]);
  if (a.tame && role === 'none') { const z = a.pen !== null ? s.zones.find((x) => x.id === a.pen) : null; row(t('farm2.pen'), z ? z.name : t('farm2.noPen')); }
  el.append(facts);
  if (!a.tame) { el.append(h('p.ec-note', { text: t('farm2.wildNote') })); return; }
  if (!farm2On()) { el.append(h('p.ec-note', { text: t('farm2.later') })); return; }
  const opts = rolesFor(a.kind);
  el.append(h('h3.ec-sub', { text: t('farm2.role') }));
  if (opts.length <= 1) { el.append(h('p.ec-note', { text: t('farm2.noRoles', { kind: kindName(a).toLowerCase() }) })); return; }
  const seg = h('div.ec-seg.ec-farm-roles', { role: 'radiogroup', 'aria-label': t('farm2.role') });
  const send = (cmd, msg) => { ctx.send(cmd, msg); ui.pick = null; ctx.refreshSheet(); };
  for (const r of opts) {
    const onNow = (ui.pick || role) === r;
    const b = h('button.ec-seg-b' + (onNow ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': onNow ? 'true' : 'false', 'data-act': 'farm-role-' + r, text: L[r] });
    onTap(b, () => {
      if (r === 'pet' || r === 'pack') { ui.pick = r; ctx.refreshSheet(); return; }   // needs an owner: the picker below
      send({ t: 'animalRole', animal: a.id, role: r }, r === 'none' ? t('farm2.toPen', { name: animName(a) }) : t('farm2.set', { name: animName(a), role: L[r].toLowerCase() }));
    });
    seg.append(b);
  }
  el.append(seg);
  el.append(h('p.ec-note', { text: t('farm2.roleHelp.' + (ui.pick || role)) }));
  if (ui.pick === 'pet' || ui.pick === 'pack') {
    el.append(h('h3.ec-sub', { text: ui.pick === 'pet' ? t('farm2.whoAdopts') : t('farm2.whichHauler') }));
    const list = h('div.ec-farm-owners', { role: 'list' });
    for (const c of s.col.filter((x) => x && !x.hp.dead).sort((p, q) => p.id - q.id)) {
      const cur = rec && rec.c === c.id && role === ui.pick;
      const b = h('button.ec-row' + (cur ? '.on' : ''), { type: 'button', 'data-act': 'farm-owner', 'data-col': String(c.id) },
        h('span.ec-row-n', { text: c.name }), h('span.ec-row-s', { text: cur ? t('farm2.current') : '' }));
      onTap(b, () => send({ t: 'animalRole', animal: a.id, role: ui.pick, col: c.id }, ui.pick === 'pet' ? t('farm2.adopted', { name: c.name.split(' ')[0], pet: animName(a) }) : t('farm2.packWith', { name: c.name.split(' ')[0], pet: animName(a) })));
      list.append(b);
    }
    el.append(list);
  }
}

/** The pen card's Breed switch and cap stepper (FARM2 on). */
export function penBreeding(el, ctx, z) {
  if (!farm2On()) return;
  const s = ctx.s, pb = penBreed(s, z.id), here = s.anim.filter((a) => a.tame && a.pen === z.id).length;
  el.append(h('h3.ec-sub', { text: t('farm2.breeding') }));
  const sw = h('button.ec-row.ec-toggle.ec-farm-breed', { type: 'button', role: 'switch', 'aria-checked': pb.breed ? 'true' : 'false', 'data-act': 'farm-breed' },
    h('span.ec-row-n', { text: t('farm2.breed') }), h('span.ec-row-s', { text: pb.breed ? t('farm2.breedOn') : t('farm2.breedOff') }));
  onTap(sw, () => { ctx.send({ t: 'penCfg', zoneId: z.id, breed: !pb.breed }); ctx.refreshSheet(); });
  el.append(sw);
  const setCap = (v) => { ctx.send({ t: 'penCfg', zoneId: z.id, cap: Math.max(0, Math.min(40, v)) }); ctx.refreshSheet(); };
  const minus = h('button.ec-ibtn.ec-farm-step', { type: 'button', 'data-act': 'farm-cap-minus', 'aria-label': t('farm2.capLower'), text: '-', disabled: pb.cap <= 0 });
  const plus = h('button.ec-ibtn.ec-farm-step', { type: 'button', 'data-act': 'farm-cap-plus', 'aria-label': t('farm2.capHigher'), text: '+', disabled: pb.cap >= 40 });
  onTap(minus, () => setCap(pb.cap - 1)); onTap(plus, () => setCap(pb.cap === 0 ? Math.max(1, here) : pb.cap + 1));
  el.append(h('div.ec-bill-line.ec-farm-cap', null, h('span', { text: pb.cap ? t('farm2.cap', { n: pb.cap, here }) : t('farm2.noCap', { here }) }), minus, plus));
}

/** Pets and working animals of the hold (FARM2 on): rows that open their sheets. */
export function workingAnimals(el, ctx) {
  if (!farm2On()) return;
  const s = ctx.s, F = farmRec(s), L = ROLE_LABEL();
  const ids = F && F.a ? Object.keys(F.a).map(Number).sort((p, q) => p - q) : [];
  const list = ids.map((id) => s.anim.find((a) => a.id === id)).filter(Boolean);
  el.append(h('h3.ec-sub', { text: t('farm2.working') }));
  if (!list.length) { el.append(h('p.ec-note', { text: t('farm2.noneWorking') })); return; }
  for (const a of list) {
    const r = roleRec(s, a.id);
    const sub = r.r === 'pet' ? t('farm2.petOf', { name: colName(s, r.c) }) : r.r === 'pack' ? t('farm2.walksWith', { name: colName(s, r.c) }) : L[r.r];
    const b = h('button.ec-row', { type: 'button', 'data-act': 'farm-animal', 'data-anim': String(a.id) }, h('span.ec-row-n', { text: animName(a) }), h('span.ec-row-s', { text: sub }));
    onTap(b, () => openAnimalSheet(ctx, a));
    el.append(b);
  }
}
void icon;
