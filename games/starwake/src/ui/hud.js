// ===== hud.js : game loop, top bar, navigation, selection panels, orders, toasts, dialogs, tips =====
const UI = { G: null, pid: 0, speed: 0, lastSpeed: 1, selSys: null, selFleet: null, selPlanet: null, frac: 0, acc: 0, moveMode: false, screen: null, modal: false, lastAuto: 0, logSeen: 0, hudT: 0, selT: 0 };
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
function toast(msg, kind, sys, action) {
  const box = $('toasts'); while (box.children.length >= 3) box.firstChild.remove();
  // the toast itself lets taps fall through to the map; only its arrow button is tappable
  const go = action || (sys != null && sys >= 0) ? h('button', { class: 'go', 'aria-label': 'Show', onclick: () => { if (action) action(); else { if (renderer.mode === 'system') exitSystem(); selectSystem(sys); renderer.centerOn(sys, true); } el.remove(); } }, icon('chev')) : null;
  const el = h('div', { class: 'toast ' + (kind || '') }, h('span', { class: 'grow' }, msg), go);
  box.append(el); setTimeout(() => el.remove(), 4200);
}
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
  show.forEach((e, i) => setTimeout(() => toast(e.m, e.k, e.s, actFor(e)), i * 200));
}

// ---------- HUD ----------
const RES_CHIPS = ['energy', 'minerals', 'food', 'alloys', 'goods', 'influence', 'unity', 'research'];
function buildHUD() {
  $('sel').addEventListener('pointerdown', () => { UI.selDown = true; });
  for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => { if (UI.selDown) { UI.selDown = false; } });
  $('btnMenu').replaceChildren(icon('menu')); $('btnMenu').onclick = () => { Sound.play('tap'); showGameMenu(); };
  for (const b of document.querySelectorAll('#speeds button')) b.onclick = () => { Sound.unlock(); Sound.play('tap'); setSpeed(+b.dataset.sp); };
  document.querySelector('#speeds button[data-sp="0"]').replaceChildren(icon('pause'));
  $('resbar').replaceChildren(...RES_CHIPS.map(r => h('button', { class: 'res', id: 'r_' + r, 'aria-label': r, onclick: () => showResPop(r) })));
  const NAV = [['outliner', 'list', 'Outliner'], ['research', 'research', 'Research'], ['empire', 'crown', 'Empire'], ['diplomacy', 'hands', 'Diplomacy'], ['military', 'ship', 'Military'], ['log', 'bell', 'Log']];
  $('nav').replaceChildren(...NAV.map(([k, ic, lb]) => h('button', { id: 'n_' + k, onclick: () => { Sound.play('tap'); openScreen(k); } }, icon(ic), lb, h('span', { class: 'pip', hidden: true }))));
  $('btnView').onclick = () => { Sound.play('tap'); if (renderer.mode === 'system') exitSystem(); else { const sid = UI.selSys ?? (UI.selFleet != null && SW.fleetById(UI.G, UI.selFleet) ? SW.fleetById(UI.G, UI.selFleet).sys : G_capSys()); enterSystem(sid); } };
  $('btnHome').replaceChildren(icon('home')); $('btnHome').onclick = () => { Sound.play('tap'); const s = G_capSys(); if (renderer.mode === 'system') enterSystem(s); else { renderer.centerOn(s, true, 0.8); selectSystem(s); } };
  $('btnAlerts').replaceChildren(icon('alert'), h('span', { class: 'pip red' })); $('btnAlerts').onclick = () => { Sound.play('tap'); showAlerts(); };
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
  pip('log', G.log.length > UI.logSeen && G.log.slice(UI.logSeen).some(l => (l.e === UI.pid || l.e === -1) && /war|major|bad/.test(l.k)));
  if (UI.alDay !== G.day) { UI.alDay = G.day; UI.alN = alerts().length; updateVictoryHUD(); }
  $('btnAlerts').hidden = !UI.alN;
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
  $('hud').classList.toggle('hasbanner', !!text);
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
function alerts() {
  const G = UI.G, e = P_(), out = [];
  for (const k of RESEARCH) if (!e.research[k].cur) { out.push({ t: `Choose ${STREAM_NAMES[k]} research`, a: () => openScreen('research') }); break; }
  const idle = G.fleets.filter(f => f.owner === UI.pid && (f.kind === 'survey' || f.kind === 'builder' || f.kind === 'colony') && !f.order && !f.path.length && !f.auto);
  for (const f of idle.slice(0, 3)) out.push({ t: `${f.name} is idle`, a: () => selectFleet(f.id, true) });
  { const fx = { food: 'Farming', energy: 'Generator', minerals: 'Mining' }; for (const r of STOCK_RES) if (e.deficit[r]) out.push({ t: `${RES_INFO[r].name} deficit${fx[r] ? `: build a ${fx[r]} district or cut upkeep` : ''}`, a: () => showResPop(r) }); }
  { // early warning: a stockpile that will run dry within a year, with the district that fixes it
    const net = SW.empireEcon(G, e).net, fix = { food: 'Farming', energy: 'Generator', minerals: 'Mining' };
    for (const r of ['food', 'energy', 'minerals']) { const n = net[r] || 0; if (e.deficit[r] || n >= -0.5) continue; const mo = Math.floor(e.res[r] / -n);
      if (mo < 12) out.push({ t: `${RES_INFO[r].name} runs out in ${mo} month${mo === 1 ? '' : 's'}: build a ${fix[r]} district`, a: () => openPlanet(e.capital) }); }
  }
  { // warships, starbases and outposts all need alloys: warn when the foundries cannot keep up
    const an = SW.empireEcon(G, e).net.alloys || 0, nc = SW.colonies(G, e).length;
    if (G.day > DAYS_YEAR * 4 && an < 3 + nc && e.res.alloys < 400) out.push({ t: `Alloys are scarce (${fmtS(an)}/month): build an Industrial district or an Alloy Foundry, or let the planet Automate`, a: () => openPlanet(e.capital) });
  }
  for (const p of SW.colonies(G, e)) {
    if ((p.col.stab ?? 60) < 30) out.push({ t: `${p.name}: low stability (${p.col.stab})`, a: () => openPlanet(p.id) });
    if (!p.col.auto && !p.col.queue.length && G.day > 60) { const rep = SW.planetReport(G, p); if (rep.unemployed >= 2) out.push({ t: `${p.name}: ${plural(rep.unemployed, 'pop')} without jobs: add a district or building, or Automate it`, a: () => openPlanet(p.id) }); }
  }
  if (TRADITION_KEYS.some(k => !SW.canTradition(G, e, k))) out.push({ t: 'A tradition can be adopted', a: () => openScreen('empire', 'traditions') });
  if ((e.perks || []).length < SW.perkSlots(e)) out.push({ t: 'An Ascension perk can be chosen', a: () => openScreen('empire', 'traditions') });
  for (const w of SW.warsOf(G, UI.pid)) out.push({ t: `At war: ${w.name}`, a: () => openScreen('diplomacy') });
  if (G.council && G.council.cur && G.council.cur.votes[UI.pid] == null) out.push({ t: `Concord vote: ${SW.resolutionTitle(G, G.council.cur)}. Cast your vote`, a: () => openScreen('diplomacy', 'council') });
  const intr = G.fleets.find(f => (f.kind === 'war' || f.kind === 'monster') && f.prog === 0 && SW.hostile(G, UI.pid, f.owner) && G.systems[f.sys].owner === UI.pid && !f.stationary);
  if (intr) out.push({ t: `Hostile ${intr.name} in ${G.systems[intr.sys].name}`, a: () => { if (renderer.mode === 'system') exitSystem(); renderer.centerOn(intr.sys, true); selectSystem(intr.sys); } });
  { const pile = ['energy', 'food', 'minerals', 'goods'].find(r => e.res[r] > (r === 'energy' ? 3000 : 5000)); if (pile) out.push({ t: `${RES_INFO[pile].name} is piling up (${fmt(e.res[pile])}): trade it at the market`, a: () => openScreen('empire', 'market') }); }
  if (e.res.influence > 600 && !G.systems.some(s => s.owner < 0 && !SW.canOutpost(G, e, s.id))) out.push({ t: 'Influence is piling up: enact edicts or sign treaties', a: () => openScreen('empire', 'edicts') });
  if (SW.activeEdicts(G, e).length < SW.edictSlots(G, e) && e.res.influence > 150) out.push({ t: 'An edict slot is free', a: () => openScreen('empire', 'edicts') });
  const myPow = SW.empirePower(G, e);
  for (const x of SW.alive(G)) if (x.id !== UI.pid && SW.hasContact(G, UI.pid, x.id) && !SW.atWar(G, UI.pid, x.id) && SW.bordering(G, x.id, UI.pid) && SW.opinion(G, x.id, UI.pid).total < -15 && SW.empirePower(G, x) > myPow * 1.3) out.push({ t: `${x.name} is hostile and its fleets outmatch yours`, a: () => openScreen('diplomacy', null, x.id) });
  { // a weak navy invites invasion once the early peace ends: name the strongest neighbour and point at a shipyard
    const nb = SW.alive(G).filter(x => x.id !== UI.pid && SW.bordering(G, x.id, UI.pid)).sort((a, b) => SW.empirePower(G, b) - SW.empirePower(G, a))[0];
    const yard = SW.shipyards(G, e)[0];
    if (G.day > DAYS_YEAR * 18 && nb && SW.empirePower(G, nb) > myPow * 2 && yard != null) out.push({ t: `Your navy is far weaker than ${SW.hasContact(G, UI.pid, nb.id) ? nb.name + "'s" : 'a neighbour'}: build warships before the early peace ends`, a: () => openStarbase(yard) });
  }
  for (const x of SW.alive(G)) if (x.beaconDays > 0 && x.id !== UI.pid) out.push({ t: `${x.name} is attuning the Wake Beacons!`, a: () => openScreen('empire', 'victory') });
  for (const x of SW.alive(G)) if (x.domDays > 0 && x.id !== UI.pid) out.push({ t: `${x.name} is close to a conquest victory!`, a: () => openScreen('empire', 'victory') });
  return out;
}
function showAlerts() {
  const list = alerts();
  const kindOf = t => /Concord/.test(t) ? ['scroll', 'gold'] : /idle/.test(t) ? ['idle', ''] : /deficit|runs out|scarce/.test(t) ? ['bolt', 'bad'] : /war|hostile|Hostile|attuning|conquest victory/.test(t) ? ['swords', 'bad'] : /research/.test(t) ? ['research', ''] : /tradition|Ascension/.test(t) ? ['star', 'gold'] : /unemployed|stability/.test(t) ? ['pops', 'warn'] : /piling|edict/.test(t) ? ['scale', 'gold'] : ['alert', ''];
  modal(h('div', null, h('h3', null, 'Situation'), list.length ? list.map(a => { const [ic, tone] = kindOf(a.t); return h('div', { class: 'item alert-' + (tone || 'n'), onclick: () => { closeModal(); a.a(); } }, h('span', { class: 'aico' }, icon(ic)), h('div', { class: 'nm grow' }, a.t), icon('chev', 'chev')); }) : h('p', null, 'All is calm.'),
    h('div', { class: 'opts' }, h('button', { onclick: closeModal }, 'Close'))));
}

// ---------- modal dialogs ----------
function modal(content, opts) {
  UI.modal = true;
  const veil = h('div', { class: 'veil', onclick: ev => { if (ev.target === veil && !(opts && opts.sticky)) closeModal(); } }, h('div', { class: 'dlg' + (opts && opts.cls ? ' ' + opts.cls : '') }, content));
  $('modal').replaceChildren(veil);
}
function closeModal() { $('modal').replaceChildren(); UI.modal = false; renderer && renderer.request(); setTimeout(() => { if (UI.G && !UI.modal) { const evs = SW.playerEvents(UI.G, UI.pid); if (evs.length) showEvent(evs[0]); } }, 50); }
function confirmDlg(title, text, okLabel, fn, danger) {
  modal(h('div', null, h('h3', null, title), h('p', null, text), h('div', { class: 'opts' }, h('button', { class: danger ? 'danger' : 'pri', onclick: () => { closeModal(); fn(); } }, okLabel), h('button', { onclick: closeModal }, 'Cancel'))));
}
function showEvent(p) {
  const G = UI.G, e = P_(), E = EVENTS[p.key];
  const resume = UI.speed;
  if (UI.speed) setSpeed(0);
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
      if (resume && !SW.playerEvents(G, UI.pid).length) setSpeed(resume);
    } }, o.t))),
    p.ctx.sys >= 0 && p.ctx.sys != null ? h('div', { class: 'mut row', style: 'font-size:12px;margin-top:10px;justify-content:center;gap:5px' }, icon('system'), G.systems[p.ctx.sys].name) : null), { sticky: true, cls: 'ev-' + kind });
}

// ---------- tips ----------
const TIPS = {
  welcome: 'Welcome to <b>Starwake</b>. Time is paused: press <b>1×</b> to let days flow. Drag to pan, pinch to zoom, tap a star to inspect it. Your surveyors are already exploring on their own.',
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
  const el = h('div', { id: 'tip' }, h('div', { html: TIPS[key] }), h('div', { class: 'row', style: 'margin-top:8px;justify-content:flex-end' },
    h('button', { class: 'small ghost', onclick: () => { Settings.set('tips', false); el.remove(); } }, 'No more tips'), h('button', { class: 'small pri', onclick: () => el.remove() }, 'Got it')));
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
function selectSystem(sid) { UI.selSys = sid; UI.selPlanet = null; renderSel(); renderer.request(); if (renderer.prewarm && UI.G) renderer.prewarm(UI.G, sid); }
function selectFleet(fid, center) {
  const f = SW.fleetById(UI.G, fid); if (!f) return;
  UI.selFleet = fid; UI.selSys = null; UI.selPlanet = null; UI.moveMode = false; $('hint').hidden = true;
  if (center) { closeScreen(); if (renderer.mode === 'system' && renderer.sys !== f.sys) exitSystem(); if (renderer.mode === 'galaxy') renderer.centerOn(f.sys, true); }
  Sound.play('select'); renderSel(); renderer.request();
}
function clearSel() { UI.selSys = null; UI.selFleet = null; UI.selPlanet = null; UI.moveMode = false; $('hint').hidden = true; renderSel(); renderer.request(); }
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
    UI.selSys = hit.id; UI.selPlanet = null; renderSel(); renderer.request(); return;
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
  if (f.order && f.order.cost) SW.cancelOrder(G, f); else f.order = null;
  f.auto = 0;
  const err = SW.moveTo(G, f, sid);
  UI.moveMode = false; $('hint').hidden = true;
  if (err) toast(err, 'bad'); else { Sound.play('order'); UI.selSys = sid; }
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
  if (!content) { el.hidden = true; el.replaceChildren(); UI.selHTML = ''; return; }
  const html = content.outerHTML;
  if (html === UI.selHTML && !el.hidden) return; // unchanged: keep the live buttons
  if (UI.selDown && !el.hidden && UI.selHTML) return; // a finger is on the panel
  UI.selHTML = html;
  const st = el.scrollTop;
  el.replaceChildren(content); el.hidden = false; el.scrollTop = st;
}
function closeBtn(fn) { return h('button', { class: 'icon ghost', 'aria-label': 'Close', onclick: fn || clearSel }, icon('close')); }
function sysDesc(G, s) {
  const P = P_(); const bits = [STAR_TYPES[s.star].name];
  if (s.owner >= 0) bits.push(G.empires[s.owner].name); else bits.push('Unclaimed');
  if (!P.surv[s.id]) bits.push('Unsurveyed');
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
  return h('div', null,
    h('div', { class: 'hd' }, h('span', { class: 'dot', style: `color:${STAR_TYPES[s.star].color};background:${STAR_TYPES[s.star].color}` }), h('div', { class: 'grow' }, h('div', { class: 'tt' }, s.name), h('div', { class: 'st' }, sysDesc(G, s))), closeBtn()),
    spec && (surveyed || s.special === 'beacon' || s.special === 'rift') ? h('div', { class: 'chip gold', style: 'margin-top:6px;white-space:normal' }, spec) : null,
    s.anom && s.anom.by === UI.pid && !s.anom.done ? h('div', { class: 'chip', style: 'margin-top:6px;border-color:#7a52c4;white-space:normal' }, icon('eye'), 'Anomaly: ' + EVENTS[s.anom.key].title + '. Send a surveyor to study it.') : null,
    h('div', { class: 'acts' }, acts),
    quick.length ? h('div', { class: 'acts' }, quick) : null,
    h('div', { class: 'sub' }, 'Planets'), rows,
    fleets.length ? [h('div', { class: 'sub' }, 'Fleets here'), fleets.map(f => fleetRow(f))] : null);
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
  const st = f.kind === 'war' || f.kind === 'monster' ? `${plural(f.ships.length, 'ship')} · power ${fmt(SW.fleetPower(G, f))}` : f.kind === 'army' ? plural(f.ships.length, 'army', 'armies') : (f.order ? orderLabel(f) : f.path.length ? 'Moving' : 'Idle');
  return h('div', { class: 'item', onclick: () => selectFleet(f.id) }, fleetGlyph(G, f), h('div', { class: 'grow' }, h('div', { class: 'nm' }, f.name), h('div', { class: 'ds' }, (f.owner === UI.pid ? '' : e.name + ' · ') + st)));
}
function orderLabel(f) {
  const G = UI.G, o = f.order; if (!o) return f.path.length ? 'Moving to ' + G.systems[f.path[f.path.length - 1]].name : 'Idle';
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
  info.push(h('span', { class: 'chip' + (hp < hpMax * 0.5 ? ' bad' : '') }, 'Hull ' + Math.round(hp / Math.max(1, hpMax) * 100) + '%'));
  if (G._fight && G._fight[f.sys] && f.prog === 0) info.push(h('span', { class: 'chip bad' }, icon('swords'), 'In combat'));
  out.push(h('div', { class: 'row wrap', style: 'margin-top:6px' }, info));
  out.push(h('div', { class: 'st', style: 'margin-top:6px;color:var(--mut);font-size:13px' }, dest ? `Moving to ${dest.name} · ~${eta} days` : `At ${loc.name}`, f.order ? ' · ' + orderLabel(f) : ''));
  if (pr) out.push(h('div', { class: 'bar', style: 'margin-top:6px' }, h('i', { style: `width:${Math.min(100, pr.work / pr.need * 100)}%` })));
  if (!mine) {
    out.push(h('div', { class: 'acts' }, h('button', { onclick: () => { UI.selFleet = null; UI.selSys = f.sys; renderSel(); } }, 'System info')));
    return h('div', null, out);
  }
  const acts = [];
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
    if (f.ships.length > 1) acts.push(h('button', { onclick: () => { const g = SW.splitFleet(G, f); if (typeof g === 'string') toast(g, 'bad'); renderSel(); renderer.request(); } }, 'Split'));
    const rc = SW.refitCost(G, e, f);
    if (rc.n) acts.push(h('button', { onclick: () => { const err = SW.refitFleet(G, f); toast(err || 'Fleet upgraded to the newest designs.', err ? 'bad' : 'good'); renderSel(); } }, `Upgrade ${rc.n} (${rc.alloys} alloys)`));
    acts.push(h('button', { onclick: () => { f.stance = f.stance === 'passive' ? 'aggressive' : 'passive'; toast(f.stance === 'passive' ? `${f.name} will retreat after light losses.` : `${f.name} will hold until losses are heavy.`, 'good'); renderSel(); } }, f.stance === 'passive' ? 'Retreats early' : 'Holds the line'));
  }
  if (f.kind === 'army' && f.ships.length) { const others = G.fleets.filter(g => g !== f && g.owner === UI.pid && g.kind === 'army' && g.sys === f.sys && !g.prog && !f.prog); if (others.length) acts.push(h('button', { onclick: () => { for (const g of others) SW.mergeFleets(G, f, g); renderSel(); } }, 'Merge armies')); }
  acts.push(h('button', { onclick: () => { const s = G_capSys(); const err = SW.moveTo(G, f, s); if (err) toast(err, 'bad'); else Sound.play('order'); renderSel(); } }, icon('home'), 'Home'));
  out.push(h('div', { class: 'acts' }, acts));
  const target = UI.selSys != null ? UI.selSys : (f.path.length ? null : f.sys);
  if (target != null) out.push(ordersFor(f, G.systems[target]));
  // scrapping is rare and cannot be undone, so it sits apart at the bottom as a quiet button
  out.push(h('div', { class: 'acts', style: 'justify-content:flex-end' }, h('button', { class: 'small ghost dangertext', onclick: () => confirmDlg('Disband ' + f.name + '?', 'The ships will be scrapped. This cannot be undone.', 'Disband', () => { SW.disbandFleet(G, f); clearSel(); }, true) }, 'Disband fleet')));
  return h('div', null, out);
}
function ordersFor(f, s) {
  const G = UI.G, P = P_(), out = [], btn = (label, fn, sub, err) => h('button', { class: err ? '' : 'pri', disabled: !!err, onclick: fn, style: 'flex-direction:column;align-items:flex-start;line-height:1.2;padding:6px 12px' }, label, sub || err ? h('span', { style: 'font-size:11.5px;opacity:.8;font-weight:400' }, err || sub) : null);
  const here = f.sys === s.id && f.prog === 0;
  if (!here) { const eta = SW.etaDays(G, f, s.id); out.push(btn('Move to ' + s.name, () => moveSelected(s.id), eta === Infinity ? 'No route' : `~${eta} days`)); }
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
  if (!out.length) return null;
  return h('div', null, h('div', { class: 'sub' }, 'Orders · ' + s.name), h('div', { class: 'acts', style: 'flex-direction:column' }, out),
    f.sys !== s.id ? h('button', { class: 'small ghost', onclick: () => { UI.selSys = null; renderSel(); } }, 'Clear target') : null);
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
