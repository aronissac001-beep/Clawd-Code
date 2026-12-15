// Flat SVG portraits of the six tokens, for avatars and pickers.
import { TOKENS } from '../render/tokens';

const ICONS = [
  // Duck
  `<ellipse cx="30" cy="40" rx="18" ry="12" fill="#f5c63c"/><circle cx="40" cy="24" r="10" fill="#f5c63c"/>
   <path d="M49 24 l9 3 l-9 3z" fill="#f08a24"/><circle cx="43" cy="21" r="2" fill="#1b1b1f"/>
   <path d="M14 36 l-6 -6 l10 2z" fill="#f5c63c"/>`,
  // Rocket
  `<path d="M32 6 C42 16 44 30 40 44 H24 C20 30 22 16 32 6z" fill="#f3efe6"/><path d="M32 6 C37 11 39 15 40 19 H24 C25 15 27 11 32 6z" fill="#e5483f"/>
   <circle cx="32" cy="28" r="5" fill="#7fd3ff" stroke="#c9a14a" stroke-width="2"/>
   <path d="M24 34 L16 46 L24 44z M40 34 L48 46 L40 44z" fill="#e5483f"/><path d="M27 46 L32 58 L37 46z" fill="#ffb347"/>`,
  // Teapot
  `<path d="M14 30 C14 18 50 18 50 30 C50 46 14 46 14 30z" fill="#2fa3a0"/><path d="M48 30 Q58 28 58 18" stroke="#2fa3a0" stroke-width="5" fill="none" stroke-linecap="round"/>
   <path d="M15 26 Q4 30 14 40" stroke="#2fa3a0" stroke-width="4" fill="none"/><circle cx="32" cy="18" r="3" fill="#f1d27a"/>
   <rect x="14" y="31" width="36" height="3" fill="#f1d27a"/>`,
  // Cactus
  `<path d="M20 44 H44 L41 58 H23z" fill="#d0703c"/><rect x="27" y="12" width="10" height="34" rx="5" fill="#4caf50"/>
   <path d="M37 30 H43 V20" stroke="#4caf50" stroke-width="6" fill="none" stroke-linecap="round"/>
   <path d="M27 34 H21 V26" stroke="#4caf50" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="32" cy="11" r="3.5" fill="#ff6fa5"/>`,
  // Balloon
  `<path d="M32 4 C48 4 52 18 48 28 C45 35 38 40 35 44 H29 C26 40 19 35 16 28 C12 18 16 4 32 4z" fill="#9b5de5"/>
   <path d="M32 4 C38 4 41 18 39 28 C38 35 35 40 34 44 H30 C29 40 26 35 25 28 C23 18 26 4 32 4z" fill="#f5c63c"/>
   <path d="M29 44 L27 50 M35 44 L37 50" stroke="#5a4030" stroke-width="1.5"/><rect x="26" y="50" width="12" height="8" rx="2" fill="#a8743f"/>`,
  // Robot
  `<rect x="20" y="12" width="24" height="16" rx="4" fill="#c9d3e0"/><rect x="23" y="17" width="18" height="6" rx="3" fill="#1d2433"/>
   <circle cx="28" cy="20" r="1.8" fill="#7ff7ff"/><circle cx="36" cy="20" r="1.8" fill="#7ff7ff"/>
   <line x1="32" y1="12" x2="32" y2="6" stroke="#c9d3e0" stroke-width="2"/><circle cx="32" cy="5" r="3" fill="#ff5a5a"/>
   <rect x="18" y="30" width="28" height="20" rx="3" fill="#5b8def"/><rect x="22" y="50" width="20" height="8" rx="2" fill="#c9d3e0"/>`,
];

export function tokenIcon(i: number, size = 40): string {
  return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-label="${TOKENS[i].name}">${ICONS[i]}</svg>`;
}

export function tokenColor(i: number) {
  return TOKENS[i].color;
}
