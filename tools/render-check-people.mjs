// W4.4 rig and portraits (EMBERCROWN-WORLD.md 12.6 W4.4 Test and Oracle; 7.2 items 5 and 6). Owner J; written by
// D, who owns what it measures. `node tools/render-check.mjs --scene=art,people` runs this file.
//   node tools/render-check-people.mjs [--browser=chromium|webkit] [--vp=390x664@3,844x335@3]
// headless (Node):
//   1. the rig is data-driven: ANC_IDS holds the 10 peoples of js/data/ancestries.js (the 4 old ones first) and
//      the sprite keys of 10 peoples x 4 looks x 12 frames x flip x cold x 6 roles are distinct integers; the 4 old
//      peoples' keys for frames 0-7 equal the pre-W4 layout;
//   2. portraits: 10 peoples x 4 looks x 4 moods x 3 age steps paint a full 32 x 32 grid of palette colours; the 4
//      moods differ, the age steps differ, a scar, a lost eye and a bandage each change the face;
// in the browser at each viewport (touch emulation):
//   3. the contact sheet `?debug=1&scene=art` reports 0 errors and draws all 10 colonist keys; the people samples
//      (portrait.js peopleArtSamples: 10 peoples x 4 looks, poses, cold layer, portraits) mount with 0 errors;
//   4. every sprite of 10 peoples x 4 looks x frames 0-11 x flip x cold bakes, every pixel a palette colour, the
//      standing height within 3 px of the rig's height;
//   5. the 4 old peoples draw pixel for pixel as before W4 in frames 0-7 (hashes of the pre-W4 painter, LEGACY);
//   6. the portrait cache at 40 colonists (and 60 world figures, LRU 32) holds <= 1 MB; a mood change repaints in
//      place; colonistThumb shows a whole number of device px per art px.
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
const whole = (x) => Math.abs(x - Math.round(x)) < 1e-3;
const add = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}: ${detail}`); };

/** Hashes of the pre-W4 painter (git aebe07c..309355c js/engine/art/people.js drawColonist), per people and frame. */
const LEGACY = {"human:0":"a5d95904","human:1":"65b32c3c","human:2":"f4ca6412","human:3":"f072f7d7","human:4":"4e8d38e0","human:5":"73a61617","human:6":"ba6c5e41","human:7":"1d95e179","sylvari:0":"8f14a5c6","sylvari:1":"eacc9e96","sylvari:2":"4057c808","sylvari:3":"0873ecbd","sylvari:4":"f5bd7eea","sylvari:5":"b551f212","sylvari:6":"f8617670","sylvari:7":"9f361858","deepforge:0":"a9f85b42","deepforge:1":"d4efa9ee","deepforge:2":"0f63fd5a","deepforge:3":"92714cec","deepforge:4":"e2224f6a","deepforge:5":"21092653","deepforge:6":"86dfb453","deepforge:7":"36a28153","emberkin:0":"c2475d81","emberkin:1":"609fd659","emberkin:2":"b688f523","emberkin:3":"a0395eb4","emberkin:4":"4f9e0405","emberkin:5":"7e8a5791","emberkin:6":"17b86dab","emberkin:7":"a4c02b93"};

// The in-page painter hash: drawColonist(p, anc, look, frame, tool, prof, role, carry) of module M into 24 x 24 cells
const LEGACY_HASH_FN = `async (url) => {
  const M = await import(url), { Px } = await import('/js/engine/art/pixel.js');
  const c = document.createElement('canvas'); c.width = 24; c.height = 24; const g = c.getContext('2d', { willReadFrequently: true });
  const out = {}, combos = [['', ''], ['pick', ''], ['', 'miner'], ['', 'cleric'], ['mallet', 'runesmith'], ['spear', ''], ['axe', '']];
  for (const anc of ['human', 'sylvari', 'deepforge', 'emberkin']) for (let f = 0; f < 8; f++) {
    let h = 0x811c9dc5;
    for (let i = 0; i < 6; i++) for (const [tool, prof] of combos) for (const role of [0, 3, 5]) {
      const look = { skin: i, hair: i % 4, hairC: (i * 5) % 6, beard: i % 5, cloth: (i + role) % 6 };
      g.clearRect(0, 0, 24, 24); M.drawColonist(new Px(g, 0, 0), anc, look, f, tool, prof, role, f >= 5 ? 1 + (i % 3) : 0);
      const d = g.getImageData(0, 0, 24, 24).data;
      for (let o = 0; o < d.length; o++) h = Math.imul(h ^ d[o], 0x01000193);
    }
    out[anc + ':' + f] = (h >>> 0).toString(16).padStart(8, '0');
  }
  return out;
}`;

// ---- 1-2. headless ---------------------------------------------------------------------------------------
const U = (p) => new URL(`../${p}`, import.meta.url).href;
const Pe = await import(U('js/engine/art/people.js')), Po = await import(U('js/engine/art/portrait.js'));
const { PAL } = await import(U('js/engine/art/palette.js')), { DATA: ANC } = await import(U('js/data/ancestries.js'));
const NP = Pe.ANC_IDS.length;   // 15 since PEOPLES3 (10 before)
{
  const ids = ANC.ancestry.map((r) => r.id);
  const okIds = Pe.ANC_IDS.length === NP && ids.every((id) => Pe.ANC_IDS.includes(id)) && Pe.ANC_IDS.slice(0, 4).join() === 'human,sylvari,deepforge,emberkin';
  const seen = new Set(); let n = 0, dup = 0, legacyBad = 0;
  const oldKey = (ai, L, frame, flip, tool, prof, role, carry) => { // the pre-W4 layout
    const LO = { '': 0, miner: 1, cleric: 2, runesmith: 3 }, TO = { '': 0, pick: 1, axe: 2, hammer: 3, saw: 4, mallet: 5, hoe: 6, spear: 7 };
    const lo = (ai | ((L.skin & 7) << 2) | ((L.hair & 3) << 5) | ((L.hairC & 7) << 8) | ((L.beard & 7) << 11) | ((L.cloth & 7) << 14) | (LO[prof] << 17) | (TO[tool] << 19) | ((frame & 7) << 22) | ((flip ? 1 : 0) << 25)) >>> 0;
    return 4294967296 + lo + (role & 7) * 67108864 + (carry & 3) * 536870912;
  };
  for (const anc of Pe.ANC_IDS) for (const look of Po.sampleLooks(anc)) for (let f = 0; f < 12; f++) for (const flip of [false, true]) for (const cold of [false, true]) for (let role = 0; role < 6; role++) {
    const k = Pe.colonistKey(anc, look, f, flip, f === 3 ? 'pick' : '', '', role, 0, cold);
    n++; if (seen.has(k) || !Number.isSafeInteger(k)) dup++; seen.add(k);
    if (seen.has(k + 2 ** 34)) dup++;
    const ai = Pe.ANC_IDS.indexOf(anc);
    if (ai < 4 && f < 8 && !cold && k !== oldKey(ai, look, f, flip, f === 3 ? 'pick' : '', '', role, 0)) legacyBad++;
  }
  add(`rig data-driven: ${NP} peoples from the data, the 4 old ones first`, okIds, Pe.ANC_IDS.join(', '));
  add(`sprite keys distinct (${NP} peoples x 4 looks x 12 frames x flip x cold x 6 roles)`, dup === 0 && n === NP * 4 * 12 * 2 * 2 * 6, `${seen.size}/${n} distinct, ${dup} clashes`);
  add('old peoples keep their pre-W4 keys (frames 0-7)', legacyBad === 0, `${legacyBad} changed`);
  add('every people has a rig and a colonist art key', Pe.ANC_IDS.every((a) => Pe.rigOf(a).h >= 10), Pe.ANC_IDS.map((a) => `${a} ${Pe.rigOf(a).h}px ${Pe.rigOf(a).head}`).join(', '));
  const pal = new Set(Object.values(PAL)); let bad = 0, cnt = 0, moodSame = 0, ageSame = 0, injSame = 0;
  const key = (gr) => gr.px.join();
  for (const anc of Pe.ANC_IDS) for (const [i, look] of Po.sampleLooks(anc).entries()) {
    const base = { anc, look, age: 1, mood: 2, scars: 0, eye: 0, band: 0, bg: 'role', role: 'miner', seed: i };
    const moods = [0, 1, 2, 3].map((m) => key(Po.paintPortrait({ ...base, mood: m })));
    if (new Set(moods).size !== 4) moodSame++;
    const ages = [0, 1, 2].map((a) => key(Po.paintPortrait({ ...base, age: a })));
    if (new Set(ages).size !== 3) ageSame++;
    const inj = [{}, { scars: 1 }, { scars: 2, eye: 1 }, { band: 1 }].map((o) => key(Po.paintPortrait({ ...base, ...o })));
    if (new Set(inj).size !== 4) injSame++;
    for (let m = 0; m < 4; m++) for (let a = 0; a < 3; a++) { const gr = Po.paintPortrait({ ...base, mood: m, age: a }); cnt++; if (gr.w !== 32 || gr.h !== 32) bad++; for (const c of gr.px) if (!c || !pal.has(c)) bad++; }
  }
  add(`portraits: ${NP} peoples x 4 looks x 4 moods x 3 ages, full 32 x 32, palette only`, bad === 0 && cnt === NP * 48, `${cnt} painted, ${bad} bad pixels`);
  add('portraits: 4 moods, 3 age steps and the injuries (scar, lost eye, bandage) each show', moodSame + ageSame + injSame === 0, `looks with a mood clash ${moodSame}, age clash ${ageSame}, injury clash ${injSame} (of 40)`);
}

// ---- 3-6. the browser ----------------------------------------------------------------------------------------
const which = browserArg('chromium');
const browser = await launch(which);
if (!browser) { console.log(`render-check --scene=art,people [${which}]: UNAVAILABLE - Playwright ${which} is not installed; try --browser=chromium`); process.exit(UNAVAILABLE); }
const srv = await serve(0);
const report = { engine: which, vps: {} };
if (process.argv.includes('--write-legacy')) { // regenerate LEGACY from a pre-W4 copy of people.js (arg: --from=<file>)
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(arg('from', ''), 'utf8').replace(/from '\.\/([a-z]+)\.js'/g, "from '/js/engine/art/$1.js'");
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.route('**/__legacy/people.js', (r) => r.fulfill({ contentType: 'text/javascript', body: src }));
  await page.goto(srv.url + 'js/engine/art/palette.js');
  console.log(JSON.stringify(await page.evaluate(`(${LEGACY_HASH_FN})('/__legacy/people.js')`)));
  await browser.close(); await srv.close(); process.exit(0);
}
for (const [vi, vp] of vps.entries()) {
  const tag = `${vp.w}x${vp.h}@${vp.dpr}`;
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.dpr, hasTouch: true, isMobile: which === 'chromium' ? true : undefined });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await page.goto(srv.url + '?debug=1&scene=art');
  await page.waitForFunction(() => window.__ecArt && window.__ecArt.ready, null, { timeout: 60000 }).catch(() => {});
  const res = await page.evaluate(async () => {
    const r = window.__ecArt || {};
    const want = ['human', 'sylvari', 'deepforge', 'emberkin', 'murrow', 'tarnfolk', 'wendrel', 'lamplost', 'kilnfolk', 'greyborn', 'quillet', 'ostrel', 'rillkin', 'lithen', 'corvane'].map((a) => `colonist.${a}`);
    const art = { ready: !!r.ready, errors: (r.errors || ['no report']).slice(0, 5), drawn: r.drawn, keys: r.keys, undrawn: want.filter((k) => (r.missing || []).includes(k)) };
    const Po = await import('/js/engine/art/portrait.js');
    let onSheet = !!document.querySelector('[data-people-art]'), mounted = 0, sampleErrs = [];
    if (!onSheet) { const s = Po.peopleArtSamples(document); mounted = s.figures.length; sampleErrs = s.errors; }
    return { art, onSheet, mounted, sampleErrs };
  });
  add(`contact sheet at ${tag}: 0 errors, all ${NP} colonist keys drawn`, res.art.ready && res.art.errors.length === 0 && res.art.undrawn.length === 0, `${res.art.drawn}/${res.art.keys} keys drawn; errors ${res.art.errors.join('; ') || 'none'}; undrawn ${res.art.undrawn.join(', ') || 'none'}`);
  add(`people samples on the sheet at ${tag}: 0 errors`, (res.onSheet || res.mounted === NP + 1) && res.sampleErrs.length === 0, res.onSheet ? 'in sheet.js' : `mounted ${res.mounted} figures here (sheet.js section pending); errors ${res.sampleErrs.join('; ') || 'none'}`);
  // sprites, the legacy painter, the portrait cache: on a plain same-origin page
  await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;padding:8px;background:#22202e;color:#f1ead8;font:14px sans-serif"></body>');
  const sp = await page.evaluate(async () => {
    const Pe = await import('/js/engine/art/people.js'), Po = await import('/js/engine/art/portrait.js'), P = await import('/js/engine/art/palette.js');
    const pal = new Set(Object.values(P.PAL).map((h) => { const [a, b, c] = P.rgbOf(h); return (a << 16) | (b << 8) | c; }));
    const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
    let n = 0, bad = 0, first = null; const errors = [], heights = {};
    for (const anc of Pe.ANC_IDS) for (const [i, look] of Po.sampleLooks(anc).entries()) for (let f = 0; f < 12; f++) for (const flip of [false, true]) for (const cold of [false, true]) {
      let s;
      try { s = Pe.colonistSprite({ id: i, anc, look, role: [['generalist', 'miner', 'crafter', 'hauler'][i]], job: f >= 5 && f <= 7 ? { carry: { k: 'wood' } } : null }, f, flip, 2, f === 3 || f === 4 ? 'pick' : '', '', cold); }
      catch (e) { errors.push(`${anc}/${i}/${f}: ${e.message}`); continue; }
      n++;
      const w = s.c.width, h = s.c.height; c.width = w; c.height = h; g.clearRect(0, 0, w, h); g.drawImage(s.c, 0, 0);
      const d = g.getImageData(0, 0, w, h).data; let top = h, bot = -1;
      for (let o = 0; o < d.length; o += 4) {
        if (!d[o + 3]) continue;
        const v = (d[o] << 16) | (d[o + 1] << 8) | d[o + 2];
        if (d[o + 3] !== 255 || !pal.has(v)) { bad++; if (!first) first = `${anc}/${i}/${f}: ${d[o]},${d[o + 1]},${d[o + 2]},${d[o + 3]}`; }
        const y = (o / 4 / w) | 0; if (v !== 0x15131c) { top = Math.min(top, y); bot = Math.max(bot, y); }
      }
      if (f === 0 && !cold && !flip) (heights[anc] = heights[anc] || []).push(Math.round((bot - top + 1) * 24 / h) - 1); // art px, less the boot row's shadow
    }
    return { n, bad, first, errors: errors.slice(0, 4), heights, rig: Object.fromEntries(Pe.ANC_IDS.map((a) => [a, Pe.rigOf(a).h])) };
  });
  add(`sprites at ${tag}: ${NP} peoples x 4 looks x 12 frames x flip x cold bake, palette only`, sp.n === NP * 4 * 12 * 4 && sp.bad === 0 && sp.errors.length === 0, `${sp.n} baked, ${sp.bad} off-palette px ${sp.first || ''} ${sp.errors.join('; ')}`);
  const hOk = Object.entries(sp.heights).every(([a, hs]) => hs.every((x) => Math.abs(x - sp.rig[a]) <= 3));
  add(`standing heights follow the rig at ${tag}`, hOk, Object.entries(sp.heights).map(([a, hs]) => `${a} ${Math.min(...hs)}-${Math.max(...hs)} (rig ${sp.rig[a]})`).join(', '));
  if (vi === 0) {
    const now = await page.evaluate(`(${LEGACY_HASH_FN})('/js/engine/art/people.js')`);
    const diff = Object.keys(LEGACY).filter((k) => LEGACY[k] !== now[k]);
    add('the 4 old peoples draw as before W4 (frames 0-7, 6 looks x 7 tools and looks x 3 roles each)', diff.length === 0, diff.length ? `differ: ${diff.join(', ')}` : `${Object.keys(LEGACY).length} hashes equal`);
    const cache = await page.evaluate(async () => {
      const Po = await import('/js/engine/art/portrait.js'), Pe = await import('/js/engine/art/people.js'), T = await import('/js/ui/thumbs.js');
      Po.clearPortraits();
      const cols = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, anc: Pe.ANC_IDS[i % 10], age: 12 + i * 3, mood: (i * 250) % 10000, look: Po.sampleLooks(Pe.ANC_IDS[i % 10])[i % 4], role: [['miner', 'builder', 'crafter', 'hauler', 'generalist'][i % 5], null], hp: { scars: i % 7 === 0 ? [0] : [], wounds: [] } }));
      for (const c of cols) Po.colonistPortrait(c);
      const at40 = Po.portraitStats();
      const cv0 = Po.colonistPortrait(cols[0]); cols[0].mood = 9500; const cv1 = Po.colonistPortrait(cols[0]);
      for (let i = 0; i < 60; i++) Po.figurePortrait({ id: i, people: Pe.ANC_IDS[i % 10], sex: i & 1, born: 10, died: i % 3 ? null : 70, role: ['ruler', 'hero', 'smith', 'bard'][i % 4] }, { seed: 77, year: 90 });
      const all = Po.portraitStats();
      const th = T.colonistThumb(cols[3], 64), fth = T.figureThumb({ id: 5, people: 'wendrel', born: 0, role: 'hero' }, 44, { seed: 1, year: 40 });
      const scale = (el, size) => el ? (parseFloat(el.style.width) * devicePixelRatio) / 32 : 0;
      document.body.append(th, fth);
      return { at40, all, same: cv0 === cv1, thumb: th && th.width, s64: scale(th), s44: scale(fth), dpr: devicePixelRatio };
    });
    add('portrait cache <= 1 MB at 40 colonists (+ 60 figures, LRU 32)', cache.at40.colonists === 40 && cache.all.bytes <= 1048576 && cache.all.figures === 32 && cache.same, `40 colonists ${cache.at40.bytes} B; with figures ${cache.all.colonists} + ${cache.all.figures} = ${cache.all.bytes} B; mood change repaints in place ${cache.same}`);
    add('thumbs show whole device px per art px', cache.thumb === 32 && whole(cache.s64) && whole(cache.s44) && cache.s64 >= 2, `64 pt medallion x${cache.s64.toFixed(3)}, 44 pt figure x${cache.s44.toFixed(3)} at dpr ${cache.dpr}`);
    report.cache = cache;
  }
  // the screenshot: the people samples alone on a plain page
  await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;padding:8px;background:#22202e;color:#f1ead8;font:14px sans-serif"></body>');
  await page.evaluate(async (k) => { const Po = await import('/js/engine/art/portrait.js'); for (const f of Po.peopleArtSamples(document, k).figures) document.body.appendChild(f); }, vp.w < 600 ? 2 : 2);
  await page.screenshot({ path: join(OUT, `people-sheet-${tag}.png`), fullPage: true });
  add(`no console errors (${tag})`, errs.length === 0, errs.slice(0, 3).join(' | ') || 'none');
  report.vps[tag] = { res, sp };
  await ctx.close();
}

const ok = checks.every((c) => c.ok);
report.checks = checks;
writeFileSync(join(OUT, `render-check-people-${which}.json`), JSON.stringify(report, null, 1));
console.log(`render-check --scene=art,people [${which}${which === 'chromium' ? ', stand-in for WebKit' : ''}]: ${ok ? 'PASS' : 'FAIL'} (${checks.filter((c) => c.ok).length}/${checks.length})`);
await browser.close(); await srv.close();
process.exit(ok ? 0 : 1);
