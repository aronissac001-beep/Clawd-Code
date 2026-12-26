// Co-op: building, storing and looting together.
module.exports = require('./coop_lib.js')(async ({ H, U, UN, till, ok }) => {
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
});
