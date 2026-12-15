// Keyframed dice: a tumbling throw that always settles on the values the host chose.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { SpeedFace } from '../engine/types';
import { BOARD_TOP } from './layout';
import { canvasTexture, drawDiceAtlas } from './textures';
import { ease, tween } from './tween';

// BoxGeometry face groups: +x, -x, +y, -y, +z, -z.
const NORMALS = [
  new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1),
];
const WHITE_FACES = [3, 4, 1, 6, 2, 5];
const SPEED_FACES: (number | string)[] = [1, 'bus', 2, 'express', 3, 'express'];

const SIZE = 0.46;
const REST_Y = BOARD_TOP + SIZE / 2;
const UP = new THREE.Vector3(0, 1, 0);

function atlasGeometry(): THREE.BufferGeometry {
  const geo = new RoundedBoxGeometry(SIZE, SIZE, SIZE, 3, 0.07);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const index = geo.index;
  const done = new Set<number>();
  geo.groups.forEach((g, n) => {
    const col = n % 3;
    const row = Math.floor(n / 3);
    for (let k = g.start; k < g.start + g.count; k++) {
      const vi = index ? index.getX(k) : k;
      if (done.has(vi)) continue;
      done.add(vi);
      uv.setXY(vi, (col + uv.getX(vi)) / 3, 1 - (row + 1) / 2 + uv.getY(vi) / 2);
    }
  });
  geo.clearGroups();
  uv.needsUpdate = true;
  return geo;
}

export class Dice {
  group = new THREE.Group();
  dice: THREE.Mesh[] = [];
  private shadows: THREE.Mesh[] = [];
  private rolling = false;

  constructor(shadowTex: THREE.Texture) {
    const geo = atlasGeometry();
    const white = new THREE.MeshStandardMaterial({
      map: canvasTexture(drawDiceAtlas(WHITE_FACES, '#fbf6ec', '#2b211b')),
      roughness: 0.25,
    });
    const speed = new THREE.MeshStandardMaterial({
      map: canvasTexture(drawDiceAtlas(SPEED_FACES, '#e5483f', '#fff4dc')),
      roughness: 0.25,
    });
    for (let k = 0; k < 3; k++) {
      const m = new THREE.Mesh(geo, k === 2 ? speed : white);
      m.castShadow = true;
      this.dice.push(m);
      const sh = new THREE.Mesh(
        new THREE.PlaneGeometry(SIZE * 2, SIZE * 2),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.4, depthWrite: false }),
      );
      sh.rotation.x = -Math.PI / 2;
      sh.renderOrder = 1;
      this.shadows.push(sh);
      this.group.add(m, sh);
    }
    this.place([1, 1], null, true);
  }

  private restPos(k: number, three: boolean): THREE.Vector3 {
    const xs = three ? [-0.62, 0.02, 0.66] : [-0.34, 0.34];
    return new THREE.Vector3(xs[k], REST_Y, 0.9 + (k === 1 ? -0.12 : 0.06));
  }

  private finalQuat(face: number, yaw: number): THREE.Quaternion {
    const align = new THREE.Quaternion().setFromUnitVectors(NORMALS[face], UP);
    return new THREE.Quaternion().setFromAxisAngle(UP, yaw).multiply(align);
  }

  /** Show dice at rest with these values (no animation). */
  place(d: [number, number], s: SpeedFace | null, hideSpeed: boolean) {
    const three = !hideSpeed && s != null;
    for (let k = 0; k < 3; k++) {
      const m = this.dice[k];
      m.visible = k < 2 || three;
      this.shadows[k].visible = m.visible;
      if (!m.visible) continue;
      const face = k < 2 ? WHITE_FACES.indexOf(d[k]) : SPEED_FACES.indexOf(s as number | string);
      m.position.copy(this.restPos(k, three));
      m.quaternion.copy(this.finalQuat(face, (k - 1) * 0.25));
      this.shadows[k].position.set(m.position.x, BOARD_TOP + 0.004, m.position.z);
      this.shadows[k].scale.setScalar(1);
    }
  }

  /** Throw the dice; resolves when they've settled. */
  async roll(d: [number, number], s: SpeedFace | null, power = 1, onBounce?: (n: number) => void): Promise<void> {
    if (this.rolling) return;
    this.rolling = true;
    const three = s != null;
    const starts: THREE.Vector3[] = [];
    const ends: THREE.Vector3[] = [];
    const finals: THREE.Quaternion[] = [];
    const axes: THREE.Vector3[] = [];
    const spins: number[] = [];
    for (let k = 0; k < 3; k++) {
      const m = this.dice[k];
      m.visible = k < 2 || three;
      this.shadows[k].visible = m.visible;
      const face = k < 2 ? WHITE_FACES.indexOf(d[k]) : Math.max(0, SPEED_FACES.indexOf(s as number | string));
      const end = this.restPos(k, three);
      end.x += Math.sin(d[0] * 3.1 + k) * 0.12;
      end.z += Math.cos(d[1] * 2.3 + k) * 0.12;
      ends.push(end);
      starts.push(new THREE.Vector3(end.x * 0.6 + (k - 1) * 0.3, 2.4, 5.2 + k * 0.2));
      finals.push(this.finalQuat(face, Math.sin(d[0] + d[1] * 7 + k) * 0.5));
      axes.push(new THREE.Vector3(1, Math.sin(k * 2.1 + d[0]) * 0.6, Math.cos(k * 1.3 + d[1]) * 0.5).normalize());
      spins.push(Math.PI * 2 * (2.2 + 0.8 * power + k * 0.3));
    }
    const tmp = new THREE.Quaternion();
    let bounced = 0;
    const dur = 1150;
    await tween(dur, (_k, t) => {
      for (let k = 0; k < 3; k++) {
        const m = this.dice[k];
        if (!m.visible) continue;
        const tk = Math.min(1, t * (1 + k * 0.04));
        const pe = ease.outCubic(tk);
        m.position.x = starts[k].x + (ends[k].x - starts[k].x) * pe;
        m.position.z = starts[k].z + (ends[k].z - starts[k].z) * pe;
        const hop = Math.max(0, 2.1 * (1 - tk) ** 2 * Math.abs(Math.cos(tk * Math.PI * 2.5)));
        m.position.y = REST_Y + hop;
        tmp.setFromAxisAngle(axes[k], spins[k] * (1 - ease.outCubic(tk)));
        m.quaternion.copy(finals[k]).multiply(tmp);
        const sh = this.shadows[k];
        sh.position.set(m.position.x, BOARD_TOP + 0.004, m.position.z);
        sh.scale.setScalar(1 + hop * 0.5);
        (sh.material as THREE.MeshBasicMaterial).opacity = 0.4 / (1 + hop);
      }
      const b = t < 0.2 ? 0 : t < 0.6 ? 1 : t < 0.95 ? 2 : 3;
      if (b > bounced) {
        bounced = b;
        onBounce?.(b);
      }
    }, ease.linear);
    this.rolling = false;
  }
}
