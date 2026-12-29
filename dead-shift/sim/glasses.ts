// What some people can see that others cannot: how badly somebody is hurt, and what is on file about
// them. Worn on the nose, built into a cyborg, or grown.
import { IS_DEAD, wounds } from './life.ts';
import { kindOf } from './beasts.ts';
import { shielded } from './revolt.ts';
import type { Ent, World } from './world.ts';

/** Which of the two somebody has: 1 for health, 2 for records, 3 for both. */
export function lenses(w: World, a: Ent): number {
  const b = a.body!, p = w.get(b.slots.eyes)?.p ?? '', q = w.get(b.slots.mask)?.p ?? '', all = `${p} ${q}`; if (b.life.state) return 0;
  return (/Hud(Medical|Medsec|SyndicateAgent|Command)|EyepatchHudMedical/.test(all) || b.gifts?.on.sense || /medical/.test(b.chassis ?? '') ? 1 : 0) | (/Hud(Security|Medsec|Syndicate|Command)|GlassesSecurity/.test(all) || /sec/.test(b.chassis ?? '') ? 2 : 0);
}
const FILE = { none: 0, suspected: 1, wanted: 2, detained: 3, paroled: 4, discharged: 5 } as const;
/** One line for each of them: who, how hurt in tenths of what would put them down (99 dead), shield or not, and their record. */
export function readout(w: World, a: Ent, sees: (e: Ent) => boolean): number[][] | undefined {
  const n = lenses(w, a); if (!n) return undefined; const out: number[][] = [];
  for (const e of w.near(a.x, a.y, 11)) { const b = e.body; if (!b || e === a || b.inside || b.eye || b.cloak || (b.phase ?? 0) > w.tick || b.beast === 'revenant' || b.beast === 'blob' || !sees(e)) continue; const k = kindOf(e);
    // A changeling playing dead reads as dead; glasses know no better than anybody.
    const hp = !(n & 1) || b.chassis ? -1 : b.life.state === IS_DEAD ? 99 : Math.min(20, Math.ceil((wounds(e) / (k ? k.crit : 100)) * 10)), sh = n & 2 && !k && !b.chassis && (shielded(e) || b.gifts?.on.fakeshield) ? 1 : 0, rec = n & 2 && !k ? FILE[w.round?.records.get(w.nameOf(e))?.status ?? 'none'] : 0; if (hp > 0 || sh || rec || hp === 0) out.push([e.id, hp, sh, rec]); }
  return out.length ? out.sort((p, q) => p[0] - q[0]) : undefined;
}
