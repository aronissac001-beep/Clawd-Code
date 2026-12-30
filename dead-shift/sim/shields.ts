// Shields, after SS14: held, one takes half of every blow; raised, all of it, and you stand still behind
// it. Either way it only stops so much of each blow, and what it takes wears it out.
import { PROTOS } from './content.ts';
import type { Ent, World } from './world.ts';
import type { Hurt } from './content.ts';
import { drop } from './combat.ts';

const HELD = 0.5, TAKES = ['Blunt', 'Slash', 'Piercing', 'Heat'];
const up = (e: Ent | undefined) => !!e?.def.block && (!e.def.toggle || !!e.on);
export const shieldOf = (w: World, a: Ent): Ent | undefined => { const b = a.body!; return b.life.state || b.downUntil > w.tick ? undefined : b.hands.map((h) => w.get(h)).find(up); };
export const braced = (w: World, a: Ent) => !!a.body!.braced && shieldOf(w, a)?.id === a.body!.braced;
export function brace(w: World, a: Ent): boolean {
  const b = a.body!, s = shieldOf(w, a); if (braced(w, a)) { lower(w, a); return true; } if (!s) { w.tell(a.id, 'You need a shield in your hand, ready to use.', 'warn'); return false; } if (b.seat || b.inside || b.cuffs || w.adrift(a.x, a.y)) { w.tell(a.id, 'You cannot raise it here.', 'warn'); return false; }
  b.braced = s.id; b.lookVer++; w.sound('thud', a.x, a.y, 0.5, 8); w.happenings.push({ k: 'emote', who: a.id, name: w.nameOf(a), text: `raises their ${s.def.name}.`, x: a.x, y: a.y }); return true;
}
export function lower(w: World, a: Ent) { if (!a.body!.braced) return; a.body!.braced = 0; a.body!.lookVer++; w.tell(a.id, 'You lower the shield.'); }
/** What is left of a blow for the person behind it. */
export function behind(w: World, a: Ent, d: Hurt): Hurt {
  const s = shieldOf(w, a); if (!s) return d; const m = s.def.block!, raised = braced(w, a), f = raised ? 1 : HELD, out: Hurt = {}; let worn = 0;
  for (const k in d) { const v = d[k]; if (v <= 0 || !TAKES.includes(k)) { out[k] = v; continue; } const share = v * f, stops = m.flat[k] ?? 0, through = Math.max(0, share - stops) * (m.coef?.[k] ?? 1); worn += share; out[k] = v - share + through; }
  if (worn <= 0) return d; w.sound(raised ? 'metal_hit' : 'thud', a.x, a.y, raised ? 0.8 : 0.4, 9); s.hurt = (s.hurt ?? 0) + worn; const hp = s.def.hp?.n ?? 125;
  if (s.hurt >= hp) { w.tell(a.id, `Your ${s.def.name} breaks!`, 'warn'); w.sound('metal_break', a.x, a.y, 0.9, 12); a.body!.braced = 0; const l = s.def.hp?.drops ?? []; w.remove(s); a.body!.invVer++; a.body!.lookVer++; for (const q of l) if (PROTOS[q.id]) drop(w, q.id, q.min + w.rng.int(q.max - q.min + 1), a.x, a.y); }
  else if (s.hurt >= hp * 0.7 && s.hurt - worn < hp * 0.7) w.tell(a.id, `Your ${s.def.name} is close to breaking.`, 'warn'); return out;
}
