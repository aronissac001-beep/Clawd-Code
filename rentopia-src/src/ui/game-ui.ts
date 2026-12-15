// In-game UI: player strip, contextual action sheet, deed cards, trades, auctions,
// cards, banners and coin flights. Rebuilt from state on every change.
import { TURBO } from '../config/flags';
import { isMuted, isMusicOn, setMuted, setMusic, sfx } from '../audio/audio';
import { BUYABLE, GROUP_COLORS, GROUP_LABEL, GROUPS, JAIL_FINE, TILES } from '../engine/board';
import {
  canBuild, canMortgage, canSell, canUnmortgage, mortgageValue, netWorth, rentFor, standings, unmortgageCost,
} from '../engine/engine';
import type { GameState, Intent, TradeOffer } from '../engine/types';
import type { Director, Stage } from '../game/director';
import type { Session } from '../game/session';
import { TOKENS } from '../render/tokens';
import type { World } from '../render/world';
import { $, clear, countTo, h, money, sleep } from './dom';
import { tokenIcon } from './icons';

type Modal = { el: HTMLElement; close: () => void; kind: string };

export class GameUI implements Stage {
  root: HTMLElement;
  private players!: HTMLElement;
  private sheet!: HTMLElement;
  private feedEl!: HTMLElement;
  private clock!: HTMLElement;
  private bannerEl!: HTMLElement;
  private modalRoot!: HTMLElement;
  private modal: Modal | null = null;
  private timer: ReturnType<typeof setInterval>;
  private seenTrade = 0;
  private lastSheetKey = '';
  private endShown = false;
  director!: Director;
  onLeave: () => void = () => {};
  onPlayAgain: (() => void) | null = null;
  private feedTimer: ReturnType<typeof setTimeout> | null = null;
  private lastTick = -1;
  private history: string[] = [];

  constructor(private world: World, private session: Session) {
    this.root = h('div', { id: 'game-ui' });
    this.build();
    document.body.append(this.root);
    world.onTileTap = (tile) => {
      if (this.hurryIfWatching()) return;
      this.openDeed(tile);
    };
    document.getElementById('gl')?.addEventListener('pointerdown', () => { this.hurryIfWatching(); });
    this.timer = setInterval(() => this.tickTimers(), 250);
    session.onError((e) => this.toast(e));
  }

  dispose() {
    clearInterval(this.timer);
    this.root.remove();
    this.world.onTileTap = null;
  }

  private get s(): GameState | null { return this.session.state; }
  private get shown(): GameState | null { return this.director?.shown ?? this.session.state; }
  private get me() { return this.session.seat; }

  private send(intent: Intent) {
    sfx.tap();
    this.session.send(intent);
  }

  // ---------------------------------------------------------------- skeleton

  private build() {
    this.players = h('div', { id: 'players' });
    this.clock = h('div', { id: 'clock', class: 'hidden' });
    const menu = h('button', { class: 'iconbtn', 'aria-label': 'Menu', onclick: () => this.openMenu() }, '☰');
    const top = h('div', { id: 'hud-top' }, this.players, h('div', { id: 'hud-right' }, menu, this.clock));
    this.feedEl = h('div', { id: 'feed' });
    this.sheet = h('div', { id: 'sheet' });
    this.modalRoot = h('div', { id: 'modal-root' });
    this.bannerEl = h('div', { id: 'banner' });
    this.root.append(top, this.feedEl, this.sheet, this.modalRoot, this.bannerEl, h('div', { id: 'toast' }));
    new ResizeObserver(() => this.layoutInsets()).observe(this.sheet);
    new ResizeObserver(() => this.layoutInsets()).observe(top);
  }

  private layoutInsets() {
    const top = $('#hud-top', this.root).getBoundingClientRect().bottom;
    const sh = this.sheet.getBoundingClientRect();
    const bottom = window.innerHeight - sh.top;
    document.documentElement.style.setProperty('--sheet-h', `${Math.round(bottom)}px`);
    if (window.innerWidth / window.innerHeight < 1) this.world.setInsets(top, bottom);
    else this.world.setInsets(top * 0.5, 0);
  }

  // ---------------------------------------------------------------- render

  refresh() {
    this.renderPlayers();
    this.renderSheet();
    this.maybeShowIncomingTrade();
    if (this.modal?.kind === 'deed' || this.modal?.kind === 'manage') this.modal.el.dispatchEvent(new Event('refresh'));
  }

  private renderPlayers() {
    const s = this.shown;
    if (!s) return;
    const latest = this.s ?? s;
    const chipKey = `${s.players.length}:${this.me}`;
    if (this.players.dataset.key !== chipKey) {
      this.players.dataset.key = chipKey;
      clear(this.players);
      s.players.forEach((p, k) => {
        const chip = h('div', { class: 'pchip', 'data-seat': k, style: { ['--c' as string]: TOKENS[p.token].color } as Partial<CSSStyleDeclaration> },
          h('div', { class: 'av', html: tokenIcon(p.token) }, h('i', { class: 'ring' })),
          h('div', { class: 'nm' }, k === this.me ? 'You' : p.name),
          h('div', { class: 'cash' }, money(p.cash)),
        );
        chip.addEventListener('click', () => this.openPlayer(k));
        (chip.querySelector('.cash') as HTMLElement).dataset.v = String(p.cash);
        this.players.append(chip);
      });
    }
    let leader = -1;
    let best = -1;
    latest.players.forEach((p, k) => {
      if (p.bankrupt) return;
      const w = netWorth(latest, k);
      if (w > best) { best = w; leader = k; } else if (w === best) leader = -1;
    });
    s.players.forEach((p, k) => {
      const chip = this.players.children[k] as HTMLElement;
      chip.classList.toggle('turn', latest.current === k && latest.phase.k !== 'gameover');
      chip.classList.toggle('out', latest.players[k].bankrupt);
      chip.classList.toggle('away', !latest.players[k].connected && !latest.players[k].bot);
      chip.classList.toggle('leader', k === leader);
      const ring = chip.querySelector('.ring') as HTMLElement;
      ring.style.display = latest.current === k && latest.deadline ? '' : 'none';
    });
  }

  setCash(cash: number[], animate: boolean) {
    cash.forEach((c, k) => {
      const el = this.players.children[k]?.querySelector('.cash') as HTMLElement | undefined;
      if (!el) return;
      if (animate) countTo(el, c);
      else { el.dataset.v = String(c); el.textContent = money(c); }
    });
  }

  chipNdc(seat: number) {
    const el = this.players.children[seat] as HTMLElement | undefined;
    if (!el) return { x: 0, y: 0.9 };
    const r = el.getBoundingClientRect();
    return { x: ((r.left + r.width / 2) / window.innerWidth) * 2 - 1, y: -(((r.top + r.height / 2) / window.innerHeight) * 2 - 1) };
  }

  private chipPoint(seat: number | null): { x: number; y: number } {
    if (seat == null) return { x: window.innerWidth / 2, y: window.innerHeight * 0.45 };
    const el = this.players.children[seat] as HTMLElement | undefined;
    if (!el) return { x: window.innerWidth / 2, y: 40 };
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  async money(from: number | null, to: number | null, amount: number, cash: number[]) {
    const a = this.chipPoint(from);
    const b = this.chipPoint(to);
    const n = Math.min(8, 2 + Math.floor(Math.log2(1 + amount / 20)));
    const coins: HTMLElement[] = [];
    for (let k = 0; k < n; k++) {
      const c = h('div', { class: 'flycoin' });
      c.style.left = `${a.x}px`;
      c.style.top = `${a.y}px`;
      document.body.append(c);
      coins.push(c);
      const mid = { x: (a.x + b.x) / 2 + (Math.random() - 0.5) * 80, y: Math.min(a.y, b.y) - 40 - Math.random() * 40 };
      c.animate([
        { transform: 'translate(0,0) scale(0.6)', opacity: 0 },
        { transform: `translate(${mid.x - a.x}px, ${mid.y - a.y}px) scale(1.1)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${b.x - a.x}px, ${b.y - a.y}px) scale(0.7)`, opacity: 0.9 },
      ], { duration: 520, delay: k * 45, easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'forwards' });
    }
    const num = h('div', { class: 'flynum' }, `${to === this.me ? '+' : from === this.me ? '-' : ''}${money(amount)}`);
    num.style.left = `${b.x}px`;
    num.style.top = `${b.y + 18}px`;
    num.style.color = to === this.me ? '#9ff5a8' : from === this.me ? '#ff9a8a' : '#fff3cf';
    document.body.append(num);
    num.animate([{ opacity: 0, transform: 'translate(-50%, 6px)' }, { opacity: 1, transform: 'translate(-50%, 18px)', offset: 0.3 }, { opacity: 0, transform: 'translate(-50%, 34px)' }], { duration: 1200, fill: 'forwards' });
    await sleep((380 + n * 45) / TURBO);
    this.setCash(cash, true);
    sfx.coin();
    setTimeout(() => { coins.forEach((c) => c.remove()); num.remove(); }, 1300);
  }

  /** Tap during someone else's animations: fast-forward them. */
  private hurryIfWatching(): boolean {
    const d = this.director;
    const s = d?.shown;
    if (!d?.busy || !s || s.current === this.me) return false;
    if (!d.hurry) {
      d.hurry = true;
      this.feed('Fast-forwarding…');
    }
    return true;
  }

  pop(text: string, tile: number | null, tone: 'good' | 'bad' | 'gold') {
    const at = this.world.screenOf(tile);
    const el = h('div', { class: `pop ${tone}${tile == null ? ' big' : ''}` }, text);
    el.style.left = `${at.x}px`;
    el.style.top = `${at.y}px`;
    document.body.append(el);
    el.animate([
      { opacity: 0, transform: 'translate(-50%, -30%) scale(0.5)' },
      { opacity: 1, transform: 'translate(-50%, -80%) scale(1.15)', offset: 0.2 },
      { opacity: 1, transform: 'translate(-50%, -110%) scale(1)', offset: 0.7 },
      { opacity: 0, transform: 'translate(-50%, -150%) scale(0.95)' },
    ], { duration: tile == null ? 1100 : 1500, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' });
    setTimeout(() => el.remove(), 1600);
  }

  log(line: string) {
    this.history.push(line);
    if (this.history.length > 120) this.history.shift();
  }

  private openLog() {
    const list = h('div', { class: 'log' }, ...[...this.history].reverse().map((l) => h('div', {}, l)));
    this.openModal('log', [h('h2', {}, 'Game log'), list, h('button', { class: 'btn wide', onclick: () => this.closeModal() }, 'Close')]);
  }

  feed(text: string) {
    this.feedEl.textContent = text;
    if (this.feedTimer) clearTimeout(this.feedTimer);
    this.feedTimer = setTimeout(() => { this.feedEl.textContent = ''; }, 4500);
  }

  banner(text: string) {
    this.bannerEl.textContent = text;
    this.bannerEl.classList.remove('show');
    void this.bannerEl.offsetWidth;
    this.bannerEl.classList.add('show');
  }

  toast(text: string) {
    sfx.error();
    const t = h('div', { class: 'toast' }, text);
    $('#toast', this.root).append(t);
    setTimeout(() => t.remove(), 2600);
  }

  async card(deck: 'fortune' | 'townhall', text: string, _mine: boolean) {
    const el = h('div', { class: `fcard ${deck}` }, h('h3', {}, deck === 'fortune' ? 'FORTUNE' : 'TOWN HALL'), h('p', {}, text));
    const back = h('div', { class: 'backdrop center' }, el);
    this.modalRoot.append(back);
    await new Promise<void>((resolve) => {
      const done = () => { back.remove(); resolve(); };
      back.addEventListener('click', done);
      setTimeout(done, 2600 / TURBO);
    });
  }

  // ---------------------------------------------------------------- action sheet

  private renderSheet() {
    const s = this.s;
    const me = this.me;
    if (!s || me < 0) return;
    const busy = this.director?.busy ?? false;
    const ph = s.phase;
    const p = s.players[me];
    const key = JSON.stringify([ph, s.current, busy, p.cash, p.inJail, p.bailPasses.length, s.trade?.id ?? 0, s.trade?.from, p.bankrupt]);
    if (key === this.lastSheetKey) return;
    this.lastSheetKey = key;
    clear(this.sheet);
    this.sheet.classList.toggle('busy', busy && ph.k !== 'auction');
    const add = (...els: (HTMLElement | null)[]) => els.forEach((e) => e && this.sheet.append(e));
    const title = (html: string) => h('div', { class: 'sheet-title', html });
    const btn = (label: string, cls: string, intent: Intent | (() => void), sub?: string) =>
      h('button', { class: `btn act ${cls}`, onclick: () => (typeof intent === 'function' ? (sfx.tap(), intent()) : this.send(intent)) },
        label, sub ? h('span', { class: 'sub' }, sub) : null);
    const sideButtons = () => h('div', { class: 'row' },
      btn('My properties', 'ghost small', () => this.openManage()),
      btn('Trade', 'ghost small', () => this.openTradeStart()));

    if (ph.k === 'gameover') {
      add(title('<b>Game over</b>'), h('div', { class: 'row' }, btn('Results', 'primary', () => this.showEnd(s)), btn('Leave', 'ghost', () => this.onLeave())));
      return;
    }
    if (p.bankrupt) {
      add(title("You're out of the game. Watching the rest…"), h('div', { class: 'row' }, btn('Leave game', 'ghost', () => this.confirmLeave())));
      return;
    }
    if (s.trade && s.trade.from === me) {
      add(title(`Waiting for <b>${s.players[s.trade.to].name}</b> to answer your offer…`), h('div', { class: 'row' }, btn('Cancel offer', 'ghost small', { t: 'trade-cancel' })));
    }
    if (s.trade && s.trade.to === me && ph.k !== 'auction') {
      add(h('div', { class: 'row' }, btn(`Trade offer from ${s.players[s.trade.from].name}`, 'primary', () => this.openIncomingTrade(true))));
    }

    if (ph.k === 'auction') {
      const t = TILES[ph.tile];
      const folded = ph.folded.includes(me);
      const leading = ph.highBidder === me;
      const color = t.group ? GROUP_COLORS[t.group] : '#888';
      add(title(`Auction · <b style="color:${color}">${t.name}</b> · list $${t.price}`));
      add(h('div', { class: 'sheet-title', html: ph.highBidder == null ? 'No bids yet' : `High bid <b>${money(ph.high)}</b> by <b>${leading ? 'you' : s.players[ph.highBidder].name}</b>` }));
      add(h('div', { class: 'timerbar' }, h('i', { id: 'auction-bar' })));
      if (folded) add(title('You passed.'));
      else {
        const incs = [10, 50, 100];
        add(h('div', { class: 'row' },
          ...incs.map((inc) => {
            const amt = ph.high + inc;
            const b = btn(money(amt), 'green stack', { t: 'bid', amount: amt }, `+${inc}`);
            if (amt > p.cash || leading) b.setAttribute('disabled', '');
            return b;
          }),
          (() => { const b = btn('Pass', 'ghost', { t: 'fold' }); if (leading) b.setAttribute('disabled', ''); return b; })(),
        ));
      }
      return;
    }

    if (s.current !== me) {
      const cur = s.players[s.current];
      add(title(`<b>${cur.name}</b> is playing…`), sideButtons());
      return;
    }

    switch (ph.k) {
      case 'preroll': {
        if (p.inJail) {
          add(title(`You're in the Lockup${p.jailTurns ? ` (try ${p.jailTurns + 1} of 3)` : ''}`));
          const row = h('div', { class: 'row' }, this.rollButton('Roll', 'doubles'));
          const side = h('div', { class: 'side' });
          const pay = btn(`Pay $${JAIL_FINE}`, '', { t: 'pay-fine' });
          if (p.cash < JAIL_FINE) pay.setAttribute('disabled', '');
          side.append(pay);
          if (p.bailPasses.length) side.append(btn('Bail Pass', 'primary', { t: 'use-pass' }));
          row.prepend(side);
          add(h('div', { class: 'rollwrap' }, row), sideButtons());
        } else {
          add(title(s.doubles > 0 ? 'Doubles: roll again!' : 'Your turn'),
            h('div', { class: 'rollwrap' }, this.rollButton('ROLL', 'or swipe up')), sideButtons());
        }
        break;
      }
      case 'bus': {
        const [a, b] = ph.d;
        add(title('🚌 <b>Bus!</b> Choose how far to go'));
        const opt = (steps: number, choice: 0 | 1 | 2) => btn(`${steps}`, choice === 2 ? 'primary' : '', { t: 'bus', choice }, TILES[(p.pos + steps) % 40].name);
        add(h('div', { class: 'row' }, opt(a, 0), opt(b, 1), opt(a + b, 2)));
        break;
      }
      case 'buy': {
        const t = TILES[ph.tile];
        const color = t.group ? GROUP_COLORS[t.group] : '#bbb';
        add(title(`Buy <b style="color:${color}">${t.name}</b>?`));
        const set = t.group ? GROUPS[t.group] : BUYABLE.filter((i) => TILES[i].kind === t.kind);
        const have = set.filter((i) => s.props[i].owner === me).length;
        const label = t.group ? `${GROUP_LABEL[t.group]} set` : t.kind === 'station' ? 'stations' : 'Works';
        const others = set.filter((i) => i !== ph.tile && s.props[i].owner != null && s.props[i].owner !== me).length;
        const hint = have + 1 === set.length ? `<b class="ok">Completes your ${label}!</b>`
          : others && !have ? `${others} of the ${label} already owned by others`
          : `You'd own ${have + 1} of ${set.length} ${label}`;
        const base = t.kind === 'street' ? `Rent ${money(t.rent![0])} · ${money(t.rent![0] * 2)} with the set · ${money(t.rent![5])} with a hotel`
          : t.kind === 'station' ? 'Rent $25 – $200 by stations owned' : 'Rent 4× or 10× the dice';
        const strip = h('button', { class: 'buyinfo', style: { ['--c' as string]: color } as Partial<CSSStyleDeclaration>, onclick: () => this.openDeed(ph.tile) },
          h('div', { html: hint }), h('small', {}, base), h('small', {}, `Cash after: ${money(p.cash - t.price!)} · tap for deed`));
        const buy = btn(`Buy ${money(t.price!)}`, 'green', { t: 'buy' });
        if (p.cash < t.price!) buy.setAttribute('disabled', '');
        add(strip, h('div', { class: 'row' }, buy, btn('Auction', 'ghost', { t: 'decline' })));
        break;
      }
      case 'debt': {
        const to = typeof ph.creditor === 'number' ? s.players[ph.creditor].name : ph.creditor === 'each' ? 'the other players' : 'the bank';
        add(title(`You owe <b>${money(ph.amount)}</b> to <b>${to}</b>. Sell or mortgage to raise cash.`));
        const pay = btn(`Pay ${money(ph.amount)}`, 'green', { t: 'pay-debt' });
        if (p.cash < ph.amount) pay.setAttribute('disabled', '');
        add(h('div', { class: 'row' }, pay, btn('Raise cash', 'primary', () => this.openManage())),
          h('div', { class: 'row' }, btn('Declare bankruptcy', 'red small', () => this.confirm('Declare bankruptcy?', 'You will be out of the game.', () => this.send({ t: 'bankrupt' })))));
        break;
      }
      case 'postroll':
        add(title('Build, trade, or end your turn'),
          h('div', { class: 'row' }, btn('End turn', 'primary', { t: 'end-turn' })), sideButtons());
        break;
    }
  }

  private rollButton(label: string, sub: string) {
    const b = h('button', { class: 'rollbtn act', 'aria-label': 'Roll the dice' }, h('div', {}, label, h('small', {}, sub)));
    let y0 = 0;
    let t0 = 0;
    let fired = false;
    b.addEventListener('pointerdown', (e) => {
      y0 = e.clientY;
      t0 = performance.now();
      fired = false;
      b.setPointerCapture(e.pointerId);
    });
    const fire = (power: number) => {
      if (fired) return;
      fired = true;
      if (this.director) this.director.throwPower = power;
      sfx.shake();
      this.send({ t: 'roll' });
    };
    b.addEventListener('pointermove', (e) => {
      const dy = y0 - e.clientY;
      if (dy > 50) fire(Math.min(2, 0.8 + dy / ((performance.now() - t0) * 0.6)));
    });
    b.addEventListener('pointerup', () => fire(1));
    return b;
  }

  private tickTimers() {
    const s = this.s;
    if (!s) return;
    const now = this.session.now();
    // Turn ring on the current player's chip.
    const chip = this.players.children[s.current] as HTMLElement | undefined;
    if (chip && s.deadline && s.settings.turnTimerSec) {
      const left = Math.max(0, s.deadline - now);
      const total = s.settings.turnTimerSec * 1000;
      chip.style.setProperty('--p', String(Math.min(1, left / total)));
      const secs = Math.ceil(left / 1000);
      if (s.current === this.me && secs <= 5 && secs > 0 && secs !== this.lastTick && !(this.director?.busy)) {
        this.lastTick = secs;
        sfx.tick();
      }
    }
    // Auction countdown.
    if (s.phase.k === 'auction') {
      const bar = document.getElementById('auction-bar');
      if (bar) {
        const left = Math.max(0, s.phase.endsAt - now);
        bar.style.transform = `scaleX(${Math.min(1, left / (s.settings.quickAuction ? 10_000 : 25_000))})`;
      }
    }
    // Game clock.
    if (s.endsAt && s.phase.k !== 'gameover') {
      const left = Math.max(0, s.endsAt - now);
      const m = Math.floor(left / 60000);
      const sec = Math.floor((left % 60000) / 1000);
      this.clock.textContent = `⏱ ${m}:${String(sec).padStart(2, '0')}`;
      this.clock.classList.remove('hidden');
      this.clock.classList.toggle('low', left < 120_000);
    } else this.clock.classList.add('hidden');
  }

  // ---------------------------------------------------------------- modals

  private openModal(kind: string, content: (HTMLElement | null)[], center = false): Modal {
    this.closeModal();
    const panel = h('div', { class: 'panel' }, ...content);
    const back = h('div', { class: `backdrop${center ? ' center' : ''}` }, panel);
    back.addEventListener('click', (e) => { if (e.target === back) this.closeModal(); });
    this.modalRoot.append(back);
    const m: Modal = { el: panel, kind, close: () => back.remove() };
    this.modal = m;
    return m;
  }

  closeModal() {
    this.modal?.close();
    this.modal = null;
  }

  private confirm(title: string, text: string, yes: () => void) {
    this.openModal('confirm', [
      h('h2', {}, title), h('p', { style: { textAlign: 'center' } }, text),
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost', onclick: () => this.closeModal() }, 'Cancel'),
        h('button', { class: 'btn red', onclick: () => { this.closeModal(); yes(); } }, 'Yes')),
    ], true);
  }

  private confirmLeave() {
    this.confirm('Leave this game?', this.session.kind === 'client' ? 'You can rejoin with the room code.' : 'The game is saved; you can resume it from the home screen.', () => this.onLeave());
  }

  deedCard(tile: number, s: GameState): HTMLElement {
    const t = TILES[tile];
    const ps = s.props[tile];
    const head = t.group ? GROUP_COLORS[t.group] : t.kind === 'station' ? '#3b3a46' : t.kind === 'utility' ? '#6a5d8f' : '#2fa3a0';
    const dark = t.group === 'yellow' || t.group === 'lightblue';
    const rows: [string, string, boolean][] = [];
    if (t.kind === 'street') {
      const full = ps?.owner != null && GROUPS[t.group!].every((i) => s.props[i].owner === ps.owner);
      rows.push(['Rent', money(t.rent![0]), ps?.houses === 0 && !full], ['With full set', money(t.rent![0] * 2), ps?.houses === 0 && full]);
      for (let n = 1; n <= 4; n++) rows.push([`${n} house${n > 1 ? 's' : ''}`, money(t.rent![n]), ps?.houses === n]);
      rows.push(['Hotel', money(t.rent![5]), ps?.houses === 5]);
    } else if (t.kind === 'station') {
      const n = ps?.owner != null ? BUYABLE.filter((i) => TILES[i].kind === 'station' && s.props[i].owner === ps.owner).length : 0;
      [25, 50, 100, 200].forEach((r, k) => rows.push([`${k + 1} station${k ? 's' : ''}`, money(r), n === k + 1]));
    } else if (t.kind === 'utility') {
      rows.push(['One Works', '4 × roll', false], ['Both Works', '10 × roll', false]);
    } else {
      const info: Record<string, string> = {
        go: 'Collect $200 every time you pass or land here.',
        jail: 'Just visiting, unless you were sent here. Roll doubles, pay $50 or use a Bail Pass to leave.',
        parking: 'A free rest. Nothing happens here.',
        gotojail: 'Go straight to the Lockup. Do not pass Payday.',
        fortune: 'Draw a Fortune card.',
        townhall: 'Draw a Town Hall card.',
        tax: `Pay $${t.tax} to the bank.`,
      };
      return h('div', { class: 'deed' }, h('div', { class: 'head', style: { background: head } }, h('b', {}, t.name)), h('p', { style: { color: '#2b211b', textAlign: 'center', fontWeight: '700', padding: '10px' } }, info[t.kind] ?? ''));
    }
    const owner = ps?.owner != null ? s.players[ps.owner] : null;
    return h('div', { class: 'deed' },
      h('div', { class: 'head', style: { background: head, color: dark ? '#2b211b' : '#fff' } },
        h('small', {}, t.group ? `${GROUP_LABEL[t.group]} set` : t.kind === 'station' ? 'Station' : 'Works'),
        h('b', {}, t.name)),
      h('table', {}, ...rows.map(([a, b, on]) => h('tr', { class: on ? 'on' : '' }, h('td', {}, a), h('td', {}, b)))),
      h('div', { class: 'foot' },
        h('span', {}, `Price ${money(t.price!)}`),
        t.houseCost ? h('span', {}, `House ${money(t.houseCost)}`) : null,
        h('span', {}, `Mortgage ${money(mortgageValue(tile))}`)),
      h('div', { class: 'owner' }, owner ? `Owned by ${owner.id === this.me ? 'you' : owner.name}` : 'For sale', ps?.mortgaged ? ' · ' : '', ps?.mortgaged ? h('span', { class: 'stamp' }, 'MORTGAGED') : null),
    );
  }

  openDeed(tile: number) {
    const render = () => {
      const s = this.s;
      if (!s) return;
      clear(m.el);
      m.el.append(this.deedCard(tile, s));
      const ps = s.props[tile];
      const me = this.me;
      if (ps && ps.owner === me) {
        const act = (label: string, cls: string, err: string | null, intent: Intent) => {
          const b = h('button', { class: `btn small ${cls}`, onclick: () => this.send(intent) }, label);
          if (err) b.setAttribute('disabled', '');
          return b;
        };
        const t = TILES[tile];
        const row = h('div', { class: 'row' });
        if (t.kind === 'street') {
          row.append(
            act(`Build ${money(t.houseCost!)}`, 'green', canBuild(s, me, tile) ?? this.manageErr(s), { t: 'build', tile }),
            act(`Sell +${money(t.houseCost! / 2)}`, '', canSell(s, me, tile) ?? this.manageErr(s, true), { t: 'sell', tile }),
          );
        }
        if (ps.mortgaged) row.append(act(`Lift ${money(unmortgageCost(tile))}`, 'primary', canUnmortgage(s, me, tile) ?? this.manageErr(s), { t: 'unmortgage', tile }));
        else row.append(act(`Mortgage +${money(mortgageValue(tile))}`, '', canMortgage(s, me, tile) ?? this.manageErr(s, true), { t: 'mortgage', tile }));
        m.el.append(row);
        const why = canBuild(s, me, tile);
        if (t.kind === 'street' && why && ps.houses < 5) m.el.append(h('p', { class: 'muted' }, why));
      } else if (ps && ps.owner != null && ps.owner !== me) {
        const land = rentFor(s, tile, 7);
        m.el.append(h('p', { class: 'muted' }, `Landing here now costs ${TILES[tile].kind === 'utility' ? `${ps.mortgaged ? 0 : land / 7}× your roll` : money(land)}.`));
      }
      m.el.append(h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn ghost', onclick: () => this.closeModal() }, 'Close')));
    };
    sfx.tap();
    const m = this.openModal('deed', []);
    m.el.addEventListener('refresh', render);
    render();
  }

  private manageErr(s: GameState, raising = false): string | null {
    if (s.current !== this.me) return 'On your turn';
    const k = s.phase.k;
    if (k === 'preroll' || k === 'postroll') return null;
    if (raising && k === 'debt') return null;
    return 'Not now';
  }

  openManage() {
    const render = () => {
      const s = this.s;
      if (!s) return;
      clear(m.el);
      const me = this.me;
      const mine = BUYABLE.filter((i) => s.props[i].owner === me);
      m.el.append(h('h2', {}, 'My properties'));
      if (s.phase.k === 'debt' && s.current === me) m.el.append(h('p', { class: 'err' }, `Raise ${money(s.phase.amount - s.players[me].cash)} more`));
      if (!mine.length) m.el.append(h('p', { class: 'muted' }, 'You don’t own anything yet.'));
      const list = h('div', { class: 'plist' });
      for (const i of mine) {
        const t = TILES[i];
        const ps = s.props[i];
        const color = t.group ? GROUP_COLORS[t.group] : t.kind === 'station' ? '#3b3a46' : '#6a5d8f';
        const sub = ps.mortgaged ? 'Mortgaged' : ps.houses === 5 ? '🏨 Hotel' : ps.houses ? `${'🏠'.repeat(ps.houses)}` : `Rent ${money(rentFor(s, i, 7))}`;
        list.append(h('button', { class: `pitem${ps.mortgaged ? ' mort' : ''}`, style: { ['--c' as string]: color } as Partial<CSSStyleDeclaration>, onclick: () => this.openDeed(i) }, t.name, h('small', {}, sub)));
      }
      m.el.append(list, h('p', { class: 'muted' }, `Net worth ${money(netWorth(s, me))} · Bail Passes ${s.players[me].bailPasses.length}`));
      m.el.append(h('button', { class: 'btn ghost wide', onclick: () => this.closeModal() }, 'Close'));
    };
    const m = this.openModal('manage', []);
    m.el.addEventListener('refresh', render);
    render();
  }

  private openPlayer(seat: number) {
    const s = this.s;
    if (!s) return;
    if (seat === this.me) return this.openManage();
    const p = s.players[seat];
    const props = BUYABLE.filter((i) => s.props[i].owner === seat);
    const list = h('div', { class: 'plist' }, ...props.map((i) => {
      const t = TILES[i];
      const color = t.group ? GROUP_COLORS[t.group] : t.kind === 'station' ? '#3b3a46' : '#6a5d8f';
      return h('button', { class: `pitem${s.props[i].mortgaged ? ' mort' : ''}`, style: { ['--c' as string]: color } as Partial<CSSStyleDeclaration>, onclick: () => this.openDeed(i) }, t.name);
    }));
    const tradeBtn = h('button', { class: 'btn primary wide', onclick: () => this.openTradeEditor(seat) }, `Trade with ${p.name}`);
    if (p.bankrupt || s.players[this.me]?.bankrupt) tradeBtn.setAttribute('disabled', '');
    this.openModal('player', [
      h('div', { style: { display: 'flex', justifyContent: 'center' }, html: tokenIcon(p.token, 56) }),
      h('h2', {}, p.name, p.bot ? ` (${p.bot} bot)` : ''),
      h('p', { class: 'muted' }, `Cash ${money(p.cash)} · Net worth ${money(netWorth(s, seat))}${p.inJail ? ' · In the Lockup' : ''}${!p.connected && !p.bot ? ' · Disconnected' : ''}`),
      list, tradeBtn,
      h('button', { class: 'btn ghost wide', style: { marginTop: '8px' }, onclick: () => this.closeModal() }, 'Close'),
    ]);
  }

  // ---------------------------------------------------------------- trades

  private openTradeStart() {
    const s = this.s;
    if (!s) return;
    const others = s.players.filter((p) => p.id !== this.me && !p.bankrupt);
    if (others.length === 1) return this.openTradeEditor(others[0].id);
    this.openModal('trade-pick', [
      h('h2', {}, 'Trade with…'),
      ...others.map((p) => h('button', { class: 'seat', style: { width: '100%', border: '0', color: 'inherit', marginBottom: '6px', ['--c' as string]: TOKENS[p.token].color } as Partial<CSSStyleDeclaration>, onclick: () => this.openTradeEditor(p.id) },
        h('div', { class: 'av', html: tokenIcon(p.token) }), h('div', { class: 'who' }, p.name, h('small', {}, money(p.cash))))),
      h('button', { class: 'btn ghost wide', onclick: () => this.closeModal() }, 'Close'),
    ]);
  }

  openTradeEditor(partner: number, counter?: { give: TradeOffer; get: TradeOffer }) {
    const s = this.s;
    if (!s) return;
    const me = this.me;
    const give: TradeOffer = counter ? { ...counter.give, props: [...counter.give.props] } : { cash: 0, props: [], passes: 0 };
    const get: TradeOffer = counter ? { ...counter.get, props: [...counter.get.props] } : { cash: 0, props: [], passes: 0 };
    const tradable = (seat: number) => BUYABLE.filter((i) => s.props[i].owner === seat && !(TILES[i].group && GROUPS[TILES[i].group!].some((j) => s.props[j].houses > 0)));
    const side = (title: string, seat: number, offer: TradeOffer) => {
      const box = h('div', { class: 'card' }, h('h3', {}, title));
      const list = h('div', { class: 'plist' });
      for (const i of tradable(seat)) {
        const t = TILES[i];
        const color = t.group ? GROUP_COLORS[t.group] : t.kind === 'station' ? '#3b3a46' : '#6a5d8f';
        const b = h('button', { class: `pitem${offer.props.includes(i) ? ' sel' : ''}`, style: { ['--c' as string]: color } as Partial<CSSStyleDeclaration> }, t.name, h('small', {}, s.props[i].mortgaged ? 'Mortgaged' : money(t.price!)));
        b.addEventListener('click', () => {
          sfx.tap();
          const k = offer.props.indexOf(i);
          if (k >= 0) offer.props.splice(k, 1);
          else offer.props.push(i);
          b.classList.toggle('sel');
        });
        list.append(b);
      }
      if (!list.children.length) list.append(h('p', { class: 'muted' }, 'No tradable properties'));
      const val = h('div', { class: 'val' }, money(offer.cash));
      const max = s.players[seat].cash;
      const stepBtn = (d: number, label: string) => h('button', { class: 'btn ghost small', onclick: () => { offer.cash = Math.max(0, Math.min(max, offer.cash + d)); val.textContent = money(offer.cash); sfx.tap(); } }, label);
      box.append(list, h('div', { class: 'stepper' }, stepBtn(-50, '−50'), stepBtn(-10, '−10'), val, stepBtn(10, '+10'), stepBtn(50, '+50')));
      if (s.players[seat].bailPasses.length) {
        const pv = h('span', {}, `Bail Passes: ${offer.passes}`);
        box.append(h('div', { class: 'stepper' }, pv, h('button', { class: 'btn ghost small', onclick: () => { offer.passes = (offer.passes + 1) % (s.players[seat].bailPasses.length + 1); pv.textContent = `Bail Passes: ${offer.passes}`; } }, '±')));
      }
      return box;
    };
    const p = s.players[partner];
    this.openModal('trade', [
      h('h2', {}, counter ? `Counter-offer to ${p.name}` : `Trade with ${p.name}`),
      side('You give', me, give),
      h('div', { style: { height: '8px' } }),
      side(`${p.name} gives`, partner, get),
      h('div', { class: 'row', style: { marginTop: '12px' } },
        h('button', { class: 'btn ghost', onclick: () => this.closeModal() }, 'Cancel'),
        h('button', {
          class: 'btn primary', onclick: () => {
            this.closeModal();
            if (counter) this.send({ t: 'trade-counter', give, get });
            else this.send({ t: 'trade-propose', to: partner, give, get });
          },
        }, counter ? 'Send counter' : 'Send offer')),
    ]);
  }

  private maybeShowIncomingTrade() {
    const s = this.s;
    if (!s?.trade || s.trade.to !== this.me || this.seenTrade === s.trade.id || this.director?.busy) return;
    if (s.phase.k === 'auction') return;
    this.openIncomingTrade(false);
  }

  private openIncomingTrade(force: boolean) {
    const s = this.s;
    if (!s?.trade || s.trade.to !== this.me) return;
    if (!force && this.modal && this.modal.kind !== 'deed') return;
    const tr = s.trade;
    this.seenTrade = tr.id;
    const from = s.players[tr.from];
    const lines = (o: TradeOffer) => {
      const items: string[] = o.props.map((i) => `${TILES[i].name}${s.props[i].mortgaged ? ' (mortgaged)' : ''}`);
      if (o.cash) items.push(money(o.cash));
      if (o.passes) items.push(`${o.passes} Bail Pass${o.passes > 1 ? 'es' : ''}`);
      return items.length ? items.map((x) => h('div', { class: 'pitem' }, x)) : [h('p', { class: 'muted' }, 'Nothing')];
    };
    this.openModal('incoming', [
      h('h2', {}, `${from.name} offers a trade`),
      h('div', { class: 'card' }, h('h3', {}, 'You get'), ...lines(tr.give)),
      h('div', { style: { height: '8px' } }),
      h('div', { class: 'card' }, h('h3', {}, 'You give'), ...lines(tr.get)),
      h('div', { class: 'row', style: { marginTop: '12px' } },
        h('button', { class: 'btn red', onclick: () => { this.closeModal(); this.send({ t: 'trade-reject' }); } }, 'Reject'),
        h('button', { class: 'btn ghost', onclick: () => this.openTradeEditor(tr.from, { give: tr.get, get: tr.give }) }, 'Counter'),
        h('button', { class: 'btn green', onclick: () => { this.closeModal(); this.send({ t: 'trade-accept' }); } }, 'Accept')),
    ]);
  }

  // ---------------------------------------------------------------- menu and end

  private openMenu() {
    sfx.tap();
    const s = this.s;
    const sound = h('button', { class: 'btn ghost wide' }, isMuted() ? '🔇 Sound off' : '🔊 Sound on');
    sound.addEventListener('click', () => { setMuted(!isMuted()); sound.textContent = isMuted() ? '🔇 Sound off' : '🔊 Sound on'; });
    const music = h('button', { class: 'btn ghost wide' }, isMusicOn() ? '🎵 Music on' : '🎵 Music off');
    music.addEventListener('click', () => { setMusic(!isMusicOn()); music.textContent = isMusicOn() ? '🎵 Music on' : '🎵 Music off'; });
    const city = h('button', { class: 'btn ghost wide' }, this.world.ambient ? '✨ Animated city on' : '✨ Animated city off');
    city.addEventListener('click', () => { this.world.setAmbient(!this.world.ambient); city.textContent = this.world.ambient ? '✨ Animated city on' : '✨ Animated city off'; });
    const code = this.session.lobby?.code;
    this.openModal('menu', [
      h('h2', {}, 'Menu'),
      this.session.kind !== 'solo' && code ? h('p', { style: { textAlign: 'center' } }, 'Room ', h('b', {}, code), ' · ', this.session.netStatus()) : null,
      s?.settings ? h('p', { class: 'muted' }, [
        s.settings.speedDie ? 'Speed die' : null, s.settings.timeLimitMin ? `${s.settings.timeLimitMin} min limit` : null,
        s.settings.turnTimerSec ? `${s.settings.turnTimerSec}s turns` : null, s.settings.quickAuction ? '10s auctions' : null,
      ].filter(Boolean).join(' · ')) : null,
      h('div', { class: 'card' }, sound, music, city,
        h('button', { class: 'btn ghost wide', onclick: () => this.openLog() }, '📜 Game log'),
        h('button', { class: 'btn ghost wide', onclick: () => this.openRules() }, '📖 How to play')),
      h('div', { style: { height: '8px' } }),
      h('button', { class: 'btn red wide', onclick: () => this.confirmLeave() }, 'Leave game'),
      h('div', { style: { height: '8px' } }),
      h('button', { class: 'btn wide', onclick: () => this.closeModal() }, 'Back to game'),
    ]);
  }

  openRules() {
    this.openModal('rules', [h('h2', {}, 'How to play'), rulesHtml(), h('button', { class: 'btn wide', onclick: () => this.closeModal() }, 'Got it')]);
  }

  gameOver(s: GameState) {
    if (this.endShown) return;
    this.endShown = true;
    const order = standings(s);
    this.world.showPodium(s, order);
    setTimeout(() => this.showEnd(s), 1800);
  }

  private showEnd(s: GameState) {
    const order = standings(s);
    const ph = s.phase.k === 'gameover' ? s.phase : null;
    const winner = ph ? s.players[ph.winner] : null;
    this.openModal('end', [
      h('h2', {}, winner ? (winner.id === this.me ? '🏆 You win!' : `🏆 ${winner.name} wins!`) : 'Game over'),
      h('p', { class: 'muted' }, ph?.reason === 'time-limit' ? 'Time’s up: the richest player takes it.' : 'Last player standing.'),
      h('div', { class: 'standings' }, ...order.map((seat, k) => {
        const p = s.players[seat];
        return h('div', { class: `standing${k === 0 ? ' first' : ''}` },
          h('span', { class: 'rank' }, k === 0 ? '👑' : String(k + 1)),
          h('span', { html: tokenIcon(p.token, 30) }),
          h('span', {}, seat === this.me ? `${p.name} (you)` : p.name),
          h('span', { class: 'worth' }, p.bankrupt ? 'Bankrupt' : money(netWorth(s, seat))));
      })),
      h('div', { class: 'row', style: { marginTop: '14px' } },
        this.onPlayAgain ? h('button', { class: 'btn primary', onclick: () => this.onPlayAgain?.() }, 'Play again') : null,
        h('button', { class: 'btn ghost', onclick: () => this.onLeave() }, 'Home')),
    ], true);
  }
}

export function rulesHtml(): HTMLElement {
  return h('div', {
    class: 'rules', html: `
    <p><b>Goal:</b> be the last player standing, or the richest when the clock runs out. Net worth counts cash, property prices and buildings.</p>
    <p><b>Your turn:</b> tap <b>Roll</b> or swipe up on it. Land on a free property to buy it, or send it to a quick auction. Land on someone else's and pay rent.</p>
    <p><b>Sets:</b> own a whole colour set to double its rent and build. Houses go up evenly across a set; the fifth level is a hotel. Tap any tile to see its deed.</p>
    <p><b>Speed die:</b> a number adds to your move. <b>Bus</b> lets you move by one die or the total. <b>Express</b> takes you on to the next unowned property after your move.</p>
    <p><b>Doubles</b> roll again; three in a row sends you to the <b>Lockup</b>. To leave, roll doubles, pay $50 or use a Bail Pass. After three tries you pay and move.</p>
    <p><b>Short on cash?</b> Sell buildings (half price) or mortgage properties (half price; lifting costs 10% more). If you still can't pay, you're bankrupt.</p>
    <p><b>Trades:</b> swap properties, cash and Bail Passes with anyone. Tap a player at the top to start.</p>
    <p><b>Timers:</b> if your turn timer runs out, the game plays safely for you until you tap again.</p>`,
  });
}
