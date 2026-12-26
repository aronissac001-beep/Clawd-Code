// Co-op: dying, leaving, coming back, and the host stopping.
module.exports = require('./coop_lib.js')(async ({ H, U, HN, UN, join, till, ok }) => {
    // the guest dies and leaves at once: one kit, in the bag
    await U.evaluate(() => { const G = __ZF, p = G.player; p.inv.add('hqm', 77); G.run.bps = [...new Set([...(G.run.bps || []), 'ar'])]; G.net.sendGuestState(); }); await H.waitForTimeout(500);
    await UN.evaluate(n => { const p = __ZF.player; __ZF.settings.devGod = false; p.hp = 1; __ZT.CB.hurt(p, 500, { kind: 'fall' }); n.goHome('test', 300); }); 
    const rec = await till(H, () => { const g = __ZF.run.guests && __ZF.run.guests.uidGuesty; return g && g.dead && !g.inv; }); await H.waitForTimeout(1500); const bags = await H.evaluate(() => __ZF.drops.filter(d => d.inv.count('hqm') === 77).length); ok(rec && bags === 1, 'dying and leaving keeps one kit, in the bag', [rec, bags]);
    ok(await till(U, () => __ZF.mode === 'play' && !__ZF.run.coop && __ZF.player && !__ZF.player.dead && __ZF.player.inv.count('scrap') === 321 && __ZF.W.seed === 777, null, 60000), 'leaving puts the guest back on their own island'); await till(H, () => __ZF.net.conns.size === 0);
    await U.waitForTimeout(400); await U.evaluate(() => __ZF.ui.closeSheet()); await join();
    ok(await till(U, () => __ZF.run.bps.includes('ar') && __ZF.player.inv.count('hqm') === 0), 'back again: blueprints yes, a second kit no', await U.evaluate(() => [__ZF.run.bps, __ZF.player.inv.count('hqm')]));
    // something put in a box a moment before leaving is in the box
    await H.evaluate(() => { const G = __ZF, p = G.player; __ZT.Build.placeDeploy('box_large', p.x + 2, p.z, 0, 'player'); }); await till(U, () => __ZT.Build.deploys.some(d => d.type === 'box_large')); await U.waitForTimeout(800);
    // leaving alive keeps the kit, the queue and the floor you were on
    await U.evaluate(() => { __ZF.player.inv.add('gears', 9); }); await U.evaluate(() => { __ZF.ui.openCoop(); __ZT.Build.deploys.find(d => d.type === 'box_large').inv.add('sulfur', 55); document.querySelector('#co-leave').click(); }); ok(await till(H, () => { const g = __ZF.run.guests.uidGuesty; return g && g.inv && JSON.stringify(g.inv).includes('gears'); }), 'the last of the guest\'s kit reaches the host when they leave');
    ok(await till(H, () => __ZT.Build.deploys.some(d => d.type === 'box_large' && d.inv.count('sulfur') === 55), null, 4000), 'and so does what they just put in a box');
    ok(await till(U, () => __ZF.mode === 'play' && !__ZF.run.coop && __ZF.W.seed === 777, null, 60000), 'home again'); await till(H, () => __ZF.net.conns.size === 0); await join();
    ok(await till(U, () => __ZF.player.inv.count('gears') === 9), 'and it is there next time');
    // the host stops
    await HN.evaluate(n => n.leave()); ok(await till(U, () => !__ZF.run.coop && __ZF.W.seed === 777 && __ZF.player.inv.count('scrap') === 321, null, 60000), 'when the host stops, the guest goes home');
});
