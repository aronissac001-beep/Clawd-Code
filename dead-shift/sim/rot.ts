// What becomes of the dead, and what fire does to things. Rot is SS14's (PerishableComponent, RottingComponent): ten
// minutes to begin, held off by the cold and by a morgue drawer, foul air by the weight of the body, and a little more
// harm for as long as it goes on. What burns, and how fast, is ours: SS14 only burns paper, webs and barricades.
import data from '../content/ours/rot.json' with { type: 'json' };
import { PRECIOUS } from './blast.ts';
import { hurtThing } from './combat.ts';
import { AMMONIA, CELL, mix } from './gas.ts';
import { IS_DEAD } from './life.ts';
import { kindOf } from './beasts.ts';
import type { Life } from './life.ts';
import type { Ent, World } from './world.ts';

const R = data.rot, B = data.burn, COOL = new RegExp(R.cool), WOOD = new Set(B.mods), CLOTH = new RegExp(B.items), DECK = new RegExp(B.floors);
/** Past saving by a shock. A copy can still be grown. */
export const rotten = (l: Life) => (l.decay ?? 0) >= R.after;
/** Shut away somewhere cold, on a bed that holds everything still, or frozen through. */
export function kept(w: World, e: Ent): boolean {
  const b = e.body!, box = w.get(b.inside), bed = w.get(b.seat);
  return b.life.temp < R.cold || (!!box && COOL.test(box.p)) || (bed?.p === 'StasisBed' && bed.powered !== false);
}
/** Once a second for everybody dead. */
export function spoil(w: World, e: Ent) {
  const b = e.body!, l = b.life, k = kindOf(e); if (b.chassis || b.bones || b.ash || l.zombie || b.inside < 0) return;
  const drug = l.chem[R.drug] ?? 0; if (drug > 0 && l.temp < 273.15) { l.chem[R.drug] = drug - Math.min(drug, 0.5); const was = rotten(l); l.decay = Math.max(0, (l.decay ?? 0) - R.undo * Math.min(1, drug / 0.5)); if (was && !rotten(l)) { b.lookVer++; w.touch(w.get(b.inside) ?? e); } return; }
  if (kept(w, e)) return; const was = rotten(l); l.decay = (l.decay ?? 0) + 1; if (!rotten(l)) return;
  if (!was) { b.lookVer++; const box = w.get(b.inside); if (box) w.touch(box); w.log(e.id, 'began to rot'); }
  for (const t in R.hurt) l.dmg[t] = (l.dmg[t] ?? 0) + (R.hurt as Record<string, number>)[t];
  const at = w.at(Math.floor(e.x), Math.floor(e.y)); if (!w.gas.open[at]) return; const m = mix(CELL); m.t = Math.max(200, l.temp); m.m[AMMONIA] = R.gas * (k ? (k.big ? R.mass : R.mass * R.small) : R.mass); w.gas.add(at, m, Infinity);
}
/** What anybody looking at a body can tell. */
export function rotText(l: Life, it = false): string {
  const n = l.decay ?? 0, who = it ? 'It' : 'They'; if (n < 1) return ''; if (n >= R.after) return [`${who} ${it ? 'has' : 'have'} started to rot.`, `${who} ${it ? 'is' : 'are'} bloated and rotting.`, `${who} ${it ? 'is' : 'are'} rotted almost past knowing.`][Math.min(2, Math.floor(n / R.after) - 1)];
  return [`${who} still ${it ? 'looks' : 'look'} fresh.`, `${who} ${it ? 'is' : 'are'} starting to turn.`, `${who} will not keep much longer.`][Math.min(2, Math.floor((3 * n) / R.after))];
}
/** Could a shock still bring them back? What the light on a drawer says. */
export const hope = (l: Life) => !rotten(l) && !l.hollow && !l.lost?.includes('head');
/** The light on a drawer: things, somebody past saving, or somebody who is not. */
export function drawerSeen(w: World, e: Ent): string {
  if (e.locker?.open) return ''; const who = occupant(w, e), s = who ? (who.body!.life.state !== IS_DEAD || hope(who.body!.life) ? 'soul' : 'nosoul') : e.items?.length ? 'nomob' : ''; return s && `{"ov":"Structures/Storage/morgue.rsi#morgue_${s}_light"}`;
}
export const occupant = (w: World, e: Ent) => { for (const s of [w.bodies, w.beasts]) for (const i of s) { const q = w.get(i)!; if (q.body!.inside === e.id) return q; } return undefined; };

/** Does fire get hold of it? Nothing anybody could not do without, and nothing made to stand it. */
export const burnable = (e: Ent) => !PRECIOUS.test(e.p) && !e.def.fireproof && e.def.contraband?.level !== 'GrandTheft' && !e.nuke && !e.fuse && (WOOD.has(e.def.hp?.mod ?? '') || (!!e.def.item && CLOTH.test(e.p)));
/** Once a second: whatever lies or stands in the flames. */
export function scorch(w: World) {
  for (const k of [...w.gas.alight()]) { // what burns may light more
    if (w.gas.temp[k] < B.from) continue; const x = k % w.w, y = Math.floor(k / w.w);
    for (const id of [...w.on(x, y)]) {
      const e = w.get(id); if (!e || e.body || e.holder || !burnable(e)) continue;
      if (!e.def.item) { hurtThing(w, e, { Heat: B.heat }); continue; } if (!w.rng.chance(B.item)) continue;
      for (const i of [...(e.items ?? [])]) { const q = w.get(i); if (q) w.toFloor(q, e.x, e.y); } const ash = w.rng.chance(B.ash), { x: ex, y: ey } = e; w.remove(e); w.sound('ignite', ex, ey, 0.4, 7); if (ash) w.create('Ash', ex, ey);
    }
    const f = w.floorId(k); if (f && DECK.test(f) && w.rng.chance(B.floor)) w.setTile(k, { floor: 'Plating' });
  }
}
