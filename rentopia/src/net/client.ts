// A joining player. Sends intents, renders whatever the host broadcasts, and keeps
// reconnecting (iOS drops WebRTC when the app is backgrounded or the screen locks).
import type { GameEvent, GameState, Intent } from '../engine/types';
import type { HostMsg, LobbyState, Msg } from './protocol';
import { openTransport, type Transport } from './transport';

export type NetStatus = 'connecting' | 'online' | 'reconnecting' | 'rejected' | 'closed';

export interface ClientUpdate {
  state: GameState | null;
  events: GameEvent[];
  lobby: LobbyState | null;
  resync: boolean;
}

const STALE_MS = 8_000;

export class ClientCore {
  lobby: LobbyState | null = null;
  state: GameState | null = null;
  seat = -1;
  status: NetStatus = 'connecting';
  rejectReason = '';
  clockOffset = 0;
  rtt = 0;
  reconnects = 0;
  private transport: Transport | null = null;
  private hostPeer: string | null = null;
  private lastHostMsg = 0;
  private listeners: ((u: ClientUpdate) => void)[] = [];
  private statusListeners: (() => void)[] = [];
  private errorListeners: ((e: string) => void)[] = [];
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private nonce = 0;
  private reconnecting = false;
  private disposed = false;

  constructor(public code: string, public clientId: string, private profile: { name: string; token: number }) {
    this.connect();
    this.watchdog = setInterval(() => this.check(), 1000);
    document.addEventListener('visibilitychange', this.onVisible);
    window.addEventListener('pagehide', this.onHide);
  }

  onUpdate(cb: (u: ClientUpdate) => void) { this.listeners.push(cb); }
  onStatus(cb: () => void) { this.statusListeners.push(cb); }
  onError(cb: (e: string) => void) { this.errorListeners.push(cb); }

  get transportStatus() { return this.transport?.status() ?? 'none'; }
  hostNow() { return Date.now() + this.clockOffset; }

  private setStatus(s: NetStatus) {
    if (this.status === s) return;
    this.status = s;
    this.statusListeners.forEach((f) => f());
  }

  private async connect() {
    try {
      const t = await openTransport(this.code);
      if (this.disposed) { t.close(); return; }
      this.transport = t;
      this.lastHostMsg = Date.now();
      t.onMessage((m, from) => this.onMessage(m, from));
      t.onJoin(() => this.hello());
      t.onLeave((peer) => {
        if (peer === this.hostPeer) {
          this.hostPeer = null;
          this.setStatus('reconnecting');
        }
      });
      this.hello();
    } catch {
      this.setStatus('reconnecting');
    }
  }

  private hello() {
    this.send({ t: 'hello', v: 1, clientId: this.clientId, name: this.profile.name, token: this.profile.token });
  }

  setProfile(name: string, token: number) {
    this.profile = { name, token };
    this.hello();
  }

  private send(m: Msg) {
    this.transport?.send(m, this.hostPeer ?? undefined);
  }

  sendIntent(intent: Intent) {
    this.send({ t: 'intent', clientId: this.clientId, intent, n: ++this.nonce });
  }

  private onMessage(m: Msg, from: string) {
    if (!('host' in m)) return;
    const hm = m as HostMsg;
    if ('clientId' in hm && hm.clientId !== this.clientId) return;
    this.hostPeer = from;
    this.lastHostMsg = Date.now();
    if (this.status !== 'rejected') this.setStatus('online');
    switch (hm.t) {
      case 'lobby':
        this.lobby = hm.lobby;
        this.seat = hm.lobby.seats.findIndex((s) => s.clientId === this.clientId);
        this.emit({ state: this.state, events: [], lobby: this.lobby, resync: false });
        return;
      case 'welcome':
        this.seat = hm.seat;
        return;
      case 'reject':
        this.rejectReason = hm.reason;
        this.setStatus('rejected');
        return;
      case 'state': {
        this.clockOffset = hm.now - Date.now();
        // Snapshots are complete, so an older one is simply skipped.
        if (this.state && hm.state.seq < this.state.seq) return;
        if (this.state && hm.state.seq === this.state.seq && !hm.resync) return;
        const resync = hm.resync || (this.state != null && hm.state.seq > this.state.seq + 1 && hm.events.length === 0);
        this.state = hm.state;
        this.emit({ state: hm.state, events: hm.resync ? [] : hm.events, lobby: this.lobby, resync });
        return;
      }
      case 'ping':
        this.clockOffset = hm.now - Date.now();
        if (this.state && hm.seq > this.state.seq) this.send({ t: 'sync', clientId: this.clientId });
        return;
      case 'error':
        this.errorListeners.forEach((f) => f(hm.error));
        return;
    }
  }

  private emit(u: ClientUpdate) {
    this.listeners.forEach((f) => f(u));
  }

  private check() {
    if (this.disposed || this.status === 'rejected') return;
    if (Date.now() - this.lastHostMsg > STALE_MS) {
      this.setStatus('reconnecting');
      this.reconnect();
    }
  }

  /** Tear down and join the room again from scratch. */
  async reconnect() {
    if (this.reconnecting || this.disposed) return;
    this.reconnecting = true;
    this.reconnects++;
    this.transport?.close();
    this.transport = null;
    this.hostPeer = null;
    await new Promise((r) => setTimeout(r, 400));
    await this.connect();
    this.lastHostMsg = Date.now();
    this.reconnecting = false;
  }

  /** Debug / tests: simulate the phone going to sleep. */
  dropConnection() {
    this.transport?.close();
    this.transport = null;
    this.hostPeer = null;
    this.lastHostMsg = 0;
    this.setStatus('reconnecting');
  }

  private onVisible = () => {
    if (document.visibilityState !== 'visible' || this.disposed) return;
    // Ask for a fresh snapshot; if the host doesn't answer quickly, rejoin.
    const before = this.lastHostMsg;
    this.send({ t: 'sync', clientId: this.clientId });
    this.hello();
    setTimeout(() => {
      if (this.lastHostMsg === before) this.reconnect();
    }, 2500);
  };

  private onHide = () => {
    this.send({ t: 'bye', clientId: this.clientId });
  };

  dispose() {
    this.disposed = true;
    this.send({ t: 'bye', clientId: this.clientId });
    if (this.watchdog) clearInterval(this.watchdog);
    document.removeEventListener('visibilitychange', this.onVisible);
    window.removeEventListener('pagehide', this.onHide);
    this.transport?.close();
    this.setStatus('closed');
    this.listeners = [];
  }
}
