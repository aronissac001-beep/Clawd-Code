// Six original, procedurally built tokens. Each is ~0.5 units tall and stands on
// a small enamel base in the player's colour.
import * as THREE from 'three';

export const TOKENS = [
  { name: 'Duck', color: '#f5c63c' },
  { name: 'Rocket', color: '#e5483f' },
  { name: 'Teapot', color: '#2fa3a0' },
  { name: 'Cactus', color: '#4caf50' },
  { name: 'Balloon', color: '#9b5de5' },
  { name: 'Robot', color: '#5b8def' },
];

const mats = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, rough = 0.35, metal = 0.05): THREE.MeshStandardMaterial {
  const key = `${color}/${rough}/${metal}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
    mats.set(key, m);
  }
  return m;
}

function mesh(geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const me = new THREE.Mesh(geo, m);
  me.position.set(x, y, z);
  me.castShadow = true;
  return me;
}

function lathe(points: [number, number][], segs = 24) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segs);
}

function duck(): THREE.Group {
  const g = new THREE.Group();
  const yellow = mat('#f5c63c', 0.3);
  const body = mesh(new THREE.SphereGeometry(0.17, 20, 14), yellow, 0, 0.16, 0);
  body.scale.set(1.15, 0.85, 1);
  const tail = mesh(new THREE.ConeGeometry(0.07, 0.14, 10), yellow, -0.2, 0.22, 0);
  tail.rotation.z = Math.PI / 2.6;
  const head = mesh(new THREE.SphereGeometry(0.11, 18, 12), yellow, 0.1, 0.34, 0);
  const beak = mesh(new THREE.ConeGeometry(0.045, 0.12, 10), mat('#f08a24', 0.4), 0.24, 0.32, 0);
  beak.rotation.z = -Math.PI / 2;
  beak.scale.set(1, 1, 0.6);
  const eyeM = mat('#1b1b1f', 0.2);
  const e1 = mesh(new THREE.SphereGeometry(0.02, 8, 6), eyeM, 0.17, 0.38, 0.06);
  const e2 = mesh(new THREE.SphereGeometry(0.02, 8, 6), eyeM, 0.17, 0.38, -0.06);
  g.add(body, tail, head, beak, e1, e2);
  return g;
}

function rocket(): THREE.Group {
  const g = new THREE.Group();
  const body = mesh(lathe([[0, 0.04], [0.09, 0.06], [0.11, 0.18], [0.1, 0.32], [0.07, 0.42], [0.0, 0.52]]), mat('#f3efe6', 0.3));
  const nose = mesh(lathe([[0.072, 0.41], [0.05, 0.46], [0.0, 0.525]]), mat('#e5483f', 0.3));
  nose.scale.setScalar(1.03);
  const win = mesh(new THREE.TorusGeometry(0.04, 0.012, 8, 16), mat('#c9a14a', 0.3, 0.7), 0, 0.3, 0.1);
  const glass = mesh(new THREE.CircleGeometry(0.04, 16), mat('#7fd3ff', 0.1), 0, 0.3, 0.101);
  g.add(body, nose, win, glass);
  for (let k = 0; k < 3; k++) {
    const fin = mesh(new THREE.BoxGeometry(0.02, 0.14, 0.09), mat('#e5483f', 0.3), 0, 0.09, 0);
    const a = (k / 3) * Math.PI * 2;
    fin.position.set(Math.sin(a) * 0.11, 0.1, Math.cos(a) * 0.11);
    fin.rotation.y = a;
    g.add(fin);
  }
  const flame = mesh(new THREE.ConeGeometry(0.05, 0.1, 10), new THREE.MeshBasicMaterial({ color: '#ffb347' }), 0, 0.0, 0);
  flame.rotation.x = Math.PI;
  flame.castShadow = false;
  g.add(flame);
  return g;
}

function teapot(): THREE.Group {
  const g = new THREE.Group();
  const teal = mat('#2fa3a0', 0.25);
  const body = mesh(lathe([[0, 0.02], [0.12, 0.03], [0.17, 0.12], [0.16, 0.22], [0.1, 0.29], [0.0, 0.3]]), teal);
  const lid = mesh(new THREE.SphereGeometry(0.03, 10, 8), mat('#f1d27a', 0.3, 0.6), 0, 0.32, 0);
  const spoutCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0.13, 0.12, 0), new THREE.Vector3(0.24, 0.13, 0), new THREE.Vector3(0.27, 0.27, 0));
  const spout = mesh(new THREE.TubeGeometry(spoutCurve, 12, 0.03, 8), teal);
  const handle = mesh(new THREE.TorusGeometry(0.075, 0.022, 8, 16, Math.PI * 1.2), teal, -0.16, 0.17, 0);
  handle.rotation.z = Math.PI / 2 - 0.1;
  const band = mesh(new THREE.TorusGeometry(0.168, 0.01, 6, 28), mat('#f1d27a', 0.3, 0.6), 0, 0.16, 0);
  band.rotation.x = Math.PI / 2;
  g.add(body, lid, spout, handle, band);
  return g;
}

function cactus(): THREE.Group {
  const g = new THREE.Group();
  const pot = mesh(lathe([[0, 0.02], [0.1, 0.02], [0.13, 0.15], [0.14, 0.16], [0.0, 0.16]]), mat('#d0703c', 0.6));
  const green = mat('#4caf50', 0.45);
  const trunk = mesh(new THREE.CapsuleGeometry(0.065, 0.24, 6, 14), green, 0, 0.32, 0);
  const arm1 = mesh(new THREE.CapsuleGeometry(0.04, 0.09, 6, 10), green, 0.11, 0.33, 0);
  const arm1b = mesh(new THREE.CapsuleGeometry(0.04, 0.05, 6, 10), green, 0.075, 0.27, 0);
  arm1b.rotation.z = Math.PI / 2;
  const arm2 = mesh(new THREE.CapsuleGeometry(0.035, 0.07, 6, 10), green, -0.1, 0.38, 0);
  const arm2b = mesh(new THREE.CapsuleGeometry(0.035, 0.04, 6, 10), green, -0.07, 0.33, 0);
  arm2b.rotation.z = Math.PI / 2;
  const flower = mesh(new THREE.SphereGeometry(0.035, 10, 8), mat('#ff6fa5', 0.4), 0, 0.5, 0);
  g.add(pot, trunk, arm1, arm1b, arm2, arm2b, flower);
  return g;
}

function balloon(): THREE.Group {
  const g = new THREE.Group();
  const envelope = new THREE.Group();
  const cols = ['#9b5de5', '#f5c63c'];
  for (let k = 0; k < 8; k++) {
    const seg = mesh(
      new THREE.SphereGeometry(0.15, 6, 14, (k / 8) * Math.PI * 2, Math.PI / 4, 0, Math.PI * 0.82),
      mat(cols[k % 2], 0.35),
    );
    envelope.add(seg);
  }
  envelope.position.y = 0.36;
  envelope.scale.set(1, 1.15, 1);
  const basket = mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.07, 10), mat('#a8743f', 0.7), 0, 0.07, 0);
  const rope = mat('#5a4030', 0.8);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    const r = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.16, 4), rope, Math.cos(a) * 0.06, 0.18, Math.sin(a) * 0.06);
    r.rotation.z = Math.cos(a) * -0.25;
    r.rotation.x = Math.sin(a) * 0.25;
    r.castShadow = false;
    g.add(r);
  }
  g.add(envelope, basket);
  return g;
}

function robot(): THREE.Group {
  const g = new THREE.Group();
  const blue = mat('#5b8def', 0.3, 0.3);
  const steel = mat('#c9d3e0', 0.25, 0.6);
  const legs = mesh(new THREE.BoxGeometry(0.16, 0.08, 0.1), steel, 0, 0.06, 0);
  const body = mesh(new THREE.BoxGeometry(0.2, 0.17, 0.14), blue, 0, 0.18, 0);
  const head = mesh(new THREE.BoxGeometry(0.17, 0.12, 0.13), steel, 0, 0.34, 0);
  const visor = mesh(new THREE.BoxGeometry(0.13, 0.04, 0.01), mat('#1d2433', 0.2), 0, 0.345, 0.066);
  const eyeM = new THREE.MeshBasicMaterial({ color: '#7ff7ff' });
  const e1 = mesh(new THREE.SphereGeometry(0.014, 8, 6), eyeM, -0.035, 0.345, 0.072);
  const e2 = mesh(new THREE.SphereGeometry(0.014, 8, 6), eyeM, 0.035, 0.345, 0.072);
  const ant = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.08, 6), steel, 0, 0.44, 0);
  const bulb = mesh(new THREE.SphereGeometry(0.025, 10, 8), mat('#ff5a5a', 0.3), 0, 0.49, 0);
  const a1 = mesh(new THREE.CapsuleGeometry(0.025, 0.09, 4, 8), steel, -0.13, 0.17, 0);
  const a2 = mesh(new THREE.CapsuleGeometry(0.025, 0.09, 4, 8), steel, 0.13, 0.17, 0);
  g.add(legs, body, head, visor, e1, e2, ant, bulb, a1, a2);
  return g;
}

const BUILDERS = [duck, rocket, teapot, cactus, balloon, robot];

/**
 * A token: outer group (positioned on the board), with a "squash" group for
 * squash-and-stretch and a "tip" group for the bankruptcy tip-over.
 */
export class Token {
  root = new THREE.Group();
  squash = new THREE.Group();
  tip = new THREE.Group();
  model: THREE.Group;
  shadow: THREE.Mesh;
  constructor(public index: number, shadowTex: THREE.Texture) {
    this.model = BUILDERS[index]();
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.19, 0.05, 28),
      mat(TOKENS[index].color, 0.25, 0.2),
    );
    base.position.y = 0.025;
    base.castShadow = true;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.012, 6, 32), mat('#f1d27a', 0.25, 0.8));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.05;
    this.model.position.y = 0.05;
    this.tip.add(base, ring, this.model);
    this.squash.add(this.tip);
    this.root.add(this.squash);
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.6, 0.6),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.45, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.003;
    this.shadow.renderOrder = 1;
    this.root.add(this.shadow);
  }
}

/** A standalone token model for the lobby preview / podium. */
export function buildTokenModel(index: number): THREE.Group {
  return BUILDERS[index]();
}
