// Stage T art (docs/TAVERN.md 4.2 art row; step T.5 Test and Oracle). Owner I/D (js/engine/art/kit2.js TAVERN_PARTS,
// keys.js). `node tools/render-check.mjs --scene=tavern` runs it.
//   node tools/render-check-tavern.mjs [--browser=chromium|webkit]
// Node:
//   1. 0 undrawn keys: every kit part has a drawer (index.js missingParts), the tavern's defs draw their own kit key
//      (installKit registers tapkeg, cuprack and dancefloor; itemKeyOf gives item.<kind> for the four vessels, never
//      the stone pile), the poses pose.play / pose.recite / pose.dance are registered with 2 frames each;
//   2. palette unchanged: js/engine/art/palette.js is byte-identical to the committed HEAD.
// Browser (the real page, ?debug=1&tavern=1):
//   3. every tavern key drawn into a cell has pixels, and every opaque pixel is a colour of the new look (lib/look-colours.mjs), none of the old palette;
//   4. each pose's two frames differ; the vessel stack grows with the count;
//   5. no console errors. Contact sheet: tools/out/render/tavern-sheet.png.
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
const { installContent, all, get } = await import('../js/game/core/content.js').then(async (C) => ({ ...C, get: (k, id) => C.def(k, id) }));
const { buildRegistry } = await import('../js/data/schema.js');
const { ENTRIES } = await import('../js/data/index.js');
const reg = buildRegistry(ENTRIES, { flags: { TAVERN: true } });
installContent({ reg });
const K = await import('../js/engine/art/keys.js');
const I = await import('../js/engine/art/index.js');
const K2 = await import('../js/engine/art/kit2.js');
const missing = I.missingParts();
const STRUCTS = ['tapkeg', 'cuprack', 'dancefloor'], ITEMS = ['woodmug', 'mugblank', 'firedmug', 'goblet'];
// the default registry (index.js CONTENT) lists gated rows only with the flag on: the structures are checked again in
// the page (?tavern=1) below; here, the def exists and its fallback key struct.<id> is a registered struct key
const structOk = STRUCTS.map((id) => [id, !!get('structure', id), K.artMeta('struct.' + id) && K.artMeta('struct.' + id).kind === 'struct']);
const itemKeys = ITEMS.map((k) => [k, I.itemKeyOf(k)]);
const poses = Object.entries(K2.PERFORM_POSES).map(([k, n]) => [k, K.hasArtKey('pose.' + k), n]);
const undrawn = [...missing.map((p) => 'part ' + p), ...structOk.filter((x) => !x[1] || !x[2]).map((x) => 'struct ' + x[0]),
  ...itemKeys.filter((x) => x[1] !== 'item.' + x[0]).map((x) => `item ${x[0]} -> ${x[1]}`), ...poses.filter((x) => !x[1] || x[2] !== 2).map((x) => 'pose ' + x[0]),
  ...(K.hasArtKey('struct.tavsign') ? [] : ['struct.tavsign'])];
add('0 undrawn keys (parts, tavern structures, vessels, poses, the sign)', undrawn.length === 0, undrawn.length ? undrawn.join(', ') : `${K.KIT_PARTS.length} parts; structures ${structOk.map((x) => x[0]).join(' ')}; items ${itemKeys.map((x) => x[1]).join(' ')}; poses ${poses.map((x) => x[0] + 'x' + x[2]).join(' ')}`);
let palSame = false, palDetail = '';
try {
  const head = execFileSync('git', ['show', 'HEAD:js/engine/art/palette.js'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 8 << 20 });
  palSame = head === readFileSync(join(ROOT, 'js/engine/art/palette.js'), 'utf8');
  palDetail = palSame ? 'palette.js identical to HEAD' : 'palette.js differs from HEAD';
} catch (e) { palDetail = 'git: ' + String(e.message).slice(0, 80); }
add('palette unchanged', palSame, palDetail);

// ---- browser -------------------------------------------------------------------------------------------------------
const browser = await launch(which);
if (!browser) { console.log(`render-check --scene=tavern [${which}]: UNAVAILABLE`); process.exit(UNAVAILABLE); }
const srv = await serve(0);
const page = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 1 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
await page.goto(srv.url + '?debug=1&tavern=1');
await page.waitForTimeout(600);
const res = await page.evaluate(async () => {
  const I = await import('/js/engine/art/index.js');
  const { offLook, lookGap, LOOK_NEAR } = await import('/tools/lib/look-colours.mjs');
  // people are not baked through the swap (plainKey): they wear their own colours, which are the named palette's or near the look
  const P = await import('/js/engine/art/palette.js'), own = new Set(Object.values(P.PAL).map((c) => c.toLowerCase()));
  const off1 = (key, h, r, g, b) => (key.startsWith('pose.') ? !own.has(h) && lookGap(r, g, b) > LOOK_NEAR : offLook(r, g, b));
  const hex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  const cells = [
    ['struct.tapkeg', {}], ['struct.cuprack', {}], ['struct.dancefloor', {}], ['struct.tavsign', {}], ['struct.tavern', {}],
    ['item.woodmug', { n: 0 }], ['item.woodmug', { n: 3 }], ['item.mugblank', { n: 1 }], ['item.firedmug', { n: 2 }], ['item.goblet', { n: 0 }], ['item.goblet', { n: 3 }],
    ['pose.play', { v: 0 }], ['pose.play', { v: 1 }], ['pose.recite', { v: 0 }], ['pose.recite', { v: 1 }], ['pose.dance', { v: 0 }], ['pose.dance', { v: 1 }],
  ];
  const C = 160, cols = 6;
  const sheet = document.createElement('canvas'); sheet.width = C * cols; sheet.height = C * Math.ceil(cells.length / cols);
  const sg = sheet.getContext('2d'); sg.imageSmoothingEnabled = false; sg.fillStyle = '#2a241d'; sg.fillRect(0, 0, sheet.width, sheet.height);
  const regd = [];
  I.installKit((k) => regd.push(k));
  window.__regd = ['tapkeg', 'cuprack', 'dancefloor'].filter((id) => !regd.includes(id));
  const out = [];
  cells.forEach(([key, o], k) => {
    const c = document.createElement('canvas'); c.width = C; c.height = C;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    const drew = I.drawArt(g, key, 40, 60, { scale: 2, ...o });
    const d = g.getImageData(0, 0, C, C).data;
    let n = 0, off = 0; const offs = new Set(); let sig = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      n++; sig = (sig * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + i) >>> 0;
      if (d[i + 3] === 255) { const h = hex(d[i], d[i + 1], d[i + 2]); if (off1(key, h, d[i], d[i + 1], d[i + 2])) { off++; if (offs.size < 4) offs.add(h); } }
    }
    out.push({ key, o: JSON.stringify(o), drew, n, off, offs: [...offs], sig });
    sg.drawImage(c, (k % cols) * C, Math.floor(k / cols) * C);
  });
  window.__sheet = sheet.toDataURL('image/png');
  return out;
});
const png = await page.evaluate(() => window.__sheet);
const unreg = await page.evaluate(() => window.__regd);
add('the page registers the tavern structures (installKit, ?tavern=1)', unreg.length === 0, unreg.length ? 'unregistered ' + unreg.join(' ') : 'tapkeg cuprack dancefloor');
writeFileSync(join(OUT, 'tavern-sheet.png'), Buffer.from(png.split(',')[1], 'base64'));
const empty = res.filter((r) => !r.drew || r.n < 12);
add('every tavern key draws pixels', !empty.length, empty.length ? empty.map((r) => r.key + r.o).join(', ') : res.map((r) => `${r.key}${r.o === '{}' ? '' : r.o}:${r.n}`).join(' '));
const offP = res.filter((r) => r.off);
add('opaque pixels are colours of the new look, none of the old palette', !offP.length, offP.length ? offP.map((r) => `${r.key} ${r.off} (${r.offs.join(' ')})`).join('; ') : 'all cells');
const pairs = ['play', 'recite', 'dance'].map((k) => { const a = res.filter((r) => r.key === 'pose.' + k); return [k, a.length === 2 && a[0].sig !== a[1].sig]; });
const mugs = res.filter((r) => r.key === 'item.woodmug'), gob = res.filter((r) => r.key === 'item.goblet');
add('pose frames differ; vessel stacks grow', pairs.every((p) => p[1]) && mugs[1].n > mugs[0].n && gob[1].n > gob[0].n, `${pairs.map((p) => p[0] + (p[1] ? ' ok' : ' SAME')).join(', ')}; mugs ${mugs.map((r) => r.n).join(' < ')}, goblets ${gob.map((r) => r.n).join(' < ')}`);
add('no console errors', !errs.length, errs.slice(0, 3).join(' | ') || 'none');
await browser.close(); await srv.close();

let bad = 0;
for (const c of checks) { if (!c.ok) bad++; console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.detail}`); }
console.log(`render-check --scene=tavern [${which}]: ${bad ? bad + ' check(s) failing' : 'all checks green'} (tools/out/render/tavern-sheet.png)`);
process.exit(bad ? 1 : 0);
