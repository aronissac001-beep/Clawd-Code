// What a person knows, how they know it, how sure they are, and what they think of everybody.
import type { SeenPerson, SeenThing, SeenTile } from './types.ts';

export type Source = 'saw' | 'heard' | 'told' | 'felt' | 'read' | 'plan';
/** One thing somebody believes. Everything a mind decides or says has to point at one of these. */
export interface Fact { id: number; k: string; who: string; what: string; x: number; y: number; area: string; t: number; first: number; sure: number; src: Source; by: string; n: number; told: number; /** A reading, and a state in words. */ v: number; s: string }
/** What one person thinks of another. All 0 to 100. */
export interface Opinion { name: string; job: string; trust: number; like: number; fear: number; suspect: number; skill: number; debt: number; grudge: number; tie: string; id: number; at: number; talked: number; asked: number }
export interface Known extends SeenThing { t: number }

/** Minutes until a memory of each kind is half as sure. Things that matter stick. */
const HALF: Record<string, number> = { person: 4, dead: 60, undead: 12, attack: 25, accuse: 20, theft: 25, breach: 12, noair: 10, broken: 20, fire: 5, dark: 8, hurt: 3, job: 90, claim: 3, order: 6, want: 4, machine: 12, mess: 8, chat: 5, noise: 2, event: 8, contraband: 14, bloody: 5, trespass: 3, near: 16, wanted: 60, shuttle: 999, orders: 999, alibi: 12, threat: 15, gift: 20, deed: 120, view: 90, bet: 120, mine: 60, missing: 12, lent: 40, lost: 4, gripe: 5, strike: 8, invite: 4 };
const clamp = (v: number) => Math.max(0, Math.min(100, v));

export class Memory {
  facts = new Map<number, Fact>(); private keys = new Map<string, Fact>(); private next = 1;
  things = new Map<number, Known>(); private byP = new Map<string, Set<number>>(); private match = new Map<string, { re: RegExp; ps: string[]; n: number }>();
  people = new Map<string, Opinion>(); tiles = new Map<number, SeenTile & { t: number }>();
  now = 0;

  // ---- facts ----------------------------------------------------------------
  note(k: string, f: Partial<Fact> & { src: Source }): Fact {
    const key = `${k}|${f.who ?? ''}|${k === 'person' || k === 'hurt' || k === 'dead' || k === 'undead' || k === 'wanted' || k === 'alibi' ? '' : (f.what ?? '')}|${/person|dead|hurt|case|claim|machine|order|bloody|trespass|shuttle|alibi/.test(k) ? '' : (f.area ?? '')}`, old = this.keys.get(key), sure = f.sure ?? 100;
    if (old && this.facts.has(old.id)) {
      // Second-hand news never overrides something fresher seen with one's own eyes.
      if (/heard|told/.test(f.src) && /saw|felt/.test(old.src) && this.now - old.t < 20) return old;
      const known = this.sure(old); Object.assign(old, f, { t: f.t ?? this.now, sure: Math.max(sure, known >= 30 && f.src !== 'saw' ? Math.min(100, known + sure * 0.25) : sure), n: old.n + 1 }); return old;
    }
    const x: Fact = { id: this.next++, k, who: '', what: '', x: 0, y: 0, area: '', t: this.now, first: this.now, by: '', n: 1, told: 0, v: 0, s: '', ...f, sure } as Fact;
    this.facts.set(x.id, x); this.keys.set(key, x); if (this.facts.size > 220) this.prune(); return x;
  }
  drop(f: Fact) { this.facts.delete(f.id); }
  /** How sure they still are. */
  sure(f: Fact) { return f.sure * Math.pow(0.5, (this.now - f.t) / 60 / (HALF[f.k] ?? 10)); }
  private prune() { for (const f of [...this.facts.values()].sort((a, b) => this.sure(a) - this.sure(b)).slice(0, 60)) { this.facts.delete(f.id); } for (const [k, f] of this.keys) if (!this.facts.has(f.id)) this.keys.delete(k); }
  /** Facts of a kind still believed, surest first. */
  of(k: string, min = 25): Fact[] { const out: Fact[] = []; for (const f of this.facts.values()) if (f.k === k && this.sure(f) >= min) out.push(f); return out.length > 1 ? out.sort((a, b) => this.sure(b) - this.sure(a)) : out; }
  has(k: string, who = '', what = '', min = 25): Fact | undefined { for (const f of this.facts.values()) if (f.k === k && (!who || f.who === who) && (!what || f.what === what) && this.sure(f) >= min) return f; return undefined; }

  // ---- things -----------------------------------------------------------------
  see(t: SeenThing) { const old = this.things.get(t.id); if (old && old.p !== t.p) this.byP.get(old.p)?.delete(t.id); this.things.set(t.id, { ...t, t: this.now }); let s = this.byP.get(t.p); if (!s) this.byP.set(t.p, (s = new Set())); s.add(t.id); }
  lose(id: number) { const t = this.things.get(id); if (!t) return; this.things.delete(id); this.byP.get(t.p)?.delete(id); }
  /** Things of a sort they remember seeing. */
  all(re: RegExp): Known[] {
    let m = this.match.get(re.source); if (!m) this.match.set(re.source, (m = { re, ps: [], n: 0 })); if (m.n !== this.byP.size) { m.ps = [...this.byP.keys()].filter((p) => re.test(p)); m.n = this.byP.size; }
    const out: Known[] = []; for (const p of m.ps) for (const id of this.byP.get(p)!) out.push(this.things.get(id)!); return out;
  }

  // ---- people --------------------------------------------------------------------
  of_(name: string): Opinion { let o = this.people.get(name); if (!o) this.people.set(name, (o = { name, job: '', trust: 50, like: 50, fear: 0, suspect: 0, skill: 50, debt: 0, grudge: 0, tie: '', id: 0, at: -1e9, talked: -1e9, asked: -1e9 })); return o; }
  feel(name: string, d: Partial<Record<'trust' | 'like' | 'fear' | 'suspect' | 'skill' | 'debt' | 'grudge', number>>) { if (!name || name === 'Unknown' || name === 'Someone') return; const o = this.of_(name); for (const k in d) { const q = k as 'trust'; o[q] = clamp(o[q] + d[q]!); } }
  met(p: SeenPerson, area: string, doing: string) { const o = this.of_(p.name); o.id = p.id; o.at = this.now; if (p.job) o.job = p.job; return this.note('person', { who: p.name, what: doing, x: p.x, y: p.y, area, src: 'saw' }); }
  /** Time heals: fear and anger ease, and people drift back to indifference. */
  settle(minutes: number, temper: number) { for (const o of this.people.values()) { o.fear = clamp(o.fear - 6 * minutes); o.grudge = Math.max(o.tie === 'grudge' ? Math.min(o.grudge, 26) : 0, clamp(o.grudge - minutes * (6 - temper / 25))); o.suspect = clamp(o.suspect - 1.5 * minutes); } }
}
