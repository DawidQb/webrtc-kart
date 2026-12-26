import * as THREE from 'three';
import { buildDriver } from './driver-model';
import { DEFAULT_DRIVER, type DriverId } from './drivers';
import { driftTier, type KartState } from './kart-physics';

export const KART_COLORS = [
  0xe53935, // red
  0x1e88e5, // blue
  0x43a047, // green
  0xfdd835, // yellow
  0x8e24aa, // purple
  0xfb8c00, // orange
  0x00acc1, // cyan
  0xec407a, // pink
] as const;

const SPARK_COLORS = [0, 0x40c4ff, 0xff9100];

/**
 * Procedural low-poly kart (painted `color`) with its driver, wheels, drift sparks and boost flame.
 * Local +z is forward, +x is the driver's left.
 */
export class KartView {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly wheels: THREE.Mesh[] = [];
  private readonly frontPivots: THREE.Group[] = [];
  private readonly flame: THREE.Mesh;
  private readonly sparks: THREE.Points;
  private readonly sparkData: { life: number; vx: number; vy: number; vz: number }[] = [];
  private readonly disposables: { dispose(): void }[] = [];
  private wheelSpin = 0;
  private sparkCursor = 0;
  private ghost = false;
  /** What setFade() has to restore. */
  private solid:
    { m: THREE.Material; transparent: boolean; opacity: number; depthWrite: boolean }[] | null =
    null;
  private faded = 1;

  constructor(color: number, driver: DriverId = DEFAULT_DRIVER) {
    const mat = (c: number, extra: THREE.MeshStandardMaterialParameters = {}) => {
      const m = new THREE.MeshStandardMaterial({ color: c, flatShading: true, ...extra });
      this.disposables.push(m);
      return m;
    };
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = true;
      parent.add(o);
      this.disposables.push(g);
      return o;
    };
    const paint = mat(color);
    const dark = mat(0x263238);
    const metal = mat(0x9e9e9e, { metalness: 0.6, roughness: 0.4 });

    // Chassis: tapered tub + nose + side pods.
    const tub = new THREE.BoxGeometry(1.3, 0.35, 2.2);
    mesh(tub, paint, this.body).position.set(0, 0.35, 0);
    const nose = new THREE.CylinderGeometry(0.25, 0.55, 0.9, 4, 1);
    nose.rotateX(Math.PI / 2);
    nose.rotateZ(Math.PI / 4);
    mesh(nose, paint, this.body).position.set(0, 0.35, 1.45);
    for (const side of [1, -1]) {
      mesh(new THREE.BoxGeometry(0.35, 0.3, 1.2), dark, this.body).position.set(
        side * 0.75,
        0.32,
        -0.1,
      );
    }
    // Rear spoiler.
    mesh(new THREE.BoxGeometry(1.5, 0.08, 0.4), paint, this.body).position.set(0, 0.95, -1.15);
    for (const side of [1, -1]) {
      mesh(new THREE.BoxGeometry(0.06, 0.45, 0.25), dark, this.body).position.set(
        side * 0.55,
        0.72,
        -1.1,
      );
    }
    // Engine + exhaust.
    mesh(new THREE.BoxGeometry(0.7, 0.4, 0.5), metal, this.body).position.set(0, 0.6, -0.85);
    const pipe = new THREE.CylinderGeometry(0.1, 0.12, 0.4, 6);
    pipe.rotateX(Math.PI / 2);
    mesh(pipe, metal, this.body).position.set(0, 0.55, -1.25);
    // Seat, driver, steering wheel.
    mesh(new THREE.BoxGeometry(0.6, 0.6, 0.15), dark, this.body).position.set(0, 0.75, -0.45);
    const figure = buildDriver(driver);
    this.body.add(figure.object);
    this.disposables.push(...figure.disposables);
    const wheel = new THREE.TorusGeometry(0.18, 0.04, 4, 10);
    mesh(wheel, dark, this.body).position.set(0, 0.85, 0.35);

    // Wheels (front ones steer).
    const tire = new THREE.CylinderGeometry(0.33, 0.33, 0.3, 10);
    tire.rotateZ(Math.PI / 2);
    this.disposables.push(tire);
    const hub = new THREE.CylinderGeometry(0.15, 0.15, 0.32, 6);
    hub.rotateZ(Math.PI / 2);
    this.disposables.push(hub);
    for (const [x, z, front] of [
      [0.8, 0.85, true],
      [-0.8, 0.85, true],
      [0.82, -0.8, false],
      [-0.82, -0.8, false],
    ] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.33, z);
      const w = new THREE.Mesh(tire, dark);
      w.castShadow = true;
      w.add(new THREE.Mesh(hub, metal));
      if (!front) w.scale.set(1.25, 1.1, 1.1);
      pivot.add(w);
      this.root.add(pivot);
      this.wheels.push(w);
      if (front) this.frontPivots.push(pivot);
    }

    // Boost flame.
    const flameGeo = new THREE.ConeGeometry(0.18, 1, 6);
    flameGeo.rotateX(-Math.PI / 2);
    flameGeo.translate(0, 0, -0.5);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0x40c4ff,
      transparent: true,
      opacity: 0.85,
    });
    this.flame = new THREE.Mesh(flameGeo, flameMat);
    this.flame.position.set(0, 0.55, -1.45);
    this.flame.visible = false;
    this.body.add(this.flame);
    this.disposables.push(flameGeo, flameMat);

    // Drift sparks (pooled points, in world space).
    const N = 80;
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    sparkGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    const sparkMat = new THREE.PointsMaterial({
      size: 0.25,
      vertexColors: true,
      transparent: true,
    });
    this.sparks = new THREE.Points(sparkGeo, sparkMat);
    this.sparks.frustumCulled = false;
    for (let i = 0; i < N; i++) this.sparkData.push({ life: 0, vx: 0, vy: 0, vz: 0 });
    this.disposables.push(sparkGeo, sparkMat);

    this.root.add(this.body);
  }

  /** Add to scene (sparks live in world space). */
  addTo(scene: THREE.Scene): void {
    scene.add(this.root, this.sparks);
  }

  removeFrom(scene: THREE.Scene): void {
    scene.remove(this.root, this.sparks);
  }

  /** Render as a see-through ghost (no shadows, no effects). */
  setGhost(opacity = 0.35): void {
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = false;
      const m = o.material as THREE.Material;
      m.transparent = true;
      m.opacity = opacity;
      m.depthWrite = false;
    });
    this.sparks.visible = false;
    this.ghost = true;
  }

  /** Let the kart be seen through for a while (1 = solid again). */
  setFade(opacity: number): void {
    if (this.ghost || opacity === this.faded) return;
    if (!this.solid) {
      const all = new Set<THREE.Material>();
      this.root.traverse((o) => {
        if (o instanceof THREE.Mesh && o !== this.flame) all.add(o.material as THREE.Material);
      });
      this.solid = [...all].map((m) => ({
        m,
        transparent: m.transparent,
        opacity: m.opacity,
        depthWrite: m.depthWrite,
      }));
    }
    const turn = opacity < 1 !== this.faded < 1;
    this.faded = opacity;
    for (const { m, ...was } of this.solid) {
      m.opacity = was.opacity * opacity;
      if (!turn) continue;
      m.transparent = was.transparent || opacity < 1;
      m.depthWrite = was.depthWrite;
      m.needsUpdate = true;
    }
  }

  setVisible(v: boolean): void {
    this.root.visible = v;
  }

  /** Place the kart at an interpolated pose and animate details. */
  update(
    pose: { x: number; y: number; z: number; yaw: number },
    k: KartState,
    speed: number,
    dt: number,
    time: number,
  ): void {
    this.root.position.set(pose.x, pose.y, pose.z);
    this.root.rotation.y = pose.yaw;
    // Body lean into turns and drift angle.
    const driftYaw = k.drifting ? k.driftDir * 0.35 : 0;
    this.body.rotation.y += (driftYaw - this.body.rotation.y) * Math.min(1, dt * 8);
    this.body.rotation.z = -k.steerVis * Math.min(1, speed / 20) * 0.08;
    this.body.position.y = k.onGround ? Math.sin(time * 40) * 0.01 * Math.min(1, speed / 10) : 0;

    this.wheelSpin += (speed / 0.33) * dt;
    for (const w of this.wheels) w.rotation.x = this.wheelSpin;
    for (const p of this.frontPivots) p.rotation.y = k.steerVis * 0.45;

    // Boost flame flicker.
    this.flame.visible = k.boost > 0;
    if (this.flame.visible) {
      this.flame.scale.set(1, 1, 0.8 + Math.random() * 0.6);
    }

    if (this.ghost) return;
    // Sparks while drifting with a charged tier.
    const tier = k.drifting ? driftTier(k.driftCharge) : 0;
    if (tier > 0 && k.onGround) {
      for (let n = 0; n < 3; n++) this.emitSpark(pose, SPARK_COLORS[tier]);
    }
    // Water thrown up by the wheels.
    if (k.wading > 0.05 && speed > 3)
      for (let n = 0; n < 4; n++) this.emitSpark(pose, n % 2 ? 0xffffff : 0xb9dbe4);
    this.updateSparks(dt);
  }

  private emitSpark(pose: { x: number; y: number; z: number; yaw: number }, color: number): void {
    const i = this.sparkCursor++ % this.sparkData.length;
    const side = Math.random() < 0.5 ? 1 : -1;
    const fx = Math.sin(pose.yaw);
    const fz = Math.cos(pose.yaw);
    const pos = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
    const col = this.sparks.geometry.getAttribute('color') as THREE.BufferAttribute;
    pos.setXYZ(
      i,
      pose.x - fx * 1.0 + fz * side * 0.8,
      pose.y + 0.1,
      pose.z - fz * 1.0 - fx * side * 0.8,
    );
    const c = new THREE.Color(color);
    col.setXYZ(i, c.r, c.g, c.b);
    this.sparkData[i] = {
      life: 0.3 + Math.random() * 0.2,
      vx: -fx * 3 + (Math.random() - 0.5) * 3,
      vy: 2 + Math.random() * 2,
      vz: -fz * 3 + (Math.random() - 0.5) * 3,
    };
  }

  private updateSparks(dt: number): void {
    const pos = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.sparkData.length; i++) {
      const s = this.sparkData[i];
      if (s.life <= 0) {
        pos.setY(i, -1000);
        continue;
      }
      s.life -= dt;
      s.vy -= 12 * dt;
      pos.setXYZ(i, pos.getX(i) + s.vx * dt, pos.getY(i) + s.vy * dt, pos.getZ(i) + s.vz * dt);
    }
    pos.needsUpdate = true;
    (this.sparks.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
