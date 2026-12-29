// What can be made, from what, and what has to be learnt first. Only SS14's data and the sums on it, so
// that the client's screens and the crew's heads can both read it like a printed manual.
import data from '../content/generated/science.json' with { type: 'json' };
import own from '../content/ours/pipes.json' with { type: 'json' };
import { PROTOS, UNUSED } from './content.ts';

export interface Recipe { p: string; s: number; m: Record<string, number>; n: string; fixed?: number }
export interface Tech { id: string; name: string; disc: string; tier: number; cost: number; gives: string[]; needs: string[] }
export interface Field { id: string; name: string; color: string; tiers: Record<string, number> }
const useful = (l: string[], all: Record<string, Recipe>) => l.filter((r) => all[r] && !UNUSED.test(all[r].p)), every = { ...data.recipes, ...own.recipes } as unknown as Record<string, Recipe>;
export const RECIPES = Object.fromEntries(Object.entries(every).filter(([, r]) => !UNUSED.test(r.p))), PACKS = { ...data.packs, ToolsStatic: [...data.packs.ToolsStatic, ...Object.keys(own.recipes)] } as unknown as Record<string, string[]>, TECHS = new Map((data.techs as Tech[]).map((t) => ({ ...t, gives: useful(t.gives, every) })).filter((t, i) => t.gives.length || !(data.techs as Tech[])[i].gives.length).map((t) => [t.id, t])), FIELDS = data.fields as unknown as Field[], MATS = data.mats as unknown as Record<string, { name: string; sheet?: string; color?: string }>;
export const ORES = data.ores as unknown as Record<string, { p: string; min: number; max: number }>, VEINS = data.veins as unknown as Record<string, number>;
/** Which packs' recipes unlocked technology allows here. */
export const canMake = (p: string, done: string[]): string[] => { const l = PROTOS[p]?.lathe; if (!l) return []; const known = new Set(done.flatMap((t) => TECHS.get(t)?.gives ?? [])); return [...new Set([...l.st.flatMap((k) => PACKS[k] ?? []), ...l.dy.flatMap((k) => PACKS[k] ?? []).filter((r) => known.has(r))])].filter((r) => PROTOS[RECIPES[r]?.p]); };
export const costOf = (p: string, id: string): Record<string, number> => { const r = RECIPES[id], use = r.fixed ? 1 : PROTOS[p].lathe!.use; return Object.fromEntries(Object.entries(r.m).map(([k, n]) => [k, Math.ceil(n * use)])); };
/** Why a technology cannot be had yet, or nothing. */
export function blocked(sci: { pts: number; done: string[] }, t: Tech): string {
  if (sci.done.includes(t.id)) return 'Done'; const need = t.needs.find((n) => TECHS.has(n) && !sci.done.includes(n)); if (need) return `Needs ${TECHS.get(need)!.name}`;
  for (let k = 1; k < t.tier; k++) { const all = [...TECHS.values()].filter((q) => q.disc === t.disc && q.tier === k), share = FIELDS.find((f) => f.id === t.disc)?.tiers[String(k + 1)] ?? 0.75, left = Math.ceil(all.length * share) - all.filter((q) => sci.done.includes(q.id)).length; if (left > 0) return `Needs ${left} more from tier ${k}`; }
  return sci.pts < t.cost ? `${Math.ceil(t.cost - sci.pts)} points short` : '';
}
