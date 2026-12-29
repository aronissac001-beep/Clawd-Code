// The rules for the desktop that need no page: when it is up, and how advice reads there.
export type Want = 'auto' | 'phone' | 'desktop';
/** Desktop needs a mouse, or somebody asking for it, and a window with space for a column of chat beside the station. */
export function desktop(want: Want, hand: 'mouse' | 'touch', w: number, h: number): boolean {
  if (want === 'phone' || h < 561) return false;
  return want === 'desktop' ? w >= 720 : hand === 'mouse' && w >= 860;
}

const SWAPS: [RegExp, string][] = [
  [/Walk with the pad under your thumb\. A small push walks, a full push runs\./g, 'Walk with W A S D or the arrow keys. You run unless you hold Shift.'],
  [/keep your finger down to keep going, and slide it to follow them/g, 'hold the button down to keep going, and move the mouse to follow them'],
  [/Hold (?:your|a) finger on/g, 'Right-click'], [/hold (?:your|a) finger on/g, 'right-click'], [/Now touching the station attacks/g, 'Now clicking on the station attacks'], [/long-press/g, 'right-click'], [/pinch to zoom/g, 'roll the wheel to zoom'],
  [/The buttons above your thumb/g, 'The buttons at the bottom right'], [/\bTap\b/g, 'Click'], [/\btap\b/g, 'click'], [/\bTapping\b/g, 'Clicking'], [/\btapping\b/g, 'clicking'], [/\btapped\b/g, 'clicked'],
];
/** Advice written for thumbs, said for a mouse. */
export const forMouse = (s: string) => SWAPS.reduce((t, [a, b]) => t.replace(a, b), s);
