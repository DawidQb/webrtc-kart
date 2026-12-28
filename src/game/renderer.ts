import * as THREE from 'three';
import type { TrackTheme } from '../tracks/types';

export interface RenderContext {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Per rendered frame (seconds since the last): lowers the resolution if the GPU can't keep up. */
  adapt?(elapsed: number): void;
  dispose(): void;
}

/** Frames slower than this on average (~45 fps) mean the GPU is struggling. */
const SLOW_FRAME = 1 / 45;
/** Judge over this much time (s), so slow machines adapt as quickly as fast ones. */
const WINDOW = 1.5;
/** How often a track may be asked to spare the GPU, once the resolution is at its lowest. */
const MOST_STRAIN = 3;
/** Longer gaps are not rendering (hidden tab, loading a track). */
const GAP = 0.5;

/**
 * Adaptive resolution: if frames stay slow (over a 1.5 s window), drop the pixel ratio a step, down
 * to `min`. Still slow there, `strain` goes up step by step: rich tracks then leave things out.
 * A track may have something `extra` to leave out before any of that.
 * Nothing ever goes back up, so it can't oscillate. Long gaps (hidden tab, loading) are ignored.
 */
export class ResolutionGovernor {
  private time = 0;
  private frames = 0;
  /** 0: all is well. */
  strain = 0;
  /** Has the extra been left out? */
  spared = false;
  constructor(
    public ratio: number,
    private readonly min = 1,
    private readonly step = 0.25,
  ) {}

  /** Returns the new pixel ratio when it changes, else null. */
  sample(elapsed: number, extra = false): number | null {
    if (elapsed <= 0 || elapsed > GAP || this.strain >= MOST_STRAIN) return null;
    this.time += elapsed;
    this.frames++;
    if (this.time < WINDOW) return null;
    const avg = this.time / this.frames;
    this.time = 0;
    this.frames = 0;
    if (avg <= SLOW_FRAME) return null;
    if (extra && !this.spared) {
      this.spared = true;
      return null;
    }
    if (this.ratio <= this.min) {
      this.strain++;
      return null;
    }
    this.ratio = Math.max(this.min, this.ratio - this.step);
    return this.ratio;
  }
}

/** How hard the GPU finds it to keep up (0–3): what lives in the scene may do with less. */
export const strainOf = (scene: THREE.Object3D | null): number =>
  (scene?.userData.strain as number | undefined) ?? 0;

/** How far the camera sees (m): scenery beyond it is cut off. */
export const CAMERA_FAR = 2000;
const CAMERA_NEAR = 0.1;

/** Set how near and far the camera sees on this track, and how it takes bright light. */
export function applyView(
  { camera, renderer }: Pick<RenderContext, 'camera' | 'renderer'>,
  { view, film }: Pick<TrackTheme, 'view' | 'film'>,
): void {
  renderer.toneMapping = film ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  renderer.toneMappingExposure = film ?? 1;
  camera.near = view?.near ?? CAMERA_NEAR;
  camera.far = view?.far ?? CAMERA_FAR;
  camera.updateProjectionMatrix();
}

export function createRenderContext(container: HTMLElement): RenderContext {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  const dpr = Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(dpr);
  const governor = new ResolutionGovernor(dpr, Math.min(1, dpr));
  renderer.shadowMap.enabled = true;
  // (PCFSoftShadowMap is deprecated in current three.js and falls back to this anyway.)
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.className = 'game-canvas';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, CAMERA_NEAR, CAMERA_FAR);

  const resize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);

  return {
    renderer,
    scene,
    camera,
    adapt(elapsed) {
      const r = governor.sample(elapsed, scene.userData.extra === true);
      scene.userData.strain = governor.strain;
      scene.userData.spared = governor.spared;
      if (r === null) return;
      renderer.setPixelRatio(r);
      resize();
    },
    dispose() {
      window.removeEventListener('resize', resize);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
