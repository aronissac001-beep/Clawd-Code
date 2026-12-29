import { expect, test } from 'vitest';
import { Phone, meet, room, run } from './helpers.ts';
import { speedFactor } from '../sim/systems.ts';
import { act } from '../sim/actions.ts';
import { heldBy } from '../sim/grips.ts';
import { ownerOf, pdaOf } from '../sim/texts.ts';

const pair = (seed = 42) => { const r = room({ bots: 0, seed } as any), a = new Phone(r, 'a').join('Ann Archer'), b = new Phone(r, 'b').join('Bo Baxter'); run(r, 3); meet(r, a, b); run(r, 12); for (const p of [a, b]) { p.me.body!.seat = 0; } return { r, w: r.w, a, b }; };
const empty = (p: Phone) => { for (const i of [0, 1]) if (p.me.body!.hands[i]) p.r.w.toFloor(p.r.w.get(p.me.body!.hands[i])!, p.me.x, p.me.y); };

test('a shove lands one time in four: what they hold flies, or a quarter of their wind goes', () => {
  const { r, w, a, b } = pair(); let flew = 0, tired = 0; const n = 400; empty(a);
  for (let i = 0; i < n; i++) {
    empty(b); b.me.body!.life.stam = 0; const armed = i % 2 === 0; const c = armed ? w.create('Crowbar', b.me.x, b.me.y) : null; if (c) w.put(c, b.me, 'hand0'); b.me.body!.active = 0; a.me.body!.nextUse = 0; w.moveTo(b.me, a.me.x + 1, a.me.y);
    act(w, a.me, { t: 'shove', id: b.id, a: 0 }); if (c) { if (c.holder !== b.id) flew++; w.remove(c); } else if (b.me.body!.life.stam > 20) { tired++; expect(b.me.body!.life.stam).toBeLessThanOrEqual(25); }
  }
  expect(flew / (n / 2)).toBeGreaterThan(0.17); expect(flew / (n / 2)).toBeLessThan(0.33); expect(tired / (n / 2)).toBeGreaterThan(0.17); expect(tired / (n / 2)).toBeLessThan(0.33);
});
test('a pull tightens into a hold and a choke, and the one held can fight loose', () => {
  const { r, w, a, b } = pair(); empty(a); empty(b); a.act({ t: 'verb', id: b.id, v: 'pull' }); run(r, 3); expect(speedFactor(w, b.me)).toBeGreaterThan(0);
  a.act({ t: 'verb', id: b.id, v: 'grip' }); run(r, 24); expect(heldBy(w, b.me)?.id).toBe(a.id); expect(speedFactor(w, b.me)).toBe(0); expect(b.last('me').held).toBe(1);
  a.act({ t: 'verb', id: b.id, v: 'grip' }); run(r, 54); expect(a.me.body!.grip).toBe(2); run(r, 45); expect(b.me.body!.life.dmg.Asphyxiation ?? 0).toBeGreaterThan(3); expect(b.me.body!.life.mute).toBeGreaterThan(w.tick);
  let free = 0; for (let i = 0; i < 60 && !free; i++) { b.act({ t: 'resist' }); run(r, 21); b.me.body!.life.dmg.Asphyxiation = 0; if (!heldBy(w, b.me)) free = i + 1; } expect(free).toBeGreaterThan(0); expect(a.me.body!.pulling).toBe(0);
});
test('a message reaches one PDA and nobody else', () => {
  const { r, w, a, b } = pair(), c = new Phone(r, 'c').join('Cy Cole'); run(r, 5); a.act({ t: 'text', to: 'Bo Baxter', text: '<b>meet me</b> at the bar' }); run(r, 8);
  expect(b.last('texts').l.at(-1)).toMatchObject({ n: 'Ann Archer', me: 0, x: '<b>meet me</b> at the bar' }); expect(a.last('texts').l.at(-1)).toMatchObject({ n: 'Bo Baxter', me: 1 }); expect(c.raw.join('')).not.toContain('meet me');
  void w;
});
test('whoever holds a PDA writes as its owner and reads what comes to it; without telecoms nothing goes', () => {
  const { r, w, a, b } = pair(), c = new Phone(r, 'c').join('Cy Cole'); run(r, 5); empty(a); const p = pdaOf(w, b.me)!; w.put(p, a.me, 'hand0'); a.me.body!.active = 0; run(r, 6); expect(ownerOf(w, p)).toBe('Bo Baxter');
  a.act({ t: 'text', to: 'Cy Cole', text: 'it was me' }); run(r, 8); expect(c.last('texts').l.at(-1).n).toBe('Bo Baxter'); c.act({ t: 'text', to: 'Bo Baxter', text: 'I knew it' }); run(r, 8); expect(a.last('texts').l.at(-1).x).toBe('I knew it'); expect(b.last('texts').own).toBe('');
  w.jammed.add('Common'); const n = p.texts!.length; a.act({ t: 'text', to: 'Cy Cole', text: 'hello' }); run(r, 4); expect(p.texts!.length).toBe(n);
});
test('the crew answer their messages', () => {
  const r = room({ solo: true } as any), a = new Phone(r, 'a').join('Ann Archer'); run(r, 200); const them = r.w.crew().filter((e) => e.id !== a.id && !e.body!.chassis).slice(0, 6).map((e) => e.body!.name);
  for (const n of them) { a.act({ t: 'text', to: n, text: 'where are you?' }); run(r, 70); } run(r, 200); const back = new Set(a.last('texts').l.filter((t: any) => !t.me).map((t: any) => t.n)); expect(back.size).toBeGreaterThan(2);
});
