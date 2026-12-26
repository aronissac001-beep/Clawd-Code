// Tiny helpers for building menus. Text always goes in as text, never as markup.
type Kid = Node | string | number | null | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...kids: (Kid | Kid[])[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'style') Object.assign(e.style, v);
    else if (k in e && k !== 'list') (e as any)[k] = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
export const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const PATHS: Record<string, string> = {
  bag: 'M5 8h14l1 12H4zM9 8V6a3 3 0 0 1 6 0v2M4 13h16', chat: 'M4 5h16v11H11l-5 4v-4H4z', pda: 'M7 3h10v18H7zM9.5 6h5v7h-5zM10 17h4', menu: 'M4 7h16M4 12h16M4 17h16',
  swap: 'M4 9h13l-4-4M20 15H7l4 4', use: 'M9 21v-7L6 11.5l1.5-1.5L10 12V4.5a1.5 1.5 0 0 1 3 0V10l5 1.5V17l-2 4z', drop: 'M12 3v11M7 10l5 5 5-5M5 20h14', throw: 'M4 18C6 9 12 6 18 7M14 3l5 4-4 5M4 21h4',
  fight: 'M5 4l11 11M16 11l-5 5M14 14l5 5M19 4l-4 4M9 13l-5 5M4 15l5 5', build: 'M14 4l6 6-3 3-2-2-8 9-3-3 9-8-2-2zM4 7h4', air: 'M3 9h11a2.5 2.5 0 1 0-2.5-2.5M3 13h15a2.5 2.5 0 1 1-2.5 2.5M3 17h7',
  close: 'M6 6l12 12M18 6L6 18', send: 'M4 12l16-8-6 16-3-6z', back: 'M14 5l-7 7 7 7',
};
export function glyph(n: string): SVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', PATHS[n] ?? ''); s.append(p); return s;
}
export const buzz = (ms: number | number[]) => { if (settings.haptics) try { navigator.vibrate?.(ms); } catch { /* not allowed here */ } };

import { keep, store } from './net.ts';
export const settings = { text: 1, left: false, reduce: matchMedia('(prefers-reduced-motion: reduce)').matches, haptics: true, saver: false, volume: 0.7, tips: true, ...store('settings', {}) };
export function applySettings() {
  keep('settings', settings);
  document.documentElement.style.setProperty('--text', String(settings.text));
  document.body.classList.toggle('left', settings.left); document.body.classList.toggle('calm', settings.reduce);
}
