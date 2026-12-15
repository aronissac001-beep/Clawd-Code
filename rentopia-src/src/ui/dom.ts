// Tiny DOM helpers. No framework: the UI is small and re-rendered from state.

type Attrs = Record<string, string | number | boolean | null | undefined | ((e: Event) => void) | Partial<CSSStyleDeclaration>>;
type Child = Node | string | number | null | undefined | false | Child[];

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') {
      el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    } else if (k === 'style' && typeof v === 'object') {
      Object.assign(el.style, v);
    } else if (k === 'class') {
      el.className = String(v);
    } else if (k === 'html') {
      el.innerHTML = String(v);
    } else if (v === true) {
      el.setAttribute(k, '');
    } else {
      el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el: HTMLElement, children: Child[]) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : String(c));
  }
}

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;

export function clear(el: HTMLElement) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

export const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

/** Animate a number in an element from its current shown value. */
export function countTo(el: HTMLElement, to: number, ms = 600) {
  const from = Number(el.dataset.v ?? to);
  el.dataset.v = String(to);
  if (from === to) {
    el.textContent = money(to);
    return;
  }
  el.classList.remove('up', 'down');
  void el.offsetWidth;
  el.classList.add(to > from ? 'up' : 'down');
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - (1 - k) ** 3;
    el.textContent = money(from + (to - from) * e);
    if (k < 1 && el.dataset.v === String(to)) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
