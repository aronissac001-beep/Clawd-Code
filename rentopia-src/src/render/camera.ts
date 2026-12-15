// Orbit camera with damping, an automatic overview / follow mode, and touch
// gestures (one finger orbits, two fingers pinch-zoom). Taps are reported separately.
import * as THREE from 'three';
import { S } from './layout';

const OVERVIEW_PHI = 0.6;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class CameraRig {
  target = new THREE.Vector3();
  theta = 0;
  phi = OVERVIEW_PHI;
  radius = 20;
  private want = { target: new THREE.Vector3(), theta: 0, phi: OVERVIEW_PHI, radius: 20 };
  private userUntil = 0;
  private pointers = new Map<number, { x: number; y: number; sx: number; sy: number; t: number }>();
  private pinchDist = 0;
  onTap: ((ndcX: number, ndcY: number) => void) | null = null;
  onInteract: (() => void) | null = null;
  /** Fraction of the viewport height covered by the bottom sheet (to keep the board above it). */
  bottomInset = 0.25;
  topInset = 0.1;

  constructor(public camera: THREE.PerspectiveCamera, private el: HTMLElement) {
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.up);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.hold();
      this.want.radius = clamp(this.want.radius * (1 + e.deltaY * 0.001), this.minR(), this.maxR());
      this.onInteract?.();
    }, { passive: false });
    this.overview(true);
  }

  private minR() { return 5; }
  private maxR() { return this.fitRadius() * 1.35; }

  /** Distance that fits the whole board on screen at the current aspect. */
  fitRadius(): number {
    const aspect = this.camera.aspect;
    const vfov = THREE.MathUtils.degToRad(this.camera.fov);
    const usable = 1 - this.bottomInset - this.topInset;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const half = S * 0.5 + 0.35;
    // The near edge is closer to the camera (looks wider), hence the small depth term.
    const byWidth = half / Math.tan(hfov / 2) + half * Math.sin(OVERVIEW_PHI) * 0.15;
    const projectedDepth = S * Math.cos(OVERVIEW_PHI) + 1.2;
    const byHeight = (projectedDepth / 2) / Math.tan((vfov * usable) / 2) + half * 0.5;
    return Math.max(byWidth, byHeight);
  }

  private hold(ms = 6000) { this.userUntil = performance.now() + ms; }
  get userControlling() { return performance.now() < this.userUntil; }
  releaseUser() { this.userUntil = 0; }

  /** Centre of the board, shifted so it sits above the bottom sheet. */
  overview(snap = false) {
    if (this.userControlling && !snap) return;
    const r = this.fitRadius();
    // Shift the look-at point toward the viewer so the board rides higher on screen.
    const shift = (this.bottomInset - this.topInset) * r * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 0.9;
    this.want.target.set(0, 0, shift / Math.max(0.4, Math.cos(OVERVIEW_PHI)));
    this.want.theta = 0;
    this.want.phi = OVERVIEW_PHI;
    this.want.radius = r;
    if (snap) this.snap();
  }

  follow(p: THREE.Vector3, closeness = 0.55) {
    if (this.userControlling) return;
    const r = this.fitRadius() * closeness;
    const shift = (this.bottomInset - this.topInset) * r * 0.25;
    this.want.target.set(p.x * 0.85, 0, p.z * 0.85 + shift);
    this.want.radius = Math.max(this.minR() + 2, r);
    this.want.phi = 0.78;
  }

  focus(p: THREE.Vector3, radius: number, phi = 0.9) {
    this.releaseUser();
    this.want.target.copy(p);
    this.want.radius = radius;
    this.want.phi = phi;
  }

  /** Start far out and swing in to the overview. */
  intro() {
    this.overview(true);
    this.radius = this.want.radius * 1.9;
    this.theta = -1.1;
    this.phi = 1.05;
    this.apply();
  }

  snap() {
    this.target.copy(this.want.target);
    this.theta = this.want.theta;
    this.phi = this.want.phi;
    this.radius = this.want.radius;
    this.apply();
  }

  /** Damped step; returns true while still moving. */
  update(dt: number): boolean {
    const k = 1 - Math.exp(-dt * 4.5);
    const before = this.target.x + this.target.z + this.theta + this.phi + this.radius;
    this.target.lerp(this.want.target, k);
    this.theta += (this.want.theta - this.theta) * k;
    this.phi += (this.want.phi - this.phi) * k;
    this.radius += (this.want.radius - this.radius) * k;
    this.apply();
    const after = this.target.x + this.target.z + this.theta + this.phi + this.radius;
    const dist = Math.abs(this.want.radius - this.radius) + this.target.distanceTo(this.want.target) +
      Math.abs(this.want.theta - this.theta) + Math.abs(this.want.phi - this.phi);
    return Math.abs(after - before) > 1e-5 || dist > 1e-3;
  }

  private apply() {
    const c = this.camera;
    const sp = Math.sin(this.phi);
    c.position.set(
      this.target.x + this.radius * sp * Math.sin(this.theta),
      this.target.y + this.radius * Math.cos(this.phi),
      this.target.z + this.radius * sp * Math.cos(this.theta),
    );
    c.lookAt(this.target);
  }

  // ---------------------------------------------------------------- gestures

  private down = (e: PointerEvent) => {
    this.el.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
    if (this.pointers.size === 2) this.pinchDist = this.distance();
  };

  private distance() {
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private move = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.pointers.size === 1) {
      if (Math.hypot(p.x - p.sx, p.y - p.sy) < 6) return;
      this.hold();
      this.want.theta -= dx * 0.008;
      this.want.phi = clamp(this.want.phi - dy * 0.006, 0.25, 1.15);
      this.onInteract?.();
    } else if (this.pointers.size === 2) {
      const d = this.distance();
      if (this.pinchDist > 0) {
        this.hold();
        this.want.radius = clamp(this.want.radius * (this.pinchDist / d), this.minR(), this.maxR());
        this.onInteract?.();
      }
      this.pinchDist = d;
    }
  };

  private up = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (!p) return;
    const quick = performance.now() - p.t < 350;
    const still = Math.hypot(p.x - p.sx, p.y - p.sy) < 8;
    if (quick && still && this.pointers.size === 0 && this.onTap) {
      const r = this.el.getBoundingClientRect();
      this.onTap(((p.x - r.left) / r.width) * 2 - 1, -((p.y - r.top) / r.height) * 2 + 1);
    }
    if (this.pointers.size < 2) this.pinchDist = 0;
  };
}
