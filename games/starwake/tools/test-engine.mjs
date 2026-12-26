// Headless engine checks. Run: node games/starwake/tools/test-engine.mjs
import { loadEngine } from './load-engine.mjs';
const { SW, ev } = loadEngine();
let fails = 0;
const check = (c, m) => { if (!c) { fails++; console.log('FAIL:', m); } else console.log('ok:', m); };
const t0 = Date.now();

// 1. galaxy generation across sizes and shapes
for (const size of ['small', 'medium', 'large']) for (const shape of ['spiral2', 'spiral4', 'elliptical', 'ring']) {
  const G = SW.newGame({ seed: 'gen-' + size + shape, size, shape, allAI: true });
  const n = G.systems.length, want = ev('GALAXY_SIZES')[size].n;
  const d = SW.jumpDist(G, [0]);
  const connected = Array.from(d).every(x => x >= 0);
  const lanes = G.systems.reduce((a, s) => a + s.lanes.length, 0) / 2;
  const caps = SW.majors(G).map(e => G.planets[e.capital]);
  check(n >= want * 0.95 && n <= want && connected && lanes >= n - 1 && caps.every(p => p && p.col && p.col.pops === 20) && G.beacons.length >= 4,
    `${size}/${shape}: ${n} stars, ${lanes} lanes, connected, ${caps.length} capitals, ${G.beacons.length} beacons, ${G.planets.length} bodies`);
}
// 2. a player game: commands work
{
  const G = SW.newGame({ seed: 'cmd', size: 'small', player: ev('SPECIES_PRESETS')[1] });
  const e = G.empires[0], cap = G.planets[e.capital];
  check(!e.ai && G.species[e.species].name === 'Ollvae', 'player empire uses the chosen species');
  check(SW.queueBuild(G, e, cap, 'd', 'habitat') === null, 'queue a district');
  e.res.minerals += 400; check(SW.queueBuild(G, e, cap, 'b', 'foundry') === null, 'queue a building');
  const surv = G.fleets.find(f => f.owner === 0 && f.kind === 'survey');
  const tgt = G.systems[cap.sys].lanes[0];
  check(SW.orderFleet(G, surv, { t: 'survey', sys: tgt }) === null, 'order a survey');
  SW.chooseTech(G, e, 'lumen', e.research.lumen.opts[0]); SW.chooseTech(G, e, 'vita', e.research.vita.opts[0]); SW.chooseTech(G, e, 'forge', e.research.forge.opts[0]);
  for (let i = 0; i < 600; i++) { SW.advanceDay(G); for (const p of SW.playerEvents(G, 0)) SW.resolveEvent(G, p.id, 0); }
  check(e.surv[tgt] === 1, 'survey completes');
  check(cap.col.dist.habitat === 2 && cap.col.bld.includes('foundry'), 'district and building complete');
  check(e.stats.techs >= 1, 'research completes (' + e.stats.techs + ')');
  const yard = G.planets[e.capital].sys;
  check(SW.sbQueue(G, e, yard, 'ship', SW.bestDesign(G, e, 'picket')) === null, 'queue a warship');
  const before = G.fleets.filter(f => f.owner === 0 && f.kind === 'war').reduce((a, f) => a + f.ships.length, 0);
  for (let i = 0; i < 80; i++) SW.advanceDay(G);
  check(G.fleets.filter(f => f.owner === 0 && f.kind === 'war').reduce((a, f) => a + f.ships.length, 0) === before + 1, 'warship launched');
  check(SW.marketTrade(G, e, 'minerals', 10, true) === null, 'market trade');
  e.res.unity = 1000; check(SW.takeTradition(G, e, 'expanse') === null && e.trads.expanse === 1, 'adopt a tradition');
  e.res.influence = 500; check(SW.enactEdict(G, e, 'mining_drive') === null, 'enact an edict');
  const d = SW.saveDesign(G, e, 'picket', ['slug', 'slug', 'ceramite', 'booster'], 'Test');
  check(d && d.id, 'save a custom ship design');
}
// 2a. closed borders, ascension perks, one-tap civilian orders
{
  const G = SW.newGame({ seed: 'borders', size: 'small', player: ev('SPECIES_PRESETS')[2] });
  const A = G.empires[0], B = G.empires[1];
  SW.meet(G, 0, 1); G.pending = [];
  const bsys = G.planets[B.capital].sys;
  const fl = G.fleets.find(f => f.owner === 0 && f.kind === 'war');
  check(typeof SW.moveTo(G, fl, bsys) === 'string', 'warships cannot enter closed borders');
  SW.signTreaty(G, 0, 1, 'access');
  check(SW.moveTo(G, fl, bsys) === null || SW.moveTo(G, fl, bsys) === 'No route', 'Open Lanes lets warships through');
  fl.path = [];
  const sv = G.fleets.find(f => f.owner === 0 && f.kind === 'survey');
  check(SW.moveTo(G, sv, bsys) === null, 'civilian ships may still cross borders');
  sv.path = [];
  A.trads = { expanse: 6, bastion: 2 };
  check(SW.perkSlots(A) === 1 && SW.takePerk(G, A, 'mind_lattice') === null && SW.empMods(G, A)['research%'] >= 15, 'ascension perk taken and applied');
  check(SW.takePerk(G, A, 'world_forges') !== null, 'perk slots are limited');
  for (const sy of G.systems) A.surv[sy.id] = 1;
  A.res.minerals = 1000; A.res.food = 500;
  const target = G.planets.find(p => !SW.canColonize(G, A, p.id));
  if (target) { const r = SW.quickCivilian(G, A, 'colony', { t: 'colonize', planet: target.id }, target.sys); check(r.queued != null, 'one-tap colonize queues a Colony Ark with its order');
    let n = 0; while (!G.fleets.some(f => f.owner === 0 && f.kind === 'colony') && n++ < 400) SW.advanceDay(G);
    const ark = G.fleets.find(f => f.owner === 0 && f.kind === 'colony'); check(ark && ark.order && ark.order.planet === target.id, 'the launched ark sets out for its planet'); }
}
// 2d. the Concord of Stars: it convenes, the player chairs, proposes, votes, rallies, and the resolution applies
{
  const G = SW.newGame({ seed: 'concord', size: 'small', player: ev('SPECIES_PRESETS')[1] });
  const A = G.empires[0];
  while (!G.council && G.day < 360 * 26) SW.advanceDay(G);
  check(!!G.council && G.day <= 360 * 26, 'the Concord of Stars convenes in year 25');
  for (const p of SW.playerEvents(G, 0)) SW.resolveEvent(G, p.id, 0);
  G.council.cur = null; G.council.chair = 0; A.res.influence = 500;
  check(SW.proposeResolution(G, A, 'open_archives') === null && G.council.cur && G.council.cur.votes[0] === 1, 'the chair proposes a resolution and votes for it');
  check(SW.councilRally(G, A) === null && SW.councilRally(G, A) !== null && A.res.influence === 500 - SW.RALLY_COST, 'rallying support costs influence once per vote');
  for (const x of SW.alive(G)) G.council.cur.votes[x.id] = 1;
  G.council.next = G.day + 360 * 5; const r0 = SW.empMods(G, A)['research%'] || 0;
  for (let i = 0; i < 370 && G.council.cur; i++) SW.advanceDay(G);
  check(!G.council.cur && SW.resolutionActive(G, 'open_archives') && (SW.empMods(G, A)['research%'] || 0) >= r0 + 10, 'a passed resolution applies to every member');
  check(SW.councilVote(G, A, 1) !== null, 'no vote without a resolution before the council');
}
// 2c. great projects, the Convergence, first goals, expulsion when access ends
{
  const G = SW.newGame({ seed: 'proj', size: 'small', player: ev('SPECIES_PRESETS')[3] });
  const A = G.empires[0], B = G.empires[1];
  A.techs.zero_point = 1; A.res.alloys = 5000; A.res.minerals = 5000; SW.dirty(A);
  for (const k of ['lumen', 'vita', 'forge']) SW.chooseTech(G, A, k, A.research[k].opts[0]);
  check(SW.startProject(G, A, 'sun_lattice') === null && SW.canProject(G, A, 'sun_lattice') !== null, 'begin a Great Project, one stage at a time');
  let n = 0; while (!A.projects.sun_lattice.done && n++ < 2000) { SW.advanceDay(G); for (const p of SW.playerEvents(G, 0)) SW.resolveEvent(G, p.id, 0); if (!A.projects.sun_lattice.active && !A.projects.sun_lattice.done) SW.startProject(G, A, 'sun_lattice'); }
  check(A.projects.sun_lattice.done && SW.empMods(G, A)['energy%'] >= 20, 'Great Project completes in stages and applies its bonus (' + n + ' days)');
  B.techs.bastion_starbase = 1; A.techs.bastion_starbase = 1; B.res.alloys = 5000; B.res.minerals = 5000;
  check(SW.startProject(G, B, 'skyward_bastion') === null && SW.canProject(G, A, 'skyward_bastion') !== null, 'a unique project can only be claimed by one empire');
  const gs = Object.keys(A.goals || {}).length; check(gs >= 1, `first goals are rewarded (${gs} reached)`);
  G.endDay = G.day + 400; for (let i = 0; i < 120; i++) SW.advanceDay(G);
  check(G.convergence > 0 && SW.dominionDays(G) === 1080, 'the Convergence begins in the last quarter and shortens dominion');
  check(SW.beaconNeed(G) === 2 && SW.beaconDaysFor(A, G, 3) < SW.beaconDaysFor(A, G, 2), 'during the Convergence two Beacons start a vigil and three shorten it');
  SW.meet(G, 0, 1); G.pending = []; SW.signTreaty(G, 0, 1, 'access');
  const bs = SW.ownedSystems(G, B).find(sid => sid !== G.planets[B.capital].sys) ?? G.planets[B.capital].sys;
  const fl = SW.makeFleet(G, 0, bs, [SW.bestDesign(G, A, 'picket')], 'war');
  SW.cancelTreaty(G, 0, 1, 'access');
  check(fl.path.length > 0 && fl.expel === 1, 'warships are escorted out when access ends');
  for (let i = 0; i < 200 && fl.path.length; i++) SW.advanceDay(G);
  check(!SW.militaryBlocked(G, { kind: 'war', owner: 0 }, fl.sys), 'the fleet ends up outside their borders');
}
// 2b. war: declare, win the orbit, invade, take the planet, make peace
{
  const G = SW.newGame({ seed: 'war', size: 'small', player: ev('SPECIES_PRESETS')[0] });
  const A = G.empires[0], B = G.empires[1];
  SW.meet(G, 0, 1); G.pending = [];
  A.res.influence = 200;
  check(SW.declareWar(G, 0, 1, 'conquest') === null && SW.atWar(G, 0, 1), 'declare war with a war goal');
  const target = G.planets[B.capital], tsys = target.sys;
  for (const f of G.fleets.filter(f => f.owner === 1 && f.kind === 'war')) SW.disbandFleet(G, f);
  const big = SW.bestDesign(G, A, 'picket'); const fl = SW.makeFleet(G, 0, tsys, Array(30).fill(big), 'war');
  let n = 0; while (G.systems[tsys].sb && !G.systems[tsys].sb.dis && n++ < 400) SW.advanceDay(G);
  check(G.systems[tsys].sb.dis === 1, 'fleet disables the enemy starbase (' + n + ' days)');
  check(SW.orderFleet(G, fl, { t: 'bombard', planet: target.id }) === null, 'order bombardment');
  for (let i = 0; i < 60; i++) SW.advanceDay(G);
  check(target.col.fort < 100, 'bombardment lowers fortification (' + Math.round(target.col.fort) + '%)');
  const army = SW.makeFleet(G, 0, tsys, Array(30).fill(0).map(() => ({ d: 'legion', hp: 180 })), 'army');
  check(SW.orderFleet(G, army, { t: 'invade', planet: target.id }) === null, 'order invasion');
  n = 0; while (target.col.owner === 1 && n++ < 300) SW.advanceDay(G);
  check(target.col.owner === 0, 'a 30-legion invasion captures the fortified enemy homeworld (' + n + ' days)');
  check(G.systems[tsys].owner === 0 || G.systems[tsys].planets.some(id => G.planets[id].col && G.planets[id].col.owner === 1), 'system changes hands once its colonies fall');
  const w = SW.warBetween(G, 0, 1);
  if (w) { w.exh.def = 95; const r = SW.proposePeace(G, 0, w, 'surrender'); check(r.ok && !SW.atWar(G, 0, 1), 'beaten enemy accepts surrender'); }
  else check(!B.alive, 'war ended with the enemy destroyed');
}
// 2e. rules that once went wrong (each of these failed in version 1.0)
{
  const P = ev('SPECIES_PRESETS'), game = (seed, o = {}) => { const G = SW.newGame({ seed, size: 'small', player: P[0], ...o }); for (const e of G.empires) { e.res.influence = 900; e.res.alloys = 9000; e.res.minerals = 9000; } return G; };
  const meetAll = (G, ...ids) => { for (const a of ids) for (const b of ids) if (a < b) SW.meet(G, a, b); G.pending = []; };
  const days = (G, n) => { for (let i = 0; i < n; i++) SW.advanceDay(G); };
  const noFleets = (G, id, kind) => { for (const f of G.fleets.filter(f => f.owner === id && (!kind || f.kind === kind))) SW.disbandFleet(G, f); };
  const legions = (n, hp = 180) => Array(n).fill(0).map(() => ({ d: 'legion', hp }));
  const capOf = (G, id) => G.planets[G.empires[id].capital];
  { const G = game('r10'); meetAll(G, 0, 1); SW.declareWar(G, 0, 1, 'conquest'); const p = capOf(G, 1); noFleets(G, 1);
    p.siege = { att: 0, armies: legions(6) }; SW.endWar(G, G.wars[0], 'status', null); p.col.def = 100; days(G, 40);
    check(p.col.owner === 1 && !p.siege, 'a siege is lifted when the war ends'); check(G.fleets.some(f => f.owner === 0 && f.kind === 'army' && f.ships.length === 6), 'the besieging armies return to orbit'); }
  { const G = game('r11'); const p = capOf(G, 1); G.wars.push({ id: 99, att: [0, 2], def: [1], goal: 'conquest', lead: [0, 1], start: 0, exh: { att: 0, def: 0 }, name: 'x' }); G._wp = null;
    noFleets(G, 1); G.systems[p.sys].sb.dis = 1; p.col.def = 1e6; const a = SW.makeFleet(G, 0, p.sys, legions(20, 5e7), 'army'), b = SW.makeFleet(G, 2, p.sys, legions(1, 5e7), 'army');
    a.order = { t: 'invade', planet: p.id }; days(G, 1); b.order = { t: 'invade', planet: p.id }; days(G, 1);
    check(p.siege.att === 0 && p.siege.armies.length > 10, 'an ally landing later does not replace our landed armies'); }
  { const G = game('r12'), A = G.empires[0], sid = capOf(G, 0).sys, sb = G.systems[sid].sb; sb.hp = 100; for (let i = 0; i < 8; i++) SW.sbQueue(G, A, sid, 'ship', SW.bestDesign(G, A, 'picket')); days(G, 60);
    check(sb.queue.length > 0 && sb.hp > 100, 'a starbase repairs while its shipyard is busy'); }
  { // every time a starbase falls in the same war it takes longer to come back
    const back = ko => { const G = game('ko'), s = G.systems[capOf(G, 0).sys], sb = s.sb; noFleets(G, 0); sb.dis = 1; sb.hp = 0; sb.ko = ko; sb.koT = G.day; let n = 0; while (sb.dis && n++ < 4000) SW.advanceDay(G); return n; }, one = back(1), three = back(3);
    check(three > one * 2, `a starbase disabled a third time stays down longer (${one} and ${three} days)`); }
  { const G = game('r14'), A = G.empires[0]; for (const s of G.systems) A.surv[s.id] = 1; const f = G.fleets.find(x => x.owner === 0 && x.kind === 'builder'), t = G.systems.find(s => !SW.canOutpost(G, A, s.id));
    SW.orderFleet(G, f, { t: 'outpost', sys: t.id }); Object.assign(f, { sys: t.id, path: [], prog: 0, work: 80 }); t.owner = 0; t.sb = { owner: 0, lvl: 1, mods: ['shipyard'], hp: 500, sh: 0, queue: [], dis: 0 }; SW.updateOwnership(G); days(G, 30);
    check(t.sb.lvl === 1 && t.sb.mods.length === 1 && !f.order, 'a late constructor does not replace a starbase we already own'); }
  { const G = game('r15'); meetAll(G, 0, 1); const A = G.empires[0], a = A.res.influence; let n = 0; for (let i = 0; i < 20; i++) if (!SW.insult(G, 0, 1)) n++; check(n === 1 && A.res.influence - a <= 10, 'one insult per empire and year'); days(G, 361); check(!SW.insult(G, 0, 1), 'another insult is possible a year later'); }
  { const G = game('r16'); meetAll(G, 0, 1, 2); SW.signTreaty(G, 0, 1, 'alliance'); SW.signTreaty(G, 0, 2, 'trade'); SW.signTreaty(G, 0, 2, 'access'); G.pending = []; SW.declareWar(G, 2, 1, 'conquest'); const tr = SW.rel(G, 0, 2).treaties;
    check(SW.atWar(G, 0, 2) && !tr.trade && !tr.access, 'joining an ally\'s war ends treaties with the attacker'); check(G.pending.some(p => p.e === 0 && p.key === 'war_declared'), 'the player is told when an ally\'s war becomes theirs'); }
  { const G = game('r17', { empires: 4 }); meetAll(G, 0, 1, 2); SW.signTreaty(G, 1, 2, 'alliance'); SW.declareWar(G, 0, 1, 'conquest'); const w = G.wars[0]; SW.transferPlanet(G, capOf(G, 1), 0, true);
    check(!G.empires[1].alive && G.wars.includes(w) && w.lead[1] === 2, 'when a war leader is destroyed, an ally leads the war on');
    const H = game('r17b', { empires: 4 }); meetAll(H, 0, 1); SW.declareWar(H, 0, 1, 'conquest'); SW.transferPlanet(H, capOf(H, 1), 0, true); check(!H.wars.length && !H.log.some(l => /white peace/.test(l.m)), 'destroying the enemy is not reported as a white peace'); }
  { const G = game('r18'), s = G.systems[capOf(G, 0).sys]; noFleets(G, 0); s.sb.hp = 1; SW.spawnMonster(G, 'crystal', s.id, 40, true); days(G, 12); check(s.sb.dis === 1 && G.log.some(l => /disabled/.test(l.m)), 'the log says when creatures disable a starbase'); }
  { const G = game('r19'); meetAll(G, 0, 1); const b = capOf(G, 1).sys, f = G.fleets.find(x => x.owner === 0 && x.kind === 'war'); SW.signTreaty(G, 0, 1, 'access'); SW.moveTo(G, f, b); SW.cancelTreaty(G, 0, 1, 'access'); let inside = 0; for (let i = 0; i < 500; i++) { SW.advanceDay(G); if (SW.militaryBlocked(G, f, f.sys)) inside++; }
    check(G.fleets.includes(f) && inside < 60 && !SW.militaryBlocked(G, f, f.sys), `a fleet under way does not press on through closed borders (${inside} days inside)`); check(typeof SW.routeError(G, f, b) === 'string', 'the order menu can tell why a route is closed'); }
  { const G = game('r20'), e = G.empires[0], TT = ev('TECHS'); e.autoDesign = false; SW.saveDesign(G, e, 'picket', ['slug', 'slug', 'ceramite', 'booster'], 'Mine'); const n = e.designs.length; for (const k of Object.keys(TT).filter(k => TT[k].un.comp && !e.techs[k]).slice(0, 3)) SW.completeTech(G, e, k); check(e.designs.length === n, 'no designs are added while auto-design is off'); }
  { const G = game('r23'), A = G.empires[0], cap = capOf(G, 0), other = G.planets.find(p => ev('PLANET_TYPES')[p.type].hab && !p.col && !p.prim); other.col = JSON.parse(JSON.stringify(cap.col)); other.col.bld = ['hub']; SW.updateOwnership(G); cap.col.pops = 1; G.crisis.stage = 2; G.empires[G.crisisId].alive = true; noFleets(G, 0, 'war');
    Object.assign(G.systems[cap.sys].sb, { dis: 1, hp: 0 }); SW.spawnMonster(G, 'hollow_drone', cap.sys, 20, false); SW.spawnMonster(G, 'hollow_spire', G.systems.length - 1, 1, true); for (let i = 0; i < 100 && cap.col; i++) SW.advanceDay(G);
    check(!cap.col && A.alive && capOf(G, 0).col && capOf(G, 0).col.owner === 0, 'losing the capital to the Choir moves it to another colony'); let err = null; SW.startEvent(G, A, 'nomad_fleet', { sys: 0, planet: -1 }); try { SW.resolveEvent(G, G.pending.find(p => p.key === 'nomad_fleet').id, 0); } catch (x) { err = x.message; } check(!err, 'events still work afterwards'); 
    A.capital = cap.id; const L = SW.deserializeGame(SW.serializeGame(G)); check(capOf(L, 0).col && capOf(L, 0).col.owner === 0, 'an older save with a lost capital is repaired on loading'); }
  { const G = game('r24'), s = G.systems.find(x => x.owner < 0 && !x.special); G.crisis.stage = 2; G.empires[G.crisisId].alive = true; s.owner = G.crisisId; s.sb = null; SW.updateOwnership(G); days(G, 400); check(G.crisis.stage === 3 && s.owner < 0, 'systems the Choir held are free again after its defeat'); }
  { const G = game('r25'), e = G.empires[0]; let forced = 0; for (const st of ['lumen', 'vita', 'forge']) for (let i = 0; i < 60; i++) { const r = e.research[st], av = SW.availableTechs(G, e, st).length, real = r.opts.filter(x => !x.startsWith('rep_')); if (!real.length && !av) break; if (!real.length) forced++; SW.completeTech(G, e, real[0] || r.opts[0]); SW.drawOptions(G, e, st); } check(!forced, 'repeatable research is offered only when nothing else is left'); }
  { const run = on => { const G = game('trade'), e = G.empires[0]; Object.assign(e.res, { energy: 6000, alloys: 100 }); e.autoTrade = on; days(G, 95); return [G, e]; }, [G1, a] = run(true), [, b] = run(false);
    check(a.res.alloys > b.res.alloys + 500 && a.res.energy > 1000 && b.res.energy > 5500 && G1.log.filter(l => /Standing trades/.test(l.m)).length === 1, `standing trades turn spare energy into alloys, keep a reserve and say so once (${Math.round(a.res.alloys)} alloys against ${Math.round(b.res.alloys)})`); }
  { const G = game('log'); G.uiLog = G.log.length; const n0 = G.log.length + (G.logCut || 0); for (let i = 0; i < 1500; i++) SW.log(G, 0, 'line ' + i, -1, 'info'); check(G.log.length + (G.logCut || 0) === n0 + 1500 && G.uiLog <= G.log.length, `the log keeps count of the lines it drops (${G.logCut} dropped)`);
    const o = JSON.parse(SW.serializeGame(G)); delete o.logCut; o.uiLog = 99999; const L = SW.deserializeGame(JSON.stringify(o)); check(L.uiLog <= L.log.length, 'a save without the new counters still loads'); }
}
// 3. full AI-only games: no exceptions, wars and peace happen, game ends
let warsSeen = 0, peaceSeen = 0, techMax = 0;
for (const [seed, size] of [['ai-1', 'small'], ['ai-2', 'medium']]) {
  const G = SW.newGame({ seed, size, allAI: true, years: 200 });
  let err = null;
  try { while (!G.over) SW.advanceDay(G); } catch (e) { err = e; console.log(e.stack); }
  check(!err, `${size} AI game runs to the end without exceptions (${Math.round(G.day / 360)} years, winner ${G.winner && G.winner.type})`);
  warsSeen += G.log.filter(l => /declared war/.test(l.m)).length; peaceSeen += G.log.filter(l => /white peace|yielded/.test(l.m)).length;
  techMax = Math.max(techMax, ...SW.majors(G).map(e => e.stats.techs));
  check(G.hist.length >= 10, 'history recorded each year');
  check(SW.majors(G).some(e => e.stats.anomalies > 0), 'anomalies studied');
}
check(warsSeen > 0 && peaceSeen > 0, `AI declares war (${warsSeen}) and makes peace (${peaceSeen})`);
check(techMax > 40, 'AI researches (max techs ' + techMax + ')');
// 4. save round trip and determinism
{
  const A = SW.newGame({ seed: 'det', size: 'small', allAI: true });
  for (let i = 0; i < 360 * 15; i++) SW.advanceDay(A);
  const s1 = SW.serializeGame(A);
  const B = SW.deserializeGame(s1);
  check(SW.serializeGame(B) === s1, `save/load round trip is identical (${(s1.length / 1024).toFixed(0)} KB)`);
  for (let i = 0; i < 360 * 5; i++) { SW.advanceDay(A); SW.advanceDay(B); }
  check(SW.serializeGame(A) === SW.serializeGame(B), 'loaded game continues identically');
  const C = SW.newGame({ seed: 'det', size: 'small', allAI: true });
  for (let i = 0; i < 360 * 20; i++) SW.advanceDay(C);
  check(SW.serializeGame(C) === SW.serializeGame(A), 'same seed gives the same game (determinism)');
}
console.log(`\n${fails ? fails + ' FAILED' : 'all engine checks passed'} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
process.exit(fails ? 1 : 0);
