// Who somebody is: traits, what they want and fear, who they are tied to, their quirks and
// their way of speaking. Drawn once from the shift's dice and then fixed.
import type { Rng } from '../rng.ts';
import characterList from '../../content/ours/characters.json' with { type: 'json' };
import pursuits from '../../content/ours/pursuits.json' with { type: 'json' };
import quirkList from '../../content/ours/quirks.json' with { type: 'json' };

export const TRAITS = ['bravery', 'diligence', 'sociability', 'honesty', 'temper', 'curiosity', 'greed', 'loyalty', 'paranoia', 'competence', 'humour'] as const;
export type Trait = (typeof TRAITS)[number];
export interface Habit { do: string; what?: string; every: number; say?: string[] }
export interface Quirk { id: string; name: string; note: string; trait?: Partial<Record<Trait, number>>; weight?: Record<string, number>; habit?: Habit; shun?: string; flag?: string; style?: string; say?: Record<string, string[]> }
/** A sort of person: how they come across, what they are inclined to, and their own way of saying the usual things. */
export interface Character { id: string; name: string; look: string; trait: Partial<Record<Trait, number>>; styles: string[]; weight?: Record<string, number>; say: Record<string, string[]> }
export const CHARACTERS = characterList as unknown as Character[];
export const QUIRKS = quirkList as unknown as Quirk[];
export const WANTS = ['a transfer home', 'a promotion', 'a decent meal', 'to be left alone', 'somebody to talk to', 'a bigger bunk', 'their pay on time', 'to be taken seriously', 'a quiet shift', 'a good story to tell', 'their old job back', 'to prove somebody wrong', 'enough money to quit', 'to finish one book', 'a reason to stay', 'a decent cup of coffee'] as const;
export const FEARS = ['fire', 'the void', 'the dark', 'blood', 'small rooms', 'crowds', 'being blamed', 'being alone', 'needles', 'the engine', 'losing this job', 'loud noises'] as const;
export const TIES = ['friend', 'rival', 'old flame', 'owes you', 'you owe them', 'trained you', 'card partner', 'grudge', 'cousin', 'bunkmate'] as const;
export type Tie = (typeof TIES)[number];

export interface Nature {
  trait: Record<Trait, number>; attitude: 'loves the job' | 'does the job' | 'hates the job'; want: string; fear: string; quirks: Quirk[]; style: string; character: Character;
  has(flag: string): boolean; weight(goal: string): number; shuns(what: string): boolean; lines(when: string): string[];
}
const STYLES = ['plain', 'plain', 'terse', 'chatty', 'formal', 'gloomy', 'cheery', 'nervous', 'dock', 'northern', 'drawl', 'laidback', 'oldhand'];
const HEADY = /^(Captain|Head|Chief|Research|Quarter|Warden)/;

/** Goes by the name, so it is the same person every shift, and whoever wears their face looks the part. */
export const characterOf = (name: string) => CHARACTERS[hash(name) % CHARACTERS.length];
export function born(r: Rng, job: string, name: string): Nature {
  const character = characterOf(name);
  // Two dice each, so most people are ordinary and a few are not.
  const trait = Object.fromEntries(TRAITS.map((t) => [t, Math.round((r.next() + r.next()) * 50)])) as Record<Trait, number>;
  if (HEADY.test(job)) { trait.loyalty = Math.max(trait.loyalty, 55); trait.competence = Math.max(trait.competence, 45); } if (/Security|Warden/.test(job)) trait.bravery = Math.max(trait.bravery, 50); if (/Clown|Mime/.test(job)) trait.humour = Math.max(trait.humour, 75);
  const quirks: Quirk[] = [r.pick(QUIRKS)]; if (r.chance(0.55)) { const b = r.pick(QUIRKS); if (b !== quirks[0] && !(b.flag && b.flag === quirks[0].flag) && !(/dry/.test(b.flag ?? '') && quirks[0].id === 'lush')) quirks.push(b); }
  if (/Medical|Paramedic|Botanist|Janitor|Chef/.test(job)) for (let i = 0; i < quirks.length; i++) if (/squeamish|germs/.test(quirks[i].id)) quirks[i] = QUIRKS.find((q) => q.id === 'hummer')!; // nobody hires a surgeon who faints
  for (const q of quirks) for (const t in q.trait) trait[t as Trait] = Math.max(0, Math.min(100, trait[t as Trait] + q.trait[t as Trait]!));
  for (const t in character.trait) trait[t as Trait] = Math.max(0, Math.min(100, trait[t as Trait] + character.trait[t as Trait]!));
  const mood = r.next() * 100 + trait.diligence * 0.6;
  const usual = r.pick(STYLES), style = quirks.find((q) => q.style)?.style ?? (character.styles[hash(`${name}.`) % character.styles.length] || usual), attitude = mood > 105 ? 'loves the job' : mood > 50 ? 'does the job' : 'hates the job';
  const want = r.pick(WANTS);
  return ways({ trait, attitude, want, fear: r.pick(FEARS), quirks, style, character });
}
/** What follows from who they are. */
export function ways(n: Omit<Nature, 'has' | 'weight' | 'shuns' | 'lines'>): Nature {
  const { quirks, character, attitude, want } = n, pull = (pursuits.wants as Record<string, { weight?: Record<string, number> }>)[want]?.weight;
  return Object.assign(n, {
    has: (f: string) => quirks.some((q) => q.flag === f),
    weight: (g: string) => { let w = (pull?.[g] ?? 1) * (character.weight?.[g] ?? 1); for (const q of quirks) w *= q.weight?.[g] ?? 1; return g === 'duty' ? w * (attitude === 'loves the job' ? 1.15 : attitude === 'hates the job' ? 0.85 : 1) : w; },
    shuns: (x: string) => quirks.some((q) => q.shun && new RegExp(`(^|\\|)(${q.shun})`).test(x)),
    lines: (when: string) => quirks.flatMap((q) => q.say?.[when] ?? []),
  });
}
export const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
/** Who this person already had dealings with before the shift. Both sides agree, because both read the same crew list. */
export function ties(me: string, crew: string[]): { name: string; tie: Tie }[] {
  const ring = [...new Set([...crew, me])].sort((a, b) => hash(a) - hash(b)), i = ring.indexOf(me), n = ring.length; if (n < 3) return [];
  return [ring[(i + 1) % n], ring[(i + n - 1) % n]].map((o) => {
    const t = TIES[hash([me, o].sort().join('+')) % TIES.length]; const first = hash(me) < hash(o);
    return { name: o, tie: t === 'owes you' ? (first ? 'owes you' : 'you owe them') : t === 'you owe them' ? (first ? 'you owe them' : 'owes you') : t };
  });
}
export const FEELS: Record<Tie, Record<string, number>> = {
  friend: { like: 35, trust: 30 }, rival: { like: -15, trust: -5, skill: 10 }, 'old flame': { like: 15, trust: -10, grudge: 15 }, 'owes you': { debt: 0, trust: -5 }, 'you owe them': { debt: 40, like: 5 }, 'trained you': { trust: 25, skill: 30, like: 10 }, 'card partner': { like: 25, trust: 10 }, grudge: { like: -30, trust: -20, grudge: 45 }, cousin: { like: 20, trust: 25 }, bunkmate: { like: 10, trust: 10 },
};
