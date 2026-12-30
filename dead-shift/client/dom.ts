// Tiny helpers for building menus. Text always goes in as text, never as markup.
/** How advice is worded. A desktop says click where a phone says tap. */
export const wording = { say: (s: string) => s };
type Kid = Node | string | number | null | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...kids: (Kid | Kid[])[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'style') for (const [a, b] of Object.entries(v as Record<string, string>)) a.startsWith('--') ? e.style.setProperty(a, b) : ((e.style as any)[a] = b);
    else if (k in e && k !== 'list') (e as any)[k] = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  const say = props.class === 'hint' ? wording.say : String;
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : say(String(c)));
  return e;
}
export const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const PATHS: Record<string, string> = {
  bag: 'M5 8h14l1 12H4zM9 8V6a3 3 0 0 1 6 0v2M4 13h16', chat: 'M4 5h16v11H11l-5 4v-4H4z', pda: 'M7 3h10v18H7zM9.5 6h5v7h-5zM10 17h4', menu: 'M4 7h16M4 12h16M4 17h16',
  swap: 'M4 9h13l-4-4M20 15H7l4 4', use: 'M9 21v-7L6 11.5l1.5-1.5L10 12V4.5a1.5 1.5 0 0 1 3 0V10l5 1.5V17l-2 4z', drop: 'M12 3v11M7 10l5 5 5-5M5 20h14', throw: 'M4 18C6 9 12 6 18 7M14 3l5 4-4 5M4 21h4',
  fight: 'M5 4l11 11M16 11l-5 5M14 14l5 5M19 4l-4 4M9 13l-5 5M4 15l5 5', build: 'M14 4l6 6-3 3-2-2-8 9-3-3 9-8-2-2zM4 7h4', air: 'M3 9h11a2.5 2.5 0 1 0-2.5-2.5M3 13h15a2.5 2.5 0 1 1-2.5 2.5M3 17h7',
  close: 'M6 6l12 12M18 6L6 18', shove: 'M3 9v7M3 12h6l3-5 2 1-1 4h6M12 12.5h7M12 15.5h6M9 12v5l3 1h5M20 6v12', stow: 'M5 11h14l1 9H4zM12 2v9M9 8l3 3 3-3',
  // What belongs in an empty slot.
  head: 'M4 17a8 8 0 0 1 16 0M3 17h18', eyes: 'M3 10h7v5H4zM14 10h7l-1 5h-6zM10 11h4', ears: 'M5 14v-2a7 7 0 0 1 14 0v2M4 14h3v5H4zM17 14h3v5h-3z', mask: 'M5 9l7-2 7 2v5l-7 4-7-4zM5 11H2M19 11h3', neck: 'M8 4h8M10 4l2 3 2-3M12 7l3 9-3 4-3-4z', jumpsuit: 'M8 3l4 2 4-2 4 4-3 3v11h-4v-6h-2v6H7V10L4 7z', outer: 'M8 3l4 5 4-5 5 4-2 4-1-1v11H6V10l-1 1-2-4zM12 8v13',
  gloves: 'M7 21v-8L4 10l2-1 2 2V4h2v6V3h2v7V4h2v7l1-4h2l-1 7v7z', shoes: 'M4 6h6v8l9 2c1 0 2 2 2 4H4z', belt: 'M2 9h20v6H2zM9 8h6v8H9zM12 12h3', id: 'M4 5h16v14H4zM7 9h4v5H7zM14 10h3M14 13h3', pocket: 'M5 5h14v9l-7 5-7-5zM5 9h14', suitstorage: 'M12 3v5M9 8h6v11a3 3 0 0 1-6 0z', send: 'M4 12l16-8-6 16-3-6z', back: 'M14 5l-7 7 7 7',
  look: 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3', room: 'M4 5h16v14h-6M4 5v14h5M12 5v6M12 11H9', door: 'M6 21V4h12v17M3 21h18M14 12v2', window: 'M4 4h16v16H4zM12 4v16M4 12h16', chair: 'M7 3v10h10V9M7 13v8M17 13v8M7 9h10',
  pipe: 'M3 8h8a3 3 0 0 1 3 3v10M3 14h5v7M3 6v10M6 21h10', erase: 'M9 20h11M5 15l9-10 6 5-9 10H8z', undo: 'M8 4L4 8l4 4M4 8h10a6 6 0 0 1 0 12H8', redo: 'M16 4l4 4-4 4M20 8H10a6 6 0 0 0 0 12h6', check: 'M4 13l5 5L20 6', play: 'M7 4l13 8-13 8z',
};
export function glyph(n: string): SVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', PATHS[n] ?? ''); s.append(p); return s;
}
export const buzz = (ms: number | number[]) => { if (settings.haptics) try { navigator.vibrate?.(ms); } catch { /* not allowed here */ } };

import { keep, store } from './net.ts';
export const settings = { screen: 'auto', text: 1, left: false, reduce: matchMedia('(prefers-reduced-motion: reduce)').matches, haptics: true, saver: false, keys: {} as Record<string, string>, volume: 0.7, tips: true, zoned: false, ...store('settings', {}) };
export function applySettings() {
  keep('settings', settings);
  document.documentElement.style.setProperty('--text', String(settings.text));
  document.body.classList.toggle('calm', settings.reduce); dispatchEvent(new Event('settings'));
}
/** Swaps a menu's contents for a fresh copy of the same menu, and leaves it where the reader had it: scrolled, unfolded and half typed. */
export function redo(box: HTMLElement, ...kids: Node[]) {
  type Mark = { e: Element; i: number }; const each = (sel: string, name: (e: any) => string) => { const seen = new Map<string, number>(), out = new Map<string, Mark>(); for (const e of box.querySelectorAll(sel)) { const n = name(e), i = seen.get(n) ?? 0; seen.set(n, i + 1); out.set(`${n}#${i}`, { e, i }); } return out; };
  const rolls = () => each('*', (e) => `${e.tagName}.${e.classList[0] ?? ''}`), folds = () => each('details', (e) => e.querySelector('summary')?.textContent ?? ''), boxes = () => each('input:not([type=checkbox]):not([type=file]),textarea', (e) => e.getAttribute('aria-label') ?? e.placeholder);
  const at = [...rolls()].filter(([, m]) => m.e.scrollTop || m.e.scrollLeft).map(([k, m]) => [k, m.e.scrollTop, m.e.scrollLeft] as const), open = [...folds()].map(([k, m]) => [k, (m.e as HTMLDetailsElement).open] as const);
  const typed = [...boxes()].filter(([, m]) => (m.e as HTMLElement).dataset.typed).map(([k, m]) => [k, (m.e as HTMLInputElement).value] as const);
  box.replaceChildren(...kids);
  const f = folds(); for (const [k, v] of open) { const m = f.get(k); if (m) (m.e as HTMLDetailsElement).open = v; }
  const b = boxes(); for (const [k, v] of typed) { const e = b.get(k)?.e as HTMLInputElement | undefined; if (e && !e.readOnly) { e.dataset.typed = '1'; if (e.value !== v) { e.value = v; e.dispatchEvent(new Event('input')); } } }
  if (at.length) { const r = rolls(); for (const [k, y, x] of at) { const e = r.get(k)?.e; if (e) { e.scrollTop = y; e.scrollLeft = x; } } }
}
