// ===== hud.js : resource bar, clock, hazards, toasts, bottom sheet, placement bar, modal =====
// stock figures on the strip: whole numbers, and 1.2k from a thousand up, so six of them fit a phone
const chipNum = v => v >= 1000 ? (v / 1000).toFixed(v >= 9950 ? 0 : 1).replace(/\.0$/, '') + 'k' : String(Math.floor(v + 0.001));
const UNIT = { power: ' an hour', funds: '', pop: '', rp: '' };
const HUD = {
  // funding, people and what keeps them alive always fit the screen; materials follow on the next page, the short ones first
  VITAL: ['funds', 'pop', 'power', 'water', 'oxygen', 'food'],
  build() {
    const bar = $('#resBar'); bar.innerHTML = ''; bar.scrollLeft = 0;
    this.chips = {}; this._order = '';
    for (const k of [...this.VITAL, 'metals', 'sinter', 'parts', 'polymers', 'electronics', 'fuel', 'rare', 'crystals', 'rp']) {
      const el = h('button', { class: 'rc' + (k === 'funds' || k === 'power' ? ' wide' : ''), 'data-res': k, onclick: () => Panels.resource(k) }, ic(resIcon(k), 'res-' + k), h('span', { class: 'v' }, '0'), h('span', { class: 'd' }, ''));
      el._n = k === 'pop' ? 'Colonists' : RES[k].name; el.setAttribute('aria-label', el._n); bar.appendChild(el); this.chips[k] = el;
    }
    this.markMore();
  },
  // the arrow at the right edge turns the page, and back again at the end
  pageRes() { const b = $('#resBar'), end = b.scrollLeft + b.clientWidth >= b.scrollWidth - 4; b.scrollTo({ left: end ? 0 : b.scrollLeft + b.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); },
  markMore() {
    const b = $('#resBar'), m = $('#resMore'), fits = b.scrollWidth <= b.clientWidth + 4; m.hidden = fits; if (fits) return;
    const end = b.scrollLeft + b.clientWidth >= b.scrollWidth - 4, low = Object.keys(this.chips).filter(k => !this.VITAL.includes(k) && /warn|crit/.test(this.chips[k].className)).length, first = b.scrollLeft < 8;
    m.classList.toggle('back', end); m.classList.toggle('low', first && low > 0);
    m.setAttribute('aria-label', end ? 'Back to the first resources' : 'More resources' + (low ? ', ' + low + ' running low' : ''));
  },
  totals() {
    const G = UI.G, o = { power: { prod: 0, dem: 0, sto: 0, cap: 0 }, water: { sto: 0, cap: 0 }, oxygen: { sto: 0, cap: 0 } };
    if (G._pnets) for (const n of G._pnets.values()) { o.power.prod += n.prod; o.power.dem += n.demand; o.power.sto += n.stored; o.power.cap += n.cap; }
    for (const b of G.buildings) { const d = BUILDINGS[b.t]; if (!b.built || b.mod || !d.tank) continue; if (d.tank.water) { o.water.sto += b.water; o.water.cap += d.tank.water; } if (d.tank.oxygen) { o.oxygen.sto += b.oxygen; o.oxygen.cap += d.tank.oxygen; } }
    return o;
  },
  update() {
    const G = UI.G; if (!G) return;
    // the status after Independence (or a recall) is a small flag beside the sol, so "Sol 151" never truncates
    const solK = KC.solOf(G.tick) + '|' + (G.over ? (G.over.win ? 'w' : 'l') : ''), cs = $('#clockSol');
    if (cs._k !== solK) { cs._k = solK; cs.textContent = 'Sol ' + KC.solOf(G.tick); if (G.over) { const f = ic(G.over.win ? 'flag' : 'warn', G.over.win ? 'free' : 'recalled'); f.setAttribute('aria-label', G.over.win ? 'Independent' : 'Recalled'); cs.appendChild(f); } }
    const hr = KC.hourOf(G.tick), env = G._env || KC.envNow(G);
    const ch = $('#clockHour'), ck = hr + '|' + (env.sun > 0.05) + '|' + env.shift;
    if (ch._k !== ck) { ch._k = ck; ch.textContent = ''; ch.appendChild(ic(env.sun > 0.05 ? 'sun' : 'moon')); ch.appendChild(document.createTextNode(String(hr).padStart(2, '0') + ':00 ' + ['day', 'eve', 'night'][env.shift])); $('#clock').setAttribute('aria-label', 'Sol ' + KC.solOf(G.tick) + ', ' + String(hr).padStart(2, '0') + ':00, ' + ['day', 'evening', 'night'][env.shift] + ' shift (' + 'ABC'[env.shift] + '). Time and hazards'); }
    const rate = k => (G.rate[k] || []).reduce((a, b) => a + b, 0);
    const T = this.totals(), cap = KC.storageCap(G);
    const set = (k, val, d, cls) => { const el = this.chips[k]; if (!el) return; const v = el.children[1], de = el.children[2], s = String(val);
      // a brief highlight when a value changes, so the eye catches income and spending
      const changed = v.textContent !== s && v.textContent !== '0'; v.textContent = s; de.textContent = d; if (el._u !== d) { el._u = d; el.setAttribute('aria-label', el._n + ' ' + s + (d ? ', ' + d + (UNIT[k] === undefined && d !== 'full' ? ' a sol' : UNIT[k] || '') : '')); } de.className = 'd' + (d.startsWith('+') ? ' pos' : d.startsWith('-') ? ' neg' : '');
      el.className = 'rc' + (k === 'funds' || k === 'power' ? ' wide' : '') + (cls ? ' ' + cls : '') + (changed && (k === 'funds' || k === 'pop') ? ' tick' : ''); };
    set('funds', fmt(G.funds), '');
    const homes = [...(G._domes || new Map()).values()].reduce((s, I) => s + I.cap, 0);
    set('pop', G.colonists.length, homes ? 'of ' + homes : '');
    set('power', T.power.cap ? (T.power.sto > T.power.cap * 0.995 ? 'Full' : Math.round(100 * T.power.sto / T.power.cap) + '%') : chipNum(T.power.prod), fmtSigned(T.power.prod - T.power.dem), T.power.dem > T.power.prod + T.power.sto + 0.1 ? 'crit' : T.power.cap && T.power.sto < T.power.cap * 0.15 && T.power.dem > T.power.prod ? 'warn' : '');
    for (const k of ['water', 'oxygen']) { const r = rate(k); set(k, chipNum(T[k].sto), fmtSigned(r), (G.sol.short[k] || 0) > 0 && T[k].sto < 1 ? 'crit' : r < 0 && T[k].sto < 20 ? 'warn' : ''); }
    for (const k of ['food', 'metals', 'sinter', 'parts', 'polymers', 'electronics', 'fuel', 'rare', 'crystals']) {
      const r = rate(k), v = G.res[k];
      const crit = k === 'food' ? G.colonists.length && v < 1 : false;
      // food turns amber as soon as the advisor sees a shortage coming, other goods when two sols are left
      const low = k === 'food' ? r < -0.5 && v < -r * 5 : r < -0.3 && v < -r * 2;
      set(k, chipNum(v), v >= cap - 0.5 ? 'full' : fmtSigned(r), crit ? 'crit' : low && G.colonists.length ? 'warn' : '');
    }
    // materials that run low come first on their page (never while the player is looking at it)
    const bar = $('#resBar'), mats = Object.keys(this.chips).filter(k => !this.VITAL.includes(k)), rank = k => /crit/.test(this.chips[k].className) ? 0 : /warn/.test(this.chips[k].className) ? 1 : 2, order = mats.slice().sort((a, b) => rank(a) - rank(b));
    if (bar.scrollLeft < 8 && order.join() !== this._order) { this._order = order.join(); for (const k of order) bar.appendChild(this.chips[k]); }
    this.markMore();
    set('rp', fmt(G._rp || 0) + '/h', G.research.cur ? Math.round(100 * (G.research.prog[G.research.cur] || 0) / KC.techCost(G, G.research.cur)) + '%' : 'idle', G.research.cur ? '' : 'warn');
    // hazards
    const hz = $('#hzBar'), items = [];
    const dz = KC.dangers(G); if (dz.length) { const say = dz.length === 1 ? dz[0].text.split(':')[0].split('.')[0] : dz.length + ' dangers to colonists'; items.push(h('button', { class: 'hz active danger' + (say.length > 30 ? ' long' : ''), onclick: () => Panels.advice() }, ic('danger'), h('span', null, say))); }
    if (G.colonists.length) { const F = KC.lifeForecast(G); for (const [k, n, i] of [['o', 'Air', 'oxygen'], ['w', 'Water', 'water']]) if (F[k].hrs < 30) items.push(h('button', { class: 'hz' + (F[k].hrs < 12 ? ' active danger' : ''), onclick: () => Panels.advice() }, ic(i), n + ' runs out in ' + Math.max(1, Math.round(F[k].hrs)) + 'h')); }
    if (G.candles && G.candles.until > G.tick) items.push(h('span', { class: 'hz' }, ic('fuel'), 'Candles ' + (G.candles.until - G.tick) + 'h'));
    if (G.ration) items.push(h('span', { class: 'hz' }, ic('food'), 'Rationing'));
    { const sh = G.colonists.filter(c => c.shelter > G.tick).length; if (sh) items.push(h('span', { class: 'hz' }, ic('home'), sh + ' in shelter')); }
    for (const a of G.hz.active) items.push(h('span', { class: 'hz active' }, ic(HZ_ICON[a.kind] || 'warn'), (a.great ? 'Great Storm' : KC.HAZARDS[a.kind].name) + (a.kind === 'dust' || a.kind === 'cold' ? (a.end - G.tick > 0 ? ' · ' + (a.end - G.tick) + 'h' : ' · ending') : '')));
    for (const u of G.hz.upcoming) items.push(h('span', { class: 'hz' }, ic(HZ_ICON[u.kind] || 'warn'), (u.great ? 'Great Storm' : KC.HAZARDS[u.kind].name) + (u.at - G.tick > 0 ? ' in ' + (u.at - G.tick) + 'h' : ' now')));
    const key = items.map(e => e.textContent).join('|');
    if (key !== this.hzKey) { this.hzKey = key; hz.innerHTML = ''; items.forEach(e => hz.appendChild(e)); hz.hidden = !items.length; }
    // advisor badge
    const adv = KC.advice(G); UI.adv = adv;
    const nb = adv.filter(a => a.sev === 'bad').length, nw = adv.filter(a => a.sev === 'warn').length, ab = $('#advN');
    ab.hidden = !(nb + nw); ab.textContent = nb + nw; ab.className = nb ? '' : 'warn'; $('#btnAdvice').classList.toggle('pulse', nb > 0);
    // pips
    $('[data-tab=research] .pip').hidden = !!G.research.cur || !Object.keys(KC.TECHS).some(id => KC.techAvailable(G, id));
    // counted back to the last line the player saw (2.4: a position stopped working once the log had reached its 250 lines)
    let unread = false; for (let i = G.log.length - 1; i >= 0 && G.log[i] !== UI.logSeen; i--) if (G.log[i].k === 'bad' || G.log[i].k === 'warn') { unread = true; break; }
    UI.unread = unread;
    { const wp = $('[data-tab=world] .pip'); if (wp) wp.hidden = !(G.world && G.world.offers.length); }
    this.placeToasts();
  },
  // messages never lie over a control: under the top bar on the map, above the edge of a half-height panel, in their own strip at the
  // foot of a full-height one, and over the title line of dialogs and full screens
  placeToasts() {
    const box = this.box || (this.box = $('#toasts')), app = $('#app'), sh = $('#sheet'), open = !sh.hidden, tall = open && sh.classList.contains('tall');
    const over = Modal.open || $('#screens').children.length > 0, home = !over && tall ? sh : app, mode = over ? 'over' : tall ? 'strip' : open ? 'above' : 'map';
    if (box.parentNode !== home || (home === sh && sh.lastChild !== box)) home.appendChild(box);
    if (box.className !== mode) box.className = mode;
    const topB = $('#hud').hidden ? 0 : $('#top').getBoundingClientRect().bottom | 0;
    if (mode === 'map') { box.style.top = topB + 6 + 'px'; box.style.bottom = ''; }
    else if (mode === 'above') { const y = (sh.offsetParent ? sh.offsetParent.getBoundingClientRect().top : 0) + sh.offsetTop | 0; /* where the panel comes to rest, not where its slide-in is now */ box.style.top = ''; box.style.bottom = innerHeight - y + 6 + 'px'; box.style.maxHeight = Math.max(40, y - topB - 10) + 'px'; }
    else { box.style.top = box.style.bottom = ''; }
    if (mode !== 'above') box.style.maxHeight = ''; if (mode !== 'map') while (box.children.length > 1) box.firstChild.remove();
  },
  toast(msg, kind, entry) {
    this.placeToasts(); const box = this.box;
    // one line at a time where space is short
    while (box.children.length >= (box.className === 'map' ? 2 : 1)) box.firstChild.remove();
    const el = h('div', { class: 'toast ' + (kind || '') + (entry && entry.x !== undefined ? ' go' : ''), onclick: () => { if (entry && entry.x !== undefined) R.centerOn(entry.x + 0.5, entry.y + 0.5); el.remove(); } }, msg);
    box.appendChild(el);
    setTimeout(() => el.remove(), kind === 'bad' ? 6500 : 4500);
  },
};
// bottom sheet: one panel at a time
const Sheet = {
  cur: null, busy: false,
  show(opt) {
    const el = $('#sheet');
    this.cur = opt; el.hidden = false; el.className = opt.tall ? 'tall' : ''; document.body.classList.add('sheet-open');
    this.render(true);
    if (!this._wired) { this._wired = true; el.addEventListener('pointerdown', () => { this.busy = true; }); window.addEventListener('pointerup', () => setTimeout(() => { this.busy = false; }, 120)); }
    $$('#bottom .tb').forEach(b => b.classList.toggle('on', b.dataset.tab === opt.tab));
  },
  render(first) {
    const opt = this.cur, el = $('#sheet'); if (!opt) return;
    const oldBody = $('.sh-body', el), scroll = oldBody ? oldBody.scrollTop : 0;
    // live refresh: rebuild off-screen and only swap when something visible changed
    if (!first && oldBody) {
      const nb = h('div', { class: 'sh-body' });
      try { const content = opt.body(opt.tabK); (Array.isArray(content) ? content : [content]).forEach(c => c && nb.appendChild(c)); } catch (e) { return; }
      if (nb.textContent === oldBody.textContent && nb.querySelectorAll('button[disabled]').length === oldBody.querySelectorAll('button[disabled]').length) return;
      oldBody.replaceWith(nb); nb.scrollTop = scroll; return;
    }
    el.innerHTML = '';
    const title = typeof opt.title === 'function' ? opt.title() : opt.title;
    const pic = opt.portrait ? h('div', { class: 'portrait' + (opt.big ? ' big' : '') }, typeof opt.portrait === 'string' ? iconCanvas(opt.portrait, opt.big ? 62 : 50) : opt.portrait) : opt.icon ? h('div', { class: 'portrait' }, ic(opt.icon, opt.iconCls)) : null;
    const head = h('div', { class: 'sh-head' }, pic, opt.kicker ? h('div', { class: 'ttl' }, h('div', { class: 'kicker' }, typeof opt.kicker === 'function' ? opt.kicker() : opt.kicker), h('h3', null, title)) : h('h3', null, title), ...(opt.head ? opt.head() : []), h('button', { class: 'icon', 'aria-label': 'Close', onclick: () => { Sound.play('tap'); this.close(); } }, ic('close')));
    el.appendChild(head);
    if (opt.tabs) {
      const tabs = h('div', { class: 'tabs' + (opt.gridTabs ? ' grid' : ''), style: opt.gridTabs ? 'grid-template-columns:repeat(' + opt.tabs.length + ',minmax(0,1fr))' : null });
      for (const [k, label] of opt.tabs) tabs.appendChild(h('button', { class: opt.tabK === k ? 'on' : '', 'data-k': k, onclick: () => { opt.tabK = k; Sound.play('tap'); this.render(true); } }, typeof label === 'function' ? label() : label));
      el.appendChild(tabs);
    }
    const body = h('div', { class: 'sh-body' });
    try { const content = opt.body(opt.tabK); if (Array.isArray(content)) content.forEach(c => c && body.appendChild(c)); else if (content) body.appendChild(content); }
    catch (e) { body.appendChild(h('p', { class: 'bad' }, 'Error: ' + e.message)); console.error(e); }
    el.appendChild(body);
    if (!first) body.scrollTop = scroll;
    HUD.placeToasts();
  },
  go(k) { if (this.cur) { this.cur.tabK = k; this.render(true); } }, // turn to another tab of the open panel
  refresh() { if (this.cur && this.cur.live && !this.busy && !$('#sheet').hidden) { const now = performance.now(); if (now - (this._last || 0) > 900) { this._last = now; this.render(false); } } },
  close() { $('#sheet').hidden = true; this.cur = null; document.body.classList.remove('sheet-open'); HUD.placeToasts(); $$('#bottom .tb').forEach(b => b.classList.remove('on')); if (R.sel && !UI.mode) R.sel = null; },
};
const Place = {
  render() {
    const m = UI.mode, el = $('#placeBar'), G = UI.G; if (!m) return this.hide();
    el.hidden = false; el.innerHTML = '';
    if (m.k === 'build') {
      const d = BUILDINGS[m.type], g = R.ghost, cost = KC.costOf(G, m.type), pre = G.prefabs[m.type] > 0;
      el.appendChild(h('div', { class: 't' }, d.name + (pre ? ' (prefab ×' + G.prefabs[m.type] + ')' : '')));
      el.appendChild(h('div', { class: 's' + (g && !g.ok ? ' bad' : '') }, ...(g && !g.ok ? [g.why] : pre ? ['Free: uses a prefab. Tap the map to move, then Place.'] : [h('span', { class: 'row wrap', style: 'gap:4px 9px;display:inline-flex;margin-right:6px' }, ...Object.keys(cost).map(k => icv(k, fmt(cost[k]), (k === 'funds' ? G.funds : G.res[k]) + 1e-9 >= cost[k] ? '' : 'bad'))), (KC.canAfford(G, cost) ? '' : '(drones wait for materials) ') + 'Tap the map to move.'])));
      if (g && g.ok) {
        const hints = [];
        if (!dronesInRange(G, g.x + d.size / 2, g.y + d.size / 2) && !d.hub) hints.push('No drones in range: build a Drone Hub nearby or park the Crawler here.');
        if (!KC.siteReach(G, m.type, g.x, g.y)) hints.push('No dome within walking range: nobody could work here.');
        if (!touchesGrid(G, g.x, g.y, d.size) && !['depot', 'mast'].includes(m.type)) hints.push(Settings.get('autoConnect') !== false ? 'Not touching the grid: cable and pipe will be planned automatically.' : 'Not touching the grid: link it with Power Cable / Life Pipe.');
        if (hints.length) el.appendChild(h('div', { class: 's warnc' }, hints.join(' ')));
      }
      el.appendChild(h('div', { class: 'row' }, h('button', { onclick: () => { UI.cancelMode(); Sound.play('tap'); } }, 'Done'), h('button', { class: (Settings.get('autoConnect') !== false ? 'on' : ''), 'aria-label': 'Auto-link to the grid', style: 'flex:0 0 auto;font-size:13px;padding:0 10px', onclick: () => { Settings.set('autoConnect', Settings.get('autoConnect') === false); Place.render(); } }, '┼ Auto-link ' + (Settings.get('autoConnect') !== false ? 'on' : 'off')), h('button', { class: 'pri', disabled: !(g && g.ok), onclick: () => UI.confirmPlace() }, 'Place here')));
    } else if (m.k === 'line') {
      const g = R.ghost, d = BUILDINGS[m.type];
      el.appendChild(h('div', { class: 't' }, d.name));
      el.appendChild(h('div', { class: 's' + (g && g.ok === false ? ' bad' : '') }, !m.start ? 'Tap the tile where the line starts.' : !m.end ? 'Now tap where it ends (it bends once).' : g.ok ? g.n + ' new tiles, ' + costText(g.cost) + '.' : g.why));
      el.appendChild(h('div', { class: 'row' }, h('button', { onclick: () => { UI.cancelMode(); Sound.play('tap'); } }, 'Done'), h('button', { class: 'pri', disabled: !(m.end && g.ok), onclick: () => UI.confirmPlace() }, 'Build line')));
    } else if (m.k === 'move') {
      const v = G.vehicles.find(x => x.id === m.vid);
      el.appendChild(h('div', { class: 't' }, 'Move ' + VEHICLES[v.t].name));
      el.appendChild(h('div', { class: 's' }, m.to ? 'Destination ' + m.to.join(', ') + '. Confirm to drive there.' : 'Tap a destination on the map.'));
      el.appendChild(h('div', { class: 'row' }, h('button', { onclick: () => { UI.cancelMode(); R.sel = null; } }, 'Cancel'), h('button', { class: 'pri', disabled: !m.to, onclick: () => UI.confirmPlace() }, 'Drive')));
    }
  },
  hide() { $('#placeBar').hidden = true; },
};
const Modal = {
  open: false,
  show(title, body, buttons, hero) {
    const root = $('#modal'); root.innerHTML = ''; this.open = true;
    const box = h('div', { class: 'mbox', role: 'dialog' }, hero || null, h('h3', null, title));
    if (typeof body === 'string') box.appendChild(h('p', null, body)); else if (Array.isArray(body)) body.forEach(b => b && box.appendChild(b)); else if (body) box.appendChild(body);
    const row = h('div', { class: 'row' }); if (buttons && !buttons.length) row.hidden = true;
    for (const [label, fn, cls] of buttons || [['OK']]) row.appendChild(h('button', { class: cls || '', onclick: () => { Sound.play('tap'); this.close(); if (fn) fn(); } }, label));
    box.appendChild(row);
    root.appendChild(h('div', { class: 'mback' }, box)); HUD.placeToasts();
  },
  close() { $('#modal').innerHTML = ''; this.open = false; HUD.placeToasts(); },
  confirm(title, text, ok, okLabel) { this.show(title, text, [['Cancel'], [okLabel || 'OK', ok, 'pri']]); },
};
function touchesGrid(G, x, y, s) {
  for (let i = -1; i <= s; i++) for (const [xx, yy] of [[x + i, y - 1], [x + i, y + s], [x - 1, y + i], [x + s, y + i]]) {
    if (xx < 0 || yy < 0 || xx >= MAP_N || yy >= MAP_N) continue;
    const k = yy * MAP_N + xx; if (G._occ[k] || G.cable[k] || G.pipe[k]) return true;
  }
  return false;
}
function costText(cost) { const parts = []; for (const k in cost) parts.push(RES[k].icon + ' ' + fmt(cost[k])); return parts.join('  ') || 'free'; }
function costEl(G, cost) {
  const el = h('div', { class: 'cost' });
  for (const k in cost) el.appendChild(icv(k, fmt(cost[k]), (k === 'funds' ? G.funds : G.res[k]) + 1e-9 >= cost[k] ? '' : 'no'));
  if (!Object.keys(cost).length) el.appendChild(h('span', null, 'free'));
  return el;
}
