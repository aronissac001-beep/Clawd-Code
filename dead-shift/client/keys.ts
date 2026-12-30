// The keyboard: what each key does on a desktop, in the order the guide lists it. `code` is where the key is, whatever is printed on it.
import { applySettings, buzz, h, settings } from './dom.ts';

export const KEYS: [string, [string, string][]][] = [
  ['Moving', [['W A S D', 'Run. The arrow keys work too'], ['Shift', 'Hold to walk, so you do not slip'], ['Wheel', 'Look closer or further']]],
  ['Mouse', [['Click', 'Use what is in your hand on it, or pick it up'], ['Right-click', 'Everything you can do with it'], ['Shift + click', 'Look at it'], ['Ctrl + click', 'Pull it'], ['Middle click', 'Point at it']]],
  ['Hands', [['X', 'Swap hands'], ['Z', 'Use what you hold'], ['E', 'Wear it, or put it in your bag'], ['Q', 'Drop it, or let go'], ['R', 'Throw it where you click next'], ['B', 'Open your bag'], ['1 2 3', 'Belt, left pocket, right pocket'], ['C', 'Pull what is under the mouse, or let go'], ['J', 'Breathe from a tank']]],
  ['Trouble', [['F', 'Fight. Click to attack, hold to keep going, right-click for a wide swing'], ['V', 'Shove towards the mouse'], ['8 4 5 6 1 3', 'On the number pad: aim for the head, arms, chest or legs. The little figure does the same'], ['G', 'The first button by your hands: struggle, break out, put out a fire'], ['4 to 9', 'Your special powers, in order']]],
  ['Talking', [['T', 'Say something. Enter works too'], ['Y', 'Use the radio'], ['U', 'Whisper'], ['M', 'Do something, such as waving'], ['; :e # *', 'Begin a message with these for radio, a department, a whisper or an action']]],
  ['Screens', [['P', 'Your PDA'], ['N', 'Map'], ['K', 'Build, with material in hand'], ['H', 'This list'], ['Esc', 'Close, cancel, or the menu']]],
];
/** Keys somebody has moved: what a key does as it comes, and where they want it. */
const moved = () => settings.keys as Record<string, string>, codeOf = (k: string) => `Key${k}`, plain = (c: string) => c.replace(/^Key|^Digit/, '');
/** What the key just pressed stands for. Swapping two keys is two entries, so nothing is ever left with no key. */
export const meant = (code: string) => { const m = moved(); for (const [a, b] of Object.entries(m)) if (b === code) return a; return m[code] ? '' : code; };
/** Which key does that now, for the labels. */
export const keyFor = (k: string) => k.split(' ').map((q) => (/^[A-Z]$/.test(q) ? plain(moved()[codeOf(q)] ?? q) : q)).join(' ');
const FREE = /^Key[A-Z]$/;
function move(from: string, to: string) { const m = moved(), was = m[from] ?? from, other = meant(to); if (other === from) return; m[from] = to; if (other) m[other] = was; for (const k of Object.keys(m)) if (m[k] === k) delete m[k]; relabel(); }
function relabel() { applySettings(); for (const q of document.querySelectorAll<HTMLElement>('kbd[data-k]')) q.textContent = keyFor(q.dataset.k!); }
export const keyList = () => KEYS.map(([name, l]) => h('section', { class: 'keylist' }, h('h3', {}, name), h('dl', {}, l.flatMap(([k, what]) => [h('dt', {}, h('kbd', {}, keyFor(k))), h('dd', {}, what)]))));
/** The list to change them by: press one, then the key it should be. */
export function keyChanger(): HTMLElement {
  const box = h('div', { class: 'rekey' }); let wait = '', stop = () => {};
  const catchKey = (e: KeyboardEvent) => { e.preventDefault(); e.stopImmediatePropagation(); if (e.code === 'Escape') { stop(); draw(); return; } if (!FREE.test(e.code)) { note.textContent = 'Only the letters can be changed.'; return; } move(wait, e.code); buzz(8); stop(); draw(); };
  stop = () => { wait = ''; removeEventListener('keydown', catchKey, true); };
  const note = h('p', { class: 'hint', 'aria-live': 'polite' }), rows = () => KEYS.flatMap(([, l]) => l).flatMap(([k, what]) => (k === 'W A S D' ? [['W', 'Up'], ['A', 'Left'], ['S', 'Down'], ['D', 'Right']] : /^[A-Z]$/.test(k) ? [[k, what.split('. ')[0]]] : []));
  const draw = () => { if (wait && !box.isConnected) stop(); note.textContent = wait ? 'Press the letter you want for it. Esc leaves it as it is.' : 'Press one, then the letter you want for it. If that letter is taken, the two change places.';
    box.replaceChildren(note, h('div', { class: 'rekeys' }, rows().map(([k, what]) => h('button', { class: wait === codeOf(k) ? 'on' : '', onclick: (e: Event) => { (e.currentTarget as HTMLElement).blur(); stop(); wait = codeOf(k); addEventListener('keydown', catchKey, true); draw(); } }, h('kbd', {}, wait === codeOf(k) ? '…' : keyFor(k)), h('span', {}, what)))), Object.keys(moved()).length ? h('button', { class: 'pill', onclick: () => { stop(); settings.keys = {}; relabel(); draw(); } }, 'Put them all back') : ''); };
  draw(); return box;
}
