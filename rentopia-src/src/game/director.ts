// Turns the host's ordered event list into a show: dice, hops, coins, cards...
// It owns the "shown" state, which lags the real state until the show catches up.
import * as THREE from 'three';
import { sfx } from '../audio/audio';
import { GO_SALARY } from '../engine/board';
import type { GameEvent, GameState } from '../engine/types';
import { tileLocal } from '../render/layout';
import { flushTweens, timeScale, wait } from '../render/tween';
import { BOT_SPEED, TURBO } from '../config/flags';
import type { World } from '../render/world';
import { describe } from './describe';
import type { SessionUpdate } from './session';

export interface Stage {
  /** Fly coins between HUD chips (null = bank) and update the shown balances. */
  money(from: number | null, to: number | null, amount: number, cash: number[]): Promise<void>;
  setCash(cash: number[], animate: boolean): void;
  feed(text: string): void;
  banner(text: string): void;
  card(deck: 'fortune' | 'townhall', text: string, mine: boolean): Promise<void>;
  chipNdc(seat: number): { x: number; y: number };
  /** Floating text over a board tile (or over the dice when tile is null). */
  pop(text: string, tile: number | null, tone: 'good' | 'bad' | 'gold'): void;
  log(line: string): void;
  refresh(): void;
  gameOver(state: GameState): void;
}

export class Director {
  shown: GameState | null = null;
  busy = false;
  private queue: SessionUpdate[] = [];
  private cash: number[] = [];
  throwPower = 1;
  /** Set when the player taps to fast-forward someone else's turn. */
  hurry = false;

  constructor(private world: World, private stage: Stage, private mySeat: () => number) {}

  push(u: SessionUpdate) {
    if (!u.state) return;
    this.queue.push(u);
    if (!this.busy) this.run();
  }

  private async run() {
    this.busy = true;
    this.stage.refresh();
    while (this.queue.length) {
      // Fall behind (bots playing fast, or coming back from the background)? Speed up.
      const u = this.queue.shift()!;
      const next = u.state!;
      const prev = this.shown;
      const actor = prev?.players[prev.current];
      const others = !!prev && prev.current !== this.mySeat();
      if (!others) this.hurry = false;
      timeScale.value = TURBO * (this.queue.length > 2 ? 3 : this.queue.length > 0 ? 1.7 : 1)
        * (actor?.bot ? BOT_SPEED : 1) * (others && this.hurry ? 2.5 : 1);
      const players = prev && prev.players.length === next.players.length;
      if (!prev || !players || u.resync || this.queue.length > 6) {
        flushTweens();
        this.world.sync(next);
        this.cash = next.players.map((p) => p.cash);
        this.stage.setCash(this.cash, false);
        this.shown = next;
        if (next.phase.k === 'gameover') this.stage.gameOver(next);
        continue;
      }
      try {
        await this.play(u.events, prev, next);
      } catch (e) {
        console.error(e);
      }
      this.world.sync(next);
      this.cash = next.players.map((p) => p.cash);
      this.stage.setCash(this.cash, true);
      this.shown = next;
      this.stage.refresh();
    }
    timeScale.value = TURBO;
    this.busy = false;
    this.stage.refresh();
  }

  private async play(events: GameEvent[], prev: GameState, next: GameState) {
    const w = this.world;
    // A working copy we move pieces on as events play.
    const view: GameState = JSON.parse(JSON.stringify(prev));
    const me = this.mySeat();
    for (let k = 0; k < events.length; k++) {
      const e = events[k];
      const line = e.t === 'turn' && e.p === me ? 'Your turn' : describe(e, next);
      if (line) {
        this.stage.feed(line);
        this.stage.log(line);
      }
      switch (e.t) {
        case 'turn':
          w.rig.releaseUser();
          w.rig.overview();
          if (e.p === me && next.players[me] && !next.players[me].bankrupt) {
            sfx.turn();
            this.stage.banner('Your turn!');
          }
          await wait(250);
          break;
        case 'deal':
          view.players[e.p] && e.tiles.forEach((t) => { view.props[t].owner = e.p; });
          w.syncProps(view);
          await wait(250);
          break;
        case 'dice':
          sfx.shake();
          await w.rollDice(e.d, e.s, this.throwPower, (n) => sfx.diceHit(n));
          this.throwPower = 1;
          {
            const extra = typeof e.s === 'number' && !view.players[e.p].inJail ? e.s : 0;
            this.stage.pop(String(e.d[0] + e.d[1] + extra), null, 'gold');
          }
          if (e.doubles && !view.players[e.p].inJail) this.stage.banner('Doubles!');
          await wait(250);
          break;
        case 'move': {
          view.players[e.p].pos = e.from;
          await w.hop(view, e.p, e.from, e.steps, (_tile, last) => {
            if (last) sfx.land();
            else sfx.hop(_tile);
          });
          view.players[e.p].pos = e.to;
          w.landGlow.flash(e.to);
          break;
        }
        case 'warp':
          sfx.whoosh();
          view.players[e.p].pos = e.to;
          await w.warp(view, e.p, e.to, true);
          break;
        case 'jail':
          view.players[e.p].inJail = true;
          sfx.jail();
          if (e.p === me) this.stage.banner('Busted!');
          await w.bars.set(true, true);
          await wait(300);
          break;
        case 'unjail': {
          view.players[e.p].inJail = false;
          sfx.unjail();
          const anyone = view.players.some((p) => p.inJail && !p.bankrupt);
          await w.bars.set(anyone, true);
          break;
        }
        case 'money': {
          if (e.from != null) this.cash[e.from] -= e.amount;
          if (e.to != null) this.cash[e.to] += e.amount;
          if (e.reason === 'payday') {
            const go = tileLocal(0, 0, 0);
            sfx.payday();
            w.glow.flash(0);
            w.coins.burst(go.x, go.z);
            if (e.to === me) this.stage.banner(`Payday! +$${GO_SALARY}`);
            this.stage.pop(`+$${GO_SALARY}`, 0, e.to === me ? 'good' : 'gold');
          } else if (e.reason.startsWith('rent:')) {
            sfx.pay();
            this.stage.pop(`Rent $${e.amount}`, Number(e.reason.slice(5)), e.from === me ? 'bad' : e.to === me ? 'good' : 'gold');
          } else if (e.to != null && e.from == null) {
            sfx.coin();
          } else {
            sfx.pay();
            const quiet = e.reason.startsWith('buy:') || e.reason === 'build' || e.reason === 'lift mortgage' || e.reason === 'auction';
            if (e.from != null && e.to == null && !quiet) {
              this.stage.pop(`-$${e.amount}`, view.players[e.from].pos, e.from === me ? 'bad' : 'gold');
            }
          }
          if (!e.reason.startsWith('buy:')) await this.stage.money(e.from, e.to, e.amount, [...this.cash]);
          else this.stage.setCash(this.cash, true);
          break;
        }
        case 'buy':
          view.props[e.tile].owner = e.p;
          sfx.buy();
          w.markers.sync(view);
          w.buildings.sync(view, { tile: e.tile, kind: 'buy' });
          await w.deed.play(e.tile, this.stage.chipNdc(e.p));
          break;
        case 'build': case 'sell-house':
          view.props[e.tile].houses = e.houses;
          if (e.t === 'build') sfx.build();
          else sfx.pay();
          await (w.buildings.sync(view, e.t === 'build' ? { tile: e.tile, kind: 'build' } : undefined) ?? wait(150));
          break;
        case 'mortgage':
          view.props[e.tile].mortgaged = e.on;
          w.syncProps(view);
          sfx.coin();
          break;
        case 'transfer':
          view.props[e.tile].owner = e.to;
          if (e.to == null) { view.props[e.tile].houses = 0; view.props[e.tile].mortgaged = false; }
          w.syncProps(view);
          await wait(120);
          break;
        case 'card':
          sfx.card();
          await this.stage.card(e.deck, e.text, e.p === me);
          break;
        case 'auction':
          sfx.gavel();
          break;
        case 'bid':
          sfx.bid();
          break;
        case 'auction-end':
          sfx.gavel();
          if (e.winner != null) {
            view.props[e.tile].owner = e.winner;
            w.markers.sync(view);
            w.buildings.sync(view, { tile: e.tile, kind: 'buy' });
            sfx.buy();
            await w.deed.play(e.tile, this.stage.chipNdc(e.winner));
          }
          break;
        case 'debt':
          sfx.alarm();
          if (e.p === me) this.stage.banner('Raise cash!');
          break;
        case 'bankrupt':
          view.players[e.p].bankrupt = true;
          sfx.bankrupt();
          this.stage.banner(`${next.players[e.p].name} is bankrupt`);
          await w.tipOver(e.p);
          break;
        case 'trade':
          if (e.status === 'accepted') sfx.trade();
          if (e.status === 'proposed' && e.to === me) sfx.turn();
          break;
        case 'gameover':
          w.sync(next);
          sfx.win();
          this.stage.gameOver(next);
          break;
        default:
          break;
      }
    }
  }

  /** Screen position of a world point in NDC (used for coin flights from tiles). */
  ndc(p: THREE.Vector3) {
    return p.clone().project(this.world.camera);
  }
}
