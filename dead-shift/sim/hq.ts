// Head Office, being involved. Gifts, cuts, comparisons and errands on a clock, from content/ours/hq.json.
// Each one pushes on something that exists (accounts, crates, machines, mail) and an errand is counted
// from what people really did, so it can be met by anybody who does the work and by nobody who does not.
import data from '../content/ours/hq.json' with { type: 'json' };
import { TEAMS, teamOf } from './board.ts';
import type { Rush } from './board.ts';
import { spawnBeast } from './beasts.ts';
import { JOB } from './content.ts';
import { scatter } from './systems.ts';
import type { Rng } from './rng.ts';
import type { Round } from './round.ts';
import type { Ent, World } from './world.ts';

interface RushDef { dept?: string; text: string; re?: string; k?: string; n?: number[]; share?: number[]; at?: string[]; item?: string; what?: string; sec: number; help?: string; come?: boolean; bank: number; fine: number }
interface Do { bank?: number; of?: string; envy?: number; points?: number[]; crate?: string; items?: string[]; at?: string[]; restock?: boolean; letters?: number; pet?: string[]; star?: boolean; rivals?: boolean; friends?: boolean }
export interface Notice { id: string; weight: number; from: number; crew: number; title: string; say: string; do?: Do; rush?: RushDef; gather?: string; won?: string; lost?: string }
export const NOTICES = data.list as unknown as Notice[];
export interface Desk { next: number; had: string[]; rush: (Rush & { def: Notice }) | null }
export const newDesk = (r: Rng, scale: number): Desk => ({ next: r.range(data.first[0], data.first[1]) * scale, had: [], rush: null });

const roomsOf = (w: World, l: string[]) => l.filter((a) => w.map.areas.some((q) => q.id === a));
/** Somewhere to put something down in a room: open floor, and not in a doorway. */
export function spot(w: World, area: string, g: Rng, clear = false): [number, number] | null {
  const n = w.map.areas.findIndex((a) => a.id === area) + 1, l: number[] = []; if (!n) return null; for (let k = 0; k < w.map.area.length; k++) { if (w.map.area[k] !== n || !w.floor[k] || w.wall[k]) continue; const x = k % w.w, y = Math.floor(k / w.w); if (w.blocked(x, y) || w.doorAt(x, y) || (clear && [1, -1, w.w, -w.w].some((o) => w.doorAt((k + o) % w.w, Math.floor((k + o) / w.w))))) continue; l.push(k); }
  if (!l.length) return clear ? spot(w, area, g) : null; const k = g.pick(l); return [(k % w.w) + 0.5, Math.floor(k / w.w) + 0.5];
}
const nameAt = (w: World, id: string) => w.map.areas.find((a) => a.id === id)?.name ?? 'the station';
const quiet = (r: Round) => r.ship === 'idle';

/** Sends one out now. False when there is nothing it could apply to. */
export function notice(w: World, r: Round, id: string): boolean {
  const q = NOTICES.find((e) => e.id === id), g = r.rng, b = w.board; if (!q) return false; const slot: Record<string, string> = {}; let area = '', rush: Desk['rush'] = null; const crew = w.crew().filter((e) => e.body!.life.state !== 2 && !e.body!.chassis);
  const at = (l: string[]) => { const f = roomsOf(w, l); if (!f.length) return false; area = l === q.do?.at || q.rush ? g.pick(f) : f[0]; slot.where = nameAt(w, area); return true; }, d = q.do, paid = Object.keys(w.cargo.bank);
  if (q.rush) {
    if (r.desk.rush) return false; const u = q.rush, sec = Math.round(u.sec * Math.max(0.7, r.scale)); if (u.at && !at(u.at)) return false; const n = u.share ? Math.max(2, Math.round(crew.length * g.range(u.share[0], u.share[1]))) : u.n![0] + g.int(u.n![1] - u.n![0] + 1);
    slot.n = String(n); slot.mins = String(Math.round(sec / 6) / 10); if (u.dept && !crew.some((e) => teamOf(e.body!.job) === u.dept)) return false;
    rush = { id, text: fill(u.text, slot), n, have: 0, until: w.seconds + sec, dept: u.dept ?? '', k: u.k ?? '', re: u.re ? new RegExp(u.re) : undefined, item: u.item ? new RegExp(u.item) : undefined, what: u.what ?? '', area, help: u.help ?? '', come: !!u.come, def: q };
    if (rush.k && FEW.test(rush.k) === false && weighRush(w, rush) >= n) return false; // already so
  }
  if (d) {
    if (d.at && !at(d.at)) return false; const place = area ? spot(w, area, g, true) : null; if (area && !place) return false; const [dept, other] = g.shuffle(TEAMS.filter((t) => t !== 'Command' && crew.some((e) => teamOf(e.body!.job) === t))); slot.dept = dept ?? ''; slot.other = other ?? '';
    if (d.bank) { slot.bank = String(Math.abs(d.bank)); if (d.of === 'one') { if (!dept) return false; w.cargo.bank[dept] = Math.max(0, (w.cargo.bank[dept] ?? 0) + d.bank); if (d.envy) for (const t of TEAMS) if (t !== dept) b.shift(t, dept, -d.envy, `Head Office gave ${dept} money and nobody else any`); } else for (const k of paid) w.cargo.bank[k] += d.bank; }
    if (d.points) { const n = Math.round(g.range(d.points[0], d.points[1]) / 100) * 100; slot.points = String(n); w.sci.pts += n; }
    if (d.crate) { w.create(d.crate, ...place!); w.sound('mag_in', ...place!, 0.8, 14); } if (d.items) for (const i of d.items) w.create(i, ...scatter(w, ...place!, 0.35));
    if (d.pet) spawnBeast(w, g.pick(d.pet), ...place!, { home: [area] });
    if (d.restock) { let n = 0; for (const e of w.ents.values()) if (e.stock && e.def.vending && !e.broken) { for (const [k, v] of Object.entries(e.def.vending.stock)) if ((e.stock[k] ?? 0) < v) { e.stock[k] = v; n++; } w.touch(e); } if (!n) return false; }
    if (d.letters && !letters(w, g.shuffle(crew).slice(0, d.letters + Math.floor(crew.length / 6)))) return false;
    if (d.star) { const l = crew.map((e) => ({ e, n: b.score.get(e.body!.name) ?? 0 })).filter((x) => x.n > 0 && teamOf(x.e.body!.job)); if (!l.length) return false; const s = g.weighted(l, (x) => x.n).e; slot.who = s.body!.name; slot.dept = teamOf(s.body!.job); if (!letters(w, [s], 'PackageDelivery')) return false; }
    if (d.rivals || d.friends) { if (!other) return false; b.shift(dept, other, d.rivals ? -14 : 12, d.rivals ? 'Head Office keeps comparing them' : 'Head Office thanked them both'); }
  }
  r.desk.had.push(id); if (rush) { r.desk.rush = rush; b.rush = rush; b.ver++; } w.announce(q.title, fill(q.say, slot), rush ? 'warn' : 'info', `hq:${rush ? 'rush' : 'gift'}:${q.gather ?? (rush?.come ? 'come' : '')}`, area);
  return true;
}
const FEW = /^(spills|lit)$/;
const fill = (s: string, l: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => l[k] ?? '');
function letters(w: World, to: Ent[], kind = ''): number {
  const box = [...w.machines].map((id) => w.get(id)!).find((e) => e && /MailTeleporter/.test(e.p) && e.powered !== false); if (!box) return 0;
  for (const e of to) { const l = w.create(kind || (w.rng.chance(0.25) ? 'PackageDelivery' : 'LetterDelivery'), ...scatter(w, box.x, box.y + 0.8, 0.35)); l.label = `for ${e.body!.name}, ${JOB[e.body!.job]?.name ?? e.body!.job}`; l.post = e.body!.name; } w.sound('mag_in', box.x, box.y, 0.7, 9); return to.length;
}
/** Where an errand stands, when it is not counted deed by deed. */
export function weighRush(w: World, q: Rush): number {
  const inside = (x: number, y: number) => { const a = w.map.area[w.at(Math.floor(x), Math.floor(y))]; return !!a && w.map.areas[a - 1].id === q.area; };
  switch (q.k) {
    case 'spills': { let n = 0; for (const id of w.puddles) { const p = w.get(id), a = p && w.map.area[w.at(Math.floor(p.x), Math.floor(p.y))]; if (a && !w.map.areas[a - 1].maint) n++; } return n; }
    case 'lit': { const dark = new Set<number>(); for (const id of w.machines) { const e = w.get(id); if (e?.def.power && e.powered === false && !/^(APC|SMES|Sub)/.test(e.p)) { const a = w.map.area[w.at(Math.floor(e.x), Math.floor(e.y))]; if (a && !w.map.areas[a - 1].maint) dark.add(a); } } return dark.size; }
    case 'muster': return w.crew().filter((e) => e.body!.life.state === 0 && inside(e.x, e.y)).length;
    case 'drop': return dropped(w, q, inside).reduce((n, e) => n + (e.count ?? 1), 0);
    default: return q.have;
  }
}
const dropped = (w: World, q: Rush, inside: (x: number, y: number) => boolean) => [...w.ents.values()].filter((e) => !e.holder && q.item!.test(e.p) && inside(e.x, e.y));
export const passed = (q: Rush) => (FEW.test(q.k) ? q.have <= q.n : q.have >= q.n);

export function deskTick(w: World, r: Round) {
  const d = r.desk, now = w.seconds, q = d.rush, b = w.board;
  if (q) {
    const have = weighRush(w, q); if (have !== q.have) { q.have = have; b.ver++; } const early = !FEW.test(q.k) && passed(q);
    if (early || now >= q.until || !quiet(r)) {
      d.rush = b.rush = null; b.ver++; if (!quiet(r) && !early) return; const ok = passed(q), u = q.def.rush!, accts = u.dept && u.dept in w.cargo.bank ? [u.dept] : Object.keys(w.cargo.bank), each = Math.round((ok ? u.bank : -u.fine) / accts.length / 10) * 10; for (const k of accts) w.cargo.bank[k] = Math.max(0, w.cargo.bank[k] + each);
      if (ok && q.k === 'drop') { let left = q.n; for (const e of dropped(w, q, (x, y) => w.areaAt(x, y)?.id === q.area)) { if (left <= 0) break; const n = Math.min(left, e.count ?? 1); left -= n; if ((e.count ?? 1) > n) { e.count = (e.count ?? 1) - n; w.touch(e); } else w.remove(e); } }
      w.announce(q.def.title, `${ok ? q.def.won : q.def.lost}${each ? ` ${Math.abs(each)} ${ok ? 'added to' : 'taken from'} ${u.dept && accts.length === 1 ? `the ${u.dept} account` : 'every account'}.` : ''}`, ok ? 'info' : 'warn', ok ? 'hq:won' : 'hq:lost'); r.moment(`Head Office ${ok ? 'got what it asked for' : 'was let down'}: ${q.text.charAt(0).toLowerCase()}${q.text.slice(1)}.`);
    }
  }
  if (now < d.next || !quiet(r)) return; d.next = now + r.rng.range(data.every[0], data.every[1]) * Math.max(0.6, r.scale); const crew = w.crew().filter((e) => e.body!.life.state !== 2).length; if (w.alert === 'red' || w.alert === 'delta') return; // even they can tell when it is a bad time
  const l = NOTICES.filter((e) => crew >= e.crew && now >= e.from * 60 * r.scale && !d.had.includes(e.id) && !(e.rush && d.rush)); for (let i = 0; i < 4 && l.length; i++) { const e = r.rng.weighted(l, (x) => x.weight); if (notice(w, r, e.id)) return; l.splice(l.indexOf(e), 1); }
}
