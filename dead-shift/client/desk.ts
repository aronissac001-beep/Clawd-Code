// The plain screen most small machines share, and the two that want more: the jukebox and the mirror.
import { buzz, h } from './dom.ts';

const mem = { id: 0, text: '', tab: 'hair' };
const NAMES: Record<string, string> = { cia: 'Agent', gt: 'Goatee', fumanchu: 'Drooping', '3oclock': 'Stubble', '5oclockmoustache': 'Stubble and moustache', underc: 'Undercut', gelled: 'Slicked', father: 'Dad', mulder: 'Side part', volaju: 'Volume', shorthair2: 'Short', shorthair3: 'Shorter' };
const nice = (s: string) => NAMES[s] ?? (s ? s[0].toUpperCase() + s.slice(1).replace(/([a-z])(bun|curl|beard|ponytail|fringe|stache|cut|out|rows)$/, '$1 $2') : 'None');
/** Choices of one kind keep a row to themselves; the odd switches share one. */
function rows(btns: any[][]): any[][][] { const by = new Map<string, any[][]>(); for (const b of btns) { const one = btns.filter((q) => q[0] === b[0]).length < 2, k = one ? '' : b[0]; by.set(k, [...(by.get(k) ?? []), b]); } return [...by.values()]; }
export function deskPanel(u: any, frame: (t: string, ...b: any[]) => void, send: (m: object) => void, map: () => Node): boolean {
  if (!/^(desk|juke|mirror)$/.test(u.kind)) return false; if (mem.id !== u.id) Object.assign(mem, { id: u.id, text: '', tab: 'hair' });
  const run = (what: string, v = 0, s = '') => () => { buzz(8); send({ t: 'set', id: u.id, do: what, v, s }); };
  if (u.kind === 'juke') { frame('Jukebox', h('p', { class: 'hint' }, u.on ? `Playing "${u.tunes[u.now]}".` : 'Quiet. Pick something.'), h('div', { class: 'tunes' }, u.tunes.map((t: string, i: number) => h('button', { class: u.on && i === u.now ? 'on' : '', 'aria-pressed': u.on && i === u.now, onclick: run('tune', i) }, t))), u.on ? h('div', { class: 'row' }, h('button', { class: 'pill', onclick: run('stop') }, 'Stop the music')) : null); return true; }
  if (u.kind === 'mirror') {
    const tabs = [['hair', 'Hair'], ['color', 'Colour'], ...(u.beards.length > 1 ? [['beard', 'Beard']] : [])]; const now = mem.tab === 'hair' ? u.hair : mem.tab === 'color' ? u.color : u.beard, list: string[] = mem.tab === 'hair' ? u.hairs : mem.tab === 'color' ? u.colors : u.beards; const draw = () => deskPanel(u, frame, send, map);
    frame('Mirror', h('div', { class: 'chips' }, tabs.map(([k, n]) => h('button', { class: mem.tab === k ? 'on' : '', onclick: () => { mem.tab = k; draw(); } }, n))), h('div', { class: mem.tab === 'color' ? 'swatches' : 'tunes' }, list.map((s, i) => h('button', { class: s === now ? 'on' : '', 'aria-pressed': s === now, 'aria-label': mem.tab === 'color' ? `Colour ${i + 1}` : nice(s), style: mem.tab === 'color' ? { background: s } : {}, onclick: run(mem.tab, 0, s) }, mem.tab === 'color' ? '' : nice(s)))), h('p', { class: 'hint' }, 'It takes three seconds. Stand still.')); return true;
  }
  const inp = u.ask ? h('input', { type: 'text', maxlength: u.ask.max, value: mem.text, placeholder: u.ask.label, 'aria-label': u.ask.label, autocomplete: 'off', oninput: (e: Event) => { mem.text = (e.target as HTMLInputElement).value; }, onkeydown: (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === 'Enter') go(); } }) as HTMLInputElement : null, go = () => { buzz(8); send({ t: 'set', id: u.id, do: u.ask.do, v: 0, s: inp!.value }); mem.text = ''; inp!.value = ''; };
  frame(u.title ?? u.n, u.note ? h('p', { class: 'hint' }, u.note) : null, u.map ? map() : null, u.rows?.length ? h('ul', { class: `readout${u.mono ? ' mono' : ''}` }, u.rows.map((r: any[]) => h('li', { class: r[2] ? 'bad' : '' }, h('span', {}, r[0]), h('b', {}, r[1])))) : null,
    ...(u.steps ?? []).map((s: any[]) => h('div', { class: 'ctl' }, h('span', {}, s[0]), h('div', { class: 'step' }, h('button', { class: 'round', 'aria-label': `${s[0]}: less`, onclick: run(s[2], s[3]) }, '−'), h('b', {}, s[1]), h('button', { class: 'round', 'aria-label': `${s[0]}: more`, onclick: run(s[2], s[4]) }, '+')))),
    ...rows(u.btns ?? []).map((l: any[]) => h('div', { class: l.length > 4 ? 'tunes' : 'keys' }, l.map((b: any[]) => h('button', { class: `pill${b[4] ? ' on' : ''}`, 'aria-pressed': !!b[4], onclick: run(b[0], b[1], b[2]) }, b[3])))), inp ? h('div', { class: 'ask' }, inp, h('button', { class: 'pill lit', onclick: go }, u.ask.go)) : null);
  return true;
}
