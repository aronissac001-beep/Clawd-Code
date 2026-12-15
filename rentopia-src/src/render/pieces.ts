// Instanced buildings, owner markers and the Lockup bars.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUYABLE, TILES } from '../engine/board';
import type { GameState } from '../engine/types';
import { BOARD_TOP, JAIL_CELL, buildSpot, ownerSpot, tileLocal, tileRect } from './layout';
import { TOKENS } from './tokens';
import { ease, tween } from './tween';

function houseGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const body = new THREE.BoxGeometry(w, h, d);
  body.translate(0, h / 2, 0);
  const roof = new THREE.CylinderGeometry(0, w * 0.78, h * 0.7, 4, 1);
  roof.rotateY(Math.PI / 4);
  roof.scale(1, 1, d / w);
  roof.translate(0, h + h * 0.35, 0);
  const merged = mergeGeometries([body.toNonIndexed(), roof.toNonIndexed()]);
  merged.computeVertexNormals();
  return merged;
}

interface Slot { tile: number; n: number | 'hotel' }

export class Buildings {
  houses: THREE.InstancedMesh;
  hotels: THREE.InstancedMesh;
  private shown = new Map<number, number>(); // tile -> houses shown
  private tmp = new THREE.Object3D();

  constructor(parent: THREE.Object3D) {
    this.houses = new THREE.InstancedMesh(houseGeometry(0.16, 0.11, 0.15), new THREE.MeshStandardMaterial({ color: '#3fae5a', roughness: 0.35 }), 32);
    this.hotels = new THREE.InstancedMesh(houseGeometry(0.34, 0.16, 0.2), new THREE.MeshStandardMaterial({ color: '#e0473e', roughness: 0.35 }), 12);
    for (const m of [this.houses, this.hotels]) {
      m.castShadow = true;
      m.count = 0;
      m.frustumCulled = false;
      parent.add(m);
    }
  }

  private matrix(slot: Slot, lift = 0, squash = 1) {
    const p = buildSpot(slot.tile, slot.n);
    this.tmp.position.set(p.x, BOARD_TOP + lift, p.z);
    this.tmp.rotation.set(0, tileRect(slot.tile).rot, 0);
    this.tmp.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
    this.tmp.updateMatrix();
    return this.tmp.matrix;
  }

  /** Lay out every building to match the state. `animate` = tile whose newest building drops in. */
  sync(s: GameState, animate?: { tile: number; houses: number }): Promise<void> | void {
    let h = 0;
    let ho = 0;
    let dropIndex: { mesh: THREE.InstancedMesh; i: number; slot: Slot } | null = null;
    for (const i of BUYABLE) {
      const n = s.props[i].houses;
      this.shown.set(i, n);
      if (n === 5) {
        const slot: Slot = { tile: i, n: 'hotel' };
        if (animate && animate.tile === i && animate.houses === 5) dropIndex = { mesh: this.hotels, i: ho, slot };
        this.hotels.setMatrixAt(ho++, this.matrix(slot));
      } else {
        for (let k = 0; k < n; k++) {
          const slot: Slot = { tile: i, n: k };
          if (animate && animate.tile === i && k === n - 1 && animate.houses === n) dropIndex = { mesh: this.houses, i: h, slot };
          this.houses.setMatrixAt(h++, this.matrix(slot));
        }
      }
    }
    this.houses.count = h;
    this.hotels.count = ho;
    this.houses.instanceMatrix.needsUpdate = true;
    this.hotels.instanceMatrix.needsUpdate = true;
    if (!dropIndex) return;
    const d = dropIndex;
    return tween(650, (_k, t) => {
      // Fall, then a squashy bounce.
      const fall = Math.min(1, t / 0.45);
      const lift = 1.6 * (1 - ease.inQuad(fall));
      const after = Math.max(0, (t - 0.45) / 0.55);
      const squash = t < 0.45 ? 1.15 : 1 - 0.3 * Math.sin(after * Math.PI) * (1 - after) + 0.0;
      const bounce = t < 0.45 ? 0 : 0.12 * Math.abs(Math.sin(after * Math.PI * 2)) * (1 - after);
      d.mesh.setMatrixAt(d.i, this.matrix(d.slot, lift + bounce, squash));
      d.mesh.instanceMatrix.needsUpdate = true;
    }, ease.linear);
  }
}

export class OwnerMarkers {
  mesh: THREE.InstancedMesh;
  private tmp = new THREE.Object3D();
  private color = new THREE.Color();
  private grey = new THREE.Color('#8a8580');
  constructor(parent: THREE.Object3D) {
    const geo = new THREE.BoxGeometry(0.86, 0.05, 0.17);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.15, emissive: '#ffffff', emissiveIntensity: 0.08 }), BUYABLE.length);
    this.mesh.frustumCulled = false;
    BUYABLE.forEach((tile, k) => {
      const p = ownerSpot(tile);
      this.tmp.position.set(p.x, BOARD_TOP + 0.017, p.z);
      this.tmp.rotation.set(0, p.rot, 0);
      this.tmp.scale.setScalar(0.0001);
      this.tmp.updateMatrix();
      this.mesh.setMatrixAt(k, this.tmp.matrix);
      this.mesh.setColorAt(k, this.color.set('#ffffff'));
    });
    parent.add(this.mesh);
  }

  sync(s: GameState) {
    BUYABLE.forEach((tile, k) => {
      const ps = s.props[tile];
      const p = ownerSpot(tile);
      const owned = ps.owner != null;
      this.tmp.position.set(p.x, BOARD_TOP + 0.017, p.z);
      this.tmp.rotation.set(0, p.rot, 0);
      this.tmp.scale.setScalar(owned ? 1 : 0.0001);
      this.tmp.updateMatrix();
      this.mesh.setMatrixAt(k, this.tmp.matrix);
      if (owned) {
        this.color.set(TOKENS[s.players[ps.owner!].token].color);
        if (ps.mortgaged) this.color.lerp(this.grey, 0.75);
        this.mesh.setColorAt(k, this.color);
      }
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/** Brass bars that slide down over the Lockup cell when someone is inside. */
export class JailBars {
  group = new THREE.Group();
  private down = false;
  constructor(parent: THREE.Object3D) {
    const m = new THREE.MeshStandardMaterial({ color: '#c99a3e', metalness: 0.8, roughness: 0.3 });
    const geos: THREE.BufferGeometry[] = [];
    const half = (JAIL_CELL.size / 2) * 0.96;
    const H = 0.55;
    for (let k = 0; k <= 6; k++) {
      const t = -half + (k / 6) * half * 2;
      for (const [x, z] of [[t, -half], [t, half], [-half, t], [half, t]]) {
        const g = new THREE.CylinderGeometry(0.018, 0.018, H, 6);
        g.translate(x, H / 2, z);
        geos.push(g);
      }
    }
    for (const y of [0.04, H]) {
      for (const [x, z, rx] of [[0, -half, 1], [0, half, 1], [-half, 0, 0], [half, 0, 0]]) {
        const g = new THREE.BoxGeometry(rx ? half * 2 + 0.04 : 0.04, 0.035, rx ? 0.04 : half * 2 + 0.04);
        g.translate(x, y, z);
        geos.push(g);
      }
    }
    const bars = new THREE.Mesh(mergeGeometries(geos), m);
    bars.castShadow = true;
    const c = tileLocal(10, JAIL_CELL.u, JAIL_CELL.v);
    this.group.position.set(c.x, BOARD_TOP + 2.5, c.z);
    this.group.rotation.y = tileRect(10).rot;
    this.group.add(bars);
    this.group.visible = false;
    parent.add(this.group);
  }

  set(anyoneInside: boolean, animate: boolean): Promise<void> | void {
    if (anyoneInside === this.down) return;
    this.down = anyoneInside;
    const from = this.group.position.y;
    const to = anyoneInside ? BOARD_TOP : BOARD_TOP + 2.5;
    this.group.visible = true;
    if (!animate) {
      this.group.position.y = to;
      this.group.visible = anyoneInside;
      return;
    }
    return tween(anyoneInside ? 600 : 500, (k) => {
      this.group.position.y = from + (to - from) * k;
    }, anyoneInside ? ease.outBounce : ease.inOutCubic).then(() => {
      this.group.visible = anyoneInside;
    });
  }
}

export const tileName = (i: number) => TILES[i].name;
