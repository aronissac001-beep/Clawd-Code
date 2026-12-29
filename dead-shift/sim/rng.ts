/** Seeded random numbers (sfc32). The simulation never calls Math.random. */
export class Rng {
  a: number; b: number; c: number; d: number;
  constructor(seed: number) {
    this.a = 0x9e3779b9 ^ seed; this.b = 0x243f6a88; this.c = 0xb7e15162; this.d = seed | 1;
    for (let i = 0; i < 12; i++) this.u32();
  }
  u32(): number {
    const t = (this.a + this.b + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }
  next(): number { return this.u32() / 4294967296; }
  int(n: number): number { return Math.floor(this.next() * n); }
  range(a: number, b: number): number { return a + this.next() * (b - a); }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(list: readonly T[]): T { return list[this.int(list.length)]; }
  shuffle<T>(list: T[]): T[] { for (let i = list.length - 1; i > 0; i--) { const j = this.int(i + 1); [list[i], list[j]] = [list[j], list[i]]; } return list; }
  weighted<T>(list: readonly T[], w: (t: T) => number): T {
    let r = this.next() * list.reduce((s, t) => s + w(t), 0);
    for (const t of list) if ((r -= w(t)) <= 0) return t;
    return list[list.length - 1];
  }
}

/** What is remembered about somebody or something without being written on it. Kept by name, so a shift that is put away takes it along. */
export const ASIDES = new Map<string, WeakMap<object, unknown>>();
export function aside<K extends object, V>(name: string): WeakMap<K, V> { const m = new WeakMap<K, V>(); ASIDES.set(name, m as unknown as WeakMap<object, unknown>); return m; }
