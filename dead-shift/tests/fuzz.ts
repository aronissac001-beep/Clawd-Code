// Does random things with random objects, as a broken or hostile phone would. Returns every distinct error it provokes.
import { readFileSync, readdirSync } from 'node:fs';
import { CRAFTS, PROTOS, PROTO_IDS } from '../sim/content.ts';
import { Rng } from '../sim/rng.ts';
import { Phone, room, run } from './helpers.ts';

const words = [...new Set(readdirSync(new URL('../sim', import.meta.url)).filter((f) => f.endsWith('.ts')).flatMap((f) => [...readFileSync(new URL(`../sim/${f}`, import.meta.url), 'utf8').matchAll(/(?:what|do|v|case|id) ?(?:===|:)? ?'([\w:-]{2,20})'/g)].map((m) => m[1])))].filter((s) => !/^(object|string|number)$/.test(s));
const ITEMS = PROTO_IDS.filter((p) => PROTOS[p].item);
export function fuzz(seed: number, steps: number): string[] {
  const g = new Rng(seed), r = room({ seed, crew: 4 }), w = r.w, jobs = ['Captain', 'Borg', 'Chemist', 'StationAi', 'StationEngineer', 'Scientist', 'Clown'], ps = jobs.map((j, i) => new Phone(r, `f${i}`).join(`Fuzz ${i}`, j)), bad = new Map<string, string>();
  const safe = (f: () => void) => { try { f(); } catch (e) { const s = String((e as Error).stack).split('\n').slice(0, 4).join(' | ').replace(/file:\S*\/dead-shift\//g, ''); bad.set(s.replace(/:\d+\)/g, ')'), s); } };
  const odd = () => g.pick([0, 1, -1, 5, 30, 1e9, -7.5, NaN, null, undefined, 'x', {}, []]) as any, word = () => g.pick([...words, 'constructor', '__proto__', '', 'Steel', 'red']);
  run(r, 5);
  for (let n = 0; n < steps; n++) {
    const p = g.pick(ps), me = p.me; if (!me?.body) continue; if (n % 40 === 0) { me.body.life.dmg = Object.fromEntries(Object.keys(me.body.life.dmg).map((k) => [k, 0])) as any; me.body.life.state = 0; }
    safe(() => { if (g.next() < 0.25 && !me.body!.chassis) { const e = w.create(g.pick(ITEMS), me.x, me.y), i = g.int(2); const old = w.get(me.body!.hands[i]); if (old) w.remove(old); w.put(e, me, i ? 'hand1' : 'hand0'); } });
    if (g.next() < 0.12) safe(() => { const t = g.pick([...w.ents.values()].filter((e) => !e.holder)); w.moveTo(me, t.x + g.range(-1, 1), t.y + g.range(-1, 1)); });
    const near = [...w.near(me.x, me.y, 2)], id = g.next() < 0.9 && near.length ? g.pick(near).id : g.next() < 0.5 ? odd() : g.pick([...me.body.hands, ...Object.values(me.body.slots)]), x = g.next() < 0.85 ? me.x + g.range(-2, 2) : odd(), y = g.next() < 0.85 ? me.y + g.range(-2, 2) : odd(), t = g.pick(['tap', 'tap', 'tap', 'tile', 'verb', 'verb', 'verb', 'use', 'drop', 'throw', 'move', 'vend', 'write', 'hit', 'hit', 'swing', 'aim', 'combat', 'zone', 'bench', 'brace', 'build', 'build', 'internals', 'set', 'set', 'set', 'eye', 'chassis', 'laws', 'strip', 'buy', 'swap', 'hand', 'point', 'resist', 'free', 'roll', 'close', 'say', 'last']);
    safe(() => p.act({ t, id: t === 'build' || t === 'buy' ? g.pick([word(), 'lattice', 'tiles', 'wall', 'window', 'girder', 'frame-machine', g.pick(CRAFTS).id]) : id, x, y, a: g.next() < 0.8 ? g.range(-3, 3) : odd(), i: g.pick([0, 1, odd()]), on: g.next() < 0.7, v: t === 'verb' ? word() : odd(), do: word(), s: word(), slot: word(), item: g.pick(ITEMS), text: word(), ch: word(), to: g.pick([{ k: 'hand', i: g.int(2) }, { k: 'slot', s: word() }, { k: 'bag', id, x: odd(), y: odd() }, odd()]), who: word(), go: true }));
    safe(() => run(r, 1));
  }
  return [...bad.values()];
}
if (process.argv[1]?.endsWith('fuzz.ts')) { const seed = Number(process.argv[2] ?? 1), l = fuzz(seed, Number(process.argv[3] ?? 5000)); console.log(l.length, 'errors'); for (const e of l) console.log('-', e); }
