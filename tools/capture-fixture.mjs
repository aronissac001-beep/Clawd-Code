// Stage 2 save fixtures (EMBERCROWN-FORTRESS.md 8.2 step S9.0; owner J). Captures a real Stage 2 save
// from a given build of the game and records, in a JSON sidecar, what THAT build does next: the
// stateHash after 1 game day of continuation (loaded from the blob, no commands) and each colonist's
// mood after 1 game hour. The sidecar is the oracle the later steps migrate against (5.3, 5.4, S9.7).
//
//   node tools/capture-fixture.mjs --root=../ec-078 --seed=3 --day=60 --out=tools/fixtures/v2-s2-day60.ecsave
//   node tools/capture-fixture.mjs --root=../ec-078 --at=midraid --seed=3 --out=tools/fixtures/v2-s2-midraid.ecsave
//   node tools/capture-fixture.mjs --root=../ec-078 --at=pending --difficulty=ironhold --seed=3 --out=tools/fixtures/v2-s2-iron.ecsave
//   node tools/capture-fixture.mjs --root=. --rebaseline --out=tools/fixtures/v2-s2-day60.ecsave
//
// --root      the game tree whose code makes the save and the continuation (a `git worktree` of the
//             build; default: this tree). Every game module is imported from there, never from here.
// --at        what to capture: day (the end of --day, default), midraid (a live reaver raid with a
//             reaver foe in melee reach of a standing colonist, after --melee=N melee ticks, default
//             30) or pending (the first tick a colonist has an untaken perk choice).
// --seed, --difficulty, --storyteller, --max-days (search limit for midraid/pending, default 120)
// --rebaseline  keep the .ecsave and the original sidecar block; recompute the continuation with
//             --root's code into `rebaselined` (a step that changes behaviour on purpose does this,
//             and says so in its report; the original `continue` block is never overwritten).
// --bot       v2 (default: colony bot v2, tools/lib/bot2.mjs of --root, the same player the Stage 2 gate runs) or v4
//             (colony bot v4 on a 128 x 128 x 20 hold with every Z3 system, tools/lib/bot4.mjs; W0.1 of
//             EMBERCROWN-WORLD.md). v4 also takes --at=flood (the fluid active set >= --fluid=N, default 8, for
//             --for=M ticks in a row, default 30) and --at=beast (a great beast on the map for --for ticks), and
//             its sidecar also records the hash after 2 game days of continuation (`day2`, the legacy-hash rule).
//             --breach-day=D (with --at=flood): bot v4 plays no flood in its first 120 days on seed 3, so at the
//             start of game day D water is let in from below, as a miner would (the rock under the first water voxel over
//             mineable rock, lowest level first, is mined out, as the Z3 gate mid-flood test does); the flood is captured once it runs.
// --days2     record `day2` for a v2 capture too.
// The continuation runs in a fresh child process (--continue), as a player's reload would.
import { spawnSync, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, dirname, basename, join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const ROOT_HERE = join(dirname(SELF), '..');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const has = (f) => process.argv.includes(f);
const root = resolve(arg('root', ROOT_HERE));
const mod = (p) => import(pathToFileURL(join(root, p)).href);

export const HOUR = 600, DAY = 14400;   // TICKS_PER_HOUR, TICKS_PER_DAY (js/game/core/time.js)

/** Load `bytes` with --root's code and continue 1 game hour (moods), then to 1 game day (hash). */
async function continueBlob(bytes, { days2 = false } = {}) {
  const [{ installSim }, { stateHash, checkState }, { tick }, { saveBlob, loadBlob }, codec] = await Promise.all([
    mod('js/game/core/setup.js'), mod('js/game/core/state.js'), mod('js/game/core/sim.js'), mod('js/game/save/colonysave.js'), mod('js/game/save/codec.js'),
  ]);
  installSim({ stage: '2' });
  // EC3 (a fortress) or EC2
  const { header } = (codec.readAnyHeader || codec.readHeader)(bytes);
  const run = async (reloadAtHour) => {
    let s = await loadBlob(bytes);
    const t0 = s.tick, hashAtLoad = stateHash(s);
    while (s.tick < t0 + HOUR && s.colony.fallen !== true) tick(s);
    const moods = s.col.map((c) => ({ id: c.id, name: c.name, mood: c.mood, dead: !!(c.hp && c.hp.dead) }));
    const hashHour = stateHash(s);
    if (reloadAtHour) s = await loadBlob(await saveBlob(s));
    while (s.tick < t0 + DAY && s.colony.fallen !== true) tick(s);
    const hashDay = stateHash(s), tickDay = s.tick, errs = checkState(s);
    let day2 = null;
    if (days2) { while (s.tick < t0 + 2 * DAY && s.colony.fallen !== true) tick(s); day2 = { tick: s.tick, hash: stateHash(s) }; }
    return { t0, hashAtLoad, hashHour, moods, hashDay, tickDay, errs, day2 };
  };
  const a = await run(false), b = await run(true);
  const two = days2 ? { day2: a.day2 } : {};
  return {
    stateVersion: header.stateVersion, formatVersion: header.formatVersion, compression: header.comp, tick: a.t0, hashAtLoad: a.hashAtLoad,
    hour: { tick: a.t0 + HOUR, hash: a.hashHour, moods: a.moods },
    day: { tick: a.tickDay, hash: a.hashDay },
    ...two,
    checks: { reloadAtHourSameDayHash: a.hashDay === b.hashDay, stateValidAtDay: a.errs.length === 0, errs: a.errs.slice(0, 3), ...(days2 ? { reloadAtHourSameDay2Hash: a.day2.hash === b.day2.hash } : {}) },
  };
}

function commitOf(dir) {
  try { return execFileSync('git', ['-C', dir, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch (_) { return 'unknown'; }
}
function dirtyOf(dir) {
  try { return execFileSync('git', ['-C', dir, 'status', '--porcelain', '--untracked-files=no', '--', 'js'], { encoding: 'utf8' }).trim().length > 0; } catch (_) { return null; }
}
function continueInChild(file, days2 = false, realm = false) {
  // a hold with its world record embedded (the W7 fixtures) is continued by the gate, which puts the record in place as the
  // game does; this tool's own --continue plays it without the world, which is another game (found re-baselining v0.10.1)
  const args = realm ? [resolve(root, 'tools/gate.mjs'), `--fixture-continue=${resolve(file)}`] : [SELF, `--root=${root}`, `--continue=${file}`, ...(days2 ? ['--days2'] : [])];
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`continuation failed (${r.status}): ${(r.stderr || r.stdout).slice(-2000)}`);
  const line = r.stdout.trim().split('\n').pop();
  return JSON.parse(line);
}

/** Run bot v2 from founding and capture the first tick where `want(s)` holds. */
async function capture({ at, seed, day, difficulty, storyteller, maxDays, meleeTicks, bot, fluidMin, forTicks }) {
  const [{ runBot2 }, { snapshot, saveBlob }, codec, grid, perks, { raidLive, stateHash }] = await Promise.all([
    mod('tools/lib/bot2.mjs'), mod('js/game/save/colonysave.js'), mod('js/game/save/codec.js'), mod('js/game/core/grid.js'),
    mod('js/game/people/perks.js'), mod('js/game/core/state.js'),
  ]);
  const v4 = bot === 'v4';
  const med = at === 'med' ? { health: (await mod('js/game/people/index.js')).health, disease: await mod('js/game/people/disease.js') } : null;   // v0.8 W1-SHIP
  // v0.8 W2-SHIP: --at=trade (bot v4): a finished trade depot and an ironmonger caravan
  const trd = at === 'trade' ? { centre: await mod('js/game/colony/centre.js'), apply: await mod('js/game/core/apply.js'), construct: await mod('js/game/work/construct.js'),
    depot: await mod('js/game/work/tradedepot.js'), trade: await mod('js/game/colony/trade.js') } : null;
  let trv = null;
  // v0.8 W3-SHIP: --at=mood (bot v4): a strange mood (NOBLES2) started at the end of day --day, captured mid-gather
  const nob = at === 'mood' ? { sz: await mod('js/game/people/seizures.js'), items: await mod('js/game/work/items.js'), centre: await mod('js/game/colony/centre.js') } : null;
  let mood = null;
  // v0.8 W4-SHIP: --at=ruin (bot v4): a lost ruin (CAVERNS2) sighted at the end of day --day, captured the tick it is found
  const cav = at === 'ruin' ? { ru: await mod('js/game/world/ruins.js') } : null;
  let ruin = null;
  // v0.8 W6-SHIP: --at=lamps (bot v4): at the end of day --day a finished wall torch is hung on the first rock or wall face
  // beside the hold centre that takes one (LIGHTS2; ring order from the centre, then the wallmount tool's face order), in a
  // hold whose people have been talking (TALK2: s.colony.talk); captured the next tick, its light laid
  const lit = at === 'lamps' ? { wm: await mod('js/game/tools/wallmount.js'), apply: await mod('js/game/core/apply.js'), centre: await mod('js/game/colony/centre.js'), light: await mod('js/game/world/light.js') } : null;
  let lamp = null;
  // v0.9.0 W7-SHIP: --at=fish (bot v4): at the end of day --day the water nearest the hold centre on its level (ring order)
  // that has an edge is marked a fishing spot (a 5 x 5 drag, FISH2) and the Safe area painted 9 x 9 around the centre
  // (AREAS2); captured the first tick a catch has been landed
  const fsh = at === 'fish' ? { F: await mod('js/game/work/fishing.js'), cmd: await mod('js/game/core/commands.js'), centre: await mod('js/game/colony/centre.js') } : null;
  let spot = null;
  // v0.10.1 W12-SHIP: --at=mech (bot v4): at the end of day --day Simple machines and Mechanisms are known and, by the
  // place, link and lever commands, finished machines stand on open floor by the hold centre: a timber gate worked by a
  // lever, one worked by a listening horn, a water gauge with a bell, and a treadwheel turning a hand pump through two axles
  // over a spring; captured the first tick somebody walks the wheel
  const mch = at === 'mech' ? { cmd: await mod('js/game/core/commands.js'), construct: await mod('js/game/work/construct.js'), centre: await mod('js/game/colony/centre.js'), RS: await mod('js/game/colony/research.js'),
    terr: await mod('js/game/world/terrain.js'), pass: await mod('js/game/world/pass.js'), fl: await mod('js/game/world/fluids.js'), M: await mod('js/game/world/mechanisms.js') } : null;
  let mach = null;
  // v0.10.2 W13-SHIP: --at=flow (bot v4): at the end of day --day the pipe techs are known and, by the place, pipe and link
  // commands, finished parts stand by the hold: a pump over a spring filling a tank and a campfire through wooden pipe; a second
  // one feeding a boiler that drives a steam engine and a saw, with a relief valve; and, a level down in the rock, a forge room
  // whose smoke a fan draws out through a grille and pipe; captured the first tick all three are at work
  const flw = at === 'flow' ? { cmd: await mod('js/game/core/commands.js'), construct: await mod('js/game/work/construct.js'), centre: await mod('js/game/colony/centre.js'), RS: await mod('js/game/colony/research.js'),
    terr: await mod('js/game/world/terrain.js'), pass: await mod('js/game/world/pass.js'), fl: await mod('js/game/world/fluids.js'), fog: await mod('js/game/world/fog.js'), PW: await mod('js/game/world/power.js'),
    G: await mod('js/game/world/gas.js'), P: await mod('js/game/world/pipes.js'), A: await mod('js/game/core/apply.js') } : null;
  let flow = null;
  // v0.10.3 W14-SHIP: --at=alch (bot v4): at the end of day --day the hold knows Mixtures and siegecraft and, by the place, bill,
  // squad, engineLoad and alert commands, has an Alchemist's bench with a healing flask and an untried mixture to make, a stonethrower told to
  // shoot exploding vessels and a squad whose kit is the flask; captured the first tick both are made and somebody carries a flask
  const alw = at === 'alch' ? { cmd: await mod('js/game/core/commands.js'), construct: await mod('js/game/work/construct.js'), centre: await mod('js/game/colony/centre.js'), RS: await mod('js/game/colony/research.js'),
    MIX: await mod('js/game/colony/alchemy.js'), F: await mod('js/game/threat/alchfight.js'), items: await mod('js/game/work/items.js'), terr: await mod('js/game/world/terrain.js'), A: await mod('js/game/core/apply.js') } : null;
  let alch = null;
  // v0.11.0 W15-SHIP: --at=modern (bot v4): at the end of day --day every technology is known and, by the place, motor, wire, load,
  // rule and zone commands, finished parts stand by the hold: a boiler over a spring with a dynamo and an accumulator; a hall with
  // a heater, a grow lamp over planter boxes, a loaded sprayer and a control desk with two ready-made rules; a cold room with a
  // loaded chiller; a compressor, an arc tower and a saw on a motor; captured the first full hour in which all of them have current
  const mdw = at === 'modern' ? { cmd: await mod('js/game/core/commands.js'), construct: await mod('js/game/work/construct.js'), centre: await mod('js/game/colony/centre.js'), RS: await mod('js/game/colony/research.js'), content: await mod('js/game/core/content.js'),
    MIX: await mod('js/game/colony/alchemy.js'), CH: await mod('js/game/colony/chemistry.js'), C: await mod('js/game/world/current.js'), CT: await mod('js/game/world/control.js'), CL: await mod('js/game/world/climate.js'), PW: await mod('js/game/world/power.js'), items: await mod('js/game/work/items.js'),
    terr: await mod('js/game/world/terrain.js'), pass: await mod('js/game/world/pass.js'), fl: await mod('js/game/world/fluids.js'), A: await mod('js/game/core/apply.js'), modern: await mod('js/data/modern.js') } : null;
  let modn = null;
  const fluids = v4 ? await mod('js/game/world/fluids.js') : null;
  const runBot = v4 ? (await mod('tools/lib/bot4.mjs')).runBot4 : runBot2;
  const breachDay = arg('breach-day', null) === null ? null : +arg('breach-day', '0');
  const [{ mineTile }] = breachDay !== null ? await Promise.all([mod('js/game/world/terrain.js')]) : [{}];
  let start = null, snap = null, info = null, melee = 0, held = 0, breach = null;
  const beastFoes = (s) => s.foes.filter((f) => f && f.st && f.st.gb);
  const STOP = { stop: true };
  const standing = (c) => c.hp && !c.hp.dead && !c.hp.down;
  const isReaver = (f) => String(f.kind).startsWith('reaver');   // the Ashfang reaver rows (js/data/raiders.js, kind 'reaver')
  const inMelee = (s) => {
    if (!raidLive(s)) return null;
    for (const f of s.foes) {
      if (!isReaver(f) || f.raid === null || f.raid === undefined) continue;
      const fx = grid.tileOfW(f.x), fy = grid.tileOfW(f.y);
      for (const c of s.col) if (standing(c) && grid.cheb(fx, fy, grid.tileOfW(c.x), grid.tileOfW(c.y)) <= 1) return { foe: f.id, kind: f.kind, col: c.id, colName: c.name };
    }
    return null;
  };
  const want = (s) => {
    if (start === null) start = s.tick - 1;
    const d = (s.tick - start) / DAY;
    if (at === 'day') return d === day ? { day } : null;
    if (at === 'midraid') { const m = inMelee(s); if (!m) { melee = 0; return null; } return ++melee >= meleeTicks ? { ...m, meleeTicks: melee } : null; }
    // W0.1 (bot v4): a flood in progress (the fluid active set at least fluidMin for forTicks ticks running) and a
    // great beast loose (a great beast foe on the map for forTicks ticks running)
    if (at === 'flood' && breachDay !== null && breach === null && d >= breachDay - 1) {
      const { PLANE, TER_MINEABLE } = grid;
      let hole = -1;
      for (let i = PLANE; i < s.L.fluid.length && hole < 0; i++) if ((s.L.fluid[i] & 7) >= 2 && TER_MINEABLE[s.L.terrain[i - PLANE]]) hole = i - PLANE;
      if (hole < 0) throw new Error('--breach-day: no water voxel over mineable rock');
      mineTile(s, hole);
      breach = { tick: s.tick, voxel: hole, x: hole % grid.W, y: Math.floor(hole / grid.W) % grid.H, z: Math.floor(hole / PLANE) };
    }
    if (at === 'flood') { const n = fluids.activeCount(s); if (n < fluidMin) { held = 0; return null; } return ++held >= forTicks ? { fluidActive: n, fluidMin, forTicks: held, ...(breach ? { breach } : {}) } : null; }
    if (at === 'beast') {
      const b = beastFoes(s);
      if (!b.length) { held = 0; return null; }
      return ++held >= forTicks ? { beasts: b.map((f) => ({ id: f.id, kind: f.kind, gb: f.st.gb, x: grid.tileOfW(f.x), y: grid.tileOfW(f.y), z: f.z })), forTicks: held } : null;
    }
    // ---- v0.8 W1-SHIP: --at=med (bot v4): at the end of day --day a colonist's leg breaks (the MED fracture wound, unset) and
    // the first room by tile index is marked a quarantine room (s.colony.med, as roomCfg writes it); the hold then plays on
    if (at === 'med') {
      if (d !== day) return null;
      const P = med.health.PART, c = s.col.find((x) => x && x.hp && !x.hp.dead && !x.hp.down);
      if (!c) return null;
      c.hp.wounds.push({ part: P.lleg, kind: 'fracture', dmg: 12, bleed: 0, tended: 0, infected: 0, age: 0, set: 0 });
      const rm = s.rt.room; let i = -1;
      for (let k = 0; k < rm.length; k++) if (rm[k] > 0) { i = k; break; }
      if (i < 0) return null;
      const m = med.disease.ensureMed(s); m.quarantine.push(rm[i] | 0); m.at.push(i);
      return { day, fracture: c.name, quarantineRoom: rm[i] | 0, anchor: i };
    }
    // ---- v0.8 W3-SHIP: --at=mood (bot v4): at the end of day --day the first standing colonist with a finished workshop of
    // one of their mood skills (seizures.js EMBER_SKILLS order) is seized (startEmber: Inspired, NOBLES2 on, so the claim is
    // made) and the demanded materials are laid by the hold centre (as tools/tests/nobles2.test.mjs does); the capture is the
    // first tick the colonist has fetched some of them but not all (mid-gather)
    if (at === 'mood') {
      if (mood === null) {
        if (d < day) return null;
        const Z = nob.sz;
        for (const c of s.col) {
          if (mood || !c || !c.hp || c.hp.dead || c.hp.down || c.breakState) continue;
          for (const sk of Z.EMBER_SKILLS) if (!mood && Z.claimBenchFor(s, c, sk) !== null) mood = Z.startEmber(s, c, sk);
        }
        if (!mood) throw new Error('--at=mood: nobody has a workshop of a mood skill');
        const h = nob.centre.centrePlaza(s);
        for (const [k, m, n] of mood.demand) if (k !== 'token') nob.items.spawn(s, k, m || (k === 'block' ? 'granite' : k === 'ingot' ? 'iron' : null), 0, n, h.x - 4, h.y + 4, h.z ? { z: h.z } : {});
        return null;
      }
      const em = s.colony.ember;
      if (!em || !Array.isArray(em.got)) throw new Error('--at=mood: the mood ended before any gathering');
      const got = em.got.reduce((a, g) => a + g, 0), want = em.demand.reduce((a, r) => a + r[2], 0);
      return got > 0 && got < want ? { day, colId: em.colId, skill: em.skill, bench: em.claim ?? em.bench, got, want, demand: em.demand.map((r) => r.slice()) } : null;
    }
    // ---- v0.8 W4-SHIP: --at=ruin (bot v4): at the end of day --day the first new cavern ruin (a ruin_* row, dormant-row
    // order; else any ruin) not yet found is
    // marked explored in the fog, as a colonist's sight would (CAVERNS2 on); the capture is the first tick the ruins system
    // has found it (its letter, Chronicle line and loot laid), the same path a sighting takes
    if (at === 'ruin') {
      const R = cav.ru;
      if (ruin === null) {
        if (d < day) return null;
        ruin = R.ruinsOf(s).find((r) => !R.isFound(s, r.key) && r.kind.startsWith('ruin_')) || R.ruinsOf(s).find((r) => !R.isFound(s, r.key)) || null;
        if (!ruin) throw new Error('--at=ruin: the world has no unfound ruin');
        s.L.fog[ruin.at >> 3] |= 1 << (ruin.at & 7);
        return null;
      }
      if (!R.isFound(s, ruin.key)) return null;
      const L = R.lootOf(s, ruin);
      return { day, key: ruin.key, kind: ruin.kind, band: ruin.band, name: ruin.name, goods: L.goods, book: L.book, art: L.art, guard: L.guard, found: R.ruinsRec(s).found.map((f) => f.slice()) };
    }
    if (at === 'fish') {
      if (spot === null) {
        if (d < day) return null;
        const h = fsh.centre.centrePlaza(s), z = h.z | 0;
        for (let r = 1; r < 60 && !spot; r++) for (let dy = -r; dy <= r && !spot; dy++) for (let dx = -r; dx <= r && !spot; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = h.x + dx, y = h.y + dy;
          if (x < 2 || y < 2 || x >= grid.W - 2 || y >= grid.H - 2) continue;
          const i = grid.idx(x, y, z);
          if (!fsh.F.waterAt(s, i) || !fsh.F.hasEdge(s, i)) continue;
          const res = fsh.cmd.applyCommand(s, { t: 'fish2', rect: { x0: x - 2, y0: y - 2, x1: x + 2, y1: y + 2, z }, add: true });
          if (res.ok) spot = { x, y, z, n: res.n };
        }
        if (!spot) throw new Error('--at=fish: no water with an edge near the hold centre');
        const a = fsh.cmd.applyCommand(s, { t: 'area2', op: 'paint', id: 2, rect: { x0: h.x - 4, y0: h.y - 4, x1: h.x + 4, y1: h.y + 4, z } });
        spot.safe = a.ok ? a.n : 0;
        return null;
      }
      const f = s.colony.fish2;
      if (!f || !(f.n >= 1)) return null;
      return { day, spot, catches: f.n, species: (f.sp || []).slice(), bodies: f.b.map((b) => b.slice()) };
    }
    if (at === 'lamps') {
      if (lamp === null) {
        if (d < day) return null;
        const h = lit.centre.centrePlaza(s), z = h.z | 0;
        for (let r = 1; r < 40 && !lamp; r++) for (let dy = -r; dy <= r && !lamp; dy++) for (let dx = -r; dx <= r && !lamp; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          for (const face of [2, 1, 3, 0]) {
            if (lit.wm.checkMount(s, 'wall_torch', h.x + dx, h.y + dy, z, face)) continue;
            const b = lit.apply.atLevelOf(z, () => lit.apply.addBuilding(s, 'wall_torch', h.x + dx, h.y + dy, face, null, { st: 'done', z }));
            s.rt.dirty.light = true;
            lamp = { id: b.id, x: b.x, y: b.y, z, face };
            break;
          }
        }
        if (!lamp) throw new Error('--at=lamps: no wall face near the hold centre takes a wall torch');
        return null;
      }
      const t = s.colony.talk;
      if (!t || !t.log.length) return null;
      return { day, lamp, talkLines: t.log.length, talkPairs: t.said.length };
    }
    // ---- v0.8 W2-SHIP: --at=trade (bot v4): at the end of day --day a finished trade depot is placed south of the hold
    // centre (the first free spot with an unloading spot, as tools/tests/trade2.test.mjs places one) and an ironmonger
    // caravan arrives (TRADE2 on): the capture is the first tick its goods lie unloaded by the depot
    if (at === 'trade') {
      if (trv === null) {
        if (d < day) return null;
        const h = trd.centre.centrePlaza(s);
        let b = null;
        for (let dy = 4; dy < 24 && !b; dy++) for (let dx = -10; dx < 10 && !b; dx++) {
          const x = h.x + dx, y = h.y + dy, r = trd.apply.checkPlace(s, 'tradepost', x, y, 0, h.z | 0);
          if (r && (r.ok === false || r.why)) continue;
          const nb = trd.apply.addBuilding(s, 'tradepost', x, y, 0, null, h.z ? { z: h.z } : {});
          trd.construct.completeBuilding(s, nb);
          if (trd.depot.depotSpot(s, nb) >= 0) b = nb;
        }
        if (!b) throw new Error('--at=trade: no room for a trade depot');
        trv = trd.trade.arrive(s, 'ironmonger');
        if (!trv || trv.depot !== b.id) throw new Error(`--at=trade: the caravan did not head for the depot (${trv ? trv.depot : 'no visit'})`);
        return null;
      }
      return Array.isArray(trv.lots) ? { day, depot: trv.depot, visit: trv.id, trader: trv.trader, lots: trv.lots.length, roadTiles: trv.road.length - 1 } : null;
    }
    if (at === 'mech') {
      if (mach === null) {
        if (d < day) return null;
        for (const id of ['simplemachines', 'mechanisms', 'waterworks', 'watchtowers']) if (!mch.RS.hasTech(s, id)) mch.RS.grantTech(s, id);
        const h = mch.centre.centrePlaza(s), z = h.z | 0, open = (x, y) => { const i = grid.idx(x, y, z); return mch.terr.passable(s, i) && s.rt.occ[i] < 0 && !s.L.fluid[i]; };
        let o = null;
        for (let r = 1; r < 50 && !o; r++) for (let dy = -r; dy <= r && !o; dy++) for (let dx = -r; dx <= r && !o; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = h.x + dx, y = h.y + dy; let ok = x > 2 && y > 2 && x < grid.W - 14 && y < grid.H - 10;
          for (let v = 0; v < 7 && ok; v++) for (let u = 0; u < 9 && ok; u++) if (!open(x + u, y + v)) ok = false;
          if (ok) o = [x, y];
        }
        if (!o) throw new Error('--at=mech: no open floor for the machines');
        const send = (c) => { const q = mch.cmd.applyCommand(s, c); if (!q.ok) throw new Error(`--at=mech: ${JSON.stringify(c)}: ${q.reason}`); return q; };
        const put = (def, u, v, rot = 0) => { const q = send({ t: 'place', def, x: o[0] + u, y: o[1] + v, z, rot }), b = s.bld[q.id]; mch.construct.completeBuilding(s, b); return b; };
        const g1 = put('woodgate', 1, 1), lv = put('lever', 4, 1), g2 = put('woodgate', 6, 1), hn = put('foehorn', 8, 2), wg = put('watergauge', 7, 4), bl = put('alarmbell', 8, 5), tw = put('treadwheel', 0, 4);
        put('axle', 2, 4, 1); put('axle', 3, 4, 1); const pump = put('pump', 4, 4, 1), under = grid.idx(o[0] + 4, o[1] + 4, z - 1);
        mch.terr.mineTile(s, under); mch.pass.setFluid(s, under, mch.pass.FL.SOURCE | 7); mch.fl.activate(s, under);
        for (const [b, to] of [[g1, lv], [g2, hn], [bl, wg], [pump, null]]) send({ t: 'link', bId: b.id, to: to ? to.id : null });   // (a new part links itself to the control beside it: the pump is let go)
        send({ t: 'lever', bId: lv.id, mode: 1 });
        mach = { at: [o[0], o[1], z], lever: lv.id, horn: hn.id, gauge: wg.id, wheel: tw.id, pump: pump.id };
        return null;
      }
      return mch.M.mechState(s, mach.wheel) === 1 ? { day, ...mach } : null;
    }
    if (at === 'flow') {
      const w = flw;
      if (flow === null) {
        if (d < day) return null;
        for (const id of ['carpentry', 'simplemachines', 'mechanisms', 'waterworks', 'axles', 'smithing', 'bloomery', 'steam', 'sawmill']) if (!w.RS.hasTech(s, id)) w.RS.grantTech(s, id);
        const h = w.centre.centrePlaza(s), z = h.z | 0, T = grid.TER, open = (x, y) => { const i = grid.idx(x, y, z); return w.terr.passable(s, i) && s.rt.occ[i] < 0 && !s.L.fluid[i] && !w.A.checkPlace(s, 'campfire', x, y, 0, z); };
        const rock = (x, y) => s.L.terrain[grid.idx(x, y, z - 1)] === T.ROCK && open(x, y) && !s.L.plant[grid.idx(x, y, z)];
        const find = (W0, H0, ok) => { for (let r = 1; r < 60; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = h.x + dx, y = h.y + dy; let y1 = x > 2 && y > 2 && x < grid.W - W0 - 3 && y < grid.H - H0 - 3;
          for (let v = 0; v < H0 && y1; v++) for (let u = 0; u < W0 && y1; u++) if (!ok(x + u, y + v)) y1 = false;
          if (y1) return [x, y];
        } throw new Error('--at=flow: no room for it'); };
        const send = (c) => { const q = w.cmd.applyCommand(s, c); if (!q.ok) throw new Error(`--at=flow: ${JSON.stringify(c)}: ${q.reason}`); return q; };
        const put = (def, x, y, zz = z, rot = 0) => { const b = s.bld[send({ t: 'place', def, x, y, z: zz, rot }).id]; w.construct.completeBuilding(s, b); return b; };
        const join = (a, b, mat) => { for (const id of send({ t: 'pipe', op: 'route', from: a.id, to: b.id, mat }).ids) w.construct.completeBuilding(s, s.bld[id]); };
        const spring = (x, y) => { const i = grid.idx(x, y, z - 1); w.terr.mineTile(s, i); w.pass.setFluid(s, i, w.pass.FL.SOURCE | 7); w.fl.activate(s, i); };
        const o = find(16, 11, open), X = o[0], Y = o[1]; spring(X + 1, Y + 4); spring(X + 1, Y + 8);
        const p1 = put('pump', X + 1, Y + 8), tk = put('tank', X + 6, Y + 8), cf = put('campfire', X + 11, Y + 8); join(p1, tk, 'wood'); join(tk, cf, 'wood');
        const p2 = put('pump', X + 1, Y + 4), bo = put('boiler', X + 3, Y + 1), en = put('steamengine', X + 9, Y + 1); put('gearbox', X + 11, Y + 1); put('powersaw', X + 12, Y + 1); join(bo, en, 'copper'); join(p2, bo, 'copper');
        w.construct.completeBuilding(s, s.bld[send({ t: 'pipe', op: 'relief', bId: bo.id }).id]); w.PW.boilerFeed(s, bo, 'wood', 48);
        const f = find(14, 8, rock), A = f[0], B = f[1], at1 = (u, v) => grid.idx(A + u, B + v, z - 1);
        for (let v = 1; v <= 5; v++) for (let u = 1; u <= 6; u++) w.terr.mineTile(s, at1(u, v));
        for (let u = 7; u <= 11; u++) w.terr.mineTile(s, at1(u, 3)); w.terr.mineTile(s, at1(10, 4));
        w.terr.setTerrain(s, at1(12, 3), T.STAIR_U); w.terr.setTerrain(s, grid.idx(A + 12, B + 3, z), T.STAIR_D); for (const u of [3, 9]) w.fog.revealAround(s, at1(u, 3), 7);
        flow = { at: [X, Y, z], room: [A, B, z - 1], tank: tk.id, boiler: bo.id, engine: en.id, put, join };
        return null;
      }
      if (!flow.forge) {   // the tick after: the door and what stands behind it
        const [A, B, z] = flow.room; flow.put('door', A + 7, B + 3, z); const fg = flow.put('forge', A + 1, B + 1, z); fg.fuel = 100000;
        const g = flow.put('grille', A + 4, B + 2, z), fan = flow.put('bellowsfan', A + 10, B + 4, z); flow.join(g, fan, 'wood'); flow.forge = fg.id; flow.grille = g.id;
        return null;
      }
      const g = w.P.grilleState(s, s.bld[flow.grille]), room = w.G.gasAt(s, grid.idx(flow.room[0] + 3, flow.room[1] + 3, flow.room[2]));
      if (!(w.P.ledger(s, 'water').held >= 150 && w.P.enginePct(s, s.bld[flow.engine]) >= 60 && g && g.way === 'in' && room && room.smoke > 0)) return null;
      const { put, join, ...rest } = flow; void put; void join;
      return { day, ...rest, held: { water: w.P.ledger(s, 'water').held, steam: w.P.ledger(s, 'steam').held }, smoke: room.smoke };
    }
    if (at === 'alch') {
      const w = alw, M = w.MIX;
      if (alch === null) {
        if (d < day) return null;
        for (const id of ['herbalism', 'mixtures', 'masonry', 'masonry2', 'mechanisms', 'siegecraft', 'siegeengines']) if (!w.RS.hasTech(s, id)) w.RS.grantTech(s, id);
        M.alchHour(s);
        const h = w.centre.centrePlaza(s), z = h.z | 0, send = (c) => { const q = w.cmd.applyCommand(s, c); if (!q.ok) throw new Error(`--at=alch: ${JSON.stringify(c)}: ${q.reason}`); return q; };
        const open = (x, y) => { const i = grid.idx(x, y, z); return x > 2 && y > 2 && x < grid.W - 3 && y < grid.H - 3 && w.terr.passable(s, i) && s.rt.occ[i] < 0 && !s.L.fluid[i]; };
        const find = (def, W0, H0) => { for (let r = 1; r < 60; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          let ok = true; for (let v = -1; v <= H0 && ok; v++) for (let u = -1; u <= W0 && ok; u++) ok = open(h.x + dx + u, h.y + dy + v);
          if (ok && !w.A.checkPlace(s, def, h.x + dx, h.y + dy, 0, z)) return [h.x + dx, h.y + dy];
        } throw new Error(`--at=alch: no room for ${def}`); };
        const put = (def, W0, H0) => { const p = find(def, W0, H0), b = s.bld[send({ t: 'place', def, x: p[0], y: p[1], z, rot: 0 }).id]; w.construct.completeBuilding(s, b); return b; };
        const b = put('alchemist', 2, 1), e = put('stonethrower', 2, 2), good = M.bestFor(s, 'heal', 'flask'), new1 = M.mixKey('water', ['honey', 'dimroot']), blast = M.mixKey('ember', ['saltpetre']);
        for (const [k, n] of [['jar', 12], ['herbs', 12], ['honey', 6], ['dimroot', 6]]) w.items.spawn(s, k, null, 0, n, b.x, b.y + 1, { z });
        M.learnMix(s, blast); w.items.spawn(s, 'vessel', blast, 1, 3, e.x, e.y + 2, { z });
        for (const key of [good, new1]) send({ t: 'bill', op: 'add', bId: b.id, bill: M.mixBill('flask', key, 1) });
        send({ t: 'engineLoad', bId: e.id, mix: blast });
        const l = s.col.filter(standing).slice(0, 3).map((c) => c.id); send({ t: 'squad', id: 1, add: l }); send({ t: 'squad', id: 1, uniform: { flask: good } });
        alch = { bench: b.id, engine: e.id, good, tried: new1, squad: l };
        return null;
      }
      const c = s.col.find((x) => x.gear && x.gear.flask), n = s.items.reduce((q, it) => q + (it && it.k === 'flask' ? it.n : 0), 0);
      if (!M.knows(s, alch.tried) || (!n && !c)) return null;
      if (!alch.muster) { alch.muster = w.cmd.applyCommand(s, { t: 'alert', level: 'muster' }).ok; return null; }   // on Muster they fetch what the kit says
      if (!c) return null;
      return { day, ...alch, book: M.bookOf(s).length, flasks: n, carrier: c.id };
    }
    if (at === 'modern') {
      const w = mdw;
      if (modn === null) {
        if (d < day) return null;
        for (const x of w.content.all('tech')) if (!w.RS.hasTech(s, x.id)) w.RS.grantTech(s, x.id);
        w.MIX.alchHour(s);
        const h = w.centre.centrePlaza(s), z = h.z | 0, send = (c) => { const q = w.cmd.applyCommand(s, c); if (!q.ok) throw new Error(`--at=modern: ${JSON.stringify(c)}: ${q.reason}`); return q; };
        const open = (x, y) => { const i = grid.idx(x, y, z); return x > 2 && y > 2 && x < grid.W - 3 && y < grid.H - 3 && w.terr.passable(s, i) && s.rt.occ[i] < 0 && !s.L.fluid[i] && !s.L.zone[i] && !w.A.checkPlace(s, 'wall', x, y, 0, z); };
        const find = (what, W0, H0) => { for (let r = 2; r < 60; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          let ok = true; for (let v = -1; v <= H0 && ok; v++) for (let u = -1; u <= W0 && ok; u++) ok = open(h.x + dx + u, h.y + dy + v);
          if (ok) return [h.x + dx, h.y + dy];
        } throw new Error(`--at=modern: no room for ${what}`); };
        const put = (def, x, y, rot = 0) => { const b = s.bld[send({ t: 'place', def, x, y, z, rot }).id]; w.construct.completeBuilding(s, b); return b; };
        const room = (x, y, W0, H0, at2 = {}) => { for (let v = 0; v < H0; v++) for (let u = 0; u < W0; u++) if (!u || !v || u === W0 - 1 || v === H0 - 1) { const k = at2[`${u},${v}`]; put(k ? k[0] : 'wall', x + u, y + v, k ? k[1] || 0 : 0); } };
        const free = []; for (let i = 0; i < s.L.zone.length && free.length < 6; i++) if (w.items.inStockpile(s, i) && s.rt.occ[i] < 0 && s.rt.itemAt[i] < 0) free.push([i % grid.W, ((i % grid.PLANE) / grid.W) | 0, (i / grid.PLANE) | 0]);
        if (!free.length) { send({ t: 'zone', op: 'new', type: 'stockpile', rect: (([x, y]) => ({ x0: x, y0: y, x1: x + 4, y1: y, z }))(find('a stockpile', 5, 1)) }); for (let i = 0; i < s.L.zone.length && free.length < 5; i++) if (w.items.inStockpile(s, i) && s.rt.occ[i] < 0 && s.rt.itemAt[i] < 0) free.push([i % grid.W, ((i % grid.PLANE) / grid.W) | 0, (i / grid.PLANE) | 0]); }
        [['ingot', 75, 'copper'], ['ingot', 75, 'copper'], ['brass', 40, null], ['gears', 10, null], ['ingot', 40, 'iron']].forEach(([k, n, m], j) => { const [x, y, z1] = free[j % free.length]; w.items.spawn(s, k, m, 1, n, x, y, { z: z1 }); });
        s.rt.dirty.stock = true;
        const p = find('the dynamo', 7, 2), under = grid.idx(p[0], p[1], z - 1);
        w.terr.mineTile(s, under); w.pass.setFluid(s, under, w.pass.FL.SOURCE | 7); w.fl.activateAround(s, under);
        const boiler = put('boiler', p[0], p[1]); put('gearbox', p[0] + 2, p[1]); const dyn = put('dynamo', p[0] + 3, p[1]), acc = put('accumulator', p[0] + 6, p[1]); w.PW.boilerFeed(s, boiler, 'wood', 48);
        const q = find('the hall', 8, 7); room(q[0], q[1], 8, 7, { '3,6': ['door'] });
        const b = { dynamo: dyn, accumulator: acc, heater: put('heater', q[0] + 1, q[1] + 1), sprayer: put('sprayer', q[0] + 6, q[1] + 1), growlamp: put('growlamp', q[0] + 3, q[1] + 3), controldesk: put('controldesk', q[0] + 6, q[1] + 5) };
        for (const u of [2, 3, 4]) put('planter', q[0] + u, q[1] + 2);
        const c = find('the cold room', 5, 5); room(c[0], c[1], 5, 5, { '2,4': ['door'], '2,0': ['chiller', 2] }); b.chiller = s.bld.find((x) => x && x.def === 'chiller');
        const m = find('the machines', 9, 2); b.compressor = put('compressor', m[0], m[1]); b.arctower = put('arctower', m[0] + 3, m[1]); b.powersaw = put('powersaw', m[0] + 6, m[1]);
        send({ t: 'motor', id: b.powersaw.id, on: true });
        for (const x of Object.values(b)) { const g = w.C.circuitOf(s, x), g0 = w.C.circuitOf(s, dyn); if (x !== dyn && (!g || !g0 || g.id !== g0.id)) send({ t: 'wire', a: dyn.id, b: x.id }); }
        const cool = w.MIX.mixKey('water', ['ingot.copper']), sleep = w.MIX.mixKey('spirit', ['dimroot']);
        for (const [x, key] of [[b.chiller, cool], [b.sprayer, sleep]]) { w.MIX.learnMix(s, key); send({ t: 'load', id: x.id, key }); w.CH.stow(s, x, key); }
        modn = { boiler: boiler.id, ids: Object.fromEntries(Object.entries(b).map(([k, x]) => [k, x.id])), hall: [q[0], q[1], z], cold: [c[0], c[1], z], rules: 0 };
        return null;
      }
      if (s.tick % 600 !== 0) return null;
      const at1 = (k) => s.bld[modn.ids[k]];
      if (!modn.rules) {
        const send = (c) => { const r = w.cmd.applyCommand(s, c); if (!r.ok) throw new Error(`--at=modern: ${JSON.stringify(c)}: ${r.reason}`); return r; };
        for (const id of ['keeproom', 'gascorridor']) { const f = w.CT.presetFit(s, at1('controldesk'), id); if (!f.ok) throw new Error(`--at=modern: ${id}: ${f.why}`); send({ t: 'rule', desk: modn.ids.controldesk, rule: f.rule }); modn.rules++; }
        const r = { x0: modn.hall[0] + 2, y0: modn.hall[1] + 2, x1: modn.hall[0] + 4, y1: modn.hall[1] + 2, z: modn.hall[2] }; send({ t: 'zone', op: 'new', type: 'grow', rect: r });
        return null;
      }
      const cur = Object.fromEntries(Object.keys(modn.ids).filter((k) => k !== 'dynamo' && k !== 'accumulator').map((k) => [k, w.C.currentOf(s, at1(k))])), cc = w.C.circuitOf(s, at1('dynamo'));
      if (!cc || !cc.make || !Object.values(cur).every((v) => v > 0) || !cc.stored || w.CL.climateWhy(s, at1('chiller'))) return null;
      return { day, ...modn, current: cur, make: cc.make, use: cc.use, stored: cc.stored, cold: s.rt.roomTemp[s.rt.room[grid.idx(modn.cold[0] + 2, modn.cold[1] + 2, modn.cold[2])]], loads: { chiller: w.CH.loadOf(s, at1('chiller')).key, sprayer: w.CH.loadOf(s, at1('sprayer')).key } };
    }
    if (at === 'pending') {
      for (const c of s.col) { if (!standing(c)) continue; const p = perks.pendingChoices(c); if (p.length) return { col: c.id, colName: c.name, choices: p, perks: c.perks.slice() }; }
      return null;
    }
    throw new Error(`unknown --at=${at}`);
  };
  const res = await runBot({
    seed, ticks: (at === 'day' || at === 'med' ? day : maxDays) * DAY + 1, storyteller, ...(difficulty !== null || !v4 ? { difficulty } : {}),
    onTick: (s) => { let w = null; try { w = want(s); } catch (e) { console.error(e.message); throw e; } if (w) { snap = snapshot(s); info = { ...w, hash: stateHash(s), tick: s.tick }; throw STOP; } },
  });
  if (!snap) throw new Error(`capture --at=${at}: condition never held in ${at === 'day' || at === 'med' ? day : maxDays} days on seed ${seed} (${res.metrics.checks.filter((c) => !c.ok && !c.info).map((c) => c.name).join(', ')})`);
  const s = res.s;   // the bot stopped at the captured tick (the sentinel ends its loop)
  // v4: the EC3 blob with the pristine world embedded (as a dawn backup or an export is), so the fixture loads alone
  const bytes = v4 ? await saveBlob(s, undefined, { embed: true }) : await codec.encodeBlob(snap.header, snap.payload);
  const facts = {
    tick: s.tick, colonists: s.col.map((c) => c.name), alive: s.col.filter((c) => !c.hp.dead).length,
    foes: s.foes.length, reavers: s.foes.filter(isReaver).length, items: s.items.filter(Boolean).length, buildings: s.bld.filter(Boolean).length,
    raids: s.raids.map((r) => `${r.inc}:${r.stage}`), commands: res.log.length,
    colony: { difficulty: s.colony.difficulty, iron: s.colony.iron, storyteller: s.colony.storyteller },
    perks: Object.fromEntries(s.col.filter((c) => c.perks.length).map((c) => [c.name, c.perks.slice()])),
    ...(v4 ? { bot: 'v4', pristineEmbedded: true, fortress: { w: grid.W, d: s.L.terrain.length / (grid.W * grid.H), zS: s.zS }, fluidActive: fluids.activeCount(s), beasts: beastFoes(s).length } : {}),
  };
  return { bytes, info, facts };
}

const WHAT = {
  day: (o) => `A real Stage 2 save: colony bot v2, seed ${o.seed}, at the end of game day ${o.day}.`,
  midraid: (o) => `A real Stage 2 save mid-raid: colony bot v2, seed ${o.seed}, a live Ashfang reaver raid with a reaver in melee reach of a standing colonist for ${o.meleeTicks} ticks.`,
  v4day: (o) => `A real Stage Z3 save: colony bot v4 (every Z3 system on), seed ${o.seed}, a 128 x 128 x 20 hold at the end of game day ${o.day}.`,
  flood: (o) => `A real Stage Z3 save with a flood in progress: colony bot v4, seed ${o.seed}, ${o.breachDay !== null ? `water let in from below (the rock under the first water voxel over mineable rock, lowest level first, mined out) at the start of day ${o.breachDay}, then ` : ''}the fluid active set at least ${o.fluidMin} for ${o.forTicks} ticks running.`,
  beast: (o) => `A real Stage Z3 save with a great beast loose: colony bot v4, seed ${o.seed}, a great beast on the map for ${o.forTicks} ticks running.`,
  med: (o) => `A real v0.8.0 save with medicine: colony bot v4, seed ${o.seed}, a 128 x 128 x 20 hold at the end of game day ${o.day}, then a colonist's left leg broken (an unset fracture) and the first room by tile index marked a quarantine room (s.colony.med); MEDICINE2 and GEMS2 on.`,   // v0.8 W1-SHIP
  ruin: (o) => `A real v0.8.3 save with a lost ruin just found: colony bot v4, seed ${o.seed}, a 128 x 128 x 20 hold at the end of game day ${o.day}, then the first unfound cavern ruin (a ruin_* row in dormant-row order) marked explored in the fog as a sighting would; captured the tick the ruins system found it, its letter sent and its loot laid (CAVERNS2 on).`,   // v0.8 W4-SHIP
  mood: (o) => `A real v0.8.2 save with a strange mood mid-gather: colony bot v4, seed ${o.seed}, a 128 x 128 x 20 hold at the end of game day ${o.day}, then the first colonist with a workshop of their craft seized by an Inspired mood (NOBLES2 on: it claims the bench) and its materials laid by the hold centre; captured the first tick some but not all were fetched (MIL2 and NOBLES2 on).`,   // v0.8 W3-SHIP
  trade: (o) => `A real v0.8.1 save with a caravan at the trade depot: colony bot v4, seed ${o.seed}, a 128 x 128 x 20 hold at the end of game day ${o.day}, then a finished trade depot placed south of the hold centre and an ironmonger caravan called; captured the tick it unloaded its goods by the depot (TRADE2 and FARM2 on).`,   // v0.8 W2-SHIP
  lamps: (o) => `A real v0.8.6 save with a wall torch and talk: colony bot v4, seed ${o.seed}, a 128 x 128 x 20 hold at the end of game day ${o.day} (LIGHTS2, BRIDGES2 and TALK2 on: its people have been talking), then a finished wall torch hung on the first rock or wall face beside the hold centre that takes one (ring order from the centre); captured the next tick.`,
  fish: (o) => `A real v0.9.0 save with fishing: colony bot v4, seed ${o.seed}, a 128 x 128 x 20 hold at the end of game day ${o.day} (ENGRAVE2, AREAS2 and FISH2 on), then the water nearest the hold centre on its level marked a fishing spot and the Safe area painted around the centre; captured the first tick a catch was landed.`,   // v0.9.0 W7-SHIP
  mech: (o) => `A real v0.10.1 save with machines at work: colony bot v4, seed ${o.seed}, a 128 x 128 x 20 hold at the end of game day ${o.day}, then Simple machines and Mechanisms known and, by the place, link and lever commands, two timber gates (a lever, a listening horn), a water gauge with a bell, and a treadwheel turning a hand pump through axles; captured the first tick somebody walks the wheel.`,
  alch: (o) => `A real v0.10.3 save with mixtures in use: colony bot v4, seed ${o.seed}, a 128 x 128 x 20 hold at the end of game day ${o.day}, then Mixtures and siegecraft known and, by the place, bill, squad, engineLoad and alert commands, an Alchemist's bench that made healing flasks and tried a new mixture, a stonethrower told to shoot exploding vessels and a mustered squad whose kit is the flask; captured the first tick the new one is in the book and somebody carries a flask.`,
  modern: (o) => `A real v0.11.0 save with the modern age at work: colony bot v4, seed ${o.seed}, a 128 x 128 x 20 hold at the end of game day ${o.day}, then every technology known and, by the place, motor, wire, load, rule and zone commands, a boiler with a dynamo and an accumulator, a hall with a heater, a grow lamp over planter boxes, a loaded sprayer and a control desk with two rules, a cold room with a loaded chiller, a compressor, an arc tower and a saw on a motor; captured the first full hour in which all of them have current.`,
  flow: (o) => `A real v0.10.2 save with air, water and steam at work: colony bot v4, seed ${o.seed}, a 128 x 128 x 20 hold at the end of game day ${o.day}, then the pipe techs known and, by the place, pipe and link commands, a pump over a spring filling a tank and a campfire through wooden pipe, a boiler driving a steam engine and a saw with a relief valve, and a forge room in the rock whose smoke a fan draws out through a grille; captured the first tick all three are at work.`,   // v0.10.2 W13-SHIP
  pending: (o) => `A real Stage 2 save with an untaken perk choice: colony bot v2, seed ${o.seed}, difficulty ${o.difficulty || 'default'}, at the first tick a colonist reached a key-skill perk level (bot v2 never answers perk letters).`,
};

async function main() {
  const cont = arg('continue', null);
  if (cont) { const r = await continueBlob(new Uint8Array(readFileSync(cont)), { days2: has('--days2') }); console.log(JSON.stringify(r)); return; }
  const out = arg('out', null);
  if (!out) { console.error('capture-fixture: --out=<file.ecsave> is required'); process.exit(2); }
  const sidecar = out.replace(/\.ecsave$/, '') + '.json';
  const commit = commitOf(root), dirty = dirtyOf(root);
  if (has('--rebaseline')) {
    const meta = JSON.parse(readFileSync(sidecar, 'utf8'));
    const c = continueInChild(out, !!meta.continue.day2, meta.continue.realm === true);
    meta.rebaselined = { commit, dirty, date: new Date().toISOString().slice(0, 10), note: arg('note', ''), hour: c.hour, day: c.day, ...(c.day2 ? { day2: c.day2 } : {}), checks: c.checks };
    writeFileSync(sidecar, JSON.stringify(meta, null, 1) + '\n');
    console.log(`rebaselined ${basename(sidecar)} with ${commit}${dirty ? ' (dirty)' : ''}: day hash ${c.day.hash} (original ${meta.continue.day.hash})`);
    return;
  }
  const o = {
    at: arg('at', 'day'), seed: +arg('seed', '3'), day: +arg('day', '60'), difficulty: arg('difficulty', null), storyteller: arg('storyteller', null),
    maxDays: +arg('max-days', '120'), meleeTicks: +arg('melee', '30'),
    breachDay: arg('breach-day', null) === null ? null : +arg('breach-day', '0'), bot: arg('bot', 'v2'), fluidMin: +arg('fluid', '8'), forTicks: +arg('for', '30'),
  };
  if (!['v2', 'v4'].includes(o.bot)) { console.error(`capture-fixture: unknown --bot=${o.bot} (v2, v4)`); process.exit(2); }
  if ((o.at === 'flood' || o.at === 'beast' || o.at === 'med' || o.at === 'trade' || o.at === 'mood' || o.at === 'ruin' || o.at === 'lamps' || o.at === 'fish' || o.at === 'mech' || o.at === 'flow' || o.at === 'alch' || o.at === 'modern') && o.bot !== 'v4') { console.error(`capture-fixture: --at=${o.at} needs --bot=v4`); process.exit(2); }
  const days2 = o.bot === 'v4' || has('--days2');
  const t0 = Date.now();
  const { bytes, info, facts } = await capture(o);
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(out, bytes);
  const c = continueInChild(out, days2);
  const ok = c.hashAtLoad === info.hash && c.checks.reloadAtHourSameDayHash && c.checks.stateValidAtDay && (!days2 || c.checks.reloadAtHourSameDay2Hash);
  const meta = {
    file: basename(out),
    what: WHAT[o.bot === 'v4' && o.at === 'day' ? 'v4day' : o.at]({ ...o, meleeTicks: info.meleeTicks, forTicks: info.forTicks }),
    made: `node tools/capture-fixture.mjs ${process.argv.slice(2).filter((x) => !x.startsWith('--root=')).join(' ')} --root=<worktree of ${commit}>`,
    commit, dirty, bytes: bytes.length,
    stateVersion: c.stateVersion, formatVersion: c.formatVersion, compression: c.compression === 1 ? 'deflate-raw' : c.compression === 2 ? 'rle' : c.compression, seed: o.seed, tick: info.tick, hashAtSave: info.hash,
    at: info, ...facts,
    continue: { what: 'loaded from the blob by the capturing build in a fresh process, ticked with no commands', hour: c.hour, day: c.day, ...(c.day2 ? { day2: c.day2 } : {}), checks: c.checks },
    ms: Date.now() - t0,
  };
  writeFileSync(sidecar, JSON.stringify(meta, null, 1) + '\n');
  console.log(`${ok ? 'ok' : 'FAILED'} ${basename(out)}: ${bytes.length} B, tick ${info.tick}, save hash ${info.hash}, load hash ${c.hashAtLoad}, day hash ${c.day.hash}, reload-at-hour same: ${c.checks.reloadAtHourSameDayHash}`);
  if (!ok) process.exit(1);
}

if (process.argv[1] && resolve(process.argv[1]) === SELF) main().catch((e) => { console.error(e && e.stack ? e.stack : e); process.exit(1); });
export { continueBlob };
