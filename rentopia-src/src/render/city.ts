// The living city inside the board: a building plot next to every property that
// grows with houses, landmarks for stations, Works and special spaces, plus ambient
// life (cars on the ring road, swaying trees, waving flags, carousels, a bobbing
// yacht, shimmering water and drifting cloud shadows). Everything is instanced or
// merged so the whole city costs about twenty draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUYABLE, TILES } from '../engine/board';
import type { ColorGroup, GameState } from '../engine/types';
import { BOARD_TOP, C, tileLocal, tileRect } from './layout';
import { TOKENS } from './tokens';
import { ease, tween } from './tween';

export const FLOOR_H = 0.14;
/** Plot centre: just inside the tile, in the city band. */
export const LOT_V = -C / 2 - 0.56;
/** Ring road centre line (half-size of the rounded square) and the park inside it. */
export const ROAD_R = 3.12;
export const ROAD_W = 0.56;
export const PARK_R = ROAD_R - ROAD_W / 2;
export const LAKE = { x: -1.5, z: -1.45, rx: 0.95, rz: 0.62 };

interface Style { w: number; d: number; body: string; roof: 'pitched' | 'flat'; spire?: boolean }
const STYLE: Record<ColorGroup, Style> = {
  brown: { w: 0.44, d: 0.4, body: '#d9a679', roof: 'pitched' },
  lightblue: { w: 0.46, d: 0.42, body: '#cfe8f3', roof: 'pitched' },
  pink: { w: 0.5, d: 0.44, body: '#f5c6d8', roof: 'flat' },
  orange: { w: 0.5, d: 0.46, body: '#f0b47a', roof: 'flat' },
  red: { w: 0.52, d: 0.48, body: '#e99a8e', roof: 'flat' },
  yellow: { w: 0.54, d: 0.48, body: '#f7e08f', roof: 'flat' },
  green: { w: 0.54, d: 0.5, body: '#a8dcb8', roof: 'flat' },
  darkblue: { w: 0.58, d: 0.52, body: '#a9bdf0', roof: 'flat', spire: true },
};

export function lotPos(tile: number) {
  return tileLocal(tile, 0, LOT_V);
}

// ---------------------------------------------------------------- geometry helpers

/** Give a geometry a flat vertex colour (multiplied with instance colours). */
function paint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return geo;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string) =>
  paint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), color);
const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, color: string, seg = 12) =>
  paint(new THREE.CylinderGeometry(rt, rb, h, seg).translate(x, y + h / 2, z), color);

function merge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = geos.map((g) => {
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    return g;
  });
  return mergeGeometries(clean)!;
}

/** Place a local-frame geometry on a tile's plot (u along the edge, v toward the tile). */
function onLot(g: THREE.BufferGeometry, tile: number, du = 0, dv = 0): THREE.BufferGeometry {
  const p = tileLocal(tile, du, LOT_V + dv);
  const m = new THREE.Matrix4().makeRotationY(tileRect(tile).rot);
  m.setPosition(p.x, BOARD_TOP, p.z);
  return g.applyMatrix4(m);
}

// Wall texture: three windows per floor, some lit (emissive) for warm evening light.
function wallTextures(): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  const mk = (lit: boolean) => {
    const cv = document.createElement('canvas');
    cv.width = 96;
    cv.height = 32;
    const x = cv.getContext('2d')!;
    x.fillStyle = lit ? '#000' : '#ffffff';
    x.fillRect(0, 0, 96, 32);
    if (!lit) {
      x.fillStyle = 'rgba(0,0,0,0.18)';
      x.fillRect(0, 29, 96, 3);
      x.fillStyle = 'rgba(255,255,255,0.4)';
      x.fillRect(0, 0, 96, 2);
    }
    for (let k = 0; k < 3; k++) {
      const wx = 10 + k * 30;
      if (lit) {
        x.fillStyle = k === 1 ? '#000' : '#ffcf7a';
        x.fillRect(wx + 2, 9, 14, 13);
      } else {
        x.fillStyle = '#3d5872';
        x.fillRect(wx, 7, 18, 17);
        x.fillStyle = 'rgba(255,255,255,0.35)';
        x.fillRect(wx + 2, 9, 5, 13);
      }
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: mk(false), glow: mk(true) };
}

function treeGeometry(): THREE.BufferGeometry {
  return merge([
    cyl(0.025, 0.035, 0.16, 0, 0, 0, '#7a4b2a', 6),
    paint(new THREE.ConeGeometry(0.15, 0.28, 8).translate(0, 0.27, 0), '#3f9a52'),
    paint(new THREE.ConeGeometry(0.11, 0.22, 8).translate(0, 0.42, 0), '#4fb062'),
  ]);
}

function carGeometry(): THREE.BufferGeometry {
  return merge([
    box(0.2, 0.06, 0.1, 0, 0.02, 0, '#ffffff'),
    box(0.11, 0.05, 0.088, -0.01, 0.08, 0, '#2a3440'),
    box(0.1, 0.012, 0.092, -0.01, 0.13, 0, '#ffffff'),
    cyl(0.022, 0.022, 0.104, 0.06, 0.0, 0, '#1b1b1f', 8).rotateX(Math.PI / 2).translate(0, 0.022, 0),
    cyl(0.022, 0.022, 0.104, -0.06, 0.0, 0, '#1b1b1f', 8).rotateX(Math.PI / 2).translate(0, 0.022, 0),
  ]);
}

function stationGeometry(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  g.push(box(0.84, 0.04, 0.5, 0, 0, 0, '#c9c2b4'));
  g.push(box(0.84, 0.012, 0.06, 0, 0.04, -0.12, '#6b5d4f'));
  for (const x of [-0.32, 0, 0.32]) g.push(box(0.03, 0.2, 0.03, x, 0.04, 0.12, '#5b4636'));
  g.push(box(0.84, 0.03, 0.26, 0, 0.24, 0.1, '#b6473d'));
  // a little train: three carriages
  for (const [x, c] of [[-0.26, '#2f6fb3'], [0, '#3d82c9'], [0.26, '#3d82c9']] as [number, string][]) {
    g.push(box(0.24, 0.12, 0.12, x, 0.05, -0.12, c));
    g.push(box(0.2, 0.03, 0.125, x, 0.11, -0.12, '#e8eef5'));
  }
  return merge(g);
}

function powerPlantGeometry(): THREE.BufferGeometry {
  return merge([
    box(0.56, 0.24, 0.42, -0.06, 0, 0.02, '#b9b2a6'),
    box(0.56, 0.03, 0.42, -0.06, 0.24, 0.02, '#8a8378'),
    cyl(0.05, 0.065, 0.5, 0.26, 0, -0.1, '#d6d0c4'),
    cyl(0.05, 0.065, 0.42, 0.26, 0, 0.14, '#d6d0c4'),
    box(0.06, 0.32, 0.06, -0.24, 0.24, -0.12, '#6b6459'),
  ]);
}

function waterTowerGeometry(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  for (const [x, z] of [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]]) g.push(cyl(0.015, 0.02, 0.36, x, 0, z, '#7a6a5a', 6));
  g.push(cyl(0.2, 0.2, 0.22, 0, 0.36, 0, '#4f9fd8', 16));
  g.push(paint(new THREE.ConeGeometry(0.22, 0.1, 16).translate(0, 0.63, 0), '#3b7fb3'));
  g.push(box(0.2, 0.08, 0.2, 0.22, 0, 0.18, '#d8d0c0'));
  return merge(g);
}

function hallGeometry(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  g.push(box(0.6, 0.04, 0.44, 0, 0, 0, '#e8e1d2'));
  for (let k = 0; k < 5; k++) g.push(cyl(0.025, 0.025, 0.24, -0.24 + k * 0.12, 0.04, 0.14, '#f7f3ea', 8));
  g.push(box(0.56, 0.24, 0.26, 0, 0.04, -0.06, '#efe8da'));
  g.push(box(0.64, 0.04, 0.44, 0, 0.28, 0, '#d9d0bd'));
  g.push(paint(new THREE.CylinderGeometry(0, 0.36, 0.12, 4).rotateY(Math.PI / 4).scale(1, 1, 0.65).translate(0, 0.38, 0), '#4a7fb8'));
  g.push(cyl(0.004, 0.004, 0.14, 0.0, 0.44, 0, '#555', 4));
  return merge(g);
}

function bankGeometry(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  g.push(box(0.54, 0.05, 0.42, 0, 0, 0, '#cfc6b3'));
  g.push(box(0.46, 0.26, 0.32, 0, 0.05, -0.02, '#e9dfc9'));
  for (let k = 0; k < 4; k++) g.push(cyl(0.022, 0.022, 0.26, -0.18 + k * 0.12, 0.05, 0.16, '#fffaf0', 8));
  g.push(paint(new THREE.CylinderGeometry(0, 0.34, 0.1, 3).rotateZ(0).rotateY(Math.PI / 2).scale(1, 1, 1.35).translate(0, 0.36, 0), '#d9a441'));
  g.push(box(0.12, 0.12, 0.01, 0, 0.12, 0.141, '#7a5a1a'));
  return merge(g);
}

function carouselGeometry(): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  g.push(cyl(0.24, 0.26, 0.04, 0, 0, 0, '#f3d488', 20));
  g.push(cyl(0.02, 0.02, 0.26, 0, 0.04, 0, '#d9a441', 8));
  g.push(paint(new THREE.ConeGeometry(0.28, 0.14, 12).translate(0, 0.37, 0), '#e5483f'));
  g.push(paint(new THREE.ConeGeometry(0.29, 0.02, 12).translate(0, 0.3, 0), '#ffffff'));
  const cols = ['#5b8def', '#f5c63c', '#4caf50', '#9b5de5'];
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    g.push(cyl(0.006, 0.006, 0.26, Math.cos(a) * 0.17, 0.04, Math.sin(a) * 0.17, '#d9a441', 4));
    g.push(box(0.08, 0.05, 0.035, Math.cos(a) * 0.17, 0.1 + (k % 2) * 0.04, Math.sin(a) * 0.17, cols[k]).rotateY(0));
  }
  return merge(g);
}

function yachtGeometry(): THREE.BufferGeometry {
  return merge([
    paint(new THREE.CylinderGeometry(0.05, 0.11, 0.08, 4).rotateY(Math.PI / 4).scale(2.4, 1, 0.8).translate(0, 0.04, 0), '#f7f7f2'),
    box(0.22, 0.06, 0.12, -0.03, 0.08, 0, '#e9eef5'),
    box(0.2, 0.012, 0.13, -0.03, 0.14, 0, '#2f6fb3'),
    cyl(0.006, 0.006, 0.32, 0.04, 0.08, 0, '#5a4030', 4),
    paint(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0.05, 0.38, 0), new THREE.Vector3(0.05, 0.14, 0), new THREE.Vector3(0.2, 0.14, 0)]).toNonIndexed(), '#ffffff'),
  ].map((g) => { if (!g.attributes.normal) g.computeVertexNormals(); return g; }));
}

function signGeometry(): THREE.BufferGeometry {
  return merge([
    box(0.016, 0.16, 0.016, -0.06, 0, 0, '#6b4a2e'),
    box(0.016, 0.16, 0.016, 0.06, 0, 0, '#6b4a2e'),
    box(0.2, 0.09, 0.014, 0, 0.1, 0.008, '#fffaf0'),
    box(0.2, 0.025, 0.016, 0, 0.165, 0.008, '#d6453d'),
  ]);
}

function sparkleTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const x = cv.getContext('2d')!;
  x.fillStyle = 'rgba(0,0,0,0)';
  x.fillRect(0, 0, 128, 128);
  for (let k = 0; k < 70; k++) {
    x.strokeStyle = `rgba(255,255,255,${0.15 + Math.random() * 0.35})`;
    x.lineWidth = 1 + Math.random() * 1.5;
    const px = Math.random() * 128;
    const py = Math.random() * 128;
    const l = 4 + Math.random() * 12;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + l, py + Math.random() * 2);
    x.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Rounded-square loop (as seen from above), sampled once per lane offset. */
const loops = new Map<number, { pts: { x: number; z: number }[]; acc: number[]; len: number }>();
function loop(lane: number) {
  let l = loops.get(lane);
  if (l) return l;
  const r = ROAD_R + lane;
  const rc = 0.6 + lane;
  const pts: { x: number; z: number }[] = [];
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  // Corner arcs, counter-clockwise in math terms (x right, z down on screen = clockwise from above).
  corners.forEach(([sx, sz], k) => {
    const cx = sx * (r - rc);
    const cz = sz * (r - rc);
    const a0 = [0, Math.PI / 2, Math.PI, Math.PI * 1.5][k];
    for (let i = 0; i <= 8; i++) {
      const a = a0 + (i / 8) * (Math.PI / 2);
      pts.push({ x: cx + Math.cos(a) * rc, z: cz + Math.sin(a) * rc });
    }
  });
  pts.push(pts[0]);
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  l = { pts, acc, len: acc[acc.length - 1] };
  loops.set(lane, l);
  return l;
}

/** Point on the ring road: s in [0,1) around the loop, lane offset (+ = outer). */
function ringPoint(s: number, lane: number): { x: number; z: number; dir: number } {
  const l = loop(lane);
  const d = (((s % 1) + 1) % 1) * l.len;
  let i = 1;
  while (i < l.acc.length - 1 && l.acc[i] < d) i++;
  const a = l.pts[i - 1];
  const b = l.pts[i];
  const t = (d - l.acc[i - 1]) / Math.max(1e-6, l.acc[i] - l.acc[i - 1]);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dir: Math.atan2(-(b.z - a.z), b.x - a.x) };
}

// ---------------------------------------------------------------- the city

interface Piece { mesh: THREE.InstancedMesh; index: number; base: THREE.Matrix4; top: boolean }

export class City {
  group = new THREE.Group();
  private floors: THREE.InstancedMesh;
  private roofsP: THREE.InstancedMesh;
  private roofsF: THREE.InstancedMesh;
  private spires: THREE.InstancedMesh;
  private signs: THREE.InstancedMesh;
  private poles: THREE.InstancedMesh;
  private cloths: THREE.InstancedMesh;
  private trees: THREE.InstancedMesh;
  private cars: THREE.InstancedMesh;
  private carousels: THREE.InstancedMesh;
  private yacht: THREE.Mesh;
  private bulb: THREE.Mesh;
  private water: THREE.Mesh;
  private clouds: THREE.Mesh[] = [];
  private treeSpots: { x: number; z: number; s: number; p: number }[] = [];
  private carSpots: { s: number; lane: number; speed: number }[] = [];
  private flagSpots: { x: number; z: number; rot: number }[] = [];
  private tmp = new THREE.Object3D();
  private col = new THREE.Color();
  private pieces = new Map<number, Piece[]>();
  private time = 0;

  constructor(parent: THREE.Object3D, shadowTex: THREE.Texture) {
    const wall = wallTextures();
    const floorMat = new THREE.MeshStandardMaterial({
      map: wall.map, emissiveMap: wall.glow, emissive: '#ffcf7a', emissiveIntensity: 0.55, roughness: 0.6,
    });
    const unitBox = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.floors = this.inst(unitBox, floorMat, 22 * 7);
    const pitched = new THREE.CylinderGeometry(0, 0.75, 0.6, 4, 1).rotateY(Math.PI / 4).translate(0, 0.3, 0);
    this.roofsP = this.inst(pitched, new THREE.MeshStandardMaterial({ roughness: 0.45 }), 22);
    const flat = merge([
      paint(new THREE.BoxGeometry(1.06, 0.18, 1.06).translate(0, 0.09, 0), '#ffffff'),
      paint(new THREE.BoxGeometry(0.4, 0.35, 0.36).translate(0.18, 0.3, -0.15), '#d8d8d8'),
    ]);
    this.roofsF = this.inst(flat, new THREE.MeshStandardMaterial({ roughness: 0.4, vertexColors: true }), 22);
    const spire = merge([
      paint(new THREE.CylinderGeometry(0.22, 0.32, 0.18, 8).translate(0, 0.09, 0), '#ffffff'),
      paint(new THREE.ConeGeometry(0.14, 0.5, 8).translate(0, 0.43, 0), '#ffffff'),
    ]);
    this.spires = this.inst(spire, new THREE.MeshStandardMaterial({ color: '#f1d27a', metalness: 0.7, roughness: 0.3, vertexColors: true }), 22);
    this.signs = this.inst(signGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), BUYABLE.length);
    this.poles = this.inst(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 5).translate(0, 0.21, 0), new THREE.MeshStandardMaterial({ color: '#d9d4c8', metalness: 0.6, roughness: 0.3 }), BUYABLE.length);
    this.cloths = this.inst(new THREE.PlaneGeometry(0.17, 0.1).translate(0.085, 0, 0), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.5 }), BUYABLE.length);
    this.cloths.castShadow = false;

    this.buildStatic();
    this.trees = this.inst(treeGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), 64);
    this.cars = this.inst(carGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.2 }), 12);
    this.carousels = this.inst(carouselGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), 3);
    this.yacht = new THREE.Mesh(yachtGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, side: THREE.DoubleSide }));
    this.yacht.castShadow = true;
    this.group.add(this.yacht);
    this.bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshStandardMaterial({ color: '#fff2b0', emissive: '#ffcc33', emissiveIntensity: 1.5 }));
    const bp = tileLocal(12, -0.24, LOT_V - 0.12);
    this.bulb.position.set(bp.x, BOARD_TOP + 0.6, bp.z);
    this.group.add(this.bulb);

    // Lake shimmer on top of the painted lake.
    const shimmer = sparkleTexture();
    shimmer.repeat.set(2, 1.4);
    this.water = new THREE.Mesh(
      new THREE.CircleGeometry(1, 40).scale(LAKE.rx * 0.94, LAKE.rz * 0.94, 1),
      new THREE.MeshBasicMaterial({ map: shimmer, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.set(LAKE.x, BOARD_TOP + 0.004, LAKE.z);
    this.group.add(this.water);
    // The Yacht Fee plot is a little marina pool: reuse the shimmer there too.
    const pool = this.water.clone();
    pool.geometry = new THREE.PlaneGeometry(0.74, 0.74);
    const pp = lotPos(38);
    pool.position.set(pp.x, BOARD_TOP + 0.004, pp.z);
    this.group.add(pool);

    for (let k = 0; k < 2; k++) {
      const c = new THREE.Mesh(
        new THREE.PlaneGeometry(6, 4),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.11, depthWrite: false }),
      );
      c.rotation.x = -Math.PI / 2;
      c.position.y = BOARD_TOP + 1.6;
      c.renderOrder = 3;
      this.clouds.push(c);
      this.group.add(c);
    }

    this.placeTrees();
    this.placeCars();
    BUYABLE.forEach((tile) => {
      const p = tileLocal(tile, 0.3, LOT_V + 0.28);
      this.flagSpots.push({ x: p.x, z: p.z, rot: tileRect(tile).rot });
    });
    const fortunes = [7, 22, 36];
    fortunes.forEach((t, k) => {
      const p = lotPos(t);
      this.tmp.position.set(p.x, BOARD_TOP, p.z);
      this.tmp.rotation.set(0, 0, 0);
      this.tmp.scale.setScalar(1);
      this.tmp.updateMatrix();
      this.carousels.setMatrixAt(k, this.tmp.matrix);
    });
    parent.add(this.group);
    this.update(0);
  }

  private inst(geo: THREE.BufferGeometry, mat: THREE.Material, n: number): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.count = 0;
    const white = new THREE.Color('#ffffff');
    for (let i = 0; i < n; i++) m.setColorAt(i, white);
    this.group.add(m);
    return m;
  }

  private buildStatic() {
    const g: THREE.BufferGeometry[] = [];
    for (const t of [5, 15, 25, 35]) g.push(onLot(stationGeometry(), t));
    g.push(onLot(powerPlantGeometry(), 12));
    g.push(onLot(waterTowerGeometry(), 28));
    for (const t of [2, 17, 33]) g.push(onLot(hallGeometry(), t));
    g.push(onLot(bankGeometry(), 4));
    // Bandstands next to each carousel and benches give the Fortune plots some life.
    const mesh = new THREE.Mesh(merge(g), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private placeTrees() {
    const spots: { x: number; z: number }[] = [];
    // Inner corners of the city band.
    const c = ROAD_R + ROAD_W / 2 + 0.55;
    for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      spots.push({ x: sx * c, z: sz * c }, { x: sx * (c + 0.32), z: sz * (c - 0.22) }, { x: sx * (c - 0.22), z: sz * (c + 0.32) });
    }
    // Park: a ring of trees around the plaza, avoiding the lake and paths.
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    let guard = 0;
    while (spots.length < 56 && guard++ < 2000) {
      const x = (rnd() * 2 - 1) * (PARK_R - 0.25);
      const z = (rnd() * 2 - 1) * (PARK_R - 0.25);
      if (Math.hypot(x, z * 1.1) < 1.75) continue; // plaza
      if (((x - LAKE.x) / (LAKE.rx + 0.2)) ** 2 + ((z - LAKE.z) / (LAKE.rz + 0.2)) ** 2 < 1) continue;
      if (Math.abs(x) < 0.22 || Math.abs(z) < 0.22) continue; // paths
      if (spots.some((p) => Math.hypot(p.x - x, p.z - z) < 0.34)) continue;
      spots.push({ x, z });
    }
    this.treeSpots = spots.map((p, k) => ({ ...p, s: 0.75 + ((k * 37) % 10) / 22, p: k * 1.7 }));
    this.trees.count = this.treeSpots.length;
    this.treeSpots.forEach((t, k) => {
      this.trees.setColorAt(k, this.col.setHSL(0.28 + ((k * 13) % 7) / 90, 0.35, 0.82 + ((k * 7) % 5) / 40));
    });
    if (this.trees.instanceColor) this.trees.instanceColor.needsUpdate = true;
  }

  private placeCars() {
    const cols = ['#e5483f', '#f5c63c', '#2fa3a0', '#5b8def', '#ffffff', '#9b5de5', '#f29530', '#4caf50', '#e0569b', '#3b3a46'];
    for (let k = 0; k < 10; k++) {
      const outer = k % 2 === 0;
      this.carSpots.push({ s: k / 10 + (outer ? 0 : 0.05), lane: outer ? 0.13 : -0.13, speed: (outer ? 1 : -1) * (0.012 + (k % 3) * 0.002) });
      this.cars.setColorAt(k, this.col.set(cols[k]));
    }
    this.cars.count = 10;
    if (this.cars.instanceColor) this.cars.instanceColor.needsUpdate = true;
  }

  // ---------------------------------------------------------------- state

  /**
   * Lay out buildings, signs and flags for the state. Optionally animate one tile:
   * 'buy' pops the building up, 'build' drops the new floor in.
   */
  sync(s: GameState, anim?: { tile: number; kind: 'buy' | 'build' }): Promise<void> | void {
    let nf = 0;
    let nrp = 0;
    let nrf = 0;
    let nsp = 0;
    let nsg = 0;
    let nfl = 0;
    this.pieces.clear();
    const put = (mesh: THREE.InstancedMesh, index: number, tile: number, top: boolean) => {
      this.tmp.updateMatrix();
      mesh.setMatrixAt(index, this.tmp.matrix);
      const list = this.pieces.get(tile) ?? [];
      list.push({ mesh, index, base: this.tmp.matrix.clone(), top });
      this.pieces.set(tile, list);
    };
    BUYABLE.forEach((tile, k) => {
      const t = TILES[tile];
      const ps = s.props[tile];
      const lot = lotPos(tile);
      const rot = tileRect(tile).rot;
      if (ps.owner == null) {
        if (t.kind === 'street') {
          this.tmp.position.set(lot.x, BOARD_TOP, lot.z);
          this.tmp.rotation.set(0, rot, 0);
          this.tmp.scale.setScalar(1);
          put(this.signs, nsg++, tile, false);
        }
        return;
      }
      const owner = TOKENS[s.players[ps.owner].token].color;
      // Flag on every owned plot.
      const fs = this.flagSpots[k];
      this.tmp.position.set(fs.x, BOARD_TOP, fs.z);
      this.tmp.rotation.set(0, fs.rot, 0);
      this.tmp.scale.setScalar(1);
      put(this.poles, nfl, tile, false);
      this.cloths.setColorAt(nfl, this.col.set(owner));
      nfl++;
      if (t.kind !== 'street') return;
      const st0 = STYLE[t.group!];
      const st = { ...st0, w: st0.w * 1.22, d: st0.d * 1.22 };
      const hotel = ps.houses === 5;
      const n = hotel ? 6 : 1 + ps.houses;
      const wide = hotel ? 1.12 : 1;
      const body = this.col.set(hotel ? '#f4ead2' : st.body);
      if (ps.mortgaged) body.multiplyScalar(0.45);
      const bodyColor = body.clone();
      for (let f = 0; f < n; f++) {
        this.tmp.position.set(lot.x, BOARD_TOP + f * FLOOR_H, lot.z);
        this.tmp.rotation.set(0, rot, 0);
        this.tmp.scale.set(st.w * wide, FLOOR_H * 0.97, st.d * wide);
        this.floors.setColorAt(nf, bodyColor);
        put(this.floors, nf++, tile, f === n - 1);
      }
      const roofY = BOARD_TOP + n * FLOOR_H;
      const roofColor = this.col.set(ps.mortgaged ? '#777' : owner);
      if (hotel || st.spire) {
        this.tmp.position.set(lot.x, roofY, lot.z);
        this.tmp.rotation.set(0, rot, 0);
        this.tmp.scale.set(st.w * wide, 0.3, st.d * wide);
        this.roofsF.setColorAt(nrf, roofColor);
        put(this.roofsF, nrf++, tile, true);
        this.tmp.position.set(lot.x, roofY + 0.05, lot.z);
        this.tmp.scale.setScalar(hotel ? 0.55 : 0.35);
        this.spires.setColorAt(nsp, this.col.set(hotel ? '#ffffff' : '#dfe6f0'));
        put(this.spires, nsp++, tile, true);
      } else if (st.roof === 'pitched') {
        this.tmp.position.set(lot.x, roofY, lot.z);
        this.tmp.rotation.set(0, rot, 0);
        this.tmp.scale.set(st.w, 0.32, st.d);
        this.roofsP.setColorAt(nrp, roofColor);
        put(this.roofsP, nrp++, tile, true);
      } else {
        this.tmp.position.set(lot.x, roofY, lot.z);
        this.tmp.rotation.set(0, rot, 0);
        this.tmp.scale.set(st.w, 0.3, st.d);
        this.roofsF.setColorAt(nrf, roofColor);
        put(this.roofsF, nrf++, tile, true);
      }
    });
    const counts: [THREE.InstancedMesh, number][] = [
      [this.floors, nf], [this.roofsP, nrp], [this.roofsF, nrf], [this.spires, nsp], [this.signs, nsg], [this.poles, nfl], [this.cloths, nfl],
    ];
    for (const [m, c] of counts) {
      m.count = c;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    this.waveFlags();
    if (!anim) return;
    const pieces = this.pieces.get(anim.tile);
    if (!pieces?.length) return;
    const lot = lotPos(anim.tile);
    const pivot = new THREE.Vector3(lot.x, BOARD_TOP, lot.z);
    const m = new THREE.Matrix4();
    const tr = new THREE.Matrix4();
    const apply = (fn: (p: Piece) => THREE.Matrix4) => {
      for (const p of pieces) {
        p.mesh.setMatrixAt(p.index, fn(p));
        p.mesh.instanceMatrix.needsUpdate = true;
      }
    };
    if (anim.kind === 'buy') {
      return tween(700, (k) => {
        const sc = Math.max(0.001, k);
        apply((p) => m.makeTranslation(pivot.x, pivot.y, pivot.z).multiply(tr.makeScale(sc, sc, sc)).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z)).multiply(p.base));
      }, ease.outBack);
    }
    return tween(700, (_k, t) => {
      const fall = Math.min(1, t / 0.5);
      const lift = 1.3 * (1 - ease.inQuad(fall));
      const after = Math.max(0, (t - 0.5) / 0.5);
      const bounce = t < 0.5 ? 0 : 0.08 * Math.abs(Math.sin(after * Math.PI * 2)) * (1 - after);
      apply((p) => (p.top ? m.makeTranslation(0, lift + bounce, 0).multiply(p.base) : p.base));
    }, ease.linear);
  }

  // ---------------------------------------------------------------- ambient life

  private waveFlags() {
    for (let k = 0; k < this.poles.count; k++) {
      this.poles.getMatrixAt(k, this.tmp.matrix);
      this.tmp.matrix.decompose(this.tmp.position, this.tmp.quaternion, this.tmp.scale);
      const base = this.tmp.rotation.setFromQuaternion(this.tmp.quaternion).y;
      this.tmp.position.y += 0.36;
      this.tmp.rotation.set(0, base + Math.sin(this.time * 2.4 + k) * 0.35, Math.sin(this.time * 3.1 + k * 2) * 0.08);
      this.tmp.scale.set(1, 1, 1);
      this.tmp.updateMatrix();
      this.cloths.setMatrixAt(k, this.tmp.matrix);
    }
    this.cloths.instanceMatrix.needsUpdate = true;
  }

  /** Advance the ambient animation by dt seconds. */
  update(dt: number) {
    this.time += dt;
    const t = this.time;
    // Trees sway.
    this.treeSpots.forEach((p, k) => {
      this.tmp.position.set(p.x, BOARD_TOP, p.z);
      this.tmp.rotation.set(Math.sin(t * 1.3 + p.p) * 0.05, p.p, Math.cos(t * 1.1 + p.p) * 0.05);
      this.tmp.scale.setScalar(p.s);
      this.tmp.updateMatrix();
      this.trees.setMatrixAt(k, this.tmp.matrix);
    });
    this.trees.instanceMatrix.needsUpdate = true;
    // Cars drive the ring road.
    this.carSpots.forEach((c, k) => {
      c.s += c.speed * dt;
      const p = ringPoint(c.s, c.lane);
      this.tmp.position.set(p.x, BOARD_TOP + 0.005, p.z);
      this.tmp.rotation.set(0, p.dir + (c.speed < 0 ? Math.PI : 0), 0);
      this.tmp.scale.setScalar(1);
      this.tmp.updateMatrix();
      this.cars.setMatrixAt(k, this.tmp.matrix);
    });
    this.cars.instanceMatrix.needsUpdate = true;
    // Carousels spin.
    [7, 22, 36].forEach((tile, k) => {
      const p = lotPos(tile);
      this.tmp.position.set(p.x, BOARD_TOP, p.z);
      this.tmp.rotation.set(0, t * 0.9 + k, 0);
      this.tmp.scale.setScalar(1);
      this.tmp.updateMatrix();
      this.carousels.setMatrixAt(k, this.tmp.matrix);
    });
    this.carousels.count = 3;
    this.carousels.instanceMatrix.needsUpdate = true;
    // The yacht bobs in its marina.
    const yp = lotPos(38);
    this.yacht.position.set(yp.x, BOARD_TOP + 0.01 + Math.sin(t * 1.6) * 0.012, yp.z);
    this.yacht.rotation.set(Math.sin(t * 1.3) * 0.05, tileRect(38).rot + Math.sin(t * 0.4) * 0.15, Math.sin(t * 1.7) * 0.04);
    // Glow Works pulses; the lake glitters.
    (this.bulb.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.1 + Math.sin(t * 3) * 0.6;
    const map = (this.water.material as THREE.MeshBasicMaterial).map!;
    map.offset.set(t * 0.03, Math.sin(t * 0.4) * 0.05);
    // Cloud shadows drift across the board.
    this.clouds.forEach((c, k) => {
      const span = 26;
      const x = ((t * (0.35 + k * 0.12) + k * 13) % span) - span / 2;
      c.position.x = x;
      c.position.z = k ? -2.5 : 2.2;
    });
    this.waveFlags();
  }
}
