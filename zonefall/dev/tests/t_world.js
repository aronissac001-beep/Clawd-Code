// Picking up, floors, regrowth, vaults, slow damage, airdrops.
module.exports = async ({ L, base, browser, ok }) => {
  const page = await L.open(browser, base); await L.play(page);
  let r = await page.evaluate(() => {
    const G = __ZF, { Build, Live, PL } = __ZT, p = G.player, out = {}; G.paused = true;
    // every switch, bench and vendor can be used from some floor beside it
    out.uses = [];
    for (const u of G.uses) {
      let best = 9; for (let a = 0; a < 6.28; a += 0.4) for (const d of [0.9, 1.4]) { const x = u.x + Math.cos(a) * d, z = u.z + Math.sin(a) * d; for (const y of [(u.y ?? 0) + 0.3, (u.y ?? 0) + 2, 999]) best = Math.min(best, Math.abs(Build.floorY(x, z, y) - (u.y ?? 0))); }
      const top = Build.floorY(u.x, u.z); if (best > 1.2) out.uses.push([u.type, u.mon && u.mon.type, +(u.y ?? 0).toFixed(1), +best.toFixed(1), +top.toFixed(1)]);
    }
    // a two-storey hut
    let s = null; for (let k = 0; k < 6000 && !s; k++) { const ci = 60 + Math.floor(Math.random() * 500), cj = 60 + Math.floor(Math.random() * 500); if (Build.check('foundation', { ci, cj }, 'player').ok) s = { ci, cj }; }
    Build.place('foundation', s, 'stone'); for (const [edge, i, j] of [['h', 0, 0], ['v', 0, 0], ['h', 0, 1], ['v', 1, 0]]) Build.place('wall', { edge, ci: s.ci + i, cj: s.cj + j }, 'stone', 'player', { force: true });
    Build.place('ceiling', Object.assign({ st: 0 }, s), 'wood', 'player', { force: true });
    const x = s.ci * 3 + 1.5, z = s.cj * 3 + 1.5, lo = Build.floorY(x, z, 0), up = Build.floorY(x, z, 999);
    const box = Build.placeDeploy('box_small', x + 0.9, z, 0, 'player', { y: lo + 0.1 });
    const stand = y => { p.x = x; p.z = z; p.y = y; p.yaw = p.ang = 0; const i = PL.findInteract(p); return i && i.kind; };
    out.box = [stand(lo), stand(up)]; out.tier = [Build.slabTier(x, z, lo), Build.slabTier(x, z, up)];
    // clubbing: not through the floor
    const e = __ZT.spawnActor('scav', x + 0.9, z); e.y = lo; p.y = up; const hp = e.hp; let hit = __ZT.CB.meleeStrike(p, 'fists'); out.club = [hp - e.hp, hit && hit.type]; p.y = lo; __ZT.CB.meleeStrike(p, 'fists'); out.club.push(hp - e.hp > 0); e.dead = true;
    // full pockets
    for (const v of [p.inv.belt, p.inv.main]) for (let i = 0; i < v.slots.length; i++) v.slots[i] = null; for (const v of [p.inv.belt, p.inv.main]) for (let i = 0; i < v.slots.length; i++) v.slots[i] = { id: 'hatchet', n: 1 };
    const d = Live.dropItem(x, z, 'ar', 1, { ammo: 7 }, up + 0.5); PL.doInteract(p, { kind: 'drop', o: d }); out.full = [G.drops.includes(d), d.inv.count('ar')];
    p.inv.main.slots[0] = { id: 'wood', n: 990 }; const w = Live.dropItem(x, z, 'wood', 30, undefined, up + 0.5); PL.doInteract(p, { kind: 'drop', o: w }); out.part = [p.inv.count('wood'), G.drops.includes(w) && w.inv.count('wood')];
    p.inv.main.slots[1] = null; PL.doInteract(p, { kind: 'drop', o: w }); out.rest = [p.inv.count('wood'), G.drops.includes(w)];
    // trees and rocks don't grow back through a floor
    const t = G.W.veg.find(v => v.tree); t.x = x; t.z = z; Live.vegHidden.set(t.id, G.t - 1); const n = G.nodes[0], nx = n.x, nz = n.z; Live.hitNode(n, 1e6); n.x = x; n.z = z; n.respawnAt = G.t - 1; const q = G.nodes[1]; Live.hitNode(q, 1e6); q.respawnAt = G.t - 1;
    p.x = 5; p.z = 5; Live.update(0.01); out.grow = [Live.vegHidden.has(t.id), n.gone, q.gone]; n.x = nx; n.z = nz;
    return out;
  });
  ok(!r.uses.length, 'every monument switch is reachable from its own floor', r.uses);
  ok(r.box[0] === 'deploy' && r.box[1] !== 'deploy', 'a box opens on its own floor only', r.box); ok(r.tier[0] === 'stone' && r.tier[1] === 'wood', 'footsteps know the floor', r.tier);
  ok(r.club[0] === 0 && r.club[2], 'no clubbing through floors', r.club); ok(r.full[0] && r.full[1] === 1, 'a full bag leaves the rifle on the ground', r.full);
  ok(r.part[1] > 0 && r.part[0] + r.part[1] === 1020, 'what fits is taken, the rest stays', r.part); ok(r.rest[0] === 1020 && !r.rest[1], 'and can be picked up later', r.rest);
  ok(r.grow[0] && r.grow[1] && !r.grow[2], 'nothing grows back through a floor, the rest does', r.grow);

  // slow damage pulses instead of flashing every frame; a real hit still flashes
  r = await page.evaluate(() => {
    const G = __ZF, p = G.player; let fl = 0, snd = 0; const hf = G.ui.hurtFlash; G.ui.hurtFlash = function (...a) { fl++; return hf.apply(this, a); };
    p.st.flinch = 0; const hp = p.hp = 80; for (let i = 0; i < 200; i++) { G.t += 1 / 60; __ZT.CB.hurt(p, 1 / 60, { kind: 'bleed' }); } const slow = fl, fk = p.st.flinch; __ZT.CB.hurt(p, 5, { kind: 'bullet' }); G.ui.hurtFlash = hf; return { slow, fk, fast: fl - slow, lost: hp - p.hp };
  });
  ok(r.slow >= 2 && r.slow <= 3 && r.fk === 0 && r.fast === 1 && r.lost > 5, 'bleeding pulses, hits flash', r);

  // a card door: swipe in, it shuts and locks behind you, and still lets you out
  r = await page.evaluate(() => {
    const G = __ZF, { PL } = __ZT, p = G.player, d = G.doors.find(q => q.card && !q.puzzle && !q.fuse && !q.lever) || G.doors.find(q => q.card && !q.puzzle); if (!d) return null; if (d.mon) { d.mon.power = G.t + 99; d.mon.lever = G.t + 99; }
    p.inv.main.slots[2] = { id: 'key_' + d.card, n: 1 }; const put = s => { p.x = d.x + (d.axis === 'x' ? 0 : s); p.z = d.z + (d.axis === 'x' ? s : 0); p.y = d.y; p.yaw = p.ang = Math.atan2(d.z - p.z, d.x - p.x); };
    put(1.1); PL.doInteract(p, { kind: 'vault', o: d }); const o1 = d.open && !d.locked; d.open = false; d.a = 0; d.locked = true;
    put(1.1); const out = PL.findInteract(p).label; put(-1.1); const inn = PL.findInteract(p).label; PL.doInteract(p, { kind: 'vault', o: d }); return { o1, out, inn, o2: d.open, cards: p.inv.count('key_' + d.card) };
  });
  ok(r && r.o1 && r.o2 && /keycard/.test(r.out) && r.inn === 'Open door', 'a vault never traps you inside', r);

  // two supply signals: the second plane waits its turn, nothing hangs in the sky, empty crates go
  r = await page.evaluate(() => {
    const G = __ZF, M = G.game, p = G.player, out = {}; M.callAirdrop(700, 700); M.callAirdrop(760, 760); out.q = M.dropQ.length; let k = 0; const step = () => { G.t += 0.05; M.updateAirdrop(0.05); };
    while (G.airdrop.phase !== 'landed' && k++ < 1e4) step(); const c1 = G.airdrop.container; while (G.airdrop && G.airdrop.container === c1 && k++ < 2e4) step(); out.second = !!G.airdrop && G.airdrop.x === 760; while (G.airdrop.phase !== 'landed' && k++ < 3e4) step(); const c2 = G.airdrop.container;
    __ZT.Live.lootOf(c2); c2.inv.clear(); step(); out.over = G.airdrop === null; p.x = 5; p.z = 5; G.t += 100; M.tidyDrops(); out.c2 = G.containers.includes(c2); out.c1 = G.containers.includes(c1); G.t += 700; M.tidyDrops(); out.c1b = G.containers.includes(c1); out.lights = G.lights.filter(l => l.airdrop).length; return out;
  });
  ok(r.q === 1 && r.second && r.over && !r.c2 && r.c1 && !r.c1b && r.lights === 0, 'airdrops take turns and clean up', r);
  await page.evaluate(() => { __ZF.paused = false; }); await page.waitForTimeout(800); ok(!page.errs.length, 'no errors', page.errs);
};
