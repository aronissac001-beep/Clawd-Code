// Stage C5 city styles (EMBERCROWN-CITY.md 6.3 and 5.8; step C5.4 Test and Oracle). Owner D (js/engine/art/citystyle.js,
// keys.js, kit2.js). `node tools/render-check.mjs --scene=citystyle` runs it.
//   node tools/render-check-citystyle.mjs [--browser=chromium|webkit]
// Node:
//   1. 10 peoples x 6 parts: every key citystyle.{people}.{part} is registered as a struct key whose base has a drawer
//      (index.js missingParts empty), cityStyleKey falls back to human for an unknown people;
//   2. palette unchanged: js/engine/art/palette.js is byte-identical to the committed HEAD.
// Browser (the real page, ?debug=1):
//   3. every style key draws pixels, every opaque pixel is a colour of the new look (lib/look-colours.mjs), none of the old palette;
//   4. within each part the 10 peoples draw 10 different sprites (a style is visible);
//   5. 0 errors (no console errors, no throw). Contact sheet: tools/out/render/citystyle-sheet.png (rows peoples, columns parts).
// Exit 0 pass, 1 fail, 2 browser unavailable.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { serve, ROOT } from './lib/static-server.mjs';
import { launch, browserArg, UNAVAILABLE } from './lib/browsers.mjs';

const OUT = join(ROOT, 'tools', 'out', 'render');
mkdirSync(OUT, { recursive: true });
const which = browserArg('chromium');
const checks = [];
const add = (name, ok, detail) => checks.push({ name, ok: !!ok, detail });

// ---- node ----------------------------------------------------------------------------------------------------------
const K = await import('../js/engine/art/keys.js');
const I = await import('../js/engine/art/index.js');
const CS = await import('../js/engine/art/citystyle.js');
const KEYS = CS.STYLE_PEOPLES.flatMap((pp) => CS.STYLE_PART_IDS.map((part) => CS.cityStyleKey(pp, part)));
const bad = KEYS.filter((k) => { const m = K.artMeta(k); return !m || m.kind !== 'struct' || typeof I.ALL_PARTS[m.base] !== 'function'; });
const missing = I.missingParts();
add(`${CS.STYLE_PEOPLES.length} peoples x ${CS.STYLE_PART_IDS.length} parts registered with drawers`, CS.STYLE_PEOPLES.length === 10 && CS.STYLE_PART_IDS.length === 6 && new Set(KEYS).size === 60 && !bad.length && !missing.length,
  `${new Set(KEYS).size} keys; unregistered or undrawn ${bad.length ? bad.join(' ') : 0}; missing parts ${missing.length ? missing.join(' ') : 0}`);
add('cityStyleKey falls back to human; unknown part is null', CS.cityStyleKey('nobody', 'gate') === 'citystyle.human.gate' && CS.cityStyleKey('murrow', 'roof') === null, CS.cityStyleKey('nobody', 'gate'));
let palSame = false, palDetail = '';
try {
  const head = execFileSync('git', ['show', 'HEAD:js/engine/art/palette.js'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 8 << 20 });
  palSame = head === readFileSync(join(ROOT, 'js/engine/art/palette.js'), 'utf8');
  palDetail = palSame ? 'palette.js identical to HEAD' : 'palette.js differs from HEAD';
} catch (e) { palDetail = 'git: ' + String(e.message).slice(0, 80); }
add('palette unchanged', palSame, palDetail);

// ---- browser -------------------------------------------------------------------------------------------------------
const browser = await launch(which);
if (!browser) { console.log(`render-check --scene=citystyle [${which}]: UNAVAILABLE`); process.exit(UNAVAILABLE); }
const srv = await serve(0);
const page = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 1 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
await page.goto(srv.url + '?debug=1');
await page.waitForTimeout(600);
const res = await page.evaluate(async (keys) => {
  const I = await import('/js/engine/art/index.js'), K = await import('/js/engine/art/keys.js');
  const { offLook } = await import('/tools/lib/look-colours.mjs');
  const hex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  const CW = 200, CH = 170, cols = 6;
  const sheet = document.createElement('canvas'); sheet.width = CW * cols; sheet.height = CH * Math.ceil(keys.length / cols);
  const sg = sheet.getContext('2d'); sg.imageSmoothingEnabled = false; sg.fillStyle = '#2a241d'; sg.fillRect(0, 0, sheet.width, sheet.height);
  const out = [];
  keys.forEach((key, k) => {
    const c = document.createElement('canvas'); c.width = CW; c.height = CH;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    let drew = false, err = '';
    const w = K.artMeta(key).size[0];
    try { drew = I.drawArt(g, key, (CW - w * 32 * 2) / 2 + 2, CH - 46, { scale: 2 }); } catch (e) { err = String(e && e.message).slice(0, 120); }
    const d = g.getImageData(0, 0, CW, CH).data;
    let n = 0, off = 0; const offs = new Set(); let sig = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      n++; sig = (sig * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + i) >>> 0;
      if (d[i + 3] === 255) { const h = hex(d[i], d[i + 1], d[i + 2]); if (offLook(d[i], d[i + 1], d[i + 2])) { off++; if (offs.size < 4) offs.add(h); } }
    }
    out.push({ key, drew, err, n, off, offs: [...offs], sig });
    sg.drawImage(c, (k % cols) * CW, Math.floor(k / cols) * CH);
  });
  window.__sheet = sheet.toDataURL('image/png');
  return out;
}, KEYS);
const png = await page.evaluate(() => window.__sheet);
writeFileSync(join(OUT, 'citystyle-sheet.png'), Buffer.from(png.split(',')[1], 'base64'));
const empty = res.filter((r) => !r.drew || r.err || r.n < 40);
add('every style key draws pixels (0 errors)', !empty.length, empty.length ? empty.map((r) => `${r.key}${r.err ? ' threw ' + r.err : ' n=' + r.n}`).join(', ') : `${res.length} keys, min ${Math.min(...res.map((r) => r.n))} px`);
const offP = res.filter((r) => r.off);
add('opaque pixels are colours of the new look, none of the old palette', !offP.length, offP.length ? offP.map((r) => `${r.key} ${r.off} (${r.offs.join(' ')})`).join('; ') : 'all cells');
const same = CS.STYLE_PART_IDS.map((part) => [part, new Set(res.filter((r) => r.key.endsWith('.' + part)).map((r) => r.sig)).size]);
add('each part looks different for each people', same.every((x) => x[1] === 10), same.map((x) => `${x[0]} ${x[1]}/10`).join(', '));
add('no console errors', !errs.length, errs.slice(0, 3).join(' | ') || 'none');
await browser.close(); await srv.close();

let nbad = 0;
for (const c of checks) { if (!c.ok) nbad++; console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.detail}`); }
console.log(`render-check --scene=citystyle [${which}]: ${nbad ? nbad + ' check(s) failing' : 'all checks green'} (tools/out/render/citystyle-sheet.png)`);
process.exit(nbad ? 1 : 0);
