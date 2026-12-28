// The departments and what they ask of one another: the part of the board that is printed on it, and so is
// known to anybody. Shared by the board itself and by everyone who reads it.
import rules from '../../content/ours/board.json' with { type: 'json' };
import { JOB } from '../content.ts';
import { RECIPES } from '../recipes.ts';

/** Something one department wants from another. */
export interface Ask { no: number; id: string; name: string; from: string; to: string; by: string; at: number; taken: string; done: string }
export interface Tie { a: string; b: string; n: number; why: string }
/** The board as it reads on a PDA. */
export interface BoardView { dept: string; aims: Record<string, [string, number, number, boolean][]>; own: [string, number, number, boolean] | null; ties: Tie[]; asks: Ask[]; rush: { text: string; have: number; n: number; until: number; dept: string; area: string; come: boolean; item: string; what: string } | null; help: string; ownHelp: string; /** What they mean to take home. */ keep: string }
export const TEAMS = ['Command', 'Security', 'Engineering', 'Medical', 'Science', 'Cargo', 'Service'];
export const ASKS = rules.asks as { id: string; re: string; name: string; from: string[]; to: string[] }[];
/** Under this it is a feud, over the other a friendship. */
export const SOUR = -25, WARM = 25;
/** What would settle a request: one of the usual things, or one particular thing some machine can make. */
export function reOf(id: string): RegExp | null { const q = ASKS.find((x) => x.id === id); if (q) return new RegExp(q.re); const p = id.slice(2); return id.startsWith('p:') && MADE.has(p) ? new RegExp(`^${p}$`) : null; }
const MADE = new Set(Object.values(RECIPES).map((r) => r.p));
export const teamOf = (job: string) => (TEAMS.includes(JOB[job]?.department ?? '') ? JOB[job].department : '');
