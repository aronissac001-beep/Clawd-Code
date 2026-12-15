// URL flags for testing and debugging.
const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
/** ?turbo=8 speeds up animations, bot thinking and pacing (tests). */
export const TURBO = Math.max(1, Math.min(50, Number(q.get('turbo')) || 1));
/** ?autoplay lets a bot play your seat (bot-only games in tests). */
export const AUTOPLAY = q.has('autoplay');
export const DEBUG = q.has('debug');

/** Bot turns play this much faster than human turns (host pacing and animations agree). */
export const BOT_SPEED = 1.4;
