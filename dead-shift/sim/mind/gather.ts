// Getting people together. Anybody of the right sort may decide this is the day for a card game, a wake or a
// corridor race: they fetch what it needs, ask everybody along over the radio, and run it with their own mouth
// and hands. Guests go because they heard, and follow what they hear. What there is to get up is data:
// content/ours/gather.json. Players may host or join any of it by saying the same things.
import data from '../../content/ours/gather.json' with { type: 'json' };
import { PROTOS } from '../content.ts';
import { backThink, chessThink, diceThink, draughtThink, handFeel } from './games.ts';
import type { Back, Chess, Draughts } from './games.ts';
import { active, beat, busy, dist, eat, fetch, find, free, go, goTo, has, hold, lying, part, pause, pick, place, reach, seeing, sit, stow, stowAll } from './tasks.ts';
import type { Task } from './tasks.ts';
import { hand } from './goals.ts';
import { level } from './duties.ts';
import type { Offer } from './jobs.ts';
import { menace, trail } from './sides.ts';
import type { Mind } from './mind.ts';
import type { Heard } from './types.ts';
import { T } from './types.ts';

export interface Gig { id: string; name: string; at: string[]; words: string; invite: string[]; mood: string; jobs: string; needs: string[][]; steps: string[]; say: Record<string, string[]>; acts: string[]; crowd: string[]; secs: number; w: number }
export const GIGS = data.list as unknown as Gig[], LINES = data.lines as Record<string, string[]>;
const WORDS = GIGS.map((g) => [g.id, new RegExp(g.words, 'i')] as const);
/** Which sort of do somebody is talking about. */
export const gigIn = (text: string) => WORDS.find(([, re]) => re.test(text.toLowerCase().replace(/['’]/g, '')))?.[0] ?? '';
interface Cue { k: 'toast' | 'turn' | 'race' | 'hunt' | 'hide' | 'found' | 'pair' | 'won'; what: string; t: number }
/** What they are at, or running. */
export interface Night { id: string; host: string; area: string; over: boolean; mine: boolean; cue: Cue | null }
const BOARDS = /^(ChessBoard|CheckerBoard|BackgammonBoard|PlayingCards|DiceBag)$/, BOOZE = /Beer|Wine|Whisk|Vodka|Ale|Rum|Gin|Champagne|Tequila|Cognac|Sake|Absinthe|Kahlua|Vermouth/, SIP = /^Drink(?!.*(Empty|Trash|GlassShot))/, DISH = /^Food(?!Meat(?!.*Cooked)|.*(Trash|Plate|Bowl))/, DART = /^Dart/;
const first = (s: string) => s.split(' ')[0], low = (s: string) => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/ +/g, ' ').trim();
const fill = (s: string, l: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => l[k] ?? '');
/** Said as written: everybody there has to follow it. */
function* call(m: Mind, l: string[], slots: Record<string, string> = {}, ch = 'local'): Task { for (let i = 0; i < 12 && m.saying; i++) yield 8; const fresh = l.filter((q) => !m.aired.has(low(q.replace(/\{\w+\}/g, '')).slice(0, 24))), text = fill(m.r.pick(fresh.length ? fresh : l), { ...slots, job: m.body.job.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase() }); if (m.body.job === 'Mime') return true; if (text.startsWith('*')) { m.emote(text.replace(/\*/g, '')); return true; } m.utter(text, ch, 'gig', 0.3); yield 14; return true; }
const about = (m: Mind, r = 6) => m.here.filter((p) => !p.down && !p.dead && !p.zombie && !p.cuffed && p.name !== 'Unknown' && Math.hypot(p.x - m.f.x, p.y - m.f.y) < r);
const act = (m: Mind, k: string) => call(m, LINES[k] ?? ['*nods.*']);

// ---- playing ---------------------------------------------------------------------------------------
/** Sits down to a board and plays it out, going only by what the board shows them. */
export function* play(m: Mind, p: string, secs: number, near?: { x: number; y: number }): Task {
  const see = () => { m.look(); return m.mem.all(new RegExp(`^${p}$`)).filter((t) => !m.missed.has(t.id) && (!near || Math.hypot(t.x - near.x, t.y - near.y) < 9)).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))[0]; }; const t = see(); if (!t || !(yield* go(m, t.x, t.y, 1.25))) return false; yield* free(m); m.body.act({ t: 'tap', id: t.id }); yield 8; let u = m.body.panel(); if (u?.kind !== 'game') { m.missed.set(t.id, m.now); return false; }
  const id = t.id, run = (what: string, v = 0, s = '') => m.body.act({ t: 'set', id, do: what, v, s }), skill = Math.min(1, m.trait('competence') / 100), nerve = m.trait('bravery') / 100, luck = () => m.r.next(); if (u.you < 0 && !run('sit')) { m.body.act({ t: 'close' }); if (dist(m, t.x, t.y) > 1.6) return false; yield* pause(m, 10); return false; }
  const seat = m.mem.all(/^(Chair|Stool|ComfyChair)/).filter((c) => Math.hypot(c.x - t.x, c.y - t.y) < 1.5 && !m.here.some((q) => Math.hypot(q.x - c.x, q.y - c.y) < 0.5))[0]; if (seat && (yield* go(m, seat.x, seat.y, 0.9))) { m.body.act({ t: 'verb', id: seat.id, v: 'sit' }); yield 6; m.body.act({ t: 'tap', id }); yield 6; }
  const end = m.now + secs; let alone = 0, heard = '', games = 0; try {
    for (;;) {
      yield 10; u = m.body.panel(); if (u?.kind !== 'game' || u.id !== id) { m.f = m.body.feel(); m.body.act({ t: 'tap', id }); yield 8; u = m.body.panel(); if (u?.kind !== 'game') return games > 0; } if (u.you < 0) return games > 0;
      if (u.msg !== heard) { heard = u.msg; const me = first(m.body.name); if (!u.on && /wins|takes \d|last with/.test(heard)) { games++; const won = heard.includes(`${me} wins`) || heard.startsWith(`${me} takes`) || heard.startsWith(`${me} is the last`); m.pride = Math.max(0, Math.min(100, m.pride + (won ? 6 : -3))); m.bored = Math.max(0, m.bored - 25); m.lonely = Math.max(0, m.lonely - 15); m.stress = Math.max(5, m.stress - 5); if (m.dice(won ? 0.5 : 0.4) && m.quiet(5)) yield* act(m, won ? 'game.win' : 'game.lose'); } }
      if (!u.on) { alone = u.seats.length < 2 ? alone + 1 : 0; if (alone === 40 && m.quiet(10)) yield* act(m, 'game.room'); if (alone > 110 || (m.now > end && games)) return games > 0; if (u.g !== 'poker' && u.g !== 'dice' && games && m.now > end - secs * 0.45) return true; yield 10; continue; }
      if (u.turn !== u.you) { yield 8; continue; } if (m.now > end + 200) return true; if (m.dice(0.05) && m.quiet(15)) yield* act(m, 'game.think');
      if (u.g === 'chess') { const g = chessThink(u.pos as Chess, skill, luck); let r = g.next(); while (!r.done) { yield 1; r = g.next(); } yield Math.round(m.r.range(10, 70)); if (r.value) run('move', 0, `${r.value[0]}-${r.value[1]}`); }
      else if (u.g === 'draughts') { yield Math.round(m.r.range(14, 60)); const q = draughtThink(u.pos as Draughts, skill, luck); if (q) run('move', 0, `${q[0]}-${q[1]}`); }
      else if (u.g === 'back') { yield Math.round(m.r.range(12, 40)); const q = backThink(u.pos as Back, skill, luck); if (q) run('move', 0, `${q[0]}-${q[1]}`); }
      else if (u.g === 'poker') { yield Math.round(m.r.range(16, 60)); const live = u.seats.filter((s: any) => s[3]).length - 1, f = handFeel(u.mine, u.board, luck) ** Math.max(1, live * 0.75), pot = u.pot || 1, bluff = m.dice(0.03 + nerve * 0.08), price = u.owe / (pot + u.owe); if (u.raise && (f > 0.68 - nerve * 0.12 || bluff)) run('raise'); else if (!u.owe || f + 0.06 + nerve * 0.08 > price + (1 - skill) * m.r.range(-0.1, 0.1)) run('call'); else run('fold'); }
      else { yield Math.round(m.r.range(16, 60)); const own = u.seats[u.you][3] as number[], b = diceThink(own, u.total, u.bid, nerve, luck); if (b) run('bid', b[0], String(b[1])); else run('liar'); }
    }
  } finally { if (m.body.panel()?.kind === 'game') { run('leave'); m.body.act({ t: 'close' }); } }
}
export function* darts(m: Mind): Task {
  const b = m.mem.all(/^TargetDarts$/).sort((x, y) => dist(m, x.x, x.y) - dist(m, y.x, y.y))[0]; if (!b) return false; if (!has(m, DART)) { const l = lying(m, DART, (t) => Math.hypot(t.x - b.x, t.y - b.y) < 6)[0]; if (l) yield* pick(m, l); else { if (!(yield* hold(m, /^BoxDarts/)) && !(yield* fetch(m, /^BoxDarts/, 'the darts', { shops: /none/ }))) return false; m.searched = false; } } let n = 0;
  for (let i = 0; i < 3; i++) { const it = yield* hold(m, DART); if (!it) { const l = lying(m, DART, (t) => Math.hypot(t.x - b.x, t.y - b.y) < 6)[0]; if (!l || !(yield* pick(m, l))) break; } if (!(yield* go(m, b.x, b.y + 3, 1.2)) && dist(m, b.x, b.y) > 6) break; yield* pause(m, m.r.range(1, 3)); if (!(yield* hold(m, DART)) || !m.body.act({ t: 'throw', x: b.x, y: b.y })) break; n++; yield 26; m.look(); } return n > 0;
}
function* planes(m: Mind): Task { if (!(yield* fetch(m, /^Paper$/, 'paper'))) return yield* act(m, 'act.plane'); if (!(yield* hold(m, /^Paper$/))) return false; const a = m.r.range(0, 6.28); m.body.act({ t: 'throw', x: m.f.x + Math.cos(a) * 6, y: m.f.y + Math.sin(a) * 6 }); yield 16; return true; }
function* sip(m: Mind, strong = false): Task { let c = yield* hold(m, SIP, (i) => i.v > 0); if (!c) { c = lying(m, SIP, (t) => t.v > 0 && dist(m, t.x, t.y) < 9).length || m.dice(0.7) ? yield* fetch(m, SIP, 'a glass', { ok: (i) => i.v > 0 && (!strong || BOOZE.test(i.p) || !m.dice(0.7)), near: (t) => dist(m, t.x, t.y) < 14, shops: /Booze|Cola|Coffee/ }) : null; if (!c || !(yield* hold(m, c.id))) return false; } m.body.act({ t: 'use' }); yield* busy(m, 300); m.thirst = Math.max(m.thirst, m.now + 200); return true; }
function* share(m: Mind, area: string): Task { const f = yield* fetch(m, DISH, 'something to share', { ok: (i) => i.v > 0, near: (t) => m.placeOf(t.x, t.y) !== area }); if (!f || !(yield* goTo(m, area)) || !(yield* hold(m, f.id))) return false; if (!(yield* place(m, [area]))) m.body.act({ t: 'drop' }); return true; }
function* jukebox(m: Mind): Task { const id = yield* reach(m, /^Jukebox/); if (!id) return false; yield* beat(m); m.body.act({ t: 'tap', id }); yield 8; const p = m.body.panel(); if (p?.kind !== 'juke') return false; if (!p.on) m.body.act({ t: 'set', id, do: 'tune', v: m.r.int(p.tunes.length) }); m.body.act({ t: 'close' }); return true; }

// ---- running one ------------------------------------------------------------------------------------
function* host(m: Mind, g: Gig, area: string): Task {
  const N: Night = (m.night = { id: g.id, host: m.body.name, area, over: false, mine: true, cue: null }), where = m.where(area), end = m.now + g.secs + 120, bad = () => m.stress > 74 || /red|delta/.test(level(m) ?? ''); m.had.add(g.id);
  try {
    let gift = 0; if (g.steps.includes('bring')) for (const [re, name] of g.needs) { const it = yield* fetch(m, new RegExp(re), name, { near: (t) => dist(m, t.x, t.y) < 60 }); if (it) { gift = it.id; yield* stow(m, false); } } if (/^(raffle|auction)$/.test(g.id) && !gift) return false;
    if (g.steps[0].startsWith('game:') && !m.mem.all(new RegExp(`^${g.steps[0].slice(5)}$`)).length) { const l = m.plan.real(g.at[0]); if (!(yield* goTo(m, l))) return false; m.look(); if (!m.mem.all(new RegExp(`^${g.steps[0].slice(5)}$`)).length) return false; }
    const board = g.steps[0].startsWith('game:') ? m.mem.all(new RegExp(`^${g.steps[0].slice(5)}$`)).sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))[0] : null; if (board) { area = N.area = m.placeOf(board.x, board.y) || area; }
    if (!(yield* goTo(m, area))) return false; yield* call(m, g.invite, { where: m.where(area) }, m.radio('Common')); m.count('gig'); m.gigAt = m.now; void where;
    if (board) return yield* play(m, g.steps[0].slice(5), g.secs, board);
    if (gift && !/^(raffle|auction|music)$/.test(g.id)) { if (/^ClothingHead/.test(m.own.get(gift)?.p ?? m.f.hands.find((h) => h?.id === gift)?.p ?? '')) m.body.act({ t: 'verb', id: gift, v: 'wear' }); else if (yield* hold(m, gift)) yield* place(m, [area]); }
    yield* pause(m, 30); m.look(); if (!about(m, 9).length) { yield* pause(m, 15); m.look(); if (!about(m, 9).length) { yield* act(m, 'gig.flat'); return true; } }
    for (const s of g.steps) {
      if (bad()) { yield* act(m, 'gig.busy'); return true; } if (m.now > end) break; if (m.placeOf(m.f.x, m.f.y) !== area && !(yield* goTo(m, area))) break; const [k, v] = s.split(':'); m.look(); const l = m.r.shuffle(about(m, 8));
      if (k === 'say') yield* call(m, g.say[v]); else if (k === 'wait') yield* mingle(m, g, Number(v)); else if (k === 'toast') { yield* act(m, 'gig.toast'); yield* sip(m); if (m.dice(0.4)) yield* act(m, 'gig.cheers'); } else if (k === 'jukebox') yield* jukebox(m); else if (k === 'emotes') yield* act(m, { dance: 'act.dance', stretch: 'act.bend' }[g.id] ?? 'act.cheer'); else if (k === 'darts') yield* darts(m); else if (k === 'planes') yield* planes(m);
      else if (k === 'music') { const i = yield* hold(m, /Instrument$/); if (i) { if (!i.on) m.body.act({ t: 'use' }); yield* pause(m, 45); const q = yield* hold(m, /Instrument$/); if (q?.on) m.body.act({ t: 'use' }); } else for (let i = 0; i < 3; i++) { yield* act(m, 'act.sing'); yield* pause(m, 9); } }
      else if (k === 'turns') { for (const p of l.slice(0, Number(v))) { yield* call(m, LINES['gig.up'], { first: first(p.name) }); yield* pause(m, 11); if (m.dice(0.5)) yield* act(m, 'act.cheer'); } if (!l.length) yield* turn(m, g.id); }
      else if (k === 'pairs') { for (let i = 0; i + 1 < l.length && i < Number(v) * 2; i += 2) { const [a, b] = [l[i], l[i + 1]]; yield* call(m, LINES['gig.pair'], { who: first(a.name), whom: first(b.name) }); yield* pause(m, 8); yield* call(m, LINES['gig.won'], { who: first(m.dice(0.5) ? a.name : b.name) }); yield* pause(m, 4); } }
      else if (k === 'judge') { if (l[0]) yield* call(m, LINES['gig.taste'], { who: first(l[0].name) }); }
      else if (k === 'draw' || k === 'bids') { const p = l.find((q) => q.holds.length < 2); if (p) { yield* call(m, LINES[k === 'draw' ? 'gig.draw' : 'gig.sold'], { first: first(p.name) }); yield* hand(m, p.name, gift); m.mem.feel(p.name, { like: 3 }); } }
      else if (k === 'scan') { const it = yield* fetch(m, /^HandheldHealthAnalyzer/, 'an analyzer'); if (it) for (const p of l.slice(0, 4)) { if (!(yield* find(m, p.name, 1.2))) continue; yield* call(m, LINES['gig.scan'], { first: first(p.name) }); if (!(yield* hold(m, it.id))) break; const q = seeing(m, p.name); if (q) m.body.act({ t: 'tap', id: q.id }); yield* busy(m); yield* pause(m, 4); m.body.act({ t: 'close' }); } }
      else if (k === 'race') { const near = [...m.plan.tiles.keys()].filter((a) => /^(hall|evac|arrivals|foyer|cargoLobby|sciHall|medLobby|engLobby)/.test(a) && a !== area && m.way.enters(a)).map((a) => ({ a, d: Math.hypot(...([0, 1].map((i) => m.plan.middle(a)[i] - m.plan.middle(area)[i]) as [number, number])) })).filter((q) => q.d > 12 && q.d < 45), to = near.length ? m.r.pick(near).a : ''; if (!to) continue; yield* call(m, LINES['gig.race'], { where: m.where(to) }); const gone = new Set<string>(), t0 = m.now; let won = ''; while (m.now - t0 < 75 && !won) { yield 10; m.look(); for (const p of l) { const q = seeing(m, p.name); if (!q) gone.add(p.name); else if (gone.has(p.name) && Math.hypot(q.x - m.f.x, q.y - m.f.y) < 3.5 && m.now - t0 > 9) won ||= p.name; } } yield* call(m, LINES[won ? 'gig.won' : 'gig.none'], { who: first(won) }); }
      else if (k === 'hunt') { const [re, name] = m.r.pick(data.find), r = new RegExp(re), t0 = m.now; yield* call(m, LINES['gig.hunt'], { what: name }); let won = ''; while (m.now - t0 < 75 && !won) { yield 12; m.look(); won = about(m, 4).find((p) => p.holds.some((h) => r.test(h)))?.name ?? ''; } yield* call(m, LINES[won ? 'gig.won' : 'gig.none'], { who: first(won) }); if (won) m.mem.feel(won, { like: 2 }); }
      else if (k === 'hide') { const all = new Set(l.map((p) => p.name)); yield* act(m, 'gig.hide'); yield* pause(m, 20); const t0 = m.now, rooms = m.r.shuffle([...new Set([area, ...m.plan.next(area), ...m.plan.next(area).flatMap((a) => m.plan.next(a))])].filter((a) => !m.plan.maint(a) && m.way.enters(a))); for (const a of rooms) { if (m.now - t0 > 110 || !all.size) break; if (!(yield* goTo(m, a))) continue; m.look(); for (const p of about(m, 7)) if (all.delete(p.name)) { yield* call(m, LINES['gig.found'], { who: first(p.name) }); yield 20; } } }
    }
    m.pride = Math.min(100, m.pride + 12); return true;
  } finally { m.bored = 0; m.lonely = Math.max(0, m.lonely - 40); m.night = null; }
}
function* turn(m: Mind, id: string): Task { const k = (data.turns as Record<string, string>)[id]; if (k === 'joke') { m.tell(['joke'], {}, { quick: true }); return true; } if (id === 'talent' && m.dice(0.4) && (yield* hold(m, /Instrument$|^BikeHorn/))) { m.body.act({ t: 'use' }); yield* pause(m, 7); return true; } return yield* act(m, k ?? 'act.cheer'); }
/** Does what one does at such a do, for a while. */
function* mingle(m: Mind, g: Gig, secs: number): Task {
  const end = m.now + secs; while (m.now < end && !(m.night?.over)) {
    if (m.night && !m.night.mine && m.night.cue) { yield* answer(m, g); continue; }
    const k = m.r.pick(g.acts), from = m.now; if (k === 'drink' || k === 'booze') { if (m.dice(0.5)) yield* sip(m, k === 'booze'); } else if (k === 'eat') { if (m.dice(0.4)) yield* eat(m); } else if (k === 'share') { if (m.dice(0.35) && !m.night?.mine) yield* share(m, m.night?.area ?? m.area); } else if (k === 'dance') yield* act(m, 'act.dance'); else if (k === 'bend') yield* act(m, 'act.bend'); else if (k === 'quietly') { if (m.dice(0.4)) yield* act(m, 'act.quiet'); } else if (k === 'darts') yield* darts(m); else if (k === 'planes') yield* planes(m);
    else if (k === 'read') { const b = yield* fetch(m, /^Book/, 'a book', { near: (t) => dist(m, t.x, t.y) < 12 }); if (b) { m.body.act({ t: 'use' }); yield* pause(m, 12); m.body.act({ t: 'close' }); } } else if (k === 'chat') { if (m.quiet(14) && m.dice(0.5)) { if (g.crowd.length && m.dice(0.7)) yield* call(m, g.crowd); else m.tell(['small'], {}, { extra: m.nature.lines('about') }); } } else if (k === 'cheer' && m.dice(0.35)) yield* act(m, 'act.cheer');
    if (m.night && m.placeOf(m.f.x, m.f.y) !== m.night.area && !m.night.cue) yield* goTo(m, m.night.area); if (m.now - from < 4) yield* pause(m, m.r.range(4, 10));
  } return true;
}
/** Something the host has just said that is for them. */
function* answer(m: Mind, g: Gig): Task {
  const N = m.night!, c = N.cue!; N.cue = null; if (m.now - c.t > 14) return false; if (c.k === 'toast') { yield Math.round(m.r.range(6, 30)); yield* sip(m, g.acts.includes('booze')); if (m.dice(0.3) && m.quiet(6)) yield* act(m, 'gig.cheers'); }
  else if (c.k === 'turn') { yield Math.round(m.r.range(14, 40)); yield* turn(m, g.id); } else if (c.k === 'pair') { yield 20; yield* act(m, g.id === 'armwrestle' ? 'act.arm' : 'act.cheer'); }
  else if (c.k === 'race') { const a = c.what; if (a && (yield* goTo(m, a, true))) yield* goTo(m, N.area, true); const h = N.host; yield* find(m, h, 1.6, true); }
  else if (c.k === 'hunt') { const q = data.find.find(([, n]) => low(n) === low(c.what)); if (!q) return false; const it = yield* fetch(m, new RegExp(q[0]), q[1], { near: (t) => dist(m, t.x, t.y) < 45 }); if (!N.over && (yield* goTo(m, N.area, true))) { if (it && (yield* find(m, N.host, 1.5)) && (yield* hold(m, it.id))) yield* pause(m, 4); } if (active(m)) yield* stowAll(m); }
  else if (c.k === 'hide') { const l = [N.area, ...m.plan.next(N.area), ...m.plan.next(N.area).flatMap((a) => m.plan.next(a))].filter((a) => !m.plan.maint(a) && m.way.enters(a)), a = m.r.pick(l), k = m.r.pick(m.plan.tiles.get(a) ?? [0]); if (!k || !(yield* go(m, (k % m.plan.w) + 0.5, Math.floor(k / m.plan.w) + 0.5, 0.8, true))) yield* goTo(m, a, true); const t0 = m.now; while (m.now - t0 < 120 && !N.over && (N.cue as Cue | null)?.k !== 'found') yield 20; N.cue = null; yield* goTo(m, N.area); }
  return true;
}
/** Goes along to one. */
export function* attend(m: Mind, id: string, area: string, who: string): Task {
  const g = GIGS.find((q) => q.id === id); if (!g) return false; m.night = { id, host: who, area, over: false, mine: false, cue: null }; m.had.add(id);
  try { if (g.acts[0] === 'share' && m.dice(0.4)) yield* share(m, area); if (!(yield* goTo(m, area))) return false; m.look(); const game = g.acts.find((a) => a.startsWith('game:')); if (game) { if ((yield* play(m, game.slice(5), g.secs))) return true; if (!g.acts.includes('watch') || !m.here.length) return false; yield* mingle(m, { ...g, acts: ['cheer', 'chat'], crowd: [] }, 25); return true; } if (m.dice(0.5)) yield* sit(m, new RegExp(`^${area}$`)); yield* mingle(m, g, g.secs + 30); m.bored = Math.max(0, m.bored - 40); m.lonely = Math.max(0, m.lonely - 35); m.stress = Math.max(5, m.stress - 8); m.done.push({ act: 'attend', t: m.now }); if (who) m.mem.feel(who, { like: 3 }); return true; } finally { m.night = null; }
}
/** Listens to whoever is running it. */
export function gigHeard(m: Mind, h: Heard, who: string) {
  if (h.ch === 'local') { m.aired.add(low(h.text).slice(0, 24)); if (m.aired.size > 60) m.aired.delete(m.aired.values().next().value!); }
  const N = m.night; if (!N || N.mine || !who || h.from === m.body.id || (N.host ? who !== N.host : h.ch !== 'local')) return; const t = low(h.text), me = low(first(m.body.name)), cue = (k: Cue['k'], what = '') => { N.cue = { k, what, t: m.now }; }; let q: RegExpExecArray | null;
  if (/\bthats all\b|\bthis is over\b/.test(t)) N.over = true; else if (/\braise (a|your) glass\b/.test(t)) cue('toast'); else if (/\byou are up\b/.test(t)) { if (new RegExp(`\\b${me}\\b`).test(t)) cue('turn'); } else if ((q = /\b(?:to|touch) the (.+?) and back\b/.exec(t))) { const a = [...m.plan.tiles.keys()].find((x) => low(m.where(x)) === q![1] || low(m.where(x)) === `the ${q![1]}` || low(m.plan.nameOf(x)) === q![1]); if (a) cue('race', a); } else if ((q = /\bfirst to bring me (.+?) wins\b/.exec(t))) cue('hunt', q[1]); else if (/\beverybody hide\b/.test(t)) cue('hide'); else if (new RegExp(`\\b(found ${me}\\b|there you are ${me}\\b)`).test(t)) cue('found'); else if (new RegExp(`\\b${me} against\\b|\\bagainst ${me}\\b`).test(t)) cue('pair');
}

// ---- deciding ----------------------------------------------------------------------------------------
export function nights(m: Mind, add: Offer) { if (/^cell/.test(m.area)) return;
  if (trail(m) || menace(m)) { if (m.night) m.night.over = true; return; } // the party is off
  if (m.body.kind || m.caretaker || !m.crew.length || /^(Wizard|Ninja|Skeleton|Stranger)$/.test(m.body.job)) return; const t = m.nature.trait as unknown as Record<string, number>, late = m.mem.has('shuttle', '', '', 1)?.s, at = m.goal?.id ?? ''; if ((late && late !== 'recalled') || m.stress > 66 || m.f.hp >= 2 || m.f.cuffed) return;
  const last = m.mem.of('invite', 1).filter((f) => f.what !== 'protest').reduce((n, f) => Math.max(n, f.t), m.gigAt), law = /Security|Warden|Detective/.test(m.body.job), quietly = last < 0 ? m.now > data.first + (m.body.id * 37) % 140 : m.now - last > data.every[0] + ((m.body.id * 61 + Math.floor(last)) % (data.every[1] - data.every[0])), sad = m.mem.of('dead', 20).length > 0;
  if (at === 'host' || (quietly && m.can('gig') && !law && m.body.job !== 'Mime')) {
    let g = m.gig; if (at !== 'host') { const l = GIGS.filter((q) => (!q.jobs || new RegExp(q.jobs).test(m.body.job)) && !m.had.has(q.id) && (t[q.mood] ?? 50) > 46 && (q.id !== 'wake' || sad) && q.at.some((a) => m.plan.tiles.has(a) && m.way.enters(a))); m.rest('gig', m.r.range(40, 90)); if (!l.length) return; g = m.gig = m.r.weighted(l, (q) => q.w * (q.jobs ? 3 : 1) * (q.id === 'wake' ? 4 : 1)); }
    if (g) { const q = g, area = m.r.pick(q.at.filter((a) => m.plan.tiles.has(a) && m.way.enters(a))); add({ id: 'host', about: 'nobody', name: `Get up ${q.name}`, score: 27 + (t[q.mood] ?? 50) * 0.12 + t.sociability * 0.14 + m.bored * 0.12 + m.lonely * 0.08 + (at === 'host' ? 24 : 0), why: 'this place needs it', cites: [m.mem.note('need', { what: 'company', src: 'felt' })], kind: 'social', run: (m) => part(m, `Get up ${q.name}`, host(m, q, area)), cool: m.r.range(data.own[0], data.own[1]) }); }
  }
  const f = m.mem.of('invite', 20).find((q) => q.s && q.s !== 'quiz' && q.who !== m.body.name && m.now - q.t < (at === 'attend' ? 240 : 80) && m.way.enters(q.area)), g = f && GIGS.find((q) => q.id === f.s); if (f && g && m.now - f.t > 1) { const like = f.who && f.who !== 'Head Office' ? (m.mem.of_(f.who).like - 50) * 0.15 : 0;
    add({ id: 'attend', about: f.area, name: `Go along to ${g.name}`, score: 20 + (t[g.mood] ?? 50) * 0.11 + t.sociability * 0.16 + m.bored * 0.16 + m.lonely * 0.1 + like - (law ? 9 : 0) - dist(m, f.x, f.y) * 0.05 + (at === 'attend' ? 20 : 0), why: `${first(f.who) || 'somebody'} asked everyone`, cites: [f], kind: 'social', run: (m) => part(m, `Go to ${g.name}`, attend(m, g.id, f.area, f.who === 'Head Office' ? '' : f.who)), cool: 200 }); }
  // Somebody sitting alone at a board is asking for a game, whether they say so or not.
  if (m.can('sitin') && at !== 'attend' && at !== 'host') { const b = m.mem.all(BOARDS).find((q) => q.s & T.on && dist(m, q.x, q.y) < 8 && !m.missed.has(q.id)); if (b) add({ id: 'sitin', about: 'nobody', name: `Sit in on the ${PROTOS[b.p].name}`, score: 25 + t.competence * 0.06 + t.sociability * 0.12 + m.bored * 0.2, why: 'there is an empty chair', cites: [m.mem.note('need', { what: 'company', src: 'felt' })], kind: 'social', run: (m) => part(m, 'Sit in', play(m, b.p, 150, b)), cool: 260 }); }
  // Head Office wants something of everybody.
  const R = m.board()?.rush, D = m.board()?.dept; if (R && (!R.dept || R.dept === D) && R.area && m.way.enters(R.area)) {
    if (R.come) add({ id: 'muster', about: 'nobody', name: `Be seen in ${m.where(R.area)}`, score: 40 + t.loyalty * 0.25 + (at === 'muster' ? 14 : 0), why: 'Head Office is counting heads', cites: [m.mem.note('need', { what: 'an order from Head Office', src: 'heard' })], kind: 'duty', run: (m) => part(m, 'Turn up', (function* (): Task { if (!(yield* goTo(m, R.area))) return false; while (m.board()?.rush?.area === R.area) { if (m.quiet(30) && m.dice(0.1)) m.tell(['small'], {}); yield* pause(m, 5); } return true; })()), cool: 20 });
    else if (R.item && R.have < R.n) add({ id: 'errand', about: 'nobody', name: `Take ${R.what || 'what they want'} to ${m.where(R.area)}`, score: 34 + t.loyalty * 0.2 + t.diligence * 0.06, why: 'Head Office asked', cites: [m.mem.note('need', { what: 'an order from Head Office', src: 'heard' })], kind: 'duty', run: (m) => part(m, 'Run the errand', (function* (): Task { const re = new RegExp(R.item), it = yield* fetch(m, re, R.what || 'what they want', { near: (t) => m.placeOf(t.x, t.y) !== R.area }); if (!it || !(yield* goTo(m, R.area)) || !(yield* hold(m, re))) return false; if (!(yield* place(m, [R.area]))) m.body.act({ t: 'drop' }); return true; })()), cool: 25 });
  }
}
