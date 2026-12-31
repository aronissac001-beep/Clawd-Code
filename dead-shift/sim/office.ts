// The desk jobs' tools: the ID computer, the alert level, the news desk, the Bible and the instruments.
// Numbers for the Bible and the news desk are SS14's (BibleComponent, NewsWriterComponent, SharedNewsSystem).
import { musicOf } from './consoles.ts';
import data from '../content/ours/office.json' with { type: 'json' };
import { ACCESS, JOB, JOBS } from './content.ts';
import { CHASSIS } from './silicon.ts';
import { clean } from './actions.ts';
import { heal, hurtBody } from './life.ts';
import { TICK_RATE } from './move.ts';
import type { Ent, World } from './world.ts';

export type Level = keyof typeof data.levels;
export const LEVELS = data.levels;
export interface Story { title: string; text: string; by: string; at: number }

/** The card somebody is holding out over the machine: in a hand, or inside a PDA in a hand. */
function cardIn(w: World, me: Ent): Ent | undefined {
  const l = [me.body!.hands[me.body!.active], ...me.body!.hands]; for (const id of l) { const t = w.get(id); if (!t) continue; if (t.def.idCard) return t; const c = t.def.pda && t.items?.map((i) => w.get(i)!).find((i) => i.def.idCard); if (c) return c; } return undefined;
}
/** What the operator's own worn card opens. Nobody can give away more than they have. */
const mine = (w: World, me: Ent) => new Set(me.body!.chassis && !CHASSIS[me.body!.chassis]?.foe ? ACCESS.map((a) => a[0]) : w.wornId(me)?.access ?? []);
const HIRES = JOBS.filter((j) => !/^(StationAi|Borg)$/.test(j.id));

export function officePanel(w: World, e: Ent, me: Ent): Record<string, any> | null {
  if (/^ComputerId$/.test(e.p)) {
    const ok = !me.body!.cuffs && w.opens(me, e), c = cardIn(w, me), have = mine(w, me);
    return { kind: 'idcard', ok, power: e.powered !== false, card: c ? { n: c.idName ?? '', j: c.idJob ?? '', a: c.access ?? [] } : null, jobs: ok ? HIRES.map((j) => [j.id, j.name, j.department]) : [], access: ok ? ACCESS.map(([id, name]) => [id, name, have.has(id) ? 1 : 0]) : [] };
  }
  if (/^ComputerMassMedia/.test(e.p)) return { kind: 'news', ok: !me.body!.cuffs && w.opens(me, e), power: e.powered !== false, wait: Math.max(0, Math.ceil(((e.busyUntil ?? 0) - w.tick) / TICK_RATE)), l: w.news };
  return null;
}
export function officeRun(w: World, a: Ent, t: Ent, what: string, s: string): boolean | null {
  const no = (text: string) => { w.sound('deny', t.x, t.y, 0.5); w.tell(a.id, text, 'warn'); return false; }, by = w.nameOf(a);
  if (/^ComputerId$/.test(t.p)) {
    if (t.powered === false) return false; if (!w.opens(a, t)) return no('Access denied.'); const c = cardIn(w, a), have = mine(w, a); if (!c) return no('Hold the card you want to change.');
    if (what === 'access') { if (!have.has(s)) return no('You cannot give what your own card does not have.'); const l = new Set(c.access ?? []); if (!l.delete(s)) l.add(s); c.access = [...l].sort(); }
    else if (what === 'job') {
      const j = HIRES.find((q) => q.id === s); if (!j) return false; const give = [...j.access, ...(w.short ? j.extra ?? [] : [])]; if (!give.some((q) => have.has(q))) return no('You cannot give what your own card does not have.');
      // Whatever the operator's card does not have is left as it was, on or off.
      c.access = [...new Set([...give.filter((q) => have.has(q)), ...(c.access ?? []).filter((q) => !have.has(q))])].sort(); c.idJob = j.id;
      const who = w.crew().find((b) => b.body!.name === c.idName && !b.body!.chassis); if (who) { who.body!.job = j.id; w.crewVer++; w.tell(who.id, `The crew list now has you down as ${j.name}.`); }
    } else return null;
    w.touch(c); w.touch(t); a.body!.invVer++; w.sound('click', t.x, t.y, 0.5, 6); w.log(a.id, `set ${c.idName ?? 'a card'}: ${what} ${s} (ID computer)`); return true;
  }
  if (/^ComputerMassMedia/.test(t.p) && what === 'publish') {
    if (t.powered === false) return false; if (!w.opens(a, t)) return no('Access denied.'); if ((t.busyUntil ?? 0) > w.tick) return no('The press is still warm. Wait a few seconds.');
    const i = s.indexOf('\n'), title = clean(i < 0 ? s : s.slice(0, i), data.news.title), text = clean(i < 0 ? '' : s.slice(i + 1), data.news.body); if (!title || !text) return no('A story needs a headline and something under it.');
    t.busyUntil = w.ticks(data.news.wait); w.news.unshift({ title, text, by, at: Math.floor(w.seconds) }); if (w.news.length > data.news.keep) w.news.pop(); w.newsVer++;
    w.happenings.push({ k: 'news', who: a.id, name: by, title, text }); w.touch(t); w.sound('page', t.x, t.y, 0.8, 8); w.log(a.id, `published "${title}"`); return true;
  }
  if (/^ComputerComms/.test(t.p) && what === 'maint') {
    if ((t.busyUntil ?? 0) > w.tick) return no('One announcement at a time.'); t.busyUntil = w.ticks(15); w.maintOpen = !w.maintOpen; const v = w.maintOpen ? data.maint.open : data.maint.shut;
    w.announce(v.title, v.text, w.maintOpen ? 'warn' : 'info', `maint:${w.maintOpen ? 'open' : 'shut'}`); w.touch(t); w.log(a.id, `${w.maintOpen ? 'gave everybody' : 'took back'} maintenance access`); return true;
  }
  if (/^ComputerComms/.test(t.p) && what === 'alert') {
    if (!(s in LEVELS) || s === 'delta' || s === w.alert) return false; if (w.alert === 'delta') return no('Not while the bomb is counting.'); if ((t.busyUntil ?? 0) > w.tick) return no('One announcement at a time.'); t.busyUntil = w.ticks(30);
    const v = LEVELS[s as Level]; w.alert = s as Level; w.announce(`Alert level ${v.name}`, v.text, v.tone as any, `alert:${s}`); w.touch(t); w.log(a.id, `set the alert to ${s}`); return true;
  }
  return null;
}
/** Bible in hand, person in front. Only somebody ordained gets away with it. */
export function bless(w: World, a: Ent, t: Ent, it: Ent): boolean {
  const b = data.bible, wait = (it.busyUntil ?? 0) - w.tick; if (wait > 0) { w.tell(a.id, 'Give it a moment.'); return false; } if (t === a || t.body!.life.state === 2) return false; it.busyUntil = w.ticks(b.wait);
  const say = (text: string) => w.happenings.push({ k: 'emote', who: a.id, name: w.nameOf(a), text, x: a.x, y: a.y }), who = w.nameOf(t);
  if (a.body!.job !== 'Chaplain') { hurtBody(w, a, b.other); w.sound('sear', a.x, a.y, 0.7, 8); say(`holds the Bible out to ${who}, and it burns their hands.`); return true; }
  if (!t.body!.slots.head && w.rng.next() < b.miss) { hurtBody(w, t, b.bad); w.sound('punch', t.x, t.y, 0.8, 8); say(`hits ${who} on the bare head with a Bible.`); return true; }
  heal(w, t, b.good); w.sound('page', t.x, t.y, 0.7, 7); say(`reads over ${who}, and they look better for it.`); return true;
}
const tuneOf = (p: string) => (data.tunes.kinds as [string, string][]).find(([re]) => new RegExp(re).test(p))![1];
export const plays = (t: Ent | undefined) => !!t && /Instrument$/.test(t.p);
/** Picks it up and plays until told to stop, or until it leaves their hands. */
export function strike(w: World, a: Ent, t: Ent) { t.on = !t.on; if (t.on) { w.playing.add(t.id); t.busyUntil = 0; } else w.playing.delete(t.id); w.tell(a.id, t.on ? `You play the ${t.def.name}.` : 'You stop playing.'); a.body!.invVer++; return true; }
export function musicTick(w: World) {
  for (const id of w.playing) {
    const t = w.get(id); if (t?.p === 'Jukebox') { if (t.on && (t.busyUntil ?? 0) <= w.tick) { const [s, n] = musicOf(t); t.busyUntil = w.ticks(n); w.sound(s, t.x, t.y, 0.6, data.tunes.range + 2); } continue; } const o = t && w.owner(t); if (!t || !t.on || !o?.body || !o.body.hands.includes(id) || o.body.life.state) { if (t) { t.on = false; w.touch(t); if (o?.body) o.body.invVer++; } w.playing.delete(id); continue; }
    if ((t.busyUntil ?? 0) > w.tick) continue; t.busyUntil = w.ticks(data.tunes.every); w.sound(tuneOf(t.p), o.x, o.y, 0.55, data.tunes.range);
  }
}
/** Is there music near enough to enjoy? */
export const music = (w: World, x: number, y: number) => { for (const id of w.playing) { const o = w.owner(w.get(id)!); if (o && Math.hypot(o.x - x, o.y - y) < data.tunes.range * 0.8) return true; } return false; };
