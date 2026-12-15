// A tiny tween runner driven by the render loop.

export type Ease = (t: number) => number;

export const ease = {
  linear: (t: number) => t,
  outCubic: (t: number) => 1 - (1 - t) ** 3,
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outQuad: (t: number) => 1 - (1 - t) * (1 - t),
  inQuad: (t: number) => t * t,
  outBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  },
  outBounce: (t: number) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
  outElastic: (t: number) => {
    if (t === 0 || t === 1) return t;
    return 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
  },
};

interface Tween {
  start: number;
  dur: number;
  ease: Ease;
  update: (k: number, raw: number) => void;
  resolve: () => void;
}

const tweens = new Set<Tween>();
let clock = 0;
/** Global time scale: the director speeds animations up when it falls behind. */
export const timeScale = { value: 1 };

export function tween(dur: number, update: (k: number, raw: number) => void, e: Ease = ease.inOutCubic): Promise<void> {
  return new Promise((resolve) => {
    if (dur <= 0) {
      update(1, 1);
      resolve();
      return;
    }
    tweens.add({ start: clock, dur, ease: e, update, resolve });
  });
}

export const wait = (ms: number) => tween(ms, () => {});

/** Advance all tweens by dt milliseconds (already scaled by the caller). */
export function stepTweens(dt: number) {
  clock += dt * timeScale.value;
  for (const tw of [...tweens]) {
    const raw = Math.min(1, (clock - tw.start) / tw.dur);
    tw.update(tw.ease(raw), raw);
    if (raw >= 1) {
      tweens.delete(tw);
      tw.resolve();
    }
  }
}

export const tweensActive = () => tweens.size > 0;

/** Finish everything immediately (used when skipping animations on resync). */
export function flushTweens() {
  for (const tw of [...tweens]) {
    tw.update(tw.ease(1), 1);
    tweens.delete(tw);
    tw.resolve();
  }
}

export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
