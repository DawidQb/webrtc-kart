import * as THREE from 'three';

/** Smooth third-person camera behind a kart. */
export class ChaseCam {
  private yaw = 0;
  private readonly pos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private initialized = false;
  private fov = 70;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly distance = 6.5,
    private readonly height = 2.6,
    /** Optional: keep the camera inside the playable area (e.g. not behind barriers). */
    private readonly constrain?: (pos: THREE.Vector3) => void,
  ) {}

  /** Jump straight to the target (e.g. at race start). */
  snap(x: number, y: number, z: number, yaw: number): void {
    this.initialized = false;
    this.update(x, y, z, yaw, 0, false, 1);
  }

  update(
    x: number,
    y: number,
    z: number,
    yaw: number,
    speed: number,
    boosting: boolean,
    dt: number,
  ): void {
    if (!this.initialized) {
      this.yaw = yaw;
    } else {
      let d = yaw - this.yaw;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      this.yaw += d * Math.min(1, dt * 5);
    }
    const back = this.distance + Math.min(1.5, speed * 0.04);
    const target = new THREE.Vector3(
      x - Math.sin(this.yaw) * back,
      y + this.height,
      z - Math.cos(this.yaw) * back,
    );
    const lookAt = new THREE.Vector3(
      x + Math.sin(this.yaw) * 3,
      y + 1.1,
      z + Math.cos(this.yaw) * 3,
    );
    if (!this.initialized) {
      this.pos.copy(target);
      this.look.copy(lookAt);
      this.initialized = true;
    } else {
      const a = Math.min(1, dt * 10);
      const ay = Math.min(1, dt * 4); // softer vertical follow (jumps, hills)
      this.pos.x += (target.x - this.pos.x) * a;
      this.pos.z += (target.z - this.pos.z) * a;
      this.pos.y += (target.y - this.pos.y) * ay;
      this.look.lerp(lookAt, Math.min(1, dt * 14));
    }
    this.constrain?.(this.pos);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);

    const fovTarget = 70 + Math.min(12, speed * 0.25) + (boosting ? 6 : 0);
    this.fov += (fovTarget - this.fov) * Math.min(1, dt * 4);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
