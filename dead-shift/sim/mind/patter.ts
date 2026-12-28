// Their own turns of phrase, understood the way a colleague would: "another one. Bo, is it" is a hello.
import characters from '../../content/ours/characters.json' with { type: 'json' };
import quirks from '../../content/ours/quirks.json' with { type: 'json' };
import small from '../../content/ours/smalltalk.json' with { type: 'json' };
import topics from '../../content/ours/topics.json' with { type: 'json' };

export type Patter = 'greet' | 'chat' | 'joke' | 'huh' | 'bye' | 'yes' | 'no';
const AS: Record<string, Patter> = { greet: 'greet', greetBack: 'greet', how: 'chat', thanks: 'chat', bye: 'bye', 'order.yes': 'yes', 'order.no': 'no', insulted: 'chat', joke: 'joke', unsure: 'huh', flee: 'chat', idle: 'chat', about: 'chat' };
const split = (s: string) => [...new Set(s.toLowerCase().replace(/\{\w+\}/g, ' ').replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' '))].filter(Boolean);
const LINES: { act: Patter; words: string[]; size: number }[] = [], BY = new Map<string, number[]>();
function add(act: Patter, l: string) { if (/\{(news|doing|a|b)\}/.test(l)) return; const w = split(l); if (w.length < 3) return; const i = LINES.push({ act, words: w, size: 0 }) - 1; for (const x of w) { const q = BY.get(x); if (q) q.push(i); else BY.set(x, [i]); } }
for (const c of characters) for (const [k, l] of Object.entries(c.say as Record<string, string[]>)) if (AS[k]) for (const s of l) add(AS[k], s);
for (const t of topics.topics) for (const s of [...t.like, ...t.hate]) add('chat', s);
for (const s of [...topics.agree, ...topics.differ, ...topics.again, ...topics.same, ...small.idle, ...Object.values(small.dept).flat()]) add('chat', s);
for (const q of quirks as { say?: Record<string, string[]>; habit?: { say?: string[] } }[]) for (const s of [...q.say?.idle ?? [], ...(q.habit && 'do' in q.habit && q.habit.do !== 'emote' ? q.habit.say ?? [] : [])]) add('chat', s);

/** Rare words say which line it is; "i", "the" and "it" say nothing. A word none of them uses counts against. */
const heft = (x: string) => { const n = BY.get(x)?.length ?? 0; return n > 40 ? 0.15 : n > 15 ? 0.35 : n > 6 ? 0.65 : 1; }, sum = (w: string[]) => w.reduce((a, x) => a + heft(x), 0);
for (const l of LINES) l.size = sum(l.words);
let last = '', was: Patter | null = null; // a room full of people hears the same line
/** What sort of remark this is, if it is one of those, typing mistakes and all. */
export function patter(text: string): Patter | null {
  if (text === last) return was; last = text; was = null; const w = split(text); if (w.length < 3 || w.length > 40) return null; const n = new Map<number, number>(); for (const x of w) for (const i of BY.get(x) ?? []) n.set(i, (n.get(i) ?? 0) + heft(x));
  const all = sum(w); let best = w.length < 6 ? 0.72 : 0.62; for (const [i, c] of n) { if (c < 1.4) continue; const s = Math.min(c / LINES[i].size, (c + Math.min(0.9, all - c)) / all); if (s > best) { best = s; was = LINES[i].act; } } return was;
}
