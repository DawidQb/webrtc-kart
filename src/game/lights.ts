import * as THREE from 'three';

/** Sun + sky light. The sun's shadow box follows a focus point to keep shadows sharp. */
export class Lighting {
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  private readonly offset = new THREE.Vector3(60, 100, 40);

  constructor(scene: THREE.Scene, night = false) {
    this.hemi = new THREE.HemisphereLight(night ? 0x334477 : 0xddeeff, 0x445533, night ? 0.5 : 1.3);
    this.sun = new THREE.DirectionalLight(night ? 0x8899ff : 0xfff3e0, night ? 0.5 : 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -70;
    c.right = c.top = 70;
    c.near = 1;
    c.far = 300;
    this.sun.shadow.bias = -0.0005;
    scene.add(this.hemi, this.sun, this.sun.target);
  }

  focus(p: THREE.Vector3): void {
    this.sun.position.copy(p).add(this.offset);
    this.sun.target.position.copy(p);
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.hemi, this.sun, this.sun.target);
    this.sun.dispose();
  }
}
