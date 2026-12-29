// The guidebook, the same pages in the menu and on the PDA. Jobs and chemicals are looked up rather than written twice.
import pages from '../content/ours/guide.json' with { type: 'json' };
import duties from '../content/ours/duties.json' with { type: 'json' };
import { DEPARTMENTS, JOBS } from '../sim/content.ts';
import { h, wording } from './dom.ts';
import { keyList } from './keys.ts';
import { pc } from './screen.ts';
import { book } from './lab.ts';

export const PAGES = pages;
export const DUTY = duties as Record<string, string>;
/** `mine` is the reader's own job, which comes first. */
export function guidebook(open = '', mine = ''): HTMLElement {
  const job = (j: (typeof JOBS)[number]) => h('details', { open: j.id === mine }, h('summary', {}, j.name), h('p', {}, DUTY[j.id] ?? j.desc), h('p', { class: 'hint' }, DEPARTMENTS[j.department]?.name ?? j.department));
  const extra: Record<string, () => (Node | null)[]> = { jobs: () => [...JOBS.filter((j) => j.id === mine), ...JOBS.filter((j) => j.id !== mine)].map(job), chemistry: () => [book('Every mixture')] };
  const keys = () => h('details', { open: open === 'keys' }, h('summary', {}, 'Mouse and keyboard'), keyList());
  const page = (p: (typeof pages)[number]) => { const d = h('details', { open: p.id === open }, h('summary', {}, p.title), p.text.map((t) => h('p', {}, wording.say(t)))) as HTMLDetailsElement, more = extra[p.id]; if (more) { const fill = () => { if (d.open && !d.dataset.full) { d.dataset.full = '1'; d.append(...more().filter((n): n is Node => !!n)); } }; d.ontoggle = fill; fill(); } return d; };
  const list = h('div', { class: 'guide' }), find = h('input', { type: 'search', placeholder: 'Search jobs, systems and chemicals', 'aria-label': 'Search the guide' }) as HTMLInputElement;
  const show = () => {
    const q = find.value.trim().toLowerCase(), has = (...s: string[]) => s.some((t) => t.toLowerCase().includes(q)); if (q.length < 2) return list.replaceChildren(...(pc ? [keys()] : []), ...pages.map(page));
    const mixes = book('Mixtures', q), hits = [...(pc && has('mouse and keyboard', 'keys', 'controls') ? [keys()] : []), ...JOBS.filter((j) => has(j.name)).map(job), ...pages.filter((p) => has(p.title)).map(page), ...(mixes.querySelector('li') ? [mixes] : []), ...pages.filter((p) => !has(p.title) && has(...p.text)).map(page), ...JOBS.filter((j) => !has(j.name) && has(DUTY[j.id] ?? j.desc)).map(job)];
    list.replaceChildren(...(hits.length ? hits : [h('p', { class: 'hint' }, 'Nothing about that. Try a shorter word.')]));
  };
  find.oninput = show; show(); return h('div', { class: 'guidebook' }, find, list);
}
