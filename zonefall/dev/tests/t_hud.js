// What's on screen at two phone sizes: nothing overlapping, nothing cut off, menus complete.
module.exports = async ({ L, base, browser, ok }) => {
  await Promise.all([[667, 375], [844, 390]].map(async ([w, h]) => {
    const page = await L.open(browser, base, { w, h }), T = `${w}×${h}: `; await L.play(page);
    let r = await page.evaluate(async () => {
      const G = __ZF, { Build, PL, Live } = __ZT, p = G.player, out = {}, W = innerWidth, H = innerHeight; const nap = ms => new Promise(q => setTimeout(q, ms));
      const box = s => { const e = document.querySelector(s); if (!e) return null; const c = getComputedStyle(e); if (c.display === 'none' || c.visibility === 'hidden') return null; const b = e.getBoundingClientRect(); return b.width ? [b.left, b.top, b.right, b.bottom].map(Math.round) : null; }, hit = (a, b) => a && b && a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
      G.settings.devGod = true; p.inv.belt.slots[0] = { id: 'ar', n: 1, ammo: 30 }; p.inv.add('rifle_ammo', 128); p.sel = 0; PL.refreshHeld(p); await nap(900);
      const S = ['#b-interact', '#b-fire', '#b-ads', '#b-reload', '#b-heal', '#b-jump', '#b-crouch', '#hotbar', '#ammo', '#minimap', '#b-map', '#b-pause', '#b-bag', '#b-craft', '#b-build']; const B = S.map(s => [s, box(s)]).filter(q => q[1]); out.n = B.length; out.over = [];
      for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) if (hit(B[i][1], B[j][1])) out.over.push([B[i][0], B[j][0]]); out.off = B.filter(([, b]) => b[0] < 0 || b[1] < 0 || b[2] > W || b[3] > H).map(q => q[0]);
      // one label for what you can use
      const c = Live.addContainer({ type: 'crate', x: p.x + Math.cos(p.yaw) * 1.3, z: p.z + Math.sin(p.yaw) * 1.3, ry: 0 }); p.pitch = -0.5; await nap(1200); out.use = [box('#b-interact .lab') !== null, box('#prompt')]; c.gone = true; c.mesh.visible = false; c.col.off = true;
      // a long tip: at most three lines (67 px; a fourth makes it 85), off the crosshair
      document.querySelector('#toasts').innerHTML = ''; G.ui.toast('You know the basics. Recycle junk for scrap and unlock blueprints in the Tech tree at a workbench.', 'good'); await nap(60); const t = box('#toasts .toast'); out.toast = [t[3] - t[1], t[1] > H / 2, t[0] >= 0]; document.querySelector('#toasts').innerHTML = '';
      return out;
    });
    ok(r.n > 12 && !r.over.length && !r.off.length, T + 'no buttons or readouts overlap', r); ok(r.use[0] && !r.use[1], T + 'one label for what you can use', r.use); ok(r.toast[0] < 72 && r.toast[1] && r.toast[2], T + 'long tips stay short and off the crosshair', r.toast);
    r = await page.evaluate(async () => {
      const G = __ZF, U = G.ui, { Build } = __ZT, out = {}, W = innerWidth, H = innerHeight; const nap = ms => new Promise(q => setTimeout(q, ms)), inside = e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.left >= -1 && b.top >= -1 && b.right <= W + 1 && b.bottom <= H + 1; };
      U.openPause(); await nap(250); const bt = [...document.querySelectorAll('.pause button')]; out.pause = [bt.length, bt.every(inside)]; document.querySelector('#p-help').click(); await nap(150); out.help = [document.querySelectorAll('.sheet .help p').length, document.querySelectorAll('.sheet .help li').length, G.paused]; U.closeSheet(); out.resumed = !G.paused;
      // map names: whole, and inside the map
      const P = CanvasRenderingContext2D.prototype, f0 = P.fillText, names = []; P.fillText = function (s, x, y) { if (this.canvas.className === 'bigmap') { const w = this.measureText(s).width, S = this.canvas.width / 2; if (this.textAlign === 'center' && s.length > 3) names.push([s, x - w / 2 >= 0 && x + w / 2 <= S && y > 8 && y <= S]); } return f0.apply(this, arguments); }; U.openMap(); await nap(300); P.fillText = f0; U.closeSheet(); out.names = [names.length, names.filter(n => !n[1]).map(n => n[0])];
      // the build hint keeps off the clock and the build panel; the cupboard says how long it lasts at the top
      let s = null; for (let k = 0; k < 9000 && !s; k++) { const ci = 60 + Math.floor(Math.random() * 500), cj = 60 + Math.floor(Math.random() * 500); if (Build.check('foundation', { ci, cj }, 'player').ok) s = { ci, cj }; }
      Build.place('foundation', s, 'stone', 'player', { force: true }); const X = s.ci * 3 + 1.5, Z = s.cj * 3 + 1.5, tc = Build.placeDeploy('tc', X, Z, 0, 'player'); G.player.x = X + 1; G.player.z = Z + 1; tc.inv.add('stone', 500);
      G.settings.devBuild = false; (U.enterBuild || U.openBuild || U.toggleBuild).call(U); await nap(900); const b = document.querySelector('#bwhy'); b.classList.remove('hidden'); b.textContent = 'Not enough resources'; const q = b.getBoundingClientRect(), bar = document.querySelector('.bitems').getBoundingClientRect(), topc = document.querySelector('#topc').getBoundingClientRect(); out.hint = [q.top > topc.bottom, q.bottom < bar.top - 20, q.top > H / 2]; (U.exitBuild || U.toggleBuild).call(U);
      U._openStorage(tc, 'Tool Cupboard'); await nap(300); const u = document.querySelector('.uk-top'); out.tc = [!!u && inside(u), u && u.textContent, tc.inv.slots.filter(Boolean).length]; U.closeSheet(); return out;
    });
    ok(r.pause[0] === 6 && r.pause[1], T + 'the whole pause menu fits', r.pause); ok(r.help[0] >= 6 && r.help[1] > 10 && r.help[2] && r.resumed, T + 'How to play opens from the pause menu, with every tip', [r.help, r.resumed]); ok(r.names[0] > 6 && !r.names[1].length, T + 'map names are never cut off', r.names); ok(r.hint.every(Boolean), T + 'the build hint covers nothing', r.hint); ok(r.tc[0] && /Upkeep lasts/.test(r.tc[1]), T + 'the cupboard shows how long upkeep lasts', r.tc);
    // washing up: nobody on top of you, a clear view
    if (w === 667) { r = await page.evaluate(() => { const G = __ZF; let bad = 0, wall = 0; for (let i = 0; i < 60; i++) { const s = G.game.beachSpot(); if (G.bots.list.some(b => !b.dead && Math.hypot(b.x - s.x, b.z - s.z) < 30)) bad++; if (G.phys.overlaps(s.x + Math.cos(s.a) * 2, s.z + Math.sin(s.a) * 2, 0.6)) wall++; } return [bad, wall]; }); ok(!r[0] && !r[1], T + 'you never wash up on top of someone or facing a rock', r); }
    ok(!page.errs.length, T + 'no errors', page.errs);
  }));
};
