// Two phones on one island, joined through a local matchmaking server (npm i peer, somewhere on NODE_PATH; skipped without it).
module.exports = body => async ({ L, base, browser, ok }) => {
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
    await join(); await U.waitForTimeout(500);

    await body({ H, U, HN, UN, code, join, till, ok });
    ok(!H.errs.length && !U.errs.length, 'no errors', [H.errs, U.errs]);
  } finally { srv.close ? srv.close() : 0; }
};
