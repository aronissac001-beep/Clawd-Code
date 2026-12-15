// Every texture is drawn in code with Canvas 2D: the board face, the table, dice
// faces, deed cards. Nothing is downloaded.
import * as THREE from 'three';
import { GROUP_COLORS, GROUP_LABEL, TILES } from '../engine/board';
import type { TileDef } from '../engine/types';
import { LAKE, LOT_V, ROAD_R, ROAD_W } from './city';
import { C, H, JAIL_CELL, S, W, tileLocal, tileRect } from './layout';

export const PALETTE = {
  board: '#f6ecd6',
  boardEdge: '#e9dbbb',
  ink: '#2b211b',
  inkSoft: '#6d5a4a',
  line: 'rgba(59,44,34,0.35)',
  felt: '#1d5b58',
  feltDark: '#154542',
  gold: '#d9a441',
  goldLight: '#f3d488',
  red: '#d6453d',
};

export const FONT = '"Avenir Next", "Avenir", "Nunito", "Trebuchet MS", "Segoe UI", system-ui, sans-serif';

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, maxW: number) {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT}`;
  while (ctx.measureText(text).width > maxW && s > 6) {
    s -= 1;
    ctx.font = `${weight} ${s}px ${FONT}`;
  }
  return s;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------- icons (unit = px)

function iconTrain(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = PALETTE.ink;
  roundRect(ctx, -s * 0.38, -s * 0.5, s * 0.76, s * 0.82, s * 0.16);
  ctx.fill();
  ctx.fillStyle = PALETTE.board;
  roundRect(ctx, -s * 0.28, -s * 0.38, s * 0.56, s * 0.3, s * 0.06);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-s * 0.18, s * 0.12, s * 0.07, 0, Math.PI * 2);
  ctx.arc(s * 0.18, s * 0.12, s * 0.07, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = s * 0.07;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-s * 0.2, s * 0.36); ctx.lineTo(-s * 0.36, s * 0.52);
  ctx.moveTo(s * 0.2, s * 0.36); ctx.lineTo(s * 0.36, s * 0.52);
  ctx.stroke();
  ctx.restore();
}

function iconBulb(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  const g = ctx.createRadialGradient(0, -s * 0.12, s * 0.05, 0, -s * 0.12, s * 0.6);
  g.addColorStop(0, 'rgba(255,214,90,0.9)');
  g.addColorStop(1, 'rgba(255,214,90,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, -s * 0.12, s * 0.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f7c948';
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = s * 0.06;
  ctx.beginPath(); ctx.arc(0, -s * 0.15, s * 0.3, Math.PI * 0.8, Math.PI * 2.2); ctx.lineTo(s * 0.14, s * 0.22); ctx.lineTo(-s * 0.14, s * 0.22); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = PALETTE.ink;
  roundRect(ctx, -s * 0.15, s * 0.26, s * 0.3, s * 0.18, s * 0.04); ctx.fill();
  ctx.restore();
}

function iconDrop(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#3d8fd6';
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = s * 0.06;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.5);
  ctx.bezierCurveTo(s * 0.15, -s * 0.25, s * 0.38, -s * 0.05, s * 0.38, s * 0.15);
  ctx.arc(0, s * 0.15, s * 0.38, 0, Math.PI);
  ctx.bezierCurveTo(-s * 0.38, -s * 0.05, -s * 0.15, -s * 0.25, 0, -s * 0.5);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.beginPath(); ctx.ellipse(-s * 0.14, s * 0.1, s * 0.07, s * 0.13, -0.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function iconQuestion(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath();
  for (let k = 0; k < 16; k++) {
    const r = k % 2 ? s * 0.38 : s * 0.5;
    const a = (k / 16) * Math.PI * 2;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.ink;
  ctx.font = `900 ${s * 0.62}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, s * 0.04);
  ctx.restore();
}

function iconHall(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#4a7fb8';
  ctx.beginPath();
  ctx.moveTo(-s * 0.48, -s * 0.12); ctx.lineTo(0, -s * 0.46); ctx.lineTo(s * 0.48, -s * 0.12);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(-s * 0.46, s * 0.32, s * 0.92, s * 0.12);
  for (let k = 0; k < 4; k++) ctx.fillRect(-s * 0.36 + k * s * 0.22, -s * 0.06, s * 0.1, s * 0.36);
  ctx.restore();
}

function iconCoins(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  for (let k = 0; k < 4; k++) {
    ctx.fillStyle = k % 2 ? '#e8b43f' : '#f3cc5c';
    ctx.strokeStyle = '#8a6215';
    ctx.lineWidth = s * 0.04;
    ctx.beginPath(); ctx.ellipse(0, s * 0.3 - k * s * 0.16, s * 0.34, s * 0.12, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

function iconBoat(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath();
  ctx.moveTo(-s * 0.5, s * 0.1); ctx.lineTo(s * 0.5, s * 0.1); ctx.lineTo(s * 0.3, s * 0.35); ctx.lineTo(-s * 0.35, s * 0.35);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = s * 0.05;
  ctx.beginPath(); ctx.moveTo(0, -s * 0.5); ctx.lineTo(0, s * 0.04); ctx.lineTo(s * 0.36, s * 0.04); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-s * 0.05, -s * 0.36); ctx.lineTo(-s * 0.05, s * 0.04); ctx.lineTo(-s * 0.34, s * 0.04); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------- board face

export function drawBoard(size: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!;
  const k = size / S; // px per world unit

  // Base: warm card stock with a soft vignette (fake AO toward the bevelled rim).
  ctx.fillStyle = PALETTE.board;
  ctx.fillRect(0, 0, size, size);
  const rim = ctx.createRadialGradient(size / 2, size / 2, size * 0.3, size / 2, size / 2, size * 0.75);
  rim.addColorStop(0, 'rgba(120,90,50,0)');
  rim.addColorStop(1, 'rgba(120,90,50,0.16)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, size, size);
  // Paper grain.
  const grain = ctx.createImageData(256, 256);
  for (let p = 0; p < grain.data.length; p += 4) {
    const v = Math.random() * 255;
    grain.data[p] = grain.data[p + 1] = grain.data[p + 2] = v;
    grain.data[p + 3] = 9;
  }
  const gc = document.createElement('canvas');
  gc.width = gc.height = 256;
  gc.getContext('2d')!.putImageData(grain, 0, 0);
  ctx.fillStyle = ctx.createPattern(gc, 'repeat')!;
  ctx.fillRect(0, 0, size, size);

  // Centre panel.
  drawCentre(ctx, k, size);

  // Tiles.
  for (const t of TILES) {
    const r = tileRect(t.i);
    ctx.save();
    ctx.translate((r.x + H) * k, (r.z + H) * k);
    ctx.rotate(r.side * (Math.PI / 2));
    if (r.corner) drawCorner(ctx, t, k);
    else drawTile(ctx, t, k);
    ctx.restore();
  }

  // Grid lines between tiles and around the inner square.
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = Math.max(2, k * 0.025);
  ctx.strokeRect(C * k, C * k, (S - 2 * C) * k, (S - 2 * C) * k);
  ctx.strokeRect(k * 0.02, k * 0.02, size - k * 0.04, size - k * 0.04);
  return cv;
}

function drawTile(ctx: CanvasRenderingContext2D, t: TileDef, k: number) {
  const w = W * k;
  const h = C * k;
  const x0 = -w / 2;
  const y0 = -h / 2;
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = Math.max(2, k * 0.02);
  ctx.strokeRect(x0, y0, w, h);
  ctx.fillStyle = PALETTE.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const pad = w * 0.08;

  const name = (y: number, size = 0.15, weight = 800) => {
    ctx.font = `${weight} ${k * size}px ${FONT}`;
    const lines = wrapText(ctx, t.name.toUpperCase(), w - pad * 2);
    lines.forEach((ln, n) => {
      fitFont(ctx, ln, weight, k * size, w - pad * 2);
      ctx.fillText(ln, 0, y + n * k * size * 1.12);
    });
    return lines.length;
  };
  const price = (label: string) => {
    ctx.font = `700 ${k * 0.15}px ${FONT}`;
    ctx.fillStyle = PALETTE.inkSoft;
    ctx.fillText(label, 0, h / 2 - k * 0.17);
    ctx.fillStyle = PALETTE.ink;
  };

  if (t.kind === 'street') {
    // Colour band with a soft gloss.
    const bandH = h * 0.24;
    ctx.fillStyle = GROUP_COLORS[t.group!];
    ctx.fillRect(x0, y0, w, bandH);
    const gl = ctx.createLinearGradient(0, y0, 0, y0 + bandH);
    gl.addColorStop(0, 'rgba(255,255,255,0.35)');
    gl.addColorStop(0.5, 'rgba(255,255,255,0)');
    gl.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = gl;
    ctx.fillRect(x0, y0, w, bandH);
    ctx.strokeRect(x0, y0, w, bandH);
    ctx.fillStyle = PALETTE.ink;
    name(y0 + bandH + k * 0.2);
    price(`$${t.price}`);
    return;
  }
  if (t.kind === 'station') {
    name(y0 + k * 0.2, 0.135);
    iconTrain(ctx, 0, k * 0.08, k * 0.5);
    price(`$${t.price}`);
    return;
  }
  if (t.kind === 'utility') {
    name(y0 + k * 0.2, 0.15);
    if (t.i === 12) iconBulb(ctx, 0, k * 0.1, k * 0.55);
    else iconDrop(ctx, 0, k * 0.1, k * 0.5);
    price(`$${t.price}`);
    return;
  }
  if (t.kind === 'tax') {
    name(y0 + k * 0.2, 0.15);
    if (t.tax === 200) iconCoins(ctx, 0, k * 0.08, k * 0.55);
    else iconBoat(ctx, 0, k * 0.08, k * 0.55);
    price(`PAY $${t.tax}`);
    return;
  }
  if (t.kind === 'fortune') {
    ctx.fillStyle = 'rgba(217,164,65,0.12)';
    ctx.fillRect(x0, y0, w, h);
    ctx.fillStyle = PALETTE.ink;
    name(y0 + k * 0.22, 0.16);
    iconQuestion(ctx, 0, k * 0.2, k * 0.62);
    return;
  }
  if (t.kind === 'townhall') {
    ctx.fillStyle = 'rgba(74,127,184,0.1)';
    ctx.fillRect(x0, y0, w, h);
    ctx.fillStyle = PALETTE.ink;
    name(y0 + k * 0.22, 0.15);
    iconHall(ctx, 0, k * 0.2, k * 0.6);
  }
}

function drawCorner(ctx: CanvasRenderingContext2D, t: TileDef, k: number) {
  const h = C * k;
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = Math.max(2, k * 0.02);
  ctx.strokeRect(-h / 2, -h / 2, h, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.ink;
  // Corners read diagonally, like a classic board.
  ctx.save();
  if (t.kind === 'go') {
    ctx.fillStyle = 'rgba(217,164,65,0.18)';
    ctx.fillRect(-h / 2, -h / 2, h, h);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = PALETTE.red;
    ctx.font = `900 ${k * 0.42}px ${FONT}`;
    ctx.fillText('PAYDAY', 0, -k * 0.05);
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `700 ${k * 0.14}px ${FONT}`;
    ctx.fillText('COLLECT $200 AS YOU PASS', 0, -k * 0.38);
    // Big arrow pointing along the direction of travel (toward -u for side 0).
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = PALETTE.red;
    ctx.beginPath();
    const ay = h * 0.34;
    ctx.moveTo(h * 0.36, ay - k * 0.06); ctx.lineTo(-h * 0.16, ay - k * 0.06); ctx.lineTo(-h * 0.16, ay - k * 0.16);
    ctx.lineTo(-h * 0.42, ay); ctx.lineTo(-h * 0.16, ay + k * 0.16); ctx.lineTo(-h * 0.16, ay + k * 0.06); ctx.lineTo(h * 0.36, ay + k * 0.06);
    ctx.closePath(); ctx.fill();
  } else if (t.kind === 'jail') {
    // Cell in the inner square; "just visiting" lane along the two outer edges.
    const cs = JAIL_CELL.size * k;
    const cx = JAIL_CELL.u * k;
    const cy = JAIL_CELL.v * k;
    ctx.fillStyle = '#f0a33c';
    ctx.fillRect(cx - cs / 2, cy - cs / 2, cs, cs);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(cx - cs / 2, cy - cs / 2, cs, cs * 0.12);
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = k * 0.03;
    ctx.strokeRect(cx - cs / 2, cy - cs / 2, cs, cs);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `900 ${k * 0.2}px ${FONT}`;
    ctx.fillText('LOCKUP', 0, 0);
    ctx.restore();
    ctx.font = `800 ${k * 0.15}px ${FONT}`;
    ctx.save();
    ctx.translate(h / 2 - k * 0.18, -k * 0.2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('JUST', 0, 0);
    ctx.restore();
    ctx.fillText('VISITING', -k * 0.12, h / 2 - k * 0.18);
  } else if (t.kind === 'parking') {
    ctx.rotate(-Math.PI / 4);
    ctx.font = `900 ${k * 0.24}px ${FONT}`;
    ctx.fillText('PICNIC', 0, -k * 0.42);
    ctx.fillText('PARK', 0, k * 0.44);
    // A little tree and a basket.
    ctx.fillStyle = '#7a4b2a';
    ctx.fillRect(-k * 0.04, -k * 0.05, k * 0.08, k * 0.24);
    ctx.fillStyle = '#3aa35b';
    ctx.beginPath(); ctx.arc(0, -k * 0.12, k * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-k * 0.13, -k * 0.02, k * 0.13, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(k * 0.13, -k * 0.02, k * 0.13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c4473a';
    ctx.fillRect(-k * 0.34, k * 0.12, k * 0.68, k * 0.08);
  } else if (t.kind === 'gotojail') {
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = '#1f4fa3';
    ctx.beginPath(); ctx.arc(0, 0, k * 0.36, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PALETTE.goldLight;
    ctx.beginPath();
    for (let n = 0; n < 10; n++) {
      const r = n % 2 ? k * 0.12 : k * 0.27;
      const a = (n / 10) * Math.PI * 2 - Math.PI / 2;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `900 ${k * 0.28}px ${FONT}`;
    ctx.fillText('BUSTED!', 0, -k * 0.55);
    ctx.font = `700 ${k * 0.13}px ${FONT}`;
    ctx.fillText('GO TO THE LOCKUP', 0, k * 0.55);
  }
  ctx.restore();
}

function drawCentre(ctx: CanvasRenderingContext2D, k: number, size: number) {
  // World (x, z) -> canvas px.
  const X = (x: number) => (x + H) * k;
  const inner = H - C; // 4.5
  const rr = (x: number, y: number, w: number, h: number, r: number) => roundRect(ctx, X(x), X(y), w * k, h * k, r * k);

  // City band: warm paving stones.
  ctx.fillStyle = '#d8cfbd';
  ctx.fillRect(X(-inner), X(-inner), 2 * inner * k, 2 * inner * k);
  ctx.save();
  ctx.beginPath();
  ctx.rect(X(-inner), X(-inner), 2 * inner * k, 2 * inner * k);
  ctx.clip();
  ctx.strokeStyle = 'rgba(120,100,80,0.12)';
  ctx.lineWidth = Math.max(1, k * 0.012);
  for (let d = -inner; d < inner; d += 0.25) {
    ctx.beginPath(); ctx.moveTo(X(d), X(-inner)); ctx.lineTo(X(d), X(inner)); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(X(-inner), X(d)); ctx.lineTo(X(inner), X(d)); ctx.stroke();
  }
  ctx.restore();

  // Plots: a lawn pad with a kerb in the colour of the set, next to every tile.
  for (const t of TILES) {
    const r = tileRect(t.i);
    if (r.corner) continue;
    const c = tileLocal(t.i, 0, LOT_V);
    ctx.save();
    ctx.translate(X(c.x), X(c.z));
    ctx.rotate(r.side * (Math.PI / 2));
    const s = 0.86 * k;
    let fill = '#8cc775';
    if (t.kind === 'station') fill = '#bdb5a5';
    else if (t.kind === 'tax' && t.i === 38) fill = '#3f88b8';
    else if (t.kind === 'tax') fill = '#cfc6b3';
    else if (t.kind === 'townhall') fill = '#b9d6a8';
    else if (t.kind === 'fortune') fill = '#e8d7a4';
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    roundRect(ctx, -s / 2 + k * 0.02, -s / 2 + k * 0.03, s, s, k * 0.08);
    ctx.fill();
    ctx.fillStyle = fill;
    roundRect(ctx, -s / 2, -s / 2, s, s, k * 0.08);
    ctx.fill();
    if (t.group) {
      ctx.fillStyle = GROUP_COLORS[t.group];
      roundRect(ctx, -s / 2, s / 2 - k * 0.09, s, k * 0.09, k * 0.03);
      ctx.fill();
    }
    ctx.restore();
  }

  // Ring road with a dashed centre line.
  const ro = ROAD_R + ROAD_W / 2;
  const ri = ROAD_R - ROAD_W / 2;
  ctx.fillStyle = '#9a9488';
  rr(-ro - 0.06, -ro - 0.06, (ro + 0.06) * 2, (ro + 0.06) * 2, 0.9);
  ctx.fill();
  ctx.fillStyle = '#4b4b52';
  rr(-ro, -ro, ro * 2, ro * 2, 0.85);
  ctx.fill();
  ctx.strokeStyle = '#f2d27a';
  ctx.lineWidth = k * 0.03;
  ctx.setLineDash([k * 0.16, k * 0.14]);
  rr(-ROAD_R, -ROAD_R, ROAD_R * 2, ROAD_R * 2, 0.6);
  ctx.stroke();
  ctx.setLineDash([]);

  // Park.
  const pg = ctx.createRadialGradient(X(0), X(0), k * 0.5, X(0), X(0), k * ri * 1.4);
  pg.addColorStop(0, '#8fd07a');
  pg.addColorStop(1, '#5da353');
  ctx.fillStyle = '#9a9488';
  rr(-ri, -ri, ri * 2, ri * 2, 0.3);
  ctx.fill();
  ctx.fillStyle = pg;
  rr(-ri + 0.06, -ri + 0.06, (ri - 0.06) * 2, (ri - 0.06) * 2, 0.26);
  ctx.fill();
  // Mowing stripes.
  ctx.save();
  rr(-ri + 0.06, -ri + 0.06, (ri - 0.06) * 2, (ri - 0.06) * 2, 0.26);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let d = -ri; d < ri; d += 0.5) ctx.fillRect(X(d), X(-ri), 0.25 * k, 2 * ri * k);
  ctx.restore();

  // Paths: a cross from the plaza to the road.
  ctx.fillStyle = '#e6d6ae';
  ctx.fillRect(X(-0.16), X(-ri + 0.06), 0.32 * k, (ri - 0.06) * 2 * k);
  ctx.fillRect(X(-ri + 0.06), X(-0.16), (ri - 0.06) * 2 * k, 0.32 * k);

  // Lake with a sandy shore.
  ctx.fillStyle = '#e6d6ae';
  ctx.beginPath();
  ctx.ellipse(X(LAKE.x), X(LAKE.z), (LAKE.rx + 0.1) * k, (LAKE.rz + 0.1) * k, 0, 0, Math.PI * 2);
  ctx.fill();
  const lg = ctx.createRadialGradient(X(LAKE.x - 0.2), X(LAKE.z - 0.15), k * 0.1, X(LAKE.x), X(LAKE.z), k * LAKE.rx);
  lg.addColorStop(0, '#6cb8e0');
  lg.addColorStop(1, '#2f74a6');
  ctx.fillStyle = lg;
  ctx.beginPath();
  ctx.ellipse(X(LAKE.x), X(LAKE.z), LAKE.rx * k, LAKE.rz * k, 0, 0, Math.PI * 2);
  ctx.fill();

  // Central plaza where the dice land.
  ctx.fillStyle = '#efe3c6';
  ctx.beginPath();
  ctx.arc(X(0), X(0.15), 1.65 * k, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = k * 0.04;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(160,120,60,0.25)';
  ctx.lineWidth = k * 0.012;
  for (let r = 0.4; r < 1.6; r += 0.3) {
    ctx.beginPath();
    ctx.arc(X(0), X(0.15), r * k, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Title on the plaza, diagonal.
  ctx.save();
  ctx.translate(X(0), X(0.15));
  ctx.rotate(-Math.PI / 4);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${k * 0.52}px ${FONT}`;
  ctx.fillStyle = 'rgba(90,60,20,0.25)';
  ctx.fillText('RENTOPIA', k * 0.03, k * 0.04 - k * 0.55);
  const tg = ctx.createLinearGradient(0, -k * 0.8, 0, -k * 0.3);
  tg.addColorStop(0, '#e9b94f');
  tg.addColorStop(1, '#b5782a');
  ctx.fillStyle = tg;
  ctx.fillText('RENTOPIA', 0, -k * 0.55);
  ctx.font = `800 ${k * 0.13}px ${FONT}`;
  ctx.fillStyle = 'rgba(110,80,40,0.7)';
  ctx.fillText('THE CITY OF PORT LUMEN', 0, -k * 0.18);
  ctx.restore();
}

// ---------------------------------------------------------------- table

export function drawTable(size: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!;
  // Walnut planks.
  const planks = 7;
  const pw = size / planks;
  for (let p = 0; p < planks; p++) {
    const base = [92, 58, 36];
    const v = (p * 37) % 11 - 5;
    ctx.fillStyle = `rgb(${base[0] + v * 2},${base[1] + v},${base[2] + v})`;
    ctx.fillRect(p * pw, 0, pw, size);
    // Grain lines.
    for (let n = 0; n < 40; n++) {
      ctx.strokeStyle = `rgba(${n % 3 ? 40 : 140},${n % 3 ? 22 : 90},${n % 3 ? 10 : 50},${0.06 + Math.random() * 0.08})`;
      ctx.lineWidth = 1 + Math.random() * 3;
      ctx.beginPath();
      const x = p * pw + Math.random() * pw;
      ctx.moveTo(x, 0);
      for (let y = 0; y <= size; y += size / 16) ctx.lineTo(x + Math.sin(y * 0.01 + n) * pw * 0.05, y);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(p * pw, 0, 2, size);
  }
  // Pool of lamp light, fading to the dark room.
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.12, size / 2, size / 2, size * 0.5);
  g.addColorStop(0, 'rgba(255,190,120,0.10)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.15)');
  g.addColorStop(1, 'rgba(18,10,8,0.97)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return cv;
}

/** Soft blurred blob used as a contact shadow / glow sprite. */
export function drawBlob(size: number, color = '0,0,0'): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, `rgba(${color},1)`);
  g.addColorStop(0.4, `rgba(${color},0.55)`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return cv;
}

// ---------------------------------------------------------------- dice

/** 3x2 atlas of die faces. Values in atlas order: 1..6, or speed die faces. */
export function drawDiceAtlas(faces: (number | string)[], body: string, pip: string): HTMLCanvasElement {
  const cell = 128;
  const cv = document.createElement('canvas');
  cv.width = cell * 3;
  cv.height = cell * 2;
  const ctx = cv.getContext('2d')!;
  faces.forEach((f, n) => {
    const cx = (n % 3) * cell;
    const cy = Math.floor(n / 3) * cell;
    ctx.fillStyle = body;
    ctx.fillRect(cx, cy, cell, cell);
    const g = ctx.createRadialGradient(cx + cell / 2, cy + cell / 2, cell * 0.2, cx + cell / 2, cy + cell / 2, cell * 0.75);
    g.addColorStop(0, 'rgba(255,255,255,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = g;
    ctx.fillRect(cx, cy, cell, cell);
    ctx.fillStyle = pip;
    if (typeof f === 'number') {
      const P: Record<number, number[][]> = {
        1: [[0.5, 0.5]],
        2: [[0.28, 0.28], [0.72, 0.72]],
        3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
        4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]],
        5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
        6: [[0.28, 0.25], [0.72, 0.25], [0.28, 0.5], [0.72, 0.5], [0.28, 0.75], [0.72, 0.75]],
      };
      for (const [px, py] of P[f]) {
        ctx.beginPath();
        ctx.arc(cx + px * cell, cy + py * cell, cell * (f === 1 ? 0.12 : 0.095), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (f === 'bus') {
        ctx.save();
        ctx.translate(cx + cell / 2, cy + cell / 2);
        roundRect(ctx, -cell * 0.32, -cell * 0.24, cell * 0.64, cell * 0.4, cell * 0.08);
        ctx.fill();
        ctx.fillStyle = body;
        for (let w = 0; w < 3; w++) ctx.fillRect(-cell * 0.26 + w * cell * 0.18, -cell * 0.18, cell * 0.13, cell * 0.12);
        ctx.fillStyle = pip;
        ctx.beginPath(); ctx.arc(-cell * 0.17, cell * 0.18, cell * 0.07, 0, Math.PI * 2); ctx.arc(cell * 0.17, cell * 0.18, cell * 0.07, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      } else {
        // Express: a lightning bolt.
        ctx.save();
        ctx.translate(cx + cell / 2, cy + cell / 2);
        ctx.beginPath();
        ctx.moveTo(cell * 0.08, -cell * 0.36); ctx.lineTo(-cell * 0.2, cell * 0.06); ctx.lineTo(0, cell * 0.06);
        ctx.lineTo(-cell * 0.08, cell * 0.36); ctx.lineTo(cell * 0.22, -cell * 0.06); ctx.lineTo(cell * 0.02, -cell * 0.06);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
  });
  return cv;
}

// ---------------------------------------------------------------- deed card (3D purchase card)

export function drawDeed(i: number): HTMLCanvasElement {
  const t = TILES[i];
  const w = 360;
  const h = 480;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#fffaf0';
  roundRect(ctx, 0, 0, w, h, 26);
  ctx.fill();
  ctx.strokeStyle = 'rgba(43,33,27,0.25)';
  ctx.lineWidth = 6;
  roundRect(ctx, 12, 12, w - 24, h - 24, 18);
  ctx.stroke();
  const head = t.group ? GROUP_COLORS[t.group] : t.kind === 'station' ? '#3b3a46' : '#6a5d8f';
  ctx.fillStyle = head;
  roundRect(ctx, 24, 24, w - 48, 120, 12);
  ctx.fill();
  ctx.fillStyle = t.group === 'yellow' || t.group === 'lightblue' ? PALETTE.ink : '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 20px ${FONT}`;
  ctx.fillText(t.group ? `${GROUP_LABEL[t.group].toUpperCase()} SET` : t.kind === 'station' ? 'STATION' : 'WORKS', w / 2, 56);
  fitFont(ctx, t.name.toUpperCase(), 900, 36, w - 70);
  ctx.fillText(t.name.toUpperCase(), w / 2, 102);
  ctx.fillStyle = PALETTE.ink;
  ctx.font = `700 24px ${FONT}`;
  const rows: [string, string][] = [];
  if (t.kind === 'street') {
    rows.push(['Rent', `$${t.rent![0]}`], ['Full set', `$${t.rent![0] * 2}`]);
    for (let n = 1; n <= 4; n++) rows.push([`${n} house${n > 1 ? 's' : ''}`, `$${t.rent![n]}`]);
    rows.push(['Hotel', `$${t.rent![5]}`]);
  } else if (t.kind === 'station') {
    rows.push(['1 station', '$25'], ['2 stations', '$50'], ['3 stations', '$100'], ['4 stations', '$200']);
  } else {
    rows.push(['One Works', '4x roll'], ['Both Works', '10x roll']);
  }
  rows.forEach(([a, b], n) => {
    const y = 180 + n * 36;
    ctx.textAlign = 'left';
    ctx.fillText(a, 40, y);
    ctx.textAlign = 'right';
    ctx.fillText(b, w - 40, y);
  });
  ctx.textAlign = 'center';
  ctx.font = `800 26px ${FONT}`;
  ctx.fillStyle = PALETTE.red;
  ctx.fillText(`$${t.price}`, w / 2, h - 44);
  return cv;
}

export function canvasTexture(cv: HTMLCanvasElement, anisotropy = 4): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}
