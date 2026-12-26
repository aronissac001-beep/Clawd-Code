// Shared helpers for the browser checks in this folder.
//   node dev/tests/run.js            run every check
//   node dev/tests/run.js save hud   run some of them
// Needs Playwright with Chromium. The runner serves this checkout itself.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.json': 'application/json' };
const SHOTS = process.env.ZF_SHOTS || path.join(require('os').tmpdir(), 'zonefall-shots');

function serve(root = ROOT) {
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
      if (!f.startsWith(root)) { r.writeHead(403); return r.end(); }
      fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(d); });
    }).listen(0, '127.0.0.1', () => res({ port: s.address().port, close: () => s.close() }));
  });
}
const launch = () => chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--expose-gc'] });

// opens the game and waits for the title screen; errors are collected on page.errs
async function open(browser, base, { w = 844, h = 390, touch = true, query = '', init = null, dpr = 1, ctx = null } = {}) {
  ctx = ctx || await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, deviceScaleFactor: dpr });
  const page = await ctx.newPage(); page.errs = [];
  page.setDefaultTimeout(120000);
  page.on('pageerror', e => page.errs.push(String(e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) page.errs.push('console: ' + m.text().slice(0, 300)); });
  await page.addInitScript(() => { if (!localStorage.getItem('zonefall_profile_v1')) localStorage.setItem('zonefall_profile_v1', JSON.stringify({ name: 'Tester', look: {}, created: true, uid: 'testeruid1' })); });
  if (init) await page.addInitScript(init);
  await page.goto(`${base}/index.html?nosw${query}`);
  await page.waitForFunction(() => window.__ZF && document.querySelector('#loading').classList.contains('hidden'), null, { timeout: 180000 });
  return page;
}
// starts a run on a fixed island, tutorial off unless asked for
async function play(page, { seed = 12345, tut = false } = {}) {
  await page.evaluate(([seed, tut]) => { const G = window.__ZF; document.querySelector('#menu').classList.add('hidden'); G.game.newRun(seed); if (!tut) G.tut.finish && G.tut.finish(); G.ui.closeSheet && G.ui.closeSheet(); }, [seed, tut]);
  await page.waitForTimeout(400);
}
const shot = async (page, name) => { fs.mkdirSync(SHOTS, { recursive: true }); const f = path.join(SHOTS, name + '.png'); await page.screenshot({ path: f, timeout: 120000 }); return f; };
module.exports = { serve, launch, open, play, shot, ROOT, SHOTS };
