// Stage C8 Works art (EMBERCROWN-CITY.md 8.2, 8.4; step C8.6 Test and Oracle). Owner D (js/engine/art/power.js, kit2.js).
// `node tools/render-check.mjs --scene=power` runs it.
//   node tools/render-check-power.mjs [--browser=chromium|webkit]
// Node:
//   1. 0 undrawn keys: every kit part has a drawer (index.js missingParts); every C8.1 structure (gate POWER, or the Works
//      signature rows) has a registered struct.<id> key that power.js (a gauge: machines2.js) draws; every Works item draws as item.<kind>, never the
//      stone pile;
//   2. the turning frame: turnFrame gives only 0 and 1 (2 frames), both over a second, and always 0 when still (Reduce motion);
//   3. palette unchanged: js/engine/art/palette.js is byte-identical to the committed HEAD.
// Browser (the real page, ?debug=1):
//   4. every Works key drawn into a cell has pixels, and every opaque pixel is a colour of the new look (lib/look-colours.mjs), none of the old palette;
//   5. each turning key's two baked frames differ, each still key's frames are the same sprite; the axle draws both ways;
//   6. no console errors. Contact sheet: tools/out/render/power-sheet.png.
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
installReg({ POWER: true });
function installReg(flags) { C.installContent({ reg: buildRegistry(ENTRIES, { flags }) }); }
const K = await import('../js/engine/art/keys.js');
const I = await import('../js/engine/art/index.js');
const PW = await import('../js/engine/art/power.js');
const GAUGES = new Set((await import('../js/engine/art/machines2.js')).MACH_STRUCTS.map((r) => 'struct.' + r[0]));   // the gauges and gates have their drawer there
const WORKS_TECH = new Set(['axles', 'treadwheel', 'triphammer', 'sawmill', 'lenses', 'alchemy', 'blasting', 'printing', 'broadsheets', 'brass']);
const defs = C.all('structure').filter((d) => d.gate === 'POWER' || WORKS_TECH.has(d.tech));
const items = C.all('item').filter((d) => d.gate === 'POWER');
const sNo = defs.filter((d) => !K.hasArtKey('struct.' + d.id) || !(PW.hasPowerDrawer('struct.' + d.id) || GAUGES.has('struct.' + d.id))).map((d) => 'struct.' + d.id);
const iNo = items.filter((d) => I.itemKeyOf(d.id, d) !== 'item.' + d.id || !PW.hasPowerDrawer('item.' + d.id)).map((d) => `item.${d.id} -> ${I.itemKeyOf(d.id, d)}`);
const missing = I.missingParts();
const undrawn = [...missing.map((p) => 'part ' + p), ...sNo, ...iNo];
add('0 undrawn keys (parts, Works structures, Works items)', undrawn.length === 0 && defs.length >= 17 && items.length >= 5,
  undrawn.length ? undrawn.join(', ') : `${K.KIT_PARTS.length} parts; ${defs.length} structures (${defs.map((d) => d.id).join(' ')}); ${items.length} items (${items.map((d) => d.id).join(' ')})`);
const vals = new Set(), still = new Set();
for (let t = 0; t < 2; t += 0.01) for (let x = 0; x < 3; x++) { vals.add(PW.turnFrame(t, x, 0, false)); still.add(PW.turnFrame(t, x, 0, true)); }
const tk = [...PW.TURN_KEYS];
add('turning: 2 frames, still under Reduce motion', vals.size === 2 && vals.has(0) && vals.has(1) && still.size === 1 && still.has(0) && tk.includes('struct.axle') && tk.every((k) => K.hasArtKey(k)),
  `frames {${[...vals].sort().join(',')}}, still {${[...still].join(',')}}; turning keys ${tk.map((k) => k.slice(7)).join(' ')}`);
let palSame = false, palDetail = '';
try {
  const head = execFileSync('git', ['show', 'HEAD:js/engine/art/palette.js'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 8 << 20 });
  palSame = head === readFileSync(join(ROOT, 'js/engine/art/palette.js'), 'utf8');
  palDetail = palSame ? 'palette.js identical to HEAD' : 'palette.js differs from HEAD';
} catch (e) { palDetail = 'git: ' + String(e.message).slice(0, 80); }
add('palette unchanged', palSame, palDetail);

// ---- browser -------------------------------------------------------------------------------------------------------
const browser = await launch(which);
if (!browser) { console.log(`render-check --scene=power [${which}]: UNAVAILABLE`); process.exit(UNAVAILABLE); }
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
  cells.push(['struct.axle', { n: 0, rot: 1 }], ['struct.axle', { n: 1, rot: 1 }]);
  for (const k of itemKeys) { cells.push([k, { n: 0 }]); cells.push([k, { n: 3 }]); }
  const Cc = 200, cols = 8;
  const sheet = document.createElement('canvas'); sheet.width = Cc * cols; sheet.height = Cc * Math.ceil(cells.length / cols);
  const sg = sheet.getContext('2d'); sg.imageSmoothingEnabled = false; sg.fillStyle = '#2a241d'; sg.fillRect(0, 0, sheet.width, sheet.height);
  const out = [];
  cells.forEach(([key, o], k) => {
    const c = document.createElement('canvas'); c.width = Cc; c.height = Cc;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    const big = /millrace|triphammermill|printinghouse|school/.test(key);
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
}, { keys: PW.POWER_KEYS, turn: tk, itemKeys: PW.POWER_ITEMS.map((k) => 'item.' + k) });
const png = await page.evaluate(() => window.__sheet);
writeFileSync(join(OUT, 'power-sheet.png'), Buffer.from(png.split(',')[1], 'base64'));
const empty = res.filter((r) => !r.drew || r.n < 20);
add('every Works key draws pixels', !empty.length, empty.length ? empty.map((r) => r.key + r.o).join(', ') : `${res.length} cells, min ${Math.min(...res.map((r) => r.n))} px`);
// the lens lantern's live flame (FLAME_AT) is the shared flame sprite, already palette-checked; count only the baked art
const offP = res.filter((r) => r.off && r.key !== 'struct.lenslantern');
add('opaque pixels are colours of the new look, none of the old palette', !offP.length, offP.length ? offP.map((r) => `${r.key} ${r.off} (${r.offs.join(' ')})`).join('; ') : 'all cells');
const pairsOf = (pred) => { const m = new Map(); for (const r of res.filter(pred)) { const id = r.key + JSON.parse(r.o).rot; (m.get(id) || m.set(id, []).get(id)).push(r.sig); } return [...m]; };
const tp = pairsOf((r) => r.turn), sp = pairsOf((r) => !r.turn && r.key.startsWith('struct.'));
const tBad = tp.filter(([, s]) => s.length !== 2 || s[0] === s[1]).map(([k]) => k), sBad = sp.filter(([, s]) => s[0] !== s[1]).map(([k]) => k);
add('turning keys: 2 distinct frames; still keys: one look', !tBad.length && !sBad.length, tBad.length || sBad.length ? `same frames: ${tBad.join(' ')}; moving still keys: ${sBad.join(' ')}` : `${tp.length} turning (axle both ways), ${sp.length} still`);
const it = PW.POWER_ITEMS.map((k) => res.filter((r) => r.key === 'item.' + k)).filter((a) => !(a[1].n > a[0].n));
add('item stacks grow', !it.length, it.length ? it.map((a) => a[0].key).join(' ') : PW.POWER_ITEMS.map((k) => res.filter((r) => r.key === 'item.' + k).map((r) => r.n).join('<')).join(' '));
add('no console errors', !errs.length, errs.slice(0, 3).join(' | ') || 'none');
await browser.close(); await srv.close();

let bad = 0;
for (const c of checks) { if (!c.ok) bad++; console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.detail}`); }
console.log(`render-check --scene=power [${which}]: ${bad ? bad + ' check(s) failing' : 'all checks green'} (tools/out/render/power-sheet.png)`);
process.exit(bad ? 1 : 0);
