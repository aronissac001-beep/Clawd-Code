// ===== art.js : procedural isometric drawing primitives and the building catalogue =====
// Every building is split into a static layer (s), optional moving parts (a) and an optional static layer drawn over
// the moving parts (o). Static layers are drawn once per zoom bucket into cached sprites (see art2.js); moving parts
// are drawn every frame. Static layers must only depend on the building's type, size and the key (k) they return.
const TW = 64, TH = 32, HZ = 52;
// tile-space (x, y) and height z in px -> world px
const isoX = (x, y) => (x - y) * TW / 2;
const isoY = (x, y, z) => (x + y) * TH / 2 - (z || 0);
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if (f >= 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; } else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
  return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
}
function poly(ctx, pts, fill, stroke, lw) {
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
}
const P = (x, y, z) => [isoX(x, y), isoY(x, y, z)];
// level of detail (the zoom the art is drawn for), lit windows, time, and the list of lit window quads for the night pass
const ARTV = { lod: 1, night: 0, lit: false, t: 0, emit: null, lights: null };
// materials: one palette for the whole colony (palette.js)
const MAT = PAL.mat, TONE = PAL.tone;
const HULL = MAT.hull, HULL2 = MAT.hull2, DARK = MAT.dark, TEAL = MAT.teal, ORANGE = MAT.orange, GLASS = MAT.glass;
// a vertical face gradient: lit at the top, falling into contact shadow (ambient occlusion) at the ground
function faceGrad(ctx, p0, p1, col, f0, f1) { const g = ctx.createLinearGradient(0, p0, 0, p1); g.addColorStop(0, shade(col, f0)); g.addColorStop(0.62, shade(col, (f0 + f1) / 2)); g.addColorStop(1, shade(col, f1)); return g; }
// one light from the upper left for everything: lit tops, mid left faces, dark right faces, bright front edges,
// ambient occlusion where walls meet the ground or the part below, a bevel highlight on the lit edges
function box(ctx, x, y, w, d, z, h, col, opt = {}) {
  const top = [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)];
  const fr = P(x + w, y + d, z), bl = P(x, y + d, z), br = P(x + w, y, z), rich = ARTV.lod > 0.5 && h > 3 && !opt.flat;
  poly(ctx, [br, fr, top[2], top[1]], opt.right || (rich ? faceGrad(ctx, top[1][1], fr[1], col, -0.3, -0.5) : shade(col, -0.36)));
  poly(ctx, [bl, fr, top[2], top[3]], opt.left || (rich ? faceGrad(ctx, top[3][1], fr[1], col, -0.04, -0.26) : shade(col, -0.14)));
  let tf = opt.top; if (!tf) { if (rich && w * d > 0.3) { const g = ctx.createLinearGradient(top[0][0], top[0][1], top[2][0], top[2][1]); g.addColorStop(0, shade(col, 0.26)); g.addColorStop(1, shade(col, 0.1)); tf = g; } else tf = shade(col, 0.16); }
  poly(ctx, top, tf, opt.edge === false ? null : 'rgba(20,12,10,.28)', 0.6);
  if (ARTV.lod > 0.7 && opt.edge !== false && h > 2) {
    // bevels: a bright lip on the two front top edges and the lit vertical corner, contact shadow along the base
    ctx.strokeStyle = 'rgba(255,250,240,.42)'; ctx.lineWidth = 0.75; ctx.beginPath(); ctx.moveTo(top[3][0], top[3][1]); ctx.lineTo(top[2][0], top[2][1]); ctx.lineTo(top[1][0], top[1][1]); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,246,230,.2)'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(fr[0] - 0.3, fr[1] - 1); ctx.lineTo(top[2][0] - 0.3, top[2][1] + 0.6); ctx.stroke();
    ctx.strokeStyle = 'rgba(' + PAL.ao + ',.42)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(bl[0], bl[1]); ctx.lineTo(fr[0], fr[1]); ctx.lineTo(br[0], br[1]); ctx.stroke();
  }
  if (ARTV.lod > 0.95 && opt.seams) {
    // panel lines with a light edge beside each dark seam
    for (const [col2, dx] of [['rgba(20,12,10,.2)', 0], ['rgba(255,246,232,.12)', 0.7]]) {
      ctx.strokeStyle = col2; ctx.lineWidth = 0.6; ctx.beginPath();
      for (let k = 1; k <= opt.seams; k++) { const f = k / (opt.seams + 1), a = P(x + w * f, y + d, z), b2 = P(x + w, y + d * f, z); ctx.moveTo(a[0] + dx, a[1] - 1); ctx.lineTo(a[0] + dx, a[1] - h + 1); ctx.moveTo(b2[0] + dx, b2[1] - 1); ctx.lineTo(b2[0] + dx, b2[1] - h + 1); }
      ctx.stroke();
    }
    if (ARTV.lod > 1.3 && w * d > 0.5) { // rivet-row greebles on the roof edge
      ctx.fillStyle = 'rgba(20,12,10,.25)'; const n = Math.max(2, Math.round((w + d) * 2.2));
      for (let k = 1; k < n; k++) { const f = k / n, a = P(x + w * f, y + d - 0.07, z + h); ctx.fillRect(a[0] - 0.5, a[1] - 0.3, 1, 0.8); }
    }
  }
  if (opt.win && ARTV.lod > 0.75) windows(ctx, x, y, w, d, z, h, opt.win);
  if (opt.band) { const a = P(x, y + d, z + h * opt.band[0]), b2 = P(x + w, y + d, z + h * opt.band[0]), c2 = P(x + w, y, z + h * opt.band[0]); ctx.strokeStyle = opt.band[1]; ctx.lineWidth = opt.band[2] || 2; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b2[0], b2[1]); ctx.lineTo(c2[0], c2[1]); ctx.stroke(); }
  if (opt.door && ARTV.lod > 0.6) { const f = opt.door, a = P(x + w * f - 0.12, y + d, z), b2 = P(x + w * f + 0.12, y + d, z), dh = Math.min(h - 1, 7); poly(ctx, [a, b2, [b2[0], b2[1] - dh], [a[0], a[1] - dh]], TONE.ink3); if (ARTV.lod > 1) { ctx.fillStyle = ARTV.lit ? 'rgba(' + PAL.emit.window + ',.95)' : 'rgba(255,190,110,.75)'; ctx.fillRect(a[0] + 1, a[1] - dh - 1.6, b2[0] - a[0] - 2, 1); } }
  return top;
}
// a row of windows on both visible faces; they glow at night
function windows(ctx, x, y, w, d, z, h, o) {
  const n = o.n || 3, hy = z + h * (o.at || 0.55), wh = o.h || 3, lit = ARTV.lit;
  ctx.fillStyle = lit ? 'rgba(' + PAL.emit.window + ',.97)' : MAT.glassDk;
  for (let k = 0; k < n; k++) {
    const f = (k + 0.5) / n, a = P(x + w * f - 0.06, y + d, hy), b2 = P(x + w * f + 0.06, y + d, hy); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b2[0], b2[1]); ctx.lineTo(b2[0], b2[1] - wh); ctx.lineTo(a[0], a[1] - wh); ctx.fill();
    if (lit && ARTV.emit) ARTV.emit.push([a[0], a[1] - wh, b2[0] - a[0], wh, b2[1] - a[1]]);
    if (o.both !== false) { const c1 = P(x + w, y + d * f - 0.06, hy), c2 = P(x + w, y + d * f + 0.06, hy); ctx.beginPath(); ctx.moveTo(c1[0], c1[1]); ctx.lineTo(c2[0], c2[1]); ctx.lineTo(c2[0], c2[1] - wh); ctx.lineTo(c1[0], c1[1] - wh); ctx.fill(); if (lit && ARTV.emit) ARTV.emit.push([c1[0], c1[1] - wh, c2[0] - c1[0], wh, c2[1] - c1[1]]); }
  }
  // by day the glass reflects the sky in its upper third
  if (!lit && ARTV.lod > 1.05) { ctx.fillStyle = 'rgba(176,214,240,.5)'; for (let k = 0; k < n; k++) { const f = (k + 0.5) / n, a = P(x + w * f - 0.06, y + d, hy), b2 = P(x + w * f + 0.06, y + d, hy); ctx.beginPath(); ctx.moveTo(a[0], a[1] - wh); ctx.lineTo(b2[0], b2[1] - wh); ctx.lineTo(b2[0], b2[1] - wh * 0.62); ctx.lineTo(a[0], a[1] - wh * 0.62); ctx.fill(); } }
}
// cylinder centred at tile point (cx, cy), radius r in tiles; bands are rings at fractions of the height
function cyl(ctx, cx, cy, r, z, h, col, topCol, bands) {
  const x = isoX(cx, cy), y0 = isoY(cx, cy, z), y1 = y0 - h, rx = r * TW * 0.707, ry = r * TH * 0.707;
  // a metal body: lit flank, a crisp specular stripe, a cool reflected-light core and a dark terminator
  const g = ctx.createLinearGradient(x - rx, 0, x + rx, 0);
  g.addColorStop(0, shade(col, -0.12)); g.addColorStop(0.2, shade(col, 0.12)); g.addColorStop(0.3, shade(col, 0.36)); g.addColorStop(0.38, shade(col, 0.14));
  g.addColorStop(0.72, shade(col, -0.16)); g.addColorStop(0.92, shade(col, -0.46)); g.addColorStop(1, shade(col, -0.36));
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y0, rx, ry, 0, 0, Math.PI); ctx.lineTo(x - rx, y1); ctx.ellipse(x, y1, rx, ry, 0, Math.PI, 0, true); ctx.closePath(); ctx.fill();
  if (ARTV.lod > 0.6 && h > 4) { // contact shadow at the foot of the wall
    const ao = ctx.createLinearGradient(0, y0 + ry - Math.min(h, 8), 0, y0 + ry); ao.addColorStop(0, 'rgba(' + PAL.ao + ',0)'); ao.addColorStop(1, 'rgba(' + PAL.ao + ',.32)');
    ctx.fillStyle = ao; ctx.beginPath(); ctx.ellipse(x, y0, rx, ry, 0, 0, Math.PI); ctx.lineTo(x - rx, y0 - Math.min(h, 8)); ctx.ellipse(x, y0 - Math.min(h, 8), rx, ry, 0, Math.PI, 0, true); ctx.closePath(); ctx.fill();
  }
  if (bands && ARTV.lod > 0.9) { ctx.lineWidth = 0.8; for (const f of bands) { ctx.strokeStyle = 'rgba(20,12,10,.26)'; ctx.beginPath(); ctx.ellipse(x, y0 - h * f, rx, ry, 0, 0, Math.PI); ctx.stroke(); ctx.strokeStyle = 'rgba(255,248,236,.16)'; ctx.beginPath(); ctx.ellipse(x, y0 - h * f - 0.8, rx, ry, 0, 0.2, Math.PI * 0.75); ctx.stroke(); } }
  ctx.fillStyle = topCol || shade(col, 0.24); ctx.beginPath(); ctx.ellipse(x, y1, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(20,12,10,.3)'; ctx.lineWidth = 0.6; ctx.stroke();
  if (ARTV.lod > 0.85) {
    ctx.strokeStyle = 'rgba(255,252,244,.5)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.ellipse(x, y1, rx, ry, 0, Math.PI * 0.12, Math.PI * 0.88); ctx.stroke();
    if (rx > 6) { ctx.strokeStyle = 'rgba(20,12,10,.14)'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.ellipse(x, y1, rx * 0.82, ry * 0.82, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke(); }
  }
  return [x, y1];
}
function sphere(ctx, cx, cy, r, z, col) {
  const x = isoX(cx, cy), y = isoY(cx, cy, z) - r * 22, rr = r * 24;
  const g = ctx.createRadialGradient(x - rr * 0.38, y - rr * 0.42, rr * 0.05, x, y, rr);
  g.addColorStop(0, shade(col, 0.7)); g.addColorStop(0.18, shade(col, 0.3)); g.addColorStop(0.6, col); g.addColorStop(0.92, shade(col, -0.5)); g.addColorStop(1, shade(col, -0.32));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill();
  if (ARTV.lod > 0.9) {
    ctx.strokeStyle = 'rgba(20,12,10,.2)'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.ellipse(x, y, rr, rr * 0.28, 0, 0, Math.PI); ctx.stroke();
    // warm light bounced up from the ground on the underside, and a hard specular glint
    ctx.strokeStyle = 'rgba(255,190,140,.28)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, rr - 0.8, Math.PI * 0.2, Math.PI * 0.75); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.ellipse(x - rr * 0.4, y - rr * 0.45, rr * 0.16, rr * 0.1, -0.6, 0, 7); ctx.fill();
  }
  return [x, y - rr];
}
// a dome cap on a cylinder-like base: radius r tiles, height h px
function domeCap(ctx, cx, cy, r, z, h, col) {
  const x = isoX(cx, cy), y0 = isoY(cx, cy, z), rx = r * TW * 0.707, ry = r * TH * 0.707;
  const g = ctx.createRadialGradient(x - rx * 0.4, y0 - h * 0.8, 1, x, y0 - h * 0.3, rx * 1.2); g.addColorStop(0, shade(col, 0.4)); g.addColorStop(0.6, col); g.addColorStop(1, shade(col, -0.4));
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y0, rx, ry, 0, 0, Math.PI); ctx.bezierCurveTo(x - rx, y0 - h * 1.33, x + rx, y0 - h * 1.33, x + rx, y0); ctx.fill();
  if (ARTV.lod > 0.9) { ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x, y0 - h * 0.35, rx * 0.7, h * 0.62, 0, Math.PI * 1.18, Math.PI * 1.42); ctx.stroke(); }
  return [x, y0 - h];
}
function pole(ctx, cx, cy, z, h, col, w) { const x = isoX(cx, cy), y = isoY(cx, cy, z); ctx.strokeStyle = col; ctx.lineWidth = w || 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - h); ctx.stroke(); return [x, y - h]; }
// a polyline through tile-space points [x, y, z]
function pipe(ctx, pts, col, w) { ctx.strokeStyle = col; ctx.lineWidth = w || 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach((q, i) => { const p = P(q[0], q[1], q[2]); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); ctx.stroke(); ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; if (ARTV.lod > 1.1 && w >= 2) { ctx.strokeStyle = 'rgba(255,250,240,.28)'; ctx.lineWidth = w * 0.35; ctx.beginPath(); pts.forEach((q, i) => { const p = P(q[0], q[1], q[2]); i ? ctx.lineTo(p[0], p[1] - w * 0.25) : ctx.moveTo(p[0], p[1] - w * 0.25); }); ctx.stroke(); } }
// a lattice tower between ground and height h, w px wide at the base
function lattice(ctx, px, py, h, w, col, rungs) {
  ctx.strokeStyle = col; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(px - w, py); ctx.lineTo(px - w * 0.3, py - h); ctx.moveTo(px + w, py); ctx.lineTo(px + w * 0.3, py - h); ctx.stroke();
  if (ARTV.lod < 0.6) return; ctx.lineWidth = 0.8; ctx.beginPath(); const n = rungs || 5;
  for (let k = 0; k < n; k++) { const f0 = k / n, f1 = (k + 1) / n, w0 = w * (1 - 0.7 * f0), w1 = w * (1 - 0.7 * f1); ctx.moveTo(px - w0, py - h * f0); ctx.lineTo(px + w0, py - h * f0); if (ARTV.lod > 0.95) { ctx.moveTo(px - w0, py - h * f0); ctx.lineTo(px + w1, py - h * f1); } }
  ctx.stroke();
}
// a blinking lamp with a small halo
function light(ctx, x, y, col, t, r) { const on = Math.sin(t * 3 + x * 0.1) > 0.2; if (!on) return; if (ARTV.lights && col[0] === '#') ARTV.lights.push([x, y, (r || 1.6) * 5, col]); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r || 1.6, 0, Math.PI * 2); ctx.fill(); if (ARTV.lod > 0.9) { ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.arc(x, y, (r || 1.6) * 2.6, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; } }
// rising steam or dust puffs from a vent
function steam(ctx, x, y, t, seed, col, amt) {
  if (ARTV.lod < 0.55) return;
  const c0 = col || '235,230,225';
  for (let k = 0; k < 3; k++) { const ph = (t * 0.32 + k / 3 + seed * 0.137) % 1, a = (amt || 1) * 0.38 * (1 - ph); ctx.fillStyle = 'rgba(' + c0 + ',' + a.toFixed(3) + ')'; ctx.beginPath(); ctx.arc(x + Math.sin(ph * 3 + seed) * 4 + ph * 7, y - ph * 24, 2.2 + ph * 6.5, 0, Math.PI * 2); ctx.fill(); }
}
// concrete pad with a raised edge and hazard corners at close zoom
function pad(ctx, x, y, s, z, col) {
  const c0 = col || MAT.pad, q = [P(x + 0.08, y + 0.08, z), P(x + s - 0.08, y + 0.08, z), P(x + s - 0.08, y + s - 0.08, z), P(x + 0.08, y + s - 0.08, z)];
  // a soft ambient-occlusion skirt where the slab sits in the dust
  if (ARTV.lod > 0.5) { ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(' + PAL.ao + ',.16)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1] + 1.5); for (let i = 1; i < 4; i++) ctx.lineTo(q[i][0], q[i][1] + 1.5); ctx.closePath(); ctx.stroke(); ctx.lineJoin = 'miter'; }
  poly(ctx, [P(x + 0.08, y + s - 0.08, z), P(x + s - 0.08, y + s - 0.08, z), P(x + s - 0.08, y + s - 0.08, z - 2.4), P(x + 0.08, y + s - 0.08, z - 2.4)], shade(c0, -0.3));
  poly(ctx, [P(x + s - 0.08, y + 0.08, z), P(x + s - 0.08, y + s - 0.08, z), P(x + s - 0.08, y + s - 0.08, z - 2.4), P(x + s - 0.08, y + 0.08, z - 2.4)], shade(c0, -0.5));
  const g = ctx.createLinearGradient(q[0][0], q[0][1], q[2][0], q[2][1]); g.addColorStop(0, shade(c0, 0.1)); g.addColorStop(1, shade(c0, -0.08));
  poly(ctx, q, g, 'rgba(20,12,10,.34)', 0.7);
  if (ARTV.lod > 0.7) { ctx.strokeStyle = 'rgba(255,244,228,.22)'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(q[3][0], q[3][1] - 0.4); ctx.lineTo(q[2][0], q[2][1] - 0.4); ctx.lineTo(q[1][0], q[1][1] - 0.4); ctx.stroke(); }
  if (ARTV.lod > 1.05) {
    const inn = [P(x + 0.2, y + 0.2, z), P(x + s - 0.2, y + 0.2, z), P(x + s - 0.2, y + s - 0.2, z), P(x + 0.2, y + s - 0.2, z)]; poly(ctx, inn, null, 'rgba(255,240,220,.1)', 0.7);
    ctx.strokeStyle = 'rgba(0,0,0,.12)'; ctx.lineWidth = 0.6; ctx.beginPath(); for (let k = 1; k < s; k++) { const a = P(x + k, y + 0.1, z), b = P(x + k, y + s - 0.1, z), c2 = P(x + 0.1, y + k, z), d = P(x + s - 0.1, y + k, z); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.moveTo(c2[0], c2[1]); ctx.lineTo(d[0], d[1]); } ctx.stroke();
    ctx.strokeStyle = 'rgba(244,168,58,.8)'; ctx.lineWidth = 1.2; ctx.setLineDash([2.5, 2.5]); ctx.beginPath(); const e0 = P(x + 0.14, y + s - 0.14, z), e1 = P(x + 0.6, y + s - 0.14, z), e2 = P(x + s - 0.14, y + s - 0.6, z), e3 = P(x + s - 0.14, y + s - 0.14, z);
    ctx.moveTo(e0[0], e0[1]); ctx.lineTo(e1[0], e1[1]); ctx.moveTo(e2[0], e2[1]); ctx.lineTo(e3[0], e3[1]); ctx.stroke(); ctx.setLineDash([]);
  }
}
// a turning fan seen from above, inside a ring
function fan(ctx, px, py, r, a) { ctx.fillStyle = TONE.ink3; ctx.beginPath(); ctx.ellipse(px, py, r, r * 0.5, 0, 0, Math.PI * 2); ctx.fill(); if (ARTV.lod < 0.8) return; ctx.strokeStyle = MAT.frame2; ctx.lineWidth = 1.4; ctx.beginPath(); for (let k = 0; k < 3; k++) { const b2 = a + k * 2.094; ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(b2) * r * 0.85, py + Math.sin(b2) * r * 0.42); } ctx.stroke(); }
// a glowing ellipse (crystals, pools, coils)
function glow(ctx, x, y, r, col, a) { const g = ctx.createRadialGradient(x, y, 0.5, x, y, r); g.addColorStop(0, 'rgba(' + col + ',' + a + ')'); g.addColorStop(1, 'rgba(' + col + ',0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
// a faceted crystal standing at p, h tall
function crystal(ctx, p, h, w, col, lean) { const l = lean || 0; poly(ctx, [[p[0] - w, p[1]], [p[0] - w * 0.6 + l, p[1] - h * 0.8], [p[0] + l, p[1] - h], [p[0], p[1] + w * 0.3]], shade(col, 0.25)); poly(ctx, [[p[0] + w, p[1]], [p[0] + w * 0.6 + l, p[1] - h * 0.8], [p[0] + l, p[1] - h], [p[0], p[1] + w * 0.3]], shade(col, -0.3)); }
// a headframe wheel (static spokes; the turning part is drawn by the anim layer)
function wheel(ctx, x, y, r, a, col) { ctx.strokeStyle = col || MAT.hull; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); ctx.beginPath(); for (let k = 0; k < 3; k++) { const b2 = a + k * Math.PI / 3; ctx.moveTo(x + Math.cos(b2) * r, y + Math.sin(b2) * r); ctx.lineTo(x - Math.cos(b2) * r, y - Math.sin(b2) * r); } ctx.stroke(); }
// ---------- 2.3 detail primitives: railings, ladders, louvres, roof units, stacks, conveyors, hazard edges, lit glass ----------
// a railing along tile-space points at height z: thin posts and a top rail with a lit edge
function railing(ctx, pts, z, h, col) {
  if (ARTV.lod < 0.8) return; const H = h || 3.4;
  ctx.strokeStyle = col || MAT.steel2; ctx.lineWidth = 0.6; ctx.beginPath();
  for (let i = 0; i < pts.length; i++) { const a = P(pts[i][0], pts[i][1], z); ctx.moveTo(a[0], a[1]); ctx.lineTo(a[0], a[1] - H); if (i) { const b = P(pts[i - 1][0], pts[i - 1][1], z); const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; ctx.moveTo(m[0], m[1]); ctx.lineTo(m[0], m[1] - H); } }
  ctx.stroke(); ctx.lineWidth = 0.8; ctx.beginPath(); pts.forEach((q, i) => { const a = P(q[0], q[1], z + H); i ? ctx.lineTo(a[0], a[1]) : ctx.moveTo(a[0], a[1]); }); ctx.stroke();
}
// a ring railing round the top of a cylinder (front half only)
function ringRail(ctx, x, y, rx, ry) {
  if (ARTV.lod < 0.85) return; ctx.strokeStyle = MAT.steel2; ctx.lineWidth = 0.6; ctx.beginPath();
  for (let k = 0; k <= 6; k++) { const a = Math.PI * k / 6, px = x + Math.cos(a) * rx, py = y + Math.sin(a) * ry; ctx.moveTo(px, py); ctx.lineTo(px, py - 3.4); }
  ctx.stroke(); ctx.lineWidth = 0.8; ctx.beginPath(); ctx.ellipse(x, y - 3.4, rx, ry, 0, 0, Math.PI); ctx.stroke();
}
// a ladder in screen space from (px, py) up h px, with a safety cage close up
function ladder(ctx, px, py, h, cage) {
  if (ARTV.lod < 0.9) return; ctx.strokeStyle = hexA(MAT.iron, 0.8); ctx.lineWidth = 0.7; ctx.beginPath();
  ctx.moveTo(px - 1.6, py); ctx.lineTo(px - 1.6, py - h); ctx.moveTo(px + 1.6, py); ctx.lineTo(px + 1.6, py - h);
  for (let k = 2.5; k < h; k += 2.6) { ctx.moveTo(px - 1.6, py - k); ctx.lineTo(px + 1.6, py - k); }
  if (cage && ARTV.lod > 1.2) for (let k = 8; k < h; k += 5) { ctx.moveTo(px - 2.2, py - k); ctx.quadraticCurveTo(px, py - k + 2.4, px + 2.2, py - k); }
  ctx.stroke();
}
// louvred vents on the front-left face of a box (x..x+w along y+d), from height z0 to z0+h
function louvre(ctx, x, y, w, d, z0, h, n) {
  if (ARTV.lod < 0.85) return; const a = P(x, y + d, z0), b = P(x + w, y + d, z0);
  poly(ctx, [a, b, [b[0], b[1] - h], [a[0], a[1] - h]], hexA(MAT.iron, 0.75));
  ctx.strokeStyle = 'rgba(255,246,232,.22)'; ctx.lineWidth = 0.6; ctx.beginPath();
  for (let k = 1; k < (n || 4); k++) { const f = k / (n || 4); ctx.moveTo(a[0] + 0.5, a[1] - h * f); ctx.lineTo(b[0] - 0.5, b[1] - h * f); } ctx.stroke();
}
// a rooftop air handler: a small box with a fan grille on top
function roofUnit(ctx, x, y, z, w, col) {
  const s0 = w || 0.42; box(ctx, x, y, s0, s0, z, 4, col || MAT.steel, { edge: ARTV.lod > 1 });
  if (ARTV.lod > 0.8) { const f = P(x + s0 / 2, y + s0 / 2, z + 4); ctx.fillStyle = MAT.iron; ctx.beginPath(); ctx.ellipse(f[0], f[1], s0 * 13, s0 * 6.5, 0, 0, 7); ctx.fill(); if (ARTV.lod > 1.1) { ctx.strokeStyle = hexA(MAT.steel, 0.7); ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(f[0] - s0 * 12, f[1]); ctx.lineTo(f[0] + s0 * 12, f[1]); ctx.moveTo(f[0], f[1] - s0 * 6); ctx.lineTo(f[0], f[1] + s0 * 6); ctx.stroke(); } }
}
// an exhaust stack with signal bands near the top and a dark mouth
function stack(ctx, cx, cy, z, h, r) {
  const tp = cyl(ctx, cx, cy, r, z, h, MAT.steel, MAT.iron, [0.35]);
  if (ARTV.lod > 0.7) { const rx = r * TW * 0.707, ry = r * TH * 0.707; for (const [f, col] of [[0.82, ORANGE], [0.9, MAT.hull]]) { const yy = tp[1] + h * (1 - f); ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.2, h * 0.06); ctx.beginPath(); ctx.ellipse(tp[0], yy, rx, ry, 0, 0, Math.PI); ctx.stroke(); } }
  return tp;
}
// an inclined conveyor between two tile-space points [x, y, z]: a belt on a truss
function conveyor(ctx, a3, b3, w, gz) {
  const a = P(a3[0], a3[1], a3[2]), b = P(b3[0], b3[1], b3[2]), W2 = w || 3, g = gz === undefined ? Math.min(a3[2], b3[2]) : gz;
  if (ARTV.lod > 0.8) { ctx.strokeStyle = hexA(MAT.steel2, 0.9); ctx.lineWidth = 0.8; ctx.beginPath(); for (let k = 1; k < 4; k++) { const f = k / 4, tx = a3[0] + (b3[0] - a3[0]) * f, ty = a3[1] + (b3[1] - a3[1]) * f, m = P(tx, ty, a3[2] + (b3[2] - a3[2]) * f), g0 = P(tx, ty, g); ctx.moveTo(m[0], m[1]); ctx.lineTo(g0[0], g0[1]); } ctx.stroke(); }
  ctx.lineCap = 'round'; ctx.strokeStyle = MAT.iron; ctx.lineWidth = W2; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  ctx.strokeStyle = hexA(MAT.steel, 0.85); ctx.lineWidth = W2 * 0.45; ctx.beginPath(); ctx.moveTo(a[0], a[1] - W2 * 0.3); ctx.lineTo(b[0], b[1] - W2 * 0.3); ctx.stroke(); ctx.lineCap = 'butt';
}
// yellow and black hazard striping along a screen-space edge
function hazardEdge(ctx, a, b, w) {
  if (ARTV.lod < 1) return; ctx.lineWidth = w || 1.4; ctx.strokeStyle = MAT.hazard; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  ctx.strokeStyle = MAT.iron; ctx.setLineDash([2, 2]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]);
}
// a pane of glass in screen space (a parallelogram: top-left corner, width, height, skew); it reflects the sky by day and
// is recorded as a lit window for the night pass when the building has power
function litGlass(ctx, ex, ey, ew, eh, sk, dayCol, soft) {
  if (ARTV.lit) { ctx.fillStyle = 'rgba(' + PAL.emit.window + (soft ? ',.5)' : ',.92)'); if (ARTV.emit && !soft) ARTV.emit.push([ex, ey, ew, eh, sk]); }
  else ctx.fillStyle = dayCol || MAT.glassDk;
  ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex + ew, ey + sk); ctx.lineTo(ex + ew, ey + sk + eh); ctx.lineTo(ex, ey + eh); ctx.closePath(); ctx.fill();
  if (!ARTV.lit && ARTV.lod > 1.05) { ctx.fillStyle = 'rgba(176,214,240,.4)'; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex + ew, ey + sk); ctx.lineTo(ex + ew, ey + sk + eh * 0.35); ctx.lineTo(ex, ey + eh * 0.35); ctx.closePath(); ctx.fill(); }
}
// which of n versions of a building stands here: fixed by the tile, so it never changes
const vary = (b, n) => (b && b.x !== undefined ? ((b.x * 73856093) ^ (b.y * 19349663) ^ (b.x * b.y * 83492791)) >>> 4 : 0) % n;
const isOn = (b, g) => !!(g && g.on && b && (b._out > 0 || b._act > 0 || (b._out === undefined && b._act === undefined)));

// ---------- the building catalogue ----------
const HUB_PADS = [[0.58, 1.42], [1.42, 0.58], [1.42, 1.42]];
const ART = {
  lander: { top: 92,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.pad2);
      for (const [a, b] of [[0.4, 0.4], [2.6, 0.4], [0.4, 2.6], [2.6, 2.6]]) { const p0 = P(x + a, y + b, z), p1 = P(x + 1.5 + (a - 1.5) * 0.45, y + 1.5 + (b - 1.5) * 0.45, z + 22); c.strokeStyle = TONE.stone3; c.lineWidth = 2.4; c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.stroke(); c.fillStyle = MAT.dark; c.beginPath(); c.ellipse(p0[0], p0[1], 5, 2.5, 0, 0, 7); c.fill(); }
      cyl(c, x + 1.5, y + 1.5, 0.98, z + 12, 22, HULL, null, [0.3, 0.75]);
      if (ARTV.lod > 0.8) for (let k = 0; k < 5; k++) { const a = Math.PI * (0.12 + k * 0.19), w = P(x + 1.5 + Math.cos(a) * 0.98, y + 1.5 + Math.sin(a) * 0.98, z + 24); c.fillStyle = ARTV.lit ? 'rgba(255,214,140,.95)' : TONE.blue6; c.fillRect(w[0] - 2.5, w[1] - 3, 5, 3.2); if (ARTV.lit && ARTV.emit) ARTV.emit.push([w[0] - 2.5, w[1] - 3, 5, 3.2, 0]); }
      cyl(c, x + 1.5, y + 1.5, 0.62, z + 34, 13, HULL2, MAT.hull, [0.5]);
      const tp = cyl(c, x + 1.5, y + 1.5, 0.24, z + 47, 9, ORANGE);
      if (ARTV.lod > 0.9) { c.strokeStyle = TONE.sand7; c.lineWidth = 1; c.beginPath(); c.moveTo(tp[0] + 6, tp[1]); c.lineTo(tp[0] + 10, tp[1] - 12); c.stroke(); }
      const hatch = P(x + 1.9, y + 2.45, z + 12); c.fillStyle = MAT.iron; c.fillRect(hatch[0] - 4, hatch[1] - 9, 8, 9); c.fillStyle = 'rgba(255,200,120,.7)'; c.fillRect(hatch[0] - 3, hatch[1] - 8, 6, 1.2);
      // a ramp down to the pad
      poly(c, [P(x + 1.75, y + 2.45, z + 12), P(x + 2.05, y + 2.45, z + 12), P(x + 2.05, y + 2.95, z + 1), P(x + 1.75, y + 2.95, z + 1)], MAT.concrete);
    },
    a(c, x, y, s, z, t) { const tp = P(x + 1.5, y + 1.5, z + 56); if (ARTV.lod > 0.9) { c.fillStyle = MAT.hull; c.beginPath(); c.ellipse(tp[0] + 10, tp[1] - 13, 4 + Math.cos(t * 0.5), 2, 0.4, 0, 7); c.fill(); } light(c, tp[0], tp[1] - 2, PAL.lamp.red, t, 2.2); } },
  hub: { top: 70,
    // a low hangar deck with three drone pads on its roof, a two-storey control cab on the back corner and a dish mast
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.pad2);
      box(c, x + 0.16, y + 0.16, 1.68, 1.68, z, 7, MAT.panel, { seams: 3, band: [0.82, hexA(ORANGE, 0.85), 1.4], door: 0.62, win: { n: 3, at: 0.42, h: 1.8 } });
      if (ARTV.lod > 0.9) hazardEdge(c, P(x + 0.16, y + 1.84, z + 7), P(x + 1.84, y + 1.84, z + 7), 1.2);
      for (const [a, b] of HUB_PADS) {
        const p = P(x + a, y + b, z + 7.2); c.fillStyle = MAT.iron; c.beginPath(); c.ellipse(p[0], p[1], 8, 4, 0, 0, 7); c.fill();
        if (ARTV.lod > 0.8) { c.strokeStyle = hexA(MAT.hazard, 0.85); c.lineWidth = 0.9; c.setLineDash([2.2, 1.8]); c.beginPath(); c.ellipse(p[0], p[1], 6.6, 3.3, 0, 0, 7); c.stroke(); c.setLineDash([]); c.fillStyle = hexA(MAT.hull, 0.55); c.fillRect(p[0] - 2.4, p[1] - 0.5, 4.8, 1); c.fillRect(p[0] - 0.5, p[1] - 1.4, 1, 2.8); }
      }
      // the control cab: lit windows on both faces, a railed roof, an antenna mast with the dish
      box(c, x + 0.24, y + 0.24, 0.62, 0.62, z + 7, 11, MAT.hull, { seams: 1, win: { n: 2, at: 0.55, h: 2.6 }, band: [0.12, hexA(TEAL, 0.9), 1.2] });
      railing(c, [[x + 0.24, y + 0.86], [x + 0.86, y + 0.86], [x + 0.86, y + 0.24]], z + 18, 2.6);
      roofUnit(c, x + 0.3, y + 0.3, z + 18, 0.26);
      pole(c, x + 0.62, y + 0.62, z + 18, 14, MAT.steel2, 1.4);
      if (ARTV.lod > 0.9) { const m = P(x + 0.62, y + 0.62, z + 18); c.strokeStyle = hexA(MAT.steel2, 0.8); c.lineWidth = 0.5; c.beginPath(); c.moveTo(m[0] - 6, m[1] + 3); c.lineTo(m[0], m[1] - 12); c.lineTo(m[0] + 6, m[1] + 3); c.stroke(); }
      // a charging rack on the right face
      if (ARTV.lod > 0.8) for (let k = 0; k < 3; k++) { const q = P(x + 1.84, y + 0.42 + k * 0.4, z + 2); c.fillStyle = MAT.iron; c.fillRect(q[0] - 1, q[1] - 4, 3, 4); c.fillStyle = hexA(PAL.ui.good, 0.9); c.fillRect(q[0], q[1] - 3.4, 1.2, 1.2); }
    },
    a(c, x, y, s, z, t) {
      if (ARTV.lod > 0.6) for (const [a, b] of HUB_PADS) { const p = P(x + a, y + b, z + 7.2); c.strokeStyle = 'rgba(' + PAL.emit.cyan + ',' + (0.5 + 0.4 * Math.sin(t * 2 + a * 3 + b)).toFixed(2) + ')'; c.lineWidth = 0.9; c.beginPath(); c.ellipse(p[0], p[1], 8, 4, 0, 0, 7); c.stroke(); }
      const d = P(x + 0.62, y + 0.62, z + 30); c.save(); c.translate(d[0], d[1]); c.rotate(Math.sin(t * 0.4) * 0.6); c.fillStyle = MAT.hull; c.beginPath(); c.ellipse(0, 0, 7, 3, 0, 0, 7); c.fill(); c.strokeStyle = MAT.steel2; c.lineWidth = 0.8; c.stroke(); c.fillStyle = MAT.steel2; c.fillRect(-0.6, -4, 1.2, 4); c.restore();
      const tp = P(x + 0.62, y + 0.62, z + 33); light(c, tp[0], tp[1] - 1, PAL.lamp.cyan, t, 2);
    } },
  depot: { top: 60,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z);
      // a pallet rack along the back edge, crates in front
      for (const a of [0.15, 1.85]) pole(c, x + a, y + 0.15, z, 22, TONE.stone3, 1.6);
      if (ARTV.lod > 0.7) { const r0 = P(x + 0.15, y + 0.15, z + 21), r1 = P(x + 1.85, y + 0.15, z + 21), r2 = P(x + 0.15, y + 0.15, z + 11), r3 = P(x + 1.85, y + 0.15, z + 11); c.strokeStyle = ORANGE; c.lineWidth = 1.4; c.beginPath(); c.moveTo(r0[0], r0[1]); c.lineTo(r1[0], r1[1]); c.moveTo(r2[0], r2[1]); c.lineTo(r3[0], r3[1]); c.stroke(); }
      const crate = (a, b, h, col, hh) => { box(c, x + a, y + b, 0.7, 0.7, z + (hh || 0), h, col, { seams: 1 }); if (ARTV.lod > 1) { const m1 = P(x + a + 0.35, y + b + 0.7, z + (hh || 0)), m2 = P(x + a + 0.7, y + b + 0.35, z + (hh || 0)); c.strokeStyle = 'rgba(30,22,16,.45)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(m1[0], m1[1]); c.lineTo(m1[0], m1[1] - h); c.moveTo(m2[0], m2[1]); c.lineTo(m2[0], m2[1] - h); c.stroke(); } };
      crate(0.25, 0.2, 9, MAT.crateB); crate(1.05, 0.2, 9, MAT.crateA); crate(1.05, 0.2, 8, MAT.crateC, 9); crate(0.2, 1.05, 9, MAT.crateD); crate(1.08, 1.1, 7, MAT.crateC);
      cyl(c, x + 0.62, y + 0.9, 0.16, z, 9, TONE.teal3); cyl(c, x + 0.85, y + 1.1, 0.16, z, 9, TONE.teal3);
    } },
  mast: { top: 74,
    s(c, x, y, s, z) { const b = P(x + 0.5, y + 0.5, z); c.fillStyle = MAT.dark; c.beginPath(); c.ellipse(b[0], b[1], 8, 4, 0, 0, 7); c.fill(); lattice(c, b[0], b[1], 54, 6, MAT.hull2, 6); box(c, x + 0.62, y + 0.3, 0.3, 0.3, z, 5, MAT.concrete, { edge: false }); },
    a(c, x, y, s, z, t) { const b = P(x + 0.5, y + 0.5, z), a = t * 0.6; c.fillStyle = MAT.hull; c.beginPath(); c.ellipse(b[0] + Math.cos(a) * 3, b[1] - 50, 8, 4, Math.cos(a) * 0.4, 0, Math.PI * 2); c.fill(); c.strokeStyle = MAT.concrete; c.lineWidth = 0.8; c.stroke(); light(c, b[0], b[1] - 57, TONE.red4, t, 2); } },
  assembler: { top: 64,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z);
      // an open hangar: back wall, side wall, roof beams, and a drone on its cradle
      box(c, x + 0.15, y + 0.15, 1.7, 0.25, z, 18, TONE.sand11, { seams: 3 }); box(c, x + 0.15, y + 0.4, 0.25, 1.4, z, 18, MAT.hull2, { seams: 2, win: { n: 3, at: 0.72, h: 2.2, both: false } });
      box(c, x + 0.9, y + 0.9, 0.6, 0.6, z, 3, MAT.pad2); const d0 = P(x + 1.2, y + 1.2, z + 7); c.fillStyle = TONE.sand17; c.beginPath(); c.ellipse(d0[0], d0[1], 7, 3.2, 0, 0, 7); c.fill(); c.fillStyle = TONE.teal4; c.beginPath(); c.ellipse(d0[0], d0[1] - 1, 3, 1.4, 0, 0, 7); c.fill();
      for (const [a, b] of [[0.2, 1.8], [1.8, 0.2], [1.8, 1.8]]) pole(c, x + a, y + b, z, 20, MAT.concrete, 1.6);
      const g1 = P(x + 0.2, y + 1.8, z + 20), g2 = P(x + 1.8, y + 1.8, z + 20), g3 = P(x + 1.8, y + 0.2, z + 20), g0 = P(x + 0.2, y + 0.2, z + 20); c.strokeStyle = ORANGE; c.lineWidth = 2.2; c.beginPath(); c.moveTo(g0[0], g0[1]); c.lineTo(g3[0], g3[1]); c.lineTo(g2[0], g2[1]); c.lineTo(g1[0], g1[1]); c.lineTo(g0[0], g0[1]); c.stroke();
    },
    a(c, x, y, s, z, t, b, g) { const k = isOn(b, g) ? (Math.sin(t * 0.9) + 1) / 2 : 0.5, a0 = P(x + 0.2 + k * 1.6, y + 0.2, z + 20), a1 = P(x + 0.2 + k * 1.6, y + 1.8, z + 20); c.strokeStyle = PAL.lamp.gold; c.lineWidth = 2; c.beginPath(); c.moveTo(a0[0], a0[1]); c.lineTo(a1[0], a1[1]); c.stroke(); const hk = P(x + 0.2 + k * 1.6, y + 1.2, z + 20); c.strokeStyle = MAT.iron; c.lineWidth = 0.8; c.beginPath(); c.moveTo(hk[0], hk[1]); c.lineTo(hk[0], hk[1] + 9); c.stroke(); if (isOn(b, g) && ARTV.lod > 0.8 && Math.sin(t * 13) > 0.3) { const w = P(x + 1.2, y + 1.2, z + 9); c.fillStyle = MAT.iceTop; c.beginPath(); c.arc(w[0] + 4, w[1] - 2, 1.6, 0, 7); c.fill(); glow(c, w[0] + 4, w[1] - 2, 7, '160,220,255', 0.5); } } },
  heater: { top: 48,
    s(c, x, y, s, z) {
      box(c, x + 0.2, y + 0.2, 0.6, 0.6, z, 5, MAT.pad);
      // a stack of radiator fins around a core
      cyl(c, x + 0.5, y + 0.5, 0.22, z + 5, 22, MAT.concrete, TONE.slate2);
      for (let k = 0; k < 5; k++) { const p = P(x + 0.5, y + 0.5, z + 8 + k * 3.6), r = 11 - k * 0.6; c.fillStyle = k % 2 ? TONE.red1 : TONE.red3; c.beginPath(); c.ellipse(p[0], p[1], r, r * 0.5, 0, 0, 7); c.fill(); c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(p[0], p[1] + 0.8, r, r * 0.5, 0, 0, Math.PI); c.fill(); }
    },
    a(c, x, y, s, z, t, b, g) { if (!(g && g.on)) return; const p = P(x + 0.5, y + 0.5, z + 28); c.fillStyle = 'rgba(255,170,70,' + (0.75 + 0.25 * Math.sin(t * 2)).toFixed(2) + ')'; c.beginPath(); c.ellipse(p[0], p[1], 5, 2.5, 0, 0, 7); c.fill(); glow(c, p[0], p[1] - 6, 20, '255,140,60', 0.35 + 0.1 * Math.sin(t * 2)); if (ARTV.lod > 0.8) for (let k = 0; k < 3; k++) { const ph = (t * 0.5 + k / 3) % 1; c.strokeStyle = 'rgba(255,200,150,' + (0.25 * (1 - ph)).toFixed(2) + ')'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(p[0] - 4, p[1] - 4 - ph * 18); c.quadraticCurveTo(p[0], p[1] - 8 - ph * 18, p[0] + 4, p[1] - 4 - ph * 18); c.stroke(); } } },
  brush: { top: 74,
    s(c, x, y, s, z) {
      box(c, x + 0.25, y + 0.25, 0.5, 0.5, z, 6, TONE.stone3);
      const b = P(x + 0.5, y + 0.5, z + 6); lattice(c, b[0], b[1], 40, 4, MAT.frame2, 5);
      // splayed bristle rods at the top
      c.strokeStyle = TONE.blue14; c.lineWidth = 1; c.beginPath(); for (let k = -3; k <= 3; k++) { c.moveTo(b[0] + k * 0.5, b[1] - 38); c.lineTo(b[0] + k * 3.4, b[1] - 54 + Math.abs(k) * 2); } c.stroke();
      c.fillStyle = MAT.steel2; c.beginPath(); c.ellipse(b[0], b[1] - 38, 4, 2, 0, 0, 7); c.fill();
    },
    a(c, x, y, s, z, t, b, g) { if (!(g && g.on)) return; const p = P(x + 0.5, y + 0.5, z + 6); for (let k = -3; k <= 3; k += 2) { if (Math.sin(t * 7 + k * 1.7) < 0.4) continue; c.strokeStyle = 'rgba(160,215,255,.85)'; c.lineWidth = 0.9; c.beginPath(); const tx = p[0] + k * 3.4, ty = p[1] - 54 + Math.abs(k) * 2; c.moveTo(tx, ty); c.lineTo(tx + 3, ty - 4); c.lineTo(tx - 1, ty - 7); c.lineTo(tx + 2, ty - 11); c.stroke(); } glow(c, p[0], p[1] - 50, 14, '140,200,255', 0.25 + 0.15 * Math.sin(t * 5)); } },
  lance: { top: 56,
    s(c, x, y, s, z) { cyl(c, x + 0.5, y + 0.5, 0.42, z, 7, TONE.stone2, MAT.concrete, [0.5]); cyl(c, x + 0.5, y + 0.5, 0.3, z + 7, 6, TONE.bone1); },
    a(c, x, y, s, z, t, b, g) {
      // a turret that slowly tracks the sky
      const p = P(x + 0.5, y + 0.5, z + 13), a = Math.sin(t * 0.3) * 1.2, dx = Math.cos(a) * 14, dy = Math.sin(a) * 5;
      c.fillStyle = MAT.concrete; c.beginPath(); c.ellipse(p[0], p[1], 8, 4.5, 0, 0, 7); c.fill(); c.fillStyle = TONE.sand11; c.beginPath(); c.ellipse(p[0], p[1] - 2, 7, 3.6, 0, 0, 7); c.fill();
      c.strokeStyle = TONE.sand15; c.lineWidth = 3.2; c.lineCap = 'round'; c.beginPath(); c.moveTo(p[0], p[1] - 3); c.lineTo(p[0] + dx * 0.6, p[1] - 22 + dy); c.stroke(); c.strokeStyle = MAT.dark; c.lineWidth = 1.6; c.beginPath(); c.moveTo(p[0] + dx * 0.55, p[1] - 20 + dy); c.lineTo(p[0] + dx * 0.62, p[1] - 23 + dy); c.stroke(); c.lineCap = 'butt';
      if (g && g.on) light(c, p[0] - 4, p[1] - 4, TONE.red2, t, 1.6);
    } },
  spire: { top: 170,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.pad);
      box(c, x + 0.5, y + 0.5, 3, 3, z, 10, TONE.sand11, { seams: 5, win: { n: 6, at: 0.5, h: 2.4 } });
      const cx = x + 2, cy = y + 2;
      for (let k = 0; k < 5; k++) { const r = 1.1 - k * 0.18; box(c, cx - r, cy - r, r * 2, r * 2, z + 10 + k * 22, 22, k % 2 ? MAT.hull : MAT.hull2, { seams: 2, win: k % 2 ? { n: 3, at: 0.5, h: 3 } : null }); }
      const tp = P(cx, cy, z + 120); c.strokeStyle = MAT.hull; c.lineWidth = 2; c.beginPath(); c.moveTo(tp[0], tp[1]); c.lineTo(tp[0], tp[1] - 26); c.stroke();
      // banners on the base
      if (ARTV.lod > 0.7) for (const f of [0.25, 0.75]) { const q = P(x + 0.5 + 3 * f, y + 3.5, z + 9); poly(c, [[q[0] - 3, q[1]], [q[0] + 3, q[1] + 1.5], [q[0] + 3, q[1] + 9], [q[0], q[1] + 6], [q[0] - 3, q[1] + 7.5]], ORANGE); }
    },
    a(c, x, y, s, z, t) { const tp = P(x + 2, y + 2, z + 122); glow(c, tp[0], tp[1], 22 + 3 * Math.sin(t * 2), '255,220,140', 0.9); c.fillStyle = PAL.lamp.white; c.beginPath(); c.arc(tp[0], tp[1] - 26, 2.2, 0, 7); c.fill(); } },
  // 2.4: two tables of panels on tracker tubes, running from tile edge to tile edge over a gravel bed, so arrays standing side
  // by side join into one field with service lanes; four versions keep a large field from repeating
  solar: { top: 30, k: (b, g) => (g && g.sunTilt !== undefined ? Math.round(g.sunTilt * 2) : 1) + '/' + vary(b, 4),
    s(c, x, y, s, z, b, g) {
      const tilt = g && g.sunTilt !== undefined ? Math.round(g.sunTilt * 2) / 2 : 0.5, det = ARTV.lod > 1.05, mid = ARTV.lod > 0.6, v = vary(b, 4);
      // the gravel bed: a shade darker than the dust, wheel tracks along the lanes
      poly(c, [P(x, y, z), P(x + 2, y, z), P(x + 2, y + 2, z), P(x, y + 2, z)], hexA(MAT.dark, 0.34));
      if (mid) { c.strokeStyle = hexA(TONE.sand1, 0.3); c.lineWidth = 1; c.beginPath(); for (const f of [0.9, 1.0, 1.9, 2.0]) { const a = P(x, y + f - 0.02, z), b2 = P(x + 2, y + f - 0.02, z); c.moveTo(a[0], a[1]); c.lineTo(b2[0], b2[1]); } c.stroke(); }
      for (let r = 0; r < 2; r++) {
        const y0 = y + r + 0.08, y1 = y + r + 0.8, ym = y + r + 0.44, h0 = 7 + tilt * 5, h1 = 6 - tilt * 3.4, zc = z + (h0 + h1) / 2;
        // shadow under the table, posts, the torque tube
        poly(c, [P(x, y0 + 0.16, z), P(x + 2, y0 + 0.16, z), P(x + 2, y1 + 0.08, z), P(x, y1 + 0.08, z)], 'rgba(' + PAL.shadow + ',.34)');
        if (mid) for (const f of [0.3, 1, 1.7]) pole(c, x + f, ym, z, zc - z, MAT.steel2, 1.5);
        const pts = [P(x, y0, z + h0), P(x + 2, y0, z + h0), P(x + 2, y1, z + h1), P(x, y1, z + h1)];
        // glass: the sky lies pale on the upper edge and the cells deepen towards the lower one
        // (the gradient runs square to the table's edge on screen, so it carries on without a seam into the next array)
        const gd = Math.max(2, (2 * (pts[3][1] - pts[0][1]) - (pts[3][0] - pts[0][0])) / 5), gr = c.createLinearGradient(pts[0][0], pts[0][1], pts[0][0] - gd, pts[0][1] + 2 * gd); gr.addColorStop(0, shade(MAT.solarHi, 0.1)); gr.addColorStop(0.3, MAT.solarHi); gr.addColorStop(0.62, TONE.blue4); gr.addColorStop(1, TONE.blue2);
        poly(c, pts, gr);
        const at = (u, w) => P(x + 2 * u, y0 + (y1 - y0) * w, z + h0 + (h1 - h0) * w);
        // a slow variation along the field: some tables catch the light, some carry a film of dust
        if (mid && v === 1) { const q = [at(0.12, 0), at(0.46, 0), at(0.34, 1), at(0, 1)]; poly(c, q, 'rgba(214,234,255,.16)'); }
        if (mid && v === 2 && r) { const q = [at(0.3, 0.45), at(1, 0.2), at(1, 1), at(0.1, 1)]; poly(c, q, hexA(PAL.terr[4], 0.2)); }
        if (mid) {
          c.strokeStyle = 'rgba(150,190,240,.3)'; c.lineWidth = 0.5; c.beginPath();
          for (let k = 1; k < (det ? 8 : 4); k++) { const f = k / (det ? 8 : 4), a = at(f, 0), b2 = at(f, 1); c.moveTo(a[0], a[1]); c.lineTo(b2[0], b2[1]); }
          if (det) for (const w of [0.25, 0.75]) { const a = at(0, w), b2 = at(1, w); c.moveTo(a[0], a[1]); c.lineTo(b2[0], b2[1]); }
          c.stroke();
          // the module gap down the middle, and a joint at each end where the next array carries on
          c.strokeStyle = hexA(TONE.ink1, 0.5); c.lineWidth = 0.9; c.beginPath(); const m0 = at(0, 0.5), m1 = at(1, 0.5); c.moveTo(m0[0], m0[1]); c.lineTo(m1[0], m1[1]); c.stroke();
        }
        // aluminium edges along the table: bright on top, a thicker lip in front
        c.strokeStyle = TONE.blue14; c.lineWidth = 0.7; c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); c.lineTo(pts[1][0], pts[1][1]); c.stroke();
        c.strokeStyle = MAT.steel; c.lineWidth = 1.3; c.beginPath(); c.moveTo(pts[3][0], pts[3][1] + 0.4); c.lineTo(pts[2][0], pts[2][1] + 0.4); c.stroke();
        c.strokeStyle = hexA(TONE.blue14, 0.55); c.lineWidth = 0.6; c.beginPath(); c.moveTo(pts[1][0], pts[1][1]); c.lineTo(pts[2][0], pts[2][1]); c.stroke();
        // a cleaning carriage parked across the table
        if (v === 3 && !r && ARTV.lod > 0.5) { const a = at(0.62, -0.06), b2 = at(0.62, 1.06); c.strokeStyle = MAT.hull; c.lineWidth = 3; c.beginPath(); c.moveTo(a[0], a[1] - 1.5); c.lineTo(b2[0], b2[1] - 1.5); c.stroke(); c.strokeStyle = ORANGE; c.lineWidth = 1; c.beginPath(); c.moveTo(a[0] + 0.6, a[1] - 2.6); c.lineTo(b2[0] + 0.6, b2[1] - 2.6); c.stroke(); }
      }
      // the inverter cabinet in the lane, with its cable run
      if (v === 0 || v === 2) { const bx = x + (v ? 1.2 : 0.35); if (mid) pipe(c, [[bx + 0.1, y + 1.93, z + 1], [x + 1.98, y + 1.93, z + 1]], MAT.copper, 1.1); box(c, bx, y + 1.78, 0.36, 0.2, z, 7, MAT.hull, { band: [0.72, hexA(ORANGE, 0.9), 1.2] }); }
    },
    a(c, x, y, s, z, t, b) { if (ARTV.lod < 1.2 || ARTV.night > 0.5) return; const gl = (t * 0.05 + vary(b, 7) / 7) % 1; if (gl > 0.3) return; const q = gl / 0.3, sh = P(x + 0.2 + 1.5 * q, y + 0.3, z + 9); c.fillStyle = 'rgba(226,242,255,' + (0.3 * Math.sin(q * 3.14)).toFixed(3) + ')'; c.beginPath(); c.moveTo(sh[0], sh[1]); c.lineTo(sh[0] + 8, sh[1] + 4); c.lineTo(sh[0] - 6, sh[1] + 11); c.lineTo(sh[0] - 14, sh[1] + 7); c.fill(); } },
  wind: { top: 70,
    s(c, x, y, s, z) {
      const base = P(x + 0.5, y + 0.5, z), H = 46, top = [base[0], base[1] - H];
      c.fillStyle = MAT.dark; c.beginPath(); c.ellipse(base[0], base[1], 6, 3, 0, 0, 7); c.fill();
      const tg = c.createLinearGradient(base[0] - 3, 0, base[0] + 3, 0); tg.addColorStop(0, TONE.sand17); tg.addColorStop(1, TONE.bone1);
      c.fillStyle = tg; c.beginPath(); c.moveTo(base[0] - 2.6, base[1]); c.lineTo(top[0] - 1.2, top[1]); c.lineTo(top[0] + 1.2, top[1]); c.lineTo(base[0] + 2.6, base[1]); c.closePath(); c.fill();
      if (ARTV.lod > 0.9) { c.fillStyle = ORANGE; c.fillRect(base[0] - 2.2, base[1] - 10, 4.4, 1.4); }
      c.fillStyle = TONE.sand15; c.beginPath(); c.ellipse(top[0] + 2, top[1], 5, 2.6, 0, 0, 7); c.fill();
    },
    a(c, x, y, s, z, t, b, g) {
      const base = P(x + 0.5, y + 0.5, z), top = [base[0], base[1] - 46], a = (g && g.windAngle !== undefined && t ? g.windAngle : t * 3) * (b && b.broken ? 0 : 1) + (b ? b.id : 0), L = 17;
      // far away the three blades are one fill in one colour (the shading and the hub are below a pixel there)
      if (ARTV.lod < 0.6) { c.fillStyle = TONE.sand17; c.beginPath(); for (let k = 0; k < 3; k++) { const ang = a + k * 2.094, ca = Math.cos(ang), sa = Math.sin(ang) * 0.92, nx = -sa, ny = ca; c.moveTo(top[0] + nx * 1.8, top[1] + ny * 1.8); c.lineTo(top[0] + ca * L + nx * 0.6, top[1] + sa * L + ny * 0.6); c.lineTo(top[0] + ca * L - nx * 0.4, top[1] + sa * L - ny * 0.4); c.lineTo(top[0] - nx * 1.2, top[1] - ny * 1.2); c.closePath(); } c.fill(); if (ARTV.night > 0.3) light(c, top[0] + 4, top[1] - 2, TONE.red4, t + (b ? b.id : 0), 1.4); return; }
      for (let k = 0; k < 3; k++) {
        const ang = a + k * 2.094, ca = Math.cos(ang), sa = Math.sin(ang) * 0.92, nx = -sa, ny = ca;
        c.fillStyle = k ? TONE.sand17 : TONE.sand18; c.beginPath(); c.moveTo(top[0] + nx * 1.8, top[1] + ny * 1.8); c.lineTo(top[0] + ca * L + nx * 0.6, top[1] + sa * L + ny * 0.6); c.lineTo(top[0] + ca * L - nx * 0.4, top[1] + sa * L - ny * 0.4); c.lineTo(top[0] - nx * 1.2, top[1] - ny * 1.2); c.closePath(); c.fill();
        if (ARTV.lod > 1.1) { c.strokeStyle = 'rgba(80,70,60,.35)'; c.lineWidth = 0.5; c.stroke(); }
      }
      c.fillStyle = MAT.frame2; c.beginPath(); c.arc(top[0], top[1], 2.4, 0, 7); c.fill();
      if (ARTV.night > 0.3) light(c, top[0] + 4, top[1] - 2, TONE.red4, t + (b ? b.id : 0), 1.4);
    } },
  fuelgen: { top: 56,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z); box(c, x + 0.2, y + 0.3, 1.5, 1.3, z, 12, TONE.bone1, { seams: 2, band: [0.7, 'rgba(232,138,60,.7)', 1.4], door: 0.3, win: { n: 2, at: 0.42, h: 2 } });
      cyl(c, x + 1.5, y + 0.5, 0.2, z + 12, 14, MAT.pad, null, [0.5]);
      cyl(c, x + 0.6, y + 1.4, 0.3, z, 9, ORANGE, null, [0.5]);
      if (ARTV.lod > 0.9) pipe(c, [[x + 0.6, y + 1.4, z + 8], [x + 0.6, y + 1.15, z + 10]], MAT.pad, 1.6);
    },
    a(c, x, y, s, z, t, b, g) { const st = P(x + 1.5, y + 0.5, z + 26), act = g && g.on && b && b._out > 0; if (act) steam(c, st[0], st[1], t, x + y, '120,110,100', 1); if (ARTV.lod > 0.9) { const f = P(x + 1.1, y + 1.6, z + 6); fan(c, f[0] + 6, f[1] - 2, 5, act ? t * 9 : 0); } } },
  // 2.4: cell racks on a plinth that runs to the tile edges, with a shared bus bar along the front, so a bank reads as one
  // installation; three kinds of rack, each with its own charge gauge
  battery: { top: 40, k: b => (b && b._cap ? Math.round((b.charge || 0) / b._cap * 4) : 0) + '/' + vary(b, 3),
    s(c, x, y, s, z, b) {
      const v = vary(b, 3), f = b && b._cap ? Math.round((b.charge || 0) / b._cap * 4) / 4 : 0, mid = ARTV.lod > 0.7, gc = f > 0.3 ? PAL.lamp.green : f > 0.1 ? PAL.lamp.amber : TONE.red5;
      box(c, x, y, 1, 1, z, 2, MAT.pad, { edge: false, flat: true });
      if (v === 0) { // two tall cabinets with fins
        for (const [bx, h] of [[0.14, 17], [0.52, 17]]) { box(c, x + bx, y + 0.14, 0.34, 0.6, z + 2, h, MAT.hull, { band: [0.86, hexA(TEAL, 0.9), 1.4] }); louvre(c, x + bx + 0.04, y + 0.14, 0.26, 0.6, z + 5, 6, 4); }
        if (mid) for (const bx of [0.31, 0.69]) { const q = P(x + bx, y + 0.36, z + 19); c.fillStyle = MAT.copper; c.fillRect(q[0] - 1.2, q[1] - 3, 2.4, 3); }
      } else if (v === 1) { // three cells lying in a cradle
        for (let k = 0; k < 3; k++) { const yy = y + 0.2 + k * 0.23, a = P(x + 0.14, yy, z + 6), b2 = P(x + 0.84, yy, z + 6); c.lineCap = 'round'; c.strokeStyle = shade(MAT.steel, -0.3); c.lineWidth = 9; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b2[0], b2[1]); c.stroke(); c.strokeStyle = MAT.steel; c.lineWidth = 6; c.beginPath(); c.moveTo(a[0], a[1] - 1); c.lineTo(b2[0], b2[1] - 1); c.stroke(); if (mid) { c.strokeStyle = hexA(TONE.gold7, 0.55); c.lineWidth = 1.4; c.beginPath(); c.moveTo(a[0], a[1] - 3); c.lineTo(b2[0], b2[1] - 3); c.stroke(); } c.lineCap = 'butt';
          c.fillStyle = k === 1 ? TEAL : MAT.frame; c.beginPath(); c.ellipse(b2[0] + 2.6, b2[1] + 0.6, 2.2, 3.6, -0.3, 0, 7); c.fill(); }
        box(c, x + 0.12, y + 0.76, 0.74, 0.1, z + 2, 5, MAT.steel2, { edge: false });
      } else { // a low container with roof fans
        box(c, x + 0.12, y + 0.14, 0.76, 0.62, z + 2, 12, MAT.panel, { seams: 3, band: [0.82, hexA(ORANGE, 0.85), 1.3] }); roofUnit(c, x + 0.18, y + 0.24, z + 14, 0.28); roofUnit(c, x + 0.54, y + 0.24, z + 14, 0.28);
      }
      // the bus bar runs on into the next rack
      if (mid) { pipe(c, [[x, y + 0.9, z + 4], [x + 1, y + 0.9, z + 4]], MAT.copper, 1.6); for (const u of [0.2, 0.8]) pole(c, x + u, y + 0.9, z + 2, 2.4, MAT.iron, 1.4); }
      const p2 = P(x + 0.5, y + 0.82, z + 4); c.fillStyle = TONE.ink1; c.fillRect(p2[0] - 9, p2[1] - 6, 14, 5); c.fillStyle = gc; c.fillRect(p2[0] - 8, p2[1] - 5, 12 * Math.max(0.12, f), 3);
      if (ARTV.lit && ARTV.emit && f > 0) ARTV.emit.push([p2[0] - 8, p2[1] - 5, 12 * f, 3, 0]);
    } },
  thinfilm: { top: 30,
    s(c, x, y, s, z) {
      for (let r = 0; r < 3; r++) {
        const pts = [P(x + 0.1, y + r + 0.15, z + 4), P(x + 2.9, y + r + 0.15, z + 4), P(x + 2.9, y + r + 0.85, z + 1), P(x + 0.1, y + r + 0.85, z + 1)];
        const gr = c.createLinearGradient(pts[0][0], pts[0][1], pts[2][0], pts[2][1]); gr.addColorStop(0, TONE.blue5); gr.addColorStop(0.5, TONE.blue2); gr.addColorStop(1, TONE.blue1);
        poly(c, pts, gr, TONE.blue9, 0.6);
        if (ARTV.lod > 0.9) { c.strokeStyle = 'rgba(180,160,255,.18)'; c.lineWidth = 0.5; c.beginPath(); for (let k = 1; k < 7; k++) { const a = P(x + 0.1 + k * 0.4, y + r + 0.15, z + 4), b2 = P(x + 0.1 + k * 0.4, y + r + 0.85, z + 1); c.moveTo(a[0], a[1]); c.lineTo(b2[0], b2[1]); } c.stroke(); }
        for (const f of [0.1, 2.9]) { const q = P(x + f, y + r + 0.5, z); c.fillStyle = MAT.pad2; c.fillRect(q[0] - 1, q[1] - 3, 2, 3); }
      }
      box(c, x + 2.55, y + 2.55, 0.35, 0.35, z, 7, TONE.stone5);
    } },
  reactor: { top: 92,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.pad2);
      // a hyperbolic cooling tower behind the containment drum
      const cx = isoX(x + 2.1, y + 0.9), cy0 = isoY(x + 2.1, y + 0.9, z), H = 56, rb = 26, rm = 17, rt = 20;
      const g = c.createLinearGradient(cx - rb, 0, cx + rb, 0); g.addColorStop(0, TONE.sand7); g.addColorStop(0.35, MAT.hull); g.addColorStop(1, MAT.concrete);
      c.fillStyle = g; c.beginPath(); c.moveTo(cx - rb, cy0); c.quadraticCurveTo(cx - rm * 0.9, cy0 - H * 0.55, cx - rt, cy0 - H); c.lineTo(cx + rt, cy0 - H); c.quadraticCurveTo(cx + rm * 0.9, cy0 - H * 0.55, cx + rb, cy0); c.ellipse(cx, cy0, rb, rb * 0.5, 0, 0, Math.PI); c.fill();
      c.fillStyle = MAT.dark; c.beginPath(); c.ellipse(cx, cy0 - H, rt, rt * 0.5, 0, 0, 7); c.fill(); c.strokeStyle = MAT.hull; c.lineWidth = 1; c.stroke();
      if (ARTV.lod > 0.9) { c.strokeStyle = 'rgba(0,0,0,.12)'; c.lineWidth = 0.7; c.beginPath(); c.ellipse(cx, cy0 - H * 0.8, rm + 1, (rm + 1) * 0.5, 0, 0, Math.PI); c.stroke(); }
      box(c, x + 0.2, y + 1.8, 2.6, 1.0, z, 12, MAT.hull2, { seams: 4, win: { n: 4, at: 0.55, h: 2.6 }, door: 0.7 });
      const top = cyl(c, x + 0.95, y + 1.05, 0.72, z, 30, TONE.sand15, TONE.sand11, [0.3, 0.7]); domeCap(c, x + 0.95, y + 1.05, 0.72, z + 30, 10, MAT.hull);
      if (ARTV.lod > 0.8) { c.fillStyle = TONE.gold4; c.beginPath(); c.arc(top[0] - 8, top[1] + 16, 3, 0, 7); c.fill(); c.fillStyle = TONE.ink3; c.beginPath(); c.arc(top[0] - 8, top[1] + 16, 1, 0, 7); c.fill(); }
    },
    a(c, x, y, s, z, t, b, g) { if (!(g && g.on)) return; const cx = isoX(x + 2.1, y + 0.9), cy = isoY(x + 2.1, y + 0.9, z) - 56; steam(c, cx - 4, cy, t, 1, '240,240,240', 1.4); steam(c, cx + 5, cy - 2, t + 1.3, 2, '240,240,240', 1.2); const tp = P(x + 0.95, y + 1.05, z + 40); c.fillStyle = 'rgba(120,220,255,' + (0.6 + 0.3 * Math.sin(t * 2)).toFixed(2) + ')'; c.beginPath(); c.arc(tp[0], tp[1], 2.5, 0, 7); c.fill(); } },
  cell: { top: 64,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z);
      // a ring cradle holding the crystal, cables to a control box
      box(c, x + 0.15, y + 1.35, 0.5, 0.5, z, 9, TONE.stone5, { win: { n: 1, at: 0.5, h: 2 } });
      const p = P(x + 1.05, y + 1.05, z); c.fillStyle = MAT.iron; c.beginPath(); c.ellipse(p[0], p[1], 18, 9, 0, 0, 7); c.fill();
      for (const a of [-1, 1]) { c.strokeStyle = MAT.frame2; c.lineWidth = 2.4; c.beginPath(); c.moveTo(p[0] + a * 16, p[1]); c.lineTo(p[0] + a * 14, p[1] - 30); c.stroke(); }
      c.strokeStyle = MAT.panel; c.lineWidth = 2; c.beginPath(); c.ellipse(p[0], p[1] - 30, 15, 6, 0, Math.PI, 0); c.stroke();
      if (ARTV.lod > 0.8) pipe(c, [[x + 0.4, y + 1.6, z + 2], [x + 0.75, y + 1.35, z + 2]], MAT.pink, 1.4);
    },
    a(c, x, y, s, z, t, b, g) { const p = P(x + 1.05, y + 1.05, z), on2 = g && g.on, h = 32, bob = on2 ? Math.sin(t * 1.4) * 1.5 : 0; crystal(c, [p[0], p[1] - 6 + bob], h, 9, on2 ? MAT.pink : TONE.rose1); if (on2) glow(c, p[0], p[1] - 20 + bob, 26, '255,120,220', 0.3 + 0.12 * Math.sin(t * 3)); c.strokeStyle = MAT.panel; c.lineWidth = 2; c.beginPath(); c.ellipse(p[0], p[1] - 30, 15, 6, 0, 0, Math.PI); c.stroke(); } },
  icedrill: { top: 64,
    // a drilling derrick over the bore, an insulated frost-capped melt tank and a pump house with lit windows
    s(c, x, y, s, z) {
      pad(c, x, y, s, z);
      const b0 = P(x + 0.7, y + 0.7, z); c.fillStyle = MAT.iron; c.beginPath(); c.ellipse(b0[0], b0[1], 9, 4.5, 0, 0, 7); c.fill();
      box(c, x + 1.0, y + 0.18, 0.78, 0.62, z, 9, MAT.hull, { seams: 1, win: { n: 2, at: 0.55, h: 2.4 }, door: 0.7, band: [0.88, hexA(TEAL, 0.9), 1.2] });
      roofUnit(c, x + 1.12, y + 0.28, z + 9, 0.28);
      lattice(c, b0[0], b0[1], 40, 9, MAT.frame, 5);
      const tp = cyl(c, x + 1.42, y + 1.34, 0.44, z, 14, MAT.ice, MAT.iceTop, [0.35, 0.7]);
      if (ARTV.lod > 0.9) { c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.ellipse(tp[0] - 4, tp[1], 7, 3, 0, 0, 7); c.fill(); }
      if (ARTV.lod > 0.8) { pipe(c, [[x + 0.8, y + 0.9, z + 3], [x + 1.15, y + 1.2, z + 6]], MAT.pipe, 1.8); pipe(c, [[x + 1.6, y + 1.0, z + 10], [x + 1.6, y + 0.8, z + 6]], MAT.pipe, 1.6); }
    },
    a(c, x, y, s, z, t, b, g) { const b0 = P(x + 0.7, y + 0.7, z), act = isOn(b, g) && b._out > 0, k = act ? Math.sin(t * 6) * 3 : 0; c.fillStyle = ORANGE; c.fillRect(b0[0] - 2, b0[1] - 34 + k, 4, 11); if (ARTV.lod > 0.9) { c.strokeStyle = MAT.steel2; c.lineWidth = 2; c.beginPath(); c.moveTo(b0[0], b0[1] - 22 + k); c.lineTo(b0[0], b0[1] - 2); c.stroke(); } light(c, b0[0], b0[1] - 41, PAL.lamp.red, t, 1.6); if (act) steam(c, b0[0] + 3, b0[1] - 4, t, x + y, '225,240,250', 0.8); } },
  condenser: { top: 50,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z); box(c, x + 0.3, y + 0.3, 1.4, 1.4, z, 10, TONE.bone3, { seams: 2, win: { n: 2, at: 0.42, h: 1.8, both: false }, door: 0.75 });
      c.strokeStyle = TONE.teal9; c.lineWidth = 2;
      // a condensation tray glinting along the front and a pipe manifold on the side
      if (ARTV.lod > 0.8) { const t0 = P(x + 0.3, y + 1.72, z + 1), t1 = P(x + 1.7, y + 1.72, z + 1); c.strokeStyle = 'rgba(140,210,240,.75)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(t0[0], t0[1]); c.lineTo(t1[0], t1[1]); c.stroke(); pipe(c, [[x + 1.72, y + 0.5, z + 7], [x + 1.86, y + 0.5, z + 7], [x + 1.86, y + 0.5, z + 1]], MAT.pipe, 1.8); }
      for (let k = 0; k < 5; k++) { const p1 = P(x + 0.42 + k * 0.28, y + 0.5, z + 10); c.beginPath(); c.moveTo(p1[0], p1[1]); c.lineTo(p1[0], p1[1] - 9); c.stroke(); if (ARTV.lod > 1) { c.strokeStyle = 'rgba(140,190,210,.8)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(p1[0] + 1, p1[1]); c.lineTo(p1[0] + 1, p1[1] - 9); c.stroke(); c.strokeStyle = TONE.teal9; c.lineWidth = 2; } }
    },
    a(c, x, y, s, z, t, b, g) { const f = P(x + 1, y + 1.3, z + 10), act = isOn(b, g); fan(c, f[0] + 8, f[1] - 2, 7, act ? t * 5 : 0.4); if (act) steam(c, f[0] - 6, f[1] - 10, t, x * 3 + y, '235,248,255', 0.6); } },
  airsynth: { top: 56,
    s(c, x, y, s, z) { pad(c, x, y, s, z); box(c, x + 0.2, y + 1.0, 1.6, 0.8, z, 8, TONE.sand11, { seams: 3, win: { n: 2, at: 0.6, h: 2.2, both: false } }); const t1 = cyl(c, x + 0.6, y + 0.6, 0.38, z, 22, MAT.sphere, null, [0.25, 0.55, 0.85]); ringRail(c, t1[0], t1[1], 0.38 * TW * 0.707, 0.38 * TH * 0.707); ladder(c, t1[0] + 11, t1[1] + 22 + 4, 22, false); cyl(c, x + 1.4, y + 0.6, 0.38, z, 18, MAT.sphere, null, [0.3, 0.65]); if (ARTV.lod > 0.8) pipe(c, [[x + 0.95, y + 0.75, z + 10], [x + 1.05, y + 0.75, z + 10]], MAT.pipe, 2); },
    a(c, x, y, s, z, t, b, g) { const tp1 = P(x + 0.6, y + 0.6, z + 22), tp2 = P(x + 1.4, y + 0.6, z + 18), act = g && g.on; fan(c, tp1[0], tp1[1], 8, act ? t * 4 : 0); fan(c, tp2[0], tp2[1], 8, act ? -t * 4.4 : 1); if (act) { const p = P(x + 1.0, y + 1.4, z + 8); c.fillStyle = 'rgba(190,240,255,' + (0.35 + 0.3 * Math.sin(t * 2)).toFixed(2) + ')'; c.beginPath(); c.arc(p[0], p[1] - 4, 3.6, 0, 7); c.fill(); } } },
  watertank: { top: 50, k: b => (b && b.water !== undefined ? Math.round(b.water / 80 * 4) : 0),
    // an insulated water tank on a concrete ring: ribbed wall, a level gauge, a caged ladder, a railed roof and a manifold
    s(c, x, y, s, z, b) {
      const base = P(x + 1, y + 1, z); c.fillStyle = hexA(MAT.iron, 0.55); c.beginPath(); c.ellipse(base[0], base[1] + 1, 0.95 * TW * 0.707, 0.95 * TH * 0.707, 0, 0, 7); c.fill();
      cyl(c, x + 1, y + 1, 0.88, z, 4, MAT.concrete, shade(MAT.concrete, 0.12));
      const top = cyl(c, x + 1, y + 1, 0.8, z + 4, 20, MAT.tank, MAT.tankTop, [0.25, 0.5, 0.75]);
      const rx = 0.8 * TW * 0.707, ry = 0.8 * TH * 0.707, y0 = top[1] + 20;
      if (ARTV.lod > 0.9) { c.lineWidth = 0.6; for (const [col, dx] of [['rgba(20,12,10,.18)', 0], ['rgba(255,252,246,.14)', 0.8]]) { c.strokeStyle = col; c.beginPath(); for (let k = 1; k < 8; k++) { const a = Math.PI * k / 8, px = top[0] + Math.cos(a) * rx + dx, py = y0 + Math.sin(a) * ry; c.moveTo(px, py); c.lineTo(px, py - 20); } c.stroke(); } }
      // the level gauge: a glass strip, filled to the stored level
      const f = b && b.water !== undefined ? Math.round(b.water / 80 * 4) / 4 : 0, ga = Math.PI * 0.36, gx = top[0] + Math.cos(ga) * rx, gy = y0 + Math.sin(ga) * ry;
      c.fillStyle = MAT.iron; c.fillRect(gx - 2, gy - 18, 4, 16); c.fillStyle = hexA(MAT.water, 0.95); c.fillRect(gx - 1.2, gy - 2.6 - 12.6 * f, 2.4, 12.6 * f); if (ARTV.lod > 1) { c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(gx - 1.2, gy - 17.4, 0.8, 14.6); }
      // roof: hatch, a vent and a ring railing; a caged ladder on the right
      if (ARTV.lod > 0.8) { c.fillStyle = shade(MAT.tankTop, -0.2); c.beginPath(); c.ellipse(top[0] - 6, top[1] - 1, 4, 2, 0, 0, 7); c.fill(); const v = cyl(c, x + 1.25, y + 0.85, 0.07, z + 24, 4, MAT.steel2); }
      ringRail(c, top[0], top[1], rx, ry);
      const la = Math.PI * 0.08; ladder(c, top[0] + Math.cos(la) * rx - 1, y0 + Math.sin(la) * ry, 20, true);
      if (ARTV.lod > 0.8) pipe(c, [[x + 1.62, y + 1.62, z + 6], [x + 1.9, y + 1.9, z + 6], [x + 1.9, y + 1.9, z + 1]], MAT.pipe, 2.2);
    } },
  airtank: { top: 40,
    // a pressure sphere on four legs: a girth ring, a teal band, a valve crown with an orange cap and a status lamp
    s(c, x, y, s, z) {
      const b0 = P(x + 0.5, y + 0.5, z); c.fillStyle = shade(MAT.concrete, -0.25); c.beginPath(); c.ellipse(b0[0], b0[1], 12, 6, 0, 0, 7); c.fill(); if (ARTV.lod > 0.8) { c.strokeStyle = 'rgba(255,244,228,.2)'; c.lineWidth = 0.7; c.beginPath(); c.ellipse(b0[0], b0[1] - 0.6, 12, 6, 0, 0.1, Math.PI - 0.1); c.stroke(); }
      for (const [a, d] of [[0.2, 0.5], [0.5, 0.2]]) pole(c, x + a, y + d, z, 8, MAT.steel2, 1.6);
      const tp = sphere(c, x + 0.5, y + 0.5, 0.42, z + 4, MAT.sphere);
      for (const [a, d] of [[0.8, 0.5], [0.5, 0.8]]) pole(c, x + a, y + d, z, 8, MAT.steel, 1.8);
      const cy0 = tp[1] + 10;
      if (ARTV.lod > 0.7) { c.strokeStyle = MAT.steel; c.lineWidth = 1.2; c.beginPath(); c.ellipse(tp[0], cy0, 10, 3, 0, 0, Math.PI); c.stroke(); c.fillStyle = TEAL; c.fillRect(tp[0] - 7, cy0 - 4.6, 14, 2.4); }
      if (ARTV.lod > 0.9) { c.fillStyle = MAT.steel2; c.fillRect(tp[0] - 1.2, tp[1] - 3, 2.4, 3.5); c.fillStyle = ORANGE; c.fillRect(tp[0] - 3, tp[1] - 4.4, 6, 2); }
    },
    a(c, x, y, s, z, t, b, g) { if (!(g && g.on) || ARTV.lod < 0.9) return; const p = P(x + 0.5, y + 0.5, z + 4); if (ARTV.night > 0.3) light(c, p[0] + 7, p[1] - 6, PAL.lamp.cyan, t * 0.5, 1); } },
  reclaimer: { top: 46,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z);
      box(c, x + 0.15, y + 0.15, 0.85, 1.7, z, 13, TONE.bone2, { seams: 2, win: { n: 2, at: 0.6, h: 2.4, both: false }, door: 0.5 });
      // two open settling pools
      for (const [a, d] of [[1.45, 0.6], [1.45, 1.4]]) { const p = P(x + a, y + d, z); c.fillStyle = TONE.stone4; c.beginPath(); c.ellipse(p[0], p[1], 13, 6.5, 0, 0, 7); c.fill(); c.fillStyle = TONE.blue8; c.beginPath(); c.ellipse(p[0], p[1] - 1.5, 10.5, 5, 0, 0, 7); c.fill(); if (ARTV.lod > 0.9) { c.strokeStyle = 'rgba(200,240,255,.4)'; c.lineWidth = 0.7; c.beginPath(); c.ellipse(p[0] - 2, p[1] - 2.5, 5, 2.2, 0, Math.PI, Math.PI * 1.8); c.stroke(); } }
      if (ARTV.lod > 0.8) pipe(c, [[x + 1.0, y + 0.6, z + 6], [x + 1.25, y + 0.6, z + 3]], MAT.pipe, 1.6);
    },
    a(c, x, y, s, z, t, b, g) { if (!(g && g.on) || ARTV.lod < 0.9) return; for (const [a, d] of [[1.45, 0.6], [1.45, 1.4]]) { const p = P(x + a, y + d, z), r = (t * 0.6 + a + d) % 1; c.strokeStyle = 'rgba(220,245,255,' + (0.5 * (1 - r)).toFixed(2) + ')'; c.lineWidth = 0.7; c.beginPath(); c.ellipse(p[0], p[1] - 1.5, 2 + r * 8, (2 + r * 8) * 0.48, 0, 0, 7); c.stroke(); } } },
  algae: { top: 48,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z);
      // racks of glass photobioreactor tubes
      for (let r = 0; r < 2; r++) { const a = P(x + 0.25, y + 0.45 + r * 0.9, z), b2 = P(x + 1.75, y + 0.45 + r * 0.9, z); c.strokeStyle = MAT.pad; c.lineWidth = 1.4; c.beginPath(); c.moveTo(a[0], a[1] - 2); c.lineTo(b2[0], b2[1] - 2); c.moveTo(a[0], a[1] - 22); c.lineTo(b2[0], b2[1] - 22); c.stroke();
        for (let k = 0; k < 6; k++) { const q = P(x + 0.3 + k * 0.27, y + 0.45 + r * 0.9, z), gr = c.createLinearGradient(q[0] - 2.5, 0, q[0] + 2.5, 0); gr.addColorStop(0, TONE.green18); gr.addColorStop(0.5, TONE.green9); gr.addColorStop(1, TONE.green1); c.fillStyle = gr; c.fillRect(q[0] - 2.4, q[1] - 21, 4.8, 18); if (ARTV.lod > 1) { c.fillStyle = 'rgba(255,255,255,.4)'; c.fillRect(q[0] - 1.6, q[1] - 20, 1, 16); } } }
      box(c, x + 1.6, y + 1.6, 0.3, 0.3, z, 8, TONE.stone5);
    },
    a(c, x, y, s, z, t, b, g) { if (!(g && g.on) || ARTV.lod < 0.9) return; c.fillStyle = 'rgba(230,255,220,.7)'; for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k += 2) { const q = P(x + 0.3 + k * 0.27, y + 0.45 + r * 0.9, z), ph = (t * 0.7 + k * 0.31 + r * 0.5) % 1; c.beginPath(); c.arc(q[0], q[1] - 4 - ph * 16, 0.9, 0, 7); c.fill(); } } },
  sinterer: { top: 56,
    // a kiln house with a glowing mouth, a feed hopper on legs, a lit control booth, a stack and a brick conveyor
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.padWarm);
      box(c, x + 0.2, y + 0.2, 1.1, 1.3, z, 14, MAT.kiln, { seams: 1, band: [0.78, hexA(MAT.iron, 0.55), 1.4] });
      louvre(c, x + 0.25, y + 0.2, 0.3, 1.3, z + 8, 4, 3);
      const m = P(x + 0.75, y + 1.5, z + 6); c.fillStyle = MAT.kilnMouth; c.fillRect(m[0] - 4.5, m[1] - 5, 9, 6);
      // a hopper on legs feeding the kiln roof
      if (ARTV.lod > 0.7) { const h0 = P(x + 0.95, y + 0.45, z + 14); c.strokeStyle = MAT.steel2; c.lineWidth = 1; c.beginPath(); c.moveTo(h0[0] - 5, h0[1]); c.lineTo(h0[0] - 5, h0[1] - 8); c.moveTo(h0[0] + 5, h0[1]); c.lineTo(h0[0] + 5, h0[1] - 8); c.stroke(); poly(c, [[h0[0] - 7, h0[1] - 14], [h0[0] + 7, h0[1] - 14], [h0[0] + 2, h0[1] - 6], [h0[0] - 2, h0[1] - 6]], MAT.steel, 'rgba(20,12,10,.3)', 0.6); c.fillStyle = MAT.regolith; c.beginPath(); c.ellipse(h0[0], h0[1] - 14, 7, 2, 0, 0, 7); c.fill(); }
      stack(c, x + 0.42, y + 0.42, z + 14, 18, 0.1);
      box(c, x + 1.38, y + 0.25, 0.48, 0.4, z, 9, MAT.hull, { win: { n: 1, at: 0.55, h: 2.6 } });
      box(c, x + 1.35, y + 0.72, 0.5, 1.1, z, 3, MAT.iron);
    },
    a(c, x, y, s, z, t, b, g) { const act = isOn(b, g) && b._out > 0, m = P(x + 0.75, y + 1.5, z + 6); if (act) { c.fillStyle = 'rgba(255,150,60,' + (0.7 + 0.3 * Math.sin(t * 4)).toFixed(2) + ')'; c.fillRect(m[0] - 4.5, m[1] - 5, 9, 6); if (ARTV.lights) ARTV.lights.push([m[0], m[1] - 2, 9, PAL.lamp.amber]); if (ARTV.lod > 0.8) { c.fillStyle = 'rgba(255,190,90,.25)'; c.beginPath(); c.ellipse(m[0], m[1] + 2, 10, 4, 0, 0, 7); c.fill(); } const st = P(x + 0.42, y + 0.42, z + 32); steam(c, st[0], st[1], t, x + y * 2, '180,160,140', 0.7); }
      const sh = (t * 0.3) % 0.45; for (let k = 0; k < 3; k++) box(c, x + 1.45, y + 0.8 + ((k * 0.33 + (act ? sh : 0)) % 0.95), 0.3, 0.28, z + 3, 4, MAT.brick, { edge: false }); } },
  oremine: { top: 62,
    // a mine shaft: a painted steel headframe over the collar, a winding house with lit windows, a conveyor to the ore bin
    s(c, x, y, s, z, b, g, col) {
      pad(c, x, y, s, z, MAT.pad2);
      const b0 = P(x + 0.72, y + 0.72, z);
      c.fillStyle = MAT.concrete; c.beginPath(); c.ellipse(b0[0], b0[1], 13, 6.5, 0, 0, 7); c.fill(); c.fillStyle = MAT.iron; c.beginPath(); c.ellipse(b0[0], b0[1] - 0.6, 8.5, 4.2, 0, 0, 7); c.fill();
      // the winding house behind the frame
      box(c, x + 1.12, y + 0.14, 0.74, 0.72, z, 11, MAT.hull2, { seams: 1, win: { n: 2, at: 0.55, h: 2.4 }, door: 0.3, band: [0.9, hexA(ORANGE, 0.85), 1.2] });
      roofUnit(c, x + 1.3, y + 0.3, z + 11, 0.3);
      // the headframe: two raked legs, a back stay to the winding house, cross bracing, a sheave deck
      const top = [b0[0] - 1, b0[1] - 42];
      c.strokeStyle = MAT.frame; c.lineWidth = 2.2; c.beginPath(); c.moveTo(b0[0] - 11, b0[1] + 1); c.lineTo(top[0] - 2, top[1]); c.moveTo(b0[0] + 9, b0[1] + 1); c.lineTo(top[0] + 2, top[1]); c.stroke();
      c.lineWidth = 1.8; c.beginPath(); c.moveTo(top[0], top[1]); c.lineTo(b0[0] + 22, b0[1] - 16); c.stroke();
      if (ARTV.lod > 0.8) { c.lineWidth = 0.9; c.beginPath(); for (let k = 1; k < 5; k++) { const f = k / 5, l = b0[0] - 11 + (top[0] - 2 - b0[0] + 11) * f, r = b0[0] + 9 + (top[0] + 2 - b0[0] - 9) * f, yy = b0[1] + 1 + (top[1] - b0[1] - 1) * f; c.moveTo(l, yy); c.lineTo(r, yy); if (ARTV.lod > 1) { const f2 = (k + 1) / 5, r2 = b0[0] + 9 + (top[0] + 2 - b0[0] - 9) * f2, y2 = b0[1] + 1 + (top[1] - b0[1] - 1) * f2; c.moveTo(l, yy); c.lineTo(r2, y2); } } c.stroke(); }
      c.fillStyle = shade(MAT.frame, -0.2); c.fillRect(top[0] - 6, top[1] + 1, 12, 2.4);
      c.strokeStyle = 'rgba(40,34,30,.8)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(top[0] - 2, top[1]); c.lineTo(top[0] - 2, b0[1] - 3); c.stroke();
      // the ore bin on legs, a conveyor from the collar, and the pile in the deposit colour
      const pile = P(x + 1.42, y + 1.45, z); c.fillStyle = col || MAT.ore; c.beginPath(); c.moveTo(pile[0] - 14, pile[1]); c.quadraticCurveTo(pile[0], pile[1] - 16, pile[0] + 14, pile[1]); c.closePath(); c.fill();
      if (ARTV.lod > 0.8) { c.fillStyle = 'rgba(255,255,255,.22)'; c.beginPath(); c.moveTo(pile[0] - 8, pile[1] - 4); c.quadraticCurveTo(pile[0] - 3, pile[1] - 12, pile[0] + 2, pile[1] - 8); c.fill(); c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.moveTo(pile[0] + 2, pile[1] - 7); c.quadraticCurveTo(pile[0] + 8, pile[1] - 6, pile[0] + 14, pile[1]); c.lineTo(pile[0] + 2, pile[1]); c.fill(); }
      // the ore bin on two legs over the pile, fed by the conveyor from the collar
      for (const [a, d] of [[1.22, 1.44], [1.46, 1.2]]) pole(c, x + a, y + d, z, 11, MAT.steel2, 1.3);
      box(c, x + 1.2, y + 1.18, 0.28, 0.28, z + 10, 5, MAT.steel, { seams: 1 });
      conveyor(c, [x + 0.9, y + 0.95, z + 3], [x + 1.22, y + 1.22, z + 15], 2.4, z);
    },
    a(c, x, y, s, z, t, b, g) { const b0 = P(x + 0.72, y + 0.72, z), act = isOn(b, g) && b._out > 0; wheel(c, b0[0] - 1, b0[1] - 44, 5.5, act ? t * 4 : 0, MAT.hull); if (act) steam(c, b0[0] + 1, b0[1] - 2, t, x + y, '170,150,130', 0.6); } },
  raremine: { top: 70,
    // a drill tower over a sealed violet hopper, a lit operator cab, and a conveyor to the crystal-studded pile
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.padCool);
      box(c, x + 0.25, y + 0.25, 0.8, 0.8, z, 6, MAT.steel2, { seams: 1 });
      const b0 = P(x + 0.65, y + 0.65, z + 6); c.fillStyle = MAT.frame2; c.fillRect(b0[0] - 4, b0[1] - 46, 2.2, 46); c.fillRect(b0[0] + 2, b0[1] - 46, 2.2, 46); if (ARTV.lod > 0.8) { c.strokeStyle = MAT.frame2; c.lineWidth = 0.8; c.beginPath(); for (let k = 0; k < 6; k++) { c.moveTo(b0[0] - 3, b0[1] - k * 8); c.lineTo(b0[0] + 3, b0[1] - k * 8 - 8); } c.stroke(); }
      box(c, x + 0.45, y + 0.45, 0.4, 0.4, z + 50, 6, MAT.panel);
      box(c, x + 0.3, y + 1.12, 0.62, 0.62, z, 10, MAT.hull, { win: { n: 2, at: 0.55, h: 2.4 }, band: [0.88, hexA(MAT.violet, 0.85), 1.2], door: 0.5 });
      const h = cyl(c, x + 1.45, y + 0.55, 0.3, z + 8, 12, MAT.rare, MAT.rareTop); for (const a of [-1, 1]) { c.strokeStyle = MAT.steel2; c.lineWidth = 1.4; c.beginPath(); c.moveTo(h[0] + a * 9, h[1] + 16); c.lineTo(h[0] + a * 9, h[1] + 26); c.stroke(); }
      conveyor(c, [x + 1.45, y + 0.85, z + 8], [x + 1.4, y + 1.3, z + 3], 2.4, z);
      const pile = P(x + 1.3, y + 1.5, z); c.fillStyle = MAT.rareOre; c.beginPath(); c.moveTo(pile[0] - 13, pile[1]); c.quadraticCurveTo(pile[0], pile[1] - 14, pile[0] + 13, pile[1]); c.closePath(); c.fill();
      if (ARTV.lod > 0.8) for (let k = 0; k < 3; k++) crystal(c, [pile[0] - 6 + k * 6, pile[1] - 4 - (k % 2) * 3], 6, 2, MAT.rareHi);
    },
    a(c, x, y, s, z, t, b, g) { const b0 = P(x + 0.65, y + 0.65, z + 6), act = isOn(b, g) && b._out > 0, k = act ? (t * 0.5) % 1 : 0.3; c.fillStyle = ORANGE; c.fillRect(b0[0] - 1.5, b0[1] - 40 + k * 26, 3.5, 8); if (act) { glow(c, b0[0], b0[1], 12, '205,182,255', 0.35); steam(c, b0[0] + 3, b0[1] - 2, t, x + y, '190,170,200', 0.5); } light(c, b0[0], b0[1] - 50, PAL.lamp.red, t, 1.6); } },
  automine: { top: 52,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, TONE.slate3);
      // a squat robotic extractor: sealed housing, roof panel, sensor mast, conveyor to the pile
      box(c, x + 0.2, y + 0.25, 1.0, 1.1, z, 12, TONE.stone5, { seams: 2, band: [0.8, 'rgba(79,224,255,.6)', 1.2] });
      const rp = [P(x + 0.25, y + 0.3, z + 15), P(x + 1.15, y + 0.3, z + 15), P(x + 1.15, y + 1.3, z + 12.5), P(x + 0.25, y + 1.3, z + 12.5)]; poly(c, rp, MAT.glassDk, TONE.blue12, 0.6);
      louvre(c, x + 0.3, y + 0.25, 0.5, 1.1, z + 3, 5, 4); if (ARTV.lod > 0.9) hazardEdge(c, P(x + 0.2, y + 1.35, z + 1), P(x + 1.2, y + 1.35, z + 1), 1.4);
      pole(c, x + 1.05, y + 0.35, z + 12, 12, MAT.steel2, 1.2);
      box(c, x + 1.2, y + 0.65, 0.6, 0.3, z + 3, 2, MAT.pad2);
      const pile = P(x + 1.45, y + 1.45, z); c.fillStyle = MAT.steel; c.beginPath(); c.moveTo(pile[0] - 13, pile[1]); c.quadraticCurveTo(pile[0], pile[1] - 14, pile[0] + 13, pile[1]); c.closePath(); c.fill();
    },
    a(c, x, y, s, z, t, b, g) { const p = P(x + 1.05, y + 0.35, z + 25); if (g && g.on) light(c, p[0], p[1], PAL.lamp.cyan, t, 2); const arm = P(x + 1.4, y + 1.0, z + 6), a = isOn(b, g) && b._out > 0 ? Math.sin(t * 1.6) * 0.8 : 0; c.strokeStyle = MAT.utility; c.lineWidth = 2.2; c.lineCap = 'round'; c.beginPath(); c.moveTo(arm[0], arm[1]); c.lineTo(arm[0] + 6, arm[1] - 10); c.lineTo(arm[0] + 6 + Math.cos(a) * 9, arm[1] - 10 + Math.sin(a) * 6 + 4); c.stroke(); c.lineCap = 'butt'; } },
  harvester: { top: 62,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, TONE.slate2);
      // a cage of uprights around the growing crystal bed
      const p = P(x + 1, y + 1, z); c.fillStyle = TONE.slate1; c.beginPath(); c.ellipse(p[0], p[1], 22, 11, 0, 0, 7); c.fill();
      for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283, q = P(x + 1 + Math.cos(a) * 0.72, y + 1 + Math.sin(a) * 0.72, z); if (Math.sin(a) > 0.2) continue; c.strokeStyle = MAT.rare; c.lineWidth = 2; c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(q[0], q[1] - 28); c.stroke(); }
      for (let k = 0; k < 5; k++) { const a = k * 1.3, r = 0.2 + (k % 3) * 0.17, q = P(x + 1 + Math.cos(a) * r, y + 1 + Math.sin(a) * r, z); crystal(c, q, 12 + (k % 3) * 6, 3.2, MAT.pink, (k % 2 ? 2 : -2)); }
      for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283, q = P(x + 1 + Math.cos(a) * 0.72, y + 1 + Math.sin(a) * 0.72, z); if (Math.sin(a) <= 0.2) continue; c.strokeStyle = TONE.violet1; c.lineWidth = 2; c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(q[0], q[1] - 28); c.stroke(); }
      c.strokeStyle = TONE.violet1; c.lineWidth = 1.6; c.beginPath(); c.ellipse(p[0], p[1] - 28, 23, 11.5, 0, 0, 7); c.stroke();
    },
    a(c, x, y, s, z, t, b, g) { const p = P(x + 1, y + 1, z); if (g && g.on) { glow(c, p[0], p[1] - 10, 26, '255,120,220', 0.28 + 0.1 * Math.sin(t * 2)); const a = t * 0.8, q = [p[0] + Math.cos(a) * 20, p[1] - 28 + Math.sin(a) * 10]; c.fillStyle = PAL.lamp.gold; c.fillRect(q[0] - 2, q[1] - 2, 4, 4); c.strokeStyle = 'rgba(60,50,60,.8)'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(q[0] * 0.7 + p[0] * 0.3, q[1] + 12); c.stroke(); } } },
  works: { top: 66,
    // a machine hall: sawtooth roof with clerestory glass, a loading bay with a roll-up door, roof units and a banded stack
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.pad2);
      box(c, x + 0.2, y + 0.25, 2.25, 2.5, z, 15, MAT.hull2, { seams: 5, win: { n: 5, at: 0.5, h: 2.6 }, band: [0.86, hexA(ORANGE, 0.85), 1.4] });
      // the sawtooth roof: four sheds, each a lit slope rising to a clerestory of glass facing away from the sun
      for (let k = 0; k < 4; k++) { const x0 = x + 0.32 + k * 0.52, x1 = x0 + 0.44, y0 = y + 0.32, y1 = y + 2.68, zr = z + 15, zt = z + 21.5;
        const g0 = P(x1, y0, zt), g1 = P(x1, y1, zt), g2 = P(x1, y1, zr);
        if (ARTV.lod > 0.6) litGlass(c, g0[0], g0[1], g1[0] - g0[0], g2[1] - g1[1], g1[1] - g0[1], hexA(MAT.glass, 0.7), true);
        else poly(c, [g0, g1, g2, P(x1, y0, zr)], shade(MAT.panel, -0.35));
        const sl = [P(x0, y0, zr), g0, g1, P(x0, y1, zr)], gr = c.createLinearGradient(sl[0][0], sl[0][1], g0[0], g0[1]); gr.addColorStop(0, shade(MAT.panel, -0.06)); gr.addColorStop(1, shade(MAT.panel, 0.22));
        poly(c, sl, gr, 'rgba(20,12,10,.25)', 0.6); poly(c, [P(x0, y1, zr), g2, g1], shade(MAT.panel, -0.16));
        if (ARTV.lod > 0.9) { c.strokeStyle = 'rgba(255,250,240,.45)'; c.lineWidth = 0.7; c.beginPath(); c.moveTo(g0[0], g0[1]); c.lineTo(g1[0], g1[1]); c.stroke(); } }
      // the loading bay on the right: a lower annex with a roll-up door, hazard edge and a lamp
      box(c, x + 2.45, y + 0.55, 0.42, 1.7, z, 9, MAT.panel, { seams: 2 });
      roofUnit(c, x + 2.5, y + 1.7, z + 9, 0.3);
      if (ARTV.lod > 0.6) { const d0 = P(x + 2.87, y + 0.95, z), d1 = P(x + 2.87, y + 1.85, z); poly(c, [d0, d1, [d1[0], d1[1] - 7], [d0[0], d0[1] - 7]], MAT.iron); if (ARTV.lod > 1) { c.strokeStyle = 'rgba(255,246,232,.14)'; c.lineWidth = 0.5; c.beginPath(); for (let k = 1; k < 6; k++) { c.moveTo(d0[0], d0[1] - k * 1.2); c.lineTo(d1[0], d1[1] - k * 1.2); } c.stroke(); } hazardEdge(c, [d0[0], d0[1] - 7.6], [d1[0], d1[1] - 7.6], 1.1); }
      
      stack(c, x + 2.1, y + 0.55, z + 15, 20, 0.16);
      if (ARTV.lod > 0.8) pipe(c, [[x + 0.2, y + 2.75, z + 11], [x + 1.6, y + 2.75, z + 11]], MAT.pipe, 1.6);
      const d0 = P(x + 1.0, y + 2.75, z), d1 = P(x + 1.5, y + 2.75, z); poly(c, [d0, d1, [d1[0], d1[1] - 8], [d0[0], d0[1] - 8]], MAT.iron); hazardEdge(c, [d0[0], d0[1] - 8.5], [d1[0], d1[1] - 8.5], 1.1);
    },
    a(c, x, y, s, z, t, b, g) { if (!(g && g.on && b && b._act > 0)) return; const st = P(x + 2.1, y + 0.55, z + 36); steam(c, st[0], st[1], t, x + y, '150,140,130', 0.9); const d0 = P(x + 1.0, y + 2.75, z), d1 = P(x + 1.5, y + 2.75, z); c.fillStyle = 'rgba(' + PAL.emit.windowHot + ',' + (0.7 + 0.2 * Math.sin(t * 7)).toFixed(2) + ')'; c.beginPath(); c.moveTo(d0[0], d0[1]); c.lineTo(d1[0], d1[1]); c.lineTo(d1[0], d1[1] - 8); c.lineTo(d0[0], d0[1] - 8); c.fill(); if (ARTV.lod > 1 && Math.sin(t * 13 + x) > 0.7) { c.fillStyle = PAL.lamp.amber; c.fillRect((d0[0] + d1[0]) / 2 + Math.sin(t * 31) * 4, (d0[1] + d1[1]) / 2 - 4, 1.4, 1.4); } } },
  refinery: { top: 64,
    // two distillation columns with ring catwalks and ladders, a furnace house with a lit control room, a pipe rack and a flare
    s(c, x, y, s, z) {
      pad(c, x, y, s, z);
      box(c, x + 0.25, y + 1.12, 1.5, 0.72, z, 9, ORANGE, { seams: 3, band: [0.82, hexA(MAT.iron, 0.6), 1.2] });
      box(c, x + 1.2, y + 1.18, 0.5, 0.6, z + 9, 6, MAT.hull, { win: { n: 2, at: 0.5, h: 2.4 } });
      louvre(c, x + 0.35, y + 1.12, 0.6, 0.72, z + 2, 5, 4);
      const c1 = cyl(c, x + 0.5, y + 0.6, 0.3, z, 30, MAT.steel, null, [0.2, 0.45, 0.7]);
      const c2 = cyl(c, x + 1.3, y + 0.5, 0.3, z, 22, MAT.steel, null, [0.35, 0.7]);
      for (const [p0, hh] of [[c1, 30], [c2, 22]]) { const rx = 0.36 * TW * 0.707, ry = 0.36 * TH * 0.707; for (const f of hh > 25 ? [0.45, 0.8] : [0.6]) { const yy = p0[1] + hh * (1 - f); if (ARTV.lod > 0.8) { c.strokeStyle = MAT.steel2; c.lineWidth = 1.2; c.beginPath(); c.ellipse(p0[0], yy, rx, ry, 0, 0, Math.PI); c.stroke(); ringRail(c, p0[0], yy, rx, ry); } } ladder(c, p0[0] + 7, p0[1] + hh, hh, false); }
      if (ARTV.lod > 0.7) { pipe(c, [[x + 0.5, y + 0.92, z + 14], [x + 1.3, y + 0.82, z + 14]], MAT.pipe, 1.8); pipe(c, [[x + 0.8, y + 0.88, z + 14], [x + 0.8, y + 1.1, z + 9]], MAT.pipe, 1.6); }
    },
    a(c, x, y, s, z, t, b, g) { const f = P(x + 0.5, y + 0.6, z + 34), act = !b || (g && g.on && b._act > 0), fl = act ? 0.6 + 0.3 * Math.sin(t * 8) + 0.1 * Math.sin(t * 23) : 0.15; c.strokeStyle = MAT.steel2; c.lineWidth = 1.2; c.beginPath(); c.moveTo(f[0], f[1] + 4); c.lineTo(f[0], f[1]); c.stroke(); c.fillStyle = 'rgba(255,170,60,' + fl.toFixed(2) + ')'; c.beginPath(); c.moveTo(f[0] - 2.5, f[1]); c.quadraticCurveTo(f[0], f[1] - 9 * fl, f[0] + 2.5, f[1]); c.fill(); if (act && ARTV.lights && fl > 0.5) ARTV.lights.push([f[0], f[1] - 3, 10, PAL.lamp.amber]); const s2 = P(x + 1.3, y + 0.5, z + 22); if (act) steam(c, s2[0], s2[1], t, x + y, '230,225,220', 0.6); } },
  polymer: { top: 70,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z); box(c, x + 0.2, y + 1.6, 2.6, 1.15, z, 12, TONE.green16, { seams: 4, win: { n: 4, at: 0.55, h: 2.6 }, door: 0.3 });
      // a pipe rack, three reactor vessels and a tall distillation column
      for (let k = 0; k < 3; k++) cyl(c, x + 0.55 + k * 0.8, y + 0.75, 0.32, z, 18, TEAL, TONE.teal7, [0.3, 0.7]);
      if (ARTV.lod > 0.7) pipe(c, [[x + 0.55, y + 1.15, z + 14], [x + 2.15, y + 1.15, z + 14], [x + 2.6, y + 1.15, z + 14]], MAT.concrete, 2);
      const col = cyl(c, x + 2.6, y + 0.45, 0.2, z, 46, TONE.sand15, null, [0.2, 0.4, 0.6, 0.8]); ladder(c, col[0] + 6, col[1] + 46 + 2, 46, true); for (const f of [0.35, 0.7]) ringRail(c, col[0], col[1] + 46 * f, 0.26 * TW * 0.707, 0.26 * TH * 0.707);
    },
    a(c, x, y, s, z, t, b, g) { const tp = P(x + 2.6, y + 0.45, z + 46); if (g && g.on) { light(c, tp[0], tp[1] - 2, PAL.lamp.red, t, 1.6); if (b && b._act > 0) steam(c, tp[0], tp[1], t, x, '230,240,235', 0.5); } } },
  foundry: { top: 60,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, TONE.slate3); box(c, x + 0.25, y + 0.3, 2.5, 2.4, z, 14, TONE.bone4, { seams: 5, band: [0.25, 'rgba(79,160,255,.7)', 1.4], door: 0.5 });
      // sawtooth clean-room roof with skylights and rooftop air handlers
      for (let k = 0; k < 4; k++) { const a = P(x + 0.35 + k * 0.6, y + 0.35, z + 14), bb = P(x + 0.35 + k * 0.6, y + 2.65, z + 14); c.fillStyle = TONE.bone3; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(a[0] + 8, a[1] - 7); c.lineTo(bb[0] + 8, bb[1] - 7); c.lineTo(bb[0], bb[1]); c.closePath(); c.fill(); if (ARTV.lod > 0.6) litGlass(c, a[0] + 8, a[1] - 7, bb[0] - a[0], 4, bb[1] - a[1], 'rgba(120,170,220,.5)', true); }
      roofUnit(c, x + 2.0, y + 2.0, z + 14, 0.55, TONE.blue12); roofUnit(c, x + 0.45, y + 2.0, z + 14, 0.55, TONE.blue12);
    },
    a(c, x, y, s, z, t, b, g) { if (!(g && g.on)) return; for (let k = 0; k < 4; k++) { const p = P(x + 0.55 + k * 0.6, y + 2.7, z + 8); c.fillStyle = 'rgba(120,170,255,' + (0.6 + 0.4 * Math.sin(t * 2 + k)).toFixed(2) + ')'; c.fillRect(p[0] - 3, p[1] - 2, 6, 3); } if (ARTV.lod > 0.9) for (const [a, d] of [[2.27, 2.27], [0.72, 2.27]]) { const f = P(x + a, y + d, z + 19); fan(c, f[0], f[1], 5, t * 6 + a); } } },
  greenhouse: { top: 46,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.pad);
      for (let r = 0; r < 3; r++) { const a = P(x + 0.15, y + r + 0.5, z), bb = P(x + 2.85, y + r + 0.5, z); c.fillStyle = 'rgba(110,190,90,.9)'; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(bb[0], bb[1]); c.lineTo(bb[0], bb[1] - 4); c.lineTo(a[0], a[1] - 4); c.fill();
        if (ARTV.lod > 0.8) for (let k = 0; k < 8; k++) { const q = P(x + 0.3 + k * 0.33, y + r + 0.5, z + 4); c.fillStyle = k % 2 ? TONE.green13 : TONE.green6; c.beginPath(); c.arc(q[0], q[1] - 1.5, 2, 0, 7); c.fill(); } }
    },
    o(c, x, y, s, z) {
      for (let r = 0; r < 3; r++) { const a = P(x + 0.1, y + r + 0.5, z), bb = P(x + 2.9, y + r + 0.5, z); const g = c.createLinearGradient(0, a[1] - 18, 0, a[1]); g.addColorStop(0, 'rgba(220,250,255,.55)'); g.addColorStop(1, 'rgba(140,210,230,.25)');
        c.fillStyle = g; c.beginPath(); c.moveTo(a[0] - 10, a[1] + 5); c.quadraticCurveTo(a[0], a[1] - 22, a[0] + 10, a[1] - 5); c.lineTo(bb[0] + 10, bb[1] - 5); c.quadraticCurveTo(bb[0], bb[1] - 22, bb[0] - 10, bb[1] + 5); c.closePath(); c.fill(); c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = 0.6; c.stroke();
        if (ARTV.lod > 1.05) { c.strokeStyle = 'rgba(255,255,255,.22)'; c.beginPath(); for (let k = 1; k < 6; k++) { const q = P(x + 0.1 + k * 0.47, y + r + 0.5, z); c.moveTo(q[0] - 10, q[1] + 5); c.quadraticCurveTo(q[0], q[1] - 22, q[0] + 10, q[1] - 5); } c.stroke(); }
        if (ARTV.lit) { c.fillStyle = 'rgba(255,120,220,.14)'; c.fill(); } }
    } },
  bloomfarm: { top: 46,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.pad2);
      // raised planter beds under a mesh shade canopy
      for (let r = 0; r < 2; r++) box(c, x + 0.2, y + 0.25 + r * 0.85, 1.6, 0.6, z, 4, MAT.padWarm, { top: TONE.rust1, edge: false });
      for (const [a, d] of [[0.15, 0.15], [1.85, 0.15], [0.15, 1.85], [1.85, 1.85]]) pole(c, x + a, y + d, z, 20, MAT.concrete, 1.4);
    },
    a(c, x, y, s, z, t, b, g) { const act = g && g.on; for (let r = 0; r < 2; r++) for (let k = 0; k < 5; k++) { const p = P(x + 0.35 + k * 0.32, y + 0.55 + r * 0.85, z + 4), sw = Math.sin(t * 1.2 + k + r) * 1.2; c.strokeStyle = TONE.green7; c.lineWidth = 0.9; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[0] + sw, p[1] - 6); c.stroke(); c.fillStyle = act ? 'rgba(225,245,185,.95)' : TONE.green14; c.beginPath(); c.arc(p[0] + sw, p[1] - 7, 2.6, 0, 7); c.fill(); if (act && ARTV.night > 0.3) glow(c, p[0] + sw, p[1] - 7, 8, '220,255,170', 0.4); } const q = [P(x + 0.15, y + 0.15, z + 20), P(x + 1.85, y + 0.15, z + 20), P(x + 1.85, y + 1.85, z + 20), P(x + 0.15, y + 1.85, z + 20)]; poly(c, q, 'rgba(210,200,180,.22)', 'rgba(230,220,200,.55)', 0.8); } },
  // 2.4: a research station: a main hall under a glazed ridge, a clean-room annex with a sample lock, and one of three
  // instruments (a dish, a telescope dome, cryogenic tanks) on the back court
  lab: { top: 66, k: b => vary(b, 3),
    s(c, x, y, s, z, b) {
      const v = vary(b, 3); pad(c, x, y, s, z, MAT.padCool);
      if (v === 2) { for (const [a, d] of [[1.36, 0.36], [1.66, 0.5]]) sphere(c, x + a, y + d, 0.2, z + 3, TONE.teal5); if (ARTV.lod > 0.8) pipe(c, [[x + 1.36, y + 0.55, z + 3], [x + 1.2, y + 0.7, z + 3]], MAT.pipe, 1.4); }
      else if (v === 1) { cyl(c, x + 1.52, y + 0.44, 0.3, z, 12, MAT.steel, null, [0.5]); domeCap(c, x + 1.52, y + 0.44, 0.3, z + 12, 9, MAT.sphere); const q = P(x + 1.52, y + 0.44, z + 12); c.strokeStyle = MAT.glassDk; c.lineWidth = 2; c.beginPath(); c.moveTo(q[0] - 1, q[1] - 9); c.quadraticCurveTo(q[0] + 4, q[1] - 7, q[0] + 5, q[1] - 1); c.stroke(); }
      else { cyl(c, x + 1.52, y + 0.42, 0.13, z, 16, MAT.steel2); }
      // the main hall
      box(c, x + 0.16, y + 0.2, 0.98, 1.58, z, 14, MAT.hull, { seams: 3, win: { n: 4, at: 0.5, h: 3, both: false }, band: [0.88, hexA(MAT.violet, 0.8), 1.5], door: 0.5 });
      // its glazed ridge: two panes either side of a bright spine
      const x0 = x + 0.36, x1 = x + 0.98, xm = x + 0.67, y0 = y + 0.34, y1 = y + 1.62, zr = z + 14, zt = z + 20;
      const A0 = P(xm, y0, zt), A1 = P(xm, y1, zt), B0 = P(x1, y0, zr), B1 = P(x1, y1, zr), C0 = P(x0, y0, zr), C1 = P(x0, y1, zr);
      const gl = ARTV.lit ? 'rgba(' + PAL.emit.window + ',.8)' : hexA(MAT.glass, 0.82), gl2 = ARTV.lit ? 'rgba(' + PAL.emit.window + ',.62)' : shade(MAT.glass, -0.34);
      poly(c, [C0, A0, A1, C1], ARTV.lit ? gl : shade(MAT.glass, 0.25)); poly(c, [A0, B0, B1, A1], gl2); poly(c, [C1, A1, B1], gl);
      if (ARTV.lit && ARTV.emit) ARTV.emit.push([A1[0] - 5, A1[1] + 1, 9, 4, 0]);
      if (ARTV.lod > 0.7) { c.strokeStyle = 'rgba(255,252,244,.7)'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(A0[0], A0[1]); c.lineTo(A1[0], A1[1]); for (let k = 0; k <= 4; k++) { const f = k / 4, yy = y0 + (y1 - y0) * f, a = P(x0, yy, zr), m = P(xm, yy, zt), q = P(x1, yy, zr); c.moveTo(a[0], a[1]); c.lineTo(m[0], m[1]); c.lineTo(q[0], q[1]); } c.stroke(); }
      // the clean-room annex: a glass front, a sample lock and air handling on the roof
      box(c, x + 1.18, y + 0.86, 0.64, 0.92, z, 9, MAT.panel, { seams: 1 });
      if (ARTV.lod > 0.55) { const a = P(x + 1.26, y + 1.78, z + 7.4), b2 = P(x + 1.74, y + 1.78, z + 7.4); litGlass(c, a[0], a[1], b2[0] - a[0], 4.6, b2[1] - a[1]); const d = P(x + 1.82, y + 1.6, z + 7), e = P(x + 1.82, y + 1.2, z + 7); litGlass(c, d[0], d[1], e[0] - d[0], 4, e[1] - d[1]); }
      roofUnit(c, x + 1.26, y + 0.98, z + 9, 0.3); railing(c, [[x + 1.2, y + 1.76], [x + 1.8, y + 1.76], [x + 1.8, y + 0.9]], z + 9);
      { const lp = P(x + 1.0, y + 1.78, z); ladder(c, lp[0], lp[1], 13); }
      if (ARTV.lod > 0.8) pipe(c, [[x + 1.14, y + 0.7, z + 10], [x + 1.4, y + 0.7, z + 10], [x + 1.4, y + 0.86, z + 7]], MAT.pipe, 1.5);
    },
    a(c, x, y, s, z, t, b, g) {
      const v = vary(b, 3), on = g && g.on;
      if (!v) { const q = P(x + 1.52, y + 0.42, z + 17), w = Math.sin(t * 0.22 + (b ? b.id : 0)) * 0.9; c.save(); c.translate(q[0], q[1] - 3); c.rotate(-0.5 + w * 0.35); c.fillStyle = MAT.steel2; c.beginPath(); c.ellipse(0, 1.4, 11, 4.6, 0, 0, 7); c.fill(); c.fillStyle = MAT.hull; c.beginPath(); c.ellipse(0, 0, 11, 4.4, 0, 0, 7); c.fill(); if (ARTV.lod > 0.8) { c.strokeStyle = MAT.steel2; c.lineWidth = 0.8; c.beginPath(); c.moveTo(-8, 0); c.lineTo(0, -8); c.lineTo(8, 0); c.stroke(); c.fillStyle = ORANGE; c.fillRect(-1.2, -9.4, 2.4, 2.4); } c.restore(); }
      if (on) { const l = P(x + 0.67, y + 1.62, z + 21); light(c, l[0], l[1], MAT.violet, t + (b ? b.id : 0), 1.8); }
      if (on && v === 2) { const q = P(x + 1.36, y + 0.36, z + 16); steam(c, q[0], q[1], t, x, '220,240,255', 0.5); }
    } },
  // 2.4: a drum with a railed gallery under a panelled radome, an instrument shed and a lattice weather mast
  observatory: { top: 78,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.padCool);
      const cx = x + 0.86, cy = y + 0.86, d0 = cyl(c, cx, cy, 0.66, z, 13, MAT.hull, MAT.panel, [0.3, 0.62]);
      // lit slits round the drum
      for (let k = 0; k < 5; k++) { const a = Math.PI * (0.16 + k * 0.17), wx = d0[0] + Math.cos(a) * 0.66 * TW * 0.707, wy = d0[1] + 7 + Math.sin(a) * 0.66 * TH * 0.707; if (ARTV.lod > 0.55) litGlass(c, wx - 2.4, wy - 2, 4.8, 3.4, 0); }
      ringRail(c, d0[0], d0[1], 0.62 * TW * 0.707, 0.62 * TH * 0.707);
      const rr = 0.46 * 24, r0 = sphere(c, cx, cy, 0.46, z + 14, MAT.sphere), my = r0[1] + rr;
      if (ARTV.lod > 0.8) { // the radome's panel seams
        c.save(); c.beginPath(); c.arc(r0[0], my, rr - 0.3, 0, 7); c.clip(); c.strokeStyle = hexA(TONE.blue10, 0.55); c.lineWidth = 0.6; c.beginPath();
        for (const f of [-0.5, 0, 0.5]) { c.moveTo(r0[0] + rr * Math.sqrt(1 - f * f), my + f * rr); c.ellipse(r0[0], my + f * rr, rr * Math.sqrt(1 - f * f), rr * 0.24, 0, 0, Math.PI); }
        for (const w of [0.35, 0.8]) { c.moveTo(r0[0] + rr * w, my); c.ellipse(r0[0], my, rr * w, rr, 0, 0, 6.284); } c.stroke(); c.restore();
      }
      box(c, x + 1.3, y + 1.28, 0.5, 0.5, z, 9, MAT.panel, { win: { n: 1, at: 0.5, h: 2.6 }, band: [0.84, hexA(TEAL, 0.9), 1.3] }); roofUnit(c, x + 1.36, y + 1.34, z + 9, 0.24);
      { const m = P(x + 1.62, y + 1.0, z); lattice(c, m[0], m[1], 46, 5, MAT.frame2, 7); if (ARTV.lod > 0.8) { c.fillStyle = MAT.hull; c.fillRect(m[0] - 5, m[1] - 32, 4, 5); c.fillStyle = ORANGE; c.fillRect(m[0] - 1.6, m[1] - 40, 3.2, 1.6); c.fillRect(m[0] - 2.2, m[1] - 24, 4.4, 1.6); } }
      { const l = P(x + 0.4, y + 1.36, z); ladder(c, l[0], l[1] + 2, 13); }
    },
    a(c, x, y, s, z, t, b, g) { const m = P(x + 1.62, y + 1.0, z + 47), a = t * (g && g.on ? 5 : 0.5); c.strokeStyle = MAT.hull; c.lineWidth = 1; c.beginPath(); for (let k = 0; k < 3; k++) { const ang = a + k * 2.094; c.moveTo(m[0], m[1]); c.lineTo(m[0] + Math.cos(ang) * 6, m[1] + Math.sin(ang) * 2.4); } c.stroke(); c.fillStyle = MAT.hull; for (let k = 0; k < 3; k++) { const ang = a + k * 2.094; c.beginPath(); c.arc(m[0] + Math.cos(ang) * 6, m[1] + Math.sin(ang) * 2.4, 1.5, 0, 7); c.fill(); } if (g && g.on) light(c, m[0], m[1] - 4, TONE.red4, t, 1.4); } },
  // 2.4: a glazed podium, a finned tower and the open shaft head on its roof under a lattice gantry
  institute: { top: 98,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.padCool);
      box(c, x + 0.2, y + 0.2, 2.6, 2.6, z, 10, MAT.hull2, { seams: 6 });
      // the glass arcade round the podium
      if (ARTV.lod > 0.5) for (let k = 0; k < 6; k++) { const f = 0.32 + k * 0.41; if (k !== 2) { const a = P(x + f, y + 2.8, z + 7.6), b2 = P(x + f + 0.3, y + 2.8, z + 7.6); litGlass(c, a[0], a[1], b2[0] - a[0], 4.8, b2[1] - a[1]); } const d = P(x + 2.8, y + f + 0.3, z + 7.6), e = P(x + 2.8, y + f, z + 7.6); litGlass(c, d[0], d[1], e[0] - d[0], 4.8, e[1] - d[1]); }
      // the entrance: steps and a canopy
      { const a = P(x + 1.12, y + 2.8, z), b2 = P(x + 1.46, y + 2.8, z); poly(c, [a, b2, [b2[0], b2[1] - 7], [a[0], a[1] - 7]], TONE.ink3); box(c, x + 1.04, y + 2.8, 0.5, 0.14, z, 1.6, MAT.concrete, { edge: false }); poly(c, [P(x + 1.04, y + 2.8, z + 8), P(x + 1.54, y + 2.8, z + 8), P(x + 1.54, y + 2.96, z + 7), P(x + 1.04, y + 2.96, z + 7)], ORANGE); }
      railing(c, [[x + 0.24, y + 2.76], [x + 2.76, y + 2.76], [x + 2.76, y + 0.24]], z + 10);
      roofUnit(c, x + 2.36, y + 0.4, z + 10, 0.34); roofUnit(c, x + 2.36, y + 0.9, z + 10, 0.34); if (ARTV.lod > 0.7) sphere(c, x + 0.44, y + 2.42, 0.2, z + 11, TONE.teal5);
      // the tower: corner fins and three storeys of glass
      box(c, x + 0.68, y + 0.68, 1.64, 1.64, z + 10, 20, MAT.hull, { band: [0.94, hexA(MAT.violet, 0.9), 1.8] });
      if (ARTV.lod > 0.5) for (const h of [14, 19.5, 25]) { const a = P(x + 0.82, y + 2.32, z + h + 3), b2 = P(x + 2.18, y + 2.32, z + h + 3), d = P(x + 2.32, y + 2.18, z + h + 3), e = P(x + 2.32, y + 0.82, z + h + 3); litGlass(c, a[0], a[1], b2[0] - a[0], 2.8, b2[1] - a[1]); litGlass(c, d[0], d[1], e[0] - d[0], 2.8, e[1] - d[1]); }
      if (ARTV.lod > 0.7) { c.strokeStyle = MAT.panel; c.lineWidth = 1.6; c.beginPath(); for (let k = 0; k <= 4; k++) { const a = P(x + 0.7 + k * 0.4, y + 2.34, z + 10), b2 = P(x + 2.34, y + 0.7 + k * 0.4, z + 10); c.moveTo(a[0], a[1]); c.lineTo(a[0], a[1] - 19); c.moveTo(b2[0], b2[1]); c.lineTo(b2[0], b2[1] - 19); } c.stroke(); }
      // the shaft head: a dark mouth in a violet ring, and the gantry astride it
      const p = P(x + 1.5, y + 1.5, z + 30); c.fillStyle = TONE.ink3; c.beginPath(); c.ellipse(p[0], p[1], 15, 7.5, 0, 0, 7); c.fill(); c.strokeStyle = MAT.steel; c.lineWidth = 3; c.stroke(); c.strokeStyle = MAT.violet; c.lineWidth = 1.4; c.stroke();
      for (const a of [-1, 1]) lattice(c, p[0] + a * 15, p[1] + 1, 32, 3.4, MAT.frame2, 6);
      c.fillStyle = shade(MAT.panel, -0.3); c.fillRect(p[0] - 19, p[1] - 32, 38, 2.4); c.fillStyle = MAT.panel; c.fillRect(p[0] - 19, p[1] - 35, 38, 3.4); c.fillStyle = ORANGE; c.fillRect(p[0] - 4, p[1] - 36.6, 8, 2);
    },
    a(c, x, y, s, z, t, b, g) { const p = P(x + 1.5, y + 1.5, z + 30), k = (Math.sin(t * 0.4) + 1) / 2, ly = p[1] - 27 + k * 22; if (ARTV.lod > 0.7) { c.strokeStyle = TONE.ink1; c.lineWidth = 0.8; c.beginPath(); c.moveTo(p[0], p[1] - 32); c.lineTo(p[0], ly); c.stroke(); } if (g && g.on) { glow(c, p[0], p[1], 18, '180,140,255', 0.35); c.strokeStyle = 'rgba(180,140,255,.8)'; c.lineWidth = 1.4; for (let q = 0; q < 2; q++) { c.beginPath(); c.ellipse(p[0], p[1] - 10 - q * 8, 13 - q * 3, 4.4 - q, Math.sin(t * 0.5 + q) * 0.2, 0, 7); c.stroke(); } } c.fillStyle = PAL.lamp.gold; c.fillRect(p[0] - 4, ly, 8, 5); } },
  mirror: { top: 80,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.pad2); box(c, x + 0.3, y + 2.0, 2.4, 0.75, z, 10, MAT.panel, { seams: 3, win: { n: 4, at: 0.5, h: 2.4, both: false }, door: 0.8 });
      const p = P(x + 1.4, y + 1.2, z); for (const [dx, dy] of [[-14, 0], [12, 3], [0, -6]]) { c.strokeStyle = TONE.bone1; c.lineWidth = 1.8; c.beginPath(); c.moveTo(p[0] + dx, p[1] + dy); c.lineTo(p[0], p[1] - 30); c.stroke(); }
      c.save(); c.translate(p[0], p[1] - 40); c.rotate(-0.45);
      const g = c.createLinearGradient(-28, 0, 28, 0); g.addColorStop(0, TONE.blue12); g.addColorStop(0.5, TONE.teal9); g.addColorStop(1, TONE.blue10);
      c.fillStyle = TONE.stone1; c.beginPath(); c.ellipse(0, 2, 28, 10, 0, 0, 7); c.fill(); c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, 27, 9, 0, 0, 7); c.fill();
      if (ARTV.lod > 0.8) { c.strokeStyle = 'rgba(80,100,120,.4)'; c.lineWidth = 0.6; c.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI; c.moveTo(0, 0); c.lineTo(Math.cos(a) * 27, Math.sin(a) * 9); c.moveTo(0, 0); c.lineTo(-Math.cos(a) * 27, -Math.sin(a) * 9); } c.stroke(); }
      c.restore();
    },
    a(c, x, y, s, z, t, b, g) { if (!(g && g.on)) return; const p = P(x + 1.4, y + 1.2, z); c.strokeStyle = 'rgba(255,240,200,' + (0.25 + 0.2 * Math.sin(t * 1.5)).toFixed(2) + ')'; c.lineWidth = 2; c.beginPath(); c.moveTo(p[0] + 6, p[1] - 46); c.lineTo(p[0] + 30, p[1] - 140); c.stroke(); } },
  array: { top: 64,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, TONE.slate2);
      const m = P(x + 1.5, y + 1.5, z); c.fillStyle = TONE.blue3; c.beginPath(); c.ellipse(m[0], m[1], 30, 15, 0, 0, 7); c.fill(); c.fillStyle = TONE.teal1; c.beginPath(); c.ellipse(m[0], m[1] - 1, 25, 12.5, 0, 0, 7); c.fill();
      // obelisks with crystal tips around the pool (back half; the front half is drawn over)
      for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; if (Math.sin(a) > 0) continue; const px = x + 1.5 + Math.cos(a) * 1.15, py = y + 1.5 + Math.sin(a) * 1.15; box(c, px - 0.1, py - 0.1, 0.2, 0.2, z, 24 + (k % 2) * 8, TONE.slate1, { edge: false }); }
    },
    o(c, x, y, s, z) { for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; if (Math.sin(a) <= 0) continue; const px = x + 1.5 + Math.cos(a) * 1.15, py = y + 1.5 + Math.sin(a) * 1.15; box(c, px - 0.1, py - 0.1, 0.2, 0.2, z, 24 + (k % 2) * 8, TONE.slate1, { edge: false }); } },
    a(c, x, y, s, z, t, b, g) { const act = g && g.on, m = P(x + 1.5, y + 1.5, z); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283, tp = P(x + 1.5 + Math.cos(a) * 1.15, y + 1.5 + Math.sin(a) * 1.15, z + 26 + (k % 2) * 8); c.fillStyle = act ? 'rgba(120,255,230,' + (0.5 + 0.4 * Math.sin(t * 2 + k)).toFixed(2) + ')' : TONE.teal2; c.beginPath(); c.moveTo(tp[0], tp[1] - 6); c.lineTo(tp[0] + 2.5, tp[1]); c.lineTo(tp[0], tp[1] + 2); c.lineTo(tp[0] - 2.5, tp[1]); c.fill(); }
      if (!act) return; glow(c, m[0], m[1] - 4, 28, '140,255,230', 0.5); const ph = (t % 2) / 2; c.strokeStyle = 'rgba(140,255,230,' + (0.5 * (1 - ph)).toFixed(2) + ')'; c.lineWidth = 1.5; c.beginPath(); c.ellipse(m[0], m[1] - 1, 6 + ph * 28, 3 + ph * 14, 0, 0, 7); c.stroke(); } },
  vault: { top: 56,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.padCool);
      // an earth-bermed bunker with a glass roof over rows of cryo pods
      const q = (a, b, h) => P(x + a, y + b, z + h);
      poly(c, [q(0.2, 2.8, 0), q(2.8, 2.8, 0), q(2.6, 2.55, 10), q(0.4, 2.55, 10)], TONE.rust5); poly(c, [q(2.8, 0.2, 0), q(2.8, 2.8, 0), q(2.55, 2.6, 10), q(2.55, 0.4, 10)], TONE.rust2);
      box(c, x + 0.4, y + 0.4, 2.15, 2.15, z, 10, TONE.bone3, { edge: false, win: { n: 4, at: 0.5, h: 2 } });
      for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) { const p = q(0.65 + k * 0.5, 0.75 + r * 0.6, 10); c.fillStyle = TONE.blue15; c.beginPath(); c.ellipse(p[0], p[1], 6, 3, 0.46, 0, 7); c.fill(); c.fillStyle = TONE.teal5; c.beginPath(); c.ellipse(p[0], p[1] - 0.8, 4, 1.8, 0.46, 0, 7); c.fill(); }
      poly(c, [q(0.4, 0.4, 16), q(2.55, 0.4, 16), q(2.55, 2.55, 12), q(0.4, 2.55, 12)], 'rgba(170,220,240,.28)', 'rgba(230,245,255,.6)', 0.8);
      const m = q(1.5, 2.8, 0); c.fillStyle = TONE.slate1; c.fillRect(m[0] - 7, m[1] - 7, 14, 7);
    },
    a(c, x, y, s, z, t, b, g) { const m = P(x + 1.5, y + 2.8, z); if (g && g.on) { c.fillStyle = 'rgba(159,224,255,' + (0.7 + 0.3 * Math.sin(t)).toFixed(2) + ')'; c.fillRect(m[0] - 6, m[1] - 6, 12, 1.6); const p = P(x + 1.5, y + 1.5, z + 12); glow(c, p[0], p[1], 30, '160,220,255', 0.18 + 0.08 * Math.sin(t * 1.2)); } } }
};
// ---------- Reshaping Kessa ----------
Object.assign(ART, {
  hazeforge: { top: 96,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.pad2);
      box(c, x + 0.2, y + 1.3, 2.6, 1.45, z, 14, TONE.rust6, { seams: 4, win: { n: 4, at: 0.6, h: 2.4 }, door: 0.25, band: [0.3, 'rgba(232,138,60,.75)', 1.4] });
      // three kiln stacks, tallest at the back, ringed with heat bands
      for (const [a, d, h] of [[0.6, 0.6, 62], [1.5, 0.5, 70], [2.4, 0.7, 56]]) { cyl(c, x + a, y + d, 0.3, z, h, MAT.pad2, MAT.iron, [0.2, 0.5, 0.8]); if (ARTV.lod > 0.7) { const q = P(x + a, y + d, z + h * 0.82); c.strokeStyle = ORANGE; c.lineWidth = 1.6; c.beginPath(); c.ellipse(q[0], q[1], 13.6, 6.8, 0, 0, Math.PI); c.stroke(); } }
      if (ARTV.lod > 0.8) pipe(c, [[x + 0.6, y + 0.9, z + 10], [x + 0.6, y + 1.3, z + 10]], MAT.pad, 2.2), pipe(c, [[x + 2.4, y + 1.0, z + 10], [x + 2.4, y + 1.3, z + 10]], MAT.pad, 2.2);
      const m = P(x + 1.5, y + 2.75, z + 6); c.fillStyle = TONE.ink3; c.fillRect(m[0] - 9, m[1] - 6, 18, 6);
    },
    a(c, x, y, s, z, t, b, g) {
      if (!(g && g.on)) return; const m = P(x + 1.5, y + 2.75, z + 6); c.fillStyle = 'rgba(255,150,60,' + (0.75 + 0.25 * Math.sin(t * 3)).toFixed(2) + ')'; c.fillRect(m[0] - 8, m[1] - 5, 16, 4.5); glow(c, m[0], m[1] - 2, 16, '255,140,60', 0.4);
      if (ARTV.lod < 0.5) return;
      // thick ochre haze rolls out of the stacks and climbs high
      for (const [a, d, h, sd] of [[0.6, 0.6, 62, 1], [1.5, 0.5, 70, 2], [2.4, 0.7, 56, 3]]) { const q = P(x + a, y + d, z + h); for (let k = 0; k < 4; k++) { const ph = (t * 0.12 + k / 4 + sd * 0.29) % 1, al = 0.34 * (1 - ph) * Math.min(1, ph * 6); c.fillStyle = 'rgba(214,160,104,' + al.toFixed(3) + ')'; c.beginPath(); c.arc(q[0] + Math.sin(ph * 2 + sd) * 6 + ph * 26, q[1] - ph * 70, 5 + ph * 18, 0, 7); c.fill(); } }
    } },
  lichen: { top: 64,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.pad2);
      cyl(c, x + 0.75, y + 1.15, 0.5, z, 16, TONE.green5, TONE.green11, [0.3, 0.7]); box(c, x + 1.3, y + 0.25, 0.5, 0.55, z, 8, TONE.sand11, { win: { n: 1, at: 0.5, h: 2 } });
      pole(c, x + 0.75, y + 1.15, z + 16, 24, MAT.frame2, 2); if (ARTV.lod > 0.8) pipe(c, [[x + 1.15, y + 1.15, z + 4], [x + 1.45, y + 0.8, z + 4]], MAT.pipe, 1.6);
    },
    a(c, x, y, s, z, t, b, g) { const p = P(x + 0.75, y + 1.15, z + 40), act = g && g.on, a = act ? t * 0.8 : 0.4, ex = p[0] + Math.cos(a) * 20, ey = p[1] + Math.sin(a) * 8; c.strokeStyle = TONE.sand15; c.lineWidth = 1.8; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(ex, ey); c.stroke(); c.fillStyle = MAT.frame2; c.beginPath(); c.arc(p[0], p[1], 2.4, 0, 7); c.fill();
      if (act && ARTV.lod > 0.55) for (let k = 0; k < 4; k++) { const ph = (t * 0.5 + k / 4) % 1; c.fillStyle = 'rgba(170,220,120,' + (0.35 * (1 - ph)).toFixed(3) + ')'; c.beginPath(); c.arc(ex + ph * 14, ey + ph * 8 - ph * 6, 2 + ph * 7, 0, 7); c.fill(); } } },
  seedvault: { top: 62,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.pad2);
      // an earth-covered archive mound with a concrete portal and a glass growing house on top
      const q = (a, b, h) => P(x + a, y + b, z + h); const mg = c.createLinearGradient(0, q(1.5, 1.5, 22)[1], 0, q(1.5, 2.9, 0)[1]); mg.addColorStop(0, TONE.gold1); mg.addColorStop(1, TONE.rust2);
      c.fillStyle = mg; c.beginPath(); const m0 = q(0.2, 2.8, 0), m1 = q(2.8, 2.8, 0), m2 = q(2.8, 0.2, 0); c.moveTo(m0[0], m0[1]); c.quadraticCurveTo(q(0.6, 0.6, 30)[0], q(0.6, 0.6, 30)[1], m2[0], m2[1]); c.lineTo(m1[0], m1[1]); c.closePath(); c.fill();
      if (ARTV.lod > 0.8) { c.fillStyle = 'rgba(120,150,70,.55)'; for (let k = 0; k < 9; k++) { const p = q(0.8 + (k % 3) * 0.6, 1.0 + ((k / 3) | 0) * 0.55, 14); c.beginPath(); c.ellipse(p[0], p[1], 6, 2.6, 0, 0, 7); c.fill(); } }
      box(c, x + 1.15, y + 2.3, 0.7, 0.55, z, 12, MAT.panel, { door: 0.5, win: { n: 2, at: 0.66, h: 2 } }); poly(c, [q(1.1, 2.3, 12), q(1.9, 2.3, 12), q(1.9, 2.85, 16), q(1.1, 2.85, 16)], TONE.sand15);
      const gp = P(x + 1.3, y + 1.1, z + 18); c.fillStyle = 'rgba(160,220,200,.45)'; c.beginPath(); c.ellipse(gp[0], gp[1], 16, 8, 0, Math.PI, 0); c.bezierCurveTo(gp[0] + 16, gp[1] - 14, gp[0] - 16, gp[1] - 14, gp[0] - 16, gp[1]); c.fill(); c.strokeStyle = 'rgba(240,250,255,.6)'; c.lineWidth = 0.8; c.stroke();
      if (ARTV.lod > 0.8) { c.fillStyle = TONE.green10; for (let k = -2; k <= 2; k++) { c.beginPath(); c.arc(gp[0] + k * 5, gp[1] - 3, 2.2, 0, 7); c.fill(); } }
    },
    a(c, x, y, s, z, t, b, g) { if (!(g && g.on)) return; const d = P(x + 1.5, y + 2.85, z + 3); c.fillStyle = 'rgba(160,255,190,' + (0.6 + 0.3 * Math.sin(t)).toFixed(2) + ')'; c.fillRect(d[0] - 3, d[1] - 6, 6, 1.5); if (ARTV.night > 0.3) glow(c, d[0], d[1] - 6, 14, '160,255,190', 0.4); } },
  lodestone: { top: 110,
    s(c, x, y, s, z) {
      pad(c, x, y, s, z, MAT.padCool);
      box(c, x + 0.2, y + 2.1, 1.1, 0.7, z, 10, TONE.bone3, { win: { n: 2, at: 0.5, h: 2.4 }, door: 0.5 });
      // two pylons hold a great upright ring of superconducting coil
      const cx = isoX(x + 1.6, y + 1.4), cy = isoY(x + 1.6, y + 1.4, z) - 50;
      for (const sx of [-1, 1]) { c.fillStyle = MAT.steel2; c.beginPath(); c.moveTo(cx + sx * 30, cy + 54); c.lineTo(cx + sx * 36, cy + 54); c.lineTo(cx + sx * 40, cy + 6); c.lineTo(cx + sx * 34, cy + 6); c.fill(); }
      c.lineWidth = 9; c.strokeStyle = TONE.rust4; c.beginPath(); c.ellipse(cx, cy, 42, 40, 0.5, 0, 7); c.stroke();
      c.lineWidth = 6; c.strokeStyle = MAT.crateA; c.beginPath(); c.ellipse(cx, cy, 42, 40, 0.5, 0, 7); c.stroke();
      if (ARTV.lod > 0.8) { c.lineWidth = 1; c.strokeStyle = 'rgba(255,220,170,.55)'; c.beginPath(); c.ellipse(cx, cy, 42, 40, 0.5, Math.PI * 1.05, Math.PI * 1.6); c.stroke(); c.strokeStyle = 'rgba(60,30,10,.4)'; c.beginPath(); for (let k = 0; k < 24; k++) { const a = k / 24 * 6.283, ca = Math.cos(a), sa = Math.sin(a), rx = ca * 42 * Math.cos(0.5) - sa * 40 * Math.sin(0.5), ry = ca * 42 * Math.sin(0.5) + sa * 40 * Math.cos(0.5); c.moveTo(cx + rx * 0.9, cy + ry * 0.9); c.lineTo(cx + rx * 1.1, cy + ry * 1.1); } c.stroke(); }
    },
    a(c, x, y, s, z, t, b, g) { if (!(g && g.on)) return; const cx = isoX(x + 1.6, y + 1.4), cy = isoY(x + 1.6, y + 1.4, z) - 50; glow(c, cx, cy, 34, '120,200,255', 0.22 + 0.08 * Math.sin(t * 2));
      c.strokeStyle = 'rgba(140,210,255,.55)'; c.lineWidth = 1.2; for (let k = 0; k < 3; k++) { const ph = (t * 0.4 + k / 3) % 1; c.beginPath(); c.ellipse(cx, cy, 14 + ph * 26, 40 + ph * 30, 0.5, 0, 7); c.globalAlpha = 1 - ph; c.stroke(); } c.globalAlpha = 1;
      if (Math.sin(t * 7) > 0.7) { const a = t * 3, px = cx + Math.cos(a) * 42 * 0.88, py = cy + Math.sin(a) * 40 * 0.88; c.strokeStyle = TONE.blue16; c.lineWidth = 1; c.beginPath(); c.moveTo(px, py); c.lineTo(px + 5, py - 6); c.lineTo(px + 1, py - 9); c.stroke(); } } },
  fieldfarm: { top: 40,
    s(c, x, y, s, z) {
      // furrowed rows of crops in the open, alternating green and gold, a pivot tower in the middle and a shed
      poly(c, [P(x + 0.05, y + 0.05, z), P(x + s - 0.05, y + 0.05, z), P(x + s - 0.05, y + s - 0.05, z), P(x + 0.05, y + s - 0.05, z)], TONE.rust3);
      for (let r = 0; r < 9; r++) { const y0 = y + 0.15 + r * 0.31, col = r % 3 === 2 ? TONE.gold2 : r % 2 ? TONE.green4 : TONE.green8; poly(c, [P(x + 0.15, y0, z + 1.5), P(x + s - 0.15, y0, z + 1.5), P(x + s - 0.15, y0 + 0.2, z + 1.5), P(x + 0.15, y0 + 0.2, z + 1.5)], col);
        if (ARTV.lod > 1) { c.fillStyle = 'rgba(255,255,220,.18)'; for (let k = 0; k < 9; k++) { const q = P(x + 0.3 + k * 0.29, y0 + 0.1, z + 2.5); c.fillRect(q[0] - 1, q[1] - 1, 2, 1.4); } } }
      cyl(c, x + 1.5, y + 1.5, 0.12, z, 12, MAT.frame2); box(c, x + 2.35, y + 2.35, 0.5, 0.5, z, 8, TONE.sand2, { door: 0.5 });
    },
    a(c, x, y, s, z, t, b, g) { const a = (g && g.on ? t * 0.12 : 0.3) + (b ? b.id : 0), p = P(x + 1.5, y + 1.5, z + 11), L = 1.35, e = P(x + 1.5 + Math.cos(a) * L, y + 1.5 + Math.sin(a) * L, z + 8);
      c.strokeStyle = TONE.sand15; c.lineWidth = 1.6; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(e[0], e[1]); c.stroke(); for (let k = 1; k <= 3; k++) { const q = [p[0] + (e[0] - p[0]) * k / 3, p[1] + (e[1] - p[1]) * k / 3]; c.strokeStyle = MAT.pad; c.lineWidth = 1; c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(q[0], q[1] + 7); c.stroke(); if (g && g.on && ARTV.lod > 0.7) { c.fillStyle = 'rgba(170,215,255,.35)'; c.beginPath(); c.ellipse(q[0], q[1] + 8, 4, 1.6, 0, 0, 7); c.fill(); } } } }
});
