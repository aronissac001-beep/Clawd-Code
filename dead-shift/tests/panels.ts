// Every sheet any machine or tool can show, with real readings in it. Written out for tests/e2e/panels.mjs.
// node tests/panels.ts <file>
import { writeFileSync } from 'node:fs';
import { act } from '../sim/actions.ts';
import { PROTOS } from '../sim/content.ts';
import { sheetOf } from '../sim/sheet.ts';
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
writeFileSync(process.argv[2], JSON.stringify(out)); console.log(Object.keys(out).length, 'sheets', bad.length ? `\n${bad.join('\n')}` : ''); process.exit(bad.length ? 1 : 0);
