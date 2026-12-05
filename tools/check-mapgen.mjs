// The mapgen determinism lint (EMBERCROWN-FORTRESS.md 2.2; Stage Z1 step E10, in the gate).
//   node tools/check-mapgen.mjs [--json] [--sizes=160,192]
// --sizes (C2.7; EMBERCROWN-CITY.md 3.1): after the lint, found one real region of each of the 12 embarkable biomes at
// each listed hold width (w x w x 20, surface 14) three times through mapgen3 generateWorld3Chunked: the guarantees pass, the
// runs hash the same, and no step is over 50 ms (each step's fastest of the three runs, desktop, after a warm-up).
// The world generators must give the same world on every engine (the pristine regeneration fallback, 5.1, and
// the Node / WebKit equality test), so their files may use only + - * / (exact under IEEE 754), integer ops,
// the repo's sinX and table lookups. Flagged in code (comments and strings are skipped):
//   Math.sin cos tan asin acos atan atan2 sinh cosh tanh exp expm1 pow log log2 log10 log1p sqrt cbrt hypot
//   fround random; the ** operator; Date and performance (wall-clock); Intl and toLocale* (locale).
// Files: js/game/world/mapgen*.js, js/data/worldgen.js and (W2.1) every file of js/game/realm/ and js/data/realm/. The D = 1 generator left the shipped game in Z2 (now
// tools/lib/mapgen1.js, tools and tests only; its hillPass Math.sqrt is correctly rounded by IEEE 754), so there
// are no allowances: the 3D generator compares squares instead.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BANNED = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sinh', 'cosh', 'tanh', 'exp', 'expm1', 'pow', 'log', 'log2', 'log10', 'log1p', 'sqrt', 'cbrt', 'hypot', 'fround', 'random'];
const ALLOW = {};   // none: the D = 1 generator (and its Math.sqrt) moved to tools/lib/mapgen1.js, out of the shipped game

/** Source with comments, strings and template literal text blanked (newlines kept, so line numbers hold). */
export function codeOnly(src) {
  let out = '', i = 0;
  const n = src.length;
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { let j = src.indexOf('\n', i); if (j < 0) j = n; out += blank(src.slice(i, j)); i = j; continue; }
    if (c === '/' && d === '*') { let j = src.indexOf('*/', i + 2); j = j < 0 ? n : j + 2; out += blank(src.slice(i, j)); i = j; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < n && src[j] !== c) { if (src[j] === '\\') j++; j++; }
      out += c + blank(src.slice(i + 1, j)) + (j < n ? c : ''); i = j + 1; continue;
    }
    out += c; i++;
  }
  return out;
}

/** Findings for one file's source: [{ line, what }]. */
export function lintSource(src, rel = '') {
  const code = codeOnly(src), lines = code.split('\n'), out = [], allow = { ...(ALLOW[rel] || {}) };
  const re = new RegExp(`\\bMath\\s*\\.\\s*(${BANNED.join('|')})\\b|\\*\\*|\\b(Date|performance|Intl)\\b|\\.toLocale\\w*`, 'g');
  lines.forEach((ln, k) => {
    for (const m of ln.matchAll(re)) {
      const what = m[1] ? `Math.${m[1]}` : m[0];
      if (allow[what] > 0) { allow[what]--; continue; }
      out.push({ line: k + 1, what });
    }
  });
  return out;
}

export function lintAll() {
  const files = readdirSync(join(ROOT, 'js/game/world')).filter((f) => /^mapgen.*\.js$/.test(f)).map((f) => `js/game/world/${f}`).concat(['js/data/worldgen.js']);
  // the realm generators and their tables (EMBERCROWN-WORLD.md 1.2, W2.1): every file of js/game/realm/ and js/data/realm/
  for (const dir of ['js/game/realm', 'js/data/realm']) {
    if (existsSync(join(ROOT, dir))) files.push(...readdirSync(join(ROOT, dir)).filter((f) => f.endsWith('.js')).sort().map((f) => `${dir}/${f}`));
  }
  const findings = [];
  for (const rel of files) for (const f of lintSource(readFileSync(join(ROOT, rel), 'utf8'), rel)) findings.push({ file: rel, ...f });
  return { files, findings };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { files, findings } = lintAll();
  if (process.argv.includes('--json')) console.log(JSON.stringify({ files, findings }));
  for (const f of findings) console.log(`${f.file}:${f.line}: ${f.what} (inexact or non-deterministic in a world generator)`);
  console.log(`check-mapgen: ${findings.length ? 'FAIL' : 'OK'} - ${files.length} files, ${findings.length} findings`);
  const arg = process.argv.find((a) => a.startsWith('--sizes='));
  const bad = arg ? await checkSizes(arg.slice(8).split(',').map((x) => parseInt(x, 10)).filter((x) => x > 0)) : 0;
  process.exit(findings.length || bad ? 1 : 0);
}

/** The --sizes check: the number of failures (printed). */
async function checkSizes(widths) {
  const [{ createColony, stateHash }, { installSim }, { TER }, { generateWorld3Chunked, checkGuarantees }, { REALM_BIOMES }, { buildRealm }, { regionOpts, holdSeed }] = await Promise.all([
    import('../js/game/core/state.js'), import('../js/game/core/setup.js'), import('../js/game/core/grid.js'), import('../js/game/world/mapgen3.js'),
    import('../js/data/realm/biomes.js'), import('../js/game/realm/gen.js'), import('../js/game/realm/region.js')]);
  installSim({ stage: '3' });
  const biomes = REALM_BIOMES.filter((b) => b.embark).map((b) => b.id), pick = new Map();
  for (let ws = 1; ws <= 8 && pick.size < biomes.length; ws++) {
    const realm = buildRealm({ seed: ws });
    for (let i = 0; i < realm.n * realm.n; i++) {
      const b = REALM_BIOMES[realm.fields.biome[i]].id;
      if ((realm.fields.flow[i] & 0x80) && !pick.has(b)) pick.set(b, [realm, i % realm.n, (i / realm.n) | 0, ws]);
    }
  }
  let bad = 0;
  {   // one warm-up world (the JIT), not measured
    const [realm, rx, ry] = pick.values().next().value, s = createColony(holdSeed(realm, rx, ry), { w: 128, h: 128, d: 20, zS: 14, terrain: TER.AIR });
    const job = generateWorld3Chunked(s, { region: regionOpts(realm, rx, ry) });
    while (!job.step().done);
  }
  for (const w of widths) {
    let maxMs = 0, n = 0;
    for (const b of biomes) {
      if (!pick.has(b)) { console.log(`check-mapgen --sizes ${w}: no region of ${b}`); bad++; continue; }
      const [realm, rx, ry, ws] = pick.get(b), region = regionOpts(realm, rx, ry), seed = holdSeed(realm, rx, ry), runs = [];
      for (let k = 0; k < 3; k++) {
        const s = createColony(seed, { w, h: w, d: 20, zS: 14, terrain: TER.AIR }), job = generateWorld3Chunked(s, { region }), ms = [];
        let r;
        do { const t0 = performance.now(); r = job.step(); ms.push(performance.now() - t0); } while (!r.done);
        runs.push({ s, info: r.info, ms, hash: stateHash(s) });
      }
      const step = Math.max(...runs[0].ms.map((v, j) => Math.min(v, runs[1].ms[j], runs[2].ms[j])));
      maxMs = Math.max(maxMs, step);
      const where = `${w} ${b} (realm ${ws}: ${rx}, ${ry})`, fails = checkGuarantees(runs[0].s.L, runs[0].info);
      if (fails.length) { console.log(`check-mapgen --sizes ${where}: ${fails.join('; ')}`); bad++; }
      if (runs.some((x) => x.hash !== runs[0].hash)) { console.log(`check-mapgen --sizes ${where}: the runs differ`); bad++; }
      if (step > 50) { console.log(`check-mapgen --sizes ${where}: a step takes ${step.toFixed(1)} ms (over 50)`); bad++; }
      n++;
    }
    console.log(`check-mapgen --sizes ${w}: ${n} biomes, slowest step ${maxMs.toFixed(1)} ms`);
  }
  console.log(`check-mapgen --sizes: ${bad ? 'FAIL' : 'OK'} - ${bad} problems`);
  return bad;
}
