// ui-phone --flows=prepare (EMBERCROWN-WORLD.md 12.6 W4.6 Test and Oracle; owner J, written by I with js/ui/partyui.js).
//   node tools/ui-phone.mjs --flows=prepare [--browser=chromium|webkit] [--vp=name,...]
// The real app with ?debug=1&peoples=1 (the PEOPLES2 gate open for the page: the eight presets, the ten peoples),
// fresh storage per viewport, touch emulation. A Small world is created, the best open region with civs in reach is
// selected, Settle here opens the band sheet. Flows:
//   P1 the band sheet: four segments (Liege, Start, Party, Supplies), one screen each, Found now and Found the hold
//      always in view; the Start segment lists all eight presets, and in this world (made before W4: no civ of the
//      new peoples) Murrow Warren, Tarnfolk Shore and Wendrel Drovers are off with "No Murrow live in this world:
//      create a new world to found as Murrow" (and the same for the others)
//   P2 Liege: one row per civ in reach; picking one moves the liege and the cards' people pickers follow it
//   P3 Party: the cards are setup.js prepParty's (the same names and peoples); Reroll changes that card only; the
//      people picker lists only the allowed peoples; a name edit is kept
//   P4 Supplies: + until it turns off never passes the budget (spent <= budget at every step); - and Reset; Reset
//      restores the preset's list
//   P5 Found the hold: the hold's s.realm.prep is the sheet's record, its colonists are the cards, its liege is the
//      chosen civ and its coins are the crowns left
// Plus the 14.4 probe (no horizontal overflow, targets >= 44 pt, text >= 14 px, no console errors) on each screen.
// Screenshots: tools/out/ui-phone/prepare-<vp>-<screen>.png. Exit 0 pass, 1 fail, 2 browser unavailable.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'ui-phone');
const PROBE = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
  const hiddenUp = (el) => { for (let e = el; e; e = e.parentElement) if (e.hidden) return true; return false; };
  const small = [], tiny = [];
  for (const el of document.querySelectorAll('button, a[href], input, select, [role=button], [role=tab], [role=radio], [data-act]')) {
    if (!vis(el) || hiddenUp(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 43.5 || r.height < 43.5) small.push(`${el.dataset.act || el.tagName} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let nd = w.nextNode(); nd; nd = w.nextNode()) {
    if (!nd.textContent.trim() || !nd.parentElement || !vis(nd.parentElement) || hiddenUp(nd.parentElement)) continue;
    const fs = parseFloat(getComputedStyle(nd.parentElement).fontSize);
    if (fs < 13.99) tiny.push(`"${nd.textContent.trim().slice(0, 20)}" ${fs}px`);
  }
  const keys = [...document.querySelectorAll('.ec-embark *')].filter((e) => !e.children.length && /^(band|embark)\.[a-z]/.test((e.textContent || '').trim())).map((e) => e.textContent.trim());
  const foot = document.querySelector('.ec-band-foot'), fr = foot && foot.getBoundingClientRect();
  return { overflowX: document.documentElement.scrollWidth > innerWidth + 0.5, small: [...new Set(small)], tiny: [...new Set(tiny)], keys: [...new Set(keys)], footIn: !!(fr && fr.top >= 0 && fr.bottom <= innerHeight + 0.5) };
};
async function tapXY(page, x, y) {
  await page.evaluate(([x, y]) => {
    const el = document.elementFromPoint(x, y); if (!el) return;
    const o = { pointerId: 41, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1 };
    el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 }));
  }, [x, y]);
  await page.waitForTimeout(120);
}
async function tapSel(page, sel) {
  const p = await page.evaluate((sel) => {
    const e = [...document.querySelectorAll(sel)].find((x) => x.getBoundingClientRect().height > 0);
    if (!e) return null;
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, off: !!e.disabled };
  }, sel);
  if (!p) return false;
  await tapXY(page, p.x, p.y);
  return !p.off;
}

async function runVp(browser, srv, which, vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, hasTouch: true, isMobile: which === 'chromium' ? true : undefined });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message.slice(0, 200)));
  const problems = [], flows = [], screens = [];
  const flow = (id, name, ok, detail) => flows.push({ id, name, ok: !!ok, detail });
  const screen = async (name) => {
    await page.waitForTimeout(150);
    const p = await page.evaluate(PROBE);
    const list = [...(p.overflowX ? ['horizontal overflow'] : []), ...p.small.map((x) => 'target < 44 pt: ' + x), ...p.tiny.map((x) => 'text < 14 px: ' + x), ...p.keys.map((x) => 'missing string: ' + x),
      ...(name.startsWith('band') && !p.footIn ? ['the footer (Found now, Found the hold) is not in view'] : [])];
    for (const x of list) problems.push(`[${name}] ${x}`);
    screens.push({ name, ok: !list.length, n: list.length });
    await page.screenshot({ path: join(OUT, `prepare-${vp.name}-${name}.png`) });
  };
  const onScreen = (kind, ms = 30000) => page.waitForFunction((k) => { const e = document.querySelector('.ec-embark'); return e && e.dataset.screen === k; }, kind, { timeout: ms }).then(() => true, () => false);
  const inGame = (ms = 30000) => page.waitForFunction(() => window.__ecUI && window.__ecUI.shell && window.__ecUI.shell.renderer && window.__ecUI.shell.renderer.frames > 1, null, { timeout: ms }).then(() => true, () => false);
  const dbg = (fn, arg) => page.evaluate(async ([src, arg]) => { const E = await import('/js/ui/embark.js'); const d = E.embarkDebug(); return (0, eval)(src)(d, arg); }, [String(fn), arg]);
  const band = () => dbg((d) => (d && d.band ? d.band.state() : null));
  await page.goto(srv.url + '?debug=1&peoples=1');
  await page.waitForTimeout(800);
  await tapSel(page, '[data-act=new]');
  await tapSel(page, '[data-act=create-world]');
  await tapSel(page, '[data-act=cw-size-small]');
  await tapSel(page, '[data-act=cw-generate]');
  const onMap = await onScreen('map', 60000);
  await page.waitForTimeout(300);
  // the open region with the most civs in reach, nearest the middle
  const at = onMap ? await dbg(async (d) => {
    const S = await import('/js/game/core/setup.js'), F = await import('/js/game/realm/finder.js'), R = d.realm, n = R.n, out = [];
    for (let i = 0; i < n * n; i++) { const x = i % n, y = (i - x) / n; if (F.settleBlockOf(R, x, y)) continue; const k = S.liegeChoices(R, x, y).length; if (k) out.push([-Math.min(k, 3), Math.abs(x - n / 2) + Math.abs(y - n / 2), x, y]); }
    out.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[3] - b[3] || a[2] - b[2]);
    if (!out.length) return null;
    const [, , rx, ry] = out[0]; d.map.select(rx, ry, { reveal: true }); d.panel.show(rx, ry); return { rx, ry, civs: -out[0][0] };
  }) : null;
  await page.waitForTimeout(200);
  const opened = at ? await tapSel(page, '[data-act=settle]') : false;
  await page.waitForTimeout(250);

  // P1: the four segments, the starts and the pre-W4 reason
  let st0 = null;
  {
    st0 = await band();
    const tabs = await page.evaluate(() => [...document.querySelectorAll('.ec-band-tabs [role=tab]')].map((b) => b.textContent));
    const rows = await page.evaluate(() => [...document.querySelectorAll('.ec-start-row')].map((b) => ({ id: b.dataset.id, off: b.disabled, text: b.innerText.replace(/\s+/g, ' ').trim() })));
    if (st0) await screen('band-start');
    const want = [['murrow_warren', 'Murrow'], ['tarn_shore', 'Tarnfolk'], ['wendrel_drovers', 'Wendrel']];
    // a people that lives nowhere in this world cannot be founded as, and the row says why; one that lives here never says so
    const here = await dbg((d) => ['murrow', 'tarnfolk', 'wendrel'].map((q) => d.realm.tables.civs.some((c) => c.people === q)));
    const reasons = want.map(([id, p], k) => { const r = rows.find((x) => x.id === id), says = !!r && r.text.includes(`No ${p} live in this world: create a new world to found as ${p}`); return !!r && (here[k] ? !says : r.off && says); });
    flow('P1', 'the band sheet: Liege, Start, Party, Supplies; 8 presets; a start whose people lives nowhere in the world is off and says why',
      opened && st0 && st0.seg === 'start' && tabs.join(',') === 'Liege,Start,Party,Supplies' && rows.length === 8 && reasons.every(Boolean) && rows.some((r) => r.id === 'hearthwatch' && !r.off),
      `region ${at ? `(${at.rx}, ${at.ry}), ${at.civs} civ(s) in reach` : 'none'}; tabs ${tabs.join(',')}; ${rows.length} starts, ${rows.filter((r) => r.off).length} off; peoples here ${here.map(Number).join('')}; rows right ${reasons.map(Number).join('')}: "${(rows.find((r) => r.id === 'murrow_warren') || {}).text || ''}"`);
  }
  // P2: Liege
  {
    let ok = false, detail = 'no sheet';
    if (st0) {
      await tapSel(page, '[data-act=seg-liege]');
      await screen('band-liege');
      const rows = await page.evaluate(() => [...document.querySelectorAll('.ec-liege-row')].map((b) => ({ civ: +b.dataset.civ, on: b.getAttribute('aria-checked') === 'true' })));
      const want = await dbg(async (d, a) => (await import('/js/game/core/setup.js')).liegeChoices(d.realm, a.rx, a.ry).map((r) => r.id), at);
      const other = rows.find((r) => !r.on);
      let moved = true, follows = true;
      if (other) {
        await tapSel(page, `[data-act=liege-${other.civ}]`);
        const s1 = await band();
        const P = await dbg(async (d, a) => { const X = await import('/js/game/core/setup.js'); const B = X.bandPeoples(d.realm, a.rx, a.ry, a.prep.liege); return X.prepParty(d.realm, a.rx, a.ry, a.prep).slots.map((sl) => X.cardPeoples(sl, B)); }, { ...at, prep: s1.prep });
        moved = s1.prep.liege === other.civ;
        follows = JSON.stringify(s1.peoples) === JSON.stringify(P);
      }
      ok = rows.length === want.length && JSON.stringify(rows.map((r) => r.civ)) === JSON.stringify(want) && rows.filter((r) => r.on).length === 1 && moved && follows;
      detail = `${rows.length} rows (reachOf ${want.length}); one chosen ${rows.filter((r) => r.on).length === 1}; picked civ ${other ? other.civ : '-'} moved ${moved}; pickers follow ${follows}`;
    }
    flow('P2', 'Liege: the civs in reach; a pick moves the liege and the peoples', ok, detail);
  }
  // P3: Party
  {
    let ok = false, detail = 'no sheet';
    if (st0) {
      await tapSel(page, '[data-act=seg-party]');
      await screen('band-party');
      const a = await band();
      const view = await dbg(async (d, a) => (await import('/js/game/core/setup.js')).prepParty(d.realm, a.rx, a.ry, a.prep).band.map((c) => [c.name, c.anc]), { ...at, prep: a.prep });
      const cards = await page.evaluate(() => [...document.querySelectorAll('.ec-band-card')].map((c) => ({ name: c.querySelector('input').value, opts: [...c.querySelectorAll('select option')].map((o) => o.value) })));
      const same = JSON.stringify(view.map((x) => x[0])) === JSON.stringify(cards.map((c) => c.name)) && JSON.stringify(a.band.map((c) => c.name)) === JSON.stringify(cards.map((c) => c.name));
      await tapSel(page, '[data-act=band-reroll-1]');
      const b = await band();
      const onlyOne = b.band[1].name !== a.band[1].name && b.band[0].name === a.band[0].name && (b.band.length < 3 || b.band[2].name === a.band[2].name) && b.prep.rr[1] === 1;
      const allowed = cards.every((c, n) => JSON.stringify(c.opts) === JSON.stringify(a.peoples[n]));
      // a name edit
      await page.evaluate(() => { const i = document.querySelector('[data-act=band-name-0]'); i.value = 'Maren Ashgrove'; i.dispatchEvent(new Event('change')); });
      const c = await band();
      const named = c.band[0].name === 'Maren Ashgrove' && c.prep.nm[0] === 'Maren Ashgrove';
      await screen('band-party-2');
      ok = cards.length === a.band.length && cards.length >= 3 && same && onlyOne && allowed && named;
      detail = `${cards.length} cards; cards = prepParty ${same}; reroll changes card 2 only ${onlyOne}; pickers = allowed ${allowed} (${cards.map((x) => x.opts.length).join(',')} options); name kept ${named}`;
    }
    flow('P3', 'Party: the cards are prepParty\'s; Reroll moves one card; pickers limited; names kept', ok, detail);
  }
  // P4: Supplies
  {
    let ok = false, detail = 'no sheet';
    if (st0) {
      await tapSel(page, '[data-act=seg-supplies]');
      await screen('band-supplies');
      const S = () => dbg(async (d, a) => { const X = await import('/js/game/core/setup.js'); const s = d.band.state(); return { spent: X.suppliesCost(s.prep.sup), budget: X.supplyRows(s.prep.start).budget * 10, sup: s.prep.sup, def: X.defaultSupplies(s.prep.start) }; }, at);
      const s0 = await S();
      let worst = s0.spent, n = 0, stopped = false;
      for (; n < 60; n++) { const live = await tapSel(page, '[data-act="sup-more-wood"]'); const s = await S(); worst = Math.max(worst, s.spent); if (!live) { stopped = true; break; } }
      const full = await S();
      await screen('band-supplies-full');
      await tapSel(page, '[data-act=sup-less-wood]');
      const less = await S();
      await tapSel(page, '[data-act=band-reset]');
      const reset = await S();
      const text = await page.evaluate(() => (document.querySelector('.ec-band-budget') || {}).textContent || '');
      ok = s0.spent <= s0.budget && worst <= s0.budget && stopped && n >= 1 && full.spent > s0.spent && less.spent < full.spent && JSON.stringify(reset.sup) === JSON.stringify(reset.def) && JSON.stringify(s0.sup) === JSON.stringify(s0.def) && /crowns spent/.test(text);
      detail = `start ${s0.spent / 10} of ${s0.budget / 10} cr; + wood ${n} taps then off ${stopped}, the most spent ${worst / 10}; - wood ${full.spent / 10} -> ${less.spent / 10}; Reset = preset ${JSON.stringify(reset.sup) === JSON.stringify(reset.def)}; "${text}"`;
    }
    flow('P4', 'Supplies: the budget never goes negative; - and +; Reset restores the preset', ok, detail);
  }
  // P5: Found the hold
  {
    let ok = false, detail = 'no sheet';
    if (st0) {
      await tapSel(page, '[data-act=sup-more-wood]');
      const before = await band();
      const left = await dbg(async () => { const X = await import('/js/game/core/setup.js'); const s = (await import('/js/ui/embark.js')).embarkDebug().band.state(); return Math.floor((X.supplyRows(s.prep.start).budget * 10 - X.suppliesCost(s.prep.sup)) / 10); });
      // the coins mapgen3 lays in this region (ruin loot) on a Found now hold, so the budget's coins can be told apart
      const loot = await dbg(async (d, a) => { const X = await import('/js/game/core/setup.js'); const h = X.foundColony({ seed: 'x', realm: d.realm, rx: a.rx, ry: a.ry, start: 'lone_ember', d: 20 }); let c = 0; for (const it of h.items || []) if (it && it.k === 'coins') c += it.n; return c; }, at);
      await tapSel(page, '[data-act=found-band]');
      const entered = await inGame();
      if (entered) {
        const s = await page.evaluate(() => { const s = window.__ec.state; let coins = 0; for (const it of s.items || []) if (it && it.k === 'coins') coins += it.n; return { prep: s.realm && s.realm.prep, civ: s.realm && s.realm.civ, col: s.col.map((c) => [c.name, c.anc]), coins }; });
        await screen('hold');
        const sameCards = JSON.stringify(s.col.map((c) => c[0])) === JSON.stringify(before.band.map((c) => c.name)) && JSON.stringify(s.col.map((c) => c[1])) === JSON.stringify(before.band.map((c) => c.anc));
        ok = JSON.stringify(s.prep) === JSON.stringify(before.prep) && sameCards && s.civ === before.prep.liege && s.coins - loot === left;
        detail = `founded; s.realm.prep = the sheet's ${JSON.stringify(s.prep) === JSON.stringify(before.prep)} (${JSON.stringify(s.prep).length} B); colonists = cards ${sameCards}; liege ${s.civ}; coins ${s.coins} - ruin loot ${loot} = ${s.coins - loot} (crowns left ${left})`;
      } else detail = 'NOT founded';
    }
    flow('P5', 'Found the hold: s.realm.prep, the band, the liege and the coins are the sheet\'s', ok, detail);
  }
  await ctx.close();
  return { vp: vp.name, flows, screens, problems: [...errs, ...problems] };
}

export async function runPrepareFlows({ which = 'webkit', only = null, viewports }) {
  mkdirSync(OUT, { recursive: true });
  const browser = await launch(which);
  if (!browser) { console.log(`ui-phone --flows=prepare [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); return UNAVAILABLE; }
  const srv = await serve(0);
  const rep = [];
  let nbad = 0;
  for (const vp of viewports) {
    if (only && !only.split(',').includes(vp.name)) continue;
    let r;
    try { r = await runVp(browser, srv, which, vp); } catch (e) { r = { vp: vp.name, flows: [], screens: [], problems: ['harness: ' + String(e && e.stack || e).slice(0, 400)] }; }
    r.ok = !r.problems.length && r.flows.length === 5 && r.flows.every((f) => f.ok);
    if (!r.ok) nbad++;
    rep.push(r);
  }
  await browser.close(); await srv.close();
  writeFileSync(join(OUT, `ui-prepare-${which}.json`), JSON.stringify(rep, null, 1));
  for (const r of rep) {
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.vp}  screens: ${r.screens.map((x) => x.name + (x.ok ? '' : `(${x.n})`)).join(' ')}`);
    for (const f of r.flows) console.log(`      ${f.ok ? 'ok  ' : 'FAIL'} ${f.id} ${f.name}: ${f.detail}`);
    for (const p of r.problems.slice(0, 14)) console.log('      ' + p);
    if (r.problems.length > 14) console.log(`      ... ${r.problems.length - 14} more`);
  }
  console.log(`ui-phone --flows=prepare [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${nbad ? nbad + ' viewport(s) with problems' : 'all viewports clean'} (screenshots tools/out/ui-phone/prepare-*.png)`);
  return nbad ? 1 : 0;
}
