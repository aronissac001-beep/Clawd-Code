// The virtual list (owner I; EMBERCROWN-CITY.md 3.3 #9, step C2.9). Long sheet lists (the People roster, the work
// grid, the schedules) build only the rows near the sheet's scroll window once they pass VLIST_MIN rows, so a
// 200-person hold opens its People sheet in one frame. Up to VLIST_MIN rows every row is built, exactly as before.
//   vlist(parent, n, row, opts)   append n rows built by row(i) to parent; past VLIST_MIN, a top spacer, the rows
//                                 in view (plus opts.overscan each side) and a bottom spacer. Row heights are
//                                 measured as rows are built (opts.est until then). Returns { el, update, count }.
//   VLIST_MIN                     60 (3.3 #9: "virtualised past 60 rows")
//                                 opts.key: a name kept for this page's life so a rebuild (refreshSheet) starts from
//                                 the stride measured last time and lands at the same scroll
//   setVlistMin(n)                tests only: force the threshold (Infinity builds every row)
// UI only, never read by the sim. The scroller is the nearest scrolling ancestor (the sheet body); its scroll
// event, a microtask after the build (the sheet sets its scrollTop after building) and a resize update the window.
import { h } from './kit.js';

export const VLIST_MIN = 60;
let minRows = VLIST_MIN;
export function setVlistMin(n) { minRows = n === null || n === undefined ? VLIST_MIN : +n; }
const memo = new Map();      // opts.key -> { hs, byH, sum, cnt }: the strides measured for it (UI memory, never saved)

const scrollerOf = (el) => {
  for (let e = el.parentElement; e; e = e.parentElement) {
    if (e.classList && e.classList.contains('ec-sheet-body')) return e;
    const oy = getComputedStyle(e).overflowY;
    if (oy === 'auto' || oy === 'scroll') return e;
  }
  return null;
};

export function vlist(parent, n, row, { est = 56, overscan = 8, label = null, key = null } = {}) {
  if (n <= minRows) {
    for (let i = 0; i < n; i++) { const r = row(i); if (r) parent.append(r); }
    return { el: parent, update: () => {}, count: () => n };
  }
  // the strides: kept under opts.key while the list keeps its length, so a rebuild places every row it has seen
  let mm = key ? memo.get(key) : null;
  if (!mm || mm.hs.length !== n) {
    mm = { hs: new Float64Array(n), byH: new Uint8Array(n), sum: 0, cnt: 0 };   // hs[i] 0: not measured; byH[i] 1: by its own height
    if (key) memo.set(key, mm);
  }
  const { hs, byH } = mm;
  const fresh = new Set();                             // rows built by this list, measured once more when laid out
  const strideOf = (i) => hs[i] || (mm.cnt ? mm.sum / mm.cnt : est);
  const top = h('div.ec-vlist-pad', { 'aria-hidden': 'true', style: { height: '0px', flex: '0 0 auto' } });
  const bot = h('div.ec-vlist-pad', { 'aria-hidden': 'true', style: { height: '0px', flex: '0 0 auto' } });
  const rows = new Map();                              // index -> element
  let a = 0, b = -1, scroller = null, raf = 0;
  if (label) parent.setAttribute('aria-rowcount', String(n));
  parent.append(top, bot);
  const offset = (i) => { let y = 0; for (let k = 0; k < i; k++) y += strideOf(k); return y; };
  const total = () => offset(n);
  function measure() {
    // the stride of a row: the distance to the next row's top (so gaps and margins count), the last by its height;
    // each row once (a row's height does not change while it is built)
    let changed = false;
    for (let i = a; i <= b; i++) {
      const nx = rows.get(i + 1);
      if (hs[i] && !(byH[i] && nx) && !fresh.has(i)) continue;
      const e = rows.get(i); if (!e || !e.isConnected) continue;
      const r = e.getBoundingClientRect();
      let st = nx ? nx.getBoundingClientRect().top - r.top : r.height;
      if (!(st > 0)) continue;
      st = Math.round(st * 2) / 2;
      if (!hs[i]) { mm.sum += st; mm.cnt++; } else mm.sum += st - hs[i];
      if (nx) fresh.delete(i);
      byH[i] = nx ? 0 : 1;
      if (hs[i] !== st) changed = true;
      hs[i] = st;
    }
    return changed;
  }
  function render(na, nb) {
    na = Math.max(0, na); nb = Math.min(n - 1, nb);
    if (na === a && nb === b) return false;
    for (const [i, e] of rows) if (i < na || i > nb) { e.remove(); rows.delete(i); }
    let before = top;
    for (let i = na; i <= nb; i++) {
      let e = rows.get(i);
      if (!e) { e = row(i) || h('div'); fresh.add(i); if (label) e.setAttribute('aria-rowindex', String(i + 1)); rows.set(i, e); before.after(e); }
      before = e;
    }
    a = na; b = nb;
    return true;
  }
  function pads() {
    top.style.height = offset(a) + 'px';
    let rest = 0; for (let k = b + 1; k < n; k++) rest += strideOf(k);
    bot.style.height = rest + 'px';
  }
  /** Place the window at the scroller's position, synchronously (no blank frame). It moves only when the view
   *  comes within half the overscan of its edge, so most scroll events touch no row and no style (a window that
   *  moved by a row each frame cost about twice the main-thread time and ten times the layouts at 200 rows). */
  function update() {
    raf = 0;
    if (!top.isConnected) { detach(); return; }
    if (!scroller) attach();
    const changed = measure();
    const view = scroller ? scroller.clientHeight || innerHeight : innerHeight;
    let y0 = 0;
    if (scroller) y0 = scroller.getBoundingClientRect().top - top.getBoundingClientRect().top;   // list px above the view's top
    const y1 = y0 + view;
    let i = 0, y = 0;
    while (i < n - 1 && y + strideOf(i) <= y0) { y += strideOf(i); i++; }
    let j = i;
    while (j < n - 1 && y < y1) { y += strideOf(j); j++; }
    // hysteresis: the window moves only when the view comes within half the overscan of its edge
    const m = overscan >> 1;
    if (b >= a && (a === 0 || i - m >= a) && (b === n - 1 || j + m <= b)) { if (changed) pads(); return; }
    // the spacers before any layout read: a read between removing rows and resizing the spacers would let the
    // browser clamp the scroll to the shorter content
    if (render(i - overscan, j + overscan)) { pads(); measure(); }
    pads();
  }
  const onScroll = () => update();
  const onResize = () => { if (!raf) raf = requestAnimationFrame(update); };
  function attach() {
    scroller = scrollerOf(top);
    // Chromium's scroll anchoring would move the scroll when a spacer changes height; the window is placed by the
    // scroll, so it is off here (WebKit has none)
    if (scroller) { scroller.style.overflowAnchor = 'none'; scroller.addEventListener('scroll', onScroll, { passive: true }); }
    addEventListener('resize', onResize);
  }
  function detach() {
    if (scroller) scroller.removeEventListener('scroll', onScroll);
    removeEventListener('resize', onResize);
    scroller = null;
  }
  // the first rows at once (the sheet shows them even before the microtask), then the real window
  render(0, Math.ceil((typeof innerHeight === 'number' ? innerHeight : 800) / strideOf(0)) + 1);
  bot.style.height = (total() - offset(b + 1)) + 'px';
  queueMicrotask(() => { if (top.isConnected) update(); });
  return { el: parent, update, count: () => rows.size, range: () => [a, b] };
}
