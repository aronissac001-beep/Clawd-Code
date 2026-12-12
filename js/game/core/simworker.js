// The sim in a module worker (v0.8 WRK, docs/FEATURES-v08.md F10). Started by core/simhost.js WorkerHost with
// new Worker(new URL('./simworker.js', import.meta.url), { type: 'module' }). It never touches the DOM.
//
// Messages in (from the main thread):
//   { t: 'boot', bytes, pristine, realm, stage, flags: { climate, air }, speed }   load the hold and start the clock
//   { t: 'cmd', id, cmd }          applied at the next tick boundary, in arrival order; logged [tick, cmd]
//   { t: 'speed', v }              the chosen speed (0 pauses); { t: 'hidden', v } pauses while the page is hidden
//   { t: 'step', id, n }           run n ticks now (debug), reply { t: 're', id, v: tick } after a post
//   { t: 'hash' | 'stats' | 'log', id }               reply { t: 're', id, v }
//   { t: 'save', id, embed }       reply { t: 're', id, v: { bytes, tick } } (bytes transferred) after a post
//   { t: 'check', id }             a full post, then the save bytes (the debug mirror check)
//   { t: 'stop' }                  the clock stops for good
// Messages out: { t: 'ready', tick, hash } once the hold is loaded; { t: 'f', ...patch } (core/mirror.js) at most 30
// times a second (and no more than 300 KB/s: a big patch spaces the next one); { t: 're', id, v | err }; { t: 'fail', err }.
// The clock: engine/loop.js TickClock, fixed ticks (TPS a second at 1x) from the worker's own timer, at most 10 a slice,
// as the main thread's Loop does; speed is not sim state, so the ticks and their hashes are those of the main thread.

import { installSim } from './setup.js';
import { applyCommand } from './commands.js';
import { tick } from './sim.js';
import { drain } from './events.js';
import { stateHash, checkState } from './state.js';
import { BUS } from './bus.js';
import { TPS } from './time.js';
import { MirrorSource, patchBytes } from './mirror.js';
import { onRenderDirty } from '../world/terrain.js';
import { loadBlob, saveBlob } from '../save/colonysave.js';
import { setClimate2 } from '../world/weather.js';
import { setAir } from '../world/air.js';
import { TickClock, clockNow } from '../../engine/loop.js';

const POST_MS = 1000 / 30, BYTES_PER_S = 300 * 1024, GAP_MAX = 250;
const W = { s: null, src: null, log: [], q: [], clock: null, lastPost: 0, gap: POST_MS, since: 0, posted: 0, bytes: 0, tickMs: [] };
const IN_WORKER = typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' && self instanceof WorkerGlobalScope;
const post = (m, transfer) => self.postMessage(m, transfer || []);

function applyQueued() {
  const s = W.s;
  while (W.q.length) {
    const { id, cmd } = W.q.shift();
    let r;
    try { r = applyCommand(s, cmd, W.log); } catch (e) { r = { ok: false, reason: String(e && e.message || e) }; }
    W.src.ack(id, r);
  }
}
/** One tick: the queued commands first (this is a tick boundary), then the tick, then its events. */
function oneTick() {
  const s = W.s;
  applyQueued();
  const t0 = clockNow();
  tick(s);
  if (W.tickMs.length >= 600) W.tickMs.shift();
  W.tickMs.push(clockNow() - t0);
  const ev = drain(s);
  if (ev.length) W.src.addEvents(ev);
}
/** Post what changed (the mirror patch). */
function flush(full = false, check = 0) {
  const { patch, transfer } = W.src.collect({ full });
  if (check) patch.check = check;   // the mirror hashes itself on this patch (the debug mirror check)
  const b = patchBytes(patch);
  W.bytes += b; W.posted++;
  post({ t: 'f', ...patch, bytes: b }, transfer);
  W.lastPost = clockNow(); W.since = 0;
  // a big patch spaces the next one (the posted bytes stay under 300 KB a second), never more than 4 a second apart;
  // the boot post (the whole hold, once) does not count
  W.gap = full && W.posted === 1 ? POST_MS : Math.min(GAP_MAX, Math.max(POST_MS, (b / BYTES_PER_S) * 1000));
}
/** After each clock slice: commands still queued (a paused hold) are applied, and a patch goes when one is due. */
function afterSlice(n, t) {
  const queued = W.q.length > 0;
  if (queued) applyQueued();
  W.since += n;
  if ((W.since > 0 || queued || W.src.acks.length) && t - W.lastPost >= W.gap) flush();
}

function stats() {
  const s = W.s;
  const sorted = W.tickMs.slice().sort((a, b) => a - b);
  return { tick: s.tick, hash: stateHash(s), col: s.col.length, bld: s.bld.filter(Boolean).length, items: s.items.filter(Boolean).length, errors: checkState(s).length,
    tickP95: sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 0, posts: W.posted, bytes: W.bytes, cmds: W.log.length, speed: W.clock ? W.clock.speed : 0 };
}

async function boot(m) {
  installSim({ stage: m.stage || '2' });
  if (m.flags) {
    if (m.flags.climate !== undefined && m.flags.climate !== null) setClimate2(m.flags.climate);
    if (m.flags.air !== undefined && m.flags.air !== null) setAir(m.flags.air);
  }
  const s = await loadBlob(m.bytes, m.pristine ? { pristine: m.pristine } : {});
  if (m.id) s.id = m.id;
  if (m.realm && s.realm && (m.realm.wid >>> 0) === (s.realm.wid >>> 0)) s.rt.realm = m.realm;
  W.s = s;
  W.src = new MirrorSource(s, { bus: BUS, onRender: onRenderDirty });
  W.clock = new TickClock({ step: 1 / TPS, update: oneTick, after: afterSlice, maxTicks: 10 });
  W.clock.speed = typeof m.speed === 'number' ? m.speed : 0;
  post({ t: 'ready', tick: s.tick, hash: stateHash(s) });
  flush(true);   // the first post: the whole state, so the mirror is exactly the worker's
  W.clock.start();
}

async function answer(m) {
  const s = W.s;
  switch (m.t) {
    case 'step': { const n = Math.max(0, m.n | 0); for (let i = 0; i < n; i++) oneTick(); flush(); return s.tick; }
    case 'hash': return stateHash(s);
    case 'stats': return stats();
    case 'log': return W.log.slice();
    case 'save': case 'check': {
      // the clock holds while the blob is made (its deflate awaits): the bytes, the tick and the hash are one moment
      W.clock.held++;
      try {
        applyQueued();
        flush(m.t === 'check', m.t === 'check' ? m.id : 0);
        const tick0 = s.tick, hash = m.t === 'check' ? stateHash(s) : null;
        const bytes = await saveBlob(s, undefined, { embed: !!m.embed });
        return { bytes, tick: tick0, hash };
      } finally { W.clock.held--; }
    }
    default: throw new Error('unknown request ' + m.t);
  }
}

async function onMessage(e) {
  const m = e.data || {};
  try {
    if (m.t === 'boot') { await boot(m); return; }
    if (!W.s) return;
    if (m.t === 'cmd') { W.q.push({ id: m.id, cmd: m.cmd }); W.clock.poke(); return; }
    if (m.t === 'speed') { W.clock.speed = Math.max(0, +m.v || 0); return; }
    if (m.t === 'hidden') { W.clock.hidden = !!m.v; return; }
    if (m.t === 'stop') { W.clock.stop(); W.src.dispose(); return; }
    const v = await answer(m);
    const transfer = v && v.bytes && v.bytes.buffer ? [v.bytes.buffer] : [];
    post({ t: 're', id: m.id, v }, transfer);
  } catch (err) {
    if (m.t === 'boot') post({ t: 'fail', err: String(err && err.stack || err) });
    else post({ t: 're', id: m.id, err: String(err && err.message || err) });
  }
}
if (IN_WORKER) self.onmessage = onMessage;
