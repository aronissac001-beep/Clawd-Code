// The sim host (v0.8 WRK, docs/FEATURES-v08.md F10): where the sim runs. js/main.js and js/ui/app.js talk to a host
// instead of the sim directly, so the same shell plays a hold on the main thread or in a module worker.
//   { mode, state, send(cmd), step(n), save(opts), hash(), stats(), setSpeed(x), setHidden(v), onFrame(fn), stop() }
// MainHost: today's code path, unchanged: the state is the live state, send is applyCommand with the determinism
//   log, step ticks and dispatches; step, hash, stats return values.
// WorkerHost: the sim runs in core/simworker.js; `state` is the read-only mirror (core/mirror.js) the renderer and
//   the UI read. send validates against the mirror (the same validator the worker runs) and queues the command:
//   the worker applies it at the next tick boundary, in arrival order, and acks it with the next patch (onAck).
//   step, hash, stats, save return Promises. With `debug`, every 1,000 ticks the mirror is checked against a hold
//   rebuilt from a worker save blob (stateHash of both; host.checks).
// No module here touches the DOM; Worker and performance are used only where they exist.

import { applyCommand, validateCommand } from './commands.js';
import { step as stepSim } from './sim.js';
import { dispatch } from './events.js';
import { stateHash, checkState } from './state.js';
import { applyPatch } from './mirror.js';
import { saveBlob, loadBlob } from '../save/colonysave.js';
import { pristineOf } from '../save/pristine.js';
import { TPS } from './time.js';
import { clockNow as now, later, cancel } from '../../engine/loop.js';

// A worker first says that its code has loaded ('alive'), then that the hold has ('ready'): a big hold on an old phone
// takes its time, a worker that says nothing at all is given up.
export const ALIVE_MS = 8000, READY_MS = 30000;
export const CHECK_EVERY = 1000;

/** Can this browser run the sim in a module worker? (Module workers: Safari 15+, Chrome 80+.) */
export function workerSupported() {
  if (typeof Worker !== 'function') return false;
  // a module worker throws at construction where `type: 'module'` is not understood (it reads the option's getter)
  let ok = false;
  try {
    const opts = { get type() { ok = true; return 'module'; } };
    const w = new Worker(URL.createObjectURL(new Blob([''], { type: 'text/javascript' })), opts);
    w.terminate();
  } catch (_) { return false; }
  return ok;
}

const spawn = (url = null) => new Worker(url || new URL('./simworker.js', import.meta.url), { type: 'module' });
let spare = null;   // { w, alive }: a worker started while the title shows, its code loaded before a hold is opened
/** Start the worker the next hold will take (WorkerHost.start). */
export function warmWorker() {
  if (spare || !workerSupported()) return;
  const k = { w: null, alive: false };
  try { k.w = spawn(); } catch (_) { return; }
  k.w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); if (spare === k) spare = null; k.w.terminate(); };
  k.w.onmessage = (e) => { if (e.data && e.data.t === 'alive') k.alive = true; };
  spare = k;
}

export class MainHost {
  constructor(s, { log = [] } = {}) { this.mode = 'main'; this.state = s; this.log = log; this.frames = []; }
  /** then(result): the command's full result (here at once; the worker calls it when the command is applied). */
  send(cmd, then = null) { const r = applyCommand(this.state, cmd, this.log); if (then) { try { then(r); } catch (_) { /* the UI's */ } } return r; }
  step(n = 1) { const s = this.state; stepSim(s, n); dispatch(s); return s.tick; }
  save(opts = {}) { return saveBlob(this.state, undefined, opts); }
  hash() { return stateHash(this.state); }
  stats() { const s = this.state; return { tick: s.tick, hash: stateHash(s), col: s.col.length, bld: s.bld.filter(Boolean).length, items: s.items.filter(Boolean).length, errors: checkState(s).length }; }
  setSpeed() {} setHidden() {} stop() {}
  alpha() { return null; }
  onFrame(fn) { this.frames.push(fn); return () => {}; }
}

export class WorkerHost {
  /**
   * m: the mirror state (the hold as the main thread loaded it; the worker's first post makes it exactly the
   * worker's). opts: debug (the 1,000-tick mirror check), mark(i) (the renderer's chunk dirty API), onAck(acks),
   * onFail(reason) (the worker died after it was ready), url (the worker script; tests).
   */
  constructor(m, { debug = false, mark = null, onAck = null, onFail = null, url = null } = {}) {
    this.mode = 'worker'; this.state = m; this.debug = debug; this.mark = mark; this.onAck = onAck; this.onFail = onFail;
    this.url = url; this.w = null; this.seq = 0; this.pending = new Map(); this.frames = []; this.thens = new Map();
    this.speed = -1; this.hidden = false; this.dead = false; this.ready = false;
    this.lastAt = 0; this.lastTick = m.tick; this.applyMs = []; this.patches = 0; this.bytes = 0; this.bytesSince = now();
    this.checks = []; this.checkAt = new Map(); this.nextCheck = (Math.floor(m.tick / CHECK_EVERY) + 1) * CHECK_EVERY; this.checking = false;
    this.lastBlob = null;   // { bytes, tick }: the newest save the worker made (the synchronous pagehide quick-save)
  }
  /** Start the worker on the hold `boot` = { bytes, pristine, realm, stage, flags, speed }. Resolves when it is ready. */
  start(boot) {
    return new Promise((resolve, reject) => {
      let done = false, timer = null;
      const fail = (why) => { if (done) { this._died(why); return; } done = true; cancel(timer); this._kill(); reject(new Error(why)); };
      const wait = (ms) => { cancel(timer); timer = later(() => fail('the worker did not answer in time'), ms); };
      const k = this.url ? null : spare;
      if (k) spare = null;
      let w;
      try { w = this.w = k ? k.w : spawn(this.url); } catch (e) { fail(String(e && e.message || e)); return; }
      wait(k && k.alive ? READY_MS : ALIVE_MS);
      w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); fail('worker error: ' + (e && (e.message || e.type) || 'unknown')); };
      w.onmessageerror = () => fail('a worker message could not be read');
      w.onmessage = (e) => {
        const d = e.data || {};
        if (d.t === 'alive') { if (!done) wait(READY_MS); return; }
        if (d.t === 'ready') { if (!done) { done = true; cancel(timer); this.ready = true; resolve(d); } return; }
        if (d.t === 'fail') { fail(d.err || 'the worker could not load the hold'); return; }
        this._msg(d);
      };
      this.speed = typeof boot.speed === 'number' ? boot.speed : 0;
      try { w.postMessage({ t: 'boot', ...boot, speed: this.speed }); } catch (e) { fail('the hold could not be sent to the worker: ' + String(e && e.message || e)); }
    });
  }
  _kill() { if (this.w) { try { this.w.terminate(); } catch (_) { /* gone */ } } this.w = null; }
  _died(why) {
    if (this.dead) return;
    this.dead = true; this._kill();
    for (const p of this.pending.values()) p.reject(new Error(why));
    this.pending.clear();
    if (this.onFail) this.onFail(why);
  }
  _msg(d) {
    if (d.t === 'f') {
      const r = applyPatch(this.state, d, { mark: this.mark });
      if (this.applyMs.length >= 600) this.applyMs.shift();
      this.applyMs.push(r.ms);
      this.patches++; this.bytes += d.bytes || 0;
      this.lastAt = now(); this.lastTick = d.tick;
      if (d.check) this.checkAt.set(d.check, { hash: stateHash(this.state), tick: this.state.tick });
      if (d.acks && this.thens.size) {
        for (const [id, ok, reason, data] of d.acks) {
          const fn = this.thens.get(id);
          if (!fn) continue;
          this.thens.delete(id);
          try { fn({ ...(data || {}), ok, ...(ok ? {} : { reason: reason || '' }) }); } catch (_) { /* the UI's */ }
        }
      }
      if (d.acks && this.onAck) { try { this.onAck(d.acks); } catch (_) { /* the UI's */ } }
      for (const fn of this.frames) { try { fn(d); } catch (_) { /* a listener */ } }
      if (this.debug && !this.checking && d.tick >= this.nextCheck) { this.nextCheck = (Math.floor(d.tick / CHECK_EVERY) + 1) * CHECK_EVERY; this.check().catch(() => null); }
      return;
    }
    if (d.t === 're') {
      const p = this.pending.get(d.id);
      if (!p) return;
      this.pending.delete(d.id);
      if (d.err) p.reject(new Error(d.err)); else p.resolve(d.v);
    }
  }
  _ask(t, extra = {}) {
    if (this.dead || !this.w) return Promise.reject(new Error('the worker has stopped'));
    const id = ++this.seq;
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.w.postMessage({ t, id, ...extra }); });
  }
  /**
   * Validate against the mirror and queue: { ok, queued } now; the worker's own result comes back with a patch, and
   * then(result) is called with it (its plain fields, mirror.js ackData) once the worker has applied the command.
   */
  send(cmd, then = null) {
    const no = (r) => { if (then) { try { then(r); } catch (_) { /* the UI's */ } } return r; };
    if (this.dead || !this.w) return no({ ok: false, reason: 'the hold is not running' });
    const reason = validateCommand(this.state, cmd);
    if (reason) return no({ ok: false, reason });
    const id = ++this.seq;
    if (then) { if (this.thens.size > 256) this.thens.clear(); this.thens.set(id, then); }
    this.w.postMessage({ t: 'cmd', id, cmd: JSON.parse(JSON.stringify(cmd)) });
    return { ok: true, queued: true, id };
  }
  step(n = 1) { return this._ask('step', { n }).then((t) => { dispatch(this.state); return t; }); }
  hash() { return this._ask('hash'); }
  stats() { return this._ask('stats').then((x) => ({ ...x, ...this.mirrorStats() })); }
  log() { return this._ask('log'); }
  /** The worker's save bytes (the main thread alone writes IndexedDB). */
  async save(opts = {}) {
    const r = await this._ask('save', { embed: !!opts.embed });
    if (!opts.embed) this.lastBlob = { bytes: r.bytes, tick: r.tick };
    return r.bytes;
  }
  /** { bytes, tick, hash } at one tick (after a full patch): the reload and mirror checks. */
  snapshot() {
    const id = this.seq + 1;
    return this._ask('check').then((r) => { const at = this.checkAt.get(id); this.checkAt.delete(id); return { ...r, mirror: at ? at.hash : null, mirrorTick: at ? at.tick : -1 }; });
  }
  setSpeed(x) { if (x === this.speed || this.dead || !this.w) return; this.speed = x; this.w.postMessage({ t: 'speed', v: x }); }
  setHidden(v) { v = !!v; if (v === this.hidden || this.dead || !this.w) return; this.hidden = v; this.w.postMessage({ t: 'hidden', v }); }
  /** Interpolation for the picture: how far the hold is into its next tick since the last patch (null: no patch yet). */
  alpha(t = now()) {
    if (!this.lastAt || !(this.speed > 0)) return null;
    return Math.max(0, Math.min(1, ((t - this.lastAt) * TPS * this.speed) / 1000));
  }
  onFrame(fn) { this.frames.push(fn); return () => { const k = this.frames.indexOf(fn); if (k >= 0) this.frames.splice(k, 1); }; }
  stop() { if (this.w) { try { this.w.postMessage({ t: 'stop' }); } catch (_) { /* gone */ } } this.dead = true; this._kill(); for (const p of this.pending.values()) p.reject(new Error('stopped')); this.pending.clear(); }
  /** Kill the worker as a crash would (tests: the fallback). */
  crash() { this._died('the worker was stopped'); }
  mirrorStats() {
    const a = this.applyMs.slice().sort((x, y) => x - y), t = now(), secs = Math.max(0.001, (t - this.bytesSince) / 1000);
    return { mode: 'worker', patches: this.patches, applyP95: a.length ? a[Math.floor(a.length * 0.95)] : 0, applyMax: a.length ? a[a.length - 1] : 0, bytesPerS: this.bytes / secs };
  }
  resetMeters() { this.applyMs = []; this.bytes = 0; this.bytesSince = now(); }
  /**
   * The mirror check: the worker posts a full patch and its save blob at the same tick; the blob is loaded here and
   * its stateHash must equal the mirror's (and the worker's). Resolves { tick, ok, mirror, blob, worker }.
   */
  async check() {
    this.checking = true;
    try {
      const r = await this.snapshot();
      const p = pristineOf(this.state);
      const t = await loadBlob(r.bytes, p ? { pristine: p } : {});
      // the mirror's hash was taken as the check's own patch landed (later patches may have moved it on since)
      const res = { tick: r.tick, mirror: r.mirror, blob: stateHash(t), worker: r.hash };
      res.ok = res.mirror === res.blob && res.blob === res.worker && r.mirrorTick === r.tick;
      this.checks.push(res);
      if (!res.ok && typeof console !== 'undefined') console.error('mirror check failed', res);
      return res;
    } finally { this.checking = false; }
  }
}
