// What somebody reads on the sheet in front of them: a machine's dials, a shop's shelves, a
// patient's readings. Players and bots both get exactly this.
import { panelOf } from './machines.ts';
import { BLOOD, wounds } from './life.ts';
import type { Ent, World } from './world.ts';

export function sheetOf(w: World, me: Ent, e: Ent): Record<string, any> | null {
  if (e.body) {
    if (me.body!.scan !== e.id) return null; const l = e.body.life;
    return { id: e.id, p: 'Human', n: w.nameOf(e), kind: 'scan', state: l.state, total: Math.round(wounds(e)), dmg: Object.entries(l.dmg).filter(([, v]) => v >= 0.5).map(([k, v]) => [k, Math.round(v)]), blood: Math.round((l.blood / BLOOD) * 100), bleed: Math.round(l.bleed * 10) / 10, temp: Math.round((l.temp - 273.15) * 10) / 10 };
  }
  const base = { id: e.id, p: e.p, n: e.def.name }, dev = panelOf(w, e); if (dev) return { ...base, ...dev };
  if (e.stock) return { ...base, kind: 'vend', stock: Object.entries(e.stock).map(([p, n]) => [p, n]) };
  if (e.def.pda) { const c = e.items?.map((i) => w.get(i)!).find((i) => i.def.idCard); return { ...base, kind: 'pda', card: c ? { n: c.idName ?? '', j: c.idJob ?? '' } : null }; }
  if (e.text != null) return { ...base, kind: 'paper', text: e.text };
  return null;
}
