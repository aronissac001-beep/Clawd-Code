// Renders the app icons with Canvas in headless Chromium and writes PNGs to public/icons.
// Run: node scripts/icons.mjs   (uses the globally installed Playwright)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright'); // global install; set NODE_PATH if needed
import { writeFileSync } from 'node:fs';

const draw = (size, maskable) => `
  const c = document.createElement('canvas'); c.width = c.height = ${size};
  const x = c.getContext('2d'); const s = ${size};
  const g = x.createRadialGradient(s*.5, s*.35, s*.05, s*.5, s*.5, s*.75);
  g.addColorStop(0, '#2a7b75'); g.addColorStop(1, '#123c39');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  const pad = ${maskable} ? s*.2 : s*.12;
  // board tile ring
  x.save(); x.translate(s/2, s/2); x.rotate(-0.12);
  const b = s - pad*2;
  x.fillStyle = '#f6ecd6'; x.beginPath(); x.roundRect(-b/2, -b/2, b, b, s*.06); x.fill();
  const cols = ['#e23d3d','#f6d13b','#2fa866','#2b4fb8','#8fd0ee','#e0569b','#f29530','#8a5a3b'];
  const n = 5, w = b/(n+1);
  for (let i=0;i<n;i++){ x.fillStyle = cols[i%8]; x.fillRect(-b/2 + w*(i+.5), -b/2, w*.9, w*.35); x.fillStyle = cols[(i+3)%8]; x.fillRect(-b/2 + w*(i+.5), b/2 - w*.35, w*.9, w*.35); }
  x.fillStyle = '#1d5b58'; x.fillRect(-b/2 + w*.6, -b/2 + w*.6, b - w*1.2, b - w*1.2);
  // house
  x.fillStyle = '#e0473e'; x.beginPath(); x.moveTo(-b*.22, 0); x.lineTo(0, -b*.22); x.lineTo(b*.22, 0); x.closePath(); x.fill();
  x.fillStyle = '#f2c44f'; x.fillRect(-b*.16, 0, b*.32, b*.2);
  x.fillStyle = '#7a4a2c'; x.fillRect(-b*.04, b*.07, b*.08, b*.13);
  x.restore();
  c.toDataURL('image/png');
`;
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, mask] of [['apple-touch-icon', 180, false], ['icon-192', 192, false], ['icon-512', 512, false], ['icon-maskable-512', 512, true]]) {
  const url = await page.evaluate(draw(size, mask));
  writeFileSync(`public/icons/${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
  console.log('wrote', name);
}
await browser.close();
