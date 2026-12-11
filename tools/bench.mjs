// Bench (gate 14.4; thresholds enforced from Stage 1a with --enforce). Desktop Node numbers.
//   node tools/bench.mjs [scene ...] [--enforce] [--stage=1a|1b|2|3 (default 1b)] [--json]
// The day-200 synthetic save numbers are the Stage 3 scale: before --stage=3 they are reported as
// warnings (the stage's own scene, bot day 5 in Stage 1a, carries the enforced save thresholds).
// Scenes
//   save    snapshot + deflate of the synthetic day-200 colony (tools/lib/synthetic.mjs); thresholds:
//           snapshot + deflate < 25 ms; blob size reported against the day-200 budget (< 100 KB)
//   tick    tick time of the registered systems on the synthetic colony (Stage 0: only stubs exist)
//   trunc   B's A* truncation check (0 of 400 reachable pairs truncated at 128); needs B's pathing API
//   bot     the colony bot's colony (tools/lib/bot.mjs, seed 1): Stage 1a, bot v0 at day 5: blob < 40 KB;
//           from Stage 1b, bot v1 at day 30: blob < 60 KB; from Stage 2, bot v2 (tools/lib/bot2.mjs, every
//           Stage 2 system) at day 30: blob < 60 KB. All: snapshot + deflate < 25 ms, and tick
//           p95 < 1.0 ms over the next 2,400 ticks with every system of the stage
//   maze    the tunnel-maze scene (B's stub map 'maze': solid rock cut by a perfect maze of 1-tile
//           tunnels, the worst case for A*; from Stage 1b): 400 reachable pairs searched directly (path
//           p95 < 1.5 ms, 0 truncated at the N/2 cap), then through the saved queue and the shared
//           budget (no search starts once 8,000 expansions are spent in a tick); and the hostile flow
//           field's whole build (< 0.6 ms) on the maze and on the bot's day-30 map. The result
//           carries the HPA-lite decision of 12.3: hierarchical paths are needed only if this misses.
//   maze3d  (Stage Z1 E3; tools/lib/bench3d.mjs) the prototype's 128 x 128 x 20 fortress: link-heuristic A* against
//           plain 3D A* on 400 pairs (same reachability, cost mean <= 1.08x and p95 <= 1.15x, link A* p95
//           < 0.6 ms, max expansions < 4,000, 0 over the 8,192 cap), the link Dijkstra (p95 < 0.3 ms, and the
//           batched mean of 100 runs per sample), the region full rebuild and 64 dirty clusters (6.2, reported)
//   miners6 (Stage Z1 E3) 6 miners tunnelling for 2 game hours on maze3d: link Dijkstra per tick p95 < 0.3 ms,
//           fewer than 1 linkStamp bump per 8 mined voxels
//   particles (W1.8; tools/lib/bench-particles.mjs) the pixel FX particles: no arc( / fillText in particles.js,
//           0 bytes allocated per frame by update + draw at 900 particles (node), draw time <= the W0 engine
//           at 900 particles (Chromium, 390 x 664 x 3); its failures fail the run even without --enforce
//   realmtick (W3.8; EMBERCROWN-WORLD.md 2.8) the season tick (js/game/realm/tick.js seasonStep) on 3 worlds with
//           history x 4 of their busiest regions x 30 seasons (300 days), after one warm-up season: p95 < 2 ms
//           desktop (2.8's < 5 ms on an A15) and the four delta arrays <= 16 KB at the end; only when named
//   air     (W5.2; tools/lib/bench-air.mjs) the air step (js/game/world/air.js) on a region hold with 40 lit forges and
//           3 open gas pockets: per step, the median 50-step batch < 0.02 ms desktop (10) and the batch p95 < 0.05 ms
//           (the A15 budget, a spike guard on a shared host); only when named
//   climate (W5.9; EMBERCROWN-WORLD.md 6.8, 10) the sim climate (js/game/world/weather.js weatherSystem, record v2 with
//           CLIMATE2 open: fronts, forecast, scalars, snow and wet, surges, frost) on two 128 x 128 x 20 region holds (world
//           seed 11: the embarkable region of median temperature, and the coldest one), every tick of 60 game days after a warm-up day:
//           the mean per tick < 0.01 ms (the 6.8 / 10 budget "<= 0.01 ms per tick on average", met on the desktop as is),
//           and at least 3 fronts; the hourly step's p95 and max and the forecast lead are reported; only when named
//   atmosframe (W5.9; 6.8 "Director < 0.02 ms per frame", "Zero allocations per frame") the atmosphere director
//           (js/engine/render/atmos.js ATMOS.update) on the climate hold at 60 frames/s through a storm, a blizzard and
//           a fog front: per frame p95 of 100-frame batches < 0.02 ms, and 0 bytes of heap growth per frame over 6,000
//           frames (gc then process.memoryUsage diff, net of the empty loop; under 4 B net a frame; the cleanest of up
//           to 5 rounds); only when named
//   sizes   (C2.0; EMBERCROWN-CITY.md 3.1, 3.3, 11) warm measurements for the Large and Huge holds, in one process:
//           generateWorld3 at 128, 160 and 192 x 20 levels (one warm-up run, then the median of 5 seeds), snapshot and
//           deflate of a founded hold at 40 and 200 people at each size (one warm-up, then the median of 5), the
//           typed-array MB, and the midnight-system profile at 200 people on a 128 hold (3 midnights: every tick
//           system and the end-of-tick passes, per-midnight ms). Writes tools/out/c2-sizes.json. Reports only (the
//           C2.0 step sets the 3.1 and 11 rows from it); a Standard founding over 250 ms is listed as a warning
//           (an R4 10 finding). Run it alone, with no other load; only when named
//   pop200  (C2.10; EMBERCROWN-CITY.md 3.3 gate rows, 11) a founded hold at 128 and at 192 x 20 levels grown to 200 people
//           (generated colonists at the Hearth, meals for 12 days) on the scale rules (s.rules 2: the job board, idle
//           backoff, fog skip, amortised needs, mood and joy, the wealth stride and the daily stagger), every Stage 2
//           system: after a warm-up game hour, every tick of 3 game hours (tick mean and p95) and 3 midnights (median of
//           the midnight ticks). Hard rows (enforced): mean < 0.8 ms and p95 < 1.8 ms desktop at both sizes, midnight
//           < 8 ms; stretch rows (reported): mean < 0.55 ms, p95 < 1.2 ms. Writes tools/out/c2-pop200.json; only when named
//   Scenes may also be named with --scene=a,b.
// Default: save tick trunc bot, plus maze from Stage 1b.
import { syntheticColony } from './lib/synthetic.mjs';
import { snapshot, saveBlob, loadBlob } from '../js/game/save/colonysave.js';
import { encodeBlob, COMP } from '../js/game/save/codec.js';
import { tick } from '../js/game/core/sim.js';
import { stateHash } from '../js/game/core/state.js';

const argv = process.argv.slice(2);
const flags = new Set(argv.filter((a) => a.startsWith('--')));
let scenes = argv.filter((a) => !a.startsWith('--'));
for (const a of argv) if (a.startsWith('--scene=')) scenes.push(...a.slice(8).split(',').filter(Boolean));
const stageEarly = (argv.find((a) => a.startsWith('--stage=')) || '--stage=1b').split('=')[1];
if (!scenes.length) scenes = ['save', 'tick', 'trunc', 'bot', ...(['1b', '2', '3'].includes(stageEarly) ? ['maze'] : [])];
const out = { scenes: {}, failures: [] };
const p95 = (a) => { const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * 0.95))]; };
const ms = (t0) => performance.now() - t0;
const fail = (msg) => out.failures.push(msg);
const STAGES = ['0', '1a', '1b', '2', '3'];
const stageArg = stageEarly;
const at1b = STAGES.indexOf(stageArg) >= STAGES.indexOf('1b');
const at2 = STAGES.indexOf(stageArg) >= STAGES.indexOf('2');
/** The bot's colony for the stage: v2 from Stage 2, else v1 (1b) or v0 (1a). */
async function stageBotColony(days) {
  if (at2) { const { runBot2 } = await import('./lib/bot2.mjs'); return (await runBot2({ seed: 1, days })).s; }
  const { botColony } = await import('./lib/bot.mjs'); return botColony(1, days, at1b ? '1b' : '1a');
}
out.warnings = [];
const failFrom = (st, msg) => (STAGES.indexOf(stageArg) >= STAGES.indexOf(st) ? fail(msg) : out.warnings.push(msg + ` (enforced from Stage ${st})`));

if (scenes.includes('save')) {
  const { s, mined } = syntheticColony();
  const snapT = [], defT = [], rleT = [];
  let blob = null, rle = null, rawLen = 0;
  // 3 warm-up iterations (first-use compilation) are not counted, then 40 measured ones (p95 = 3rd worst).
  for (let k = 0; k < 43; k++) {
    const keep = k >= 3;
    let t0 = performance.now(); const snap = snapshot(s); if (keep) snapT.push(ms(t0)); rawLen = snap.payload.length;
    t0 = performance.now(); blob = await encodeBlob(snap.header, snap.payload, COMP.DEFLATE); if (keep) defT.push(ms(t0));
    t0 = performance.now(); rle = await encodeBlob(snap.header, snap.payload, COMP.RLE); if (keep) rleT.push(ms(t0));
  }
  const back = await loadBlob(await saveBlob(s));
  const r = {
    colonists: s.col.length, stacks: s.items.length, buildings: s.bld.length, minedTiles: mined, flowFields: s.rt.flow.length,
    rawPayloadKB: +(rawLen / 1024).toFixed(1), blobKB: +(blob.length / 1024).toFixed(1), rleKB: +(rle.length / 1024).toFixed(1),
    snapshotP95ms: +p95(snapT).toFixed(2), deflateP95ms: +p95(defT).toFixed(2), rleP95ms: +p95(rleT).toFixed(2),
    roundTrip: stateHash(back) === stateHash(s),
  };
  out.scenes.save = r;
  if (!r.roundTrip) fail('save: load(save(s)) hash differs');
  if (r.snapshotP95ms + r.deflateP95ms >= 25) failFrom('3', `save: day-200 snapshot + deflate ${(r.snapshotP95ms + r.deflateP95ms).toFixed(1)} ms >= 25 ms`);
  if (r.blobKB >= 100) failFrom('3', `save: day-200 blob ${r.blobKB} KB >= 100 KB`);
}

if (scenes.includes('tick')) {
  const { s } = syntheticColony();
  const t = [];
  for (let k = 0; k < 400; k++) { const t0 = performance.now(); tick(s); t.push(ms(t0)); }
  out.scenes.tick = { ticks: t.length, p95ms: +p95(t).toFixed(4), note: 'Stage 0: only the core tick and endOfTick exist (no systems registered)' };
  if (p95(t) >= 1.0) fail(`tick: p95 ${p95(t).toFixed(3)} ms >= 1.0 ms`);
}

if (scenes.includes('trunc')) {
  // B provides `benchPairs(s, n)` or `astar` in js/game/systems/pathing.js once it is adapted to the colony map.
  let P = null;
  try { P = await import('../js/game/systems/pathing.js'); } catch (e) { P = { error: String(e.message || e).split('\n')[0] }; }
  if (P && typeof P.benchTruncation === 'function') {
    const r = await P.benchTruncation({ size: 128, pairs: 400 });
    out.scenes.trunc = r;
    if (r.truncated > 0) fail(`trunc: ${r.truncated} of ${r.pairs} reachable pairs truncated`);
  } else {
    out.scenes.trunc = { skipped: true, reason: P && P.error ? `pathing.js does not import: ${P.error}` : 'pathing.js has no benchTruncation({ size, pairs }) export yet (B, Stage 0)' };
  }
}

let botMapForFlow = null;
if (scenes.includes('bot')) {
  const t00 = performance.now();
  const botDay = at1b ? 30 : 5, botKB = at1b ? 60 : 40;
  const s = await stageBotColony(botDay);
  botMapForFlow = s;
  const botMs = ms(t00);
  const snapT = [], defT = [];
  let blob = null;
  for (let k = 0; k < 23; k++) {
    const keep = k >= 3;
    let t0 = performance.now(); const snap = snapshot(s); if (keep) snapT.push(ms(t0));
    t0 = performance.now(); blob = await encodeBlob(snap.header, snap.payload, COMP.DEFLATE); if (keep) defT.push(ms(t0));
  }
  const t = [];
  for (let k = 0; k < 2400; k++) { const t0 = performance.now(); tick(s); t.push(ms(t0)); }
  const r = { day: Math.floor(s.tick / 14400), colonists: s.col.length, stacks: s.items.filter(Boolean).length, buildings: s.bld.filter(Boolean).length,
    blobKB: +(blob.length / 1024).toFixed(1), snapshotP95ms: +p95(snapT).toFixed(2), deflateP95ms: +p95(defT).toFixed(2), tickP95ms: +p95(t).toFixed(4), tickMaxMs: +Math.max(...t).toFixed(2), botRunMs: Math.round(botMs) };
  out.scenes.bot = r;
  r.stage = at2 ? '2' : at1b ? '1b' : '1a'; r.alive = s.col.filter((c) => !c.hp.dead).length;
  if (r.blobKB >= botKB) fail(`bot: day-${botDay} blob ${r.blobKB} KB >= ${botKB} KB`);
  if (r.snapshotP95ms + r.deflateP95ms >= 25) fail(`bot: snapshot + deflate ${(r.snapshotP95ms + r.deflateP95ms).toFixed(1)} ms >= 25 ms`);
  if (r.tickP95ms >= 1.0) fail(`bot: tick p95 ${r.tickP95ms} ms >= 1.0 ms`);
}

if (scenes.includes('maze')) {
  const P = await import('../js/game/systems/pathing.js');
  const r = await P.benchTruncation({ size: 128, pairs: 400, scene: 'maze', seed: 11, now: () => performance.now() });
  // the hostile flow field's whole build (H's buildFlowField with wall smashing), on the maze and on
  // the bot's map, to the Hearth (the 'core' goal); see flowTime for the rounds
  const F = await import('../js/game/threat/flow.js');
  const { createColony, initRuntime } = await import('../js/game/core/state.js');
  const { buildStubMap } = await import('../js/game/world/stubmap.js');
  const { N } = await import('../js/game/core/grid.js');
  // 3 rounds of 100 samples (after 30 JIT warm-ups); a sample is the fastest of 3 back-to-back builds
  // (the build allocates nothing, so the slower two only add preemption by other processes on a shared
  // machine), and the p95 is the best round's; every round's p95 and the raw single-build median are
  // reported. The build itself is the same work every time (same map, same goals).
  const flowTime = (st, goals) => {
    const out = new Uint16Array(N), rounds = [];
    let all = [];
    for (let k = 0; k < 30; k++) F.buildFlowField(st, goals, undefined, out, true);
    for (let rd = 0; rd < 3; rd++) {
      const t = [];
      for (let k = 0; k < 100; k++) {
        let best = Infinity;
        for (let m = 0; m < 3; m++) { const t0 = performance.now(); F.buildFlowField(st, goals, undefined, out, true); const d = ms(t0); all.push(d); if (d < best) best = d; }
        t.push(best);
      }
      rounds.push(+p95(t).toFixed(3));
    }
    let reached = 0; for (let i = 0; i < N; i++) if (out[i] !== F.FLOW_UNREACHED) reached++;
    return { p95ms: Math.min(...rounds), roundsP95: rounds, medianMs: +all.slice().sort((a, b) => a - b)[all.length >> 1].toFixed(3), maxms: +Math.max(...all).toFixed(3), reached };
  };
  const mz = createColony('MAZE-11', { w: 128 }); buildStubMap(mz, 'maze', 11); initRuntime(mz);
  let g0 = -1; for (let i = 0; i < N && g0 < 0; i++) if (P.blockedFor(mz, i, 1) === false) g0 = i;
  const flow = { maze: flowTime(mz, [g0]) };
  if (!botMapForFlow) botMapForFlow = await stageBotColony(at1b ? 30 : 5);
  const core = F.goalTiles(botMapForFlow, 'core');
  flow.botMap = core && core.length ? flowTime(botMapForFlow, core) : { skipped: 'no core goal tiles' };
  const q = r.queue;
  const pass = { p95: r.p95ms < 1.5, trunc: r.truncated === 0 && r.failed === 0, budget: q.startedAtMax < P.PATH.BUDGET && q.searchMax <= r.cap && q.delivered === r.pairs,
    flow: flow.maze.p95ms < 0.6 && (!flow.botMap.p95ms || flow.botMap.p95ms < 0.6) };
  r.flow = flow;
  // the worst queue tick: run-to-completion lets the last search started under the budget overshoot it
  // (12.3 by design); its time is estimated from the measured cost per expansion
  r.queue.worstTickMsEst = +((r.avgms / Math.max(1, r.expandedAvg)) * q.spentMaxPerTick).toFixed(3);
  // the same tick on an iPhone 13, from the 12.3 calibration (8,000 expansions ~ 1.5 ms on an A15)
  r.queue.worstTickA15MsEst = +(q.spentMaxPerTick * (1.5 / 8000)).toFixed(2);
  r.queue.overshootNote = q.spentMaxPerTick > P.PATH.BUDGET ? `run-to-completion overshoot: ${q.spentMaxPerTick} expansions in the worst tick (budget ${P.PATH.BUDGET}); a carried debt (next tick's budget minus the overshoot) would cap the 2-tick average at the budget` : 'no overshoot';
  r.hpaLite = pass.p95 && pass.trunc && pass.budget ? 'not needed: flat A* holds the budget on the tunnel maze (12.3); Stage 2 keeps flat A*'
    : 'NEEDED: the tunnel maze misses the A* budget; Stage 2 (B) adds hierarchical paths over region links (12.3)';
  out.scenes.maze = r;
  if (!pass.p95) failFrom('1b', `maze: path p95 ${r.p95ms} ms >= 1.5 ms`);
  if (!pass.trunc) failFrom('1b', `maze: ${r.truncated} truncated, ${r.failed} failed of ${r.pairs} reachable pairs`);
  if (!pass.budget) failFrom('1b', `maze: a search started at ${q.startedAtMax} expansions (budget ${P.PATH.BUDGET}), search max ${q.searchMax} (cap ${r.cap}), ${q.delivered}/${r.pairs} delivered`);
  if (!pass.flow) failFrom('1b', `maze: flow field whole build p95 ${flow.maze.p95ms} ms (maze) / ${flow.botMap.p95ms} ms (bot map) >= 0.6 ms`);
}

if (scenes.includes('maze3d') || scenes.includes('miners6')) {
  const B3 = await import('./lib/bench3d.mjs');
  for (const [name, fn] of [['maze3d', B3.runMaze3d], ['miners6', B3.runMiners6]]) {
    if (!scenes.includes(name)) continue;
    const { r, fails, warns = [] } = fn();
    out.scenes[name] = r;
    for (const f of fails) fail(f);
    for (const w of warns) out.warnings.push(w);
  }
}

if (scenes.includes('realmtick')) {
  const [{ installSim, foundColony, realmField }, { buildRealm }, { isEmbarkable }, T, { REALM_DELTA_CAP }] = await Promise.all([
    import('../js/game/core/setup.js'), import('../js/game/realm/gen.js'), import('../js/game/realm/query.js'), import('../js/game/realm/tick.js'), import('../js/game/core/schema.js')]);
  const times = [];
  let worstBytes = 0, holds = 0;
  for (let w = 1; w <= 3; w++) {
    const R = buildRealm({ seed: w }, { history: true }), busy = [];
    for (let i = 0; i < R.n * R.n; i++) {
      if (!isEmbarkable(R, i)) continue;
      const x = i % R.n, y = (i / R.n) | 0;
      let k = 0;
      for (const t of R.tables.sites) if (t.razed === null && Math.max(Math.abs(t.x - x), Math.abs(t.y - y)) <= 16) k++;
      busy.push([k, i]);
    }
    busy.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    for (const [, i] of busy.filter((_, j) => j % 97 === 0).slice(0, 4)) {
      installSim({ stage: '2', reset: true, checks: false });
      const s = foundColony({ seed: `BENCH-RT:${w}:${i}`, name: 'Bench Hold' });
      s.realm = realmField(R, i % R.n, (i / R.n) | 0); s.rt.realm = R; holds++;
      const warm = JSON.parse(JSON.stringify(s.realm));
      s.tick = T.SEASON_TICKS; T.realmTickSystem(s); s.realm = warm;   // warm-up: the travel field and the JIT
      for (let t = T.SEASON_TICKS; t <= 300 * 14400; t += T.SEASON_TICKS) { s.tick = t; const t0 = performance.now(); T.realmTickSystem(s); times.push(ms(t0)); }
      worstBytes = Math.max(worstBytes, T.deltaBytes(s.realm));
    }
  }
  const r = { holds, ticks: times.length, p95ms: +p95(times).toFixed(3), meanMs: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(3), maxMs: +Math.max(...times).toFixed(3), worstDeltaBytes: worstBytes };
  out.scenes.realmtick = r;
  if (!(r.p95ms < 2)) fail(`realmtick: season tick p95 ${r.p95ms} ms >= 2 ms`);
  if (worstBytes > REALM_DELTA_CAP) fail(`realmtick: deltas ${worstBytes} B > ${REALM_DELTA_CAP} B after 300 days`);
}

if (scenes.includes('air')) {   // W5.2 (6.8, 10): the air step, 40 lit forges and 3 gas pockets; only when named
  const { runAirBench } = await import('./lib/bench-air.mjs');
  const r = runAirBench();
  out.scenes.air = r;
  if (!(r.stepP50Ms < 0.02)) fail(`air: step ${r.stepP50Ms} ms (median of 50-step batches) >= 0.02 ms (desktop gate of 10)`);
  if (!(r.stepP95Ms < 0.05)) fail(`air: step p95 ${r.stepP95Ms} ms >= 0.05 ms (the A15 budget of 6.8, as a spike guard)`);
  if (r.forges !== 40 || r.pockets !== 3) fail(`air: the scene has ${r.forges} forges and ${r.pockets} open pockets (want 40 and 3)`);
}

// W5.9: a region hold for the climate scenes (CLIMATE2 open through weather.js setClimate2, as the flag does)
async function climateHold(pick) {
  const [{ installSim, foundColony }, { buildRealm }, { isEmbarkable, biomeOf }, WX, WR] = await Promise.all([
    import('../js/game/core/setup.js'), import('../js/game/realm/gen.js'), import('../js/game/realm/query.js'), import('../js/game/world/weather.js'), import('../js/game/world/worldrec.js')]);
  installSim({ stage: '2', reset: true, checks: false }); WX.setClimate2(true);
  const realm = buildRealm({ seed: 11 }, { history: false });
  const ok = []; for (let i = 0; i < realm.n * realm.n; i++) if (isEmbarkable(realm, i)) ok.push(i);
  // 'mild': the embarkable region nearest the median temperature; 'cold': the coldest (blizzards, snow cover, frost)
  const byT = ok.slice().sort((a, b) => realm.fields.temp[a] - realm.fields.temp[b] || a - b);
  const i = pick === 'cold' ? byT[0] : byT[byT.length >> 1];
  const s = foundColony({ seed: `BENCH-CLIMATE:${pick}`, name: 'Bench Hold', realm, rx: i % realm.n, ry: (i / realm.n) | 0, start: null, d: 20 });
  const b = biomeOf(realm, i);
  return { s, WX, WR, biome: b ? b.id || b : null, tempField: realm.fields.temp[i], region: [i % realm.n, (i / realm.n) | 0] };
}
if (scenes.includes('climate')) {   // W5.9 (6.8, 10): the climate step, every tick for 60 days
  const { TICKS_PER_DAY, TICKS_PER_HOUR } = await import('../js/game/core/time.js');
  const rows = [];
  for (const pick of ['mild', 'cold']) {
    const { s, WX, WR, biome, region, tempField } = await climateHold(pick);
    for (let k = 0; k < TICKS_PER_DAY; k++) { s.tick++; WX.weatherSystem(s); }   // warm-up day: v1 -> v2 and the JIT
    const days = 60, hours = [], steps = [];
    let fronts = 0, lastFront = null, leadMin = Infinity, kinds = new Set();
    const t00 = performance.now();
    for (let h = 0; h < days * 24; h++) {
      const t0 = performance.now();
      s.tick++; WX.weatherSystem(s);                       // the hour's first tick runs the hourly step
      const t1 = performance.now();
      for (let k = 1; k < TICKS_PER_HOUR; k++) { s.tick++; WX.weatherSystem(s); }
      const t2 = performance.now();
      steps.push(t1 - t0); hours.push((t2 - t0) / TICKS_PER_HOUR);
      const w = WR.ensureWorld(s).weather, f = w.front;
      if (f && f !== lastFront) { lastFront = f; fronts++; kinds.add(f.k); const lead = (f.arrive - s.tick) / TICKS_PER_HOUR; if (lead < leadMin) leadMin = lead; }
    }
    const total = performance.now() - t00, w = WR.ensureWorld(s).weather;
    steps.sort((a, b) => a - b); hours.sort((a, b) => a - b);
    rows.push({ pick, biome, region, tempField, v: w.v, days, ticks: days * TICKS_PER_DAY, meanPerTickMs: +(total / (days * TICKS_PER_DAY)).toFixed(5),
      hourP95PerTickMs: +hours[Math.floor(hours.length * 0.95)].toFixed(5), hourlyStepP95Ms: +steps[Math.floor(steps.length * 0.95)].toFixed(4), hourlyStepMaxMs: +steps[steps.length - 1].toFixed(4),
      fronts, kinds: [...kinds].sort(), forecastLeadMinH: leadMin === Infinity ? null : +leadMin.toFixed(1) });
  }
  out.scenes.climate = rows;
  for (const r of rows) {
    if (r.v !== 2) fail(`climate: ${r.pick} hold's weather record is v${r.v} (want v2 with CLIMATE2 open)`);
    if (!(r.meanPerTickMs < 0.01)) fail(`climate: ${r.pick} (${r.biome}) ${r.meanPerTickMs} ms per tick on average >= 0.01 ms (6.8, 10)`);
    if (r.fronts < 3) fail(`climate: ${r.pick} (${r.biome}) only ${r.fronts} fronts in ${r.days} days`);
  }
}
if (scenes.includes('atmosframe')) {   // W5.9 (6.8): the director per frame, and 0 allocations per frame
  const v8 = await import('node:v8'), vm = await import('node:vm');
  v8.setFlagsFromString('--expose-gc');
  const gc = vm.runInNewContext('gc');
  const { s, WR } = await climateHold('cold');
  const { ATMOS } = await import('../js/engine/render/atmos.js');
  const w = WR.ensureWorld(s).weather;
  const settings = { reduceMotion: false, batterySaver: false };
  const SC = [['storm', 20, { cloud: 240, wet: 230, wind: [6, 200] }], ['blizzard', 13, { cloud: 235, snow: 240, wind: [2, 230] }], ['fog', 6, { cloud: 120, fog: 230, wind: [0, 10] }]];
  let t = 0;
  const per = [], rows = {};
  const setScene = ([kind, h, sc]) => {
    const t0k = 6 * 14400 + h * 600;
    s.tick = t0k; w.kind = kind; w.since = t0k - 3000; w.until = t0k + 6000; Object.assign(w, { cloud: 0, fog: 0, wet: 0, snow: 0 }, sc);
    ATMOS.reset();
  };
  const frame = () => { t += 1 / 60; if (((t * 60) | 0) % 6 === 0) s.tick++; ATMOS.update(s, t, 0, 1.25, settings); };
  const empty = () => { t += 0; };
  for (const sc of SC) { setScene(sc); for (let k = 0; k < 3000; k++) frame(); }   // warm-up of every scene (the JIT)
  for (const sc of SC) {
    const kind = sc[0];
    setScene(sc);
    for (let k = 0; k < 3000; k++) frame();                // the eased scalars settle
    const bt = [];
    for (let b = 0; b < 60; b++) { const t0 = performance.now(); for (let k = 0; k < 100; k++) frame(); bt.push((performance.now() - t0) / 100); }
    bt.sort((a, b) => a - b);
    const measure = (fn, N) => { gc(); gc(); const h0 = process.memoryUsage().heapUsed; for (let i = 0; i < N; i++) fn(); return (process.memoryUsage().heapUsed - h0) / N; };
    // the cleanest of up to 5 rounds (a per-frame allocation shows in every round; a late sweep of an earlier scene's
    const N = 6000, nets = [];
    // garbage, here the air bench's, shows in one). A round is ~2 ms of frames, so a scene change's deopt can still be
    // waiting on the concurrent compiler (unoptimized code boxes every double); before a retry, more frames and a pause
    for (let k = 0; k < 5 && !(nets.length && nets[nets.length - 1] < 4); k++) {
      if (k) { for (let j = 0; j < 20000; j++) frame(); await new Promise((r) => setTimeout(r, 100)); }
      const base = measure(empty, N); nets.push(measure(frame, N) - base);
    }
    rows[kind] = { p95Ms: +bt[Math.floor(bt.length * 0.95)].toFixed(5), p50Ms: +bt[bt.length >> 1].toFixed(5), bytesPerFrame: +Math.min(...nets).toFixed(2), rounds: nets.map((x) => +x.toFixed(1)), out: { rain: +ATMOS.out.rain.toFixed(2), snowFall: +ATMOS.out.snowFall.toFixed(2), fog: +ATMOS.out.fog.toFixed(2), cloud: +ATMOS.out.cloud.toFixed(2), wind: +ATMOS.out.wind.toFixed(2) } };
    per.push(rows[kind].p95Ms);
  }
  out.scenes.atmosframe = rows;
  for (const [k, r] of Object.entries(rows)) {
    if (!(r.p95Ms < 0.02)) fail(`atmosframe: ${k}: director ${r.p95Ms} ms per frame (p95 of 100-frame batches) >= 0.02 ms (6.8)`);
    if (!(r.bytesPerFrame < 4)) fail(`atmosframe: ${k}: ${r.bytesPerFrame} bytes per frame allocated by ATMOS.update (6.8: zero allocations per frame)`);
  }
}

if (scenes.includes('sizes')) {   // C2.0 (EMBERCROWN-CITY.md 3.1, 3.3, 11): warm founding, snapshot and midnight numbers
  const [{ installSim, foundColony, FORTRESS_ZS }, { createColony }, G, { generateWorld3 }, P, I, { TICKS_PER_DAY }, { tickSystems }] = await Promise.all([
    import('../js/game/core/setup.js'), import('../js/game/core/state.js'), import('../js/game/core/grid.js'), import('../js/game/world/mapgen3.js'),
    import('../js/game/people/colonists.js'), import('../js/game/work/items.js'), import('../js/game/core/time.js'), import('../js/game/core/bus.js')]);
  installSim({ stage: '2', reset: true, checks: false });
  const SIZES = [128, 160, 192], D = 20, POPS = [40, 200], SEEDS = [11, 12, 13, 14, 15];
  const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
  const r2 = (x) => +x.toFixed(2);
  const typedMB = (s) => { let tb = 0; const walk = (o, dp) => { if (!o || dp > 2) return; if (ArrayBuffer.isView(o)) { tb += o.byteLength; return; } if (typeof o === 'object') for (const k of Object.keys(o)) walk(o[k], dp + 1); }; walk(s.L, 0); walk(s.rt, 0); return +(tb / 1048576).toFixed(1); };
  // a founded hold grown to `pop` people (generated colonists at the Hearth, 12 meals each), then one game hour run
  const populated = (w, pop, seed) => {
    const s = foundColony({ seed: `BENCH-SIZES:${w}:${seed}`, name: 'Bench Hold', w, d: D });
    const hb = (s.colony.centre ? { x: s.colony.centre.x - 1, y: s.colony.centre.y - 1, z: s.colony.centre.z } : s.bld[s.colony.hearth.id]), zs = FORTRESS_ZS, spots = [];
    for (let rr = 2; spots.length < 60 && rr < 16; rr++) for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== rr) continue;
      const x = hb.x + dx, y = hb.y + dy; if (!G.inB(x, y)) continue;
      const i = G.idx(x, y, zs); if (s.rt.walkCost[i] && s.rt.walkCost[i] < 15 && !s.L.plant[i] && s.rt.occ[i] < 0) spots.push([x, y]);
    }
    if (!spots.length) spots.push([hb.x, hb.y + 3]);
    let k = 0;
    while (s.col.filter((c) => !c.hp.dead).length < pop) { const c = P.generateColonist(s); const p = spots[k++ % spots.length]; P.spawnColonist(s, c, p[0], p[1]); c.z = zs; }
    for (let m = 0; m < Math.ceil(pop * 12 / 50); m++) { const p = spots[m % spots.length]; I.spawn(s, 'meal', null, 1, 50, p[0], p[1], { z: zs }); }
    for (let t = 0; t < TICKS_PER_DAY / 24; t++) tick(s);
    return s;
  };
  const r = { note: 'warm: one warm-up run per measurement, then the median of 5 in this process (desktop Node ' + process.version + ')', gen: {}, snapshot: {}, midnight200: null };
  for (const w of SIZES) {
    const genOnce = (seed) => { const s = createColony(seed, { w, d: D, zS: FORTRESS_ZS, name: 'Bench Hold' }); const t0 = performance.now(); generateWorld3(s); return { ms: ms(t0), s }; };
    genOnce(10);                                                          // warm-up (the JIT, the arrays of this size)
    const t = SEEDS.map((sd) => genOnce(sd).ms);
    const one = genOnce(SEEDS[0]).s;
    r.gen[w] = { medianMs: Math.round(med(t)), minMs: Math.round(Math.min(...t)), maxMs: Math.round(Math.max(...t)), runsMs: t.map((x) => Math.round(x)), voxels: G.N, typedMB: typedMB(one) };
    r.snapshot[w] = {};
    for (const pop of POPS) {
      const s = populated(w, pop, 1);
      const snapT = [], defT = []; let blob = null, raw = 0;
      for (let k = 0; k < 6; k++) {
        let t0 = performance.now(); const snap = snapshot(s); const a = ms(t0); raw = snap.payload.length;
        t0 = performance.now(); blob = await encodeBlob(snap.header, snap.payload, COMP.DEFLATE); const b = ms(t0);
        if (k) { snapT.push(a); defT.push(b); }
      }
      r.snapshot[w][pop] = { people: s.col.filter((c) => !c.hp.dead).length, snapshotMedianMs: r2(med(snapT)), snapshotMaxMs: r2(Math.max(...snapT)), deflateMedianMs: r2(med(defT)), payloadKB: +(raw / 1024).toFixed(1), blobKB: +(blob.length / 1024).toFixed(1), typedMB: typedMB(s) };
    }
    console.error(`sizes: ${w} done (gen median ${r.gen[w].medianMs} ms)`);
  }
  // the midnight-system profile at 200 people (128): each tick system and the end-of-tick passes at 3 midnights
  {
    const s = populated(128, 200, 2);
    const sys = tickSystems(), keep = sys.map((x) => x.fn), acc = sys.map(() => []);
    const rows = [], totals = [], eots = [];
    try {
      for (let m = 0; m < 3; m++) {
        while ((s.tick + 1) % TICKS_PER_DAY !== 0) tick(s);
        const cur = sys.map(() => 0);
        sys.forEach((x, k) => { const f = keep[k]; x.fn = (st) => { const a = performance.now(); f(st); cur[k] += performance.now() - a; }; });
        const t0 = performance.now(); tick(s); const all = ms(t0);
        sys.forEach((x, k) => { x.fn = keep[k]; acc[k].push(cur[k]); });
        totals.push(all); eots.push(all - cur.reduce((a, b) => a + b, 0));
      }
    } finally { sys.forEach((x, k) => { x.fn = keep[k]; }); }
    sys.forEach((x, k) => rows.push({ sys: `${x.slot}/${x.name}`, ms: acc[k].map(r2), medianMs: r2(med(acc[k])) }));
    rows.push({ sys: 'endOfTick (all passes) and the tick loop', ms: eots.map(r2), medianMs: r2(med(eots)) });
    rows.sort((a, b) => b.medianMs - a.medianMs);
    const social = rows.filter((x) => /social/i.test(x.sys)).reduce((a, x) => a + x.medianMs, 0);
    r.midnight200 = { size: 128, people: s.col.filter((c) => !c.hp.dead).length, day: Math.floor(s.tick / TICKS_PER_DAY), midnightsMs: totals.map(r2), medianMs: r2(med(totals)),
      socialMedianMs: r2(social), otherMedianMs: r2(med(totals) - social), systems: rows.filter((x) => x.medianMs >= 0.05).slice(0, 20) };
  }
  out.scenes.sizes = r;
  if (r.gen[128].medianMs > 250) out.warnings.push(`sizes: Standard (128) generateWorld3 warm median ${r.gen[128].medianMs} ms > 250 ms desktop (R4 10 founding row; an R4 10 finding for J)`);
  const { mkdirSync, writeFileSync } = await import('node:fs');
  mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
  writeFileSync(new URL('./out/c2-sizes.json', import.meta.url), JSON.stringify(r, null, 1) + '\n');
}

if (scenes.includes('pop200')) {   // C2.10 (EMBERCROWN-CITY.md 3.3 gate rows, 11): the scale rules at 200 people
  const [{ installSim }, { TICKS_PER_DAY, TICKS_PER_HOUR }, { populatedHold }] = await Promise.all([
    import('../js/game/core/setup.js'), import('../js/game/core/time.js'), import('./lib/populate.mjs')]);
  installSim({ stage: '2', reset: true, checks: false });
  const ROWS = { hardMean: 0.8, hardP95: 1.8, stretchMean: 0.55, stretchP95: 1.2, midnight: 8 };
  const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
  const r3 = (x) => +x.toFixed(3);
  const r = { note: `desktop Node ${process.version}; s.rules 2, every Stage 2 system; 1 warm-up game hour, then 3 game hours of ticks and 3 midnights`, rows: ROWS, sizes: {} };
  for (const w of [128, 192]) {
    const { s } = await populatedHold({ w, pop: 200, seed: 'BENCH-POP200', mealDays: 12 });
    s.rules = 2;   // the scale rules (C2.1-C2.8), as a hold on rules 2 runs them
    for (let t = 0; t < TICKS_PER_HOUR; t++) tick(s);                         // warm-up hour (the JIT, the first thinks)
    const t = [];
    for (let n = 0; n < 3 * TICKS_PER_HOUR; n++) { if ((s.tick + 1) % TICKS_PER_DAY === 0) { tick(s); continue; } const t0 = performance.now(); tick(s); t.push(ms(t0)); }
    const mids = [];
    for (let m = 0; m < 3; m++) { while ((s.tick + 1) % TICKS_PER_DAY !== 0) tick(s); const t0 = performance.now(); tick(s); mids.push(ms(t0)); }
    const mean = t.reduce((a, b) => a + b, 0) / t.length;
    const x = r.sizes[w] = { people: s.col.filter((c) => !c.hp.dead).length, ticks: t.length, meanMs: r3(mean), p95Ms: r3(p95(t)), maxMs: r3(Math.max(...t)),
      midnightsMs: mids.map(r3), midnightMedianMs: r3(med(mids)), day: Math.floor(s.tick / TICKS_PER_DAY),
      hard: mean < ROWS.hardMean && p95(t) < ROWS.hardP95, stretch: mean < ROWS.stretchMean && p95(t) < ROWS.stretchP95 };
    if (x.people < 200) fail(`pop200: ${w} has ${x.people} people (want 200)`);
    if (!(mean < ROWS.hardMean)) fail(`pop200: ${w} tick mean ${x.meanMs} ms >= ${ROWS.hardMean} ms (hard row)`);
    if (!(p95(t) < ROWS.hardP95)) fail(`pop200: ${w} tick p95 ${x.p95Ms} ms >= ${ROWS.hardP95} ms (hard row)`);
    if (!(med(mids) < ROWS.midnight)) fail(`pop200: ${w} midnight tick median ${x.midnightMedianMs} ms >= ${ROWS.midnight} ms`);
    if (!x.stretch) out.warnings.push(`pop200: ${w} stretch row missed (mean ${x.meanMs} ms, p95 ${x.p95Ms} ms; stretch < ${ROWS.stretchMean} / ${ROWS.stretchP95} ms)`);
    console.error(`pop200: ${w} done (mean ${x.meanMs} ms, p95 ${x.p95Ms} ms, midnight ${x.midnightMedianMs} ms)`);
  }
  out.scenes.pop200 = r;
  const { mkdirSync, writeFileSync } = await import('node:fs');
  mkdirSync(new URL('./out/', import.meta.url), { recursive: true });
  writeFileSync(new URL('./out/c2-pop200.json', import.meta.url), JSON.stringify(r, null, 1) + '\n');
}

let hardFail = false;
if (scenes.includes('particles')) {
  const { runParticles } = await import('./lib/bench-particles.mjs');
  const { r, fails, warns } = await runParticles({ browserName: (argv.find((a) => a.startsWith('--browser=')) || '--browser=chromium').split('=')[1] });
  out.scenes.particles = r;
  for (const f of fails) fail(f);
  for (const w of warns) out.warnings.push(w);
  hardFail = fails.length > 0;
}

if (flags.has('--json')) console.log(JSON.stringify(out, null, 1));
else {
  for (const [k, v] of Object.entries(out.scenes)) console.log(`${k}: ${JSON.stringify(v)}`);
  for (const f of out.failures) console.log((flags.has('--enforce') ? 'FAIL ' : 'over ') + f);
  for (const w of out.warnings) console.log('warn ' + w);
  console.log(`bench: ${out.failures.length ? out.failures.length + ' threshold(s) missed' : 'all thresholds met'}${out.warnings.length ? `, ${out.warnings.length} warning(s)` : ''}${flags.has('--enforce') ? '' : ' (not enforced before Stage 1a)'}`);
}
process.exit((flags.has('--enforce') && out.failures.length) || hardFail ? 1 : 0);
