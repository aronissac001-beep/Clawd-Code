// Two phones on one island. Needs a matchmaking server: npm i peer (somewhere on NODE_PATH); skipped without it.
module.exports = async ({ L, base, browser, ok }) => {
  let PeerServer; try { ({ PeerServer } = require('peer')); } catch (e) { console.log('   skipped: npm i peer'); return; }
  const port = 9300 + Math.floor(Math.random() * 500), srv = PeerServer({ port, host: '127.0.0.1', path: '/' }), query = `&peerhost=127.0.0.1&peerport=${port}`;
  try {
    const profile = n => `localStorage.setItem('zonefall_profile_v1', JSON.stringify({ name: '${n}', look: {}, created: true, uid: 'uid${n}' }))`;
    const [H, U] = await Promise.all(['Hosty', 'Guesty'].map(n => L.open(browser, base, { w: 480, h: 260, query, init: profile(n) })));
    await Promise.all([H, U].map((p, i) => L.play(p, { seed: [12345, 777][i] })));
    // the guest has an island of their own; low quality keeps two software-rendered phones going
    await U.evaluate(() => { const p = __ZF.player; p.inv.add('scrap', 321); __ZF.game.save(); });
    const N = p => p.evaluateHandle(() => import('/src/net.js').then(m => m.Net)); const HN = await N(H), UN = await N(U);
    const code = await HN.evaluate(n => n.host());
    const join = async () => { await U.evaluate(async c => { const G = __ZF; G.ui.openCoop(); document.querySelector('#co-code').value = c; document.querySelector('#co-code').oninput(); document.querySelector('#co-join').click(); }, code); await U.waitForFunction(() => __ZF.net && __ZF.net.role === 'guest' && __ZF.netWorld.known, null, { timeout: 60000 }); };
    const till = (p, f, a, ms = 15000) => p.waitForFunction(f, a, { timeout: ms, polling: 150 }).then(() => true, () => false);
    await join(); ok(true, 'joined'); await U.waitForTimeout(500);

    // a fire that burns (its record changes all the time) while the guest builds: nothing gets lost
    const s = await H.evaluate(() => { const G = __ZF, { Build } = __ZT; G.settings.devBuild = true; let s = null; for (let k = 0; k < 20000 && !s; k++) { const ci = 60 + Math.floor(Math.random() * 500), cj = 60 + Math.floor(Math.random() * 500); if (Array.from({ length: 12 }, (_, i) => Build.check('foundation', { ci: ci + i % 6, cj: cj + (i / 6 | 0) }, 'player').ok).every(Boolean)) s = { ci, cj }; }
      G.player.x = s.ci * 3 - 2; G.player.z = s.cj * 3 - 2; G.player.hp = 60; Build.place('foundation', s, 'stone', 'player', { force: true }); const f = Build.placeDeploy('furnace', s.ci * 3 + 1, s.cj * 3 + 1, 0, 'player'); f.inv.add('wood', 500); f.inv.add('metal_ore', 300); f.state.lit = true; f.state.on = true; const b = Build.placeDeploy('box_large', s.ci * 3 - 3, s.cj * 3 + 1, 0, 'player'); b.inv.add('cloth', 50); return s; });
    ok(await till(U, () => __ZT.Build.deploys.some(d => d.type === 'box_large')), 'the guest sees what the host placed');
    await U.evaluate(async s => { const { Build } = __ZT; __ZF.player.x = s.ci * 3 - 2; __ZF.player.z = s.cj * 3 - 3; for (let i = 1; i < 12; i++) { Build.place('foundation', { ci: s.ci + i % 6, cj: s.cj + (i / 6 | 0) }, 'wood', 'player', { force: true }); await new Promise(r => setTimeout(r, 90 + Math.random() * 260)); } }, s);
    const count = s => Array.from({ length: 12 }, (_, i) => __ZT.Build.found(s.ci + i % 6, s.cj + (i / 6 | 0))).filter(Boolean).length;
    await H.waitForTimeout(2500); ok(await H.evaluate(count, s) === 12 && await U.evaluate(count, s) === 12, 'everything the guest builds next to a lit furnace arrives', [await H.evaluate(count, s), await U.evaluate(count, s)]);
    // storing things in the box, a few at a time
    await U.evaluate(async () => { const b = __ZT.Build.deploys.find(d => d.type === 'box_large'); for (let i = 0; i < 8; i++) { b.inv.add('stone', 10); await new Promise(r => setTimeout(r, 80 + Math.random() * 300)); } });
    await H.waitForTimeout(2000); const box = p => p.evaluate(() => { const b = __ZT.Build.deploys.find(d => d.type === 'box_large'); return [b.inv.count('stone'), b.inv.count('cloth')]; }); ok(String(await box(H)) === '80,50' && String(await box(U)) === '80,50', 'and everything they store', [await box(H), await box(U)]);

    // one at a time in a crate
    const cid = await H.evaluate(() => { const G = __ZF, p = G.player, c = __ZT.Live.addContainer({ type: 'crate', x: p.x + 1, z: p.z, ry: 0 }); G.net.broadcast({ t: 'cadd', c: [c.id, c.type, c.x, c.y, c.z, 0, 0, 'ev'] }); __ZT.PL.doInteract(p, { kind: 'loot', o: c }); return c.id; });
    await till(U, id => __ZF.containers.some(c => c.id === id), cid); await H.waitForTimeout(1200);
    const no = await U.evaluate(async id => { const G = __ZF, c = G.containers.find(q => q.id === id); __ZT.PL.doInteract(G.player, { kind: 'loot', o: c }); await new Promise(r => setTimeout(r, 1500)); return [!!G.ui.sheetOpen, [...document.querySelectorAll('#toasts .toast')].some(t => /Someone else/.test(t.textContent))]; }, cid);
    ok(!no[0] && no[1], 'only one player at a time in a crate', no);
    await H.evaluate(() => __ZF.ui.closeSheet()); await H.waitForTimeout(600); await U.evaluate(id => { const G = __ZF; __ZT.PL.doInteract(G.player, { kind: 'loot', o: G.containers.find(q => q.id === id) }); }, cid);
    ok(await till(U, () => __ZF.ui.sheetOpen), 'and it is free once they close it'); await U.evaluate(() => __ZF.ui.closeSheet());

    // friends' health, the menu doesn't stop the island
    ok(await till(U, () => { const h = __ZF.net.players.get(0); return h && Math.abs(h.hp - 60) < 25; }), 'a friend\'s health bar is their real health', await UN.evaluate(n => n.players.get(0) && n.players.get(0).hp));
    const t = await H.evaluate(async () => { __ZF.ui.openPause(); const t0 = __ZF.t; await new Promise(r => setTimeout(r, 1500)); const d = __ZF.t - t0; __ZF.ui.closeSheet(); return d; }); ok(t > 0.05, 'the host\'s menu doesn\'t freeze the island', t);

    // the guest dies and leaves at once: one kit, in the bag
    await U.evaluate(() => { const G = __ZF, p = G.player; p.inv.add('hqm', 77); G.run.bps = [...new Set([...(G.run.bps || []), 'ar'])]; G.net.sendGuestState(); }); await H.waitForTimeout(500);
    await U.evaluate(() => { const p = __ZF.player; __ZF.settings.devGod = false; p.hp = 1; __ZT.CB.hurt(p, 500, { kind: 'fall' }); }); await U.waitForTimeout(120); await UN.evaluate(n => n.goHome('test', 300));
    const rec = await till(H, () => { const g = __ZF.run.guests && __ZF.run.guests.uidGuesty; return g && g.dead && !g.inv; }); const bags = await H.evaluate(() => __ZF.drops.filter(d => d.inv.count('hqm') === 77).length); ok(rec && bags === 1, 'dying and leaving keeps one kit, in the bag', [rec, bags]);
    ok(await till(U, () => __ZF.mode === 'play' && !__ZF.run.coop && __ZF.player && !__ZF.player.dead && __ZF.player.inv.count('scrap') === 321 && __ZF.W.seed === 777, null, 60000), 'leaving puts the guest back on their own island'); await till(H, () => __ZF.net.conns.size === 0);
    await U.waitForTimeout(400); await U.evaluate(() => __ZF.ui.closeSheet()); await join();
    ok(await till(U, () => __ZF.run.bps.includes('ar') && __ZF.player.inv.count('hqm') === 0), 'back again: blueprints yes, a second kit no', await U.evaluate(() => [__ZF.run.bps, __ZF.player.inv.count('hqm')]));
    // leaving alive keeps the kit, the queue and the floor you were on
    await U.evaluate(s => { const G = __ZF, p = G.player; p.inv.add('gears', 9); }, s); await U.evaluate(() => { __ZF.ui.openCoop(); document.querySelector('#co-leave').click(); }); ok(await till(H, () => { const g = __ZF.run.guests.uidGuesty; return g && g.inv && JSON.stringify(g.inv).includes('gears'); }), 'the last of the guest\'s kit reaches the host when they leave');
    ok(await till(U, () => __ZF.mode === 'play' && !__ZF.run.coop && __ZF.W.seed === 777, null, 60000), 'home again'); await till(H, () => __ZF.net.conns.size === 0); await join();
    ok(await till(U, () => __ZF.player.inv.count('gears') === 9), 'and it is there next time');
    // the host stops
    await HN.evaluate(n => n.leave()); ok(await till(U, () => !__ZF.run.coop && __ZF.W.seed === 777 && __ZF.player.inv.count('scrap') === 321, null, 60000), 'when the host stops, the guest goes home');
    ok(!H.errs.length && !U.errs.length, 'no errors', [H.errs, U.errs]);
  } finally { srv.close ? srv.close() : 0; }
};
