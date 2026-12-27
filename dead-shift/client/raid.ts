// What the operatives and their bomb put on screen: the keypad, the helm, the declaration, and the pinpointer's needle.
import { buzz, h } from './dom.ts';
type Kid = Node | string | null | false | undefined | Kid[]; type Send = (m: object) => void;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
let typed = '', at = 0, war = '';

/** Fills a sheet for one of their machines, or says it is not one of them. */
export function raidPanel(u: any, frame: (t: string, ...b: Kid[]) => void, send: Send, again: () => void): boolean {
  const set = (what: string, o: object = {}) => () => { buzz(12); send({ t: 'set', id: u.id, do: what, ...o }); };
  if (u.kind === 'bomb') {
    if (at !== u.id) { at = u.id; typed = ''; } const press = (n: string) => () => { buzz(6); typed = n === 'C' ? '' : typed.length < 6 ? typed + n : typed; again(); };
    const face = h('div', { class: `bomb${u.armed ? ' live' : ''}`, role: 'timer', 'aria-label': `Timer at ${mmss(u.left)}` }, h('b', {}, mmss(u.left)), h('span', {}, u.armed ? 'Armed' : !u.disk ? 'No disk' : !u.ok ? 'Enter the code' : !u.fixed ? 'Not bolted down' : u.cool ? `Resetting, ${u.cool} s` : 'Ready to arm'));
    if (u.armed) { frame(u.n, face, h('button', { class: 'wide warn', onclick: set('disarm') }, 'Disarm it'), h('p', { class: 'hint' }, `Takes ${u.sec} seconds with your hands inside it. Moving or being hit starts it over.`)); return true; }
    frame(u.n, face, !u.disk ? h('p', { class: 'hint' }, 'It has a slot for an authentication disk. Tap it with the disk in your hand.') : !u.ok ? h('div', { class: 'pad' }, h('output', {}, typed.padEnd(6, '·')), ...['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0'].map((n) => h('button', { onclick: press(n), 'aria-label': n === 'C' ? 'Clear' : n }, n)), h('button', { class: 'ok', disabled: typed.length < 6, onclick: () => { set('code', { s: typed })(); typed = ''; again(); } }, 'Enter')) : [
      h('div', { class: 'ctl' }, h('span', {}, 'Timer'), h('div', { class: 'step' }, h('button', { class: 'round', 'aria-label': 'Less time', onclick: set('time', { v: u.left - 30 }) }, '−'), h('b', {}, mmss(u.left)), h('button', { class: 'round', 'aria-label': 'More time', onclick: set('time', { v: u.left + 30 }) }, '+'))),
      h('div', { class: 'ctl' }, h('span', {}, 'Floor bolts'), h('button', { class: `pill switch${u.fixed ? ' lit' : ''}`, role: 'switch', 'aria-checked': !!u.fixed, onclick: set('fix') }, u.fixed ? 'Down' : 'Up')), h('button', { class: 'wide warn', disabled: !u.fixed || !!u.cool, onclick: set('arm') }, 'Arm it')],
      u.disk ? h('button', { class: 'link', onclick: set('eject') }, 'Take the disk out') : null); return true;
  }
  if (u.kind === 'helm') {
    const say = u.at === 'going' ? `Closing on the ${u.to}. ${u.left} s.` : u.at === 'leaving' ? `Casting off in ${u.left} s.` : u.at === 'docked' ? `Tied up at the ${u.to}.` : u.hold ? `You gave them your word: ${mmss(u.hold)} left.` : 'Holding out of sight of the station.';
    frame(u.n, h('p', { class: 'big' }, say), u.at === 'away' || u.at === 'docked' ? h('button', { class: `wide${u.at === 'away' ? ' warn' : ''}`, disabled: !!u.hold, onclick: set('go') }, u.at === 'away' ? 'Launch' : 'Cast off') : null, h('p', { class: 'hint' }, u.at === 'away' ? 'Make sure everybody has what they need. Buy it from the Role page of your PDA.' : 'Whoever is not aboard stays behind.')); return true;
  }
  if (u.kind === 'war') {
    const box = h('input', { maxLength: 160, placeholder: u.text, 'aria-label': 'Declaration', value: war, oninput: () => { war = box.value; } });
    frame(u.n, u.why ? h('p', { class: 'big' }, u.why) : [h('p', {}, `Tell the whole station you are coming. Each of you gets ${u.extra} more telecrystals. They get ${u.min} minutes to prepare, and you may not launch before then.`), h('div', { class: 'stack' }, box, h('button', { class: 'wide warn', onclick: set('war', { s: war }) }, 'Declare war'))]); return true;
  }
  return false;
}
/** The needle, and how far off the disk is. */
export function needle(p: { a: number; d: number }): HTMLElement { const say = ['Right here', 'Close', 'Some way off', 'Far'][p.d]; return h('div', { class: 'pin', role: 'img', 'aria-label': `The disk is ${say.toLowerCase()}` }, p.d ? h('i', { style: { transform: `rotate(${(p.a * 180) / Math.PI}deg)` } }) : h('i', { class: 'here' }), h('span', {}, say)); }
