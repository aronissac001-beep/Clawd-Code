// W5.3 the atmosphere director and the colour grade (EMBERCROWN-WORLD.md 12.7 W5.3 Test and Oracle; 6.4, 6.5).
// Owner J; written by C, who owns what it measures. `node tools/render-check.mjs --scene=atmos-dawn,atmos-dusk`
// runs this file (either scene alone with --scene=atmos-dawn or --scene=atmos-dusk).
//   node tools/render-check-atmos-grade.mjs [--browser=chromium|webkit] [--scene=atmos-dawn,atmos-dusk] [--vp=390x664@3,844x335@3]
// Node (no browser):
//   1. look changes per game day <= 8 (the light texture rebuilds on a look change only): clear days of each
//      season, 5 seeds x 40 days of v1 weather (weather.js rollWeather, as the daily roll), and 5 seeds x 200 days
//      of v2 fronts (weather.js makeFront, the cloud stepped toward FR.target hourly as W5.1's hour step);
//   2. the director's outputs stay in range, ease (no jump on a front's arrival) and snap on the first frame.
// Browser, on the real game page with the colony bot's day-5 hold:
//   3. stepping one game day per season minute by minute through the live light layer: the texture's look always
//      equals gradeOf, every look change is a full rebuild in the same update, and nothing else rebuilds;
//   4. 0 allocations: a CDP sampling heap profile (32-byte interval, collected objects included) over 20000
//      director frames, grade reads and still light updates (the page loop stopped) attributes no bytes to
//      atmos.js or light.js;
//   5. the director costs < 0.02 ms per frame (mean of 20000);
//   6. atmos-dawn: screenshots at pre-dawn, dawn and morning; atmos-dusk: golden hour, dusk and night, plus an
//      overcast noon; each grade's open-sky pixels differ from the one before (the tint shows), with no errors.
// Exit 0 pass, 1 fail, 2 browser unavailable. Screenshots and JSON go to tools/out/render/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, browserArg, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'render');
mkdirSync(OUT, { recursive: true });
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const scenes = new Set(arg('scene', 'atmos-dawn,atmos-dusk').split(','));
const vps = arg('vp', '390x664@3,844x335@3').split(',').map((v) => { const [wh, d] = v.split('@'); const [w, h] = wh.split('x').map(Number); return { w, h, dpr: +(d || 3) }; });
const which = browserArg('chromium');
const checks = [];
const add = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}: ${detail}`); };
const report = { engine: which, node: {}, browser: {} };

// ---- 1 + 2: node ------------------------------------------------------------------------------------------
const A = await import('../js/engine/render/atmos.js');
const T = await import('../js/game/core/time.js');
const WX = await import('../js/game/world/weather.js');
const { TICKS_PER_DAY: DAY, TICKS_PER_HOUR: HR, TICKS_PER_MIN: MIN } = T;
/** Look changes per day over `days` days of a stand-in state whose record `wx(tick)` updates. */
function looksPerDay(s, day0, days, step) {
  const per = [];
  let prev = -1;
  for (let d = day0; d < day0 + days; d++) {
    let n = 0;
    for (let t = d * DAY; t < (d + 1) * DAY; t += MIN) {
      s.tick = t;
      if (step) step(s, t);
      const g = A.gradeOf(s);
      if (prev >= 0 && g !== prev) n++;
      prev = g;
    }
    per.push(n);
  }
  return per;
}
const hist = (a) => a.reduce((m, v) => ((m[v] = (m[v] || 0) + 1), m), {});
{
  const clear = [];
  for (let se = 0; se < 4; se++) clear.push(...looksPerDay({ tick: 0, colony: { world: { weather: { kind: 'clear', since: 0, until: 0, day: -1 } } } }, se * T.DAYS_PER_SEASON + 1, 3));
  // v1: the daily roll at 06:00 (weather.js weatherSystem: a cold snap or drought in force is never replaced)
  const v1 = [];
  for (let seed = 1; seed <= 5; seed++) {
    const w = { kind: 'clear', since: 0, until: 0, day: -1 }, s = { tick: 0, seed, colony: { world: { weather: w } } };
    v1.push(...looksPerDay(s, 0, 40, (s, t) => {
      if (t % DAY !== 6 * HR) return;
      const cur = A.kindOf(s);
      if (cur === 'coldsnap' || cur === 'drought') return;
      const r = WX.rollWeather(seed, T.dayOf(t), null);
      if (r.kind !== 'clear' || cur !== 'clear') { w.kind = r.kind; w.since = t; w.until = r.kind === 'clear' ? t : t + Math.max(1, r.hours) * HR; }
    }));
  }
  // v2: W5.1's fronts and the hourly cloud step (makeFront, FR.target, FR.step), when weather.js has them
  const v2 = [];
  if (WX.makeFront && WX.FR && WX.FR.target) {
    const FR = WX.FR, toward = (v, t, st) => (v < t ? Math.min(t, v + st) : Math.max(t, v - st));
    for (let seed = 1; seed <= 5; seed++) {
      const w = { v: 2, kind: 'clear', since: 0, until: 0, day: -1, front: null, wind: [0, 0], cloud: 0, fog: 0, wet: 0, snow: 0, hourAt: 0 };
      const s = { tick: 0, seed, colony: { world: { weather: w } } };
      v2.push(...looksPerDay(s, 0, 200, (s, t) => {
        if (t % HR) return;
        let f = w.front;
        if ((f && t >= f.leave) || (!f && T.hourOf(t) === 6)) f = w.front = WX.makeFront(seed, t, null);
        if (f && t === f.arrive) { const cur = A.kindOf(s); if (cur !== 'coldsnap' && cur !== 'drought') { w.kind = f.k; w.since = t; w.until = f.leave; } }
        let tk = A.kindOf(s);
        if (tk === 'clear' && f && t < f.arrive && f.arrive - t <= FR.buildH * HR) tk = f.k;
        w.cloud = toward(w.cloud, (FR.target[tk] || FR.target.clear)[0], FR.step.cloud);
      }));
    }
  }
  const mx = (a) => (a.length ? Math.max(...a) : 0);
  report.node.looks = { clear: hist(clear), v1: hist(v1), v2: hist(v2) };
  add('clear days: 6 look changes (night, pre-dawn, dawn, day, golden hour, dusk) in every season', clear.every((n) => n === 6), JSON.stringify(hist(clear)));
  add('look changes (= light rebuilds) <= 8 per game day, v1 weather (5 seeds x 40 days)', mx(v1) <= 8, `max ${mx(v1)}; days by count ${JSON.stringify(hist(v1))}`);
  if (v2.length) add('look changes (= light rebuilds) <= 8 per game day, v2 fronts (5 seeds x 200 days)', mx(v2) <= 8, `max ${mx(v2)}; days by count ${JSON.stringify(hist(v2))}`);
  else console.log('info  v2 fronts not in weather.js yet (W5.1): v1 only');
}
{
  // director: snap on the first frame, ease after, outputs in range
  const D = new A.AtmosDirector();
  const w = { kind: 'clear', since: 0, until: 0, day: -1 }, s = { tick: 3 * DAY + 12 * HR, colony: { world: { weather: w } } };
  let o = D.update(s, 10, 0, 1, null);
  const snap0 = o.rain === 0 && o.cloud === 0 && o.gradeKey === A.GK.NOON && o.gradeA === 0;
  w.kind = 'storm'; w.since = s.tick; w.until = s.tick + 6 * HR;
  o = D.update(s, 10 + 1 / 60, 0, 1, null);
  const r1 = o.rain;
  let t = 10 + 1 / 60, inRange = true;
  for (let k = 0; k < 60 * 90; k++) { t += 1 / 60; o = D.update(s, t, 0, 1, { reduceMotion: false }); for (const key of ['rain', 'snowFall', 'cloud', 'fog', 'wet', 'snowCover', 'wind', 'night', 'dawnDusk', 'gust']) if (!(o[key] >= 0 && o[key] <= 1)) inRange = false; }
  const r90 = o.rain, same = D.update(s, t, 0, 1, null) === o;
  const D2 = new A.AtmosDirector(), o2 = D2.update(s, 0, -3, 0.4, { reduceMotion: true, batterySaver: true });
  report.node.director = { r1, r90, snap0, flags: { surface: o2.surface, strategic: o2.strategic, reduce: o2.reduce, battery: o2.battery, gust: o2.gust } };
  add('director: snaps on the first frame, then eases (a storm is < 1 % in one frame, > 95 % after 90 s)', snap0 && r1 > 0 && r1 < 0.01 && r90 > 0.95 * 1, `first frame clear noon ${snap0}; rain after 1 frame ${r1.toFixed(4)}, after 90 s ${r90.toFixed(3)}`);
  add('director: outputs in 0-1, one object, view band and settings flags', inRange && same && o2.surface === 0 && o2.strategic === 1 && o2.reduce === 1 && o2.battery === 1 && o2.gust === 1, JSON.stringify(report.node.director.flags));
}

// ---- 3-6: browser -------------------------------------------------------------------------------------------
const browser = await launch(which);
if (!browser) { console.log(`render-check --scene=atmos-dawn [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); process.exit(UNAVAILABLE); }
const srv = await serve(0);
for (const [vi, vp] of vps.entries()) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, hasTouch: true, isMobile: which === 'chromium' ? true : undefined });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await page.goto(srv.url + '?debug=1');
  await page.waitForTimeout(400);
  const tag = `${vp.w}x${vp.h}`;
  await page.evaluate(async () => {
    (await import('/js/game/core/setup.js')).registerWorld1((await import('/tools/lib/mapgen1.js')).generateWorld);
    const s = await (await import('/tools/lib/bot.mjs')).botColony(1, 5);
    await (await import('/js/ui/app.js')).enter(s);
    const sh = window.__ecUI.shell;
    sh.ui.speed = 0; sh.loop.timeScale = 0;
    window.__atmos = await import('/js/engine/render/atmos.js');
    const h = s.colony.hearth, hb = h && h.id !== null ? s.bld[h.id] : null;
    sh.camera.setZoom(1.25);
    sh.camera.centerOn(((hb ? hb.x : s.w / 2) + 0.5) * 32, ((hb ? hb.y : s.h / 2) + 3.5) * 32, false);
  });
  if (vi === 0) {
    // 3: one game day per season through the live light layer
    const step = await page.evaluate(() => {
      const sh = window.__ecUI.shell, r = sh.renderer, s = sh.state, L = r.light, AT = window.__atmos;
      const tick0 = s.tick, out = [];
      let bad = 0, extra = 0, miss = 0;
      for (let se = 0; se < 4; se++) {
        const d = se * 10 + 6;
        s.tick = d * 14400 - 1; L.update(s);
        let full = L.st.full, prevLook = L.look, changes = 0, rebuilds = 0;
        for (let t = d * 14400; t < (d + 1) * 14400; t += 10) {
          s.tick = t; L.update(s);
          const g = AT.gradeOf(s), f = L.st.full - full; full = L.st.full;
          if (L.look !== g) bad++;
          if (g !== prevLook) { changes++; if (!f) miss++; } else if (f) extra++;
          rebuilds += f; prevLook = g;
        }
        out.push({ season: se, changes, rebuilds });
      }
      s.tick = tick0; L.update(s);
      return { days: out, bad, extra, miss };
    });
    report.browser.step = step;
    add('live light layer: look == gradeOf every minute; each look change is a full rebuild; nothing else rebuilds', step.bad === 0 && step.miss === 0 && step.extra === 0, `mismatch ${step.bad}, change without rebuild ${step.miss}, rebuild without change ${step.extra}`);
    add('live light layer: <= 8 rebuilds per game day (one day per season)', step.days.every((d) => d.rebuilds <= 8), step.days.map((d) => `${['Thaw', 'Highsun', 'Ashfall', 'Deepcold'][d.season]} ${d.rebuilds}`).join(', '));
    // 4 + 5: allocations and the director's cost
    let alloc = null;
    if (which === 'chromium') {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('HeapProfiler.enable');
      // one page function does the measured work; it is warmed up (optimised, OSR) before the sampled call,
      // so the profile shows the steady state of a frame, not the first compile
      await page.evaluate(() => {
        const sh = window.__ecUI.shell, r = sh.renderer, s = sh.state, AT = window.__atmos, D = new AT.AtmosDirector();
        sh.loop.stop(); // only the measurement runs while sampling (the page's paused frames are not measured here)
        let t = 1, sum = 0;
        window.__atLoop = (n) => {
          const t0 = performance.now();
          for (let k = 0; k < n; k++) { t += 1 / 60; D.update(s, t, 0, 1.25, r.settings); }
          const t1 = performance.now();
          for (let k = 0; k < n; k++) { sum += AT.gradeOf(s); r.light.update(s); }
          return (t1 - t0) / n;
        };
        for (let k = 0; k < 5; k++) window.__atLoop(20000);
      });
      await cdp.send('HeapProfiler.startSampling', { samplingInterval: 32, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
      const ms = await page.evaluate(() => window.__atLoop(20000));
      const { profile } = await cdp.send('HeapProfiler.stopSampling');
      const hits = [];
      const walk = (n) => { const u = n.callFrame.url || ''; if (n.selfSize > 0 && /render\/(atmos|light)\.js/.test(u)) hits.push(`${n.callFrame.functionName || '(anon)'}@${u.split('/').pop()}:${n.callFrame.lineNumber + 1} ${n.selfSize} B`); for (const c of n.children || []) walk(c); };
      walk(profile.head);
      await page.evaluate(() => window.__ecUI.shell.loop.start());
      alloc = { hits, directorMs: +ms.toFixed(5) };
      add('0 allocations: 20000 director frames, grade reads and still light updates (CDP sampling heap profile, 32 B)', hits.length === 0, hits.length ? hits.slice(0, 5).join('; ') : 'no bytes in atmos.js or light.js');
      add('director < 0.02 ms per frame (mean of 20000)', ms < 0.02, `${ms.toFixed(5)} ms`);
    } else console.log('info  allocation profile needs Chromium (CDP): not checked');
    report.browser.alloc = alloc;
  }
  // 6: the scenes
  const shots = [];
  const at = async (name, day, h, m, kind) => {
    const px = await page.evaluate(async ([day, h, m, kind]) => {
      const sh = window.__ecUI.shell, r = sh.renderer, s = sh.state, AT = window.__atmos;
      const w = (await import('/js/game/world/worldrec.js')).ensureWorld(s).weather;
      if (!window.__wx0) window.__wx0 = { kind: w.kind, since: w.since, until: w.until, cloud: w.cloud };
      const t = day * 14400 + h * 600 + m * 10;
      if (kind) { w.kind = kind; w.since = t - 600; w.until = t + 6000; if (w.v >= 2) w.cloud = 200; }
      else { Object.assign(w, window.__wx0); if (w.kind !== 'clear' && w.until > t) { w.kind = 'clear'; w.until = t; } if (w.v >= 2) w.cloud = 0; }
      s.tick = t;
      // the sim's own light map follows the clock (the sim is paused): rebuild it as the light pass would
      s.rt.dirty.light = true; s.rt.dirty.lightAll = true;
      (await import('/js/game/world/light.js')).lightPass(s);
      for (let k = 0; k < 6; k++) { sh.loop.poke(); await new Promise(requestAnimationFrame); }
      const D = AT.ATMOS.update(s, r.time, 0, sh.camera.zoom, r.settings);
      // mean colour of the canvas (sampled grid)
      const cv = r.canvas, g = cv.getContext('2d'), img = g.getImageData(0, 0, cv.width, cv.height).data;
      let R = 0, G = 0, B = 0, n = 0;
      for (let y = 4; y < cv.height; y += 23) for (let x = 4; x < cv.width; x += 23) { const o = (y * cv.width + x) * 4; R += img[o]; G += img[o + 1]; B += img[o + 2]; n++; }
      return { look: r.light.look, key: D.gradeKey, gradeA: D.gradeA, rgb: [R / n, G / n, B / n].map((v) => Math.round(v)) };
    }, [day, h, m, kind]);
    for (const label of ['Not now', 'Close']) { const b = page.getByRole('button', { name: label }).first(); if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await page.waitForTimeout(250); } }
    const file = `atmos-${name}-${tag}.png`;
    await page.screenshot({ path: join(OUT, file) });
    shots.push({ name, file, ...px });
    return px;
  };
  // close any first-run sheet (the Home Screen tip) so the screenshots show the hold
  for (const label of ['Not now', 'Close']) { const b = page.getByRole('button', { name: label }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); }
  await page.waitForTimeout(200);
  if (scenes.has('atmos-dawn')) { await at('predawn', 6, 5, 20); await at('dawn', 6, 6, 5); await at('morning', 6, 8, 0); }
  if (scenes.has('atmos-dusk')) { await at('golden', 6, 18, 30); await at('dusk', 6, 20, 15); await at('night', 6, 22, 0); await at('overcast', 6, 13, 0, 'rain'); }
  report.browser[tag] = shots;
  const looks = shots.map((p) => p.look), distinct = new Set(looks).size;
  let differ = true;
  for (let k = 1; k < shots.length; k++) { const a = shots[k - 1].rgb, b = shots[k].rgb; if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 3) differ = false; }
  add(`${tag}: each scene shows its own grade (looks ${looks.join(' ')})`, distinct === shots.length && differ, shots.map((p) => `${p.name} ${p.rgb.join('/')}`).join(', '));
  add(`${tag}: no console errors`, errs.length === 0, errs.slice(0, 3).join(' | ') || 'none');
  await ctx.close();
}
await browser.close(); await srv.close();
const ok = checks.every((c) => c.ok);
writeFileSync(join(OUT, `render-check-atmos-grade-${which}.json`), JSON.stringify({ ...report, checks }, null, 1));
console.log(`render-check --scene=${[...scenes].join(',')} [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${ok ? 'PASS' : 'FAIL'} (${checks.filter((c) => c.ok).length}/${checks.length})`);
process.exit(ok ? 0 : 1);
