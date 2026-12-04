// The C1 pacing soak and arrivals report (EMBERCROWN-CITY.md 12.2, step C1.8; owner J).
//   node tools/arrivals-report.mjs [--seeds=1-5] [--days=300] [--difficulties=hearthkeeper,warden,steadfast,hard]
//                                  [--jobs=4] [--out=tools/out/arrivals-c1.json] [--progress]
//   node tools/arrivals-report.mjs --from=FILE         re-judge a saved report (no runs)
// Each run: bot v4's whole policy (colonybot.mjs runBot4Realm) on a realm hold founded under the arrivals rules, as a
// new hold is once C1.9 flips ARRIVALS (st.v 2, realm tick rules v2) in a sparse world (REALM_GEN gv 2) of world seed k:
// the first embarkable, untainted region in hash32(k, rx, ry, 'c1bot') order that a hostile civ can reach by land within
// 20 travel days (not remote). One run per seed and difficulty, each its own deterministic process.
// What it records, by the hour: every queue entry the planner makes (host kind, budget, source, path, depart, seen,
// arrive, why) with what its source knew of the hold (s.st.know) and the hold's live wealth when it was planned; the
// alive count at days 120 and the end; the ladder rows at the end.
// Oracle (exit 0 only when all hold):
//   1. Steadfast: no hostile arrival (any hostile incident, host, beast, pack) before day 10;
//   2. Warden survival within 10 % of tools/out/w7.json: seeds standing at day 120 and the mean alive at day 120 no more
//      than 10 % worse (as the W5.9 and W6 soaks read it);
//   3. host budget tracks known wealth: Spearman rho(pts, known wealth) >= 0.6 per difficulty with >= 5 hosts, and
//      over every host (budgets divided by the difficulty's host size);
//   4. 0 hosts with no path (a site source with a path from its home region to the hold's, finite travel, a side).
// Owner decision: no Hollow hordes, husks or Rift and no omens; the report counts any it sees as a failure (5).
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawn } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const OUT = join(HERE, 'out', 'arrivals');
const GV = 2;
export const C18 = Object.freeze({ noHostBefore: 10, firstBy: 40, survivalPct: 10, rho: 0.6, minHosts: 5, checkDay: 120 });
const DIFFS = ['hearthkeeper', 'warden', 'steadfast', 'hard'];
/** The civ host kinds (data/arrivals.js ARRIVAL); other planner parties (migrants, herds, beasts) also carry `host`. */
const CIV_HOSTS = new Set(['thieves', 'raid', 'siege', 'great_siege']);
const isCivHost = (e) => CIV_HOSTS.has(e.host);

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const has = (f) => process.argv.includes(f);
function parseSeeds(v) {
  const out = [];
  for (const part of String(v).split(',')) { const m = part.match(/^(\d+)-(\d+)$/); if (m) for (let k = +m[1]; k <= +m[2]; k++) out.push(k); else if (part) out.push(+part); }
  return out;
}

// ---- statistics ------------------------------------------------------------------------------------------------
const ranks = (a) => {
  const ix = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]), r = new Array(a.length);
  for (let i = 0; i < ix.length;) { let j = i; while (j + 1 < ix.length && ix[j + 1][0] === ix[i][0]) j++; for (let k = i; k <= j; k++) r[ix[k][1]] = (i + j) / 2 + 1; i = j + 1; }
  return r;
};
/** Spearman's rho (average ranks for ties; Pearson on the ranks). null under 3 pairs or with no spread. */
export function spearman(x, y) {
  if (x.length < 3 || x.length !== y.length) return null;
  const rx = ranks(x), ry = ranks(y), n = x.length, mx = rx.reduce((a, b) => a + b, 0) / n, my = ry.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const a = rx[i] - mx, b = ry[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
  return sxx && syy ? +(sxy / Math.sqrt(sxx * syy)).toFixed(3) : null;
}

// ---- the region --------------------------------------------------------------------------------------------------
/** World k's hold region: embarkable, untainted, and a hostile civ in reach by land (<= 20 days) of the hold as founded
 *  (its liege and wars as foundColony sets them), in hash32(k, rx, ry, 'c1bot') order. At most `tries` foundings. */
export async function pickRegion(wseed, tries = 40) {
  const [{ idx, isEmbarkable }, { hash32 }, { civSources }, { regionOpts }, { realmOf, runBot4Realm }] = await Promise.all([
    import('../js/game/realm/query.js'), import('../js/game/core/rand.js'),
    import('../js/game/threat/arrivals.js'), import('../js/game/realm/region.js'), import('./colonybot.mjs')]);
  const R = await realmOf(wseed, true, GV), regs = [];
  for (let ry = 0; ry < R.n; ry++) for (let rx = 0; rx < R.n; rx++) { const i = idx(R, rx, ry); if (isEmbarkable(R, i) && !R.fields.taint[i]) regs.push({ rx, ry, k: hash32(wseed, rx, ry, 'c1bot') >>> 0 }); }
  regs.sort((a, b) => a.k - b.k || a.rx - b.rx || a.ry - b.ry);
  for (const g of regs.slice(0, tries)) {
    // the hold as the bot founds and plays it for a day (the first day sets the hold's standing and so its liege)
    const r = await runBot4Realm({ wseed, rx: g.rx, ry: g.ry, days: 1, record: true, gv: GV, arrivals: true });
    const h = civSources(r.s, R).filter((x) => x.land && x.days <= 20 && x.hostile);
    if (h.length) return { rx: g.rx, ry: g.ry, biome: regionOpts(R, g.rx, g.ry).biome, sources: h.map((x) => ({ civ: x.civ, kind: x.kind, days: x.days, full: x.full })) };
  }
  return null;
}

// ---- the road rumour (request H-1 to know.js; emulated here until it lands) ----------------------------------------
/** Request H-1 (EMBERCROWN-CITY.md 1.2, C1.8 finding): word travels the roads. When a carrier leaves, every living
 *  civ with a site within ROAD_RUMOUR.reach travel days of the hold hears the report ROAD_RUMOUR.lag seasons later
 *  (s.st.knowQ, as allies do), so a hostile civ can come to know of the hold without trading with it. Without it no
 *  hostile civ ever holds a report (only traders and their allies do) and no host is ever sent (the C1.8 trial: 0
 *  hosts in 4 x 120 days on Steadfast and Hard). While know.js exports no ROAD_RUMOUR the soak emulates it here. */
export const ROAD_RUMOUR_EMU = Object.freeze({ reach: 20, lag: 2 });
async function rumourEmulator(s) {
  const K = await import('../js/game/threat/know.js');
  if (K.ROAD_RUMOUR) return null;   // the rule has landed: nothing to emulate
  const [{ travelField }, { realmSites }, { TICKS_PER_DAY }] = await Promise.all([import('../js/game/colony/caravans.js'), import('../js/game/threat/causes.js'), import('../js/game/core/time.js')]);
  const last = {};
  return (st) => {
    if (!K.knowLive(st) || !st.st.know || !st.rt.realm) return;
    const R = st.rt.realm, today = Math.floor(st.tick / TICKS_PER_DAY);
    for (const key of Object.keys(st.st.know)) {
      const rep = st.st.know[key];
      if (!Array.isArray(rep) || last[key] === rep[K.REPORT.day]) continue;
      last[key] = rep[K.REPORT.day];
      if (rep[K.REPORT.day] !== today) continue;   // a rumour copied at the season turn, not a carrier leaving
      const tf = travelField(R, st.realm.rx, st.realm.ry, ROAD_RUMOUR_EMU.reach), heard = new Set();
      for (const x of realmSites(st, R)) if (x.civ !== null && String(x.civ) !== key && tf[x.y * R.n + x.x] <= ROAD_RUMOUR_EMU.reach) heard.add(x.civ);
      if (!Array.isArray(st.st.knowQ)) st.st.knowQ = [];
      const due = K.seasonIndex(st.tick) + ROAD_RUMOUR_EMU.lag;
      for (const c of [...heard].sort((a, b) => a - b)) st.st.knowQ.push([due, String(c), rep.slice()]);
    }
  };
}

// ---- one run (in this process) -----------------------------------------------------------------------------------
export async function runOne({ seed, difficulty, days, region = null }) {
  const [{ runBot4Realm }, { TICKS_PER_DAY, TICKS_PER_HOUR }, { incidentDef, isHostile }, { reportOf, REPORT }, { computeWealth }, { HORDE_INCIDENTS }, { DIFFICULTY, arrivalRow }, { threatPoints }] = await Promise.all([
    import('./colonybot.mjs'), import('../js/game/core/time.js'), import('../js/game/threat/incidents.js'), import('../js/game/threat/know.js'),
    import('../js/game/colony/wealth.js'), import('../js/game/threat/causes.js'), import('../js/data/arrivals.js'), import('../js/game/threat/raidplan.js')]);
  const reg = region || await pickRegion(seed);
  if (!reg) return { seed, difficulty, days, failed: 'no region with a hostile civ in reach' };
  let peak = 0;
  const seen = new Map(), alive = {}, horde = new Set(HORDE_INCIDENTS);
  let t0 = null, omens = 0, hordes = 0, n = (R) => R.n;
  const dayOf = (s, t) => +((t - t0) / TICKS_PER_DAY).toFixed(2);
  let emu;
  const onTick = (s) => {
    if (t0 === null) t0 = s.tick - 1;
    if (s.tick % TICKS_PER_HOUR) return;
    if (emu) emu(s);
    for (const e of s.st.queue) {
      if (e.stage === 'omen') omens++;
      if (seen.has(e.id)) continue;
      if (horde.has(e.inc)) hordes++;
      const def = incidentDef(e.inc), host = CIV_HOSTS.has(e.host) ? e.host : null, party = e.host || null, rep = host && e.src ? reportOf(s, e.src[0]) : null;
      const R = s.rt.realm, hold = R && s.realm ? s.realm.ry * n(R) + s.realm.rx : -1;
      const pathOk = !host ? null : !!(Array.isArray(e.path) && e.path.length >= 2 && Number.isInteger(e.path[0]) && e.path[e.path.length - 1] === hold
        && e.src && e.src[1] !== null && e.side && e.arriveTick > e.depart && Number.isFinite(e.arriveTick));
      // the budget before the levy cap (arrivals.js launchHost: threatPoints of the report x the row's sizePct)
      const want = rep ? Math.max(1, Math.floor((threatPoints(s, { wealth: rep[REPORT.wealth], able: rep[REPORT.people], difficultyPct: DIFFICULTY[difficulty].hostPct }) * arrivalRow(host).sizePct) / 100)) : null;
      seen.set(e.id, { id: e.id, want, capped: want !== null && e.pts !== undefined && e.pts < want, inc: e.inc, host, party, hostile: !!(def && isHostile(def)), pts: e.pts ?? null, src: e.src || null, side: e.side || null,
        pathLen: Array.isArray(e.path) ? e.path.length : 0, pathOk, rules: e.rules || null, why: e.why || null,
        planned: dayOf(s, s.tick), depart: e.depart !== undefined ? dayOf(s, e.depart) : null, seenAt: dayOf(s, e.warnTick), arrive: dayOf(s, e.arriveTick),
        known: rep ? rep[REPORT.wealth] : null, knownPeople: rep ? rep[REPORT.people] : null, wealth: host ? computeWealth(s).total : null });
    }
  };
  const onDay = (s, d, row) => {
    if (d <= C18.checkDay) peak = Math.max(peak, row.alive);
    if (d === C18.checkDay || d === days) alive[d] = row.alive;
    if (has('--progress') && d % 25 === 0) process.stderr.write(`  [${difficulty} ${seed}] day ${d}: ${row.alive}/${row.total} alive, ${[...seen.values()].filter((x) => x.host).length} hosts\n`);
  };
  emu = await rumourEmulator();
  const r = await runBot4Realm({ wseed: seed, rx: reg.rx, ry: reg.ry, days, record: true, difficulty, gv: GV, arrivals: true, onTick, onDay });
  const s = r.s, end = r.metrics.series.length ? r.metrics.series[r.metrics.series.length - 1] : null;
  const errors = r.metrics.checks.filter((c) => !c.ok && !c.info && !c.na && /exception|state valid/.test(c.name)).map((c) => `${c.name}: ${c.detail}`);
  return {
    seed, difficulty, days, region: reg, rumourEmulated: !!emu, hash: r.hash, ms: r.ms, errors, fallen: s.colony.fallen === true,
    alive: { ...alive, end: end ? end.alive : null }, peak120: peak, total: end ? end.total : null, hostPct: DIFFICULTY[difficulty].hostPct,
    entries: [...seen.values()], omens, hordes, ladder: s.st.civ || null, know: s.st.know || null, waves: s.st.waves | 0,
    deathCauses: r.metrics.deathCauses || {},
  };
}

// ---- judging ------------------------------------------------------------------------------------------------------
export function judge(results, w7) {
  const checks = [], by = (d) => results.filter((r) => r.difficulty === d && !r.failed);
  const hostsOf = (r) => r.entries.filter((e) => e.host);
  // 1. Steadfast: nothing hostile before day 10
  const sf = by('steadfast'), early = [];
  for (const r of sf) for (const e of r.entries) if (e.hostile && e.arrive < C18.noHostBefore) early.push(`seed ${r.seed} ${e.inc} day ${e.arrive}`);
  checks.push({ name: `Steadfast, untainted region: no hostile arrival before day ${C18.noHostBefore}`, ok: sf.length > 0 && !early.length,
    detail: `${sf.length} runs; first hostile arrival by seed: ${sf.map((r) => { const h = r.entries.filter((e) => e.hostile).map((e) => e.arrive); return h.length ? Math.min(...h) : 'none'; }).join(', ')}${early.length ? '; EARLY ' + early.join('; ') : ''}` });
  // (R1, info) a first hostile arrival by day 40 in a non-remote region
  const firsts = results.filter((r) => !r.failed).map((r) => { const h = r.entries.filter((e) => e.hostile).map((e) => e.arrive); return h.length ? Math.min(...h) : null; });
  checks.push({ name: `(info, R1) a first hostile arrival by day ${C18.firstBy}`, ok: true, info: true, detail: `${firsts.filter((x) => x !== null && x <= C18.firstBy).length}/${firsts.length} runs` });
  // 2. Warden survival against w7.json
  const wd = by('warden'), ref = w7 && w7.summary && w7.summary.survival;
  if (ref) {
    const at = wd.map((r) => r.alive[C18.checkDay] ?? 0), seedsAlive = at.filter((x) => x > 0).length, mean = at.length ? at.reduce((a, b) => a + b, 0) / at.length : 0;
    const refShare = ref.seedsAlive / ref.of, share = wd.length ? seedsAlive / wd.length : 0, tol = C18.survivalPct / 100;
    // as the W5.9 and W6 soaks read it: no more than 10 % worse (seeds standing and the mean alive at the check day)
    const ok = wd.length > 0 && share >= refShare * (1 - tol) && mean >= ref.aliveMean * (1 - tol);
    checks.push({ name: `survival on Warden within ${C18.survivalPct} % of w7.json (day ${C18.checkDay})`, ok,
      detail: `${seedsAlive}/${wd.length} alive, mean ${mean.toFixed(1)} (w7: ${ref.seedsAlive}/${ref.of}, mean ${ref.aliveMean}); at the end ${wd.map((r) => r.alive.end).join(', ')}` });
  } else checks.push({ name: 'survival on Warden within 10 % of w7.json', ok: false, detail: 'tools/out/w7.json has no summary.survival' });
  // (info) the share of the people a hold had that still live at the check day: deaths, apart from how fast it grew
  if (ref && ref.peakMean) {
    const kept = wd.filter((r) => r.peak120).map((r) => (r.alive[C18.checkDay] ?? 0) / r.peak120);
    checks.push({ name: `(info) Warden: alive at day ${C18.checkDay} over the peak so far`, ok: true, info: true,
      detail: `${kept.length ? (kept.reduce((a, b) => a + b, 0) / kept.length).toFixed(3) : 'n/a'} (w7: ${(ref.aliveMean / ref.peakMean).toFixed(3)}); peaks ${wd.map((r) => r.peak120).join(', ')}` });
  }
  // (info) holds still standing at the end (the oracle reads day 120; a relentless raid cadence shows only later)
  checks.push({ name: '(info) holds standing at the end', ok: true, info: true,
    detail: DIFFS.map((d) => { const R = by(d); return `${d} ${R.filter((r) => (r.alive.end | 0) > 0).length}/${R.length}`; }).join(', ') });
  // 3. budgets track known wealth
  const rhoRows = [];
  for (const d of DIFFS) {
    const H = by(d).flatMap(hostsOf).filter((e) => e.known !== null);
    const rho = spearman(H.map((e) => e.pts), H.map((e) => e.known));
    rhoRows.push({ d, n: H.length, rho, ok: H.length < C18.minHosts || (rho !== null && rho >= C18.rho) });
  }
  const all = results.filter((r) => !r.failed).flatMap((r) => hostsOf(r).filter((e) => e.known !== null).map((e) => ({ p: e.pts / r.hostPct, k: e.known })));
  const rhoAll = spearman(all.map((e) => e.p), all.map((e) => e.k));
  checks.push({ name: `host budget tracks known wealth (Spearman >= ${C18.rho})`, ok: all.length >= C18.minHosts && rhoAll !== null && rhoAll >= C18.rho && rhoRows.every((x) => x.ok),
    detail: `all ${all.length} hosts rho ${rhoAll}; ${rhoRows.map((x) => `${x.d} ${x.n} hosts rho ${x.rho}`).join(', ')}` });
  // (info) the same before the levy cap, and how often the levy (ladder.js LADDER.levyPer x size^2) is what set the budget
  const allW = results.filter((r) => !r.failed).flatMap((r) => hostsOf(r).filter((e) => e.known !== null && e.want !== null && e.want !== undefined).map((e) => ({ p: e.want / r.hostPct, k: e.known, c: e.capped })));
  checks.push({ name: '(info) budget before the levy cap tracks known wealth', ok: true, info: true,
    detail: `rho ${spearman(allW.map((e) => e.p), allW.map((e) => e.k))} over ${allW.length} hosts; the levy set ${allW.filter((e) => e.c).length}/${allW.length} budgets` });
  // 4. paths
  const noPath = results.filter((r) => !r.failed).flatMap((r) => hostsOf(r).filter((e) => !e.pathOk).map((e) => `${r.difficulty} ${r.seed} #${e.id} ${e.host}`));
  checks.push({ name: '0 hosts with no path', ok: !noPath.length, detail: `${results.flatMap((r) => (r.failed ? [] : hostsOf(r))).length} hosts${noPath.length ? '; NO PATH ' + noPath.slice(0, 6).join('; ') : ''}` });
  // 5. owner decision, and the runs themselves
  const ghosts = results.filter((r) => !r.failed && (r.omens || r.hordes)).map((r) => `${r.difficulty} ${r.seed}: ${r.omens} omen-hours, ${r.hordes} hordes`);
  checks.push({ name: 'no Hollow horde and no omen (owner decision)', ok: !ghosts.length, detail: ghosts.length ? ghosts.join('; ') : 'none seen' });
  const bad = results.filter((r) => r.failed || r.errors.length).map((r) => `${r.difficulty} ${r.seed}: ${r.failed || r.errors.join('; ')}`);
  checks.push({ name: 'every run played through clean', ok: !bad.length, detail: bad.length ? bad.join('; ') : `${results.length} runs` });
  return { pass: checks.every((c) => c.ok || c.info), checks };
}

/** The pacing table: per difficulty, hosts by kind, first host day, budgets, peaceful arrivals, alive. */
export function pacing(results) {
  const rows = [];
  for (const d of DIFFS) {
    const R = results.filter((r) => r.difficulty === d && !r.failed);
    if (!R.length) continue;
    const H = R.flatMap((r) => r.entries.filter((e) => e.host)), kinds = {};
    for (const e of H) kinds[e.host] = (kinds[e.host] || 0) + 1;
    const inc = {};
    for (const e of R.flatMap((r) => r.entries)) inc[e.inc] = (inc[e.inc] || 0) + 1;
    const firstHost = R.map((r) => { const h = r.entries.filter((e) => e.host).map((e) => e.arrive); return h.length ? Math.min(...h) : null; });
    rows.push({ difficulty: d, runs: R.length, hosts: H.length, kinds, firstHost, ptsMedian: H.length ? H.map((e) => e.pts).sort((a, b) => a - b)[H.length >> 1] : null,
      knownMedian: H.length ? H.map((e) => e.known).sort((a, b) => a - b)[H.length >> 1] : null, wantMedian: H.length ? H.map((e) => e.want ?? 0).sort((a, b) => a - b)[H.length >> 1] : null, levyCapped: H.filter((e) => e.capped).length, incidents: inc,
      alive120: R.map((r) => r.alive[C18.checkDay] ?? null), aliveEnd: R.map((r) => r.alive.end), waves: R.map((r) => r.waves) });
  }
  return rows;
}

function print(results, verdict) {
  const emu = results.filter((r) => r.rumourEmulated).length;
  if (emu) console.log(`NOTE: ${emu}/${results.length} runs emulate request H-1 (the road rumour, ROAD_RUMOUR_EMU ${JSON.stringify(ROAD_RUMOUR_EMU)}): know.js has no ROAD_RUMOUR yet`);
  for (const p of pacing(results)) {
    console.log(`${p.difficulty}: ${p.runs} runs, ${p.hosts} hosts ${JSON.stringify(p.kinds)}, first host day ${p.firstHost.join(', ')}; budget median ${p.ptsMedian} (before the levy ${p.wantMedian}; levy-capped ${p.levyCapped}/${p.hosts}), known wealth median ${p.knownMedian}; alive d${C18.checkDay} ${p.alive120.join(', ')}, end ${p.aliveEnd.join(', ')}; waves ${p.waves.join(', ')}`);
    console.log(`  incidents ${JSON.stringify(p.incidents)}`);
  }
  for (const c of verdict.checks) console.log(`  ${c.ok ? (c.info ? 'info' : 'ok  ') : 'FAIL'} ${c.name}: ${c.detail}`);
}

// ---- the pool -----------------------------------------------------------------------------------------------------
async function pool(specs, jobs) {
  mkdirSync(OUT, { recursive: true });
  const res = new Array(specs.length);
  let next = 0;
  const one = (k) => new Promise((done) => {
    const sp = specs[k], file = join(OUT, `run-${sp.difficulty}-${sp.seed}-${sp.days}.json`);
    const ch = spawn(process.execPath, [fileURLToPath(import.meta.url), '--one', `--spec=${JSON.stringify(sp)}`, `--out=${file}`, ...(has('--progress') ? ['--progress'] : [])], { stdio: ['ignore', 'inherit', 'inherit'], cwd: ROOT });
    ch.on('exit', (code) => {
      try { res[k] = JSON.parse(readFileSync(file, 'utf8')); } catch (_) { res[k] = { ...sp, failed: `child exit ${code}`, entries: [], errors: [], alive: {} }; }
      process.stderr.write(`  [arrivals] ${specs.filter((_, i) => res[i]).length}/${specs.length} done (${sp.difficulty} ${sp.seed})\n`);
      done();
    });
  });
  const worker = async () => { while (next < specs.length) await one(next++); };
  await Promise.all(Array.from({ length: Math.max(1, jobs) }, worker));
  return res;
}

// ---- CLI ----------------------------------------------------------------------------------------------------------
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (has('--one')) {
    const sp = JSON.parse(arg('spec', '{}'));
    let r;
    try { r = await runOne(sp); } catch (e) { r = { ...sp, failed: String(e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e), entries: [], errors: [], alive: {} }; }
    writeFileSync(arg('out', join(OUT, 'one.json')), JSON.stringify(r));
    process.exit(0);
  }
  const w7File = join(HERE, 'out', 'w7.json'), w7 = existsSync(w7File) ? JSON.parse(readFileSync(w7File, 'utf8')) : null;
  let results, meta;
  const t0 = Date.now();
  if (arg('from', null)) ({ results, ...meta } = JSON.parse(readFileSync(arg('from', null), 'utf8')));
  else {
    const seeds = parseSeeds(arg('seeds', '1-5')), days = +arg('days', 300), diffs = arg('difficulties', DIFFS.join(',')).split(',');
    const regions = {};
    for (const seed of seeds) { regions[seed] = await pickRegion(seed); process.stderr.write(`  [arrivals] world ${seed}: region ${JSON.stringify(regions[seed])}\n`); }
    const specs = [];
    for (const d of diffs) for (const seed of seeds) specs.push({ seed, difficulty: d, days, region: regions[seed] });
    results = await pool(specs, +arg('jobs', 4));
    meta = { seeds, days, difficulties: diffs, gv: GV };
  }
  const verdict = judge(results, w7);
  print(results, verdict);
  const out = arg('out', join(HERE, 'out', 'arrivals-c1.json'));
  if (!arg('from', null)) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ what: 'C1.8: the arrivals soak (bot v4 on realm holds under the arrivals rules, gv 2 worlds)', date: new Date().toISOString().slice(0, 10), ...meta, pass: verdict.pass, checks: verdict.checks, pacing: pacing(results), results }, null, 1));
  }
  console.log(`arrivals-report [${results.length} runs, ${((Date.now() - t0) / 60000).toFixed(1)} min]${verdict.pass ? ' - PASS' : ' - FAIL'}`);
  process.exit(verdict.pass ? 0 : 1);
}
