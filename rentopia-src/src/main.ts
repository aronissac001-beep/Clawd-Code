import './ui/styles.css';
import { startMusic, unlock } from './audio/audio';
import type { BotLevel } from './engine/types';
import { Director } from './game/director';
import {
  HOST_KEY, SOLO_KEY, hostGame, joinGame, lastJoined, soloSession, type Session, type SessionUpdate,
} from './game/session';
import { HostCore } from './net/host';
import { makeCode, normalizeCode } from './net/protocol';
import { World } from './render/world';
import { h } from './ui/dom';
import { GameUI, rulesHtml } from './ui/game-ui';
import {
  hideScreens, joinUrl, loadProfile, profileCard, qrBlock, saveProfile, seatList, settingsCard, share, showScreen,
  tokenPicker, type Profile,
} from './ui/lobby';

const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');

// ---------------------------------------------------------------- iOS guards

document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
let lastTouchEnd = 0;
document.addEventListener('touchend', (e) => {
  const now = Date.now();
  if (now - lastTouchEnd < 300 && !(e.target as HTMLElement).closest('input')) e.preventDefault();
  lastTouchEnd = now;
}, { passive: false });
document.addEventListener('touchmove', (e) => {
  if (!(e.target as HTMLElement).closest('.panel, .screen, #players')) e.preventDefault();
}, { passive: false });
const firstTap = () => { unlock(); startMusic(); };
document.addEventListener('pointerdown', firstTap, { capture: true });

// ---------------------------------------------------------------- wake lock

let wakeLock: WakeLockSentinel | null = null;
let wantWake = false;
async function requestWake() {
  wantWake = true;
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch { /* not allowed right now */ }
}
function releaseWake() {
  wantWake = false;
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && wantWake) requestWake();
});

// ---------------------------------------------------------------- app

class App {
  world: World;
  profile: Profile = loadProfile();
  session: Session | null = null;
  ui: GameUI | null = null;
  director: Director | null = null;

  constructor() {
    this.world = new World(document.getElementById('gl') as HTMLCanvasElement);
    (window as unknown as { app: App }).app = this;
  }

  boot() {
    document.getElementById('loader')?.classList.add('done');
    setTimeout(() => document.getElementById('loader')?.remove(), 600);
    const join = params.get('join');
    const resumeRoom = params.get('room');
    if (resumeRoom && params.has('host')) {
      const save = HostCore.load(HOST_KEY);
      if (save && save.code === resumeRoom) return this.startHost(save.code, save);
    }
    if (join) return this.joinScreen(normalizeCode(join));
    this.home();
    this.a2hsHint();
  }

  // ---------------------------------------------------------------- screens

  home() {
    this.teardown();
    const soloSave = HostCore.load(SOLO_KEY);
    const hostSave = HostCore.load(HOST_KEY);
    const rejoin = lastJoined();
    const nameOk = () => this.profile.name.length > 0;
    const buttons = h('div', { class: 'card' });
    const need = (fn: () => void) => () => {
      if (!nameOk()) {
        this.profile.name = ['Sunny', 'Ace', 'Lucky', 'Penny', 'Scout', 'Captain'][this.profile.token];
        saveProfile(this.profile);
      }
      fn();
    };
    buttons.append(
      h('button', { class: 'btn primary wide', onclick: need(() => this.soloScreen()) }, '🎲 Play vs bots'),
      h('button', { class: 'btn wide', onclick: need(() => this.startHost(makeCode())) }, '📡 Host a game'),
      h('button', { class: 'btn wide', onclick: need(() => this.joinScreen('')) }, '🔗 Join a game'),
    );
    const resume = h('div', { class: 'card' }, h('h3', {}, 'Continue'));
    if (soloSave?.state) resume.append(h('button', { class: 'btn green wide', onclick: () => this.startSolo(soloSave) }, '▶ Resume solo game'));
    if (hostSave) resume.append(h('button', { class: 'btn green wide', onclick: () => this.startHost(hostSave.code, hostSave) }, `▶ Resume hosting room ${hostSave.code}`));
    if (rejoin && !hostSave) resume.append(h('button', { class: 'btn green wide', onclick: need(() => this.startJoin(rejoin)) }, `▶ Rejoin room ${rejoin}`));
    showScreen(
      h('div', { class: 'logo' }, 'Rentopia'),
      h('div', { class: 'tagline' }, 'Buy the city. Bankrupt your friends.'),
      profileCard(this.profile, () => {}),
      resume.children.length > 1 ? resume : null,
      buttons,
      h('button', { class: 'btn ghost wide', onclick: () => showScreen(h('div', { class: 'card' }, h('h3', {}, 'How to play'), rulesHtml()), h('button', { class: 'btn wide', onclick: () => this.home() }, 'Back')) }, '📖 How to play'),
      h('div', { class: 'muted' }, 'An original property-trading game. Works best added to your Home Screen.'),
    );
  }

  soloScreen() {
    let bots = 3;
    let level: BotLevel = 'normal';
    const settings = { ...((HostCore.load(SOLO_KEY)?.lobby.settings) ?? {}) };
    const seg = (opts: [string, () => boolean, () => void][]) => {
      const el = h('div', { class: 'seg' });
      const draw = () => {
        el.innerHTML = '';
        opts.forEach(([label, on, set]) => el.append(h('button', { class: on() ? 'on' : '', onclick: () => { set(); draw(); } }, label)));
      };
      draw();
      return el;
    };
    const tmp = new HostCore(this.profile.clientId, this.profile, 'TMP', 'rentopia:tmp', null);
    tmp.dispose();
    const st = { ...tmp.lobby.settings, ...settings };
    showScreen(
      h('div', { class: 'logo', style: { fontSize: '40px', marginTop: '2vh' } }, 'Solo game'),
      h('div', { class: 'card' }, h('h3', {}, 'Opponents'),
        seg([1, 2, 3, 4, 5].map((n) => [String(n), () => bots === n, () => { bots = n; }])),
        h('h3', {}, 'Difficulty'),
        seg([['Easy', () => level === 'easy', () => { level = 'easy'; }], ['Normal', () => level === 'normal', () => { level = 'normal'; }]])),
      settingsCard(st, true, (p) => Object.assign(st, p)),
      h('button', { class: 'btn primary wide', onclick: () => {
        const s = soloSession(this.profile.clientId, this.profile);
        s.host!.clearSave();
        for (let k = 0; k < bots; k++) s.host!.addBot(level);
        s.host!.setSettings(st);
        this.enterGame(s);
        s.host!.start();
      } }, 'Start game'),
      h('button', { class: 'btn ghost wide', onclick: () => this.home() }, 'Back'),
    );
  }

  startSolo(save: NonNullable<ReturnType<typeof HostCore.load>>) {
    const s = soloSession(this.profile.clientId, this.profile, save);
    this.enterGame(s);
  }

  async startHost(code: string, save?: NonNullable<ReturnType<typeof HostCore.load>>) {
    this.teardown();
    showScreen(h('div', { class: 'logo' }, 'Rentopia'), h('div', { class: 'muted' }, 'Opening room…'));
    if (!save) HostCore.load(HOST_KEY) && localStorage.removeItem(HOST_KEY);
    const s = await hostGame(this.profile.clientId, this.profile, code, save);
    this.session = s;
    history.replaceState(null, '', `?room=${code}&host=1${params.get('net') ? `&net=${params.get('net')}` : ''}${DEBUG ? '&debug' : ''}`);
    if (s.host!.lobby.started) return this.enterGame(s);
    const draw = () => {
      if (this.session !== s || s.host!.lobby.started) return;
      const lobby = s.host!.lobby;
      const startBtn = h('button', { class: 'btn primary wide', onclick: () => { this.enterGame(s); s.host!.start(); } }, `Start game (${lobby.seats.length} players)`);
      if (lobby.seats.length < 2) startBtn.setAttribute('disabled', '');
      const shareMsg = h('div', { class: 'muted' });
      const addRow = h('div', { class: 'row' },
        h('button', { class: 'btn ghost small', onclick: () => s.host!.addBot('easy') }, '+ Easy bot'),
        h('button', { class: 'btn ghost small', onclick: () => s.host!.addBot('normal') }, '+ Normal bot'));
      if (lobby.seats.length >= 6) addRow.querySelectorAll('button').forEach((b) => b.setAttribute('disabled', ''));
      showScreen(
        h('div', { class: 'card' }, h('h3', {}, 'Room code'), h('div', { class: 'roomcode', id: 'roomcode' }, lobby.code),
          qrBlock(joinUrl(lobby.code)),
          h('button', { class: 'btn wide', onclick: async () => { shareMsg.textContent = await share(lobby.code); } }, '📤 Share invite link'), shareMsg,
          h('div', { class: 'muted' }, 'Friends scan the code, open the link, or enter the room code.')),
        seatList(lobby, s.seat, { host: true, onRemove: (k) => s.host!.removeSeat(k), onLevel: (k) => s.host!.setBotLevel(k, lobby.seats[k].bot === 'easy' ? 'normal' : 'easy') }),
        addRow,
        settingsCard(lobby.settings, true, (p) => s.host!.setSettings(p)),
        startBtn,
        h('button', { class: 'btn ghost wide', onclick: () => { s.host!.clearSave(); this.home(); } }, 'Close room'),
      );
    };
    s.onUpdate(() => draw());
    draw();
  }

  joinScreen(code: string) {
    this.teardown();
    const input = h('input', { class: 'field code', placeholder: 'CODE', maxlength: 5, value: code, autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', inputmode: 'text' }) as HTMLInputElement;
    const err = h('div', { class: 'err' });
    const go = () => {
      const c = normalizeCode(input.value);
      if (c.length !== 5) { err.textContent = 'Room codes have 5 characters'; return; }
      if (!this.profile.name) { this.profile.name = 'Player'; saveProfile(this.profile); }
      this.startJoin(c);
    };
    input.addEventListener('input', () => { input.value = normalizeCode(input.value); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    showScreen(
      h('div', { class: 'logo', style: { fontSize: '40px' } }, 'Join a game'),
      profileCard(this.profile, () => {}),
      h('div', { class: 'card' }, h('h3', {}, 'Room code'), input, err, h('button', { class: 'btn primary wide', id: 'join-btn', onclick: go }, 'Join')),
      h('button', { class: 'btn ghost wide', onclick: () => { history.replaceState(null, '', location.pathname + (params.get('net') ? `?net=${params.get('net')}` : '')); this.home(); } }, 'Back'),
    );
  }

  startJoin(code: string) {
    this.teardown();
    const s = joinGame(this.profile.clientId, this.profile, code);
    this.session = s;
    const c = s.client!;
    const draw = () => {
      if (this.session !== s) return;
      if (c.status === 'rejected') {
        showScreen(h('div', { class: 'logo', style: { fontSize: '36px' } }, 'Can’t join'), h('div', { class: 'err' }, c.rejectReason), h('button', { class: 'btn wide', onclick: () => this.home() }, 'Back'));
        return;
      }
      if (c.lobby?.started && c.state) return this.enterGame(s);
      const status = c.status === 'online' ? 'Connected. Waiting for the host to start…' : c.status === 'connecting' ? `Looking for room ${code}…` : 'Reconnecting…';
      const me = c.seat;
      const lobby = c.lobby;
      showScreen(
        h('div', { class: 'card' }, h('h3', {}, 'Room'), h('div', { class: 'roomcode' }, code), h('div', { class: 'muted', id: 'join-status' }, status)),
        lobby ? h('div', { class: 'card' }, h('h3', {}, 'Your token'), tokenPicker(lobby.seats[me]?.token ?? this.profile.token, lobby.seats.filter((_, k) => k !== me).map((x) => x.token), (t) => { this.profile.token = t; saveProfile(this.profile); c.setProfile(this.profile.name, t); })) : null,
        lobby ? seatList(lobby, me) : null,
        lobby ? settingsCard(lobby.settings, false, () => {}) : null,
        h('button', { class: 'btn ghost wide', onclick: () => this.home() }, 'Leave'),
      );
    };
    s.onUpdate(() => draw());
    c.onStatus(() => draw());
    draw();
    setTimeout(() => { if (this.session === s && c.status === 'connecting') draw(); }, 6000);
  }

  // ---------------------------------------------------------------- game

  enterGame(s: Session) {
    if (this.ui && this.session === s) return;
    hideScreens();
    this.session = s;
    this.world.clearPodium();
    const ui = new GameUI(this.world, s);
    const director = new Director(this.world, ui, () => s.seat);
    ui.director = director;
    ui.onLeave = () => this.home();
    if (s.kind !== 'client') {
      ui.onPlayAgain = () => {
        const host = s.host!;
        const seats = host.lobby.seats;
        const settings = host.lobby.settings;
        this.teardown();
        if (s.kind === 'solo') {
          const ns = soloSession(this.profile.clientId, this.profile);
          ns.host!.clearSave();
          seats.filter((x) => x.bot).forEach((x) => ns.host!.addBot(x.bot!));
          ns.host!.setSettings(settings);
          this.enterGame(ns);
          ns.host!.start();
        } else this.startHost(makeCode());
      };
    }
    this.ui = ui;
    this.director = director;
    s.onUpdate((u: SessionUpdate) => {
      if (this.session !== s) return;
      director.push(u);
      ui.refresh();
    });
    if (s.state) director.push({ state: s.state, events: [], lobby: s.lobby, resync: true });
    requestWake();
  }

  teardown() {
    this.world.leaveGame();
    this.ui?.dispose();
    this.ui = null;
    this.director = null;
    this.session?.dispose();
    this.session = null;
    this.world.clearPodium();
    releaseWake();
  }

  // ---------------------------------------------------------------- iOS hint

  a2hsHint() {
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) && /Safari/.test(ua) && !/CriOS|FxiOS/.test(ua);
    const standalone = (navigator as Navigator & { standalone?: boolean }).standalone || matchMedia('(display-mode: standalone)').matches;
    if (!ios || standalone || localStorage.getItem('rentopia:a2hs')) return;
    localStorage.setItem('rentopia:a2hs', '1');
    const el = h('div', { id: 'a2hs' }, 'For full-screen play: tap ', h('b', {}, 'Share'), ' ⬆ then ', h('b', {}, 'Add to Home Screen'), '.',
      h('button', { 'aria-label': 'Close', onclick: () => el.remove() }, '✕'));
    document.body.append(el);
    setTimeout(() => el.remove(), 12000);
  }
}

// ---------------------------------------------------------------- debug overlay

function debugOverlay(app: App) {
  const el = h('div', { id: 'debug' });
  document.body.append(el);
  setInterval(() => {
    const st = app.world.stats;
    const s = app.session;
    const c = s?.client;
    const lines = [
      `fps ${st.fps || 'idle'}  calls ${st.calls}  tris ${st.triangles}  tex ${st.textures}`,
      `net ${s ? s.netStatus() : '-'}${c ? `  ${c.transportStatus}  reconnects ${c.reconnects}  skew ${c.clockOffset}ms` : ''}`,
      `seq ${s?.state?.seq ?? '-'}  phase ${s?.state?.phase.k ?? '-'}  seat ${s?.seat ?? '-'}`,
    ];
    el.textContent = lines.join('\n');
  }, 500);
}

const app = new App();
// Let the loader paint the board texture work before showing the home screen.
requestAnimationFrame(() => setTimeout(() => {
  app.boot();
  if (DEBUG) debugOverlay(app);
}, 50));
