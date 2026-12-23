import * as THREE from 'three';
import type { Mood } from '../tracks/track-mesh';
import type { TrackTheme } from '../tracks/types';

/** How far from what it lights the sun stands (m). */
const REACH = Math.hypot(60, 100, 40);

/** Sun + sky light. The sun's shadow box follows a focus point to keep shadows sharp. */
export class Lighting {
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  private readonly offset = new THREE.Vector3(60, 100, 40);

  constructor(scene: THREE.Scene, theme: Pick<TrackTheme, 'night' | 'light'> = { night: false }) {
    const { night, light } = theme;
    // At night: a cool moon plus a warm-pink "city glow" from below, bright enough to read karts.
    this.hemi = light
      ? new THREE.HemisphereLight(light.sky, light.ground, 1.3)
      : night
        ? new THREE.HemisphereLight(0x7a88d6, 0x6a3a7a, 1.5)
        : new THREE.HemisphereLight(0xddeeff, 0x445533, 1.3);
    this.sun = light
      ? new THREE.DirectionalLight(light.sun, light.intensity)
      : new THREE.DirectionalLight(night ? 0xaab8ff : 0xfff3e0, night ? 1.3 : 2.2);
    if (light) this.offset.set(...light.dir).setLength(REACH);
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

  /** Follow the weather, on a track where it changes. */
  setMood(m: Mood): void {
    this.sun.color.setHex(m.sun);
    this.sun.intensity = m.sunlight;
    this.hemi.intensity = m.skylight;
    if (m.dir) this.offset.set(...m.dir).setLength(REACH);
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
