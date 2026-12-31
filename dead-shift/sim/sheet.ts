// What somebody reads on the sheet in front of them: a machine's dials, a shop's shelves, a
// patient's readings. Players and bots both get exactly this.
import { soreNames } from './surgery.ts';
import { illness } from './virus.ts';
import { readings, sensorLocked, sensorOf } from './sensors.ts';
import { demand } from './pirates.ts';
import { panelOf } from './machines.ts';
import { BLOOD, wounds } from './life.ts';
import { JOB, PROTOS, isPart } from './content.ts';
import { SLOTS } from './world.ts';
import { HIDDEN, dnaOf, match, printOf } from './crime.ts';
import { isStump, partName } from './limbs.ts';
import type { Ent, World } from './world.ts';

export function sheetOf(w: World, me: Ent, e: Ent): Record<string, any> | null {
  if (!e.body && isPart(e.p)) return null;
  if (e.body) {
    if (me.body!.scan !== e.id) { // going through somebody's things: pockets only show that there is something
      if (e === me) return null; const b = e.body, one = (id: number, slot: string) => { const t = w.get(id); return t && !isStump(t) ? { slot, p: HIDDEN.has(slot) ? '' : t.as ?? t.p, n: HIDDEN.has(slot) ? 'Something' : PROTOS[t.as ?? t.p].name } : { slot }; };
      const suit = w.get(b.slots.jumpsuit); return { id: e.id, p: 'Human', n: w.nameOf(e), kind: 'strip', ...(suit && { sen: sensorLocked(suit) ? -1 : sensorOf(w, suit) }), cuffed: b.cuffs ? 1 : 0, l: [one(b.hands[0], 'hand0'), one(b.hands[1], 'hand1'), ...SLOTS.map((s) => one(b.slots[s] ?? 0, s))] };
    }
    const l = e.body.life;
    return { id: e.id, p: 'Human', n: w.nameOf(e), kind: 'scan', state: l.state, total: Math.round(wounds(e)), dmg: Object.entries(l.dmg).filter(([, v]) => v >= 0.5).map(([k, v]) => [k, Math.round(v)]), sore: soreNames(e), ...(l.lost && { gone: l.lost.map(partName) }), ill: illness(w, e), blood: Math.round((l.blood / BLOOD) * 100), bleed: Math.round(l.bleed * 10) / 10, temp: Math.round((l.temp - 273.15) * 10) / 10 };
  }
  const base = { id: e.id, p: e.p, n: e.def.name }, dev = panelOf(w, e, me); if (dev) return { ...base, ...dev };
  const r = w.round, sec = me.body!.cuffs ? false : w.opens(me, e);
  if (/^Computer(Comms|EmergencyShuttle)/.test(e.p) && r) return { ...base, kind: 'comms', ok: sec, state: r.ship, due: Math.ceil(r.due - r.now), why: r.callProblem(), recall: r.canRecall, ...(r.ship === 'docked' && { signs: r.signs(w.nameOf(me)) }), speak: /Comms/.test(e.p), alert: w.alert, mo: w.maintOpen ? 1 : 0, ...(/Comms/.test(e.p) && { ransom: demand(r) }) };
  if (/^Computer(CriminalRecords|StationRecords)/.test(e.p) && r) return { ...base, kind: 'records', ok: sec, l: w.crew().map((e) => e.body!).filter((b) => !r.lost.has(b.name)).map((b) => { const c = r.records.get(b.name); return { n: b.name, j: JOB[b.job]?.name ?? b.job, s: c?.status ?? 'none', ...(sec && { why: c?.why ?? '', by: c?.by ?? '', print: printOf(b.name), dna: dnaOf(b.name) }) }; }).sort((a, b) => a.n.localeCompare(b.n)) };
  if (/CrewMonitor/.test(e.p)) return { ...base, kind: 'crew', l: readings(w) };
  if (e.door && /Brig|Cell/.test(e.p)) return { ...base, kind: 'cell', ok: sec, left: e.timer ? Math.max(0, Math.ceil(e.timer.until - w.seconds)) : 0, who: e.timer?.who ?? '' };
  if (e.def.forensic) { const m = e.note?.marks; return { ...base, kind: 'forensic', of: e.note?.of ?? '', prints: m?.prints ?? [], fibres: m?.fibres ?? [], dna: m?.dna ?? [], residue: m?.residue ?? '', log: e.note?.log ?? [], names: match(w, m) }; }
  if (e.stock) return { ...base, kind: 'vend', stock: Object.entries(e.stock).map(([p, n]) => [p, n]) };
  if (e.def.pda) { const c = e.items?.map((i) => w.get(i)!).find((i) => i.def.idCard); return { ...base, kind: 'pda', card: c ? { n: c.idName ?? '', j: c.idJob ?? '' } : null }; }
  if (e.text != null) return { ...base, kind: 'paper', text: e.text };
  return null;
}
