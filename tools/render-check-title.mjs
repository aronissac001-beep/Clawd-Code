// W7.5 live title (EMBERCROWN-WORLD.md 12.9 W7.5 Test and Oracle; 7.2 item 13). Owner J; written by D, who owns
// what it measures (js/engine/art/title.js). `node tools/render-check.mjs --scene=title` runs it.
//   node tools/render-check-title.mjs [--browser=chromium|webkit] [--vp=390x664@3,844x335@3] [--port=0]
// Chromium with iPhone touch emulation, the real game page:
//   1. the real title mounts the live art (.ec-title-art) and it moves (two frames 1.5 s apart differ);
//   2. Reduce motion (the OS setting, the game's data-ec-motion and Battery saver): the art is still (two frames
//      1.5 s apart are pixel-identical) and equals the t = 0 scene;
//   3. cost: every scene (4 seasons x 4 times of day, 9 weathers, the first run) composes in <= 2 ms per frame
//      (p95 of 120 frames over 60 s of scene time; max reported); the bake is reported;
//   4. pixel art, not a photograph: every pixel is opaque and a scene holds at most 512 colours (the ramps of KPAL and
//      KIN and their steps by the hour and the firelight), and the same t draws the same pixels (render only, by hash);
//   5. the live parts move: clouds, parallax, fire, rain, snow, ash, fog and aurora change the frame over time;
//   6. paintTitle (the contact sheet path) paints every scene without error;
//   7. no console errors. Screenshots go to tools/out/render/title-*.png.
// Exit 0 pass, 1 fail, 2 browser unavailable.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, browserArg, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'render');
mkdirSync(OUT, { recursive: true });
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const vps = arg('vp', '390x664@3,844x335@3').split(',').map((v) => { const [wh, d] = v.split('@'); const [w, h] = wh.split('x').map(Number); return { w, h, dpr: +(d || 3) }; });
const which = browserArg('chromium');
const checks = [];
const add = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}: ${detail}`); };
const report = { engine: which, vps: {} };

const browser = await launch(which);
if (!browser) { console.log(`render-check --scene=title [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); process.exit(UNAVAILABLE); }
const srv = await serve(+arg('port', 0));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// the real title's canvas pixels as a short signature
const sigOfTitle = (page) => page.evaluate(() => {
  const c = document.querySelector('.ec-title-art');
  if (!c || !c.width) return null;
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let h = 2166136261;
  for (let i = 0; i < d.length; i += 4) h = Math.imul(h ^ (d[i] | (d[i + 1] << 8) | (d[i + 2] << 16)), 16777619);
  return `${c.width}x${c.height}:${(h >>> 0).toString(16)}`;
});

try {
  for (const vp of vps) {
    const tag = `${vp.w}x${vp.h}`, R = (report.vps[tag] = {});
    for (const mode of ['live', 'reduce']) {
      const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, hasTouch: true, isMobile: which === 'chromium' ? true : undefined, reducedMotion: mode === 'reduce' ? 'reduce' : 'no-preference' });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      await page.goto(srv.url);
      await page.waitForSelector('.ec-title-art', { timeout: 15000 }).catch(() => null);
      await sleep(400);
      const a = await sigOfTitle(page); await sleep(1500); const b = await sigOfTitle(page);
      if (mode === 'live') add(`${tag} the real title mounts the live art and it moves`, a && b && a !== b, `${a} -> ${b}`);
      else add(`${tag} Reduce motion (OS): the real title is still over 1.5 s`, a && a === b, `${a} -> ${b}`);
      await page.screenshot({ path: join(OUT, `title-real-${mode}-${tag}.png`) });
      if (mode === 'reduce') { add(`${tag} no console errors (reduce)`, errors.length === 0, errors.slice(0, 3).join(' | ') || '0'); await ctx.close(); continue; }

      // the module itself, on a full-screen host over the title
      const res = await page.evaluate(async () => {
        const T = await import('/js/engine/art/title.js');
        const { Px } = await import('/js/engine/art/pixel.js');
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#000;overflow:hidden';
        document.body.appendChild(host);
        const sig = (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const seen = new Set(); let h = 2166136261, bad = 0; for (let i = 0; i < d.length; i += 4) { const v = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; if (d[i + 3] !== 255) bad++; seen.add(v); h = Math.imul(h ^ v, 16777619); } return { h: h >>> 0, bad, colours: seen.size }; };
        const scenes = [{ name: 'first-run' }];
        for (const era of [1, 2, 4, 5]) scenes.push({ name: `age-${era}`, era });
        for (let s = 0; s < 4; s++) for (const hour of [6, 12, 18, 23]) scenes.push({ name: `s${s}-h${hour}`, season: s, hour });
        for (const weather of ['rain', 'storm', 'snow', 'blizzard', 'fog', 'ashfall', 'coldsnap', 'drought', 'heatwave']) scenes.push({ name: `w-${weather}`, season: weather === 'coldsnap' ? 3 : 1, hour: weather === 'coldsnap' ? 23 : 14, weather });
        const out = [];
        let art = null;
        for (const sc of scenes) {
          if (art) art.destroy();
          art = T.mountTitleArt(host, sc);
          const c = art.canvas;
          art.drawAt(0); const s0 = sig(c);
          art.drawAt(0); const s0b = sig(c);
          const ms = [];
          for (let i = 1; i <= 120; i++) ms.push(art.drawAt(i * 0.5));
          ms.sort((x, y) => x - y);
          art.drawAt(7.3); const s7 = sig(c); art.drawAt(7.3); const s7b = sig(c);
          out.push({ name: sc.name, w: c.width, h: c.height, p95: +ms[Math.floor(ms.length * 0.95)].toFixed(3), max: +ms[ms.length - 1].toFixed(3), bake: art.stats().bake, bad: s0.bad + s7.bad, colours: Math.max(s0.colours, s7.colours), same0: s0.h === s0b.h, sameT: s7.h === s7b.h, moves: s0.h !== s7.h });
        }
        // Reduce motion by the game's setting and by Battery saver: mount, wait 1.5 s of real time, compare
        const still = {};
        for (const [k, v] of [['ecMotion', 'reduce'], ['ecBattery', 'saver']]) {
          if (art) art.destroy();
          document.documentElement.dataset[k] = v;
          art = T.mountTitleArt(host, { season: 3, hour: 23, weather: 'blizzard' });
          const a = sig(art.canvas).h; await new Promise((r) => setTimeout(r, 1500)); const b = sig(art.canvas).h;
          art.drawAt(0); const z = sig(art.canvas).h;
          still[k] = { same: a === b, atZero: a === z };
          delete document.documentElement.dataset[k];
        }
        // live by itself (no reduce): the timer moves the frame
        if (art) art.destroy();
        art = T.mountTitleArt(host, { season: 0, hour: 7, weather: 'rain' });
        const la = sig(art.canvas).h; await new Promise((r) => setTimeout(r, 1200)); const lb = sig(art.canvas).h;
        const live = { moves: la !== lb, frames: art.stats().frames };
        // the contact-sheet path: every scene through paintTitle at the sizes of a phone and a small one
        let paintErr = 0;
        for (const sc of scenes) for (const [w, h] of [[195, 332], [422, 168], [130, 115]]) {
          try { const c = document.createElement('canvas'); c.width = w; c.height = h; T.paintTitle(new Px(c.getContext('2d')), w, h, 1, sc); if (sig(c).bad) paintErr++; } catch (e) { paintErr++; }
        }
        art.destroy(); host.remove();
        return { out, still, live, paintErr };
      });
      R.scenes = res.out; R.still = res.still; R.live = res.live;
      const worst = res.out.reduce((m, r) => (r.p95 > m.p95 ? r : m), res.out[0]);
      const maxAll = Math.max(...res.out.map((r) => r.max)), bakeMax = Math.max(...res.out.map((r) => r.bake));
      add(`${tag} <= 2 ms per frame (p95, ${res.out.length} scenes x 120 frames)`, worst.p95 <= 2, `worst p95 ${worst.p95} ms (${worst.name}); max ${maxAll.toFixed(3)} ms; bake max ${bakeMax} ms; native ${res.out[0].w} x ${res.out[0].h}`);
      const many = res.out.reduce((m, r) => (r.colours > m.colours ? r : m), res.out[0]);
      add(`${tag} pixel art: every pixel opaque, at most 512 colours in a scene`, res.out.every((r) => r.bad === 0 && r.colours <= 512), `${res.out.reduce((n, r) => n + r.bad, 0)} see-through pixels; most colours ${many.colours} (${many.name})`);
      add(`${tag} the same t draws the same pixels`, res.out.every((r) => r.same0 && r.sameT), res.out.filter((r) => !(r.same0 && r.sameT)).map((r) => r.name).join(' ') || 'all scenes');
      add(`${tag} every scene moves over time`, res.out.every((r) => r.moves), res.out.filter((r) => !r.moves).map((r) => r.name).join(' ') || 'all scenes');
      add(`${tag} still under the game's Reduce motion and Battery saver (1.5 s, equals t = 0)`, res.still.ecMotion.same && res.still.ecMotion.atZero && res.still.ecBattery.same && res.still.ecBattery.atZero, JSON.stringify(res.still));
      add(`${tag} live without Reduce motion (timer)`, res.live.moves, JSON.stringify(res.live));
      add(`${tag} paintTitle paints every scene (contact sheet)`, res.paintErr === 0, `${res.paintErr} errors`);
      // screenshots of a few scenes
      for (const sc of [{ n: 'dusk' }, { n: 'thaw-dawn-rain', season: 0, hour: 6, weather: 'rain' }, { n: 'highsun-day', season: 1, hour: 12 }, { n: 'ashfall-dusk', season: 2, hour: 18, weather: 'ashfall' }, { n: 'deepcold-night-aurora', season: 3, hour: 23 }, { n: 'blizzard', season: 3, hour: 14, weather: 'blizzard' }, { n: 'fog', season: 0, hour: 9, weather: 'fog' }]) {
        await page.evaluate(async (sc) => {
          const T = await import('/js/engine/art/title.js');
          document.querySelectorAll('.w75-host').forEach((e) => e.remove());
          const host = document.createElement('div'); host.className = 'w75-host';
          host.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#000;overflow:hidden';
          document.body.appendChild(host);
          const art = T.mountTitleArt(host, sc); art.drawAt(9.6);
          window.__w75 = art;
        }, sc);
        await page.screenshot({ path: join(OUT, `title-${sc.n}-${tag}.png`) });
        await page.evaluate(() => { window.__w75.destroy(); document.querySelectorAll('.w75-host').forEach((e) => e.remove()); });
      }
      add(`${tag} no console errors`, errors.length === 0, errors.slice(0, 3).join(' | ') || '0');
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  srv.close();
}
writeFileSync(join(OUT, 'title.json'), JSON.stringify({ checks, report }, null, 1));
const failed = checks.filter((c) => !c.ok);
console.log(`render-check --scene=title [${which}]: ${failed.length ? `FAIL (${failed.length} of ${checks.length})` : `PASS (${checks.length} checks)`}`);
process.exit(failed.length ? 1 : 0);
