// The colony bot (gate 14.4 "Colony bot" from Stage 1a and "Balance report" from Stage 2; owner J).
//   node tools/colonybot.mjs [--stage=2|1b|1a] [--seeds=1-5] [--days=N] [--jobs=4] [--storyteller=id]
//                            [--json] [--out=FILE] [--verbose] [--twice]
//   node tools/colonybot.mjs --soak [--seeds=1] [--days=300] [--difficulty=warden] [--out=FILE]  (Stage 2 soak, 14.8 J)
//   node tools/colonybot.mjs --report [--from=FILE,FILE] [--jobs=4] [--out=FILE]  (balance report, 14.4)
//   node tools/colonybot.mjs --realm=<seed>:<rx>,<ry> | --biomes=all [--seeds=5] [--days=60] | --realm-det  (Stage W2, see "Stage W2" below)
//   node tools/colonybot.mjs --w3-soak [--seeds=1-5] [--days=120] [--jobs=3] | --w3-fixtures  (Stage W3, see "Stage W3" below)
//   node tools/colonybot.mjs --w4 [--starts=all|<id,id>] [--seeds=5] [--days=60] [--jobs=3] | --w4-fixtures  (Stage W4, see "Stage W4" below)
//   node tools/colonybot.mjs --bot=v3 [--seeds=1-5] [--days=30] [--jobs=3] [--twice] [--out=FILE]  (Stage Z1, EMBERCROWN-FORTRESS.md 8.3 E12)
// Bot v3 (tools/lib/bot3.mjs): v2's policy on the surface of a 128 x 128 x 20 fortress plus the deep plan (a stair
// shaft to -6, bedrooms on -2, a workshop hall on -3, a store at the shaft foot). Exit 0 when every seed meets the
// Z1 gate rows (8.3 "Z1 gate" item 1: alive, the shaft, roofed rooms on 3 levels, a bench below -2, raids, no
// starvation, idle, haul latency) and the save is < 85 KB at the end.
// Bots: v2 (Stage 2, the default: a role-and-bill policy, tools/lib/bot2.mjs, 100 days), v1 (--stage=1b:
// the scripted first nights, 10 days), v0 (--stage=1a: the scripted sandbox, 5 days); their players,
// meters and targets live in tools/lib/bot.mjs and tools/lib/bot2.mjs (browser-safe).
// Exit codes. v0/v1: 0 when every seed meets every target of its stage (1a: doc 14.6; 1b: the
// Stage 1 gate, 14.7). v2: 0 when the bot itself holds on every seed: it plays the whole run (100 days
// by default) with no exception and a valid state at the end. What it measures (the colony's survival,
// E idle and hauling, F mood, G tiers, H majors, warnings and nemeses, K herd) is printed per seed and
// as a table over the seeds with each row's owner (14.8), and does not change the exit code.
// --soak: 0 when the 14.8 J soak holds (save < 100 KB, stacks < 2,500, no growth beyond caps, tick
// p95 < 1.0 ms at day 300). --report: 0 when the 14.4 balance targets hold (XP ranks; the threat mix
// per storyteller and the stack and save-size series are reported).
// --jobs=N runs seeds in N child processes (same results: each seed is its own deterministic run).
import { writeFileSync, readFileSync, existsSync, mkdirSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawn } from 'node:child_process';
import { runBot, TARGETS_1A, TARGETS_1B, findOpenSite } from './lib/bot.mjs';
import { runBot2, summarise2, judgeSoak, balanceReport, TARGETS_2, SOAK } from './lib/bot2.mjs';
import { holdCentre } from '../js/game/colony/centre.js';
export * from './lib/bot.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(HERE, 'out', 'colonybot');

function parseSeeds(v) {
  const out = [];
  for (const part of String(v).split(',')) {
    const m = part.match(/^(\d+)-(\d+)$/);
    if (m) for (let k = +m[1]; k <= +m[2]; k++) out.push(k); else if (part) out.push(isNaN(+part) ? part : +part);
  }
  return out;
}
const arg = (k, d) => {
  const a = process.argv.find((x) => x.startsWith(`--${k}=`)); if (a) return a.slice(k.length + 3);
  const i = process.argv.indexOf(`--${k}`); return i > 0 && process.argv[i + 1] !== undefined && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d;
};
const has = (f) => process.argv.includes(f);
const save = (file, obj) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(obj, null, 1)); };

/** One v2 seed, in this process: the plain result (no state). */
async function v2Seed(seed, days, { storyteller = null, soak = false, difficulty = null } = {}) {
  const { saveBlob } = await import('../js/game/save/colonysave.js');
  // progress on stderr every 25 days (a soak runs for minutes)
  const onDay = (s, d, row) => { if (d % 25 === 0 && (soak || has('--progress'))) process.stderr.write(`  [seed ${seed}${storyteller ? ' ' + storyteller : ''}${difficulty ? ' ' + difficulty : ''}] day ${d}: ${row.alive}/${row.total} colonists, ${row.stacks} stacks, tier ${row.tier}, tick p95 ${row.tickP95} ms${row.blobKB !== undefined ? `, ${row.blobKB} KB` : ''}\n`); };
  const r = await runBot2({ seed, days, storyteller, difficulty, blobFn: saveBlob, blobEvery: soak ? 10 : 25, tickP95At: soak ? 2400 : 0, onDay });
  let blobKB = null;
  try { blobKB = +((await saveBlob(r.s)).length / 1024).toFixed(1); } catch (_) { /* reported as null */ }
  const out = { seed, days, storyteller, difficulty, ok: r.ok, hash: r.hash, ms: r.ms, commands: r.log.length, refused: r.refused.length, refusedTop: topRefused(r.refused), blobKB, notes: r.notes.slice(-40), metrics: r.metrics };
  if (soak) out.soak = judgeSoak(r);
  return out;
}
/** One v3 seed (Stage Z1), in this process: the plain result. */
async function v3Seed(seed, days) {
  const { saveBlob } = await import('../js/game/save/colonysave.js');
  const { runBot3, TARGETS_Z1 } = await import('./lib/bot3.mjs');
  const onDay = (s, d, row) => { if (d % 10 === 0 && has('--progress')) process.stderr.write(`  [v3 seed ${seed}] day ${d}: ${row.alive}/${row.total} colonists, tick p95 ${row.tickP95} ms\n`); };
  const r = await runBot3({ seed, days, onDay });
  let blobKB = null;
  try { blobKB = +((await saveBlob(r.s)).length / 1024).toFixed(1); } catch (e) { blobKB = null; }
  const checks = r.z1.checks.slice();
  checks.push({ name: `save < ${TARGETS_Z1.saveKB} KB`, ok: blobKB !== null && blobKB < TARGETS_Z1.saveKB, detail: `${blobKB} KB at day ${days}` });
  const v2bad = r.metrics.checks.filter((c) => !c.ok && !c.info && !c.na).map((c) => `${c.name}: ${c.detail}`);
  if (v2bad.length) checks.push({ name: 'the bot ran clean', ok: false, detail: v2bad.join('; ') });
  return { seed, days, bot: 'v3', ok: checks.every((c) => c.ok || c.info), hash: r.hash, ms: r.ms, commands: r.log.length, refused: r.refused.length, refusedTop: topRefused(r.refused), blobKB, checks, z1: { ...r.z1, checks: undefined }, deepNotes: r.deepNotes, tickP95: Math.max(...r.metrics.series.map((x) => x.tickP95 || 0)) };
}
/** One v4 seed (Stage Z2), in this process: the plain result. */
async function v4Seed(seed, days) {
  const { saveBlob } = await import('../js/game/save/colonysave.js');
  const { runBot4, TARGETS_Z2 } = await import('./lib/bot4.mjs');
  const onDay = (s, d, row) => { if (d % 25 === 0 && has('--progress')) process.stderr.write(`  [v4 seed ${seed}] day ${d}: ${row.alive}/${row.total} colonists, tick p95 ${row.tickP95} ms\n`); };
  // Stage Z3 (Z3.6): the same bot with every Z3 system on (deep causes, cavern packs, the Lamplost, breaches, great
  // beasts, fluids and water control); the fluid active set is read at every tick
  const z3 = arg('stage', '2') === 'z3';
  const { activeCount } = await import('../js/game/world/fluids.js');
  let fluidMax = 0, fluidAt = 0;
  const onTick = z3 ? (s) => { const n = activeCount(s); if (n > fluidMax) { fluidMax = n; fluidAt = Math.floor(s.tick / 14400); } } : null;
  const r = await runBot4({ seed, days, onDay, onTick, tickP95At: 0 });
  let blobKB = null;
  try { blobKB = +((await saveBlob(r.s)).length / 1024).toFixed(1); } catch (e) { blobKB = null; }
  const z1 = r.z1.checks.filter((c) => c.name === 'colony alive' || c.name === 'zero starvation deaths');
  // tick p95: the day-200 hold (the largest), as the soak reads it; the worst single day is reported beside it
  const ser = r.metrics.series.filter((x) => x.tickP95 !== undefined), tickP95 = ser.length ? ser[ser.length - 1].tickP95 : null, tickWorst = Math.max(0, ...ser.map((x) => x.tickP95 || 0));
  if (z3) return z3Result(seed, days, r, blobKB, tickP95, tickWorst, z1, fluidMax, fluidAt);
  const checks = z1.concat(r.z2.checks);
  checks.push({ name: `save < ${TARGETS_Z2.saveKB} KB`, ok: blobKB !== null && blobKB < TARGETS_Z2.saveKB, detail: `${blobKB} KB at day ${days}` });
  const xp = r.metrics.xp || {};
  checks.push({ name: 'no level 20 before day 100 (R2)', ok: xp.firstGrandmaster === null || xp.firstGrandmaster === undefined || xp.firstGrandmaster >= 100, detail: `first level 20: ${xp.firstGrandmaster ?? 'none'}; first Master ${xp.firstMaster ?? 'none'}` });
  checks.push({ name: `tick p95 < ${TARGETS_Z2.tickP95} ms`, ok: tickP95 !== null && tickP95 < TARGETS_Z2.tickP95, detail: `${tickP95} ms on the last day (worst day ${tickWorst} ms; seeds run side by side)` });
  const v2bad = r.metrics.checks.filter((c) => !c.ok && !c.info && !c.na).map((c) => `${c.name}: ${c.detail}`);
  if (v2bad.length) checks.push({ name: 'the bot ran clean', ok: false, detail: v2bad.join('; ') });
  return { seed, days, bot: 'v4', ok: checks.every((c) => c.ok || c.share || c.info || c.na), hash: r.hash, ms: r.ms, commands: r.log.length, refused: r.refused.length, refusedTop: topRefused(r.refused), blobKB, checks, z2: r.z2.report, deepNotes: r.deepNotes, tickP95, metrics: { colonists: r.metrics.colonists, deathCauses: r.metrics.deathCauses, xp: r.metrics.xp || null } };
}
// ---- Stage Z3 (EMBERCROWN-FORTRESS.md 8.5, step Z3.6): the 300-day soak with every Z3 system on ----------------
export const TARGETS_Z3 = Object.freeze({ days: 300, saveKB: 130, stacks: 2500, tickP95: 1.2, fluidMax: 4096 });
const DEEP_INC = ['cavern_pack', 'lamplost_thieves', 'lamplost_trade', 'great_beast', 'breach', 'seep_breach', 'river_breach'];
function z3Result(seed, days, r, blobKB, tickP95, tickWorst, z1, fluidMax, fluidAt) {
  const T = TARGETS_Z3, s = r.s, m = r.metrics;
  const peak = Math.max(0, ...m.series.map((x) => x.stacks || 0));
  const gb = (s.st && s.st.gb && s.st.gb.b) || {};
  const met = Object.values(gb).reduce((a, x) => a + (x.met || 0), 0), slain = Object.values(gb).filter((x) => x.slain >= 0).length, kinds = Object.values(gb).filter((x) => x.met > 0).length;
  const majors = m.majors || [];
  const deep = majors.filter((x) => DEEP_INC.includes(x.inc) || /cavern|lamplost|breach|beast/.test(x.inc));
  const warnMin = deep.length ? Math.min(...deep.map((x) => (x.warnH === null || x.warnH === undefined ? 99 : x.warnH))) : null;
  const beastDeaths = Object.entries(m.deathCauses || {}).filter(([k]) => /beast|wyrm|colossus|king/.test(k)).reduce((a, [, v]) => a + v, 0);
  const checks = z1.concat([
    { name: `save < ${T.saveKB} KB`, ok: blobKB !== null && blobKB < T.saveKB, detail: `${blobKB} KB at day ${days}` },
    { name: `item stacks < ${T.stacks}`, ok: peak < T.stacks, detail: `peak ${peak}, ${m.stacks} at the end` },
    { name: `tick p95 < ${T.tickP95} ms`, ok: tickP95 !== null && tickP95 < T.tickP95, detail: `${tickP95} ms on the last day (worst day ${tickWorst} ms; seeds run side by side)` },
    { name: `fluid active set < ${T.fluidMax} at every tick`, ok: fluidMax < T.fluidMax, detail: `max ${fluidMax} (day ${fluidAt})` },
    { name: 'deep threats warned >= 6 h (info)', ok: warnMin === null || warnMin >= 6, info: true, detail: `${deep.length} deep incidents, least warning ${warnMin} h` },
    { name: 'great beasts met (info)', ok: true, info: true, detail: `${met} visits by ${kinds} beasts, ${slain} slain, ${beastDeaths} deaths to beasts` },
  ]);
  const bad = m.checks.filter((c) => !c.ok && !c.info && !c.na).map((c) => `${c.name}: ${c.detail}`);
  // the Z2 rows over 300 days are reported (their day targets are the 200-day run's)
  const z2info = r.z2.checks.map((c) => ({ ...c, name: `Z2 ${c.name}`, info: true }));
  if (bad.length) z2info.push({ name: 'Z2 the bot ran clean', ok: false, info: true, detail: bad.join('; ') });
  const all = checks.concat(w0Rows(r, days), z2info);
  return { seed, days, bot: 'v4', stage: 'z3', ok: checks.every((c) => c.ok || c.info), hash: r.hash, haul: m.haul || null, tickP95Worst: tickWorst, ms: r.ms, commands: r.log.length, refused: r.refused.length, refusedTop: topRefused(r.refused), blobKB, checks: all, z2: r.z2.report, deepNotes: r.deepNotes, tickP95,
    z3: { fluidMax, stacksPeak: peak, beastsMet: met, beastKinds: kinds, beastsSlain: slain, beastDeaths, deep: deep.length, deepIncs: deep.map((x) => `${x.inc}@${x.day}`).slice(0, 12) },
    metrics: { colonists: m.colonists, deathCauses: m.deathCauses, xp: m.xp || null } };
}
// ---- Stage W0 (EMBERCROWN-WORLD.md 12.2, step W0.5): bot v4's rows for the Z2 systems in the Z3 run ---------------
// The Z2 answers (artifacts, the winch, petitions, halls) are rows of their own in the Z3 run, read at the run's length:
// the Z2 targets are 200-day targets (artifacts 2-4 by day 200, halls and petitions by day 150), so a run shorter than
// the target day reads them pro rata (at least one artifact and one accepted petitioner, a tavern and one other hall
// by the run's last day); the winch keeps its own day (50 uses by day 100). Each row holds on its share of the seeds.
export const W0_ROWS = Object.freeze({ winchUses: 50, winchBy: 100 });
function w0Rows(r, days) {
  const z = r.z2.report, f = z.first || {};
  const by = (k, d) => f[k] !== undefined && f[k] <= d;
  const short = days < 200, hallDay = Math.min(150, days), art = short ? Math.max(1, Math.floor(2 * days / 200)) : 2, pet = days < 150 ? Math.max(1, Math.floor(2 * days / 150)) : 2;
  const winch = (r.deepNotes || []).find((n) => /winch/.test(n)) || '';
  return [
    { name: `v4 artifacts: >= ${art} by day ${Math.min(200, days)} (W0.5, 4 of 5)`, ok: (z.artifacts | 0) >= art && (z.artifacts | 0) <= 4, share: true, detail: `${z.artifacts | 0} artifacts` },
    { name: `v4 the winch: >= ${W0_ROWS.winchUses} uses by day ${W0_ROWS.winchBy} (W0.5, 4 of 5)`, ok: days < W0_ROWS.winchBy || by('winch50', W0_ROWS.winchBy), share: true, na: days < W0_ROWS.winchBy, detail: `${z.winchUses} uses${f.winch50 !== undefined ? `, 50 on day ${f.winch50}` : ''}${winch ? `; ${winch}` : ''}` },
    { name: `v4 petitions: >= ${pet} accepted by day ${Math.min(150, days)} (W0.5, 4 of 5)`, ok: z.petitions && z.petitions.yes >= pet, share: true, detail: z.petitions ? `${z.petitions.yes} yes of ${z.petitions.asked}` : '?' },
    { name: `v4 halls: a tavern and one other hall by day ${hallDay} (W0.5, 4 of 5)`, ok: by('hall2', hallDay), share: true, detail: `tavern ${f.tavern === undefined ? 'never' : 'day ' + f.tavern}, two halls ${f.hall2 === undefined ? 'never' : 'day ' + f.hall2}` },
  ].map((c) => ({ ...c, ok: !!c.ok }));
}
/** The W0.5 rows over the seeds (share rows: met on `N of 5` seeds), the haul latency and the tick p95 against w0.json. */
function w0Summary(results) {
  const R = results.filter((r) => r.checks), names = [...new Set(R.flatMap((r) => r.checks.filter((c) => c.share && c.name.startsWith('v4 ')).map((c) => c.name)))];
  const rows = names.map((name) => {
    const cs = R.map((r) => r.checks.find((c) => c.name === name)).filter(Boolean);
    const m = name.match(/(\d) of 5/), need = m ? Math.min(+m[1], cs.length) : cs.length, met = cs.filter((c) => c.ok).length, na = cs.every((c) => c.na);
    return { name, met, of: cs.length, need, ok: na || met >= need, na };
  });
  const v = (f) => R.map(f).filter((x) => typeof x === 'number').sort((a, b) => a - b);
  const hm = v((r) => (r.haul ? r.haul.medianH : null)), mid = (a) => (a.length ? a[(a.length - 1) >> 1] : null), mean = (a) => (a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(3) : null);
  let base = null;
  try { const w = JSON.parse(readFileSync(join(HERE, 'out', 'w0.json'), 'utf8')); base = w.summary && w.summary.haulMedianH ? { medianOfSeeds: w.summary.haulMedianH.medianOfSeeds, mean: w.summary.haulMedianH.mean, commit: w.commit } : null; } catch (_) { base = null; }
  const haul = { medianOfSeeds: mid(hm), mean: mean(hm), perSeed: R.map((r) => [r.seed, r.haul ? r.haul.medianH : null]), w0: base,
    lowerPct: base && mid(hm) !== null ? +(100 * (1 - mid(hm) / base.medianOfSeeds)).toFixed(1) : null };
  const tick = { lastDayMax: Math.max(0, ...R.map((r) => r.tickP95 || 0)), worstDayMax: Math.max(0, ...R.map((r) => r.tickP95Worst || 0)) };
  const alive = R.filter((r) => r.metrics && r.metrics.colonists && r.metrics.colonists.alive > 0).length;
  return { rows, haul, tick, survival: { seedsAlive: alive, of: R.length, aliveMean: mean(R.map((r) => (r.metrics && r.metrics.colonists ? r.metrics.colonists.alive : 0))) } };
}

/** The Z3 balance report over the soak's seeds (printed; written into the --out file). */
function z3Balance(results) {
  const R = results.filter((r) => r.z3), n = R.length || 1, mean = (f) => +(R.reduce((a, r) => a + f(r), 0) / n).toFixed(2);
  const deaths = {}; for (const r of R) for (const [k, v] of Object.entries(r.metrics.deathCauses || {})) deaths[k] = (deaths[k] || 0) + v;
  return {
    seeds: R.map((r) => r.seed), alive: mean((r) => r.metrics.colonists.alive), peak: mean((r) => r.metrics.colonists.peak), deaths,
    beastsMet: mean((r) => r.z3.beastsMet), beastsMet2plus: R.filter((r) => r.z3.beastKinds >= 2).length, beastsSlain: mean((r) => r.z3.beastsSlain), beastDeathSeeds: R.filter((r) => r.z3.beastDeaths > 0).length,
    deepIncidents: mean((r) => r.z3.deep), fluidMax: Math.max(0, ...R.map((r) => r.z3.fluidMax)), saveKBMax: Math.max(0, ...R.map((r) => r.blobKB || 0)), tickP95Max: Math.max(0, ...R.map((r) => r.tickP95 || 0)),
  };
}
const topRefused = (list) => { const m = new Map(); for (const [, t, why] of list) { const k = `${t}: ${why}`; m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]).slice(0, 8); };

/** Seeds in parallel child processes (each runs `--one`), or in this process when jobs <= 1. */
async function v2Seeds(seeds, days, { jobs = 1, storyteller = null, soak = false, difficulty = null } = {}) {
  if (jobs <= 1 || seeds.length <= 1) { const out = []; for (const sd of seeds) out.push(await v2Seed(sd, days, { storyteller, soak, difficulty })); return out; }
  const results = new Array(seeds.length);
  let next = 0;
  const one = (k) => new Promise((resolve) => {
    const file = join(OUT_DIR, `.seed-${process.pid}-${k}.json`);
    const args = [fileURLToPath(import.meta.url), '--one', `--seeds=${seeds[k]}`, `--days=${days}`, `--out=${file}`, ...(storyteller ? [`--storyteller=${storyteller}`] : []), ...(soak ? ['--soak'] : []), ...(difficulty ? [`--difficulty=${difficulty}`] : [])];
    if (arg('bot', 'v2') === 'v3') args.push('--bot=v3');
    if (arg('bot', 'v2') === 'v4') args.push('--bot=v4');
    if (arg('stage', '2') === 'z3') args.push('--stage=z3');
    const p = spawn(process.execPath, args, { stdio: ['ignore', 'ignore', 'inherit'] });
    p.on('exit', () => { try { results[k] = JSON.parse(readFileSync(file, 'utf8')); unlinkSync(file); } catch (e) { results[k] = { seed: seeds[k], ok: false, error: `child failed: ${e.message}`, metrics: null }; } resolve(); });
  });
  const worker = async () => { while (next < seeds.length) { const k = next++; await one(k); } };
  await Promise.all(Array.from({ length: Math.min(jobs, seeds.length) }, worker));
  return results;
}

function printV2(results, days) {
  for (const r of results) {
    if (!r.metrics) { console.log(`FAIL seed ${r.seed}: ${r.error}`); continue; }
    const m = r.metrics;
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} seed ${r.seed}${r.storyteller ? ` (${r.storyteller})` : ''}: ${days} days in ${r.ms} ms, ${r.commands} commands (${r.refused} refused), hash ${r.hash}, blob ${r.blobKB} KB`);
    for (const c of m.checks) console.log(`      ${c.ok ? 'ok  ' : c.na ? 'n/a ' : c.info ? 'info' : 'FAIL'} ${c.name}: ${c.detail}`);
    if (has('--verbose')) {
      console.log('      research', m.research.join(','));
      console.log('      deaths', JSON.stringify(m.deaths));
      console.log('      majors', JSON.stringify(m.majors.map((x) => [x.inc, x.day, x.warnH, x.result])));
      console.log('      refused', JSON.stringify(r.refusedTop));
      for (const n of r.notes) console.log('      note', n);
    }
  }
}
function printSummary(rows) {
  const w = Math.max(...rows.map((x) => x.name.length));
  console.log('\nStage 2 rows measured by the bot (14.8; owner, result over the seeds):');
  for (const x of rows) console.log(`  ${x.ok ? 'ok  ' : x.enforced ? 'FAIL' : 'miss'} [${x.owner}] ${x.name.padEnd(w)}  ${x.detail}`);
}

// ---- Stage W2 (EMBERCROWN-WORLD.md 12.4, step W2.9): bot v4 in world regions -------------------------------------
//   node tools/colonybot.mjs --realm=<worldSeed>:<rx>,<ry> [--days=60] [--twice]      one hold founded in that region
//   node tools/colonybot.mjs --biomes=all|<id,id> [--seeds=5] [--days=60] [--jobs=3] [--out=FILE]
//   node tools/colonybot.mjs --realm-det [--days=6]                                   the realm determinism scene
// A realm hold is founded as the game founds it (setup.js foundColony({ realm, rx, ry }): the region's hold seed (G2),
// opts.region into mapgen3 (GEN3 v2), s.realm) and played by bot v4's whole policy (runBot4's composition, with this
// founding in place of foundFortress). --biomes picks, for each of the 12 region biomes, 5 holds: in the first 5
// worlds (world seed 1 up) that have an embarkable region of that biome, the region first in hash32(seed, rx, ry,
// 'w2bot') order. The W0 reference is bot v4 on realm-less holds, seeds 1-5, for the same days; its hashes at the
// checkpoint days must equal tools/out/baseline-w0.json (the legacy-hash rule), so it is the W0 run itself.
// Oracle (12.4 W2.9): survival = the mean of the colonists alive at the last day over a biome's 5 holds, against the
// same mean of the W0 reference: greenvale, elderwood, shore, fen and moor within 10 % of W0 (>= 90 %), the harsh
// seven >= 70 %. A biome below its row fails the run (a balance request to G, never a waiver). Exit 0 when every
// row holds and every run plays clean.
export const W2_MILD = Object.freeze(['greenvale', 'elderwood', 'shore', 'fen', 'moor']);
export const W2_HARSH = Object.freeze(['tundra', 'saltflat', 'ashlands', 'ruins', 'highcrag', 'redscar', 'taiga']);
export const W2_ROWS = Object.freeze({ mild: 0.9, harsh: 0.7, days: 60, seeds: 5 });
const W2_CHECK_DAYS = [1, 2, 5, 10, 20, 30, 60, 90, 120];
/** The legacy-hash baseline the realm-less reference runs must equal (12.1): baseline-w4.json once the PEOPLES2 gate is
 *  open (js/game/core/flags.js, or this process's ?peoples=1; W4.8 re-baselined there), baseline-w5.json once CLIMATE2
 *  or AIR is on too (W5.9), else baseline-w0.json. */
export function legacyBaseline() {
  const open = peoplesOpen() || flagOn('PEOPLES2');
  // W5.9 re-baselined under CLIMATE2 and AIR (tools/out/baseline-w5.json)
  const w5 = open && (flagOn('CLIMATE2') || flagOn('AIR'));
  for (const n of w5 ? ['baseline-w5.json'] : open ? ['baseline-w4.json'] : ['baseline-w0.json']) { try { return { ...JSON.parse(readFileSync(join(HERE, 'out', n), 'utf8')), file: n }; } catch (_) { /* none */ } }
  return null;
}
let realmCache = null;
/** The world of seed `wseed`: history true (built with history), 'none' (built without it: the W2 world, whatever the
 *  HISTORY flag says; the W3.10 reference), else the shipped default (js/game/core/flags.js HISTORY). */
export async function realmOf(wseed, history = false, gv = 0) {
  const mode = (history === true ? 'on' : history === 'none' ? 'off' : 'def') + (gv ? `:gv${gv}` : '');
  if (realmCache && realmCache.seed === wseed && realmCache.mode === mode) return realmCache.realm;
  const { buildRealm } = await import('../js/game/realm/gen.js');
  // C1.8: gv (City 2.1, a sparse world) only when asked for; without it the world is built exactly as before
  const opts = history === true ? { history: true } : history === 'none' ? { history: false } : gv ? {} : undefined;
  if (gv) opts.gv = gv;
  realmCache = { seed: wseed, mode, realm: buildRealm({ seed: wseed }, opts) };
  return realmCache.realm;
}
/** The founding of a realm hold for the bot: foundColony in the region, then the bot's two speed rows (bot3 foundFortress).
 *  `record` (W3.3a): the world is built with history and its decoded record sits in s.rt.realm (9.3 step 5). */
async function realmFounder(wseed, rx, ry, record = false, nohist = false, start = null, { gv = 0, arrivals = false } = {}) {
  const [{ installSim, foundColony, newPrep }, { coverRebuild, skyZRebuild }, { upgradeRealmTv }] = await Promise.all([import('../js/game/core/setup.js'), import('../js/game/world/vertical.js'), import('../js/game/realm/tick.js')]);
  const realm = await realmOf(wseed, record ? true : nohist ? 'none' : false, gv);
  return (_sd, { storyteller = null, difficulty = null } = {}) => {
    installSim({ stage: '2' });
    // W4.8: a start preset, founded as "Ready the band" founds it with the sheet's defaults (setup.js newPrep: the
    // default liege, the preset's peoples and supplies)
    const prep = start ? newPrep(realm, rx, ry, start, difficulty) : null;
    const s = foundColony({ name: `Bot Hold ${wseed}:${rx},${ry}`, realm, rx, ry, d: 20, storyteller, difficulty, ...(start ? { start, prep } : {}) });
    if (!s.rt.cover) s.rt.cover = coverRebuild(s);
    if (!s.rt.skyZ) s.rt.skyZ = skyZRebuild(s);
    if (record) s.rt.realm = realm;
    // C1.8 (EMBERCROWN-CITY.md 12.2): a hold founded under the arrivals rules, as a new hold is once C1.9 flips
    // ARRIVALS: st.v 2 (the seasonal planner instead of the storyteller, reports, the ladder) and realm tick rules v2
    if (arrivals) { s.st.v = 2; upgradeRealmTv(s); }
    return s;
  };
}
/** bot v4 (tools/lib/bot4.mjs runBot4) on a realm hold: the same composition, founded by realmFounder. */
export async function runBot4Realm({ wseed, rx, ry, days = W2_ROWS.days, onDay = null, record = false, nohist = false, onTick = null, start = null, difficulty = null, gv = 0, arrivals = false } = {}) {
  const [{ runBot2 }, b3, b4, { setBotLevel }] = await Promise.all([import('./lib/bot2.mjs'), import('./lib/bot3.mjs'), import('./lib/bot4.mjs'), import('./lib/bot.mjs')]);
  const found = await realmFounder(wseed, rx, ry, record, nohist, start, { gv, arrivals });
  const P4 = start ? await peoplesPolicyMaker() : null;
  if (start) await breakAttrib();
  const R = record ? await realmOf(wseed, true, gv) : null;
  let deep = null, X3 = null, z2 = null;
  const X4 = b4.makeMeter4();
  const r = await runBot2({
    seed: wseed, days, difficulty: difficulty || b4.DIFFICULTY4,
    onDay: (s, d, row) => { X4.onDay(s, d); if (onDay) onDay(s, d, row); },
    found,
    wrap: (s, base) => { deep = b3.makeDeep(s, base); X3 = b3.makeMeter3(s); z2 = b4.makeZ2(s, deep, base); return P4 ? P4(s, z2, base) : z2; },
    onTick: (s) => { if (R && s.rt.realm !== R) s.rt.realm = R; X3.onTick(s); if (onTick) onTick(s); },
  });
  r.z1 = b3.evaluate3(r.s, r, X3.X, deep, days);
  r.z2 = b4.evaluate4(r.s, r, X4, z2, days);
  r.deepNotes = deep.D3.notes.concat(z2.Z.notes);
  r.bot = 'v4';
  setBotLevel(0);
  return r;
}
// ---- Stage T (docs/TAVERN.md 7, T.6): the tavern policy -------------------------------------------------------------
// A careful player's tavern, layered on any bot run through its onTick (commands through applyCommand, once a game
// hour, after the tick): define the first tavern room as a location (the first room visitors.js hallsOf reports as a
// tavern hall), keep a keeper (best Social, holding no office: migrate-tav.js keeperPick), assign up to 2 performers
// (best Art, adults, not the keeper), place 2 tap kegs and a music stand on free tiles of the room once, rent one
// bedroom or barracks while the hold keeps a bed for each colonist and 2 spare, keep cups (a vessels stockpile in the room
// and a carpenter's bill for wooden mugs), and answer tavern letters: a guest's
// request yes (Yes, As a resident, Join, Hire) while there is room (visitors.js roomForOne) and the hold is under the bot's
// cap (POP_CAP4), else Not now; the one-time keeper letter of a converted tavern yes. Deterministic (state only).
export const TAV_BOT = Object.freeze({ cap: 20, perf: 2, kegs: 2, spareBeds: 0, cups: 8, yes: Object.freeze(['yes', 'resident', 'join', 'hire']) });
export async function makeTavernBot({ cap = TAV_BOT.cap } = {}) {
  const [{ applyCommand }, TV, VS, MT, RM, { TICKS_PER_HOUR }, { level }, RS] = await Promise.all([import('../js/game/core/commands.js'), import('../js/game/colony/tavern.js'),
    import('../js/game/colony/visitors.js'), import('../js/game/colony/migrate-tav.js'), import('../js/game/world/rooms.js'), import('../js/game/core/time.js'), import('../js/game/people/skills.js'), import('../js/game/colony/research.js')]);
  const X = { defined: null, refused: 0, refusedBy: {}, placed: 0, rented: 0, answered: { yes: 0, no: 0 }, log: [] };
  const live = (s) => s.col.filter((c) => c && !c.hp.dead && !c.gone);
  const adult = (c) => !c.hp.down && (c.age === undefined || c.age >= 18);
  const run = (s, cmd) => { const r = applyCommand(s, cmd, X.log); if (X.log.length > 64) X.log.splice(0, X.log.length - 64); if (!r.ok) { X.refused++; const k = `${cmd.t} ${r.reason}`; X.refusedBy[k] = (X.refusedBy[k] || 0) + 1; } return r.ok; };
  const isBed = (b) => b && b.st === 'done' && (b.def === 'bed' || b.def === 'cot' || b.def === 'bunk' || b.def === 'doublebed' || b.def === 'bedroll');
  const placed = new Set();
  function furnish(s, loc) {
    const r = TV.locRoom(s, loc);
    if (!r) return;
    const info = RM.roomInfo(s, r);
    if (!info) return;
    const z = (loc.at / (s.w * s.h)) | 0, plane = s.w * s.h;
    // built or planned (a blueprint counts: it is on its way)
    const has = (d) => s.bld.filter((b) => b && b.def === d && (b.z | 0) === z && s.rt.room[z * plane + b.y * s.w + b.x] === r).length;
    const want = [];
    for (let k = has('tapkeg'); k < TAV_BOT.kegs; k++) want.push('tapkeg');
    if (!s.bld.some((b) => b && b.def === 'musicstand')) want.push('musicstand');
    // tap kegs take a barrel: a cooper's bench (its own bills raise barrels) once Brewing is known
    if (has('tapkeg') && !s.bld.some((b) => b && b.def === 'cooper') && RS.hasTech(s, 'brewing')) want.push('cooper');
    if (!want.length) return;
    const inner = (i) => !placed.has(i) && s.rt.occ[i] < 0 && s.rt.room[i - 1] === r && s.rt.room[i + 1] === r && s.rt.room[i - s.w] === r && s.rt.room[i + s.w] === r;
    for (const i of RM.roomTiles(s, r)) {
      if (!want.length) break;
      if (placed.has(i) || s.rt.occ[i] >= 0) continue;
      const x = i % s.w, y = ((i % (s.w * s.h)) / s.w) | 0;
      // keep the room's paths: no tile on the room's edge (doors open there)
      if (RM.roomTiles(s, r).length < 12 || !inner(i)) continue;
      if (want[0] === 'cooper' && !inner(i + 1)) continue;   // 2 x 1
      placed.add(i);
      if (want[0] === 'cooper') placed.add(i + 1);
      if (run(s, { t: 'place', def: want[0], x, y, z, rot: 0 })) { want.shift(); X.placed++; }
    }
  }
  // cups: a stockpile for the vessels on two free tiles of the room (top priority, vessels only), and a carpenter's
  // bill for wooden mugs while the hold has fewer than TAV_BOT.cups
  function cups(s, loc) {
    const r = TV.locRoom(s, loc);
    if (!r) return;
    const z = (loc.at / (s.w * s.h)) | 0, plane = s.w * s.h;
    const inRoom = (zn) => zn && zn.type === 'stockpile' && zn.rect && (zn.rect.z | 0) === z && s.rt.room[z * plane + zn.rect.y0 * s.w + zn.rect.x0] === r;
    if (!X.cupZone && !(s.zones || []).some(inRoom)) {
      for (const i of RM.roomTiles(s, r)) {
        const j = i + 1;
        if (placed.has(i) || placed.has(j) || s.rt.occ[i] >= 0 || s.rt.occ[j] >= 0 || s.rt.room[j] !== r) continue;
        const x = i % s.w, y = ((i % plane) / s.w) | 0;
        placed.add(i); placed.add(j);
        if (!run(s, { t: 'zone', op: 'new', type: 'stockpile', rect: { x0: x, y0: y, x1: x + 1, y1: y, z } })) continue;
        const zn = (s.zones || []).find(inRoom);
        if (zn) { run(s, { t: 'zoneCfg', zoneId: zn.id, patch: { pri: 3, filter: { cats: [], mats: [], q: [0, 6], k: ['woodmug', 'firedmug', 'goblet'] } } }); X.cupZone = zn.id; }
        break;
      }
    }
    if (s.bld.some((b) => b && b.bills && b.bills.some((x) => x.recipe === 'turn_woodmug'))) return;
    const bench = s.bld.find((b) => b && b.def === 'carpenter' && b.st === 'done' && b.bills.length < 10);
    if (bench) run(s, { t: 'bill', op: 'add', bId: bench.id, bill: { recipe: 'turn_woodmug', mode: 'until', n: TAV_BOT.cups } });
  }
  function rent(s, loc) {
    if (loc.rooms.length) return;
    const beds = s.bld.filter(isBed).length, n = live(s).length;
    for (const rec of s.rt.rooms || []) {
      if (!rec) continue;
      const info = RM.roomInfo(s, rec.id);
      if (!info || (info.role !== 'bedroom' && info.role !== 'barracks')) continue;
      const why = TV.roomWhy(s, loc, rec.id);
      if (why && why !== 'owned') continue;
      const here = info.contents.filter((id) => isBed(s.bld[id])).length;
      if (beds - here < n + TAV_BOT.spareBeds) continue;
      // a player frees a spare room's beds (their sleepers take free beds elsewhere) and lets it to guests
      if (why === 'owned') for (const id of info.contents) { const b = s.bld[id]; if (isBed(b) && b.owner !== null && b.owner !== undefined) run(s, { t: 'assign', bId: b.id, colId: null }); }
      if (run(s, { t: 'tavRoom', loc: loc.id, at: rec.first, on: true })) { X.rented++; return; }
    }
  }
  function posts(s, loc) {
    const keeper = loc.keeper !== null ? s.col.find((c) => c && c.id === loc.keeper) : null;
    if (!keeper || keeper.hp.dead || keeper.gone) { const c = MT.keeperPick(s); if (c && !loc.perf.includes(c.id)) run(s, { t: 'tavPost', loc: loc.id, post: 'keeper', colId: c.id, on: true }); }
    for (const id of loc.perf.slice()) { const c = s.col.find((x) => x && x.id === id); if (c && (c.hp.dead || c.gone)) run(s, { t: 'tavPost', loc: loc.id, post: 'perf', colId: id, on: false }); }
    const n = Math.min(TAV_BOT.perf, TV.perfCap(loc));
    if (loc.perf.length >= n) return;
    const pick = live(s).filter((c) => adult(c) && c.id !== loc.keeper && !loc.perf.includes(c.id) && !TV.postOf(s, c.id) && !c.res)
      .sort((a, b) => level(b, 'art') - level(a, 'art') || a.id - b.id);
    for (const c of pick.slice(0, n - loc.perf.length)) run(s, { t: 'tavPost', loc: loc.id, post: 'perf', colId: c.id, on: true });
  }
  function letters(s) {
    for (const l of (s.st.letters || []).slice()) {
      const k = l.data && l.data.k;
      if (!l.choices || (k !== 'tavreq' && k !== 'tavpet' && k !== 'tavkeeper')) continue;
      if (k === 'tavkeeper') { run(s, { t: 'letter', id: l.id, choice: 0 }); continue; }
      const room = VS.roomForOne(s) && live(s).length < cap;
      const b = (l.data.buttons || []).find((x) => TAV_BOT.yes.includes(x) && (room || (x === 'yes' && l.data.req !== 'work' && k !== 'tavpet')));
      const ok = run(s, { t: 'request', visitorId: l.data.visitorId, button: b || 'notnow' });
      if (ok) X.answered[b ? 'yes' : 'no']++;
    }
  }
  return {
    X,
    onTick(s) {
      if (s.tick % TICKS_PER_HOUR !== 0) return;
      letters(s);
      if (s.tick % (TICKS_PER_HOUR * 6) !== 0) return;
      if (!TV.locsOf(s).length) {
        const h = VS.hallsOf(s).find((x) => x.id === 'tavern');
        if (!h) return;
        if (run(s, { t: 'tavDefine', at: h.first })) X.defined = Math.floor(s.tick / (TICKS_PER_HOUR * 24));
        else return;
      }
      for (const loc of TV.locsOf(s)) { if (loc.closed) continue; posts(s, loc); furnish(s, loc); cups(s, loc); rent(s, loc); }
    },
  };
}
// ---- Stage C3 (EMBERCROWN-CITY.md 5, 12.4, C3.8): the politics policy ----------------------------------------------------
// A careful player's answers to the circles, layered on any bot run through its onTick (commands through applyCommand,
// once a game hour, after the tick). `ensure`: create the polity record on the first hour (what the POLITY switch's
// migration does for a loaded hold; city/circles.js ensurePolity), so a bot hold founded by createColony has circles too.
// Petitions (letters data.k 'plea'): grant the cheap ones that break no law (petitions.js cheap, breaksLaw: the Steward's
// own test), refuse the costly ones; never promise. Unrest: a speech by the Speaker (or Thane) once the hold reaches the
// slowdown band (POL_BOT.speechAt), when one may be given (unrest.js canSpeak). Deterministic (state only).
export const POL_BOT = Object.freeze({ speechAt: 25 });
export async function makePolityBot({ ensure = true } = {}) {
  const [{ applyCommand }, CI, PT, UR, { TICKS_PER_HOUR }] = await Promise.all([import('../js/game/core/commands.js'), import('../js/game/city/circles.js'),
    import('../js/game/city/petitions.js'), import('../js/game/city/unrest.js'), import('../js/game/core/time.js')]);
  const X = { granted: 0, refused: 0, speeches: 0, failed: 0, log: [] };
  const run = (s, cmd) => { const r = applyCommand(s, cmd, X.log); if (X.log.length > 64) X.log.splice(0, X.log.length - 64); if (!r.ok) X.failed++; return r.ok; };
  return {
    X,
    onTick(s) {
      if (s.tick % TICKS_PER_HOUR !== 0) return;
      if (!CI.polityRec(s)) { if (!ensure) return; CI.ensurePolity(s); }
      for (const l of (s.st.letters || []).slice()) {
        if (!l.choices || !l.data || l.data.k !== 'plea' || l.data.pid === undefined) continue;
        const p = PT.petitionById(s, l.data.pid);
        const choice = p && !PT.breaksLaw(s, p) && PT.cheap(s, p) ? 0 : 2;
        if (run(s, { t: 'letter', id: l.id, choice })) X[choice === 0 ? 'granted' : 'refused']++;
      }
      if (UR.holdUnrest(s) >= POL_BOT.speechAt && !UR.canSpeak(s) && run(s, { t: 'speech' })) X.speeches++;
    },
  };
}

// ---- C4.7: the Crown research policy (EMBERCROWN-CITY.md 8.2, 12.5) ------------------------------------------------------
// Once the Crown era opens (the Hold tier, research.js eraOpen), the next unknown Crown tech in CROWN_ORDER (cheap and civic
// first) takes the bench's study, hourly; switching keeps what was put in (startResearch). Not played by the legacy seeds
// (C4.7 is no re-baseline); the c4 gate's Crown research row plays it (tools/gate.mjs --c4-crown).
export const CROWN_ORDER = Object.freeze(['lime', 'irrigation', 'guildcharters', 'lawcodes', 'sanitation', 'coinage', 'aqueducts', 'crucible']);
export async function makeCrownBot({ order = CROWN_ORDER } = {}) {
  const [{ applyCommand }, RS, { TICKS_PER_HOUR }] = await Promise.all([import('../js/game/core/commands.js'), import('../js/game/colony/research.js'), import('../js/game/core/time.js')]);
  const X = { openTick: null, started: 0, failed: 0, learned: {}, log: [] };
  return {
    X,
    known: (s) => order.filter((id) => RS.hasTech(s, id)),
    onTick(s) {
      if (s.tick % TICKS_PER_HOUR !== 0 || !RS.eraOpen(s, 'crown')) return;
      if (X.openTick === null) X.openTick = s.tick;
      for (const id of order) if (X.learned[id] === undefined && RS.hasTech(s, id)) X.learned[id] = s.tick;
      const r = s.colony.research;
      if (r.cur && order.includes(r.cur)) return;
      const next = order.find((id) => !RS.hasTech(s, id));
      if (!next) return;
      const res = applyCommand(s, { t: 'research', tech: next }, X.log);
      if (X.log.length > 64) X.log.splice(0, X.log.length - 64);
      if (res.ok) X.started++; else X.failed++;
    },
  };
}

// ---- C8.8: the power policy (EMBERCROWN-CITY.md 8.2, 8.4, 12.9) -------------------------------------------------------------
// A player who wants a powered forge, layered on any bot run through its onTick (commands through applyCommand). Once the Works
// era opens (research.js eraOpen: the Crownhold tier or the Town scale) it studies POWER_BOT.techs in order (Milling for the
// windmill, Axles and gears, Trip hammers), hourly, switching the bench's study as the Crown policy does. Once a game day
// (POWER_BOT.hour), with the techs known, it lays out a works yard in a row: forge (2 x 2), a trip hammer beside it (wood and
// iron only: the powered bellows also wants leather, which a young hold often lacks), a gearbox,
// a windmill (2 x 2) under the open sky. It tries each finished forge first (the row to its east, then to its west), then a
// new forge on a ring around the first campfire; every part is checked with apply.js checkPlace before any is placed, so a
// yard is placed whole or not at all. The windmill's millstone: a 'make_millstone' bill on the first mason's bench while none
// is in store. A forge is powered when world/power.js benchPower says it is in a network with a bonus > 0 (hourly check).
// Not played by the legacy seeds (they never open the Works era in 120 days); the c8 gate's power rows play it. Deterministic.
export const POWER_BOT = Object.freeze({ hour: 9, ring: 30, tries: 120, techs: Object.freeze(['milling', 'axles', 'triphammer']),
  yard: Object.freeze([['forge', 0, 0], ['triphammer', 2, 0], ['gearbox', 3, 0], ['windmill', 4, 0]]) });
export async function makePowerBot({ force = false } = {}) {   // force: the yard scene (gate --c8-yard) opens the era by granting the techs
  const [{ applyCommand }, RS, { TICKS_PER_HOUR, TICKS_PER_DAY }, { checkPlace }, PW, { structDef, sizeOf }] = await Promise.all([import('../js/game/core/commands.js'),
    import('../js/game/colony/research.js'), import('../js/game/core/time.js'), import('../js/game/core/apply.js'), import('../js/game/world/power.js'), import('../js/game/world/defs.js')]);
  const X = { openDay: null, techDay: null, yards: 0, yardDay: null, poweredDay: null, poweredTick: null, started: 0, refused: 0, bills: 0, ids: [], log: [], why: null };
  const run = (s, cmd) => { const r = applyCommand(s, cmd, X.log); if (X.log.length > 64) X.log.splice(0, X.log.length - 64); if (!r.ok) X.refused++; return r; };
  const day = (s) => Math.floor(s.tick / TICKS_PER_DAY);
  const width = (id) => sizeOf(structDef(id), 0)[0];
  // a yard's parts at origin (ox, oy) facing east (dir 1) or west (dir -1, mirrored: the forge stays at the origin)
  const partsAt = (ox, oy, dir, skipForge) => POWER_BOT.yard.filter(([id]) => !(skipForge && id === 'forge')).map(([id, dx, dy]) =>
    [id, dir > 0 ? ox + dx : ox + 2 - dx - width(id), oy + dy]);
  const fits = (s, parts, z) => parts.every(([id, x, y]) => checkPlace(s, id, x, y, 0, z) === null);
  function placeAll(s, parts, z) {
    const n0 = s.bld.length, ids = [];
    for (const [id, x, y] of parts) { const r = run(s, { t: 'place', def: id, x, y, z, rot: 0 }); if (!r.ok) { X.why = `${id}: ${r.reason}`; break; } }
    for (const b of s.bld.slice(n0)) if (b) ids.push(b.id);
    for (const [id, x, y] of parts) { const b = s.bld.find((q) => q && q.def === id && q.x === x && q.y === y && (q.z | 0) === z); if (b && !ids.includes(b.id)) ids.push(b.id); }
    X.ids = ids; X.yards++; X.yardDay = day(s);
  }
  function yard(s) {
    if (X.ids.length) {   // a yard is planned: wait while it stands; plan again if a part was cancelled or destroyed
      if (X.ids.every((id) => { const b = s.bld[id]; return b && POWER_BOT.yard.some(([d]) => d === b.def); })) return;
      X.ids = [];
    }
    for (const f of s.bld) {
      if (!f || f.def !== 'forge' || f.st !== 'done') continue;
      for (const dir of [1, -1]) { const p = partsAt(f.x, f.y, dir, true); if (fits(s, p, f.z | 0)) return placeAll(s, p, f.z | 0); }
    }
    const camp = s.bld.find((b) => b && b.st === 'done' && b.def === 'campfire') || s.bld.find((b) => b && b.st === 'done');
    if (!camp) return;
    const z = camp.z | 0;
    let n = 0;
    for (let r = 4; r <= POWER_BOT.ring; r += 2) for (let k = 0; k < 8 * r; k += 3) {
      const side = Math.floor(k / (2 * r)), o = (k % (2 * r)) - r;
      const x = camp.x + (side === 0 ? o : side === 1 ? r : side === 2 ? -o : -r), y = camp.y + (side === 0 ? -r : side === 1 ? o : side === 2 ? r : -o);
      if (x < 1 || y < 1 || x >= s.w - 8 || y >= s.h - 4) continue;
      if (++n > POWER_BOT.tries) { X.why = 'no room for a yard'; return; }
      const p = partsAt(x, y, 1, false);
      if (fits(s, p, z)) return placeAll(s, p, z);
    }
  }
  function millstone(s) {
    const wm = X.ids.map((id) => s.bld[id]).find((b) => b && b.def === 'windmill' && b.st !== 'done');
    if (!wm || (wm.got && wm.got.millstone)) return;
    if ((s.items || []).some((it) => it && it.k === 'millstone')) return;
    const mason = s.bld.find((b) => b && b.def === 'mason' && b.st === 'done');
    if (!mason || (mason.bills || []).some((b) => b && b.recipe === 'make_millstone')) return;
    if (run(s, { t: 'bill', op: 'add', bId: mason.id, bill: { recipe: 'make_millstone', mode: 'count', n: 1 } }).ok) X.bills++;
  }
  const powered = (s) => s.bld.some((b) => b && b.def === 'forge' && b.st === 'done' && (() => { const p = PW.benchPower(s, b); return p.net && p.pct > 0; })());
  return {
    X,
    known: (s) => POWER_BOT.techs.filter((id) => RS.hasTech(s, id)),
    onTick(s) {
      if (s.tick % TICKS_PER_HOUR !== 0 || (!force && !RS.eraOpen(s, 'works'))) return;
      if (X.openDay === null) X.openDay = day(s);
      if (X.poweredTick === null && X.ids.length && powered(s)) { X.poweredTick = s.tick; X.poweredDay = day(s); }
      const next = POWER_BOT.techs.find((id) => !RS.hasTech(s, id));
      if (next) {
        const r = s.colony.research;
        if (!(r.cur && POWER_BOT.techs.includes(r.cur)) && run(s, { t: 'research', tech: next }).ok) X.started++;
        return;
      }
      if (X.techDay === null) X.techDay = day(s);
      if (s.tick % TICKS_PER_DAY !== (POWER_BOT.hour * TICKS_PER_HOUR) % TICKS_PER_DAY) return;
      yard(s); millstone(s);
    },
  };
}

// ---- C5.6: the city building policy (EMBERCROWN-CITY.md 6.1, 6.2, 12.6) ---------------------------------------------------
// A player who wants the hold to become one type: a type is never chosen (H20), so the bot does what such a player does.
// Once a game day (CITY_BOT.hour) it: keeps a city record (`ensure`: what the CITYTYPE switch gives a new or loaded hold);
// proposes the type's laws (city type rows' `laws`, the best positive option of each law, one law a day; the Moot or the
// head decides as for any proposal; a change of government only while a Moot sits); from day CITY_BOT.studyDay studies
// the type's signature techs (one at a time, switching the bench's study as a player would); and places the type's tagged structures from CITY_BUILD (one blueprint at a time, the
// next once the last is built or gone; a row whose tech is unknown waits) on a free spot found by a ring search around the
// hold's first campfire on its level. `target` null: only the record (the hold becomes what it becomes). Deterministic.
export const CITY_BOT = Object.freeze({ hour: 8, ring: 26, tries: 60, studyDay: 60 });
/** Per type: [structure id, how many] in build order (signature rows last: they wait on their tech). */
export const CITY_BUILD = Object.freeze({
  bulwark: [['tower', 6], ['arena', 1], ['platform', 4], ['tower', 12], ['wardkeep', 1]],
  shrinehold: [['standingstone', 4], ['shrine', 4], ['altar_hearth', 1], ['totem', 4], ['temple', 2], ['pilgrimsrest', 1], ['hightemple', 1], ['standingstone', 10]],
  chartertown: [['stage', 2], ['memorial', 4], ['charterstone', 1], ['courtbench', 1], ['moothall', 1], ['memorial', 8]],
  fairstead: [['tradepost', 2], ['cartstop', 6], ['strongbox', 4], ['treasury', 2], ['countinghouse', 1], ['markethall', 1], ['tradepost', 4]],
  breadhold: [['beehive', 6], ['planter', 8], ['coop', 2], ['barn', 1], ['granaryvault', 1]],
  lanternhold: [['study', 8], ['scriptorium', 2], ['surveytable', 2], ['apothecary', 1], ['papermill', 1], ['observatory', 1], ['greatscriptorium', 1], ['study', 16]],
  havenhold: [['stage', 1], ['memorial', 4], ['shrine', 2], ['hospice', 1], ['refugegate', 1], ['memorial', 10]],
});
/** The bot's type per seed in the c5 gate's types row and the legacy seeds (seed 4: none; the hold becomes what it becomes). */
export const CITY_PLAN = Object.freeze({ 1: 'bulwark', 2: 'lanternhold', 3: 'bulwark', 4: null, 5: 'havenhold' });
export async function makeCityBot({ target = null, ensure = true } = {}) {
  const [{ applyCommand }, CT, LW, RS, { TICKS_PER_HOUR, TICKS_PER_DAY }, { def }, MT] = await Promise.all([import('../js/game/core/commands.js'), import('../js/game/city/citytype.js'),
    import('../js/game/city/laws.js'), import('../js/game/colony/research.js'), import('../js/game/core/time.js'), import('../js/game/core/content.js'), import('../js/game/city/moot.js')]);
  const X = { target, placed: 0, built: {}, laws: [], refused: 0, log: [], cur: null, k: 0, n: 0 };
  const run = (s, cmd) => { const r = applyCommand(s, cmd, X.log); if (X.log.length > 64) X.log.splice(0, X.log.length - 64); if (!r.ok) X.refused++; return r; };
  const row = target ? CT.typeRow(target) : null;
  // the type's laws: per law id its best positive option, by weight (then data order)
  const want = [];
  if (row) {
    const best = {};
    for (const [k, w] of Object.entries(row.laws || {})) { const [l, o] = k.split(':'); if ((w | 0) > 0 && (!best[l] || w > best[l][1])) best[l] = [o, w | 0]; }
    for (const l of Object.keys(best)) want.push([l, best[l][0], best[l][1]]);
    want.sort((a, b) => b[2] - a[2]);
  }
  const plan = row ? (CITY_BUILD[target] || []).map(([id, n]) => [id, n]) : [];
  const techOk = (s, id) => { const d = def('structure', id); return !!d && (!d.tech || RS.hasTech(s, d.tech)); };
  function laws(s) {
    for (const [l, o] of want) {
      if (LW.lawOf(s, l) === o || LW.pendingOf(s, l) || LW.cooldownLeft(s, l) > 0 || LW.lawLocked(s, l)) continue;
      if (LW.voteNeed(s, l) === 'twothirds' && !MT.mootSpeaks(s)) continue;   // a change of government waits for a sitting Moot
      const r = run(s, { t: 'law', law: l, opt: o });
      X.laws.push([Math.floor(s.tick / TICKS_PER_DAY), l, o, r.ok ? 1 : 0]);
      if (X.laws.length > 40) X.laws.shift();
      if (r.ok) return;   // one change a day; a refused one (no Moot, voted down) lets the next law try
    }
  }
  // the type's signature techs (Hold era and Crown era rows this hold can see), studied once the bot's day CITY_BOT.studyDay passes
  const sigTechs = row ? (row.signature || []).map((id) => def('structure', id)).filter((d) => d && d.tech).map((d) => d.tech) : [];
  function study(s) {
    if (Math.floor(s.tick / TICKS_PER_DAY) < CITY_BOT.studyDay) return;
    const r = s.colony.research;
    if (!r || (r.cur && sigTechs.includes(r.cur))) return;
    for (const t of sigTechs) {
      if (RS.hasTech(s, t)) continue;
      const res = run(s, { t: 'research', tech: t });
      if (res.ok) { X.study = (X.study | 0) + 1; return; }
    }
  }
  function spot(s, id, z) {
    const camp = s.bld.find((b) => b && b.st === 'done' && b.def === 'campfire') || s.bld.find((b) => b && b.st === 'done');
    if (!camp) return null;
    const cz = Number.isInteger(camp.z) ? camp.z : z;
    let t = 0;
    for (let r = 4; r <= CITY_BOT.ring; r += 2) {
      for (let k = 0; k < 8 * r; k += 3) {
        const side = Math.floor(k / (2 * r)), o = (k % (2 * r)) - r;
        const x = camp.x + (side === 0 ? o : side === 1 ? r : side === 2 ? -o : -r), y = camp.y + (side === 0 ? -r : side === 1 ? o : side === 2 ? r : -o);
        if (x < 1 || y < 1 || x >= s.w - 6 || y >= s.h - 6) continue;
        if (++t > CITY_BOT.tries) return null;
        const res = run(s, { t: 'place', def: id, x, y, z: cz, rot: 0 });
        if (res.ok) return true;
      }
    }
    return null;
  }
  function build(s) {
    if (X.cur !== null) {
      const b = s.bld.find((q) => q && q.id === X.cur);
      if (b && b.st !== 'done') return;
      X.cur = null;
    }
    while (X.k < plan.length) {
      const [id, n] = plan[X.k];
      const have = s.bld.filter((b) => b && b.def === id && b.st === 'done').length;
      if (have >= n) { X.k++; continue; }
      if (!techOk(s, id)) {   // waits on its tech: try the next row, come back tomorrow
        const nx = plan.slice(X.k + 1).find(([j, m]) => techOk(s, j) && s.bld.filter((b) => b && b.def === j && b.st === 'done').length < m);
        if (!nx) return;
        return place(s, nx[0]);
      }
      return place(s, id);
    }
  }
  function place(s, id) {
    const n0 = s.bld.length;
    if (!spot(s, id, 0)) return;
    const b = s.bld.slice(n0).find((q) => q && q.def === id) || s.bld.filter((q) => q && q.def === id && q.st !== 'done').pop();
    X.cur = b ? b.id : null;
    X.placed++; X.built[id] = (X.built[id] | 0) + 1;
  }
  return {
    X,
    onTick(s) {
      if (s.tick % TICKS_PER_DAY !== (CITY_BOT.hour * TICKS_PER_HOUR) % TICKS_PER_DAY) return;
      if (!CT.cityRec(s)) { if (!ensure) return; CT.ensureCity(s); }
      if (!row) return;
      laws(s); study(s); build(s);
    },
  };
}

// ---- C6.8: the diplomacy policy (EMBERCROWN-CITY.md 7, 12.7) ------------------------------------------------------------
// A careful envoy, layered on any bot run through its onTick (commands through applyCommand, once a game hour, after the
// tick): answer each war-terms letter (an offer: accept peace; an ask: accept their terms once the score is at or under
// PACT_BOT.yieldAt, else fight on), take a civ as a vassal when the needs allow it (vassalOffers, the takeVassal command),
// and, once a season and only where the 'pact' command exists, propose the next rung (peace -> trade -> defence ->
// alliance) to the first civ by id whose needs are met. A no-op in a hold where pacts are not live (realm-less holds, the
// legacy seeds). Deterministic (state only). The c6 gate's pacts soak plays it (tools/gate.mjs --c6-pacts).
export const PACT_BOT = Object.freeze({ yieldAt: -60, rungs: Object.freeze(['peace', 'trade', 'defence', 'alliance']) });
export async function makePactsBot() {
  const [{ applyCommand, COMMAND_NAMES }, P, V, { TICKS_PER_HOUR, DAYS_PER_SEASON, dayOf }] = await Promise.all([import('../js/game/core/commands.js'),
    import('../js/game/colony/pacts.js'), import('../js/game/colony/vassals.js'), import('../js/game/core/time.js')]);
  const X = { peace: 0, yielded: 0, fought: 0, vassals: 0, proposed: 0, failed: 0, season: -1, log: [] };
  const run = (s, cmd) => { const r = applyCommand(s, cmd, X.log); if (X.log.length > 64) X.log.splice(0, X.log.length - 64); if (!r.ok) X.failed++; return r.ok; };
  const propose = COMMAND_NAMES.includes('pact');
  return {
    X,
    onTick(s) {
      if (s.tick % TICKS_PER_HOUR !== 0 || !P.pactsOn(s)) return;
      for (const l of (s.st.letters || []).slice()) {
        if (!l.choices || !l.data || l.data.k !== 'warTerms') continue;
        const row = P.pactRow(s, l.data.civ), score = row && row[3] ? row[3].score | 0 : 0;
        const choice = l.data.side === 'offer' ? 0 : score <= PACT_BOT.yieldAt ? 0 : 2;
        if (run(s, { t: 'letter', id: l.id, choice })) X[l.data.side === 'offer' ? 'peace' : choice === 0 ? 'yielded' : 'fought']++;
      }
      const season = Math.floor(dayOf(s.tick) / DAYS_PER_SEASON);
      if (season === X.season) return;
      X.season = season;
      for (const civ of V.vassalOffers(s)) if (run(s, { t: 'takeVassal', civ })) X.vassals++;
      if (!propose) return;
      const R = s.rt && s.rt.realm;
      for (const c of (R && R.tables.civs) || []) {
        if (!c || c.fell !== null) continue;
        const k = PACT_BOT.rungs.indexOf(P.pactOf(s, c.id));
        if (k < 0 || k === PACT_BOT.rungs.length - 1) continue;
        const nx = PACT_BOT.rungs[k + 1];
        if (P.canPact(s, c.id, nx).ok && run(s, { t: 'pact', civ: c.id, act: 'propose', pact: nx })) { X.proposed++; break; }
      }
    },
  };
}
/** The pact counts of a hold (the c6 pacts soak reads them). */
export function pactCounts(s, P) {
  const rows = P.pactRows(s) || [], by = {};
  for (const r of rows) { const id = P.pactOf(s, r[0]); by[id] = (by[id] || 0) + 1; }
  return { rows: rows.length, by, npcVassals: s.realm && Array.isArray(s.realm.vas) ? s.realm.vas.length : null };
}

/** The tavern counts of a hold (the T soak and the gate rows read them). */
export function tavernCounts(s) {
  const t = (s.colony && s.colony.tav) || null;
  if (!t) return { locs: 0, works: 0, named: 0, tier: -1, renown: 0, brawls: 0, served: 0, dry: 0, guests: 0 };
  return { locs: t.locs.length, works: t.works.length, named: t.works.filter((w) => w && w.name).length, tier: Math.max(-1, ...t.locs.map((l) => l.tier | 0)),
    renown: Math.max(0, ...t.locs.map((l) => l.renown | 0)), brawls: t.stat[1] | 0, served: t.stat[0] | 0, dry: t.stat[2] | 0,
    guests: (s.colony.visitors || []).filter((v) => v.loc !== undefined).length };
}

/** One W2 run in this process: a realm hold (spec { wseed, rx, ry, biome }) or the W0 reference (spec { legacy: seed }). */
async function w2Run(spec, days) {
  const [{ stateHash }] = await Promise.all([import('../js/game/core/state.js')]);
  const marks = new Set(W2_CHECK_DAYS.filter((d) => d <= days).concat([days]));
  const hashes = {};
  let onDay = (s, d) => { if (marks.has(d)) hashes[d] = stateHash(s); };
  let r;
  // W3.3a (spec.record): the realm caravans seen, by visit id: [tick, site, fac, barge]
  const arrivals = [], seenV = new Set();
  const caravans = spec.record ? (s) => { const t = s.colony.trade; if (t && t.visits.length) for (const v of t.visits) if (!seenV.has(v.id)) { seenV.add(v.id); arrivals.push([s.tick, Number.isInteger(v.site) ? v.site : null, v.fac || null, v.barge === true]); } } : null;
  // W3.10 (spec.soak): the season tick's own cost (its registered system timed in place; the sim is unchanged)
  const season = spec.soak ? await seasonTimer() : null;
  // W4.8 (spec.start): the clashes of custom and the colonist-days (w4Meter)
  const W4 = spec.start ? w4Meter() : null;
  if (W4) { const od = onDay; onDay = (s, d) => { od(s, d); W4.onDay(s, d); }; }
  const onTick = caravans || season || W4 ? (s) => { if (season) season.arm(); if (caravans) caravans(s); if (W4) W4.onTick(s); } : null;
  if (spec.legacy !== undefined) { const { runBot4 } = await import('./lib/bot4.mjs'); r = await runBot4({ seed: spec.legacy, days, onDay }); }
  else r = await runBot4Realm({ ...spec, days, onDay, onTick });
  const m = r.metrics;
  const errors = m.checks.filter((c) => !c.ok && !c.info && !c.na && /exception|state valid/.test(c.name)).map((c) => `${c.name}: ${c.detail}`);
  const s = r.s;
  return {
    ...spec, days, hash: r.hash, hashes, ms: r.ms, errors, holdSeed: s.seed >>> 0, realm: s.realm ? { wid: s.realm.wid, rx: s.realm.rx, ry: s.realm.ry, biome: s.realm.embark && s.realm.embark.biome } : null,
    alive: m.colonists.alive, total: m.colonists.total, peak: m.colonists.peak, fallen: s.colony.fallen === true, deathCauses: m.deathCauses,
    hamletDay: m.hamletDay ?? null, tickP95: Math.max(0, ...(m.series || []).map((x) => x.tickP95 || 0)), commands: r.log.length, refused: r.refused.length,
    ...(spec.record ? { w3: await w3Caravans(s, arrivals, spec.wseed) } : {}),
    ...(spec.soak ? { soak: await w3SoakExtras(r, season, spec) } : {}),
    ...(W4 ? { w4: W4.result(s) } : {}),
  };
}
/**
 * W3.3a: a realm hold's caravans against travel days. Every arrival must come from a town in reach (a row of
 * trade.sites); for each site, the gap between two arrivals must be its cadence (caravans.js cadenceDays of its travel
 * days) +-1 day, unless the site stopped being a source in between (a gap longer by more than a day while the site was
 * out: counted as `paused`, never early). The first arrival of a site that was a source from the start: max(4, days) +-1.
 */
async function w3Caravans(s, arrivals, wseed) {
  const [{ travelField, cadenceDays, REALM_CARAVAN }, { TICKS_PER_DAY: D, START_TICK }] = await Promise.all([import('../js/game/colony/caravans.js'), import('../js/game/core/time.js')]);
  const R = await realmOf(wseed, true), tf = travelField(R, s.realm.rx, s.realm.ry, REALM_CARAVAN.reach);
  const bySite = new Map(), bad = [];
  let legacy = 0, ok = 0, early = 0, late = 0, firstOk = 0, firsts = 0;
  for (const [tick, site] of arrivals) { if (site === null) { legacy++; continue; } (bySite.get(site) || bySite.set(site, []).get(site)).push(tick); }
  for (const [site, ticks] of bySite) {
    const x = R.tables.sites[site], days = tf[x.y * R.n + x.x], cad = cadenceDays(days);
    if (!(days <= REALM_CARAVAN.reach)) { bad.push(`site ${site} at ${days} days`); continue; }
    firsts++;
    const f0 = (ticks[0] - START_TICK) / D, want = Math.max(REALM_CARAVAN.first, Math.ceil(days));
    if (Math.abs(f0 - want) <= 1) firstOk++;
    for (let k = 1; k < ticks.length; k++) {
      const g = (ticks[k] - ticks[k - 1]) / D;
      if (g < cad - 1) { early++; bad.push(`site ${site} gap ${g.toFixed(2)} < cadence ${cad}`); } else if (g <= cad + 1) ok++; else late++;
    }
  }
  const b = s.realm.bind || {};
  return { arrivals: arrivals.length - legacy, legacy, sites: bySite.size, gapsOk: ok, early, paused: late, firstOk, firsts, bound: ['hearthwatch', 'league', 'gutterkin', 'ashfang', 'pilgrims'].filter((k) => Number.isInteger(b[k])).length, bind: b, stand: (s.realm.stand || []).length, bad: bad.slice(0, 4) };
}
/** The 5 holds of each biome (see the header). */
async function w2Picks(biomes, per) {
  const [{ idx, isEmbarkable }, { regionOpts }, { hash32 }] = await Promise.all([import('../js/game/realm/query.js'), import('../js/game/realm/region.js'), import('../js/game/core/rand.js')]);
  const want = new Map(biomes.map((b) => [b, []]));
  for (let wseed = 1; wseed <= 60 && [...want.values()].some((a) => a.length < per); wseed++) {
    const realm = await realmOf(wseed), best = new Map();
    for (let ry = 0; ry < realm.n; ry++) for (let rx = 0; rx < realm.n; rx++) {
      if (!isEmbarkable(realm, idx(realm, rx, ry))) continue;
      const b = regionOpts(realm, rx, ry).biome;
      if (!want.has(b) || want.get(b).length >= per) continue;
      const k = hash32(wseed, rx, ry, 'w2bot') >>> 0, o = best.get(b);
      if (!o || k < o.k) best.set(b, { k, rx, ry });
    }
    for (const [b, o] of best) want.get(b).push({ biome: b, wseed, rx: o.rx, ry: o.ry });
  }
  return want;
}
/** Run specs in `jobs` child processes (each spec is its own deterministic run); results in spec order. */
async function w2Pool(specs, days, jobs) {
  const results = new Array(specs.length);
  mkdirSync(OUT_DIR, { recursive: true });
  let next = 0;
  const one = (k) => new Promise((resolve) => {
    const file = join(OUT_DIR, `.w2-${process.pid}-${k}.json`);
    const p = spawn(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), '--w2-one', `--spec=${JSON.stringify(specs[k])}`, `--days=${days}`, `--out=${file}`], { stdio: ['ignore', 'ignore', 'inherit'] });
    p.on('exit', (code) => { try { results[k] = JSON.parse(readFileSync(file, 'utf8')); unlinkSync(file); } catch (e) { results[k] = { ...specs[k], days, failed: `child exit ${code}: ${e.message}` }; } resolve(); });
  });
  const worker = async () => { while (next < specs.length) { const k = next++; await one(k); if (has('--progress')) process.stderr.write(`  [w2] ${k + 1}/${specs.length} ${JSON.stringify(specs[k])}\n`); } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs, specs.length)) }, worker));
  return results;
}
const meanOf = (v) => (v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : null);
/** --biomes: the W2 gate rows (12 biomes x 5 holds x 60 days against the W0 reference). */
async function w2Biomes() {
  const { REALM_BIOMES } = await import('../js/data/realm/biomes.js');
  const all12 = REALM_BIOMES.filter((b) => b.embark).map((b) => b.id);
  const a = arg('biomes', 'all'), biomes = a === 'all' ? all12 : a.split(',').filter(Boolean);
  for (const b of biomes) if (!all12.includes(b)) { console.error(`colonybot: unknown biome ${b} (${all12.join(', ')})`); process.exit(2); }
  const per = +arg('seeds', W2_ROWS.seeds), days = +arg('days', W2_ROWS.days), jobs = +arg('jobs', 3), t0 = Date.now();
  const picks = await w2Picks(biomes, per);
  const specs = [];
  for (let k = 1; k <= 5; k++) specs.push({ legacy: k });
  for (const b of biomes) specs.push(...picks.get(b));
  const res = await w2Pool(specs, days, jobs);
  const ref = res.filter((r) => r.legacy !== undefined), holds = res.filter((r) => r.legacy === undefined);
  // the reference is W0 itself: its checkpoint hashes equal baseline-w0.json (12.1)
  const base = legacyBaseline();
  const refBad = [];
  for (const r of ref) {
    if (r.failed) { refBad.push(`seed ${r.legacy}: ${r.failed}`); continue; }
    for (const [d, h] of Object.entries(r.hashes)) { const want = base && base.bot && base.bot[r.legacy] && base.bot[r.legacy][d]; if (want !== undefined && want !== h) refBad.push(`seed ${r.legacy} day ${d}: ${h} (baseline-w0 ${want})`); }
  }
  const w0Alive = meanOf(ref.filter((r) => !r.failed).map((r) => r.alive));
  const rows = [];
  for (const b of biomes) {
    const R = holds.filter((r) => r.biome === b), ok = R.filter((r) => !r.failed);
    const alive = meanOf(ok.map((r) => r.alive)), ratio = w0Alive ? +(alive / w0Alive).toFixed(3) : null;
    const harsh = !W2_MILD.includes(b), need = harsh ? W2_ROWS.harsh : W2_ROWS.mild;
    const clean = R.length === per && ok.length === per && ok.every((r) => !r.errors.length && r.realm && r.realm.biome === b);
    rows.push({ biome: b, kind: harsh ? 'harsh' : 'mild', need, holds: R.map((r) => `${r.wseed}:${r.rx},${r.ry}`), alive, ratio, standing: ok.filter((r) => r.alive > 0 && !r.fallen).length, of: R.length, clean, ok: clean && ratio !== null && ratio >= need, deaths: ok.reduce((m, r) => { for (const [c, n] of Object.entries(r.deathCauses || {})) m[c] = (m[c] || 0) + n; return m; }, {}), tickP95: Math.max(0, ...ok.map((r) => r.tickP95 || 0)), problems: R.flatMap((r) => (r.failed ? [r.failed] : r.errors)).slice(0, 4) });
  }
  const pass = !refBad.length && ref.length === 5 && rows.every((x) => x.ok);
  const json = { what: 'W2.9: bot v4 in world regions against the W0 reference (EMBERCROWN-WORLD.md 12.4)', days, per, rows: W2_ROWS, w0: { seeds: ref.map((r) => r.legacy), alive: ref.map((r) => r.alive), aliveMean: w0Alive, hashesMatchBaseline: !refBad.length, problems: refBad }, biomes: rows, pass, ms: Date.now() - t0, results: res };
  if (arg('out', null)) save(arg('out', null), json);
  console.log(`W0 reference (bot v4, realm-less seeds 1-5, ${days} days): alive ${ref.map((r) => r.alive).join(', ')} (mean ${w0Alive}); hashes ${refBad.length ? 'DIFFER from baseline-w0.json: ' + refBad.slice(0, 3).join('; ') : 'identical to baseline-w0.json'}`);
  for (const x of rows) console.log(`  ${x.ok ? 'ok  ' : 'FAIL'} ${x.biome.padEnd(9)} ${x.kind.padEnd(5)} alive ${String(x.alive).padStart(5)} = ${x.ratio === null ? '?' : (x.ratio * 100).toFixed(0) + ' %'} of W0 (needs >= ${x.need * 100} %), ${x.standing}/${x.of} standing, tick p95 ${x.tickP95} ms, holds ${x.holds.join(' ')}${x.noCiv ? ` (${x.noCiv} in worlds with no civ of its people: founded past the band sheet's check)` : ''}${Object.keys(x.deaths).length ? ', deaths ' + JSON.stringify(x.deaths) : ''}${x.problems.length ? ', ' + x.problems.join('; ') : ''}${!x.clean ? ' (not clean)' : ''}`);
  const low = rows.filter((x) => x.clean && !x.ok);
  if (low.length) console.log(`  balance request to G (12.4 W2.9): ${low.map((x) => `${x.biome} at ${(x.ratio * 100).toFixed(0)} %`).join(', ')}`);
  console.log(`colonybot w2 [${biomes.length} biomes x ${per} holds x ${days} days, ${((Date.now() - t0) / 60000).toFixed(1)} min]: ${rows.filter((x) => x.ok).length}/${rows.length} biome rows hold${pass ? ' - PASS' : ' - FAIL'}`);
  process.exit(pass ? 0 : 1);
}
/**
 * --realm=<worldSeed>:auto [--seeds=1-5] [--days=120] [--jobs=3] [--out=FILE] (W3.3a, EMBERCROWN-WORLD.md 12.5): bot v4
 * on hold k of each --seeds k in that world, built with history and its record loaded: the embarkable regions with a
 * caravan source in hash32(seed, rx, ry, 'w3bot') order, the k-th. Beside them, the W0 reference (realm-less seeds,
 * the same days) whose checkpoint hashes must equal baseline-w0.json. Oracle: the reference hashes are identical; every
 * hold binds the 5 roles; every caravan comes from a town within 12 travel days, no gap is early and the gaps and first
 * arrivals match the travel days +-1 (a gap is allowed to run long only while its site stopped being a source).
 */
async function w3Auto(wseed) {
  const days = +arg('days', 120), jobs = +arg('jobs', 3), t0 = Date.now();
  const seeds = parseSeeds(arg('seeds', '1-5'));
  const picks = await w3Regions(wseed, Math.max(...seeds));
  const specs = seeds.map((k) => ({ legacy: k }));
  for (const k of seeds) if (picks[k - 1]) specs.push({ wseed, rx: picks[k - 1].rx, ry: picks[k - 1].ry, record: true, k });
  const res = await w2Pool(specs, days, jobs);
  const base = legacyBaseline();
  const refBad = [];
  let refChecked = 0;
  for (const r of res.filter((x) => x.legacy !== undefined)) {
    if (r.failed) { refBad.push(`seed ${r.legacy}: ${r.failed}`); continue; }
    for (const [d, h] of Object.entries(r.hashes)) { const want = base && base.bot && base.bot[r.legacy] && base.bot[r.legacy][d]; if (want === undefined) continue; refChecked++; if (want !== h) refBad.push(`seed ${r.legacy} day ${d}: ${h} (baseline-w0 ${want})`); }
  }
  const holds = res.filter((x) => x.legacy === undefined), rows = [];
  for (const r of holds) {
    const w = r.w3 || {};
    const okRow = !r.failed && !r.errors.length && w.bound === 5 && !w.early && !(w.bad || []).length && w.arrivals > 0 && w.firstOk === w.firsts;
    rows.push({ ok: okRow, r });
  }
  if (!refChecked) refBad.push('no baseline-w0.json checkpoint compared');
  const pass = !refBad.length && holds.length === seeds.length && rows.every((x) => x.ok);
  console.log(`W0 reference (bot v4, realm-less seeds ${seeds.join(',')}, ${days} days): alive ${res.filter((x) => x.legacy !== undefined).map((x) => x.alive).join(', ')}; hashes ${refBad.length ? 'DIFFER from baseline-w0.json: ' + refBad.slice(0, 3).join('; ') : 'identical to baseline-w0.json at ' + refChecked + ' seed-day checkpoints'}`);
  for (const { ok, r } of rows) {
    const w = r.w3 || {};
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} hold ${r.k} ${wseed}:${r.rx},${r.ry} (${r.realm && r.realm.biome}): ${r.alive}/${r.total} alive${r.fallen ? ', FALLEN' : ''}; roles bound ${w.bound}/5 ${JSON.stringify(w.bind)}, ${w.stand} c<n> rows; ${w.arrivals} caravans from ${w.sites} towns (${w.legacy} legacy), gaps on cadence +-1 ${w.gapsOk}, early ${w.early}, paused ${w.paused}, first arrivals on time ${w.firstOk}/${w.firsts}${r.failed ? ', ' + r.failed : ''}${(w.bad || []).length ? ', ' + w.bad.join('; ') : ''}${r.errors.length ? ', ' + r.errors.join('; ') : ''}`);
  }
  if (arg('out', null)) save(arg('out', null), { what: 'W3.3a: realm caravans and roles (EMBERCROWN-WORLD.md 12.5)', wseed, days, pass, refBad, results: res });
  console.log(`colonybot w3 realm ${wseed}:auto [${seeds.length} holds x ${days} days, ${((Date.now() - t0) / 60000).toFixed(1)} min]${pass ? ' - PASS' : ' - FAIL'}`);
  process.exit(pass ? 0 : 1);
}
/** The first `count` embarkable regions of world `wseed` (built with history) with a caravan source, in hash32(seed, rx, ry, 'w3bot') order. */
async function w3Regions(wseed, count) {
  const [{ idx, isEmbarkable }, { hash32 }, { realmField }, CV, { bindRoles }, { regionOpts }] = await Promise.all([import('../js/game/realm/query.js'), import('../js/game/core/rand.js'), import('../js/game/core/setup.js'), import('../js/game/colony/caravans.js'), import('../js/game/colony/factions.js'), import('../js/game/realm/region.js')]);
  const realm = await realmOf(wseed, true), regions = [];
  for (let ry = 0; ry < realm.n; ry++) for (let rx = 0; rx < realm.n; rx++) if (isEmbarkable(realm, idx(realm, rx, ry))) regions.push({ rx, ry, k: hash32(wseed, rx, ry, 'w3bot') >>> 0 });
  regions.sort((a, b) => a.k - b.k || a.rx - b.rx || a.ry - b.ry);
  const picks = [];
  for (const g of regions) {
    if (picks.length >= count) break;
    const probe = { realm: realmField(realm, g.rx, g.ry), rt: { realm }, colony: { factions: { league: 0, hearthwatch: 10, gutterkin: -20 } } };
    bindRoles(probe, realm);
    if (CV.caravanSources(probe, realm).length) picks.push({ rx: g.rx, ry: g.ry, biome: regionOpts(realm, g.rx, g.ry).biome });
  }
  return picks;
}

// ---- Stage W3 (EMBERCROWN-WORLD.md 12.5, step W3.10, the w3 gate) -------------------------------------------------
//   node tools/colonybot.mjs --w3-soak [--seeds=1-5] [--days=120] [--jobs=3] [--out=FILE]
//   node tools/colonybot.mjs --w3-fixtures
// --w3-soak, the realm soak: in each world seed k of --seeds (built with history, its record loaded as the loader
// loads it, 9.3 step 5), the first embarkable region with a caravan source in hash32(k, rx, ry, 'w3bot') order, played
// by bot v4 for --days with the season tick on (2.8); beside each, the W2 reference: the same region of the same world
// built without history (the W2 world, whatever HISTORY says), played the same days. Oracle (W3.10): survival (the
// mean of the colonists alive on the last day over the holds) no worse than the W2 reference's by more than 10 %;
// save size (the mean EC3 blob on the last day) no more than 10 % over the reference's; tick p95 (each hold's last day,
// holds run side by side) < 1.2 ms. Also enforced: every run clean, every save reloads to its hash, the season tick
// ran every season (one step per season start), realm deltas <= 16 KB (REALM_DELTA_CAP), the five roles bound and no
// caravan early (W3.3a). The season tick's own cost (W3.8: < 2 ms on a quiet desktop) and the worst day are info.
// --w3-fixtures, the migrated fixtures: the three v4 fixtures of W0 (tools/fixtures/v4-z3-*) migrated as an old hold
// is (9.4 part 2, migrate5.js migrateHold with HISTORY on): the local state is untouched (every layer, the pristine
// CRCs, every entity but s.realm and its Annals line), the five roles are bound, the record round-trips; then each
// continues through its next season start (at least 2 days) twice, once with a save and reload after 1 day (rt.realm
// from the round-tripped record), to the same hash, with the season tick run and the deltas under the cap.
export const W3_ROWS = Object.freeze({ days: 120, seeds: 5, survival: 0.10, saveKB: 0.10, tickP95: 1.2, seasonMs: 2 });
const W3_FIXTURES = ['v4-z3-day120', 'v4-z3-flood', 'v4-z3-beast'];
/** The season tick's registered system, timed in place (the same function runs; only a clock is read around it). */
async function seasonTimer() {
  const { tickSystems } = await import('../js/game/core/bus.js');
  const now = () => performance.now();
  const T = { ms: [], list: null, arm() {
    const l = tickSystems();
    if (l === T.list) return;
    T.list = l;
    const x = l.find((y) => y.slot === 'colony' && y.name === 'realmtick');
    if (!x || x.fn.w3timed) return;
    const f = x.fn, w = (st) => { const a = now(), o = f(st); if (o) T.ms.push(now() - a); return o; };
    w.w3timed = true; x.fn = w;
  } };
  return T;
}
const p95of = (v) => { if (!v.length) return null; const a = v.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.ceil(a.length * 0.95) - 1)]; };
/** The W3.10 extras of one soak run: save size and reload, tick p95, the season tick and the realm deltas. */
async function w3SoakExtras(r, season, spec) {
  const [{ saveBlob, loadBlob }, { stateHash }, { deltaBytes }] = await Promise.all([import('../js/game/save/colonysave.js'), import('../js/game/core/state.js'), import('../js/game/realm/tick.js')]);
  const s = r.s, ser = (r.metrics.series || []).filter((x) => typeof x.tickP95 === 'number');
  let blobKB = null, reload = null;
  try { const b = await saveBlob(s); blobKB = +(b.length / 1024).toFixed(1); const s2 = await loadBlob(b); reload = stateHash(s2) === stateHash(s) && !!s2.realm === !!s.realm ? true : 'hash differs'; } catch (e) { reload = `error ${e.message}`; }
  const sr = s.realm, ms = season ? season.ms : [];
  return {
    blobKB, reload, tickP95Last: ser.length ? ser[ser.length - 1].tickP95 : null, tickP95Worst: Math.max(0, ...ser.map((x) => x.tickP95)),
    season: { steps: ms.length, medMs: ms.length ? +ms.slice().sort((x, y) => x - y)[(ms.length - 1) >> 1].toFixed(3) : null, p95Ms: ms.length ? +p95of(ms).toFixed(3) : null, maxMs: ms.length ? +Math.max(...ms).toFixed(3) : null },
    realm: sr ? { year: sr.year, embarkYear: sr.embarkYear, deltaB: deltaBytes(sr), ev: (sr.ev || []).length, sites: (sr.sites || []).length, wars: (sr.wars || []).length, dead: (sr.dead || []).length } : null,
    ref: spec.nohist === true, tick: s.tick, fallenAt: s.colony.fallen === true && Number.isFinite(s.colony.fallenAt) ? s.colony.fallenAt : null,
  };
}
/** --w3-soak (see above). */
async function w3Soak() {
  const days = +arg('days', W3_ROWS.days), jobs = +arg('jobs', 3), t0 = Date.now();
  const seeds = parseSeeds(arg('seeds', `1-${W3_ROWS.seeds}`));
  const [{ SEASON_TICKS }, { TICKS_PER_DAY: D, START_TICK }, { REALM_DELTA_CAP }] = await Promise.all([import('../js/game/realm/tick.js'), import('../js/game/core/time.js'), import('../js/game/core/schema.js')]);
  const specs = [];
  for (const k of seeds) {
    const [p] = await w3Regions(k, 1);
    if (!p) { console.log(`  FAIL world ${k}: no embarkable region with a caravan source`); continue; }
    specs.push({ wseed: k, rx: p.rx, ry: p.ry, biome: p.biome, record: true, soak: true });
    specs.push({ wseed: k, rx: p.rx, ry: p.ry, biome: p.biome, nohist: true, soak: true });
  }
  const res = await w2Pool(specs, days, jobs);
  // season starts inside the run: ticks t in (START_TICK, START_TICK + days * D] with t % SEASON_TICKS === 0
  const seasons = Math.floor((START_TICK + days * D) / SEASON_TICKS) - Math.floor(START_TICK / SEASON_TICKS);
  const W3 = res.filter((x) => x.record), W2 = res.filter((x) => x.nohist), bad = [];
  for (const r of res) {
    const tag = `${r.record ? 'W3' : 'W2'} ${r.wseed}:${r.rx},${r.ry}`;
    if (r.failed) { bad.push(`${tag}: ${r.failed}`); continue; }
    if (r.errors.length) bad.push(`${tag}: ${r.errors.join('; ')}`);
    if (r.soak.reload !== true) bad.push(`${tag}: save and reload ${r.soak.reload}`);
    if (r.record) {
      const x = r.soak;
      // one step per season start the hold lived to (a fallen hold: up to its fall; the run may stop there)
      const starts = (T) => Math.floor(T / SEASON_TICKS) - Math.floor(START_TICK / SEASON_TICKS);
      const lo = starts(Math.min(x.tick, x.fallenAt === null ? Infinity : x.fallenAt)), hi = starts(x.tick);
      if (x.season.steps < lo || x.season.steps > hi) bad.push(`${tag}: ${x.season.steps} season steps (${lo === hi ? lo : lo + '-' + hi} season starts${x.fallenAt === null ? '' : ' before the fall'})`);
      if (!x.realm || x.realm.deltaB > REALM_DELTA_CAP) bad.push(`${tag}: realm deltas ${x.realm ? x.realm.deltaB + ' B' : 'missing'} (cap ${REALM_DELTA_CAP})`);
      const w = r.w3 || {};
      if (w.bound !== 5 || w.early || (w.bad || []).length) bad.push(`${tag}: roles bound ${w.bound}/5, ${w.early} caravans early${(w.bad || []).length ? ', ' + w.bad.join('; ') : ''}`);
    }
  }
  const ok = (v) => v.filter((r) => !r.failed);
  const alive3 = meanOf(ok(W3).map((r) => r.alive)), alive2 = meanOf(ok(W2).map((r) => r.alive));
  const kb3 = meanOf(ok(W3).map((r) => r.soak.blobKB || 0)), kb2 = meanOf(ok(W2).map((r) => r.soak.blobKB || 0));
  const dA = alive2 ? (alive3 - alive2) / alive2 : null, dK = kb2 ? (kb3 - kb2) / kb2 : null;
  const tick = Math.max(0, ...ok(W3).map((r) => r.soak.tickP95Last || 0)), tickWorst = Math.max(0, ...ok(W3).map((r) => r.soak.tickP95Worst || 0));
  const sms = ok(W3).flatMap((r) => (r.soak.season.maxMs === null ? [] : [r.soak.season.maxMs])), seasonMax = sms.length ? Math.max(...sms) : null;
  const pct = (d) => (d === null ? '?' : `${d >= 0 ? '+' : ''}${(d * 100).toFixed(1)} %`);
  const rows = [
    { name: `survival no worse than W2 by more than ${W3_ROWS.survival * 100} %`, ok: dA !== null && dA >= -W3_ROWS.survival, detail: `alive ${alive3} vs W2 ${alive2} (${pct(dA)})` },
    { name: `save size no more than ${W3_ROWS.saveKB * 100} % over W2`, ok: dK !== null && dK <= W3_ROWS.saveKB, detail: `${kb3} KB vs W2 ${kb2} KB (${pct(dK)}; largest ${Math.max(0, ...ok(W3).map((r) => r.soak.blobKB || 0))} KB)` },
    { name: `tick p95 < ${W3_ROWS.tickP95} ms (last day, holds side by side)`, ok: W3.length > 0 && tick < W3_ROWS.tickP95, detail: `${tick} ms (worst day ${tickWorst} ms)` },
    { name: `runs clean, reload, ${seasons} season steps, deltas <= ${REALM_DELTA_CAP} B, roles and caravans`, ok: !bad.length && W3.length === seeds.length && W2.length === seeds.length, detail: bad.length ? `${bad.length} problems` : `${res.length} runs` },
    { name: `season tick < ${W3_ROWS.seasonMs} ms (info: W3.8 benches it alone)`, ok: seasonMax !== null && seasonMax < W3_ROWS.seasonMs, info: true, detail: `max ${seasonMax} ms over ${sms.length} holds` },
  ];
  const pass = rows.every((x) => x.ok || x.info);
  console.log(`Stage W3 realm soak: bot v4, ${seeds.length} world seeds x ${days} days with history (W3) against the same regions without it (W2)`);
  for (const k of seeds) {
    const a = res.find((r) => r.record && r.wseed === k), b = res.find((r) => r.nohist && r.wseed === k);
    if (!a || !b) continue;
    const f = (r) => (r.failed ? r.failed : `${r.alive}/${r.total} alive${r.fallen ? ' FALLEN' : ''}, ${r.soak.blobKB} KB, tick p95 ${r.soak.tickP95Last} ms`);
    const x = a.soak || {}, w = a.w3 || {};
    console.log(`  world ${k} ${a.rx},${a.ry} (${a.biome}): W3 ${f(a)}${a.failed ? '' : `; season steps ${x.season.steps} (median ${x.season.medMs} ms, max ${x.season.maxMs} ms), year ${x.realm && x.realm.year}, deltas ${x.realm && x.realm.deltaB} B (${x.realm && x.realm.ev} ev, ${x.realm && x.realm.wars} wars, ${x.realm && x.realm.dead} dead); ${w.arrivals} caravans from ${w.sites} towns`} | W2 ${f(b)}${a.deathCauses && Object.keys(a.deathCauses).length ? `; W3 deaths ${JSON.stringify(a.deathCauses)}` : ''}`);
  }
  for (const x of rows) console.log(`  ${x.ok ? 'ok  ' : x.info ? 'info' : 'FAIL'} ${x.name}: ${x.detail}`);
  for (const l of bad.slice(0, 12)) console.log(`    FAIL ${l}`);
  save(arg('out', join(OUT_DIR, 'w3.json')), { what: 'W3.10: the realm soak (EMBERCROWN-WORLD.md 12.5)', days, seeds, rows: W3_ROWS, seasons, summary: { alive3, alive2, kb3, kb2, tick, tickWorst, seasonMax }, checks: rows, pass, problems: bad, ms: Date.now() - t0, results: res });
  console.log(`colonybot w3 soak [${seeds.length} holds x ${days} days and the W2 reference, ${((Date.now() - t0) / 60000).toFixed(1)} min]: ${rows.filter((x) => !x.info && x.ok).length}/${rows.filter((x) => !x.info).length} rows hold - ${pass ? 'PASS' : 'FAIL'}`);
  process.exit(pass ? 0 : 1);
}
/** --w3-fixtures (see above). */
async function w3Fixtures() {
  const t0 = Date.now(), bad = [], lines = [];
  const [{ loadBlob, saveBlob }, ST, { tick }, M5, { LAYERS }, { pristineOf }, { encodeRecord, decodeRecord }, { realmHash }, { deltaBytes, SEASON_TICKS }, { REALM_DELTA_CAP }, { installSim }, { ROLE_IDS }, { TICKS_PER_DAY: DAY, TICKS_PER_HOUR: HOUR }] = await Promise.all([
    import('../js/game/save/colonysave.js'), import('../js/game/core/state.js'), import('../js/game/core/sim.js'), import('../js/game/core/migrate5.js'), import('../js/game/core/grid.js'), import('../js/game/save/pristine.js'),
    import('../js/game/realm/record.js'), import('../js/game/realm/gen.js'), import('../js/game/realm/tick.js'), import('../js/game/core/schema.js'), import('../js/game/core/setup.js'), import('../js/game/colony/factions.js'), import('../js/game/core/time.js')]);
  installSim({ stage: '2' });
  const layers = (s) => LAYERS.map((l) => ST.valueHash(s.L[l.name])).join();
  const entNoRealm = (s) => { const o = JSON.parse(ST.entitiesJSON(s)); delete o.realm; o.chron = o.chron.filter((e) => e[2] !== M5.CHRON_WORLD); return JSON.stringify(o); };
  const season = await seasonTimer();
  const run = async (s, end) => { while (s.tick < end) { season.arm(); tick(s); } };
  for (const name of W3_FIXTURES) {
    const f = join(HERE, 'fixtures', `${name}.ecsave`);
    if (!existsSync(f)) { bad.push(`${name}: fixture missing`); continue; }
    const bytes = new Uint8Array(readFileSync(f)), tf = Date.now();
    const s = await loadBlob(bytes);
    if (!M5.needsWorld(s, { on: true })) { bad.push(`${name}: needsWorld is false for the v4 hold`); continue; }
    const before = { L: layers(s), ent: entNoRealm(s), pcrc: pristineOf(s).crc.join(), fac: JSON.stringify(s.colony.factions) };
    const { realm, field } = await M5.migrateHold(s);
    const fb = [];
    if (layers(s) !== before.L) fb.push('a layer changed');
    if (pristineOf(s).crc.join() !== before.pcrc) fb.push('the pristine CRCs changed');
    if (entNoRealm(s) !== before.ent) fb.push('an entity changed');
    if (JSON.stringify(s.colony.factions) !== before.fac) fb.push('goodwill changed');
    if (M5.needsWorld(s, { on: true })) fb.push('needsWorld still true');
    const bound = ROLE_IDS.filter((k) => Number.isInteger(field.bind[k])).length;
    if (bound !== ROLE_IDS.length) fb.push(`roles bound ${bound}/${ROLE_IDS.length}`);
    const errs = ST.checkState(s);
    if (errs.length) fb.push(`state: ${errs.slice(0, 2).join('; ')}`);
    const rec = await decodeRecord(await encodeRecord(realm));
    if (realmHash(rec) !== realmHash(realm)) fb.push('the record does not round-trip');
    // continue through the next season start (at least 2 days), twice: straight, and saved and reloaded after 1 day
    const t1 = s.tick, end = Math.max(t1 + 2 * DAY, (Math.floor(t1 / SEASON_TICKS) + 1) * SEASON_TICKS + HOUR);
    const n0 = season.ms.length;
    await run(s, end);
    const steps = season.ms.length - n0;
    const b = await loadBlob(bytes);
    await M5.migrateHold(b);
    await run(b, t1 + DAY);
    const blob = await saveBlob(b), c = await loadBlob(blob);
    c.rt.realm = rec;   // 9.3 step 5: the loader gives the stored record back
    if (!c.realm || ST.stateHash(c) !== ST.stateHash(b)) fb.push('the reload at +1 day changes the hash');
    await run(c, end);
    const hA = ST.stateHash(s), hB = ST.stateHash(c);
    if (hA !== hB) fb.push(`save and reload: ${hB} vs ${hA} at +${((end - t1) / DAY).toFixed(2)} days`);
    if (steps < 1) fb.push('no season step ran');
    if (deltaBytes(s.realm) > REALM_DELTA_CAP) fb.push(`deltas ${deltaBytes(s.realm)} B`);
    const errs2 = ST.checkState(s);
    if (errs2.length) fb.push(`state after: ${errs2.slice(0, 2).join('; ')}`);
    for (const x of fb) bad.push(`${name}: ${x}`);
    if (!fb.length) lines.push(`${name}: pinned ${realm.pin.rx},${realm.pin.ry} (${field.embark.biome}), year ${field.embarkYear} -> ${s.realm.year}, liege civ ${field.civ}, roles ${bound}/5; local state untouched; ${((end - t1) / DAY).toFixed(2)} days with ${steps} season step${steps === 1 ? '' : 's'} (${s.realm.ev.length} ev, deltas ${deltaBytes(s.realm)} B), identical across a save (${(blob.length / 1024).toFixed(1)} KB) and reload: ${hA} [${((Date.now() - tf) / 1000).toFixed(0)} s]`);
  }
  for (const l of lines) console.log('  ok   ' + l);
  for (const l of bad) console.log('  FAIL ' + l);
  console.log(`colonybot w3 migrated fixtures [${W3_FIXTURES.length} v4 holds, ${((Date.now() - t0) / 1000).toFixed(0)} s]: ${bad.length ? 'FAIL' : 'PASS'}`);
  process.exit(bad.length ? 1 : 0);
}
/** --realm=<seed>:<rx>,<ry>: one realm hold. */
async function w2One() {
  if (/^\d+:auto$/.test(String(arg('realm', '')))) await w3Auto(+String(arg('realm', '')).split(':')[0]);
  const m = String(arg('realm', '')).match(/^(\d+):(\d+),(\d+)$/);
  if (!m) { console.error('colonybot: --realm=<worldSeed>:<rx>,<ry>'); process.exit(2); }
  const spec = { wseed: +m[1], rx: +m[2], ry: +m[3] }, days = +arg('days', W2_ROWS.days);
  const realm = await realmOf(spec.wseed);
  const [{ checkRegion }, { regionOpts }] = await Promise.all([import('../js/game/core/setup.js'), import('../js/game/realm/region.js')]);
  try { checkRegion(realm, spec.rx, spec.ry); } catch (e) { console.error(`colonybot: ${e.message}`); process.exit(2); }
  spec.biome = regionOpts(realm, spec.rx, spec.ry).biome;
  const r = await w2Run(spec, days);
  let same = null;
  if (has('--twice')) { const r2 = await w2Run(spec, days); same = r2.hash === r.hash && JSON.stringify(r2.hashes) === JSON.stringify(r.hashes); }
  if (arg('out', null)) save(arg('out', null), { ...r, twice: same });
  if (has('--json')) console.log(JSON.stringify(r));
  const ok = !r.errors.length && same !== false;
  console.log(`${ok ? 'ok  ' : 'FAIL'} realm ${spec.wseed}:${spec.rx},${spec.ry} (${spec.biome}, hold seed ${r.holdSeed}): ${days} days in ${r.ms} ms, ${r.commands} commands (${r.refused} refused), ${r.alive}/${r.total} alive (peak ${r.peak})${r.fallen ? ', FALLEN' : ''}, hash ${r.hash}${same === null ? '' : same ? ', twice identical' : ', twice DIFFERENT'}${r.errors.length ? ', ' + r.errors.join('; ') : ''}`);
  process.exit(ok ? 0 : 1);
}
/**
 * --realm-det: the realm determinism scene. A hold in world 1 is founded twice (identical hashes); bot v4 plays it
 * --days days twice (identical hashes at every day); at the end its save (EC3 with s.realm) reloads to the same hash and
 * both copies continue one game day to the same hash; and a realm-less hold of seed 1 still hashes as baseline-w0 day 1.
 */
async function w2Det() {
  const days = +arg('days', 6), t0 = Date.now(), bad = [], lines = [];
  const [{ stateHash }, { tick }, { saveBlob, loadBlob }, { regionOpts }] = await Promise.all([import('../js/game/core/state.js'), import('../js/game/core/sim.js'), import('../js/game/save/colonysave.js'), import('../js/game/realm/region.js')]);
  const picks = await w2Picks(['moor'], 1), p = picks.get('moor')[0];
  const found = await realmFounder(p.wseed, p.rx, p.ry);
  const a = found(), b = found();
  if (stateHash(a) !== stateHash(b)) bad.push('two foundings of one region differ'); else lines.push(`founded ${p.wseed}:${p.rx},${p.ry} (${regionOpts(await realmOf(p.wseed), p.rx, p.ry).biome}) twice: ${stateHash(a)}`);
  const run = async () => { const hs = []; const r = await runBot4Realm({ ...p, days, onDay: (s) => hs.push(stateHash(s)) }); return { r, hs }; };
  const x = await run(), y = await run();
  const diff = x.hs.findIndex((h, k) => h !== y.hs[k]);
  if (diff >= 0 || x.hs.length !== y.hs.length) bad.push(`bot runs differ from day ${diff + 1}`); else lines.push(`bot v4 ${days} days twice: identical at ${x.hs.length} days (${x.r.hash})`);
  const blob = await saveBlob(x.r.s), s2 = await loadBlob(blob);
  if (!s2.realm || stateHash(s2) !== stateHash(x.r.s)) bad.push(`reload: ${s2.realm ? 'hash differs' : 's.realm lost'}`);
  else {
    const end = x.r.s.tick + 14400;
    while (x.r.s.tick < end) tick(x.r.s);
    while (s2.tick < end) tick(s2);
    if (stateHash(s2) !== stateHash(x.r.s)) bad.push('save and reload then 1 day: hashes differ'); else lines.push(`save (${(blob.length / 1024).toFixed(1)} KB) and reload, then 1 day: identical (${stateHash(s2)})`);
  }
  const base = legacyBaseline();
  if (base) { const r = await w2Run({ legacy: 1 }, 1); if (r.hashes[1] !== base.bot[1][1]) bad.push(`realm-less seed 1 day 1: ${r.hashes[1]} (baseline-w0 ${base.bot[1][1]})`); else lines.push(`realm-less seed 1 day 1 hashes as baseline-w0 (${r.hashes[1]})`); }
  for (const l of lines) console.log('  ok   ' + l);
  for (const l of bad) console.log('  FAIL ' + l);
  console.log(`colonybot realm determinism [${((Date.now() - t0) / 1000).toFixed(0)} s]: ${bad.length ? 'FAIL' : 'PASS'}`);
  process.exit(bad.length ? 1 : 0);
}

// ---- Stage W4 (EMBERCROWN-WORLD.md 12.6, step W4.8, the w4 gate) -------------------------------------------------
//   node tools/colonybot.mjs --w4 [--starts=all|<id,id>] [--seeds=5] [--days=60] [--jobs=3] [--out=FILE]
//   node tools/colonybot.mjs --w4-fixtures [--days=10]
// Both run with the PEOPLES2 gate open: js/game/core/flags.js once A flips it, and until then this process re-runs
// itself with the gate's debug URL (?peoples=1) set before any module loads (ensurePeoples), so every row reads the
// data, needs and senders of the ten peoples.
// --w4, the start rows: each of the 8 start presets (js/data/starts.js) in its best-fit biome (W4_STARTS: the region
// biome its people's homeBiomes weight highest, a mild one on ties; any-people bands in greenvale), 5 holds each: in
// the first worlds (seed 1 up, built with history) that have an embarkable region of that biome from which the preset
// can be founded (setup.js startPeopleBlock is null: a living civ of its people, or for Crown Charter a kingdom, in
// reach), the region first in hash32(seed, rx, ry, 'w4bot:<start>') order. Each is founded as "Ready the band" with
// the sheet's defaults (setup.js newPrep) and played 60 days by bot v4 plus the peoples policies (peoplesPolicy: coal
// for mineral eaters, damp for Tarnfolk, sky for the sky peoples, a lit fire for the dormant). Oracle (12.6 W4.8):
// each start survives 60 days (colonists alive, not fallen) in >= 4 of its 5 holds; mixed-band social fights (the
// clashes of custom, social.js) <= 1 per 10 colonist-days over the days a hold's living band held more than one
// people; every run clean. Also reported: breaks, and the breaks a new-people thought caused alone.
// --w4-fixtures, peoples on old holds (9.4): the three W0 fixtures, loaded and given their world as the game does on
// Continue (migrate5.js migrateHold), continued 10 game days under PEOPLES2 with no commands; no colonist may break
// from a new-people thought alone: at each break's first tick, the colonist's mood with the new-people thoughts
// (thoughts.js, the block from sky_longing to oath_broken) taken back out must still be at or under the minor
// threshold. Also: the extra needs start full (one game hour in, every Thornwake has Sky at 97 or more) and the run is clean.
export const W4_STARTS = Object.freeze({
  hearthwatch: 'greenvale', deepforge: 'highcrag', lone_ember: 'greenvale', murrow_warren: 'greenvale',
  tarn_shore: 'shore', wendrel_drovers: 'moor', refugees: 'greenvale', crown_charter: 'greenvale',
});
export const W4_ROWS = Object.freeze({ seeds: 5, days: 60, survive: 4, fightsPer10: 1, fixtureDays: 10, worlds: 40 });
const PEOPLES_IMPORT = 'data:text/javascript,globalThis.location={search:"?peoples=1"}';
/** Is the PEOPLES2 gate's debug URL set in this process? */
export function peoplesOpen() { return !!(globalThis.location && /[?&]peoples=1(&|$)/.test(String(globalThis.location.search || ''))); }
/** A js/game/core/flags.js module flag, read as text (this tool must not import the game before the gate is set). */
export function flagOn(name) {
  try { const m = readFileSync(join(HERE, '..', 'js/game/core/flags.js'), 'utf8').match(new RegExp(`^export const ${name} = (true|false);`, 'm')); return !!m && m[1] === 'true'; } catch (_) { return false; }
}
/** Re-run this process with the PEOPLES2 gate open unless it already is (the data registry is built at import). */
async function ensurePeoples() {
  if (peoplesOpen() || flagOn('PEOPLES2')) return;
  const { spawnSync } = await import('node:child_process');
  const r = spawnSync(process.execPath, ['--import', PEOPLES_IMPORT, ...process.execArgv, ...process.argv.slice(1)], { stdio: 'inherit' });
  process.exit(r.status === null ? 1 : r.status);
}
let NEWT = null;
/** The new-people thought ids (thoughts.js, sky_longing ... oath_broken). */
async function newThoughts() {
  if (NEWT) return NEWT;
  const { registry } = await import('../js/game/core/content.js');
  const ids = registry().every('thought').map((d) => d.id), a = ids.indexOf('sky_longing'), b = ids.indexOf('oath_broken');
  NEWT = new Set(a >= 0 && b >= a ? ids.slice(a, b + 1) : []);
  return NEWT;
}
let BRK = null, FOODDAYS = null, W4_LAST = null;
/** Did a new-people thought alone take this colonist into the break range? (mood minus their value still above minor) */
async function breakAttrib() {
  if (BRK) return BRK;
  const [{ thoughtValueFor }, { thresholds }, { traitPct }, NT, { foodDays }] = await Promise.all([import('../js/game/people/mood.js'), import('../js/game/people/breaks.js'), import('../js/game/people/defs.js'), newThoughts(), import('../js/game/work/givers/animals.js')]);
  FOODDAYS = foodDays;
  BRK = (s, col) => {
    let sum = 0;
    const ids = [];
    for (const t of col.thoughts) if (NT.has(t[0])) { const v = thoughtValueFor(s, col, t); if (v < 0) { sum += v; ids.push(t[0]); } }
    const sc = traitPct(col, 'mood.scale'), d = sc === 100 ? sum : Math.trunc((sum * sc) / 100);
    return { alone: ids.length > 0 && col.mood - d > thresholds(col).minor, ids, mood: col.mood, without: col.mood - d };
  };
  return BRK;
}
/** W4 meters for one run: clashes of custom (from the clash thought, once a colonist a day), colonist-days, breaks. */
function w4Meter() {
  const seen = new Set(), brk = new Map(), F = TICKS_W4.day, full = 24 * TICKS_W4.hour;
  const X = { inv: 0, colDays: 0, mixedColDays: 0, mixedDays: 0, breaks: 0, newAlone: [], maxPeoples: 1, series: [] };
  return {
    onTick(s) {
      for (const c of s.col) {
        if (c.hp.dead) continue;
        if (c.breakState && brk.get(c.id) !== c.breakState) { brk.set(c.id, c.breakState); X.breaks++; if (BRK) { const a = BRK(s, c); if (a.alone) X.newAlone.push({ day: Math.floor(s.tick / F), col: c.id, anc: c.anc, ...a }); } }
        else if (!c.breakState && brk.has(c.id)) brk.delete(c.id);
      }
      if (s.tick % F > 2) return;
      for (const c of s.col) {
        if (c.hp.dead) continue;
        for (const t of c.thoughts) if (t[0] === 'clash_of_custom' && t[1] >= full - 61) { const k = `${c.id}:${Math.floor(s.tick / F)}`; if (!seen.has(k)) { seen.add(k); X.inv++; } }
      }
    },
    onDay(s) {
      const L = s.col.filter((c) => !c.hp.dead), P = new Set(L.map((c) => c.anc));
      X.colDays += L.length;
      if (P.size > 1) { X.mixedDays++; X.mixedColDays += L.length; }
      X.maxPeoples = Math.max(X.maxPeoples, P.size);
      if (FOODDAYS) X.series.push([L.length, +FOODDAYS(s).toFixed(1), s.anim ? s.anim.filter((a) => a && a.tame && !(a.hp && a.hp.dead)).length : 0]);
    },
    result(s) {
      const fights = Math.ceil(X.inv / 2), peoples = {};
      for (const c of s.col) if (!c.hp.dead) peoples[c.anc] = (peoples[c.anc] || 0) + 1;
      return { fights, colDays: X.colDays, mixedColDays: X.mixedColDays, mixedDays: X.mixedDays, maxPeoples: X.maxPeoples, per10: X.mixedColDays ? +((fights * 10) / X.mixedColDays).toFixed(3) : 0, breaks: X.breaks, newAlone: X.newAlone.slice(0, 6), newAloneN: X.newAlone.length, peoples, start: s.colony.starts, series: X.series, policy: W4_LAST ? { sent: W4_LAST.sent, coal: W4_LAST.coal, culls: W4_LAST.culls, notes: W4_LAST.notes.slice(-8) } : null };
    },
  };
}
const TICKS_W4 = { day: 14400, hour: 600 };
/** The peoples policies on bot v4 (see peoplesPolicy). Returns (s, z2, base) => the wrapped player. */
async function peoplesPolicyMaker() {
  const [N, G, { skyOpen }, { def }, { level }] = await Promise.all([import('../js/game/people/needs.js'), import('../js/game/core/grid.js'), import('../js/game/world/weather.js'), import('../js/game/core/content.js'), import('../js/game/people/skills.js')]);
  return (s, z2, base) => peoplesPolicy(s, z2, base, { N, G, skyOpen, def, level });
}
/**
 * The W4 policies, layered on bot v4's player (z2): what a player does for the peoples' drawbacks (4.2).
 *   coal      mineral eaters (Kilnfolk) in the hold: the charcoal bill grows by 18 a mineral eater (6 days of coal
 *             each) over v2's 40, and v2's coal rule still opens a vein under 12 coal
 *   damp      a Tarnfolk whose Damp is under 30 (and no foe is about) is drafted and walked to the nearest dry tile
 *             beside water on the Hearth's level, held there until Damp is back to 90 (at most 4 hours), then released
 *   sky       the same for a sky people (Thornwake, Wendrel) under 30 Sky: the nearest open-sky tile to the Hearth
 *   heat      and for a heat people (Kilnfolk) under 30 Heat: a tile within 2 of the lit Hearth
 *   dormancy  (Kilnfolk) v2's fuel policy keeps the Hearth lit, which is where their sleep job goes dormant
 *   larder    (Wendrel Drovers: a big appetite and a herd, little food) see larder() and herder()
 * At most a third of the band (at least one) is sent at a time; a foe on the map releases every sent colonist (the
 * v2 defence drafts as it needs). A spot the colonist did not reach in 4 hours is not used again.
 */
function peoplesPolicy(s, z2, base, { N, G, skyOpen, def, level }) {
  const FIX = 100, HOUR = TICKS_W4.hour, sent = new Map(), bad = new Set(), W4 = { notes: [], sent: { sky: 0, damp: 0, heat: 0 }, coal: 0, culls: 0, cullAt: 0 };
  const T = s.L.terrain, live = () => s.col.filter((c) => !c.hp.dead);
  W4_LAST = W4;
  const day = () => Math.floor(s.tick / TICKS_W4.day);
  const note = (t) => { if (W4.notes.length < 40) W4.notes.push(`d${day()} ${t}`); };
  // v0.6.2: no Hearth. The anchor is the 3 x 3 founding plaza round the hold centre (corner x, y), where the bot's Great fire stands
  const hearth = () => { const [x, y, z] = holdCentre(s); return { x: x - 1, y: y - 1, z }; };
  const dry = (i) => G.TER_PASSABLE[T[i]] === 1 && G.TER_WATER[T[i]] !== 1 && !(s.L.fluid && s.L.fluid[i]) && !bad.has(i);
  const wet = (i) => G.TER_WATER[T[i]] === 1 || !!(s.L.fluid && s.L.fluid[i] > 0);
  const near = (i) => { const x = G.tx(i), y = G.ty(i); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < G.W && ny < G.H && wet(i + dy * G.W + dx)) return true; } return false; };
  const ok = { sky: (i) => dry(i) && skyOpen(s, i), damp: (i) => dry(i) && near(i), heat: (i) => dry(i) && !!N.heatNear(s, i, 2) };
  /** The nearest tile to the Hearth on its level where need `id` refills (rings out to 48 tiles), or -1. */
  function spot(id) {
    const hb = hearth();
    if (!hb) return -1;
    const z = hb.z | 0, R = id === 'heat' ? 4 : 48;
    for (let r = 1; r <= R; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = hb.x + dx, y = hb.y + dy;
      if (x < 0 || y < 0 || x >= G.W || y >= G.H) continue;
      const i = G.idx(x, y, z);
      if (ok[id](i)) return i;
    }
    return -1;
  }
  const foes = () => s.foes.some((f) => f && !(f.hp && (f.hp.dead || f.hp.hp <= 0)) && !f.gone);
  function needs() {
    const cmds = [];
    if (foes()) { if (sent.size) { cmds.push({ t: 'draft', colIds: [...sent.keys()], on: false }); sent.clear(); } return cmds; }
    for (const [id, e] of sent) {
      const c = s.col.find((x) => x.id === id);
      const v = c && !c.hp.dead ? N.xneedOf(c, e.need) : null;
      if (c && !c.hp.dead && v !== null && v < 90 * FIX && s.tick < e.until && c.drafted) continue;
      if (c && !c.hp.dead && v !== null && v <= e.v0 && s.tick >= e.until) { bad.add(e.at); note(`${e.need} spot ${e.at} not reached by colonist ${id}`); }
      if (c && c.drafted && !c.hp.dead) cmds.push({ t: 'draft', colIds: [id], on: false });
      sent.delete(id);
    }
    const L = live(), cap = Math.max(1, Math.floor(L.length / 3));
    for (const c of L) {
      if (sent.size >= cap) break;
      if (sent.has(c.id) || c.drafted || c.breakState || c.hp.down || N.asleep(c)) continue;
      for (const id of N.extraNeeds(c)) {
        const v = N.xneedOf(c, id);
        if (v === null || v >= 30 * FIX || !ok[id]) continue;
        const i = spot(id);
        if (i < 0) continue;
        cmds.push({ t: 'draft', colIds: [c.id], on: true }, { t: 'order', colIds: [c.id], kind: 'move', target: { x: G.tx(i), y: G.ty(i), z: (i / G.PLANE) | 0 } });
        sent.set(c.id, { need: id, until: s.tick + 4 * HOUR, at: i, v0: v });
        W4.sent[id]++;
        break;
      }
    }
    return cmds;
  }
  /** Coal for the mineral eaters: the charcoal bill (v2 keeps 40) plus 18 a mineral eater; v2's own edits of it are dropped. */
  function coal(cmds) {
    const k = live().filter((c) => N.mineralEater(c)).length;
    if (!k) return cmds;
    const want = 40 + 18 * k, out = [];
    for (const c of cmds) if (!(c.t === 'bill' && ((c.op === 'add' && c.bill && c.bill.recipe === 'make_charcoal') || (c.op === 'edit' && s.bld[c.bId] && (s.bld[c.bId].bills || [])[c.bill.i] && s.bld[c.bId].bills[c.bill.i].recipe === 'make_charcoal')))) out.push(c);
    for (const b of s.bld) {
      if (!b || b.st !== 'done' || !Array.isArray(b.bills)) continue;
      const i = b.bills.findIndex((x) => x.recipe === 'make_charcoal');
      if (i >= 0 && b.bills[i].mode === 'until' && b.bills[i].n !== want) { out.push({ t: 'bill', op: 'edit', bId: b.id, bill: { i, n: want } }); W4.coal = want; }
      else if (i < 0 && def('structure', b.def) && b.def === 'charkiln' && b.bills.length < 10) { out.push({ t: 'bill', op: 'add', bId: b.id, bill: { recipe: 'make_charcoal', mode: 'until', n: want } }); W4.coal = want; }
    }
    return out;
  }
  /** The larder: with 3+ tame beasts, a pen by the Hearth (if none); under 3 days of food it is shrunk by rows until
   *  it holds one size unit too few, so the slaughter giver culls its youngest grown beast (animals.js). Every 6 h. */
  const size = (a) => { const d = def('animal', a.kind); return d ? d.size | 0 || 1 : 1; };
  function larder() {
    if (!FOODDAYS || s.tick < W4.cullAt || foes()) return [];
    const tame = s.anim.filter((a) => a && a.tame && a.hp && a.hp.hp > 0);
    if (tame.length < 3) return [];
    const pens = s.zones.filter((z) => z.type === 'pen'), hb = hearth();
    if (!pens.length) {   // a herd from the start (Wendrel Drovers): its pen on day 1, not v2's day 5
      W4.cullAt = s.tick + HOUR;
      const r = hb ? findOpenSite(s, hb.x - 12, hb.y + 4, 7, 7, []) : null;
      if (!r) return [];
      r.z = hb.z | 0;
      note(`a pen for the larder ${JSON.stringify(r)}`);
      return [{ t: 'zone', op: 'new', type: 'pen', rect: r }];
    }
    if (FOODDAYS(s) >= 3) return [];
    W4.cullAt = s.tick + 6 * HOUR;
    for (const z of pens) {
      const used = tame.filter((a) => a.pen === z.id).reduce((n, a) => n + size(a), 0);
      if (used < 4) continue;   // two beasts stay
      const tiles = [];
      for (let i = 0; i < s.L.zone.length; i++) if (s.L.zone[i] === z.id) tiles.push(i);
      if (Math.floor(tiles.length / 2) < used) return [];   // a cull is due already
      const keep = 2 * used - 1, zz = (tiles[0] / G.PLANE) | 0, ys = [...new Set(tiles.map((i) => G.ty(i)))].sort((a, b) => b - a);
      let n = tiles.length, cut = null;
      for (const y of ys) { if (n <= keep) break; n -= tiles.filter((i) => G.ty(i) === y).length; cut = y; }
      if (cut === null) continue;
      const xs = tiles.map((i) => G.tx(i));
      W4.culls++;
      note(`larder: pen ${z.id} shrunk to ${n} tiles for ${used} size of beasts`);
      return [{ t: 'zone', op: 'shrink', zoneId: z.id, rect: { x0: Math.min(...xs), y0: cut, x1: Math.max(...xs), y1: ys[0], z: zz } }];
    }
    return [];
  }
  /** A herd of 3+ tame beasts: the best hand with beasts carries the Herder role as their second (v2 ranks the herder
   *  8th, so a band of 3 never had one: nobody milked, sheared or culled). v2's role commands for them are rewritten. */
  function herder(cmds) {
    const L = live(), tame = s.anim.filter((a) => a && a.tame && a.hp && a.hp.hp > 0).length;
    if (tame < 3 || !L.length) return cmds;
    const h = L.filter((c) => !c.hp.down).sort((a, b) => level(b, 'animals') - level(a, 'animals') || a.id - b.id)[0];
    if (!h) return cmds;
    // work goes strictly by priority: under 3 days of food the herder is their first role (a builder's second role
    // never reached the pen), else their second
    const lean = FOODDAYS && FOODDAYS(s) < 3, out = [];
    const want = (p, q) => (lean ? (p === 'herder' ? [p, q] : ['herder', p]) : p === 'herder' || q === 'herder' ? [p, q] : [p, 'herder']);
    let mine = false;
    for (const c of cmds) {
      if (c.t !== 'role' || c.colId !== h.id) { out.push(c); continue; }
      mine = true;
      const [p, q] = want(c.primary, c.secondary || null);
      if (h.role[0] === p && h.role[1] === q) continue;
      out.push({ t: 'role', colId: h.id, primary: p, ...(q ? { secondary: q } : {}) });
    }
    if (!mine) { const [p, q] = want(h.role[0], h.role[1]); if (h.role[0] !== p || h.role[1] !== q) out.push({ t: 'role', colId: h.id, primary: p, ...(q ? { secondary: q } : {}) }); }
    return out;
  }
  return {
    notes: z2.notes, D3: z2.D3, Z: z2.Z, W4,
    step() {
      const cmds = herder(coal(z2.step()));
      return s.tick % (HOUR / 4) === 0 ? cmds.concat(needs(), larder()) : cmds;
    },
  };
}
/** The 5 holds of each start (see the header): { start, biome, wseed, rx, ry }. */
async function w4Picks(starts, per) {
  const [{ idx, isEmbarkable }, { regionOpts }, { hash32 }, { startPeopleBlock, checkRegion }] = await Promise.all([import('../js/game/realm/query.js'), import('../js/game/realm/region.js'), import('../js/game/core/rand.js'), import('../js/game/core/setup.js')]);
  const want = new Map(starts.map((st) => [st, []]));
  for (let wseed = 1; wseed <= W4_ROWS.worlds && [...want.values()].some((a) => a.length < per); wseed++) {
    const realm = await realmOf(wseed), cand = new Map();
    for (let ry = 0; ry < realm.n; ry++) for (let rx = 0; rx < realm.n; rx++) {
      if (!isEmbarkable(realm, idx(realm, rx, ry))) continue;
      const b = regionOpts(realm, rx, ry).biome;
      for (const st of starts) if (W4_STARTS[st] === b && want.get(st).length < per) (cand.get(st) || cand.set(st, []).get(st)).push({ k: hash32(wseed, rx, ry, `w4bot:${st}`) >>> 0, rx, ry });
    }
    for (const [st, list] of cand) {
      list.sort((a, b) => a.k - b.k || a.ry - b.ry || a.rx - b.rx);
      let first = null, none = true, got = false;
      for (const o of list) {
        try { checkRegion(realm, o.rx, o.ry); } catch (_) { continue; }
        const blk = startPeopleBlock(realm, o.rx, o.ry, st);
        if (!first) first = o;
        if (blk) { if (blk.why !== 'none') none = false; continue; }
        want.get(st).push({ start: st, biome: W4_STARTS[st], wseed, rx: o.rx, ry: o.ry });
        got = true;
        break;
      }
      // a world with no living civ of the start's people (history.js founds civs of the four older peoples only:
      // request to G and L): the first region of the biome all the same, founded past the band sheet's check and
      // marked noCiv, so the row still measures the people in its biome
      if (!got && first && none) want.get(st).push({ start: st, biome: W4_STARTS[st], wseed, rx: first.rx, ry: first.ry, noCiv: true });
    }
  }
  return want;
}
/** --w4: the W4 gate's start rows (8 starts x 5 holds x 60 days). */
async function w4Starts() {
  await ensurePeoples();
  const { all } = await import('../js/game/core/content.js');
  const ids = all('start').map((x) => x.id), a = arg('starts', 'all'), starts = a === 'all' ? Object.keys(W4_STARTS) : a.split(',').filter(Boolean);
  for (const st of starts) if (!W4_STARTS[st] || !ids.includes(st)) { console.error(`colonybot: unknown or closed start ${st} (${ids.join(', ')})`); process.exit(2); }
  const per = +arg('seeds', W4_ROWS.seeds), days = +arg('days', W4_ROWS.days), jobs = +arg('jobs', 3), t0 = Date.now();
  const picks = await w4Picks(starts, per), specs = [];
  for (const st of starts) specs.push(...picks.get(st));
  const res = await w2Pool(specs, days, jobs);
  const rows = [];
  let fights = 0, mixedCD = 0, colDays = 0, alone = 0;
  for (const st of starts) {
    const R = res.filter((r) => r.start === st), ok = R.filter((r) => !r.failed);
    const clean = R.length === per && ok.length === per && ok.every((r) => !r.errors.length && r.realm && r.realm.biome === W4_STARTS[st] && r.w4 && r.w4.start === st);
    const standing = ok.filter((r) => r.alive > 0 && !r.fallen).length;
    for (const r of ok) { fights += r.w4.fights; mixedCD += r.w4.mixedColDays; colDays += r.w4.colDays; alone += r.w4.newAloneN; }
    const need = Math.ceil((W4_ROWS.survive * per) / W4_ROWS.seeds);
    rows.push({ start: st, biome: W4_STARTS[st], holds: R.map((r) => `${r.wseed}:${r.rx},${r.ry}`), standing, of: R.length, need, noCiv: R.filter((r) => r.noCiv).length, clean, ok: clean && standing >= need,
      alive: ok.map((r) => r.alive), fights: ok.reduce((n, r) => n + r.w4.fights, 0), mixedColDays: ok.reduce((n, r) => n + r.w4.mixedColDays, 0), breaks: ok.reduce((n, r) => n + r.w4.breaks, 0), newAlone: ok.reduce((n, r) => n + r.w4.newAloneN, 0),
      deaths: ok.reduce((m, r) => { for (const [c, n] of Object.entries(r.deathCauses || {})) m[c] = (m[c] || 0) + n; return m; }, {}), tickP95: Math.max(0, ...ok.map((r) => r.tickP95 || 0)), problems: R.flatMap((r) => (r.failed ? [r.failed] : r.errors)).slice(0, 4) });
  }
  const per10 = mixedCD ? +((fights * 10) / mixedCD).toFixed(3) : 0;
  const pass = rows.every((x) => x.ok) && per10 <= W4_ROWS.fightsPer10;
  const json = { what: 'W4.8: 8 starts x 5 holds x 60 days in their best-fit biomes under PEOPLES2 (EMBERCROWN-WORLD.md 12.6)', days, per, rows: W4_ROWS, starts: rows, social: { fights, mixedColDays: mixedCD, colDays, per10 }, newAlone: alone, pass, ms: Date.now() - t0, results: res };
  if (arg('out', null)) save(arg('out', null), json);
  for (const x of rows) console.log(`  ${x.ok ? 'ok  ' : 'FAIL'} ${x.start.padEnd(15)} ${x.biome.padEnd(9)} ${x.standing}/${x.of} standing (needs ${x.need}), alive ${x.alive.join(' ')}, ${x.fights} clashes in ${x.mixedColDays} mixed colonist-days, ${x.breaks} breaks (${x.newAlone} from new-people thoughts alone), tick p95 ${x.tickP95} ms, holds ${x.holds.join(' ')}${x.noCiv ? ` (${x.noCiv} in worlds with no civ of its people: founded past the band sheet's check)` : ''}${Object.keys(x.deaths).length ? ', deaths ' + JSON.stringify(x.deaths) : ''}${x.problems.length ? ', ' + x.problems.join('; ') : ''}${!x.clean ? ' (not clean)' : ''}`);
  console.log(`  ${per10 <= W4_ROWS.fightsPer10 ? 'ok  ' : 'FAIL'} mixed-band social fights: ${fights} in ${mixedCD} mixed colonist-days = ${per10} per 10 (needs <= ${W4_ROWS.fightsPer10}; ${colDays} colonist-days in all)`);
  console.log(`colonybot w4 [${starts.length} starts x ${per} holds x ${days} days, PEOPLES2 ${flagOn('PEOPLES2') ? 'on (flags.js)' : 'open (?peoples=1)'}, ${((Date.now() - t0) / 60000).toFixed(1)} min]: ${rows.filter((x) => x.ok).length}/${rows.length} start rows hold${pass ? ' - PASS' : ' - FAIL'}`);
  process.exit(pass ? 0 : 1);
}
/** --w4-fixtures: peoples on old holds (see the header). */
async function w4Fixtures() {
  await ensurePeoples();
  const t0 = Date.now(), bad = [], lines = [], days = +arg('days', W4_ROWS.fixtureDays);
  const [{ loadBlob }, ST, { tick }, M5, { installSim }, { xneedOf }] = await Promise.all([import('../js/game/save/colonysave.js'), import('../js/game/core/state.js'), import('../js/game/core/sim.js'), import('../js/game/core/migrate5.js'), import('../js/game/core/setup.js'), import('../js/game/people/needs.js')]);
  installSim({ stage: '2' });
  await breakAttrib();
  const rows = [];
  for (const name of W3_FIXTURES) {
    const f = join(HERE, 'fixtures', `${name}.ecsave`);
    if (!existsSync(f)) { bad.push(`${name}: fixture missing`); continue; }
    const tf = Date.now(), s = await loadBlob(new Uint8Array(readFileSync(f)));
    if (M5.needsWorld(s, { on: true })) await M5.migrateHold(s);
    const fb = [];
    const W = w4Meter(), t1 = s.tick, end = t1 + days * TICKS_W4.day;
    let err = null, sky = null;
    try {
      while (s.tick < end) {
        tick(s); W.onTick(s); if (s.tick % TICKS_W4.day === 0) W.onDay(s);
        // the new needs start full (9.4): one game hour in, every living Thornwake has Sky, at 97 or more (2 an hour)
        if (sky === null && s.tick >= t1 + TICKS_W4.hour) { sky = s.col.filter((c) => !c.hp.dead && c.anc === 'sylvari').map((c) => xneedOf(c, 'sky')); if (sky.some((v) => v === null || v < 97 * 100)) fb.push(`a Thornwake's Sky an hour in: ${sky.join(', ')} (not given, or not full)`); }
      }
    } catch (e) { err = String(e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e); }
    if (err) fb.push(`exception: ${err}`);
    const r = W.result(s), errs = ST.checkState(s);
    if (errs.length) fb.push(`state: ${errs.slice(0, 2).join('; ')}`);
    for (const a of r.newAlone) fb.push(`colonist ${a.col} (${a.anc}) broke on day ${a.day} from ${a.ids.join(', ')} alone (mood ${(a.mood / 100).toFixed(1)}, ${(a.without / 100).toFixed(1)} without them)`);
    const anc = {};
    for (const c of s.col) if (!c.hp.dead) anc[c.anc] = (anc[c.anc] || 0) + 1;
    rows.push({ name, days, breaks: r.breaks, newAlone: r.newAloneN, fights: r.fights, sky0: sky, alive: s.col.filter((c) => !c.hp.dead).length, peoples: anc, hash: ST.stateHash(s) });
    for (const x of fb) bad.push(`${name}: ${x}`);
    if (!fb.length) lines.push(`${name}: ${days} days under PEOPLES2, Thornwake Sky ${(sky || []).map((v) => v / 100).join(', ') || 'none'} at the start, ${r.breaks} breaks, none from a new-people thought alone; ${rows[rows.length - 1].alive} alive ${JSON.stringify(anc)}, ${r.fights} clashes [${((Date.now() - tf) / 1000).toFixed(0)} s]`);
  }
  for (const l of lines) console.log('  ok   ' + l);
  for (const l of bad) console.log('  FAIL ' + l);
  if (arg('out', null)) save(arg('out', null), { what: 'W4.8: the W0 fixtures continued under PEOPLES2 (EMBERCROWN-WORLD.md 9.4)', rows, problems: bad });
  console.log(`colonybot w4 fixtures [${W3_FIXTURES.length} v4 holds x ${days} days under PEOPLES2, ${((Date.now() - t0) / 1000).toFixed(0)} s]: ${bad.length ? 'FAIL' : 'PASS'}`);
  process.exit(bad.length ? 1 : 0);
}

// ---- v0.8 W2-SHIP (docs/FEATURES-v08.md F4, F5): the trade depot and crops by season ------------------------------------
// The trade depot is the 'tradepost' row (shown as Trade depot since v0.8.1), so every policy above that builds a trade post
// (makeCityBot's fairstead plan) builds a depot and caravans walk to it. makeFarm2Bot: sow only crops in season. Once a day
// (hour 1) each grow zone under the open sky whose crop is out of its sow window (world/plants.js inWindow) is switched with
// zoneCfg to the first sown crop, by id, that is in season and that canSow allows on the zone's first tile; it switches back
// when the old crop's window opens again. Not part of the legacy run (bot v4 lets an out-of-season field rest).
export async function makeFarm2Bot() {
  const [{ applyCommand }, P, { seasonOf, TICKS_PER_DAY, TICKS_PER_HOUR }, { def, all }, { plantCode: code }] = await Promise.all([import('../js/game/core/commands.js'),
    import('../js/game/world/plants.js'), import('../js/game/core/time.js'), import('../js/game/core/content.js'), import('../js/game/world/defs.js')]);
  const X = { switched: 0, refused: 0, want: {} };
  return {
    X,
    onTick(s) {
      if (!P.farm2On() || s.tick % TICKS_PER_DAY !== TICKS_PER_HOUR) return;
      const k = seasonOf(s.tick);
      for (const z of s.zones) {
        if (z.type !== 'grow' || !z.crop) continue;
        const i = s.L.zone.indexOf(z.id);
        if (i < 0) continue;
        const want = X.want[z.id] || z.crop, wd = def('plant', want);
        if (wd && P.inWindow(wd, k) && P.canSow(s, i, code(want)) === null) { if (z.crop !== want) { applyCommand(s, { t: 'zoneCfg', zoneId: z.id, patch: { crop: want } }).ok ? X.switched++ : X.refused++; } continue; }
        if (P.canSow(s, i, code(z.crop)) !== 'out of season') continue;
        X.want[z.id] = want;
        const alt = all('plant').filter((p) => p.sow && p.id !== z.crop).sort((a, b) => (a.id < b.id ? -1 : 1)).find((p) => P.canSow(s, i, code(p.id)) === null);
        if (alt) { if (applyCommand(s, { t: 'zoneCfg', zoneId: z.id, patch: { crop: alt.id } }).ok) X.switched++; else X.refused++; }
      }
    },
  };
}

// ---- v0.8 W3-SHIP (docs/FEATURES-v08.md F6, F7): a defence plan and the nobles' demands ------------------------------
// makeW3Bot: once a day (hour 2), with MIL2 on and at least one squad, the bot keeps one defence plan ("Walls") with every
// squad on the muster point (the nearest station to the hold) and the civilians at the refuge, and sets it to rise by
// itself on the first sighting of a raid (defPlan auto). With NOBLES2 on, every open item demand with no bill yet gets
// one, a count bill of 1 at the first bench that can make it (offices.js benchFor), as the Offices "Make it" button does.
// Not part of the legacy run (bot v4 plays as before).
export async function makeW3Bot() {
  const [{ applyCommand }, { TICKS_PER_DAY, TICKS_PER_HOUR }, P, O, { squadList }] = await Promise.all([import('../js/game/core/commands.js'),
    import('../js/game/core/time.js'), import('../js/game/defence/plans.js'), import('../js/game/colony/offices.js'), import('../js/game/people/draft.js')]);
  const X = { plans: 0, rows: 0, bills: 0, billed: new Set() };
  return {
    X,
    onTick(s) {
      if (s.tick % TICKS_PER_DAY !== 2 * TICKS_PER_HOUR) return;
      if (P.mil2On()) {
        const sq = squadList(s);
        if (sq.length) {
          const m = s.colony.mil;
          let plan = m && Array.isArray(m.plans) ? m.plans[0] : null;
          if (!plan) { const r = applyCommand(s, { t: 'defPlan', op: 'add', name: 'Walls' }); if (r.ok) { X.plans++; plan = s.colony.mil.plans[0]; applyCommand(s, { t: 'defPlan', op: 'edit', id: plan[0], auto: true }); } }
          if (plan) for (const q of sq) if (!plan[2].some((row) => row[0] === q.id) && applyCommand(s, { t: 'defPlan', op: 'edit', id: plan[0], row: [q.id, 'muster', 0] }).ok) X.rows++;
        }
      }
      for (const md of O.mandatesOf(s)) {
        if (md.kind !== 'item' || X.billed.has(md.id)) continue;
        const p = O.benchFor(s, md.k, null);
        if (!p) continue;
        X.billed.add(md.id);
        if (applyCommand(s, { t: 'bill', op: 'add', bId: p.b.id, bill: { recipe: p.r.id, mode: 'count', n: 1 } }).ok) X.bills++;
      }
    },
  };
}

// ---- CLI -------------------------------------------------------------------------------------------
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const stage = arg('stage', '2');
  const jobs = +arg('jobs', 1);
  const out = arg('out', null);
  const storyteller = arg('storyteller', null);
  // Stage W2 (W2.9): realm holds, the biome rows and the realm determinism scene (see "Stage W2" above)
  if (has('--w2-one')) { if (JSON.parse(arg('spec', '{}')).start) await breakAttrib(); save(out, await w2Run(JSON.parse(arg('spec', '{}')), +arg('days', W2_ROWS.days))); process.exit(0); }
  if (arg('realm', null) !== null) await w2One();
  if (arg('biomes', null) !== null) await w2Biomes();
  if (has('--realm-det')) await w2Det();
  // Stage W3 (W3.10): the realm soak and the migrated fixtures (see "Stage W3" above)
  if (has('--w3-soak')) await w3Soak();
  if (has('--w3-fixtures')) await w3Fixtures();
  // Stage W4 (W4.8): the start rows and peoples on old holds (see "Stage W4" above)
  if (has('--w4')) await w4Starts();
  if (has('--w4-fixtures')) await w4Fixtures();
  if (has('--one')) {
    // a child of --jobs: one v2 seed, written to --out
    const seed = parseSeeds(arg('seeds', '1'))[0];
    const r = arg('bot', 'v2') === 'v4' ? await v4Seed(seed, +arg('days', 200)) : arg('bot', 'v2') === 'v3' ? await v3Seed(seed, +arg('days', 30)) : await v2Seed(seed, +arg('days', 100), { storyteller, soak: has('--soak'), difficulty: arg('difficulty', null) });
    save(out, r);
    process.exit(0);
  }
  if (has('--soak')) {
    // (Stage 2.9b: the soak plays Warden, the difficulty a careful player should never lose on; any other
    // with --difficulty)
    const seeds = parseSeeds(arg('seeds', '1')), days = +arg('days', SOAK.days), difficulty = arg('difficulty', SOAK.difficulty);
    const results = await v2Seeds(seeds, days, { jobs, soak: true, difficulty });
    printV2(results, days);
    let ok = true;
    for (const r of results) {
      console.log(`\nsoak seed ${r.seed}, ${days} days (${difficulty}):`);
      for (const c of r.soak || [{ name: 'ran', ok: false, detail: r.error }]) { console.log(`  ${c.ok ? 'ok  ' : c.info ? 'info' : 'FAIL'} ${c.name}: ${c.detail}`); if (!c.ok && !c.info) ok = false; }
      if (r.metrics) for (const x of r.metrics.series.filter((y) => y.blobKB !== undefined)) console.log(`    day ${x.day}: ${x.alive}/${x.total} colonists, ${x.stacks} stacks, ${x.bld} buildings, ${x.blobKB} KB, wealth ${x.wealth}, tier ${x.tier}, tick p95 ${x.tickP95} ms`);
      if (r.metrics && r.metrics.tickProfile) { console.log(`  tick cost by system at day ${days} (mean / max ms over 2,400 ticks):`); for (const x of r.metrics.tickProfile) console.log(`    ${x.sys.padEnd(44)} ${x.meanMs}${x.maxMs === null ? '' : ' / ' + x.maxMs}`); }
      if (r.metrics) { const last = r.metrics.series.filter((y) => y.sizes).slice(-1)[0]; if (last) console.log(`  largest saved keys at day ${last.day}: ${Object.entries(last.sizes).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${(v / 1024).toFixed(1)} KB`).join(', ')} (JSON, before deflate)`); }
    }
    if (out) save(out, { kind: 'soak', days, seeds, difficulty, targets: SOAK, ok, results });
    console.log(`colonybot soak [${days} days]: ${ok ? 'PASS' : 'FAIL'}`);
    process.exit(ok ? 0 : 1);
  }
  if (has('--report')) {
    // the 100-day bot on seeds 1-5 and the soak (from --from files when given, else run here), plus
    // the other two storytellers on seeds 1-2 for the threat mix
    const from = (arg('from', '') || '').split(',').filter(Boolean);
    let main = null, soak = null;
    for (const f of from) {
      if (!existsSync(f)) continue;
      const j = JSON.parse(readFileSync(f, 'utf8'));
      if (j.kind === 'soak') soak = j.results[0]; else if (j.bot === 'v2') main = j.results;
    }
    if (!main) main = await v2Seeds([1, 2, 3, 4, 5], TARGETS_2.days, { jobs: Math.max(1, jobs) });
    if (!soak && !has('--no-soak')) soak = (await v2Seeds([1], SOAK.days, { soak: true, difficulty: SOAK.difficulty }))[0];
    const others = [];
    for (const st of ['wandering', 'long_night']) others.push(...(await v2Seeds([1, 2], TARGETS_2.days, { jobs: Math.max(1, jobs), storyteller: st })).map((r) => ({ ...r, storyteller: st })));
    const { report, text } = balanceReport(main, soak, others);
    console.log(text);
    if (out) save(out, report);
    console.log(`colonybot balance report: ${report.ok ? 'PASS' : 'targets missed (see above; owners in brackets)'}`);
    process.exit(report.ok ? 0 : 1);
  }
  const seeds = parseSeeds(arg('seeds', '1-5'));
  if (stage === 'z3') {
    // Stage Z3 (Z3.6): bot v4 for 300 days on seeds 1-5 with every Z3 system on; the Z3 gate rows hold on every seed
    const days = +arg('days', TARGETS_Z3.days);
    const results = jobs <= 1 || seeds.length <= 1 ? await (async () => { const o = []; for (const sd of seeds) o.push(await v4Seed(sd, days)); return o; })() : await v2Seeds(seeds, days, { jobs });
    for (const r of results) {
      if (!r.checks) { console.log(`FAIL seed ${r.seed}: ${r.error}`); continue; }
      console.log(`${r.ok ? 'ok  ' : 'FAIL'} seed ${r.seed}: ${days} days in ${r.ms} ms, ${r.commands} commands (${r.refused} refused), hash ${r.hash}, blob ${r.blobKB} KB, tick p95 ${r.tickP95} ms`);
      for (const c of r.checks) if (!c.info || !c.name.startsWith('Z2 ') || has('--verbose')) console.log(`      ${c.ok ? 'ok  ' : c.na ? 'n/a ' : c.info ? 'info' : c.share ? 'miss' : 'FAIL'} ${c.name}: ${c.detail}`);
      if (r.haul) console.log(`      haul latency: median ${r.haul.medianH} h (stored only ${r.haul.medianStoredH} h; ${r.haul.stored} stored, ${r.haul.stillWaiting} waiting); tick p95 ${r.tickP95} ms last day, ${r.tickP95Worst} ms worst day`);
      console.log(`      deep: ${(r.z3.deepIncs || []).join(', ')}`);
    }
    const bal = z3Balance(results);
    console.log('\nZ3 balance report: ' + JSON.stringify(bal));
    const w0 = w0Summary(results);
    console.log(`\nW0.5 rows (bot v4, seeds ${seeds.join(',')}):`);
    for (const x of w0.rows) console.log(`  ${x.na ? 'n/a ' : x.ok ? 'ok  ' : 'FAIL'} ${x.name}: ${x.met}/${x.of} (needs ${x.need})`);
    console.log(`  haul latency: median of the seeds ${w0.haul.medianOfSeeds} h (mean ${w0.haul.mean} h; ${w0.haul.perSeed.map(([sd, h]) => `${sd}: ${h}`).join(', ')})${w0.haul.w0 ? `; w0.json (${w0.haul.w0.commit}) ${w0.haul.w0.medianOfSeeds} h, ${w0.haul.lowerPct}% lower` : ''}`);
    console.log(`  tick p95: ${w0.tick.lastDayMax} ms on the last day, ${w0.tick.worstDayMax} ms on the worst day (max over the seeds${jobs > 1 ? `, ${jobs} at a time` : ''})`);
    const pass = results.every((r) => r.checks && r.ok) && w0.rows.every((x) => x.ok);
    if (out) save(out, { stage: 'z3', bot: 'v4', days, seeds, pass, balance: bal, w0, results });
    console.log(`colonybot z3 soak [${days} days, seeds ${seeds.join(',')}]: ${results.filter((r) => r.ok).length}/${results.length} seeds hold${pass ? ' - PASS' : ' - FAIL'}`);
    process.exit(pass ? 0 : 1);
  }
  if (arg('bot', 'v2') === 'v4' || stage === 'z2') {
    // Stage Z2 (Z2.11): bot v4 on fortresses for 200 days; each row holds on every seed unless it names its share
    // ("3 of 5"); info rows and rows not reached in the run (na) are reported only
    const days = +arg('days', 200);
    const results = jobs <= 1 || seeds.length <= 1 ? await (async () => { const o = []; for (const sd of seeds) o.push(await v4Seed(sd, days)); return o; })() : await v2Seeds(seeds, days, { jobs });
    if (has('--twice')) {
      const again = jobs <= 1 || seeds.length <= 1 ? await (async () => { const o = []; for (const sd of seeds) o.push(await v4Seed(sd, days)); return o; })() : await v2Seeds(seeds, days, { jobs });
      results.forEach((r, k) => { const ok = again[k].hash === r.hash && again[k].commands === r.commands; (r.checks || (r.checks = [])).push({ name: 'deterministic', ok, detail: `${r.hash} vs ${again[k].hash}` }); if (!ok) r.ok = false; });
    }
    for (const r of results) {
      if (!r.checks) { console.log(`FAIL seed ${r.seed}: ${r.error}`); continue; }
      console.log(`${r.ok ? 'ok  ' : 'FAIL'} seed ${r.seed}: ${days} days in ${r.ms} ms, ${r.commands} commands (${r.refused} refused), hash ${r.hash}, blob ${r.blobKB} KB, tick p95 max ${r.tickP95} ms`);
      for (const c of r.checks) console.log(`      ${c.ok ? 'ok  ' : c.na ? 'n/a ' : c.info ? 'info' : c.share ? 'miss' : 'FAIL'} ${c.name}: ${c.detail}`);
      const z = r.z2 || {};
      console.log(`      report: renown [${(z.renown || []).join(', ')}], artifacts ${z.artifacts}, nobles [${(z.nobles || []).join('; ')}], births ${z.births}, cases ${z.cases}, sentences ${z.sentences}, petitions ${z.petitions ? `${z.petitions.yes}/${z.petitions.asked}` : '?'}, winch ${z.winchUses}, soldiers ${z.soldiersMax}, Annals ${z.annals}, mood@100 ${z.mood100}`);
      if (has('--verbose')) { for (const n of r.deepNotes) console.log('      deep', n); console.log('      refused', JSON.stringify(r.refusedTop)); }
    }
    // the rows over the seeds
    const names = [...new Set(results.flatMap((r) => (r.checks || []).map((c) => c.name)))];
    const rows = names.map((name) => {
      const cs = results.map((r) => (r.checks || []).find((c) => c.name === name)).filter(Boolean);
      const m = name.match(/(\d) of 5/), need = m ? Math.min(+m[1], cs.length) : cs.length;
      const met = cs.filter((c) => c.ok).length, info = cs.every((c) => c.info || c.na);
      return { name, met, of: cs.length, need, ok: info || met >= need, info };
    });
    // R2: the first Master on day 25-60 (the median of the seeds, as the balance report reads it)
    const ms = results.map((r) => r.metrics && r.metrics.xp ? r.metrics.xp.firstMaster : null).filter((x) => x !== null && x !== undefined).sort((a, b) => a - b);
    const mMed = ms.length ? ms[ms.length >> 1] : null;
    // (info here: the R2 row is the balance report's, on the v2 bot's D = 1 holds; a fortress's first Master is reported)
    rows.push({ name: `first Master on day 25-60 (R2, median of the seeds: ${mMed}; the balance report holds the row)`, met: mMed !== null && mMed >= 25 && mMed <= 60 ? 1 : 0, of: 1, need: 1, ok: true, info: true });
    console.log('\nZ2 gate rows (bot v4, seeds ' + seeds.join(',') + '):');
    for (const x of rows) console.log(`  ${x.info ? 'info' : x.ok ? 'ok  ' : 'FAIL'} ${x.name}: ${x.met}/${x.of} (needs ${x.need})`);
    const pass = rows.every((x) => x.ok) && results.every((r) => r.checks);
    if (out) save(out, { stage: 'z2', bot: 'v4', days, seeds, pass, rows, results });
    console.log(`colonybot v4 [Stage Z2 fortress, ${days} days]: ${rows.filter((x) => x.ok).length}/${rows.length} rows hold${pass ? ' - PASS' : ' - FAIL'}`);
    process.exit(pass ? 0 : 1);
  }
  if (arg('bot', 'v2') === 'v3' || stage === 'z1') {
    // Stage Z1 (E12): bot v3 on fortresses, the Z1 gate rows per seed
    const days = +arg('days', 30);
    const run = async () => { if (jobs <= 1 || seeds.length <= 1) { const o = []; for (const sd of seeds) o.push(await v3Seed(sd, days)); return o; } return v2Seeds(seeds, days, { jobs }); };
    const results = await run();
    if (has('--twice')) {
      const again = await run();
      results.forEach((r, k) => { const ok = again[k].hash === r.hash && again[k].commands === r.commands; (r.checks || (r.checks = [])).push({ name: 'deterministic', ok, detail: `${r.hash} vs ${again[k].hash}` }); if (!ok) r.ok = false; });
    }
    for (const r of results) {
      if (!r.checks) { console.log(`FAIL seed ${r.seed}: ${r.error}`); continue; }
      console.log(`${r.ok ? 'ok  ' : 'FAIL'} seed ${r.seed}: ${days} days in ${r.ms} ms, ${r.commands} commands (${r.refused} refused), hash ${r.hash}, blob ${r.blobKB} KB, tick p95 max ${r.tickP95} ms`);
      for (const c of r.checks) console.log(`      ${c.ok ? 'ok  ' : c.info ? 'info' : 'FAIL'} ${c.name}: ${c.detail}`);
      if (has('--verbose')) { for (const n of r.deepNotes) console.log('      deep', n); console.log('      refused', JSON.stringify(r.refusedTop)); }
    }
    const pass = results.filter((r) => r.ok).length;
    if (out) save(out, { stage: 'z1', bot: 'v3', days, seeds, pass, of: results.length, results });
    console.log(`colonybot v3 [Stage Z1 fortress, ${days} days]: ${pass}/${results.length} seeds meet the Z1 gate rows${pass === results.length ? ' - PASS' : ' - FAIL'}`);
    process.exit(pass === results.length ? 0 : 1);
  }
  if (stage === '2') {
    const days = +arg('days', TARGETS_2.days);
    const results = await v2Seeds(seeds, days, { jobs, storyteller });
    if (has('--twice')) {
      const again = await v2Seeds(seeds, days, { jobs, storyteller });
      results.forEach((r, k) => { const ok = again[k].hash === r.hash && again[k].commands === r.commands; r.metrics.checks.push({ name: 'deterministic', ok, detail: `${r.hash} vs ${again[k].hash}` }); if (!ok) r.ok = false; });
    }
    printV2(results, days);
    const rows = summarise2(results.filter((r) => r.metrics));
    printSummary(rows);
    const pass = results.filter((r) => r.ok).length;
    const json = { stage, bot: 'v2', days, seeds, storyteller, targets: TARGETS_2, pass, of: results.length, rows, results };
    if (out) save(out, json);
    if (has('--json')) console.log(JSON.stringify(json));
    console.log(`colonybot v2 [stage 2, ${days} days]: ${pass}/${results.length} seeds meet the bot's own checks${pass === results.length ? ' - PASS' : ' - FAIL'}; other rows: ${rows.filter((x) => !x.enforced && x.ok).length}/${rows.filter((x) => !x.enforced).length} met`);
    process.exit(pass === results.length ? 0 : 1);
  }
  const v1 = stage !== '1a';
  const days = +arg('days', v1 ? 10 : 5);
  const results = [];
  for (const seed of seeds) {
    const r = await runBot({ seed, days, stage });
    if (has('--twice')) {
      const r2 = await runBot({ seed, days, stage });
      r.metrics.checks.push({ name: 'deterministic', ok: r2.hash === r.hash && r2.log.length === r.log.length, detail: `${r.hash} vs ${r2.hash}` });
      r.ok = r.metrics.ok = r.metrics.checks.every((c) => c.ok || c.info);
    }
    results.push(r);
    const m = r.metrics;
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} seed ${seed}: ${days} days in ${r.ms} ms, ${r.log.length} commands (${r.refused.length} refused), hash ${r.hash}`);
    for (const c of m.checks) console.log(`      ${c.ok ? 'ok  ' : c.info ? 'warn' : 'FAIL'} ${c.name}: ${c.detail}`);
    if (has('--verbose')) {
      console.log('      buildings', JSON.stringify(m.buildings), 'stock', JSON.stringify(m.stock));
      if (m.bedrooms) console.log('      bedrooms', JSON.stringify(m.bedrooms.map((b) => [b.beds, b.pending, b.room])));
      if (m.raids) console.log('      raids', JSON.stringify(m.raids), 'hearth fuel days', m.hearthFuelDays);
      for (const n of r.notes) console.log('      note', n);
      for (const x of r.refused.slice(0, 10)) console.log('      refused', JSON.stringify(x));
    }
  }
  const pass = results.filter((r) => r.ok).length;
  const table = results.map((r) => (v1
    ? { seed: r.seed, ok: r.ok, hash: r.hash, alive: r.metrics.colonists.alive, mined: r.metrics.mined.byColonists, roomBeds: r.metrics.bestRoom ? r.metrics.bestRoom.beds : 0, meals: r.metrics.meals.cooked, raids: r.metrics.raids.map((x) => `${x.result}/${x.warnH}h`).join(' '), firstOmen: r.metrics.firstOmen, starved: r.metrics.deaths.filter((d) => d.cause === 'starvation').length, idleWork: r.metrics.idle.work, haulMedianH: r.metrics.haul.medianH, commands: r.log.length, refused: r.refused.length, ms: r.ms }
    : { seed: r.seed, ok: r.ok, hash: r.hash, mined: r.metrics.mined.byColonists, hallOpen: r.metrics.hall.open, hallValid: r.metrics.hall.valid, bedrooms: r.metrics.bedroomsDone, beds: r.metrics.bedsInstalled, idleWork: r.metrics.idle.work, idleAll: r.metrics.idle.all, haulMedianH: r.metrics.haul.medianH, haulStoredMedianH: r.metrics.haul.medianStoredH, commands: r.log.length, refused: r.refused.length, ms: r.ms }));
  const json = { stage, bot: v1 ? 'v1' : 'v0', days, seeds, targets: v1 ? TARGETS_1B : TARGETS_1A, pass, of: results.length, table, results: results.map((r) => ({ seed: r.seed, ok: r.ok, hash: r.hash, metrics: { ...r.metrics, stock: r.metrics.stock }, notes: r.notes, refused: r.refused.slice(0, 30) })) };
  if (out) writeFileSync(out, JSON.stringify(json, null, 1));
  if (has('--json')) console.log(JSON.stringify(json));
  console.log(`colonybot ${v1 ? 'v1' : 'v0'} [${stage}, ${days} days]: ${pass}/${results.length} seeds meet every target${pass === results.length ? ' - PASS' : ' - FAIL'}`);
  process.exit(pass === results.length ? 0 : 1);
}
