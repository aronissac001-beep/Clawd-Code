// W7.1 tree painter and seasons (EMBERCROWN-WORLD.md 12.9 W7.1 Test and Oracle; 7.2 item 9; 7.3 budget).
// Owner J; written by D, who owns what it measures. `node tools/render-check.mjs --scene=art,trees` runs this file.
//   node tools/render-check-trees.mjs [--browser=chromium|webkit] [--vp=390x664@3,844x335@3] [--port=0]
// Node (no canvas): every one of the 8 species x 4 seasons x 2 sway frames (grown, 3 shapes) paints non-empty, in
//   palette colours only, inside its 32 x 40 cell with the trunk on the anchor; the 4 seasons of a species are
//   pairwise distinct and each sway frame differs from its rest frame (by at most a few px: sub-pixel motion);
//   stages grow (sapling < young < grown in painted px); TREE_ARTS keys are registered (kind 'tree') and stay out
//   of the kit parts.
// Browser (the contact sheet page `?debug=1&scene=art`, Chromium with iPhone touch emulation): the contact sheet
//   still reports 0 errors; every tree look bakes (all shapes, stages, seasons, sway frames, stumps, logs, tufts)
//   with 0 errors; the sprite cache (sprites.js spriteMemory) after the whole sheet plus every tree variant is
//   within 40 MB; the tree samples mount; a screenshot of them per viewport; no console errors.
// Exit 0 pass, 1 fail, 2 browser unavailable. Screenshots and JSON go to tools/out/render/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, browserArg, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'render');
mkdirSync(OUT, { recursive: true });
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const vps = arg('vp', '390x664@3,844x335@3').split(',').map((v) => { const [wh, d] = v.split('@'); const [w, h] = wh.split('x').map(Number); return { w, h, dpr: +(d || 3) }; });
const checks = [];
const add = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}: ${detail}`); };
const report = { node: {}, browser: [] };

// ---- Node ------------------------------------------------------------------------------------------------
const TR = await import('../js/engine/art/trees.js');
const { PAL } = await import('../js/engine/art/palette.js');
const K = await import('../js/engine/art/keys.js');
{
  const pal = new Set(Object.values(PAL)), W = 32, H = 40;
  const bad = [], same = [], still = [], big = [], grow = [];
  let looks = 0;
  const sig = (b) => b.map((c) => c || '.').join('|');
  for (const sp of TR.TREE_SPECIES) for (let v = 0; v < 3; v++) {
    const seasons = [];
    for (let se = 0; se < 4; se++) {
      const fr = [0, 1].map((sw) => TR.treeBuffer(sp, v, 2, se, sw));
      for (const [sw, b] of fr.entries()) {
        looks++;
        const n = b.filter(Boolean).length, foreign = b.filter((c) => c && !pal.has(c));
        const base = b[36 * W + 16];
        if (n < 20 || foreign.length || !base || b.length !== W * H) bad.push(`${sp}/${v}/${se}/${sw}: ${n} px, ${foreign.length} foreign, base ${base || 'empty'}`);
      }
      const diff = fr[0].reduce((a, c, i) => a + (c !== fr[1][i] ? 1 : 0), 0);
      if (diff === 0) still.push(`${sp}/${v}/${TR.TREE_SEASONS[se]}`);
      if (diff > 120) big.push(`${sp}/${v}/${TR.TREE_SEASONS[se]}: ${diff}`);
      seasons.push(sig(fr[0]));
    }
    for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) if (seasons[a] === seasons[b]) same.push(`${sp}/${v}: ${TR.TREE_SEASONS[a]}=${TR.TREE_SEASONS[b]}`);
    const px = [0, 1, 2].map((st) => TR.treeBuffer(sp, v, st, 1, 0).filter(Boolean).length);
    if (!(px[0] < px[1] && px[1] < px[2])) grow.push(`${sp}/${v}: ${px.join(' < ')}`);
  }
  report.node = { looks, bad, same, still, big, grow };
  add('8 species x 4 seasons x 2 sway frames (x 3 shapes) paint: non-empty, palette only, trunk on the anchor', TR.TREE_SPECIES.length === 8 && looks === 8 * 4 * 2 * 3 && !bad.length, `${looks} looks; ${bad.length} bad${bad.length ? ': ' + bad.slice(0, 4).join('; ') : ''}`);
  add('the 4 seasons of each species and shape are distinct', !same.length, same.slice(0, 4).join('; ') || `${8 * 3} species-shapes x 6 pairs distinct`);
  add('each sway frame differs from its rest frame, by a small shift (<= 120 px)', !still.length && !big.length, [...still.map((x) => 'still ' + x), ...big].slice(0, 4).join('; ') || `${8 * 3 * 4} pairs`);
  add('stages grow: sapling < young < grown', !grow.length, grow.slice(0, 4).join('; ') || 'all species and shapes');
  const keys = TR.TREE_ARTS.map(([k]) => k), unreg = keys.filter((k) => !K.hasArtKey(k) || K.artMeta(k).kind !== 'tree');
  add('tree keys registered (kind tree) and not kit parts', !unreg.length && !K.KIT_PARTS.includes('tree'), `${keys.length} keys: ${keys.join(', ')}${unreg.length ? '; unregistered ' + unreg.join(', ') : ''}`);
}

// ---- browser ---------------------------------------------------------------------------------------------
const which = browserArg('chromium');
const browser = await launch(which);
if (!browser) { console.log(`render-check --scene=art,trees [${which}]: UNAVAILABLE - Playwright ${which} is not installed`); process.exit(UNAVAILABLE); }
const srv = await serve(+arg('port', 0));
for (const vp of vps) {
  const tag = `${vp.w}x${vp.h}@${vp.dpr}`;
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, hasTouch: true, isMobile: which === 'chromium' ? true : undefined });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await page.goto(srv.url + '?debug=1&scene=art');
  await page.waitForFunction(() => window.__ecArt && window.__ecArt.ready, null, { timeout: 60000 }).catch(() => {});
  const r = await page.evaluate(async () => {
    const a = window.__ecArt || {};
    const TR = await import('/js/engine/art/trees.js'), SP = await import('/js/engine/sprites.js');
    const before = SP.spriteMemory(), errors = [];
    let n = 0, t0 = performance.now();
    try { n = TR.bakeAllTrees(); } catch (e) { errors.push(e && e.message); }
    const ms = performance.now() - t0, after = SP.spriteMemory();
    // every grown look of the 8 species x 4 seasons x 2 sway frames has opaque pixels on its canvas
    const empty = [];
    for (const sp of TR.TREE_SPECIES) for (let se = 0; se < 4; se++) for (let sw = 0; sw < 2; sw++) {
      const s = TR.treeArt(sp, 0, 2, se, sw), d = s.c.getContext('2d').getImageData(0, 0, s.c.width, s.c.height).data;
      let o = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) o++;
      if (o < 20) empty.push(`${sp}/${se}/${sw}`);
    }
    // the samples, on top of the page for the screenshot
    const host = document.createElement('div'); host.id = 'treesheet';
    host.style.cssText = 'position:fixed;inset:0;z-index:99999;overflow:auto;background:#22202e;color:#f1ead8;font:14px sans-serif;padding:8px;display:flex;flex-wrap:wrap;gap:8px;align-content:flex-start';
    let figs = 0;
    try { const S = TR.treeArtSamples(document); S.figures.forEach((f) => host.appendChild(f)); figs = S.figures.length; } catch (e) { errors.push('samples: ' + (e && e.message)); }
    document.body.appendChild(host);
    return { ready: !!a.ready, sheetErrors: a.errors || ['no report'], missing: (a.missing || []).filter((k) => k.startsWith('tree.')), n, ms, before, after, errors, empty, figs, variants: TR.treeVariantCount() };
  });
  await page.waitForTimeout(150);
  const shot = join(OUT, `trees-${vp.w}x${vp.h}.png`);
  await page.screenshot({ path: shot });
  report.browser.push({ tag, ...r, errs, shot });
  const MB = (b) => (b / 1048576).toFixed(2);
  add(`${tag}: contact sheet 0 errors`, r.ready && !r.sheetErrors.length, `${r.sheetErrors.length} errors${r.sheetErrors.length ? ': ' + r.sheetErrors.slice(0, 2).join('; ') : ''}; tree keys not yet on the sheet: ${r.missing.length}`);
  add(`${tag}: every tree variant bakes, 0 errors`, !r.errors.length && r.n === r.variants && !r.empty.length, `${r.n}/${r.variants} sprites in ${r.ms.toFixed(0)} ms; ${r.errors.length} errors${r.errors.length ? ': ' + r.errors.join('; ') : ''}; empty ${r.empty.length}`);
  add(`${tag}: sprite cache within 40 MB (whole sheet + every tree variant)`, r.after <= 40 * 1048576, `${MB(r.before)} MB before, ${MB(r.after)} MB after (trees +${MB(r.after - r.before)} MB)`);
  add(`${tag}: tree samples mount`, r.figs === 11, `${r.figs} figures; screenshot ${shot}`);
  add(`${tag}: no console errors`, !errs.length, errs.slice(0, 3).join(' | ') || 'none');
  await ctx.close();
}
const ok = checks.every((c) => c.ok);
writeFileSync(join(OUT, `render-check-trees-${which}.json`), JSON.stringify({ engine: which, ...report, checks }, null, 1));
console.log(`render-check --scene=art,trees [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${ok ? 'PASS' : 'FAIL'} (${checks.filter((c) => c.ok).length}/${checks.length})`);
await browser.close(); await srv.close();
process.exit(ok ? 0 : 1);
