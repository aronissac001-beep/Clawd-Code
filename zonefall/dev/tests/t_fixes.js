// Vehicles, the train, events, bombs, doors, power, cooking, pause, survivors.
module.exports = async ({ L, base, browser, ok }) => {
  const page = await L.open(browser, base); await L.play(page);
  let r = await page.evaluate(() => {
    const G = __ZF, { Build, Live, EV, CB, Cargo } = __ZT, p = G.player, out = {}; G.paused = true; const V = G.vehicles;
    let s = null; for (let k = 0; k < 9000 && !s; k++) { const ci = 60 + Math.floor(Math.random() * 500), cj = 60 + Math.floor(Math.random() * 500); if ([0, 1].every(i => [0, 1].every(j => Build.check('foundation', { ci: ci + i, cj: cj + j }, 'player').ok))) s = { ci, cj }; }
    const F = { force: true }; for (const i of [0, 1]) for (const j of [0, 1]) { Build.place('foundation', { ci: s.ci + i, cj: s.cj + j }, 'stone', 'player', F); Build.place('ceiling', { ci: s.ci + i, cj: s.cj + j, st: 0 }, 'stone', 'player', F); }
    const x = s.ci * 3 + 3, z = s.cj * 3 + 3, lo = Build.floorY(x, z, 0), up = Build.floorY(x, z, 999); G._t = { x, z, lo, up };
    const H = V.list.find(v => v.kind === 'heli' && !v.dead), put = (X, Z, Y, yaw = 0) => { p.hp = 100; p.airY = 0; p.vehicle = null; H.driver = null; H.x = X; H.z = Z; H.y = Y; H.yaw = yaw; H.vx = H.vz = 0; H.speed = 0; V.interact(p, { act: 'enter', v: H }); };
    // your own roof
    put(x, z - 1.4, up); V.exit(p); out.roof = [+(p.y - up).toFixed(2), +(p.airY || 0).toFixed(2), Math.round(p.hp)];
    // the oil rig's helipad (the seabed is 14 m down)
    const rig = G.monuments.find(m => /oil|rig/.test(m.type)); let hi = null; for (let dx = -30; dx <= 30; dx += 1.5) for (let dz = -30; dz <= 30; dz += 1.5) { const y = Build.floorY(rig.x + dx, rig.z + dz, 999); if (Math.abs(Build.floorY(rig.x + dx, rig.z + dz - 2.4, 999) - y) < 0.1 && G.W.height(rig.x + dx, rig.z + dz) < -5 && y > 3 && (!hi || y > hi[2])) hi = [rig.x + dx, rig.z + dz, y]; }
    put(hi[0], hi[1], hi[2]); V.exit(p); out.rig = [+(p.y - hi[2]).toFixed(1), Math.round(p.hp), +(p.airY || 0).toFixed(1)];
    // from the air you fall for real; from a wreck you're spared the landing
    put(x + 30, z + 30, G.W.height(x + 30, z + 30) + 15); V.exit(p); out.air = +(p.airY || 0).toFixed(0);
    // passengers step off onto the roof too
    p.airY = 0; p.hp = 100; H.x = x; H.z = z - 1.4; H.y = up; V.takeSeat(p, H, 0); V.leaveSeat(p, false); out.seat = [+(p.y - up).toFixed(2), Math.round(p.hp)];
    // a buggy on a bridge doesn't run over someone below, a blast on the ground doesn't reach a copter
    const B = V.list.find(v => v.kind === 'buggy' && !v.dead), e = __ZT.spawnActor('scav', x + 0.5, z); e.y = lo; B.x = x; B.z = z; B.y = up; let h = e.hp; V.runOver(B, 12, 1, 0); out.over = h - e.hp; e.x = x + 0.5; e.z = z; e.y = up; V.runOver(B, 12, 1, 0); out.over2 = h - e.hp > 0; e.dead = true;
    H.x = x + 40; H.z = z; H.y = G.W.height(x + 40, z) + 20; h = H.hp; V.blast(x + 40, z, 4, 100, G.W.height(x + 40, z) + 0.3); out.blast = h - H.hp; B.x = x + 60; B.y = G.W.height(x + 60, z);
    // under the railway bridge
    const T = G.train, c = T.cars[1]; T.v = 10; p.hp = 100; p.x = c.x; p.z = c.z; p.y = c.y - 6; T.shove(0.05); out.train = [Math.round(p.hp), p.x === c.x]; p.y = c.y; T.shove(0.05); out.train2 = p.hp < 100;
    // the train's crates keep what you left
    const tc = T.cars.find(q => q.crates && q.crates.length), k = tc.crates[0]; T.interact(p, { act: 'cargo', car: tc, crate: k }); k.inv.clear(); const sv = T.save(); k.inv = null; T.restore(JSON.parse(JSON.stringify(sv))); out.tcrate = !!k.inv && k.inv.empty(); G.ui.closeSheet();
    return out;
  });
  ok(Math.abs(r.roof[0]) < 0.1 && r.roof[1] < 0.3 && r.roof[2] === 100, 'getting out on your roof leaves you on it', r.roof);
  ok(Math.abs(r.rig[0]) < 0.6 && r.rig[1] === 100, 'getting out on the oil rig is safe', r.rig); ok(r.air > 12 && r.air < 16, 'getting out in the air is a real fall', r.air); ok(Math.abs(r.seat[0]) < 0.1 && r.seat[1] === 100, 'passengers step onto the roof', r.seat);
  ok(r.over === 0 && r.over2, 'no running over people under a bridge', [r.over, r.over2]); ok(r.blast === 0, 'a ground blast misses a copter 20 m up', r.blast); ok(r.train[0] === 100 && r.train[1] && r.train2, 'the train only hits people on its track', [r.train, r.train2]); ok(r.tcrate, 'train crates stay looted');

  r = await page.evaluate(async () => {
    const G = __ZF, { Build, Live, Cargo } = __ZT, ev = __ZT.EV.Events, { spawnHeli, updateHeli } = __ZT.EV, p = G.player, { x, z, lo, up } = G._t, out = {};
    // the gunship: sees you on your roof, aims its rockets at you, and leaves a wreck like the patrol's
    const a = spawnHeli(); a.x = x - 25; a.z = z; a.y = lo + 12; a.ang = 0; p.x = x; p.z = z; p.y = up; p.dead = false; p.hp = 100; p.airY = 0; a.ai.target = null; a.rocketCd = 0; const n = G.projectiles ? G.projectiles.length : 0; updateHeli(a, 0.01); out.sees = a.ai.target === p; p.y = lo; a.ai.target = null; updateHeli(a, 0.01); out.cover = a.ai.target === null; p.y = up; a.rocketCd = 0; a.ang = Math.atan2(p.z - a.z, p.x - a.x); updateHeli(a, 0.01);
    const R = (G.projectiles || []).slice(n).find(q => q.kind === 'rocket'); out.rocket = R ? [!!R.v3, R.vy < 0 || R.pitch < 0] : null; if (G.projectiles) G.projectiles.length = n;
    const c0 = G.containers.length, l0 = G.lights.length; a.dead = true; a.x = 700; a.z = 700; for (let i = 0; i < 400 && !a.crashed; i++) updateHeli(a, 0.1); const E = ev.debug(), crates = E.gun ? E.gun.crates : []; out.wreck = [crates.length, crates.every(c => c.def.respawn === 0), G.containers.length - c0];
    Live.lootOf(crates[0]).clear(); crates[0].gone = true; const sv = JSON.parse(JSON.stringify(ev.save())); out.saved = sv.gun && sv.gun.c.length; p.x = 5; p.z = 5; G.t += 700; ev.update(0.05); out.cleared = [E.gun === null, G.containers.length - c0, G.lights.length - l0]; ev.restore({ gun: sv.gun }); out.back = E.gun && E.gun.crates.length;
    // cargo ship: a bag left on deck goes ashore
    Cargo.start(); const S = G.cargo; let i = 0; while (S.phase !== 'dock' && i++ < 40000) S.update(0.1); const [bx, bz] = S.toWorld(0, 0); const d = Live.dropItem(bx, bz, 'wood', 5, undefined, 30); d.y = S.quayY + 5; out.deck = d.y; S.castOff(); const [u, v] = S.toLocal(d.x, d.z); out.bag = [d.y <= S.quayY + 1.5, Math.abs(v) > 9];
    // a dud stuck to a wall is cleared away
    const T = { def: { r: 3, dmg: 50 }, x, z, y: up, vx: 0, vy: 0, vz: 0, fuse: 999, stuck: { dead: false }, owner: null }; G.throwns.push(T); const CB = __ZT.CB; for (let q = 0; q < 70; q++) CB.updateThrowns(1); out.dud = G.throwns.includes(T);
    // batteries, cooking pots
    const P = await import('/src/power.js'); const b = { type: 'battery', state: { ch: 50 }, _p: {} }; for (let q = 0; q < 60; q++) { b.state.ch -= 3 / 60; P.Power.finish(b, { kind: 'battery' }, 1); } out.bat = +b.state.ch.toFixed(2);
    const pot = Build.placeDeploy('cook_pot', x, z, 0, 'player', { y: up + 0.05 }); const K = await import('/src/cooking.js'), id = Object.keys(K.COOK_BY)[0], cost = K.COOK_BY[id].cost; pot.state.q = [[id, 10], [id, 10]]; const nd = G.drops.length; G.onDeployDestroyed(pot); const bag = G.drops[nd]; out.pot = bag ? [Object.keys(cost).every(q => bag.inv.count(q) === cost[q] * 2), Math.abs(bag.y - up) < 0.3] : null; Build.removeDeploy(pot, true);
    return out;
  });
  ok(r.sees && r.cover, 'the gunship sees you on a roof, not under one', [r.sees, r.cover]); ok(r.rocket && r.rocket[0] && r.rocket[1], 'its rockets aim down at you', r.rocket); ok(r.wreck[0] === 3 && r.wreck[1] && r.wreck[2] === 3 && r.saved === 2 && r.back === 2, 'gunship wreck: crates once, kept in the save', r);
  ok(r.cleared[0] && r.cleared[1] <= 0 && r.cleared[2] <= 0, 'and it is cleared away later', r.cleared); ok(r.bag[0] && r.bag[1], 'bags on deck go ashore when the ship sails', [r.deck, r.bag]); ok(!r.dud, 'a stuck dud goes away'); ok(Math.abs(r.bat - 47) < 0.1, 'a small load drains a battery', r.bat); ok(r.pot && r.pot[0] && r.pot[1], 'a smashed pot gives back what was queued, on its floor', r.pot);

  // pause -> profile / co-op / settings -> close: the world goes on
  r = await page.evaluate(() => {
    const G = __ZF, U = G.ui, out = []; G.paused = false;
    for (const id of ['#p-set', '#p-coop', '#p-prof', '#p-help']) { U.openPause(); const was = G.paused; document.querySelector(id).click(); const x = document.querySelector('.sh-x'); if (x) x.click(); if (U.sheetOpen) U.closeSheet(); document.querySelectorAll('.creator .x, #creator .x').forEach(e => e.click()); out.push([id, was, G.paused, !!U.sheetOpen]); }
    G.paused = true; return out;
  });
  ok(r.every(e => e[1] && !e[2]), 'closing anything opened from the pause menu resumes the game', r);

  // survivors
  r = await page.evaluate(() => {
    const G = __ZF, { Live, Build } = __ZT, out = {}, p = G.player, { x, z, lo, up } = G._t; const B = G.bots, b = B.list[0]; if (!b) return null;
    p.x = x; p.z = z; p.y = up; p.airY = 0; p.dead = false; p.hp = 100;
    if (!b.actor) { b.dead = false; b.x = x + 12; b.z = z; b.actor = __ZT.spawnActor('survivor', x + 12, z, {}); b.actor.bot = b; } const a = b.actor; b.trip = null; b.plan = null; b.defend = null; b.team = false; b.food = b.water = 90; a.hp = 55; G.clock = 0.4; G.night = 0;
    // a medkit and no bandage: it uses it
    b.inv.belt.slots.fill(null); b.inv.main.slots.fill(null); b.inv.add('medkit', 1); b.goal = B.chooseGoal(b, a); out.heal0 = b.goal.type; for (let i = 0; i < 200; i++) { B.act(b, a, 0.05); if (a.st.use >= 0 && a.onUse && i > 60) { const f = a.onUse; a.onUse = null; a.st.use = -1; f(); } } out.heal = [a.hp > 80, b.inv.count('medkit')];
    // finishes what it started
    let ch = 0; const g0 = { type: 'gather', res: 'wood' }; b.goal = g0; b.jobT = G.t + 60; for (let i = 0; i < 40; i++) { const g = B.chooseGoal(b, a); if (g.soft && G.t < b.jobT && B.working(b.goal)) continue; if (g.type !== b.goal.type) { ch++; b.goal = g0; } } out.flips = ch;
    // loot on the floor above isn't in reach from below
    const c = Live.addContainer({ type: 'crate', x, z, ry: 0 }); Live.placeY(c, up); a.x = x; a.z = z; a.y = lo; b.goal = { type: 'loot', target: c }; for (let i = 0; i < 40; i++) { a.x = x; a.z = z; a.y = lo; if (b.goal && b.goal.type === 'loot') B.loot(b, a, b.goal, 0.05); } out.through = !!c.botLooted || !!c.inv; c.gone = true; c.mesh.visible = false; c.col.off = true;
    // a far-away survivor crosses water
    const W = G.W; let w = null; for (let i = 0; i < 4000 && !w; i++) { const X = 100 + Math.random() * 1700, Z = 100 + Math.random() * 1700; if (W.isWater(X, Z) && !W.isWater(X - 40, Z) && !W.isWater(X + 40, Z) && W.walkable(X - 40, Z) && W.walkable(X + 40, Z)) w = [X, Z]; }
    if (w) { const f = { inv: b.inv, id: 99, name: 'x', persona: 'neutral', food: 90, water: 90, x: w[0] - 40, z: w[1], home: { x: w[0] + 40, z: w[1] }, hp: 100 }; const n0 = G.night; G.night = 1; for (let i = 0; i < 60; i++) B.abstractStep(f, 1); G.night = n0; out.swim = Math.hypot(f.x - f.home.x, f.z - f.home.z); }
    // gifts that don't fit come back
    b.inv.belt.slots.fill({ id: 'hatchet', n: 1 }); b.inv.main.slots.fill({ id: 'hatchet', n: 1 }); p.inv.main.slots.fill(null); B.gift(b, 'wood', 100); out.gift = p.inv.count('wood'); return out;
  });
  ok(r && r.heal0 === 'heal' && r.heal[0] && r.heal[1] === 0, 'a survivor with only a medkit uses it', r); ok(r.flips <= 6, 'survivors finish the job they started', r.flips); ok(!r.through, 'survivors don\'t loot through floors'); ok(r.swim === undefined || r.swim < 5, 'far-away survivors cross water', r.swim); ok(r.gift === 100, 'a gift that doesn\'t fit comes back', r.gift);
  await page.evaluate(() => { __ZF.paused = false; __ZF.player.x = __ZF._t.x; __ZF.player.z = __ZF._t.z; }); await page.waitForTimeout(2500); ok(!page.errs.length, 'no errors', page.errs);
};
