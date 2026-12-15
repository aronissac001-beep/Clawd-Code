// The 3D world: renderer, table, board, tokens, dice, buildings and effects.
// Renders on demand: the loop sleeps when nothing is moving or the tab is hidden.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GameState, SpeedFace } from '../engine/types';
import { CameraRig } from './camera';
import { Dice } from './dice';
import { Coins, Confetti, DeedFlight, Dust, Glow } from './fx';
import { BOARD_TOP, C, H, S, W, tileLocal, tokenSpot } from './layout';
import { City } from './city';
import { JailBars, OwnerMarkers } from './pieces';
import { canvasTexture, drawBlob, drawBoard, drawTable } from './textures';
import { Token, buildTokenModel } from './tokens';
import { ease, stepTweens, tween, tweensActive } from './tween';

export interface WorldStats { fps: number; calls: number; triangles: number; textures: number }

/** Merge a group's meshes into one mesh per material (fewer draw calls per token). */
function mergeByMaterial(group: THREE.Object3D): THREE.Group {
  group.updateMatrixWorld(true);
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    const geo = g.index ? g.toNonIndexed() : g;
    const mat = m.material as THREE.Material;
    if (!buckets.has(mat)) buckets.set(mat, []);
    buckets.get(mat)!.push(geo);
  });
  const out = new THREE.Group();
  for (const [mat, geos] of buckets) {
    const merged = mergeGeometries(geos);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    out.add(mesh);
  }
  return out;
}

export class World {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  rig: CameraRig;
  dice!: Dice;
  tokens: Token[] = [];
  buildings!: City;
  landGlow!: Glow;
  /** Ambient city life (cars, trees, water...). Off = fully static between animations. */
  ambient = localStorage.getItem('rentopia:ambient') !== '0';
  private inGame = false;
  private tick30 = false;
  private slowAvg = 33;
  private slowFrames = 0;
  markers!: OwnerMarkers;
  bars!: JailBars;
  dust!: Dust;
  coins!: Coins;
  glow!: Glow;
  confetti!: Confetti;
  deed!: DeedFlight;
  private shadowTex: THREE.Texture;
  private boardPlane!: THREE.Mesh;
  private podium: THREE.Group | null = null;
  private raf = 0;
  private last = 0;
  private idleFrames = 0;
  private frames = 0;
  private fpsT = 0;
  stats: WorldStats = { fps: 0, calls: 0, triangles: 0, textures: 0 };
  onTileTap: ((tile: number) => void) | null = null;
  hidden = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 120);
    this.scene.add(this.camera);
    this.scene.background = new THREE.Color('#160e0b');
    this.scene.fog = new THREE.Fog('#160e0b', 34, 75);
    this.rig = new CameraRig(this.camera, canvas);
    this.rig.onTap = (x, y) => this.tap(x, y);
    this.rig.onInteract = () => this.wake();
    this.shadowTex = canvasTexture(drawBlob(64));

    this.lights();
    this.build();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.visualViewport?.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      this.hidden = document.hidden;
      if (!this.hidden) this.wake();
    });
    this.wake();
  }

  private lights() {
    const hemi = new THREE.HemisphereLight('#ffe9cf', '#3a2418', 1.35);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight('#ffd7a8', 2.4);
    key.position.set(5, 14, 7);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const sc = key.shadow.camera;
    sc.left = sc.bottom = -8.5;
    sc.right = sc.top = 8.5;
    sc.near = 4;
    sc.far = 30;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 3;
    this.scene.add(key);
    const rimL = new THREE.DirectionalLight('#9fc4ff', 0.35);
    rimL.position.set(-8, 6, -6);
    this.scene.add(rimL);
  }

  private build() {
    const maxTex = this.renderer.capabilities.maxTextureSize;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
    const boardRes = maxTex >= 4096 && mem >= 3 ? 4096 : 2048;
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    // Table.
    const table = new THREE.Mesh(
      new THREE.PlaneGeometry(52, 52),
      new THREE.MeshStandardMaterial({ map: canvasTexture(drawTable(1024), aniso), roughness: 0.62 }),
    );
    table.rotation.x = -Math.PI / 2;
    table.receiveShadow = true;
    this.scene.add(table);

    // Board body with a soft bevel, and a baked contact shadow on the table.
    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(S * 1.35, S * 1.35),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.01;
    this.scene.add(contact);
    const body = new THREE.Mesh(
      new RoundedBoxGeometry(S + 0.36, BOARD_TOP, S + 0.36, 3, 0.1),
      new THREE.MeshStandardMaterial({ color: '#7a4a2c', roughness: 0.45 }),
    );
    body.position.y = BOARD_TOP / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    this.scene.add(body);
    const tex = canvasTexture(drawBoard(boardRes), aniso);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.boardPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(S, S),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, metalness: 0 }),
    );
    this.boardPlane.rotation.x = -Math.PI / 2;
    this.boardPlane.position.y = BOARD_TOP + 0.001;
    this.boardPlane.receiveShadow = true;
    this.scene.add(this.boardPlane);

    // Raised lip of the frame.
    const lipGeos: THREE.BufferGeometry[] = [];
    for (const [x, z, w, d] of [[0, H + 0.09, S + 0.36, 0.18], [0, -H - 0.09, S + 0.36, 0.18], [H + 0.09, 0, 0.18, S], [-H - 0.09, 0, 0.18, S]]) {
      const g = new THREE.BoxGeometry(w, 0.06, d);
      g.translate(x, BOARD_TOP + 0.02, z);
      lipGeos.push(g);
    }
    const lip = new THREE.Mesh(mergeGeometries(lipGeos), new THREE.MeshStandardMaterial({ color: '#c9a14a', metalness: 0.75, roughness: 0.35 }));
    lip.receiveShadow = true;
    this.scene.add(lip);

    this.dice = new Dice(this.shadowTex);
    this.scene.add(this.dice.group);
    this.buildings = new City(this.scene, this.shadowTex);
    this.landGlow = new Glow(this.scene, '255,245,210', 1.7);
    this.markers = new OwnerMarkers(this.scene);
    this.bars = new JailBars(this.scene);
    this.dust = new Dust(this.scene);
    this.coins = new Coins(this.scene);
    this.glow = new Glow(this.scene);
    this.confetti = new Confetti(this.scene);
    this.deed = new DeedFlight(this.camera);
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.7 ? 42 : 36;
    this.camera.updateProjectionMatrix();
    this.rig.overview(true);
    this.wake();
  }

  setInsets(top: number, bottom: number) {
    const h = window.innerHeight || 1;
    this.rig.topInset = top / h;
    this.rig.bottomInset = bottom / h;
    this.rig.overview();
    this.wake();
  }

  // ---------------------------------------------------------------- tokens

  setPlayers(s: GameState) {
    if (!this.tokens.length || !this.inGame) this.rig.intro();
    this.inGame = true;
    for (const t of this.tokens) this.scene.remove(t.root);
    this.tokens = s.players.map((p) => {
      const t = new Token(p.token, this.shadowTex);
      const merged = mergeByMaterial(t.model);
      t.tip.remove(t.model);
      t.model = merged;
      merged.position.y = 0.05;
      t.tip.add(merged);
      this.scene.add(t.root);
      return t;
    });
    this.sync(s);
  }

  spot(s: GameState, seat: number, tile?: number, inJail?: boolean): THREE.Vector3 {
    const p = s.players[seat];
    const sp = tokenSpot(tile ?? p.pos, seat, inJail ?? p.inJail);
    return new THREE.Vector3(sp.x, BOARD_TOP, sp.z);
  }

  /** Put everything exactly where the state says (after animations, or on resync). */
  sync(s: GameState) {
    if (this.tokens.length !== s.players.length) return this.setPlayers(s);
    s.players.forEach((p, k) => {
      const t = this.tokens[k];
      t.root.position.copy(this.spot(s, k));
      t.squash.position.y = 0;
      t.squash.scale.set(1, 1, 1);
      t.tip.rotation.set(p.bankrupt ? Math.PI / 2 : 0, 0, 0);
      t.tip.position.y = p.bankrupt ? 0.17 : 0;
      t.root.visible = true;
      t.root.rotation.y = this.faceRot(p.pos);
    });
    this.markers.sync(s);
    this.buildings.sync(s);
    this.bars.set(s.players.some((p) => p.inJail && !p.bankrupt), false);
    if (s.lastRoll) this.dice.place(s.lastRoll.d, s.lastRoll.s, s.lastRoll.s == null);
    this.wake();
  }

  /** Tokens face along the direction of travel. */
  private faceRot(tile: number) {
    const side = Math.floor(tile / 10) % 4;
    return Math.PI - side * (Math.PI / 2);
  }

  /** Hop a token tile by tile. onStep fires as each hop lands. */
  async hop(s: GameState, seat: number, from: number, steps: number, onStep?: (tile: number, last: boolean) => void) {
    const t = this.tokens[seat];
    const dir = Math.sign(steps) || 1;
    const n = Math.abs(steps);
    let cur = from;
    const per = n > 14 ? 150 : n > 8 ? 175 : 210;
    for (let k = 0; k < n; k++) {
      const next = (cur + dir + 40) % 40;
      const a = this.spot(s, seat, cur, false);
      const b = this.spot(s, seat, next, false);
      const last = k === n - 1;
      t.root.rotation.y = this.faceRot(dir > 0 ? cur : next) + (dir < 0 ? Math.PI : 0);
      await tween(per, (_q, r) => {
        t.root.position.lerpVectors(a, b, ease.inOutCubic(r));
        const arc = Math.sin(r * Math.PI);
        t.squash.position.y = arc * 0.42;
        // Stretch in the air, squash at takeoff and landing.
        const sq = r < 0.15 ? 1 - (0.15 - r) * 1.6 : r > 0.85 ? 1 - (r - 0.85) * 1.8 : 1 + arc * 0.12;
        t.squash.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
        t.shadow.scale.setScalar(1 - arc * 0.35);
      }, ease.linear);
      cur = next;
      onStep?.(cur, last);
      if (last) {
        this.dust.puff(b.x, b.z, 1);
        await tween(160, (q) => {
          const sq = 0.78 + 0.22 * q;
          t.squash.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
        }, ease.outBack);
      }
      this.rig.follow(t.root.position, 0.6);
    }
    t.squash.scale.set(1, 1, 1);
    t.squash.position.y = 0;
  }

  /** A big arc straight to a tile (Busted! / cards to the Lockup). */
  async warp(s: GameState, seat: number, to: number, inJail: boolean) {
    const t = this.tokens[seat];
    const a = t.root.position.clone();
    const b = this.spot(s, seat, to, inJail);
    await tween(800, (k, r) => {
      t.root.position.lerpVectors(a, b, k);
      t.squash.position.y = Math.sin(r * Math.PI) * 2.2;
      t.tip.rotation.y = r * Math.PI * 4;
    }, ease.inOutCubic);
    t.tip.rotation.y = 0;
    t.squash.position.y = 0;
    this.dust.puff(b.x, b.z, 1.4);
  }

  tipOver(seat: number) {
    const t = this.tokens[seat];
    return tween(900, (k) => {
      t.tip.rotation.x = (Math.PI / 2) * k;
      t.tip.position.y = 0.17 * k;
    }, ease.outBounce);
  }

  /** Screen pixel position of a tile centre (or of the dice when tile is null). */
  screenOf(tile: number | null): { x: number; y: number } {
    let p: THREE.Vector3;
    if (tile == null) {
      p = this.dice.dice[0].position.clone().add(this.dice.dice[1].position).multiplyScalar(0.5);
      p.y += 0.5;
    } else {
      const l = tileLocal(tile, 0, 0);
      p = new THREE.Vector3(l.x, BOARD_TOP + 0.4, l.z);
    }
    p.project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * window.innerWidth, y: (-p.y * 0.5 + 0.5) * window.innerHeight };
  }

  tokenScreen(seat: number): THREE.Vector3 {
    return this.tokens[seat].root.position.clone().project(this.camera);
  }

  async rollDice(d: [number, number], sp: SpeedFace | null, power: number, onBounce?: (n: number) => void) {
    this.rig.overview();
    await this.dice.roll(d, sp, power, onBounce);
  }

  // ---------------------------------------------------------------- end game

  showPodium(s: GameState, order: number[]) {
    this.clearPodium();
    const g = new THREE.Group();
    const heights = [1.0, 0.7, 0.5];
    const xs = [0, -1.05, 1.05];
    const mat = new THREE.MeshStandardMaterial({ color: '#f1d27a', metalness: 0.6, roughness: 0.3 });
    order.slice(0, 3).forEach((seat, rank) => {
      const block = new THREE.Mesh(new RoundedBoxGeometry(0.95, heights[rank], 0.95, 2, 0.06), mat);
      block.position.set(xs[rank], BOARD_TOP + heights[rank] / 2, 0.2);
      block.castShadow = true;
      block.receiveShadow = true;
      const model = buildTokenModel(s.players[seat].token);
      model.scale.setScalar(rank === 0 ? 2.1 : 1.6);
      model.position.set(xs[rank], BOARD_TOP + heights[rank], 0.2);
      model.traverse((o) => { o.castShadow = true; });
      g.add(block, model);
    });
    g.scale.setScalar(0.001);
    this.scene.add(g);
    this.podium = g;
    tween(900, (k) => g.scale.setScalar(Math.max(0.001, k)), ease.outBack);
    // Hide tokens and dice while the podium is up.
    this.tokens.forEach((t) => { t.root.visible = false; });
    this.dice.group.visible = false;
    this.rig.focus(new THREE.Vector3(0, 1.1, 0.4), 7.5, 1.05);
    this.confetti.start(0, 0);
    this.wake();
  }

  setAmbient(on: boolean) {
    this.ambient = on;
    localStorage.setItem('rentopia:ambient', on ? '1' : '0');
    this.wake();
  }

  leaveGame() {
    this.inGame = false;
  }

  /** Re-sync properties (owner plates + city buildings) to a state. */
  syncProps(s: GameState) {
    this.markers.sync(s);
    this.buildings.sync(s);
  }

  clearPodium() {
    if (this.podium) this.scene.remove(this.podium);
    this.podium = null;
    this.confetti.stop();
    this.dice.group.visible = true;
  }

  // ---------------------------------------------------------------- picking

  private ray = new THREE.Raycaster();
  private tap(x: number, y: number) {
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const hit = this.ray.intersectObject(this.boardPlane)[0];
    if (!hit) return;
    const tile = tileAt(hit.point.x, hit.point.z);
    if (tile != null) this.onTileTap?.(tile);
  }

  // ---------------------------------------------------------------- loop

  wake(frames = 2) {
    this.idleFrames = Math.max(this.idleFrames, frames);
    if (!this.raf && !this.hidden) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  private frame = (now: number) => {
    this.raf = 0;
    if (this.hidden) return;
    const dtMs = Math.min(250, now - this.last);
    const busy0 = tweensActive() || this.confetti.running;
    const live = this.ambient && this.inGame;
    // Ambient-only frames run at 30 fps to save battery.
    this.tick30 = !this.tick30;
    if (live && !busy0 && this.idleFrames <= 0 && this.tick30) {
      this.raf = requestAnimationFrame(this.frame);
      return;
    }
    this.last = now;
    // Too slow for ambient life (old phone, software rendering)? Switch it off for this
    // session so the game itself stays smooth.
    if (live && dtMs > 0) {
      this.slowAvg = this.slowAvg * 0.95 + dtMs * 0.05;
      if (++this.slowFrames > 90 && this.slowAvg > 75) {
        this.ambient = false;
        console.info('Rentopia: animated city paused (low frame rate)');
      }
    }
    stepTweens(dtMs);
    const camMoving = this.rig.update(dtMs / 1000);
    this.confetti.step(dtMs / 1000, now);
    if (live) this.buildings.update(dtMs / 1000);
    this.renderer.render(this.scene, this.camera);
    this.frames++;
    if (now - this.fpsT > 1000) {
      this.stats.fps = Math.round((this.frames * 1000) / (now - this.fpsT));
      this.frames = 0;
      this.fpsT = now;
    }
    const info = this.renderer.info;
    this.stats.calls = info.render.calls;
    this.stats.triangles = info.render.triangles;
    this.stats.textures = info.memory.textures;
    const busy = tweensActive() || camMoving || this.confetti.running;
    if (busy) this.idleFrames = 2;
    else this.idleFrames--;
    if (this.idleFrames > 0 || live) this.raf = requestAnimationFrame(this.frame);
    else this.stats.fps = 0;
  };
}

export function tileAt(x: number, z: number): number | null {
  if (Math.abs(x) > H || Math.abs(z) > H) return null;
  const inner = H - C;
  if (z > inner) {
    if (x > inner) return 0;
    if (x < -inner) return 10;
    return Math.min(9, Math.floor((inner - x) / W) + 1);
  }
  if (z < -inner) {
    if (x < -inner) return 20;
    if (x > inner) return 30;
    return 20 + Math.min(9, Math.floor((x + inner) / W) + 1);
  }
  if (x < -inner) return 10 + Math.min(9, Math.floor((inner - z) / W) + 1);
  if (x > inner) return 30 + Math.min(9, Math.floor((z + inner) / W) + 1);
  return null;
}
