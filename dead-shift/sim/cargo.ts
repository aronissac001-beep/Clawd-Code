// Cargo: the station's money, what it orders, what it sells, and the shuttle that carries both.
// Prices, bounties and mail come from content/generated/cargo.json, which is SS14's data.
import { coreWorth } from './anomaly.ts';
import data from '../content/generated/cargo.json' with { type: 'json' };
import rules from '../content/ours/cargo.json' with { type: 'json' };
import { JOB, PROTOS, UNUSED } from './content.ts';
import { haul } from './round.ts';
import { closeDoor, scatter } from './systems.ts';
import { DOOR } from './world.ts';
import type { Ent, World } from './world.ts';
import { TICK_RATE } from './move.ts';

export interface Ware { id: string; p: string; cost: number; cat: string; name: string; desc: string }
interface Want { name: string; n: number; tags: string[]; comps: string[] }
export interface Bounty { id: string; pay: number; why: string; want: Want[] }
export const WARES = new Map((data.wares as Ware[]).filter((q) => { if (UNUSED.test(q.p)) return false; const f = PROTOS[q.p]?.fill as { children?: unknown[] } | undefined; return !f?.children || f.children.length > 0; }).map((q) => [q.id, q])), BOUNTIES = new Map((data.bounties as Bounty[]).map((q) => [q.id, q]));
export type Account = keyof typeof rules.start;
export interface Order { no: number; ware: string; n: number; by: string; acct: Account; ok: boolean }
export interface Cargo { bank: Record<string, number>; /** Somebody has emptied it. */ robbed?: boolean; orders: Order[]; ship: 'away' | 'coming' | 'docked' | 'going' | 'depot'; due: number; jobs: { no: number; id: string }[]; next: number; pay: number; mail: number; sold: string; got: number }
export const newCargo = (w: World): Cargo => { const c: Cargo = { bank: { ...rules.start }, orders: [], ship: 'away', due: 0, jobs: [], next: 100 + w.rng.int(400), pay: rules.every, mail: w.rng.range(60, rules.mailMin), sold: '', got: 0 }; while (c.jobs.length < rules.bounties) addJob(w, c); return c; };
function addJob(w: World, c: Cargo) { const left = [...BOUNTIES.keys()].filter((id) => !c.jobs.some((j) => j.id === id)); if (left.length) c.jobs.push({ no: c.next++, id: w.rng.pick(left) }); }
const no = (w: World, a: Ent, t: string) => { w.sound('deny', a.x, a.y, 0.4); w.tell(a.id, t, 'warn'); return false; };
const boss = (w: World, a: Ent) => w.allowed(a, [['Cargo'], ['Quartermaster']]);
/** Money comes in: half to cargo, the rest shared between the departments. */
export function earn(c: Cargo, n: number) { const rest = Object.keys(c.bank).filter((k) => k !== 'Cargo'); c.bank.Cargo += Math.round(n * rules.cut); for (const k of rest) c.bank[k] += Math.round((n * (1 - rules.cut)) / rest.length); }
export const accountOf = (job: string): Account => { const d = JOB[job]?.department ?? ''; return d in rules.start ? (d as Account) : /Command/.test(d) ? 'Cargo' : 'Service'; };

// ---- what things are worth --------------------------------------------------------------
export function worth(w: World, e: Ent): number { let n = (coreWorth(w, e) || (e.def.price ?? 0)) + (e.def.unit ?? 0) * (e.count ?? 1); if (e.soln && e.def.tags?.includes('ChemDispensable')) n = 0; for (const id of e.items ?? []) { const i = w.get(id); if (i) n += worth(w, i); } return n; }
const inside = (w: World, e: Ent): Ent[] => (e.items ?? []).flatMap((id) => { const i = w.get(id); return i ? [i, ...inside(w, i)] : []; });
/** Does this crate hold everything a bounty asks for? */
export function meets(w: World, crate: Ent, b: Bounty): boolean {
  const left = inside(w, crate); return b.want.every((q) => { let n = 0; for (let i = left.length - 1; i >= 0 && n < q.n; i--) { const d = left[i].def; if (q.tags.some((t) => d.tags?.includes(t)) || q.comps.some((t) => d.comps?.includes(t))) { n += left[i].count ?? 1; left.splice(i, 1); } } return n >= q.n; });
}

// ---- the shuttle -------------------------------------------------------------------------
/** Tiles of the supply deck, or the pad by the console on a station with no berth. */
function deck(w: World): number[] {
  const m = w.map.supply; if (m) return m.cells.map((k) => k + (w.supplyIn ? m.off : 0)).filter((k) => w.map.area[k] === m.area && !w.wallAt(k % w.w, Math.floor(k / w.w)));
  const desk = [...w.ents.values()].find((e) => e.p === 'ComputerShuttleCargo'); if (!desk) return []; const out: number[] = []; for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) { const tx = Math.floor(desk.x) + x, ty = Math.floor(desk.y) + y; if (w.inside(tx, ty) && w.floorAt(tx, ty) && w.map.area[w.at(tx, ty)] === w.map.area[w.at(Math.floor(desk.x), Math.floor(desk.y))] && !w.blocked(tx, ty)) out.push(w.at(tx, ty)); } return out;
}
const doors = (w: World) => { const m = w.map.supply; return m ? [m.gate, m.ship + m.off].map((k) => w.doorAt(k % w.w, Math.floor(k / w.w))) : []; };
function arrive(w: World, c: Cargo) {
  c.ship = 'docked'; c.due = 0; const m = w.map.supply;
  if (m) { haul(w, true, m); for (const d of doors(w)) if (d) { d.bolt = 'open'; d.welded = false; d.door!.state = DOOR.open; d.door!.until = 0; w.refreshSolid(d); w.touch(d); } const k = m.ship + m.off; w.sound('ftl_end', k % w.w, Math.floor(k / w.w), 0.8, 18); }
  else unload(w, c);
}
/** Everything approved goes aboard, a crate to a tile, as far as there is room. */
function unload(w: World, c: Cargo) {
  const free = deck(w).filter((k) => ![...w.on(k % w.w, Math.floor(k / w.w))].some((id) => { const e = w.get(id); return e?.locker || e?.def.door; }));
  // Leave a way in: fill from the far end.
  const door = w.map.supply ? w.map.supply.ship : 0; free.sort((a, b) => Math.hypot(b % w.w - door % w.w, Math.floor(b / w.w) - Math.floor(door / w.w)) - Math.hypot(a % w.w - door % w.w, Math.floor(a / w.w) - Math.floor(door / w.w)));
  const room = Math.max(1, free.length - 5); let used = 0; for (const o of [...c.orders]) { if (!o.ok) continue; while (o.n > 0 && used < room) { const k = free[used++], q = WARES.get(o.ware)!, e = w.create(q.p, (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5); e.note = undefined; e.label = `for ${o.by}, ${o.acct}`; o.n--; } if (o.n <= 0) c.orders.splice(c.orders.indexOf(o), 1); }
}
function sell(w: World, c: Cargo) {
  let got = 0, n = 0, paid = 0; for (const k of deck(w)) for (const id of [...w.on(k % w.w, Math.floor(k / w.w))]) {
    const e = w.get(id); if (!e || e.body || e.def.door || (!e.locker && !e.def.item) || (!w.map.supply && !e.locker)) continue;
    const job = e.bounty ? c.jobs.find((j) => j.no === e.bounty) : undefined, b = job && BOUNTIES.get(job.id); if (b && meets(w, e, b)) { got += b.pay; paid++; c.jobs.splice(c.jobs.indexOf(job!), 1); addJob(w, c); w.log(0, `bounty ${job!.no} paid ${b.pay}`); } else got += worth(w, e); n++; drop(w, e);
  }
  c.got += got; earn(c, got); c.sold = n ? `${n} thing${n > 1 ? 's' : ''} sold for ${Math.round(got)}${paid ? `, ${paid} bount${paid > 1 ? 'ies' : 'y'} paid` : ''}` : 'nothing was sold';
}
const drop = (w: World, e: Ent) => { for (const i of [...(e.items ?? [])]) { const q = w.get(i); if (q) drop(w, q); } w.remove(e); };
/** Sends the shuttle on its way, or calls it in. */
export function fly(w: World, a: Ent): boolean {
  const c = w.cargo, m = w.map.supply; if (!boss(w, a)) return no(w, a, 'Only cargo can send the shuttle.');
  if (c.ship === 'away') { c.ship = 'coming'; c.due = w.seconds + rules.trip; w.log(a.id, 'called the supply shuttle'); return true; }
  if (c.ship !== 'docked') return no(w, a, 'It is already on its way.');
  const on = deck(w).flatMap((k) => [...w.on(k % w.w, Math.floor(k / w.w))].map((id) => w.get(id)!)); if (m && on.some((e) => e.body || e.items?.some((i) => w.get(i)?.body) || [...w.bodies].some((b) => w.get(b)!.body!.inside === e.id))) return no(w, a, 'Somebody is aboard. Head Office does not buy people.');
  c.ship = 'going'; c.due = w.seconds + 5; w.log(a.id, 'sent the supply shuttle'); return true;
}
function leave(w: World, c: Cargo) {
  const m = w.map.supply; if (m) {
    const [gate, hatch] = doors(w); const back = (d: Ent | undefined, k: number) => { if (!d) return; for (const e of w.doorway(d)) { if ((e.body || e.locker || e.def.item)) w.moveTo(e, (k % w.w) + 0.5, Math.floor(k / w.w) + 0.5); } d.bolt = undefined; if (d.door!.state !== DOOR.closed) { closeDoor(w, d); d.door!.state = DOOR.closed; d.door!.until = 0; } w.refreshSolid(d); w.touch(d); };
    back(gate, m.in); back(hatch, m.in); if (gate) gate.bolt = 'shut'; for (const k of deck(w)) for (const id of [...w.on(k % w.w, Math.floor(k / w.w))]) if (w.get(id)?.body) w.moveTo(w.get(id)!, (m.in % w.w) + 0.5, Math.floor(m.in / w.w) + 0.5);
    const k = m.ship + m.off; w.sound('ftl_start', k % w.w, Math.floor(k / w.w), 0.8, 18); haul(w, false, m);
  }
  c.ship = 'depot'; c.due = w.seconds + rules.trip + rules.depot;
}
export function cargoTick(w: World) {
  if (w.tick % TICK_RATE !== 9) return; const c = w.cargo, now = w.seconds;
  if (now >= c.pay) { c.pay += rules.every; earn(c, rules.perSecond * rules.every); }
  if (c.due && now >= c.due) { if (c.ship === 'coming') { if (w.map.supply) unload(w, c); arrive(w, c); } else if (c.ship === 'going') { leave(w, c); } else if (c.ship === 'depot') { sell(w, c); c.ship = 'coming'; c.due = now + rules.trip; } }
  if (now >= c.mail) { c.mail = now + w.rng.range(rules.mailMin, rules.mailMax); post(w); }
}

// ---- mail ----------------------------------------------------------------------------------
/** Letters turn up at the mail teleporter, each for somebody aboard. */
function post(w: World) {
  const box = [...w.machines].map((id) => w.get(id)!).find((e) => e && /MailTeleporter/.test(e.p) && e.powered !== false); if (!box) return; const people = w.crew().filter((e) => e.body!.life.state !== 2 && e.body!.name); if (!people.length) return;
  for (let i = Math.max(1, Math.floor(people.length / rules.peoplePerLetter)); i > 0; i--) { const to = w.rng.pick(people), big = w.rng.chance(0.25), e = w.create(big ? 'PackageDelivery' : 'LetterDelivery', ...scatter(w, box.x, box.y + 0.8, 0.35)); e.label = `for ${to.body!.name}, ${JOB[to.body!.job]?.name ?? to.body!.job}`; e.post = to.body!.name; }
  w.sound('mag_in', box.x, box.y, 0.7, 9);
}
/** Only the person it is for can open it; cargo is paid when they do. */
export function openMail(w: World, a: Ent, e: Ent): boolean {
  if (e.post !== a.body!.name) return no(w, a, `It is sealed, and addressed to ${e.post}.`); w.remove(e); a.body!.invVer++; a.body!.lookVer++; const got = w.roll(e.def.gift!).filter((q) => PROTOS[q]?.item).slice(0, 4).map((q) => w.create(q, a.x, a.y));
  for (const g of got) { const h = !a.body!.hands[a.body!.active] ? a.body!.active : !a.body!.hands[1 - a.body!.active] ? 1 - a.body!.active : -1; if (h >= 0) w.put(g, a, h ? 'hand1' : 'hand0'); else w.toFloor(g, ...scatter(w, a.x, a.y)); }
  w.tell(a.id, got.length ? `Inside: ${got.map((g) => g.def.name).join(', ')}.` : 'There is nothing in it but good wishes.');
  earn(w.cargo, rules.letter); w.sound('rustle', a.x, a.y, 0.6, 6); w.log(a.id, 'opened their mail'); w.round?.count('mail', a.id); return true;
}

// ---- consoles -------------------------------------------------------------------------------
export const DESKS = /^Computer(CargoOrders|CargoBounty|ShuttleCargo)/;
export function cargoPanel(w: World, e: Ent, a?: Ent): object | null {
  if (!DESKS.test(e.p)) return null; const c = w.cargo, ship = { ship: c.ship, due: c.due ? Math.max(0, Math.round(c.due - w.seconds)) : 0 };
  if (/Orders/.test(e.p)) return { kind: 'orders', can: a ? boss(w, a) : false, bank: c.bank, orders: c.orders.map((o) => ({ ...o, name: WARES.get(o.ware)!.name, cost: WARES.get(o.ware)!.cost * o.n })), mine: a ? accountOf(a.body!.job) : 'Cargo', ...ship };
  if (/Bounty/.test(e.p)) return { kind: 'bounties', jobs: c.jobs.map((j) => { const b = BOUNTIES.get(j.id)!; return { no: j.no, pay: b.pay, why: b.why, want: b.want.map((q) => [q.name, q.n, q.tags, q.comps]) }; }) };
  return { kind: 'supply', can: a ? boss(w, a) : false, bay: !!w.map.supply, aboard: w.supplyIn || !w.map.supply ? deck(w).reduce((n, k) => n + [...w.on(k % w.w, Math.floor(k / w.w))].filter((id) => { const q = w.get(id); return q && (q.locker || q.def.item); }).length, 0) : 0, waiting: c.orders.filter((o) => o.ok).reduce((n, o) => n + o.n, 0), sold: c.sold, cash: c.bank.Cargo, ...ship };
}
export function cargoRun(w: World, a: Ent, t: Ent, what: string, v: number, s: string): boolean | null {
  if (!DESKS.test(t.p)) return null; const c = w.cargo, [verb, id] = what.split(':');
  if (/Shuttle/.test(t.p)) return verb === 'fly' && fly(w, a);
  if (/Bounty/.test(t.p)) { const j = c.jobs.find((q) => q.no === v); if (verb !== 'print' || !j) return false; const b = BOUNTIES.get(j.id)!, e = w.create('PaperCargoBountyManifest', ...scatter(w, a.x, a.y, 0.3)); e.label = `bounty ${j.no}`; e.bounty = j.no; e.text = `Bounty ${j.no}: ${b.want.map((q) => `${q.n} × ${q.name}`).join(', ')}. Pays ${b.pay}. Stick this on a crate holding all of it and send the crate on the supply shuttle.`; const h = a.body!.hands.findIndex((q) => !q); if (h >= 0) w.put(e, a, h ? 'hand1' : 'hand0'); w.sound('rustle', t.x, t.y, 0.5, 6); return true; }
  if (verb === 'ask') {
    const q = WARES.get(id), n = Math.max(1, Math.min(5, Math.round(v) || 1)), acct = (Object.hasOwn(c.bank, s) ? s : accountOf(a.body!.job)) as Account; if (!q) return false; if (c.orders.length >= 20) return no(w, a, 'The order book is full.');
    const o: Order = { no: c.next++, ware: id, n, by: a.body!.name, acct, ok: false }; c.orders.push(o); w.log(a.id, `asked cargo for ${n} ${q.name}`); w.sound('click', t.x, t.y, 0.4, 5); if (boss(w, a)) return approve(w, a, o); w.tell(a.id, 'Asked for. Cargo has to approve it.'); return true;
  }
  const o = c.orders.find((q) => q.no === v); if (!o) return false; if (!boss(w, a)) return no(w, a, 'Only cargo can do that.');
  if (verb === 'ok') return !o.ok && approve(w, a, o); if (verb === 'deny' && !o.ok) { c.orders.splice(c.orders.indexOf(o), 1); w.log(a.id, `refused an order for ${WARES.get(o.ware)!.name}`); return true; } return false;
}
function approve(w: World, a: Ent, o: Order): boolean { const c = w.cargo, cost = WARES.get(o.ware)!.cost * o.n; if (c.bank[o.acct] < cost) return no(w, a, `The ${o.acct} account has only ${c.bank[o.acct]}.`); c.bank[o.acct] -= cost; o.ok = true; w.log(a.id, `approved ${o.n} ${WARES.get(o.ware)!.name} for ${cost}`); w.tell(a.id, `Approved. ${cost} from the ${o.acct} account.`); return true; }
/** Sticking a bounty label on a crate. */
export function stick(w: World, a: Ent, crate: Ent, paper: Ent): boolean { crate.bounty = paper.bounty; crate.label = paper.label; w.remove(paper); a.body!.invVer++; a.body!.lookVer++; w.touch(crate); w.sound('rustle', crate.x, crate.y, 0.5, 6); return true; }
