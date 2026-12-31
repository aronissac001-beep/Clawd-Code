// Air. Every open tile is a 2,500 L cell holding nine gases at one temperature. Numbers and
// reactions follow SS14's Atmospherics (MIT); the solver is our own, on flat arrays, and only
// looks at tiles where something is happening.
export const GASES = ['Oxygen', 'Nitrogen', 'CarbonDioxide', 'Plasma', 'Tritium', 'WaterVapor', 'Ammonia', 'NitrousOxide', 'Frezon'] as const;
export const G = GASES.length;
export const [O2, N2, CO2, PLASMA, TRITIUM, VAPOUR, AMMONIA, N2O, FREZON] = GASES.map((_, i) => i);
const HEAT = [29, 29, 37, 200, 10, 40, 20, 40, 600]; // J/(mol K)
export const R = 8.314462618, CELL = 2500, ATM = 101.325, T20 = 293.15, TCMB = 2.7;
export const CELL_MOLES = (ATM * CELL) / (T20 * R);
const FIRE = 373.15, SPREAD = 423.15, COLD = 73.16, /* SS14: 73.15 K and under, which a freezer only just reaches */ PLASMA_TOP = 1643.15, GROWTH = 40000;
const MOVE = CELL_MOLES * 0.001; // smallest difference worth acting on
const QUIET = 16; // calm passes before a tile sleeps

/** Any body of gas: a tile, a tank, a canister, a pipe network. */
export interface Mix { m: Float64Array; t: number; v: number }
export const mix = (v: number, moles: Partial<Record<string, number>> = {}, t = T20): Mix => ({ v, t, m: Float64Array.from(GASES, (g) => moles[g] ?? 0) });
export const total = (m: ArrayLike<number>, o = 0) => { let s = 0; for (let i = 0; i < G; i++) s += m[o + i]; return s; };
export const heatCap = (m: ArrayLike<number>, o = 0) => { let s = 0; for (let i = 0; i < G; i++) s += m[o + i] * HEAT[i]; return s; };
export const pressureOf = (x: Mix) => (total(x.m) * R * x.t) / x.v;
/** Moves a share of one body of gas into another, heat and all. */
export function pour(a: Mix, b: Mix, moles: number): number {
  const n = total(a.m); if (n <= 0 || moles <= 0) return 0;
  const f = Math.min(1, moles / n), cb = heatCap(b.m), ca = heatCap(a.m) * f;
  for (let i = 0; i < G; i++) { const d = a.m[i] * f; a.m[i] -= d; b.m[i] += d; }
  if (ca + cb > 0) b.t = (b.t * cb + a.t * ca) / (ca + cb);
  return n * f;
}

const DX = [0, 0, 1, -1], DY = [1, -1, 0, 0];

export class Gas {
  readonly w: number; readonly h: number; readonly n: number;
  moles: Float64Array; temp: Float64Array;
  /** 1 where air can stand and pass: not a wall, window or shut door. */
  open: Uint8Array;
  /** 1 where there is only vacuum, for ever. */
  space: Uint8Array;
  fire: Uint8Array; // 0 none, 1 small, 2 growing, 3 whole tile
  private hotT: Float64Array; private hotV: Float64Array; private fresh: Uint8Array; private burnt: Float64Array;
  private awake: Uint8Array; private calm: Uint8Array; private list: number[] = [];
  private flames: number[] = [];
  private mark: Int32Array; private pass = 0; private step4: Int32Array;
  private queue: Int32Array; private from: Int32Array; private flow: Float64Array;
  /** Tiles where wind is strong this pass, for doors and loose things: tile, towards, strength. */
  wind: [number, number, number][] = [];
  /** Told when a pressure wave crosses from one tile to the next, so firelocks can drop. */
  onRush: (a: number, b: number) => void = () => {};
  /** Moles lost to space since the start, for the books. */
  lost = 0;

  constructor(w: number, h: number) {
    this.w = w; this.h = h; const n = (this.n = w * h);
    this.moles = new Float64Array(n * G); this.temp = new Float64Array(n).fill(TCMB);
    this.open = new Uint8Array(n); this.space = new Uint8Array(n); this.fire = new Uint8Array(n);
    this.hotT = new Float64Array(n); this.hotV = new Float64Array(n); this.fresh = new Uint8Array(n); this.burnt = new Float64Array(n);
    this.awake = new Uint8Array(n); this.calm = new Uint8Array(n);
    this.mark = new Int32Array(n); this.queue = new Int32Array(n); this.from = new Int32Array(n); this.flow = new Float64Array(n);
    this.step4 = Int32Array.from([w, -w, 1, -1]);
  }

  // ---- reading and changing ---------------------------------------------------
  total(k: number) { return total(this.moles, k * G); }
  pressure(k: number) { return this.space[k] ? 0 : (this.total(k) * R * this.temp[k]) / CELL; }
  get active() { return this.list.length; }
  get burning() { return this.flames.length; }
  /** The tiles on fire. */
  alight(): readonly number[] { return this.flames; }
  fill(k: number, air: Partial<Record<string, number>>, t = T20) { GASES.forEach((g, i) => { this.moles[k * G + i] = air[g] ?? 0; }); this.temp[k] = t; }
  wake(k: number) { this.calm[k] = 0; if (!this.awake[k] && this.open[k] && !this.space[k]) { this.awake[k] = 1; this.list.push(k); } }
  private wakeAround(k: number) { this.wake(k); const x = k % this.w, y = (k / this.w) | 0; for (let d = 0; d < 4; d++) { const a = x + DX[d], b = y + DY[d]; if (a >= 0 && b >= 0 && a < this.w && b < this.h) this.wake(b * this.w + a); } }
  /** A wall, window or door on this tile now lets air through, or stops doing so. */
  setOpen(k: number, open: boolean, solidMatter = false) {
    if (!!this.open[k] === open) return;
    if (!open && solidMatter) this.squeeze(k);
    this.open[k] = open ? 1 : 0; this.wakeAround(k);
  }
  setSpace(k: number, space: boolean) { if (!!this.space[k] === space) return; this.space[k] = space ? 1 : 0; if (space) { this.lost += this.total(k); this.clear(k); } this.wakeAround(k); }
  private clear(k: number) { this.moles.fill(0, k * G, k * G + G); this.temp[k] = TCMB; }
  /** A wall going up pushes the air on its tile into the neighbours. */
  private squeeze(k: number) {
    const to: number[] = []; for (let d = 0; d < 4; d++) { const o = k + this.step4[d]; if (o >= 0 && o < this.n && this.open[o] && !this.space[o]) to.push(o); }
    const a = this.at(k); const n = total(a.m); to.forEach((o, i) => this.add(o, a, i === to.length - 1 ? n * 2 : n / to.length)); this.clear(k);
  }
  /** A tile's air as a loose mixture. Changing it changes nothing here until it is put back. */
  at(k: number): Mix { return { m: this.moles.slice(k * G, k * G + G), t: this.temp[k], v: CELL }; }
  put(k: number, x: Mix) { this.moles.set(x.m, k * G); this.temp[k] = x.t; this.wake(k); }
  /** Pours gas from a mixture onto a tile. */
  add(k: number, x: Mix, moles: number) {
    if (this.space[k]) { const n = total(x.m), f = Math.min(1, moles / (n || 1)); for (let i = 0; i < G; i++) x.m[i] -= x.m[i] * f; this.lost += n * f; return; }
    const a = this.at(k); pour(x, a, moles); this.put(k, a);
  }
  /** Lets gas out at a tile, or beside it when the tile is a wall. */
  spill(k: number, x: Mix) { const q = [k, k + 1, k - 1, k + this.w, k - this.w].find((q) => this.open[q] || this.space[q]); if (q != null) this.add(q, x, Infinity); }
  take(k: number, into: Mix, moles: number) { const a = this.at(k); const n = pour(a, into, moles); this.put(k, a); return n; }

  // ---- one pass, in three parts so the work can be spread over several ticks --------
  /** Part one: pressure evens out across a room at once, and a hole in the hull empties it. */
  equalise() {
    this.pass++; this.wind.length = 0;
    const list = this.list, n = list.length, start = this.pass;
    for (let i = 0; i < n; i++) {
      const k = list[i];
      if (this.mark[k] >= start || !this.awake[k] || this.space[k] || !this.open[k]) continue;
      const here = this.total(k); let rush = false;
      for (let d = 0; d < 4; d++) { const o = k + this.step4[d]; if (o < 0 || o >= this.n || !this.open[o]) continue; if (this.space[o] ? here > 0.01 : Math.abs(here - this.total(o)) > 1) { rush = true; break; } }
      if (rush) this.region(k);
    }
  }

  private region(k0: number) {
    const id = ++this.pass, q = this.queue, from = this.from, S = this.step4;
    let n = 1, exits = 0, sum = 0; q[0] = k0; this.mark[k0] = id; from[k0] = -1;
    // Look round for a way out to space first, over a large area; otherwise settle for 200 tiles.
    for (let i = 0; i < n && n < 2000; i++) {
      const k = q[i];
      for (let d = 0; d < 4; d++) {
        const o = k + S[d]; if (o < 0 || o >= this.n || !this.open[o]) continue;
        if (this.space[o]) { exits++; continue; }
        if (this.mark[o] === id) continue;
        this.mark[o] = id; from[o] = k; q[n++] = o;
      }
    }
    if (exits) return this.vent(id, n);
    n = Math.min(n, 200);
    for (let i = 0; i < n; i++) sum += this.total(q[i]);
    const avg = sum / n; let worst = 0;
    for (let i = 0; i < n; i++) { const e = this.total(q[i]) - avg; this.flow[q[i]] = e; worst = Math.max(worst, Math.abs(e)); }
    if (worst < 1) return;
    // Each branch of the tree passes its surplus towards the middle, then shortfalls are filled going back out.
    for (let i = n - 1; i > 0; i--) { const k = q[i], p = from[k]; if (Math.abs(this.flow[k]) > 20) this.onRush(k, p); this.flow[p] += this.flow[k]; if (this.flow[k] > 0) this.move(k, p, this.flow[k]); }
    for (let i = 1; i < n; i++) { const k = q[i], p = from[k]; if (this.flow[k] < 0) this.move(p, k, -this.flow[k]); this.wake(k); if (Math.abs(this.flow[k]) > 60) this.wind.push(this.flow[k] > 0 ? [k, p, this.flow[k]] : [p, k, -this.flow[k]]); }
    this.wake(k0);
  }

  /** SS14's explosive depressurisation: each pass, 15% of every tile's air moves one tile nearer the hole and some of it is gone. */
  private vent(id: number, n: number) {
    const q = this.queue, all = q.slice(0, n), S = this.step4, from = this.from; let m = 0; const vis = ++this.pass;
    for (const k of all) for (let d = 0; d < 4; d++) { const o = k + S[d]; if (o >= 0 && o < this.n && this.open[o] && this.space[o] && this.mark[k] !== vis) { this.mark[k] = vis; from[k] = o; q[m++] = k; } }
    const holes = m;
    for (let i = 0; i < m; i++) for (let d = 0; d < 4; d++) {
      const k = q[i], o = k + S[d];
      if (o < 0 || o >= this.n || !this.open[o] || this.mark[o] !== id) continue;
      this.onRush(k, o); if (!this.open[o] || !this.open[k]) continue; // a firelock dropped in time
      this.mark[o] = vis; from[o] = k; q[m++] = o;
    }
    for (let i = 0; i < m; i++) this.flow[q[i]] = 0;
    for (let i = m - 1; i >= 0; i--) {
      const k = q[i], to = from[k], have = this.total(k);
      this.wake(k);
      if (have <= 0) continue;
      let go = have * 0.15;
      if (go < 2) go = Math.min(2, have);
      if (go + this.flow[k] > 500) go = Math.max(2, 500 - this.flow[k]);
      this.flow[k] += go;
      if (i >= holes) this.flow[to] += this.flow[k];
      if (this.flow[k] > 12) this.wind.push([k, to, this.flow[k]]);
      if (this.pressure(k) - go > 0.2) {
        const o = k * G, f = Math.min(1, go / have);
        if (this.space[to]) { for (let g = 0; g < G; g++) this.moles[o + g] -= this.moles[o + g] * f; this.lost += have * f; }
        else { this.move(k, to, go); const at = this.total(to), l = Math.min(1, (go * 0.3) / at); for (let g = 0; g < G; g++) this.moles[to * G + g] *= 1 - l; this.lost += at * l; }
        if (this.temp[k] > 280) this.temp[k] *= 0.9 + 0.1 * (1 - f);
      } else { this.lost += have; this.clear(k); }
    }
  }

  private move(a: number, b: number, moles: number) {
    const A = a * G, B = b * G, M = this.moles, n = total(M, A); if (n <= 0) return;
    const f = Math.min(1, moles / n), cb = heatCap(M, B), ca = heatCap(M, A) * f;
    for (let g = 0; g < G; g++) { const d = M[A + g] * f; M[A + g] -= d; M[B + g] += d; }
    if (ca + cb > 0) this.temp[b] = (this.temp[b] * cb + this.temp[a] * ca) / (ca + cb);
  }

  /** Part two: neighbours swap gas and warmth. */
  share() {
    const M = this.moles, T = this.temp, S = this.step4, id = ++this.pass, list = this.list, n = list.length;
    for (let i = 0; i < n; i++) {
      const k = list[i]; if (!this.awake[k]) continue;
      if (!this.open[k] || this.space[k]) { this.awake[k] = 0; continue; }
      this.mark[k] = id; this.calm[k]++;
      let near = 1; for (let d = 0; d < 4; d++) { const o = k + S[d]; if (o >= 0 && o < this.n && this.open[o]) near++; }
      const A = k * G;
      for (let d = 0; d < 4; d++) {
        const o = k + S[d]; if (o < 0 || o >= this.n || !this.open[o] || this.space[o] || this.mark[o] === id) continue;
        const B = o * G, dT = T[k] - T[o]; let act = Math.abs(dT) > 4;
        if (!act) for (let g = 0; g < G; g++) if (Math.abs(M[A + g] - M[B + g]) > MOVE) { act = true; break; }
        if (!act) continue;
        const ca = heatCap(M, A), cb = heatCap(M, B); let out = 0, back = 0, moved = 0;
        for (let g = 0; g < G; g++) {
          const q = (M[A + g] - M[B + g]) / near; if (q < 5e-8 && q > -5e-8) continue;
          M[A + g] -= q; M[B + g] += q; moved += Math.abs(q);
          if (q > 0) out += q * HEAT[g]; else back -= q * HEAT[g];
        }
        const na = ca - out + back, nb = cb + out - back;
        if (dT > 0.01 || dT < -0.01) {
          let ea = T[k] * (ca - out) + T[o] * back, eb = T[o] * (cb - back) + T[k] * out;
          if (na > 3e-4 && nb > 3e-4) { const h = 0.4 * (ea / na - eb / nb) * ((na * nb) / (na + nb)); ea -= h; eb += h; }
          if (na > 3e-4) T[k] = Math.max(TCMB, ea / na); if (nb > 3e-4) T[o] = Math.max(TCMB, eb / nb);
        }
        if (moved > MOVE || Math.abs(dT) > 4) { this.calm[k] = 0; this.wake(o); }
      }
      if (this.calm[k] > QUIET && !this.fire[k]) this.awake[k] = 0;
    }
    if (id % 3 === 0 || list.length > n * 1.5) this.list = this.list.filter((k) => this.awake[k]);
  }

  /** Part three: gases that react, and flames. */
  burn() {
    const M = this.moles, T = this.temp;
    for (const k of this.list) {
      if (!this.awake[k]) continue;
      const A = k * G, t = T[k];
      if (t < COLD ? M[A + TRITIUM] < 0.01 : t < 323 && M[A + FREZON] < 0.01) continue;
      const f = react(M, A, T, k);
      this.burnt[k] = f;
      if (f > 0) { this.calm[k] = 0; if (T[k] > FIRE) this.ignite(k, T[k], CELL, false); }
    }
    const now = this.flames; this.flames = [];
    for (const k of now) this.flame(k);
  }

  /** Heat or a spark touches the air here. */
  ignite(k: number, t: number, vol = 50, held = true) {
    const A = k * G, M = this.moles;
    if (this.fire[k]) { if (held) this.hotT[k] = Math.max(this.hotT[k], t); if (held) this.hotV[k] = Math.max(this.hotV[k], vol); return true; }
    if (!this.open[k] || this.space[k] || t <= FIRE || M[A + O2] < 0.5 || M[A + PLASMA] + M[A + TRITIUM] < 0.5) return false;
    this.fire[k] = 1; this.hotT[k] = t; this.hotV[k] = vol * 25; this.fresh[k] = 1; this.flames.push(k); this.wake(k); this.changed.push(k);
    return true;
  }
  /** Fire tiles that have changed how they look since anyone last asked. */
  changed: number[] = [];
  douse(k: number) { if (this.fire[k]) { this.fire[k] = 0; this.changed.push(k); } if (this.temp[k] > FIRE) this.temp[k] = Math.max(T20, this.temp[k] * 0.6); this.wake(k); }

  private flame(k: number) {
    if (!this.fire[k]) return;
    this.flames.push(k); this.wake(k);
    if (this.fresh[k]) { this.fresh[k] = 0; return; }
    const M = this.moles, A = k * G, was = this.fire[k];
    if (!this.open[k] || this.hotT[k] < FIRE || this.hotV[k] <= 1 || M[A + O2] < 0.5 || M[A + PLASMA] + M[A + TRITIUM] < 0.5) { this.fire[k] = 0; this.flames.pop(); this.changed.push(k); return; }
    if (this.hotV[k] > CELL * 0.95) { // the whole tile is alight
      this.hotV[k] = this.burnt[k] * GROWTH; this.hotT[k] = this.temp[k]; this.fire[k] = 3;
      if (this.temp[k] > SPREAD) for (let d = 0; d < 4; d++) { const o = k + this.step4[d]; if (o >= 0 && o < this.n) this.ignite(o, this.temp[k] * 0.85, CELL / 4, false); }
    } else {
      const f = this.hotV[k] / CELL, part = M.slice(A, A + G).map((v) => v * f), t = Float64Array.of(this.hotT[k]);
      const rest = heatCap(M, A) * (1 - f), T0 = this.temp[k];
      const b = react(part, 0, t, 0);
      for (let g = 0; g < G; g++) M[A + g] = M[A + g] * (1 - f) + part[g];
      const c = heatCap(part); if (rest + c > 0) this.temp[k] = (T0 * rest + t[0] * c) / (rest + c);
      this.hotT[k] = t[0]; this.hotV[k] = b * GROWTH; this.fire[k] = this.hotV[k] > CELL * 0.4 ? 2 : 1;
    }
    if (this.fire[k] !== was) this.changed.push(k);
  }

  /** What anyone looking at a tile can see in the air: kind (0 none, 1 plasma, 2 tritium, 3 vapour, 4 ammonia, 5 frezon) and thickness 1 to 3. */
  look(k: number): number {
    const A = k * G, M = this.moles; let kind = 0, best = 0;
    const see = (id: number, n: number) => { if (n > best) { best = n; kind = id; } };
    see(1, M[A + PLASMA] - 0.5); see(2, M[A + TRITIUM] - 0.5); see(3, M[A + VAPOUR] - 0.5); see(4, (M[A + AMMONIA] - 2) / 3.5); see(5, M[A + FREZON] - 0.6);
    return kind ? kind * 4 + (best > 13 ? 3 : best > 4 ? 2 : 1) : 0;
  }
}

/** All of SS14's gas reactions on one mixture. Returns how much burned. */
export function react(M: Float64Array, A: number, T: Float64Array, k: number): number {
  const t = T[k]; let burnt = 0; const c0 = heatCap(M, A); let heat = 0;
  const done = () => { if (heat) { const c = heatCap(M, A); if (c > 3e-4) T[k] = Math.max(TCMB, (t * c0 + heat) / c); } };
  if (c0 <= 0) return 0;
  // Frezon forms from cold tritium.
  if (t < COLD && M[A + O2] > 0.01 && M[A + N2] > 0.01 && M[A + TRITIUM] > 0.01) {
    const eff = t / 73.15, tr = Math.min(Math.min(M[A + O2], M[A + N2] * (10 / eff)) / 50, M[A + TRITIUM]), o = tr, q = tr / 50, all = o + q;
    M[A + O2] -= o; M[A + TRITIUM] -= q; M[A + FREZON] += all * eff; M[A + N2] += all * (1 - eff);
  }
  if (t > 323.149 && M[A + AMMONIA] > 0.01 && M[A + O2] > 0.01) { // ammonia burns to nitrous oxide and water
    const n0 = total(M, A), n = (M[A + AMMONIA] / 5) * (M[A + AMMONIA] / n0) ** 2 * (M[A + O2] / n0) ** 2;
    if (n < M[A + AMMONIA] && n < M[A + O2]) { M[A + AMMONIA] -= n; M[A + O2] -= n; M[A + N2O] += n / 2; M[A + VAPOUR] += n * 1.5; }
  }
  if (t > 23.15 && M[A + FREZON] > 0.01 && M[A + N2] > 0.01) { // frezon eats heat
    let scale = 1, e = 1;
    if (t < 373.15) scale = (t - 23.15) / 350; else e = Math.min(t / 373.15, 10);
    const rate = (M[A + FREZON] * scale) / 20;
    if (rate > 3e-4) { const a = Math.min(rate * 5, M[A + N2]), b = Math.min(rate, M[A + FREZON]); M[A + N2] -= a; M[A + FREZON] -= b; M[A + N2O] += a + b; heat += rate * -600e3 * e; heat = Math.max(heat, -(t - TCMB) * c0 * 0.9); }
  }
  if (t > 850 && M[A + N2O] > 0.01) { const n = M[A + N2O] / 2; M[A + N2O] -= n; M[A + N2] += n; M[A + O2] += n / 2; }
  if (t > 373.149 && M[A + PLASMA] > 0.01 && M[A + O2] > 0.01) {
    const s = t > PLASMA_TOP ? 1 : (t - FIRE) / (PLASMA_TOP - FIRE);
    if (s > 0) {
      const need = 1.4 - s, o = M[A + O2], p = M[A + PLASMA], super_ = Math.min(1, Math.max(0, (o / p - 32) / 64));
      let r = o > p * 10 ? (p * s) / 9 : (s * (o / 10)) / 9;
      if (r > 3e-4) { r = Math.min(r, p, o / need); M[A + PLASMA] -= r; M[A + O2] -= r * need; M[A + TRITIUM] += r * super_; M[A + CO2] += r * (1 - super_); heat += 160e3 * r; burnt += r * (1 + need); }
    }
  }
  if (t > 373.149 && M[A + TRITIUM] > 0.01 && M[A + O2] > 0.01) {
    const tr = M[A + TRITIUM], o = M[A + O2]; let b: number;
    if (o < tr || 143000 > t * c0) { b = Math.min(tr, o / 100); M[A + TRITIUM] -= b; M[A + O2] -= b / 2; }
    else { b = Math.min(tr, o / 2) / 10; M[A + TRITIUM] -= b; M[A + O2] -= b / 2; heat += 284e3 * b * 9; }
    if (b > 0) { heat += 284e3 * b; M[A + VAPOUR] += b; burnt += b; }
  }
  done();
  return burnt;
}
