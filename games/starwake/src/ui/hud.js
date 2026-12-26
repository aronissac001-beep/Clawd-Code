// ===== hud.js : game loop, top bar, navigation, selection panels, orders, toasts, dialogs, tips =====
const UI = { G: null, pid: 0, speed: 0, lastSpeed: 1, selSys: null, selFleet: null, selPlanet: null, frac: 0, acc: 0, moveMode: false, screen: null, modal: false, lastAuto: 0, logSeen: 0, hudT: 0, selT: 0, selOpen: false, evResume: 0 };
const SPEEDS = [0, 4, 8, 16];
let renderer = null;
const P_ = () => UI.G.empires[UI.pid];

// ---------- game loop ----------
let lastT = 0;
function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (t - (lastT || t)) / 1000); lastT = t;
  const G = UI.G;
  if (G && !G.over && UI.speed > 0 && !UI.modal && !UI.screen) {
    UI.acc += dt * SPEEDS[UI.speed];
    let n = 0;
    while (UI.acc >= 1 && n < 4) {
      UI.acc -= 1; n++;
      SW.advanceDay(G);
      if (SW.playerEvents(G, UI.pid).length || G.over) { UI.acc = 0; break; }
    }
    UI.frac = UI.acc;
    if (n) afterDays(n);
  } else if (G) UI.frac = UI.speed > 0 && !UI.modal && !UI.screen ? UI.acc : UI.frac;
  UI.fr = (UI.fr || 0) + 1;
  const running = UI.speed > 0 && !UI.modal && !UI.screen;
  if (G && renderer && !UI.screen && (renderer.dirty || running || (renderer.busy() && UI.fr % 2 === 0))) renderer.draw(G, running ? UI.frac : 0);
  if (G && t - UI.hudT > 250) { UI.hudT = t; updateHUD(); }
}
function afterDays(n) {
  const G = UI.G;
  flushLog();
  if (G.day - UI.lastAuto >= (Settings.get('autosave') || 1e9)) { UI.lastAuto = G.day; autosave(); }
  if (t_selDue()) renderSel();
  if (G.over) { setTimeout(() => showEnd(), 300); setSpeed(0); return; }
  const evs = SW.playerEvents(G, UI.pid);
  if (evs.length && !UI.modal) showEvent(evs[0]);
  Sound.setMood(SW.warsOf(G, UI.pid).length || G.crisis.stage === 2 ? 'war' : 'calm');
  tipsCheck();
}
function t_selDue() { const now = performance.now(); if (now - UI.selT > 400) { UI.selT = now; return true; } return false; }
function setSpeed(s) {
  if (s > 0) UI.lastSpeed = s;
  UI.speed = s;
  for (const b of document.querySelectorAll('#speeds button')) b.classList.toggle('on', +b.dataset.sp === s);
  renderer && renderer.request();
}
function autosave() { const slot = Saves.pickAuto(); const err = Saves.write(slot, UI.G); if (err) toast(err, 'bad'); }

// ---------- toasts & log ----------
// toasts sit above everything. Over the map they line up under the top bar (and under a tip); over a menu, a full
// screen or a dialog they move to the bottom, where they cover the least, and news from the log waits for the map
function placeToasts() {
  const box = $('toasts'), over = $('hud').hidden || UI.modal || !!$('screens').firstElementChild, tip = $('tip');
  box.classList.toggle('over', over); box.classList.toggle('high', !!UI.modal); // above a dialog's title rather than on its buttons
  box.style.top = !over && tip ? tip.offsetTop + tip.offsetHeight + 8 + 'px' : '';
}
function toast(msg, kind, sys, action, news) {
  const box = $('toasts'); while (box.children.length >= 3) box.firstChild.remove();
  placeToasts();
  // the toast itself lets taps fall through to the map; only its arrow button is tappable
  const go = action || (sys != null && sys >= 0) ? h('button', { class: 'go', 'aria-label': 'Show', onclick: () => { if (UI.modal) closeModal(); if (action) action(); else showSystem(sys); el.remove(); } }, icon('chev')) : null;
  const el = h('div', { class: 'toast ' + (kind || '') + (news ? ' news' : '') }, h('span', { class: 'grow' }, msg), go);
  box.append(el); setTimeout(() => el.remove(), 4200);
}
const logEnd = G => (G.logCut || 0) + G.log.length; // counts every entry ever written, so trimming the log does not move it
const LOG_SOUND = { war: 'war', peace: 'peace', tech: 'tech', trad: 'trad', build: 'build', event: 'event', major: 'alert', bad: 'alert', good: 'colony' };
function flushLog() {
  const G = UI.G; const items = [];
  for (let i = G.uiLog; i < G.log.length; i++) { const e = G.log[i]; if (e.e === UI.pid || e.e === -1) items.push(e); }
  G.uiLog = G.log.length;
  if (!items.length) return;
  const pri = ['war', 'major', 'bad', 'event', 'peace', 'good', 'tech', 'trad', 'diplo', 'build', 'info'];
  items.sort((a, b) => pri.indexOf(a.k) - pri.indexOf(b.k));
  const s = LOG_SOUND[items[0].k]; if (s) Sound.play(s);
  // the same warning (armies landing, a retreat) is toasted at most once in 60 days; the log keeps every entry
  const seen = UI.toastSeen || (UI.toastSeen = new Map());
  const fresh = items.filter(e => { const d = seen.get(e.m); if (d != null && G.day - d < 60 && G.day >= d) return false; seen.set(e.m, G.day); return true; });
  if (seen.size > 400) seen.clear();
  const show = fresh.filter(e => e.k !== 'info' || fresh.length < 3).slice(0, 2);
  const actFor = e => e.k === 'tech' && /Research complete/.test(e.m) ? () => openScreen('research') : e.k === 'trad' ? () => openScreen('empire', 'traditions') : e.k === 'diplo' || e.k === 'peace' ? () => openScreen('diplomacy') : null;
  show.forEach((e, i) => setTimeout(() => toast(e.m, e.k, e.s, actFor(e), true), i * 200));
}

// ---------- HUD ----------
const RES_CHIPS = ['energy', 'minerals', 'food', 'alloys', 'goods', 'influence', 'unity', 'research'];
function buildHUD() {
  $('sel').addEventListener('pointerdown', () => { UI.selDown = true; });
  selSwipe($('sel'));
  for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => { if (UI.selDown) { UI.selDown = false; } });
  $('btnMenu').replaceChildren(icon('menu')); $('btnMenu').onclick = () => { Sound.play('tap'); showGameMenu(); };
  for (const b of document.querySelectorAll('#speeds button')) b.onclick = () => { Sound.unlock(); Sound.play('tap'); setSpeed(+b.dataset.sp); };
  document.querySelector('#speeds button[data-sp="0"]').replaceChildren(icon('pause'));
  $('resbar').replaceChildren(...RES_CHIPS.map(r => h('button', { class: 'res', id: 'r_' + r, 'aria-label': r, onclick: () => showResPop(r) })));
  const NAV = [['outliner', 'list', 'Outliner'], ['research', 'research', 'Research'], ['empire', 'crown', 'Empire'], ['diplomacy', 'hands', 'Diplomacy'], ['military', 'ship', 'Military'], ['log', 'bell', 'Log']];
  $('nav').replaceChildren(...NAV.map(([k, ic, lb]) => h('button', { id: 'n_' + k, onclick: () => { Sound.play('tap'); openScreen(k); } }, icon(ic), lb, h('span', { class: 'pip', hidden: true }))));
  $('btnView').onclick = () => { Sound.play('tap'); if (renderer.mode === 'system') exitSystem(); else { const sid = UI.selSys ?? (UI.selFleet != null && SW.fleetById(UI.G, UI.selFleet) ? SW.fleetById(UI.G, UI.selFleet).sys : G_capSys()); enterSystem(sid); } };
  $('btnHome').replaceChildren(icon('home')); $('btnHome').onclick = () => { Sound.play('tap'); const s = G_capSys(); if (renderer.mode === 'system') enterSystem(s); else { selectSystem(s); renderer.centerOn(s, true, HOME_Z); } };
  $('btnAlerts').replaceChildren(icon('alert'), h('span', { class: 'pip red' })); $('btnAlerts').onclick = () => { Sound.play('tap'); showAlerts(false); };
  $('btnVictory').replaceChildren(icon('trophy'), h('span', { class: 'pip red', hidden: true })); $('btnVictory').onclick = () => { Sound.play('tap'); showVictory(); };
  $('btnGoals').replaceChildren(icon('flag'), h('span', { class: 'pip', hidden: true })); $('btnGoals').onclick = () => { Sound.play('tap'); showGoals(); };
  $('vbanner').onclick = () => { Sound.play('tap'); showVictory(); };
}
function G_capSys() { const e = P_(); const p = UI.G.planets[e.capital]; return p ? p.sys : (SW.ownedSystems(UI.G, e)[0] ?? 0); }
function updateHUD() {
  const G = UI.G; if (!G) return;
  { const t = $('top').getBoundingClientRect().bottom, n = $('nav').getBoundingClientRect().top; if (t > 0) renderer.topPad = t; if (n > 0) renderer.botPad = renderer.h - n; }
  const e = P_(), ec = SW.empireEcon(G, e), net = ec.net;
  const d = SW.dateOf(G.day);
  $('date').textContent = SW.dateStr(G.day);
  const yl = Math.max(0, Math.ceil((G.endDay - G.day) / 360));
  $('dateSub').textContent = UI.speed === 0 ? 'Paused' + (yl ? ' · ' + yl + ' years left' : '') : SPEEDS[UI.speed] + ' days/sec';
  for (const r of RES_CHIPS) {
    const el = $('r_' + r); if (!el) continue;
    let v, dn;
    if (r === 'research') { v = (net.lumen || 0) + (net.vita || 0) + (net.forge || 0); dn = null; }
    else { v = e.res[r]; dn = net[r] || 0; }
    // a stockpile that jumps (a purchase, a reward, a big bill) gives its number a short bump
    const last = UI.resLast && UI.resLast[r], bump = last != null && Math.abs(v - last) > Math.max(40, Math.abs(last) * 0.08);
    (UI.resLast = UI.resLast || {})[r] = v;
    el.replaceChildren(icon(r), h('span', { class: 'v' + (bump ? (v > last ? ' bump up' : ' bump down') : '') }, fmt(v)), h('span', { class: 'd ' + (dn == null ? 'mut' : dn >= 0 ? 'pos' : 'neg') }, dn == null ? '/mo' : fmtS(dn)));
    el.classList.toggle('alert', r !== 'research' && (e.deficit[r] || (dn < 0 && e.res[r] + dn * 6 < 0)));
  }
  $('btnView').replaceChildren(icon(renderer.mode === 'system' ? 'galaxy' : 'system'));
  // nav pips
  const pip = (k, on, red) => { const p = document.querySelector('#n_' + k + ' .pip'); if (p) { p.hidden = !on; p.classList.toggle('red', !!red); } };
  pip('research', RESEARCH.some(k => !e.research[k].cur));
  pip('empire', PROJECT_KEYS.some(k => e.projects && e.projects[k] && !e.projects[k].done && !e.projects[k].active && e.projects[k].stage > 0 && !SW.canProject(G, e, k)) || TRADITION_KEYS.some(k => !SW.canTradition(G, e, k)) || (SW.legacyOpen(e) && e.res.unity >= SW.legacyCost(G, e)) || (e.perks || []).length < SW.perkSlots(e));
  pip('diplomacy', SW.warsOf(G, UI.pid).length > 0 || !!(G.council && G.council.cur && G.council.cur.votes[UI.pid] == null), SW.warsOf(G, UI.pid).length > 0);
  pip('military', G.fleets.some(f => f.owner === UI.pid && (f.kind === 'survey' || f.kind === 'builder' || f.kind === 'colony') && !f.order && !f.path.length && !f.auto));
  pip('log', logEnd(G) > UI.logSeen && G.log.slice(Math.max(0, UI.logSeen - (G.logCut || 0))).some(l => (l.e === UI.pid || l.e === -1) && /war|major|bad/.test(l.k)));
  if (UI.alDay !== G.day) { UI.alDay = G.day; const al = alerts(); UI.alN = al.length; UI.alBad = al.some(a => a.p === 0); updateVictoryHUD(); }
  $('btnAlerts').hidden = !UI.alN; { const ap = document.querySelector('#btnAlerts .pip'); if (ap) ap.classList.toggle('red', UI.alBad); }
  { const gd = e.goals || {}, left = SW.GOALS.filter(g => !gd[g.k]).length; $('btnGoals').hidden = G.day > DAYS_YEAR * 12 || !left; const gp = document.querySelector('#btnGoals .pip'); if (gp) gp.hidden = !SW.GOALS.some(g => !gd[g.k] && g.ok(G, e)); }
}
function showResPop(r) {
  Sound.play('tap');
  const G = UI.G, e = P_(), ec = SW.empireEcon(G, e), pop = $('pop');
  if (!pop.hidden && pop.dataset.r === r) { pop.hidden = true; return; }
  pop.dataset.r = r;
  const close = h('button', { class: 'icon ghost', style: 'float:right', onclick: () => (pop.hidden = true) }, icon('close'));
  if (r === 'research') {
    pop.replaceChildren(close, h('h3', { style: 'margin:4px 0 8px' }, 'Research per month'),
      ...RESEARCH.map(k => { const rs = e.research[k]; const t = rs.cur ? SW.techInfo(rs.cur) : null; const m = SW.researchMonths(G, e, k);
        return h('div', { class: 'item', onclick: () => { pop.hidden = true; openScreen('research'); } }, icon(k), h('div', { class: 'grow' }, h('div', { class: 'nm' }, STREAM_NAMES[k] + ' ', h('span', { class: 'pos' }, '+' + fmt(ec.net[k] || 0))), h('div', { class: 'ds' }, t ? `${t.name} · ${m === Infinity ? '∞' : m + ' mo'}` : 'Choose a research option'))); }),
      h('p', { class: 'mut', style: 'font-size:13px' }, 'Researchers and research stations produce Lumen, Vita and Forge points.'));
  } else {
    const b = ec.brk[r] || {};
    pop.replaceChildren(close, h('div', { class: 'row' }, icon(r), h('h3', { style: 'margin:4px 0' }, RES_INFO[r].name)),
      h('div', { class: 'kv', style: 'margin:6px 0' }, h('span', null, 'Stockpile'), h('b', null, fmt(e.res[r])), h('span', null, 'Monthly'), h('b', { class: (ec.net[r] || 0) >= 0 ? 'pos' : 'neg' }, fmtS(ec.net[r] || 0)),
        ...Object.keys(b).sort((x, y) => b[y] - b[x]).flatMap(k => [h('span', null, k), h('span', { class: b[k] >= 0 ? 'pos' : 'neg' }, fmtS(b[k]))])),
      h('p', { class: 'mut', style: 'font-size:13px;margin:6px 0' }, RES_INFO[r].desc),
      ...(MARKET[r] ? [h('button', { class: 'small', onclick: () => { pop.hidden = true; openScreen('empire', 'market'); } }, icon('scale'), 'Open the market')] : []));
  }
  pop.hidden = false;
}
document.addEventListener('pointerdown', ev => { const pop = $('pop'); if (!pop.hidden && !pop.contains(ev.target) && !(ev.target.closest && ev.target.closest('.res'))) pop.hidden = true; }, true);

// ---------- victory race ----------
function yrs(d) { return Math.max(0, Math.ceil(d / DAYS_YEAR)); }
function nameOf(G, x) { return x.id === UI.pid ? 'You' : SW.hasContact(G, UI.pid, x.id) ? x.name : 'An unknown empire'; }
// every running countdown, most urgent first
function victoryThreats(G) {
  const out = [];
  for (const x of SW.alive(G)) {
    if (x.beaconDays > 0) out.push({ x, kind: 'beacon', left: SW.beaconDaysFor(x, G) - x.beaconDays });
    if (x.domDays > 0) out.push({ x, kind: 'conquest', left: SW.dominionDays(G) - x.domDays });
  }
  return out.sort((a, b) => a.left - b.left);
}
function updateVictoryHUD() {
  const G = UI.G, b = $('vbanner'); if (!G) return;
  const th = victoryThreats(G);
  let text = null, cls = '';
  if (th.length) { const t = th[0]; text = [h('b', null, `${yrs(t.left)} yr${yrs(t.left) === 1 ? '' : 's'}`), ` ${t.kind === 'beacon' ? 'vigil' : 'dominion'}: `, h('span', { class: 'who' }, t.x.id === UI.pid ? 'yours' : nameOf(G, t.x))]; cls = t.x.id === UI.pid ? 'mine' : ''; }
  else if (G.convergence && G.endDay - G.day < DAYS_YEAR * 60) { text = `The Convergence · ${yrs(G.endDay - G.day)} years until the final count`; cls = 'conv'; }
  b.hidden = !text; if (text) { b.replaceChildren(icon(cls === 'conv' ? 'beacon' : 'clock'), ...[].concat(text)); b.className = cls; }
  $('app').classList.toggle('hasbanner', !!text);
  const pip = document.querySelector('#btnVictory .pip'); if (pip) pip.hidden = !th.some(t => t.x.id !== UI.pid);
}
function showVictory() {
  const G = UI.G, e = P_();
  const ranked = SW.alive(G).map(x => ({ x, s: SW.scoreOf(G, x).total })).sort((a, b) => b.s - a.s);
  const myRank = ranked.findIndex(r => r.x.id === UI.pid) + 1;
  const need = SW.homeworldsNeeded(G), held = SW.homeworldsHeld(G, e);
  const homeLead = SW.alive(G).filter(x => x.id !== UI.pid).sort((a, b) => SW.homeworldsHeld(G, b) - SW.homeworldsHeld(G, a))[0];
  const bLead = SW.alive(G).filter(x => x.id !== UI.pid).sort((a, b) => SW.beaconsOwned(G, b) - SW.beaconsOwned(G, a))[0];
  const myB = SW.beaconsOwned(G, e), myAtt = SW.beaconsHeld(G, e);
  const th = victoryThreats(G);
  const row = (label, frac, sub, cls) => h('div', { style: 'margin:8px 0' }, h('div', { class: 'vrow' }, h('b', { class: 'grow' }, label), h('span', { class: 'mut', style: 'font-size:12.5px' }, sub)), bar(frac, cls));
  modal(h('div', null, h('h3', null, 'The race for the stars'),
    G.convergence ? h('div', { class: 'chip', style: 'white-space:normal;border-color:#6fd6ff;margin-bottom:6px' }, 'The Convergence is under way: two attuned Beacons start a vigil, three finish it sooner, and dominions take 3 years.') : h('div', { class: 'mut', style: 'font-size:12.5px' }, `The Convergence begins in ${SW.dateOf(SW.convergenceDay(G)).y}: two Beacons will then be enough, and vigils and dominions complete much sooner.`),
    th.length ? [h('div', { class: 'sub' }, icon('clock'), 'Countdowns'), th.map(t => h('div', { class: 'vrow ' + (t.x.id === UI.pid ? 'pos' : 'warnc') }, h('span', { class: 'dot', style: `color:${t.x.color};background:${t.x.color}` }), h('span', { class: 'grow' }, `${nameOf(G, t.x)}: ${t.kind === 'beacon' ? 'Wake Beacons' : 'Dominion'}`), h('b', null, yrs(t.left) + ' yrs')))] : null,
    h('div', { class: 'sub' }, icon('beacon'), 'Wake Beacons'),
    row(`You hold ${myB} of ${G.beacons.length} Beacons (${myAtt} attuned, ${SW.beaconNeed(G)} needed)`, Math.min(1, myAtt / SW.beaconNeed(G)), e.techs.wakefield ? 'Wakefield known' : 'needs Wakefield Theory', 'gold'),
    bLead ? h('div', { class: 'mut', style: 'font-size:12.5px' }, `Most Beacons among rivals: ${nameOf(G, bLead)} with ${SW.beaconsOwned(G, bLead)}`) : null,
    h('div', { class: 'sub' }, icon('swords'), 'Conquest'),
    row(`You hold ${held} of the ${need} homeworlds needed`, held / need, `${SW.alive(G).length - 1} rivals left`, 'red'),
    homeLead ? h('div', { class: 'mut', style: 'font-size:12.5px' }, `Most homeworlds among rivals: ${nameOf(G, homeLead)} with ${SW.homeworldsHeld(G, homeLead)}`) : null,
    h('div', { class: 'sub' }, icon('trophy'), 'Score'),
    row(`You are ${myRank === 1 ? 'first' : '#' + myRank} of ${ranked.length}`, ranked.length ? ranked.find(r => r.x.id === UI.pid).s / Math.max(1, ranked[0].s) : 0, `${yrs(G.endDay - G.day)} years left`, 'green'),
    ranked.slice(0, 4).map(r => h('div', { class: 'vrow' }, h('span', { class: 'dot', style: `color:${r.x.color};background:${r.x.color}` }), h('span', { class: 'grow' }, nameOf(G, r.x)), h('b', null, r.s))),
    h('div', { class: 'opts' }, h('button', { onclick: () => { closeModal(); openScreen('empire', 'victory'); } }, 'Details'), h('button', { class: 'pri', onclick: closeModal }, 'Close'))));
}
// ---------- first-decade goals ----------
function showGoals() {
  const G = UI.G, e = P_(), done = e.goals || {};
  modal(h('div', null, h('h3', null, 'First goals'), h('div', { class: 'mut', style: 'font-size:12.5px;margin-bottom:6px' }, 'A path through your first decade. Each goal pays a small reward the month it is reached.'),
    SW.GOALS.map(g => h('div', { class: 'goal' + (done[g.k] ? ' done' : '') }, h('span', { class: 'ck' }, done[g.k] ? icon('check') : null), h('div', { class: 'grow' }, h('div', { class: 'gt', style: 'font-weight:600' }, g.t), h('div', { class: 'mut', style: 'font-size:12px' }, done[g.k] ? 'Done' : g.hint + ' · reward ' + Object.keys(g.reward).map(r => '+' + g.reward[r] + ' ' + RES_INFO[r].name.toLowerCase()).join(', '))))),
    h('div', { class: 'opts', style: 'position:sticky;bottom:-14px;margin:0 -14px -14px;padding:12px 14px 14px;background:linear-gradient(rgba(14,16,40,0),#0e1028 35%)' }, h('button', { class: 'pri', onclick: closeModal }, 'Close'))));
}
// ---------- alerts ----------
// p ranks each entry: 0 urgent, 1 needs attention, 2 an opportunity. One row per problem, however many ships or worlds it covers.
const AL_GROUPS = ['Urgent', 'Needs attention', 'Opportunities'], AL_MAX = 6;
function alerts() {
  const G = UI.G, e = P_(), out = [], add = (p, ic, tone, t, a) => out.push({ p, ic, tone, t, a });
  const nm = x => (SW.hasContact(G, UI.pid, x.id) ? 'the ' + x.name : 'an unknown empire'), Nm = x => { const t = nm(x); return t[0].toUpperCase() + t.slice(1); };
  const cyc = (k, list) => { const c = UI.alIx || (UI.alIx = {}); c[k] = ((c[k] ?? -1) + 1) % list.length; return list[c[k]]; }; // each tap shows the next one
  const net = SW.empireEcon(G, e).net, fix = { food: 'Farming', energy: 'Generator', minerals: 'Mining' };
  for (const t of victoryThreats(G)) if (t.x.id !== UI.pid) add(0, t.kind === 'beacon' ? 'beacon' : 'trophy', 'bad', t.kind === 'beacon' ? `${Nm(t.x)} will wake the Beacons and win in ${plural(yrs(t.left), 'year')}: take one of its Beacons` : `${Nm(t.x)} holds enough homeworlds to win in ${plural(yrs(t.left), 'year')}: take one back`, () => openScreen('empire', 'victory'));
  { const landed = SW.colonies(G, e).filter(p => p.siege); if (landed.length) add(0, 'army', 'bad', `Enemy armies are on ${landed[0].name}${landed.length > 1 ? ` and ${landed.length - 1} more` : ''}: clear the orbit or train defenders`, () => openPlanet(cyc('siege', landed).id)); }
  { const intr = G.fleets.filter(f => (f.kind === 'war' || f.kind === 'monster') && f.prog === 0 && !f.stationary && G.systems[f.sys].owner === UI.pid && SW.hostile(G, UI.pid, f.owner)).sort((a, b) => SW.fleetPower(G, b) - SW.fleetPower(G, a));
    const at = [...new Set(intr.map(f => f.sys))];
    if (at.length) add(0, 'swords', 'bad', at.length === 1 ? `Hostile ${intr[0].name} in ${G.systems[at[0]].name}` : `Hostile fleets in ${at.length} of your systems, the strongest in ${G.systems[at[0]].name}`, () => showSystem(cyc('intr', at))); }
  for (const r of STOCK_RES) if (e.deficit[r]) add(0, 'bolt', 'bad', `${RES_INFO[r].name} deficit${fix[r] ? `: build a ${fix[r]} district or cut upkeep` : ''}`, () => showResPop(r));
  // early warning: a stockpile that will run dry within a year, with the district that fixes it
  for (const r of ['food', 'energy', 'minerals']) { const n = net[r] || 0; if (e.deficit[r] || n >= -0.5) continue; const mo = Math.floor(e.res[r] / -n);
    if (mo < 12) add(mo < 4 ? 0 : 1, 'bolt', mo < 4 ? 'bad' : 'warn', `${RES_INFO[r].name} runs out in ${plural(mo, 'month')}: build a ${fix[r]} district`, () => openPlanet(e.capital)); }
  for (const w of SW.warsOf(G, UI.pid)) { const me = w.att.includes(UI.pid) ? 'att' : 'def', them = me === 'att' ? 'def' : 'att';
    add(1, 'swords', 'bad', `At war with ${nm(G.empires[w.lead[me === 'att' ? 1 : 0]])}: our exhaustion ${Math.round(w.exh[me])}%, theirs ${Math.round(w.exh[them])}%`, () => openScreen('diplomacy')); }
  for (const k of RESEARCH) if (!e.research[k].cur) { add(1, 'research', '', `Choose ${STREAM_NAMES[k]} research`, () => openScreen('research')); break; }
  { const idle = G.fleets.filter(f => f.owner === UI.pid && (f.kind === 'survey' || f.kind === 'builder' || f.kind === 'colony') && !f.order && !f.path.length && !f.auto);
    if (idle.length) add(1, 'idle', '', idle.length === 1 ? `${idle[0].name} is idle` + (idle[0].kind === 'builder' ? ': Automate lets it build stations, and claim systems too, on its own' : idle[0].kind === 'survey' ? ': turn on Auto-explore' : idle[0].kind === 'colony' ? ': pick a world for it with Colonize in the Outliner' : '') : `${idle.length} ships are idle: ${idle.slice(0, 2).map(f => f.name).join(', ')}${idle.length > 2 ? ' and others' : ''}`, () => selectFleet(cyc('idle', idle).id, true)); }
  { // unhappy or jobless worlds, the worst first; past two they share one row
    const bad = [];
    for (const p of SW.colonies(G, e)) { const low = (p.col.stab ?? 60) < 30; let jobless = 0; if (low || (!p.col.auto && !p.col.queue.length && G.day > 60)) { const rep = SW.planetReport(G, p); jobless = !p.col.auto && !p.col.queue.length && rep.unemployed >= 2 ? rep.unemployed : 0; if (low || jobless) bad.push({ p, low, jobless, why: low ? rep.stabBreak.filter(x => x[1] < 0).sort((a, b) => a[1] - b[1])[0] : null }); } }
    bad.sort((a, b) => (a.low ? a.p.col.stab : 100) - (b.low ? b.p.col.stab : 100) || b.jobless - a.jobless);
    for (const { p, low, jobless, why } of bad.slice(0, bad.length > 3 ? 2 : 3)) add(1, 'pops', 'warn', low ? `${p.name}: low stability (${p.col.stab})` + (jobless ? `, ${plural(jobless, 'pop')} without jobs` : why ? `, mainly from ${why[0].toLowerCase()}` : '') : `${p.name}: ${plural(jobless, 'pop')} without jobs. Add a district or building, or Automate it`, () => openPlanet(p.id));
    if (bad.length > 3) add(1, 'pops', 'warn', `${bad.length - 2} more worlds are unstable or short of jobs`, () => openScreen('outliner'));
  }
  { // warships, starbases and outposts all need alloys: warn when the foundries cannot keep up
    const an = net.alloys || 0, nc = SW.colonies(G, e).length;
    if (G.day > DAYS_YEAR * 4 && an < 3 + nc && e.res.alloys < 400) add(1, 'alloys', 'warn', `Alloys are scarce (${fmtS(an)}/month): build an Industrial district or an Alloy Foundry, or let the planet Automate`, () => openPlanet(e.capital));
  }
  { // the strongest neighbour that is no friend: name it once, with what to do about it
    const myPow = SW.empirePower(G, e), friend = x => { const t = SW.rel(G, UI.pid, x.id).treaties; return t.alliance || t.nap; };
    const nb = SW.alive(G).filter(x => x.id !== UI.pid && SW.bordering(G, x.id, UI.pid) && !SW.atWar(G, UI.pid, x.id) && !friend(x)).sort((a, b) => SW.empirePower(G, b) - SW.empirePower(G, a))[0], yard = SW.shipyards(G, e)[0];
    if (nb) { const met = SW.hasContact(G, UI.pid, nb.id), angry = met && SW.opinion(G, nb.id, UI.pid).total < -15, ratio = SW.empirePower(G, nb) / Math.max(1, myPow), peace = SW.earlyPeaceYear(G), y = SW.dateOf(G.day).y;
      const who = met ? nb.name + (/s$/.test(nb.name) ? "'" : "'s") : "a neighbour's";
      if (ratio > 2 && y >= peace - 12 && yard != null) add(1, 'ship', 'warn', `Your navy is far weaker than ${who}: build warships` + (y < peace ? ` before the early peace ends in ${peace}` : met ? ' or sign a pact with them' : ''), () => openStarbase(yard));
      else if (angry && ratio > 1.3) add(1, 'ship', 'warn', `${nb.name} is hostile and its fleets outmatch yours: build warships or improve relations`, () => openScreen('diplomacy', null, nb.id)); }
  }
  if (G.council && G.council.cur && G.council.cur.votes[UI.pid] == null) add(1, 'scroll', 'gold', `Concord vote: ${SW.resolutionTitle(G, G.council.cur)}. Cast your vote`, () => openScreen('diplomacy', 'council'));
  if (TRADITION_KEYS.some(k => !SW.canTradition(G, e, k))) add(2, 'star', 'gold', 'A tradition can be adopted', () => openScreen('empire', 'traditions'));
  if ((e.perks || []).length < SW.perkSlots(e)) add(2, 'star', 'gold', 'An Ascension perk can be chosen', () => openScreen('empire', 'traditions'));
  if (SW.activeEdicts(G, e).length < SW.edictSlots(G, e) && e.res.influence > 150) add(2, 'scale', 'gold', 'An edict slot is free', () => openScreen('empire', 'edicts'));
  else if (e.res.influence > 600 && !G.systems.some(s => s.owner < 0 && !SW.canOutpost(G, e, s.id))) add(2, 'scale', 'gold', 'Influence is piling up: sign treaties or rally the Concord', () => openScreen('diplomacy'));
  if (!e.autoTrade) { const pile = ['energy', 'food', 'minerals', 'goods'].find(r => e.res[r] > (r === 'energy' ? 1800 : 4500));
    if (pile) add(e.res.alloys < 600 ? 1 : 2, 'scale', 'gold', pile === 'energy' ? `${fmt(e.res.energy)} energy is lying idle: buy alloys with it, or turn on standing trades` : `${RES_INFO[pile].name} is piling up (${fmt(e.res[pile])}): sell some at the market`, () => openScreen('empire', 'market')); }
  return out.sort((a, b) => a.p - b.p);
}
function showAlerts(all) {
  const list = alerts(), shown = all || list.length <= AL_MAX + 1 ? list : list.slice(0, AL_MAX), rows = [];
  shown.forEach((a, i) => {
    if (!i || shown[i - 1].p !== a.p) rows.push(h('div', { class: 'sub' }, AL_GROUPS[a.p]));
    rows.push(h('div', { class: 'item alert alert-' + (a.tone || 'n'), role: 'button', onclick: () => { closeModal(); a.a(); } }, h('span', { class: 'aico' }, icon(a.ic)), h('div', { class: 'nm grow' }, a.t), icon('chev', 'chev')));
  });
  modal(h('div', null, h('h3', null, 'Situation'), rows.length ? rows : h('p', null, 'All is calm.'),
    h('div', { class: 'opts bar2' }, shown.length < list.length ? h('button', { onclick: () => showAlerts(true) }, `Show ${list.length - shown.length} more`) : null, h('button', { onclick: closeModal }, 'Close'))), { cls: 'alerts' });
}

// ---------- modal dialogs ----------
function modal(content, opts) {
  UI.modal = true;
  const veil = h('div', { class: 'veil', onclick: ev => { if (ev.target === veil && !(opts && opts.sticky)) (opts && opts.dismiss || closeModal)(); } }, h('div', { class: 'dlg' + (opts && opts.cls ? ' ' + opts.cls : '') }, content));
  $('modal').replaceChildren(veil); placeToasts();
}
function closeModal() { $('modal').replaceChildren(); UI.modal = false; placeToasts(); renderer && renderer.request(); setTimeout(() => { if (UI.G && !UI.modal) { const evs = SW.playerEvents(UI.G, UI.pid); if (evs.length) showEvent(evs[0]); } }, 50); }
function confirmDlg(title, text, okLabel, fn, danger) {
  modal(h('div', null, h('h3', null, title), h('p', null, text), h('div', { class: 'opts' }, h('button', { class: danger ? 'danger' : 'pri', onclick: () => { closeModal(); fn(); } }, okLabel), h('button', { onclick: closeModal }, 'Cancel'))));
}
function showEvent(p) {
  const G = UI.G, e = P_(), E = EVENTS[p.key];
  if (UI.speed) { UI.evResume = UI.speed; setSpeed(0); } // kept until the last of a run of events is answered
  let art;
  const kind = p.key === 'war_declared' ? 'war' : p.key === 'first_contact' || p.key === 'ai_offer' || p.key === 'peace_offer' ? 'contact' : E.anomaly ? 'anomaly' : E.art === 'hollow' ? 'crisis' : E.art === 'council' ? 'council' : 'event';
  const eyebrow = { war: ['swords', 'War'], contact: ['hands', p.key === 'first_contact' ? 'First contact' : 'Envoy'], anomaly: ['eye', 'Anomaly'], crisis: ['alert', 'Crisis'], council: ['scroll', 'Concord of Stars'], event: ['star', 'Event'] }[kind];
  if (kind === 'contact' || kind === 'war') {
    const o = G.empires[p.ctx.other]; const sp = G.species[o.species];
    const c = Art.portrait(sp.portrait, 220, o.color, { ethos: o.ethos }); c.className = 'portrait'; c.style.width = '104px'; c.style.height = '104px';
    art = h('div', { class: 'envoy', style: `--tint2:${o.color}44` }, c, h('div', { class: 'grow' },
      h('div', { style: `font-size:11px;font-weight:760;letter-spacing:.14em;text-transform:uppercase;color:${kind === 'war' ? 'var(--bad)' : 'var(--acc-2)'};display:flex;gap:6px;align-items:center` }, icon(eyebrow[0]), eyebrow[1]),
      h('div', { style: `font-weight:760;font-size:17px;color:${tc(o.color)};margin-top:4px` }, o.name), h('div', { class: 'mut', style: 'font-size:13px' }, sp.name + ' · ' + sp.body), h('div', { class: 'row wrap', style: 'gap:4px;margin-top:6px' }, o.ethos.map(x => h('span', { class: 'chip' }, ETHOS[x].name)))));
  } else { const cv = Art.scene(E.art, 640, 240, p.id * 13 + 5); cv.className = 'art'; art = h('div', { class: 'arthead' }, cv, h('span', { class: 'eyebrow' }, icon(eyebrow[0]), eyebrow[1])); }
  Sound.play(p.key === 'war_declared' ? 'war' : p.key === 'first_contact' ? 'contact' : 'event');
  const opts = SW.eventOptions(G, e, p);
  modal(h('div', null, art, h('h3', null, E.title), h('p', null, E.text(G, e, p.ctx)),
    h('div', { class: 'opts' }, opts.map((o, i) => h('button', { class: i === 0 ? 'pri' : '', onclick: () => {
      SW.resolveEvent(G, p.id, i); Sound.play('select');
      closeModal(); flushLog(); updateHUD(); renderSel();
      if (UI.evResume && !SW.playerEvents(G, UI.pid).length) { const sp = UI.evResume; UI.evResume = 0; if (!G.over) setSpeed(sp); }
    } }, o.t))),
    p.ctx.sys >= 0 && p.ctx.sys != null ? h('div', { class: 'mut row', style: 'font-size:12px;margin-top:10px;justify-content:center;gap:5px' }, icon('system'), G.systems[p.ctx.sys].name) : null), { sticky: true, cls: 'ev-' + kind });
}

// ---------- tips ----------
const TIPS = {
  welcome: 'Press <b>1×</b> to let time run. Tap a star to see what you can do there.',
  research: 'Pick one card in each research stream. New choices appear when a tech completes.',
  outpost: 'Select your <b>Constructor</b>, then tap a surveyed system next to your borders and choose <b>Build outpost</b> to claim it. Outposts cost influence.',
  colony: 'Build a <b>Colony Ark</b> at a shipyard (Military → Shipyards), then send it to a habitable world. Green percentages mean good habitability.',
  anomaly: 'An anomaly was found! Select a surveyor, tap the system marked <b>?</b>, and choose <b>Study anomaly</b>.',
  contact: 'You have met another empire. Open <b>Diplomacy</b> to see their opinion of you and propose treaties.',
  war: 'War! Build warships at your shipyards and armies on your planets. Defeat starbases, hold orbit, then invade colonies with armies.',
  crisis: 'The Hollow Choir threatens every empire. Destroy its Spires to end the crisis. Its fleets hollow out any world they hold.',
  planet: 'Your capital needs jobs and housing. Open it from the Outliner to build districts and buildings, or turn on Automate.',
};
function showTip(key) {
  if (!Settings.get('tips')) return;
  const seen = Settings.get('tipsSeen') || []; if (seen.includes(key)) return;
  if (document.getElementById('tip')) return;
  Settings.set('tipsSeen', seen.concat([key]));
  const ok = h('button', { class: 'small pri', onclick: () => el.remove() }, 'Got it');
  // the first tip is one short row so that the opening view keeps its stars; later ones can be switched off here
  const el = key === 'welcome' ? h('div', { id: 'tip', class: 'line' }, h('div', { class: 'grow', html: TIPS[key] }), ok)
    : h('div', { id: 'tip' }, h('div', { html: TIPS[key] }), h('div', { class: 'row', style: 'margin-top:8px;justify-content:flex-end' }, h('button', { class: 'small ghost', onclick: () => { Settings.set('tips', false); el.remove(); } }, 'No more tips'), ok));
  $('app').append(el);
}
function tipsCheck() {
  const G = UI.G, e = P_();
  if (G.day > 20) showTip('research');
  if (G.day > 120 && SW.ownedSystems(G, e).length < 3) showTip('outpost');
  if (G.day > 400) showTip('colony');
  if (G.day > 240) { const cp = G.planets[e.capital]; if (cp && cp.col && !cp.col.auto && SW.bldUsed(cp.col) < SW.bldSlots(cp)) showTip('planet'); }
  if (G.systems.some(s => s.anom && s.anom.by === UI.pid && !s.anom.done)) showTip('anomaly');
  if (Object.keys(e.rel).some(k => e.rel[k].contact >= 0)) showTip('contact');
  if (SW.warsOf(G, UI.pid).length) showTip('war');
  if (G.crisis.stage === 2) showTip('crisis');
}

// ---------- selection ----------
const HOME_Z = 0.95; // zoom at which the stars around the capital are easy to tell apart and tap
function selectSystem(sid) { UI.selSys = sid; UI.selPlanet = null; renderSel(); renderer.request(); if (renderer.prewarm && UI.G) renderer.prewarm(UI.G, sid); }
// jump to a star on the galaxy map: the panel opens first so the star can be centered in what is left of the screen
function showSystem(sid) { closeScreen(); if (renderer.mode === 'system') exitSystem(); UI.selFleet = null; selectSystem(sid); renderer.centerOn(sid, true); }
// the part of the screen that nothing covers: [top, bottom] in CSS pixels
function freeArea() {
  const tip = $('tip'), t = $('top'), b = $('bottom'), sel = $('sel');
  const top = tip ? tip.offsetTop + tip.offsetHeight : t.offsetHeight + ($('vbanner').hidden ? 0 : 44);
  return [top, b.offsetTop + (sel.hidden ? $('nav') : sel).offsetTop];
}
// after a tap, slide the map just enough that the chosen star is not under the panel or the buttons
function keepInView() {
  if (!UI.G || renderer.mode !== 'galaxy' || UI.screen) return;
  const f = UI.selFleet != null ? SW.fleetById(UI.G, UI.selFleet) : null, sid = UI.selSys != null ? UI.selSys : f ? f.sys : null; if (sid == null) return;
  const s = UI.G.systems[sid], [x, y] = renderer.toScreen(s.x, s.y), [a, b] = freeArea(), my = Math.min(56, (b - a) / 2);
  renderer.slide(clamp(x, 40, renderer.w - 84) - x, clamp(y, a + my * 0.7, b - my) - y);
}
function revealSoon() { clearTimeout(UI.revealT); UI.revealT = setTimeout(keepInView, 340); } // after the double-tap window, so a second tap still lands on the same star

function selectFleet(fid, center) {
  const f = SW.fleetById(UI.G, fid); if (!f) return;
  UI.selFleet = fid; UI.selSys = null; UI.selPlanet = null; UI.moveMode = false; $('hint').hidden = true;
  if (center) { closeScreen(); if (renderer.mode === 'system' && renderer.sys !== f.sys) exitSystem(); }
  Sound.play('select'); renderSel(); renderer.request();
  if (center) { if (renderer.mode === 'galaxy') renderer.centerOn(f.sys, true); } else revealSoon();
}
function clearSel() { UI.selOpen = false; UI.selSys = null; UI.selFleet = null; UI.selPlanet = null; UI.moveMode = false; $('hint').hidden = true; renderSel(); renderer.request(); }
function enterSystem(sid) { renderer.enterSystem(sid); UI.selSys = UI.selFleet != null ? sid : null; UI.selPlanet = null; renderSel(); updateHUD(); }
function exitSystem() { renderer.exitSystem(); UI.selPlanet = null; renderSel(); updateHUD(); }
function onTap(x, y) {
  const G = UI.G; if (!G) return;
  const hit = renderer.hit(G, x, y);
  const mf = UI.selFleet != null ? SW.fleetById(G, UI.selFleet) : null;
  if (!hit) { if (UI.moveMode) return; if (renderer.mode === 'system') { UI.selPlanet = null; renderSel(); return; } clearSel(); return; }
  Sound.play('tap');
  if (hit.k === 'fleet') {
    if (UI.moveMode && mf) { const f = SW.fleetById(G, hit.id); if (f) return moveSelected(f.sys); }
    return selectFleet(hit.id);
  }
  if (hit.k === 'sys') {
    if (UI.moveMode && mf && mf.owner === UI.pid) return moveSelected(hit.id);
    if (mf && mf.owner !== UI.pid) UI.selFleet = null;
    UI.selSys = hit.id; UI.selPlanet = null; renderSel(); renderer.request(); revealSoon(); return;
  }
  if (hit.k === 'cluster') { UI.selPlanet = null; UI.selSys = hit.id; UI.selFleet = null; renderSel(); renderer.request(); return; }
  if (hit.k === 'planet') { UI.selPlanet = hit.id; UI.selSys = renderer.sys; renderSel(); renderer.request(); return; }
  if (hit.k === 'sb') { const s = G.systems[hit.id]; if (s.sb && s.sb.owner === UI.pid) openStarbase(hit.id); else { UI.selPlanet = null; UI.selSys = hit.id; renderSel(); } }
}
function onDoubleTap(x, y) {
  const hit = renderer.hit(UI.G, x, y);
  if (renderer.mode === 'galaxy' && hit && hit.k === 'sys') { enterSystem(hit.id); Sound.play('select'); }
  else if (renderer.mode === 'galaxy') renderer.zoomAt(x, y, 1.6);
}
function moveSelected(sid) {
  const G = UI.G, f = SW.fleetById(G, UI.selFleet); if (!f) return;
  const err = SW.moveTo(G, f, sid); // a refused move leaves the fleet's current order alone
  UI.moveMode = false; $('hint').hidden = true;
  if (err) { toast(err, 'bad'); Sound.play('alert'); } else { SW.cancelOrder(G, f); f.auto = 0; Sound.play('order'); UI.selSys = sid; revealSoon(); }
  renderSel(); renderer.request();
}
function giveOrder(f, order) {
  const err = SW.orderFleet(UI.G, f, order);
  if (err) { toast(err, 'bad'); Sound.play('alert'); } else { Sound.play('order'); f.auto = 0; }
  renderSel(); updateHUD(); renderer.request();
}

// ---------- the selection panel ----------
function planetThumb(p, size) { const c = Art.planet(p, size * 2 > 64 ? 128 : 64); const out = Art.mk(size * 2); const g = out.getContext('2d'); if (PLANET_TYPES[p.type].tex === 'belt') { g.fillStyle = '#8a8078'; for (let k = 0; k < 30; k++) g.fillRect(Art.hash(k, 1, 3) * size * 2, size * 0.7 + Art.hash(k, 2, 3) * size * 0.6, 2, 2); } else g.drawImage(c, 0, 0, size * 2, size * 2); out.style.width = size + 'px'; out.style.height = size + 'px'; out.className = 'pl'; return out; }
function renderSel() {
  const G = UI.G, el = $('sel'); if (!G) return;
  const f = UI.selFleet != null ? SW.fleetById(G, UI.selFleet) : null;
  if (UI.selFleet != null && !f) UI.selFleet = null;
  let content = null;
  if (f) content = fleetPanel(f);
  else if (UI.selPlanet != null) content = planetPanel(G.planets[UI.selPlanet]);
  else if (UI.selSys != null) content = systemPanel(G.systems[UI.selSys]);
  if (!content) { el.hidden = true; el.replaceChildren(); UI.selHTML = ''; layoutSide(); return; }
  const html = content.outerHTML;
  if (html === UI.selHTML && !el.hidden) return; // unchanged: keep the live buttons
  if (UI.selDown && !el.hidden && UI.selHTML) return; // a finger is on the panel
  UI.selHTML = html;
  const st = el.scrollTop;
  el.replaceChildren(content); el.hidden = false; el.scrollTop = UI.selOpen ? st : 0;
  layoutSide();
}
// the round buttons wrap into a second column when the panel leaves them too little height; with an open panel on a
// small phone only View and Situation stay, so that the row does not cover the star itself
function layoutSide() { const b = $('sideBtns'), h2 = freeArea()[1] - b.offsetTop - 6; b.classList.toggle('tight', h2 < 154); b.style.maxHeight = Math.max(46, h2) + 'px'; }
// The panel opens at a peek (what is this, and what can I do) and expands on request to the full lists.
// `more` holds everything that only shows when it is open; `label` says what is in there.
function selPanel(head, more, label) {
  const open = UI.selOpen, flip = () => { UI.selOpen = !UI.selOpen; Sound.play('tap'); UI.selHTML = ''; renderSel(); renderer.request(); revealSoon(); };
  return h('div', { class: open ? 'open' : 'peek' }, head, open ? h('div', { class: 'more' }, more) : null,
    h('button', { class: 'selmore', 'aria-expanded': String(open), onclick: flip }, open ? 'Show less' : label, icon('chev', open ? 'dn' : 'up')));
}
function selSwipe(el) { // drag the panel up to open it, down to fold it and then to close it
  let y0 = null, x0 = 0, head = false; // an open panel scrolls by its content and folds by its title
  el.addEventListener('pointerdown', ev => { y0 = ev.clientY; x0 = ev.clientX; head = !!ev.target.closest('.hd'); });
  el.addEventListener('pointercancel', () => { y0 = null; });
  el.addEventListener('pointerup', ev => {
    if (y0 == null) return; const dy = ev.clientY - y0, dx = ev.clientX - x0; y0 = null;
    if (Math.abs(dy) < 36 || Math.abs(dx) > Math.abs(dy)) return;
    if (dy < 0 && !UI.selOpen && el.querySelector('.selmore')) UI.selOpen = true;
    else if (dy > 0 && UI.selOpen && (head || el.scrollTop <= 0)) UI.selOpen = false;
    else if (dy > 0 && !UI.selOpen) { clearSel(); return; }
    else return;
    UI.selDown = false; UI.selHTML = ''; renderSel(); revealSoon();
  });
}
function closeBtn(fn) { return h('button', { class: 'icon ghost', 'aria-label': 'Close', onclick: fn || clearSel }, icon('close')); }
const SPECIAL_NAME = { beacon: 'Wake Beacon', storm: 'living storm', crystals: 'Crystal Tenders', garden: 'garden world', relic: 'precursor ruins', primitive: 'natives', rift: 'Hollow rift' };
function sysDesc(G, s) {
  const P = P_(); const bits = [STAR_TYPES[s.star].name];
  if (s.owner >= 0) bits.push(G.empires[s.owner].name); else bits.push('Unclaimed');
  if (!P.surv[s.id]) bits.push('Unsurveyed');
  if (s.special && (P.surv[s.id] || s.special === 'beacon' || s.special === 'rift') && SPECIAL_NAME[s.special]) bits.push(SPECIAL_NAME[s.special]);
  return bits.join(' · ');
}
function systemPanel(s) {
  const G = UI.G, P = P_();
  if (!P.known[s.id]) return h('div', null, h('div', { class: 'hd' }, h('div', { class: 'grow' }, h('div', { class: 'tt' }, 'Unknown system'), h('div', { class: 'st' }, 'Explore nearby systems to chart this star.')), closeBtn()));
  const surveyed = P.surv[s.id] === 1;
  const fleets = G.fleets.filter(f => f.sys === s.id && (f.prog === 0 || !f.path.length) && (f.owner === UI.pid || renderer.visible(G, s.id)));
  const spec = { beacon: 'Wake Beacon: one of the ancient structures needed for a Beacon victory', storm: 'A living storm guards this nebula', crystals: 'Crystal Tenders guard rich deposits', garden: 'A garden world orbits here', relic: 'Ruins of a precursor empire', primitive: 'A native civilization lives here', rift: 'A Hollow rift: source of the Choir' }[s.special];
  const planets = s.planets.map(id => G.planets[id]);
  const rows = surveyed ? planets.map(p => {
    const T = PLANET_TYPES[p.type];
    let ds = T.name + (T.tex === 'belt' ? '' : ' · size ' + p.size);
    if (p.col) ds = `${G.empires[p.col.owner].name} · ${p.col.pops} pops`;
    else if (p.prim) ds = `${p.prim.name}: ${['stone age', 'bronze age', 'industrial', 'atomic age'][p.prim.stage]} natives`;
    else if (T.hab) ds += ' · ' + Math.round(SW.habitability(G, G.species[P.species], p, P) * 100) + '% habitable';
    const dep = p.dep ? Object.keys(p.dep).map(k => h('span', { class: 'chip' }, icon(k), '+' + p.dep[k], p.station ? icon('check') : null)) : null;
    const colErr = T.hab && !p.col && !p.prim ? SW.canColonize(G, P, p.id) : 'n/a';
    const colBtn = !colErr ? h('button', { class: 'small pri', onclick: ev => { ev.stopPropagation(); quickColonize(p); } }, 'Colonize') : null;
    return h('div', { class: 'item', onclick: () => { if (p.col && p.col.owner === UI.pid) openPlanet(p.id); else { UI.selPlanet = p.id; renderSel(); } } }, planetThumb(p, 30), h('div', { class: 'grow' }, h('div', { class: 'nm' }, p.name), h('div', { class: 'ds' }, ds)), dep, colBtn);
  }) : [h('div', { class: 'ds mut', style: 'font-size:13px' }, `${planets.length} bodies. Survey the system to learn more.`)];
  const acts = [h('button', { onclick: () => enterSystem(s.id) }, icon('system'), 'View system')];
  if (s.sb && s.sb.owner === UI.pid) acts.push(h('button', { onclick: () => openStarbase(s.id) }, icon('gear'), SB_LEVELS[s.sb.lvl].name));
  // one-tap civilian work, using the nearest free ship or building one
  const quick = [];
  const guarded = G.fleets.some(g => g.sys === s.id && g.prog === 0 && g.kind === 'monster' && SW.hostile(G, UI.pid, g.owner));
  if (!surveyed) quick.push(quickBtn('survey', { t: 'survey', sys: s.id }, s.id, 'Survey this system', guarded ? 'Hostile creatures guard it: clear them with warships first' : null));
  if (s.anom && s.anom.by === UI.pid && !s.anom.done && surveyed) quick.push(quickBtn('survey', { t: 'anomaly', sys: s.id }, s.id, 'Study the anomaly', null));
  if (surveyed && s.owner < 0) { const err = SW.canOutpost(G, P, s.id); quick.push(quickBtn('builder', { t: 'outpost', sys: s.id }, s.id, 'Claim system', err && !/Not enough/.test(err) ? err : null, costText(SW.outpostCost(G, P, s.id)))); }
  if (s.owner === UI.pid) { const st = s.planets.filter(pid => !SW.canStation(G, P, pid)); if (st.length) quick.push(quickBtn('builder', { t: 'station', planet: st[0] }, s.id, `Build station on ${G.planets[st[0]].name}`, null, costText(STATION_COST))); }
  // the best world to settle here is worth a button of its own
  if (surveyed && (s.owner < 0 || s.owner === UI.pid)) { const wp = planets.filter(p => PLANET_TYPES[p.type].hab && !SW.canColonize(G, P, p.id)).map(p => ({ p, hb: SW.habitability(G, G.species[P.species], p, P) })).filter(x => x.hb >= 0.4).sort((a, b) => b.hb * b.p.size - a.hb * a.p.size)[0];
    if (wp) quick.push(quickBtn('colony', { t: 'colonize', planet: wp.p.id }, s.id, `Settle ${wp.p.name}`, null, `${Math.round(wp.hb * 100)}% habitable`)); }
  return selPanel([
    h('div', { class: 'hd' }, h('span', { class: 'dot', style: `color:${STAR_TYPES[s.star].color};background:${STAR_TYPES[s.star].color}` }), h('div', { class: 'grow' }, h('div', { class: 'tt' }, s.name), h('div', { class: 'st' }, sysDesc(G, s))), closeBtn()),
    h('div', { class: 'acts' }, acts, quick)], [
    spec && (surveyed || s.special === 'beacon' || s.special === 'rift') ? h('div', { class: 'chip gold', style: 'margin-top:6px;white-space:normal' }, spec) : null,
    s.anom && s.anom.by === UI.pid && !s.anom.done ? h('div', { class: 'chip', style: 'margin-top:6px;border-color:#7a52c4;white-space:normal' }, icon('eye'), 'Anomaly: ' + EVENTS[s.anom.key].title + '. Send a surveyor to study it.') : null,
    h('div', { class: 'sub' }, 'Planets'), rows,
    fleets.length ? [h('div', { class: 'sub' }, 'Fleets here'), fleets.map(f => fleetRow(f))] : null],
    [plural(planets.length, 'planet'), fleets.length ? plural(fleets.length, 'fleet') + ' here' : ''].filter(Boolean).join(' · '));
}
function quickBtn(kind, order, sid, label, err, sub) {
  const G = UI.G, P = P_(), f = SW.nearestCivilian(G, P, kind, sid);
  const eta = f ? SW.etaDays(G, f, sid) : 0, who = f ? (eta < 1 ? `${f.name}, already here` : `${f.name}, ~${plural(eta, 'day')}`) : `builds a ${HULLS[kind === 'survey' ? 'surveyor' : kind].name} first`;
  return h('button', { disabled: !!err, style: 'flex-direction:column;align-items:flex-start;line-height:1.2;padding:6px 12px', onclick: () => {
    const r = SW.quickCivilian(G, P, kind, order, sid);
    if (r.err) { toast(r.err, 'bad'); Sound.play('alert'); } else { Sound.play('order'); toast(r.fleet ? `${r.fleet.name} is on its way.` : `A ship is queued at ${G.systems[r.queued].name}; it will set out when launched.`, 'good'); }
    renderSel(); updateHUD(); renderer.request();
  } }, label, h('span', { style: 'font-size:11.5px;opacity:.8;font-weight:400' }, err || [sub, who].filter(Boolean).join(' · ')));
}
function quickColonize(p) {
  const G = UI.G, P = P_();
  const r = SW.quickCivilian(G, P, 'colony', { t: 'colonize', planet: p.id }, p.sys);
  if (r.err) { toast(r.err, 'bad'); Sound.play('alert'); } else { Sound.play('order'); toast(r.fleet ? `${r.fleet.name} is heading to ${p.name}.` : `A Colony Ark for ${p.name} is queued at ${G.systems[r.queued].name}.`, 'good'); }
  renderSel(); updateHUD();
}
// a badge in the owner's color with the fleet's class drawn in it: its biggest hull for warfleets
function fleetGlyph(G, f) {
  const e = G.empires[f.owner]; let k = { survey: 'survey', builder: 'builder', colony: 'colony', army: 'army', monster: 'alert' }[f.kind] || 'picket';
  if (f.kind === 'war') { let best = -1; for (const sh of f.ships) { const d = typeof sh.d === 'number' || typeof sh.d === 'string' ? SW.designById(e, sh.d) : null; const hs = d && HULLS[d.hull] ? HULLS[d.hull].size : 0; if (d && hs > best && !HULLS[d.hull].civ) { best = hs; k = d.hull; } } }
  return h('span', { class: 'fico', style: `--c:${e.color}` }, icon(ICON_PATHS[k] ? k : 'ship'));
}
function fleetRow(f) {
  const G = UI.G, e = G.empires[f.owner];
  const st = f.kind === 'war' || f.kind === 'monster' ? `${plural(f.ships.length, 'ship')} · power ${fmt(SW.fleetPower(G, f))}` : f.kind === 'army' ? plural(f.ships.length, 'army', 'armies') : orderLabel(f);
  return h('div', { class: 'item', onclick: () => selectFleet(f.id) }, fleetGlyph(G, f), h('div', { class: 'grow' }, h('div', { class: 'nm' }, f.name), h('div', { class: 'ds' }, (f.owner === UI.pid ? '' : e.name + ' · ') + st)));
}
function orderLabel(f) {
  const G = UI.G, o = f.order; if (!o) return f.path.length ? 'Moving to ' + G.systems[f.path[f.path.length - 1]].name : f.auto ? (f.kind === 'survey' ? 'Auto-exploring: nothing left to survey for now' : 'Automated: waiting for work') : 'Idle';
  const name = o.sys != null ? G.systems[o.sys].name : o.planet != null ? G.planets[o.planet].name : '';
  return { survey: 'Surveying ', anomaly: 'Studying anomaly at ', outpost: 'Building outpost at ', station: 'Building station at ', colonize: 'Colonizing ', invade: 'Invading ', bombard: 'Bombarding ' }[o.t] + name;
}
function shipSummary(G, f) {
  const e = G.empires[f.owner], c = {};
  for (const s of f.ships) { const n = s.m ? MONSTERS[s.m].name : typeof s.d === 'string' ? ARMIES[s.d].name : (SW.designById(e, s.d) ? HULLS[SW.designById(e, s.d).hull].name : '?'); c[n] = (c[n] || 0) + 1; }
  return Object.keys(c).map(k => c[k] + '× ' + k).join(', ');
}
function fleetPanel(f) {
  const G = UI.G, e = G.empires[f.owner], mine = f.owner === UI.pid;
  const hp = sum(f.ships, s => s.hp), hpMax = sum(f.ships, s => SW.shipStats(G, e, s).hull);
  const loc = G.systems[f.sys];
  const dest = f.path.length ? G.systems[f.path[f.path.length - 1]] : null;
  const eta = dest ? Math.ceil((pathLength(G, f.sys, f.path) - (f.prog || 0) * hyp(loc.x - G.systems[f.path[0]].x, loc.y - G.systems[f.path[0]].y)) / SW.fleetSpeed(G, f)) : 0;
  const pr = SW.orderProgress(G, f);
  const out = [h('div', { class: 'hd' }, h('span', { class: 'dot', style: `color:${e.color};background:${e.color}` }), h('div', { class: 'grow' }, h('div', { class: 'tt' }, f.name), h('div', { class: 'st' }, (mine ? '' : e.name + ' · ') + shipSummary(G, f))), closeBtn())];
  const info = [];
  if (f.kind === 'war' || f.kind === 'monster') info.push(h('span', { class: 'chip' }, icon('power'), 'Power ' + fmt(SW.fleetPower(G, f))));
  if (f.kind === 'war' && mine) info.push(h('span', { class: 'chip' }, 'Command ' + SW.fleetCmd(G, f) + '/' + SW.cmdLimit(G, e)));
  if (f.kind === 'war' || f.kind === 'monster' || hp < hpMax * 0.995) info.push(h('span', { class: 'chip' + (hp < hpMax * 0.5 ? ' bad' : '') }, 'Hull ' + Math.round(hp / Math.max(1, hpMax) * 100) + '%'));
  if (G._fight && G._fight[f.sys] && f.prog === 0) info.push(h('span', { class: 'chip bad' }, icon('swords'), 'In combat'));
  if (info.length) out.push(h('div', { class: 'row wrap', style: 'margin-top:6px' }, info));
  out.push(h('div', { class: 'st', style: 'margin-top:6px;color:var(--mut);font-size:13px' }, f.order ? orderLabel(f) + (dest ? ` · arrives in ~${plural(eta, 'day')}` : '') : dest ? `Moving to ${dest.name} · ~${plural(eta, 'day')}` : `At ${loc.name}`));
  if (pr && pr.work > 0) out.push(h('div', { class: 'bar', style: 'margin-top:6px' }, h('i', { style: `width:${Math.min(100, pr.work / pr.need * 100)}%` })));
  if (!mine) {
    out.push(h('div', { class: 'acts' }, h('button', { onclick: () => { UI.selFleet = null; UI.selSys = f.sys; renderSel(); } }, 'System info')));
    return h('div', null, out);
  }
  const acts = [], extra = []; // extra: rarer commands, shown when the panel is opened
  acts.push(h('button', { class: UI.moveMode ? 'on' : '', onclick: () => { UI.moveMode = !UI.moveMode; const hint = $('hint'); hint.hidden = !UI.moveMode; hint.replaceChildren('Tap a destination system', h('button', { class: 'small ghost', onclick: () => { UI.moveMode = false; hint.hidden = true; renderSel(); } }, 'Cancel')); if (renderer.mode === 'system' && UI.moveMode) exitSystem(); renderSel(); } }, icon('ship'), 'Move'));
  if (f.path.length || f.order) acts.push(h('button', { onclick: () => { SW.cancelOrder(G, f); f.path = f.prog ? f.path.slice(0, 1) : []; f.auto = 0; renderSel(); } }, 'Stop'));
  if (f.kind === 'survey') acts.push(h('button', { class: f.auto ? 'on' : '', onclick: () => { f.auto = f.auto ? 0 : 1; if (f.auto) SW.autoSurvey(G, G.empires[UI.pid], f); renderSel(); } }, f.auto ? 'Auto-explore: on' : 'Auto-explore'));
  if (f.kind === 'builder') acts.push(h('button', { class: f.auto ? 'on' : '', onclick: () => { f.auto = ((f.auto || 0) + 1) % 3; renderSel(); } }, ['Automate: off', 'Auto: stations', 'Auto: expand + stations'][f.auto || 0]));
  if (f.kind === 'war') {
    const others = G.fleets.filter(g => g !== f && g.owner === UI.pid && g.kind === 'war' && g.sys === f.sys && !g.prog && !f.prog);
    if (others.length) { // only offer what fits under the command limit
      let room = SW.cmdLimit(G, e) - SW.fleetCmd(G, f), fit = 0; for (const g of others.slice().sort((a, b) => SW.fleetCmd(G, a) - SW.fleetCmd(G, b))) { const c = SW.fleetCmd(G, g); if (c <= room) { room -= c; fit++; } }
      acts.push(fit ? h('button', { onclick: () => { let n = 0; for (const g of others.slice().sort((a, b) => SW.fleetCmd(G, a) - SW.fleetCmd(G, b))) if (!SW.mergeFleets(G, f, g)) n++; toast(n < others.length ? `Merged ${plural(n, 'fleet')}; the rest would pass the command limit (${SW.cmdLimit(G, e)}).` : `Merged ${plural(n, 'fleet')}.`, 'good'); renderSel(); renderer.request(); } }, `Merge (${fit})`)
        : h('button', { disabled: true, title: 'Fleet command limit reached' }, 'Merge: command full'));
    }
    if (f.ships.length > 1) extra.push(h('button', { onclick: () => { const g = SW.splitFleet(G, f); if (typeof g === 'string') toast(g, 'bad'); renderSel(); renderer.request(); } }, 'Split'));
    const rc = SW.refitCost(G, e, f);
    if (rc.n) acts.push(h('button', { onclick: () => { const err = SW.refitFleet(G, f); toast(err || 'Fleet upgraded to the newest designs.', err ? 'bad' : 'good'); renderSel(); } }, `Upgrade ${rc.n} (${rc.alloys} alloys)`));
    extra.push(h('button', { onclick: () => { f.stance = f.stance === 'passive' ? 'aggressive' : 'passive'; toast(f.stance === 'passive' ? `${f.name} will retreat after light losses.` : `${f.name} will hold until losses are heavy.`, 'good'); renderSel(); } }, f.stance === 'passive' ? 'Retreats early' : 'Holds the line'));
  }
  if (f.kind === 'army' && f.ships.length) { const others = G.fleets.filter(g => g !== f && g.owner === UI.pid && g.kind === 'army' && g.sys === f.sys && !g.prog && !f.prog); if (others.length) acts.push(h('button', { onclick: () => { for (const g of others) SW.mergeFleets(G, f, g); renderSel(); } }, 'Merge armies')); }
  (f.kind === 'war' || f.kind === 'army' ? acts : extra).push(h('button', { onclick: () => { const s = G_capSys(); const err = SW.moveTo(G, f, s); if (err) toast(err, 'bad'); else { SW.cancelOrder(G, f); f.auto = 0; Sound.play('order'); } renderSel(); } }, icon('home'), 'Home'));
  out.push(h('div', { class: 'acts' }, acts));
  const target = UI.selSys != null ? UI.selSys : (f.path.length ? null : f.sys);
  const orders = target != null ? ordersFor(f, G.systems[target]) : [], shown = UI.selOpen ? orders : orders.slice(0, 2), rest = orders.length - shown.length;
  if (orders.length) out.push(h('div', { class: 'sub' }, 'Orders · ' + G.systems[target].name), h('div', { class: 'acts col' }, shown),
    f.sys !== target ? h('button', { class: 'small ghost', onclick: () => { UI.selSys = null; renderSel(); } }, 'Clear target') : null);
  // scrapping is rare and cannot be undone, so it sits apart at the bottom as a quiet button
  const names = [f.kind === 'war' && f.ships.length > 1 ? 'split' : '', f.kind === 'war' ? 'stance' : f.kind === 'army' ? '' : 'home', 'disband'].filter(Boolean).join(', ');
  return selPanel(out, [extra.length ? h('div', { class: 'acts' }, extra) : null,
    h('div', { class: 'acts', style: 'justify-content:flex-end' }, h('button', { class: 'small ghost dangertext', onclick: () => confirmDlg('Disband ' + f.name + '?', 'The ships will be scrapped. This cannot be undone.', 'Disband', () => { SW.disbandFleet(G, f); clearSel(); }, true) }, 'Disband fleet'))],
    (rest ? plural(rest, 'more order') + ', ' : '') + (rest ? names : names[0].toUpperCase() + names.slice(1)));
}
function ordersFor(f, s) {
  const G = UI.G, P = P_(), out = [], btn = (label, fn, sub, err) => h('button', { class: err ? '' : 'pri', disabled: !!err, onclick: fn, style: 'flex-direction:column;align-items:flex-start;line-height:1.2;padding:6px 12px' }, label, sub || err ? h('span', { style: 'font-size:11.5px;opacity:.8;font-weight:400' }, err || sub) : null);
  const here = f.sys === s.id && f.prog === 0;
  if (!here) { const eta = SW.etaDays(G, f, s.id); out.push(btn('Move to ' + s.name, () => moveSelected(s.id), `~${eta} days`, SW.routeError(G, f, s.id))); }
  if (f.kind === 'survey') {
    if (!P.surv[s.id]) out.push(btn('Survey ' + s.name, () => giveOrder(f, { t: 'survey', sys: s.id }), `${12 + 3 * s.planets.length} days of work`));
    if (s.anom && s.anom.by === UI.pid && !s.anom.done) out.push(btn('Study anomaly: ' + EVENTS[s.anom.key].title, () => giveOrder(f, { t: 'anomaly', sys: s.id }), '60 days of work'));
  }
  if (f.kind === 'builder') {
    if (s.owner < 0) { const err = SW.canOutpost(G, P, s.id); out.push(btn('Build outpost', () => giveOrder(f, { t: 'outpost', sys: s.id }), costText(SW.outpostCost(G, P, s.id)) + ' · 90 days', err)); }
    if (s.owner === UI.pid) for (const pid of s.planets) { const p = G.planets[pid]; if (!p.dep || p.station || PLANET_TYPES[p.type].hab) continue; const k = Object.keys(p.dep)[0]; out.push(btn(`${RESEARCH.includes(k) ? 'Research' : 'Mining'} station on ${p.name}`, () => giveOrder(f, { t: 'station', planet: pid }), `+${(p.dep[k] * 1.5).toFixed(1)} ${RES_INFO[k].name.toLowerCase()} · ${costText(STATION_COST)}`, SW.canStation(G, P, pid))); }
  }
  if (f.kind === 'colony' && P.surv[s.id]) for (const pid of s.planets) { const p = G.planets[pid]; if (!PLANET_TYPES[p.type].hab || p.col || p.prim) continue; const hb = SW.habitability(G, G.species[P.species], p, P); out.push(btn(`Colonize ${p.name}`, () => giveOrder(f, { t: 'colonize', planet: pid }), `${Math.round(hb * 100)}% habitable · size ${p.size}`, SW.canColonize(G, P, pid))); }
  if (f.kind === 'army') for (const pid of s.planets) { const p = G.planets[pid]; if (!(p.col && SW.hostile(G, UI.pid, p.col.owner)) && !p.prim) continue; out.push(btn(`Invade ${p.name}`, () => giveOrder(f, { t: 'invade', planet: pid }), p.col ? `Defenders ${Math.round(p.col.def)} · fortification ${Math.round(p.col.fort)}%` : `Natives: defense ${p.prim.pops * 40 * (p.prim.stage + 1)}`, SW.orbitClear(G, UI.pid, s.id) || !here ? null : 'Orbit not secured yet (armies will wait)')); }
  if (f.kind === 'war') for (const pid of s.planets) { const p = G.planets[pid]; if (!p.col || !SW.hostile(G, UI.pid, p.col.owner)) continue; out.push(btn(`Bombard ${p.name}`, () => giveOrder(f, { t: 'bombard', planet: pid }), `Fortification ${Math.round(p.col.fort)}%`)); }
  return out;
}
function planetPanel(p) {
  const G = UI.G, P = P_(), T = PLANET_TYPES[p.type], surveyed = P.surv[p.sys] === 1, s = G.systems[p.sys];
  const out = [h('div', { class: 'hd' }, planetThumb(p, 44), h('div', { class: 'grow' }, h('div', { class: 'tt' }, p.name), h('div', { class: 'st' }, T.name + (T.tex === 'belt' ? '' : ' · size ' + p.size) + ' · ' + s.name)), closeBtn(() => { UI.selPlanet = null; renderSel(); }))];
  const kv = [];
  if (!surveyed) kv.push('Survey', 'Not yet surveyed');
  else {
    if (T.hab) kv.push('Habitability for ' + G.species[P.species].name, Math.round(SW.habitability(G, G.species[P.species], p, P) * 100) + '%');
    if (T.hab && !p.col && !p.prim) { const c = SW.distCaps(p); kv.push('District room', `${p.size} (gen ${c.generator}, mine ${c.mining}, farm ${c.farming})`); }
    if (p.dep) { const k = Object.keys(p.dep)[0]; kv.push('Deposit', `+${p.dep[k]} ${RES_INFO[k].name.toLowerCase()}` + (p.station ? ' (station built)' : '')); }
    if (p.col) { kv.push('Owner', G.empires[p.col.owner].name, 'Species', G.species[p.col.sp].name, 'Pops', String(p.col.pops)); if (p.col.owner !== UI.pid) kv.push('Defense', `${Math.round(p.col.def)} · fortification ${Math.round(p.col.fort)}%`); }
    if (p.prim) kv.push('Natives', `${p.prim.name}, ${['stone age', 'bronze age', 'industrial', 'atomic age'][p.prim.stage]}`, 'Population', String(p.prim.pops), 'Observed by', p.prim.observed >= 0 ? G.empires[p.prim.observed].name : 'no one');
    if (p.siege) kv.push('Siege', `${G.empires[p.siege.att].name}: ${p.siege.armies.length} armies landed`);
    if (p.type === 'beacon') kv.push('Wake Beacon', `Hold ${G.convergence ? 'two' : 'three'}, each with a Keep or better, after Wakefield Theory to start a vigil`);
  }
  out.push(h('div', { class: 'kv', style: 'margin-top:8px' }, kv.map(x => h('span', null, x))));
  const acts = [];
  if (p.col && p.col.owner === UI.pid) acts.push(h('button', { class: 'pri', onclick: () => openPlanet(p.id) }, 'Open colony'));
  else if (surveyed && T.hab && !p.col && !p.prim) { const err = SW.canColonize(G, P, p.id); if (!err) acts.push(h('button', { class: 'pri', onclick: () => quickColonize(p) }, 'Colonize')); }
  acts.push(h('button', { onclick: () => { UI.selPlanet = null; renderSel(); } }, 'System'));
  out.push(h('div', { class: 'acts' }, acts));
  return h('div', null, out);
}
