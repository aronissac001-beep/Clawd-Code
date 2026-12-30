// Everything on screen during a shift apart from the station itself.
import { plan } from './chart.ts';
import { keyFor } from './keys.ts';
import { Texts } from './texts.ts';
import { gamePanel } from './games.ts';
import { deskPanel } from './desk.ts';
import { drawBoard } from './board.ts';
import { replies } from './replies.ts';
import topicList from '../content/ours/topics.json' with { type: 'json' };
import { needle, raidPanel } from './raid.ts';
import { SIDES } from './round.ts';
import { amount, amounts, book, labPanel } from './lab.ts';
import { BRAND, CHANNELS, CRAFTS, DEPARTMENTS, JOB, JOBS, KITCHEN, MATERIALS, PROTOS, TOOL, isTable, shapeOf, some } from '../sim/content.ts';
import { cells, gridSize } from '../sim/world.ts';
import type { ItemView, Person, State } from './state.ts';
import { personLayers } from './view.ts';
import { Doll } from './doll.ts';
import { CHASSIS } from '../sim/silicon.ts';
import { MAP, areaAt } from './state.ts';
import { icon, portrait } from './atlas.ts';
import { $, applySettings, buzz, glyph, h, redo, settings, wording } from './dom.ts';
import { pc } from './screen.ts';
import { keep, store } from './net.ts';
import type { Shift } from './round.ts';
import { KIND, stranger } from './round.ts';
import { PAGES as guide, guidebook } from './guide.ts';
const TOPICS = topicList.topics, TABS = ['Job', 'Board', 'Messages', 'Map', 'Crew', 'News', 'Notes', 'Guide'];
/** What a message can begin with to pick where it goes. */
const AT = Object.fromEntries(Object.values(CHANNELS).filter((c) => c.key.length === 1 && c.key !== ';').map((c) => [c.key, c.id]));

type Send = (m: object) => void;
interface Inv { active: 0 | 1; hands: (ItemView | null)[]; slots: Record<string, ItemView>; ch: string[]; pull: string | null }
const SLOT_NAMES: [string, string][] = [['head', 'Head'], ['eyes', 'Eyes'], ['ears', 'Ears'], ['mask', 'Mask'], ['neck', 'Neck'], ['jumpsuit', 'Uniform'], ['outer', 'Suit'], ['gloves', 'Gloves'], ['shoes', 'Shoes'], ['back', 'Back'], ['belt', 'Belt'], ['id', 'ID'], ['pocket1', 'Pocket'], ['pocket2', 'Pocket'], ['suitstorage', 'Clip']];
const deptColor = (job: string) => { const d = DEPARTMENTS[JOB[job]?.department]; return d?.color?.slice(0, 7) ?? '#8a9294'; };
export const channelName = (c: string) => ({ announce: 'Announcement', dead: 'Dead', local: 'Say', whisper: 'Whisper', emote: 'Do', Common: 'Radio', Supply: 'Cargo', Syndicate: 'Undersigned', system: '' } as Record<string, string>)[c] ?? c;
/** The same colour, lightened until it can be read on a dark panel. */
const legible = (c: string) => { const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); for (let i = 0; i < 20 && v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11 < 135; i++) for (const k of [0, 1, 2]) v[k] = Math.round(v[k] + (255 - v[k]) * 0.08); return `#${v.map((n) => n.toString(16).padStart(2, '0')).join('')}`; };
const chColor = (c: string) => (c === 'local' ? '#f2efe6' : c === 'whisper' ? '#b9c0c0' : c === 'emote' ? '#d8c9a4' : c === 'system' ? '#9fd6cf' : c === 'dead' ? '#b8a9d9' : legible(CHANNELS[c]?.color.slice(0, 7) ?? '#f2efe6'));

/** The few things only this creature can do, and how it is getting on. */
function powers(b: any, go: (s: string) => void): HTMLElement[] {
  const line = b.k === 'ratKing' ? `Fed ${Math.round(b.food / 2)}%` : b.k === 'dragon' ? (b.weak ? 'Weakened' : b.left != null ? `Open a rift within ${Math.floor(b.left / 60)}:${String(b.left % 60).padStart(2, '0')}` : b.tears.length ? `Rifts: ${b.tears.map((n: number) => (n >= 100 ? 'open' : `${n}%`)).join(', ')}` : 'No rift yet') : b.bl ? `${b.bl.pts} to spend, ${Math.floor((b.bl.n / b.bl.goal) * 100)}% grown, ${b.bl.sort}` : '';
  return [...(line ? [h('span', { class: 'gauge' }, line)] : []), ...(b.pw as [string, string][]).map(([id, name]) => h('button', { class: `pill${id === b.order || (id === 'auto' && b.bl?.auto) ? ' hot' : ''}`, disabled: (id === 'army' && b.food < b.cost[0]) || (id === 'domain' && b.food < b.cost[1]) || (!!b.bl?.cost[id] && b.bl.pts < b.bl.cost[id]), onclick: () => go(id) }, b.bl?.cost[id] ? `${name} ${b.bl.cost[id]}` : name))];
}
/** What this body alone can do. Tapping one either does it, or waits for a tap on the station. */
interface Gift { l: [string, string, string, number, number][]; j?: number; m?: number; f?: string[]; up?: number; bare?: number }
const AIMED: Record<string, string> = { spot: 'Tap where.', body: 'Tap somebody.', touch: 'Tap somebody next to you.' };
const secs = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
/** The last finger put down, while it is still down. */
let finger: number | null = null;
if (typeof window !== 'undefined') {
  addEventListener('pointerdown', (e) => { finger = e.pointerId; }, true);
  for (const k of ['pointerup', 'pointercancel'] as const) addEventListener(k, (e) => { if (e.pointerId !== finger) return; finger = null; setTimeout(() => { if (finger === null) document.getElementById('radial')?.classList.remove('held'); }, 90); }, true);
}
export class Hud {
  root: HTMLElement; private send: Send; private st: State; private shift: Shift; now: () => number = () => 0;
  inv: Inv = { active: 0, hands: [null, null], slots: {}, ch: [], pull: null };
  crew: { n: string; j: string }[] = []; muted: string[] = [];
  name = ''; job = ''; code = ''; host = false; solo = false;
  ui: any = null; sheet = ''; private picked: ItemView | null = null; private channel = 'local';
  private lines: any[] = []; private unread = 0; throwing = false;
  onSheet: (open: number) => void = () => {}; onLeave: () => void = () => {}; onSettings: () => void = () => {}; onThrow: (on: boolean) => void = () => {};
  nearest: () => string = () => '';
  worldDrop: (x: number, y: number) => [number, number] = () => [0, 0];

  constructor(root: HTMLElement, st: State, send: Send, shift: Shift) {
    this.shift = shift;
    this.root = root; this.send = send; this.st = st;
    const btn = (id: string, g: string, label: string, fn: () => void) => h('button', { id, class: 'round', 'aria-label': label, title: label, onclick: () => { buzz(8); fn(); } }, glyph(g));
    const act = (id: string, g: string, label: string, short: string, key: string, fn: () => void) => { const b = btn(id, g, label, fn); b.append(h('small', {}, short), h('kbd', { 'data-k': key }, keyFor(key))); return b; };
    root.replaceChildren(
      h('div', { id: 'veil' }), h('div', { id: 'top' }, h('div', { id: 'where' }, h('b', { id: 'area' }), h('span', { id: 'clock' }), h('span', { id: 'ship' }), h('span', { id: 'alert' })), h('div', { class: 'spring' }), btn('b-chat', 'chat', 'Talk', () => this.toggle('chat')), btn('b-pda', 'pda', 'PDA', () => this.toggle('pda')), btn('b-menu', 'menu', 'Menu', () => this.toggle('menu'))),
      h('div', { id: 'state' }, h('div', { id: 'health', role: 'img' }), h('div', { id: 'alerts', role: 'status' })), h('div', { id: 'work', hidden: true }, h('span'), h('i', {}, h('b'))), h('div', { id: 'feed', 'aria-live': 'polite' }), h('div', { id: 'bubbles' }), h('div', { id: 'toasts' }), h('div', { id: 'line', hidden: true }, 'Connection lost. Getting you back in…'),
      h('div', { id: 'stick' }, h('i')),
      h('div', { id: 'cards' }),
      h('div', { id: 'pad' }, h('div', { id: 'gifts' }), h('div', { id: 'quick' }),
        h('div', { id: 'aimrow' }, (this.doll = new Doll((z) => send({ t: 'zone', z }))).el, h('div', { id: 'aim', role: 'button', 'aria-label': 'Aim. Gun: push a little to aim, all the way to fire. Otherwise: hold to hit, flick for a wide swing' }, h('i'), h('span'))),
        h('div', { id: 'side' }, h('div', { id: 'acts' }, act('b-use', 'use', 'Use in hand', 'Use', 'Z', () => send({ t: 'use' })), act('b-throw', 'throw', 'Throw', 'Throw', 'R', () => this.setThrow(!this.throwing)), act('b-stow', 'stow', 'Put away', 'Stow', 'E', () => this.stow()), act('b-drop', 'drop', 'Drop', 'Drop', 'Q', () => this.drop()), act('b-shove', 'shove', 'Shove whoever is in front of you', 'Shove', 'V', () => this.shove())), act('b-fight', 'fight', 'Combat mode', 'Fight', 'F', () => this.fight()))),
      h('div', { id: 'bar' }, h('button', { id: 'b-bag', class: 'cell', 'data-drop': 'slot:back', 'aria-label': 'Bag and clothes', title: 'Bag and clothes', onclick: () => { if (performance.now() - this.dropped < 60) return; buzz(8); this.openBag(); } }), h('div', { id: 'belt' }), h('div', { id: 'hands' }), h('div', { id: 'pockets' })), h('div', { id: 'worn' }), h('div', { id: 'name', hidden: true }),
      h('section', { id: 'sheet', hidden: true }), h('div', { id: 'radial', hidden: true }), this.column());
    this.drawHands(); this.lay();
    root.addEventListener('pointerdown', (e) => this.grab(e));
    root.addEventListener('contextmenu', (e) => { const t = e.target as HTMLElement; if (/INPUT|TEXTAREA/.test(t.tagName) || t.closest('#dlog,#log')) return; e.preventDefault(); const el = t.closest<HTMLElement>('[data-item]'); if (el) this.askVerbs(e.clientX, e.clientY, Number(el.dataset.item)); });
    // A button that keeps the keyboard after a click would be pressed again by the next key.
    root.addEventListener('click', (e) => { if (pc && e.detail) (e.target as HTMLElement).closest<HTMLElement>('button')?.blur(); });
    $('#sheet').addEventListener('pointerdown', (e) => this.carry(e));
    // Readings refresh by themselves; hold that while a finger is on a button, or the tap would be lost.
    // A phone cancels the pointer once a scroll begins, so for touches only the finger leaving counts.
    const sheet = $('#sheet'), lift = () => { if (this.pressing) setTimeout(() => { this.pressing = false; }, 60); };
    sheet.addEventListener('pointerdown', (e) => { this.pressing = true; const f = document.activeElement as HTMLElement | null; if (f && f !== e.target && /INPUT|TEXTAREA/.test(f.tagName) && this.sheet !== 'chat' && sheet.contains(f)) f.blur(); });
    this.grip(); addEventListener('pointerup', lift); addEventListener('pointercancel', (e) => { if (e.pointerType !== 'touch') lift(); }); addEventListener('touchend', lift); addEventListener('touchcancel', lift); addEventListener('pointerdown', (e) => { if (e.isPrimary && !sheet.contains(e.target as Node)) this.pressing = false; }, true);
    sheet.addEventListener('scroll', () => { this.rolled = performance.now(); }, { capture: true, passive: true }); sheet.addEventListener('input', (e) => { (e.target as HTMLElement).dataset.typed = '1'; });
  }

  // ---- how you feel ----------------------------------------------------------------
  doll!: Doll; combat = false; gun: [number, number, number] | null = null; placing = ''; private felt = ''; private mine: any = {}; private job2: { from: number; until: number } | null = null;
  shove(a?: number) { this.send({ t: 'shove', a: a ?? [Math.PI / 2, -Math.PI / 2, 0, Math.PI][this.st.dir] }); }
  fight() { this.send({ t: 'combat', on: !this.combat }); }
  /** Waiting for a tap to say where, or at whom. */
  casting = ''; private bar: { b: HTMLElement; at: number; s: HTMLElement }[] = []; private barAt = -1;
  cast(id: string, how = '') { this.casting = id; if (id) { this.setThrow(false); this.casting = id; } for (const b of document.querySelectorAll<HTMLElement>('#gifts button')) b.classList.toggle('hot', !!id && b.dataset.id === id); document.querySelector('#toasts .aim')?.remove(); if (id) this.toast(id === 'gloves' ? 'Tap a person, a door or a machine next to you.' : AIMED[how], 'aim'); }
  private gifts(g: Gift) {
    this.bar = []; this.barAt = -1; const l: Node[] = []; if (g.m) l.push(h('span', { class: 'gauge' }, h('i', { style: { width: `${Math.round((g.j! / g.m) * 100)}%` } }), h('b', {}, String(g.j)))); if (g.bare) l.push(h('span', { class: 'gauge warn' }, 'No robe or hat'));
    for (const [id, name, at, ready, on] of g.l) { const s = h('small', {}), b = h('button', { class: `pill${on || this.casting === id ? ' hot' : ''}`, 'data-id': id, 'aria-pressed': at === 'toggle' ? String(!!on) : undefined, onclick: () => { buzz(10); if (AIMED[at]) this.cast(this.casting === id ? '' : id, at); else if (at === 'form') this.shapes(g.f ?? []); else { this.cast(''); this.send({ t: 'power', s: id }); } } }, name, s); if (AIMED[at]) b.classList.add('aimed'); l.push(b); this.bar.push({ b, at: ready, s }); } return l;
  }
  private shapes(f: string[]) { if (f.length < 2) return this.toast('You only have your own shape so far.'); this.card('shapes', h('div', {}, h('b', {}, 'Whose shape?'), h('div', { class: 'row' }, f.map((n) => h('button', { class: 'pill', onclick: () => { buzz(12); this.card('shapes'); this.send({ t: 'power', s: `become:${n}` }); } }, n)), h('button', { class: 'pill', onclick: () => this.card('shapes') }, 'Not now')))); }
  /** Counts the waits down on the buttons themselves. */
  private cooling(tick: number) { const n = Math.floor(tick / 5); if (n === this.barAt) return; this.barAt = n; for (const { b, at, s } of this.bar) { const left = Math.ceil((at - tick) / 20), t = left > 0 && left < 9999 ? String(left) : ''; if (s.textContent !== t) { s.textContent = t; b.classList.toggle('wait', !!t); } } }
  place2(id: string) { this.placing = id; document.querySelector('#toasts .aim')?.remove(); if (id.startsWith('pipe-')) $('#toasts').append(h('button', { class: 'aim pill', onclick: () => { buzz(8); this.place2(''); } }, wording.say('Tap each tile the pipe runs under. Tap here when done.'))); else if (id) this.toast('Tap the spot to build on.', 'aim'); }
  struck() { buzz(30); const v = $('#veil'); v.classList.remove('hit'); void v.offsetWidth; v.classList.add('hit'); }
  /** How far along the current job is, drawn over your head. */
  progress(tick: number, [x, y]: [number, number]) {
    if (this.bar.length) this.cooling(tick);
    const el = $('#work'), j = this.job2; if (!j) { if (!el.hidden) el.hidden = true; return; }
    el.hidden = false; el.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`; (el.querySelector('b') as HTMLElement).style.width = `${Math.max(0, Math.min(100, ((tick - j.from) / (j.until - j.from)) * 100))}%`;
  }
  /** A finger is on one of the buttons beside the thumbs, and what they should become once it lifts. */
  private thumb = false; private owed: (() => void) | null = null;
  private grip() {
    const off = () => { if (this.thumb) setTimeout(() => { this.thumb = false; const f = this.owed; this.owed = null; f?.(); }, 60); }; // after the tap itself has landed
    for (const s of ['#quick', '#gifts']) $(s).addEventListener('pointerdown', () => { this.thumb = true; }); for (const e of ['pointerup', 'pointercancel']) addEventListener(e, off);
  }
  feel(m: any) {
    const was = this.mine; this.mine = m; this.gun = m.gun ?? null; this.job2 = m.doing ? { from: m.doing[1], until: m.doing[2] } : null; if (m.doing) $('#work span').textContent = m.doing[0];
    if (this.combat !== !!m.combat) { if (m.combat && !settings.zoned && !m.bt) { settings.zoned = true; applySettings(); this.toast('Tap a part of the little figure to aim for it.'); } this.combat = !!m.combat; document.body.classList.toggle('combat', this.combat); $('#b-fight').classList.toggle('on', this.combat); $('#b-fight').setAttribute('aria-pressed', String(this.combat)); }
    this.doll.show(m.zone ?? 'chest', m.parts ?? []); $('#aim span').textContent = this.gun ? 'Aim' : 'Hit';
    if (JSON.stringify(was.gun) !== JSON.stringify(m.gun)) this.drawHands();
    if (this.sheet === 'build' && JSON.stringify([was.make, was.can]) !== JSON.stringify([m.make, m.can])) this.refresh();
    const key = JSON.stringify([m.hp, m.st, m.dead, m.al, m.pale, m.air, !!m.make, m.cuffs, m.free, m.shut, m.held, m.snag, m.grip, m.si, m.bat, m.fresh, m.pin, m.bt, m.gf, m.sh]); if (key === this.felt) return; this.felt = key;
    const A = 'Interface/Alerts/', pic = (k: string) => portrait([{ key: A + k }]), al = new Set<string>(m.al);
    const words = ['Healthy', 'Lightly hurt', 'Hurt', 'Badly hurt', 'Barely standing'];
    $('#health').replaceChildren(pic(m.dead === 2 ? 'human_dead.rsi#dead' : m.dead ? 'human_critical.rsi#critical' : `human_alive.rsi#health${Math.min(4, m.hp)}`)); $('#health').setAttribute('aria-label', m.dead === 2 ? 'Dead' : m.dead ? 'Critical' : words[Math.min(4, m.hp)]);
    if (m.si) $('#health').replaceChildren(h('b', { class: `batt${m.bat <= 20 ? ' low' : ''}`, style: { background: `linear-gradient(90deg,${m.bat <= 20 ? '#b3432f' : '#2f8f6b'} ${m.bat}%,#16201e ${m.bat}%)` } }, `${m.bat}%`));
    const list: [string, string, boolean][] = [];
    if (m.dead !== 2) {
      if (al.has('flat')) list.push(['', 'No power', true]); else if (al.has('low')) list.push(['', 'Battery low', true]); if (m.si && m.hp >= 2) list.push(['', m.hp > 3 ? 'Falling apart' : 'Dented', m.hp > 3]);
      if (m.cuffs) list.push(['', 'Handcuffed', true]); if (m.held) list.push(['', 'Held', true]); if (m.snag) list.push(['', m.snag === 1 ? 'Bola' : 'Stuck', true]);
      if (al.has('fire')) list.push(['temperature.rsi#hot3', 'On fire', true]);
      if (al.has('breath')) list.push(['breathing.rsi#not_enough_oxy', "Can't breathe", true]);
      if (al.has('toxin')) list.push(['breathing.rsi#too_much_tox', 'Bad air', true]);
      if (al.has('lowpressure2')) list.push(['pressure.rsi#lowpressure2', 'Vacuum', true]); else if (al.has('lowpressure')) list.push(['pressure.rsi#lowpressure1', 'Thin air', false]);
      if (al.has('highpressure2')) list.push(['pressure.rsi#highpressure2', 'Crushing', true]); else if (al.has('highpressure')) list.push(['pressure.rsi#highpressure1', 'High pressure', false]);
      if (al.has('hot') && !al.has('fire')) list.push(['temperature.rsi#hot2', 'Too hot', true]); if (al.has('cold')) list.push(['temperature.rsi#cold2', 'Freezing', false]);
      if (al.has('bleed')) list.push(['bleed.rsi#bleed5', 'Bleeding', true]); else if (al.has('blood')) list.push(['bleed.rsi#bleed2', 'Low blood', false]);
      if (al.has('inner')) list.push(['', 'Bleeding inside', true]); if (al.has('broken')) list.push(['', 'Broken bone', true]); if (al.has('ill')) list.push(['', 'Ill', false]);
      if (al.has('failing') && !al.has('blind')) list.push(['', 'Organ failing', true]); else if (al.has('organ')) list.push(['', 'Damaged organ', true]); if (al.has('blind')) list.push(['', 'Blind', true]); else if (al.has('blur')) list.push(['', 'Blurred sight', false]);
      if (al.has('starving')) list.push(['hunger.rsi#starving', 'Starving', true]); else if (al.has('peckish')) list.push(['hunger.rsi#peckish', 'Hungry', false]);
      if (al.has('parched')) list.push(['thirst.rsi#parched', 'Parched', true]); else if (al.has('thirsty')) list.push(['thirst.rsi#thirsty', 'Thirsty', false]);
      if (m.st) list.push([`stamina.rsi#stamina${m.st * 2}`, ['', 'Winded', 'Worn out', 'Collapsed'][m.st], m.st > 1]);
      if (al.has('trip')) list.push(['', 'Seeing colours', false]); if (al.has('drowsy')) list.push(['', 'Drowsy', false]); if (al.has('dazed')) list.push(['', 'Dazzled', true]);
      if (al.has('nogravity')) list.push(['pressure.rsi#lowpressure1', 'Drifting', false]); if (m.air === 2) list.push(['internals.rsi#internal1', 'On tank air', false]);
    }
    list.sort((a, b) => Number(b[2]) - Number(a[2])); $('#alerts').replaceChildren(...list.map(([k, t, bad]) => h('button', { class: `${bad ? 'bad' : ''}${k ? ' pic' : ''}`, 'aria-label': t, onclick: () => this.toast(t) }, k ? pic(k) : null, k && !bad ? null : h('span', {}, t))));
    const v = $('#veil'); v.dataset.hp = String(m.dead === 2 ? 9 : m.dead ? 5 + Math.min(3, m.hp - 5) : m.hp); v.classList.toggle('thin', al.has('breath')); v.classList.toggle('white', al.has('dazed') && !m.dead); v.classList.toggle('blur', al.has('blur') && !m.dead); v.classList.toggle('blind', al.has('blind') && !m.dead);
    const q = (n: string, fn: () => void, hot = false) => h('button', { class: `pill${hot ? ' hot' : ''}`, onclick: () => { buzz(10); fn(); } }, n), low = al.has('breath') || al.has('toxin') || al.has('lowpressure') || al.has('lowpressure2');
    const pads = () => { // the buttons beside the thumbs
    $('#quick').replaceChildren(...[m.snag && !m.cuffs && !m.held && !m.shut && !m.dead && q(m.snag === 1 ? 'Untangle' : 'Pull it out', () => this.send({ t: 'resist' }), true), (m.cuffs || (m.shut && m.shut !== 2) || m.held) && !m.dead && q(m.cuffs || m.held ? 'Struggle free' : 'Break out', () => this.send({ t: 'resist' }), true), m.cuffs && m.free > 0 && !m.dead && q('Use implant', () => this.send({ t: 'free' }), true), al.has('fire') && !m.dead && q('Stop, drop, roll', () => this.send({ t: 'roll' }), true), m.air && !m.dead && q(m.air === 2 ? 'Tank off' : 'Use tank', () => this.send({ t: 'internals' }), m.air === 1 && low), m.grip && !m.dead && q(m.grip[1], () => this.send({ t: 'verb', id: m.grip[0], v: 'grip' })), m.sh && !m.dead && q(m.sh === 2 ? 'Lower shield' : 'Raise shield', () => this.send({ t: 'brace' }), m.sh === 2), m.make && !m.dead && q('Build', () => this.toggle('build'))].filter(Boolean) as Node[]);
    document.body.classList.toggle('machine', !!m.si); document.body.classList.toggle('core', m.si === 'ai'); document.body.classList.toggle('beast', !!m.bt); if (m.pin && !m.dead) $('#quick').append(needle(m.pin)); if (m.bt && !m.dead) $('#quick').append(...powers(m.bt, (s) => { buzz(10); this.send({ t: 'power', s }); })); document.body.classList.toggle('core', m.si === 'ai');
    if (m.si && m.dead !== 2) $('#quick').prepend(q('Laws', () => this.toggle('laws')), ...(m.si === 'ai' ? [q('Go to', () => this.toggle('watch')), q('Core', () => this.send({ t: 'eye' }))] : []));
    const g = m.gf as Gift | undefined; $('#gifts').replaceChildren(...(g && !m.dead ? this.gifts(g) : m.bt?.rv && !m.dead ? this.spirit(m.bt.rv) : [])); if (!g?.l.some((q) => q[0] === this.casting) && this.casting) this.cast('');
    }; if (this.thumb) this.owed = pads; else pads();
    if (!!was.fresh !== !!m.fresh) this.card('fresh', m.fresh ? h('div', {}, h('b', {}, 'What kind of cyborg are you?'), h('p', {}, 'Choose once. The tools are built in.'), h('div', { class: 'kinds' }, Object.entries(CHASSIS).filter(([k, c]) => k !== 'robot' && !c.foe).map(([k, c]) => h('button', { onclick: () => { buzz(12); this.send({ t: 'chassis', s: k }); } }, portrait(personLayers({ n: '', c: k } as Person)), h('b', {}, c.name), h('small', {}, c.does))))) : '');
    const g = m.gf as Gift | undefined;
    if (was.dead !== m.dead || (m.dead && was.gf?.up !== g?.up)) this.mortal(m.dead);
  }
  /** The revenant: what it has to spend, and what it could learn. */
  private spirit(r: { ess: number; max: number; got: number; total: number; goal: number; vis: number; tr: [string, string, number, number][] }) {
    this.bar = []; this.barAt = -1; return [h('span', { class: 'gauge' }, h('i', { style: { width: `${Math.round((r.ess / r.max) * 100)}%` } }), h('b', {}, `Essence ${r.ess}`)), h('span', { class: 'gauge' }, `Drunk ${r.total} of ${r.goal}`), ...(r.vis ? [h('span', { class: 'gauge warn' }, 'They can see you')] : []), h('button', { class: 'pill hot', onclick: () => { buzz(12); this.send({ t: 'power', s: 'harvest' }); } }, 'Harvest'),
      ...r.tr.map(([id, name, cost, ready]) => { const s = h('small', {}), b = h('button', { class: 'pill', disabled: cost < 0 ? r.got < -cost : r.ess <= cost, onclick: () => { buzz(12); this.send({ t: 'power', s: id }); } }, cost < 0 ? `Learn ${name.toLowerCase()} (${-cost})` : `${name} (${cost})`, s); this.bar.push({ b, at: ready, s }); return b; })];
  }
  private mortal(d: number) {
    const g = this.mine.gf as Gift | undefined; if (d === 2 && g?.up) { this.card('mortal', h('div', {}, h('b', {}, 'Growing back'), h('p', {}, `You will get up in ${secs(Math.max(1, (g.up - this.st.tick) / 20))}, unless they burn the body first. Until then you look as dead as anybody.`))); return; }
    document.body.classList.toggle('dead', d === 2); document.body.classList.toggle('crit', d === 1); this.card('mortal'); if (!d) return; this.close(); buzz([60, 40, 120]);
    if (d === 1) {
      const say = h('input', { maxLength: 30, placeholder: 'Last words', 'aria-label': 'Last words' });
      this.card('mortal', h('div', {}, h('b', {}, 'You are dying'), h('p', {}, 'You cannot move. Whisper one last thing, or hold on: someone may still reach you.'), h('div', { class: 'row' }, say, h('button', { class: 'pill warn', onclick: () => { this.send({ t: 'last', text: say.value }); } }, 'Give up'))));
    } else this.card('mortal', h('div', {}, h('b', {}, 'You are dead'), h('p', {}, 'You can stay with your body in case someone brings you back, or start again as somebody new. Only the dead hear you now.'), h('div', { class: 'row' }, h('button', { class: 'pill', onclick: () => { this.card('mortal'); this.ghost(); } }, 'Stay'), g?.l.some((q) => q[0] === 'stasis') ? h('button', { class: 'main', onclick: () => { buzz(20); this.send({ t: 'power', s: 'stasis' }); } }, 'Regenerate') : null, h('button', { class: g ? 'pill' : 'main', onclick: () => this.ask({ t: 'rejoin' }) }, 'New crew member'), h('button', { class: 'pill take', hidden: !this.shift.ship.free?.length, onclick: () => { this.card('mortal'); this.ghost(); this.come(); } }, 'Come back as…'))));
  }
  laws: [string, string][] = [];
  setLaws(l: [string, string][]) { const was = this.laws; this.laws = l; if (this.sheet === 'laws') this.refresh(); else if (was.length && JSON.stringify(was) !== JSON.stringify(l)) { buzz([40, 60, 40]); this.open('laws'); } }
  private drawLaws() { this.frame('Your laws', h('ol', { class: 'laws' }, this.laws.map(([n, t]) => h('li', { class: n === '?' ? 'odd' : '' }, h('i', {}, n), h('span', {}, t)))), h('div', { class: 'row' }, h('button', { class: 'pill', onclick: () => { this.close(); this.send({ t: 'laws' }); } }, 'Say them aloud'), h('button', { class: 'pill', onclick: () => { this.close(); this.send({ t: 'laws', ch: 'Common' }); } }, 'Say them on the radio')), h('p', { class: 'hint' }, 'Follow them in this order. A law that breaks one above it does not count.')); }
  /** Where the AI can look: a room, or somebody on camera. */
  private drawWatch() {
    const go = (o: object) => () => { buzz(8); this.close(); this.send({ t: 'eye', ...o }); }, rooms = MAP.areas.map((a, i) => ({ a, i })).filter(({ a }) => a.name && !a.maint).sort((p, q) => p.a.name.localeCompare(q.a.name));
    const mid = (i: number) => { let x = 0, y = 0, n = 0; for (let k = 0; k < MAP.area.length; k++) if (MAP.area[k] === i + 1) { x += (k % MAP.w) + 0.5; y += Math.floor(k / MAP.w) + 0.5; n++; } return n ? { x: x / n, y: y / n } : {}; };
    this.frame('Look at', h('h3', {}, 'People'), h('div', { class: 'joblist' }, this.crew.filter((c) => c.n !== this.name).map((c) => h('button', { onclick: go({ who: c.n }) }, c.n, h('small', {}, JOB[c.j]?.name ?? c.j)))), h('h3', {}, 'Rooms'), h('div', { class: 'joblist' }, rooms.map(({ a, i }) => h('button', { onclick: () => go(mid(i))() }, a.name))));
  }
  private shelf = 'Ready';
  /** Everything that can be made by hand: first what could be made this minute, then the whole book. */
  private drawBuild() {
    interface Row { id: string; name: string; icon: string; cost: string; tile: boolean; ok: boolean; cat: string }
    const make = (this.mine.make ?? []) as { id: string; name: string; icon: string; cost: [string, number][]; tile: boolean }[], can = new Set<string>(this.mine.can ?? []);
    const held: Row[] = make.map((r) => ({ id: r.id, name: r.name, icon: r.icon, cost: r.cost.map(([n, c]) => some(c, n)).join(', '), tile: r.tile, ok: true, cat: /^(pipe|fit)-/.test(r.id) ? 'Pipes' : 'Building' }));
    const cost = (r: (typeof CRAFTS)[number]) => { const n = new Map<string, [number, number]>(); for (const s of r.steps) { const k = s.mat ? MATERIALS[s.mat].name : s.tag ? s.name! : TOOL[s.tool!] ?? s.tool!, v = n.get(k) ?? [0, s.mat ? 0 : s.tag ? 1 : 2]; v[0] += s.mat ? s.n! : 1; n.set(k, v); } return [...n].map(([k, [v, kind]]) => (kind === 2 ? k : some(v, k, kind === 1))).join(', '); };
    const rows = [...held, ...CRAFTS.map((r) => ({ id: r.id, name: `${PROTOS[r.made].name}${r.count ? ` (${r.count})` : ''}`, icon: r.made, cost: cost(r), tile: !!r.tile, ok: can.has(r.id), cat: r.cat }))], cats = ['Ready', ...new Set(rows.map((r) => r.cat))]; if (!cats.includes(this.shelf)) this.shelf = 'Ready';
    const list = rows.filter((r) => (this.shelf === 'Ready' ? r.ok : r.cat === this.shelf)), all = (l: Row[]) => h('div', { class: 'vend' }, l.map((r) => h('button', { class: r.ok ? '' : 'dim', onclick: () => { buzz(10); if (r.tile && r.ok) { this.close(); this.place2(r.id); } else this.send({ t: 'build', id: r.id, x: this.st.x, y: this.st.y }); } }, icon(r.icon), h('span', {}, r.name), h('em', {}, r.cost))));
    this.frame('Build and craft', h('div', { class: 'chips' }, cats.map((c) => h('button', { class: c === this.shelf ? 'on' : '', onclick: () => { buzz(6); this.shelf = c; this.refresh(); } }, c))), ...(this.shelf === 'Ready' ? [...new Set(list.map((r) => r.cat))].flatMap((c) => [h('h3', {}, c), all(list.filter((r) => r.cat === c))]) : [all(list)]),
      h('p', { class: 'hint' }, this.shelf !== 'Ready' ? 'What you need can be in your hands, your bag, or on the floor beside you.' : list.length ? 'To take something apart or mend it, hold the right tool and tap it.' : 'Nothing yet. Pick up steel, wood, cloth or glass, or stand next to some.'));
  }

  // ---- hands ---------------------------------------------------------------------
  setInv(m: Inv) {
    const had = this.inv.hands[this.inv.active]?.id;
    this.inv = m; this.drawHands();
    if (this.throwing && had !== m.hands[m.active]?.id) this.setThrow(false);
    if (this.sheet === 'bag') this.refresh();
    if (this.sheet === 'chat') this.drawChat(false); if (pc) this.chips();
  }
  private item(i: ItemView, big = false) { return h('div', { class: `item${big ? ' big' : ''}${this.picked?.id === i.id ? ' picked' : ''}${i.on ? ' lit' : ''}`, 'data-item': i.id, title: i.n }, icon(i.p), i.c ? h('em', {}, i.c) : null); }
  private cell(s: string, name: string) { const it = this.inv.slots[s]; return h('div', { class: `cell${it && this.ui?.id === it.id ? ' shown' : ''}`, 'data-drop': `slot:${s}`, role: 'button', tabIndex: 0, title: it ? '' : name, 'aria-label': `${name}: ${it?.n ?? 'empty'}` }, it ? this.item(it) : glyph(s.replace(/\d/, ''))); }
  private drawHands() {
    const { active, hands, pull, slots } = this.inv, both = !pull && !!PROTOS[hands[active]?.p ?? '']?.grip;
    $('#hands').replaceChildren(h('div', { id: 'held', class: this.gun ? 'gun' : '' }, this.gun ? `${this.gun[0]} of ${this.gun[1]}` : pull ? `Pulling ${pull}` : hands[active]?.n ?? ''),
      ...[1, 0].map((i) => h('div', { class: `cell hand${active === i ? ' active' : both ? ' both' : ''}`, 'data-drop': `hand:${i}`, 'data-hand': i, role: 'button', tabIndex: 0, 'aria-label': `${i ? 'Left' : 'Right'} hand: ${hands[i]?.n ?? 'empty'}` }, hands[i]?.p === 'Stump' ? h('span', { class: 'lost' }, 'Gone') : hands[i] ? this.item(hands[i]!, true) : h('span', {}, both && active !== i ? 'Both hands' : i ? 'L' : 'R'))));
    $('#b-bag').replaceChildren(slots.back ? icon(slots.back.p) : glyph('bag')); $('#belt').replaceChildren(this.cell('belt', 'Belt')); $('#pockets').replaceChildren(this.cell('pocket1', 'Left pocket'), this.cell('pocket2', 'Right pocket')); if (pc) $('#worn').replaceChildren(...SLOT_NAMES.filter(([s]) => !/belt|pocket|back/.test(s) && (s !== 'suitstorage' || slots.outer)).map(([s, n]) => this.cell(s, n)));
    const full = !!hands[active] && hands[active]!.p !== 'Stump', tug = !full && !!pull;
    $('#acts').classList.toggle('none', !full && !tug); for (const b of ['#b-use', '#b-throw', '#b-stow']) $<HTMLButtonElement>(b).disabled = !full;
    $('#b-drop').setAttribute('aria-label', tug ? 'Let go' : 'Drop'); $('#b-stow').hidden = !this.home();
  }
  /** Where things go when put away: the bag, or the belt for want of one. */
  private home() { const { back, belt } = this.inv.slots; return back?.s ? back : belt?.s ? belt : null; }
  /** E on a keyboard: wear it if it can be worn, put it away if not, or take the last thing out of the bag. */
  equip() { const i = this.inv.hands[this.inv.active], { slots } = this.inv; if (!i) return this.openBag(); const c = PROTOS[i.p]?.clothing as { slots?: string[]; quickEquip?: boolean } | undefined, free = c?.quickEquip !== false && (c?.slots ?? []).some((s) => (s === 'pocket' ? !slots.pocket1 || !slots.pocket2 : s === 'suitstorage' ? !!slots.outer && !slots[s] : !slots[s])); if (free || !this.home()) this.send({ t: 'verb', id: i.id, v: 'wear' }); else this.stow(); }
  private stow() { const to = this.home(); if (to && this.inv.hands[this.inv.active]) this.send({ t: 'verb', id: to.id, v: 'stash' }); }
  private dropped = -1e9;
  /** A tap on the bar: put on or put in what is in hand, or take out what is there. */
  slot(s: string) {
    const it = this.inv.slots[s], { hands, active } = this.inv, held = hands[active];
    if (held && it?.s) this.send({ t: 'verb', id: it.id, v: 'stash' }); else if (held && !it) this.send({ t: 'move', id: held.id, to: { k: 'slot', s } });
    else if (it?.s) this.send({ t: 'verb', id: it.id, v: 'openBag' }); else if (it) { const i = !held ? active : !hands[1 - active] ? 1 - active : -1; if (i < 0) this.toast('Both hands are full.'); else this.send({ t: 'move', id: it.id, to: { k: 'hand', i } }); }
    else this.toast(s === 'belt' ? 'No belt on.' : /pocket/.test(s) ? 'Nothing in that pocket.' : 'You are not wearing anything there.');
  }
  private drop() { this.send({ t: 'drop' }); }
  setThrow(on: boolean) { this.throwing = on; if (on && this.casting) this.cast(''); $('#b-throw').classList.toggle('on', on); this.onThrow(on); document.querySelector('#toasts .aim')?.remove(); if (on) this.toast('Tap where to throw it.', 'aim'); }

  // ---- dragging, and tapping instead of dragging --------------------------------------
  private find(id: number): ItemView | null { return [...this.inv.hands, ...Object.values(this.inv.slots), ...(this.ui?.items ?? [])].find((i) => i?.id === id) ?? null; }
  private place(spec: string): object | null { const [k, v] = spec.split(':'); return k === 'hand' ? { k, i: Number(v) } : k === 'slot' ? { k, s: v } : k === 'store' ? { k, id: Number(v) } : null; }
  private move(i: ItemView, spec: string) { const to = this.place(spec); if (to) { buzz(10); this.send({ t: 'move', id: i.id, to }); } this.pickItem(null); }
  private pickItem(i: ItemView | null) { this.picked = i; if (this.sheet === 'bag') { this.drawBag(); this.drawHands(); } }

  private grab(e: PointerEvent) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-item],[data-drop]'); if (!el || e.button > 0) return;
    const itemEl = (e.target as HTMLElement).closest<HTMLElement>('[data-item]'), it = itemEl ? this.find(Number(itemEl.dataset.item)) : null;
    e.preventDefault(); if (pc && e.shiftKey && it) return this.ask({ t: 'examine', id: it.id });
    const x0 = e.clientX, y0 = e.clientY; let ghost: HTMLElement | null = null, over: Element | null = null, held = false, done = false;
    // A mouse has its right button for this. For a finger, let any movement still waiting for a slow frame arrive first.
    const timer = it && e.pointerType !== 'mouse' ? setTimeout(() => requestAnimationFrame(() => { if (ghost || done) return; held = true; buzz(15); this.askVerbs(x0, y0, it.id); }), 420) : 0;
    const spot = (ev: PointerEvent) => { if (ghost) ghost.style.display = 'none'; const t = document.elementFromPoint(ev.clientX, ev.clientY); if (ghost) ghost.style.display = ''; return t; };
    const mv = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId || held) return;
      if (!ghost && it && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 9) { clearTimeout(timer); ghost = h('div', { id: 'ghost' }, icon(it.p)); document.body.append(ghost); itemEl!.classList.add('gone'); }
      if (!ghost) return;
      ghost.style.transform = `translate(${ev.clientX}px,${ev.clientY}px)`;
      const o = spot(ev)?.closest('[data-drop]') ?? null; if (o !== over) { over?.classList.remove('over'); over = o; over?.classList.add('over'); }
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      done = true; clearTimeout(timer); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      over?.classList.remove('over'); itemEl?.classList.remove('gone');
      if (ghost && it) { this.dropped = performance.now();
        const t = ev.type === 'pointerup' ? spot(ev) : null; ghost.remove();
        const d = t?.closest<HTMLElement>('[data-drop]');
        if (d) this.move(it, d.dataset.drop!); else if (t?.tagName === 'CANVAS' && !t.closest('#sheet')) { const [x, y] = this.worldDrop(ev.clientX, ev.clientY); this.send({ t: 'move', id: it.id, to: { k: 'floor', x, y } }); }
        return;
      }
      if (held || ev.type !== 'pointerup') return;
      const spec = el.closest<HTMLElement>('[data-drop]')?.dataset.drop, hand = el.closest<HTMLElement>('[data-hand]')?.dataset.hand;
      if (this.picked && spec && this.picked.id !== it?.id) { this.dropped = performance.now(); return this.move(this.picked, spec); }
      if (el.closest('#b-bag')) return; buzz(6);
      if (spec?.startsWith('slot:') && this.sheet !== 'bag' && el.closest('#bar,#worn')) return this.slot(spec.slice(5));
      if (hand != null) { if (Number(hand) !== this.inv.active) this.send({ t: 'hand', i: Number(hand) }); else if (it && this.sheet === 'bag') this.pickItem(this.picked?.id === it.id ? null : it); else if (it) this.send({ t: 'use' }); return; }
      if (it) this.pickItem(this.picked?.id === it.id ? null : it);
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  askVerbs: (x: number, y: number, id: number) => void = () => {};

  // ---- sheets --------------------------------------------------------------------------
  toggle(k: string) { if (this.sheet === k) this.close(); else this.open(k); }
  open(k: string) {
    if (pc && k === 'chat') { this.say(); return; }
    if (this.sheet === 'panel' || this.sheet === 'bag') { if (this.ui) this.send({ t: 'close' }); this.ui = null; }
    if ((k === 'build') !== (this.sheet === 'build')) this.send({ t: 'bench', on: k === 'build' }); if (k === 'build') this.shelf = 'Ready';
    this.sheet = k; this.view = ''; this.picked = null; $('#sheet').hidden = false; $('#sheet').className = k; document.body.dataset.sheet = k; this.draw(); this.onSheet($('#sheet').offsetHeight); this.closeRadial();
  }
  close(tell = true) {
    if (!this.sheet) return;
    if (tell && this.ui) this.send({ t: 'close' }); if (this.sheet === 'build') this.send({ t: 'bench', on: false });
    if (!pc) this.partner = ''; this.ui = null; this.sheet = ''; this.view = ''; this.pressing = false; this.picked = null; $('#sheet').hidden = true; delete document.body.dataset.sheet; this.onSheet(0); (document.activeElement as HTMLElement)?.blur?.();
  }
  /** The dead may look over anybody's shoulder. */
  private ghost() {
    const go = (d: number) => () => { buzz(8); this.ask({ t: 'watch', d }); };
    this.card('ghost-bar', h('button', { class: 'round flat', 'aria-label': 'Watch the one before', onclick: go(-1) }, '‹'), h('p', {}, h('b', { id: 'watched' }, 'Your body'), h('small', {}, 'Watching')), h('button', { class: 'round flat', 'aria-label': 'Watch the next one', onclick: go(1) }, '›'), h('button', { class: 'main', onclick: () => this.ask({ t: 'rejoin' }) }, 'New crew'), h('button', { id: 'b-take', class: 'main take', hidden: !this.shift.ship.free?.length, onclick: () => this.come() }, 'Come back as…')); this.menuOf = '';
  }
  private menuOf = '';
  /** What one of the dead could be instead. */
  private come() {
    const l = this.shift.ship.free ?? []; this.menuOf = JSON.stringify(l); if (!l.length) return this.card('come');
    this.card('come', h('div', {}, h('b', {}, 'Come back as'), h('p', {}, 'What you knew before is behind you.'), h('div', { class: 'kinds roles' }, l.map(([k, n, what, c]) => h('button', { onclick: () => { buzz(12); this.card('come'); this.ask({ t: 'take', k }); } }, k === 'borg' || k === 'xeno' || k === 'derelict' ? portrait(personLayers({ n: '', c: k === 'xeno' ? 'xenoborg_heavy' : 'robot', ...(k === 'derelict' && { wn: 1 }) } as Person)) : KIND[k] ? portrait(stranger(k)) : portrait(personLayers({ n: '', bt: k } as Person)), h('b', {}, n[0].toUpperCase() + n.slice(1), c > 1 ? h('i', {}, ` ×${c}`) : null), h('small', {}, what)))), h('button', { class: 'pill', onclick: () => this.card('come') }, 'Not now')));
  }
  watching(name = '') { for (const t of document.querySelectorAll<HTMLElement>('.take')) t.hidden = !this.shift.ship.free?.length; if (this.menuOf && document.querySelector('#come') && this.menuOf !== JSON.stringify(this.shift.ship.free ?? [])) this.come(); const e = document.querySelector('#watched'); if (e) e.textContent = name || 'Your body'; }
  texts = new Texts();
  /** The count on the PDA button. */
  private told() { const n = this.sheet === 'pda' && this.tab === 'Messages' ? this.texts.read() : this.texts.unread(); for (const b of [$('#b-pda'), $('#d-Messages')]) if (n) b.dataset.n = String(n); else delete b.dataset.n; }
  gotTexts(m: any) { this.texts.set(m); if (this.sheet === 'pda' && this.tab === 'Messages') this.refresh(); this.told(); }
  boardChanged() { if (this.sheet === 'pda' && this.tab === 'Board') this.refresh(); }
  newRole() { for (const b of ['#b-pda', '#d-Job']) $(b).classList.toggle('secret', !!this.shift.role); if (this.sheet === 'pda' && this.tab === 'Job') this.refresh(); }
  /** The call comes: you are one of them. */
  hired() {
    const s = this.shift.role?.side, v = KIND[this.shift.role?.k ?? ''], orders = !!this.shift.role?.goals.length; buzz([30, 80, 30, 80, 200]); this.close(); this.card('ghost-bar');
    this.card('hired', h('div', {}, h('b', {}, s ? SIDES[s.k].call : v ? v.call : 'The Undersigned have a job for you'), h('p', {}, s ? s.text : v ? v.text : 'You are a traitor. Your orders and a shop are in your PDA, and only you can see them.'), h('div', { class: 'row' }, h('button', { class: 'main', onclick: () => { this.card('hired'); this.tab = 'Job'; this.open('pda'); } }, v && this.shift.role?.shop.length ? 'Choose what you need' : (s || v) && !orders ? 'Read more' : 'Read the orders'), h('button', { class: 'pill', onclick: () => this.card('hired') }, 'Later'))));
  }
  private frame(title: Node | string, ...body: (Node | string | null)[]) {
    const box = $('#sheet'), view = [this.sheet, this.ui?.id, this.sheet === 'pda' && this.tab].join(), same = view === this.view && !!box.firstChild; this.view = view;
    const kids = [h('header', {}, h('h2', {}, title), h('button', { class: 'round flat', 'aria-label': 'Close', onclick: () => this.close() }, glyph('close'))), h('div', { class: 'body' }, ...body)]; if (same && this.sheet !== 'chat') redo(box, ...kids); else box.replaceChildren(...kids);
  }
  private draw() { ({ bag: () => this.drawBag(), chat: () => this.drawChat(true), pda: () => this.drawPda(), menu: () => this.drawMenu(), panel: () => this.drawPanel(), guide: () => this.drawGuide(), build: () => this.drawBuild(), laws: () => this.drawLaws(), watch: () => this.drawWatch() } as Record<string, () => void>)[this.sheet]?.(); }

  openBag() {
    if (this.sheet === 'bag') return this.close();
    const b = this.inv.slots.back ?? this.inv.hands.find((i) => i?.s) ?? this.inv.slots.belt; if (pc && !b?.s && !this.mine.si) return this.toast('You have no bag.');
    this.open('bag');
    if (b?.s) this.send({ t: 'verb', id: b.id, v: 'openBag' });
  }
  setPanel(m: any) {
    if (!m.id) { if (this.ui) { this.ui = null; if (this.sheet === 'panel') this.close(false); else if (this.sheet === 'bag') this.refresh(); } return; }
    const fresh = this.ui?.id !== m.id; this.ui = m;
    if (m.kind === 'bag') { if (this.sheet === 'bag') this.refresh(); else { this.sheet = ''; this.open2('bag', m); } }
    else if (m.kind === 'pda') { this.ui = null; this.send({ t: 'close' }); this.open('pda'); }
    else if (fresh || this.sheet !== 'panel') this.open2('panel', m); else this.refresh();
  }
  private pressing = false; private stale = false; private rolled = -1e9; private view = '';
  /** Draws the open sheet again because the station changed, but never under a finger, a rolling list or somebody typing. */
  private refresh() {
    const f = document.activeElement, busy = this.pressing || performance.now() - this.rolled < 180 || (!!f && /INPUT|TEXTAREA/.test(f.tagName) && $('#sheet').contains(f));
    if (!busy) return this.draw(); if (this.stale) return; this.stale = true;
    setTimeout(() => { this.stale = false; if (this.sheet) this.refresh(); }, 90);
  }
  private open2(k: string, m: any) { this.ui = null; this.open(k); this.ui = m; this.draw(); this.onSheet($('#sheet').offsetHeight); }

  private drawBag() {
    const u = this.ui?.kind === 'bag' ? this.ui : null, kids: (Node | null)[] = [];
    if (u) {
      const [w, hh] = gridSize(u.grid), wide = Math.min($('#sheet').clientWidth || innerWidth, 460) - 28, c = Math.floor(Math.min(pc ? 46 : innerHeight < 500 ? Math.max(29, Math.min(36, (innerHeight - 212) / hh)) : innerHeight < 700 ? 34 : 46, wide / w));
      const grid = h('div', { class: 'grid', 'data-drop': `store:${u.id}`, style: { width: `${w * c}px`, height: `${hh * c}px` } });
      for (const [a, b, x, y] of u.grid) for (let j = b; j <= y; j++) for (let i = a; i <= x; i++) grid.append(h('i', { style: { left: `${i * c}px`, top: `${j * c}px`, width: `${c - 2}px`, height: `${c - 2}px` } }));
      for (const it of u.items as Required<ItemView>[]) {
        const sh = cells(shapeOf(PROTOS[it.p]), it.r), mw = Math.max(...sh.map((p) => p[0])) + 1, mh = Math.max(...sh.map((p) => p[1])) + 1;
        const el = this.item(it); Object.assign(el.style, { left: `${it.x * c}px`, top: `${it.y * c}px`, width: `${mw * c - 2}px`, height: `${mh * c - 2}px` });
        for (const [x, y] of sh) el.prepend(h('b', { style: { left: `${x * c}px`, top: `${y * c}px`, width: `${c - 2}px`, height: `${c - 2}px` } }));
        const pic = el.querySelector('canvas')!, size = Math.min(Math.max(mw, mh) * c, 72); Object.assign(pic.style, { width: `${size}px`, height: `${size}px`, transform: `translate(-50%,-50%) rotate(${it.r * 90}deg)` });
        grid.append(el);
      }
      kids.push(grid);
    }
    kids.push(this.actionRow());
    const worn = h('div', { class: 'worn' }, SLOT_NAMES.filter(([s]) => !/belt|pocket/.test(s) && (s !== 'suitstorage' || this.inv.slots.outer)).map(([s, n]) => { const it = this.inv.slots[s]; return h('div', { class: `slot${it && u?.id === it.id ? ' shown' : ''}`, 'data-drop': `slot:${s}`, role: 'button', 'aria-label': `${n}: ${it?.n ?? 'empty'}` }, it ? this.item(it) : glyph(s), h('span', {}, n)); }));
    if (!this.mine.si && !this.picked) kids.push(h('button', { class: 'pill', onclick: () => { buzz(8); this.open('build'); } }, 'Build and craft')); if (!this.mine.si && !pc) kids.push(worn);
    this.frame(this.mine.si ? 'Built-in tools' : u ? u.n : 'What you are wearing', ...kids);
  }
  private actionRow() {
    const i = this.picked;
    if (!i) return h('p', { class: 'hint' }, 'Tap an item, then tap where it goes. Or drag it.');
    const go = (n: string, fn: () => void) => h('button', { class: 'pill', onclick: () => { fn(); this.pickItem(null); } }, n), free = this.inv.hands.findIndex((x) => !x);
    const v = (id: string) => () => this.send({ t: 'verb', id: i.id, v: id }), held = this.inv.hands.some((x) => x?.id === i.id), def = PROTOS[i.p];
    return h('div', { class: 'row' }, h('b', { class: 'hint' }, i.n),
      !held && free >= 0 && go('Take', () => this.move(i, `hand:${free}`)), held && def?.clothing && go('Wear', v('wear')), held && !i.eat && !def?.clothing && this.inv.hands[this.inv.active]?.id === i.id && go('Use', () => this.send({ t: 'use' })), i.s && this.ui?.id !== i.id && go('Open', v('openBag')), def?.hood && this.inv.slots.outer?.id === i.id && go(this.inv.slots.head ? 'Lower helmet' : 'Raise helmet', v('hood')), def?.light?.toggle && go(i.on ? 'Turn off' : 'Turn on', v('toggle')),
      this.inv.slots.jumpsuit?.id === i.id && go('Suit sensors', v('sensor')),
      i.eat && go(i.eat === 2 ? 'Drink' : 'Eat', v('eat')),
      go('Drop', () => this.send({ t: 'move', id: i.id, to: { k: 'floor', x: this.st.x, y: this.st.y } })), go('Examine', () => this.ask({ t: 'examine', id: i.id })));
  }
  ask: (m: object) => void = () => {};

  private drawPanel() {
    const u = this.ui; if (!u) return;
    const set = (what: string, v?: number) => () => { buzz(10); this.send({ t: 'set', id: u.id, do: what, v }); };
    const sw = (label: string, on: boolean, what: string, a = 'On', b = 'Off') => h('div', { class: 'ctl' }, h('span', {}, label), h('button', { class: `pill switch${on ? ' lit' : ''}`, role: 'switch', 'aria-checked': on, onclick: set(what) }, on ? a : b));
    const bar = (label: string, pct: number, text: string, bad = false) => h('div', { class: `bar${bad ? ' bad' : ''}` }, h('span', {}, label), h('b', {}, text), h('i', {}, h('em', { style: { width: `${Math.max(0, Math.min(100, pct))}%` } })));
    const step = (label: string, val: string, what: string, lo: number, hi: number) => h('div', { class: 'ctl' }, h('span', {}, label), h('div', { class: 'step' }, h('button', { class: 'round', 'aria-label': `Less ${label}`, onclick: set(what, lo) }, '−'), h('b', {}, val), h('button', { class: 'round', 'aria-label': `More ${label}`, onclick: set(what, hi) }, '+')));
    const kw = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)} kW` : `${n} W`), air = () => h('div', { class: 'read' }, h('p', { class: u.bad ? 'bad' : '' }, h('b', {}, `${u.kpa} kPa`), h('b', {}, `${u.c} °C`), h('span', {}, u.bad ? 'Danger' : 'Safe')), h('ul', {}, (u.mix as [string, number][]).map(([g, v]) => h('li', {}, h('span', {}, g), h('b', {}, `${v}%`)))));
    if (u.kind === 'book') return this.frame(u.n[0].toUpperCase() + u.n.slice(1), guidebook(u.page, this.job));
    if (this.shift.panel(u, (t, ...b) => this.frame(t, ...(b.filter(Boolean) as Node[])), this.send, () => this.drawPanel(), this.now())) return;
    if (raidPanel(u, (t, ...b) => this.frame(t, ...(b.flat(3).filter(Boolean) as Node[])), this.send, () => this.drawPanel())) return;
    if (deskPanel(u, (t, ...b) => this.frame(t, ...(b.flat().filter(Boolean) as Node[])), this.send, () => this.map())) return;
    if (gamePanel(u, (t, ...b) => this.frame(t, ...(b.flat().filter(Boolean) as Node[])), this.send, () => this.drawPanel())) return;
    if (labPanel(u, (t, ...b) => this.frame(t, ...(b.flat().filter(Boolean) as Node[])), this.send, () => this.drawPanel())) return;
    if (u.kind === 'apc') this.frame(`${u.area} power`, bar('Battery', u.pct, `${u.pct}%`, u.pct < 20), sw('Breaker', u.on, 'breaker'), h('p', { class: 'hint' }, `Using ${kw(u.load)}. ${['No power is coming in.', 'Not enough power is coming in.', 'Main power is good.'][u.main]}`));
    else if (u.kind === 'smes') this.frame(u.n, bar('Charge', u.pct, `${u.pct}%`, u.pct < 20), sw('Charging', u.in, 'in'), sw('Output', u.out, 'out'), step('Charge rate', kw(u.rate), 'rate', u.rate - 10000, u.rate + 10000), h('p', { class: 'hint' }, `${kw(u.got)} in, ${kw(u.load)} out.`));
    else if (u.kind === 'sub') this.frame(u.n, bar('Charge', u.pct, `${u.pct}%`, u.pct < 20), h('p', { class: 'hint' }, `Supplying ${kw(u.load)}.`));
    else if (u.kind === 'ame') this.frame('Antimatter engine', bar('Fuel', u.fuel, `${u.fuel}%`, u.fuel < 20), sw('Injection', u.on, 'on'), step('Injection amount', String(u.level), 'level', u.level - 1, u.level + 1), h('p', { class: 'hint' }, `Making ${kw(u.power)}. ${u.fuel ? '' : 'Put in a new fuel jar.'}`));
    else if (u.kind === 'alarm') this.frame(`${u.area} air`, air(), h('div', { class: 'chips' }, ['Filter', 'Refill', 'Drain', 'Off'].map((n, i) => h('button', { class: u.mode === i ? 'on' : '', onclick: set('mode', i) }, n))), h('p', { class: 'hint' }, !u.vents ? 'No vents in this room.' : u.locked ? 'Vents have shut themselves: pressure is too low. Mend the leak, then choose Refill.' : ['Vents hold normal pressure and scrubbers clean the air.', 'Vents push air in even at low pressure.', 'Scrubbers are drawing everything out.', 'Vents and scrubbers are off.'][u.mode]));
    else if (u.kind === 'gas') this.frame(u.n, air());
    else if (u.kind === 'can') this.frame(u.n, bar('Pressure', Math.min(100, u.kpa / 45), `${u.kpa} kPa`), sw('Valve', u.open, 'valve', 'Open', 'Shut'), step('Release to', `${u.rate} kPa`, 'rate', u.rate - 50, u.rate + 50), h('p', { class: 'hint' }, (u.mix as [string, number][]).map(([g, v]) => `${v}% ${g}`).join(', ')));
    else if (u.kind === 'scan') this.frame(u.n, h('div', { class: 'read' }, h('p', { class: u.state ? 'bad' : '' }, h('b', {}, ['Alive', 'Critical', 'Dead'][u.state]), h('b', {}, `${u.total} damage`)), h('ul', {}, (u.dmg as [string, number][]).sort((a, b) => b[1] - a[1]).map(([k, v]) => h('li', {}, h('span', {}, k), h('b', {}, v))), ...((u.sore ?? []) as string[]).map((k) => h('li', { class: 'bad' }, h('span', {}, k), h('b', {}, /^(Failed|Missing) /.test(k) ? 'Replace' : 'Surgery'))), ...((u.gone ?? []) as string[]).map((k) => h('li', { class: 'bad' }, h('span', {}, k[0].toUpperCase() + k.slice(1)), h('b', {}, 'Missing'))), u.ill && h('li', { class: 'bad' }, h('span', {}, u.ill[0]), h('b', {}, u.ill[1] || 'Swab it')), h('li', {}, h('span', {}, 'Blood'), h('b', {}, `${u.blood}%`)), h('li', {}, h('span', {}, 'Bleeding'), h('b', {}, u.bleed || 'No')), h('li', {}, h('span', {}, 'Temperature'), h('b', {}, `${u.temp} °C`)))));
    else if (u.kind === 'vend') {
      this.frame(u.n, h('div', { class: 'vend' }, (u.stock as [string, number][]).map(([p, n]) => h('button', { disabled: !n, onclick: () => { buzz(10); this.send({ t: 'vend', id: u.id, item: p }); } }, icon(p), h('span', {}, PROTOS[p]?.name ?? p), h('em', {}, n || 'Sold out')))));
    } else if (u.kind === 'fridge') {
      this.frame(u.n, u.stock.length ? h('div', { class: 'vend' }, (u.stock as [string, number][]).map(([p, n]) => h('button', { onclick: () => { buzz(10); this.send({ t: 'set', id: u.id, do: p }); } }, icon(p.split('|')[0]), h('span', {}, p.split('|')[1] ?? PROTOS[p]?.name ?? p), h('em', {}, n)))) : h('p', { class: 'hint' }, 'It is empty. Tap it holding food or medicine to put some in.'));
    } else if (u.kind === 'taps') {
      const cup = this.inv.hands[this.inv.active], room = cup && PROTOS[cup.p]?.soln;
      this.frame(u.n, h('p', { class: 'hint' }, !u.power ? 'It has no power.' : room ? `Pouring into the ${cup.n}, ${u.lab ? amount() : 10} units a tap.` : `Hold a ${u.lab ? 'beaker' : 'glass or jug'} to fill it.`), u.lab ? amounts(() => this.drawPanel()) : null, h('div', { class: 'taps' }, (u.taps as [string, string, string, number][]).map(([k, n, c, left]) => h('button', { disabled: left < 1 || !room || !u.power, onclick: set(k, u.lab ? amount() : 10) }, h('i', { style: { background: c } }), h('span', {}, n), h('em', {}, left)))), u.lab ? book() : null);
    } else if (u.kind === 'oven') {
      const all = u.items as string[], held = this.inv.hands.filter(Boolean).map((i) => i!.p), have = new Set([...all, ...held]), book = KITCHEN.recipes.filter((r) => (!r.only || u.book?.includes(r.id)) && Object.keys(r.solids).some((k) => have.has(k)));
      const need = (r: (typeof book)[number]) => [...Object.entries(r.stacks ?? {}).map(([k, n]) => `${n} ${k.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()}`), ...Object.entries(r.solids).map(([k, n]) => `${n > 1 ? `${n} ` : ''}${PROTOS[k]?.name ?? k}`), ...Object.entries(r.reagents).map(([k, n]) => `${n}u ${KITCHEN.reagents[k]?.name ?? k}`)].join(', ');
      this.frame(u.n, u.power ? null : h('p', { class: 'hint' }, 'It has no power.'), h('div', { class: 'row oven' }, all.length ? all.map((p) => icon(p)) : h('span', { class: 'hint' }, 'Empty. Tap it holding something to put it in.')),
        u.busy ? h('p', { class: 'hint' }, `Working: ${u.busy} s left.`) : u.makes ? h('p', {}, `Will make ${u.makes[1] > 1 ? `${u.makes[1]} × ` : ''}${PROTOS[u.makes[0]]?.name}.`) : null,
        h('div', { class: 'row' }, u.grind ? [h('button', { class: 'pill', disabled: !!u.busy || !all.length, onclick: set('grind') }, 'Grind'), h('button', { class: 'pill', disabled: !!u.busy || !all.length, onclick: set('juice') }, 'Juice')] : h('button', { class: 'pill lit', disabled: !!u.busy || !all.length, onclick: set('start') }, u.spin ? (u.spin === 'Centrifuge' ? 'Spin' : 'Run the current') : 'Cook'), h('button', { class: 'pill', disabled: !!u.busy || !all.length, onclick: set('eject') }, 'Take all out')),
        u.spin ? h('p', { class: 'hint' }, u.spin === 'Centrifuge' ? 'Ten seconds of spinning pulls some mixtures apart. The recipe book says which.' : 'Ten seconds of current splits some liquids into what they are made of.') : null, u.grind || u.spin ? null : h('details', { class: 'book', open: !all.length }, h('summary', {}, book.length ? `Recipes using what you have (${book.length})` : 'All recipes'), h('ul', {}, (book.length ? book : KITCHEN.recipes).map((r) => h('li', {}, icon(r.to), h('span', {}, h('b', {}, PROTOS[r.to]?.name ?? r.to), h('small', {}, need(r))))))));
    } else if (u.kind === 'paper') {
      const pen = this.inv.hands.some((i) => i && /Pen/.test(i.p)), ta = h('textarea', { value: u.text, readOnly: !pen, maxLength: 1200, placeholder: pen ? 'Write here' : 'Nothing written. Hold a pen to write.', 'aria-label': 'Paper' });
      this.frame(u.n, ta, pen ? h('button', { class: 'main', onclick: () => { this.send({ t: 'write', id: u.id, text: ta.value }); this.close(); } }, 'Done writing') : null);
    }
  }

  // ---- talking ---------------------------------------------------------------------------
  chat(m: any, live = true) {
    m.at = performance.now(); this.lines.push(m); if (this.lines.length > 120) this.lines.shift();
    // Voices too far off to make out stay in the log, not across the view.
    if (m.ch === 'announce' && live) this.shift.announce(m);
    if (pc) { this.log(m); this.answers(); return; }
    const text = String(m.x ?? ''), lost = (text.match(/~/g)?.length ?? 0) > text.replace(/\s/g, '').length * 0.35;
    if (live && !lost && m.ch !== 'announce') {
      const f = $('#feed'), el = this.chatLine(m); f.append(el); while (f.children.length > 5) f.firstChild!.remove();
      setTimeout(() => { el.classList.add('old'); setTimeout(() => el.remove(), 700); }, 9000);
      if (this.sheet !== 'chat' && m.id !== this.st.me && m.ch !== 'system') { this.unread++; $('#b-chat').dataset.n = String(Math.min(99, this.unread)); }
    }
    if (this.sheet === 'chat') { const l = $('#log'); if (l) { const end = l.scrollHeight - l.scrollTop - l.clientHeight < 60; l.append(this.chatLine(m)); if (end) l.scrollTop = l.scrollHeight; } this.answers(); }
  }
  private chatLine(m: any) {
    const c = chColor(m.ch);
    if (m.ch === 'emote') return h('p', { style: { color: c }, class: 'em' }, `${m.n} ${m.x}`);
    if (m.ch === 'announce') return h('p', { class: `news ${m.tone ?? ''}` }, h('b', {}, m.n), ` ${m.x}`);
    if (m.ch === 'system') return h('p', { style: { color: c } }, m.x);
    return h('p', { style: { color: c } }, m.ch !== 'local' && h('small', {}, channelName(m.ch)), h('b', {}, m.n), ` ${m.x}`);
  }
  /** Who they are talking to, and a few things to bring up, for as long as the panel is open. */
  private inEarshot(name: string) { const [who] = [...this.st.things.values()].filter((t) => t.human && (t.extra as { n?: string }).n === name); return !!who && Math.hypot(who.x - this.st.x, who.y - this.st.y) < 10; }
  private partner = ''; private subjects: string[] = [];
  private talkTo(name: string) { const l = TOPICS.map((t) => t.name), i = Math.floor(Math.random() * l.length); this.partner = name; this.subjects = [0, 7, 13].map((d) => l[(i + d) % l.length]); this.channel = this.usual = 'local'; if (pc) { this.asking(); this.say(); } else if (this.sheet === 'chat') this.drawChat(true); else this.open('chat'); }
  private draft = '';
  private asks() { return ['Hello', 'Tell me about yourself', 'What are you doing?', ...this.subjects.map((s) => `What do you think about ${s}?`), 'What are you afraid of?', 'What do you want?', 'Who are your friends?', 'Who do you not like?', 'Do you remember me?', 'How are you?', 'Follow me', 'Thanks']; }
  /** One of the ready phrases, said to whoever they are talking to. */
  private quip(p: string) { const to = this.partner.split(' ')[0]; if (to && /^(local|whisper|emote)$/.test(this.channel) && !this.inEarshot(this.partner)) this.toast(`${to} has walked off. They may not hear you.`); this.send({ t: 'say', ch: this.channel === 'emote' ? 'local' : this.channel, text: to ? `${to}, ${p[0].toLowerCase()}${p.slice(1)}` : p }); buzz(8); }

  // ---- the column beside the station, on a desktop -----------------------------------------------
  /** The channel their messages go to unless a key or a first letter says otherwise. */
  private usual = 'local'; private said: string[] = []; private back = 0;
  private column() {
    const input = h('input', { id: 'dsay', maxLength: 240, placeholder: 'T to talk, Y for radio', autocomplete: 'off', 'aria-label': 'Message', oninput: () => {
      const v = input.value, m = /^:([a-z]) /i.exec(v), ch = v[0] === ';' ? 'Common' : v[0] === '#' ? 'whisper' : v[0] === '*' ? 'emote' : m ? AT[m[1].toLowerCase()] : ''; if (!ch) return;
      if (/^(whisper|emote)$/.test(ch) || this.inv.ch.includes(ch)) { this.channel = ch; this.chips(); } else this.toast('Your headset is not on that channel.', 'warn'); input.value = v.slice(m ? 3 : 1).trimStart();
    }, onkeydown: (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); this.hush(); } else if (/^Arrow(Up|Down)$/.test(e.key) && this.said.length) { e.preventDefault(); this.back = Math.max(0, Math.min(this.said.length, this.back + (e.key === 'ArrowUp' ? 1 : -1))); input.value = this.back ? this.said[this.said.length - this.back] : ''; }
    } });
    return h('aside', { id: 'dock', 'aria-label': 'Talk and shift' }, h('header', { id: 'dhead' }), h('nav', { id: 'dtabs' }, TABS.map((t) => h('button', { id: `d-${t}`, onclick: () => { buzz(6); this.flip(t); this.told(); } }, t))),
      h('div', { id: 'dlog', 'aria-live': 'polite' }), h('div', { id: 'dask' }, h('div', { class: 'chips' })), h('div', { class: 'chips', id: 'dchan', role: 'tablist' }),
      h('form', { onsubmit: (e: Event) => { e.preventDefault(); const text = input.value.trim(); if (text) { this.send({ t: 'say', ch: this.channel, text }); this.said.push(text); if (this.said.length > 30) this.said.shift(); } input.value = ''; this.hush(); } }, input, h('button', { class: 'round', 'aria-label': 'Send' }, glyph('send'))));
  }
  /** Puts the cursor in the message box, for one message on this channel. */
  say(ch = '') { if (ch && !/^(local|whisper|emote)$/.test(ch) && !this.inv.ch.includes(ch)) return this.toast('You have no radio for that.', 'warn'); this.channel = ch || this.usual; this.back = 0; this.chips(); $('#dsay').focus(); }
  private hush() { this.channel = this.usual; this.chips(); $('#dsay').blur(); }
  private chips() {
    const l = ['local', 'whisper', ...this.inv.ch, 'emote'], key = [...l, this.channel].join(), box = $('#dchan'); if (!l.includes(this.channel)) this.channel = this.usual = 'local'; if (box.dataset.key === key) return; box.dataset.key = key;
    box.replaceChildren(...l.map((c) => { const b = h('button', { type: 'button', class: c === this.channel ? 'on' : '', role: 'tab', 'aria-selected': c === this.channel, onclick: () => { this.usual = c; this.say(c); } }, channelName(c)); b.style.setProperty('--c', chColor(c)); return b; })); $('#dsay').style.setProperty('--c', chColor(this.channel));
  }
  private log(m: any) { const l = $('#dlog'), end = l.scrollHeight - l.scrollTop - l.clientHeight < 60; l.append(this.chatLine(m)); while (l.children.length > 120) l.firstChild!.remove(); if (end) l.scrollTop = l.scrollHeight; }
  private asking() {
    const to = this.partner; $('#dask').replaceChildren(...(to ? [h('p', {}, h('b', {}, `Talk to ${to}`), h('button', { class: 'round flat', 'aria-label': 'Stop talking', onclick: () => { this.partner = ''; this.asking(); } }, glyph('close')))] : []), h('div', { class: 'chips' }, to ? this.asks().map((p) => h('button', { onclick: () => this.quip(p) }, p)) : [])); this.answers();
  }
  /** Moves the furniture when the layout changes over. */
  lay() {
    this.closeRadial(); const sheet = $('#sheet'); sheet.style.left = sheet.style.top = ''; if (pc) $('#dhead').append($('#where'), $('#b-menu')); else { $('#top').prepend($('#where')); $('#top').append($('#b-menu')); }
    if (pc) { if (this.sheet === 'chat') this.close(); const l = $('#dlog'); l.replaceChildren(...this.lines.map((m) => this.chatLine(m))); l.scrollTop = l.scrollHeight; this.unread = 0; delete $('#b-chat').dataset.n; $('#feed').replaceChildren(); $('#dchan').dataset.key = ''; this.chips(); this.asking(); } else this.hover('');
    this.drawHands(); if (this.sheet) this.draw(); this.onSheet(this.sheet ? sheet.offsetHeight : 0);
  }
  /** Drags a window about by its title. */
  private carry(e: PointerEvent) {
    const t = e.target as HTMLElement, box = $('#sheet'); if (!pc || e.button || !t.closest('header') || t.closest('button')) return; const r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top, room = $('#hud').clientWidth;
    const mv = (ev: PointerEvent) => { box.style.left = `${Math.max(0, Math.min(room - r.width, ev.clientX - dx))}px`; box.style.top = `${Math.max(0, Math.min(innerHeight - 90, ev.clientY - dy))}px`; }, up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  /** What the mouse is over. */
  hover(text: string, x = 0, y = 0) { const el = $('#name'); if (el.hidden !== !text) el.hidden = !text; if (!text) return; if (el.textContent !== text) el.textContent = text; el.style.transform = `translate(${Math.round(Math.min(x + 16, $('#hud').clientWidth - el.offsetWidth - 6))}px,${Math.round(Math.min(y + 18, innerHeight - 34))}px)`; }
  /** Right-click: a plain list. Things sharing the spot are listed, and opening one shows what can be done with it. */
  private menuAt(px: number, py: number, list: { t: { id: number; p: string; n: string }; v: { v: string; name: string }[] }[], go: (t: any, v: string) => void) {
    const r = $('#radial'), box = h('div', { class: 'ctx', role: 'menu' }); let open = 0;
    const put = () => { box.style.left = `${Math.max(4, Math.min(innerWidth - box.offsetWidth - 4, px))}px`; box.style.top = `${Math.max(4, Math.min(innerHeight - box.offsetHeight - 4, py))}px`; };
    const draw = () => { box.replaceChildren(...list.flatMap(({ t, v }, i) => [h('button', { class: 'thing', 'aria-expanded': i === open, onclick: () => { open = open === i ? -1 : i; draw(); put(); } }, t.p === 'Human' ? h('i') : icon(t.p), h('b', {}, t.n)), ...(i === open ? v.map((q) => h('button', { role: 'menuitem', onclick: () => go(t, q.v) }, q.name)) : [])])); };
    draw(); r.replaceChildren(box); r.hidden = false; put(); r.onpointerdown = (e) => { if (e.target === r) this.closeRadial(); };
  }
  /** Replies to what was just said, ahead of the usual phrases. Left alone while they have not changed, so nothing moves under a thumb. */
  private answers() {
    const row = $(pc ? '#dask .chips' : '#sheet .quick'); if (!row) return; const name = (this.st.things.get(this.st.me)?.extra as { n?: string })?.n ?? '', l = replies(this.lines, { id: this.st.me, name }, areaAt(this.st.x, this.st.y)?.name ?? 'here', performance.now()).filter((r) => r.ch === 'local' || this.inv.ch.includes(r.ch));
    const old = [...row.querySelectorAll('.reply')]; if (old.length === l.length && l.every((r, i) => old[i].textContent === r.text)) return; old.forEach((e) => e.remove());
    row.prepend(...l.map((r) => h('button', { class: 'reply', onclick: () => { this.send({ t: 'say', ch: r.ch, text: r.text }); buzz(8); } }, r.text))); if (l.length) row.scrollLeft = 0;
  }
  private drawChat(full: boolean) {
    const chans = ['local', 'whisper', ...this.inv.ch, 'emote']; if (!chans.includes(this.channel)) this.channel = 'local';
    const chips = h('div', { class: 'chips', role: 'tablist' }, chans.map((c) => h('button', { class: c === this.channel ? 'on' : '', style: { '--c': chColor(c) } as any, role: 'tab', 'aria-selected': c === this.channel, onclick: () => { this.channel = c; this.drawChat(false); $('#say').focus(); } }, channelName(c))));
    chips.querySelectorAll('button').forEach((b, i) => b.style.setProperty('--c', chColor(chans[i])));
    const old = $('#sheet [role=tablist]'); if (!full && old) { const x = old.scrollLeft; old.replaceWith(chips); chips.scrollLeft = x; return; }
    this.unread = 0; delete $('#b-chat').dataset.n;
    const input = h('input', { id: 'say', maxLength: 240, placeholder: 'Say something', autocomplete: 'off', value: this.draft, enterKeyHint: 'send', 'aria-label': 'Message', oninput: () => { this.draft = input.value; } });
    const go = () => { const text = input.value.trim(); if (!text) return; this.send({ t: 'say', ch: this.channel, text }); input.value = this.draft = ''; buzz(8); };
    const area = areaAt(this.st.x, this.st.y)?.name ?? 'the station', near = this.nearest() || 'someone';
    const to = this.partner.split(' ')[0], phrases = to ? this.asks() : ['Hello!', 'Thanks!', 'Yes', 'No', `Follow me, ${near}`, `I am in ${area}`, `Help, ${area}!`, ...(this.mine.foe ? [`${this.mine.foe} attacked me!`] : []), 'Where are you?', 'Open the door please', `Has anyone seen ${near}?`, 'I am fed up with this. Is anybody in charge?'];
   
    this.frame(to ? `Talk to ${this.partner}` : 'Talk', h('div', { id: 'log' }, this.lines.slice(-60).map((m) => this.chatLine(m))),
      h('div', { class: 'chips quick' }, phrases.map((p) => h('button', { onclick: () => this.quip(p) }, p))), chips,
      h('form', { onsubmit: (e: Event) => { e.preventDefault(); go(); } }, input, h('button', { class: 'round', 'aria-label': 'Send' }, glyph('send'))));
    this.answers(); const l = $('#log'); l.scrollTop = l.scrollHeight;
    if (matchMedia('(pointer:fine)').matches) input.focus();
  }

  // ---- PDA, menu, guide ----------------------------------------------------------------------
  private tab = 'Map';
  private drawPda() {
    const tabs = TABS, body = h('div', { class: 'pda' }); for (const t of TABS) $(`#d-${t}`).classList.toggle('on', t === this.tab);
    const bar = h('div', { class: 'chips' }, tabs.map((t) => h('button', { class: t === this.tab ? 'on' : '', onclick: () => { this.tab = t; this.drawPda(); } }, t)));
    if (this.tab === 'Job') body.append(...(this.shift.drawRole(this.job, this.send, () => this.drawPda()).filter(Boolean) as Node[]));
    if (this.tab === 'Board') body.append(...(drawBoard(this.shift.board, this.name, this.shift.now, (m) => this.send(m as never), () => this.drawPda()).filter(Boolean) as Node[]));
    if (this.tab === 'Messages') { body.append(...(this.texts.draw(this.crew, this.shift.now, (m) => this.send(m), () => this.drawPda()).filter(Boolean) as Node[])); requestAnimationFrame(() => { const l = body.querySelector('.thread'); if (l) { l.scrollTop = l.scrollHeight; const b = l.closest('.body'); if (b) b.scrollTop = b.scrollHeight; } }); this.told(); }
    if (this.tab === 'News') body.append(...(this.shift.drawNews() as Node[]));
    if (this.tab === 'Map') body.append(this.map());
    if (this.tab === 'Notes') body.append(h('textarea', { value: store(`notes.${this.code}`, ''), placeholder: 'Notes for yourself. Kept on this device.', 'aria-label': 'Notes', oninput: (e: Event) => keep(`notes.${this.code}`, (e.target as HTMLTextAreaElement).value) }));
    if (this.tab === 'Guide') body.append(this.guideList());
    if (this.tab === 'Crew') {
      const by = new Map<string, typeof this.crew>(); for (const c of this.crew) { const d = JOB[c.j]?.department ?? 'Civilian'; by.set(d, [...(by.get(d) ?? []), c]); }
      const order = Object.values(DEPARTMENTS).sort((a, b) => b.weight - a.weight).map((d) => d.id);
      for (const [d, list] of [...by].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))) body.append(h('h3', { style: { '--c': deptColor(list[0].j) } }, DEPARTMENTS[d]?.name ?? d), h('ul', { class: 'crew' }, list.map((c) => h('li', {}, h('b', {}, c.n), h('span', {}, JOB[c.j]?.name ?? c.j)))));
      body.querySelectorAll('h3').forEach((e, i) => (e as HTMLElement).style.setProperty('--c', deptColor([...by].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))[i][1][0].j)));
    }
    this.frame(h('span', {}, this.name, h('small', {}, JOB[this.job]?.name ?? '')), bar, body);
  }
  private map() {
    const { c, g, k, rows } = plan();
    g.globalAlpha = 1; g.fillStyle = '#ff5a3c'; g.beginPath(); g.arc(this.st.x * k, this.st.y * k, 9, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
    const box = h('div', { class: 'mapbox' }, c, ...['Security', 'Command', 'Medical', 'Science', 'Engineering', 'Cargo', 'Service'].map((d) => {
      const own = MAP.areas.map((a, i) => ({ a, i: i + 1 })).filter((o) => o.a.dept === d && !o.a.maint); let sx = 0, sy = 0, n = 0;
      MAP.area.forEach((v, i) => { if (own.some((o) => o.i === v)) { sx += i % MAP.w; sy += Math.floor(i / MAP.w); n++; } });
      return h('span', { style: { left: `${(sx / n / MAP.w) * 100}%`, top: `${(sy / n / rows) * 100}%` } }, d);
    }));
    const D = MAP.dock; if (D && /called|docked/.test(this.shift.ship.state)) box.append(h('span', { class: 'dock', style: { left: `${((D.in % MAP.w) / MAP.w) * 100}%`, top: `${(Math.floor(D.in / MAP.w) / rows) * 100}%` } }, 'Shuttle'));
    return h('div', {}, box, h('p', { class: 'hint' }, `You are in ${areaAt(this.st.x, this.st.y)?.name ?? 'a doorway'}.`));
  }
  private guideList() { return guidebook(this.page, this.job); }
  private page = 'start';
  /** Opens the PDA at a page, or shuts it if that page is up. */
  flip(tab: string) { if (this.sheet === 'pda' && this.tab === tab) return this.close(); this.tab = tab; if (this.sheet === 'pda') this.drawPda(); else this.open('pda'); }
  openGuide(id: string) { this.page = id; this.tab = 'Guide'; this.open('pda'); }
  private drawGuide() { this.frame('Guide', this.guideList()); }

  private drawMenu() {
    const link = `${location.origin}${location.pathname}?join=${this.code}`;
    const others = this.crew.filter((c) => c.n !== this.name);
    const sel = h('select', { 'aria-label': 'Crew member' }, others.map((c) => h('option', { value: c.n }, c.n)));
    const act = (n: string, m: () => object, warn = '') => h('button', { class: `pill${warn}`, onclick: () => { this.ask(m()); buzz(8); } }, n);
    this.frame('Shift', this.solo ? h('p', {}, 'You are playing alone. The shift pauses while the game is in the background.')
      : h('div', { class: 'code' }, h('span', {}, 'Room code'), h('strong', {}, this.code), h('button', { class: 'pill', onclick: async (e: Event) => { const b = e.target as HTMLElement; try { if (navigator.share) await navigator.share({ title: BRAND.game ?? 'Dead Shift', url: link }); else { await navigator.clipboard.writeText(link); b.textContent = 'Copied'; } } catch { b.textContent = link; } } }, 'Share link')),
      h('button', { class: 'wide', onclick: () => this.onSettings() }, 'Settings'), h('button', { class: 'wide', onclick: () => this.openGuide('start') }, 'How to play'),
      this.solo ? null : h('details', {}, h('summary', {}, 'Someone is spoiling it'), sel, h('div', { class: 'row' },
        act('Mute', () => ({ t: 'mute', name: sel.value })), act('Report', () => ({ t: 'report', name: sel.value, why: 'Reported from the menu' })), act('Vote to remove', () => ({ t: 'votekick', name: sel.value })),
        this.host && act('Remove now', () => ({ t: 'host', do: 'kick', name: sel.value }), ' warn'))),
      this.host && !this.solo ? h('div', { class: 'row' }, act('Lock the shift', () => ({ t: 'host', do: 'lock', on: true })), act('Unlock', () => ({ t: 'host', do: 'lock', on: false }))) : null,
      h('button', { class: 'wide warn', onclick: () => this.onLeave() }, 'Leave the shift'));
  }

  // ---- pop-ups --------------------------------------------------------------------------------
  toast(text: string, tone = '') { text = wording.say(text); const b = $('#toasts'); for (const c of b.children) if (c.textContent === text) c.remove(); const el = h('p', { class: tone }, text); b.append(el); while (b.children.length > 3) (b.querySelector('p:not(.keep,.aim)') ?? b.firstChild!).remove(); setTimeout(() => el.remove(), 2600 + text.length * 35); }
  card(id: string, ...kids: (Node | string)[]) { const old = document.getElementById(id); if (id === 'come' && old && kids[0]) return redo(old, ...(kids as Node[])); old?.remove(); if (kids.length && kids[0]) $('#cards').append(h('div', { id, class: 'card' }, ...kids)); }
  offer(m: any) {
    if (!m.item) return this.card('offer'); buzz([20, 60, 20]);
    const say = (yes: boolean) => () => { this.ask({ t: 'offer', yes }); this.card('offer'); };
    this.card('offer', icon(m.item.p), h('p', {}, h('b', {}, m.from), ` offers you ${m.item.n}`), h('button', { class: 'main', onclick: say(true) }, 'Take'), h('button', { class: 'pill', onclick: say(false) }, 'No'));
  }
  vote(m: any) { const say = (yes: boolean) => () => { this.ask({ t: 'vote', yes }); this.card('vote'); }; this.card('vote', h('p', {}, `Remove ${m.name} from the shift?`), h('button', { class: 'pill warn', onclick: say(true) }, 'Remove'), h('button', { class: 'pill', onclick: say(false) }, 'Keep')); setTimeout(() => this.card('vote'), 30000); }
  examine(m: any) {
    const page = guide.find((g) => g.about.some((a) => m.p.includes(a))), [head, ...rest] = String(m.text).split('\n');
    this.card('look', h('button', { class: 'round flat x', 'aria-label': 'Close', onclick: () => this.card('look') }, glyph('close')), h('div', {}, h('b', {}, head), ...rest.map((l) => h('p', {}, wording.say(l))), page ? h('button', { class: 'link', onclick: () => { this.card('look'); this.openGuide(page.id); } }, `Guide: ${page.title}`) : ''));
    clearTimeout(this.lookTimer); this.lookTimer = window.setTimeout(() => this.card('look'), 9000 + m.text.length * 30);
  }
  private lookTimer = 0;

  closeRadial() { $('#radial').hidden = true; }
  get choosing() { return !$('#radial').hidden; }
  /** Choices around the finger. When several things share the spot, asks which one first. */
  radial(px: number, py: number, list: { id: number; p: string; n: string; v: { v: string; name: string }[] }[]) {
    const r = $('#radial'); if (!list.length) return this.closeRadial(); r.classList.toggle('held', finger !== null); /* it opened under that finger, which must lift before anything is chosen */
    const verbs = (t: (typeof list)[number]) => (t.p === 'Human' && t.n !== 'Unknown' && t.v.some((q) => q.name === 'Pat') ? [{ v: 'talk', name: 'Talk' }, ...t.v] : t.v), go = (t: (typeof list)[number], v: string) => { buzz(10); this.closeRadial(); if (v === 'talk') this.talkTo(t.n); else if (v === 'examine') this.ask({ t: 'examine', id: t.id }); else this.send({ t: 'verb', id: t.id, v }); };
    if (pc) return this.menuAt(px, py, [...list].sort((a, b) => Number(b.p === 'Human') - Number(a.p === 'Human')).map((t) => ({ t, v: verbs(t) })), go);
    const show = (t: (typeof list)[number]) => {
      const v = verbs(t), n = v.length, big = Math.min(settings.text, 1.25), R = Math.max(80, (n * 66 * big) / (2 * Math.PI)) , pad = R + 36 * big;
      const cx = Math.max(pad, Math.min(innerWidth - pad, px)), cy = Math.max(pad + 40, Math.min(innerHeight - pad, py));
      r.replaceChildren(h('div', { class: 'hub', style: { left: `${cx}px`, top: `${cy}px` } }, t.p === 'Human' ? null : icon(t.p), h('span', {}, t.n)),
        ...v.map((v, i) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return h('button', { style: { left: `${cx + Math.cos(a) * R}px`, top: `${cy + Math.sin(a) * R}px` }, onclick: () => go(t, v.v) }, v.name); }));
    };
    if (list.length === 1) show(list[0]);
    else r.replaceChildren(h('div', { class: 'pick', style: { left: `${Math.max(8, Math.min(innerWidth - 228, px - 110))}px`, top: `${Math.max(60, Math.min(innerHeight - 60 - Math.min(list.length, 7) * 52, py - 60))}px` } }, list.map((t) => h('button', { onclick: () => { buzz(6); show(t); } }, t.p === 'Human' ? h('i') : icon(t.p), h('span', {}, t.n)))));
    r.hidden = false; r.onpointerdown = (e) => { if (e.target === r) this.closeRadial(); };
  }
}
void JOBS; void isTable;
