// The guidebook, the same pages in the menu and on the PDA. Jobs and chemicals are looked up rather than written twice.
import pages from '../content/ours/guide.json' with { type: 'json' };
import duties from '../content/ours/duties.json' with { type: 'json' };
import { DEPARTMENTS, JOBS } from '../sim/content.ts';
import { h } from './dom.ts';
import { book } from './lab.ts';

export const PAGES = pages;
export const DUTY = duties as Record<string, string>;
/** `mine` is the reader's own job, which comes first. */
export function guidebook(open = '', mine = ''): HTMLElement {
  const job = (j: (typeof JOBS)[number]) => h('details', { open: j.id === mine }, h('summary', {}, j.name), h('p', {}, DUTY[j.id] ?? j.desc), h('p', { class: 'hint' }, DEPARTMENTS[j.department]?.name ?? j.department));
  const extra: Record<string, () => (Node | null)[]> = { jobs: () => [...JOBS.filter((j) => j.id === mine), ...JOBS.filter((j) => j.id !== mine)].map(job), chemistry: () => [book('Every mixture')] };
  return h('div', { class: 'guide' }, pages.map((p) => { const d = h('details', { open: p.id === open }, h('summary', {}, p.title), p.text.map((t) => h('p', {}, t))) as HTMLDetailsElement, more = extra[p.id]; if (more) { const fill = () => { if (d.open && !d.dataset.full) { d.dataset.full = '1'; d.append(...more().filter((n): n is Node => !!n)); } }; d.ontoggle = fill; fill(); } return d; }));
}
