// Ties it together: loading, the connection, thumbs and keys, and the frame loop.
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-600.css';
import './style.css';
import { PROTOS, PROTO_INDEX } from '../sim/content.ts';
import { DT } from '../sim/move.ts';
import type { MoveInput } from '../sim/move.ts';
import { HUMAN_INDEX, POS, S, Writer, encodeSnapshot } from '../sim/wire.ts';
import { MAP, State, areaAt, fabric } from './state.ts';
import type { Person } from './state.ts';
import { View } from './view.ts';
import { loadAtlas } from './atlas.ts';
import { Hud } from './hud.ts';
import { $, applySettings, buzz, h, settings } from './dom.ts';
import { hideMenu, jobs, me, setGo, settingsScreen, title } from './menu.ts';
import { hasServer, online, solo } from './net.ts';
import type { Link } from './net.ts';
import { play, setVolume, wakeAudio } from './audio.ts';

const st = new State(), view = new View();
let link: Link | null = null, hud: Hud | null = null, playing = false, lost = false, joinCode = '';
const act = (i: object) => link?.send(JSON.stringify({ t: 'act', i })), ask = (m: object) => link?.send(JSON.stringify(m));

// ---- the station seen from the title screen: the same map, with nobody in it ------------------
function backdrop() {
  st.reset(0); view.menu = true;
  const updates = MAP.entities.flatMap((e, i) => (PROTOS[e.p] && !/SurveillanceCam/.test(e.p) ? [{ id: i + 1, proto: PROTO_INDEX.get(e.p)!, x: (e.x + 0.5) * POS, y: (e.y + 0.5) * POS, state: PROTOS[e.p].door ? 0 : (e.d ?? 0) | (/light/i.test(e.p) ? S.on : 0), extra: e.color ? JSON.stringify({ col: e.color }) : undefined }] : []));
  st.snapshot(encodeSnapshot(new Writer(), { tick: 1, ack: 0, x: 0, y: 0, factor: 1, dir: 0, updates, removed: [] }));
}
const SCENES = [[37, 21], [55, 30], [22, 40], [78, 34], [60, 52]];
let sceneAt = 0;

// ---- connecting ---------------------------------------------------------------------------------
function connect(make: (ev: any) => Link) {
  screenWait('Connecting…');
  link = make({
    state(s: string, why?: string) {
      if (s === 'refused') { leave(why || 'The shift is over.'); return; }
      lost = s === 'lost'; const l = document.querySelector<HTMLElement>('#line'); if (l) l.hidden = !lost;
      if (lost) { stick = null; keys.clear(); }
    },
    data: (d: string | Uint8Array) => { if (typeof d === 'string') message(JSON.parse(d)); else if (playing) st.snapshot(d); },
  });
}
function screenWait(text: string) { const m = $('#menu'); m.hidden = false; m.className = 'wait'; m.replaceChildren(h('p', {}, text)); }
function leave(note = '') {
  if (link && !note) link.send('{"t":"leave"}');
  link?.close(); link = null; hud = null; playing = false; lost = false; $('#hud').replaceChildren(); $('#hud').hidden = true;
  view.shiftY = view.shiftX = 0; history.replaceState(null, '', location.pathname); backdrop(); title(note);
}

function message(m: any) {
  switch (m.t) {
    case 'lobby': joinCode = m.code; if (!m.solo) history.replaceState(null, '', `?join=${m.code}`); jobs(m, () => { ask({ t: 'join', name: me.name, job: me.job, look: me.look }); }, () => leave()); break;
    case 'welcome': welcome(m); break;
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
    case 'see': view.show(st, m.l); if (m.l.some((e: any) => e[0] === 'h' && e[1] === st.me && e[2] !== 'Drip')) hud?.struck(); break;
    case 'me': st.me2 = m; hud?.feel(m); break;
    case 'point': view.ping(m.x, m.y, 0xff5a3c); break;
    case 'muted': hud?.toast(m.names.length ? `Muted: ${m.names.join(', ')}` : 'Nobody is muted.'); break;
  }
}

function welcome(m: any) {
  hideMenu(); view.menu = false; st.reset(m.id); playing = true;
  const old = hud, el = $('#hud'); el.hidden = false; bubbles.clear();
  hud = new Hud(el, st, act); hud.ask = ask; hud.name = m.name; hud.job = m.job; hud.code = m.code; hud.host = m.host; hud.solo = m.solo;
  if (old) hud.crew = old.crew;
  aiming($('#aim'));
  for (const l of m.log ?? []) hud.chat(l, false);
  hud.askVerbs = (x, y, id) => { radialAt = [x, y]; ask({ t: 'verbs', id }); };
  hud.worldDrop = (x, y) => view.toWorld(x, y);
  hud.onLeave = () => leave(); hud.onSettings = () => { settingsScreen(hideMenu); };
  hud.onSheet = (tall) => { const side = innerWidth > innerHeight; view.shiftY = tall && !side ? ($('#sheet').getBoundingClientRect().top + 60 - innerHeight) / 2 : 0; view.shiftX = tall && side ? (settings.left ? 1 : -1) * $('#sheet').offsetWidth / 2 : 0; };
  hud.nearest = () => { let best = '', bd = 7; for (const t of st.things.values()) if (t.human && t.id !== st.me) { const d = Math.hypot(t.x - st.x, t.y - st.y); if (d < bd) { bd = d; best = (t.extra as Person).n; } } return best.split(' ')[0]; };
  if (m.back) { const b = m.back; hud.toast(`Welcome back. You were away ${b.away < 90 ? `${b.away} seconds` : `${Math.round(b.away / 60)} minutes`}.${b.stood ? ` A stand-in kept you safe in ${b.where}.` : ''}`); for (const l of b.missed) hud.toast(l); }
  startedAt = performance.now() - m.tick * 50; tips();
  if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => { /* battery low, or not allowed */ });
}
let startedAt = 0;

// ---- first-time tips, each gone once done -----------------------------------------------------------
let tip = -1;
const TIPS = [
  { text: 'Put your thumb here and drag. Push further to run.', at: 'left', done: () => st.moving },
  { text: 'Tap things to use them. Hold your finger on something for every option.', at: 'mid', done: () => tapped > 1 },
  { text: 'Your two hands. Tap one to switch, tap it again to use what it holds.', at: 'right', done: () => handTouched },
];
let tapped = 0, handTouched = false, tipT = 0;
function tips() { if (!settings.tips || tip >= 0) return; tip = 0; tapped = 0; drawTip(); }
function drawTip() {
  document.querySelector('#tip')?.remove(); tipT = performance.now();
  if (tip >= TIPS.length) { settings.tips = false; applySettings(); return; }
  $('#hud').append(h('div', { id: 'tip', class: TIPS[tip].at }, h('p', {}, TIPS[tip].text), h('button', { class: 'link', onclick: () => { tip = TIPS.length; drawTip(); } }, 'Skip tips')));
}

// ---- speech over heads ---------------------------------------------------------------------------------
const bubbles = new Map<number, { el: HTMLElement; until: number; half?: number }>();
function bubble(id: number, text: string, ch: string) {
  bubbles.get(id)?.el.remove();
  const el = h('div', { class: `bubble ${ch === 'whisper' ? 'quiet' : ch !== 'local' ? 'radio' : ''}` }, h('span', {}, text.length > 90 ? `${text.slice(0, 88)}…` : text));
  document.querySelector('#bubbles')?.append(el); bubbles.set(id, { el, until: performance.now() + 2200 + text.length * 55 });
}
function drawBubbles(now: number) {
  for (const [id, b] of bubbles) {
    const p = st.things.has(id) ? view.place(id) : undefined;
    if (!p || now > b.until) { b.el.remove(); bubbles.delete(id); continue; }
    const [x, y] = view.toScreen(p[0], p[1] - 0.62), half = (b.half ||= (b.el.firstElementChild as HTMLElement).offsetWidth / 2), at = Math.max(half + 6, Math.min(innerWidth - half - 6, x));
    b.el.hidden = x < -20 || y < 0 || x > innerWidth + 20 || y > innerHeight;
    b.el.style.transform = `translate(${Math.round(at)}px,${Math.round(Math.max(96, y))}px)`; b.el.style.setProperty('--tail', `${Math.round(half + x - at)}px`);
  }
}

// ---- thumbs ------------------------------------------------------------------------------------------------
interface Touch { id: number; x: number; y: number; t: number; stick: boolean; held: number }
const touches = new Map<number, Touch>();
let aim: { id: number; x: number; y: number; a: number | null; sent: number } | null = null;
let stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null, radialAt: [number, number] | null = null;
const STICK = 58;
function listen(c: HTMLElement) {
  c.addEventListener('pointerdown', (e) => {
    wakeAudio(); if (!playing || !hud) return;
    e.preventDefault(); (document.activeElement as HTMLElement)?.blur?.();
    hud.closeRadial();
    if (e.button === 2) { hold(e.clientX, e.clientY); return; }
    if (e.button === 1) { const [x, y] = view.toWorld(e.clientX, e.clientY); act({ t: 'point', x, y }); return; }
    const side = settings.left ? e.clientX > innerWidth * 0.5 : e.clientX < innerWidth * 0.5;
    const pad = e.pointerType !== 'mouse' && side && !stick && !hud.throwing;
    const t: Touch = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), stick: pad, held: 0 };
    t.held = window.setTimeout(() => { if (touches.get(t.id) === t && stick?.id !== t.id) { touches.delete(t.id); buzz(18); hold(t.x, t.y); } }, pad ? 520 : 400);
    touches.set(e.pointerId, t); try { c.setPointerCapture(e.pointerId); } catch { /* gone already */ }
  });
  c.addEventListener('pointermove', (e) => {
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
    const t = touches.get(e.pointerId); if (!t) return; touches.delete(e.pointerId); clearTimeout(t.held);
    if (stick?.id === t.id) { stick = null; drawStick(); return; }
    if (e.type === 'pointerup') tap(t.x, t.y);
  };
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  c.addEventListener('contextmenu', (e) => e.preventDefault());
}
/** The second thumb: push to aim. A gun fires while you push; anything else swings wide when you let go. */
function aiming(el: HTMLElement) {
  const knob = el.firstElementChild as HTMLElement;
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); wakeAudio(); el.setPointerCapture(e.pointerId); const r = el.getBoundingClientRect(); aim = { id: e.pointerId, x: r.left + r.width / 2, y: r.top + r.height / 2, a: null, sent: 0 }; });
  el.addEventListener('pointermove', (e) => {
    if (aim?.id !== e.pointerId) return; const dx = e.clientX - aim.x, dy = e.clientY - aim.y, d = Math.hypot(dx, dy), k = Math.min(1, 44 / Math.max(d, 1)); knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
    aim.a = d > 16 ? Math.atan2(dy, dx) : null; el.classList.toggle('on', aim.a != null);
    if (hud?.gun && performance.now() - aim.sent > 60) { aim.sent = performance.now(); act({ t: 'aim', a: aim.a }); }
  });
  const end = (e: PointerEvent) => {
    if (aim?.id !== e.pointerId) return; const { a } = aim; aim = null; knob.style.transform = ''; el.classList.remove('on');
    if (hud?.gun) act({ t: 'aim', a: null }); else if (e.type === 'pointerup') { buzz(10); act({ t: 'swing', a: a ?? [Math.PI / 2, -Math.PI / 2, 0, Math.PI][st.dir] }); }
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
function drawStick() {
  const el = document.querySelector<HTMLElement>('#stick'); if (!el) return;
  el.classList.toggle('on', !!stick); if (!stick) { el.style.transform = ''; (el.firstElementChild as HTMLElement).style.transform = ''; return; }
  el.style.left = `${stick.x}px`; el.style.top = `${stick.y}px`;
  (el.firstElementChild as HTMLElement).style.transform = `translate(${stick.dx * STICK}px,${stick.dy * STICK}px)`;
  el.classList.toggle('run', Math.hypot(stick.dx, stick.dy) > 0.72);
}
function tap(px: number, py: number) {
  if (!hud) return; tapped++;
  const [x, y] = view.toWorld(px, py), held = !!hud.inv.hands[hud.inv.active];
  if (hud.throwing) { act({ t: 'throw', x, y }); hud.setThrow(false); view.ping(x, y); return; }
  if (hud.placing) { act({ t: 'build', id: hud.placing, x, y }); view.ping(Math.floor(x) + 0.5, Math.floor(y) + 0.5, 0x7fd0c4); hud.place2(''); return; }
  if (hud.sheet && hud.sheet !== 'bag' && innerWidth < innerHeight) { hud.close(); return; }
  const t = view.pick(st, x, y, held);
  if (hud.combat) { buzz(8); const foe = t && !t.def.item && t.id !== st.me ? t : null; act({ t: 'hit', id: foe?.id, x, y }); view.ping(foe?.human ? view.place(foe.id)![0] : x, foe?.human ? view.place(foe.id)![1] : y, 0xff5a3c); return; }
  buzz(6);
  // Tools and materials work on the wall or empty frame itself, even with broken glass lying in it.
  const job = hud.inv.hands[hud.inv.active]?.p, def = job ? PROTOS[job] : undefined, solid = t?.def.item && (def?.tool || def?.stack) && fabric.wall[Math.floor(y) * MAP.w + Math.floor(x)];
  if (t && !solid) { view.ping(...(t.def.item || t.human ? view.place(t.id)! : [Math.floor(x) + 0.5, Math.floor(y) + 0.5] as [number, number])); act({ t: 'tap', id: t.id }); }
  else { if (held) view.ping(x, y); act({ t: 'tile', x, y }); }
}
function hold(px: number, py: number) { tapped++; radialAt = [px, py]; const [x, y] = view.toWorld(px, py); ask({ t: 'verbs', x, y }); }

const keys = new Set<string>();
addEventListener('keydown', (e) => {
  if (!playing || !hud || /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) { if (e.key === 'Escape') hud?.close(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.code; keys.add(k); if (e.repeat) return;
  if (k === 'KeyX') act({ t: 'swap' }); else if (k === 'KeyZ' || k === 'KeyE') act({ t: 'use' }); else if (k === 'KeyQ') act({ t: 'drop' }); else if (k === 'KeyR') hud.setThrow(!hud.throwing);
  else if (k === 'KeyF') hud.fight(); else if (k === 'KeyT' || k === 'Enter') { e.preventDefault(); hud.open('chat'); } else if (k === 'KeyB' || k === 'KeyI') $('#b-bag').click(); else if (k === 'KeyM') hud.toggle('pda'); else if (k === 'Escape') { hud.closeRadial(); hud.sheet ? hud.close() : hud.toggle('menu'); }
});
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); stick = null; drawStick(); });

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
  if (!playing) {
    if (now - sceneAt > 14000 || !sceneAt) sceneAt = now;
    const k = Math.floor(now / 14000) % SCENES.length, f = settings.reduce ? 0.5 : (now % 14000) / 14000; const [x, y] = SCENES[k];
    view.frame(st, [x + (f - 0.5) * 5, y + (f - 0.5) * 1.5], now, dt); return;
  }
  due += dt;
  while (due >= DT) { due -= DT; const b = !lost && st.step(input()); if (b) link?.send(b); }
  const self = st.self(due / DT, dt);
  view.frame(st, self, now, dt); drawBubbles(now); hud?.progress(st.tick + due / DT - 1, view.toScreen(self[0], self[1] - 0.85));
  if (now - slow > 250) {
    slow = now; const s = Math.max(0, Math.floor((now - startedAt) / 1000));
    const a = document.querySelector('#area'); if (a) { a.textContent = areaAt(st.x, st.y)?.name ?? a.textContent; $('#clock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
    if (tip >= 0 && tip < TIPS.length && now - tipT > 1200 && TIPS[tip].done()) { tip++; drawTip(); }
  }
}

async function start() {
  applySettings(); setVolume(settings.volume);
  const bar = $('#load i');
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  await loadAtlas((f) => { bar.style.width = `${Math.round(f * 100)}%`; });
  await Promise.all([view.start($('#game')), document.fonts.load('600 20px "Barlow Condensed"')]);
  listen(view.canvas); $('#hud').addEventListener('pointerdown', (e) => { if ((e.target as HTMLElement).closest('#hands')) handTouched = true; wakeAudio(); });
  setGo({
    solo: () => connect((ev) => solo(ev)),
    join: (c) => connect((ev) => online(c, ev)),
    host: async (o) => { const r = await fetch('/api/rooms', { method: 'POST', body: JSON.stringify(o) }).catch(() => { throw new Error('No online host is answering here.'); }); const m = await r.json().catch(() => ({ error: 'No online host is answering here.' })); if (!m.code) throw new Error(m.error); connect((ev) => online(m.code, ev)); },
  });
  backdrop(); $('#load').remove(); requestAnimationFrame(frame);
  const code = new URLSearchParams(location.search).get('join')?.toUpperCase();
  if (code && hasServer) connect((ev) => online(code, ev)); else title();
  if ('serviceWorker' in navigator && import.meta.env.PROD && hasServer) navigator.serviceWorker.register('./sw.js').catch(() => { /* play without offline support */ });
}
start().catch((e) => { console.error(e); $('#load').replaceChildren(h('p', {}, 'The game could not start on this browser. It needs WebGL, which may be turned off.')); });
(window as any).deadshift = { st, view, stats, MAP, fabric, act, ask, get hud() { return hud; } };
void HUMAN_INDEX; void joinCode;
