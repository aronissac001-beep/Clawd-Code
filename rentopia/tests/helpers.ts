import { applyIntent, createGame, tick } from '../src/engine/engine';
import { decide } from '../src/engine/bots';
import { int } from '../src/engine/rng';
import { DEFAULT_SETTINGS, type GameEvent, type GameState, type Intent, type Settings, type SpeedFace } from '../src/engine/types';

export const T0 = 1_000_000;

export function newGame(n = 2, settings: Partial<Settings> = {}, seed = 42): GameState {
  const seats = Array.from({ length: n }, (_, i) => ({ name: `P${i}`, token: i, bot: null }));
  const { state } = createGame(seats, {
    ...DEFAULT_SETTINGS,
    dealProperties: false, speedDie: false, timeLimitMin: 0, turnTimerSec: 0, quickAuction: true,
    ...settings,
  }, seed, T0);
  state.current = 0;
  return state;
}

const FACES: SpeedFace[] = [1, 2, 3, 'bus', 'express', 'express'];

/** Find an rng state so the next roll gives exactly these dice (and speed face). */
export function forceDice(s: GameState, d1: number, d2: number, face?: SpeedFace) {
  for (let seed = 1; seed < 5_000_000; seed++) {
    const probe = { rng: seed };
    if (int(probe, 6) + 1 !== d1 || int(probe, 6) + 1 !== d2) continue;
    if (face !== undefined && FACES[int(probe, 6)] !== face) continue;
    s.rng = seed;
    return;
  }
  throw new Error('no seed');
}

export function act(s: GameState, seat: number, intent: Intent, now = T0): { state: GameState; events: GameEvent[] } {
  const r = applyIntent(s, seat, intent, now);
  if (!r.ok) throw new Error(`${intent.t}: ${r.error}`);
  return { state: r.state, events: r.events };
}

export function fails(s: GameState, seat: number, intent: Intent): string {
  const r = applyIntent(s, seat, intent, T0);
  if (r.ok) throw new Error(`expected ${intent.t} to fail`);
  return r.error;
}

export function own(s: GameState, p: number, ...tiles: number[]) {
  for (const t of tiles) s.props[t].owner = p;
}

export function rollTo(s: GameState, seat: number, d1: number, d2: number, face?: SpeedFace) {
  forceDice(s, d1, d2, face);
  return act(s, seat, { t: 'roll' });
}

/** Let bots play every seat until the game ends. Returns the final state and action count. */
export function playOut(s: GameState, maxActions = 20000) {
  let now = T0;
  let actions = 0;
  while (s.phase.k !== 'gameover' && actions < maxActions) {
    now += 500;
    const t = tick(s, now);
    if (t) { s = t.state; continue; }
    let acted = false;
    for (const p of s.players) {
      const it = decide(s, p.id, p.bot ?? 'normal');
      if (!it) continue;
      const r = applyIntent(s, p.id, it, now);
      if (!r.ok) throw new Error(`bot ${p.id} ${JSON.stringify(it)} -> ${r.error} in ${s.phase.k}`);
      s = r.state;
      acted = true;
      actions++;
      break;
    }
    if (!acted && s.phase.k !== 'auction') throw new Error(`stuck in ${s.phase.k}`);
  }
  return { state: s, actions };
}
