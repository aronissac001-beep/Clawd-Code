// The station from above, small: the plan on a PDA, and the same thing with everybody on it.
import { DEPARTMENTS } from '../sim/content.ts';
import { MAP } from './state.ts';
import { h } from './dom.ts';

export function plan() {
  const rows = MAP.dock?.rows ?? MAP.h, k = 6, c = h('canvas', { width: MAP.w * k, height: rows * k, class: 'map' }), g = c.getContext('2d')!;
  for (let i = 0; i < MAP.w * rows; i++) if (MAP.floor[i]) {
    const x = i % MAP.w, y = Math.floor(i / MAP.w), a = MAP.area[i] ? MAP.areas[MAP.area[i] - 1] : null, d = a && DEPARTMENTS[a.dept];
    g.globalAlpha = 1; g.fillStyle = MAP.wall[i] ? '#d9d5c7' : a?.maint ? '#2b3231' : '#3a4342'; g.fillRect(x * k, y * k, k, k);
    if (!MAP.wall[i] && d && a.dept !== 'Civilian' && !a.maint) { g.globalAlpha = 0.45; g.fillStyle = d.color.slice(0, 7); g.fillRect(x * k, y * k, k, k); }
  }
  return { c, g, k, rows };
}
const HUE: Record<string, string> = { ok: '#6fe08a', alive: '#6fe08a', hurt: '#ffc04d', bad: '#ff8a3a', out: '#ff4a3a', dead: '#9aa3a0' };
/** Everybody whose uniform says where they are. The badly off are drawn last, bigger, with their names. */
export function chart(l: [number, number, string, string][]): HTMLElement | null {
  if (!l.length) return null; const { c, g, k, rows } = plan(); g.globalAlpha = 1; for (const [x, y, s] of [...l].reverse()) { const sore = /bad|out|dead/.test(s); g.beginPath(); g.arc((x + 0.5) * k, (y + 0.5) * k, sore ? 11 : 7, 0, 7); g.fillStyle = HUE[s] ?? '#fff'; g.fill(); g.strokeStyle = '#0a0f0e'; g.lineWidth = 3; g.stroke(); }
  return h('div', { class: 'mapbox crewmap' }, c, ...l.filter((q) => /bad|out|dead/.test(q[2])).slice(0, 6).map(([x, y, s, n]) => h('span', { class: s, style: { left: `${Math.max(12, Math.min(88, (x / MAP.w) * 100))}%`, top: `${Math.max(5, (y / rows) * 100 - 3)}%` } }, n)));
}
