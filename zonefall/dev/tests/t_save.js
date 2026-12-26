// What a reload keeps: settings, the level you stood on, death, vehicles, looted crates, felled trees, events.
module.exports = async ({ L, base, browser, ok }) => {
  // settings and the "tutorial done" flag: the 5.1-5.3 mix-up is undone and both survive autosaves
  let page = await L.open(browser, base, { init: () => { if (!sessionStorage.seeded) { sessionStorage.seeded = 1; localStorage.setItem('undefined', JSON.stringify({ gfx: 'low', volume: 0.31, sens: 1.7, devBuild: true })); } } });
  let r = await page.evaluate(() => ({ v: __ZF.settings.volume, s: __ZF.settings.sens, u: localStorage.getItem('undefined') }));
  ok(r.v === 0.31 && r.s === 1.7 && r.u === null, 'old settings are recovered', r);
  await L.play(page);
  r = await page.evaluate(() => {
    const G = __ZF, S = JSON.parse(localStorage.getItem('zonefall_settings_v3')); G.game.save();
    return { v: S.volume, after: JSON.parse(localStorage.getItem('zonefall_settings_v3')).volume, tut: JSON.parse(localStorage.getItem('zonefall_meta_v1')).tutDone, u: localStorage.getItem('undefined') };
  });
  ok(r.after === 0.31 && r.tut === true && r.u === null, 'an autosave leaves the settings alone', r);

  // the lived-in island
  const before = await page.evaluate(() => {
    const G = __ZF, { Build, Live } = __ZT, p = G.player, W = G.W; G.settings.devGod = true;
    // a two-storey tower on open ground
    let spot = null;
    for (let k = 0; k < 4000 && !spot; k++) { const ci = 60 + Math.floor(Math.random() * 500), cj = 60 + Math.floor(Math.random() * 500); if (Build.check('foundation', { ci, cj }, 'player').ok) spot = { ci, cj }; }
    const f = Build.place('foundation', spot, 'stone'); for (const [edge, di, dj] of [['h', 0, 0], ['v', 0, 0], ['h', 0, 1], ['v', 1, 0]]) Build.place('wall', { edge, ci: spot.ci + di, cj: spot.cj + dj }, 'stone', 'player', { force: true });
    Build.place('ceiling', Object.assign({ st: 0 }, spot), 'wood', 'player', { force: true });
    const x = spot.ci * 3 + 1.5, z = spot.cj * 3 + 1.5, up = Build.floorY(x, z, 999);
    p.x = x; p.z = z; p.y = up; p.yaw = p.ang = 2.2; p.pitch = -0.4; p.buffs = { regen: { v: 1, t: 60 } }; p.bleed = 0;
    Live.dropItem(x + 0.2, z, 'scrap', 33, undefined, up + 0.5);
    // a looted crate, a crate left half full, a mined node, a felled tree, a dead guard
    const cs = G.containers.filter(c => c.base && !c.def.breakable && !c.locked && c.def.respawn); const a = cs[3], b = cs[9];
    Live.lootOf(a); Live.despawnContainer(a); Live.lootOf(b); b.openedAt = G.t; b.opened = true; b.inv.clear(); b.inv.add('scrap', 77);
    const n = G.nodes[5]; Live.hitNode(n, 1e6); const t = W.veg.find(v => v.tree); Live.hitTree(t, 1e6); G.spawns[4].deadAt = G.t;
    const v = G.vehicles.list.find(q => q.kind === 'buggy'); v.x += 7; v.z += 3; v.yaw = 1; v.hp = 61; v.fuel = 44; G.vehicles.place(v);
    const w = G.vehicles.list.find(q => q.kind === 'moto'); G.vehicles.wreck(w);
    G.run.day = G.day = 5; G.weather = 0.6; G.game.wx = { target: 0.6, t: 80 };
    __ZT.Cargo.start(); const S = G.cargo; S.setBerth(S.stops[0]); S.dock(); S.t = 100; Live.lootOf(S.loot[0]); S.loot[0].inv.clear(); S.loot[0].inv.add('hqm', 9); S.startHack(S.locked, p);
    __ZT.EV.Events.startApc(); __ZT.EV.Events.startDrop(); const D = __ZT.EV.Events.debug().drop; if (D) __ZT.EV.Events.debug().helis.forEach(h => { h.t = h.touchT + 0.1; h.update(0.01); });
    G.game.save();
    const sz = localStorage.getItem('zonefall_run_v4').length;
    return { x, z, up, sz, ka: [a.type, a.x, a.y, a.z], kb: [b.type, b.x, b.y, b.z], kn: [n.x, n.z], t: t.id, v: [v.nid, v.x, v.z], w: w.nid, cars: G.vehicles.list.length, drop: D && D.phase, apc: __ZT.EV.Events.debug().apc.s, gt: G.t, floor0: f.level };
  });
  console.log('   save file ' + Math.round(before.sz / 1024) + ' KB');
  const errs = page.errs.slice(); await page.reload(); await page.waitForFunction(() => window.__ZF && document.querySelector('#loading').classList.contains('hidden'), null, { timeout: 180000 });
  r = await page.evaluate(b => {
    const G = __ZF; G.game.continueRun(); const p = G.player, near = (o, q) => Math.abs(o.x - q[0]) < 0.06 && Math.abs(o.z - q[1]) < 0.06;
    const a = G.containers.find(c => c.type === b.ka[0] && near(c, [b.ka[1], b.ka[3]])), c = G.containers.find(q => q.type === b.kb[0] && near(q, [b.kb[1], b.kb[3]]));
    const n = G.nodes.find(q => near(q, b.kn)), v = G.vehicles.byNid(b.v[0]), w = G.vehicles.byNid(b.w), S = G.cargo, E = __ZT.EV.Events.debug(), d = G.drops.find(q => q.inv.count('scrap') === 33);
    return {
      y: p.y - b.up, yaw: p.yaw, pitch: p.pitch, buff: !!(p.buffs && p.buffs.regen), dropY: d ? d.y - b.up : null, aGone: a && a.gone, bInv: c && c.inv && c.inv.count('scrap'), node: n && n.gone, tree: __ZT.Live.vegHidden.has(b.t), guard: G.t - G.spawns[4].deadAt,
      car: v && [v.x - b.v[1], v.z - b.v[2], v.hp, v.fuel], wreck: w && w.dead && w.respawnAt > G.t, cars: G.vehicles.list.length, wx: G.weather, ship: S && [S.phase, S.t, S.loot[0].inv.count('hqm'), S.locked.locked, Math.round(S.locked.hackEnd - G.t)],
      apc: E.apc && E.apc.s, drop: E.drop && [E.drop.phase, !!E.drop.c, G.events && G.events.lockedCrate && G.events.lockedCrate.phase], day: G.day,
    };
  }, before);
  ok(Math.abs(r.y) < 0.05, 'you wake upstairs, not on the ground floor', r.y); ok(Math.abs(r.yaw - 2.2) < 0.02 && Math.abs(r.pitch + 0.4) < 0.02, 'looking the same way', [r.yaw, r.pitch]);
  ok(r.buff, 'food buffs last'); ok(r.dropY !== null && Math.abs(r.dropY) < 0.05, 'things on the floor stay on that floor', r.dropY);
  ok(r.aGone === true, 'a looted crate stays looted', r.aGone); ok(r.bInv === 77, 'a half-full crate keeps what was in it', r.bInv);
  ok(r.node === true && r.tree, 'mined rocks and felled trees stay gone', [r.node, r.tree]); ok(r.guard < 5, 'a dead guard stays dead for now', r.guard);
  ok(r.car && Math.abs(r.car[0]) < 0.05 && Math.abs(r.car[1]) < 0.05 && r.car[2] === 61 && r.car[3] === 44, 'the buggy is where you parked it', r.car); ok(r.wreck && r.cars === before.cars, 'a wreck is still a wreck', [r.wreck, r.cars, before.cars]);
  ok(Math.abs(r.wx - 0.6) < 0.02, 'the weather holds', r.wx);
  ok(r.ship && r.ship[0] === 'dock' && Math.abs(r.ship[1] - 100) < 2 && r.ship[2] === 9 && r.ship[3] === true && r.ship[4] > 110, 'the docked cargo ship is still there, crates and hack included', r.ship);
  ok(r.apc !== null && Math.abs(r.apc - before.apc) < 2, 'the armoured patrol carries on', [r.apc, before.apc]); ok(!before.drop || (r.drop && r.drop[1]), 'the locked crate is still down', r.drop);
  await page.waitForTimeout(1500); ok(!page.errs.length && !errs.length, 'no errors', [errs, page.errs]);

  // dying, then leaving before you respawn
  r = await page.evaluate(() => {
    const G = __ZF, p = G.player; G.settings.devGod = false; p.inv.add('scrap', 500); p.inv.add('ar', 1); const y = p.y; p.hp = 1; __ZT.CB.hurt(p, 50, { kind: 'rad' });
    G.game.save(); const s = JSON.parse(localStorage.getItem('zonefall_run_v4')); return { y, dead: s.player.dead, bag: s.drops[0].death, pockets: JSON.stringify(s.player.inv).includes('"ar"') };
  });
  ok(r.dead === 1 && r.bag === 1 && !r.pockets, 'a save made while dead has your things once, in the bag', r);
  const y0 = r.y; await page.reload(); await page.waitForFunction(() => window.__ZF && document.querySelector('#loading').classList.contains('hidden'), null, { timeout: 180000 });
  r = await page.evaluate(y => { const G = __ZF; G.game.continueRun(); const d = document.querySelector('#death'); return { dead: G.player.dead, shown: !d.classList.contains('hidden'), text: d.textContent.slice(0, 90), bag: G.deathBag && G.deathBag.inv.count('scrap') >= 500 && G.deathBag.inv.count('ar'), y: G.deathBag && G.deathBag.y - y, ar: G.player.inv.count('ar') }; }, y0);
  ok(r.dead && r.shown && /radiation/.test(r.text), 'you come back to the death screen', r); ok(r.bag === 1 && r.ar === 0 && Math.abs(r.y) < 0.1, 'the bag lies where you fell', r);
  r = await page.evaluate(async () => { const G = __ZF; [...document.querySelectorAll('#death .resp button')].pop().click(); return { dead: G.player.dead, hud: !document.querySelector('#hud').classList.contains('hidden'), bag: !!G.deathBag, block: G.uiBlock }; });
  ok(!r.dead && r.hud && r.bag && !r.block, 'and can respawn from it', r);

  // in the driving seat at sea
  await page.evaluate(() => { const G = __ZF, v = G.vehicles.list.find(q => q.kind === 'motorboat' && !q.dead), p = G.player; p.x = v.x; p.z = v.z; G.vehicles.interact(p, { act: 'enter', v }); G.game.save(); });
  await page.reload(); await page.waitForFunction(() => window.__ZF && document.querySelector('#loading').classList.contains('hidden'), null, { timeout: 180000 });
  r = await page.evaluate(() => { const G = __ZF; G.game.continueRun(); const v = G.player.vehicle; return { k: v && v.kind, d: v && v.driver === G.player, cls: document.body.className }; });
  ok(r.k === 'motorboat' && r.d, 'a save made at the wheel puts you back at the wheel', r);
  await page.waitForTimeout(1200); ok(!page.errs.length, 'no errors at the end', page.errs);
};
