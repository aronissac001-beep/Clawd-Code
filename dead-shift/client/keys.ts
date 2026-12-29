// The keyboard: what each key does on a desktop, in the order the guide lists it. `code` is where the key is, whatever is printed on it.
import { h } from './dom.ts';

export const KEYS: [string, [string, string][]][] = [
  ['Moving', [['W A S D', 'Run. The arrow keys work too'], ['Shift', 'Hold to walk, so you do not slip'], ['Wheel', 'Look closer or further']]],
  ['Mouse', [['Click', 'Use what is in your hand on it, or pick it up'], ['Right-click', 'Everything you can do with it'], ['Shift + click', 'Look at it'], ['Ctrl + click', 'Pull it'], ['Middle click', 'Point at it']]],
  ['Hands', [['X', 'Swap hands'], ['Z', 'Use what you hold'], ['E', 'Wear it, or put it in your bag'], ['Q', 'Drop it, or let go'], ['R', 'Throw it where you click next'], ['B', 'Open your bag'], ['1 2 3', 'Belt, left pocket, right pocket'], ['C', 'Pull what is under the mouse, or let go'], ['J', 'Breathe from a tank']]],
  ['Trouble', [['F', 'Fight. Click to attack, hold to keep going, right-click for a wide swing'], ['V', 'Shove towards the mouse'], ['G', 'The first button by your hands: struggle, break out, put out a fire'], ['4 to 9', 'Your special powers, in order']]],
  ['Talking', [['T', 'Say something. Enter works too'], ['Y', 'Use the radio'], ['U', 'Whisper'], ['M', 'Do something, such as waving'], ['; :e # *', 'Begin a message with these for radio, a department, a whisper or an action']]],
  ['Screens', [['P', 'Your PDA'], ['N', 'Map'], ['K', 'Build, with material in hand'], ['H', 'This list'], ['Esc', 'Close, cancel, or the menu']]],
];
export const keyList = () => KEYS.map(([name, l]) => h('section', { class: 'keylist' }, h('h3', {}, name), h('dl', {}, l.flatMap(([k, what]) => [h('dt', {}, h('kbd', {}, k)), h('dd', {}, what)]))));
