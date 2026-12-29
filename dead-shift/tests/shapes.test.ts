import { describe, expect, it } from 'vitest';
import { Phone, room, run } from './helpers.ts';
import { endow, use } from '../sim/gifts.ts';
import { readout } from '../sim/glasses.ts';
import { IS_DEAD, hurtBody } from '../sim/life.ts';
import { rodAt, unmorph } from '../sim/morph.ts';
import { HANDS } from '../sim/world.ts';
import type { Ent } from '../sim/world.ts';
import { Room } from '../sim/room.ts';

/** Two players at either end of a clear stretch of corridor. */
function pair(apart = 3) {
  const r = room({ seed: 3, crew: 0, threat: 'calm', solo: true }), a = new Phone(r, 'a').join('Ada Quill', 'Passenger'), v = new Phone(r, 'v').join('Vic Dunn', 'Passenger'), w = r.w; run(r, 5);
  const n = w.map.areas.findIndex((q) => q.id === 'hallN') + 1; let K = 0; for (let k = 0; k < w.map.area.length && !K; k++) if ([0, 1, 2, 3, 4, 5, 6, 7].every((i) => w.map.area[k + i] === n && !w.blocked((k + i) % w.w, Math.floor(k / w.w)) && [...w.on((k + i) % w.w, Math.floor(k / w.w))].every((e) => w.get(e)!.body))) K = k;
  const X = (K % w.w) + 0.5, Y = Math.floor(K / w.w) + 0.5, A = a.me, V = v.me; w.moveTo(A, X, Y); w.moveTo(V, X + apart, Y); return { r, w, a, v, A, V, X, Y };
}
const hold = (w: Room['w'], e: Ent, p: string) => { const b = e.body!, old = w.get(b.hands[b.active]); if (old) w.remove(old); const it = w.create(p, 0, 0); w.put(it, e, HANDS[b.active]); return it; };

describe('being something else', () => {
  it('a wizard is a spider and then themselves again, with the player along both ways', () => {
    const { r, w, a, A } = pair(); endow(w, A, 'wizard', ['spiderform']); expect(use(w, A, 'spiderform')).toBe(true); run(r, 3); expect(a.me.body!.beast).toBe('wizardSpider'); expect(A.body!.inside).toBe(a.id); expect(a.last('me').bt.pw[0][0]).toBe('unshape');
    a.act({ t: 'power', s: 'unshape' }); run(r, 30); expect(a.me).toBe(A); expect(A.body!.inside).toBe(0);
  });
  it('beaten out of the spider, the wizard is unhurt', () => { const { r, w, a, A } = pair(); endow(w, A, 'wizard', ['spiderform']); use(w, A, 'spiderform'); run(r, 3); hurtBody(w, a.me, { Blunt: 95 }); run(r, 5); expect(a.me).toBe(A); expect(A.body!.life.state).toBe(0); });
  it('a wand makes a carp of somebody, and killing the carp kills them', () => {
    const { r, w, a, v, A, V } = pair(), g = hold(w, A, 'WeaponWandPolymorphCarp'); a.act({ t: 'hit', id: V.id, x: V.x, y: V.y }); run(r, 12); expect(v.me.body!.beast).toBe('magicarp'); expect(v.me.body!.name).toBe('Vic Dunn'); expect(g.rounds).toBe(4);
    hurtBody(w, v.me, { Blunt: 60 }); run(r, 5); expect(v.me).toBe(V); expect(V.body!.life.state).toBe(IS_DEAD);
  });
  it('is saved and loaded in the middle of it', () => { const { r, w, a, A } = pair(); endow(w, A, 'wizard', ['spiderform']); use(w, A, 'spiderform'); run(r, 3); const back = Room.take(r.put('t'), 't')!, q = back.w.get(a.id)!; expect(q.body!.wits!.was!.id).toBe(A.id); expect(unmorph(back.w, q)!.id).toBe(A.id); });
  it('a locker closes round somebody and is welded', () => { const { r, w, a, A, V } = pair(); hold(w, A, 'WeaponWandLocker'); a.act({ t: 'hit', id: V.id, x: V.x, y: V.y }); run(r, 12); const l = w.get(V.body!.inside)!; expect(l.locker!.open).toBe(false); expect(l.welded).toBe(true); });
  it('a wall becomes a door', () => {
    const { r, w, a, A, Y, X } = pair(); hold(w, A, 'WeaponWandPolymorphDoor'); let y = Math.floor(Y); while (!w.wallId(w.at(Math.floor(X), y))) y--; a.act({ t: 'hit', x: X, y: y + 0.5 }); run(r, 12); expect(w.wallId(w.at(Math.floor(X), y))).toBeFalsy(); expect(w.doorAt(Math.floor(X), y)!.p).toBe('WoodDoor');
  });
  it('a staff wakes a locker, which fights for whoever woke it and is a locker again when beaten', () => {
    const { r, w, a, A, V, X, Y } = pair(5), l = w.create('ClosetToolFilled', X + 3, Y), n = l.items!.length; w.refreshSolid(l); hold(w, A, 'AnimationStaff'); a.act({ t: 'hit', id: l.id, x: l.x, y: l.y }); run(r, 14); const e = w.get(l.holder)!; expect(e.body!.beast).toBe('animated');
    run(r, 100); expect(Object.values(V.body!.life.dmg).reduce((s, q) => s + q, 0)).toBeGreaterThan(9); expect(Object.values(A.body!.life.dmg).reduce((s, q) => s + q, 0)).toBe(0); hurtBody(w, e, { Blunt: 150 }); run(r, 5); expect(l.holder).toBe(0); expect(l.items!.length).toBe(n);
  });
  it('a healing staff mends', () => { const { r, w, a, A, V } = pair(); hold(w, A, 'WeaponStaffHealing'); hurtBody(w, V, { Slash: 60 }); a.act({ t: 'hit', id: V.id, x: V.x, y: V.y }); run(r, 12); expect(V.body!.life.dmg.Slash).toBe(0); });
});

describe('the rest of the spellbook', () => {
  it('a rod goes through a wall and whoever is behind it', () => {
    const { r, w, A, V, X, Y } = pair(); endow(w, A, 'wizard', ['rodform']); for (const [s, p] of [['outer', 'ClothingOuterWizardBlue'], ['head', 'ClothingHeadHatWizardBlue']]) w.put(w.create(p, 0, 0), A, s); const k = w.at(Math.floor(X) + 1, Math.floor(Y)); w.setTile(k, { wall: 'WallSolid' });
    expect(use(w, A, 'rodform', X + 5, Y)).toBe(true); run(r, 10); expect(w.wallId(k)).toBeFalsy(); expect(V.body!.life.dmg.Blunt).toBe(190); run(r, 20); expect(A.body!.inside).toBe(0); expect(A.body!.life.state).toBe(0);
  });
  it('one from space kills outright, breaks the deck and leaves', () => { const { r, w, V } = pair(); const q = rodAt(w, V.x, V.y, 1.2, 20), k = w.at(Math.floor(V.x), Math.floor(V.y)); run(r, 20 * 12); expect(V.body!.life.state).toBe(IS_DEAD); expect(w.floorId(k)).toBe('Lattice'); expect(w.get(q.id)).toBeUndefined(); });
  it('minds change places and take their orders with them', () => {
    const { r, w, a, v, A, V } = pair(), card = w.wornId(V)?.idName; endow(w, A, 'wizard', ['mindswap']); const at = [V.x, V.y]; expect(use(w, A, 'mindswap', V.x, V.y)).toBe(true); run(r, 3); expect(a.me).toBe(A); expect(A.body!.name).toBe('Vic Dunn'); expect(V.body!.name).toBe('Ada Quill'); expect([A.x, A.y]).toEqual(at); expect(w.wornId(A)?.idName).toBe(card); expect(A.body!.gifts!.has).toContain('mindswap'); expect(V.body!.gifts).toBeUndefined(); expect(a.last('welcome').name).toBe('Vic Dunn'); expect(v.last('welcome').name).toBe('Ada Quill');
    for (const e of [A, V]) for (const i of [...e.body!.hands, ...Object.values(e.body!.slots)]) if (i) expect(w.get(i)!.holder).toBe(e.id);
  });
  it('a cluwne cannot undress or speak, until they die', () => {
    const { r, w, a, v, A, V } = pair(1); endow(w, A, 'wizard', ['cluwne']); for (const [s, p] of [['outer', 'ClothingOuterWizardBlue'], ['head', 'ClothingHeadHatWizardBlue']]) w.put(w.create(p, 0, 0), A, s); expect(use(w, A, 'cluwne', V.x, V.y)).toBe(true); const m = w.get(V.body!.slots.mask)!; expect(m.p).toBe('ClothingMaskCluwne'); v.act({ t: 'tap', id: m.id }); run(r, 10); expect(m.holder).toBe(V.id);
    v.act({ t: 'say', ch: 'local', text: 'please help me I am trapped in here with this thing' }); run(r, 3); expect(a.last('chat').x).toMatch(/honk|hehe/i); hurtBody(w, V, { Slash: 300 }); run(r, 30); expect(w.get(V.body!.slots.mask)).toBeUndefined();
  });
  it('summons a gun for everybody alive', () => { const { r, w, A } = pair(), n = [...w.ents.values()].filter((e) => e.def.gun).length; endow(w, A, 'wizard', ['guns', 'magics']); expect(use(w, A, 'guns')).toBe(true); expect(use(w, A, 'magics')).toBe(true); run(r, 3); expect([...w.ents.values()].filter((e) => e.def.gun).length).toBe(n + 4); });
  it('lets the living hear the dead, and only then', () => { const { r, w, a, v, A, V } = pair(); endow(w, A, 'wizard', ['ghosts']); hurtBody(w, V, { Slash: 300 }); run(r, 3); const said = () => a.all('chat').filter((m) => m.ch === 'dead').length; v.act({ t: 'say', ch: 'local', text: 'it was them' }); expect(said()).toBe(0); use(w, A, 'ghosts'); v.act({ t: 'say', ch: 'local', text: 'it was them' }); expect(said()).toBe(1); });
});

describe('the rest of the changeling', () => {
  const ling = (has: string[], eat = 0, tc = 50) => { const p = pair(1), g = endow(p.w, p.A, 'ling', has, 100, 0.5); g.forms.push({ name: p.A.body!.name, look: { ...p.A.body!.look } }); p.r.round.roles.set(p.A.id, { id: p.A.id, name: 'Ada Quill', job: 'Passenger', tc, goals: [], words: [], bought: [], stock: {}, tally: { eat }, at: 0, k: 'ling' }); return { ...p, g, role: p.r.round.roles.get(p.A.id)! }; };
  it('stands up as a horror for as long as the DNA lasts', () => {
    const { r, w, a, A, role } = ling(['horror'], 3, 10); expect(use(w, A, 'horror')).toBe(true); run(r, 3); expect(a.me.body!.beast).toBe('horror'); expect(role.tc).toBe(0); hurtBody(w, a.me, { Slash: 100 }); expect(a.me.body!.life.dmg.Slash).toBeCloseTo(15); run(r, 20 * 46); expect(a.me).toBe(A);
  });
  it('not before three have been eaten', () => { const { w, A } = ling(['horror'], 2); expect(use(w, A, 'horror')).toBe(false); });
  it('leaves as a slug and gets up as somebody else', () => {
    const { r, w, a, v, A, V } = ling(['lastresort', 'become', 'stasis', 'devour'], 1); hurtBody(w, V, { Slash: 230 }); use(w, A, 'lastresort'); expect(use(w, A, 'lastresort')).toBe(true); run(r, 3); expect(a.me.body!.beast).toBe('headslug'); a.act({ t: 'power', s: 'burrowin' }); run(r, 110); expect(a.me).toBe(A); expect(A.body!.name).toBe('Vic Dunn'); expect(V.body!.ash).toBe(true); expect(v.me).toBe(V); run(r, 20 * 32); expect(A.body!.life.state).toBe(0); expect(A.body!.life.dmg.Slash ?? 0).toBe(0);
  });
  it('a dead slug is the end of it', () => { const { r, w, a, A } = ling(['lastresort'], 1); use(w, A, 'lastresort'); use(w, A, 'lastresort'); run(r, 3); hurtBody(w, a.me, { Blunt: 60 }); run(r, 5); expect(A.body!.life.state).toBe(IS_DEAD); expect(A.body!.ash).toBe(true); });
  it('grows an arm on a stranger, later', () => { const { r, w, A, V } = ling(['bladesting']); expect(use(w, A, 'bladesting', V.x, V.y)).toBe(true); const has = () => V.body!.hands.some((h) => w.get(h)?.p === 'ArmbladeDull'); run(r, 20 * 20); expect(has()).toBe(false); run(r, 20 * 12); expect(has()).toBe(true); run(r, 20 * 92); expect(has()).toBe(false); });
  it('wraps the dead, comes back for the DNA, and cutting it open lets them out', () => {
    const { r, w, a, A, V, role } = ling(['tomb'], 0, 0); hurtBody(w, V, { Slash: 230 }); expect(use(w, A, 'tomb', V.x, V.y)).toBe(true); run(r, 110); const c = w.get(V.body!.inside)!; expect(c.p).toBe('ChangelingFleshCocoon'); a.act({ t: 'tap', id: c.id }); expect(role.tc).toBe(2); hold(w, A, 'KitchenKnife'); run(r, 10); for (let i = 0; i < 6 && w.get(c.id); i++) { a.act({ t: 'hit', id: c.id, x: c.x, y: c.y }); run(r, 30); } expect(w.get(c.id)).toBeUndefined(); run(r, 3); expect(V.body!.inside).toBe(0);
  });
});

describe('glasses', () => {
  it('show health to some, records and shields to others, and nothing to the rest', () => {
    const { w, r, A, V } = pair(); hurtBody(w, V, { Slash: 50 }); const all = (e: Ent) => e === V; expect(readout(w, A, all)).toBeUndefined(); const put = (p: string) => { const o = w.get(A.body!.slots.eyes); if (o) w.remove(o); w.put(w.create(p, 0, 0), A, 'eyes'); };
    put('ClothingEyesHudMedical'); expect(readout(w, A, all)![0].slice(0, 2)).toEqual([V.id, 5]); put('ClothingEyesHudSecurity'); expect(readout(w, A, all)).toBeUndefined(); r.round.card('Vic Dunn').status = 'wanted'; expect(readout(w, A, all)![0]).toEqual([V.id, -1, 0, 2]); endow(w, V, 'ling', ['fakeshield']).on.fakeshield = true; expect(readout(w, A, all)![0][2]).toBe(1);
  });
});
