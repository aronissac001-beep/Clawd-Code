// The gate (doc 14.4): runs every check that exists at the given stage. Must pass on every merge.
//   node tools/gate.mjs [--stage=0|1a|1b|2|2.9|z1|z2|z3|w0..w7|c1..c10|3 (default 2.9)] [--no-browser] [--browser=webkit|chromium] [--strict] [--quick]
//                       [--write-baseline]
//   node tools/gate.mjs --legacy [--stage=wN] [--seeds=1-5] [--days=120] [--jobs=3] [--write-baseline] [--out=<file>]
//     the legacy-hash rule (EMBERCROWN-WORLD.md 12.1): bot v4 on realm-less holds, seeds 1-5, its stateHash at the
//     checkpoint days, and the three W0 fixtures (tools/fixtures/v4-z3-*) continued 2 days, against the latest
//     tools/out/baseline-wK.json (K <= the stage); --write-baseline writes tools/out/baseline-<stage>.json instead (the
//     W0 gate after W0.5, and each re-baselining step: W4.8, W5.1, W5.9). It also writes the bot report (survival, tier
//     and rank days, idle share, haul latency, tick p95) to --out (default tools/out/gate/legacy.json); W0.1 wrote
//     tools/out/w0.json with --report-only --out=tools/out/w0.json on HEAD (--report-only: no baseline read or written).
//   Stage w2 adds the realm rows (W2.9): the realm determinism scene and bot v4 in 12 biomes x 5 world regions x 60 days
//     (colonybot.mjs --biomes=all, its "Stage W2" header), written to tools/out/colonybot/w2.json.
//   Stage w4 adds the peoples rows (W4.8): PEOPLES2 on, the rig and band sheet checks, the W0 fixtures continued 10 days
//     under PEOPLES2 (colonybot.mjs --w4-fixtures) and the start rows (--w4: 8 starts x 5 holds x 60 days in their
//     best-fit biomes), written to tools/out/colonybot/w4.json; from w4 the legacy run plays under PEOPLES2 and holds to
//     tools/out/baseline-w4.json (the W4.8 re-baseline).
//   Stage w5 adds the atmosphere rows (W5.9): CLIMATE2 and AIR on, the 6.8 budgets (bench --scene=climate,air,atmosframe:
//     the climate step per tick, the air step, the director per frame and its 0 allocations; render-check atmos-dawn,
//     atmos-dusk, atmos, atmos-life, atmos-deep and atmos-total: each layer's rows, and the whole atmosphere <= 1.5 ms p95
//     in the worst weather inside the 8 ms render p95 with 0 bytes a frame), the overlays and forecast phone flows, and
//     survival within 10 % of W4 (the legacy bot under CLIMATE2 and AIR against W4_REF); from w5 the legacy run plays with
//     the climate and the air open and holds to tools/out/baseline-w5.json (the W5.9 re-baseline).
//   Stage w6 adds the W6 soak (W6.7): bot v4 in 5 realm holds (the W3 soak's regions) x 300 days with every system and
//     the W6 content (`node tools/gate.mjs --w6-soak`, written to tools/out/colonybot/w6.json): survival within 10 % of
//     W5_REF (the same soak on the W5 gate tree, --ref), save < 150 KB at day 300, tick p95 < 1.2 ms.
//   Stage w3 adds the history rows (W3.10): HISTORY on, the season-tick bench, the Annals and World phone flows, the three
//     v4 fixtures migrated into a world (colonybot.mjs --w3-fixtures) and the realm soak (--w3-soak: 5 world seeds x 120
//     days with history against the same regions without it), written to tools/out/colonybot/w3.json.
// Exit 0 when every enforced check passes. A browser check whose browser is not installed reports
// UNAVAILABLE (a failure with --strict); --browser=chromium runs the browser checks in Chromium as
// a stand-in for WebKit (reported as such). Checks that start at a later stage are listed as
// "later"; checks not yet enforced at this stage run as INFO (their result never fails the gate).
import { spawnSync, spawn } from 'node:child_process';
import { existsSync, unlinkSync, mkdirSync, openSync, closeSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.split('=')[1] : d; };
const has = (f) => process.argv.includes(f);
// W0-W7 (EMBERCROWN-WORLD.md 12.1, G31) come after Z3
// C1-C10 (EMBERCROWN-CITY.md 12.1, H33; step C1.1) come after W7; T (docs/TAVERN.md 7, the tavern; T.6) after C2
const STAGES = ['0', '1a', '1b', '2', '2.9', 'z1', 'z2', 'z3', 'w0', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'c1', 'c2', 't', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'c10', /* ---- v0.8 W1-SHIP ---- */ 'v08', /* ---- v0.8 W2-SHIP ---- */ 'v081', /* ---- v0.8 W3-SHIP ---- */ 'v082', /* ---- v0.8 W4-SHIP ---- */ 'v083', /* ---- v0.8 WRK ---- */ 'v084', /* ---- v0.8.5 (bug fixes and balance) ---- */ 'v085', /* ---- v0.8.6 W6-SHIP (lamps, bridges and talk) ---- */ 'v086', /* ---- v0.9.0 W7-SHIP (fish, engravings and finished corners) ---- */ 'v090', /* ---- v0.9.2 (long-play fixes) ---- */ 'v092', /* ---- v0.9.3 W8-SHIP (growing up, the turning year, guests with tales) ---- */ 'v093', /* ---- v0.9.4 W9-SHIP (steel, craft, coin and ambition) ---- */ 'v094', /* ---- v0.9.7 W10-SHIP (air, water and warmth you can read and steer) ---- */ 'v097', /* ---- v0.9.8 (ores you can find and recognise, rebuilding, fewer fires) ---- */ 'v098', /* ---- v0.10.0 W11-SHIP (knowledge: learn by doing, from people, foes and books) ---- */ 'v0100', /* ---- v0.10.1 W12-SHIP (mechanisms: early machines, sensors, wires you can see) ---- */ 'v0101', /* ---- v0.10.2 W13-SHIP (air, water and steam: pressure, pipes and gases) ---- */ 'v0102', /* ---- v0.10.3 W14-SHIP (alchemy: mixtures, flasks, coated shots and siege vessels) ---- */ 'v0103', /* ---- v0.11.0 W15-SHIP (the modern age) ---- */ 'v0110', '3'];
const stage = arg('stage', '2.9');    // the current stage (14.8; EMBERCROWN-FORTRESS.md 8.2); pass --stage=2, 1b, 1a or 0 for the earlier sets
if (!STAGES.includes(stage)) { console.error(`gate: unknown stage ${stage} (${STAGES.join(', ')})`); process.exit(2); }
const atLeast = (s) => STAGES.indexOf(stage) >= STAGES.indexOf(s);
// Stage 2.9 ships on the Stage 2 engine: tools that take a sim stage get '2'
const simStage = stage === '2.9' || stage === 't' || /^[zwc]\d+$/.test(stage) ? '2' : stage;
const browser = arg('browser', 'webkit');
const noBrowser = has('--no-browser');
const strict = has('--strict');
// --quick (Stage 2): the v2 bot for 30 days and no soak, for a fast local check; a merge runs the full set
const quick = has('--quick');

// Determinism runs the Stage 0 stub fixture in Stage 0, and the real sim from Stage 1a (A's slice log
// and the colony bot v0's log); from Stage 1b also the 'raid' scene (bot v1 through the first night,
// with saves at Sighted and with hostiles in melee). Bot: v0 for 5 days in Stage 1a, v1 for 10 days
// from Stage 1b (14.6, 14.7).
// From Stage 2 also 'raid2': bot v2 (the Stage 2 policy, every Stage 2 system) through day 8 on seed 1, with
// saves mid-raid. Stage 2 adds the v2 bot (100 days on seeds 1-5, four at a time), the 300-day soak and the
// balance report (14.4, 14.8 J); v1 keeps running its 1b targets as a regression check.
// Stage Z1 (EMBERCROWN-FORTRESS.md 8.3 E12): also 'fortress': bot v3 on a 128 x 128 x 20 fortress through day 8, saves (EC3) mid-raid.
const detScenes = atLeast('z1') ? 'slice,bot,raid,raid2,fortress' : atLeast('2') ? 'slice,bot,raid,raid2' : atLeast('1b') ? 'slice,bot,raid' : atLeast('1a') ? 'slice,bot' : 'stub';
const OUT = 'tools/out/colonybot';
const v2Days = quick ? 30 : 100;
const botDays = atLeast('1b') ? 10 : 5;
// C4.7 oracle (EMBERCROWN-CITY.md 12.5): bot v4 with the Crown research policy knows >= 4 Crown techs by day 200 on seed 3
const C4_ROWS = Object.freeze({ seed: 3, days: 200, crown: 4 });
// C5.6 oracle (EMBERCROWN-CITY.md 12.6): bot v4 with the city building policy (colonybot.mjs CITY_PLAN) on seeds 1-5 reaches
// at least 3 different primary types by day 300
const C5_ROWS = Object.freeze({ seeds: '1-5', days: 300, types: 3 });
// C6.8 oracle (EMBERCROWN-CITY.md 12.7): the 2.2 targets with pacts live (the 20-year realm runs: vassals.test.mjs, 50 seeds),
// and the pacts soak: bot v4 with the diplomacy policy (colonybot.mjs makePactsBot) in realm holds, every hold keeps a pact
// record and its NPC vassal rows, at most one site changes owner per 2 years (40 days a year) within 12 regions of the hold
const C6_ROWS = Object.freeze({ seeds: '1-3', days: 120, near: 12, perYears: 2 });
// C8.8 oracle (EMBERCROWN-CITY.md 12.9): bot v4 (the legacy seed's game) with the Crown and power policies (colonybot.mjs
// makeCrownBot, makePowerBot) builds a powered forge (world/power.js benchPower: in a network, bonus > 0) by day 250 on seed 3.
// The yard scene checks the policy itself: the same game to day yardAt, the three techs granted (the era opened by hand),
// then a powered forge within yardDays
const C8_ROWS = Object.freeze({ seed: 3, days: 250, yardSeed: 1, yardAt: 60, yardDays: 30 });   // yard on seed 1: seed 3 is the legacy run's collapse seed since c5 (2 alive at day 120)
// C9.7 oracle (EMBERCROWN-CITY.md 11, 12.10): budgets hold with 1,000 power parts. The 10.4 hold (tools/fixtures/v6-c2-pop150.ecsave,
// 150 people) gains `nets` drive lines on its top level (a windmill, an axle run, a gearbox, a hoist, a trip hammer: POWER_MAX
// parts in all); oracle: the network rebuild (world/power.js markPowerDirty + powerNets, warm median of `reps`) < rebuildMs
// (the 11 desktop gate; the phone budget is 1 ms), and one game day of ticks with the parts holds the 11 hard tick row
// (mean < tickMean, p95 < tickP95, as C2_SOAK). The same day without the parts is played too: the difference is reported
// (most of it is the per-building scans every 1,000 buildings cost, not the networks)
const C9_ROWS = Object.freeze({ parts: 1000, nets: 10, reps: 200, rebuildMs: 0.4, budgetMs: 1, tickMean: 0.8, tickP95: 1.8, fixture: 'v6-c2-pop150' });   // tick rows = C2_SOAK's
const CHECKS = [
  { name: 'Imports', starts: '0', file: 'tools/check-imports.mjs', args: ['--quiet'] },
  // (about 34 min alone since W6.2: the chains oracle plays bot v4 120 days; the 30 min default cut the row off)
  { name: 'Unit tests', starts: '0', node: ['--test', 'tools/tests/**/*.test.mjs'], timeout: 5400000 },
  { name: 'Data', starts: '0', file: 'tools/validate-data.mjs', owner: 'G' },
  // Stage 2.9 (EMBERCROWN-FORTRESS.md 8.2): the four save fixtures (v1-1b-midraid and the three v2-s2 ones made by
  // 078cb71) migrate to state v3 and continue identically after a save and reload; and the removal greps are empty
  { name: 'Save fixtures (v1 + three v2, state v4)', starts: '2.9', node: ['--test', 'tools/tests/fixtures-v2.test.mjs', 'tools/tests/state-v3.test.mjs', 'tools/tests/save-2.test.mjs'] },
  { name: 'Removals (greps)', starts: '2.9', fn: () => removalGreps() },
  { name: 'Determinism (Node)', starts: '0', file: 'tools/determinism.mjs', args: [`--scenes=${detScenes}`] },
  { name: `Determinism (${browser === 'webkit' ? 'WebKit' : browser + ' stand-in'})`, starts: '0', file: 'tools/determinism-webkit.mjs', args: [`--browser=${browser}`, `--scenes=${detScenes}`], browser: true },
  { name: 'Service worker', starts: '1a', file: 'tools/check-sw.mjs', args: noBrowser ? [] : ['--runtime', `--browser=${browser}`], infoBefore: true },
  { name: 'Phone UI', starts: '1a', file: 'tools/ui-phone.mjs', args: [`--browser=${browser}`, ...(atLeast('1a') ? [] : ['--flows=title'])], browser: true, infoBefore: true },
  // Stage 2: every Stage 2 screen at every gate viewport and at 100% and 130% text (14.8 row I)
  { name: 'Phone UI (Stage 2 screens)', starts: '2', file: 'tools/ui-phone2.mjs', args: [`--browser=${browser}`, '--quick'], browser: true },
  // Stage W5 (EMBERCROWN-WORLD.md 12.7, W5.9; 6.8 and 10): the timed atmosphere rows run here, before the Bench, so they
  // share the CPU with nothing but the 300-day soak (the Z3 soak and the rows after it start once the Bench has run)
  { name: 'Bench (climate step, air step, director, W5.9)', starts: 'w5', file: 'tools/bench.mjs', args: ['--scene=climate,air,atmosframe', '--enforce'] },
  { name: 'Render (director and grade, W5.3)', starts: 'w5', file: 'tools/render-check.mjs', args: ['--scene=atmos-dawn,atmos-dusk', `--browser=${browser}`], browser: true },
  { name: 'Render (sky effects, W5.4)', starts: 'w5', file: 'tools/render-check.mjs', args: ['--scene=atmos', `--browser=${browser}`], browser: true },
  { name: 'Render (sway, debris and critters, W5.5)', starts: 'w5', file: 'tools/render-check.mjs', args: ['--scene=atmos-life', `--browser=${browser}`], browser: true },
  { name: 'Render (smoke, steam, shafts, windows, aurora, glow, W5.6)', starts: 'w5', file: 'tools/render-check.mjs', args: ['--scene=atmos-deep', `--browser=${browser}`], browser: true },
  { name: 'Render (atmosphere total, worst weather, W5.9)', starts: 'w5', file: 'tools/render-check.mjs', args: ['--scene=atmos-total', `--browser=${browser}`], browser: true },
  { name: 'Bench', starts: '1a', file: 'tools/bench.mjs', args: atLeast('1a') ? ['--enforce', `--stage=${simStage}`] : [], infoBefore: true },
  { name: atLeast('2') ? 'Colony bot v1 (1b rules)' : 'Colony bot', starts: '1a', file: 'tools/colonybot.mjs', args: ['--seeds=1-5', `--days=${botDays}`, `--stage=${atLeast('1b') ? '1b' : '1a'}`] },
  { name: `Colony bot v2 (${v2Days} days)`, starts: '2', file: 'tools/colonybot.mjs', args: ['--stage=2', '--seeds=1-5', `--days=${v2Days}`, `--jobs=${quick ? 4 : 3}`, `--out=${OUT}/stage2.json`] },
  // Stage 2.9 (S9.7 oracle): survival, tier days and idle share within 10% of the S9.0 baseline (078cb71's own run)
  { name: 'Bot v2 against the S9.0 baseline', starts: '2.9', fn: () => botVsBaseline(), skip: quick ? '--quick' : null },
  // the soak runs for about half an hour: it starts in the background with the gate (one core) and is
  // read here
  { name: 'Soak (300 days)', starts: '2', file: 'tools/colonybot.mjs', args: ['--soak', '--seeds=1', '--days=300', `--out=${OUT}/soak.json`], skip: quick ? '--quick' : null, bg: true, timeout: 3600000 },
  // Stage Z1 (EMBERCROWN-FORTRESS.md 8.3, the Z1 gate): bot v3 on fortresses (item 1), the 3D generator's guarantees on
  // seeds 1-100 (E10), the Z1 bench scenes (E3, E11), the fortress render and level UI (E6, E7)
  // its "one raid fought below the surface" row is info since Z3 (a breach from below now needs a woken seep, Z3.1)
  { name: 'Colony bot v3 (fortress, 30 days)', starts: 'z1', file: 'tools/colonybot.mjs', args: ['--bot=v3', '--seeds=1-5', `--days=${quick ? 10 : 30}`, `--jobs=${quick ? 5 : 3}`, `--out=${OUT}/z1.json`] },
  { name: 'Mapgen3 (seeds 1-100)', starts: 'z1', file: 'tools/check-mapgen.mjs', args: [] },
  { name: 'Bench (Z1 scenes)', starts: 'z1', file: 'tools/bench.mjs', args: ['--scene=maze3d,miners6,hflow', '--stage=2'] },
  { name: 'Render (fortress)', starts: 'z1', file: 'tools/render-check.mjs', args: ['--fortress', `--browser=${browser}`], browser: true },
  { name: 'Phone UI (fortress)', starts: 'z1', file: 'tools/ui-phone.mjs', args: ['--fortress', `--browser=${browser}`], browser: true },
  // Stage Z2 (EMBERCROWN-FORTRESS.md 8.4, the Z2 gate; step Z2.11): bot v4 for 200 days on seeds 1-5 with every Z2
  // row (people, offices, renown and the winch, military, burial, halls and petitions, justice, the Annals), save
  // < 110 KB and tick p95 < 1.0 ms; it runs in the background from the start (about half an hour on 3 cores)
  { name: `Colony bot v4 (fortress, ${quick ? 60 : 200} days)`, starts: 'z2', file: 'tools/colonybot.mjs', args: ['--bot=v4', '--seeds=1-5', `--days=${quick ? 60 : 200}`, '--jobs=2', `--out=${OUT}/z2.json`], bg: true, startAfter: 'Bench', timeout: 5400000, ends: 'z2' },
  // Stage Z3 (EMBERCROWN-FORTRESS.md 8.5, step Z3.6): the same bot for 300 days on seeds 1-5 with every Z3 system on
  // (deep causes, cavern packs, the Lamplost, breaches, great beasts, fluids): save < 130 KB, stacks < 2,500, tick
  // p95 < 1.2 ms, the fluid active set < 4,096 at every tick; the Z2 rows and the Z3 balance report as info. It
  // replaces the 200-day v4 row (about 90 min on 3 cores, from the Bench on)
  { name: `Z3 soak (bot v4, ${quick ? 60 : 300} days, seeds 1-5)`, starts: 'z3', file: 'tools/colonybot.mjs', args: ['--stage=z3', '--bot=v4', '--seeds=1-5', `--days=${quick ? 60 : 300}`, '--jobs=3', `--out=${OUT}/z3.json`], bg: true, startAfter: 'Bench', timeout: 9000000 },
  // determinism and cache-drop mid-flood and mid-beast (the Z3 gate) and the Z3 phone flows (Z3.5)
  { name: 'Z3 mid-flood and mid-beast (save, cache drop)', starts: 'z3', node: ['--test', 'tools/tests/z3-midflood.test.mjs'] },
  { name: 'Phone UI (Z3 threats on levels)', starts: 'z3', file: 'tools/ui-phone-z3.mjs', args: [`--browser=${browser}`], browser: true },
  // Stage W0 (EMBERCROWN-WORLD.md 12.2, W0.1): the three v4 fixtures made by HEAD (bot seed 3 at day 120, a flood in
  // progress, a great beast loose) load and continue to their sidecar hashes; and the legacy-hash rule (12.1): bot v4
  // seeds 1-5 and the fixtures continued 2 days hash as the latest baseline-wK.json. The legacy run starts once the
  // Z3 soak is read (its tick p95 must not share the CPU) and is read at the end
  { name: 'Save fixtures (three v4, Z3)', starts: 'w0', node: ['--test', 'tools/tests/fixtures-v4.test.mjs'] },
  // W0.2: the stock chip equals Hold / Stock and every line names levels as the HUD does, on the three v4 fixtures
  { name: 'Stock chip and level words (W0.2)', starts: 'w0', node: ['--test', 'tools/tests/stock-chip.test.mjs', 'tools/tests/level-words.test.mjs'] },
  // Stage W1 (EMBERCROWN-WORLD.md 12.3, W1.10): the new shell is on (js/game/core/flags.js SHELL2). The strings lint
  // (W1.1), the art contact sheet and integer frame scaling (W1.5), the pixel FX particle bench (W1.8), and every W1
  // phone flow group at the eight W1 viewports (the six plus landscape-left and -right): sheets (W1.2), ia-people
  // (W1.3a), ia (W1.3b), cards and settings (W1.4), front (W1.6), coach (W1.7), a11y (W1.9). The shell changes no
  // sim: the legacy-hash row below holds it to baseline-w0.json. The R2 10 budgets (44 pt targets, 14 px text, 130 %
  // text, no horizontal overflow) are each flow's probe
  { name: 'Strings (W1.1)', starts: 'w1', file: 'tools/check-strings.mjs' },
  { name: 'Strings, no raw UI literals (W7.7)', starts: 'w7', file: 'tools/check-strings.mjs', args: ['--all'] },
  { name: 'Render (art contact sheet, W1.5)', starts: 'w1', file: 'tools/render-check.mjs', args: ['--scene=art', `--browser=${browser}`], browser: true },
  { name: 'Bench (pixel FX particles, W1.8)', starts: 'w1', file: 'tools/bench.mjs', args: ['--scene=particles'] },
  { name: 'Phone UI (W1 shell flows, 8 viewports)', starts: 'w1', file: 'tools/ui-phone.mjs', args: ['--flows=w1', `--browser=${browser}`], browser: true, timeout: 3600000 },
  { name: 'Realm (200 seeds, timing, engines)', starts: 'w2', file: 'tools/check-realm.mjs', args: [`--browser=${browser}`], browser: true },
  { name: 'Render (world atlas, biome ground sets, W2.5)', starts: 'w2', file: 'tools/render-check.mjs', args: ['--scene=atlas,biomes', `--browser=${browser}`], browser: true },
  { name: 'Mapgen3 region inputs (12 biomes x 20 seeds, W2.3)', starts: 'w2', node: ['--test', 'tools/tests/mapgen3-region.test.mjs'] },
  { name: 'Phone UI (world map, W2.6)', starts: 'w2', file: 'tools/ui-phone.mjs', args: ['--flows=worldmap', `--browser=${browser}`], browser: true },
  { name: 'Phone UI (worlds and embark, W2.7a)', starts: 'w2', file: 'tools/ui-phone.mjs', args: ['--flows=worlds', `--browser=${browser}`], browser: true },
  // Stage W2 (EMBERCROWN-WORLD.md 12.4, W2.9): REALM is on (js/game/core/flags.js). The realm determinism scene: a world
  // region founded twice, bot v4 in it twice, its save (EC3 with s.realm) reloaded and continued a day, and a realm-less
  // hold still hashing as baseline-w0 (colonybot.mjs --realm-det)
  { name: 'Realm determinism (W2.9)', starts: 'w2', file: 'tools/colonybot.mjs', args: ['--realm-det', `--days=${quick ? 2 : 6}`] },
  { name: 'Persistence', starts: '1a', file: 'tools/persist.mjs', args: [`--browser=${browser}`], browser: true },
  { name: 'Render memory and battery', starts: '1a', file: 'tools/render-check.mjs', args: [`--browser=${browser}`], browser: true },
  { name: 'Balance report', starts: '2', file: 'tools/colonybot.mjs', args: ['--report', `--from=${OUT}/stage2.json,${OUT}/soak.json`, '--jobs=4', `--out=${OUT}/balance.json`, ...(quick ? ['--no-soak'] : [])], owner: 'F', skip: quick ? '--quick' : null },
  // Stage W2 (W2.9): bot v4 in world regions, 12 biomes x 5 holds x 60 days, against the W0 reference (bot v4 on
  // realm-less seeds 1-5 for 60 days, its hashes checked against baseline-w0.json): greenvale, elderwood, shore, fen and
  // moor keep >= 90 % of W0's survival, the harsh seven >= 70 %; a biome below its row is a balance request to G, not a
  // waiver. It starts once the Z3 soak is read (it must not share the soak's CPU) and runs beside the legacy row
  // (--quick: one hold a biome, still 60 days: survival before day 60 measures migrant timing, not the biome)
  { name: `Colony bot w2 (12 biomes x ${quick ? 1 : 5} holds x 60 days)`, starts: 'w2', file: 'tools/colonybot.mjs', args: ['--biomes=all', `--seeds=${quick ? 1 : 5}`, '--days=60', '--jobs=3', `--out=${OUT}/w2.json`], bg: true, startAfter: `Z3 soak (bot v4, ${quick ? 60 : 300} days, seeds 1-5)`, timeout: 10800000 },
  // Stage W3 (EMBERCROWN-WORLD.md 12.5, W3.10): world history is on (js/game/core/flags.js HISTORY: new worlds get 250
  // years, old holds a pinned world on load, W2-era worlds their history). The W3 unit tests (realm-history, -text,
  // -colony, -raids, -relics, -tick, -upgrade, legends, migrate5) run in the Unit tests row; here the flag, the season
  // tick bench (W3.8), the Annals World section (W3.2) and the World tab (W3.9) phone flows, the three W0 fixtures
  // migrated into a world and continued through a season start across a save and reload (9.4), and the realm soak
  { name: 'HISTORY on (W3.10)', starts: 'w3', fn: () => historyOn() },
  { name: 'Bench (season tick, W3.8)', starts: 'w3', file: 'tools/bench.mjs', args: ['--scene=realmtick'] },
  { name: 'Phone UI (Annals World section, W3.2)', starts: 'w3', file: 'tools/ui-phone.mjs', args: ['--flows=annals', `--browser=${browser}`], browser: true },
  { name: 'Phone UI (World tab, W3.9)', starts: 'w3', file: 'tools/ui-phone.mjs', args: ['--flows=world', `--browser=${browser}`], browser: true },
  { name: 'Migrated fixtures (three v4 holds get a world, W3.10)', starts: 'w3', file: 'tools/colonybot.mjs', args: ['--w3-fixtures'] },
  // read last: it runs beside the browser rows and the balance report
  { name: 'Legacy hashes (bot v4 seeds 1-5, W0 fixtures)', starts: 'w0', file: 'tools/gate.mjs', args: ['--legacy', `--stage=${stage}`, '--jobs=3', ...(has('--write-baseline') ? ['--write-baseline'] : [])], bg: true, startAfter: `Z3 soak (bot v4, ${quick ? 60 : 300} days, seeds 1-5)`, timeout: 5400000, skip: quick ? '--quick' : null },
  // W3.10, the realm soak: bot v4 in 5 world seeds x 120 days with history and the season tick, against the same regions
  // built without history (the W2 world): survival no worse by more than 10 %, save size no more than 10 % over, tick
  // p95 < 1.2 ms (colonybot.mjs "Stage W3"). It starts once the legacy row is read, so its tick p95 shares the CPU with
  // nothing but its own 3 jobs (as the Z3 soak's does); about 45 min (--quick: 2 worlds x 30 days)
  { name: `Realm soak w3 (bot v4, ${quick ? 2 : 5} worlds x ${quick ? 30 : 120} days, history against W2)`, starts: 'w3', file: 'tools/colonybot.mjs', args: ['--w3-soak', `--seeds=${quick ? '1-2' : '1-5'}`, `--days=${quick ? 30 : 120}`, '--jobs=3', `--out=${OUT}/w3.json`], bg: true, startAfter: 'Legacy hashes (bot v4 seeds 1-5, W0 fixtures)', timeout: 7200000 },
  // Stage W4 (EMBERCROWN-WORLD.md 12.6, W4.8): the ten peoples are in play (js/game/core/flags.js PEOPLES2; the W4 unit
  // tests, peoples, swim, pathing3d, diplomacy, prep and raiders, run in the Unit tests row). The rig and portraits
  // contact sheet (W4.4), the band sheet flow (W4.6), the three W0 fixtures continued 10 days under PEOPLES2 with no
  // break from a new-people thought alone (9.4), and the start rows: 8 starts x 5 holds x 60 days, each in its best-fit
  // biome (colonybot.mjs --w4: each start standing in >= 4 of 5; mixed-band social fights <= 1 per 10 colonist-days).
  // W4.8 re-baselines the legacy hashes: from w4 the legacy row runs with PEOPLES2 open and holds to baseline-w4.json
  // (written by `node tools/gate.mjs --legacy --stage=w4 --write-baseline`)
  { name: 'PEOPLES2 on (W4.8)', starts: 'w4', fn: () => flagRow('PEOPLES2', 'the ten peoples: new rows, needs, senders and the band sheet', 'A flips it in W4.8') },
  { name: 'Render (rig and portraits, W4.4)', starts: 'w4', file: 'tools/render-check.mjs', args: ['--scene=art,people', `--browser=${browser}`], browser: true },
  { name: 'Phone UI (band sheet, W4.6)', starts: 'w4', file: 'tools/ui-phone.mjs', args: ['--flows=prepare', `--browser=${browser}`], browser: true },
  { name: 'Peoples on old holds (three W0 fixtures x 10 days, W4.8)', starts: 'w4', file: 'tools/colonybot.mjs', args: ['--w4-fixtures', `--days=${quick ? 2 : 10}`, `--out=${OUT}/w4-fixtures.json`], timeout: 3600000 },
  // the start rows begin once the realm soak is read (they must not share its CPU; about 30 min on 3 cores; --quick: 2
  // holds a start x 20 days, with the row scaled to 2 of 2)
  { name: `Colony bot w4 (8 starts x ${quick ? 2 : 5} holds x ${quick ? 20 : 60} days)`, starts: 'w4', file: 'tools/colonybot.mjs', args: ['--w4', `--seeds=${quick ? 2 : 5}`, `--days=${quick ? 20 : 60}`, '--jobs=3', `--out=${OUT}/w4.json`], bg: true, startAfter: `Realm soak w3 (bot v4, ${quick ? 2 : 5} worlds x ${quick ? 30 : 120} days, history against W2)`, timeout: 7200000 },
  // Stage W5 (EMBERCROWN-WORLD.md 12.7, W5.9): the atmosphere is in play (js/game/core/flags.js CLIMATE2 and AIR; the W5
  // unit tests climate, fronts, air, amend-idempotent, cache-drop and audio-graph run in the Unit tests row, the timed
  // rows before the Bench). The forecast chip, overlays and legends (W5.8), and the W5.9 oracle: survival within 10 % of
  // W4, read from the legacy run of this gate (bot v4 on realm-less seeds 1-5 x 120 days, every system, with CLIMATE2
  // and AIR) against W4_REF. W5.9 re-baselines the legacy hashes: from w5 the legacy row runs with the climate and the
  // air open and holds to baseline-w5.json (written by `node tools/gate.mjs --legacy --stage=w5 --write-baseline`)
  { name: 'CLIMATE2 on (W5.9)', starts: 'w5', fn: () => flagRow('CLIMATE2', 'weather fronts, forecast and climate effects', 'A flips it in W5.9') },
  { name: 'AIR on (W5.9)', starts: 'w5', fn: () => flagRow('AIR', 'the air sim: smoke, foul air and firedamp', 'A flips it in W5.9') },
  { name: 'Phone UI (overlays and forecast, W5.8)', starts: 'w5', file: 'tools/ui-phone.mjs', args: ['--flows=overlays,forecast', `--browser=${browser}`], browser: true },
  { name: 'Survival against W4 (legacy bot under CLIMATE2 and AIR, W5.9)', starts: 'w5', fn: () => survivalVsW4(), skip: quick ? '--quick' : null },
  // Stage W6 (EMBERCROWN-WORLD.md 12.8, W6.7): the W6 content is in play (its unit tests, biome-spawn, chains, rooms,
  // air, creed, festivals, incidents and carts, run in the Unit tests row; no new flag). The W6 soak: bot v4 in 5 realm
  // holds x 300 days with every system (gate.mjs --w6-soak, "Stage W6" below): survival within 10 % of W5, save < 150 KB
  // at day 300, tick p95 < 1.2 ms. It starts once the w4 start rows are read, so its tick p95 shares the CPU with
  // nothing but its own 3 jobs; about an hour (--quick: 2 worlds x 30 days, survival as info)
  { name: `W6 soak (bot v4, ${quick ? 2 : 5} realm holds x ${quick ? 30 : 300} days, against W5)`, starts: 'w6', file: 'tools/gate.mjs', args: ['--w6-soak', `--seeds=${quick ? '1-2' : '1-5'}`, `--days=${quick ? 30 : 300}`, '--jobs=3'], bg: true, startAfter: `Colony bot w4 (8 starts x ${quick ? 2 : 5} holds x ${quick ? 20 : 60} days)`, timeout: 7200000 },
  // Stage W7 (EMBERCROWN-WORLD.md 12, W7.5): the live title (static under Reduce motion; <= 2 ms per frame)
  { name: 'Render (live title, W7.5)', starts: 'w7', file: 'tools/render-check.mjs', args: ['--scene=title', `--browser=${browser}`], browser: true },
  // W7 release: the rendered play test. The real page and render loop from the title through New hold and Quick start
  // to day 40 (season changes at days 10, 20 and 30): no stall over 15 s, no page error, no frame over 2 s
  { name: 'Rendered play test (40 days)', starts: 'w7', file: 'tools/playtest.mjs', args: [`--browser=${browser}`, '--days=40'], browser: true, timeout: 1800000 },
  // Stage C1 (EMBERCROWN-CITY.md 10.4, 12.2, step C1.1): the three W7 fixtures made by v0.5.0 (a realm hold at day 120, a
  // realm hold with a civ's host in melee, a hold with no world at day 120) load and continue to their sidecar hashes; from
  // c1 the legacy row also continues them and holds them to tools/out/baseline-w7.json (the legacy-hash rule of 12.1)
  { name: 'Save fixtures (three v5, W7)', starts: 'c1', node: ['--test', 'tools/tests/fixtures-v5.test.mjs'] },
  // Stage C1 gate (EMBERCROWN-CITY.md 12.2, C1.9): ARRIVALS is on (js/game/core/flags.js): the storyteller is retired for
  // every loaded hold (st.v 2, realm.tv 2), threats come only from the world (no Hollow hordes, no omens). The C1 unit
  // tests (know, arrivals, arrivals-sources, incidents-src, migrate-st, realm-spread, causes) run in the Unit tests row;
  // here the flag, the old-save migration on the three W7 fixtures (10.4: layers untouched, no host in the migration
  // season, Node = Chromium), and the C1.7 flows (Threats, On the roads, Settings > Threats, Create world fields).
  // C1.9 re-baselines the legacy hashes: from c1 the legacy row continues the W7 fixtures through the loader's
  // sub-record migrations and holds to baseline-c1.json
  { name: 'ARRIVALS on (C1.9)', starts: 'c1', fn: () => flagRow('ARRIVALS', 'the world decides: the arrivals planner, reports and ladders, sighting-based threats, quiet season ticks', 'A flips it in C1.9') },
  { name: 'Old saves under the arrivals rules (three W7 fixtures, C1.6)', starts: 'c1', node: ['--test', 'tools/tests/migrate-st.test.mjs'] },
  { name: 'Phone UI (Threats, On the roads, Create world, C1.7)', starts: 'c1', file: 'tools/ui-phone.mjs', args: ['--flows=arrivals,worlds', `--browser=${browser}`], browser: true },
  // Stage C2 gate (EMBERCROWN-CITY.md 3, 11, 12.3, C2.10): SCALE2 is on (js/game/core/flags.js): Large and Huge holds on the
  // region card, and every loaded or new hold on the scale rules (s.rules 2: caps 150 / 200, idle backoff, amortised needs,
  // mood and joy, the wealth stride, the daily stagger). The C2 unit tests (social-scale, jobboard, fog-skip, amortise,
  // needs, migrate6, save-size, hold-sizes, caps) run in the Unit tests row; here the population rows of 11: the pop200
  // bench at 128 and 192 (hard rows enforced, stretch reported), Large and Huge founding (12 biomes x 10 seeds), the big
  // People lists at 200, and the 300-day soak at 150 people (writes nothing; --write-fixture made v6-c2-pop150).
  // C2.10 re-baselines the legacy hashes: from c2 the legacy row continues the W7 fixtures and v6-c2-pop150 through the
  // loader's sub-record migrations (now rules 1 -> 2 too) and holds to baseline-c2.json
  { name: 'SCALE2 on (C2.10)', starts: 'c2', fn: () => flagRow('SCALE2', 'bigger holds: Large and Huge on the region card, every hold on the scale rules (s.rules 2)', 'A flips it in C2.10') },
  { name: 'Bench pop200 (128 and 192 at 200 people: tick mean < 0.8 ms, p95 < 1.8 ms, midnight < 8 ms)', starts: 'c2', file: 'tools/bench.mjs', args: ['--scene=pop200', '--enforce'], timeout: 1800000 },
  { name: 'Large and Huge founding (160 and 192, C2.7)', starts: 'c2', file: 'tools/check-mapgen.mjs', args: ['--sizes=160,192'], timeout: 3600000 },
  { name: 'Phone UI (People and squads at 200, C2.9)', starts: 'c2', file: 'tools/ui-phone.mjs', args: ['--flows=pop200', `--browser=${browser}`], browser: true },
  { name: `C2 soak (${quick ? '150 people x 30 days, short' : '150 people x 300 days'})`, starts: 'c2', file: 'tools/gate.mjs', args: ['--c2-soak', `--days=${quick ? 30 : 300}`], bg: true, timeout: 7200000 },
  // Stage T gate (docs/TAVERN.md 7, T.6): TAVERN is on (js/game/core/flags.js): the tavern rows of js/data open, and the
  // loader converts an old hold's tavern halls into locations (colony/migrate-tav.js, the 'tav' sub-record migration).
  // The T unit tests (tavern, perform, joy, guests, justice, arrivals) run in the Unit tests row; here the flag, the old
  // taverns on the save fixtures (the three W7 ones and v6-t-tavern: 1 location per hall, guests bound, no letter lost; no
  // hall: untouched), the T.5 phone flows and render scene, and the tavern soak. T re-baselines the legacy hashes once:
  // from t the legacy row plays bot v4 with the tavern policy (colonybot.mjs makeTavernBot), continues v6-t-tavern too,
  // and holds to baseline-t.json; it also holds every bot checkpoint before the seed's tavern opened, and every fixture
  // with no tavern hall, to the C stage baseline (holds with no tavern room hash as before)
  { name: 'TAVERN on (T.6)', starts: 't', fn: () => flagRow('TAVERN', 'the tavern: locations, keepers, kegs, performances and works, guests from the roads, old taverns converted', 'A flips it in T.6') },
  { name: 'Old taverns convert (W7 fixtures, v6-t-tavern, T.6)', starts: 't', node: ['--test', 'tools/tests/migrate-tav.test.mjs'] },
  { name: 'Phone UI (tavern sheet, requests, posts, T.5)', starts: 't', file: 'tools/ui-phone.mjs', args: ['--flows=tavern', `--browser=${browser}`], browser: true },
  { name: 'Render (tavern parts and poses, T.5)', starts: 't', file: 'tools/render-check.mjs', args: ['--scene=tavern', `--browser=${browser}`], browser: true },
  { name: `Tavern soak (bot v4 + tavern policy, ${quick ? 2 : 5} realm holds x ${quick ? 30 : 300} days)`, starts: 't', file: 'tools/gate.mjs', args: ['--t-soak', `--seeds=${quick ? '1-2' : '1-5'}`, `--days=${quick ? 30 : 300}`, '--jobs=3'], bg: true, startAfter: 'Legacy hashes (bot v4 seeds 1-5, W0 fixtures)', timeout: 7200000 },
  // Stage C3 gate (EMBERCROWN-CITY.md 5, 12.4, C3.8): POLITY is on (js/game/core/flags.js): the Council views, and every loaded
  // or new hold keeps a polity record (the 'polity' sub-record migration, city/circles.js ensurePolity; circles form from the
  // people once a family reaches its forming size). The C3 unit tests (circles, petitions, laws, justice, moot, unrest) run in
  // the Unit tests row; here the flag, the council flows and the C3 soak (110 people x 300 days with the bot's politics policy,
  // colonybot.mjs makePolityBot: grant cheap, refuse costly, a speech at the slowdown band). C3.8 re-baselines the legacy
  // hashes: from c3 the legacy seeds play the politics policy too (their record made on the first hour) and the fixtures are
  // W7, C2 and T fixtures continued through the 'polity' migration (the W0 fixtures as before), holding to baseline-c3.json
  { name: 'POLITY on (C3.8)', starts: 'c3', fn: () => flagRow('POLITY', 'inner politics: circles, petitions, the law book, the Moot and the Speaker, unrest', 'A flips it in C3.8') },
  { name: 'Phone UI (Council, petitions, laws, the Moot, C3.7)', starts: 'c3', file: 'tools/ui-phone.mjs', args: ['--flows=council', `--browser=${browser}`], browser: true },
  { name: `C3 soak (${quick ? '110 people x 30 days, short' : '110 people x 300 days'}, politics policy)`, starts: 'c3', file: 'tools/gate.mjs', args: ['--c3-soak', `--days=${quick ? 30 : 300}`], bg: true, timeout: 7200000 },
  // Stage C4 gate (EMBERCROWN-CITY.md 8.1-8.3, 8.6, 12.5, C4.7): ERAS2 is on (js/game/core/flags.js): the Crown era on the Research
  // tab, the Reach overlay, and the loader's 'treasury', 'lawcodes' and 'reach' sub-record migrations. The C4 unit tests (research,
  // aqueduct, fluids, air, sanitation, coin, chains, reach) run in the Unit tests row and the art in the contact sheet row; here the
  // flag, the old saves under ERAS2 (every legacy fixture continued 2 days with the migrations: records made once, state valid,
  // a reload at +1 h keeps the 2-day hash), the research flows, and the oracle: bot v4 with the Crown research policy
  // (colonybot.mjs makeCrownBot) knows 4 Crown techs by day 200 on seed 3. No re-baseline: the legacy row pins ERAS2 off.
  { name: 'ERAS2 on (C4.7)', starts: 'c4', fn: () => flagRow('ERAS2', 'the Crown era: eight techs, the treasury, law codes, service reach', 'A flips it in C4.7') },
  { name: 'Old saves under ERAS2 (legacy fixtures, C4.7)', starts: 'c4', file: 'tools/gate.mjs', args: ['--c4-saves'], timeout: 1800000 },
  { name: 'Phone UI (Research by era, C4.6; the Reach overlay runs in the W5.8 overlays row)', starts: 'c4', file: 'tools/ui-phone.mjs', args: ['--flows=research', `--browser=${browser}`], browser: true },
  { name: `Crown research (bot v4 + Crown policy, seed ${C4_ROWS.seed} x ${quick ? 60 : C4_ROWS.days} days${quick ? ', short' : ''})`, starts: 'c4', ends: 'v098', file: 'tools/gate.mjs', args: ['--c4-crown', `--days=${quick ? 60 : C4_ROWS.days}`], bg: true, timeout: 7200000 },
  // Stage C5 gate (EMBERCROWN-CITY.md 6, 12.6, C5.6): CITYTYPE is on (js/game/core/flags.js): the signature structures, the
  // Character tab, the 'city' sub-record migration (city/citytype.js ensureCity on load) and a new hold's city record
  // (js/main.js newColony). The C5 unit tests (citytype, citymods, arrivals) run in the Unit tests row and the city styles in
  // the contact sheet row; here the flag, the old saves under CITYTYPE (every legacy fixture continued 2 days with the
  // migration: the record made once, state valid, a reload at +1 h keeps the 2-day hash), the Character flows, and the
  // oracle: bot v4 with the city building policy (colonybot.mjs makeCityBot, CITY_PLAN) reaches >= 3 different primary
  // types over seeds 1-5 by day 300. C5.6 re-baselines the legacy hashes (baseline-c5.json): from c5 the seeds keep a city
  // record and play the city policy, and every continued fixture gains its city record on load.
  { name: 'CITYTYPE on (C5.6)', starts: 'c5', fn: () => flagRow('CITYTYPE', 'city types: scoring, bonuses, signature structures, the Character tab', 'A flips it in C5.6') },
  { name: 'Old saves under CITYTYPE (legacy fixtures, C5.6)', starts: 'c5', file: 'tools/gate.mjs', args: ['--c5-saves'], timeout: 1800000 },
  { name: 'Phone UI (Character tab, C5.5)', starts: 'c5', file: 'tools/ui-phone.mjs', args: ['--flows=character', `--browser=${browser}`], browser: true },
  { name: `City types (bot v4 + city policy, seeds ${quick ? '1-3' : C5_ROWS.seeds} x ${quick ? 60 : C5_ROWS.days} days${quick ? ', short' : ''})`, starts: 'c5', file: 'tools/gate.mjs', args: ['--c5-types', `--seeds=${quick ? '1-3' : C5_ROWS.seeds}`, `--days=${quick ? 60 : C5_ROWS.days}`, '--jobs=3'], bg: true, timeout: 9000000 },
  // Stage C6 gate (EMBERCROWN-CITY.md 7, 12.7, C6.8): PACTS is on (js/game/core/flags.js): the Pacts tab, a live hold's pact
  // record (colony/pacts.js pactsHour) and NPC vassal rows (realm/tick.js ensureVas). The C6 unit tests (pacts, war, vassals,
  // expeditions, lore, diplomacy) run in the Unit tests row; here the flag, the 2.2 targets with pacts in the realm tick (50
  // seeds x 20 years: vassalage made, liege and vassal never at war, <= 1 near owner change per 2 years, no take past 20 %),
  // the old saves under PACTS (every legacy fixture continued 2 days, valid, a reload at +1 h keeps the hash), the pacts
  // flows, and the pacts soak (bot v4 with the diplomacy policy in realm holds). C6.8 re-baselines the legacy hashes
  // (baseline-c6.json): the continued realm fixtures now keep a pact record and NPC vassal rows.
  { name: 'PACTS on (C6.8)', starts: 'c6', fn: () => flagRow('PACTS', 'pacts, war goals and score, vassals and independence, embassies, expeditions', 'A flips it in C6.8') },
  { name: 'Pacts in the realm tick (2.2 targets, 50 seeds x 20 years, C6.4)', starts: 'c6', node: ['--test', 'tools/tests/vassals.test.mjs', 'tools/tests/realm-spread.test.mjs'] },
  { name: 'Old saves under PACTS (legacy fixtures, C6.8)', starts: 'c6', file: 'tools/gate.mjs', args: ['--c6-saves', `--stage=${stage}`], timeout: 1800000 },
  { name: 'Phone UI (Pacts, expeditions, C6.7)', starts: 'c6', file: 'tools/ui-phone.mjs', args: ['--flows=pacts', `--browser=${browser}`], browser: true },
  { name: `Pacts soak (bot v4 + diplomacy policy, realm holds ${quick ? '1-2' : C6_ROWS.seeds} x ${quick ? 30 : C6_ROWS.days} days${quick ? ', short' : ''})`, starts: 'c6', file: 'tools/gate.mjs', args: ['--c6-pacts', `--stage=${stage}`, `--seeds=${quick ? '1-2' : C6_ROWS.seeds}`, `--days=${quick ? 30 : C6_ROWS.days}`, '--jobs=3'], bg: true, timeout: 7200000 },
  // Stage C7 gate (EMBERCROWN-CITY.md 4, 11, 12.8, C7.9): DISTRICTS is on (js/game/core/flags.js): the Districts tab of the World
  // sheet (found a district or a stronghold, Go there, flows and roads) and the depot row. The C7 unit tests (city-store,
  // abstract, reconcile, switch, depot, found-district, city-arrivals, moot, unrest) run in the Unit tests row. No re-baseline:
  // a hold with no city record ticks as before, so the legacy row keeps baseline-c6.json. Here the flag, the city bot (tools/
  // citybot.mjs: 3 districts x 300 days, a switch every 5 days through the game's store; oracle: no drift after any switch,
  // Continue keeps the city hash, switch < 250 ms desktop warm median, IndexedDB <= 2 MB at 6 districts), the city fixture
  // v6-c7-city3 (imported on a fresh profile, continued 2 days to its sidecar's hashes), the districts flows and the city atlas.
  { name: 'DISTRICTS on (C7.9)', starts: 'c7', fn: () => flagRow('DISTRICTS', 'linked districts, strongholds, depots and flows, the Districts tab', 'A flips it in C7.9') },
  { name: 'City fixture (v6-c7-city3: import, open, 2 days, C7.9)', starts: 'c7', file: 'tools/citybot.mjs', args: ['--check-fixture'], timeout: 1800000 },
  { name: 'Phone UI (Districts, C7.5)', starts: 'c7', file: 'tools/ui-phone.mjs', args: ['--flows=districts', `--browser=${browser}`], browser: true },
  { name: 'Render (the city on the World map, C7.8)', starts: 'c7', file: 'tools/render-check.mjs', args: ['--scene=atlas,city', `--browser=${browser}`], browser: true },
  { name: `City bot (3 districts x ${quick ? 30 : 300} days, a switch every 5 days${quick ? ', short' : ''})`, starts: 'c7', file: 'tools/citybot.mjs', args: [`--days=${quick ? 30 : 300}`], bg: true, timeout: 7200000 },
  // Stage C8 gate (EMBERCROWN-CITY.md 8.2, 8.4, 11, 12.9, C8.8): POWER is on (js/game/core/flags.js): the Works era, its techs, the
  // drive parts, the Works structures and recipes. The C8 unit tests (power, power-consumers, blasting, world3d, works-effects) run
  // in the Unit tests row. Re-baseline: tools/out/baseline-c8.json (the legacy row from c8). Here the flag, the Works art, the
  // Power overlay, the yard scene (the power policy builds a powered forge once its techs are known) and the powered forge row.
  { name: 'POWER on (C8.8)', starts: 'c8', fn: () => flagRow('POWER', 'the Works era, the power drive, blasting, lenses, printing, broadsheets, brass', 'A flips it in C8.8') },
  { name: 'Render (Works art, turning axles, C8.6)', starts: 'c8', file: 'tools/render-check.mjs', args: ['--scene=power', `--browser=${browser}`], browser: true },
  { name: 'Phone UI (Power overlay, C8.7)', starts: 'c8', file: 'tools/ui-phone.mjs', args: ['--flows=overlays', `--browser=${browser}`], browser: true },
  { name: `Works yard (power policy, seed ${C8_ROWS.yardSeed}: techs granted at day ${C8_ROWS.yardAt}, a powered forge within ${C8_ROWS.yardDays} days)`, starts: 'c8', file: 'tools/gate.mjs', args: ['--c8-yard'], timeout: 3600000 },
  { name: `Powered forge (bot v4 + Crown and power policies, seed ${C8_ROWS.seed} x ${quick ? 60 : C8_ROWS.days} days${quick ? ', short' : ''})`, starts: 'c8', ends: 'v098', file: 'tools/gate.mjs', args: ['--c8-power', `--days=${quick ? 60 : C8_ROWS.days}`], bg: true, timeout: 7200000 },
  // Stage C9 gate (EMBERCROWN-CITY.md 8.2, 8.3, 8.5, 11, 12.10, C9.7): GEARWORK is on (js/game/core/flags.js): the Gearwork era, its
  // techs, ember-iron, linkages and timers, hoists and cart winches, boilers and screw pump stacks, siege engines and field works.
  // The C9 unit tests (gearwork-rows, mechanisms, hoist, carts, steam, fluids, siegeengines) run in the Unit tests row.
  // Re-baseline: tools/out/baseline-c9.json (the legacy row from c9). Here the flag, the Gearwork art, the linkage flow and the
  // 1,000-part power budget.
  { name: 'GEARWORK on (C9.7)', starts: 'c9', fn: () => flagRow('GEARWORK', 'the Gearwork era: linkages and timers, hoists and cartways, steam and pump stacks, siege engines, field works, ember-iron', 'A flips it in C9.7') },
  { name: 'Render (Gearwork art, C9.5)', starts: 'c9', file: 'tools/render-check.mjs', args: ['--scene=gearwork', `--browser=${browser}`], browser: true },
  { name: 'Phone UI (linkage, C9.6)', starts: 'c9', file: 'tools/ui-phone.mjs', args: ['--flows=linkage', `--browser=${browser}`], browser: true },
  { name: `Power budget (${C9_ROWS.parts} power parts in the ${C9_ROWS.fixture} hold: rebuild < ${C9_ROWS.rebuildMs} ms, tick mean < ${C9_ROWS.tickMean} ms, p95 < ${C9_ROWS.tickP95} ms)`, starts: 'c9', file: 'tools/gate.mjs', args: ['--c9-power'], timeout: 1800000 },
  // ---- v0.8 WRK (the sim in a module worker; docs/FEATURES-v08.md F10) ----
  // The worker's command log replayed on the main thread reaches the same hashes at +1k, +5k and +20k ticks; save and
  // reload; a killed worker falls back to the main thread; at 200 people and 3x: main-thread frame p95 <= 8 ms, mirror
  // apply p95 <= 2 ms, posted bytes <= 300 KB/s. The mirror unit tests (tools/tests/mirror.test.mjs) run in Unit tests
  // and the worker determinism scene in the Determinism (browser) row.
  { name: 'WORKER on (v0.8.4)', starts: 'v084', fn: () => flagRow('WORKER', 'the sim runs in a module worker; the main thread draws from its mirror', 'WRK flips it') },
  { name: 'Worker (determinism, save, fallback, 200 people)', starts: 'v084', file: 'tools/worker-check.mjs', args: [`--browser=${browser}`], browser: true, timeout: 1800000 },
  // ---- v0.8.6 W6-SHIP (wall lights and no light fuel, bridges over water, talk and thoughts) ----
  // The three W6 flags are on; their unit tests (lights2, bridges2, talk, ship086) run in Unit tests. Re-baseline:
  // tools/out/baseline-v086.json (the legacy row from v086: the legacy seeds now talk, and lights burn no fuel).
  { name: 'LIGHTS2 on (v0.8.6)', starts: 'v086', fn: () => flagRow('LIGHTS2', 'no light needs fuel; wall-mounted lights', 'W6-SHIP flips it') },
  { name: 'BRIDGES2 on (v0.8.6)', starts: 'v086', fn: () => flagRow('BRIDGES2', 'bridges of wood, stone or iron over water', 'W6-SHIP flips it') },
  { name: 'TALK2 on (v0.8.6)', starts: 'v086', fn: () => flagRow('TALK2', 'colonists talk; Thoughts and Relations tabs', 'W6-SHIP flips it') },
  // ---- v0.9.0 W7-SHIP (engrave and prospect, allowed areas and stockpile filters, fishing and the early-food advisor) ----
  // The three W7 flags are on; their unit tests (engrave, areas, fishing, ship090) run in Unit tests. Re-baseline:
  // tools/out/baseline-v090.json (the legacy row from v090: the advisor letter and the Fishery are in every hold).
  { name: 'ENGRAVE2 on (v0.9.0)', starts: 'v090', fn: () => flagRow('ENGRAVE2', 'Orders > Engrave and Orders > Prospect', 'W7-SHIP flips it') },
  { name: 'AREAS2 on (v0.9.0)', starts: 'v090', fn: () => flagRow('AREAS2', 'allowed areas, Everyone inside, the full stockpile filter', 'W7-SHIP flips it') },
  { name: 'FISH2 on (v0.9.0)', starts: 'v090', fn: () => flagRow('FISH2', 'fishing spots, the Fishery and the early-food advisor', 'W7-SHIP flips it') },
  // ---- v0.9.2 (long-play fixes: a lost limb keeps one settled wound, a deeper colonist mirror diff, the warmth scan) ----
  // No flag; its unit tests (v092) run in Unit tests. Re-baseline: tools/out/baseline-v092.json (the legacy row from v092:
  // v0.9.2's wound rule moves 4 fixtures (v4-z3-day120 and the three v5-w7) and 2 of the 14 seed checkpoints).
  // ---- v0.9.3 W8-SHIP (children's lives, seasons you can see and feel, guests with stories; the migrant fix has no flag) ----
  // The three W8 flags are on; their unit tests (childhood, seasons2, guests2, migrants093, ship093) run in Unit tests.
  // Re-baseline: tools/out/baseline-v093.json (the legacy row from v093: SEASONS2 keeps its snowpack record from the first
  // hour and the seeds' children play, so every checkpoint and fixture moves). Wave fixture: tools/fixtures/v10-w8-snow (Deepcold day 35, ship093.test.mjs).
  { name: 'CHILD2 on (v0.9.3)', starts: 'v093', fn: () => flagRow('CHILD2', 'children play, go to lessons and watch shows; teens apprentice; coming of age leaves a mark', 'W8-SHIP flips it') },
  { name: 'SEASONS2 on (v0.9.3)', starts: 'v093', fn: () => flagRow('SEASONS2', 'the snowpack, ice, the Thaw flood, Highsun heat, the Leaf-Fall Fair, the seasonal world map', 'W8-SHIP flips it') },
  { name: 'GUESTS2 on (v0.9.3)', starts: 'v093', fn: () => flagRow('GUESTS2', 'guests stay the season, perform, write, pray, tell their stories and may join', 'W8-SHIP flips it') },
  // ---- v0.9.4 W9-SHIP (better combat, deeper workshops, hold-wide goals, trade and economy; the warmth memo and the Annals
  // pages have no flag) ----
  // The four W9 flags are on; their unit tests (combat2, workshops2, goals, economy, ship094) run in Unit tests.
  // Re-baseline: tools/out/baseline-v094.json (the legacy row from v094: furniture and gear wear from the first day,
  // caravans pay in coin stacks and prices move, goals are measured each hour, so every checkpoint and fixture moves).
  // Wave fixture: tools/fixtures/v11-w9-coin (ship094.test.mjs).
  { name: 'COMBAT2 on (v0.9.4)', starts: 'v094', fn: () => flagRow('COMBAT2', 'visible wounds, armour wear, morale and rout, the squad Retreat order, battle reports', 'W9-SHIP flips it') },
  { name: 'WORKSHOP2 on (v0.9.4)', starts: 'v094', fn: () => flagRow('WORKSHOP2', 'furniture quality and makers, named masterworks, wear and repair, the workshop card', 'W9-SHIP flips it') },
  { name: 'GOALS2 on (v0.9.4)', starts: 'v094', fn: () => flagRow('GOALS2', 'hold-wide goals in Hold > Goals, pins and the top-bar chip', 'W9-SHIP flips it') },
  { name: 'ECON2 on (v0.9.4)', starts: 'v094', fn: () => flagRow('ECON2', 'moving prices, exports, coin stacks, auto-sell and the Treasury', 'W9-SHIP flips it') },
  // ---- v0.9.7 W10-SHIP (liquid physics, heat you can manage, atmospherics, fewer goods, overlays and Inspect) ----
  // The five W10 flags are on; their unit tests (fluids2, heat2, atmos2, items097, ux097, ship097) run in Unit tests.
  // Re-baseline: tools/out/baseline-v097.json (the legacy row from v097: water settles and evaporates, rooms keep their
  // own temperature, smoke gathers and slows work, the retired goods convert on load and leave the caravans' stock, so
  // every checkpoint and fixture moves). Wave fixture: tools/fixtures/v12-w10-flood (ship097.test.mjs).
  { name: 'FLUIDS2 on (v0.9.7)', starts: 'v097', fn: () => flagRow('FLUIDS2', 'water settles flat, runs down and rises under pressure; magma to obsidian; Drain orders; pump flow', 'W10-SHIP flips it') },
  { name: 'HEAT2 on (v0.9.7)', starts: 'v097', fn: () => flagRow('HEAT2', 'the room temperature model, heat vents, padded doors, draft curtains, panelled walls and fire modes', 'W10-SHIP flips it') },
  { name: 'ATMOS2 on (v0.9.7)', starts: 'v097', fn: () => flagRow('ATMOS2', 'room smoke and damp, their thoughts and work speed, haze, steam, wind motes and fog', 'W10-SHIP flips it') },
  { name: 'RETIRE_ITEMS on (v0.9.7)', starts: 'v097', fn: () => flagRow('RETIRE_ITEMS', '34 unused goods and 42 recipes retired; old holds convert on load', 'W10-SHIP flips it') },
  { name: 'UX2 on (v0.9.7)', starts: 'v097', fn: () => flagRow('UX2', 'the overlay list and legends, the Inspect card, one-time hints, button names', 'W10-SHIP flips it') },
  // ---- v0.9.8 (ores you can find and recognise; people bail Drain marks; rebuild destroyed buildings; fewer fires) ----
  // No flag; its unit tests (ship098) run in Unit tests. Re-baseline: tools/out/baseline-v098.json (the legacy row from
  // v098: fires start and spread less, lightning strikes less, so every checkpoint and fixture that met a fire moves; a
  // Drain mark waits for a bucket carrier). The rebuild setting is off in the bots' holds (no record), as in an old save.
  // ---- v0.10.0 W11-SHIP (knowledge) ----
  // Its unit tests (knowledge, knowsources, techtree, ship100) run in Unit tests. Re-baseline: tools/out/baseline-v0100.json
  // (the legacy row from v0100: every hold keeps an understanding record from its first tick, nothing is bought, technologies
  // open by their prerequisites; a breach from the deep brings no husks). The Crown and Works research policies bought their
  // technologies with lore, so their two rows end at v098.
  { name: 'KNOW2 on (v0.10.0)', starts: 'v0100', fn: () => flagRow('KNOW2', 'technologies are learned by doing, from settlers, beaten foes and documents; no lore to spend', 'W11-SHIP flips it') },
  // ---- v0.10.1 W12-SHIP (mechanisms) ----
  // Its unit tests (mech2, mechui, machines-art, ship101) run in Unit tests; ship101 plays the four machines end to end and
  // holds old links to what v0.10.0 did hour by hour (tools/fixtures/links). Re-baseline: tools/out/baseline-v0101.json (the
  // legacy row from v0101: Simple machines is one more early technology to learn, so what later settlers teach moves; the
  // Tailoring count is mended). The bots build no machines.
  { name: 'MECH2 on (v0.10.1)', starts: 'v0101', fn: () => flagRow('MECH2', 'wooden levers, gates, shafts and treadwheels before iron; sensors that work gates, pumps and bells; reasons and wires', 'W12-SHIP flips it') },
  // v0.10.2 W13-SHIP: ship102 plays each story by the screen's own commands, saved half way: a first-year hold with no iron runs
  // water to a kitchen, a forge room clears its smoke, a boiler is saved by its valve or bursts and lights nothing, a mine warns
  // of firedamp, and twenty days of air and water add up. Re-baseline: tools/out/baseline-v0102.json (the legacy row from
  // v0102: smoke and foul air follow the new air, and Simple machines costs the same to learn). The bots lay no pipes.
  { name: 'FLOW3 on (v0.10.2)', starts: 'v0102', fn: () => flagRow('FLOW3', 'air, smoke, steam and water with pressure; pipes, tanks, valves, boilers and fans; one word and a fix for every room', 'W13-SHIP flips it') },
  // ---- v0.10.3 W14-SHIP (alchemy) ----
  // Its unit tests (alchemy, alchfight, alchui, alchemy-art, safe103, ship103) run in Unit tests; ship103 plays each story by the
  // screen's own commands, saved half way: healing flasks in a raid, a raider turned into a hare and back, a vessel that breaks
  // foes and a wall and lights nothing, a mixture tried and learned, a harmful flask kept in hand beside a friend; and walks every
  // mixture through every delivery. Re-baseline: tools/out/baseline-v0103.json (the legacy row from v0103: Mixtures is one more
  // technology to learn; sconces, rugs and hangings no longer block a tile; beds and doors go before decoration when material is
  // short). The bots mix nothing.
  { name: 'ALCH2 on (v0.10.3)', starts: 'v0103', fn: () => flagRow('ALCH2', 'any mixture in any delivery: potions, flasks, coated arrows and siege vessels; a recipe book filled by trying', 'W14-SHIP flips it') },
  // ---- v0.11.0 W15-SHIP (the modern age) ----
  // Its unit tests (current, climate2, control, chemistry, modernui, modern-art, arc11, ship110) run in Unit tests; ship110 plays each
  // story by the screen's own commands, saved half way: a steam engine, a dynamo and a motor on two taps; a cold store through a
  // summer on coolant its people made; a lamp-lit field underground in midwinter; Gas the corridor; an arc tower that runs dry; the
  // breaker; and walks every machine with its loads and every question of a desk with every act. Re-baseline:
  // tools/out/baseline-v0110.json (the legacy row from v0110: food at 0 to 4 C turns five times slower; a bill to keep N counts
  // every spare piece; eight more technologies to learn). The bots build nothing modern.
  { name: 'MODERN on (v0.11.0)', starts: 'v0110', fn: () => flagRow('MODERN', 'current on wires, motors, cold stores, grow lamps, clean air, control desks, canisters, sprayers and arc towers', 'W15-SHIP flips it') },
];

// W5.9 oracle "survival within 10 % of W4". W4_REF is the legacy run (bot v4, every system, realm-less seeds 1-5 x 120
// days, PEOPLES2 open) on the W5.8 tree 23d2ce7 with CLIMATE2 and AIR off, i.e. the W4 game: `node tools/gate.mjs --legacy
// --stage=w4` (its hashes identical to baseline-w4, so W5.1-W5.8 changed nothing while dark). The w5 legacy row plays the
// same seeds with the climate and the air open; alive at day 120 (mean over the seeds) may be no more than 10 % worse.
const W4_REF = Object.freeze({ commit: '23d2ce7', seeds: [1, 2, 3, 4, 5], days: 120, aliveMean: 18.4, seedsAlive: 5, peakMean: 19.4, alive: [15, 17, 20, 20, 20] });
function survivalVsW4() {
  const f = join(ROOT, 'tools/out/gate/legacy.json');
  if (!existsSync(f)) return { ok: false, detail: 'no tools/out/gate/legacy.json (the legacy row writes it)' };
  const r = JSON.parse(readFileSync(f, 'utf8'));
  if (r.stage !== stage || r.climate2 !== true || r.air !== true) return { ok: false, detail: `tools/out/gate/legacy.json is stage ${r.stage} (climate ${!!r.climate2}, air ${!!r.air}); the w5 legacy row writes it` };
  if (r.days !== W4_REF.days || (r.seeds || []).join() !== W4_REF.seeds.join()) return { ok: false, detail: `ran seeds ${r.seeds} x ${r.days} days; W4_REF is seeds ${W4_REF.seeds} x ${W4_REF.days}` };
  const v = r.summary.survival, d = (v.aliveMean - W4_REF.aliveMean) / W4_REF.aliveMean;
  const ok = d >= -0.10;
  const deaths = {};
  for (const x of r.results || []) for (const [k, n] of Object.entries(x.deathCauses || {})) deaths[k] = (deaths[k] || 0) + n;
  return { ok, detail: `alive ${v.aliveMean} vs W4 ${W4_REF.aliveMean} (${d >= 0 ? '+' : ''}${(d * 100).toFixed(1)} %), seeds standing ${v.seedsAlive}/${v.of} vs ${W4_REF.seedsAlive}/5, peak ${v.peakMean} vs ${W4_REF.peakMean}; deaths ${Object.entries(deaths).map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}; tick p95 ${r.summary.tickP95Ms.lastDayMax} ms (${r.commit})`,
    lines: ok ? [] : [`FAIL survival ${(d * 100).toFixed(1)} % against W4 (no worse than -10 %)`] };
}

/** A js/game/core/flags.js flag that must be on from its stage (read as text: the gate imports no game module). */
function flagRow(name, what, who) {
  const m = readFileSync(join(ROOT, 'js/game/core/flags.js'), 'utf8').match(new RegExp(`^export const ${name} = (true|false);`, 'm'));
  const on = !!m && m[1] === 'true';
  return { ok: on, detail: on ? `js/game/core/flags.js ${name} = true: ${what}` : `js/game/core/flags.js ${name} = ${m ? m[1] : 'missing'} (${who})` };
}

/** W3.10: the HISTORY flag is on from the w3 gate (js/game/core/flags.js, owner A; read as text: the gate imports no game module). */
function historyOn() {
  const m = readFileSync(join(ROOT, 'js/game/core/flags.js'), 'utf8').match(/^export const HISTORY = (true|false);/m);
  const on = !!m && m[1] === 'true';
  return { ok: on, detail: on ? 'js/game/core/flags.js HISTORY = true: new worlds get history, old holds get a world on load' : `js/game/core/flags.js HISTORY = ${m ? m[1] : '?'} (A flips it in W3.10)` };
}

// ---- Stage 2.9 checks (EMBERCROWN-FORTRESS.md 8.2) -----------------------------------------------------------------
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const relOf = (p) => p.slice(ROOT.length + 1).split('\\').join('/');
/** The 8.2 greps: what each finds must be only the files listed (the storage row; the migration and compat code). */
const GREPS = [
  { what: 'classic (S9.2)', re: /classic/, in: ['js', 'sw.js', 'index.html'], allow: ['js/game/save/slots.js', 'js/ui/front.js', 'js/main.js'], why: 'the one-release Old roguelite saves row' },
  { what: 'ironhold|pendingChoices|challenge|lordsDone|wonder (S9.5)', re: /ironhold|pendingChoices|challenge|lordsDone|wonder/, in: ['js'], allow: ['js/game/core/state.js', 'js/game/core/schema.js'], why: 'migration code' },
  { what: 'roguelite tables and pickers (1.1, 1.2)', re: /\b(MATCHUPS|DEFAULT_MODS|takePerk|letter_charter)\b|kind: 'perk'/, in: ['js'], allow: [], why: '' },
];
function removalGreps() {
  const bad = [];
  if (existsSync(join(ROOT, 'classic'))) bad.push('classic/ exists');
  for (const g of GREPS) {
    const files = g.in.flatMap((p) => { const a = join(ROOT, p); return statSync(a).isDirectory() ? walk(a).filter((f) => f.endsWith('.js')) : [a]; });
    for (const f of files) {
      const r = relOf(f);
      if (g.allow.includes(r)) continue;
      const lines = readFileSync(f, 'utf8').split('\n');
      lines.forEach((l, i) => { if (g.re.test(l)) bad.push(`${g.what}: ${r}:${i + 1}`); });
    }
  }
  return bad.length ? { ok: false, detail: `${bad.length} hits`, lines: bad } : { ok: true, detail: `${GREPS.length + 1} greps empty outside ${[...new Set(GREPS.flatMap((g) => g.allow))].length} allowed files (${GREPS.filter((g) => g.why).map((g) => g.why).join('; ')})` };
}
/** Means over the seeds of one stage2.json: survival (alive at the end), the Hamlet and Village days, idle share at 10 colonists. */
function botSummary(r) {
  const res = r.results || [];
  const mean = (f) => { const v = res.map(f); return v.reduce((a, b) => a + b, 0) / (v.length || 1); };
  const day = (x) => (x === null || x === undefined ? r.days : x);   // a tier never reached counts as the last day
  return {
    seeds: res.map((x) => x.seed), days: r.days,
    alive: mean((x) => x.metrics.colonists.alive), hamletDay: mean((x) => day(x.metrics.hamletDay)), villageDay: mean((x) => day(x.metrics.villageDay)),
    idle10: mean((x) => x.metrics.idle10 || 0),
  };
}
const BASELINE = 'tools/fixtures/v2-bot-baseline.json';
function botVsBaseline() {
  const base = JSON.parse(readFileSync(join(ROOT, BASELINE), 'utf8'));
  const cur = botSummary(JSON.parse(readFileSync(join(ROOT, OUT, 'stage2.json'), 'utf8')));
  if (cur.days !== base.summary.days || cur.seeds.join() !== base.summary.seeds.join()) return { ok: false, detail: `ran seeds ${cur.seeds} for ${cur.days} days; the baseline is seeds ${base.summary.seeds} for ${base.summary.days}` };
  const rows = ['alive', 'hamletDay', 'villageDay', 'idle10'].map((k) => {
    const b = base.summary[k], c = cur[k], d = b ? (c - b) / b : 0;
    // Stage 2.9b changes behaviour on purpose: survival and idle share are held one-sided (no worse than 10%),
    // tier days stay within 10% both ways
    return { k, b, c, d, ok: k === 'alive' ? d >= -0.10 : k === 'idle10' ? d <= 0.10 : Math.abs(d) <= 0.10 };
  });
  const f = (x, k) => (k === 'idle10' ? `${(x * 100).toFixed(1)}%` : x.toFixed(k === 'alive' ? 1 : 2));
  const detail = rows.map((x) => `${x.k} ${f(x.c, x.k)} vs ${f(x.b, x.k)} (${x.d >= 0 ? '+' : ''}${(x.d * 100).toFixed(1)}%)`).join(', ');
  return { ok: rows.every((x) => x.ok), detail: `${detail}; baseline ${base.commit}`, lines: rows.filter((x) => !x.ok).map((x) => `FAIL ${x.k} worse than the baseline by more than 10%`) };
}

// ---- Stage W0 (EMBERCROWN-WORLD.md 12.1): the legacy-hash rule -------------------------------------------------------
// Checkpoint days of the bot runs (a baseline records the ones it ran; a later run uses the baseline's seeds and days).
const CHECK_DAYS = [1, 2, 5, 10, 20, 30, 60, 90, 120];
const W0_FIXTURES = ['v4-z3-day120', 'v4-z3-flood', 'v4-z3-beast'];
// C1.1 (EMBERCROWN-CITY.md 12.1): the three W7 fixtures (state v5, made by v0.5.0) join the legacy run from w7, so the
// W7 baseline (baseline-w7.json, written with --stage=w7 --write-baseline) records them; a baseline without them (w5)
// is compared on the fixtures it records only
const W7_FIXTURES = ['v5-w7-day120', 'v5-w7-siege', 'v5-w7-noworld'];
// C2.10: from c2 the 150-person soak hold (state v6, s.rules 2) is continued too, as a W7 fixture is (continueFixture)
const C2_FIXTURES = ['v6-c2-pop150'];
// T.6: v6-t-tavern (a v0.5.1 hold, state v5 despite the name, with a tavern hall, its guests and a pending petition; made by the
// pre-T tree with TAVERN off) joins the legacy run from t, continued as the W7 fixtures are (through the loader's sub-record migrations)
const T_FIXTURES = ['v6-t-tavern'];
const legacyFixtures = () => (atLeast('t') ? W0_FIXTURES.concat(W7_FIXTURES, C2_FIXTURES, T_FIXTURES)
  : atLeast('c2') ? W0_FIXTURES.concat(W7_FIXTURES, C2_FIXTURES) : atLeast('w7') ? W0_FIXTURES.concat(W7_FIXTURES) : W0_FIXTURES);
/**
 * A fixture continued as a player's reload would (capture-fixture.mjs continueBlob), for a realm hold too: an EC3 blob
 * with its realm record embedded (flags bit 1, as a dawn backup or an export) gets the decoded record as s.rt.realm after
 * each load, as the bot that made it played with it (colonybot.mjs runBot4Realm, record on). Loaded, continued 1 game
 * hour (moods), 1 day and 2 days with no commands; the second run saves and reloads at +1 h.
 */
async function continueFixture(bytes, { eras2 = false } = {}) {
  const [{ installSim }, { stateHash, checkState, runSubMigrations }, { tick }, { saveBlob, loadBlob }, codec, { embeddedRealmOf }, { decodeRecord }] = await Promise.all([
    import('../js/game/core/setup.js'), import('../js/game/core/state.js'), import('../js/game/core/sim.js'), import('../js/game/save/colonysave.js'),
    import('../js/game/save/codec.js'), import('../js/game/save/realmstore.js'), import('../js/game/realm/record.js')]);
  installSim({ stage: '2' });
  const { header } = codec.readAnyHeader(bytes);
  const rec = await embeddedRealmOf(bytes);
  const HOUR = 600, DAY = 14400;   // TICKS_PER_HOUR, TICKS_PER_DAY (js/game/core/time.js)
  // C1.9: from c1 each load also runs the flagged sub-record migrations (st.v 2, realm.tv 2 under ARRIVALS), as the game's
  // loader does (js/main.js continueColony: after the world record is in place); idempotent, so the reload at +1 h is too
  // C4.7: ERAS2 is pinned off here (C4.7 is not a re-baseline, 12.1): the legacy row holds to baseline-c3.json, and the
  // c4 row (--c4-saves) continues the same fixtures with eras2 on, as the game's loader does since the flip
  // C3.8: from c3 a loaded hold keeps a polity record (the 'polity' sub-record migration under POLITY; city/circles.js
  // ensurePolity, idempotent, run here too while the row is not registered, so the baseline does not depend on it)
  const CI = POLITY_OPEN() ? await import('../js/game/city/circles.js') : null;
  const load = async (b) => { const s = await loadBlob(b); if (rec && s.realm) s.rt.realm = await decodeRecord(rec); if (ARRIVALS_OPEN()) runSubMigrations(s, { flags: { ...(POLITY_OPEN() ? { POLITY: true } : {}), ERAS2: eras2, CITYTYPE: CITYTYPE_OPEN() } }); if (CI && !CI.polityRec(s)) CI.ensurePolity(s); return s; };
  const run = async (reloadAtHour) => {
    let s = await load(bytes);
    const t0 = s.tick, hashAtLoad = stateHash(s), realm = !!(s.rt.realm && s.realm && (s.rt.realm.wid >>> 0) === (s.realm.wid >>> 0));
    while (s.tick < t0 + HOUR && s.colony.fallen !== true) tick(s);
    const moods = s.col.map((c) => ({ id: c.id, name: c.name, mood: c.mood, dead: !!(c.hp && c.hp.dead) }));
    const hashHour = stateHash(s);
    if (reloadAtHour) s = await load(await saveBlob(s));
    while (s.tick < t0 + DAY && s.colony.fallen !== true) tick(s);
    const hashDay = stateHash(s), tickDay = s.tick, errs = checkState(s);
    while (s.tick < t0 + 2 * DAY && s.colony.fallen !== true) tick(s);
    return { t0, hashAtLoad, realm, hashHour, moods, hashDay, tickDay, errs, day2: { tick: s.tick, hash: stateHash(s) } };
  };
  const a = await run(false), b = await run(true);
  return {
    stateVersion: header.stateVersion, formatVersion: header.formatVersion, compression: header.comp, tick: a.t0, hashAtLoad: a.hashAtLoad, realm: a.realm,
    hour: { tick: a.t0 + HOUR, hash: a.hashHour, moods: a.moods }, day: { tick: a.tickDay, hash: a.hashDay }, day2: a.day2,
    checks: { reloadAtHourSameDayHash: a.hashDay === b.hashDay, stateValidAtDay: a.errs.length === 0, errs: a.errs.slice(0, 3), reloadAtHourSameDay2Hash: a.day2.hash === b.day2.hash },
  };
}
// C1.9 (the ARRIVALS re-baseline, EMBERCROWN-CITY.md 12.1, 12.2): from c1 the W7 fixtures are continued as the game loads
// them once A flips ARRIVALS (old holds move to st.v 2 and realm.tv 2 on load) and hold to baseline-c1.json (written by
// `node tools/gate.mjs --legacy --stage=c1 --write-baseline`). The bot seeds stay realm-less bot v4 holds founded by
// createColony (st.v 1, the storyteller path kept for the legacy rule); the W0 fixtures are continued as before.
const ARRIVALS_OPEN = () => atLeast('c1');
const TAV_OPEN = () => atLeast('t');
// C3.8 (the POLITY re-baseline): from c3 the seeds play the politics policy and every continued fixture keeps a polity record
const POLITY_OPEN = () => atLeast('c3');
// C5.6 (the CITYTYPE re-baseline): from c5 the seeds keep a city record and play the city building policy (colonybot.mjs
// makeCityBot with the seed's CITY_PLAN type), and every continued fixture gains its city record on load ('city' migration)
const CITYTYPE_OPEN = () => atLeast('c5');
// C6.8 (the PACTS re-baseline): from c6 the continued realm fixtures keep a pact record and NPC vassal rows (PACTS is a build
// flag read by colony/pacts.js pactsGate, so the fixtures follow it at any stage); the bot seeds are realm-less holds, where
// pacts are never live, so they play as in c5
const PACTS_OPEN = () => atLeast('c6');
// C8.8 (the POWER re-baseline): POWER is a build flag (js/game/core/flags.js) read through the data registry, so the seeds and the
// fixtures follow it at any stage; from c8 the Works rows are open (era, techs, drive parts, recipes). The legacy seeds never reach
// the Crownhold tier or the Town scale in 120 days, so no Works tech is studied there; the power policy plays in the c8 rows only
const POWER_OPEN = () => atLeast('c8');
// C9.7 (the GEARWORK re-baseline): GEARWORK is a build flag read through the data registry like POWER; from c9 the Gearwork rows are
// open (era, techs, ember-iron, gears, machines). The legacy seeds never reach the City scale, so no Gearwork tech is studied there
const GEARWORK_OPEN = () => atLeast('c9');
const baselineFile = (st) => join(ROOT, 'tools/out', `baseline-${st}.json`);
/** The latest baseline at or before this stage (a re-baselining step writes baseline-wN.json). */
function latestBaseline() {
  for (let k = STAGES.indexOf(stage); k >= STAGES.indexOf('w0'); k--) { const f = baselineFile(STAGES[k]); if (existsSync(f)) return { st: STAGES[k], file: f, b: JSON.parse(readFileSync(f, 'utf8')) }; }
  return null;
}
// W5.9 (the CLIMATE2 + AIR re-baseline): from w5 the legacy run plays with the climate and the air open, as the game does
// once A flips both flags; until then through the module's debug switch (weather.js setClimate2, read at
// tick time, so each process sets it before it plays; the same switch as ?climate=1; the air needs none since v0.10.2)
const W5_OPEN = () => atLeast('w5');
async function openW5() {
  if (!W5_OPEN()) return;
  (await import('../js/game/world/weather.js')).setClimate2(true);
}
/** One seed in this process: bot v4 (every Z3 system, as the Z3 soak plays it) with its hash at each checkpoint. */
async function legacySeed(seed, days) {
  await openW5();
  const [{ runBot4 }, { stateHash }] = await Promise.all([import('./lib/bot4.mjs'), import('../js/game/core/state.js')]);
  const marks = new Set(CHECK_DAYS.filter((d) => d <= days).concat([days]));
  const hashes = {};
  // T.6: from t the seeds play the tavern policy too; tavDay: the first checkpoint day the hold kept a tavern record
  const tb = TAV_OPEN() ? await (await import('./colonybot.mjs')).makeTavernBot() : null;
  let tavDay = null;
  // C3.8: from c3 the seeds keep a polity record from the first hour and play the politics policy (makePolityBot)
  const pb = POLITY_OPEN() ? await (await import('./colonybot.mjs')).makePolityBot() : null;
  const CB5 = CITYTYPE_OPEN() ? await import('./colonybot.mjs') : null;
  const cb = CB5 ? await CB5.makeCityBot({ target: CB5.CITY_PLAN[seed] || null }) : null;
  // v0.8.8: --talk=0 plays the seed with TALK2 forced off (the talk on / off comparison); the breaks by kind are counted
  if (arg('talk', null) === '0') (await import('../js/game/people/talk.js')).setTalk2(false);
  const breaks = {}, brk = new Map();
  let talks = 0;
  const TKS = (await import('../js/game/people/talk.js')).talkStats;
  const countBreaks = (s) => {
    talks += TKS.talks | 0; TKS.talks = 0;
    for (const c of s.col) if (c.breakState && brk.get(c.id) !== c.breakState) { brk.set(c.id, c.breakState); breaks[c.breakState.id] = (breaks[c.breakState.id] || 0) + 1; }
  };
  const onTick = (s) => { countBreaks(s); if (tb) tb.onTick(s); if (pb) pb.onTick(s); if (cb) cb.onTick(s); };
  const r = await runBot4({ seed, days, onTick, onDay: (s, d) => { if (tavDay === null && s.colony.tav) tavDay = d; if (marks.has(d)) hashes[d] = stateHash(s); } });
  const m = r.metrics, ser = (m.series || []).filter((x) => x.tickP95 !== undefined), f = (r.z2 && r.z2.report && r.z2.report.first) || {};
  const err = m.checks.filter((c) => !c.ok && !c.info && !c.na && /exception|state valid/.test(c.name)).map((c) => `${c.name}: ${c.detail}`);
  return {
    seed, days, hash: r.hash, hashes, tavDay, ms: r.ms, errors: err, breaks, talks,
    alive: m.colonists.alive, total: m.colonists.total, peak: m.colonists.peak, fallen: r.s.colony.fallen === true, deathCauses: m.deathCauses,
    hamletDay: m.hamletDay ?? null, villageDay: m.villageDay ?? null, thaneDay: f.thane ?? null, lordDay: f.lord ?? null,
    idleWork: m.idle ? m.idle.work : null, idle10: m.idle10 ?? null,
    haulMedianH: m.haul ? m.haul.medianH : null, haulStoredMedianH: m.haul ? m.haul.medianStoredH : null, haulP90H: m.haul ? (m.haul.p90H ?? null) : null,
    tickP95: ser.length ? ser[ser.length - 1].tickP95 : null, tickP95Worst: Math.max(0, ...ser.map((x) => x.tickP95 || 0)),
  };
}
// W4.8 (the PEOPLES2 re-baseline): from w4 the legacy run plays with the PEOPLES2 gate open, as the game does once A
// flips js/game/core/flags.js; until then its processes open it through the gate's debug URL (?peoples=1), set before
// any game module loads (the data registry is built at import): the seed children by --import, the fixtures here.
const PEOPLES_URL = '?peoples=1';
const PEOPLES_ARGV = () => (atLeast('w4') ? ['--import', `data:text/javascript,globalThis.location={search:${JSON.stringify(PEOPLES_URL)}}`] : []);
/** T.6: does the fixture's hold have a tavern hall (or a tavern record) once loaded? */
async function fixtureHasTavern(bytes) {
  const [{ loadBlob }, { hallsOf }] = await Promise.all([import('../js/game/save/colonysave.js'), import('../js/game/colony/visitors.js')]);
  const s = await loadBlob(bytes);
  return !!(s.colony && s.colony.tav) || hallsOf(s).some((h) => h.id === 'tavern');
}
async function legacyMain() {
  if (atLeast('w4') && !globalThis.location) globalThis.location = { search: PEOPLES_URL };
  const one = arg('legacy-seed', null);
  if (one !== null) { console.log(JSON.stringify(await legacySeed(+one, +arg('days', '120')))); return; }
  const write = has('--write-baseline'), reportOnly = has('--report-only');
  const base = write || reportOnly ? null : latestBaseline();
  if (!write && !reportOnly && !base) {
    if (stage === 'w0') { console.log('legacy hashes: no baseline yet (the W0 gate writes tools/out/baseline-w0.json after W0.5: --write-baseline)'); return; }
    console.log(`legacy hashes: FAIL no tools/out/baseline-wK.json at or before ${stage}`); process.exitCode = 1; return;
  }
  const span = (a) => { const [x, y] = a.split('-').map(Number); return y ? Array.from({ length: y - x + 1 }, (_, k) => x + k) : [x]; };
  const seeds = base ? base.b.seeds : span(arg('seeds', '1-5')), days = base ? base.b.days : +arg('days', '120'), jobs = +arg('jobs', '3');
  const t0 = Date.now();
  // the seeds in child processes, `jobs` at a time; the fixtures in this process meanwhile
  const results = new Array(seeds.length);
  let next = 0;
  const worker = async () => { while (next < seeds.length) { const k = next++; results[k] = await new Promise((res) => {
    const ch = spawn(process.execPath, [...PEOPLES_ARGV(), fileURLToPath(import.meta.url), `--legacy-seed=${seeds[k]}`, `--days=${days}`, `--stage=${stage}`], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', errt = ''; ch.stdout.on('data', (d) => { out += d; }); ch.stderr.on('data', (d) => { errt += d; });
    ch.on('exit', (code) => { try { res(JSON.parse(out.trim().split('\n').pop())); } catch (_) { res({ seed: seeds[k], days, failed: `exit ${code}: ${errt.slice(-400)}` }); } });
  }); } };
  const pool = Promise.all(Array.from({ length: Math.min(jobs, seeds.length) }, worker));
  const fixtures = {};
  await openW5();
  const { continueBlob } = await import('./capture-fixture.mjs');
  for (const n of legacyFixtures()) {
    const f = join(ROOT, 'tools/fixtures', `${n}.ecsave`);
    if (!existsSync(f)) { fixtures[n] = { missing: true }; continue; }
    const b = new Uint8Array(readFileSync(f));
    const c = W7_FIXTURES.includes(n) || C2_FIXTURES.includes(n) || T_FIXTURES.includes(n) ? await continueFixture(b) : await continueBlob(b, { days2: true });
    fixtures[n] = { day: c.day.hash, day2: c.day2.hash, reloadSame: c.checks.reloadAtHourSameDay2Hash, ...(TAV_OPEN() ? { tav: await fixtureHasTavern(b) } : {}) };
  }
  await pool;
  const mean = (k) => { const v = results.map((r) => r[k]).filter((x) => typeof x === 'number'); return v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(3) : null; };
  const median = (k) => { const v = results.map((r) => r[k]).filter((x) => typeof x === 'number').sort((a, b) => a - b); return v.length ? v[(v.length - 1) >> 1] : null; };
  const summary = {
    survival: { seedsAlive: results.filter((r) => r.alive > 0 && !r.fallen).length, of: results.length, aliveMean: mean('alive'), peakMean: mean('peak') },
    rankDays: { hamlet: mean('hamletDay'), village: mean('villageDay'), thane: mean('thaneDay'), lord: mean('lordDay'), note: 'means over the seeds that reached it' },
    idleWorkMean: mean('idleWork'), idle10Mean: mean('idle10'),
    haulMedianH: { mean: mean('haulMedianH'), medianOfSeeds: median('haulMedianH'), storedMean: mean('haulStoredMedianH') },
    tickP95Ms: { lastDayMax: Math.max(0, ...results.map((r) => r.tickP95 || 0)), worstDayMax: Math.max(0, ...results.map((r) => r.tickP95Worst || 0)), note: `seeds run ${jobs} at a time` },
  };
  let commit = 'unknown'; try { commit = spawnSync('git', ['-C', ROOT, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim(); } catch (_) { /* no git */ }
  const report = { what: `bot v4 (every Z3 system) on realm-less holds: state hashes at the checkpoint days, and the W0${atLeast('w7') ? ' and W7' : ''} fixtures continued 2 days`, commit, stage, peoples2: atLeast('w4'), climate2: W5_OPEN(), air: W5_OPEN(), arrivals: ARRIVALS_OPEN(), polity: POLITY_OPEN(), citytype: CITYTYPE_OPEN(), pacts: PACTS_OPEN(), power: POWER_OPEN(), gearwork: GEARWORK_OPEN(), date: new Date().toISOString().slice(0, 10), seeds, days, checkDays: CHECK_DAYS.filter((d) => d <= days), summary, fixtures, results, ms: Date.now() - t0 };
  const outF = resolve(ROOT, arg('out', 'tools/out/gate/legacy.json'));
  mkdirSync(dirname(outF), { recursive: true });
  writeFileSync(outF, JSON.stringify(report, null, 1) + '\n');
  const bad = results.filter((r) => r.failed || (r.errors && r.errors.length)).map((r) => `seed ${r.seed}: ${r.failed || r.errors.join('; ')}`);
  if (reportOnly) { console.log(`legacy report: ${relOf(outF)} (${commit}; ${seeds.length} seeds x ${days} days)${bad.length ? `; ${bad.join(' | ')}` : ''}`); if (results.some((r) => r.failed)) process.exitCode = 1; return; }
  for (const [n, f] of Object.entries(fixtures)) if (f.missing) bad.push(`${n}: fixture missing`); else if (!f.reloadSame) bad.push(`${n}: a reload at +1 h changes the 2-day hash`);
  // T.6: holds with no tavern hash as before: each fixture with no tavern hall, and each seed's checkpoints before its
  // tavern opened, against the latest C stage baseline (baseline-c2.json, else baseline-c1.json)
  if (TAV_OPEN() && !POLITY_OPEN()) {   // from c3 every hold keeps a polity record, so no hold hashes as at c2
    const cb = ['c2', 'c1'].map((st) => ({ st, f: baselineFile(st) })).find((x) => existsSync(x.f));
    if (!cb) bad.push('no tools/out/baseline-c2.json or baseline-c1.json for the no-tavern rows');
    else {
      const B = JSON.parse(readFileSync(cb.f, 'utf8')), nt = [];
      let n = 0;
      for (const [fx, f] of Object.entries(fixtures)) { const was = (B.fixtures || {})[fx]; if (f.missing || f.tav !== false || !was) continue; n++; if (f.day !== was.day || f.day2 !== was.day2) nt.push(`${fx} (no tavern hall): day ${f.day} day2 ${f.day2} (baseline-${cb.st} ${was.day} ${was.day2})`); }
      for (const r of results) for (const [d, h] of Object.entries((B.bot || {})[r.seed] || {})) { if (r.failed || (r.tavDay !== null && +d >= r.tavDay)) continue; n++; if (r.hashes[d] !== h) nt.push(`seed ${r.seed} day ${d} (no tavern yet): ${r.hashes[d]} (baseline-${cb.st} ${h})`); }
      report.noTavern = { against: cb.st, checked: n, differ: nt };
      console.log(`legacy hashes, no tavern: ${nt.length ? `FAIL ${nt.length} of ${n} differ from` : `${n} hashes identical to`} baseline-${cb.st} (fixtures with no tavern hall; seed checkpoints before the tavern opened: ${results.map((r) => `${r.seed}@${r.tavDay ?? '-'}`).join(', ')})`);
      bad.push(...nt);
      writeFileSync(outF, JSON.stringify(report, null, 1) + '\n');
    }
  }
  if (write) {
    if (bad.length) { console.log(`legacy hashes: FAIL not written: ${bad.join(' | ')}`); process.exitCode = 1; return; }
    const b = { stage, commit, date: report.date, peoples2: atLeast('w4'), climate2: W5_OPEN(), air: W5_OPEN(), arrivals: ARRIVALS_OPEN(), polity: POLITY_OPEN(), citytype: CITYTYPE_OPEN(), pacts: PACTS_OPEN(), power: POWER_OPEN(), gearwork: GEARWORK_OPEN(), seeds, days, checkDays: report.checkDays, summary, bot: Object.fromEntries(results.map((r) => [r.seed, r.hashes])), fixtures: Object.fromEntries(Object.entries(fixtures).map(([n, f]) => [n, { day: f.day, day2: f.day2 }])) };
    mkdirSync(dirname(baselineFile(stage)), { recursive: true });
    writeFileSync(baselineFile(stage), JSON.stringify(b, null, 1) + '\n');
    console.log(`legacy hashes: wrote tools/out/baseline-${stage}.json (${commit}; ${seeds.length} seeds x ${b.checkDays.length} checkpoints, ${Object.keys(b.fixtures).length} fixtures) in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    return;
  }
  for (const r of results) for (const [d, h] of Object.entries(base.b.bot[r.seed] || {})) if (!r.failed && r.hashes[d] !== h) bad.push(`seed ${r.seed} day ${d}: ${r.hashes[d]} (baseline ${h})`);
  for (const [n, f] of Object.entries(base.b.fixtures || {})) { const c = fixtures[n] || {}; if (c.day !== f.day || c.day2 !== f.day2) bad.push(`${n}: day ${c.day} day2 ${c.day2} (baseline ${f.day} ${f.day2})`); }
  for (const l of bad) console.log(`FAIL ${l}`);
  console.log(`legacy hashes: ${bad.length ? `FAIL ${bad.length} differ from` : 'identical to'} baseline-${base.st} (${base.b.commit}): ${seeds.length} seeds x ${report.checkDays.length} checkpoints, ${Object.keys(base.b.fixtures || {}).length} fixtures, in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  if (bad.length) process.exitCode = 1;
}

// ---- Stage W6 (EMBERCROWN-WORLD.md 12.8, W6.7): the W6 soak -----------------------------------------------------------
// The W6 content (biome flora and fauna, the eight chains, furniture and bathing rooms, creeds, festivals, incidents
// and traits, carts) plays in realm holds at people Stage 2 only (realm-less holds keep the legacy hashes), so the soak
// plays realm holds: in each world seed k (built with history, as the game builds it), the region the W3 realm soak
// picks (the first embarkable region with a caravan source in hash32(k, rx, ry, 'w3bot') order), bot v4 with every
// system for 300 days, 3 holds at a time. Oracle (W6.7): survival (alive on the last day, mean over the holds) no worse
// than W5_REF by more than 10 %; every save (EC3 blob on the last day) < 150 KB; tick p95 (each hold's last day) < 1.2 ms.
// Also enforced: every run clean, every save reloads to its hash. W5_REF is the same soak on the W5 gate tree (f6507c4,
// v0.4.8: this file copied into a worktree of it, run with --ref; it writes tools/out/colonybot/w6-ref.json).
const W6_ROWS = Object.freeze({ seeds: 5, days: 300, survival: 0.10, saveKB: 150, tickP95: 1.2 });
// Measured 2026-11-30 (44 min, 5 holds at a time): worlds 1 and 3 (elderwood) fall to bites by day 30 with their
// founding three, 4 (moor) and 5 (taiga) fall late (taint, wounds, starvation), 2 (redscar) stands at 16 of 40
const W5_REF = Object.freeze({ commit: 'f6507c4', seeds: [1, 2, 3, 4, 5], days: 300, aliveMean: 3.4, alive: [0, 16, 0, 0, 1], peakMean: 13.4, kbMean: 49.24 });
/** The W3 soak's pick in world `wseed` (colonybot.mjs w3Regions, first region only): built with history. */
async function w6Pick(wseed) {
  const [{ buildRealm }, { idx, isEmbarkable }, { hash32 }, { realmField }, CV, { bindRoles }, { regionOpts }] = await Promise.all([import('../js/game/realm/gen.js'), import('../js/game/realm/query.js'), import('../js/game/core/rand.js'), import('../js/game/core/setup.js'), import('../js/game/colony/caravans.js'), import('../js/game/colony/factions.js'), import('../js/game/realm/region.js')]);
  const realm = buildRealm({ seed: wseed }, { history: true }), regions = [];
  for (let ry = 0; ry < realm.n; ry++) for (let rx = 0; rx < realm.n; rx++) if (isEmbarkable(realm, idx(realm, rx, ry))) regions.push({ rx, ry, k: hash32(wseed, rx, ry, 'w3bot') >>> 0 });
  regions.sort((a, b) => a.k - b.k || a.rx - b.rx || a.ry - b.ry);
  for (const g of regions) {
    const probe = { realm: realmField(realm, g.rx, g.ry), rt: { realm }, colony: { factions: { league: 0, hearthwatch: 10, gutterkin: -20 } } };
    bindRoles(probe, realm);
    if (CV.caravanSources(probe, realm).length) return { rx: g.rx, ry: g.ry, biome: regionOpts(realm, g.rx, g.ry).biome };
  }
  return null;
}
/** One W6 soak hold in this process: bot v4 (colonybot.mjs runBot4Realm, record on) and its save, reload and W6 counts. */
async function w6One(wseed, days) {
  const p = await w6Pick(wseed);
  if (!p) return { wseed, days, failed: 'no embarkable region with a caravan source' };
  const [{ runBot4Realm }, { saveBlob, loadBlob }, { stateHash }] = await Promise.all([import('./colonybot.mjs'), import('../js/game/save/colonysave.js'), import('../js/game/core/state.js')]);
  const r = await runBot4Realm({ wseed, rx: p.rx, ry: p.ry, days, record: true });
  const s = r.s, m = r.metrics, ser = (m.series || []).filter((x) => typeof x.tickP95 === 'number');
  const errors = m.checks.filter((c) => !c.ok && !c.info && !c.na && /exception|state valid/.test(c.name)).map((c) => `${c.name}: ${c.detail}`);
  let blobKB = null, reload = null;
  try { const b = await saveBlob(s); blobKB = +(b.length / 1024).toFixed(1); const s2 = await loadBlob(b); reload = stateHash(s2) === stateHash(s) ? true : 'hash differs'; } catch (e) { reload = `error ${e.message}`; }
  const c = s.colony || {}, fest = c.fest || null, creed = c.creed || null, carts = c.carts || null;
  return {
    wseed, rx: p.rx, ry: p.ry, biome: p.biome, days, hash: r.hash, ms: r.ms, errors, blobKB, reload,
    alive: m.colonists.alive, total: m.colonists.total, peak: m.colonists.peak, fallen: c.fallen === true, deathCauses: m.deathCauses,
    hamletDay: m.hamletDay ?? null, tickP95: ser.length ? ser[ser.length - 1].tickP95 : null, tickP95Worst: Math.max(0, ...ser.map((x) => x.tickP95)),
    w6: { festivals: fest ? fest.held : null, creedKeepers: creed && Array.isArray(creed.of) ? creed.of.length : null, talks: creed ? creed.talks ?? null : null, conversions: creed ? creed.conv ?? null : null, cartRuns: carts ? carts.runs ?? null : null },
  };
}
/** --w6-soak (see above): the holds in child processes, `jobs` at a time. */
async function w6Soak() {
  const span = (a) => { const [x, y] = a.split('-').map(Number); return y ? Array.from({ length: y - x + 1 }, (_, k) => x + k) : [x]; };
  const seeds = span(arg('seeds', `1-${W6_ROWS.seeds}`)), days = +arg('days', W6_ROWS.days), jobs = +arg('jobs', '3'), ref = has('--ref'), t0 = Date.now();
  const results = new Array(seeds.length);
  let next = 0;
  const worker = async () => { while (next < seeds.length) { const k = next++; results[k] = await new Promise((res) => {
    const ch = spawn(process.execPath, [fileURLToPath(import.meta.url), `--w6-one=${seeds[k]}`, `--days=${days}`], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', errt = ''; ch.stdout.on('data', (d) => { out += d; }); ch.stderr.on('data', (d) => { errt += d; });
    ch.on('exit', (code) => { try { res(JSON.parse(out.trim().split('\n').pop())); } catch (_) { res({ wseed: seeds[k], days, failed: `exit ${code}: ${errt.slice(-400)}` }); } });
  }); } };
  await Promise.all(Array.from({ length: Math.min(jobs, seeds.length) }, worker));
  const okr = results.filter((r) => !r.failed), mean = (v) => (v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : null);
  const aliveMean = mean(okr.map((r) => r.alive)), peakMean = mean(okr.map((r) => r.peak)), kbMean = mean(okr.map((r) => r.blobKB || 0));
  const kbMax = Math.max(0, ...okr.map((r) => r.blobKB || 0)), tick = Math.max(0, ...okr.map((r) => r.tickP95 || 0)), tickWorst = Math.max(0, ...okr.map((r) => r.tickP95Worst || 0));
  let commit = 'unknown'; try { commit = spawnSync('git', ['-C', ROOT, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim(); } catch (_) { /* no git */ }
  const bad = [];
  for (const r of results) {
    if (r.failed) { bad.push(`world ${r.wseed}: ${r.failed}`); continue; }
    if (r.errors.length) bad.push(`world ${r.wseed}: ${r.errors.join('; ')}`);
    if (r.reload !== true) bad.push(`world ${r.wseed}: save and reload ${r.reload}`);
  }
  const comparable = W5_REF.aliveMean !== null && days === W5_REF.days && seeds.join() === W5_REF.seeds.join();
  const d = comparable && W5_REF.aliveMean ? (aliveMean - W5_REF.aliveMean) / W5_REF.aliveMean : null;
  const pct = (x) => (x === null ? '?' : `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)} %`);
  const rows = ref ? [] : [
    { name: `survival no worse than W5 by more than ${W6_ROWS.survival * 100} %`, ok: d !== null && d >= -W6_ROWS.survival, info: !comparable,
      detail: comparable ? `alive ${aliveMean} vs W5 ${W5_REF.aliveMean} (${pct(d)}; per world ${okr.map((r) => r.alive).join(', ')} vs ${W5_REF.alive.join(', ')}), peak ${peakMean} vs ${W5_REF.peakMean}` : `alive ${aliveMean}; W5_REF is seeds ${W5_REF.seeds} x ${W5_REF.days} days (${W5_REF.aliveMean === null ? 'not measured' : W5_REF.aliveMean})` },
    { name: `save < ${W6_ROWS.saveKB} KB on day ${days} (every hold)`, ok: okr.length > 0 && kbMax < W6_ROWS.saveKB, detail: `largest ${kbMax} KB, mean ${kbMean} KB${W5_REF.kbMean !== null && comparable ? ` (W5 ${W5_REF.kbMean} KB)` : ''}` },
    { name: `tick p95 < ${W6_ROWS.tickP95} ms (last day, ${Math.min(jobs, seeds.length)} holds at a time)`, ok: okr.length > 0 && tick < W6_ROWS.tickP95, detail: `${tick} ms (worst day ${tickWorst} ms)` },
    { name: 'runs clean, every save reloads to its hash', ok: !bad.length && okr.length === seeds.length, detail: bad.length ? `${bad.length} problems` : `${results.length} holds` },
  ];
  const pass = rows.every((x) => x.ok || x.info);
  console.log(`Stage W6 soak${ref ? ' (W5 reference run)' : ''}: bot v4 in ${seeds.length} realm holds x ${days} days, every system (${commit})`);
  for (const r of results) {
    if (r.failed) { console.log(`  world ${r.wseed}: FAILED ${r.failed}`); continue; }
    const w = r.w6;
    console.log(`  world ${r.wseed} ${r.rx},${r.ry} (${r.biome}): ${r.alive}/${r.total} alive (peak ${r.peak})${r.fallen ? ' FALLEN' : ''}, ${r.blobKB} KB, tick p95 ${r.tickP95} ms (worst day ${r.tickP95Worst}); festivals ${w.festivals}, creed keepers ${w.creedKeepers}, talks ${w.talks}, conversions ${w.conversions}, cart runs ${w.cartRuns}${Object.keys(r.deathCauses || {}).length ? `; deaths ${JSON.stringify(r.deathCauses)}` : ''} [${(r.ms / 60000).toFixed(1)} min]`);
  }
  for (const x of rows) console.log(`  ${x.ok ? 'ok  ' : x.info ? 'info' : 'FAIL'} ${x.name}: ${x.detail}`);
  for (const l of bad.slice(0, 12)) console.log(`    FAIL ${l}`);
  const outF = resolve(ROOT, arg('out', `tools/out/colonybot/${ref ? 'w6-ref' : 'w6'}.json`));
  mkdirSync(dirname(outF), { recursive: true });
  writeFileSync(outF, JSON.stringify({ what: `W6.7: the W6 soak${ref ? ', W5 reference' : ''} (EMBERCROWN-WORLD.md 12.8)`, commit, date: new Date().toISOString().slice(0, 10), seeds, days, rows: W6_ROWS, ref: W5_REF, summary: { aliveMean, peakMean, kbMean, kbMax, tick, tickWorst }, checks: rows, pass, problems: bad, ms: Date.now() - t0, results }, null, 1) + '\n');
  if (ref) console.log(`W5_REF = { commit: '${commit}', seeds: [${seeds.join(', ')}], days: ${days}, aliveMean: ${aliveMean}, alive: [${okr.map((r) => r.alive).join(', ')}], peakMean: ${peakMean}, kbMean: ${kbMean} }${bad.length ? ` (problems: ${bad.join(' | ')})` : ''}`);
  console.log(`gate w6 soak [${seeds.length} holds x ${days} days, ${((Date.now() - t0) / 60000).toFixed(1)} min]: ${ref ? (bad.length ? 'REFERENCE WITH PROBLEMS' : 'REFERENCE') : `${rows.filter((x) => !x.info && x.ok).length}/${rows.filter((x) => !x.info).length} rows hold - ${pass ? 'PASS' : 'FAIL'}`}`);
  if (!pass || (ref && results.some((r) => r.failed))) process.exitCode = 1;
}
// ---- Stage C2 (EMBERCROWN-CITY.md 3.2, 3.3 gate rows, 11, 12.3; step C2.10): the 300-day soak at 150 people ----------
// A 128 x 128 x 20 hold founded from a fixed seed text and grown to 150 people (tools/lib/populate.mjs: generated
// colonists at the Hearth), on the scale rules (s.rules 2) and the arrivals rules (s.st.v 2, as a new hold is founded),
// every Stage 2 system, no player. The soak's relief (it measures the engine at 150 people, not a bot's farming, building
// or defence): at each dawn the living are topped back up to 150 with generated arrivals and the meals to 3 days for
// them, and at each hour the hostile entries are taken off the threat queue before they arrive and every live raid is
// ended as repelled (threat/raiders.js endRaid). Without it the hold, with no beds, rooms or walls, falls by day 38 and
// cannot be held at 150 even with arrivals (90 deaths a day by day 90): moods sink and the Taint kills people (C2.10 found
// Husks rising from the turned and the unburied, against the owner's decision; v0.5.3 removed the rising: people/death.js). Oracle (C2.10): runs clean; the state valid every 30 days;
// the living never above the hard cap (200); tick mean < 0.8 ms and p95 < 1.8 ms on the last day (the hard row); the
// deflate slot blob < 150 KB and the sync quick-save < 200 KB (written in < 8 ms desktop) on the last day; the last
// day's save reloads to its hash. --write-fixture saves the last day (with its world record) as
// tools/fixtures/v6-c2-pop150.ecsave (+ sidecar; made with --days=30: 150 people before the soak's churn), the fixture 10.4 names (continued 2 days by the legacy row from c2, hashes in baseline-c2.json).
const C2_SOAK = Object.freeze({ pop: 150, days: 300, seed: 'C2-SOAK', w: 128, tickMean: 0.8, tickP95: 1.8, blobKB: 150, quickKB: 200, quickMs: 8, hardCap: 200, checkEvery: 30 });
async function c2Soak({ polity = false, defPop = C2_SOAK.pop, defDays = C2_SOAK.days, seed = C2_SOAK.seed } = {}) {
  const days = +arg('days', String(defDays)), pop = +arg('pop', String(defPop)), t00 = Date.now();
  const [{ installSim }, { stateHash, checkState }, { tick }, { saveBlob, loadBlob, saveBlobSync, loadBlobSync }, { TICKS_PER_DAY, TICKS_PER_HOUR }, { populatedHold, layMeals, addPeople }, codec] = await Promise.all([
    import('../js/game/core/setup.js'), import('../js/game/core/state.js'), import('../js/game/core/sim.js'), import('../js/game/save/colonysave.js'),
    import('../js/game/core/time.js'), import('./lib/populate.mjs'), import('../js/game/save/codec.js')]);
  const [{ incidentDef, isHostile }, { endRaid }] = await Promise.all([import('../js/game/threat/incidents.js'), import('../js/game/threat/raiders.js')]);
  installSim({ stage: '2' });
  const { s, spots } = await populatedHold({ w: C2_SOAK.w, pop, seed, mealDays: 3 });
  s.rules = 2; s.st.v = 2;
  // C3.8: the C3 soak keeps a polity record from the start (as a new hold does once POLITY is on) and plays the bot's
  // politics policy (colonybot.mjs makePolityBot) after each tick; unrest (city/unrest.js holdUnrest) read at each day's end
  const [pb, UR, CI] = polity ? await Promise.all([import('./colonybot.mjs').then((m) => m.makePolityBot()), import('../js/game/city/unrest.js'), import('../js/game/city/circles.js')]) : [null, null, null];
  if (CI) CI.ensurePolity(s);
  const unrest = [], aliveDays = [];
  const living = () => s.col.filter((c) => !c.hp.dead).length;
  const meals = () => { let n = 0; for (const it of s.items) if (it && it.k === 'meal') n += it.n | 0; return n; };
  const errors = [], series = [];
  let peak = living(), relief = 0, held = 0, arrived = 0, repelled = 0, lastT = [];
  const DAWN = 6 * TICKS_PER_HOUR;
  for (let d = 1; d <= days; d++) {
    const last = d === days, t = [];
    const end = d * TICKS_PER_DAY;
    try {
      while (s.tick < end) {
        if (s.tick % TICKS_PER_DAY === DAWN) { arrived += await addPeople(s, pop, { spots }); const want = 3 * living() - meals(); if (want > 0) { await layMeals(s, want, { spots }); relief += want; } }
        if (s.tick % TICKS_PER_HOUR === 0 && s.st.queue.length) { const n0 = s.st.queue.length; s.st.queue = s.st.queue.filter((e) => !isHostile(incidentDef(e.inc))); held += n0 - s.st.queue.length; }
        if (s.tick % TICKS_PER_HOUR === 0) for (const r of s.raids.slice()) if (r.stage !== 'ended') { endRaid(s, r, 'repelled'); repelled++; }
        if (last) { const a = performance.now(); tick(s); t.push(performance.now() - a); } else tick(s);
        if (pb) pb.onTick(s);
      }
    } catch (e) { errors.push(`day ${d}: ${String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')}`); break; }
    const n = living(); peak = Math.max(peak, n);
    if (UR) { unrest.push(UR.holdUnrest(s)); aliveDays.push(n); }
    if (d % C2_SOAK.checkEvery === 0 || last) { const e = checkState(s); if (e.length) errors.push(`day ${d} state: ${e.slice(0, 3).join('; ')}`); series.push({ day: d, alive: n, total: s.col.length, meals: meals(), held, arrived, repelled }); console.error(`c2 soak: day ${d}, ${n} alive (${arrived} arrived, ${held} hosts held off, ${repelled} raids ended), ${((Date.now() - t00) / 60000).toFixed(1)} min`); }
    if (last) lastT = t;
  }
  const srt = lastT.slice().sort((a, b) => a - b), r3 = (x) => +(+x).toFixed(3);
  const tickMean = srt.length ? srt.reduce((a, b) => a + b, 0) / srt.length : null, tickP95 = srt.length ? srt[Math.floor(srt.length * 0.95)] : null;
  const blob = await saveBlob(s), h = stateHash(s);
  let quick = null, quickMs = null;
  for (let k = 0; k < 4; k++) { const a = performance.now(); quick = saveBlobSync(s, codec.QUICK_COMP); const m = performance.now() - a; if (k) quickMs = quickMs === null ? m : Math.min(quickMs, m); }
  const reload = stateHash(await loadBlob(blob)) === h && stateHash(loadBlobSync(quick)) === h;
  const res = { days, pop, alive: living(), total: s.col.length, peak, relief, held, arrived, repelled, hash: h, tick: s.tick, tickMeanMs: r3(tickMean), tickP95Ms: r3(tickP95), tickMaxMs: srt.length ? r3(srt[srt.length - 1]) : null,
    blobKB: +(blob.length / 1024).toFixed(1), quickKB: +(quick.length / 1024).toFixed(1), quickMs: r3(quickMs), reload, errors, series, ms: Date.now() - t00 };
  if (pb) {
    const act = CI.activeCircles(s);
    res.polity = { aliveMean: aliveDays.length ? +(aliveDays.reduce((a, b) => a + b, 0) / aliveDays.length).toFixed(1) : 0, aliveMin: Math.min(...aliveDays), unrest, over: unrest.filter((u) => u > C3_SOAK.unrestMax).length, maxUnrest: Math.max(0, ...unrest), meanUnrest: unrest.length ? +(unrest.reduce((a, b) => a + b, 0) / unrest.length).toFixed(1) : 0,
      circles: act.map((c) => `${c.id} pw ${c.pw} st ${c.st} n ${c.n}`), granted: pb.X.granted, refused: pb.X.refused, speeches: pb.X.speeches, failed: pb.X.failed };
  }
  if (!polity && has('--write-fixture')) {
    const f = join(ROOT, 'tools/fixtures/v6-c2-pop150.ecsave'), fx = await saveBlob(s, codec.COMP.DEFLATE, { embed: true });   // with its world record, as an export
    writeFileSync(f, fx);
    let commit = 'unknown', dirty = false; try { commit = spawnSync('git', ['-C', ROOT, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim(); dirty = !!spawnSync('git', ['-C', ROOT, 'status', '--porcelain', '--', 'js'], { encoding: 'utf8' }).stdout.trim(); } catch (_) { /* no git */ }
    const side = { file: 'v6-c2-pop150.ecsave', what: `The C2.10 soak hold (EMBERCROWN-CITY.md 10.4): a 128 x 128 x 20 hold grown to ${pop} people, s.rules 2 and s.st.v 2, every Stage 2 system, meals topped up at each dawn, at the end of game day ${days}.`,
      made: `node tools/gate.mjs --c2-soak --days=${days} --pop=${pop} --write-fixture`, commit, dirty, bytes: fx.length, stateVersion: codec.readAnyHeader(fx).header.stateVersion, tick: s.tick, hashAtSave: h, alive: res.alive, total: res.total };
    writeFileSync(join(ROOT, 'tools/fixtures/v6-c2-pop150.json'), JSON.stringify(side, null, 1) + '\n');
    res.fixture = 'tools/fixtures/v6-c2-pop150.ecsave';
  }
  return res;
}
/** --c2-soak: the soak in a child process (its own heap and JIT), its rows printed and written to tools/out/c2-soak.json. */
async function c2SoakMain() {
  const days = +arg('days', String(C2_SOAK.days)), pop = +arg('pop', String(C2_SOAK.pop));
  const r = await new Promise((res) => {
    const ch = spawn(process.execPath, [fileURLToPath(import.meta.url), '--c2-one', `--days=${days}`, `--pop=${pop}`, ...(has('--write-fixture') ? ['--write-fixture'] : [])], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; ch.stdout.on('data', (d) => { out += d; });
    ch.on('exit', (code) => { try { res(JSON.parse(out.trim().split('\n').pop())); } catch (_) { res({ failed: `exit ${code}` }); } });
  });
  const full = days === C2_SOAK.days && pop === C2_SOAK.pop;
  const rows = r.failed ? [{ name: 'runs', ok: false, detail: r.failed }] : [
    { name: 'runs clean, the state valid every 30 days', ok: !r.errors.length, detail: r.errors.length ? r.errors.slice(0, 3).join(' | ') : `${r.series.length} checks` },
    { name: `the living never above the hard cap (${C2_SOAK.hardCap})`, ok: r.peak <= C2_SOAK.hardCap, detail: `peak ${r.peak}, day ${r.days}: ${r.alive} alive of ${r.total}` },
    { name: `tick mean < ${C2_SOAK.tickMean} ms, p95 < ${C2_SOAK.tickP95} ms (last day, ${r.alive} people)`, ok: r.tickMeanMs < C2_SOAK.tickMean && r.tickP95Ms < C2_SOAK.tickP95, detail: `mean ${r.tickMeanMs} ms, p95 ${r.tickP95Ms} ms, max ${r.tickMaxMs} ms` },
    { name: `slot blob < ${C2_SOAK.blobKB} KB, sync quick-save < ${C2_SOAK.quickKB} KB in < ${C2_SOAK.quickMs} ms`, ok: r.blobKB < C2_SOAK.blobKB && r.quickKB < C2_SOAK.quickKB && r.quickMs < C2_SOAK.quickMs, detail: `blob ${r.blobKB} KB, quick ${r.quickKB} KB in ${r.quickMs} ms` },
    { name: 'the last day reloads to its hash (blob and quick-save)', ok: r.reload === true, detail: `${r.hash}` },
  ];
  for (const x of rows) console.log(`  ${x.ok ? 'ok  ' : 'FAIL'} ${x.name}: ${x.detail}`);
  mkdirSync(join(ROOT, 'tools/out'), { recursive: true });
  writeFileSync(join(ROOT, 'tools/out/c2-soak.json'), JSON.stringify({ what: 'C2.10: the 300-day soak at 150 people (EMBERCROWN-CITY.md 3.3, 12.3)', date: new Date().toISOString().slice(0, 10), rows: C2_SOAK, result: r }, null, 1) + '\n');
  const ok = rows.every((x) => x.ok);
  console.log(`gate c2 soak [${pop} people x ${days} days${full ? '' : ' (short)'}, ${((r.ms || 0) / 60000).toFixed(1)} min]: ${ok ? 'PASS' : 'FAIL'}`);
  if (!ok) process.exitCode = 1;
}
// ---- Stage C3 (EMBERCROWN-CITY.md 5.6, 12.4; step C3.8): the 300-day soak at 100+ people with the politics policy -------
// The C2 soak's hold and relief (c2Soak above: generated people topped up at each dawn, meals laid, hostile entries held
// off; it measures the polity and the engine, not a bot's farming or defence) at 110 people, with a polity record from day 0
// and the bot's politics policy (colonybot.mjs makePolityBot). Oracle (C3.8): unrest (city/unrest.js holdUnrest, read at
// each day's end) above 55 (the riot band) on fewer than 10 % of days; the tick budgets of C2 hold (mean < 0.8 ms, p95 <
// 1.8 ms on the last day); runs clean, the state valid every 30 days; saves under the C2 rows and reload to their hash.
const C3_SOAK = Object.freeze({ pop: 110, days: 300, seed: 'C3-SOAK', unrestMax: 55, overPct: 10 });
async function c3SoakMain() {
  const days = +arg('days', String(C3_SOAK.days)), pop = +arg('pop', String(C3_SOAK.pop));
  const r = await new Promise((res) => {
    const ch = spawn(process.execPath, [fileURLToPath(import.meta.url), '--c3-one', `--days=${days}`, `--pop=${pop}`], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; ch.stdout.on('data', (d) => { out += d; });
    ch.on('exit', (code) => { try { res(JSON.parse(out.trim().split('\n').pop())); } catch (_) { res({ failed: `exit ${code}` }); } });
  });
  const full = days === C3_SOAK.days && pop === C3_SOAK.pop, P = r.polity || {};
  const pct = P.unrest && P.unrest.length ? (100 * P.over) / P.unrest.length : 100;
  const rows = r.failed ? [{ name: 'runs', ok: false, detail: r.failed }] : [
    { name: 'runs clean, the state valid every 30 days', ok: !r.errors.length, detail: r.errors.length ? r.errors.slice(0, 3).join(' | ') : `${r.series.length} checks` },
    { name: `100+ people (the living at each day's end: mean >= 100; never above the hard cap ${C2_SOAK.hardCap})`, ok: P.aliveMean >= 100 && r.peak <= C2_SOAK.hardCap, detail: `mean ${P.aliveMean}, min ${P.aliveMin}, peak ${r.peak}; day ${r.days}: ${r.alive} alive of ${r.total}` },
    { name: `unrest above ${C3_SOAK.unrestMax} on < ${C3_SOAK.overPct} % of days (politics policy)`, ok: pct < C3_SOAK.overPct, detail: `${P.over} of ${(P.unrest || []).length} days (${pct.toFixed(1)} %), max ${P.maxUnrest}, mean ${P.meanUnrest}; petitions granted ${P.granted}, refused ${P.refused}, speeches ${P.speeches}; circles: ${(P.circles || []).join('; ') || 'none'}` },
    { name: `tick mean < ${C2_SOAK.tickMean} ms, p95 < ${C2_SOAK.tickP95} ms (last day, ${r.alive} people)`, ok: r.tickMeanMs < C2_SOAK.tickMean && r.tickP95Ms < C2_SOAK.tickP95, detail: `mean ${r.tickMeanMs} ms, p95 ${r.tickP95Ms} ms, max ${r.tickMaxMs} ms` },
    // info at c3 (the C2 save rows; C3.8 found the soak hold's colonist records, not the polity record, grow the saves:
    // 192 KB at day 150 with and without a polity record, the polity record 6.8 KB of JSON)
    { name: `slot blob < ${C2_SOAK.blobKB} KB, sync quick-save < ${C2_SOAK.quickKB} KB in < ${C2_SOAK.quickMs} ms (info: the C2 rows)`, ok: r.blobKB < C2_SOAK.blobKB && r.quickKB < C2_SOAK.quickKB && r.quickMs < C2_SOAK.quickMs, info: true, detail: `blob ${r.blobKB} KB, quick ${r.quickKB} KB in ${r.quickMs} ms` },
    { name: 'the last day reloads to its hash (blob and quick-save)', ok: r.reload === true, detail: `${r.hash}` },
  ];
  for (const x of rows) console.log(`  ${x.ok ? 'ok  ' : x.info ? 'info' : 'FAIL'} ${x.name}: ${x.detail}`);
  mkdirSync(join(ROOT, 'tools/out'), { recursive: true });
  writeFileSync(join(ROOT, 'tools/out/c3-soak.json'), JSON.stringify({ what: 'C3.8: the 300-day soak at 110 people with the politics policy (EMBERCROWN-CITY.md 5.6, 12.4)', date: new Date().toISOString().slice(0, 10), rows: C3_SOAK, result: r }, null, 1) + '\n');
  const ok = rows.every((x) => x.ok || x.info);
  console.log(`gate c3 soak [${pop} people x ${days} days${full ? '' : ' (short)'}, ${((r.ms || 0) / 60000).toFixed(1)} min]: ${ok ? 'PASS' : 'FAIL'}`);
  if (!ok) process.exitCode = 1;
}
if (has('--c2-one')) { console.log(JSON.stringify(await c2Soak())); process.exit(0); }
if (has('--c3-one')) { console.log(JSON.stringify(await c2Soak({ polity: true, defPop: C3_SOAK.pop, defDays: C3_SOAK.days, seed: C3_SOAK.seed }))); process.exit(0); }
if (has('--c3-soak')) { await c3SoakMain(); process.exit(process.exitCode || 0); }
if (has('--c2-soak')) { await c2SoakMain(); process.exit(process.exitCode || 0); }

// ---- Stage C4 (EMBERCROWN-CITY.md 12.5, C4.7) ----------------------------------------------------------------------------
// --c4-crown: the legacy seed's game (bot v4, the climate and the air, the tavern and politics policies) plus the Crown research
// policy (colonybot.mjs makeCrownBot); oracle: >= C4_ROWS.crown Crown techs known by day C4_ROWS.days on seed C4_ROWS.seed
async function c4Crown() {
  if (!globalThis.location) globalThis.location = { search: PEOPLES_URL };
  await openW5();
  const days = +arg('days', String(C4_ROWS.days)), seed = +arg('seed', String(C4_ROWS.seed)), full = days >= C4_ROWS.days, t0 = Date.now();
  const [{ runBot4 }, CB, RS] = await Promise.all([import('./lib/bot4.mjs'), import('./colonybot.mjs'), import('../js/game/colony/research.js')]);
  const tb = await CB.makeTavernBot(), pb = await CB.makePolityBot(), cb = await CB.makeCrownBot();
  let openDay = null, fourDay = null;
  const r = await runBot4({ seed, days, onTick: (s) => { tb.onTick(s); pb.onTick(s); cb.onTick(s); },
    onDay: (s, d) => { if (openDay === null && RS.eraOpen(s, 'crown')) openDay = d; if (fourDay === null && cb.known(s).length >= C4_ROWS.crown) fourDay = d; } });
  const known = cb.known(r.s), errors = r.metrics.checks.filter((c) => !c.ok && !c.info && !c.na && /exception|state valid/.test(c.name)).map((c) => `${c.name}: ${c.detail}`);
  const ok = known.length >= C4_ROWS.crown && !errors.length;
  const res = { seed, days, crownOpenDay: openDay, fourCrownDay: fourDay, known, tier: r.s.colony.tier, alive: r.metrics.colonists.alive, started: cb.X.started, failed: cb.X.failed, errors, ms: Date.now() - t0 };
  if (full) writeFileSync(join(ROOT, 'tools/out/c4-crown.json'), JSON.stringify({ what: 'C4.7: bot v4 with the Crown research policy (EMBERCROWN-CITY.md 12.5)', date: new Date().toISOString().slice(0, 10), rows: C4_ROWS, result: res }, null, 1) + '\n');
  console.log(JSON.stringify(res));
  console.log(`gate c4 crown [seed ${seed} x ${days} days${full ? '' : ' (short)'}]: ${known.length} Crown techs (${known.join(', ') || 'none'}), era open day ${openDay ?? '-'}, 4th by day ${fourDay ?? '-'}: ${ok ? 'PASS' : full ? 'FAIL' : 'INFO'}`);
  if (!ok && full) process.exitCode = 1;
}
// --c4-saves: every legacy fixture continued 2 days as the game loads it since the flip (the 'treasury', 'lawcodes' and 'reach'
// sub-record migrations): the records are made, state valid at day 1, a reload at +1 h keeps the 2-day hash, and a second load
// runs no ERAS2 migration again (idempotent)
async function c4Saves() {
  if (!globalThis.location) globalThis.location = { search: PEOPLES_URL };
  await openW5();
  // the sim and the city modules first: each registers its sub-record migrations at import, as js/main.js has them before a load
  await Promise.all([import('../js/game/core/sim.js'), import('../js/game/city/index.js'), import('../js/game/colony/trade.js'), import('../js/game/people/mood.js'), import('../js/game/city/laws.js')]);
  const [{ loadBlob }, { runSubMigrations }] = await Promise.all([import('../js/game/save/colonysave.js'), import('../js/game/core/state.js')]);
  const bad = [], lines = [];
  for (const n of W7_FIXTURES.concat(C2_FIXTURES, T_FIXTURES)) {
    const f = join(ROOT, 'tools/fixtures', `${n}.ecsave`);
    if (!existsSync(f)) { bad.push(`${n}: fixture missing`); continue; }
    const b = new Uint8Array(readFileSync(f));
    const s = await loadBlob(b);
    const first = runSubMigrations(s, { flags: { POLITY: true, ERAS2: true } }), again = runSubMigrations(s, { flags: { POLITY: true, ERAS2: true } });
    const made = ['treasury', 'reach'].filter((k) => s.colony && s.colony[k]);
    if (!made.includes('treasury') || !made.includes('reach')) bad.push(`${n}: records after load ${made.join(',') || 'none'}`);
    if (again.some((x) => ['treasury', 'lawcodes', 'reach'].includes(x))) bad.push(`${n}: a second load runs ${again.join(',')}`);
    const c = await continueFixture(b, { eras2: true });
    if (!c.checks.stateValidAtDay) bad.push(`${n}: state invalid at day 1: ${c.checks.errs.join('; ')}`);
    if (!c.checks.reloadAtHourSameDay2Hash) bad.push(`${n}: a reload at +1 h changes the 2-day hash`);
    lines.push(`${n}: ran ${first.filter((x) => ['treasury', 'lawcodes', 'reach'].includes(x)).join(',') || '-'}; day2 ${c.day2.hash}`);
  }
  for (const l of lines) console.log(`  ${l}`);
  for (const l of bad) console.log(`FAIL ${l}`);
  console.log(`gate c4 old saves under ERAS2: ${bad.length ? `FAIL ${bad.length}` : `PASS ${lines.length} fixtures`}`);
  if (bad.length) process.exitCode = 1;
}
// ---- Stage C5 (EMBERCROWN-CITY.md 12.6, C5.6) ----------------------------------------------------------------------------
// --c5-one=<seed>: one seed in this process: the legacy seed's game (bot v4, the tavern and politics policies) plus the city
// building policy for the seed's CITY_PLAN type; the primary type each season and the day it first held
async function c5One(seed, days) {
  if (!globalThis.location) globalThis.location = { search: PEOPLES_URL };
  await openW5();
  const [{ runBot4 }, CB, CT] = await Promise.all([import('./lib/bot4.mjs'), import('./colonybot.mjs'), import('../js/game/city/citytype.js')]);
  const tb = await CB.makeTavernBot(), pb = await CB.makePolityBot(), cb = await CB.makeCityBot({ target: CB.CITY_PLAN[seed] || null });
  const held = {}, seasons = [], t0 = Date.now();
  const r = await runBot4({ seed, days, onTick: (s) => { tb.onTick(s); pb.onTick(s); cb.onTick(s); },
    onDay: (s, d) => { const t = CT.typeOf(s); if (t && held[t] === undefined) held[t] = d; if (d % 28 === 0) seasons.push([d, t, CT.secondOf(s), Math.max(0, ...CT.typeBars(s).map((b) => b.score))]); } });
  const errors = r.metrics.checks.filter((c) => !c.ok && !c.info && !c.na && /exception|state valid/.test(c.name)).map((c) => `${c.name}: ${c.detail}`);
  const bars = CT.typeBars(r.s).map((b) => `${b.id} ${b.score}`);
  return { seed, days, plan: CB.CITY_PLAN[seed] || null, type: CT.typeOf(r.s), second: CT.secondOf(r.s), held, seasons, bars, placed: cb.X.built, laws: cb.X.laws.filter((x) => x[3]).map((x) => `${x[1]}:${x[2]}@${x[0]}`),
    alive: r.metrics.colonists.alive, errors, ms: Date.now() - t0 };
}
// --c5-types: seeds in child processes (--jobs at a time); oracle: the primary types held at the last day over all seeds
async function c5Types() {
  const span = (a) => { const [x, y] = a.split('-').map(Number); return y ? Array.from({ length: y - x + 1 }, (_, k) => x + k) : [x]; };
  const days = +arg('days', String(C5_ROWS.days)), full = days >= C5_ROWS.days, t0 = Date.now(), seeds = span(arg('seeds', C5_ROWS.seeds)), jobs = +arg('jobs', '3');
  const res = await new Promise((done) => {
    const out = [], queue = seeds.slice();
    let live = 0;
    const next = () => {
      if (!queue.length) { if (!live) done(out.sort((a, b) => a.seed - b.seed)); return; }
      const sd = queue.shift(); live++;
      const ch = spawn(process.execPath, [...PEOPLES_ARGV(), fileURLToPath(import.meta.url), `--c5-one=${sd}`, `--days=${days}`, `--stage=${stage}`], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
      let txt = '', err = '';
      ch.stdout.on('data', (b) => { txt += b; }); ch.stderr.on('data', (b) => { err += b; });
      ch.on('close', (code) => {
        live--;
        let r = null;
        try { r = JSON.parse(txt.trim().split('\n').pop()); } catch { r = { seed: sd, failed: true, errors: [`exit ${code}: ${err.trim().split('\n').slice(-3).join(' | ')}`] }; }
        out.push(r); console.log(`  seed ${sd}: plan ${r.plan ?? '-'} type ${r.type ?? '-'} (second ${r.second ?? '-'}; held ${JSON.stringify(r.held || {})}) alive ${r.alive ?? '-'}${r.errors && r.errors.length ? ` ERR ${r.errors.join('; ')}` : ''}`);
        next(); if (live < jobs && queue.length) next();
      });
    };
    for (let k = 0; k < Math.min(jobs, seeds.length); k++) next();
  });
  let commit = 'unknown'; try { commit = spawnSync('git', ['-C', ROOT, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim(); } catch (_) { /* no git */ }
  // reached: every primary type a seed held at some day up to the last (the oracle's "reach ... by day 300"), and the last one
  const types = [...new Set(res.flatMap((r) => Object.keys(r.held || {}).concat(r.type ? [r.type] : [])))].sort(), errors = res.flatMap((r) => r.errors || []);
  const ok = types.length >= C5_ROWS.types && !errors.length;
  if (full) writeFileSync(join(ROOT, 'tools/out/c5-types.json'), JSON.stringify({ what: 'C5.6: bot v4 with the city building policy (EMBERCROWN-CITY.md 12.6)', commit, date: new Date().toISOString().slice(0, 10), rows: C5_ROWS, types, results: res, ms: Date.now() - t0 }, null, 1) + '\n');
  console.log(`gate c5 types [seeds ${seeds.join(',')} x ${days} days${full ? '' : ' (short)'}]: ${types.length} primary types reached (${types.join(', ') || 'none'}; ${C5_ROWS.types} needed): ${ok ? 'PASS' : full ? 'FAIL' : 'INFO'}`);
  if (!ok && full) process.exitCode = 1;
}
// --c5-saves: every legacy fixture loaded as the game loads it since the flip (the 'city' sub-record migration): the record
// is made, a second load runs it no more, and the fixture continued 2 days with it is valid and keeps its hash over a reload
async function c5Saves() {
  if (!globalThis.location) globalThis.location = { search: PEOPLES_URL };
  await openW5();
  await Promise.all([import('../js/game/core/sim.js'), import('../js/game/city/index.js'), import('../js/game/colony/trade.js'), import('../js/game/people/mood.js'), import('../js/game/city/laws.js')]);
  const [{ loadBlob }, { runSubMigrations }, CT] = await Promise.all([import('../js/game/save/colonysave.js'), import('../js/game/core/state.js'), import('../js/game/city/citytype.js')]);
  const bad = [], lines = [];
  for (const n of W7_FIXTURES.concat(C2_FIXTURES, T_FIXTURES)) {
    const f = join(ROOT, 'tools/fixtures', `${n}.ecsave`);
    if (!existsSync(f)) { bad.push(`${n}: fixture missing`); continue; }
    const b = new Uint8Array(readFileSync(f));
    const s = await loadBlob(b);
    const first = runSubMigrations(s), again = runSubMigrations(s);
    if (!first.includes('city') || !CT.cityRec(s)) bad.push(`${n}: no city record after load (ran ${first.join(',') || '-'})`);
    if (again.includes('city')) bad.push(`${n}: a second load runs 'city' again`);
    if (CT.cityRec(s) && (CT.typeOf(s) !== null)) bad.push(`${n}: a loaded hold holds a type at once (${CT.typeOf(s)})`);
    const c = await continueFixture(b);
    if (!c.checks.stateValidAtDay) bad.push(`${n}: state invalid at day 1: ${c.checks.errs.join('; ')}`);
    if (!c.checks.reloadAtHourSameDay2Hash) bad.push(`${n}: a reload at +1 h changes the 2-day hash`);
    lines.push(`${n}: ran ${first.join(',') || '-'}; day2 ${c.day2.hash}`);
  }
  for (const l of lines) console.log(`  ${l}`);
  for (const l of bad) console.log(`FAIL ${l}`);
  console.log(`gate c5 old saves under CITYTYPE: ${bad.length ? `FAIL ${bad.length}` : `PASS ${lines.length} fixtures`}`);
  if (bad.length) process.exitCode = 1;
}
// ---- Stage C6 (EMBERCROWN-CITY.md 12.7, C6.8) ----------------------------------------------------------------------------
// --c6-saves: every legacy fixture loaded as the game loads it since the flip, continued 2 days with PACTS on: state valid, a
// reload at +1 h keeps the 2-day hash; a realm fixture (diplomacy live) gains its pact record, a realm-less one never does
async function c6Saves() {
  if (!globalThis.location) globalThis.location = { search: PEOPLES_URL };
  await openW5();
  await Promise.all([import('../js/game/core/sim.js'), import('../js/game/city/index.js'), import('../js/game/colony/trade.js'), import('../js/game/people/mood.js'), import('../js/game/city/laws.js')]);
  const [{ loadBlob }, P, { runSubMigrations }] = await Promise.all([import('../js/game/save/colonysave.js'), import('../js/game/colony/pacts.js'), import('../js/game/core/state.js')]);
  const bad = [], lines = [];
  if (!P.pactsGate()) bad.push('PACTS is closed (js/game/core/flags.js)');
  for (const n of W7_FIXTURES.concat(C2_FIXTURES, T_FIXTURES)) {
    const f = join(ROOT, 'tools/fixtures', `${n}.ecsave`);
    if (!existsSync(f)) { bad.push(`${n}: fixture missing`); continue; }
    const b = new Uint8Array(readFileSync(f));
    const s0 = await loadBlob(b);
    runSubMigrations(s0);
    if (P.pactRows(s0)) bad.push(`${n}: a pact record before any tick`);
    const c = await continueFixture(b);
    if (!c.checks.stateValidAtDay) bad.push(`${n}: state invalid at day 1: ${c.checks.errs.join('; ')}`);
    if (!c.checks.reloadAtHourSameDay2Hash) bad.push(`${n}: a reload at +1 h changes the 2-day hash`);
    lines.push(`${n}: realm ${c.realm}; day2 ${c.day2.hash}`);
  }
  for (const l of lines) console.log(`  ${l}`);
  for (const l of bad) console.log(`FAIL ${l}`);
  console.log(`gate c6 old saves under PACTS: ${bad.length ? `FAIL ${bad.length}` : `PASS ${lines.length} fixtures`}`);
  if (bad.length) process.exitCode = 1;
}
// --c6-one=<wseed>: one realm hold (w6Pick, founded under the arrivals rules) in this process: bot v4 with the tavern,
// politics, city and diplomacy policies; the pact counts, the NPC vassal rows, the owner changes within C6_ROWS.near regions
// and the takes past the 20 % share, the save and reload
async function c6One(wseed, days) {
  if (!globalThis.location) globalThis.location = { search: PEOPLES_URL };
  await openW5();
  const p = await w6Pick(wseed);
  if (!p) return { wseed, days, failed: 'no embarkable region with a caravan source' };
  const [CB, P, { sitesNow }, { TICK }, { saveBlob, loadBlob }, { stateHash }] = await Promise.all([import('./colonybot.mjs'), import('../js/game/colony/pacts.js'),
    import('../js/game/colony/factions.js'), import('../js/game/realm/tick.js'), import('../js/game/save/colonysave.js'), import('../js/game/core/state.js')]);
  const tb = await CB.makeTavernBot(), pb = await CB.makePolityBot(), cb = await CB.makeCityBot({ target: null }), db = await CB.makePactsBot();
  let prev = null, near = 0, shareFaults = 0, liveDay = null, vasMax = 0;
  const onDay = (s, d) => {
    const R = s.rt && s.rt.realm;
    if (liveDay === null && P.pactRows(s)) liveDay = d;
    if (s.realm && Array.isArray(s.realm.vas)) vasMax = Math.max(vasMax, s.realm.vas.length);
    if (!R || !s.realm) return;
    const now = sitesNow(s, R), all = now.filter((t) => t.civ !== null).length, by = new Map();
    for (const t of now) if (t.civ !== null) by.set(t.civ, (by.get(t.civ) || 0) + 1);
    if (prev) now.forEach((t, k) => {
      if (t.civ === prev[k]) return;
      if (Math.max(Math.abs(t.x - s.realm.rx), Math.abs(t.y - s.realm.ry)) <= C6_ROWS.near) near++;
      if (t.civ !== null && t.civ !== R.tables.sites[k].civ && by.get(t.civ) * 100 > TICK.v2.sharePct * all + 100) shareFaults++;
    });
    prev = now.map((t) => t.civ);
  };
  const r = await CB.runBot4Realm({ wseed, rx: p.rx, ry: p.ry, days, record: true, arrivals: true, onDay, onTick: (s) => { tb.onTick(s); pb.onTick(s); cb.onTick(s); db.onTick(s); } });
  const s = r.s, m = r.metrics;
  const errors = m.checks.filter((c) => !c.ok && !c.info && !c.na && /exception|state valid/.test(c.name)).map((c) => `${c.name}: ${c.detail}`);
  let blobKB = null, reload = null;
  try { const b = await saveBlob(s); blobKB = +(b.length / 1024).toFixed(1); const s2 = await loadBlob(b); reload = stateHash(s2) === stateHash(s) ? true : 'hash differs'; } catch (e) { reload = `error ${e.message}`; }
  const X = db.X;
  return { wseed, rx: p.rx, ry: p.ry, biome: p.biome, days, hash: r.hash, ms: r.ms, errors, blobKB, reload, alive: m.colonists.alive, total: m.colonists.total, fallen: s.colony.fallen === true,
    tv: s.realm ? s.realm.tv || 1 : null, liveDay, vasMax, near, shareFaults, pacts: CB.pactCounts(s, P), bot: { peace: X.peace, yielded: X.yielded, fought: X.fought, vassals: X.vassals, proposed: X.proposed, failed: X.failed } };
}
async function c6Pacts() {
  const span = (a) => { const [x, y] = a.split('-').map(Number); return y ? Array.from({ length: y - x + 1 }, (_, k) => x + k) : [x]; };
  const seeds = span(arg('seeds', C6_ROWS.seeds)), days = +arg('days', String(C6_ROWS.days)), jobs = +arg('jobs', '3'), t0 = Date.now();
  const results = new Array(seeds.length);
  let next = 0;
  const worker = async () => { while (next < seeds.length) { const k = next++; results[k] = await new Promise((res) => {
    const ch = spawn(process.execPath, [...PEOPLES_ARGV(), fileURLToPath(import.meta.url), `--c6-one=${seeds[k]}`, `--days=${days}`, `--stage=${stage}`], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', errt = ''; ch.stdout.on('data', (d) => { out += d; }); ch.stderr.on('data', (d) => { errt += d; });
    ch.on('exit', (code) => { try { res(JSON.parse(out.trim().split('\n').pop())); } catch (_) { res({ wseed: seeds[k], days, failed: `exit ${code}: ${errt.slice(-400)}` }); } });
  }); } };
  await Promise.all(Array.from({ length: Math.min(jobs, seeds.length) }, worker));
  const okr = results.filter((r) => !r.failed), bad = [], allow = Math.floor(days / (40 * C6_ROWS.perYears)) + 1;
  for (const r of results) {
    if (r.failed) { bad.push(`world ${r.wseed}: ${r.failed}`); continue; }
    if (r.errors.length) bad.push(`world ${r.wseed}: ${r.errors.join('; ')}`);
    if (r.reload !== true) bad.push(`world ${r.wseed}: save and reload ${r.reload}`);
  }
  const rows = [
    { name: 'every hold keeps a pact record (pacts live)', ok: okr.length > 0 && okr.every((r) => r.liveDay !== null), detail: `first day ${okr.map((r) => r.liveDay ?? '-').join(', ')}; rows ${okr.map((r) => JSON.stringify(r.pacts.by)).join(' ')}` },
    { name: 'every tv 2 hold keeps NPC vassal rows', ok: okr.every((r) => r.tv !== 2 || r.pacts.npcVassals !== null), detail: `tv ${okr.map((r) => r.tv).join(', ')}; rows at the end ${okr.map((r) => r.pacts.npcVassals ?? '-').join(', ')} (max ${okr.map((r) => r.vasMax).join(', ')})` },
    { name: `<= 1 owner change per ${C6_ROWS.perYears} years within ${C6_ROWS.near} regions (${allow} in ${days} days)`, ok: okr.every((r) => r.near <= allow), detail: `near changes ${okr.map((r) => r.near).join(', ')}` },
    { name: 'no take past 20 % of the living sites', ok: okr.every((r) => r.shareFaults === 0), detail: `faults ${okr.map((r) => r.shareFaults).join(', ')}` },
    { name: 'runs clean, every save reloads to its hash', ok: !bad.length && okr.length === seeds.length, detail: bad.length ? `${bad.length} problems` : `${results.length} holds` },
  ];
  const pass = rows.every((x) => x.ok);
  let commit = 'unknown'; try { commit = spawnSync('git', ['-C', ROOT, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim(); } catch (_) { /* no git */ }
  console.log(`Stage C6 pacts soak: bot v4 + the diplomacy policy in ${seeds.length} realm holds x ${days} days (${commit})`);
  for (const r of results) {
    if (r.failed) { console.log(`  world ${r.wseed}: FAILED ${r.failed}`); continue; }
    console.log(`  world ${r.wseed} ${r.rx},${r.ry} (${r.biome}): ${r.alive}/${r.total} alive${r.fallen ? ' FALLEN' : ''}, ${r.blobKB} KB; pacts from day ${r.liveDay ?? '-'} ${JSON.stringify(r.pacts.by)}, NPC vassals ${r.pacts.npcVassals ?? '-'}; bot ${JSON.stringify(r.bot)} [${(r.ms / 60000).toFixed(1)} min]`);
  }
  for (const x of rows) console.log(`  ${x.ok ? 'ok  ' : 'FAIL'} ${x.name}: ${x.detail}`);
  for (const l of bad.slice(0, 12)) console.log(`    FAIL ${l}`);
  const outF = resolve(ROOT, arg('out', 'tools/out/c6-pacts.json'));
  mkdirSync(dirname(outF), { recursive: true });
  writeFileSync(outF, JSON.stringify({ what: 'C6.8: the pacts soak (EMBERCROWN-CITY.md 12.7)', commit, date: new Date().toISOString().slice(0, 10), seeds, days, rows: C6_ROWS, checks: rows, pass, problems: bad, ms: Date.now() - t0, results }, null, 1) + '\n');
  console.log(`gate c6 pacts soak [${seeds.length} holds x ${days} days, ${((Date.now() - t0) / 60000).toFixed(1)} min]: ${rows.filter((x) => x.ok).length}/${rows.length} rows hold - ${pass ? 'PASS' : 'FAIL'}`);
  if (!pass) process.exitCode = 1;
}
if (arg('c6-one', null) !== null) { console.log(JSON.stringify(await c6One(+arg('c6-one', '1'), +arg('days', String(C6_ROWS.days))))); process.exit(0); }
if (has('--c6-pacts')) { await c6Pacts(); process.exit(process.exitCode || 0); }
if (has('--c6-saves')) { await c6Saves(); process.exit(process.exitCode || 0); }
if (arg('c5-one', null) !== null) { console.log(JSON.stringify(await c5One(+arg('c5-one', '1'), +arg('days', String(C5_ROWS.days))))); process.exit(0); }
if (has('--c5-types')) { await c5Types(); process.exit(process.exitCode || 0); }
if (has('--c5-saves')) { await c5Saves(); process.exit(process.exitCode || 0); }
if (has('--c4-crown')) { await c4Crown(); process.exit(process.exitCode || 0); }

// ---- Stage C8 (EMBERCROWN-CITY.md 12.9, C8.8) ----------------------------------------------------------------------------
// The legacy seed's game (bot v4, the climate and the air, the tavern, politics and city policies, as legacySeed plays it) plus
// the Crown research policy and the power policy (colonybot.mjs makePowerBot). --c8-power: the Works era opens by itself
// (the Crownhold tier or the Town scale); oracle: a powered forge by day C8_ROWS.days on seed C8_ROWS.seed. --c8-yard: at day
// C8_ROWS.yardAt the three techs are granted (research.js grantTech) and the policy runs without waiting for the era; oracle:
// a powered forge within C8_ROWS.yardDays days, the network in power.js powerNets, state valid.
async function c8Game(seed, days, { grantAt = null } = {}) {
  if (!globalThis.location) globalThis.location = { search: PEOPLES_URL };
  await openW5();
  const [{ runBot4 }, CB, RS, { checkState }, PW] = await Promise.all([import('./lib/bot4.mjs'), import('./colonybot.mjs'), import('../js/game/colony/research.js'),
    import('../js/game/core/state.js'), import('../js/game/world/power.js')]);
  const tb = await CB.makeTavernBot(), pb = await CB.makePolityBot(), cb = await CB.makeCityBot({ target: CB.CITY_PLAN[seed] || null }), kb = await CB.makeCrownBot();
  const pw = await CB.makePowerBot({ force: grantAt !== null });
  let granted = false, tierAt = {};
  const t0 = Date.now();
  const r = await runBot4({ seed, days, onTick: (s) => {
    tb.onTick(s); pb.onTick(s); cb.onTick(s); kb.onTick(s);
    if (grantAt !== null && !granted && s.tick >= grantAt * 14400) { granted = true; for (const id of CB.POWER_BOT.techs) RS.grantTech(s, id); }
    if (grantAt === null || granted) pw.onTick(s);
  }, onDay: (s, d) => { tierAt[s.colony.tier] = tierAt[s.colony.tier] ?? d; } });
  const s = r.s, nets = PW.powerNets(s).nets;
  const errors = r.metrics.checks.filter((c) => !c.ok && !c.info && !c.na && /exception|state valid/.test(c.name)).map((c) => `${c.name}: ${c.detail}`).concat(checkState(s).slice(0, 3));
  const parts = pw.X.ids.map((id) => s.bld[id]).filter(Boolean).map((b) => `${b.def}:${b.st}`);
  return { seed, days, grantAt, poweredDay: pw.X.poweredDay, worksOpenDay: pw.X.openDay, techDay: pw.X.techDay, yardDay: pw.X.yardDay, yards: pw.X.yards, parts, why: pw.X.why,
    nets: nets.map((n) => ({ parts: n.parts.length, share: n.share })), known: pw.known(s), tier: s.colony.tier, tierAt, alive: r.metrics.colonists.alive, refused: pw.X.refused, errors, ms: Date.now() - t0 };
}
async function c8Power() {
  const days = +arg('days', String(C8_ROWS.days)), seed = +arg('seed', String(C8_ROWS.seed)), full = days >= C8_ROWS.days;
  const res = await c8Game(seed, days);
  const ok = res.poweredDay !== null && res.poweredDay <= C8_ROWS.days && !res.errors.length;
  if (full) writeFileSync(join(ROOT, 'tools/out/c8-power.json'), JSON.stringify({ what: 'C8.8: bot v4 with the Crown and power policies (EMBERCROWN-CITY.md 12.9)', date: new Date().toISOString().slice(0, 10), rows: C8_ROWS, result: res }, null, 1) + '\n');
  console.log(JSON.stringify(res));
  console.log(`gate c8 power [seed ${seed} x ${days} days${full ? '' : ' (short)'}]: powered forge day ${res.poweredDay ?? '-'} (Works open day ${res.worksOpenDay ?? '-'}, tier ${res.tier}, ${res.alive} alive): ${ok ? 'PASS' : full ? 'FAIL' : 'INFO'}`);
  if (!ok && full) process.exitCode = 1;
}
async function c8Yard() {
  const seed = +arg('seed', String(C8_ROWS.yardSeed)), at = +arg('at', String(C8_ROWS.yardAt)), days = at + +arg('yard-days', String(C8_ROWS.yardDays));
  const res = await c8Game(seed, days, { grantAt: at });
  const ok = res.poweredDay !== null && res.poweredDay <= days && res.nets.some((n) => n.parts >= 3) && !res.errors.length;
  writeFileSync(join(ROOT, 'tools/out/c8-yard.json'), JSON.stringify({ what: 'C8.8: the works yard scene (EMBERCROWN-CITY.md 12.9)', date: new Date().toISOString().slice(0, 10), rows: C8_ROWS, result: res }, null, 1) + '\n');
  console.log(JSON.stringify(res));
  console.log(`gate c8 yard [seed ${seed}, techs at day ${at}, to day ${days}]: yard placed day ${res.yardDay ?? '-'} (${res.parts.join(' ') || 'none'}), powered forge day ${res.poweredDay ?? '-'}: ${ok ? 'PASS' : 'FAIL'}${res.why ? ` (${res.why})` : ''}`);
  if (!ok) process.exitCode = 1;
}
if (has('--c8-power')) { await c8Power(); process.exit(process.exitCode || 0); }
if (has('--c8-yard')) { await c8Yard(); process.exit(process.exitCode || 0); }

// ---- Stage C9 (EMBERCROWN-CITY.md 11, 12.10, C9.7) ------------------------------------------------------------------------
// --c9-power: the 1,000-part power budget (C9_ROWS). Two copies of the 10.4 hold play the same game day, one with the drive
// lines laid on its top level (finished parts, as a built hold has them), one without; the rebuild is timed on the copy with them.
async function c9Lay(s, PW, refreshBuilding, newBuilding, Z) {
  const per = Math.floor(C9_ROWS.parts / C9_ROWS.nets), ids = [];
  const put = (def, x, y, rot = 0) => { const b = newBuilding(s.bld.length, def, x, y, rot, null, { z: Z, st: 'done' }); s.bld.push(b); refreshBuilding(s, b); ids.push(b.id); };
  for (let n = 0; n < C9_ROWS.nets; n++) {
    const y = 8 + n * 10, x0 = 8;
    put('windmill', x0, y);                                   // the source (2 x 2 at x0..x0+1)
    for (let k = 0; k < per - 4; k++) put('axle', x0 + 2 + k, y, 1);   // the run, rot 1 (east-west)
    const xe = x0 + 2 + (per - 4);
    put('gearbox', xe, y); put('hoist', xe + 1, y); put('triphammer', xe, y + 1);
  }
  PW.markPowerDirty(s);
  return ids;
}
async function c9Power() {
  const t00 = Date.now();
  const [{ installSim }, { stateHash, checkState }, { tick }, { loadBlob }, { TICKS_PER_DAY }, PW, { refreshBuilding }, { newBuilding }, G] = await Promise.all([
    import('../js/game/core/setup.js'), import('../js/game/core/state.js'), import('../js/game/core/sim.js'), import('../js/game/save/colonysave.js'),
    import('../js/game/core/time.js'), import('../js/game/world/power.js'), import('../js/game/world/terrain.js'), import('../js/game/core/schema.js'), import('../js/game/core/grid.js')]);
  installSim({ stage: '2' });
  const bytes = new Uint8Array(readFileSync(join(ROOT, 'tools/fixtures', `${C9_ROWS.fixture}.ecsave`)));
  const day = async (withParts) => {
    const s = await loadBlob(bytes), Z = G.D - 1;
    const ids = withParts ? await c9Lay(s, PW, refreshBuilding, newBuilding, Z) : [];
    let rebuild = null, nets = [];
    if (withParts) {
      const t = [];
      for (let k = 0; k < C9_ROWS.reps + 20; k++) { PW.markPowerDirty(s); const a = performance.now(); PW.powerNets(s); const m = performance.now() - a; if (k >= 20) t.push(m); }
      t.sort((a, b) => a - b); rebuild = { median: +t[t.length >> 1].toFixed(4), p95: +t[Math.floor(t.length * 0.95)].toFixed(4), max: +t[t.length - 1].toFixed(4) };
      nets = PW.powerNets(s).nets.map((n) => n.parts.length);
    }
    const end = s.tick + TICKS_PER_DAY, tt = [], errors = [];
    try { while (s.tick < end) { const a = performance.now(); tick(s); tt.push(performance.now() - a); } } catch (e) { errors.push(String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); }
    errors.push(...checkState(s).slice(0, 3));
    tt.sort((a, b) => a - b);
    const alive = ids.filter((id) => s.bld[id] && s.bld[id].st === 'done').length;
    return { parts: ids.length, partsLeft: alive, nets, rebuild, tickMean: +(tt.reduce((a, b) => a + b, 0) / Math.max(1, tt.length)).toFixed(4), tickP95: +(tt[Math.floor(tt.length * 0.95)] || 0).toFixed(4), hash: stateHash(s), errors };
  };
  await day(false);   // warm the JIT
  const without = await day(false), withP = await day(true);
  const delta = +(withP.tickMean - without.tickMean).toFixed(4);
  const ok = withP.parts === C9_ROWS.parts && withP.nets.length === C9_ROWS.nets && withP.rebuild.median < C9_ROWS.rebuildMs && withP.tickMean < C9_ROWS.tickMean && withP.tickP95 < C9_ROWS.tickP95 && !withP.errors.length && !without.errors.length;
  const res = { rows: C9_ROWS, without, with: withP, tickDeltaMs: delta, ok, ms: Date.now() - t00 };
  writeFileSync(join(ROOT, 'tools/out/c9-power.json'), JSON.stringify({ what: 'C9.7: budgets with 1,000 power parts (EMBERCROWN-CITY.md 11, 12.10)', date: new Date().toISOString().slice(0, 10), result: res }, null, 1) + '\n');
  console.log(JSON.stringify(res));
  console.log(`gate c9 power [${withP.parts} parts, ${withP.nets.length} networks, ${C9_ROWS.fixture}]: rebuild median ${withP.rebuild.median} ms (p95 ${withP.rebuild.p95}; desktop < ${C9_ROWS.rebuildMs}, budget ${C9_ROWS.budgetMs}), tick mean ${withP.tickMean} ms (< ${C9_ROWS.tickMean}; ${without.tickMean} without the parts, +${delta}), p95 ${withP.tickP95} ms (< ${C9_ROWS.tickP95}): ${ok ? 'PASS' : 'FAIL'}`);
  if (!ok) process.exitCode = 1;
}
if (has('--c9-power')) { await c9Power(); process.exit(process.exitCode || 0); }
if (has('--c4-saves')) { await c4Saves(); process.exit(process.exitCode || 0); }

if (arg('w6-one', null) !== null) { console.log(JSON.stringify(await w6One(+arg('w6-one', '1'), +arg('days', String(W6_ROWS.days))))); process.exit(0); }
if (has('--w6-soak')) { await w6Soak(); process.exit(process.exitCode || 0); }

// ---- Stage T (docs/TAVERN.md 7, T.6): the tavern soak ------------------------------------------------------------------
// Bot v4 with the tavern policy (colonybot.mjs makeTavernBot) in the W6 soak's realm holds (w6Pick), founded under the
// arrivals rules as a new hold is (st.v 2, realm.tv 2), TAVERN on, 300 days, 3 at a time. Rows (T.6 oracle): >= 3 named
// works (the best hold); a Wayhouse by day 200 on 3 of 5 holds; brawls < 1 a week (every hold); the 6 budget rows of
// TAVERN.md 6 held as the soak can read them: tick p95 < 1.2 ms (the location step, hourly checks and the guest rows
// are inside it), save < 150 KB, every save reloads to its hash, runs clean. The design's soak is at 150 people (C2's
// Large holds); bot v4 keeps POP_CAP4 (20), so this tree reports the peak it reached.
const T_ROWS = Object.freeze({ seeds: 5, days: 300, works: 3, wayBy: 200, wayOf: 3, brawlsWeek: 1, saveKB: 150, tickP95: 1.2 });
async function tOne(wseed, days) {
  const p = await w6Pick(wseed);
  if (!p) return { wseed, days, failed: 'no embarkable region with a caravan source' };
  const [{ runBot4Realm, makeTavernBot, tavernCounts }, { saveBlob, loadBlob }, { stateHash }] = await Promise.all([import('./colonybot.mjs'), import('../js/game/save/colonysave.js'), import('../js/game/core/state.js')]);
  const bot = await makeTavernBot();
  let wayDay = null, guestsMax = 0;
  const onDay = (s, d) => { const c = tavernCounts(s); if (wayDay === null && c.tier >= 1) wayDay = d; if (c.guests > guestsMax) guestsMax = c.guests; };
  const r = await runBot4Realm({ wseed, rx: p.rx, ry: p.ry, days, record: true, arrivals: true, onDay, onTick: (s) => bot.onTick(s) });
  const s = r.s, m = r.metrics, ser = (m.series || []).filter((x) => typeof x.tickP95 === 'number');
  const errors = m.checks.filter((c) => !c.ok && !c.info && !c.na && /exception|state valid/.test(c.name)).map((c) => `${c.name}: ${c.detail}`);
  let blobKB = null, reload = null;
  try { const b = await saveBlob(s); blobKB = +(b.length / 1024).toFixed(1); const s2 = await loadBlob(b); reload = stateHash(s2) === stateHash(s) ? true : 'hash differs'; } catch (e) { reload = `error ${e.message}`; }
  const c = tavernCounts(s);
  return { wseed, rx: p.rx, ry: p.ry, biome: p.biome, days, hash: r.hash, ms: r.ms, errors, blobKB, reload, alive: m.colonists.alive, total: m.colonists.total, peak: m.colonists.peak,
    fallen: s.colony.fallen === true, tickP95: ser.length ? ser[ser.length - 1].tickP95 : null, tickP95Worst: Math.max(0, ...ser.map((x) => x.tickP95)),
    tav: { ...c, wayDay, guestsMax, defined: bot.X.defined, placed: bot.X.placed, rented: bot.X.rented, answered: bot.X.answered, refused: bot.X.refused, refusedBy: bot.X.refusedBy, brawlsWeek: +((c.brawls * 7) / days).toFixed(3) } };
}
async function tSoak() {
  const span = (a) => { const [x, y] = a.split('-').map(Number); return y ? Array.from({ length: y - x + 1 }, (_, k) => x + k) : [x]; };
  const seeds = span(arg('seeds', `1-${T_ROWS.seeds}`)), days = +arg('days', T_ROWS.days), jobs = +arg('jobs', '3'), t0 = Date.now();
  const results = new Array(seeds.length);
  let next = 0;
  const worker = async () => { while (next < seeds.length) { const k = next++; results[k] = await new Promise((res) => {
    const ch = spawn(process.execPath, [fileURLToPath(import.meta.url), `--t-one=${seeds[k]}`, `--days=${days}`], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', errt = ''; ch.stdout.on('data', (d) => { out += d; }); ch.stderr.on('data', (d) => { errt += d; });
    ch.on('exit', (code) => { try { res(JSON.parse(out.trim().split('\n').pop())); } catch (_) { res({ wseed: seeds[k], days, failed: `exit ${code}: ${errt.slice(-400)}` }); } });
  }); } };
  await Promise.all(Array.from({ length: Math.min(jobs, seeds.length) }, worker));
  const okr = results.filter((r) => !r.failed), full = days >= T_ROWS.days;
  const bad = [];
  for (const r of results) {
    if (r.failed) { bad.push(`world ${r.wseed}: ${r.failed}`); continue; }
    if (r.errors.length) bad.push(`world ${r.wseed}: ${r.errors.join('; ')}`);
    if (r.reload !== true) bad.push(`world ${r.wseed}: save and reload ${r.reload}`);
  }
  const works = Math.max(0, ...okr.map((r) => r.tav.named)), way = okr.filter((r) => r.tav.wayDay !== null && r.tav.wayDay <= T_ROWS.wayBy).length;
  const bw = Math.max(0, ...okr.map((r) => r.tav.brawlsWeek)), kbMax = Math.max(0, ...okr.map((r) => r.blobKB || 0)), tick = Math.max(0, ...okr.map((r) => r.tickP95 || 0));
  const rows = [
    { name: `>= ${T_ROWS.works} named works (best hold)`, ok: works >= T_ROWS.works, info: !full, detail: `named works per hold ${okr.map((r) => r.tav.named).join(', ')}` },
    { name: `a Wayhouse by day ${T_ROWS.wayBy} on ${T_ROWS.wayOf} of ${T_ROWS.seeds} holds`, ok: way >= T_ROWS.wayOf, info: !full, detail: `${way} holds (Wayhouse days ${okr.map((r) => r.tav.wayDay ?? '-').join(', ')}; renown ${okr.map((r) => r.tav.renown).join(', ')})` },
    { name: `brawls < ${T_ROWS.brawlsWeek} a week (every hold)`, ok: bw < T_ROWS.brawlsWeek, detail: `worst ${bw} a week (brawls ${okr.map((r) => r.tav.brawls).join(', ')})` },
    { name: `tick p95 < ${T_ROWS.tickP95} ms (last day, ${Math.min(jobs, seeds.length)} holds at a time)`, ok: okr.length > 0 && tick < T_ROWS.tickP95, detail: `${tick} ms` },
    { name: `save < ${T_ROWS.saveKB} KB on day ${days}`, ok: okr.length > 0 && kbMax < T_ROWS.saveKB, detail: `largest ${kbMax} KB` },
    { name: 'runs clean, every save reloads to its hash', ok: !bad.length && okr.length === seeds.length, detail: bad.length ? `${bad.length} problems` : `${results.length} holds` },
  ];
  const pass = rows.every((x) => x.ok || x.info);
  let commit = 'unknown'; try { commit = spawnSync('git', ['-C', ROOT, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim(); } catch (_) { /* no git */ }
  console.log(`Stage T soak: bot v4 + the tavern policy in ${seeds.length} realm holds x ${days} days (${commit})`);
  for (const r of results) {
    if (r.failed) { console.log(`  world ${r.wseed}: FAILED ${r.failed}`); continue; }
    const v = r.tav;
    console.log(`  world ${r.wseed} ${r.rx},${r.ry} (${r.biome}): ${r.alive}/${r.total} alive (peak ${r.peak})${r.fallen ? ' FALLEN' : ''}, ${r.blobKB} KB, tick p95 ${r.tickP95} ms; tavern day ${v.defined ?? '-'}, tier ${v.tier}, renown ${v.renown}, Wayhouse ${v.wayDay ?? '-'}, works ${v.named}/${v.works}, served ${v.served}, dry ${v.dry}, brawls ${v.brawls}, guests max ${v.guestsMax}, answered ${v.answered.yes}/${v.answered.no}, placed ${v.placed}, rented ${v.rented} [${(r.ms / 60000).toFixed(1)} min]`);
  }
  for (const x of rows) console.log(`  ${x.ok ? 'ok  ' : x.info ? 'info' : 'FAIL'} ${x.name}: ${x.detail}`);
  for (const l of bad.slice(0, 12)) console.log(`    FAIL ${l}`);
  const outF = resolve(ROOT, arg('out', 'tools/out/colonybot/t.json'));
  mkdirSync(dirname(outF), { recursive: true });
  writeFileSync(outF, JSON.stringify({ what: 'T.6: the tavern soak (docs/TAVERN.md 7)', commit, date: new Date().toISOString().slice(0, 10), seeds, days, rows: T_ROWS, checks: rows, pass, problems: bad, ms: Date.now() - t0, results }, null, 1) + '\n');
  console.log(`gate t soak [${seeds.length} holds x ${days} days, ${((Date.now() - t0) / 60000).toFixed(1)} min]: ${rows.filter((x) => !x.info && x.ok).length}/${rows.filter((x) => !x.info).length} rows hold - ${pass ? 'PASS' : 'FAIL'}`);
  if (!pass) process.exitCode = 1;
}
if (arg('t-one', null) !== null) { console.log(JSON.stringify(await tOne(+arg('t-one', '1'), +arg('days', String(T_ROWS.days))))); process.exit(0); }
if (has('--t-soak')) { await tSoak(); process.exit(process.exitCode || 0); }

// `--fixture-continue=<file.ecsave>` (C1.1): continueFixture on one blob, its result as one JSON line (the v5 fixtures
// test and the capture run it in a fresh process, as a player's reload would)
if (arg('fixture-continue', null) !== null) { console.log(JSON.stringify(await continueFixture(new Uint8Array(readFileSync(resolve(arg('fixture-continue', ''))))))); process.exit(0); }
// `--legacy` (see the header) runs only the legacy-hash check
if (has('--legacy') || arg('legacy-seed', null) !== null) { await legacyMain(); process.exit(process.exitCode || 0); }

// the balance report reads this run's v2 and soak results: clear the old ones first
if (atLeast('2') && !quick) for (const f of ['stage2.json', 'soak.json']) { try { unlinkSync(join(ROOT, OUT, f)); } catch (_) { /* none yet */ } }

// background checks: started now, each writing to tools/out/gate/<n>.log, read at their row
// a check with `startAfter` starts once that row has run (bot v4 waits for the Bench, which is timed and must not share
// the CPU with more than the soak)
const bgRuns = new Map();
const retired = (c) => !!c.ends && STAGES.indexOf(stage) > STAGES.indexOf(c.ends);
function startBg(after) {
for (const c of CHECKS) {
  if ((c.startAfter || null) !== after) continue;
  if (!c.bg || !atLeast(c.starts) || retired(c) || c.skip || (c.browser && noBrowser) || !existsSync(join(ROOT, c.file))) continue;
  mkdirSync(join(ROOT, 'tools/out/gate'), { recursive: true });
  const log = join(ROOT, 'tools/out/gate', c.name.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase() + '.log');
  const fd = openSync(log, 'w');
  const t0 = Date.now();
  const child = spawn(process.execPath, [join(ROOT, c.file), ...(c.args || [])], { cwd: ROOT, stdio: ['ignore', fd, fd] });
  closeSync(fd);
  const timer = setTimeout(() => child.kill('SIGKILL'), c.timeout || 1800000);
  bgRuns.set(c, new Promise((resolve) => child.on('exit', (code) => { clearTimeout(timer); resolve({ status: code, log, ms: Date.now() - t0 }); })));
}
}
startBg(null);

const rows = [];
let failed = 0;
const t00 = Date.now();
let prevRow = null;
for (const c of CHECKS) {
  if (prevRow) startBg(prevRow);
  prevRow = c.name;
  const enforced = atLeast(c.starts);
  const info = !enforced && c.infoBefore;
  if (!enforced && !info) { rows.push([c.name, 'later', `starts at Stage ${c.starts}`]); continue; }
  if (retired(c)) { rows.push([c.name, 'retired', `ran through Stage ${c.ends}; a later row covers it`]); continue; }
  if (c.browser && noBrowser) { rows.push([c.name, 'SKIP', '--no-browser']); continue; }
  if (c.skip) { rows.push([c.name, 'SKIP', c.skip]); continue; }
  if (c.fn) {
    const t0 = Date.now();
    let r;
    try { r = c.fn(); } catch (e) { r = { ok: false, detail: String(e && e.message || e) }; }
    const st = r.ok ? 'PASS' : 'FAIL';
    if (!r.ok) failed++;
    rows.push([c.name, st, `${r.detail} (${((Date.now() - t0) / 1000).toFixed(1)} s)`]);
    if (!r.ok && r.lines && r.lines.length) rows.push(['', '', r.lines.slice(0, 12).join('\n' + ' '.repeat(40))]);
    continue;
  }
  if (c.file && !existsSync(join(ROOT, c.file))) {
    const status = enforced && !c.owner ? 'FAIL' : 'MISSING';
    if (status === 'FAIL') failed++;
    rows.push([c.name, status, `${c.file} does not exist yet${c.owner ? ` (owner ${c.owner})` : ''}`]);
    continue;
  }
  const t0 = Date.now();
  let p, ms;
  if (bgRuns.has(c)) { const r = await bgRuns.get(c); p = { status: r.status, stdout: readFileSync(r.log, 'utf8'), stderr: '' }; ms = r.ms; }
  else { p = spawnSync(process.execPath, c.node || [join(ROOT, c.file), ...(c.args || [])], { cwd: ROOT, encoding: 'utf8', timeout: c.timeout || 1800000, maxBuffer: 64 << 20 }); ms = Date.now() - t0; }
  const outLines = ((p.stdout || '') + (p.stderr || '')).trim().split('\n').filter(Boolean);
  let last = outLines.slice(-1)[0] || '';
  if (c.node) { const pass = outLines.find((l) => /^# pass/.test(l)), fail = outLines.find((l) => /^# fail/.test(l)); last = `${pass || ''} ${fail || ''}`.trim(); }
  let status;
  if (p.status === 0) status = info ? 'INFO ok' : 'PASS';
  else if (p.status === 2 && c.browser) { status = 'UNAVAILABLE'; if (strict && enforced) failed++; }
  else if (info) status = 'INFO over';
  else { status = 'FAIL'; failed++; }
  rows.push([c.name, status, `${last.slice(0, 150)} (${(ms / 1000).toFixed(1)} s)`]);
  if (status === 'FAIL' || status === 'INFO over') rows.push(['', '', outLines.filter((l) => /ERROR|FAIL|not ok|Error/.test(l)).slice(0, 10).map((l) => l.trim().slice(0, 220)).join('\n' + ' '.repeat(40))]);
}

const w = Math.max(...rows.map((r) => r[0].length));
console.log(`\nEmbercrown gate - Stage ${stage}${browser !== 'webkit' ? ` (browser checks in ${browser} as a WebKit stand-in)` : ''}\n`);
for (const [n, s, d] of rows) if (n || d) console.log(`${n.padEnd(w)}  ${s.padEnd(11)}  ${d}`);
const unavailable = rows.some((r) => r[1] === 'UNAVAILABLE');
console.log(`\ngate: ${failed ? `RED (${failed} failing)` : unavailable ? 'GREEN with UNAVAILABLE browser checks (install Playwright WebKit, or rerun with --browser=chromium)' : 'GREEN'} in ${((Date.now() - t00) / 1000).toFixed(1)} s`);
process.exit(failed ? 1 : 0);
