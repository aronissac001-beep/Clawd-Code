// Every sheet any machine or tool can show, with real readings in it. Written out for tests/e2e/panels.mjs.
// node tests/panels.ts <file>
import { writeFileSync } from 'node:fs';
import { act } from '../sim/actions.ts';
import { PROTOS } from '../sim/content.ts';
import { sheetOf } from '../sim/sheet.ts';
import { brew, infect } from '../sim/virus.ts';
import { wirePanel } from '../sim/wires.ts';
import { Phone, clearing, room, run } from './helpers.ts';

const r = room({ seed: 9, crew: 24, threat: 'calm', solo: true }), a = new Phone(r, 'a').join('Ada Quill', 'Captain'), w = r.w; run(r, 600); const out: Record<string, object> = {}, bad: string[] = [];
const size = (o: object) => JSON.stringify(o).length, keep = (k: string, u: object | null) => { if (u && (!out[k] || size(u) > size(out[k]))) out[k] = u; };
const look = (e: any, wire = false) => { const b = a.me.body!; b.wiring = 0; try { const u: any = sheetOf(w, a.me, e); keep(u?.kind === 'desk' || u?.kind === 'game' ? `${u.kind}-${e.p}` : u?.kind, u); if (wire) { e.loom ??= { open: true, cut: [], till: {} }; e.loom.open = true; b.wiring = e.id; if (wirePanel(w, e)) keep('wires', sheetOf(w, a.me, e)); } } catch (x) { bad.push(`${e.p}: ${(x as Error).message}`); } b.wiring = 0; };
for (const e of [...w.ents.values()]) if (!e.body) look(e, true);
const [x, y] = clearing(r); for (const p of Object.keys(PROTOS)) { if (p === 'Human') continue; let e; try { e = w.create(p, x, y); } catch (q) { bad.push(`${p} cannot be made: ${(q as Error).message}`); continue; } look(e); w.remove(e); }
const m = [...w.bodies].map((i) => w.get(i)!).find((e) => e !== a.me)!; a.me.body!.scan = m.id; keep('scan', sheetOf(w, a.me, m)); a.me.body!.scan = 0; keep('strip', sheetOf(w, a.me, m));
// The ones that only look like that part of the time: a game under way, and the shuttle standing at the door.
{ const g = w.create('BackgammonBoard', x, y), l = w.crew().slice(0, 2), seat = (e: any) => { w.moveTo(e, x, y); e.body.ui = g.id; e.body.nextUse = 0; e.body.life.state = 0; act(w, e, { t: 'set', id: g.id, do: 'sit' } as any); }; l.forEach(seat); run(r, 80); const t = g.game!, me = l.find((e) => t.seats[t.turn]?.id === e.id); if (!me || !t.on) bad.push('backgammon does not start'); else out['game-back-on'] = sheetOf(w, me, g)!; }
{ w.round!.call('', 'the audit'); w.round!.due = w.round!.now; run(r, 25); const c = [...w.ents.values()].find((e) => /^ComputerComms/.test(e.p))!; c.powered = true; out['comms-docked'] = sheetOf(w, a.me, c)!; if (!(out['comms-docked'] as any).signs) bad.push('no early launch on the sheet'); }
// Medicine: somebody broken, ill and in the scanner, with every step under way.
{ const all = [...w.ents.values()], dna = all.find((e) => e.p === 'ComputerDna')!, by = (p: string) => all.filter((e) => e.p === p).sort((q, z) => Math.hypot(q.x - dna.x, q.y - dna.y) - Math.hypot(z.x - dna.x, z.y - dna.y))[0], bed = by('MedicalScanner'), con = by('ComputerCloningConsole'), pod = by('CloningPod'), box = by('Vaccinator'), t = w.spawnBody('Maximiliana Featherstonehaugh', 'Station Engineer', { ...a.me.body!.look }, bed.x, bed.y), l = t.body!.life;
  t.body!.seat = bed.id; l.sore = { leg: 1, arm: 2, rib: 1, skull: 1, vein: 1 }; const s = brew(w, true); w.strains[s].known = true; infect(w, t, s); l.ill!.at = -1e6; w.moveTo(a.me, dna.x, dna.y + 1); a.me.body!.ui = dna.id; for (const e of [dna, bed, con, pod, box]) e.powered = true; a.me.body!.scan = t.id; out.scan = sheetOf(w, a.me, t)!; a.me.body!.scan = 0;
  out['desk-ComputerDna'] = sheetOf(w, a.me, dna)!; act(w, a.me, { t: 'set', id: dna.id, do: 'read', s: (out['desk-ComputerDna'] as any).btns[0][2] } as any); if (!dna.page) bad.push('no strand to complete'); out['desk-dna-page'] = sheetOf(w, a.me, dna)!; for (const k of (l.seeds ?? [])) w.spells.get(k)!.known = true; dna.page = undefined; out['desk-dna-known'] = sheetOf(w, a.me, dna)!;
  con.copies = [t.id]; pod.vat = { kg: 180, who: t.id, left: 90 }; out['desk-CloningPod'] = sheetOf(w, a.me, pod)!; out['desk-ComputerCloningConsole'] = sheetOf(w, a.me, con)!; box.strain = s; brew(w); w.strains[s + 1].known = true; out['desk-Vaccinator'] = sheetOf(w, a.me, box)!;
  const k = w.create('Scalpel', a.me.x, a.me.y); w.put(k, a.me, 'hand0'); a.me.body!.knife = t.id; w.moveTo(a.me, bed.x + 1, bed.y); a.me.body!.ui = k.id; const u = sheetOf(w, a.me, k); if (!u || !(u as any).btns?.length) bad.push('no choice of operation'); else out['desk-knife'] = u; }
writeFileSync(process.argv[2], JSON.stringify(out)); console.log(Object.keys(out).length, 'sheets', bad.length ? `\n${bad.join('\n')}` : ''); process.exit(bad.length ? 1 : 0);
