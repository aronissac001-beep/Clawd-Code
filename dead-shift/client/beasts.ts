// What the creatures look like. The client draws them and nothing more; their numbers stay in the simulation.
import table from '../content/generated/beasts.json' with { type: 'json' };
import own from '../content/ours/beasts.json' with { type: 'json' };
export const KINDS = { ...table, ...own.own } as unknown as Record<string, { name: string; pics: [string, number][]; moving?: string; deadPics: [string, number][] }>;
