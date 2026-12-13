import * as THREE from 'three';

/**
 * Debug free-fly camera: WASD move, Q/E down/up, Shift faster, drag mouse to look.
 */
export class FreeCam {
  private keys = new Set<string>();
  private yaw = 0;
  private pitch = -0.3;
  private dragging = false;
  private readonly off: () => void;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    el: HTMLElement,
  ) {
    const down = (e: KeyboardEvent) => this.keys.add(e.code);
    const up = (e: KeyboardEvent) => this.keys.delete(e.code);
    const md = () => (this.dragging = true);
    const mu = () => (this.dragging = false);
    const mm = (e: MouseEvent) => {
      if (!this.dragging) return;
      this.yaw -= e.movementX * 0.004;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - e.movementY * 0.004));
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    el.addEventListener('mousedown', md);
    window.addEventListener('mouseup', mu);
    window.addEventListener('mousemove', mm);
    this.off = () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      el.removeEventListener('mousedown', md);
      window.removeEventListener('mouseup', mu);
      window.removeEventListener('mousemove', mm);
    };
  }

  lookFrom(pos: THREE.Vector3, yaw: number, pitch: number): void {
    this.camera.position.copy(pos);
    this.yaw = yaw;
    this.pitch = pitch;
  }

  update(dt: number): void {
    const speed = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 80 : 25) * dt;
    const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const left = new THREE.Vector3(fwd.z, 0, -fwd.x);
    const p = this.camera.position;
    if (this.keys.has('KeyW')) p.addScaledVector(fwd, speed);
    if (this.keys.has('KeyS')) p.addScaledVector(fwd, -speed);
    if (this.keys.has('KeyA')) p.addScaledVector(left, speed);
    if (this.keys.has('KeyD')) p.addScaledVector(left, -speed);
    if (this.keys.has('KeyE')) p.y += speed;
    if (this.keys.has('KeyQ')) p.y -= speed;
    const dir = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    this.camera.lookAt(p.clone().add(dir));
  }

  dispose(): void {
    this.off();
  }
}
