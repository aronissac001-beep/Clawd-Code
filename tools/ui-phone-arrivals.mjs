// ui-phone --flows=arrivals (EMBERCROWN-CITY.md 12.2 C1.7 Test and Oracle; owner J, written by I with js/ui/threatsheet.js,
// threatui.js, worldui.js, embark.js, regioncard.js and settingsui.js).
//   node tools/ui-phone.mjs --flows=arrivals[,worlds] [--browser=chromium|webkit] [--vp=name,...] [--root=dir]
// The real app with ?debug=1&arrivals=1, fresh storage per viewport, touch emulation, at the eight W1 viewports. A world
// with history is built in the page and a hold founded in it; the hold is put on the arrivals rules (s.st.v 2) with
// two civs' reports and ladder rows, one SEEN host on the road (stage 'sighted') and one host nobody has seen yet
// (stage 'queued'; owner decision: no omens, so it must not show anywhere). Flows:
//   A1 On the roads: World (1 tap), On the roads (2 taps): one row per seen host with its home, days and why; the unseen
//      host shows nowhere (no row, no chip, no map token)
//   A2 Show on map: the row's button opens Map with the host's region selected and the host token on the map
//   A3 Hold > Threats in 2 taps (Hold, Threats): a row per civ with its ladder word, what it heard and the next threshold
//   A4 Settings > Threats: each switch toggles in 1 tap (the command is sent; a stand-in send is used while A's
//      arrivalSet command is not in commands.js, and the detail says so); Show thresholds hides the numbers
//   A5 Create world (one viewport): the Settled and Activity segments pick in 1 tap; the generated world keeps them
//   A6 the region card (one viewport): "Who can reach this site" lists the hostile sites in reach with their days
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on each screen.
// --root=dir serves another checkout (a copy with a requested change applied). Screenshots:
// tools/out/ui-phone/arrivals-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'ui-phone');
const NFLOWS = 6;

const PROBE = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
  const hiddenUp = (el) => { for (let e = el; e; e = e.parentElement) if (e.hidden) return true; return false; };
  const small = [], tiny = [];
  const root = document.querySelector('.ec-sheet:not([hidden])') || document.querySelector('.ec-embark') || document.body;
  for (const el of root.querySelectorAll('button, a[href], input, select, [role=button], [role=tab], [role=radio], [role=switch], [data-act]')) {
    if (!vis(el) || hiddenUp(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 43.5 || r.height < 43.5) small.push(`${el.dataset.act || el.tagName} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let nd = w.nextNode(); nd; nd = w.nextNode()) {
    if (!nd.textContent.trim() || !nd.parentElement || !vis(nd.parentElement) || hiddenUp(nd.parentElement)) continue;
    const fs = parseFloat(getComputedStyle(nd.parentElement).fontSize);
    if (fs < 13.99) tiny.push(`"${nd.textContent.trim().slice(0, 20)}" ${fs}px`);
  }
  return { overflowX: document.documentElement.scrollWidth > innerWidth + 0.5, small: [...new Set(small)], tiny: [...new Set(tiny)] };
};

async function tapSel(page, sel, nth = 0) {
  const p = await page.evaluate(([sel, nth]) => {
    const e = [...document.querySelectorAll(sel)].filter((x) => x.getBoundingClientRect().height > 0)[nth];
    if (!e) return null;
    e.scrollIntoView({ block: 'center', inline: 'nearest' });
    const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, rx: e.dataset.rx, ry: e.dataset.ry };
  }, [sel, nth]);
  if (!p) return null;
  await page.evaluate(([x, y]) => {
    const el = document.elementFromPoint(x, y); if (!el) return;
    const o = { pointerId: 41, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1 };
    el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 }));
  }, [p.x, p.y]);
  await page.waitForTimeout(260);
  return p;
}

// in the page: the world, the hold, and the arrivals state (reports, ladder rows, a seen and an unseen host)
const SETUP = async () => {
  const G = await import('/js/game/realm/gen.js'), Rec = await import('/js/game/realm/record.js'), RS = await import('/js/game/save/realmstore.js');
  const Q = await import('/js/game/realm/query.js'), App = await import('/js/ui/app.js');
  const realm = G.buildRealm({ seed: 7 }, { history: true });
  await RS.writeRealm(await Rec.encodeRecord(realm));
  const n = realm.n, c = (n >> 1) * n + (n >> 1);
  const order = [...Array(n * n).keys()].sort((a, b) => Math.abs(a - c) - Math.abs(b - c));
  let at = -1;
  for (const i of order) if (Q.isEmbarkable(realm, i) && !realm.fields.site[i]) { at = i; break; }
  const s = App.foundNew('arrivals-1', { realm, rx: at % n, ry: Math.floor(at / n) });
  await App.enter(s);
  return { rx: at % n, ry: Math.floor(at / n) };
};
const INJECT = async () => {
  const s = window.__ec.state;
  const K = await import('/js/game/threat/know.js'), L = await import('/js/game/threat/ladder.js'), A = await import('/js/game/threat/arrivals.js');
  const ST = await import('/js/game/threat/storyteller.js'), C = await import('/js/game/threat/causes.js'), N = await import('/js/game/threat/nemesis.js');
  const CV = await import('/js/game/colony/caravans.js'), T = await import('/js/game/core/time.js');
  const TS = await import('/js/ui/threatsheet.js');
  let R = null;
  for (let i = 0; i < 50 && !R; i++) { R = TS.realmOf(s); if (!R) await new Promise((r) => setTimeout(r, 100)); }
  if (!R) return { err: 'no realm record' };
  s.st.v = 2;   // a hold on the arrivals rules (new holds once ARRIVALS is on; C1.6 migrates old ones)
  const rx = s.realm.rx, ry = s.realm.ry, n = R.n, tf = CV.travelField(R, rx, ry, 60);
  const sites = C.realmSites(s, R), liege = C.liegeOf(s, R, sites);
  const picks = [];
  for (const x of sites) {
    if (x.civ === null || x.civ === liege || picks.some((p) => p.civ === x.civ)) continue;
    if (!Number.isFinite(tf[x.y * n + x.x]) || x.y * n + x.x === ry * n + rx) continue;
    picks.push(x);
    if (picks.length === 2) break;
  }
  if (picks.length < 2) return { err: 'fewer than 2 reachable civs' };
  const rep = K.measure(s); rep[0] = 38000; rep[2] = 22;
  K.seedReport(s, picks[0].civ, rep); L.seedCiv(s, String(picks[0].civ), 2, 1);
  K.seedReport(s, picks[1].civ, rep.map((v, i) => (i === 0 ? 9000 : v))); L.seedCiv(s, String(picks[1].civ), 1, 0);
  if (liege !== null) K.seedReport(s, liege, rep);
  const day = T.TICKS_PER_DAY, mk = (x, stage, days) => {
    const path = A.pathTo(R, tf, x.y * n + x.x, rx, ry), rules = ['raid', 'hostile', 'wealth'], cause = ['grievance', 'c' + x.civ];
    const e = ST.scheduleIncident(s, 'reaver_raid', stage === 'queued' ? s.tick + (days - 1) * day : s.tick, s.tick + days * day,
      { src: [String(x.civ), x.id, x.x, x.y], path, depart: s.tick - day, host: 'raid', rules, pts: 80, side: A.entrySide(R, path) || 'n', seen: s.tick, cause, why: C.arrivalLine(s, cause, rules, rep) });
    e.stage = stage;
    return e;
  };
  const seen = mk(picks[0], 'sighted', 3), unseen = mk(picks[1], 'queued', 9);
  return { seen: seen.id, unseen: unseen.id, civs: picks.map((p) => p.civ), liege };
};

async function runVp(browser, srv, which, vp, opts) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, hasTouch: true, isMobile: which === 'chromium' ? true : undefined });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message.slice(0, 200)));
  const problems = [], flows = [], screens = [];
  const flow = (id, name, ok, detail) => flows.push({ id, name, ok: !!ok, detail });
  const screen = async (name) => {
    await page.waitForTimeout(200);
    const p = await page.evaluate(PROBE);
    const list = [...(p.overflowX ? ['horizontal overflow'] : []), ...p.small.map((x) => 'target < 44 pt: ' + x), ...p.tiny.map((x) => 'text < 14 px: ' + x)];
    for (const x of list) problems.push(`[${name}] ${x}`);
    screens.push({ name, ok: !list.length, n: list.length });
    await page.screenshot({ path: join(OUT, `arrivals-${vp.name}-${name}.png`) });
  };
  const closeSheet = () => page.evaluate(() => { const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.ctx) sh.ctx.closeSheet(); });
  const q = vp.safe ? `&safe=${vp.safe}` : '';
  await page.goto(srv.url + '?debug=1&arrivals=1' + q);
  await page.waitForTimeout(700);
  const made = await page.evaluate(SETUP);
  await page.waitForTimeout(900);
  const inj = await page.evaluate(INJECT);
  if (inj.err) { await ctx.close(); return { vp: vp.name, flows, screens, problems: ['setup: ' + inj.err] }; }
  // hold the clock still (the speed control's pause), so the hosts stay where they were put
  await page.evaluate(() => { const sh = window.__ecUI && window.__ecUI.shell; if (sh && sh.setSpeed) sh.setSpeed(0); });
  const model = await page.evaluate(async () => { const M = await import('/js/ui/threatsheet.js'); return M.roadsModel(window.__ec.state); });

  // A1: World > On the roads in 2 taps
  let taps = 0;
  if (await tapSel(page, '[data-act=tab][data-tab=world]')) taps++;
  await page.waitForTimeout(400);
  if (await tapSel(page, '[data-act=sheet-tab][data-tab="On the roads"]')) taps++;
  await page.waitForTimeout(300);
  const rows = await page.evaluate(() => [...document.querySelectorAll('.ec-road')].map((e) => ({ id: e.dataset.host, days: e.dataset.days, title: (e.querySelector('.ec-road-t') || {}).textContent || '', home: (e.querySelector('.ec-road-home') || {}).textContent || '', why: (e.querySelector('.ec-road-why') || {}).textContent || '', dtext: (e.querySelector('.ec-road-d') || {}).textContent || '' })));
  const chip = await page.evaluate(() => { const c = document.querySelector('[data-act=threat]'); return c && c.getBoundingClientRect().height > 0 ? c.textContent : null; });
  await screen('roads');
  const r0 = rows[0] || {};
  const okA1 = taps === 2 && rows.length === 1 && r0.id === String(inj.seen) && /^From /.test(r0.home) && /\d+ days?|Under a day/.test(r0.dtext) && /^Why: ./.test(r0.why) && !rows.some((r) => r.id === String(inj.unseen))
    && model.length === 1 && String(model[0].id) === r0.id && r0.days === String(model[0].days);
  flow('A1', 'On the roads in 2 taps: the seen host with home, days and why; the unseen host nowhere', okA1,
    `${taps} taps, ${rows.length} rows: ${rows.map((r) => `${r.title} | ${r.home} | ${r.dtext} | ${r.why.slice(0, 60)}`).join(' / ')}; unseen ${inj.unseen} shown: ${rows.some((r) => r.id === String(inj.unseen))}; chip ${chip}`);

  // A2: Show on map
  const b2 = await tapSel(page, '[data-act=road-map]');
  await page.waitForTimeout(500);
  const m2 = await page.evaluate(async () => { const U = await import('/js/ui/worldui.js'); const m = U.worldMapHandle(); if (!m) return null; return { sel: m.state().selected, hosts: m.marks().pins.filter((p) => p.kind === 'host') }; });
  await screen('roads-map');
  const okA2 = !!(b2 && m2 && m2.sel && String(m2.sel.rx) === b2.rx && String(m2.sel.ry) === b2.ry && m2.hosts.length === 1 && String(m2.hosts[0].rx) === b2.rx);
  flow('A2', 'Show on map selects the host\'s region; one host token (the unseen one has none)', okA2, `button ${b2 && `${b2.rx}, ${b2.ry}`}; selected ${m2 && m2.sel && `${m2.sel.rx}, ${m2.sel.ry}`}; host tokens ${m2 && m2.hosts.length}`);

  // A3: Hold > Threats in 2 taps
  await closeSheet(); await page.waitForTimeout(200);
  taps = 0;
  if (await tapSel(page, '[data-act=tab][data-tab=hold]')) taps++;
  await page.waitForTimeout(300);
  const viaTab = await tapSel(page, '[data-act=sheet-tab][data-tab=Threats]');
  if (viaTab) taps++;
  else await page.evaluate(async () => { const M = await import('/js/ui/threatsheet.js'); M.openThreats(window.__ecUI.shell.ctx); });
  await page.waitForTimeout(300);
  const civs = await page.evaluate(() => [...document.querySelectorAll('[data-act=threat-civ]')].map((e) => ({ civ: e.dataset.civ, stage: e.dataset.stage, text: e.textContent })));
  const standing = await page.evaluate(() => !!document.querySelector('[data-standing] .ec-fact'));
  await screen('threats');
  const want = inj.civs.map(String);
  const okA3 = taps === 2 && want.every((k) => civs.some((c) => c.civ === k)) && civs.find((c) => c.civ === want[0]).stage === 'raiding' && /Heard: 22 people, 38,000 wealth/.test(civs.find((c) => c.civ === want[0]).text) && /Next: /.test(civs.find((c) => c.civ === want[0]).text) && standing;
  flow('A3', 'Hold > Threats in 2 taps: each civ\'s ladder word, what it heard, the next threshold; our standing', okA3,
    `${taps} taps${viaTab ? '' : ' (no Threats tab on the Hold sheet: holdui.js request pending; pane opened directly)'}; ${civs.length} civs: ${civs.map((c) => `${c.civ} ${c.stage}: ${c.text.slice(0, 90)}`).join(' / ')}`);

  // A4: Settings > Threats: each switch in 1 tap; Show thresholds hides the numbers
  await closeSheet(); await page.waitForTimeout(200);
  const stub = await page.evaluate(async () => {
    const C = await import('/js/game/core/commands.js'), x = window.__ecUI.shell.ctx;
    window.__thrLog = [];
    const real = C.COMMAND_NAMES.includes('arrivalSet');
    const orig = x.send;
    x.send = (cmd, ...a) => { if (cmd && cmd.t === 'arrivalSet') { window.__thrLog.push(cmd); if (!real) return { ok: true, stub: true }; } return orig(cmd, ...a); };
    return !real;
  });
  await tapSel(page, '[data-act=menu]'); await page.waitForTimeout(250);
  await tapSel(page, '[data-act=menu-settings]'); await page.waitForTimeout(400);
  const sws = await page.evaluate(() => [...document.querySelectorAll('[data-act^=thr-sw-]')].map((e) => e.dataset.act));
  const flips = [];
  for (const a of sws) {
    const before = await page.evaluate((a) => document.querySelector(`[data-act=${a}]`).getAttribute('aria-checked'), a);
    await tapSel(page, `[data-act=${a}]`);
    const after = await page.evaluate((a) => document.querySelector(`[data-act=${a}]`).getAttribute('aria-checked'), a);
    flips.push({ a, ok: before !== after });
  }
  const log = await page.evaluate(() => window.__thrLog);
  await page.evaluate(() => { const g = document.querySelector('[data-group=threats]'); if (g) g.scrollIntoView({ block: 'start' }); });
  await screen('settings-threats');
  await tapSel(page, '[data-act=thr-show]');
  await closeSheet(); await page.waitForTimeout(200);
  await page.evaluate(async () => { const M = await import('/js/ui/threatsheet.js'); M.openThreats(window.__ecUI.shell.ctx); });
  await page.waitForTimeout(300);
  const hidden = await page.evaluate(() => !/Next: /.test((document.querySelector('[data-pane=threats]') || {}).textContent || 'Next: '));
  await page.evaluate(() => { try { localStorage.removeItem('ec2.showThresholds'); } catch (_) { /* */ } });
  const okA4 = sws.length === 5 && flips.every((f) => f.ok) && log.length === 5 && log.every((c, i) => c.key === sws[i].slice(7) && c.on === false) && hidden;
  flow('A4', 'Settings > Threats: each switch toggles in 1 tap (one command each); Show thresholds hides the numbers', okA4,
    `${sws.length} switches, flipped ${flips.filter((f) => f.ok).length}, commands ${JSON.stringify(log)}${stub ? ' (stand-in send: arrivalSet is not in commands.js yet, A request)' : ''}; thresholds hidden ${hidden}`);

  // A5 and A6: one viewport (generation and the region card are viewport-independent beyond the probe)
  if (opts.full) {
    await closeSheet();
    const r5 = await page.evaluate(async () => {
      const E = await import('/js/ui/embark.js');
      const root = document.createElement('div'); root.className = 'ec-embark-host'; Object.assign(root.style, { position: 'fixed', inset: '0', zIndex: '50', background: 'var(--bg, #1a1418)', display: 'flex', flexDirection: 'column' });
      document.body.append(root);
      let shown = null;
      const params = [];
      const ctx = { api: {}, root, status: document.createElement('p'), busy() {}, show(v) { shown = v; }, refresh() {}, pick: { difficulty: 'steadfast', storyteller: 'steady' } };
      window.__cwCtx = ctx;
      E.openCreate(ctx);
      return { segs: [...document.querySelectorAll('[data-act^=cw-settle-], [data-act^=cw-activity-]')].map((e) => e.dataset.act), shown, params };
    });
    await page.waitForTimeout(300);
    await tapSel(page, '[data-act=cw-settle-crowded]');
    await tapSel(page, '[data-act=cw-activity-quiet]');
    const on5 = await page.evaluate(() => ['cw-settle-crowded', 'cw-activity-quiet', 'cw-settle-sparse'].map((a) => (document.querySelector(`[data-act=${a}]`) || {}).getAttribute && document.querySelector(`[data-act=${a}]`).getAttribute('aria-checked')));
    await page.evaluate(() => { const b = document.querySelector('[data-act=cw-settle-crowded]'); if (b) b.scrollIntoView({ block: 'center' }); });
    await screen('create-world');
    // generate with the size and history smallest (the record is what is checked)
    await tapSel(page, '[data-act=cw-size-small]'); await tapSel(page, '[data-act=cw-history-150]');
    await tapSel(page, '[data-act=cw-generate]');
    let gv = null;
    for (let i = 0; i < 300 && !gv; i++) {
      await page.waitForTimeout(500);
      gv = await page.evaluate(async () => {
        const RS = await import('/js/game/save/realmstore.js'), Rec = await import('/js/game/realm/record.js');
        const mine = window.__ec.state.realm.wid >>> 0, w = (await RS.listWorlds()).find((x) => (x.wid >>> 0) !== mine);   // not the setup's world
        if (!w) return null;
        const b = await RS.readRealmBytes(w.wid); if (!b) return null;
        const r = await Rec.decodeRecord(b); return { gv: r.gv, latest: (await import('/js/data/realm/params.js')).REALM_GEN.latest, settle: r.params.settle, activity: r.params.activity };
      }).catch(() => null);
    }
    flow('A5', 'Create world: Settled and Activity pick in 1 tap; the new world keeps them', !!(on5[0] === 'true' && on5[1] === 'true' && on5[2] === 'false' && gv && gv.gv === gv.latest && gv.settle === 'crowded' && gv.activity === 'quiet'),
      `segments ${r5.segs.length}: ${r5.segs.join(' ')}; checked ${on5.join(',')}; stored ${JSON.stringify(gv)}`);
    await page.evaluate(() => { const E = document.querySelector('.ec-embark-host'); if (E) E.remove(); });
    // A6: the region card
    const r6 = await page.evaluate(async () => {
      const RC = await import('/js/ui/regioncard.js'), N = await import('/js/game/threat/nemesis.js'), F = await import('/js/game/realm/finder.js');
      const TS = await import('/js/ui/threatsheet.js');
      const s = window.__ec.state, R = TS.realmOf(s);
      const host = document.createElement('div'); host.className = 'ec-sheet ec-rc-test'; Object.assign(host.style, { position: 'fixed', inset: '0', zIndex: '60', overflowY: 'auto', background: 'var(--bg, #1a1418)', padding: '8px 16px' });
      document.body.append(host);
      const rp = RC.createRegionPanel(host, R, {});
      rp.show(s.realm.rx, s.realm.ry);
      const sec = [...host.querySelectorAll('section.ec-rc-sec')].find((x) => x.dataset.reach !== undefined);
      if (sec) sec.scrollIntoView({ block: 'start' });
      const cf = F.cardFacts(R, s.realm.rx, s.realm.ry);
      const want = cf.neighbours.filter((x) => x.hostile && Number.isFinite(x.days) && x.days <= 20).length;
      return { found: !!sec, reach: sec ? sec.dataset.reach : null, want, text: sec ? sec.textContent.slice(0, 200) : '' };
    });
    await screen('region-card');
    flow('A6', 'the region card says who can reach this site (hostile sites in reach, with days)', r6.found && (r6.reach === String(r6.want) || r6.reach === 'remote'), `reach ${r6.reach} (want ${r6.want}): ${r6.text}`);
  }
  await ctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runArrivalsFlows({ which, only, viewports, root = null }) {
  const browser = await launch(which);
  if (!browser) { console.log(`ui-phone --flows=arrivals [${which}]: UNAVAILABLE`); return UNAVAILABLE; }
  const srv = await serve(0, root || ROOT);
  mkdirSync(OUT, { recursive: true });
  const vps = only ? viewports.filter((v) => only.split(',').includes(v.name)) : viewports;
  const full = vps.find((v) => v.name === 'p390x664-safari') || vps[0];
  const res = [];
  for (const vp of vps) {
    let r;
    try { r = await runVp(browser, srv, which, vp, { full: vp === full }); } catch (e) { r = { vp: vp.name, flows: [], screens: [], problems: ['harness: ' + String(e && e.stack || e).slice(0, 500)] }; }
    const nf = vp === full ? NFLOWS : NFLOWS - 2;
    r.ok = !r.problems.length && r.flows.length === nf && r.flows.every((f) => f.ok);
    res.push(r);
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${vp.name}: ${r.flows.filter((f) => f.ok).length}/${nf} flows, ${r.screens.filter((x) => x.ok).length}/${r.screens.length} screens clean`);
    for (const f of r.flows) console.log(`      ${f.ok ? 'ok  ' : 'FAIL'} ${f.id} ${f.name}: ${f.detail}`);
    for (const p of r.problems.slice(0, 12)) console.log(`      ${p}`);
  }
  await browser.close(); srv.close();
  writeFileSync(join(OUT, 'arrivals.json'), JSON.stringify(res, null, 1));
  const ok = res.every((r) => r.ok);
  console.log(`ui-phone --flows=arrivals [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${ok ? `green at ${res.length} viewports` : `${res.filter((r) => !r.ok).length} of ${res.length} viewports failing`}`);
  return ok ? 0 : 1;
}
