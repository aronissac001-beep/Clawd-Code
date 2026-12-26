import { afterEach, describe, expect, test, vi } from 'vitest';
import { Wit, fit, startWit } from '../server/wit.ts';
import type { Ask, Call } from '../server/wit.ts';
import type { Phrase } from '../sim/mind/mind.ts';

const line = (o: Partial<Phrase> = {}): Phrase => ({ act: 'how.ok', slots: { where: 'the Kitchen' }, facts: [], mood: 'ok', style: 'plain', to: 'Ann', line: 'I was in the Kitchen earlier', ...o });
const wait = () => new Promise((r) => setTimeout(r, 5)), say = (w: Wit, p = line()) => new Promise<string | null>((r) => w.phrase(p, r));
const wit = (value: string | null, budget = 1, seen: Ask[] = []) => { const w = new Wit((async (a) => { seen.push(a); return { value, usage: { input: 100, output: 20 } }; }) as Call, budget, [4, 20]); w.said('Ann Teller', 'blah blah'); return w; };
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe('optional AI small talk', () => {
  test('is off unless the host sets a key and a budget', async () => { vi.stubEnv('ANTHROPIC_API_KEY', ''); expect(await startWit('/tmp')).toBeNull(); vi.stubEnv('ANTHROPIC_API_KEY', 'x'); vi.stubEnv('WIT_BUDGET_USD', ''); expect(await startWit('/tmp')).toBeNull(); });
  test('rewords replies to people only, and never sends what the bot did not say', async () => {
    const seen: Ask[] = [], w = wit('Kitchen shift, the Kitchen all morning', 1, seen); expect(await say(w)).toBe('Kitchen shift, the Kitchen all morning'); expect(await say(w, line({ to: 'Bo' }))).toBeNull(); expect(seen).toHaveLength(1);
    expect(Object.keys(JSON.parse(seen[0].user)).sort()).toEqual(['line', 'manner', 'mood']); expect(seen[0].user).not.toContain('blah');
  });
  test('throws away lines that drop a place, add a name or carry markup', () => { const l = 'I was in the Kitchen earlier', s = ['the Kitchen']; expect(fit('been stuck in the Kitchen', l, s)).toBeTruthy(); for (const bad of ['been around', 'in the Kitchen with Mara', '<b>the Kitchen</b>', `the Kitchen ${'very '.repeat(40)}busy`, '']) expect(fit(bad, l, s), bad).toBeNull(); });
  test('sorts only words a person typed, only into the allowed intents', async () => {
    const w = wit('joke'), got: string[] = []; expect(w.classify('what a bot said', () => {})).toBe(false); expect(w.classify('blah blah', (a) => got.push(a))).toBe(true); expect(w.classify('blah blah', () => {})).toBe(false); await wait(); expect(got).toEqual(['joke']);
    const evil = wit('attackorder'); evil.classify('blah blah', (a) => got.push(a)); await wait(); expect(got).toEqual(['joke', 'unknown']);
  });
  test('stops at the budget, counting the worst case before each call', async () => { const seen: Ask[] = [], w = wit('the Kitchen', 0.024, seen); for (let i = 0; i < 40; i++) await say(w); expect(seen.length).toBeGreaterThan(0); expect(w.spent).toBeLessThanOrEqual(0.024); const n = seen.length; expect(await say(w)).toBeNull(); expect(seen).toHaveLength(n); });
  test('gives up after two seconds and on any error', async () => {
    vi.useFakeTimers(); let stopped = false; const slow = new Wit((_, s) => new Promise(() => s.addEventListener('abort', () => { stopped = true; })), 1, [4, 20]); slow.said('Ann Teller', 'x'); const p = say(slow); await vi.advanceTimersByTimeAsync(2001); expect(await p).toBeNull(); expect(stopped).toBe(true); expect(slow.spent).toBeGreaterThan(0);
    const bad = new Wit(async () => { throw new Error('429'); }, 1, [4, 20]); bad.said('Ann Teller', 'x'); expect(await say(bad)).toBeNull();
  });
});
