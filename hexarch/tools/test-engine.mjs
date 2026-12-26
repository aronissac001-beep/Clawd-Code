// Headless checks for the engine. Run: node hexarch/tools/test-engine.mjs
import { loadEngine } from './load-engine.mjs';
const { HX, ev } = loadEngine();
const TERRAIN = ev('TERRAIN'), MAPSIZE = ev('MAPSIZE'), RES = ev('RES');
let fails = 0;
const check = (cond, msg) => { if (!cond) { fails++; console.log('FAIL:', msg); } };
const majors = G => G.players.filter(P => !P.barbarian && !P.minor);

const sizes = ['small', 'medium', 'large'], scripts = ['continents', 'pangaea', 'archipelago', 'islands'];
const dist = {};
let t0 = Date.now(), maps = 0;
for (const size of sizes) for (const script of scripts) for (let s = 0; s < 6; s++) {
  const rivals = MAPSIZE[size].maxCivs - 1;
  const G = HX.makeGame({ size, script, rivals, seed: `t-${size}-${script}-${s}`, difficulty: 3 }, { allAI: true });
  maps++;
  const m = G.map, N = m.W * m.H;
  const cnt = new Array(10).fill(0); let rivers = 0, res = 0;
  for (let i = 0; i < N; i++) { cnt[m.terrain[i]]++; if (m.river[i]) rivers++; if (m.res[i] >= 0) res++; }
  const land = cnt.slice(0, 8).reduce((a, b) => a + b, 0);
  const key = script; dist[key] = dist[key] || { n: 0, land: 0, t: new Array(10).fill(0), rivers: 0 };
  dist[key].n++; dist[key].land += land / N; dist[key].rivers += rivers;
  for (let k = 0; k < 8; k++) dist[key].t[k] += cnt[k] / land;
  check(majors(G).length === rivals + 1 && G.players.some(P => P.barbarian), 'player count');
  // each civ starts with a settler on land
  for (const P of majors(G)) {
    const st = G.units.find(u => u.owner === P.id && u.type === 'settler');
    check(st && TERRAIN[m.terrain[st.tile]].land, `settler on land ${size}/${script}/${s}`);
  }
  check(rivers > 0, `rivers exist ${size}/${script}/${s}`);
  // fairness: start landmass size and start quality spread
  const landMask = new Uint8Array(N); for (let i = 0; i < N; i++) landMask[i] = TERRAIN[m.terrain[i]].land && m.terrain[i] !== 7 ? 1 : 0;
  const comp = ev('components')(G._grid, landMask);
  const starts = majors(G).map(P => G.units.find(u => u.owner === P.id && u.type === 'settler').tile);
  const minLand = Math.min(...starts.map(t => comp.sizes[comp.id[t]]));
  if (script === 'continents' || script === 'pangaea') check(minLand >= 40, `start landmass >= 40 on ${size}/${script}/${s} (got ${minLand})`);
  const sc = starts.map(t => HX.siteScore(m, G._grid, t));
  dist[key].spread = Math.max(dist[key].spread || 0, Math.min(...sc) / Math.max(...sc));
  dist[key].worst = Math.min(dist[key].worst ?? 1, Math.min(...sc) / Math.max(...sc));
}
console.log(`generated ${maps} maps in ${Date.now() - t0}ms`);
for (const k in dist) {
  const d = dist[k];
  console.log(k.padEnd(12), 'land', (d.land / d.n * 100).toFixed(1) + '%', 'riverTiles', (d.rivers / d.n).toFixed(0),
    TERRAIN.slice(0, 8).map((T, i) => T.key + ':' + (d.t[i] / d.n * 100).toFixed(0)).join(' '), 'worstStartRatio', d.worst.toFixed(2));
}

// determinism: same seed => same map
const a = HX.makeGame({ size: 'medium', script: 'continents', seed: 'det-check', rivals: 3 });
const b = HX.makeGame({ size: 'medium', script: 'continents', seed: 'det-check', rivals: 3 });
check(HX.serializeGame(a) === HX.serializeGame(b), 'same seed gives identical game');

// all-AI play: every civ founds a capital quickly and explores
for (const size of sizes) for (const script of scripts) {
  const G = HX.makeGame({ size, script, rivals: MAPSIZE[size].maxCivs - 1, seed: 'ai-' + size + script, difficulty: 3 }, { allAI: true });
  const capTurn = {};
  const t1 = Date.now();
  while (G.turn <= 60) {
    const pid = G.active;
    HX.aiTakeTurn(G, pid);
    if (!capTurn[pid] && G.cities.some(c => c.owner === pid)) capTurn[pid] = G.turn;
    HX.endPlayerTurn(G);
    const seenTiles = new Set();
    for (const u of G.units) {
      const civ = ev('UNITS')[u.type].civilian, key = (civ ? 'c' : 'm') + u.tile;
      if (seenTiles.has(key)) { check(false, `stacked ${key} on turn ${G.turn} ${size}/${script}`); break; }
      seenTiles.add(key);
      if ((civ ? G._civ : G._mil).get(u.tile) !== u) { check(false, `occupancy index out of sync on ${size}/${script}`); break; }
    }
  }
  const N = G.map.W * G.map.H;
  const expl = majors(G).map(P => (P.explored.reduce((x, y) => x + y, 0) / N * 100).toFixed(0) + '%');
  const cities = majors(G).map(P => G.cities.filter(c => c.owner === P.id).length);
  console.log(`${size}/${script}: capitals on turns ${JSON.stringify(capTurn)} cities ${cities} explored ${expl} (${Date.now() - t1}ms)`);
  for (const P of majors(G)) check(capTurn[P.id] && capTurn[P.id] <= 4, `capital by turn 4 for p${P.id} on ${size}/${script}`);
  // each civ has seen most of the landmass its capital sits on (scouts are not stuck)
  const lm = new Uint8Array(N); for (let i = 0; i < N; i++) lm[i] = TERRAIN[G.map.terrain[i]].land && G.map.terrain[i] !== 7 ? 1 : 0;
  const comp = ev('components')(G._grid, lm);
  const own = majors(G).map(P => { const c = G.cities.find(x => x.owner === P.id); let a = 0, b = 0;
    for (let i = 0; i < N; i++) if (comp.id[i] === comp.id[c.tile]) { b++; if (P.explored[i]) a++; } return { f: a / b, a, b }; });
  console.log('   own-landmass explored', own.map(x => (x.f * 100).toFixed(0) + '% of ' + x.b).join(', '));
  for (const [k, x] of own.entries()) check(x.a >= Math.min(0.35 * x.b, 220), `p${k} explored enough of home landmass on ${size}/${script} (${x.a}/${x.b})`);
  // save round trip
  const s1 = HX.serializeGame(G), G2 = HX.deserializeGame(s1), s2 = HX.serializeGame(G2);
  check(s1 === s2, 'serialize round trip ' + size + script);
}
// ---- economy invariants over a long all-AI game ----
{
  const TECHS = ev('TECHS'), TECHI = ev('TECHI');
  const G = HX.makeGame({ size: 'medium', script: 'pangaea', rivals: 4, seed: 'econ-inv', difficulty: 1 }, { allAI: true });
  let bad = 0;
  while (G.turn <= 180) {
    HX.aiTakeTurn(G, G.active); HX.endPlayerTurn(G);
    if (G.active !== 0) continue;
    const used = new Set();
    for (const c of G.cities) {
      if (c.pop < 1) { bad++; check(false, 'city pop below 1'); }
      for (const t of c.worked) {
        if (G.map.ocity[t] !== c.id || G.map.owner[t] !== c.owner) { bad++; check(false, `${c.name} works a tile it does not own`); break; }
        if (used.has(t)) { bad++; check(false, 'tile worked twice'); break; }
        used.add(t);
      }
      if (c.worked.length > c.pop) { bad++; check(false, 'more worked tiles than citizens'); }
    }
    for (const P of G.players) {
      if (P.gold < 0) { bad++; check(false, 'negative treasury'); }
      P.techs.forEach((k, i) => TECHS[TECHI[k]].pre.forEach(q => { if (P.techs.indexOf(q) < 0 || P.techs.indexOf(q) > i) { bad++; check(false, `tech ${k} learned before ${q}`); } }));
    }
    if (bad > 5) break;
  }
  const P0 = G.players[0];
  check(P0.techs.length >= 25, `research progresses (${P0.techs.length} techs by turn 180)`);
  check(G.cities.every(c => c.pop >= 1) && G.cities.some(c => c.pop >= 8), 'cities grow');
  check(G.cities.some(c => c.buildings.length > 4), 'cities construct buildings');
  check(G.routes.length > 0, 'trade routes are established');
  let imp = 0, road = 0; for (let i = 0; i < G.map.improv.length; i++) { if (G.map.improv[i]) imp++; if (G.map.road[i]) road++; }
  check(imp > 50 && road > 10, `builders improve land (${imp} improvements, ${road} roads)`);
  const s1 = HX.serializeGame(G); check(HX.serializeGame(HX.deserializeGame(s1)) === s1, 'economy save round trip');

  // a build-1 save (format 1) still loads
  const G1 = HX.makeGame({ size: 'small', script: 'continents', rivals: 2, seed: 'v1' });
  const o = JSON.parse(HX.serializeGame(G1));
  o.format = 1; delete o.map.improv; delete o.map.road; delete o.routes;
  o.units.forEach(u => { u.moves = Math.round(u.moves / 6); delete u.charges; });
  o.players.forEach(p => { for (const k of ['gold', 'techs', 'research', 'rqueue', 'progress', 'insights', 'cultureTotal', 'lastEcon']) delete p[k]; p.stats = { founded: 0 }; });
  let G2 = null; try { G2 = HX.deserializeGame(JSON.stringify(o)); } catch (e) { console.log(e); }
  check(G2 && G2.players[0].gold >= 0 && G2.units[0].moves === G2.units[0].moves && Array.isArray(G2.players[0].techs), 'build-1 save migrates');
  if (G2) { HX.endPlayerTurn(G2); while (!G2.players[G2.active].human) { HX.aiTakeTurn(G2, G2.active); HX.endPlayerTurn(G2); } check(G2.turn === 2, 'migrated game keeps playing'); }
}
// ---- policies and tile control ----
{
  const POLICY_TREES = ev('POLICY_TREES');
  const G = HX.makeGame({ size: 'small', script: 'pangaea', rivals: 1, seed: 'pol' });
  const P = G.players[0], s0 = G.units.find(u => u.owner === 0 && u.type === 'settler');
  HX.foundCity(G, s0);
  const c = G.cities.find(x => x.owner === 0);
  P.culturePool = 100000;
  check(!HX.adoptPolicy(G, 0, 'aristocracy'), 'cannot skip a tree opener');
  check(!HX.adoptPolicy(G, 0, 'commerce'), 'Commerce is era-gated');
  const before = HX.cityReport(G, c);
  check(HX.adoptPolicy(G, 0, 'tradition'), 'adopt Tradition');
  const after = HX.cityReport(G, c);
  check(after.cul >= before.cul + 3 && after.food >= before.food + 2, 'Tradition boosts capital culture and food');
  const c1 = HX.policyCost(G, 0); HX.adoptPolicy(G, 0, 'expansion'); check(HX.policyCost(G, 0) > c1, 'policy costs rise');
  for (const k of ['aristocracy', 'landed_elite', 'monarchy', 'legalism']) HX.adoptPolicy(G, 0, k);
  check(P.treesDone.includes('tradition'), 'finishing a tree records it');
  check(c.buildings.includes('monument'), 'Legalism grants a Monument');
  const nUnits = G.units.filter(u => u.owner === 0).length;
  for (const k of ['citizenship', 'collective_rule', 'republic', 'meritocracy']) HX.adoptPolicy(G, 0, k);
  check(G.units.filter(u => u.owner === 0).length >= nUnits + 2, 'Citizenship and the Expansion finisher grant units');
  check(HX.itemCost(G, { k: 'u', key: 'settler' }, 0) < HX.itemCost(G, { k: 'u', key: 'settler' }), 'Collective Rule discounts Settlers');
  P.techs.push('education'); // Medieval era opens Enlightenment
  const nt = P.techs.length;
  for (const k of ['enlightenment', 'scholasticism', 'academies', 'free_thought', 'patronage']) HX.adoptPolicy(G, 0, k);
  check(P.techs.length === nt + 1, 'Enlightenment finisher grants a free tech');

  // tile control
  c.pop = 3; for (const t of G._grid.within(c.tile, 2)) if (G.map.owner[t] < 0) { G.map.owner[t] = 0; G.map.ocity[t] = c.id; c.tiles.push(t); }
  HX.assignWorkers(G, c);
  const tiles = HX.workableTiles(G, c), unworked = tiles.find(t => !c.worked.includes(t));
  check(HX.toggleTileWork(G, c, unworked) && c.worked.includes(unworked) && c.locked.includes(unworked), 'pinning a tile works it');
  check(HX.toggleTileWork(G, c, unworked) && !c.locked.includes(unworked), 'tapping a pinned tile releases it');
  HX.setForcedSpec(G, c, 2); check(c.worked.length === 1, 'forced scholars leave tiles');
  HX.resetTiles(G, c); check(c.worked.length === 3 && !c.forcedSpec, 'automatic restores the focus');
  const buy = G._grid.within(c.tile, 3).find(t => HX.tileBuyCost(G, c, t) !== null);
  P.gold = 1000;
  check(buy !== undefined && HX.buyTile(G, c, buy) && G.map.owner[buy] === 0 && P.gold < 1000, 'buying a tile claims it');
  const sv = HX.serializeGame(G); check(HX.serializeGame(HX.deserializeGame(sv)) === sv, 'policies and pins survive save and load');
}
// ---- religion ----
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', rivals: 1, seed: 'rel' });
  for (const P of majors(G)) { const st = G.units.find(u => u.owner === P.id && u.type === 'settler'); HX.foundCity(G, st); }
  const [A, B] = majors(G), ca = G.cities.find(c => c.owner === 0), cb = G.cities.find(c => c.owner === 1);
  A.techs.push('mysticism', 'philosophy', 'theology'); B.techs.push('mysticism');
  A.faith = 30; B.faith = 30;
  check(!HX.pickPantheon(G, 0, 'nonsense'), 'unknown pantheon rejected');
  check(HX.pickPantheon(G, 0, 'sun_altar'), 'pick a pantheon');
  check(!HX.pickPantheon(G, 1, 'sun_altar'), 'pantheons are exclusive');
  const f0 = HX.cityReport(G, ca).faith; check(f0 >= 1, 'Sun Altar adds faith (' + f0 + ')');
  A.faith = 1000; ev('checkProphet')(G, 0);
  const pr = G.units.find(u => u.owner === 0 && u.type === 'prophet');
  check(!!pr, 'a Prophet appears with enough faith after Philosophy');
  ev('placeUnit')(G, pr, ca.tile); pr.moves = 12;
  const rel = HX.foundReligion(G, pr, 0, 'tithe', 'scriptoria');
  check(rel && HX.cityReligion(G, ca).major === rel.id, 'found a religion; holy city follows it');
  check(!HX.freeBeliefs(G, 'founder').includes('tithe'), 'beliefs are exclusive');
  A.faith = 1000; ev('checkProphet')(G, 0);
  const pr2 = G.units.find(u => u.owner === 0 && u.type === 'prophet');
  check(pr2 && HX.enhanceReligion(G, pr2, 'peace_gardens', 'missionary_zeal'), 'enhance with a second Prophet after Theology');
  // missionary converts the rival's city
  cb.pop = 3; A.faith = 1000;
  check(HX.buyWithFaith(G, ca, { k: 'u', key: 'missionary' }), 'buy a Missionary with faith');
  const ms = G.units.find(u => u.owner === 0 && u.type === 'missionary');
  const stand = G._grid.neighbors(cb.tile).find(t => ev('passableTerrain')(G, t) && !G._civ.has(t));
  ev('placeUnit')(G, ms, stand); ms.moves = 18;
  check(HX.spreadReligion(G, ms, cb.id) && HX.cityReligion(G, cb).major === rel.id, 'missionary converts a nearby city');
  B.techs.push('theology'); B.faith = 1000;
  check(HX.buyWithFaith(G, cb, { k: 'u', key: 'inquisitor' }), 'rival buys an Inquisitor');
  const iq = G.units.find(u => u.owner === 1 && u.type === 'inquisitor'); ev('placeUnit')(G, iq, cb.tile); iq.moves = 18;
  check(HX.purgeHeresy(G, iq, cb.id) && HX.cityReligion(G, cb).major === null, 'Inquisitor clears other faiths');
  // natural spread over time to a city within range
  const site = G._grid.within(ca.tile, 7).find(t => G._grid.dist(t, ca.tile) >= 5 && HX.foundCheck(G, 1, t).ok);
  const st2 = ev('spawnUnit')(G, 'settler', 1, site); const near = HX.foundCity(G, st2); near.pop = 4;
  for (let k = 0; k < 40; k++) ev('religionRound')(G);
  check((HX.cityReligion(G, near).followers[rel.id] || 0) > 0, 'religion spreads to a nearby city on its own');
  G.players.forEach((P, k) => HX.computeVisibility(G, k));
  check(HX.civReport(G, 0).rfx.g >= 0 && HX.civHappiness(G, 0).net !== undefined, 'religion effects compute');
  const sv = HX.serializeGame(G); check(HX.serializeGame(HX.deserializeGame(sv)) === sv, 'religion survives save and load');
}
// ---- combat ----
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', rivals: 1, seed: 'war', barbarians: 'off' });
  for (const P of majors(G)) { const st = G.units.find(u => u.owner === P.id && u.type === 'settler'); HX.foundCity(G, st); }
  const [A, B] = majors(G), ca = G.cities.find(c => c.owner === A.id), cb = G.cities.find(c => c.owner === B.id);
  const spawn = ev('spawnUnit'), g = G._grid;
  A.met.push(B.id); B.met.push(A.id);
  const near = (t, k) => g.within(t, 3).filter(x => ev('passableTerrain')(G, x) && !G._mil.has(x) && !G._cityAt.has(x) && g.dist(x, t) === k);
  let pair = null;
  for (const t1 of near(cb.tile, 1)) { const t2 = near(cb.tile, 2).find(x => g.dist(x, t1) === 1); if (t2 !== undefined) { pair = [t2, t1]; break; } }
  const a1 = spawn(G, 'swordsman', A.id, pair[0]);
  const b1 = spawn(G, 'militia', B.id, pair[1]);
  HX.computeVisibility(G, A.id);
  check(!HX.attackStatus(G, a1, b1.tile).ok && HX.attackStatus(G, a1, b1.tile).peace === B.id, 'no attacks at peace');
  check(HX.declareWar(G, A.id, B.id) && HX.atWar(G, A.id, B.id), 'declare war');
  const pv = HX.combatPreview(G, a1, b1.tile);
  check(pv.ok && pv.dmgToTarget > pv.dmgToAttacker, `stronger unit wins the exchange (${pv.dmgToTarget} vs ${pv.dmgToAttacker})`);
  const res = HX.doAttack(G, a1, b1.tile);
  check(res && res.dmgT > 0 && a1.moves === 0 && a1.xp > 0, 'attack resolves, ends moves, grants experience');
  // ranged attack takes no damage
  const ar = spawn(G, 'archer', A.id, near(cb.tile, 2).find(t => t !== a1.tile && !G._mil.has(t)));
  HX.computeVisibility(G, A.id);
  const hp0 = ar.hp, r2 = HX.doAttack(G, ar, cb.tile);
  check(r2 && cb.hp < HX.cityMaxHp(G, cb) && ar.hp === hp0, 'ranged attack on a city costs the archer nothing');
  // capture a city once its health is gone
  cb.hp = 1; const gar = G._mil.get(cb.tile); if (gar) ev('removeUnit')(G, gar);
  const cap = spawn(G, 'swordsman', A.id, near(cb.tile, 1).find(t => !G._mil.has(t))); cap.moves = 12;
  HX.computeVisibility(G, A.id);
  const r3 = HX.doAttack(G, cap, cb.tile);
  check(r3 && r3.captured && cb.owner === A.id && cap.tile === cb.tile, 'melee attack captures a city at zero health');
  check(!B.alive || G.units.some(u => u.owner === B.id && u.type === 'settler') || G.cities.some(c => c.owner === B.id), 'elimination only when no cities or settlers');
  check(!B.alive, 'losing the last city eliminates the civilization');
  // promotions and upgrades
  cap.xp = 40; const ch = HX.promoChoices(G, cap);
  check(ch.length > 0 && HX.promote(G, cap, ch[0]) && cap.promos.length === 1, 'promote with enough experience');
  const mil = spawn(G, 'militia', A.id, ca.tile); A.techs.push('bronze_working'); A.gold = 500; mil.moves = 12;
  check(HX.upgradeUnit(G, mil) && mil.type === 'cohort_spear' || mil.type === 'spearman', 'upgrade to the next unit (unique if any)');
  // embarkation needs Sailing; landing ends movement
  const coastT = g.within(ca.tile, 6).find(t => G.map.terrain[t] === 8 && !G.map.lake[t] && g.neighbors(t).some(n => ev('passableTerrain')(G, n) && !G._mil.has(n)));
  if (coastT !== undefined) {
    const shore = g.neighbors(coastT).find(n => ev('passableTerrain')(G, n) && !G._mil.has(n));
    const em = spawn(G, 'militia', A.id, shore);
    check(!ev('passableFor')(G, em, coastT), 'cannot embark without Sailing');
    A.techs.push('sailing');
    check(ev('passableFor')(G, em, coastT) && ev('stepCost')(G, em, shore, coastT) >= ev('STOP'), 'embarking ends movement');
  }
  G.players.forEach((P, k) => HX.computeVisibility(G, k));
  const sv = HX.serializeGame(G); check(HX.serializeGame(HX.deserializeGame(sv)) === sv, 'combat state survives save and load');
}
// barbarians spawn and AI wars happen
{
  const G = HX.makeGame({ size: 'small', script: 'continents', rivals: 3, seed: 'barb', barbarians: 'raging' }, { allAI: true });
  let camps = 0, wars = 0; const seen = new Set();
  while (G.turn <= 120) { HX.aiTakeTurn(G, G.active); HX.endPlayerTurn(G); for (const c of G.camps) seen.add(c.id); for (const k in G.war) seen.add('w' + k + G.war[k].since); }
  for (const k of seen) if (typeof k === 'number') camps++; else wars++;
  check(camps >= 3, `barbarian camps appear (${camps})`);
  check(G.units.some(u => u.owner === G.players.findIndex(P => P.barbarian)) || camps > 0, 'barbarian units exist');
  check(wars >= 1, `AI civilizations go to war (${wars})`);
  const sv = HX.serializeGame(G); check(HX.serializeGame(HX.deserializeGame(sv)) === sv, 'late-game war save round trip');
}
// diplomacy: deals, borders, alliances
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', rivals: 2, seed: 'dip', barbarians: 'off' }, { allAI: true });
  while (G.turn <= 30) { HX.aiTakeTurn(G, G.active); HX.endPlayerTurn(G); }
  const [A, B] = majors(G); if (!A.met.includes(B.id)) { A.met.push(B.id); B.met.push(A.id); }
  A.gold = 500; B.gold = 0;
  HX.executeDeal(G, A.id, B.id, [{ by: A.id, kind: 'gold', amount: 100 }, { by: -1, kind: 'ob' }]);
  check(B.gold === 100 && HX.hasOB(G, A.id, B.id), 'deal moves gold and opens borders');
  const vb = HX.dealVerdict(G, B.id, A.id, [{ by: B.id, kind: 'gold', amount: 50 }]);
  check(!vb.ok, 'AI refuses to give gold away for nothing');
  HX.executeDeal(G, A.id, B.id, [{ by: -1, kind: 'ally' }]);
  check(HX.allied(G, A.id, B.id) && !HX.warStatus(G, A.id, B.id).ok, 'allies cannot declare war on each other');
  HX.cancelAlliance(G, A.id, B.id);
  check(HX.declareWar(G, A.id, B.id) && !HX.hasOB(G, A.id, B.id), 'war cancels treaties');
  check(HX.attitude(G, B.id, A.id).reasons.some(r => r[0].includes('treaty') || r[0].includes('attacked')), 'betrayal is remembered');
  const sv = HX.serializeGame(G); check(HX.serializeGame(HX.deserializeGame(sv)) === sv, 'diplomacy save round trip');
}
// wonders and victories
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', rivals: 2, seed: 'won', barbarians: 'off' }, { allAI: true });
  while (G.cities.filter(c => c.owner < 2).length < 2) { HX.aiTakeTurn(G, G.active); HX.endPlayerTurn(G); }
  const ca = G.cities.find(c => c.owner === 0), cb = G.cities.find(c => c.owner === 1), A = G.players[0];
  for (const k of ['mysticism', 'writing']) { if (!A.techs.includes(k)) A.techs.push(k); if (!G.players[1].techs.includes(k)) G.players[1].techs.push(k); }
  ca.build = { k: 'b', key: 'stone_circle' }; cb.build = { k: 'b', key: 'stone_circle' }; cb.prod = 40;
  ca.prod = 9999; ev('completeBuild')(G, ca);
  check(G.wonders.stone_circle && G.wonders.stone_circle.pid === 0, 'wonder is recorded');
  check(!cb.build && cb.prod === 40, 'rival loses the wonder race but keeps production');
  check(!HX.canBuildItem(G, cb, { k: 'b', key: 'stone_circle' }).ok, 'a world wonder is unique');
  check((ev('polFx')(A).templeFaith || 0) === 1, 'wonder effect reaches the empire');
  const research = A.research = ev('availableTechs')(A)[0];
  ca.build = { k: 'b', key: 'archive_of_ages' }; ca.prod = 9999; ev('completeBuild')(G, ca);
  check(A.techs.includes(research), 'Archive of Ages finishes current research');
  check(!HX.canBuy(G, Object.assign(cb, { build: { k: 'b', key: 'archive_of_ages' } })).ok, 'wonders cannot be bought');
  cb.build = null;
  for (const k of HX.SKYWARD) ca.buildings.push(k);
  while (!G.over && G.turn < 400) { HX.aiTakeTurn(G, G.active); HX.endPlayerTurn(G); }
  check(G.over && G.over.winner === 0 && G.over.type === 'science', 'Skyward Project wins a science victory');
  check(G.hist.t.length >= 1 && G.hist.p[0].length === G.hist.t.length, 'history is recorded');
  const sv = HX.serializeGame(G); check(HX.serializeGame(HX.deserializeGame(sv)) === sv, 'victory save round trip');
}
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', rivals: 2, seed: 'dom', barbarians: 'off' }, { allAI: true });
  while (G.cities.filter(c => c.capital && !G.players[c.owner].minor).length < 3) { HX.aiTakeTurn(G, G.active); HX.endPlayerTurn(G); }
  for (const c of G.cities) if (c.capital && c.owner !== 0) { HX.declareWar(G, 0, c.owner); ev('captureCity')(G, c, 0); }
  HX.endPlayerTurn(G); while (G.active !== 0) HX.endPlayerTurn(G);
  check(G.over && G.over.type === 'domination' && G.over.winner === 0, 'holding every capital wins by domination');
}
// natural wonders, events, auto production
{
  const G = HX.makeGame({ size: 'medium', script: 'continents', rivals: 2, seed: 'nat' }, { allAI: true });
  check(G.natural.length === 5 && new Set(G.natural.map(n => n.key)).size === 5, 'five distinct natural wonders on a medium map');
  const n = G.natural[0], P = G.players[0], g0 = P.gold, f0 = P.faith, c0 = P.culturePool;
  P._vis[n.tile] = 1; ev('discoverNatural')(G, 0);
  check(P.nwSeen.includes(n.key) && (P.gold > g0 || P.faith > f0 || P.culturePool > c0 || Object.keys(P.progress).length || !P.research), 'discovering a natural wonder pays out');
  const y = HX.tileOutput(G, 0, n.tile, null), N = ev('NATURAL').find(x => x.key === n.key);
  check(Object.keys(N.y).every(k => (y[k] || 0) >= N.y[k]), 'natural wonder tile yields include its bonus');
  const G2 = HX.makeGame({ size: 'medium', script: 'continents', rivals: 2, seed: 'nat' }, { allAI: true });
  check(JSON.stringify(G2.natural) === JSON.stringify(G.natural), 'natural wonders are deterministic per seed');
  // events: a human gets a pending choice; resolving applies it
  const H = HX.makeGame({ size: 'small', script: 'pangaea', rivals: 2, seed: 'evh' });
  while (!H.cities.some(c => c.owner === 0)) { const u = H.units.find(x => x.owner === 0 && x.type === 'settler'); if (u) HX.foundCity(H, u); HX.endPlayerTurn(H); while (H.active !== 0) { HX.aiTakeTurn(H, H.active); HX.endPlayerTurn(H); } }
  H.turn = 40; H.pendingEvents[0] = { key: 'comet', ctx: { sci: 10, faith: 12 }, turn: 40 };
  const fa = H.players[0].faith; check(HX.pendingEvent(H, 0).options.length === 2, 'pending event lists two choices');
  check(HX.resolveEvent(H, 0, 1) && H.players[0].faith === fa + 12 && !HX.pendingEvent(H, 0), 'resolving an event applies the choice');
  const hc = H.cities.find(c => c.owner === 0); hc.build = null; hc.auto = true; hc.queue = [];
  ev('processEconomy')(H, 0);
  check(!!hc.build, 'auto-production city picks its next build');
  const sv = HX.serializeGame(H); check(HX.serializeGame(HX.deserializeGame(sv)) === sv, 'events and natural wonders survive save and load');
}
// spies
{
  const H = HX.makeGame({ size: 'small', script: 'pangaea', rivals: 2, seed: 'spy2' }, { allAI: true });
  while (H.cities.filter(c => !H.players[c.owner].minor).length < 3) { HX.aiTakeTurn(H, H.active); HX.endPlayerTurn(H); }
  const b = H.cities.find(c => c.owner === 1); H.players[1].techs.push('pottery', 'mining', 'writing');
  const t = H._grid.neighbors(b.tile).find(n => ev('passableTerrain')(H, n) && !H._civ.has(n) && !H._cityAt.has(n));
  const u = ev('spawnUnit')(H, 'spy', 0, t);
  check(HX.spyOptions(H, u).some(o => o.kind === 'steal' && o.ok), 'spy next to a rival city can try to steal');
  const before = H.players[0].techs.length, r = HX.spyAct(H, u, b.id, 'steal');
  check(r && !H.units.includes(u) && (r.ok ? H.players[0].techs.length === before + 1 : true), 'spy mission resolves and the spy is spent');
}
// ---- rules that were once wrong ----
// A small game with one human city, the computer players a few turns in.
function humanGame(seed, extra) {
  const H = HX.makeGame(Object.assign({ size: 'small', script: 'pangaea', rivals: 2, seed }, extra));
  for (let k = 0; k < 40 && !(H.cities.some(c => c.owner === 0) && H.cities.some(c => c.owner === 1) && H.active === 0); k++) {
    if (H.active === 0) { const u = H.units.find(x => x.owner === 0 && x.type === 'settler'); if (u) HX.foundCity(H, u); } else HX.aiTakeTurn(H, H.active);
    HX.endPlayerTurn(H);
  }
  while (H.active !== 0) { HX.aiTakeTurn(H, H.active); HX.endPlayerTurn(H); }
  return H;
}
// resting units: danger wakes them once, without costing them the fortify order
{
  const H = humanGame('alarm'), sp = ev('spawnUnit'), c = H.cities.find(x => x.owner === 0), barb = H.players.find(P => P.barbarian).id;
  for (const u of H.units.filter(u => !(u.owner === 0 && u.type !== 'settler'))) if (H._grid.dist(u.tile, c.tile) < 8) ev('removeUnit')(H, u);
  const free = d => H._grid.within(c.tile, 6).filter(t => H._grid.dist(t, c.tile) === d && ev('passableTerrain')(H, t) && !H._mil.has(t) && !H._civ.has(t) && !H._cityAt.has(t));
  const around = f => { while (H.active !== 0 || f) { f = false; HX.endPlayerTurn(H); } };
  const mine = [], near = free(1).concat(free(2)), spot = () => [1, 2, 3].flatMap(free).find(t => mine.every(u => H._grid.dist(u.tile, t) <= 3)); for (const k of ['militia', 'archer', 'scout']) { const u = sp(H, k, 0, near.shift()); if (u) { u.moves = 12; mine.push(u); } }
  const settler = sp(H, 'settler', 0, near.find(t => !H._civ.has(t))); settler.moves = 12;
  const other = H.units.filter(u => u.owner === 0 && !mine.includes(u) && u !== settler); for (const u of other) HX.setOrder(H, u, 'sleep');
  check(HX.unitsNeedingOrders(H, 0).length === 4, 'four units wait for orders: ' + HX.unitsNeedingOrders(H, 0).length);
  let was = HX.groupOrder(H, 0, 'fortify', false);
  check(was.length === 3 && mine[0].order.t === 'fortify' && mine[2].order.t === 'sleep' && !settler.order, 'fortify all: soldiers dig in, scouts sleep, settlers are left alone');
  check(HX.undoGroupOrder(H, 0, was) === 3 && HX.unitsNeedingOrders(H, 0).length === 4, 'a group order can be undone');
  was = HX.groupOrder(H, 0, 'skip', true); check(was.length === 4 && !HX.unitsNeedingOrders(H, 0).length, 'skip all with civilians covers every waiting unit');
  HX.undoGroupOrder(H, 0, was); HX.groupOrder(H, 0, 'fortify', true); check(!HX.unitsNeedingOrders(H, 0).length && settler.order.t === 'sleep', 'civilians sleep when included');
  around(true); around(true);
  check(!HX.unitsNeedingOrders(H, 0).length && mine[0].fortTurns >= 1, 'a quiet turn wakes nobody');
  const foe = sp(H, 'militia', barb, spot()); const wokeBy = () => HX.unitsNeedingOrders(H, 0).filter(u => mine.includes(u)).length;
  const hold = () => { foe.moves = 0; while (H.active !== 0) HX.endPlayerTurn(H); };
  HX.endPlayerTurn(H); hold();
  check(wokeBy() === 3 && mine[0].order && mine[0].order.t === 'fortify', 'an enemy close by wakes resting units, which stay fortified: ' + wokeBy());
  check(HX.unitsNeedingOrders(H, 0)[0].alarm, 'units that raised the alarm come first');
  for (const u of mine) HX.setOrder(H, u, u.order.t); check(wokeBy() === 0, 'the same order again answers the alarm');
  HX.endPlayerTurn(H); hold(); check(wokeBy() === 0, 'the same enemy does not wake them every turn');
  ev('removeUnit')(H, foe); HX.endPlayerTurn(H); hold(); const foe2 = sp(H, 'militia', barb, spot()); HX.endPlayerTurn(H); hold();
  check(wokeBy() === 3, 'a new enemy wakes them again: ' + wokeBy());
  HX.groupOrder(H, 0, 'wake', true); check(mine.every(u => !u.order) && !settler.order, 'wake all rouses every resting unit');
  // saves made before this feature have no alarm fields: loading them must not wake the army
  HX.groupOrder(H, 0, 'fortify', false); for (const u of H.units) { delete u.alarm; delete u.scare; delete u.hit; }
  const L = HX.deserializeGame(HX.serializeGame(H)); HX.endPlayerTurn(L); while (L.active !== 0) HX.endPlayerTurn(L);
  check(L.units.filter(u => u.owner === 0 && u.alarm).length === 0, 'an older save loads without a false alarm');
  ev('removeUnit')(H, foe2);
}
// learning a technology by other means keeps the current research and its queue
{
  const H = humanGame('steal'), P = H.players[0]; const [a, b] = HX.availableTechs(P).map(t => t.key || t);
  P.research = a; P.progress[a] = 5; P.rqueue = [b]; ev('learnTech')(H, 0, b);
  check(P.research === a && P.progress[a] === 5 && !P.rqueue.includes(b), 'a stolen technology does not cancel the research in progress: ' + P.research);
}
// a building cannot be started before the one it needs
{
  const H = humanGame('prereq'), P = H.players[0], c = H.cities.find(x => x.owner === 0); P.techs = ev('TECHS').map(t => t.key);
  const lib = { k: 'b', key: 'library' }, uni = { k: 'b', key: 'university' };
  c.buildings = c.buildings.filter(k => k !== 'library' && k !== 'university'); c.queue = []; c.build = null;
  HX.setBuild(H, c, lib); HX.setBuild(H, c, uni);
  check(c.build.key === 'library' && c.queue.length === 1 && c.queue[0].key === 'university', 'choosing a University while its Library is under way queues it behind the Library');
  HX.dropBuild(H, c); check(!(c.build && c.build.key === 'university') && !c.queue.length, 'removing the Library removes the University that needs it');
  c.queue = []; c.build = { k: 'u', key: 'builder' }; HX.setBuild(H, c, lib, true); HX.setBuild(H, c, uni, true); HX.removeQueued(H, c, 0);
  check(!c.queue.length, 'the same when the Library is taken out of the queue');
}
// offers: nothing from, to or about a fallen civilization, no alliance during a war, no demand for an empty treasury
{
  const H = humanGame('offers'); const [A, B] = [1, 2]; H.players[0].met = [1, 2]; H.players[1].met.push(0); H.players[2].met.push(0);
  H.offers = [{ id: 901, kind: 'deal', from: A, to: 0, items: [{ by: 0, kind: 'gold', amount: 1 }], turn: H.turn }, { id: 902, kind: 'joinwar', from: B, to: 0, target: A, turn: H.turn }];
  for (const c of H.cities.filter(c => c.owner === A)) c.owner = 0; for (const u of H.units.filter(u => u.owner === A && u.type === 'settler')) ev('removeUnit')(H, u);
  ev('checkElimination')(H, A);
  check(!H.players[A].alive && !H.offers.length, 'offers from or about a fallen civilization are withdrawn');
  H.offers = [{ id: 903, kind: 'ally', from: B, to: 0, turn: H.turn }]; if (!HX.atWar(H, 0, B)) ev('declareWar')(H, 0, B);
  HX.answerOffer(H, 903, true); check(!(HX.atWar(H, 0, B) && ev('allied')(H, 0, B)), 'an old alliance offer cannot be accepted during a war');
}
{
  let zero = 0, any = 0, paid = 0;
  for (let s = 0; s < 16; s++) {
    const H = humanGame('tribute' + s); H.players[0].gold = s % 2 ? 300 : -5; H.players[1].met.push(0); H.players[0].met.push(1); H.turn = 60;
    ev('memOf')(H, 1, 0).demand = -99; ev('memOf')(H, 0, 1).decl = [40, 50, 58]; ev('rel')(H, 0, 1).den[0] = 59;
    const sp = ev('spawnUnit'), c = H.cities.find(x => x.owner === 1); for (const t of H._grid.within(c.tile, 3)) if (ev('passableTerrain')(H, t) && !H._mil.has(t)) sp(H, 'swordsman', 1, t);
    for (let k = 0; k < 12; k++) { H.turn++; H._att = null; ev('aiDiplomacy')(H, 1); }
    for (const o of H.offers) if (o.kind === 'tribute') { any++; if (o.amount < 10) zero++; else paid++; }
  }
  check(zero === 0 && paid > 0, `no tribute is demanded from an empty treasury (${zero} of ${any} demands)`);
}
// quests count from the moment they are taken, not from when the court first thought of them
{
  const H = humanGame('quest'), P = H.players[0]; P.quest = null; P.gold = 100;
  P.questOffer = [Object.assign({ key: 'treasury', reward: { gold: 50 } }, HX.QUESTS.find(q => q.key === 'treasury').make(H, 0, P))];
  P.gold = 5000; const shown = HX.pendingQuestOffer(H, 0)[0].need; HX.acceptQuest(H, 0, 0);
  check(shown > 5000 && P.quest.need === shown, `a gold quest asks for more than the treasury already holds: ${shown}`);
}
// events: science is never lost for want of a research project
{
  const H = humanGame('comet'), P = H.players[0]; let lost = 0;
  for (const E of ev('EVENTS')) for (const o of E.options) {
    if (!/science/.test(o.label({ gold: 1, sci: 40, faith: 1, cul: 1, food: 1, prod: 1, city: '' }) || '')) continue;
    P.research = null; P.progress = {}; const g0 = P.gold; o.apply(H, 0, { gold: 0, sci: 40, faith: 0, cul: 0, food: 0, prod: 0, city: H.cities[0].id });
    if (!((P.progress._bank || 0) >= 40 || P.gold >= g0 + 40)) { lost++; console.log('  lost:', E.key); }
  }
  check(!lost, 'science from events is kept when nothing is being researched');
}
// the same for a scholarly free city's gift and for natural wonders
{
  const H = humanGame('gift', { size: 'medium' }), P = H.players[0], M = H.players.find(x => x.minor); H.war = {};
  M.civ = ev('CIVI').free_lumenhall; M.inf = { 0: 50 }; P.research = null; P.progress = {}; ev('minorRound')(H);
  check((P.progress._bank || 0) > 0, 'a scholarly free city gives science even when nothing is being researched');
  const n = H.natural.find(x => ev('NATURAL')[ev('NATI')[x.key]].find.s); if (n) { P.progress = {}; P.nwSeen = []; P._vis[n.tile] = 1; ev('discoverNatural')(H, 0); }
  check(!n || P.progress._bank > 0, 'so does discovering a natural wonder');
}
// a call to arms that can no longer be answered says so instead of doing nothing
{
  const H = humanGame('arms'); if (!HX.atWar(H, 0, 2)) ev('declareWar')(H, 0, 2); H.offers = [{ id: 904, kind: 'joinwar', from: 1, to: 0, target: 2, turn: H.turn }];
  check(HX.answerOffer(H, 904, true) === false, 'accepting a call to arms against someone you already fight reports that it is no longer possible');
}
// a Great Merchant earns the foreign bonus where it can actually stand: beside a foreign city
{
  const H = humanGame('merchant'), c = H.cities.find(x => x.owner === 1); H.war = {};
  const t = H._grid.neighbors(c.tile).find(n => ev('passableTerrain')(H, n) && !H._civ.has(n) && !H._mil.has(n)), u = ev('spawnUnit')(H, 'great_merchant', 0, t);
  check(ev('foreignBlocked')(H, u, c.tile, -1) && /foreign city/.test(HX.greatAction(H, u).text) && !/more/.test(HX.greatAction(H, u).text), 'foreign trade mission works beside the city: ' + HX.greatAction(H, u).text);
  const g0 = H.players[0].gold, k = ev('paceOf')(H); HX.useGreat(H, u); check(H.players[0].gold === g0 + Math.round(220 * k), 'and pays the larger sum');
}
// warnings never name a civilization you have not met
{
  const H = humanGame('warn'), Q = H.players[1]; H.players[0].met = []; H.warned = [];
  const c = H.cities.find(x => x.owner === 1); H.wonders = H.wonders || {}; c.buildings.push('skyward_gantry', 'skyward_habitat'); ev('refreshWonders')(H);
  for (const k of ['skyward_gantry', 'skyward_habitat']) if (!ev('projectBuilt')(H, 1, k)) (Q.projects = Q.projects || []).push(k);
  const n = H.log.length; ev('victoryRound')(H); const msg = H.log.slice(n).map(e => e.msg).find(m => /Skyward/.test(m)) || '';
  check(msg && !msg.includes(ev('CIVS')[Q.civ].name) && /the people of an unknown civilization have/.test(msg), 'the Skyward warning keeps an unmet rival unnamed: ' + msg);
}
// ---- fixes carried between the two hex games ----
{
  const mk = (seed, rivals) => { const G = HX.makeGame({ size: 'small', script: 'pangaea', seed, rivals }); const M = HX.majorPlayers(G); for (const P of M) { HX.foundCity(G, G.units.find(u => u.owner === P.id && u.type === 'settler')); for (const Q of M) if (P !== Q && !P.met.includes(Q.id)) P.met.push(Q.id); } return [G, ...M]; };
  const free = (G, t, r) => G._grid.within(t, r).find(x => x !== t && ev('passableTerrain')(G, x) && !G._mil.has(x) && !G._civ.has(x) && !G._cityAt.has(x));
  { // paying for peace
    const [G, A, Bp] = mk('pay-peace', 2); HX.declareWar(G, A.id, Bp.id); A.gold = 900;
    const peace = { by: -1, kind: 'peace' }, pay = { by: A.id, kind: 'gold', amount: 700 };
    check(!HX.dealVerdict(G, Bp.id, A.id, [peace]).ok && HX.dealVerdict(G, Bp.id, A.id, [peace, pay]).ok, 'a war can be ended by paying for the peace treaty');
    HX.executeDeal(G, A.id, Bp.id, [peace, pay]); check(!HX.atWar(G, A.id, Bp.id) && A.gold === 200, 'the paid peace takes effect');
  }
  { // income promised twice, stale calls to arms, tribute from an empty treasury
    const [G, A, Bp, C] = mk('promises', 2); A.lastGold = 5; const pay = { by: A.id, kind: 'gpt', amount: 4 };
    HX.executeDeal(G, A.id, Bp.id, [pay]); check(!HX.itemStatus(G, A.id, C.id, pay).ok && HX.gptRoom(G, A.id) === 1, 'the same income cannot be promised to two sides');
    G.offers.push({ id: 9001, kind: 'joinwar', from: Bp.id, to: A.id, target: C.id, turn: G.turn }); HX.declareWar(G, A.id, C.id);
    if (G.offers.some(o => o.id === 9001)) check(HX.answerOffer(G, 9001, true) === false, 'accepting a call to arms that is no longer possible says so');
    A.human = true; A.gold = 0; Bp._rich = 1; let asked = 0; const G2 = G; G2.turn = 150; for (let k = 0; k < 60; k++) { G2.turn += 1; ev('aiDiplomacy')(G2, Bp.id); asked += G2.offers.filter(o => o.kind === 'tribute' && o.to === A.id && o.amount < 10).length; } check(asked === 0, 'nobody demands tribute from an empty treasury');
  }
  { // the first city won back is the only capital, and automation is not inherited
    const [G, A, Bp] = mk('capitals', 1); const own = G.cities.find(c => c.owner === Bp.id && c.origCap === Bp.id);
for (const t of G._grid.within(own.tile, 7)) { if (G.cities.filter(c => c.owner === Bp.id).length > 1) break; if (!ev('passableTerrain')(G, t) || G._cityAt.has(t) || G._civ.has(t) || G._mil.has(t)) continue; const st = ev('spawnUnit')(G, 'settler', Bp.id, t); st.moves = 12; if (HX.canFoundCity(G, st).ok) HX.foundCity(G, st); else ev('removeUnit')(G, st); }
    check(G.cities.filter(c => c.owner === Bp.id).length === 2, 'test setup: a second city');
    own.auto = true; HX.declareWar(G, A.id, Bp.id); ev('captureCity')(G, own, A.id); check(!own.auto, 'a captured city does not keep its old owner\'s automation');
    ev('captureCity')(G, own, Bp.id); const caps = G.cities.filter(c => c.owner === Bp.id && c.capital); check(caps.length === 1 && caps[0] === own && G.cities.filter(c => c.owner === Bp.id && c.buildings.includes('palace')).length === 1, 'winning back the first city leaves one capital, not ' + caps.length);
  }
  { // full queue, no room for a bought unit, meeting everyone, boon without research, names of strangers, last settler
    const [G, A, Bp, C] = mk('small-print', 2); const c = G.cities.find(x => x.owner === A.id); HX.setBuild(G, c, { k: 'u', key: 'militia' }); for (let k = 0; k < 6; k++) HX.setBuild(G, c, { k: 'u', key: 'militia' }, true);
    check(HX.setBuild(G, c, { k: 'u', key: 'militia' }, true) === false && c.queue.length === 6, 'a full queue refuses another item instead of dropping it silently');
    for (const x of G._grid.within(c.tile, 1)) if (!G._mil.has(x) && ev('passableTerrain')(G, x)) ev('spawnUnit')(G, 'militia', A.id, x); A.gold = 9999; c.boughtTurn = -1;
    check(!HX.canBuy(G, c).ok, 'a unit cannot be bought when no tile is free for it');
    const all = ev('insightMet'), others = G.players.filter(p => p.id !== A.id && !p.barbarian), real = A.met.slice(); A.met = others.map(p => p.id); check(all(G, A.id, { t: 'metAll' }), 'everyone met');
    Bp.alive = false; A.met = A.met.filter(x => x !== C.id); check(!all(G, A.id, { t: 'metAll' }), 'a fallen faction you once met does not stand in for one you have never met'); Bp.alive = true; A.met = real.filter(x => x !== C.id);
    A.human = true; let n = G.log.length; HX.declareWar(G, Bp.id, C.id); check(!G.log.slice(n).some(l => l.pid === A.id && l.msg.includes(ev('CIVS')[C.civ].name)), 'news of a war does not name a faction you have not met');
    A.research = null; delete A.progress._bank; A.drafts = [{ title: 't', text: 't', choices: [{ k: 'boon', key: 'inspiration' }], turn: G.turn }]; let d = null; try { d = HX.pendingDraft(G, A.id); } catch (e) { d = null; }
    check(d && /next research/.test(d.choices[0].text), 'an Inspiration offer can still be opened after the research it was drawn for has finished'); if (d) { ev('applyBoon')(G, A.id, 'inspiration'); check(A.progress._bank > 0, 'its science waits for the next topic'); } A.drafts = [];
    for (const u of G.units.filter(u => u.owner === C.id)) ev('removeUnit')(G, u); G.offers.push({ id: 9002, kind: 'deal', from: Bp.id, to: A.id, items: [{ by: A.id, kind: 'war', target: C.id }], turn: G.turn });
    const cc = G.cities.find(x => x.owner === C.id), s = ev('spawnUnit')(G, 'settler', C.id, free(G, cc.tile, 3)); ev('captureCity')(G, cc, Bp.id); check(C.alive, 'a faction with a settler left lives on'); ev('killUnit')(G, s, Bp.id);
    check(!C.alive && !G.offers.some(o => o.id === 9002), 'it falls with its last settler, and deals about it go too');
  }
  { // the treasury quest counts from the day it is accepted, and trade missions pay more beside a foreign city
    const [G, A, Bp] = mk('quest-gold', 1); A.gold = 0; const Q = HX.QUESTS.find(q => q.key === 'treasury'); A.questOffer = [Object.assign({ key: 'treasury', reward: { gold: 50 } }, Q.make(G, A.id, A))]; A.gold = 5000; HX.pendingQuestOffer(G, A.id); HX.acceptQuest(G, A.id, 0);
    check(A.quest && A.quest.need > 5000, 'a gold quest asks for more than you already hold when you accept it');
    const cc = G.cities.find(x => x.owner === Bp.id), m = ev('spawnUnit')(G, 'great_merchant', A.id, free(G, cc.tile, 1)), far = HX.greatAction(G, ev('spawnUnit')(G, 'great_merchant', A.id, free(G, G.cities.find(x => x.owner === A.id).tile, 2))).text; const near = HX.greatAction(G, m).text;
    check(/foreign/.test(near) && parseInt(near.slice(1)) > parseInt(far.slice(1)), 'a trade mission beside a foreign city pays more: ' + near);
  }
  { // events: nobody goes into debt, and there is always a way to answer
    const [G, A] = mk('events-broke', 1); A.human = true; const c = G.cities.find(x => x.owner === A.id); let bad = [], stuck = [];
    for (const E of HX.EVENTS) { A.gold = 400; let ctx = null; try { ctx = E.setup(G, A.id, { city: c.id, name: c.name, gold: 40 }); } catch (e) { continue; } if (!ctx) continue; A.gold = 3; const open = E.options.map((o, i) => i).filter(i => !E.options[i].can || E.options[i].can(G, A.id, ctx)); if (!open.length) stuck.push(E.key); for (const i of open) { const H = HX.deserializeGame(HX.serializeGame(G)); H.pendingEvents = { [A.id]: { key: E.key, ctx: JSON.parse(JSON.stringify(ctx)) } }; HX.resolveEvent(H, A.id, i); if (H.players[A.id].gold < 0) bad.push(E.key + ':' + i); } }
    check(!bad.length, 'no event answer puts you in debt: ' + bad.join(' ')); check(!stuck.length, 'every event can be answered without money: ' + stuck.join(' '));
  }
}
console.log(fails ? `${fails} failures` : 'all checks passed');
process.exit(fails ? 1 : 0);
