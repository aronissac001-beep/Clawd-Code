// Plants in still pictures (owner C). Zoomed out, a wood is hundreds of small drawings a frame. Here the plants of a
// block of 8 x 8 tiles are one picture, painted by the entity layer's own drawPlant (so it shows whatever the plant art
// is) and painted again only when a plant that shows in it changes. Pictures are cut to their block and hold the crowns
// that lean in from beside it, so blocks need no order between them. Where anything else stands (a person, a beast, a
// building, a pile) the block stays "live": its plants are drawn one by one, in depth order with what stands among them.
//   begin()                      a new frame: no block is live
//   mark(x0, y0, x1, y1)         tiles where something other than a plant shows
//   settle(s, lz, t, season, K, paint)   pictures for the still blocks of the tile window t; what has none yet is live
//   isLive(x, y)                 the plant on this tile must be drawn by itself
//   draw(g)                      the still blocks, after everything that is y-sorted

import { TILE, W, H } from '../../game/core/grid.js';

const T = TILE, N = 8, SH = 3, NX = Math.ceil(W / N), NY = Math.ceil(H / N), PX = 0.5;   // px per world unit: the art's own
/** How far a plant may show from its tile, in tiles (groves.test.mjs holds the art to it). */
export const REACH = Object.freeze({ side: 1, up: 3, down: 1 });
const BAKES = 4, CAP = 256;      // pictures painted per frame, pictures kept (64 KB each)

export class Groves {
  constructor() { this.live = new Uint8Array(NX * NY); this.held = new Map(); this.show = []; this.kit = null; this.st = { shown: 0, live: 0, bakes: 0 }; }
  reset() { for (const e of this.held.values()) e.c.width = e.c.height = 0; this.held.clear(); this.show.length = 0; }
  begin() { this.live.fill(0); this.show.length = 0; }
  mark(x0, y0, x1, y1) {
    const bx0 = Math.max(0, x0 >> SH), bx1 = Math.min(NX - 1, x1 >> SH), by1 = Math.min(NY - 1, y1 >> SH);
    for (let by = Math.max(0, y0 >> SH); by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) this.live[by * NX + bx] = 1;
  }
  isLive(x, y) {
    const A = this.live, bx0 = Math.max(0, x - REACH.side) >> SH, bx1 = Math.min(W - 1, x + REACH.side) >> SH, by0 = (Math.max(0, y - REACH.up) >> SH) * NX, by1 = (Math.min(H - 1, y + REACH.down) >> SH) * NX;
    return !!(A[by0 + bx0] || A[by0 + bx1] || A[by1 + bx0] || A[by1 + bx1]);
  }
  /** What shows in block (bx, by) as one number: every plant there and its growth stage; 0 for none. */
  signature(L, bx, by, season, K) {
    const x0 = Math.max(0, bx * N - REACH.side), x1 = Math.min(W - 1, bx * N + N - 1 + REACH.side), y0 = Math.max(0, by * N - REACH.down), y1 = Math.min(H - 1, by * N + N - 1 + REACH.up);
    let h = season + 1, any = false;
    for (let y = y0; y <= y1; y++) for (let i = y * W + x0, e = y * W + x1; i <= e; i++) {
      const p = L.plant[i];
      if (p) { any = true; const gr = L.growth[i]; h = Math.imul(h ^ (p | K.stageOf(gr) << 8 | (gr >= 230 ? 1024 : 0)), 16777619); } else h = Math.imul(h, 16777619) + 1;
    }
    return any ? h || 1 : 0;
  }
  settle(s, lz, t, season, K, paint) {
    if (this.kit !== K) { this.reset(); this.kit = K; }
    const st = this.st; st.shown = st.live = 0;
    let bakes = 0;
    for (let by = t.y0 >> SH; by <= t.y1 >> SH; by++) for (let bx = t.x0 >> SH; bx <= t.x1 >> SH; bx++) {
      const b = by * NX + bx;
      if (this.live[b]) { st.live++; continue; }
      const sig = this.signature(s.L, bx, by, season, K);
      if (!sig) continue;
      const key = (lz + 1) * NX * NY + b;
      let e = this.held.get(key);
      if (!e || e.sig !== sig) {
        if (bakes++ >= BAKES) { this.live[b] = 1; st.live++; continue; }
        e = this.bake(e, s.L, bx, by, sig, paint); st.bakes++;
      }
      this.held.delete(key); this.held.set(key, e);
      this.show.push(bx, by, e.c); st.shown++;
    }
    if (this.held.size > CAP) for (const [k, e] of this.held) { if (this.held.size <= CAP) break; e.c.width = e.c.height = 0; this.held.delete(k); }
  }
  bake(e, L, bx, by, sig, paint) {
    const c = e ? e.c : document.createElement('canvas'), px = N * T * PX;
    if (!e) c.width = c.height = px;
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, px, px);
    g.imageSmoothingEnabled = false; g.setTransform(PX, 0, 0, PX, -bx * N * T * PX, -by * N * T * PX);
    for (let y = Math.max(0, by * N - REACH.down), y1 = Math.min(H - 1, by * N + N - 1 + REACH.up); y <= y1; y++) for (let x = Math.max(0, bx * N - REACH.side), x1 = Math.min(W - 1, bx * N + N - 1 + REACH.side); x <= x1; x++) if (L.plant[y * W + x]) paint(g, y * W + x);
    return { c, sig };
  }
  /** Edges land on whole device pixels, so two blocks side by side leave no seam. */
  draw(g) {
    const S = this.show;
    if (!S.length) return;
    const m = g.getTransform(), at = (v, k, o) => (Math.round(v * N * T * k + o) - o) / k;
    for (let j = 0; j < S.length; j += 3) {
      const x = at(S[j], m.a, m.e), y = at(S[j + 1], m.d, m.f);
      g.drawImage(S[j + 2], x, y, at(S[j] + 1, m.a, m.e) - x, at(S[j + 1] + 1, m.d, m.f) - y);
    }
  }
}
