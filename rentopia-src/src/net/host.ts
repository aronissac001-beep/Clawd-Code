// The authoritative host. Runs the only copy of the rules engine, the bots, the
// timers, saves after every action, and broadcasts state + events to clients.
// Solo mode is the same thing with no transport.
import { decide } from '../engine/bots';
import { animEstimateMs, applyIntent, createGame, pendingActors, setConnected, tick } from '../engine/engine';
import type { BotLevel, GameEvent, GameState, Intent, Settings } from '../engine/types';
import { DEFAULT_SETTINGS } from '../engine/types';
import { AUTOPLAY, BOT_SPEED, TURBO } from '../config/flags';
import type { ClientMsg, LobbyState, Msg, SeatInfo } from './protocol';
import type { Transport } from './transport';

export const BOT_NAMES = ['Mabel', 'Otto', 'Pip', 'Juno', 'Rex', 'Hazel', 'Milo', 'Ivy'];
export const DISCONNECT_GRACE_MS = 10_000;
const AFK_STEP_MS = 1_800;
const BOT_THINK_MS = 650;

export interface Update {
  state: GameState | null;
  events: GameEvent[];
  lobby: LobbyState;
  resync: boolean;
}

export interface HostSave {
  v: 1;
  code: string;
  lobby: LobbyState;
  state: GameState | null;
  savedAt: number;
}

export class HostCore {
  lobby: LobbyState;
  state: GameState | null = null;
  private peerToClient = new Map<string, string>();
  private listeners: ((u: Update) => void)[] = [];
  private busyUntil = 0;
  private afk = new Set<number>();
  private disconnectedAt = new Map<number, number>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private lastActionAt = 0;

  constructor(
    public readonly myClientId: string,
    profile: { name: string; token: number },
    code: string,
    private saveKey: string,
    private transport: Transport | null,
    restore?: HostSave,
  ) {
    if (restore) {
      this.lobby = restore.lobby;
      this.state = restore.state;
      // Everyone but us starts disconnected until they say hello again.
      this.lobby.seats.forEach((s, k) => {
        if (s.clientId && s.clientId !== myClientId) {
          s.connected = false;
          this.disconnectedAt.set(k, Date.now());
        }
      });
      if (this.state) {
        // Time stood still while the host was away: shift every clock forward.
        const gap = Math.max(0, Date.now() - restore.savedAt);
        const st = this.state;
        if (st.deadline != null) st.deadline += gap;
        if (st.endsAt != null) st.endsAt += gap;
        if (st.phase.k === 'auction') st.phase.endsAt += gap;
        if (st.trade) st.trade.expiresAt += gap;
        this.lobby.seats.forEach((s, k) => {
          if (this.state && this.state.players[k]) this.state = setConnected(this.state, k, s.connected || !!s.bot);
        });
      }
    } else {
      this.lobby = {
        code,
        seats: [{ name: profile.name, token: profile.token, bot: null, clientId: myClientId, connected: true }],
        settings: { ...DEFAULT_SETTINGS },
        started: false,
      };
    }
    this.attach(transport);
    this.timer = setInterval(() => this.step(Date.now()), 200);
    this.pingTimer = setInterval(() => this.ping(), 2500);
  }

  get mySeat() { return this.lobby.seats.findIndex((s) => s.clientId === this.myClientId); }

  onUpdate(cb: (u: Update) => void) { this.listeners.push(cb); }

  attach(t: Transport | null) {
    this.transport = t;
    if (!t) return;
    t.onMessage((m, from) => this.onMessage(m, from));
    t.onJoin(() => this.broadcastLobby());
    t.onLeave((peer) => {
      const cid = this.peerToClient.get(peer);
      this.peerToClient.delete(peer);
      if (!cid) return;
      if ([...this.peerToClient.values()].includes(cid)) return;
      this.markConnected(cid, false);
    });
  }

  dispose() {
    if (this.timer) clearInterval(this.timer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.transport?.close();
    this.listeners = [];
  }

  // ---------------------------------------------------------------- lobby

  addBot(level: BotLevel) {
    if (this.lobby.started || this.lobby.seats.length >= 6) return;
    const used = new Set(this.lobby.seats.map((s) => s.token));
    const token = [0, 1, 2, 3, 4, 5].find((t) => !used.has(t))!;
    const names = BOT_NAMES.filter((n) => !this.lobby.seats.some((s) => s.name === n));
    this.lobby.seats.push({ name: names[0] ?? 'Bot', token, bot: level, clientId: null, connected: true });
    this.lobbyChanged();
  }

  setBotLevel(seat: number, level: BotLevel) {
    const s = this.lobby.seats[seat];
    if (!s?.bot || this.lobby.started) return;
    s.bot = level;
    this.lobbyChanged();
  }

  removeSeat(seat: number) {
    if (this.lobby.started || seat === this.mySeat) return;
    this.lobby.seats.splice(seat, 1);
    this.lobbyChanged();
  }

  setSettings(p: Partial<Settings>) {
    if (this.lobby.started) return;
    this.lobby.settings = { ...this.lobby.settings, ...p };
    this.lobbyChanged();
  }

  setProfile(name: string, token: number) {
    const me = this.lobby.seats[this.mySeat];
    if (!me || this.lobby.started) return;
    me.name = name;
    if (!this.lobby.seats.some((s, k) => k !== this.mySeat && s.token === token)) me.token = token;
    this.lobbyChanged();
  }

  start(seed = (Math.random() * 2 ** 31) | 0) {
    if (this.lobby.started || this.lobby.seats.length < 2) return;
    const now = Date.now();
    const { state, events } = createGame(
      this.lobby.seats.map((s) => ({ name: s.name, token: s.token, bot: s.bot })),
      this.lobby.settings, seed, now,
    );
    this.lobby.started = true;
    this.state = state;
    this.lobby.seats.forEach((s, k) => { this.state = setConnected(this.state!, k, s.connected || !!s.bot); });
    this.broadcastLobby();
    this.commit(this.state!, events, now);
  }

  private lobbyChanged() {
    this.save();
    this.broadcastLobby();
    this.emit({ state: this.state, events: [], lobby: this.lobby, resync: false });
  }

  private broadcastLobby() {
    this.transport?.send({ t: 'lobby', lobby: this.lobby, host: true });
  }

  // ---------------------------------------------------------------- messages

  private onMessage(m: Msg, from: string) {
    if ('host' in m) return; // another host? ignore
    const cm = m as ClientMsg;
    switch (cm.t) {
      case 'hello': return this.hello(cm, from);
      case 'intent': {
        const seat = this.lobby.seats.findIndex((s) => s.clientId === cm.clientId);
        if (seat < 0) return;
        this.peerToClient.set(from, cm.clientId);
        if (!this.lobby.seats[seat].connected) this.markConnected(cm.clientId, true);
        const err = this.submit(seat, cm.intent);
        if (err) this.transport?.send({ t: 'error', clientId: cm.clientId, n: cm.n, error: err, host: true }, from);
        return;
      }
      case 'sync':
        this.sendSnapshot(from);
        return;
      case 'bye':
        this.markConnected(cm.clientId, false);
        return;
    }
  }

  private hello(m: Extract<ClientMsg, { t: 'hello' }>, from: string) {
    this.peerToClient.set(from, m.clientId);
    let seat = this.lobby.seats.findIndex((s) => s.clientId === m.clientId);
    if (seat < 0) {
      if (this.lobby.started) {
        this.transport?.send({ t: 'reject', clientId: m.clientId, reason: 'This game has already started.', host: true }, from);
        return;
      }
      if (this.lobby.seats.length >= 6) {
        this.transport?.send({ t: 'reject', clientId: m.clientId, reason: 'This room is full.', host: true }, from);
        return;
      }
      const used = new Set(this.lobby.seats.map((s) => s.token));
      const token = used.has(m.token) ? [0, 1, 2, 3, 4, 5].find((t) => !used.has(t))! : m.token;
      const seatInfo: SeatInfo = { name: m.name.slice(0, 14) || 'Player', token, bot: null, clientId: m.clientId, connected: true };
      this.lobby.seats.push(seatInfo);
      seat = this.lobby.seats.length - 1;
      this.save();
    } else if (!this.lobby.started) {
      const s = this.lobby.seats[seat];
      s.name = m.name.slice(0, 14) || s.name;
      const used = new Set(this.lobby.seats.filter((_, k) => k !== seat).map((x) => x.token));
      if (!used.has(m.token)) s.token = m.token;
    }
    this.transport?.send({ t: 'welcome', seat, clientId: m.clientId, host: true }, from);
    this.markConnected(m.clientId, true, true);
    this.broadcastLobby();
    this.sendSnapshot(from);
    this.emit({ state: this.state, events: [], lobby: this.lobby, resync: false });
  }

  private markConnected(clientId: string, on: boolean, quiet = false) {
    const seat = this.lobby.seats.findIndex((s) => s.clientId === clientId);
    if (seat < 0 || clientId === this.myClientId) return;
    const s = this.lobby.seats[seat];
    if (s.connected === on && quiet) return;
    s.connected = on;
    if (on) this.disconnectedAt.delete(seat);
    else this.disconnectedAt.set(seat, Date.now());
    if (this.state && this.state.players[seat]) {
      this.state = setConnected(this.state, seat, on);
      this.save();
      this.broadcastState([], false);
    }
    if (!this.lobby.started) {
      // In the lobby, a player who leaves frees their seat after a grace period.
      if (!on) {
        setTimeout(() => {
          const k = this.lobby.seats.findIndex((x) => x.clientId === clientId);
          if (!this.lobby.started && k >= 0 && !this.lobby.seats[k].connected) this.removeSeat(k);
        }, 8000);
      }
      this.lobbyChanged();
    } else {
      this.emit({ state: this.state, events: [], lobby: this.lobby, resync: false });
    }
  }

  private sendSnapshot(to: string) {
    if (!this.transport) return;
    this.transport.send({ t: 'lobby', lobby: this.lobby, host: true }, to);
    if (this.state) this.transport.send({ t: 'state', state: this.state, events: [], now: Date.now(), resync: true, host: true }, to);
  }

  private ping() {
    if (!this.transport) return;
    this.transport.send({ t: 'ping', now: Date.now(), seq: this.state?.seq ?? 0, host: true });
  }

  // ---------------------------------------------------------------- game

  /** Apply an intent from a seat. Returns an error message, or null. */
  submit(seat: number, intent: Intent): string | null {
    if (!this.state) return 'The game has not started';
    const now = Date.now();
    const r = applyIntent(this.state, seat, intent, now);
    if (!r.ok) return r.error;
    this.afk.delete(seat);
    this.commit(r.state, r.events, now);
    return null;
  }

  private commit(state: GameState, events: GameEvent[], now: number) {
    const actor = this.state?.players[this.state.current];
    const speed = actor?.bot ? BOT_SPEED : 1;
    this.state = state;
    this.lastActionAt = now;
    this.busyUntil = now + (animEstimateMs(events) + 250) / (TURBO * speed);
    this.save();
    this.broadcastState(events, false);
  }

  private broadcastState(events: GameEvent[], resync: boolean) {
    if (!this.state) return;
    this.transport?.send({ t: 'state', state: this.state, events, now: Date.now(), resync, host: true });
    this.emit({ state: this.state, events, lobby: this.lobby, resync });
  }

  private emit(u: Update) {
    for (const l of this.listeners) l(u);
  }

  /** Timers, bots, auto-play for absent or timed-out players. */
  step(now: number) {
    const s = this.state;
    if (!s || s.phase.k === 'gameover') return;
    const t = tick(s, now);
    if (t) {
      this.commit(t.state, t.events, now);
      return;
    }
    if (now < this.busyUntil) return;

    // Bots (and anyone marked away) act one at a time, with a little thinking pause.
    const candidates = new Set<number>(pendingActors(s));
    if (s.trade) candidates.add(s.trade.to);
    for (const seat of candidates) {
      const p = s.players[seat];
      if (!p || p.bankrupt) continue;
      const away = this.isAway(seat, now);
      const brain = p.bot ?? (AUTOPLAY && seat === this.mySeat ? 'normal' : null);
      if (!brain && !away) continue;
      const delay = (brain ? BOT_THINK_MS : AFK_STEP_MS) / TURBO;
      if (now - this.lastActionAt < delay) return;
      const intent = decide(s, seat, brain ?? 'auto');
      if (!intent) continue;
      const r = applyIntent(s, seat, intent, now);
      if (r.ok) {
        this.commit(r.state, r.events, now);
        return;
      }
    }

    // Turn timer ran out for a present human: act for them once and mark them away.
    if (s.deadline != null && now >= s.deadline && s.phase.k !== 'auction') {
      const seat = s.current;
      const p = s.players[seat];
      if (!p.bot) {
        const intent = decide(s, seat, 'auto');
        if (intent) {
          const r = applyIntent(s, seat, intent, now);
          if (r.ok) {
            this.afk.add(seat);
            this.commit(r.state, r.events, now);
          }
        }
      }
    }
  }

  private isAway(seat: number, now: number): boolean {
    if (this.afk.has(seat)) return true;
    const at = this.disconnectedAt.get(seat);
    return at != null && now - at > DISCONNECT_GRACE_MS && now - this.busyUntil > 0;
  }

  // ---------------------------------------------------------------- persistence

  save() {
    try {
      const data: HostSave = { v: 1, code: this.lobby.code, lobby: this.lobby, state: this.state, savedAt: Date.now() };
      localStorage.setItem(this.saveKey, JSON.stringify(data));
      // Summary for the Clawd Arcade hub ("Saved · turn N" on the Rentopia card).
      if (this.state && this.state.phase.k !== 'gameover') {
        localStorage.setItem('rentopia.meta', JSON.stringify({ date: Date.now(), turn: this.state.turn }));
      }
    } catch { /* storage full or private mode */ }
  }

  clearSave() {
    try {
      localStorage.removeItem(this.saveKey);
      localStorage.removeItem('rentopia.meta');
    } catch { /* ignore */ }
  }

  static load(key: string): HostSave | null {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const d = JSON.parse(raw) as HostSave;
      if (d.v !== 1) return null;
      if (Date.now() - d.savedAt > 24 * 3600_000) return null;
      if (d.state?.phase.k === 'gameover') return null;
      return d;
    } catch {
      return null;
    }
  }
}
