// The slow half of medicine: setting bones, tying off what bleeds inside, growing the dead back, and chasing whatever
// is going round. A medic works from what their own analyser told them; a patient from what hurts.
import { claim, duty, taken } from './jobs.ts';
import { supplier } from './craft.ts';
import { splicer } from './genes.ts';
import type { Offer } from './jobs.ts';
import type { Mind } from './mind.ts';
import { beat, busy, dist, lying, pick, fetch, find, free, go, goTo, has, hold, part, pause, reach, seeing, stow, stowAll } from './tasks.ts';
import type { Task } from './tasks.ts';
import { T } from './types.ts';

/** What each is called when it is lying about. */
export const LIMB: Record<string, string> = { 'left arm': 'LeftArm', 'right arm': 'RightArm', 'left leg': 'LeftLeg', 'right leg': 'RightLeg' };
const KNIFE = /^Scalpel/, TOOL: [RegExp, RegExp, string][] = [[/scalpel/, KNIFE, 'a scalpel'], [/retractor/, /^Retractor$/, 'a retractor'], [/hemostat/, /^Hemostat$/, 'a hemostat'], [/a saw/, /^Saw/, 'a saw'], [/cautery/, /^Cautery$/, 'a cautery']];
const PARTS: Record<string, string> = { heart: 'OrganHeart', lungs: 'OrganLungs', liver: 'OrganLiver', eyes: 'OrganEyes' };
/** What the analyser said, kept for later. */
export function chart(m: Mind, who: string, p: any) {
  const dead = ((p.sore ?? []) as string[]).map((s) => /^(Failed|Missing) (.+)$/.exec(s)?.[2]).find(Boolean), fd = m.mem.has('case', who, 'organ', 0); if (dead) m.mem.note('case', { who, what: 'organ', s: dead, x: m.f.x, y: m.f.y, area: m.area, src: 'saw' }); else if (fd) m.mem.drop(fd);
  for (const s of ((p.sore ?? []) as string[]).filter((q) => !/^(Failed|Missing) /.test(q))) m.mem.note('case', { who, what: /inside/.test(s) ? 'vein' : 'bone', s: s.toLowerCase(), x: m.f.x, y: m.f.y, area: m.area, src: 'saw' }); if (!(p.sore as string[] | undefined)?.some((q) => !/^(Failed|Missing) /.test(q))) for (const k of ['bone', 'vein']) { const f = m.mem.has('case', who, k, 0); if (f) m.mem.drop(f); }
  const g = m.mem.has('case', who, 'limb', 0); if (p.gone?.length) m.mem.note('case', { who, what: 'limb', s: p.gone[0], x: m.f.x, y: m.f.y, area: m.area, src: 'saw' }); else if (g) m.mem.drop(g);
  const f = m.mem.has('case', who, 'ill', 0); if (p.ill) m.mem.note('case', { who, what: 'ill', s: p.ill[1] ? p.ill[0] : '', x: m.f.x, y: m.f.y, area: m.area, src: 'saw' }); else if (f) m.mem.drop(f);
}
export function ward(m: Mind, add: Offer) {
  splicer(m, add); const borg = !!m.body.kind; if ((borg && m.body.kind !== 'medical') || m.f.hp > 2) return; const all = m.mem.of('case', 5), here = (who: string) => m.f.x && who !== m.body.name;
  for (const f of all.filter((q) => (q.what === 'bone' || q.what === 'vein') && here(q.who)).slice(0, 2)) if (!borg && m.trait('competence') > 25 && !(taken(m, 'operate') && m.mem.has('claim', '', 'operate')?.s === f.who)) add({ id: `operate:${f.who}`, name: `Operate on ${f.who}`, score: f.what === 'vein' ? 82 : 62, why: f.s, cites: [f], run: (m) => part(m, `Operate on ${f.who}`, operate(m, f.who)), cool: 60 });
  for (const f of all.filter((q) => q.what === 'limb' && LIMB[q.s] && here(q.who)).slice(0, 1)) if (!borg && !(taken(m, 'operate') && m.mem.has('claim', '', 'operate')?.s === f.who)) add({ id: `limb:${f.who}`, name: `Give ${f.who} their ${f.s} back`, score: 66, why: `the ${f.s} is gone`, cites: [f], run: (m) => part(m, `See to ${f.who}'s ${f.s}`, mend(m, f.who, f.s)), cool: 70 });
  for (const f of all.filter((q) => q.what === 'organ' && PARTS[q.s] && here(q.who)).slice(0, 1)) if (!(taken(m, 'operate') && m.mem.has('claim', '', 'operate')?.s === f.who)) add({ id: `organ:${f.who}`, name: `Give ${f.who} new ${f.s}`.replace(/new (heart|liver)$/, 'a new $1'), score: f.s === 'eyes' ? 66 : 103 /* nothing else will keep them alive */, urgent: true, why: `their ${f.s} ${/s$/.test(f.s) ? 'have' : 'has'} stopped`, cites: [f], run: (m) => part(m, `See to ${f.who}'s ${f.s}`, transplant(m, f.who, f.s)), cool: 40 });
  if (borg) return; // the rest of the ward is work for hands
  const lost = all.find((f) => f.what === 'lost' && here(f.who)); if (lost && !taken(m, 'clone') && m.trait('competence') > 30) add({ id: 'clone', name: `Clone ${lost.who}`, score: 64, why: 'the paddles will not bring them back', cites: [lost], run: (m) => part(m, `Clone ${lost.who}`, clone(m, lost.who)), cool: 60 });
  const vat = m.mem.has('case', '', 'vat', 0); if (vat && m.now - vat.t > 30) add({ id: 'vat', name: 'Grow the copy', score: 60, why: 'it was waiting for meat or for the pod', cites: [vat], run: (m) => part(m, 'Grow the copy', grow(m)), cool: 60 });
  const ill = all.filter((f) => f.what === 'ill' && here(f.who)), swabbed = m.mem.has('case', '', 'strain', 0); if (ill.length && !taken(m, 'strain')) add({ id: 'strain', name: swabbed ? `Vaccinate against ${swabbed.s}` : 'Find out what is going round', score: (swabbed || m.goal?.id === 'strain' ? 74 : 60) + Math.min(9, ill.length * 3), why: `${ill.length > 1 ? `${ill.length} people have` : `${ill[0].who} has`} it`, cites: [ill[0], swabbed, duty(m)], run: (m) => part(m, 'Deal with the illness', outbreak(m, ill.map((f) => f.who))), cool: 40 });
}
/** Somebody nobody can wake any more belongs in a drawer, where it is cold, and not in a corridor. */
export function undertake(m: Mind, add: Offer, score: number) {
  if (m.body.kind || m.f.hp > 1 || !m.plan.find(DRAWER).length || !m.way.enters('morgue') || taken(m, 'morgue')) return; const put = (who: string) => m.mem.has('did', m.body.name, `morgue ${who}`, 0);
  const f = m.mem.of('dead', 40).find((q) => q.who && q.who !== m.body.name && q.x && q.area !== 'morgue' && !put(q.who) && (q.s === 'rotten' || m.now - q.first > 900) && !m.mem.has('case', q.who, 'lost', 0) && !m.mem.of('fire', 30).some((h) => h.area === q.area)); if (!f) return;
  add({ id: `morgue:${f.who}`, name: `Take ${f.who} to the morgue`, score, why: f.s === 'rotten' ? 'they are past saving, and they smell' : 'nobody is bringing them back now', cites: [f, duty(m)], run: (m) => part(m, `Take ${f.who} to the morgue`, bury(m, f.who)), cool: 60 });
}
const DRAWER = /^Morgue$/;
function* bury(m: Mind, who: string): Task {
  const f = m.mem.has('dead', who, '', 0); claim(m, 'morgue', 'morgue', { who }); if (!(yield* find(m, who, 1.25))) { if (f) m.mem.drop(f); return false; } const p = seeing(m, who)!; if (!p.dead) { if (f) m.mem.drop(f); return true; }
  yield* free(m); if (!m.body.act({ t: 'verb', id: p.id, v: 'pull' })) return false; yield 4; m.tell(['ward.morgue'], { who: who.split(' ')[0] }); const W = m.plan.w; const drop = function* (): Task { m.f = m.body.feel(); if (m.f.pulling) { m.body.act({ t: 'verb', id: m.f.pulling, v: 'pull' }); yield 3; } m.look(); return true; };
  if (!(yield* goTo(m, 'morgue'))) { yield* drop(); return false; } m.look(); const open = (id: number) => !!((m.mem.things.get(id)?.s ?? 0) & T.open);
  for (const d of m.plan.find(DRAWER).filter((q) => !m.missed.has(-q.k)).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))) {
    // The tray comes out on the near side. A tap with somebody in tow lays them on it, and another slides it home.
    const x = d.x, y = d.y + 1, on = (n: string) => m.here.some((q) => (q.name === n || (!n && q.name !== who && (q.dead || q.out))) && Math.floor(q.x) === Math.floor(x) && Math.floor(q.y) === Math.floor(y)); if (!(yield* go(m, x, y, 1))) continue; m.look(); const t = m.mem.all(DRAWER).find((q) => Math.hypot(q.x - d.x, q.y - d.y) < 0.6); if (!t) continue;
    if (!open(t.id)) { m.body.act({ t: 'tap', id: t.id }); yield 6; m.look(); if (!open(t.id)) { m.missed.set(-d.k, m.now); continue; } if (on('')) { m.missed.set(-d.k, m.now); m.f = m.body.feel(); yield* drop(); m.body.act({ t: 'tap', id: t.id }); yield 4; if (!(yield* find(m, who, 1.25)) || !m.body.act({ t: 'verb', id: p.id, v: 'pull' })) return false; yield 4; continue; } }
    if (!on(who)) { m.body.act({ t: 'tap', id: t.id }); yield 6; m.look(); } yield* drop(); if (!on(who)) return false; m.body.act({ t: 'tap', id: t.id }); yield 6; m.look(); if (seeing(m, who)) return false;
    m.missed.set(-d.k, m.now); m.mem.note('did', { who: m.body.name, what: `morgue ${who}`, src: 'felt', sure: 100 }); if (f) m.mem.drop(f); m.done.push({ act: 'treat', t: m.now }); return true;
  }
  yield* drop(); return false;
}
/** Onto the nearest table or bed. Somebody already lying down stays where they are. */
function* lay(m: Mind, who: string): Task {
  const p = seeing(m, who); if (!p) return false; const down = () => { const q = seeing(m, who); return !!q && (q.down || q.out || q.dead || m.mem.all(/^(OperatingTable|MedicalBed|StasisBed|RollerBedOpen)$/).some((b) => Math.hypot(b.x - q.x, b.y - q.y) < 0.5)); }; if (m.area === 'surgery' && down()) return true;
  yield* free(m); if (!m.body.act({ t: 'verb', id: p.id, v: 'pull' })) return down(); yield 4; const ok = yield* goTo(m, 'surgery'), bed = ok ? yield* reach(m, /^OperatingTable$/) : 0; if (bed) { m.body.act({ t: 'tap', id: bed }); yield* busy(m, 60); } m.f = m.body.feel(); if (m.f.pulling) m.body.act({ t: 'verb', id: m.f.pulling, v: 'pull' }); yield 4; m.look(); return down();
}
/** Goes to a patient, or, if they have wandered off, calls them in over the radio and waits at the door a while. */
function* call(m: Mind, who: string): Task {
  if (yield* find(m, who, 1.25)) return true; if (!m.can(`call:${who}`)) return false; m.rest(`call:${who}`, 150); m.tell(['ward.come'], { who: who.split(' ')[0] }, { ch: 'Common', to: who }); if (!(yield* goTo(m, 'medLobby'))) return false;
  for (const s = m.now; m.now - s < 50;) { m.look(); if (seeing(m, who)) return yield* find(m, who, 1.25); yield 20; } return false;
}
/** Their own if it is to be found, a metal one if not: whoever runs the fabricator hears about it. */
function* mend(m: Mind, who: string, what: string): Task {
  claim(m, 'operate', m.area, { who }); const cl = m.mem.has('claim', m.body.name, 'operate'); if (cl) cl.s = who; const p0 = LIMB[what]; let it = yield* fetch(m, new RegExp(`^${p0}Human$`), `a ${what}`); if (!it) it = yield* fetch(m, new RegExp(`^${p0}Borg$`), `a metal ${what.replace(/^(left|right) /, '')}`); if (!it) { const from = supplier(m, `${p0}Borg`); if (from && !m.body.board?.()?.asks.some((q) => q.id === `p:${p0}Borg` && !q.done)) m.body.act({ t: 'board', do: 'ask', s: `p:${p0}Borg`, to: from }); if (m.quiet(20)) m.tell(['limb.none'], { what }, { ch: m.radio('Medical', 'Common') }); return false; } yield* stow(m, false);
  if (!(yield* call(m, who))) return false; const p = seeing(m, who)!, id = p.id; if (!p.out) { m.tell(['limb.table'], { what }, { to: who }); yield* pause(m, 3); } if (!(yield* lay(m, who))) return false;
  for (let i = 0; i < 14; i++) { m.look(); const q = seeing(m, who); if (!q) return false; if (!q.gone?.includes(what)) { const f = m.mem.has('case', who, 'limb', 0); if (f) m.mem.drop(f); m.done.push({ act: 'treat', t: m.now }); m.pride = Math.min(100, m.pride + 12); m.mem.feel(who, { like: 6 }); m.tell(['limb.done'], { what }, { to: who }); return true; } if (!(yield* find(m, who, 1.25)) || !(yield* hold(m, it.id))) return false; yield* beat(m); if (!m.body.act({ t: 'tap', id }) && !(yield* lay(m, who))) return false; yield* busy(m); }
  return false;
}
function* operate(m: Mind, who: string): Task {
  claim(m, 'operate', m.area, { who }); const cl = m.mem.has('claim', m.body.name, 'operate'); if (cl) cl.s = who; if (!has(m, KNIFE) && !m.mem.all(KNIFE).length) { yield* goTo(m, 'surgery'); m.look(); } for (const [, re, name] of TOOL) if (!/saw/.test(name) && !has(m, re)) { if (!(yield* fetch(m, re, name))) return false; yield* stowAll(m); }
  if (!(yield* call(m, who))) { const f = m.mem.has('case', who, '', 0); if (f && m.now - f.t > 300) m.mem.drop(f); return false; } const p = seeing(m, who)!; if (!p.out && !p.dead) { m.tell(['ward.table'], {}, { to: who }); yield* pause(m, 3); } if (!(yield* lay(m, who))) return false;
  const id = p.id; let did = false; for (let n = 0; n < 3; n++) { // one thing at a time, each to its end
    if (!(yield* find(m, who, 1.25))) break; const k = yield* hold(m, KNIFE); if (!k) break; m.body.act({ t: 'tap', id }); yield 8; const s = m.body.panel(), b = (s?.btns as any[] | undefined)?.find((q) => /^(bone|vein|organ):/.test(q[2])); if (!b) { m.body.act({ t: 'close' }); break; } m.body.act({ t: 'set', id: k.id, do: 'op', s: b[2] }); yield* busy(m);
    let slips = 0; for (let i = 0; i < 16; i++) { yield 4; const next = /next, (.+?)\./.exec(m.body.examine(id))?.[1]; if (!next) { did = true; break; } const t = TOOL.find(([re]) => re.test(next)); if (!t || !(yield* find(m, who, 1.25))) break; if (!(yield* hold(m, t[1]))) break; yield* beat(m); if (!m.body.act({ t: 'tap', id }) && ++slips > 3) break; yield* busy(m); }
  }
  yield* stowAll(m); if (did) { for (const k of ['bone', 'vein']) { const f = m.mem.has('case', who, k, 0); if (f) m.mem.drop(f); } m.done.push({ act: 'treat', t: m.now }); m.pride = Math.min(100, m.pride + 10); m.mem.feel(who, { like: 4 }); m.tell(['ward.done'], {}, { to: who }); } return did;
}
/** A new one: off a shelf, or grown while they wait. The pod wants a piece of meat for it. */
function* transplant(m: Mind, who: string, what: string): Task {
  const re = new RegExp(`^${PARTS[what]}$`), good = () => lying(m, re, (t) => dist(m, t.x, t.y) < 20)[0]; claim(m, 'operate', 'genetics', { who }); const cl = m.mem.has('claim', m.body.name, 'operate'); if (cl) cl.s = who; let it = yield* hold(m, re); if (!it && good()) it = yield* pick(m, good());
  for (let i = 0; i < 4 && !it; i++) {
    const pod = yield* reach(m, POD); if (!pod) return false; yield* free(m); m.body.act({ t: 'tap', id: pod }); yield 8; const p = m.body.panel(), kg = +(/^\d+/.exec((p?.rows as string[][] | undefined)?.find((r) => r[0] === 'Meat')?.[1] ?? '')?.[0] ?? 0), b = (p?.btns as any[] | undefined)?.find((q) => q[0] === 'part' && q[2] === what), busy_ = !b;
    if (busy_ && !/s$/.test((p?.rows as string[][] | undefined)?.find((r) => r[0] === 'Growing')?.[1] ?? '')) return false; if (b && !m.body.act({ t: 'set', id: pod, do: 'part', s: what })) { m.body.act({ t: 'close' }); if (kg >= 12) return false; const meat = yield* fetch(m, /^FoodMeat$/, 'meat'); if (!meat || !(yield* reach(m, POD)) || !(yield* hold(m, meat.id))) return false; m.body.act({ t: 'tap', id: pod }); yield 6; continue; }
    m.body.act({ t: 'close' }); if (i === 0 || b) m.tell(['organ.grow'], { what, who: who.split(' ')[0] }, { ch: m.radio('Medical', 'Common') }); for (let k = 0; k < 14 && !it; k++) { yield* pause(m, 4); m.look(); if (good()) it = yield* pick(m, good()); }
  } if (!it) return false; yield* stow(m, false);
  if (!(yield* call(m, who)) || !(yield* lay(m, who))) return false; const id = seeing(m, who)?.id; if (!id) return false;
  for (let i = 0; i < 8; i++) { if (!(yield* find(m, who, 1.25))) return false; const h = yield* hold(m, re); if (!h) { const f = m.mem.has('case', who, 'organ', 0); if (f) m.mem.drop(f); m.done.push({ act: 'treat', t: m.now }); m.pride = Math.min(100, m.pride + 14); m.mem.feel(who, { like: 8 }); m.tell(['organ.done'], { what }, { to: who }); return true; } yield* beat(m); if (!m.body.act({ t: 'tap', id })) { if (/still works?\./.test(m.toast)) { const f = m.mem.has('case', who, 'organ', 0); if (f) m.mem.drop(f); yield* stowAll(m); return true; } if (!(yield* lay(m, who))) return false; } yield* busy(m); }
  return false;
}
const CONSOLE = /^ComputerCloningConsole$/, POD = /^CloningPod$/;
function* clone(m: Mind, who: string): Task {
  claim(m, 'clone', 'genetics', { who }); const f = m.mem.has('case', who, 'lost', 0); if (!(yield* find(m, who, 1.25))) { if (f) m.mem.drop(f); return false; } const p = seeing(m, who)!; if (!p.dead) { if (f) m.mem.drop(f); return true; }
  yield* free(m); if (!m.body.act({ t: 'verb', id: p.id, v: 'pull' })) return false; yield 4; if (!(yield* goTo(m, 'genetics'))) { m.f = m.body.feel(); if (m.f.pulling) m.body.act({ t: 'verb', id: m.f.pulling, v: 'pull' }); return false; } const con = m.plan.find(CONSOLE)[0], s = yield* reach(m, /^MedicalScanner$/, con); if (!s) return false; m.body.act({ t: 'tap', id: s }); yield* busy(m, 100); yield 4;
  const c = yield* reach(m, CONSOLE); if (!c) return false; m.body.act({ t: 'tap', id: c }); yield 10; if ((m.body.panel()?.btns as any[] | undefined)?.some((b) => b[0] === 'copy')) { m.body.act({ t: 'set', id: c, do: 'copy' }); yield* busy(m); yield 6; } m.body.act({ t: 'close' }); if (f) m.mem.drop(f); m.mem.note('case', { what: 'vat', s: who, src: 'felt', area: 'genetics' }); return yield* grow(m);
}
/** Meat in the pod, then the button. */
function* grow(m: Mind): Task {
  const f = m.mem.has('case', '', 'vat', 0); for (let i = 0; i < 8; i++) {
    const c = yield* reach(m, CONSOLE); if (!c) return false; m.body.act({ t: 'tap', id: c }); yield 10; const p = m.body.panel(), rows = (p?.rows ?? []) as [string, string, number][], b = (p?.btns as any[] | undefined)?.find((q) => q[0] === 'grow' && (!f || q[3].includes(f.s))); if (!rows.length || !b) { if (f && !/Growing/.test(JSON.stringify(rows))) m.mem.drop(f); m.body.act({ t: 'close' }); return false; }
    if (!rows.find((r) => r[0] === 'Meat')?.[2]) { m.body.act({ t: 'set', id: c, do: 'grow', v: b[1] }); yield 6; const on = /Growing/.test(JSON.stringify(m.body.panel()?.rows ?? '')); m.body.act({ t: 'close' }); if (on) { if (f) m.mem.drop(f); m.tell(['ward.grow'], { who: b[3].replace(/^Grow /, '') }, { ch: m.radio('Medical', 'Common') }); m.pride += 8; m.done.push({ act: 'treat', t: m.now }); } return on; }
    m.body.act({ t: 'close' }); const meat = yield* fetch(m, /^FoodMeat$/, 'meat'); if (!meat) return false; const pod = yield* reach(m, POD); if (!pod || !(yield* hold(m, meat.id))) return false; m.body.act({ t: 'tap', id: pod }); yield 6;
  } return false;
}
function* outbreak(m: Mind, who: string[]): Task {
  claim(m, 'strain', 'virology'); if (!has(m, /^DiseaseSwab$/) && !m.mem.all(/^DiseaseSwab$/).length && !m.mem.has('case', '', 'strain', 0)) { yield* goTo(m, 'virology'); m.look(); } if (!m.f.worn.mask) { const k = yield* fetch(m, /^ClothingMaskSterile$/, 'a mask'); if (k) { m.body.act({ t: 'use' }); yield 6; } }
  if (!m.mem.has('case', '', 'strain', 0)) {
    const swab = yield* fetch(m, /^DiseaseSwab$/, 'a swab'); if (!swab || !(yield* call(m, who[0]))) return false; yield* hold(m, swab.id); const p = seeing(m, who[0]); if (!p) return false; m.tell(['ward.swab'], {}, { to: who[0] }); m.body.act({ t: 'tap', id: p.id }); yield* busy(m);
    const box = yield* reach(m, /^Vaccinator$/); if (!box || !(yield* hold(m, swab.id))) return false; m.body.act({ t: 'tap', id: box }); yield* busy(m); yield 6; const r = (m.body.panel()?.rows ?? []) as [string, string][], name = r.find((q) => q[0] === 'Illness')?.[1]; m.body.act({ t: 'close' }); const f = m.mem.has('case', who[0], 'ill', 0); if (!name) { if (f) m.mem.drop(f); return false; }
    m.mem.note('case', { what: 'strain', s: name, src: 'saw', area: 'virology' }); m.tell(['ward.strain'], { what: name, cure: (r.find((q) => q[0] === 'Cleared by')?.[1] ?? '').split(',')[0].toLowerCase() }, { ch: m.radio('Medical', 'Common') });
  }
  if (!has(m, /^Vaccine$/)) { yield* stowAll(m); const box = yield* reach(m, /^Vaccinator$/); if (!box) return false; m.body.act({ t: 'tap', id: box }); yield 8; m.body.act({ t: 'set', id: box, do: 'make' }); yield 6; m.body.act({ t: 'close' }); yield* pause(m, 17); m.look(); if (!(yield* fetch(m, /^Vaccine$/, 'the vaccine'))) return false; yield* stowAll(m); }
  let n = 0; for (const q of who.slice(0, 3)) { if (!has(m, /^Vaccine$/) || !(yield* call(m, q))) continue; const p = seeing(m, q); if (!p || !(yield* hold(m, /^Vaccine$/))) continue; m.body.act({ t: 'tap', id: p.id }); yield* busy(m); const f = m.mem.has('case', q, 'ill', 0); if (f) m.mem.drop(f); n++; } yield* stowAll(m); if (n) { m.done.push({ act: 'treat', t: m.now }); m.pride += 6; } return n > 0;
}

/** Something is broken, or they are ill: lie down where a doctor will see them, and say so. */
export function poorly(m: Mind, add: Offer, cite: any) {
  const a = m.f.alerts, inner = a.includes('inner') || a.includes('failing'), bone = a.includes('broken') || a.includes('organ') || a.includes('blur'), ill = a.includes('ill'); if ((!inner && !bone && !ill) || m.body.kind || m.caretaker || !m.can('poorly')) return;
  add({ id: 'poorly', name: ill && !bone && !inner ? 'Have that cough looked at' : a.includes('broken') ? 'Have the break seen to' : 'See a doctor', score: (m.goal?.id === 'poorly' ? 18 : 0) + (inner ? 78 : bone ? 60 + m.trait('paranoia') / 10 : 34 + m.trait('paranoia') / 5), why: inner ? 'something is wrong inside' : a.includes('broken') ? 'something is broken' : bone ? 'something is not working as it should' : 'not feeling right', cites: [cite], run: (m) => part(m, 'Wait for a doctor', wait(m, inner || bone)), cool: ill && !bone && !inner ? 300 : 120 });
}
function* wait(m: Mind, lie: boolean): Task {
  if (!(yield* goTo(m, 'medLobby')) && !(yield* goTo(m, 'medbay'))) return false; const bed = lie ? yield* reach(m, /^MedicalBed$/) : 0; if (bed) { m.body.act({ t: 'verb', id: bed, v: 'sit' }); yield 4; } m.tell([lie ? 'ward.broken' : 'ward.ill'], { where: m.where() }, { ch: m.radio('Medical', 'Common'), facts: ['hurt'] });
  let s = m.now, asked = s; const from = s, on = () => m.f.alerts.some((k) => (lie ? /^(broken|inner|failing|organ|blur)$/ : /^ill$/).test(k)); while (m.now - s < (lie ? 130 : 110)) { m.look(); if (m.now - asked > 45) { asked = m.now; m.tell([lie ? 'ward.broken' : 'ward.ill'], { where: m.where() }, { ch: m.radio('Medical', 'Common'), facts: ['hurt'] }); } if (m.now - from < 420 && m.here.some((p) => !p.down && !p.dead && /Medical|Paramedic/.test(p.job) && Math.hypot(p.x - m.f.x, p.y - m.f.y) < 2.5)) s = m.now; /* nobody gets up off the table half way */ m.f = m.body.feel(); if (!on()) break; if (m.f.alerts.some((k) => /lowpress|breath|fire/.test(k)) || (m.f.hp > 3 && !m.f.alerts.includes('gasp') /* running about will not help */)) return false; yield 40; } m.f = m.body.feel(); if (m.f.seat) { m.body.act({ t: 'verb', id: m.f.seat, v: 'sit' }); yield 4; } return !on();
}
