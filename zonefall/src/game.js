// ============================================================================
// ZONEFALL 3 — game orchestration: islands (new / load), world setup,
// day-night cycle, airdrops, events, death + respawn, hooks between
// systems, per-frame update, lights + roofs, autosave.
// ============================================================================
import { THREE, M } from './gfx/materials.js';
import { G } from './state.js';
import { ITEMS, ENEMIES, LOOT, DEPLOY, VERSION, MONUMENTS } from './data.js';
import { Input } from './input.js';
import { Sfx } from './audio.js';
import { Music } from './music.js';
import { Swim } from './swim.js';
import { Physics } from './physics.js';
import { generateWorld, WORLD } from './world/gen.js';
import { buildTerrain, buildMapCanvas } from './gfx/terrain.js';
import { Renderer } from './gfx/renderer.js';
import { FX, makeLampGlow } from './gfx/fx.js';
import { CullGrid } from './gfx/cullgrid.js';
import { Precip } from './gfx/precip.js';
import { Railway } from './train.js';
import { Vehicles } from './vehicles.js';
import { Cargo } from './cargo.js';
import { Infra } from './infra.js';
import { Fishing } from './fishing.js';
import { Cooking } from './cooking.js';
import { makeDuckTrack, makeBlackjackTable, makeCasinoSign } from './casino.js';
import { Net } from './net.js';
import { Profile } from './profile.js';
import { Build } from './build.js';
import { Home, isLit } from './homestead.js';
import { Recycler } from './recycler.js';
import { updateDoors } from './doors.js';
import { spawnActor, removeActor, syncRig } from './actors.js';
import { updateAI, alertTo, hearNoise } from './ai.js';
import { updateProjectiles, updateThrowns, updateTurrets, hurt, explode, actorHeight, DRAIN } from './combat.js';
import { WEAPONS } from './data.js';
import { Live, rollInto } from './world/live.js';
import { PlayerInv, Inv } from './inventory.js';
import { makePlayer, starterKit, updatePlayer, refreshLook, refreshHeld, findInteract, doInteract, updateCrafting, meleeWorld, adsFovK, gunLight, queueToJSON, queueFrom } from './player.js';
import { Save } from './save.js';
import { Persist } from './persist.js';
import { Bots } from './bots.js';
import { spawnHeli, updateHeli, Events } from './events.js';
import { Bunker } from './bunker.js';
import { clamp, dist, rand, randi, pick, chance, fmtTime } from './util.js';

G.objectKit = { duck_track: makeDuckTrack, blackjack_table: makeBlackjackTable, casino_sign: makeCasinoSign }; // ready-made props for monuments (K.object)
const WORLD_V = 4; // bump when the island generator changes (old bases would land in the wrong places)
export const DAY_LEN = 720; // seconds per full day (dawn 0.25, dusk 0.77)
const NIGHT_START = 0.78, NIGHT_END = 0.22;

/** a new island replaces the old one: free the GPU buffers of what the old one drew. A geometry still in the scene
 *  (the sky, rain) is kept; a shared model geometry is safe to free too (it still has its arrays and uploads again
 *  when it's next drawn), and the per-island merged ones (sites, terrain: GPU-only) are never reused. */
function freeOld(gone) {
  if (!gone.length) return;
  const live = new Set(); G.scene.traverse(o => { if (o.geometry) live.add(o.geometry); if (o.isInstancedMesh) live.add(o); });
  const done = new Set();
  for (const root of gone) root.traverse(o => {
    if (o.isInstancedMesh && !live.has(o) && !done.has(o)) { done.add(o); try { o.dispose(); } catch (e) { } }
    const g = o.geometry; if (!g || live.has(g) || done.has(g)) return; done.add(g);
    g.dispose();
  });
}

export const Game = {
  worldV: WORLD_V,
  init(canvas) {
    Save.rescue(); G.meta = Save.loadMeta(); G.settings = Save.loadSettings();
    G.rend = new Renderer(canvas, G.settings.gfx); G.scene = G.rend.scene;
    // the phone dropped the graphics context (memory pressure, a long time in the background): save, and reload when it's back
    G.rend.onLost = () => { try { if (G.mode === 'play' && !G.netGuest) this.save(); } catch (e) { } };
    G.fx = new FX(G.scene); G.fx.models = G.models;
    G.precip = new Precip(G.scene);
    Sfx.enabled = G.settings.sound; Sfx.setVolume(G.settings.volume); Music.level = G.settings.music ?? 0.55; G.rend.setFov(G.settings.fov || 72); G.rend.inkOn = G.settings.ink !== false;
    Input.init(canvas); Input.buildMode = () => !!G.buildMode;
    this.hooks();
    G.mode = 'menu';
    this.last = performance.now();
    requestAnimationFrame(t => this.frame(t));
  },
  // ---------------------------------------------------------------- runs
  newRun(seed) {
    Fishing.reset();
    seed = seed || (G.W && !G.worldUsed ? G.W.seed : ((Math.random() * 1e9) | 0));
    G.run = { seed, day: 1, clock: 0.3, t: 0, perks: [], bps: [], kills: 0, deaths: 0, looted: 0, gathered: 0, built: 0, tut: G.meta.tutDone ? -1 : 0, stats: {}, airdropAt: 0.55, version: VERSION, worldV: WORLD_V };
    if (!(G.W && G.W.seed === seed && !G.worldUsed)) this.setupWorld(seed);
    G.worldUsed = true; G.mode = 'play';
    const sp = this.beachSpot();
    const inv = new PlayerInv(); starterKit(inv);
    G.player = makePlayer(sp.x, sp.z, inv); G.player.ang = G.player.yaw = sp.a;
    G.clock = G.run.clock; G.day = 1;
    Bots.init(null);
    this.afterSpawn(true);
    Build.bakeAll(); // the survivors' bases: merged now, not in a burst of slow frames once you're playing
    G.ui.toast('Day 1 — gather wood and stone, then build a shelter', 'good');
    this.save();
  },
  continueRun() {
    Fishing.reset();
    const s = Save.load(); if (!s) return this.newRun();
    if ((s.run && s.run.worldV) !== WORLD_V) { this.newRun(); setTimeout(() => G.ui && G.ui.banner('A new island with a Nuclear Bunker', 'The island now has a Nuclear Bunker: a missile silo held by heavy scientists, with a launch puzzle and a Nuclear Targeting Controller in its vault. Your old base could not come along, so you start fresh on a new beach.'), 600); return; }
    G.run = s.run; G.run.perks = []; delete G.run.raidTonight; if (!(G.W && G.W.seed === s.run.seed && !G.worldUsed)) this.setupWorld(s.run.seed); G.worldUsed = true; G.mode = 'play';
    Build.restore(s.base);
    Recycler.restore(G.run.rcy);
    Bots.init(s.bots);
    const P = s.player; G.clock = s.run.clock; G.day = s.run.day; G.t = s.run.t || 0;
    Persist.restore(s.island); // crates, nodes, trees, vehicles, events: before you, so there's a deck or a seat to put you on
    if (s.airdrop) this.restoreAirdrop(s.airdrop);
    if (s.wx) { G.weather = s.wx.w || 0; this.wx = { target: s.wx.target || 0, t: s.wx.t || 200 }; }
    G.player = makePlayer(P.x, P.z, PlayerInv.from(P.inv));
    const p = G.player; Object.assign(p, { hp: P.hp, food: P.food, water: P.water, rad: P.rad || 0, sel: P.sel || 0, bleed: P.bleed || 0, hostileT: P.hostileT || 0, queue: queueFrom(P.queue) });
    if (P.buffs) p.buffs = P.buffs;
    if (Number.isFinite(P.y)) p.y = Build.floorY(P.x, P.z, P.y + 0.1); // upstairs, in a cave, on a deck: the level you were on
    if (Number.isFinite(P.yaw)) { p.ang = p.yaw = P.yaw; p.pitch = P.pitch || 0; }
    refreshLook(p); refreshHeld(p);
    G.deathBag = null;
    for (const d of s.drops || []) { const bag = Live.putDrop(d); if (d.death) G.deathBag = bag; }
    if (P.dead) { p.dead = true; p.hp = 0; p.deadT = 2; p.deathHandled = true; p.queue = queueFrom(P.queue); }
    else if (P.veh && G.vehicles) G.vehicles.reseat(p, P.veh);
    this.afterSpawn(true);
    Build.bakeAll();
    if (P.dead) G.ui.deathScreen(P.by || 'the island'); // you left while dead: choose where to wake up
    else G.ui.toast('Day ' + G.day + ' — welcome back', 'good');
  },
  /** re-dress the player after their inventory was swapped (co-op restore) */
  refreshPlayer() { const p = G.player; if (!p) return; refreshLook(p); refreshHeld(p); },
  hasSave() { return Save.has(); },
  /** build the island for this seed: the same crates, cars and guards in the same spots every time */
  setupWorld(seed) { Persist.seeded(seed, () => this.buildWorld(seed)); Persist.mark(); },
  buildWorld(seed) {
    // tear down anything from a previous run
    if (G.worldGroup) { G.scene.remove(G.worldGroup); }
    Bots.reset(); G.doorN = 0; Cargo.reset(); Events.reset(); G.objTicks = []; G.floors = new Map(); G.floorAt = (x, z, y) => Live.floorAt(x, z, y);
    for (const a of [...G.actors]) removeActor(a);
    Build.reset();
    for (const k of ['actors', 'projectiles', 'throwns', 'drops', 'containers', 'nodes', 'doors', 'rooms', 'rads', 'lights', 'uses', 'anomalies', 'safes', 'labels', 'spawns', 'monuments', 'events']) G[k] = [];
    // scene: clear everything except lights / fx clouds
    const keep = new Set([G.rend.hemi, G.rend.sun, G.rend.sun.target, G.rend.spot, G.rend.spot.target, ...G.rend.pool, ...G.fx.clouds.map(c => c.pts), G.precip.rain.obj, G.precip.snow.obj, ...(G.keepObjs || [])]);
    const gone = []; for (const o of [...G.scene.children]) if (!keep.has(o)) { G.scene.remove(o); gone.push(o); }
    // let go of the old island before the new one is built, so the two never sit in memory together
    freeOld(gone); gone.length = 0; try { G.rend.r.renderLists.dispose(); } catch (e) { }
    G.W = G.terrain = G.cull = G.phys = G.train = G.vehicles = G.mapCanvas = null; G.decks = [];
    G.W = generateWorld(seed);
    G.cull = new CullGrid(G.scene);
    G.phys = new Physics(WORLD, 4); G.decks = [];
    const baseWalk = G.W.walkable; G.W.walkable = (x, z) => baseWalk(x, z) || G.decks.some(d => x > d.x0 && x < d.x1 && z > d.z0 && z < d.z1) || !!(G.cargo && G.cargo.walkable(x, z)) || Infra.walkable(x, z) || (Live.floorAt(x, z) !== null); G.phys.walkable = G.W.walkable;
    const T = buildTerrain(G.W); G.scene.add(T.group); G.terrain = T;
    // eye-level sea + grass (optional modules)
    if (G.grass && G.grass.dispose) try { G.grass.dispose(); } catch (e) { }
    if (G.water && G.water.dispose) try { G.water.dispose(); } catch (e) { }
    G.water = null; G.grass = null;
    if (G.fpMods && G.fpMods.makeWater) { try { const w = G.fpMods.makeWater(WORLD * 4, G.W); w.mesh.position.set(WORLD / 2, -0.05, WORLD / 2); G.scene.add(w.mesh); T.sea.visible = false; G.water = w; } catch (e) { console.warn('water failed', e); } }
    if (G.fpMods && G.fpMods.Grass) {
      try {
        G.grass = new G.fpMods.Grass(G.scene, G.W);
      } catch (e) { console.warn('grass failed', e); }
    }
    Live.vegHidden.clear(); Live.treeHp.clear();
    Live.init();
    if (G.player) G.player.vehicle = null; document.body.classList.remove('driving', 'flying');
    G.vehicles = null; try { G.vehicles = new Vehicles(G.scene); } catch (e) { console.error('vehicles failed', e); }
    G.train = null; if (G.W.railway && G.W.railway.hs) { try { G.train = new Railway(G.W, G.scene); } catch (e) { console.error('railway failed', e); G.train = null; } }
    G.infra = Infra; try { Infra.build(G.W, G.scene); } catch (e) { console.error('infrastructure failed', e); }
    try { Bunker.setup(); } catch (e) { console.error('bunker failed', e); } // the Nuclear Bunker's moving parts (its layout came with the monuments)
    G.lampGlow = null; try { G.lampGlow = makeLampGlow(G.lights); G.scene.add(G.lampGlow.pts); } catch (e) { console.warn('lamp glow', e); }
    G.mapCanvas = buildMapCanvas(G.W, 640);
    G.raid = null; G.t = 0; G.mode = 'play'; G.buildMode = null;
    G.airdrop = null; G.worldUsed = false; this.dropQ.length = 0; this.oldDrops.length = 0; this.wx = null; G.weather = 0;
  },
  afterSpawn(snap) {
    const p = G.player; G.rend.setFP(p.x, p.y + 1.62, p.z, p.yaw ?? p.ang, 0, 0, 0);
    Sfx.listener = p; Sfx.startAmbient(G.night > 0.5 ? 'night' : 'day');
    if (G.tut) G.tut.start(G.run.tut);
    G.ui.showHud(true); G.ui.refreshAll();
  },
  save() {
    if (!G.run || G.mode !== 'play' || !G.player) return;
    if (G.netGuest || G.run.coop) return; // a co-op guest's run lives on the host's island; their solo save stays untouched (even after the host leaves)
    const p = G.player; G.run.clock = G.clock; G.run.day = G.day; G.run.t = G.t;
    G.run.rcy = Recycler.serialize(); // what's in the monument recyclers (placed ones save with the base)
    const r2 = v => Math.round(v * 100) / 100;
    // dead: only the marker (your things are in the bag), so a reload can't give you both the bag and the pockets
    const pd = { x: r2(p.x), y: r2(p.y), z: r2(p.z), yaw: r2(p.yaw ?? p.ang), pitch: r2(p.pitch || 0), hp: p.hp, food: p.food, water: p.water, rad: p.rad, sel: p.sel, bleed: r2(p.bleed || 0), hostileT: Math.round(p.hostileT || 0), buffs: p.buffs || null, veh: p.vehicle ? p.vehicle.nid : 0, inv: p.inv.toJSON(), queue: queueToJSON(p) };
    if (p.dead) { pd.dead = 1; pd.by = p.killedBy || ''; pd.inv = new PlayerInv().toJSON(); pd.veh = 0; }
    // your own bag first, then whatever else is lying about, the newest first
    const drops = G.drops.filter(d => !d.inv.empty()).sort((a, b) => (b.death ? 1 : 0) - (a.death ? 1 : 0) || (b.kind === 'bag') - (a.kind === 'bag') || b.t - a.t).slice(0, 40)
      .map(d => ({ x: r2(d.x), y: r2(d.y), z: r2(d.z), kind: d.kind, left: Math.max(30, Math.round(d.t - G.t)), death: d.death ? 1 : 0, corpse: d.corpse, inv: d.inv.items() }));
    let island = null; try { island = Persist.save(); } catch (e) { console.warn('save island', e); }
    const A = G.airdrop, C = A && A.container;
    const airdrop = A ? { x: r2(A.x), z: r2(A.z), ang: r2(A.ang), t: Math.round(A.t), down: A.phase === 'landed' ? 1 : 0, inv: C && C.inv ? C.inv.toJSON() : null } : null;
    const wx = { w: r2(G.weather || 0), target: this.wx ? this.wx.target : 0, t: this.wx ? Math.round(this.wx.t) : 200 };
    const ok = Save.write({ v: VERSION, run: G.run, base: Build.serialize(), player: pd, drops, bots: Bots.serialize(), island, airdrop, wx });
    if (ok) { this.saveBad = false; G.meta.saved = Date.now(); Save.writeMeta(G.meta); }
    else if (!this.saveBad) { this.saveBad = true; G.ui.toast('Your phone refused to save the game (storage is full). Free some space, or this session will be lost.', 'bad'); }
  },
  // ---------------------------------------------------------------- death / respawn
  playerDied(src) {
    const p = G.player; if (p.deathHandled) return; p.deathHandled = true;
    G.run.deaths++; Sfx.lose();
    // everything goes into a loot bag
    const inv = new Inv(40);
    for (const v of [p.inv.belt, p.inv.main]) for (const s of v.items()) inv.addStack(s);
    for (const k of ['helmet', 'armor', 'bag']) if (p.inv.equip[k]) inv.addStack(p.inv.equip[k]);
    for (const s of p.inv.arts) if (s) inv.addStack(s);
    G.deathBag = null;
    if (!inv.empty()) { const bag = Live.dropInv(p.x, p.z, inv, 'bag', 1500, p.y + 0.5); bag.death = true; G.deathBag = bag; if (G.netGuest) G.netWorld.flush(); /* the host has it at once, even if I leave now */ }
    G.buildMode = null; document.body.classList.remove('building');
    const o = src && src.owner, an = n => (/^[aeiou]/i.test(n) ? 'an ' : 'a ') + n;
    const how = { rad: 'radiation', bleed: 'bleeding out', starve: 'starvation', thirst: 'thirst', explosion: 'an explosion', shrapnel: 'shrapnel', nuke: 'a nuclear strike', drown: 'drowning', fall: 'a fall', anomaly: 'an anomaly', cactus: 'a cactus', spikes: 'spikes', crush: 'being crushed', train: 'a train', vehicle: 'a vehicle', poison: 'poison' };
    const by = o === p ? (how[src.kind] ? 'your own ' + how[src.kind].replace(/^an? /, '') : 'yourself') : o && o.name && (o.bot || o.remote !== undefined) ? o.name : o && o.def && o.def.name ? an(o.def.name) : (src && how[src.kind]) || 'the island';
    p.killedBy = by; Swim.reset(p); if (p.zip) { p.zip = null; Infra.showTrolley(false); }
    setTimeout(() => { if (G.player === p && p.dead && G.mode === 'play') G.ui.deathScreen(by); }, 1400); // (not if you already left for the menu)
    this.save();
  },
  respawnOptions() {
    const out = [];
    for (const d of Build.deploys) if (d.owner === 'player' && (d.type === 'sleeping_bag' || d.type === 'bed')) { const cd = Math.max(0, (d.lastSpawn || -999) + DEPLOY[d.type].spawn - G.t); out.push({ d, label: DEPLOY[d.type].name, cd }); }
    return out;
  },
  /** a stretch of beach to wash up on: nobody standing on it, nothing built there, and a clear view ahead */
  beachSpot() {
    let best = null, bs = -1e9;
    for (let i = 0; i < 16; i++) {
      const s = pick(G.W.spawns), c = Math.cos(s.a), n = Math.sin(s.a); let k = Math.random();
      for (const a of G.actors) if (!a.dead && !a.removed && a !== G.player && dist(a.x, a.z, s.x, s.z) < 30) k -= 4;
      for (const b of Bots.list) if (!b.dead && dist(b.x, b.z, s.x, s.z) < 35) k -= 4;
      if (Build.builtOn(s.x, s.z, 1.5)) k -= 8;
      for (const d of [1.5, 3, 4.5, 6]) if (G.phys.overlaps(s.x + c * d, s.z + n * d, 0.7)) k -= 1.5;
      if (k > bs) { bs = k; best = s; }
    }
    return best;
  },
  respawn(bag) {
    Fishing.reset();
    const old = G.player; let x, z, ang = 0;
    if (bag) { x = bag.x + 0.6; z = bag.z; bag.lastSpawn = G.t; }
    else { const sp = this.beachSpot(); x = sp.x; z = sp.z; ang = sp.a; }
    if (old) removeActor(old);
    const inv = new PlayerInv(); inv.belt.add('rock', 1); inv.belt.add('torch', 1);
    G.player = makePlayer(x, z, inv); G.player.ang = G.player.yaw = ang; G.player.food = 60; G.player.water = 60; G.player.hp = 60;
    G.player.queue = old ? old.queue : [];
    this.afterSpawn(true); G.ui.refreshAll(); this.save();
  },
  // ---------------------------------------------------------------- hooks between systems
  hooks() {
    G.onMeleeWorld = meleeWorld;
    G.onBreakContainer = (c, by) => Live.breakContainer(c, by);
    G.onNoise = (x, z, r, src) => { for (const a of G.actors) if (a !== src && !a.dead && a.team !== 'player') hearNoise(a, x, z, r, src); };
    G.onProfile = () => { if (G.player) refreshLook(G.player); Net.profileChanged(); };
    G.onHurt = (a, d, src) => {
      if (a.bot) Bots.onHurt(a, src);
      if (a !== G.player) a.aimK = (a.aimK || 0) * 0.5; // getting hit spoils your aim
      if (a === G.player && src && src.owner && src.owner.remote !== undefined) Net.hurtBy(src.owner, d, src.crit);
      if (a === G.player && src && src.owner && src.owner !== a) { a.lastAttacker = src.owner; a.lastAttackT = G.t; }
      if (a === G.player) {
        if (DRAIN.has(src && src.kind)) { // a slow drain: a dull pulse now and then, not a hit every frame
          if (G.t - (a.drainT ?? -9) > 1.6) { a.drainT = G.t; G.ui.hurtFlash(1, null); Sfx.heart(0.5); }
          return;
        }
        Sfx.hurt(); G.ui.hurtFlash(d, src && src.dir !== undefined ? src.dir : null); if (G.rend) G.rend.shake = Math.max(G.rend.shake, Math.min(0.6, d / 30));
      } else if (src && src.owner && src.owner.remote !== undefined) { alertTo(a, src.owner.x, src.owner.z, src.owner); }
      else if (src && src.owner === G.player) {
        alertTo(a, G.player.x, G.player.z, G.player); if (a.team === 'haven') G.player.hostileT = 90;
        if (G.ui && G.ui.dmgNum) G.ui.dmgNum(a, d, !!src.crit, actorHeight(a) * (src.crit ? 1.0 : 0.85) + 0.75);
      }
    };
    G.onKill = (a, src) => {
      a.dead = true; a.deadT = 0; a.st.aim = false;
      if (src && src.owner === G.player && a !== G.player && G.ui && G.ui.killMarker) G.ui.killMarker();
      if (a.heli) { if (src && src.owner === G.player) { G.run.kills++; G.ui.killFeed('Patrol Gunship'); } return; }
      if (a === G.player) { Net.died(src && src.owner); this.playerDied(src); return; }
      if (src && src.owner && src.owner.remote !== undefined && Net.active) { const nm = (Net.players.get(src.owner.remote) || {}).name || 'A friend'; const t = nm + ' ✕ ' + (a.bot ? a.bot.name : a.name || a.def.name); G.ui.killFeed(t); Net.kf(t); }
      if (a.bot) { if (src && src.owner === G.player) G.run.kills++; Bots.onKill(a, src); return; }
      if (src && src.owner === G.player) { G.run.kills++; G.ui.killFeed(a.def.name); }
      if (a.spawn) a.spawn.deadAt = G.t;
      // loot: animals give an always-drop "corpse" bag (gather with a tool = instant here)
      const tbl = a.def.drop ? LOOT[a.def.drop] : null;
      const inv = new Inv(16);
      if (tbl) rollInto(inv, tbl, 0);
      if (a.gun && a.kind === 'human' && chance(a.boss ? 1 : 0.22)) inv.add(a.gun.id, 1, a.gun.att ? { ammo: 0, att: { ...a.gun.att } } : { ammo: 0 }); // with whatever attachments it carried
      if (a.gun && a.kind === 'human' && chance(0.5)) { const W = WEAPONS[a.gun.id] && !WEAPONS[a.gun.id].rocket ? WEAPONS[a.gun.id].ammo : null; if (W) inv.add(W, randi(4, 12)); }
      if (!inv.empty()) setTimeout(() => { const b = Live.dropInv(a.x, a.z, inv, a.kind === 'animal' ? 'item' : 'bag', 400, a.y + 0.5); b.corpse = a.def.name; }, 600);
      setTimeout(() => removeActor(a), 25000);
      if (a.def.boss && G.ui) G.ui.toast(a.def.name + ' is dead!', 'good');
    };
    G.onDeployDestroyed = d => {
      if (d.type === 'tc' && d.owner === 'player') { G.ui.toast('Your Tool Cupboard was destroyed! The land is unclaimed and your base will decay until you place a new one.', 'bad'); }
      Cooking.refund(d); if (d.inv && !d.inv.empty()) Live.dropInv(d.x, d.z, d.inv, 'bag', 900, (d.y ?? 0) + 0.5);
    };
    G.onSupplySignal = (x, z) => { if (G.netGuest) { if (G.net) G.net.send({ t: 'asig', x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 }); return; } this.callAirdrop(x, z); };
    G.onNetAirdrop = (x, z, ang) => { if (!G.airdrop || G.airdrop.phase === 'landed') this.callAirdrop(x, z, ang); };
    G.onContainerLooted = (c, by) => { if (by === G.player) { G.run.looted++; if (c.def.breakable && G.tut) G.tut.event('barrel'); } };
    G.onGive = (id, n) => { if (['wood', 'stone', 'metal_ore', 'sulfur_ore'].includes(id)) G.run.gathered += n; if (G.tut) G.tut.event('give', id, n); };
    G.onBuilt = (type, r) => { G.run.built++; if (G.tut) G.tut.event('build', type); if (type === 'tc') G.ui.toast('Land claimed. Keep the cupboard stocked to pay upkeep and stop decay.', 'good'); };
    G.onCraft = id => { if (G.tut) G.tut.event('craft', id); };
    G.onGather = (k, t) => { if (G.tut) G.tut.event('gather', k, t); };
    G.onPlayerHit = (a, crit) => G.ui.hitMarker(crit);
    G.onVault = () => { if (G.tut) G.tut.event('vault'); };
    G.onExplosionWorld = () => { };
  },
  // ---------------------------------------------------------------- time, events
  updateTime(dt) {
    const prev = G.clock;
    const nightNow = G.clock > NIGHT_START + 0.01 || G.clock < NIGHT_END - 0.01;
    G.clock += dt / DAY_LEN * (nightNow ? 2 : 1);
    if (G.clock >= 1) { G.clock -= 1; }
    const crossed = (a) => (prev < a && G.clock >= a) || (prev > G.clock && (prev < a || G.clock >= a) && a < G.clock + 1 && (prev < a || G.clock >= a) && false);
    // dawn
    if (prev < 0.25 && G.clock >= 0.25) this.dawn();
    // dusk
    if (prev < NIGHT_START && G.clock >= NIGHT_START) Sfx.startAmbient('night');
    // airdrop roughly once per day
    if (!G.netGuest && prev < G.run.airdropAt && G.clock >= G.run.airdropAt && G.day >= 2) this.callAirdrop();
    if (!G.netGuest && G.run.heliAt && prev < G.run.heliAt && G.clock >= G.run.heliAt && G.day >= 3) spawnHeli();
    if (!G.netGuest && G.run.cargoAt && prev < G.run.cargoAt && G.clock >= G.run.cargoAt) Cargo.start();
    if (!G.netGuest && G.run.dropAt && prev < G.run.dropAt && G.clock >= G.run.dropAt) Events.startDrop();
    if (!G.netGuest && G.run.apcAt && prev < G.run.apcAt && G.clock >= G.run.apcAt) Events.startApc();
    void crossed;
  },
  dawn() {
    G.day++; G.run.day = G.day; G.run.airdropAt = rand(0.32, 0.68); G.run.heliAt = G.day >= 3 && chance(0.65) ? rand(0.3, 0.72) : 0;
    G.run.cargoAt = G.day === 2 || (G.day > 2 && chance(0.55)) ? rand(0.3, 0.6) : 0; // the cargo ship: day 2, then most days
    G.run.dropAt = G.day >= 3 && chance(0.33) ? rand(0.3, 0.7) : 0;  // a locked crate flown in to a monument: now and then from day 3
    G.run.apcAt = G.day >= 4 && chance(0.25) ? rand(0.28, 0.66) : 0; // the armoured patrol on the ring road: rarer, from day 4
    if (!G.netGuest) Build.dawn();
    Sfx.startAmbient('day');
    G.ui.toast('Day ' + G.day, 'good');
    this.save();
  },
  callAirdrop(x, z, ang0) {
    if (G.netGuest && ang0 === undefined) return; // guests get the host's plane
    if (x === undefined) { // random spot on land away from the base
      for (let k = 0; k < 40; k++) { const tx = rand(120, WORLD - 120), tz = rand(120, WORLD - 120); if (G.W.walkable(tx, tz) && !G.W.isWater(tx, tz) && G.W.height(tx, tz) > 0.5 && !G.phys.overlaps(tx, tz, 2)) { x = tx; z = tz; break; } }
      if (x === undefined) return;
    }
    if (G.airdrop && G.airdrop.phase !== 'landed') { if (!G.netGuest) this.dropQ.push([x, z]); return; } // one plane at a time: the next one comes when this crate is down
    if (G.airdrop) this.leaveAirdrop();
    const ang = ang0 ?? rand(0, 6.28); const sx = x - Math.cos(ang) * 600, sz = z - Math.sin(ang) * 600;
    if (G.net && G.net.role === 'host') G.net.broadcast({ t: 'adrop', x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, ang: Math.round(ang * 1000) / 1000 });
    let plane = null; try { plane = G.models && G.models.makePlane ? G.models.makePlane() : null; } catch (e) { plane = null; }
    if (!plane) { plane = new THREE.Group(); M.add(plane, M.box(14, 2, 2), M.mat('#6a7068'), 0, 0, 0); M.add(plane, M.box(3, 0.4, 20), M.mat('#6a7068'), 0, 0, 0); }
    plane.position.set(sx, 70, sz); plane.rotation.y = -ang; G.scene.add(plane);
    G.airdrop = { x, z, ang, plane, px: sx, pz: sz, phase: 'fly', crate: null, t: 0 };
    Sfx.plane(); G.ui.toast('A cargo plane is inbound — airdrop incoming!', 'good');
  },
  /** a drop that was under way when the game was saved: still down where it landed, or the plane comes over again */
  restoreAirdrop(s) {
    if (!s.down) { this.callAirdrop(s.x, s.z, s.ang); return; }
    const c = Live.addContainer({ type: 'airdrop', x: s.x, z: s.z, ry: 0 }); if (!c) return; if (s.inv) c.inv = Inv.from(s.inv, 12);
    G.lights.push({ x: s.x, y: G.W.height(s.x, s.z) + 1.5, z: s.z, color: '#ff4040', intensity: 1.6, range: 8, airdrop: true });
    G.airdrop = { x: s.x, z: s.z, ang: s.ang, plane: null, px: s.x, pz: s.z, phase: 'landed', crate: null, container: c, t: s.t || 0 };
  },
  updateAirdrop(dt) {
    const A = G.airdrop; if (!A) return;
    A.t += dt;
    if (A.plane) {
      A.px += Math.cos(A.ang) * 55 * dt; A.pz += Math.sin(A.ang) * 55 * dt; A.plane.position.set(A.px, 70, A.pz);
      if (A.phase === 'fly' && dist(A.px, A.pz, A.x, A.z) < 4) {
        A.phase = 'drop'; A.cy = 66;
        let crate = null, chute = null; try { crate = G.models.makeAirdrop(); chute = G.models.makeParachute(); } catch (e) { }
        if (!crate) { crate = new THREE.Group(); M.add(crate, M.box(1.4, 1.2, 1.4), M.surf('blue_paint'), 0, 0.6, 0); }
        if (!chute) { chute = new THREE.Group(); M.add(chute, M.sphere(3, 10, 6), M.mat('#c8c0a0', { side: 'double' }), 0, 6, 0).scale.y = 0.4; }
        A.crate = crate; A.chute = chute; G.scene.add(crate, chute);
      }
      if (dist(A.px, A.pz, A.x, A.z) > 700) { G.scene.remove(A.plane); A.plane = null; }
    }
    if (A.phase === 'drop') {
      const gy = G.W.height(A.x, A.z); A.cy = Math.max(gy, A.cy - dt * 7);
      A.crate.position.set(A.x, A.cy, A.z); A.chute.position.set(A.x, A.cy + 1.2, A.z); A.chute.rotation.y += dt * 0.3;
      if (A.cy <= gy + 0.01) {
        A.phase = 'landed'; G.scene.remove(A.crate, A.chute);
        // guests get the crate itself from the host, with the host's id
        const c = G.netGuest ? G.netWorld.takeCrate() : Live.addContainer({ type: 'airdrop', x: A.x, z: A.z, ry: 0 }); A.container = c;
        if (c && G.net && G.net.role === 'host') G.net.broadcast({ t: 'cadd', c: [c.id, c.type, Math.round(c.x * 100) / 100, Math.round((c.y ?? c.mesh.position.y) * 100) / 100, Math.round(c.z * 100) / 100, c.ry || 0] });
        G.lights.push({ x: A.x, y: gy + 1.5, z: A.z, color: '#ff4040', intensity: 1.6, range: 8, airdrop: true });
        G.ui.toast('The airdrop has landed!', 'good');
        // scavengers go for it too (the host's — guests see them streamed)
        if (!G.netGuest) for (let i = 0; i < randi(2, 3); i++) { const a = rand(0, 6.28); const b = spawnActor(G.day > 4 ? 'bandit' : 'scav', A.x + Math.cos(a) * 45, A.z + Math.sin(a) * 45); b.roamer = true; b.ai.state = 'alert'; b.ai.lastSeen = { x: A.x, z: A.z, t: G.t }; b.ai.t = 60; }
      }
    }
    if (A.phase === 'landed') {
      if (G.fx && A.container && !A.container.gone && (!A.container.inv || !A.container.inv.empty())) G.fx.smoke(A.x, G.W.height(A.x, A.z) + 1, A.z, '#d04040', dt);
      if (A.t > 900 || (A.container && A.container.inv && A.container.inv.empty())) this.leaveAirdrop();
      if (this.dropQ.length && (!A.waitT || (A.waitT -= dt) <= 0)) { const [x, z] = this.dropQ.shift(); this.callAirdrop(x, z); }
    } else if (this.dropQ.length) A.waitT = 6;
  },
  dropQ: [], // supply signals thrown while a plane was already on its way
  /** the drop is over (or a new one is coming): no smoke, no marker; the crate itself goes once nobody's near it */
  leaveAirdrop() {
    const A = G.airdrop; if (!A) return; G.airdrop = null; G.lights = G.lights.filter(l => !l.airdrop);
    if (A.plane) G.scene.remove(A.plane);
    if (A.container && !G.netGuest) this.oldDrops.push({ c: A.container, at: G.t + 90 });
  },
  oldDrops: [],
  tidyDrops() {
    for (let i = this.oldDrops.length - 1; i >= 0; i--) {
      const { c, at } = this.oldDrops[i], k = G.containers.indexOf(c); if (k < 0) { this.oldDrops.splice(i, 1); continue; }
      const empty = c.gone || (c.inv && c.inv.empty()); if (G.t < (empty ? at : at + 600) || Net.anchors().some(q => q && dist(q.x, q.z, c.x, c.z) < 45)) continue;
      this.oldDrops.splice(i, 1); G.containers.splice(k, 1); if (c.mesh) c.mesh.removeFromParent(); if (c.col) G.phys.remove(c.col);
      if (G.net && G.net.role === 'host') G.net.broadcast({ t: 'crem', ids: [c.id] });
    }
  },
  // ---------------------------------------------------------------- frame
  frame(t) {
    const dt = Math.min(0.05, (t - this.last) / 1000 || 0.016); this.last = t;
    try {
      if (G.mode === 'play' && (!G.paused || Net.active)) this.update(dt);
      else if (G.mode === 'menu') this.menuScene(dt);
      try { this.audioTick(dt); } catch (e) { if (!this._audErr) { this._audErr = true; console.warn('audio', e); } }
      if (G.ui) G.ui.tick(dt);
      this.renderFrame(dt);
    } catch (e) { console.error(e); if (!this._errShown) { this._errShown = true; G.ui && G.ui.toast('Error: ' + e.message, 'bad'); } }
    Input.endFrame();
    requestAnimationFrame(tt => this.frame(tt));
  },
  update(dt) {
    G.t += dt; const p = G.player;
    // building a character costs a few ms: at most one a frame (queued spawns first), so groups appear over a few frames
    G.spawnBudget = 1; G.spawnQ = G.spawnQ || [];
    if (G.spawnQ.length) { G.spawnBudget = 0; const f = G.spawnQ.shift(); try { f(); } catch (e) { console.warn('spawn', e); } }
    this.updateTime(dt);
    this.updateWeather(dt);
    const env = G.rend.setTime(G.clock, G.weather || 0); G.night = env.night;
    // player
    if (G.train) G.train.update(dt);
    if (G.vehicles) G.vehicles.update(dt);
    Cargo.update(dt);
    Events.update(dt);
    try { Bunker.update(dt); } catch (e) { if (!this._bkErr) { this._bkErr = true; console.error('bunker', e); } }
    if (G.objTicks && G.player) { const t = G.t; for (const o of G.objTicks) if ((o.x - G.player.x) ** 2 + (o.z - G.player.z) ** 2 < 70 * 70) try { o.fn(t); } catch (e) { } }
    if (!p.dead) updatePlayer(p, dt); else p.deadT += dt;
    if (!p.dead) updateCrafting(p, dt); // (the queue waits for you to wake up: what it makes would be lost)
    // interaction
    G.interact = p.dead || G.buildMode ? null : findInteract(p);
    if (!p.dead && !G.uiBlock) {
      if (Input.pressed.interact && G.interact) doInteract(p, G.interact);
      else if (Input.held.interact && G.interact && G.interact.hold) doInteract(p, G.interact);
    }
    // actors
    Net.tick(dt);
    if (p.ride && G.vehicles) { if (p.dead) G.vehicles.leaveSeat(p, true); else G.vehicles.seatCarry(p); } // after friends' vehicles moved this frame
    if (!G.netGuest) Bots.update(dt);
    const anchors = Net.anchors();
    for (const a of G.actors) {
      if (a.remote !== undefined || a.mirror !== undefined) { if (a.dead) a.deadT += dt; continue; } // other players / the host's creatures: moved by the network
      if (a.heli) { updateHeli(a, dt); continue; }
      if (a.evUpdate) { a.evUpdate(dt); continue; } // event vehicles (the armoured patrol) drive themselves
      if (a === p || a.bot) { if (a.dead) a.deadT += dt; continue; }
      if (a.dead) { a.deadT += dt; continue; }
      let d2 = (a.x - p.x) ** 2 + (a.z - p.z) ** 2;
      for (let i = 1; i < anchors.length; i++) d2 = Math.min(d2, (a.x - anchors[i].x) ** 2 + (a.z - anchors[i].z) ** 2);
      if (d2 > 160 * 160 && !a.def.raider) continue; // frozen when far
      updateAI(a, dt);
      if (d2 < 30 * 30 && a.speedNow > 0.6 && a.kind !== 'vehicle') { a.stepAcc = (a.stepAcc || 0) + a.speedNow * dt; if (a.stepAcc > (a.kind === 'animal' ? 1.1 : 1.6)) { a.stepAcc = 0; Sfx.stepAt(a.x, a.z, 'grass'); } }
    }
    updateProjectiles(dt); updateThrowns(dt); updateDoors(dt);
    if (!G.netGuest) { Build.tick(dt); updateTurrets(dt); this.updateTraps(dt); Recycler.tick(dt); } // recyclers run on the host, near or far
    Live.update(dt);
    Home.frame(dt); // power indicators + cables, crops, cooking pots, the wiring bar
    Recycler.frame(dt); // recycler lamps, flywheels, hum
    this.updateAirdrop(dt); if ((this.tidyT = (this.tidyT || 0) - dt) <= 0) { this.tidyT = 5; if (!G.netGuest) this.tidyDrops(); }
    // anomalies hurt + give artifacts
    for (const an of G.anomalies) {
      const d = dist(p.x, p.z, an.x, an.z);
      if (d < 1.6 && an.cd <= 0 && !p.dead) { an.cd = 1.2; hurt(p, an.kind === 'burner' ? 14 : an.kind === 'electro' ? 18 : 10, { kind: 'anomaly' }); if (G.fx) G.fx.explosion(an.x, G.W.height(an.x, an.z) + 0.5, an.z, 1.4); }
      if (an.art && d < 2.2 && !p.dead) { const left = p.inv.add(an.art, 1); if (!left) { G.ui.toast('Found ' + ITEMS[an.art].name + '!', 'good'); Sfx.win(); an.art = null; an.artAt = 0; } }
    }
    // autosave
    this.saveT = (this.saveT || 0) + dt; if (this.saveT > 25) { this.saveT = 0; this.save(); }
    // tutorial
    if (G.tut) G.tut.tick(dt);
  },
  /** music mood + the ambience bed (+ a heartbeat when you're nearly dead) */
  audioTick(dt) {
    if (!Sfx.ctx) return; Music.ensure();
    const p = G.player, play = G.mode === 'play' && p;
    this.audT = (this.audT || 0) - dt;
    if (this.audT <= 0) {
      this.audT = 0.4;
      if (!play) { Music.set(G.mode === 'menu' ? 'menu' : 'none'); this.ambSt = { on: true, wind: 0.15, birds: true }; }
      else {
        let mood = 'none';
        if (!p.dead) {
          let threat = 0;
          for (const a of G.actors) {
            if (a.dead || a === p || a.remote !== undefined || !a.ai) continue;
            const st = a.ai.state; if ((st === 'engage' || st === 'chase' || st === 'siege') && a.ai.target === p && (a.x - p.x) ** 2 + (a.z - p.z) ** 2 < 85 * 85) threat++;
          }
          if (G.t - (p.combatT ?? -99) < 7) threat++;
          if (threat) this.combatHold = G.t + 7;
          const danger = G.monuments.find(m => m.def && !m.def.safe && (m.def.tier || 0) >= 2 && (m.x - p.x) ** 2 + (m.z - p.z) ** 2 < (m.size * 0.95) ** 2);
          if (G.raid) mood = 'raid';
          else if (G.t < (this.combatHold || 0)) mood = 'combat';
          else if (p.inSafe) mood = 'safe';
          else if (danger) mood = 'danger';
          else mood = (G.night || 0) > 0.55 ? 'night' : 'day';
        }
        Music.set(mood);
        // what the world sounds like here
        const W = G.W, b = W.biomeAt(p.x, p.z), h = W.height(p.x, p.z);
        let sea = 0; for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; if (W.height(p.x + Math.cos(a) * 45, p.z + Math.sin(a) * 45) < -1.2) sea++; }
        const cave = G.monuments.some(m => (m.type === 'cave' || m.type === 'deepcave') && (m.x - p.x) ** 2 + (m.z - p.z) ** 2 < (m.size * 0.42) ** 2) ? 1 : 0;
        const wet = clamp(((G.weather || 0) - 0.15) / 0.7, 0, 1);
        this.ambSt = { on: !p.dead, night: clamp(((G.night || 0) - 0.4) / 0.4, 0, 1), rain: wet, snow: b === 5 ? 1 : 0, wind: (G.weather || 0) * 0.8 + (b === 5 ? 0.3 : 0), coast: clamp(sea / 3, 0, 1), cave, alt: clamp((Math.max(h, p.y) - 14) / 40, 0, 1), birds: b === 2 || b === 3 || b === 0 };
      }
    }
    Sfx.ambience(dt, this.ambSt || {});
    if (play && !p.dead && p.hp < p.maxhp * 0.28) { this.hbT = (this.hbT || 0) - dt; if (this.hbT <= 0) { this.hbT = 0.7 + p.hp / p.maxhp * 1.4; Sfx.heart(0.6 + (1 - p.hp / (p.maxhp * 0.28)) * 0.5); } }
  },
  updateWeather(dt) {
    const W = this.wx || (this.wx = { target: 0, t: rand(200, 400) });
    if (G.netGuest) { const wet = W.target > 0.1; if (wet && W.wet === false) G.ui.toast('It starts to rain…'); W.wet = wet; } // the host's weather
    else if ((W.t -= dt) <= 0) { const raining = W.target > 0; W.target = raining ? 0 : rand(0.5, 1); W.t = raining ? rand(300, 600) : rand(90, 200); if (!raining) G.ui.toast('It starts to rain…'); }
    G.weather = (G.weather || 0) + Math.sign(W.target - (G.weather || 0)) * Math.min(Math.abs(W.target - (G.weather || 0)), dt * 0.05);
  },
  updateTraps(dt) {
    for (const d of Build.deploys) {
      const T = DEPLOY[d.type].trap; if (!T || d.owner !== 'player') continue;
      for (const a of G.actors) {
        if (a.dead || a.team === 'player' || a.team === 'haven' || (a.kind === 'animal' && a.def.flee)) continue;
        const dd = dist(a.x, a.z, d.x, d.z);
        if (T === 'mine' && dd < 0.9) { explode(d.x, d.z, { r: 3.2, dmg: 90, struct: 20 }, G.player, 'player', (d.y ?? Build.floorY(d.x, d.z, a.y)) + 0.3); Build.removeDeploy(d); break; }
        if (T === 'spikes' && dd < 1.7) { a.slowT = 0.6; if ((d.cd = (d.cd || 0) - dt) <= 0) { d.cd = 0.8; hurt(a, 9, { kind: 'spikes', bleed: 0.3 }); Build.damageDeploy(d, 5); } }
      }
    }
  },
  menuScene(dt) {
    if (!G.W) return;
    this.menuT = (this.menuT || 0) + dt;
    // a slow, low flyover around the island
    const a = this.menuT * 0.022 + 0.6, R0 = 210 + Math.sin(this.menuT * 0.05) * 50;
    const cx = WORLD / 2 + Math.cos(a) * R0 * 1.4, cz = WORLD / 2 + Math.sin(a) * R0 * 1.4;
    const y = Math.max(G.W.height(cx, cz), 0) + 16 + Math.sin(this.menuT * 0.1) * 4;
    G.rend.setTime(0.33 + Math.sin(this.menuT * 0.015) * 0.08, 0); G.night = 0;
    G.rend.setFP(cx, y, cz, a + Math.PI / 2 + 0.35, -0.2, 0, dt);
    if (G.vm) G.vm.hidden = true;
    this.updateEnv(dt);
  },
  /** sky, grass, water, vegetation LOD around the camera */
  updateEnv(dt) {
    const cam = G.rend.camera.position;
    this.envT = (this.envT || 0) + dt;
    if (G.grass) G.grass.update(cam.x, cam.z, this.envT, G.night || 0);
    if (G.precip) {
      const sheltered = Build.isInside(cam.x, cam.z) || G.rooms.some(r => r.roof !== null && cam.x > r.x0 && cam.x < r.x1 && cam.z > r.z0 && cam.z < r.z1);
      G.precip.update(dt, cam, G.weather || 0, G.W && G.W.biomeAt(cam.x, cam.z) === 5, sheltered, (G.night || 0) > 0.5);
    }
    if (G.water) G.water.update(this.envT, G.rend.sunDir, G.rend.scene.fog.color, G.night || 0, G.rend.sky);
    if (G.lampGlow) { G.rend.r.getDrawingBufferSize(_buf); G.lampGlow.update(G.night || 0, G.rend.camera, _buf.y, G.rend.scene.fog.far); }
    else if (G.terrain && G.terrain.seaTex) { G.terrain.seaTex.offset.x += dt * 0.01; G.terrain.seaTex.offset.y += dt * 0.006; }
    this.lodT = (this.lodT || 0) - dt;
    if (this.lodT <= 0) {
      this.lodT = 0.3; const fogFar = G.rend.scene.fog.far, k = G.rend.level === 'low' ? 0.75 : G.rend.level === 'high' ? 1.2 : 1;
      if (Live.veg && Live.veg.updateLOD) Live.veg.updateLOD(cam.x, cam.z, fogFar, k);
      if (G.cull) G.cull.update(cam.x, cam.z, k);
    }
  },
  // ---------------------------------------------------------------- render (first person)
  renderFrame(dt) {
    const p = G.player; const R = G.rend;
    if (G.mode === 'play' && p) {
      // ---- camera at the eyes
      // landing: the view dips quickly and eases back up, deeper the harder you came down
      const lu = 1 - (p.landT || 0), ldip = p.landT > 0 ? (lu < 0.18 ? lu / 0.18 : (1 - (lu - 0.18) / 0.82) ** 2) * 0.085 * (p.landK || 0.6) : 0;
      let eye = p.eye + (p.airY || 0) - ldip, roll = 0;
      const veh = p.vehicle;
      this.bobT = (this.bobT || 0) + dt * (p.speedNow > 0.3 && !(p.airY > 0) && !veh ? p.speedNow * 1.9 : 0);
      const bobA = veh ? 0 : Math.min(1, p.speedNow / 4.5) * (p.ads > 0.5 ? 0.25 : 1);
      eye += Math.abs(Math.sin(this.bobT)) * 0.045 * bobA; roll = Math.sin(this.bobT) * 0.006 * bobA;
      if (p.dead) { const k = Math.min(1, p.deadT * 1.6); eye = 1.6 - k * 1.35; roll = k * 0.7; }
      if (p.st.flinch > 0) roll += Math.sin(G.t * 40) * p.st.flinch * 0.01;
      const s = p.inv && p.inv.belt.slots[p.sel];
      const adsK = adsFovK(s, R.baseFov); R.minFov = s && s.att && s.att.sight ? 4 : 0; // iron sights, the hunting scope, or a sight attachment's real zoom
      R.fovK += ((1 - p.ads * (1 - adsK) + (p.sprinting ? 0.07 : 0)) - R.fovK) * Math.min(1, dt * (p.ads > 0 ? 12 : 6)); R.applyFov();
      if (veh) { roll += veh.roll * (veh.boat ? -0.55 : veh.kind === 'heli' ? 0.3 : 0.55); if (veh.kind === 'buggy' && Math.abs(veh.speed) > 2) roll += (Math.random() - 0.5) * 0.004 * Math.min(1, Math.abs(veh.speed) / 15); }
      R.setFP(p.x, p.y + eye, p.z, p.yaw, p.pitch + (veh ? veh.pitch * (veh.kind === 'heli' ? 0.3 : 0.6) : 0), roll, dt);
      R.camera.updateMatrixWorld();
      // ---- actors (our own body is never drawn in first person)
      const cx = p.x, cz = p.z;
      for (const a of G.actors) syncRig(a, dt, a !== p && (a.x - cx) ** 2 + (a.z - cz) ** 2 < 115 * 115);
      if (p.rig) p.rig.root.visible = false;
      // ---- lights
      const src = []; const night = G.night;
      // indoors at night the sky and the moon don't reach you: dim them, so a lit room reads as lit (and a dark one as dark)
      const inside = night > 0.05 && !p.dead && !veh && Build.isInside(p.x, p.z, p.y) ? 1 : 0;
      this.inK = (this.inK || 0) + (inside - (this.inK || 0)) * Math.min(1, dt * 2.5);
      if (this.inK > 0.01) { const k = this.inK * night; R.hemi.intensity *= 1 - 0.55 * k; R.sun.intensity *= 1 - 0.8 * k; }
      if (night > 0.05) {
        for (const l of G.lights) if ((!l.night || night > 0.3) && (l.x - cx) ** 2 + (l.z - cz) ** 2 < 6400) src.push({ x: l.x, y: l.y, z: l.z, color: l.color, intensity: l.intensity * night * (l.mon ? 4.2 : 1.4), range: l.range * (l.mon ? 1.15 : 1), decay: l.mon ? 1.25 : undefined }); // (only lamps the pool can reach: the island has hundreds. Monument lamps hang high: bright enough to pool on the ground)
        for (const d of Build.deploys) { const D = DEPLOY[d.type], L = D.light; if (!L || !isLit(d)) continue; // powered lights only when powered (power.js isLit)
          const col = D.lightCol || (d.type === 'floodlight' ? '#fff2d0' : '#ffa050'), fl = 0.95 + Math.random() * 0.05, nk = Math.max(0.35, night);
          if (d.type === 'floodlight') { // the light lands where the beam does: a strong pool out in front, and a little at the lamp
            const c = Math.cos(d.ry || 0), sn = Math.sin(d.ry || 0);
            src.push({ x: d.x + c * 4.2, y: d.y + 2.6, z: d.z + sn * 4.2, color: col, intensity: 9 * fl * nk, range: 17, decay: 1.1 });
          } else if (D.elec) { // ceiling lights: a bright pool under them, falling off toward the walls
            // upstairs, stop short of the floor below (point lights shine through floors): the glow belongs to the floor under the lamp
            if (!(d._gapT > G.t)) { d._gapT = G.t + 3; const raised = d.y - Build.floorY(d.x, d.z); d._gap = raised > 1 ? Math.min(raised, 2.8) : 99; }
            const ly = D.lightY ?? 1.2;
            src.push({ x: d.x, y: d.y + ly, z: d.z, color: col, intensity: (D.lightK || 2.2) * (d._gap < 99 ? 2.3 : 2.0) * fl * nk, range: Math.min(L * 1.05, ly + d._gap - 0.3), decay: 1.25 });
          }
          else src.push({ x: d.x, y: d.y + (D.lightY ?? 1.2), z: d.z, color: col, intensity: (D.lightK || 2.2) * fl * nk, range: L * 1.2 });
        }
      } else for (const d of Build.deploys) { if (DEPLOY[d.type].oven && d.state.lit) src.push({ x: d.x, y: d.y + 0.8, z: d.z, color: '#ffa050', intensity: 1.2, range: 5 }); }
      for (const d of Build.deploys) if (DEPLOY[d.type].oven && d.state.lit && G.fx && (d.x - cx) ** 2 + (d.z - cz) ** 2 < 2500) G.fx.fire(d.x, d.y + (d.type === 'furnace' ? 1.4 : 0.25), d.z, d.type === 'furnace' ? 0.5 : 1);
      if (G.fx) for (const l of G.fx.lights) src.push(l);
      if (night > 0.3) for (const a of G.actors) if (a !== p && !a.dead && a.held === 'torch' && (a.x - cx) ** 2 + (a.z - cz) ** 2 < 60 * 60) { src.push({ x: a.x + Math.cos(a.ang) * 0.4, y: a.y + 1.9, z: a.z + Math.sin(a.ang) * 0.4, color: '#ffa850', intensity: 2.6 * (0.9 + Math.random() * 0.1), range: 11 }); if (G.fx && Math.random() < 0.3) G.fx.fire(a.x + Math.cos(a.ang) * 0.4, a.y + 1.9, a.z + Math.sin(a.ang) * 0.4, 0.3); }
      const cam = R.camera.position;
      if (!p.dead) {
        if (p.lightOn) src.unshift({ x: cam.x + Math.cos(p.yaw) * 0.5 - Math.sin(p.yaw) * 0.3, y: cam.y - 0.1, z: cam.z + Math.sin(p.yaw) * 0.5 + Math.cos(p.yaw) * 0.3, color: '#ffb060', intensity: 3.2 * (0.9 + Math.random() * 0.1), range: 14 });
        else if (night > 0.4) src.unshift({ x: cam.x, y: cam.y + 1, z: cam.z, color: '#9ab0e0', intensity: 1.2 * night * (1 - 0.5 * this.inK), range: 9 }); // (dimmer indoors: a dark room stays dark-ish, a lit one is lit by its lights)
      }
      G.lightSources = src; R.assignLights(src);
      // gun flashlight from the eyes at night (a Weapon Flashlight attachment: brighter, longer, on from dusk)
      const gl = !p.dead ? gunLight(s, night) : null;
      if (gl) {
        const f = R.forward(_fwd); R.spot.intensity = gl.i; R.spot.distance = gl.d; R.spot.angle = gl.a; R.spot.penumbra = gl.pen; R.spot.position.set(cam.x + f.x * 0.3, cam.y - 0.15, cam.z + f.z * 0.3);
        R.spot.target.position.set(cam.x + f.x * 12, cam.y + f.y * 12, cam.z + f.z * 12);
      } else R.spot.intensity = 0;
      // ---- first-person viewmodel
      if (G.vm) {
        G.vm.hidden = p.dead || !!p.vehicle || !!p.swim || G.uiBlock && G.ui && G.ui.sheetOpen;
        const want = G.buildMode ? (G.buildMode.hammer ? 'hammer' : 'buildplan') : s && ITEMS[s.id] && ['gun', 'melee', 'throw', 'med', 'food', 'drink'].includes(ITEMS[s.id].cat) ? s.id : null;
        const useId = p.useT >= 0 ? p.useItem : null;
        const show = useId || want;
        if (this.vmItem !== show) { this.vmItem = show; try { G.vm.setItem(show); } catch (e) { } }
        try {
          G.vm.setLighting({ hemiSky: R.hemi.color, hemiGround: R.hemi.groundColor, hemiIntensity: R.hemi.intensity, sunDir: R.sunDir, sunColor: R.sun.color, sunIntensity: R.sun.intensity, extra: p.lightOn ? [{ color: '#ffb060', intensity: 2.2 }] : night > 0.45 && R.spot.intensity > 0 ? [{ color: '#fff4dc', intensity: 0.8 }] : [] });
          G.vm.update(dt, { spin: p.spinA || 0, speed: p.speedNow, sprint: p.sprinting, crouch: p.crouch, air: p.airY > 0, ads: p.ads, lookDX: p.lookDX || 0, lookDY: p.lookDY || 0, fire: p.vmFire || 0, recoil: p.st.recoil || 0, reload: p.st.reload ?? -1, swing: p.st.swing ?? -1, throw: p.st.throw ?? -1, use: p.st.use ?? -1, hammer: G.buildMode && this.hammerT > 0 ? 1 - this.hammerT : -1, night, empty: s && WEAPONS[s.id] ? (s.ammo || 0) <= 0 : false, aimThrow: !!p.throwAim, fov: R.camera.fov });
          G.vm.muzzleView(_mz); _mz.applyMatrix4(R.camera.matrixWorld); G.vmMuzzle = G.vmMuzzle || { x: 0, y: 0, z: 0 }; G.vmMuzzle.x = _mz.x; G.vmMuzzle.y = _mz.y; G.vmMuzzle.z = _mz.z;
        } catch (e) { if (!this._vmErr) { this._vmErr = true; console.warn('viewmodel', e); } }
        if (this.hammerT > 0) this.hammerT -= dt * 3;
      }
      // ambience
      Sfx.listener = p;
      this.updateEnv(dt);
    }
    if (G.fx) G.fx.update(dt, R.camera);
    if (G.ui) G.ui.preRender(dt);
    R.render();
  },
};
const _fwd = new THREE.Vector3(), _mz = new THREE.Vector3(), _buf = new THREE.Vector2();
void ENEMIES; void MONUMENTS; void fmtTime; void syncRig;
