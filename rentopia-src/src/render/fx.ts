// Particle-ish effects: landing dust, coin bursts, the Payday glow, confetti and
// the 3D deed card that flips up when a property is bought.
import * as THREE from 'three';
import { BOARD_TOP, tileLocal } from './layout';
import { canvasTexture, drawBlob, drawDeed } from './textures';
import { ease, tween } from './tween';

export class Dust {
  private points: THREE.Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private n = 48;
  private alive = 0;
  constructor(parent: THREE.Object3D) {
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.n * 3);
    this.vel = new Float32Array(this.n * 3);
    this.life = new Float32Array(this.n);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const tex = canvasTexture(drawBlob(64, '255,240,220'));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.16, map: tex, transparent: true, opacity: 0.8, depthWrite: false, color: '#e8dcc4',
    }));
    this.points.frustumCulled = false;
    this.points.visible = false;
    parent.add(this.points);
  }

  puff(x: number, z: number, strength = 1) {
    const count = Math.round(12 * strength);
    for (let k = 0; k < count; k++) {
      const i = (this.alive + k) % this.n;
      const a = (k / count) * Math.PI * 2 + Math.random() * 0.4;
      const sp = 0.6 + Math.random() * 0.6;
      this.pos.set([x + Math.cos(a) * 0.12, BOARD_TOP + 0.03, z + Math.sin(a) * 0.12], i * 3);
      this.vel.set([Math.cos(a) * sp, 0.3 + Math.random() * 0.4, Math.sin(a) * sp], i * 3);
      this.life[i] = 1;
    }
    this.alive = (this.alive + count) % this.n;
    this.points.visible = true;
    return tween(550, () => this.step(1 / 60), ease.linear);
  }

  private step(dt: number) {
    let any = false;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        this.pos[i * 3 + 1] = -10;
        continue;
      }
      any = true;
      this.life[i] -= dt * 2;
      for (let a = 0; a < 3; a++) this.pos[i * 3 + a] += this.vel[i * 3 + a] * dt;
      this.vel[i * 3] *= 0.9;
      this.vel[i * 3 + 2] *= 0.9;
      this.vel[i * 3 + 1] -= dt * 0.8;
    }
    (this.points.material as THREE.PointsMaterial).opacity = 0.7;
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.visible = any;
  }
}

export class Coins {
  private mesh: THREE.InstancedMesh;
  private tmp = new THREE.Object3D();
  constructor(parent: THREE.Object3D) {
    const geo = new THREE.CylinderGeometry(0.07, 0.07, 0.018, 16);
    const mat = new THREE.MeshStandardMaterial({ color: '#f2c44f', metalness: 0.85, roughness: 0.25, emissive: '#5a3c00' });
    this.mesh = new THREE.InstancedMesh(geo, mat, 24);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }

  burst(x: number, z: number, n = 18): Promise<void> {
    const seeds = Array.from({ length: n }, (_, k) => ({
      a: (k / n) * Math.PI * 2 + Math.random() * 0.3,
      sp: 0.9 + Math.random() * 0.9,
      up: 2.4 + Math.random() * 1.4,
      spin: Math.random() * 10,
    }));
    this.mesh.count = n;
    return tween(1100, (_k, t) => {
      seeds.forEach((s, k) => {
        const r = s.sp * t;
        const y = BOARD_TOP + 0.05 + s.up * t - 4.2 * t * t;
        this.tmp.position.set(x + Math.cos(s.a) * r, Math.max(BOARD_TOP + 0.01, y), z + Math.sin(s.a) * r);
        this.tmp.rotation.set(s.spin * t * 3, 0, s.spin * t * 2);
        this.tmp.scale.setScalar(t > 0.8 ? (1 - t) * 5 : 1);
        this.tmp.updateMatrix();
        this.mesh.setMatrixAt(k, this.tmp.matrix);
      });
      this.mesh.instanceMatrix.needsUpdate = true;
    }, ease.linear).then(() => { this.mesh.count = 0; });
  }
}

export class Glow {
  private mesh: THREE.Mesh;
  constructor(parent: THREE.Object3D, rgb = '255,200,90', size = 2.6) {
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({
        map: canvasTexture(drawBlob(128, rgb)), transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  flash(tile: number) {
    const p = tileLocal(tile, 0, 0);
    this.mesh.position.set(p.x, BOARD_TOP + 0.02, p.z);
    this.mesh.visible = true;
    const m = this.mesh.material as THREE.MeshBasicMaterial;
    return tween(1000, (_k, t) => {
      m.opacity = Math.sin(t * Math.PI) * 0.95;
      this.mesh.scale.setScalar(0.7 + t * 0.6);
    }, ease.linear).then(() => { this.mesh.visible = false; });
  }
}

export class Confetti {
  private mesh: THREE.InstancedMesh;
  private tmp = new THREE.Object3D();
  private seeds: { x: number; z: number; y: number; vy: number; rx: number; ry: number; sway: number }[] = [];
  running = false;
  constructor(parent: THREE.Object3D) {
    const n = 220;
    this.mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.12, 0.07),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
      n,
    );
    const cols = ['#f5c63c', '#e5483f', '#2fa3a0', '#9b5de5', '#5b8def', '#4caf50', '#ffffff'];
    const c = new THREE.Color();
    for (let k = 0; k < n; k++) this.mesh.setColorAt(k, c.set(cols[k % cols.length]));
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }

  start(cx: number, cz: number) {
    const n = 220;
    this.seeds = Array.from({ length: n }, () => ({
      x: cx + (Math.random() - 0.5) * 7,
      z: cz + (Math.random() - 0.5) * 7,
      y: 4 + Math.random() * 6,
      vy: 0.8 + Math.random() * 1.2,
      rx: Math.random() * 6,
      ry: Math.random() * 6,
      sway: Math.random() * 6,
    }));
    this.mesh.count = n;
    this.running = true;
  }

  stop() {
    this.running = false;
    this.mesh.count = 0;
  }

  step(dt: number, time: number) {
    if (!this.running) return;
    this.seeds.forEach((s, k) => {
      s.y -= s.vy * dt;
      if (s.y < BOARD_TOP) s.y = 6 + Math.random() * 3;
      this.tmp.position.set(s.x + Math.sin(time * 0.002 + s.sway) * 0.3, s.y, s.z);
      this.tmp.rotation.set(s.rx + time * 0.004, s.ry + time * 0.003, 0);
      this.tmp.updateMatrix();
      this.mesh.setMatrixAt(k, this.tmp.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** The deed card flourish: rises off the tile, flips to face you, then flies to a screen point. */
export class DeedFlight {
  private card: THREE.Mesh;
  private cache = new Map<number, THREE.Texture>();
  constructor(private camera: THREE.PerspectiveCamera) {
    const geo = new THREE.PlaneGeometry(0.9, 1.2);
    this.card = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthTest: false }));
    this.card.renderOrder = 10;
    this.card.visible = false;
    camera.add(this.card);
  }

  private texture(tile: number) {
    let t = this.cache.get(tile);
    if (!t) {
      t = canvasTexture(drawDeed(tile));
      this.cache.set(tile, t);
    }
    return t;
  }

  /** target: normalised device coords (-1..1) of where the card should fly to. */
  async play(tile: number, target: { x: number; y: number }) {
    const m = this.card.material as THREE.MeshBasicMaterial;
    m.map = this.texture(tile);
    m.opacity = 1;
    m.needsUpdate = true;
    // Start at the tile, in camera space.
    const p = tileLocal(tile, 0, 0);
    const start = this.camera.worldToLocal(new THREE.Vector3(p.x, BOARD_TOP + 0.05, p.z));
    const hold = new THREE.Vector3(0, 0.05, -3.2);
    const ndcToLocal = (x: number, y: number, depth: number) => {
      const h = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * depth;
      return new THREE.Vector3(x * h * this.camera.aspect, y * h, -depth);
    };
    const end = ndcToLocal(target.x, target.y, 3.2);
    this.card.visible = true;
    this.card.position.copy(start);
    await tween(650, (k) => {
      this.card.position.lerpVectors(start, hold, k);
      this.card.rotation.set(-Math.PI / 2 * (1 - k), Math.PI * (1 - k), 0);
      this.card.scale.setScalar(0.3 + 0.7 * k);
    }, ease.outBack);
    await tween(450, () => {});
    await tween(500, (k) => {
      this.card.position.lerpVectors(hold, end, k);
      this.card.scale.setScalar(1 - 0.85 * k);
      this.card.rotation.z = -0.4 * k;
      m.opacity = 1 - k * 0.6;
    }, ease.inOutCubic);
    this.card.visible = false;
  }
}
