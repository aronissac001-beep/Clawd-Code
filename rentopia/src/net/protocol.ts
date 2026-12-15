import type { BotLevel, GameEvent, GameState, Intent, Settings } from '../engine/types';

export interface SeatInfo {
  name: string;
  token: number;
  bot: BotLevel | null;
  /** Stable id of the device controlling this seat (null for bots). */
  clientId: string | null;
  connected: boolean;
}

export interface LobbyState {
  code: string;
  seats: SeatInfo[];
  settings: Settings;
  started: boolean;
}

export type ClientMsg =
  | { t: 'hello'; v: 1; clientId: string; name: string; token: number }
  | { t: 'intent'; clientId: string; intent: Intent; n: number }
  | { t: 'sync'; clientId: string }
  | { t: 'bye'; clientId: string };

export type HostMsg =
  | { t: 'lobby'; lobby: LobbyState; host: true }
  | { t: 'welcome'; seat: number; clientId: string; host: true }
  | { t: 'reject'; clientId: string; reason: string; host: true }
  | { t: 'state'; state: GameState; events: GameEvent[]; now: number; resync: boolean; host: true }
  | { t: 'ping'; now: number; seq: number; host: true }
  | { t: 'error'; clientId: string; n: number; error: string; host: true };

export type Msg = ClientMsg | HostMsg;

export function makeCode(): string {
  // No easily confused characters (0/O, 1/I/L).
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  const r = crypto.getRandomValues(new Uint32Array(5));
  for (const n of r) s += abc[n % abc.length];
  return s;
}

export const normalizeCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
