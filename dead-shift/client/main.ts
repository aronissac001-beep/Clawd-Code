// Ties it together: loading, the connection, thumbs and keys, and the frame loop.
import { meant } from './keys.ts';
import { KEYPAD } from './doll.ts';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-600.css';
import './style.css';
import { PROTOS, PROTO_INDEX } from '../sim/content.ts';
import { DT } from '../sim/move.ts';
import type { MoveInput } from '../sim/move.ts';
import { HUMAN_INDEX, POS, S, Writer, encodeSnapshot } from '../sim/wire.ts';
import { MAP, State, areaAt, fabric, haul, useMap } from './state.ts';
import type { Person, Thing } from './state.ts';
import { finish, readDraft } from '../sim/station.ts';
import { View } from './view.ts';
import { loadAtlas } from './atlas.ts';
import { Hud } from './hud.ts';
import { $, applySettings, buzz, h, settings } from './dom.ts';
import { onScreen, pc, watchScreen } from './screen.ts';
import { hideMenu, hostScreen, jobs, me, setGo, settingsScreen, title, skipOf } from './menu.ts';
import { Editor } from './editor.ts';
import { hasServer, online, solo } from './net.ts';
import type { Link } from './net.ts';
import { Shift, wishOf } from './round.ts';
import PIPES from '../content/ours/pipes.json' with { type: 'json' };
import { moored } from '../sim/ship.ts';
import { play, setVolume, wakeAudio } from './audio.ts';

const st = new State(), view = new View(), shift = new Shift();
let link: Link | null = null, hud: Hud | null = null, playing = false, lost = false, joinCode = '';
let editor: Editor | null = null, drawing = false; // `drawing`: this shift was started from the editor, so go back there after it
const act = (i: object) => link?.send(JSON.stringify({ t: 'act', i })), ask = (m: object) => link?.send(JSON.stringify(m));

// ---- the station seen from the title screen: the same map, with nobody in it ------------------
function backdrop() {
  st.reset(0); view.menu = true;
  const updates = MAP.entities.flatMap((e, i) => (PROTOS[e.p] && !/SurveillanceCam/.test(e.p) ? [{ id: i + 1, proto: PROTO_INDEX.get(e.p)!, x: (e.x + 0.5) * POS, y: (e.y + 0.5) * POS, state: PROTOS[e.p].door ? 0 : (e.d ?? 0) | (/light/i.test(e.p) ? S.on : 0), extra: e.color ? JSON.stringify({ col: e.color }) : undefined }] : []));
  st.snapshot(encodeSnapshot(new Writer(), { tick: 1, ack: 0, x: 0, y: 0, factor: 1, dir: 0, updates, removed: [] }));
}
const SCENES = [[37, 21], [55, 30], [22, 40], [78, 34], [60, 52]];
let sceneAt = 0, stationId = 'home';

// ---- connecting ---------------------------------------------------------------------------------
function connect(make: (ev: any) => Link) {
  screenWait('Connecting…');
  link = make({
    state(s: string, why?: string) {
      if (s === 'refused') { leave(why || 'The shift is over.'); return; }
      lost = s === 'lost'; const l = document.querySelector<HTMLElement>('#line'); if (l) l.hidden = !lost;
      if (lost) { stick = null; strike = null; aim = null; keys.clear(); }
    },
    data: (d: string | Uint8Array) => { if (typeof d === 'string') message(JSON.parse(d)); else if (playing) st.snapshot(d); },
  });
}
function screenWait(text: string) { const m = $('#menu'); m.hidden = false; m.className = 'wait'; m.replaceChildren(h('p', {}, text)); }
function leave(note = '') {
  if (link && !note && !hud?.solo) link.send('{"t":"leave"}'); // a shift played alone waits for them instead
  link?.close(); link = null; shift.clear(); haul(false); hud = null; playing = false; lost = false; $('#hud').replaceChildren(); $('#hud').hidden = true;
  view.shiftY = view.shiftX = 0; view.column = 0; view.zoom = 1; view.resize(); history.replaceState(null, '', location.pathname); home();
  if (drawing) { edit(note); return; } title(note);
}
function edit(note = '') {
  drawing = false; hideMenu(); editor ??= new Editor({ st, view, root: $('#editor'), play: (plan) => { drawing = true; home(); connect((ev) => solo(ev, plan)); }, host: (plan) => { home(); hostScreen(plan, () => edit()); }, leave: () => { home(); title(); } });
  editor.open(); if (note) editor.say(note);
}
/** Back to our own station behind the title. */
function home() { stationId = 'home'; if (useMap()) view.station(); backdrop(); }

function message(m: any) {
  switch (m.t) {
    case 'station': stationId = m.id; if (useMap(m.plan ? moored(finish(readDraft(m.plan)).map) : undefined)) { st.reset(st.me); view.station(); } break;
    case 'lobby': joinCode = m.code; if (!m.solo) history.replaceState(null, '', `?join=${m.code}`); jobs(m, () => { ask({ t: 'join', name: me.name, job: me.job, look: me.look, wish: wishOf(), skip: skipOf() }); }, () => leave()); break;
    case 'welcome': welcome(m); break;
    case 'news': shift.news = m.l; break;
    case 'texts': hud?.gotTexts(m); break;
    case 'board': shift.board = m; hud?.boardChanged(); break;
    case 'ship': if (!!m.out !== !!shift.ship.out || !!m.sup !== !!shift.ship.sup || !!m.raid !== !!shift.ship.raid || !!m.pods !== !!shift.ship.pods) haul(!!m.out, !!m.sup, !!m.raid, !!m.pods); shift.ship = m; hud?.watching(m.watch); break;
    case 'role': shift.role = m.goals.length || m.side || m.k ? m : null; hud?.newRole(); break;
    case 'activated': hud?.hired(); break;
    case 'end': shift.end(m, () => ask({ t: 'next' }), () => leave()); break;
    case 'reset': shift.clear(); haul(false); hud = null; playing = false; $('#hud').replaceChildren(); $('#hud').hidden = true; st.reset(0); view.menu = true; break;
    case 'inv': hud?.setInv(m); break;
    case 'crew': if (hud) hud.crew = m.list; break;
    case 'chat': hud?.chat(m); if (m.id && m.ch !== 'emote') bubble(m.id, m.x, m.ch); break;
    case 'toast': hud ? hud.toast(m.text, m.tone) : title(m.text); break;
    case 'fx': for (const [s, x, y, v] of m.s) play(s, v / 100, (x - st.x) / 8); break;
    case 'ui': hud?.setPanel(m); break;
    case 'verbs': if (hud && radialAt) hud.radial(radialAt[0], radialAt[1], m.list); break;
    case 'examine': hud?.examine(m); break;
    case 'offer': hud?.offer(m); break;
    case 'vote': hud?.vote(m); break;
    case 'tiles': st.tiles(m.l); break;
    case 'air': for (let i = 0; i < m.l.length; i += 2) { if (m.l[i + 1]) st.air.set(m.l[i], m.l[i + 1]); else st.air.delete(m.l[i]); } break;
    case 'see': view.show(st, m.l); for (const e of m.l) if (e[0] === 's' && e[1] === st.me) view.cooling(1000 / ((PROTOS[e[4]]?.melee?.rate ?? 1) * (e[3] ? 0.8 : 1)), performance.now()); if (m.l.some((e: any) => e[0] === 'h' && e[1] === st.me && e[2] !== 'Drip')) hud?.struck(); break;
    case 'laws': hud?.setLaws(m.l); break;
    case 'cover': view.covered(m.m ? m : null); break;
    case 'me': st.floating = m.si === 'ai' || !!m.desk || !!m.ph || m.bt?.k === 'revenant' || m.bt?.k === 'blob'; st.me2 = m; view.keen = !!m.nv; view.glasses = m.hd ?? []; hud?.feel(m); break;
    case 'point': view.ping(m.x, m.y, 0xff5a3c); break;
    case 'muted': hud?.toast(m.names.length ? `Muted: ${m.names.join(', ')}` : 'Nobody is muted.'); break;
  }
}

function welcome(m: any) {
  hideMenu(); view.menu = false; view.covered(null); st.floating = false; st.reset(m.id); playing = true;
  const old = hud, el = $('#hud'); el.hidden = false; bubbles.clear();
  hud = new Hud(el, st, act, shift); hud.ask = ask; hud.name = m.name; hud.job = m.job; hud.code = m.code; hud.host = m.host; hud.solo = m.solo;
  if (old) hud.crew = old.crew;
  aiming($('#aim'));
  for (const l of m.log ?? []) hud.chat(l, false);
  hud.askVerbs = (x, y, id) => { radialAt = [x, y]; ask({ t: 'verbs', id }); };
  hud.worldDrop = (x, y) => view.toWorld(x, y);
  hud.onLeave = () => leave(); hud.onSettings = () => { settingsScreen(hideMenu); };
  hud.onSheet = (tall) => { if (pc) { view.shiftY = 0; view.shiftX = -view.column / 2; return; } const side = innerWidth > innerHeight; view.shiftY = tall && !side ? ($('#sheet').getBoundingClientRect().top + 60 - innerHeight) / 2 : 0; view.shiftX = tall && side ? (settings.left ? 1 : -1) * $('#sheet').offsetWidth / 2 : 0; };
  hud.now = () => st.tick / 20; hud.nearest = () => { let best = '', bd = 7; for (const t of st.things.values()) if (t.human && t.id !== st.me) { const d = Math.hypot(t.x - st.x, t.y - st.y); if (d < bd) { bd = d; best = (t.extra as Person).n; } } return best.split(' ')[0]; };
  if (m.back) { const b = m.back; hud.toast(`Welcome back. You were away ${b.away < 90 ? `${b.away} seconds` : `${Math.round(b.away / 60)} minutes`}.${b.stood ? ` A stand-in kept you safe in ${b.where}.` : ''}`, 'keep'); for (const l of b.missed) hud.toast(l); }
  widen(); st.tick = m.tick; tips();
  if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => { /* battery low, or not allowed */ });
}

/** Makes room for the column on a desktop, and takes it back on a phone. */
function widen() { const w = pc && playing ? $('#dock').offsetWidth : 0; if (w !== view.column || !w) { view.column = w; view.resize(); } hud?.onSheet(hud.sheet ? $('#sheet').offsetHeight : 0); }
onScreen(() => { stick = null; endStrike(); drawStick(); touches.clear(); hud?.lay(); if (playing) widen(); if (tip >= 0 && tip < TIPS.length) drawTip(); });
addEventListener('resize', () => { if (playing) widen(); });

// ---- first-time tips, each gone once done -----------------------------------------------------------
let tip = -1;
const TIPS = [
  { text: 'Put your thumb here and drag. Push further to run.', pc: 'Walk with W A S D. Hold Shift to go slowly.', at: 'left', done: () => st.moving },
  { text: 'Tap things to use them. Hold your finger on something for every option.', pc: 'Click things to use them. Right-click for every option. The menu lists all the keys.', at: 'mid', done: () => tapped > 1 },
  { text: 'Your two hands. Tap one to switch, tap it again to use what it holds.', pc: 'Your two hands. X swaps them, Z uses what you hold, Q drops it.', at: 'right', done: () => handTouched },
];
let tapped = 0, handTouched = false, tipT = 0;
function tips() { if (!settings.tips || tip >= 0) return; tip = 0; tapped = 0; drawTip(); }
function drawTip() {
  document.querySelector('#tip')?.remove(); tipT = performance.now();
  if (tip >= TIPS.length) { settings.tips = false; applySettings(); return; }
  $('#hud').append(h('div', { id: 'tip', class: TIPS[tip].at }, h('p', {}, pc ? TIPS[tip].pc : TIPS[tip].text), h('button', { class: 'link', onclick: () => { tip = TIPS.length; drawTip(); } }, 'Skip tips')));
}

// ---- speech over heads ---------------------------------------------------------------------------------
const bubbles = new Map<number, { el: HTMLElement; until: number; half?: number }>();
function bubble(id: number, text: string, ch: string) {
  bubbles.get(id)?.el.remove();
  const el = h('div', { class: `bubble ${ch === 'whisper' ? 'quiet' : ch !== 'local' ? 'radio' : ''}` }, h('span', {}, text.length > 90 ? `${text.slice(0, 88)}…` : text));
  document.querySelector('#bubbles')?.append(el); bubbles.set(id, { el, until: performance.now() + 2200 + text.length * 55 });
}
function drawBubbles(now: number) {
  const lo = Math.max(0, view.shiftX * 2), hi = innerWidth + Math.min(0, view.shiftX * 2); // the part of the station no sheet is lying on
  for (const [id, b] of bubbles) {
    const p = st.things.has(id) ? view.place(id) : undefined;
    if (!p || now > b.until) { b.el.remove(); bubbles.delete(id); continue; }
    const [x, y] = view.toScreen(p[0], p[1] - 0.62), half = (b.half ||= (b.el.firstElementChild as HTMLElement).offsetWidth / 2), at = Math.max(lo + half + 6, Math.min(hi - half - 6, x));
    b.el.hidden = x < lo - 20 || y < 0 || x > hi + 20 || y > innerHeight; b.el.classList.toggle('loose', y < 88);
    b.el.style.transform = `translate(${Math.round(at)}px,${Math.round(Math.max(96, y))}px)`; b.el.style.setProperty('--tail', `${Math.round(half + x - at)}px`);
  }
}

// ---- thumbs ------------------------------------------------------------------------------------------------
interface Touch { id: number; x: number; y: number; t: number; stick: boolean; held: number }
const touches = new Map<number, Touch>();
let aim: { id: number; x: number; y: number; a: number | null; go: boolean; since: number; fired: boolean; sent: number } | null = null;
/** A finger held on the station in a fight: attack there, and keep attacking, wherever it moves. */
let strike: { id: number; px: number; py: number; foe: number; sent: number; key: string; from: number } | null = null;
let stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null, radialAt: [number, number] | null = null;
const STICK = 58;
function listen(c: HTMLElement) {
  c.addEventListener('pointerdown', (e) => {
    wakeAudio(); if (!playing || !hud) return;
    e.preventDefault(); (document.activeElement as HTMLElement)?.blur?.();
    hud.closeRadial();
    if (pc && e.pointerType === 'mouse' && e.button === 0 && !(hud.combat && !hud.throwing && !hud.placing && !hud.casting)) { // a mouse acts as it goes down
      const [x, y] = view.toWorld(e.clientX, e.clientY), t = e.shiftKey || e.ctrlKey || e.metaKey ? view.pick(st, x, y, true) : null; if (e.shiftKey) { if (t) ask({ t: 'examine', id: t.id }); return; } if (e.ctrlKey || e.metaKey) { if (t) act({ t: 'verb', id: t.id, v: 'pull' }); return; } tap(e.clientX, e.clientY); return;
    }
    if (hud.combat && !hud.throwing && !hud.placing && !hud.casting && !(hud.sheet && !pc && innerWidth < innerHeight)) {
      if (pc && e.shiftKey && e.button === 0) { const [x, y] = view.toWorld(e.clientX, e.clientY), t = view.pick(st, x, y, true); if (t) ask({ t: 'examine', id: t.id }); return; }
      if (e.button === 2) { const [x, y] = view.toWorld(e.clientX, e.clientY); blow({ t: 'swing', a: Math.atan2(y - st.y, x - st.x) }); return; }
      const move = e.pointerType !== 'mouse' && !stick && (settings.left ? e.clientX > innerWidth * 0.5 : e.clientX < innerWidth * 0.5) && !target(e.clientX, e.clientY)?.human; // touching a person is always a blow
      if (!move && e.button === 0) { if (strike) return; try { c.setPointerCapture(e.pointerId); } catch { /* gone already */ } hit(e.clientX, e.clientY, e.pointerId); return; }
    }
    if (e.button === 2) { hold(e.clientX, e.clientY); return; }
    if (e.button === 1) { const [x, y] = view.toWorld(e.clientX, e.clientY); act({ t: 'point', x, y }); return; }
    const side = settings.left ? e.clientX > innerWidth * 0.5 : e.clientX < innerWidth * 0.5;
    const pad = e.pointerType !== 'mouse' && side && !stick && !hud.throwing;
    const t: Touch = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), stick: pad, held: 0 };
    t.held = window.setTimeout(() => { if (touches.get(t.id) === t && stick?.id !== t.id) { touches.delete(t.id); if (hud?.combat && !strike) { hit(t.x, t.y, t.id); return; } buzz(18); hold(t.x, t.y); } }, pad ? 520 : 400);
    if (!pad && e.pointerType !== 'mouse' && layer()) press = { id: e.pointerId, x: e.clientX, y: e.clientY };
    touches.set(e.pointerId, t); try { c.setPointerCapture(e.pointerId); } catch { /* gone already */ }
  });
  c.addEventListener('pointermove', (e) => {
    if (strike?.id === e.pointerId) { strike.px = e.clientX; strike.py = e.clientY; return; }
    if (press?.id === e.pointerId) { press.x = e.clientX; press.y = e.clientY; }
    const t = touches.get(e.pointerId); if (!t) return;
    let dx = e.clientX - t.x, dy = e.clientY - t.y; const d = Math.hypot(dx, dy);
    if (t.stick && !stick && d > 11) { clearTimeout(t.held); stick = { id: t.id, x: t.x, y: t.y, dx: 0, dy: 0 }; }
    if (stick?.id === t.id) {
      // The pad follows a thumb that wanders, so it never runs out of travel.
      if (d > STICK * 1.25) { t.x += dx * (1 - (STICK * 1.25) / d); t.y += dy * (1 - (STICK * 1.25) / d); dx = e.clientX - t.x; dy = e.clientY - t.y; }
      const k = Math.min(1, STICK / Math.hypot(dx, dy)); stick.dx = (dx * k) / STICK; stick.dy = (dy * k) / STICK; stick.x = t.x; stick.y = t.y; drawStick();
    } else if (d > 11) { clearTimeout(t.held); if (d > 26) touches.delete(t.id); }
  });
  const end = (e: PointerEvent) => {
    if (strike?.id === e.pointerId) { endStrike(); return; }
    const slid = press?.id === e.pointerId ? press : null; if (slid) press = null;
    const t = touches.get(e.pointerId); if (!t) { if (slid && slid.x && e.type === 'pointerup' && !hud?.choosing && layer()) tap(slid.x, slid.y); return; } touches.delete(e.pointerId); clearTimeout(t.held);
    if (stick?.id === t.id) { stick = null; drawStick(); return; }
    if (e.type === 'pointerup') tap(t.x, t.y);
  };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  c.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') mouse = { x: e.clientX, y: e.clientY, on: e.target === c }; }, { passive: true });
  document.addEventListener('pointerleave', () => { mouse.on = false; });
  c.addEventListener('wheel', (e) => { if (!pc || !playing) return; e.preventDefault(); const z = Math.max(1, Math.min(2.4, view.zoom * Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0016))); if (z !== view.zoom) { view.zoom = z; view.resize(); } }, { passive: false });
}
/** Where the mouse is, and whether it is over the station rather than a button. */
let mouse = { x: 0, y: 0, on: false }, hoverAt = 0;
function hovering(now: number) {
  if (!pc || !hud || now - hoverAt < 60) return; hoverAt = now;
  const [x, y] = view.toWorld(mouse.x, mouse.y), t = mouse.on && !hud.choosing ? view.pick(st, x, y, true) : null, n = !t ? '' : t.human ? (t.extra as Person | null)?.n || 'Somebody' : t.def.name ?? '';
  hud.hover(n && n[0].toUpperCase() + n.slice(1), mouse.x, mouse.y); view.canvas.style.cursor = hud.throwing || hud.casting || hud.placing || hud.combat ? 'crosshair' : t ? 'pointer' : 'default';
}
/** Where the dispenser in hand would work: under the mouse, or under a finger held on the station. */
let press: { id: number; x: number; y: number } | null = null;
const layer = () => { const i = hud?.inv.hands[hud.inv.active]; return i?.p === 'RPD' && i.rpd && !hud!.throwing && !hud!.casting && !hud!.placing && !hud!.combat ? i.rpd : null; };
function ghosting(now: number) {
  const set = layer(), p = press ?? (pc && mouse.on ? mouse : null); if (!set || !p || !hud || hud.choosing) { view.preview(st, null, now); return; }
  const [x, y] = view.toWorld(p.x, p.y), tx = Math.floor(x), ty = Math.floor(y); view.preview(st, tx > 0 && ty > 0 && tx < MAP.w - 1 && ty < MAP.h - 1 ? { k: ty * MAP.w + tx, set, near: Math.hypot(tx + 0.5 - st.x, ty + 0.5 - st.y) <= PIPES.rpd.reach } : null, now);
}
const towards = () => { const [x, y] = view.toWorld(mouse.x, mouse.y); return Math.atan2(y - st.y, x - st.x); };
/** Attacks say which moment was on screen, so the server can judge them fairly. */
function blow(i: object) { link?.send(JSON.stringify({ t: 'act', i, at: st.shown() })); }
/** The person under a finger, or the closest within a thumb's width; else the door, window or machine there. */
function target(px: number, py: number): Thing | null {
  const [x, y] = view.toWorld(px, py); let best: Thing | null = null, near = Math.max(0.75, 34 / view.scale);
  for (const t of st.things.values()) { if (!t.human || t.id === st.me || t.state & S.dead) continue; const p = view.place(t.id); if (!p) continue; const d = Math.hypot(p[0] - x, p[1] - 0.1 - y) + (t.state & S.down ? 0.2 : 0); if (d < near) { near = d; best = t; } }
  if (best) return best; const t = view.pick(st, x, y, false); return t && !t.def.item && t.id !== st.me ? t : null;
}
function hit(px: number, py: number, id = -1) {
  const t = target(px, py), [x, y] = view.toWorld(px, py); tapped++; buzz(8); blow({ t: 'hit', id: t?.id, x, y }); const p = t?.human ? view.place(t.id)! : [x, y]; view.ping(p[0], p[1], 0xff5a3c);
  if (id !== -1) strike = { id, px, py, foe: t?.id ?? 0, sent: performance.now(), key: '', from: performance.now() };
}
function endStrike() { if (strike?.key) act({ t: 'aim', a: null }); strike = null; }
let levelAt = 0, levelFor = false;
/** Keeps a held attack pointed the right way. Sends only what changed, a few times a second. */
function fighting(now: number) {
  if (!hud?.combat && (strike || aim)) { endStrike(); aim = null; }
  if (pc) { view.shiftY = 0; levelFor = !!hud?.combat; }
  // Upright, whoever stands beside you would be under the round buttons: slide the view above them for the fight.
  else if (hud && !hud.sheet && (now - levelAt > 250 || levelFor !== hud.combat)) { levelFor = hud.combat; levelAt = now; const top = document.querySelector('#pad')?.getBoundingClientRect().top ?? innerHeight; view.shiftY = hud.combat && innerWidth < innerHeight ? Math.min(0, Math.max(-innerHeight * 0.22, top - 0.8 * view.scale - innerHeight / 2)) : 0; }
  view.aimAt = null; if (!hud?.combat) return;
  if (strike) {
    const [x, y] = view.toWorld(strike.px, strike.py), t = target(strike.px, strike.py); if (t?.human) strike.foe = t.id; else if (now - strike.from > 350 && !t) strike.foe = 0;
    const foe = st.things.get(strike.foe), p = foe?.human ? view.place(foe.id) : null, tx = p?.[0] ?? x, ty = p?.[1] ?? y, a = Math.atan2(ty - st.y, tx - st.x); view.aimAt = { a, go: true, foe: p ? strike.foe : 0, gun: !!hud.gun };
    if (now - strike.from > 160 && now - strike.sent > 120) { const key = `${strike.foe} ${a.toFixed(1)} ${Math.floor(tx)} ${Math.floor(ty)}`; if (key !== strike.key || now - strike.sent > 500) { strike.key = key; strike.sent = now; blow({ t: 'aim', a, go: true, id: strike.foe || t?.id, x: tx, y: ty }); } }
  } else if (aim?.a != null) {
    view.aimAt = { a: aim.a, go: aim.go, foe: 0, gun: !!hud.gun };
    if (!hud.gun && !aim.go && now - aim.since > 170) aim.go = true;
    if (now - aim.sent > 120 && (hud.gun || aim.go)) { aim.sent = now; aim.fired = true; blow({ t: 'aim', a: aim.a, go: aim.go }); }
  } else if (pc && mouse.on) { const t = target(mouse.x, mouse.y); view.aimAt = { a: towards(), go: false, foe: t?.human ? t.id : 0, gun: !!hud.gun, idle: true }; }
}
/** The second thumb. Gun: a small push aims, a full push fires. Anything else: hold to keep hitting that way, flick for a wide swing. */
function aiming(el: HTMLElement) {
  const knob = el.firstElementChild as HTMLElement;
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); wakeAudio(); el.setPointerCapture(e.pointerId); const r = el.getBoundingClientRect(); aim = { id: e.pointerId, x: r.left + r.width / 2, y: r.top + r.height / 2, a: null, go: false, since: performance.now(), fired: false, sent: 0 }; });
  el.addEventListener('pointermove', (e) => {
    if (aim?.id !== e.pointerId) return; const dx = e.clientX - aim.x, dy = e.clientY - aim.y, d = Math.hypot(dx, dy), k = Math.min(1, 44 / Math.max(d, 1)); knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
    if (d > 14 && aim.a == null) aim.since = performance.now();
    aim.a = d > 14 ? Math.atan2(dy, dx) : null;
    if (hud?.gun) { const go = d > (aim.go ? 32 : 38); if (go !== aim.go) { aim.go = go; aim.sent = 0; if (go) buzz(10); } }
    el.classList.toggle('on', hud?.gun ? aim.go : aim.a != null);
  });
  const end = (e: PointerEvent) => {
    if (aim?.id !== e.pointerId) return; const { a, fired } = aim; aim = null; knob.style.transform = ''; el.classList.remove('on');
    if (fired) act({ t: 'aim', a: null }); else if (e.type === 'pointerup') { buzz(10); const f = a ?? [Math.PI / 2, -Math.PI / 2, 0, Math.PI][st.dir]; blow(hud?.gun ? { t: 'hit', x: st.x + Math.cos(f) * 5, y: st.y + Math.sin(f) * 5 } : { t: 'swing', a: f }); }
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
function drawStick() {
  const el = document.querySelector<HTMLElement>('#stick'); if (!el) return;
  el.classList.toggle('on', !!stick); if (!stick) { el.classList.remove('run'); el.style.left = el.style.top = el.style.transform = ''; (el.firstElementChild as HTMLElement).style.transform = ''; return; }
  el.style.left = `${stick.x}px`; el.style.top = `${stick.y}px`;
  (el.firstElementChild as HTMLElement).style.transform = `translate(${stick.dx * STICK}px,${stick.dy * STICK}px)`;
  el.classList.toggle('run', Math.hypot(stick.dx, stick.dy) > 0.72);
}
function tap(px: number, py: number) {
  if (!hud) return; tapped++;
  const [x, y] = view.toWorld(px, py), held = !!hud.inv.hands[hud.inv.active];
  if (hud.throwing) { act({ t: 'throw', x, y }); hud.setThrow(false); view.ping(x, y); return; }
  if (hud.casting) { const t = target(px, py), p = t?.human && hud.casting !== 'blink' && hud.casting !== 'dash' ? view.place(t.id) : null, s = hud.casting; act({ t: 'power', s, x: p?.[0] ?? x, y: p?.[1] ?? y }); buzz(12); view.ping(p?.[0] ?? x, p?.[1] ?? y, 0xc9a4ff); if (s !== 'star') hud.cast(''); return; }
  if (hud.placing) { act({ t: 'build', id: hud.placing, x, y }); view.ping(Math.floor(x) + 0.5, Math.floor(y) + 0.5, 0x7fd0c4); if (!hud.placing.startsWith('pipe-')) hud.place2(''); return; }
  if (!pc && hud.sheet && hud.sheet !== 'bag' && innerWidth < innerHeight) { const go = hud.ui?.kind === 'rpd'; hud.close(); if (!go) return; }
  if (hud.combat) { hit(px, py); return; }
  const t = view.pick(st, x, y, held);
  if (hud.gun && (!t || t.human)) hud.toast(pc ? 'Press F first to shoot.' : 'Tap the crossed swords first to shoot.', 'aim');
  buzz(6);
  // Tools and materials work on the wall or empty frame itself, even with broken glass lying in it.
  const job = hud.inv.hands[hud.inv.active]?.p, def = job ? PROTOS[job] : undefined, solid = t?.def.item && (def?.tool || def?.stack) && fabric.wall[Math.floor(y) * MAP.w + Math.floor(x)];
  if (t && !solid) { view.ping(...(t.def.item || t.human ? view.place(t.id)! : [Math.floor(x) + 0.5, Math.floor(y) + 0.5] as [number, number])); act({ t: 'tap', id: t.id }); }
  else { if (held) view.ping(x, y); act({ t: 'tile', x, y }); }
}
function hold(px: number, py: number) { tapped++; radialAt = [px, py]; const [x, y] = view.toWorld(px, py); ask({ t: 'verbs', x, y }); }

const keys = new Set<string>();
const WALK = /^(Key[WASD]|Arrow(Up|Down|Left|Right))$/;
addEventListener('keydown', (e) => {
  const menu = $('#menu'); if (!playing || !hud || !menu.hidden) { if (e.key === 'Escape') menu.querySelector<HTMLElement>('[aria-label=Back]')?.click(); return; }
  if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) { if (e.key === 'Escape') { (e.target as HTMLElement).blur(); hud.close(); } return; }
  const k = meant(e.code); if (e.ctrlKey || e.metaKey || e.altKey) { if (e.ctrlKey && WALK.test(k)) { e.preventDefault(); keys.add(k); } return; } // Ctrl is held to pull things, so walking goes on
  if (WALK.test(k) && !(e.target as HTMLElement).closest?.('[role=tablist]')) e.preventDefault(); keys.add(k); if (e.repeat) return;
  const digit = /^Digit(\d)$/.exec(k)?.[1]; if (KEYPAD[e.code]) { e.preventDefault(); hud.doll.pick(KEYPAD[e.code]); return; }
  if (k === 'KeyX') act({ t: 'swap' }); else if (k === 'KeyZ') act({ t: 'use' }); else if (k === 'KeyE') hud.equip(); else if (k === 'KeyQ') act({ t: 'drop' }); else if (k === 'KeyR') hud.setThrow(!hud.throwing);
  else if (k === 'KeyF') hud.fight(); else if (k === 'KeyV') hud.shove(pc && mouse.on ? towards() : undefined); else if (k === 'KeyC') tug(); else if (k === 'KeyJ') act({ t: 'internals' });
  else if (k === 'KeyG') document.querySelector<HTMLElement>('#quick button:not(:disabled)')?.click(); else if (digit && digit > '3') document.querySelectorAll<HTMLElement>('#gifts button')[Number(digit) - 4]?.click(); else if (digit && digit > '0') hud.slot(['belt', 'pocket1', 'pocket2'][Number(digit) - 1]);
  else if (k === 'KeyT' || (k === 'Enter' && !(e.target as HTMLElement).closest?.('button'))) { e.preventDefault(); if (pc) hud.say(); else hud.open('chat'); } else if (pc && (k === 'KeyY' || k === 'KeyU' || k === 'KeyM')) { e.preventDefault(); hud.say(k === 'KeyY' ? 'Common' : k === 'KeyU' ? 'whisper' : 'emote'); }
  else if (k === 'KeyB' || k === 'KeyI') hud.openBag(); else if (k === 'KeyP') hud.toggle('pda'); else if (k === 'KeyN' || k === 'KeyM') hud.flip('Map'); else if (k === 'KeyK') hud.toggle('build'); else if (k === 'KeyH' || k === 'F1') { e.preventDefault(); hud.openGuide(pc ? 'keys' : 'start'); }
  else if (k === 'Escape') { if (hud.choosing) hud.closeRadial(); else if (hud.throwing) hud.setThrow(false); else if (hud.casting) hud.cast(''); else if (hud.placing) hud.place2(''); else if (hud.sheet) hud.close(); else hud.toggle('menu'); }
});
/** Pull what the mouse is on, or let go of what is being pulled. */
function tug() { const near = (t: Thing) => Math.hypot(t.x - st.x, t.y - st.y) < 2.5, [x, y] = view.toWorld(mouse.x, mouse.y), t = hud!.inv.pull ? [...st.things.values()].find((q) => near(q) && (q.human ? (q.extra as Person | null)?.n === hud!.inv.pull : q.state & S.pulled)) : mouse.on ? view.pick(st, x, y, true) : null; if (t) act({ t: 'verb', id: t.id, v: 'pull' }); else hud!.toast('Put the mouse on something close by, then press the key again.'); }
// Ctrl and W together would shut the tab, and both are used here: ask first.
let ctrl = false; for (const n of ['keydown', 'keyup'] as const) addEventListener(n, (e) => { ctrl = e.ctrlKey || e.metaKey; }, true);
addEventListener('beforeunload', (e) => { if (pc && playing && ctrl) e.preventDefault(); });
addEventListener('keyup', (e) => keys.delete(meant(e.code))); addEventListener('blur', () => { ctrl = false; keys.clear(); stick = null; endStrike(); drawStick(); });

function input(): MoveInput {
  let dx = 0, dy = 0, run = false;
  if (stick) { const l = Math.hypot(stick.dx, stick.dy); if (l > 0.16) { dx = stick.dx; dy = stick.dy; run = l > 0.72; } }
  else {
    if (keys.has('KeyA') || keys.has('ArrowLeft')) dx--; if (keys.has('KeyD') || keys.has('ArrowRight')) dx++;
    if (keys.has('KeyW') || keys.has('ArrowUp')) dy--; if (keys.has('KeyS') || keys.has('ArrowDown')) dy++;
    run = !(keys.has('ShiftLeft') || keys.has('ShiftRight'));
  }
  const l = Math.hypot(dx, dy); if (!l) return { dx: 0, dy: 0, run: false };
  return { dx: Math.round((dx / l) * 127), dy: Math.round((dy / l) * 127), run };
}

// ---- frames ------------------------------------------------------------------------------------------------
let last = performance.now(), due = 0, drawn = 0, slow = 0; export const stats = { fps: 60, worst: 0 };
function frame(now: number) {
  requestAnimationFrame(frame);
  if (document.hidden) { last = now; return; }
  if (settings.saver && now - drawn < 30) return;
  const dt = Math.min(0.1, (now - last) / 1000); last = now; drawn = now;
  stats.fps += (1 / Math.max(dt, 0.001) - stats.fps) * 0.05;
  view.reduce = settings.reduce;
  if (editor?.on) { editor.frame(now, dt); return; }
  if (!playing) {
    if (now - sceneAt > 14000 || !sceneAt) sceneAt = now;
    const k = Math.floor(now / 14000) % SCENES.length, f = settings.reduce ? 0.5 : (now % 14000) / 14000; const [x, y] = SCENES[k];
    view.frame(st, [x + (f - 0.5) * 5, y + (f - 0.5) * 1.5], now, dt); return;
  }
  fighting(now); hovering(now); ghosting(now); due += dt;
  while (due >= DT) { due -= DT; const b = !lost && st.step(input()); if (b) link?.send(b); }
  const self = st.self(due / DT, dt);
  view.xray = !!hud && hud.inv.hands.some((i) => i && (i.p === 'RPD' || (i.p === 'TRayScanner' && i.on))); view.frame(st, self, now, dt); drawBubbles(now); hud?.progress(st.tick + due / DT - 1, view.toScreen(self[0], self[1] - 0.85));
  if (now - slow > 250) {
    slow = now; const s = Math.max(0, Math.floor(st.tick / 20));
    const a = document.querySelector('#area'); if (a) { a.textContent = areaAt(st.x, st.y)?.name ?? a.textContent; $('#clock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; shift.clock(s); }
    if (tip >= 0 && tip < TIPS.length && now - tipT > 1200 && TIPS[tip].done()) { tip++; drawTip(); }
  }
}

async function start() {
  applySettings(); watchScreen(); setVolume(settings.volume);
  const bar = $('#load i');
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  await loadAtlas((f) => { bar.style.width = `${Math.round(f * 100)}%`; });
  await Promise.all([view.start($('#game')), document.fonts.load('600 20px "Barlow Condensed"')]);
  listen(view.canvas); $('#hud').addEventListener('pointerdown', (e) => { if ((e.target as HTMLElement).closest('#bar')) handTouched = true; wakeAudio(); });
  setGo({
    solo: (plan, mode, again) => connect((ev) => solo(ev, plan, mode, again)), edit: () => edit(),
    join: (c) => connect((ev) => online(c, ev, () => stationId)),
    host: async (o) => { const r = await fetch('/api/rooms', { method: 'POST', body: JSON.stringify(o) }).catch(() => { throw new Error('No online host is answering here.'); }); const m = await r.json().catch(() => ({ error: 'No online host is answering here.' })); if (!m.code) throw new Error(m.error); connect((ev) => online(m.code, ev, () => stationId)); },
  });
  backdrop(); $('#load').remove(); requestAnimationFrame(frame);
  const code = new URLSearchParams(location.search).get('join')?.toUpperCase();
  if (code && hasServer) connect((ev) => online(code, ev, () => stationId)); else title();
  if ('serviceWorker' in navigator && import.meta.env.PROD && hasServer) navigator.serviceWorker.register('./sw.js').catch(() => { /* play without offline support */ });
}
start().catch((e) => { console.error(e); $('#load').replaceChildren(h('p', {}, 'The game could not start on this browser. It needs WebGL, which may be turned off.')); });
(window as any).deadshift = { get editor() { return editor; }, st, view, stats, get MAP() { return MAP; }, fabric, act, ask, get hud() { return hud; } };
void HUMAN_INDEX; void joinCode;
