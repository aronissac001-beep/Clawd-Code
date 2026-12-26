// Headless checks for the Exodus engine. Run: node games/exodus/tools/test-engine.mjs
import { loadEngine } from './load-engine.mjs';
const { HX, ev } = loadEngine();
const TERRAIN = ev('TERRAIN'), MAPSIZE = ev('MAPSIZE'), UNITS = ev('UNITS'), TECHS = ev('TECHS'), TECHI = ev('TECHI'), CIVS = ev('CIVS'), BUILDINGS = ev('BUILDINGS'), LINES = ev('LINES');
let fails = 0, passes = 0;
const check = (cond, msg) => { if (!cond) { fails++; console.log('FAIL:', msg); } else passes++; };
const majors = G => G.players.filter(P => !P.barbarian && !P.minor);
const round = G => { const s = HX.serializeGame(G); return HX.serializeGame(HX.deserializeGame(s)) === s; };
const t0 = Date.now();

// ---- data sanity ----
check(TECHS.length >= 61, `tech web has 60+ techs (${TECHS.length - 1} plus Landfall)`);
check(TECHS.every(t => t.pre.concat(t.any).every(k => TECHI[k] !== undefined)), 'every tech link points at a real tech');
check(TECHS.filter(t => t.any.length).length >= 16, 'web branches open from either neighbor');
check(Object.keys(LINES).every(l => ['communion', 'lattice', 'lineage'].every(a => UNITS[LINES[l].t2[a]] && UNITS[LINES[l].t3[a]])), 'every unit line splits three ways');
check(HX.VIRTUE_TREES.length === 4 && HX.VIRTUE_TREES.every(t => t.virtues.length === 8 && t.depth.length === 3), 'four virtue trees with depth synergies');
check(CIVS.filter(c => !c.barb && !c.minor).length === 8, 'eight factions');
check(HX.PROJECTS.length === 4 && ev('VICTORIES').length === 6, 'six victories, four projects');
check(BUILDINGS.every(B => !B.tech || TECHI[B.tech] !== undefined), 'every building names a real tech');
check(Object.values(UNITS).every(U => !U.tech || TECHI[U.tech] !== undefined), 'every unit names a real tech');

// ---- maps ----
const sizes = ['small', 'medium', 'large'], scripts = ['continents', 'pangaea', 'archipelago', 'islands'];
let maps = 0;
for (const size of sizes) for (const script of scripts) for (let s = 0; s < 3; s++) {
  const rivals = MAPSIZE[size].maxCivs - 1;
  const G = HX.makeGame({ size, script, rivals, seed: `t-${size}-${script}-${s}`, difficulty: 3 }, { allAI: true });
  maps++;
  const m = G.map, N = m.W * m.H;
  let veil = 0, land = 0; for (let i = 0; i < N; i++) if (TERRAIN[m.terrain[i]].land) { land++; if (m.veil[i]) veil++; }
  check(majors(G).length === rivals + 1 && G.players.some(P => P.barbarian), 'player count');
  for (const P of majors(G)) {
    const st = G.units.find(u => u.owner === P.id && u.type === 'settler');
    check(st && TERRAIN[m.terrain[st.tile]].land && !m.veil[st.tile], `colony pod on land outside the Veil ${size}/${script}/${s}`);
    check(P.landing && P.landing.length >= 1, 'landing sites offered');
    check(P.loadout && P.loadout.col && P.loadout.cargo && P.loadout.ship, 'loadout chosen');
  }
  check(veil > land * 0.03 && veil < land * 0.3, `the Veil covers part of the land (${(veil / land * 100).toFixed(0)}%)`);
  check(G.sites.filter(x => x.kind === 'vault').length >= 3, 'Echo Vaults placed');
  check(G.sites.some(x => x.kind === 'wreck') && G.sites.some(x => x.kind === 'ruin'), 'crash sites and ruins placed');
  check(G.camps.length >= 2, `fauna nests at start (${G.camps.length})`);
}
console.log(`generated ${maps} maps in ${Date.now() - t0}ms`);
const a = HX.makeGame({ size: 'medium', script: 'continents', seed: 'det-check', rivals: 3 });
const b = HX.makeGame({ size: 'medium', script: 'continents', seed: 'det-check', rivals: 3 });
check(HX.serializeGame(a) === HX.serializeGame(b), 'same seed gives identical game');
check(round(a), 'fresh game save round trip');

// ---- all-AI play: capitals, exploration, stacking ----
for (const size of ['small', 'medium']) for (const script of scripts) {
  const G = HX.makeGame({ size, script, rivals: MAPSIZE[size].maxCivs - 1, seed: 'ai-' + size + script, difficulty: 3 }, { allAI: true });
  const capTurn = {};
  while (G.turn <= 50) {
    const pid = G.active;
    HX.aiTakeTurn(G, pid);
    if (!capTurn[pid] && G.cities.some(c => c.owner === pid)) capTurn[pid] = G.turn;
    HX.endPlayerTurn(G);
    const seen = new Set();
    for (const u of G.units) {
      const key = (UNITS[u.type].civilian ? 'c' : 'm') + u.tile;
      if (seen.has(key)) { check(false, `stacked ${key} on turn ${G.turn} ${size}/${script}`); break; }
      seen.add(key);
    }
  }
  for (const P of majors(G)) check(capTurn[P.id] && capTurn[P.id] <= 4, `capital by turn 4 for p${P.id} on ${size}/${script}`);
  check(majors(G).every(P => P.landed), 'AI factions choose a landing site');
  check(round(G), 'AI game save round trip ' + size + script);
}

// ---- a long all-AI game: economy invariants and the new systems ----
{
  const G = HX.makeGame({ size: 'medium', script: 'pangaea', rivals: 4, seed: 'long-1' }, { allAI: true });
  let bad = 0, maxSats = 0, tamed = 0, upgrades = new Set(), peakRage = 0, storms = new Set();
  while (G.turn <= 200 && !G.over) {
    HX.aiTakeTurn(G, G.active); HX.endPlayerTurn(G);
    maxSats = Math.max(maxSats, G.sats.length); for (const st of G.storms) storms.add(st.id);
    for (const u of G.units) if (UNITS[u.type].tier >= 2) upgrades.add(u.type);
    for (const P of majors(G)) peakRage = Math.max(peakRage, P.rage);
    if (G.turn % 20 === 0 && G.active === 0) for (const c of G.cities) {
      const used = new Set();
      if (c.pop < 1) { bad++; check(false, 'colony pop below 1'); }
      for (const t of c.worked) { if (G.map.ocity[t] !== c.id || G.map.owner[t] !== c.owner) { bad++; check(false, `${c.name} works a tile it does not own`); break; } if (used.has(t)) { bad++; break; } used.add(t); }
      if (c.worked.length > c.pop) { bad++; check(false, 'more worked tiles than citizens'); }
    }
    if (G.turn % 20 === 0 && G.active === 0) for (const P of majors(G)) {
      if (P.gold < 0) { bad++; check(false, 'negative treasury'); }
      for (const k of P.techs) { const T0 = TECHS[TECHI[k]]; if (!T0.pre.every(q => P.techs.includes(q)) || (T0.any.length && !T0.any.some(q => P.techs.includes(q)))) { bad++; check(false, `tech ${k} learned without its links`); break; } }
    }
  }
  const P0 = majors(G)[0];
  check(bad === 0, 'economy invariants hold');
  check(majors(G).every(P => P.techs.length >= 20) || !!G.over, 'research progresses');
  check(majors(G).some(P => ['communion', 'lattice', 'lineage'].some(a => HX.affLevel(P, a) >= 5)), 'factions climb affinity levels');
  check(majors(G).every(P => P.policies.length >= 6), 'AI adopts virtues');
  check(majors(G).some(P => P.treesDone.length > 0), 'synergies are reached');
  check(majors(G).every(P => (P.story || []).length >= 4), 'story quests fire and are answered');
  check(majors(G).every(P => (P.qfx || []).length >= 3), 'story choices leave permanent effects');
  check(maxSats >= 2, `satellites are launched (${maxSats} at once)`);
  check(upgrades.size >= 3, `affinity units appear (${Array.from(upgrades).join(', ')})`);
  check(majors(G).some(P => (P.stats.digs || 0) >= 2), 'Explorers excavate sites');
  check(majors(G).some(P => (P.studied || []).length >= 1), 'Explorers study nests');
  check(G.players.filter(P => P.minor).length >= 2, 'outposts arrive over time');
  check(G.routes.length > 0, 'convoy routes run');
  check(peakRage > 15, `fauna anger rises (${Math.round(peakRage)})`);
  check(Object.keys(G.wonders).length >= 5, 'wonders get built');
  check(storms.size >= 2, `Veil storms form over the game (${storms.size})`);
  check(majors(G).every(P => (P.goals || []).length >= 6), 'factions reach most landfall goals');
  check(G.over || (G.eclipse && G.eclipse.stage === 3), `the Eclipse Cycle runs its three omens (${G.eclipse && G.eclipse.stage})`);
  check(round(G), 'long game save round trip');
}

// ---- virtues ----
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', seed: 'pol', rivals: 1 });
  const P = G.players[0], s = G.units.find(u => u.owner === 0 && u.type === 'settler');
  HX.foundCity(G, s); const c = G.cities.find(x => x.owner === 0);
  P.culturePool = 5000;
  check(!HX.adoptPolicy(G, 0, 'field_medics'), 'tier 2 needs a tier 1 virtue first');
  check(!HX.adoptPolicy(G, 0, 'heavy_industry'), 'tier 3 is phase-gated');
  const before = HX.cityReport(G, c); check(HX.adoptPolicy(G, 0, 'founders_creed'), "adopt Founders' Creed");
  const after = HX.cityReport(G, c); check(after.cul >= before.cul + 3 && after.food >= before.food + 2, "Founders' Creed boosts the capital");
  const c1 = HX.policyCost(G, 0); HX.adoptPolicy(G, 0, 'common_tables'); check(HX.policyCost(G, 0) > c1, 'virtue costs rise');
  HX.adoptPolicy(G, 0, 'festivals'); check(P.treesDone.includes('kinship3'), 'depth synergy at three virtues');
  for (const k of ['drill_corps', 'workshop_shifts', 'open_data']) HX.adoptPolicy(G, 0, k);
  check(HX.harmonyLevel(P) === 1 && P.treesDone.includes('harmony1'), 'harmony synergy across all trees');
  check(round(G), 'virtues survive save and load');
}

// ---- tech web, affinity, perks ----
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', seed: 'web', rivals: 1 });
  const P = G.players[0];
  check(HX.techAvailable(P, 'hydroponics') && !HX.techAvailable(P, 'gene_weaving'), 'only first-ring branches are open at landfall');
  P.techs.push('xenobiology');
  check(HX.techAvailable(P, 'gene_weaving'), 'a branch opens from the neighboring sector');
  const path = HX.techPath(P, 'rootsong_theory');
  check(path[path.length - 1] === 'rootsong_theory' && path.length >= 3, `path to Rootsong Theory (${path.join(' > ')})`);
  const k0 = HX.techCost(G, 'gene_weaving', 0); P.techs.push('hydroponics', 'fabrication', 'robotics', 'field_physics', 'colonial_charter', 'ballistics', 'marine_tech'); check(HX.techCost(G, 'gene_weaving', 0) > k0, 'tech costs rise with techs known');
  const lv0 = HX.affLevel(P, 'communion'); HX.gainAff(G, 0, 'communion', 60);
  check(HX.affLevel(P, 'communion') > lv0 && HX.polFx(P).veilImmune, 'affinity levels grant perks (Communion 2: Veil immunity)');
  check(HX.primaryAff(P) === 'communion', 'primary affinity follows experience');
  check(round(G), 'affinity survives save and load');
}

// ---- the Veil, Riggers, satellites ----
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', seed: 'veil', rivals: 1 });
  const P = G.players[0], s = G.units.find(u => u.owner === 0 && u.type === 'settler'); HX.foundCity(G, s);
  const c = G.cities.find(x => x.owner === 0);
  check(G._grid.within(c.tile, 1).every(t => !G.map.veil[t]), 'founding a colony clears the Veil around it');
  const m = G.units.find(u => u.owner === 0 && UNITS[u.type].line === 'infantry');
  const vt = G._grid.within(c.tile, 6).find(t => G.map.veil[t] && ev('passableTerrain')(G, t) && !G._mil.has(t));
  if (vt !== undefined && m) {
    ev('placeUnit')(G, m, vt); m.hp = 100; m.acted = true;
    ev('healAndRecover')(G, 0); check(m.hp === 90, `the Veil hurts unadapted units (${m.hp})`);
    check(G.log.some(e => e.pid === 0 && /The Veil burned/.test(e.msg)), 'Veil damage is reported to the player');
    HX.gainAff(G, 0, 'communion', 60); m.acted = true; ev('healAndRecover')(G, 0); check(m.hp === 90, 'Communion 2 makes units immune');
  } else check(false, 'found a Veil tile for the damage test');
  P.techs.push('biocontainment');
  const rg = ev('spawnUnit')(G, 'builder', 0, c.tile);
  const vt2 = G._grid.within(c.tile, 3).find(t => G.map.veil[t] && ev('passableTerrain')(G, t));
  if (vt2 !== undefined) { ev('placeUnit')(G, rg, vt2); rg.moves = 12; const act = HX.builderActions(G, rg).find(x => x.kind === 'scour'); check(act && HX.doBuilderAction(G, rg, act) && !G.map.veil[vt2] && P.stats.scoured === 1, 'Riggers scour the Veil'); }
  P.techs.push('orbital_launch');
  const sat = ev('spawnUnit')(G, 'sat_helio', 0, c.tile);
  const ts = HX.launchTargets(G, sat); check(ts.length > 10, 'satellites have launch sites');
  const pBefore = HX.cityReport(G, c).prod;
  check(HX.launchSat(G, sat, c.tile) && G.sats.length === 1 && !G.units.includes(sat), 'launch a satellite');
  check(HX.cityReport(G, c).prod > pBefore, 'Helio Lens adds production under it');
  G.sats[0].until = G.turn; ev('satRound')(G); check(G.sats.length === 0, 'satellites burn up');
  check(round(G), 'veil and satellites survive save and load');
}

// ---- excavation, vaults, nests, taming, story ----
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', seed: 'dig', rivals: 1 });
  const P = G.players[0], s = G.units.find(u => u.owner === 0 && u.type === 'settler'); HX.foundCity(G, s);
  check(HX.pendingStory(G, 0) && HX.pendingStory(G, 0).key === 'first_night', 'founding the first colony opens a story quest');
  const q0 = P.qfx.length; check(HX.resolveStory(G, 0, 1) && P.qfx.length === q0 + 1 && !HX.pendingStory(G, 0), 'answering a story quest keeps its effect');
  const ex = G.units.find(u => u.owner === 0 && UNITS[u.type].recon);
  const wreck = G.sites.find(x => x.kind === 'wreck');
  ev('placeUnit')(G, ex, wreck.tile); ex.moves = 18;
  check(HX.digStatus(G, ex).ok && HX.startDig(G, ex), 'Explorers start an excavation');
  const g0 = P.gold, d0 = P.stats.digs || 0;
  for (let k = 0; k < 3; k++) ev('digTurn')(G, 0);
  check((P.stats.digs || 0) === d0 + 1 && !G.sites.includes(wreck), 'the excavation finishes and pays');
  const vault = G.sites.find(x => x.kind === 'vault');
  ev('placeUnit')(G, ex, vault.tile); ex.moves = 18; ex.charges = 2; ex.order = null;
  HX.startDig(G, ex); ev('digTurn')(G, 0);
  check(P.vaults.length === 0 && (P.vaultHeard || []).includes(vault.id), 'vaults only record a hum before Deep Resonance');
  P.techs.push('deep_resonance'); ex.moves = 18; ex.order = null;
  check(HX.startDig(G, ex), 'decode a vault after Deep Resonance'); ev('digTurn')(G, 0);
  check(P.vaults.includes(vault.id), 'the vault is decoded');
  const camp = G.camps[0], adj = G._grid.neighbors(camp.tile).find(t => ev('passableTerrain')(G, t) && !G._civ.has(t) && !G._mil.has(t));
  if (adj !== undefined) { ev('placeUnit')(G, ex, adj); ex.moves = 18; ex.order = null; check(HX.studyNest(G, ex) && P.studied.includes(camp.id), 'Explorers study a nest'); }
  // taming needs Communion 4 and Fauna Ethology
  const B = G.players.findIndex(Q => Q.barbarian), beast = G.units.find(u => u.owner === B && UNITS[u.type].cls === 'melee');
  const mar = G.units.find(u => u.owner === 0 && UNITS[u.type].line === 'infantry');
  if (beast && mar) {
    const spot = G._grid.neighbors(beast.tile).find(t => ev('passableTerrain')(G, t) && !G._mil.has(t));
    if (spot !== undefined) {
      ev('placeUnit')(G, mar, spot); mar.moves = 12;
      check(!HX.tameStatus(G, mar), 'no taming without Communion');
      HX.gainAff(G, 0, 'communion', 200); P.techs.push('fauna_ethology'); P.gold = 500;
      check(HX.tameFauna(G, mar) && beast.owner === 0, 'Communion tames a wild beast');
    }
  }
  check(round(G), 'excavations and stories survive save and load');
}

// ---- combat, capture, affinity upgrades, fauna anger ----
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', seed: 'war', rivals: 1 });
  const [A, Bp] = majors(G);
  for (const P of [A, Bp]) HX.foundCity(G, G.units.find(u => u.owner === P.id && u.type === 'settler'));
  const ca = G.cities.find(c => c.owner === A.id), cb = G.cities.find(c => c.owner === Bp.id);
  A.met.push(Bp.id); Bp.met.push(A.id); A._vis.fill(1);
  const a1 = ev('spawnUnit')(G, 'militia', A.id, G._grid.neighbors(cb.tile).find(t => ev('passableTerrain')(G, t) && !G._mil.has(t)));
  A._vis.fill(1);
  check(!HX.attackStatus(G, a1, cb.tile).ok && HX.attackStatus(G, a1, cb.tile).peace === Bp.id, 'no attacks at peace');
  check(HX.declareWar(G, A.id, Bp.id) && HX.atWar(G, A.id, Bp.id), 'declare war');
  const g = G._mil.get(cb.tile); if (g) ev('removeUnit')(G, g);
  cb.hp = 1; a1.moves = 12; A._vis.fill(1);
  const r = HX.doAttack(G, a1, cb.tile);
  check(r && r.captured && cb.owner === A.id, 'melee attack captures a colony at zero health');
  check(!Bp.alive, 'losing the last colony eliminates the faction');
  // affinity upgrade
  const mil = G.units.find(u => u.owner === A.id && u.type === UNITS.militia.key) || a1;
  A.techs.push('combat_doctrine'); HX.gainAff(G, A.id, 'lattice', 80); A.gold = 1000;
  ev('placeUnit')(G, mil, ca.tile); mil.moves = 12;
  const opts = HX.upgradeOptions(G, mil);
  check(opts.length === 3 && opts.find(o => o.aff === 'lattice').ok && !opts.find(o => o.aff === 'communion').ok, 'upgrades split by affinity level');
  check(HX.upgradeUnit(G, mil, 'servitor') && mil.type === 'servitor', 'upgrade a Marine to a Servitor Frame');
  // fauna anger
  const B = G.players.findIndex(Q => Q.barbarian), beast = ev('spawnUnit')(G, 'skitter', B, G._grid.within(ca.tile, 3).find(t => ev('passableTerrain')(G, t) && !G._mil.has(t) && !G._cityAt.has(t)));
  const r0 = A.rage; beast.hp = 1;
  const att = G.units.find(u => u.owner === A.id && UNITS[u.type].military && UNITS[u.type].cls !== 'recon' && !UNITS[u.type].ranged && u.id !== mil.id) || mil;
  ev('placeUnit')(G, att, G._grid.neighbors(beast.tile).find(t => ev('passableTerrain')(G, t) && !G._mil.has(t)) ?? att.tile); att.moves = 12;
  A._vis.fill(1); const rr = HX.doAttack(G, att, beast.tile);
  if (!rr) console.log('fauna attack failed', HX.attackStatus(G, att, beast.tile), att.type, G._grid.dist(att.tile, beast.tile));
  check(rr && A.rage > r0, `attacking fauna raises their anger (${r0} → ${A.rage})`);
  A.rage = 90; check(HX.faunaHostile(G, A.id), 'angry fauna hunt you');
  A.rage = 0; check(!HX.faunaHostile(G, A.id, ca.tile) || G.camps.some(c => G._grid.dist(c.tile, ca.tile) <= 2), 'calm fauna leave you alone away from nests');
  check(round(G), 'combat state survives save and load');
}

// ---- sieges: breached walls fall to a soldier at the gates ----
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', seed: 'siege', rivals: 1 });
  const [A, Bp] = majors(G);
  for (const P of [A, Bp]) HX.foundCity(G, G.units.find(u => u.owner === P.id && u.type === 'settler'));
  const cb = G.cities.find(c => c.owner === Bp.id); HX.foundCity(G, ev('spawnUnit')(G, 'settler', Bp.id, G._grid.within(cb.tile, 6).find(t => HX.foundCheck ? HX.foundCheck(G, Bp.id, t).ok : ev('foundCheck')(G, Bp.id, t).ok)));
  A.met.push(Bp.id); Bp.met.push(A.id); HX.declareWar(G, A.id, Bp.id);
  const spot = G._grid.neighbors(cb.tile).find(t => ev('passableTerrain')(G, t) && !G._mil.has(t) && !G._civ.has(t));
  const m = ev('spawnUnit')(G, 'militia', A.id, spot); A._vis.fill(1);
  const si0 = HX.siegeInfo(G, cb, A.id);
  check(!si0.breached && si0.strikers.some(x => x.id === m.id), 'siege info lists the units that can strike this turn');
  ev('siegeRound')(G, A.id); check(cb.owner === Bp.id, 'healthy walls do not fall');
  cb.hp = 1; m.hp = 20; ev('siegeRound')(G, A.id); check(cb.owner === Bp.id, 'a badly wounded soldier cannot take a breached colony');
  m.hp = 80; check(HX.siegeInfo(G, cb, A.id).next && HX.siegeInfo(G, cb, A.id).next.id === m.id, 'siege info names the soldier at the walls');
  ev('siegeRound')(G, A.id);
  check(cb.owner === A.id && m.tile === cb.tile, 'a breached colony falls to the soldier at its walls when the turn begins');
  check(round(G), 'sieges survive save and load');
}

// ---- Veil storms and landfall goals ----
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', seed: 'storm', rivals: 1 });
  const P = G.players[0]; HX.foundCity(G, G.units.find(u => u.owner === 0 && u.type === 'settler'));
  const c = G.cities.find(x => x.owner === 0), m = G.units.find(u => u.owner === 0 && UNITS[u.type].line === 'infantry');
  const spot = G._grid.within(c.tile, 3).find(t => G._grid.dist(t, c.tile) === 2 && ev('passableTerrain')(G, t) && !G._mil.has(t));
  ev('placeUnit')(G, m, spot); m.hp = 100; HX.setResearch(G, 0, 'hydroponics'); c.food = 20;
  const sci0 = P.progress.hydroponics || 0;
  G.storms.push({ id: 999, tile: spot, r: 2, dir: 0, until: G.turn + 3, born: G.turn });
  G._rng = ev('RNG').fromSeed('fixed'); const drift = G._grid.nb; // storms drift; keep it over the land around the colony
  HX.stormRound(G);
  const st = G.storms[0];
  check(m.hp < 100 || G._grid.dist(st.tile, m.tile) > 2, `a Veil storm lashes units in the open (${m.hp})`);
  check(G.log.some(e => /Veil storm/.test(e.msg)), 'storms are reported to the player');
  check(HX.stormAt(G, st.tile) === st, 'stormAt finds the storm');
  check(round(G), 'storms survive save and load');
  for (let k = 0; k < 6; k++) { G.turn++; HX.stormRound(G); }
  check(!G.storms.some(x => x.id === 999), 'storms blow out');
  // goals
  const g0 = P.gold; P.policies.push('drill_corps'); ev('goalsRound')(G, 0);
  check(P.goals.includes('virtue') && P.gold === g0 && P.culturePool > 0, 'a landfall goal pays when reached');
  check(HX.goalStatus(G, 0).length === 9, 'nine landfall goals');
  const n0 = P.goals.length; ev('goalsRound')(G, 0); check(P.goals.length === n0, 'goals pay only once');
}

// ---- morale festival, convoys, storms and the AI, directives after goals ----
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', seed: 'fest', rivals: 1 });
  const P = G.players[0]; HX.foundCity(G, G.units.find(u => u.owner === 0 && u.type === 'settler'));
  P.gold = 0; check(!HX.festivalStatus(G, 0).ok, 'a festival needs credits');
  P.gold = 500; const h0 = HX.civHappiness(G, 0).net;
  check(HX.holdFestival(G, 0) && HX.civHappiness(G, 0).net === h0 + HX.FESTIVAL.happy && P.gold < 500, 'a festival raises morale for credits');
  check(!HX.festivalStatus(G, 0).ok, 'one festival at a time');
  G.turn += 30; check(HX.civHappiness(G, 0).net === h0 && HX.festivalStatus(G, 0).ok, 'the festival ends and can be held again later');
  // a person's new convoy heads off on its own
  const c = G.cities.find(x => x.owner === 0); P.techs.push('commerce'); c.build = { k: 'u', key: 'caravan' }; c.prod = 999; ev('completeBuild')(G, c);
  const cv = G.units.find(u => u.owner === 0 && u.type === 'caravan');
  check(cv && cv.order && cv.order.t === 'auto' && !HX.unitsNeedingOrders(G, 0).includes(cv), 'new convoys pick a route by themselves');
  // directives wait for the landfall goals
  G.turn = 25; P.goals = []; ev('rogueTurn')(G, 0); check(!P.quest && !HX.pendingQuestOffer(G, 0), 'no directive while landfall goals are open');
  P.goals = HX.GOALS.map(x => x.key); ev('rogueTurn')(G, 0); check(!!(P.quest || HX.pendingQuestOffer(G, 0)), 'directives start once the goals are done');
  // AI units step out of a storm
  const B = majors(G)[1]; HX.foundCity(G, G.units.find(u => u.owner === B.id && u.type === 'settler'));
  const m = G.units.find(u => u.owner === B.id && UNITS[u.type].line === 'infantry'); const cb = G.cities.find(x => x.owner === B.id);
  const spot = G._grid.within(cb.tile, 3).find(t => G._grid.dist(t, cb.tile) === 2 && ev('passableTerrain')(G, t) && !G._mil.has(t));
  ev('placeUnit')(G, m, spot); m.moves = 12; G.storms = [{ id: 5, tile: spot, r: 1, dir: 0, until: G.turn + 3, born: G.turn }];
  ev('aiEscapeStorms')(G, B.id); check(m.tile !== spot && G._grid.dist(m.tile, spot) >= 1, 'AI units head out of a Veil storm');
  check(round(G), 'festival, convoy and storm state survive save and load');
}

// ---- outposts ----
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', seed: 'out', rivals: 1 }, { allAI: true });
  const n0 = G.players.filter(P => P.minor).length;
  while (G.turn < 45) { HX.aiTakeTurn(G, G.active); HX.endPlayerTurn(G); }
  check(G.players.filter(P => P.minor).length > n0, 'new outposts land during the game');
  const M = G.players.find(P => P.minor && P.alive), A = majors(G)[0];
  A.met.push(M.id); M.inf[A.id] = 100; A.gold = 2000;
  check(HX.minorAlly(G, M.id) === A.id && HX.absorbStatus(G, A.id, M.id).ok, 'an ally with high influence can absorb an outpost');
  const city = G.cities.find(c => c.owner === M.id);
  check(HX.absorbOutpost(G, A.id, M.id) && city.owner === A.id && !M.alive, 'absorbing transfers the colony');
  check(round(G), 'outposts survive save and load');
}

// ---- victory projects and Dominion ----
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', seed: 'vic', rivals: 2 });
  const [A, B2, C2] = majors(G);
  for (const P of [A, B2, C2]) HX.foundCity(G, G.units.find(u => u.owner === P.id && u.type === 'settler'));
  const ca = G.cities.find(c => c.owner === A.id);
  A.techs.push('rootsong_theory'); A.techs.push('xenobiology', 'gene_weaving', 'neural_symbiosis');
  check(!HX.canBuildItem(G, ca, { k: 'b', key: 'heartbloom' }).ok, 'the Heartbloom needs Communion 8');
  HX.gainAff(G, A.id, 'communion', 400);
  check(HX.canBuildItem(G, ca, { k: 'b', key: 'heartbloom' }).ok, 'Communion 8 and Rootsong Theory open the Heartbloom');
  ca.build = { k: 'b', key: 'heartbloom' }; ca.prod = 99999; ev('completeBuild')(G, ca);
  check(HX.projectBuilt(G, A.id, 'heartbloom'), 'the Heartbloom is grown');
  const need = HX.clockNeed(G, HX.PROJECTS[0]);
  for (let k = 0; k < need - 1; k++) { ev('victoryRound')(G); G.turn++; }
  check(!G.over && A.clock.rootsong === need - 1, 'the Rootsong clock runs');
  ev('victoryRound')(G);
  check(G.over && G.over.type === 'rootsong' && G.over.winner === A.id, 'holding the Heartbloom wins a Rootsong victory');
  const G2 = HX.makeGame({ size: 'small', script: 'pangaea', seed: 'dom', rivals: 2 });
  const ps = majors(G2); for (const P of ps) HX.foundCity(G2, G2.units.find(u => u.owner === P.id && u.type === 'settler'));
  const caps = G2.cities.filter(c => c.owner !== ps[0].id && ps.some(P => P.id === c.owner));
  for (const cp of caps) { cp.owner = ps[0].id; for (const t of cp.tiles) G2.map.owner[t] = ps[0].id; }
  check(HX.victoryProgress(G2, ps[0].id).domination.built && /conquest points/.test(HX.victoryProgress(G2, ps[0].id).domination.text), 'two first colonies give enough conquest points (2 rivals need 4)');
  for (let k = 0; k < 60 && !G2.over; k++) { ev('victoryRound')(G2); G2.turn++; }
  check(G2.over && G2.over.type === 'domination', 'holding enough rival first colonies wins Dominion');
}

// ---- standing orders for many units, and waking up when something hostile comes near ----
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', seed: 'orders', rivals: 1 });
  const [A, Bp] = majors(G), needs = ev('needsOrders'), spawn = ev('spawnUnit'), free = (t, r) => G._grid.within(t, r).find(x => ev('passableTerrain')(G, x) && !G._mil.has(x) && !G._civ.has(x) && !G._cityAt.has(x));
  for (const P of [A, Bp]) HX.foundCity(G, G.units.find(u => u.owner === P.id && u.type === 'settler'));
  A.human = true; const home = G.cities.find(c => c.owner === A.id);
  for (const u of G.units.filter(x => x.owner === A.id)) ev('removeUnit')(G, u);
  for (const u of G.units.filter(x => G.players[x.owner].barbarian)) ev('removeUnit')(G, u);
  const men = [1, 2, 3].map(() => spawn(G, 'militia', A.id, free(home.tile, 4))), rig = spawn(G, 'builder', A.id, free(home.tile, 4)), scout = spawn(G, 'scout', A.id, free(home.tile, 4));
  let gr = HX.orderGroups(G, A.id);
  check(gr.soldiers.length === 3 && gr.others.length === 2 && gr.resting.length === 0, 'the orders menu counts soldiers apart from Riggers and Explorers');
  HX.bulkOrder(G, A.id, 'fortify', false);
  check(men.every(u => u.order && u.order.t === 'fortify') && !rig.order && !scout.order, 'Fortify all leaves civilians and Explorers alone');
  HX.bulkOrder(G, A.id, 'sleep', true);
  check(rig.order && rig.order.t === 'sleep' && scout.order && scout.order.t === 'sleep' && men.every(u => u.order.t === 'fortify'), 'with civilians included they sleep, and resting units keep the order they have');
  check(HX.orderGroups(G, A.id).resting.length === 5 && !men.some(u => needs(G, u)), 'resting units no longer ask for orders');
  ev('watchRound')(G, A.id); check(![...men, rig, scout].some(u => u.order.alarm), 'nothing near, nobody wakes');
  const B = ev('barbPid')(G), beast = spawn(G, 'skitter', B, free(rig.tile, 2));
  ev('computeVisibility')(G, A.id); A.rage = 90; ev('watchRound')(G, A.id);
  check(rig.order.alarm && needs(G, rig), 'a sleeping Rigger wakes when a hostile creature comes near');
  check(round(G) && HX.deserializeGame(HX.serializeGame(G)).units.find(u => u.id === rig.id).order.alarm, 'a raised alarm survives save and load');
  HX.setOrder(G, rig, 'hold'); ev('watchRound')(G, A.id);
  check(!rig.order.alarm && !needs(G, rig), 'told to keep resting, it is not woken again by the same creature');
  rig.hp = 60; ev('watchRound')(G, A.id); check(rig.order.alarm, 'being hurt wakes it again');
  HX.bulkOrder(G, A.id, 'wake', true); gr = HX.orderGroups(G, A.id);
  check(gr.resting.length === 0 && gr.soldiers.length === 3 && gr.others.length === 2, 'Wake all brings everyone back');
  HX.bulkOrder(G, A.id, 'skip', false);
  check(men.every(u => !needs(G, u)) && needs(G, rig), 'Skip all passes over the soldiers for this turn only');
  const old = G.units.find(u => u.id === men[0].id); old.order = { t: 'fortify' }; ev('removeUnit')(G, beast); spawn(G, 'skitter', B, free(old.tile, 1));
  ev('computeVisibility')(G, A.id); ev('watchRound')(G, A.id); check(old.order.t === 'fortify', 'an order from an older save is still read');
}

// ---- dealings that must add up ----
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', seed: 'deals', rivals: 2 });
  const [A, Bp, C] = majors(G);
  for (const P of [A, Bp, C]) HX.foundCity(G, G.units.find(u => u.owner === P.id && u.type === 'settler'));
  for (const P of [A, Bp, C]) for (const Q of [A, Bp, C]) if (P !== Q && !P.met.includes(Q.id)) P.met.push(Q.id);
  A.lastGold = 5; A.gold = 100; Bp.gold = 500; Bp.lastGold = 9;
  const pay = { by: A.id, kind: 'gpt', amount: 4 };
  check(HX.itemStatus(G, A.id, Bp.id, pay).ok, 'an income of 5 can promise 4 a turn');
  HX.executeDeal(G, A.id, Bp.id, [pay]);
  check(!HX.itemStatus(G, A.id, Bp.id, pay).ok && !HX.itemStatus(G, A.id, C.id, pay).ok, 'the same income cannot be promised twice');
  check(HX.itemStatus(G, A.id, C.id, { by: A.id, kind: 'gpt', amount: 1 }).ok, 'what is left of it still can');
  // an offer made in peace cannot be accepted once the two are at war
  const stale = { id: G.nextId++, kind: 'deal', from: C.id, to: A.id, items: [{ by: C.id, kind: 'gpt', amount: 1 }], turn: G.turn }; C.lastGold = 20; G.offers.push(stale);
  HX.declareWar(G, A.id, C.id); const kept = G.offers.includes(stale); if (!kept) G.offers.push(stale); HX.answerOffer(G, stale.id, true);
  check(!kept && !G.deals.some(d => HX.atWar(G, d.from, d.to)), 'war takes old proposals off the table, and no deal starts between enemies');
  ev('makePeace')(G, A.id, C.id); G.offers = [];
  // offers and satellites of a faction that is gone
  G.offers.push({ id: G.nextId++, kind: 'deal', from: C.id, to: A.id, items: [{ by: C.id, kind: 'gold', amount: 50 }], turn: G.turn }, { id: G.nextId++, kind: 'joinwar', from: Bp.id, to: A.id, target: C.id, turn: G.turn });
  G.sats.push({ id: G.nextId++, type: 'sat_survey', owner: C.id, tile: G.cities.find(c => c.owner === C.id).tile, until: G.turn + 20 });
  HX.declareWar(G, Bp.id, C.id); Bp.human = C.human = true; const n0 = G.log.length, cc = G.cities.find(c => c.owner === C.id);
  G.cities.find(c => c.owner === A.id).auto = true;
  ev('captureCity')(G, cc, Bp.id);
  check(!C.alive && !G.offers.some(o => o.from === C.id || o.target === C.id) && !G.sats.some(s => s.owner === C.id), 'offers and satellites of a destroyed faction go with it');
  check(G.log.slice(n0).some(l => l.pid === C.id && /has fallen to/.test(l.msg)), 'the owner is told when a colony falls to an assault');
  // winning back the first colony
  const own = G.cities.find(c => c.owner === Bp.id && c.origCap === Bp.id);
  HX.declareWar(G, A.id, Bp.id); ev('captureCity')(G, own, A.id);
  check(cc.capital && G.cities.filter(c => c.owner === Bp.id && c.capital).length === 1, 'another colony becomes the capital when the first one is lost');
  ev('captureCity')(G, own, Bp.id);
  const caps = G.cities.filter(c => c.owner === Bp.id && c.capital), pal = G.cities.filter(c => c.owner === Bp.id && c.buildings.includes('palace'));
  check(caps.length === 1 && caps[0] === own && pal.length === 1, `a faction that wins back its first colony has one capital, not ${caps.length}`);
}

// ---- building queues, purchases, research, events, vaults ----
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', seed: 'queue', rivals: 1 });
  const [A] = majors(G); HX.foundCity(G, G.units.find(u => u.owner === A.id && u.type === 'settler'));
  const c = G.cities.find(x => x.owner === A.id), b = k => ({ k: 'b', key: k });
  const D = BUILDINGS.find(B => B.req && !B.wonder && !B.project && !B.aff && !B.coastal && !BUILDINGS.find(x => x.key === B.req).req), R = BUILDINGS.find(x => x.key === D.req);
  for (const k of [D.tech, R.tech]) if (k && !A.techs.includes(k)) A.techs.push(k);
  A.techs.push(...TECHS.filter(t => t.s <= 2 && !A.techs.includes(t.key)).map(t => t.key));
  const other = BUILDINGS.find(B => !B.req && !B.wonder && !B.project && !B.aff && !B.coastal && !B.hidden && B.key !== R.key && !c.buildings.includes(B.key) && HX.canBuildItem(G, c, b(B.key)).ok);
  c.build = null; c.queue = []; c.buildings = c.buildings.filter(k => k !== R.key && k !== D.key);
  HX.setBuild(G, c, b(other.key)); HX.setBuild(G, c, b(R.key), true); HX.setBuild(G, c, b(D.key));
  check(c.build.key !== D.key, `${D.name} does not start while ${R.name} is only planned`);
  c.queue = [b(R.key), b(D.key)]; HX.removeQueued(G, c, 0);
  check(!c.queue.some(q => q.key === D.key), `taking ${R.name} off the list takes ${D.name} off too`);
  c.build = b(R.key); c.queue = [b(D.key), b(other.key)];
  if (HX.cancelBuild) HX.cancelBuild(G, c); else c.build = c.queue.shift();
  check(c.build && c.build.key === other.key && !c.queue.length, 'stopping a building moves on to the next one that can be built');
  c.queue = [0, 1, 2, 3, 4, 5].map(() => ({ k: 'u', key: 'militia' }));
  check(HX.setBuild(G, c, { k: 'u', key: 'scout' }, true) === false && c.queue.length === 6, 'a full queue says no instead of dropping the item');
  // buying with nowhere to put the unit
  c.queue = []; c.build = { k: 'u', key: 'militia' }; A.gold = 5000; c.boughtTurn = -1;
  for (const t of G._grid.within(c.tile, 1)) if (!G._mil.has(t) && ev('passableTerrain')(G, t)) ev('spawnUnit')(G, 'militia', A.id, t);
  const g0 = A.gold, bought = HX.buyItem(G, c); check(bought || A.gold === g0, 'no credits are taken for a unit that has no room to appear');
  // a stolen technology must not reset the research under way
  const av = HX.availableTechs(A); HX.setResearch(G, A.id, av[0]); ev('learnTech')(G, A.id, av[1]);
  check(A.research === av[0], 'learning another technology leaves the current research alone');
  // options that cost credits need the credits
  const EVS = HX.EVENTS; let free = 0, broke = 0;
  for (const E of EVS) {
    A.gold = 1e6; A.evChain = null; G.turn = 60; const ctx = E.setup(G, A.id, { city: c.id, name: c.name }); if (!ctx) continue;
    for (let i = 0; i < E.options.length; i++) { const P = A; P.gold = 0; P.evChain = null; G.pendingEvents = { [A.id]: { key: E.key, ctx, turn: G.turn } }; HX.resolveEvent(G, A.id, i); if (P.gold < 0) { broke++; console.log('  below zero:', E.key, i, P.gold); } }
    A.gold = 0; if (!E.options.some(o => !o.can || o.can(G, A.id, ctx))) { free++; console.log('  no way out:', E.key); }
  }
  check(broke === 0 && free === 0, 'no event choice takes credits the player does not have, and each event has a free way out');
  // an event about a colony that was lost in the meantime
  const Q = G.players.find(P => P.id !== A.id && !P.barbarian), food0 = c.food; c.owner = Q.id;
  const H = EVS.find(E => E.key === 'harvest'); G.pendingEvents = { [A.id]: { key: 'harvest', ctx: { city: c.id, name: c.name, food: 25, gold: 45 }, turn: G.turn } };
  HX.resolveEvent(G, A.id, 0); check(H && c.food === food0, 'an event about a lost colony does not feed its new owner'); c.owner = A.id;
  // decoding a vault without kits
  A.techs.push('deep_resonance'); const s = { id: 9901, kind: 'vault', tile: c.tile }; G.sites.push(s);
  const u = ev('spawnUnit')(G, 'scout', A.id, G._grid.within(c.tile, 3).find(t => ev('passableTerrain')(G, t) && !G._mil.has(t)) ?? c.tile); u.charges = 0;
  ev('finishDig')(G, u, s); check(u.charges === 0 && A.vaults.includes(9901), 'decoding a vault neither uses nor hands out an expedition kit');
}

// ---- a faction without a colony that loses its last Colony Pod is out; names stay unknown until you meet ----
{
  const G = HX.makeGame({ size: 'small', script: 'pangaea', seed: 'pod', rivals: 2 });
  const [A, Bp, C] = majors(G); A.human = true; A.met = [Bp.id]; Bp.met.push(A.id, C.id); C.met.push(Bp.id);
  let n0 = G.log.length; HX.declareWar(G, Bp.id, C.id);
  const names = l => l.msg.includes(CIVS[C.civ].name);
  check(G.log.slice(n0).some(l => l.pid === A.id) && !G.log.slice(n0).some(l => l.pid === A.id && names(l)), 'news of a war does not name a faction you have not met');
  const pod = G.units.find(u => u.owner === C.id && u.type === 'settler'); ev('killUnit')(G, pod, Bp.id);
  check(!C.alive && !G.units.some(u => u.owner === C.id), 'losing the last Colony Pod before founding a colony ends that faction');
  check(!G.log.some(l => l.pid === A.id && names(l)), 'nor does news of its end');
  HX.foundCity(G, G.units.find(u => u.owner === Bp.id && u.type === 'settler')); const p2 = ev('spawnUnit')(G, 'settler', Bp.id, G._grid.within(G.cities[0].tile, 3).find(t => ev('passableTerrain')(G, t) && !G._civ.has(t)));
  HX.disbandUnit(G, p2); check(Bp.alive, 'a faction with a colony can lose a Colony Pod and carry on');
}

// ---- wording: "an Ironveil convoy", "an Awakening victory" ----
{
  const an = ev('an'), names = [...CIVS.filter(c => c.adj).map(c => c.adj), ...Object.values(UNITS).map(U => U.name), ...BUILDINGS.map(B => B.name), ...ev('VICTORIES').map(v => v.name)];
  check(names.every(n => /^an [AEIOU]|^a [^AEIOU]/.test(an(n))), 'names get the right article');
  const G = HX.makeGame({ size: 'small', script: 'pangaea', seed: 'words', rivals: 1 }), P = majors(G)[0]; P.human = true;
  HX.foundCity(G, G.units.find(u => u.owner === P.id && u.type === 'settler')); const c = G.cities.find(x => x.owner === P.id), D = BUILDINGS.find(B => B.req && /^[AEIOU]/.test(BUILDINGS.find(x => x.key === B.req).name));
  if (D) { for (const t of TECHS) if (!P.techs.includes(t.key)) P.techs.push(t.key); const st = HX.canBuildItem(G, c, { k: 'b', key: D.key }); check(st.ok || !/ a [AEIOU]/.test(st.why), 'a missing building is named properly: ' + st.why); }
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
console.log(`${passes} checks passed, ${fails} failed (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
if (fails) process.exit(1);
