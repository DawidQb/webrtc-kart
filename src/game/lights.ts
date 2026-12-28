import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import type { Mood } from '../tracks/track-mesh';
import type { TrackLight, TrackTheme } from '../tracks/types';
import { strainOf } from './renderer';

/** How far from what it lights the sun stands (m). */
const REACH = Math.hypot(60, 100, 40);

/** How far the sharper of the two shadow maps of a far-reaching sun goes (m). */
const SHARP = 34;

/** A sun with shadows all the way down the street: a sharp map close by, a wide one behind it. */
function farSun(light: TrackLight, reach: number): SunLight {
  const sun = new SunLight(light.sun, light.intensity);
  sun.position.set(...light.dir).setLength(REACH);
  sun.shadow.camera.far = reach;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  // (Where one takes over from the other is worked out anew for each frame, much too far off.)
  const { _cascadeSplits: splits } = sun.shadow as unknown as { _cascadeSplits: number[] };
  Object.defineProperty(splits, 1, { get: () => SHARP, set: () => {} });
  return sun;
}

/** Sun + sky light. The sun's shadow box follows a focus point to keep shadows sharp. */
export class Lighting {
  readonly sun: THREE.DirectionalLight | SunLight;
  readonly hemi: THREE.HemisphereLight;
  private readonly offset = new THREE.Vector3(60, 100, 40);
  private strain = 0;

  constructor(
    scene: THREE.Scene,
    theme: Pick<TrackTheme, 'night' | 'light'> = { night: false },
    /** Width of the shadow map (phones: half, which is hard to see on their small screens). */
    mapSize = 2048,
  ) {
    const { night, light } = theme;
    // At night: a cool moon plus a warm-pink "city glow" from below, bright enough to read karts.
    this.hemi = light
      ? new THREE.HemisphereLight(light.sky, light.ground, light.fill ?? 1.3)
      : night
        ? new THREE.HemisphereLight(0x7a88d6, 0x6a3a7a, 1.5)
        : new THREE.HemisphereLight(0xddeeff, 0x445533, 1.3);
    if (light?.shadows) {
      this.sun = farSun(light, light.shadows);
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(mapSize, mapSize);
      scene.add(this.hemi, this.sun);
      return;
    }
    const sun = light
      ? new THREE.DirectionalLight(light.sun, light.intensity)
      : new THREE.DirectionalLight(night ? 0xaab8ff : 0xfff3e0, night ? 1.3 : 2.2);
    this.sun = sun;
    if (light) this.offset.set(...light.dir).setLength(REACH);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(mapSize, mapSize);
    const c = sun.shadow.camera;
    c.left = c.bottom = -70;
    c.right = c.top = 70;
    c.near = 1;
    c.far = 300;
    this.sun.shadow.bias = -0.0005;
    scene.add(this.hemi, sun, sun.target);
  }

  /** Follow the weather, on a track where it changes. */
  setMood(m: Mood): void {
    this.sun.color.setHex(m.sun);
    this.sun.intensity = m.sunlight;
    this.hemi.intensity = m.skylight;
    if (m.dir) this.offset.set(...m.dir).setLength(REACH);
  }

  focus(p: THREE.Vector3): void {
    this.spare();
    if (!(this.sun instanceof THREE.DirectionalLight)) return;
    this.sun.position.copy(p).add(this.offset);
    this.sun.target.position.copy(p);
  }

  /** Coarser shadows, and far-reaching ones shorter, where the GPU can't keep up. */
  private spare(): void {
    const { sun } = this;
    const strain = strainOf(sun.parent);
    if (strain === this.strain) return;
    this.strain = strain;
    const { shadow } = sun;
    if (!(sun instanceof THREE.DirectionalLight))
      shadow.camera.far = Math.min(shadow.camera.far, [Infinity, 120, 80, 50][strain]);
    if (strain < 2 || shadow.mapSize.x <= 1024) return;
    shadow.mapSize.set(1024, 1024);
    shadow.map?.dispose();
    shadow.map = null;
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.hemi, this.sun);
    if (this.sun instanceof THREE.DirectionalLight) scene.remove(this.sun.target);
    this.sun.dispose();
  }
}
