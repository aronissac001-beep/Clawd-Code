// Message transports. The game only needs "send JSON to one peer or everyone" and
// presence events, so both implementations share this small interface.
import { APP_ID, ICE_SERVERS } from '../config/ice';
import type { Msg } from './protocol';

export interface Transport {
  readonly kind: 'p2p' | 'local';
  readonly selfId: string;
  send(msg: Msg, to?: string): void;
  onMessage(cb: (msg: Msg, from: string) => void): void;
  onJoin(cb: (peer: string) => void): void;
  onLeave(cb: (peer: string) => void): void;
  peers(): string[];
  close(): void;
  /** Debug: drop the connection as if the phone went to sleep. */
  status(): string;
}

type Handlers = { msg: ((m: Msg, from: string) => void)[]; join: ((p: string) => void)[]; leave: ((p: string) => void)[] };

/** WebRTC data channels via Trystero (public Nostr relays for signalling). */
export async function trysteroTransport(code: string): Promise<Transport> {
  const { joinRoom } = await import('trystero');
  const room = joinRoom({ appId: APP_ID, rtcConfig: { iceServers: ICE_SERVERS } }, `room-${code}`);
  const action = room.makeAction<string>('m');
  const h: Handlers = { msg: [], join: [], leave: [] };
  const peers = new Set<string>();
  let closed = false;
  const self = await room.getSelf().then((s) => s.peerId).catch(() => 'self');
  action.onMessage((data, ctx) => {
    let m: Msg;
    try { m = JSON.parse(data) as Msg; } catch { return; }
    h.msg.forEach((f) => f(m, ctx.peerId));
  });
  room.onPeerJoin(({ peerId }) => {
    peers.add(peerId);
    h.join.forEach((f) => f(peerId));
  });
  room.onPeerLeave(({ peerId }) => {
    peers.delete(peerId);
    h.leave.forEach((f) => f(peerId));
  });
  return {
    kind: 'p2p',
    selfId: self,
    send(msg, to) {
      if (closed) return;
      const data = JSON.stringify(msg);
      action.send(data, to ? { target: to } : undefined).catch(() => {});
    },
    onMessage: (cb) => h.msg.push(cb),
    onJoin: (cb) => h.join.push(cb),
    onLeave: (cb) => h.leave.push(cb),
    peers: () => [...peers],
    close() {
      closed = true;
      room.leave().catch(() => {});
    },
    status: () => (closed ? 'closed' : `p2p ${peers.size} peer(s)`),
  };
}

/**
 * Same-browser transport over BroadcastChannel: lets two tabs play together with
 * no network at all (?net=local). Used by the automated multiplayer tests.
 */
export function localTransport(code: string): Transport {
  const ch = new BroadcastChannel(`rentopia-${code}`);
  const selfId = crypto.randomUUID().slice(0, 8);
  const h: Handlers = { msg: [], join: [], leave: [] };
  const seen = new Map<string, number>();
  let closed = false;
  type Frame = { from: string; to?: string; msg?: Msg; beat?: 1; bye?: 1 };
  const post = (f: Frame) => { if (!closed) ch.postMessage(f); };
  ch.onmessage = (e: MessageEvent<Frame>) => {
    const f = e.data;
    if (closed || f.from === selfId) return;
    if (f.bye) {
      if (seen.delete(f.from)) h.leave.forEach((cb) => cb(f.from));
      return;
    }
    if (!seen.has(f.from)) {
      seen.set(f.from, Date.now());
      h.join.forEach((cb) => cb(f.from));
      post({ from: selfId, beat: 1 });
    }
    seen.set(f.from, Date.now());
    if (f.msg && (!f.to || f.to === selfId)) h.msg.forEach((cb) => cb(f.msg!, f.from));
  };
  const beat = setInterval(() => {
    post({ from: selfId, beat: 1 });
    const now = Date.now();
    for (const [id, t] of seen) {
      if (now - t > 5000) {
        seen.delete(id);
        h.leave.forEach((cb) => cb(id));
      }
    }
  }, 1000);
  setTimeout(() => post({ from: selfId, beat: 1 }), 0);
  return {
    kind: 'local',
    selfId,
    send: (msg, to) => post({ from: selfId, to, msg }),
    onMessage: (cb) => h.msg.push(cb),
    onJoin: (cb) => h.join.push(cb),
    onLeave: (cb) => h.leave.push(cb),
    peers: () => [...seen.keys()],
    close() {
      post({ from: selfId, bye: 1 });
      closed = true;
      clearInterval(beat);
      ch.close();
    },
    status: () => (closed ? 'closed' : `local ${seen.size} peer(s)`),
  };
}

export function netMode(): 'local' | 'p2p' {
  return new URLSearchParams(location.search).get('net') === 'local' ? 'local' : 'p2p';
}

export async function openTransport(code: string): Promise<Transport> {
  return netMode() === 'local' ? localTransport(code) : trysteroTransport(code);
}
