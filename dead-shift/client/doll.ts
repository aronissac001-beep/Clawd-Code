// The little figure beside the thumb: tap a part to aim there. It also shows what has been done to your own.
import { buzz, h } from './dom.ts';

const NAMES: Record<string, string> = { head: 'Head', chest: 'Chest', armR: 'Right arm', armL: 'Left arm', legR: 'Right leg', legL: 'Left leg' };
/** Seen from the front, as the figure on the screen is: its right arm is on your left. */
const SHAPE: Record<string, [number, number, number, number]> = { head: [21, 2, 22, 21], armR: [6, 25, 12, 36], chest: [20, 25, 24, 34], armL: [46, 25, 12, 36], legR: [19, 61, 12, 36], legL: [33, 61, 12, 36] };
const ORDER = ['head', 'chest', 'armR', 'armL', 'legR', 'legL'], HURT = ['#8fa39a', '#c9b45a', '#d18a3c', '#cf5a30', '#a3221a'];
export const KEYPAD: Record<string, string> = { Numpad8: 'head', Numpad5: 'chest', Numpad4: 'armR', Numpad6: 'armL', Numpad1: 'legR', Numpad3: 'legL', Numpad2: 'chest' };
const NS = 'http://www.w3.org/2000/svg';
export class Doll {
  at = 'chest'; private was = ''; private rects = new Map<string, SVGRectElement>(); private name = h('small', { 'aria-live': 'polite' }, 'Chest'); el: HTMLElement;
  private send: (z: string) => void;
  constructor(send: (z: string) => void) {
    this.send = send;
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 64 99'); svg.setAttribute('aria-hidden', 'true');
    for (const k of ORDER) { const r = document.createElementNS(NS, 'rect'), [x, y, w, t] = SHAPE[k]; for (const [a, v] of [['x', x], ['y', y], ['width', w], ['height', t], ['rx', k === 'head' ? 8 : 4]] as const) r.setAttribute(a, String(v)); svg.append(r); this.rects.set(k, r); }
    this.el = h('div', { id: 'zone', role: 'button', tabIndex: 0, 'aria-label': 'Aim for: chest' }, this.name); this.el.prepend(svg);
    this.el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); const b = svg.getBoundingClientRect(); this.pick(nearest(((e.clientX - b.left) / b.width) * 64, ((e.clientY - b.top) / b.height) * 99)); });
    this.el.addEventListener('keydown', (e) => { if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); this.pick(ORDER[(ORDER.indexOf(this.at) + 1) % 6]); }); this.show('chest', []);
  }
  pick(z: string) { if (!NAMES[z]) return; buzz(8); this.send(z); this.show(z, this.now); }
  private now: number[] = [];
  /** What the server says: where the blows go, and how each part is. Tens mark metal. */
  show(z: string, parts: number[]) {
    this.now = parts; const key = z + parts; if (key === this.was) return; this.was = key; this.at = z; this.name.textContent = NAMES[z]; this.el.setAttribute('aria-label', `Aim for: ${NAMES[z].toLowerCase()}`);
    ORDER.forEach((k, i) => { const r = this.rects.get(k)!, n = parts[i] ?? 0, iron = n >= 10; r.setAttribute('class', k === z ? 'on' : ''); r.setAttribute('fill', n % 10 === 5 ? 'none' : iron && n % 10 < 2 ? '#6fa8c9' : HURT[n % 10]); r.setAttribute('stroke-dasharray', n % 10 === 5 ? '3 3' : 'none'); });
  }
}
function nearest(x: number, y: number) { let best = 'chest', d = 1e9; for (const k of ORDER) { const [a, b, w, t] = SHAPE[k], q = Math.hypot(Math.max(a - x, 0, x - a - w), Math.max(b - y, 0, y - b - t)); if (q < d) { d = q; best = k; } } return best; }
