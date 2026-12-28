// The department board on the PDA: what Head Office wants right now, what each department is after,
// who has asked whom for what, and who is not speaking to whom.
import { ASKS, SOUR, TEAMS, WARM } from '../sim/board.ts';
import type { BoardView } from '../sim/board.ts';
import { DEPARTMENTS } from '../sim/content.ts';
import { buzz, h } from './dom.ts';

type Line = [string, number, number, boolean]; type Kid = Node | string | null | false | undefined;
const mmss = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s)) % 60).padStart(2, '0')}`;
const hue = (d: string) => ({ '--c': DEPARTMENTS[d]?.color?.slice(0, 7) ?? '#9fb5b0' });
/** "3 of 8", and a bar where there is something to fill. */
const aim = ([t, have, n, ok]: Line, few = /no more than|nobody|no two|clean/i.test(t)) => h('li', { class: ok && have >= 0 && !few ? 'done' : '' }, t, have >= 0 && n > 0 && !few ? h('span', { class: 'gauge', role: 'img', 'aria-label': `${have} of ${n}` }, h('i', { style: { width: `${Math.min(100, (have / n) * 100)}%` } })) : null, have >= 0 && (n > 1 || few) ? h('small', {}, few ? `Now: ${have}` : `${Math.min(have, n)} of ${n}`) : null);
const mood = (n: number) => (n <= -60 ? 'Not speaking' : n <= SOUR ? 'Sour' : n < WARM ? 'Civil' : n < 60 ? 'Friendly' : 'Thick as thieves');

let ask = '';
export function drawBoard(v: BoardView | null, me: string, now: number, send: (m: object) => void, again: () => void): Kid[] {
  if (!v) return [h('p', { class: 'hint' }, 'Nothing on the board yet.')]; const out: Kid[] = [], act = (o: object) => () => { buzz(12); send({ t: 'board', ...o }); }, D = v.dept, r = v.rush;
  if (r) out.push(h('div', { class: 'rush' }, h('b', {}, 'Head Office wants'), h('p', {}, `${r.text}.`), h('p', { class: 'hint' }, `${r.have} so far, ${mmss(r.until - now)} left${r.dept && r.dept !== D ? `. ${r.dept} has been asked` : ''}.`)));
  if (D) out.push(h('h3', { style: hue(D) }, `${D} this shift`), h('ul', { class: 'goals aims' }, (v.aims[D] ?? []).map((a) => aim(a))));
  if (v.own) out.push(h('h3', {}, 'Just for you'), h('ul', { class: 'goals aims' }, aim(v.own)));
  const open = v.asks.filter((q) => !q.done), done = v.asks.filter((q) => q.done).slice(-3);
  if (D) {
    out.push(h('h3', {}, 'Between departments')); if (!open.length) out.push(h('p', { class: 'hint' }, 'Nobody has asked anybody for anything.'));
    for (const q of open) out.push(h('div', { class: 'ask', style: hue(q.from) }, h('div', {}, h('b', {}, `${q.from} would like ${q.name}`), h('p', {}, q.taken ? `${q.taken === me ? 'You are' : `${q.taken} is`} seeing to it. Hand it to one of them, or leave it in their front room.` : `Asked ${q.to}. ${q.by}, ${mmss(now - q.at)} ago.`)), q.to === D && !q.taken ? h('button', { class: 'pill hot', onclick: act({ do: 'take', no: q.no }) }, 'I will') : null));
    for (const q of done) out.push(h('p', { class: 'hint' }, `${q.done} of ${q.to} brought ${q.from} ${q.name}.`));
    const l = ASKS.flatMap((q) => q.from.filter((f) => f !== D).slice(0, 1).map((to) => ({ ...q, dept: to }))).filter((q) => !v.asks.some((x) => !x.done && x.from === D && x.id === q.id)), depts = [...new Set(l.map((q) => q.dept))]; if (ask && !depts.includes(ask)) ask = '';
    out.push(h('p', { class: 'hint' }, 'Ask another department for something:'), h('div', { class: 'chips' }, depts.map((d) => h('button', { class: d === ask ? 'on' : '', onclick: () => { ask = ask === d ? '' : d; again(); } }, d))));
    if (ask) out.push(h('div', { class: 'row' }, l.filter((q) => q.dept === ask).map((q) => h('button', { class: 'pill', onclick: () => { act({ do: 'ask', s: q.id, to: ask })(); ask = ''; again(); } }, q.name))));
  }
  const ties = v.ties.filter((t) => !D || t.a === D || t.b === D || Math.abs(t.n) >= WARM); if (ties.length) out.push(h('h3', {}, 'How everybody gets on'), h('ul', { class: 'ties' }, ties.map((t) => h('li', { class: t.n <= SOUR ? 'sour' : t.n >= WARM ? 'warm' : '' }, h('b', {}, `${t.a} and ${t.b}`), h('em', {}, mood(t.n)), t.why ? h('p', {}, `${t.why.charAt(0).toUpperCase()}${t.why.slice(1)}.`) : null))));
  out.push(h('h3', {}, 'Everybody else')); for (const d of TEAMS) if (d !== D && v.aims[d]) out.push(h('details', { class: 'story' }, h('summary', {}, d), h('ul', { class: 'goals aims' }, v.aims[d].map((a) => aim(a))))); return out;
}
/** What came of it all, for the last screen. */
export function boardEnd(b: { aims: { d: string; l: Line[] }[]; own: Record<string, Line>; ties: [string, string, number, string][] } | undefined, you: string): Kid[] {
  if (!b) return []; const mine = b.own[you], n = b.aims.reduce((q, x) => q + x.l.filter((a) => a[3]).length, 0), all = b.aims.reduce((q, x) => q + x.l.length, 0), kept = Object.entries(b.own).filter(([k, a]) => a[3] && k !== you);
  return [h('h2', {}, 'Objectives'), h('p', {}, `${n} of ${all} met.`), mine ? h('ul', { class: 'goals' }, h('li', { class: mine[3] ? 'done' : 'not' }, `Yours: ${mine[0].charAt(0).toLowerCase()}${mine[0].slice(1)}`)) : null,
    h('div', { class: 'depts' }, b.aims.map((x) => h('div', { style: hue(x.d) }, h('b', {}, x.d), h('ul', { class: 'goals' }, x.l.map((a) => h('li', { class: a[3] ? 'done' : 'not' }, a[0])))))),
    b.ties.length ? h('ul', { class: 'facts' }, b.ties.map(([a, c, k, why]) => h('li', {}, `${a} and ${c} ended the shift ${k < 0 ? 'on bad terms' : 'as friends'}${why ? `: ${why}` : ''}.`))) : null,
    kept.length ? h('p', { class: 'hint' }, `Got what they were quietly after: ${kept.map(([k, a]) => `${k} (${a[0].charAt(0).toLowerCase()}${a[0].slice(1)})`).slice(0, 8).join(', ')}.`) : null];
}
