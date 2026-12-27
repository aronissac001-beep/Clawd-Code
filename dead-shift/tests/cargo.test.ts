import { describe, expect, it } from 'vitest';
import { World } from '../sim/world.ts';
import { step, closeLocker } from '../sim/systems.ts';
import { cargoPanel, BOUNTIES, WARES } from '../sim/cargo.ts';
import { moored } from '../sim/ship.ts';
import { PROTOS } from '../sim/content.ts';
import { act } from '../sim/actions.ts';
import { MAP } from './helpers.ts';

const run = (w: World, s: number) => { for (let i = 0; i < s * 20; i++) { step(w); w.happenings.length = 0; } };
/** Somebody from cargo, with their card, standing at one of the consoles. */
const stage = (job = 'CargoTechnician', console = 'ComputerCargoOrders') => {
  const w = new World(moored(MAP), 5), m = w.map, bay = m.areas.findIndex((a) => a.id === 'cargo') + 1, desk = [...w.ents.values()].find((e) => e.p === console && m.area[w.at(Math.floor(e.x), Math.floor(e.y))] === bay)!;
  const spot = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([x, y]) => [desk.x + x, desk.y + y]).find(([x, y]) => !w.blocked(Math.floor(x), Math.floor(y)))!;
  const me = w.spawnBody('Ada', job, { body: 'm', skin: '#f6d5bd', hair: '', hairColor: '#1c1815', beard: '', eyes: '#3b2a1c' } as never, spot[0], spot[1]); for (const h of me.body!.hands) if (h) w.remove(w.get(h)!); return { w, me, desk };
};
describe('cargo', () => {
  it('orders, pays from the right account and brings the crate on a shuttle that docks', () => {
    const { w, me, desk } = stage(); const ware = WARES.get('MedicalSupplies')!; w.cargo.bank.Medical = 5000; me.body!.ui = desk.id;
    expect(act(w, me, { t: 'set', id: desk.id, do: 'ask:MedicalSupplies', v: 1, s: 'Medical' } as any)).toBe(true);
    expect(w.cargo.bank.Medical).toBe(5000 - ware.cost); expect(w.cargo.orders[0].ok).toBe(true);
    const fly = [...w.ents.values()].find((e) => e.p === 'ComputerShuttleCargo')!; w.moveTo(me, fly.x, fly.y + 1); me.body!.ui = fly.id; expect(act(w, me, { t: 'set', id: fly.id, do: 'fly' } as any)).toBe(true); expect(w.cargo.ship).toBe('coming');
    run(w, 47); expect(w.cargo.ship).toBe('docked'); expect(w.supplyIn).toBe(true); const crate = [...w.ents.values()].find((e) => e.p === ware.p && e.label === 'for Ada, Medical')!; expect(crate.y).toBeLessThan(w.map.supply!.rows); expect(w.floorAt(Math.floor(crate.x), Math.floor(crate.y))).toBeTruthy(); expect(w.cargo.orders).toHaveLength(0);
    // It leaves with the crate still aboard, and Head Office buys it back.
    const before = w.cargo.got; expect(act(w, me, { t: 'set', id: fly.id, do: 'fly' } as any)).toBe(true); run(w, 70); expect(w.supplyIn).toBe(false); expect(w.get(crate.id)).toBeUndefined(); expect(w.cargo.got).toBeGreaterThan(before);
  });
  it('does not shut anybody out in space when it leaves', () => {
    for (const edge of [0.95, 1.2, 1.45, 0.5]) { const { w, me } = stage(), m = w.map.supply!, gx = m.gate % w.w, gy = Math.floor(m.gate / w.w), ix = m.in % w.w, iy = Math.floor(m.in / w.w); w.cargo.ship = 'coming'; w.cargo.due = 1; run(w, 3); expect(w.cargo.ship).toBe('docked');
      w.moveTo(me, gx + 0.5 + (ix - gx) * (edge - 0.5), gy + 0.5 + (iy - gy) * (edge - 0.5)); w.cargo.ship = 'going'; w.cargo.due = w.seconds; run(w, 2); expect(w.supplyIn).toBe(false); expect(Math.hypot(me.x - ix - 0.5, me.y - iy - 0.5)).toBeLessThan(0.75); }
  });
  it('makes other departments wait for approval', () => {
    const { w, me, desk } = stage('Chef'); me.body!.ui = desk.id; act(w, me, { t: 'set', id: desk.id, do: 'ask:FoodPizza', v: 1 } as any); const first = [...WARES.keys()].find((k) => /Food/.test(k))!; if (!w.cargo.orders.length) act(w, me, { t: 'set', id: desk.id, do: `ask:${first}`, v: 1 } as any);
    expect(w.cargo.orders[0]).toMatchObject({ ok: false, acct: 'Service' }); act(w, me, { t: 'set', id: desk.id, do: 'ok', v: w.cargo.orders[0].no } as any); expect(w.cargo.orders[0].ok).toBe(false); expect((cargoPanel(w, desk, me) as any).can).toBe(false);
  });
  it('pays a bounty when the labelled crate holds what was asked for', () => {
    const { w, me } = stage(); const id = [...BOUNTIES.values()].find((b) => b.want.length === 1 && b.want[0].tags.length)!.id, b = BOUNTIES.get(id)!; w.cargo.jobs[0].id = id; const no = w.cargo.jobs[0].no, d = w.map.supply!;
    const k = d.cells.filter((c) => w.map.area[c] === d.area && !w.blocked(c % w.w, Math.floor(c / w.w)))[4], crate = w.create('CrateGenericSteel', (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5); const p = Object.values(PROTOS).find((q) => q.item && b.want[0].tags.some((t) => q.tags?.includes(t)))!;
    crate.locker!.open = true; for (let i = 0; i < b.want[0].n; i++) w.create(p.id, crate.x, crate.y); closeLocker(w, crate); crate.bounty = no; w.cargo.ship = 'depot'; w.cargo.due = 1; run(w, 3); expect(w.cargo.got).toBeGreaterThanOrEqual(b.pay); expect(w.cargo.jobs.some((j) => j.no === no)).toBe(false); expect(w.cargo.jobs).toHaveLength(6); void me;
  });
  it('delivers mail that only its owner can open', () => {
    const { w, me } = stage(); w.cargo.mail = 0; run(w, 2); const l = [...w.ents.values()].find((e) => e.post)!; expect(l.post).toBe('Ada'); const cash = w.cargo.bank.Cargo; w.put(l, me, 'hand0'); me.body!.active = 0; l.post = 'Somebody else'; act(w, me, { t: 'use' } as any); expect(w.get(l.id)).toBeTruthy(); l.post = 'Ada'; run(w, 1); act(w, me, { t: 'use' } as any); expect(w.get(l.id)).toBeUndefined(); expect(w.cargo.bank.Cargo).toBe(cash + 250);
  });
});
