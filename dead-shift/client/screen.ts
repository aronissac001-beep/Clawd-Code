// Which of the two layouts is up: one for thumbs, or one for a mouse and keyboard. It changes over by itself.
import { settings, wording } from './dom.ts';
import { desktop, forMouse } from './mouse.ts';
import type { Want } from './mouse.ts';

/** Mouse and keyboard are up. */
export let pc = false;
const told = new Set<() => void>();
/** Calls back whenever the layout changes over. */
export const onScreen = (f: () => void) => { told.add(f); };
let hand: 'mouse' | 'touch' = 'touch', last = 0;
export function settle() {
  const now = desktop(settings.screen as Want, hand, innerWidth, innerHeight), changed = now !== pc; pc = now; wording.say = pc ? forMouse : (s) => s;
  document.body.classList.toggle('pc', pc); document.body.classList.toggle('mouse', hand === 'mouse'); document.body.classList.toggle('left', settings.left && !pc); if (changed) for (const f of told) f();
}
export function watchScreen() {
  hand = matchMedia('(hover:hover) and (pointer:fine)').matches ? 'mouse' : 'touch';
  const by = (h: typeof hand) => { if (hand !== h) { hand = h; settle(); } };
  // A touch also makes the browser pretend to move a mouse, so the mouse only counts once the finger is well gone.
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { last = performance.now(); by('touch'); } else if (e.pointerType === 'mouse') by('mouse'); }, true);
  addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') last = performance.now(); else if (e.pointerType === 'mouse' && performance.now() - last > 1500 && Math.abs(e.movementX) + Math.abs(e.movementY) > 2) by('mouse'); }, { capture: true, passive: true });
  addEventListener('resize', settle); addEventListener('settings', settle); settle();
}
