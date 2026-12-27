// Stage C9 Gearwork art (EMBERCROWN-CITY.md 8.2, 8.3, 8.5; step C9.5 Test and Oracle). Owner D (js/engine/art/power.js, kit2.js).
// `node tools/render-check.mjs --scene=gearwork` runs it.
//   node tools/render-check-gearwork.mjs [--browser=chromium|webkit]
// Node:
//   1. 0 undrawn keys: every kit part has a drawer (index.js missingParts); every C9.1 structure (gate GEARWORK) has a
//      registered struct.<id> key that power.js draws; every Gearwork item draws as item.<kind>, never the stone pile;
//      ember-iron has its own material tint for the ingot variant. Rows whose data art still names an older kit key
//      (a stand-in, e.g. struct.well) are listed, not failed: they draw, and G repoints them to struct.<id>.
//   2. the turning keys (hoist, cart winch, screw pump) are registered, and turnFrame is still under Reduce motion;
//   3. palette unchanged: js/engine/art/palette.js is byte-identical to the committed HEAD.
// Browser (the real page, ?debug=1):
//   4. every Gearwork key drawn into a cell has pixels, and every opaque pixel is a colour of the new look (lib/look-colours.mjs), none of the old palette;
//   5. each turning key's two baked frames differ, each still key's frames are the same sprite; the rod line draws both ways;
//   6. item stacks grow; the ember-iron ingot draws; no console errors. Contact sheet: tools/out/render/gearwork-sheet.png.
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
const C = await import('../js/game/core/content.js');
const { buildRegistry } = await import('../js/data/schema.js');
const { ENTRIES } = await import('../js/data/index.js');
installReg({ POWER: true, GEARWORK: true });
function installReg(flags) { C.installContent({ reg: buildRegistry(ENTRIES, { flags }) }); }
const K = await import('../js/engine/art/keys.js');
const I = await import('../js/engine/art/index.js');
const PW = await import('../js/engine/art/power.js');
const defs = C.all('structure').filter((d) => d.gate === 'GEARWORK');
const items = C.all('item').filter((d) => d.gate === 'GEARWORK');
const sNo = defs.filter((d) => !K.hasArtKey('struct.' + d.id) || !PW.hasPowerDrawer('struct.' + d.id) || !PW.GEAR_KEYS.includes('struct.' + d.id)).map((d) => 'struct.' + d.id);
const iNo = items.filter((d) => I.itemKeyOf(d.id, d) !== 'item.' + d.id || !PW.hasPowerDrawer('item.' + d.id)).map((d) => `item.${d.id} -> ${I.itemKeyOf(d.id, d)}`);
const stand = defs.filter((d) => d.art && K.artMeta(d.art) && K.artMeta(d.art).kind === 'struct' && d.art !== 'struct.' + d.id).map((d) => `${d.id} (art ${d.art})`);
const emberTint = K.tintOf('emberiron', 'metal'), steelTint = K.tintOf('cruciblesteel', 'metal');
const missing = I.missingParts();
const undrawn = [...missing.map((p) => 'part ' + p), ...sNo, ...iNo];
add('0 undrawn keys (parts, Gearwork structures, Gearwork items)', undrawn.length === 0 && defs.length >= 16 && items.length >= 2,
  undrawn.length ? undrawn.join(', ') : `${K.KIT_PARTS.length} parts; ${defs.length} structures (${defs.map((d) => d.id).join(' ')}); ${items.length} items (${items.map((d) => d.id).join(' ')})`);
console.log(`info stand-in data art (G request: art 'struct.<id>'): ${stand.join(', ') || 'none'}; ember-iron tint ${emberTint} (crucible steel ${steelTint})`);
const still = new Set();
for (let t = 0; t < 2; t += 0.01) for (let x = 0; x < 3; x++) still.add(PW.turnFrame(t, x, 0, true));
const tk = [...PW.TURN_KEYS].filter((k) => PW.GEAR_KEYS.includes(k));
add('turning keys registered, still under Reduce motion', tk.length === 3 && tk.every((k) => K.hasArtKey(k)) && still.size === 1 && still.has(0),
  `turning keys ${tk.map((k) => k.slice(7)).join(' ')}; still {${[...still].join(',')}}`);
let palSame = false, palDetail = '';
try {
  const head = execFileSync('git', ['show', 'HEAD:js/engine/art/palette.js'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 8 << 20 });
  palSame = head === readFileSync(join(ROOT, 'js/engine/art/palette.js'), 'utf8');
  palDetail = palSame ? 'palette.js identical to HEAD' : 'palette.js differs from HEAD';
} catch (e) { palDetail = 'git: ' + String(e.message).slice(0, 80); }
add('palette unchanged', palSame, palDetail);

// ---- browser -------------------------------------------------------------------------------------------------------
const browser = await launch(which);
if (!browser) { console.log(`render-check --scene=gearwork [${which}]: UNAVAILABLE`); process.exit(UNAVAILABLE); }
const srv = await serve(0);
const page = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 1 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
await page.goto(srv.url + '?debug=1');
await page.waitForTimeout(600);
const res = await page.evaluate(async ({ keys, turn, itemKeys }) => {
  const I = await import('/js/engine/art/index.js');
  const { offLook } = await import('/tools/lib/look-colours.mjs');
  const hex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  const cells = [];
  for (const k of keys) { cells.push([k, { n: 0 }]); cells.push([k, { n: 1 }]); }
  cells.push(['struct.rodline', { n: 0, rot: 1 }], ['struct.rodline', { n: 1, rot: 1 }], ['item.ingot', { n: 3, mat: 'emberiron' }], ['item.ingot', { n: 3, mat: 'cruciblesteel' }]);
  for (const k of itemKeys) { cells.push([k, { n: 0 }]); cells.push([k, { n: 3 }]); }
  const Cc = 200, cols = 8;
  const sheet = document.createElement('canvas'); sheet.width = Cc * cols; sheet.height = Cc * Math.ceil(cells.length / cols);
  const sg = sheet.getContext('2d'); sg.imageSmoothingEnabled = false; sg.fillStyle = '#2a241d'; sg.fillRect(0, 0, sheet.width, sheet.height);
  const out = [];
  cells.forEach(([key, o], k) => {
    const c = document.createElement('canvas'); c.width = Cc; c.height = Cc;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    const big = /starbastion|stonethrower|siegeworkshop/.test(key);
    const drew = I.drawArt(g, key, big ? 12 : 40, big ? 100 : 80, { scale: 2, ...o, t: 0 });
    const d = g.getImageData(0, 0, Cc, Cc).data;
    let n = 0, off = 0; const offs = new Set(); let sig = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      n++; sig = (sig * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + i) >>> 0;
      if (d[i + 3] === 255) { const h = hex(d[i], d[i + 1], d[i + 2]); if (offLook(d[i], d[i + 1], d[i + 2])) { off++; if (offs.size < 4) offs.add(h); } }
    }
    out.push({ key, o: JSON.stringify(o), drew, n, off, offs: [...offs], sig, turn: turn.includes(key) });
    sg.drawImage(c, (k % cols) * Cc, Math.floor(k / cols) * Cc);
  });
  window.__sheet = sheet.toDataURL('image/png');
  return out;
}, { keys: PW.GEAR_KEYS, turn: tk, itemKeys: PW.GEAR_ITEMS.map((k) => 'item.' + k) });
const png = await page.evaluate(() => window.__sheet);
writeFileSync(join(OUT, 'gearwork-sheet.png'), Buffer.from(png.split(',')[1], 'base64'));
const empty = res.filter((r) => !r.drew || r.n < 20);
add('every Gearwork key draws pixels', !empty.length, empty.length ? empty.map((r) => r.key + r.o).join(', ') : `${res.length} cells, min ${Math.min(...res.map((r) => r.n))} px`);
const offP = res.filter((r) => r.off);
add('opaque pixels are colours of the new look, none of the old palette', !offP.length, offP.length ? offP.map((r) => `${r.key} ${r.off} (${r.offs.join(' ')})`).join('; ') : 'all cells');
const pairsOf = (pred) => { const m = new Map(); for (const r of res.filter(pred)) { const id = r.key + JSON.parse(r.o).rot; (m.get(id) || m.set(id, []).get(id)).push(r.sig); } return [...m]; };
const tp = pairsOf((r) => r.turn), sp = pairsOf((r) => !r.turn && r.key.startsWith('struct.'));
const tBad = tp.filter(([, s]) => s.length !== 2 || s[0] === s[1]).map(([k]) => k), sBad = sp.filter(([, s]) => s[0] !== s[1]).map(([k]) => k);
add('turning keys: 2 distinct frames; still keys: one look', !tBad.length && !sBad.length, tBad.length || sBad.length ? `same frames: ${tBad.join(' ')}; moving still keys: ${sBad.join(' ')}` : `${tp.length} turning, ${sp.length} still (rod line both ways)`);
const it = PW.GEAR_ITEMS.map((k) => res.filter((r) => r.key === 'item.' + k)).filter((a) => !(a[1].n > a[0].n));
add('item stacks grow', !it.length, it.length ? it.map((a) => a[0].key).join(' ') : PW.GEAR_ITEMS.map((k) => res.filter((r) => r.key === 'item.' + k).map((r) => r.n).join('<')).join(' '));
add('no console errors', !errs.length, errs.slice(0, 3).join(' | ') || 'none');
await browser.close(); await srv.close();

let bad = 0;
for (const c of checks) { if (!c.ok) bad++; console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.detail}`); }
console.log(`render-check --scene=gearwork [${which}]: ${bad ? bad + ' check(s) failing' : 'all checks green'} (tools/out/render/gearwork-sheet.png)`);
process.exit(bad ? 1 : 0);
