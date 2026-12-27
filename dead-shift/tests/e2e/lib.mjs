// Drives the real game in a phone-sized browser with real touches.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

export async function server(port) {
  const p = spawn('node', ['dist-server/main.js'], { env: { ...process.env, PORT: port, LOG_DIR: mkdtempSync(join(tmpdir(), 'ds-')) }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, no) => { p.stdout.once('data', ok); process.once('exit', () => p.kill()); p.once('exit', () => no(new Error('server stopped'))); });
  return { url: `http://localhost:${port}`, stop: () => p.kill() };
}
export const browser = () => chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Player {
  static async open(b, url, size, scale = 1) {
    const c = await b.newContext({ viewport: size, hasTouch: true, isMobile: true, deviceScaleFactor: scale, serviceWorkers: 'block' }), p = new Player();
    p.c = c; p.page = await c.newPage(); p.cdp = await c.newCDPSession(p.page); p.errors = []; p.size = size;
    p.page.on('pageerror', (e) => p.errors.push(e.stack)); p.page.on('console', (m) => { if (m.type() === 'error') p.errors.push(m.text()); });
    await p.page.goto(url); await p.page.waitForSelector('#load', { state: 'detached', timeout: 20000 }).catch((e) => { throw new Error(`${e.message} ${p.errors.slice(0, 3)}`); }); return p;
  }
  tapText(t) { return this.page.getByText(t, { exact: true }).first().tap(); }
  async start(name, job) {
    await this.page.waitForSelector('.desk'); await this.page.evaluate(() => 0);
    if (job) await this.page.getByRole('button', { name: job, exact: true }).tap();
    await this.tapText('Start the shift'); await this.page.waitForFunction(() => window.deadshift.hud && window.deadshift.st.things.size > 3);
    if (await this.page.locator('#tip .link').count()) await this.page.locator('#tip .link').tap();
  }
  s(fn, arg) { return this.page.evaluate(fn, arg); }
  pos() { return this.s(() => [window.deadshift.st.x, window.deadshift.st.y]); }
  touch(type, pts) { return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }); }
  /** Taps a point on the station, given in tiles. */
  async still() { let was = ''; for (let i = 0; i < 25; i++) { const now = await this.s(() => { const { st, view } = window.deadshift; return [view.origin[0] + st.x * view.scale, view.origin[1] + st.y * view.scale].map(Math.round).join(); }); if (now === was) return; was = now; await sleep(70); } }
  async tapAt(x, y) { await this.still(); const [px, py] = await this.s(([x, y]) => window.deadshift.view.toScreen(x, y), [x, y]); await this.page.touchscreen.tap(px, py); }
  async hold(px, py, ms = 650) { await this.touch('touchStart', [[px, py]]); await sleep(ms); await this.touch('touchEnd', []); }
  async drag(a, b, hold = 60) { await this.touch('touchStart', [a]); for (let i = 1; i <= 8; i++) { await this.touch('touchMove', [[a[0] + ((b[0] - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8]]); await sleep(16); } await sleep(hold); await this.touch('touchEnd', []); }
  async mid(sel) { await this.page.locator(sel).first().scrollIntoViewIfNeeded(); return this.page.locator(sel).first().boundingBox().then((b) => [b.x + b.width / 2, b.y + b.height / 2]); }

  /** Walks to a tile with the thumb pad, planning over what this phone knows of the station. */
  async walk(tx, ty, near = 0.35, limit = 40000) {
    const o = [this.size.width * 0.22, this.size.height - Math.min(150, this.size.height * 0.36)], t0 = Date.now(); let down = false, ok = false;
    while (Date.now() - t0 < limit) {
      const v = await this.s(([tx, ty, near]) => {
        const { st, MAP } = window.deadshift, W = MAP.w, sx = Math.floor(st.x), sy = Math.floor(st.y), gx = Math.floor(tx), gy = Math.floor(ty);
        if (Math.hypot(st.x - tx, st.y - ty) < near) return null;
        const own = window.walkAny, door = new Set([...st.things.values()].filter((t) => t.def.door && (!t.def.door.firelock || !st.blocked(Math.floor(t.x), Math.floor(t.y))) && (own || !t.def.reader?.length)).map((t) => Math.floor(t.y) * W + Math.floor(t.x)));
        const ok = (x, y) => !st.blocked(x, y) || door.has(y * W + x), from = new Map([[gy * W + gx, -1]]), q = [[gx, gy]];
        while (q.length) { const [x, y] = q.shift(); if (x === sx && y === sy) break; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = (y + dy) * W + x + dx; if (!from.has(k) && (ok(x + dx, y + dy) || (x + dx === sx && y + dy === sy))) { from.set(k, y * W + x); q.push([x + dx, y + dy]); } } }
        const n = from.get(sy * W + sx); if (n === undefined) { if (!own) { window.walkAny = true; return [0, 0, 9]; } return 'none'; }
        const [nx, ny] = n < 0 ? [tx, ty] : [(n % W) + 0.5, Math.floor(n / W) + 0.5]; const d = Math.hypot(nx - st.x, ny - st.y) || 1; return [(nx - st.x) / d, (ny - st.y) / d, Math.hypot(st.x - tx, st.y - ty)];
      }, [tx, ty, near]);
      if (!v) { ok = true; break; } if (v === 'none') { if (down) await this.touch('touchEnd', []); return false; }
      const r = v[2] > 2 ? 56 : 30; if (!down) { await this.touch('touchStart', [o]); down = true; }
      await this.touch('touchMove', [[o[0] + v[0] * r, o[1] + v[1] * r]]); await sleep(45);
    }
    if (down) await this.touch('touchEnd', []); await sleep(150);
    return ok;
  }
}

/** A network cable between a phone and the server: can be slow, lossy, or go silent the way a train tunnel does. */
export async function cable(port, target, { delay = 0, loss = 0 } = {}) {
  const net = await import('node:net'); let dead = false; const live = new Set();
  const s = net.createServer((a) => {
    const c = net.connect(target, '127.0.0.1'); live.add(a); live.add(c); a.setNoDelay(); c.setNoDelay();
    const pipe = (from, to) => { // strictly in order, as TCP is: a resent packet holds up the ones behind it
      const q = []; let last = 0, timer = null, ended = false;
      const drain = () => { timer = null; while (q.length && q[0][0] <= Date.now()) { const [, d] = q.shift(); if (!dead && !to.destroyed) to.write(d); } if (q.length) timer = setTimeout(drain, Math.max(1, q[0][0] - Date.now())); else if (ended && !dead) to.end(); };
      from.on('data', (d) => { if (dead) return; last = Math.max(last, Date.now() + delay + (Math.random() < loss ? delay * 2 + 40 : 0)); q.push([last, d]); if (!timer) drain(); });
      from.on('error', () => {}); from.on('close', () => { ended = true; if (!timer) drain(); });
    };
    pipe(a, c); pipe(c, a);
  }).listen(port);
  await new Promise((r) => s.once('listening', r));
  return { url: `http://localhost:${port}`, cut: () => { dead = true; }, mend: () => { for (const x of live) x.destroy(); live.clear(); dead = false; }, stop: () => { for (const x of live) x.destroy(); s.close(); } };
}
