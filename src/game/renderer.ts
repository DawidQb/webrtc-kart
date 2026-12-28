import * as THREE from 'three';
import type { Graphics } from '../settings';
import type { TrackTheme } from '../tracks/types';

export interface RenderContext {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Per rendered frame (seconds since the last): draws less if the GPU can't keep up. */
  adapt?(elapsed: number): void;
  /** Another place is about to be drawn (a track, the menu): draw it as well as it could be before. */
  begin?(place: string): void;
  dispose(): void;
}

/** Frames slower than this on average (~45 fps) mean the GPU is struggling. */
const SLOW_FRAME = 1 / 45;
/** Judge over this much time (s), so slow machines adapt as quickly as fast ones. */
const WINDOW = 1.5;
/** How often a track may be asked to spare the GPU, once the resolution is down. */
export const MOST_STRAIN = 3;
/** Longer gaps are not rendering (hidden tab, loading a track)... */
const GAP = 0.5;
/** ...unless there are so many in a row, none longer than this (s): then a frame takes that long. */
const GAPS = 3;
const LONGEST_FRAME = 4;
/** Any computer is slow for this long (s) at first, while the GPU gets to know a track. */
const SETTLE = 2;
/** Frames this even (longest to shortest, s) at 30 fps are the browser's doing, not the GPU's. */
const EVEN = 0.008;

/**
 * Draws less where frames stay slow (over a 1.5 s window), a step at a time: first without the
 * `extra` a track may have, then with fewer pixels (down to `min`), then `strain` goes up, which
 * makes rich tracks leave things out. Is all that not enough, the pixels go down to `floor`.
 * If one step hardly helps, the next ones come several at once. Nothing ever goes back up, so it
 * can't oscillate. Single long gaps (hidden tab, loading) are ignored.
 */
export class ResolutionGovernor {
  private time = 0;
  private frames = 0;
  private shortest = Infinity;
  private longest = 0;
  /** Long gaps in a row, and slow windows in a row. */
  private gaps = 0;
  private slow = 0;
  /** Time (s) left before anything counts. */
  private settling = 0;
  /** 0: all is well. */
  strain = 0;
  /** Has the extra been left out? */
  spared = false;
  constructor(
    public ratio: number,
    public min = 1,
    private readonly step = 0.25,
    /**
     * Phones: an even 30 fps is fine. In Low Power Mode iOS draws no more than that, and a lower
     * resolution would only look worse.
     */
    private readonly even30 = false,
    public floor = min,
  ) {}

  /** Something else is drawn now: let it settle first. */
  begin(): void {
    this.restart();
    this.settling = SETTLE;
  }

  private restart(): void {
    this.time = this.frames = this.longest = this.gaps = this.slow = 0;
    this.shortest = Infinity;
  }

  /** Returns the new pixel ratio when it changes, else null. */
  sample(elapsed: number, extra = false): number | null {
    if (elapsed <= 0) return null;
    if (this.settling > 0) {
      this.settling -= Math.min(elapsed, GAP);
      return null;
    }
    if (elapsed > GAP) {
      if (elapsed > LONGEST_FRAME) this.gaps = 0;
      else if (++this.gaps >= GAPS) {
        this.restart();
        return this.spare(elapsed, extra);
      }
      return null;
    }
    this.gaps = 0;
    this.time += elapsed;
    this.frames++;
    this.shortest = Math.min(this.shortest, elapsed);
    this.longest = Math.max(this.longest, elapsed);
    if (this.time < WINDOW) return null;
    const avg = this.time / this.frames;
    const capped =
      this.even30 && avg > 1 / 31 && avg < 1 / 29 && this.longest - this.shortest < EVEN;
    const { slow } = this;
    this.restart();
    if (avg <= SLOW_FRAME || capped) return null;
    this.slow = slow + 1;
    // (Once may be a passing thing.)
    return this.spare(slow ? avg : 0, extra);
  }

  /** The slower a frame (s), the more steps at once: one, and one more for each time it halves. */
  private spare(frame: number, extra: boolean): number | null {
    const { ratio } = this;
    const steps = 1 + Math.max(0, Math.floor(Math.log2(frame / SLOW_FRAME)));
    for (let i = 0; i < steps; i++) {
      const least = this.strain < MOST_STRAIN ? this.min : this.floor;
      if (extra && !this.spared) this.spared = true;
      else if (this.ratio > least) this.ratio = Math.max(least, this.ratio - this.step);
      else if (this.strain < MOST_STRAIN) this.strain++;
    }
    return this.ratio === ratio ? null : this.ratio;
  }
}

/** So many dots are enough for a sharp picture, for the light graphics, and for the worst case. */
const SHARP = 1920 * 1080;
const LIGHT = 1280 * 720;
const COARSE = 960 * 540;

/**
 * The pixel ratio with no more than so many dots on a canvas `w` x `h` (CSS pixels), at most 1: on a
 * big screen there are fewer than one for each of its pixels.
 */
const within = (dots: number, [w, h]: readonly number[], dpr: number) =>
  Math.min(1, dpr, Math.sqrt(dots / Math.max(1, w * h)));

/**
 * The governor of a canvas of this size for the graphics chosen in the settings; none for `full`,
 * where everything stays as it is. (A `phone` always does without a track's extra.)
 */
export function governorFor(
  graphics: Graphics,
  size: readonly number[],
  dpr: number,
  phone = false,
): ResolutionGovernor | null {
  if (graphics === 'full') return null;
  const light = graphics === 'light';
  const g = new ResolutionGovernor(
    light ? within(LIGHT, size, dpr) : dpr,
    within(SHARP, size, dpr),
    undefined,
    phone,
    within(COARSE, size, dpr),
  );
  g.spared = phone || light;
  if (light) g.strain = MOST_STRAIN;
  return g;
}

/** How hard the GPU finds it to keep up (0–3): what lives in the scene may do with less. */
export const strainOf = (scene: THREE.Object3D | null): number =>
  (scene?.userData.strain as number | undefined) ?? 0;

/** From this strain on, pictures are no longer kept sharp at a slant. */
const PLAIN_AT = 2;

/**
 * Pictures that stay sharp at a slant cost a slow GPU a lot, above all on the ground (a quarter of
 * a frame of Kielce High-Res). Those already on the GPU change there: sending them again takes long.
 */
export function plainPictures(renderer: THREE.WebGLRenderer, pictures: THREE.Texture[]): void {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
  for (const t of pictures) {
    if (t.anisotropy <= 1) continue;
    t.anisotropy = 1;
    const { __webglTexture: sent } = renderer.properties.get(t) as {
      __webglTexture?: WebGLTexture;
    };
    if (!sent || !sharp) continue;
    const kind = t instanceof THREE.DataArrayTexture ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
    renderer.state.bindTexture(kind, sent);
    gl.texParameterf(kind, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 1);
  }
}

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

export function createRenderContext(
  container: HTMLElement,
  phone = false,
  graphics: () => Graphics = () => 'auto',
): RenderContext {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    // (A computer with two GPUs often takes the weaker one if nobody asks. Not all browsers listen.)
    powerPreference: phone ? 'default' : 'high-performance',
  });
  renderer.shadowMap.enabled = true;
  // (PCFSoftShadowMap is deprecated in current three.js and falls back to this anyway.)
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.className = 'game-canvas';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, CAMERA_NEAR, CAMERA_FAR);

  /** What each place was found to need, for as long as the same graphics are chosen. */
  const found = new Map<string, ResolutionGovernor | null>();
  let chosen = graphics();
  let governor: ResolutionGovernor | null = null;
  const density = () => Math.min(window.devicePixelRatio, 2);

  let shown = '';
  const size = () => [
    container.clientWidth || window.innerWidth,
    container.clientHeight || window.innerHeight,
  ];
  const resize = () => {
    const [w, h] = size();
    shown = `${w}x${h}`;
    if (governor) {
      governor.min = within(SHARP, [w, h], density());
      governor.floor = within(COARSE, [w, h], density());
    }
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };

  const tell = () => {
    scene.userData.strain = governor?.strain ?? 0;
    scene.userData.spared = governor?.spared ?? phone;
  };
  const begin = (place: string) => {
    if (graphics() !== chosen) found.clear();
    chosen = graphics();
    if (!found.has(place)) found.set(place, governorFor(chosen, size(), density(), phone));
    governor = found.get(place)!;
    governor?.begin();
    // (Whoever has an extra says so when it is first drawn.)
    scene.userData.extra = false;
    tell();
    renderer.setPixelRatio(governor?.ratio ?? density());
    resize();
  };
  begin('');
  window.addEventListener('resize', resize);
  // Safari on a phone may tell of a turned screen, or of its bars coming and going, before the page
  // has its new size.
  const watch =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          if (size().join('x') !== shown) resize();
        });
  watch?.observe(container);

  return {
    renderer,
    scene,
    camera,
    begin,
    adapt(elapsed) {
      const r = governor?.sample(elapsed, scene.userData.extra === true) ?? null;
      tell();
      if (governor && governor.strain >= PLAIN_AT)
        for (const { userData } of scene.children) {
          if (!userData.pictures) continue;
          plainPictures(renderer, userData.pictures as THREE.Texture[]);
          delete userData.pictures;
        }
      if (r === null) return;
      renderer.setPixelRatio(r);
      resize();
    },
    dispose() {
      window.removeEventListener('resize', resize);
      watch?.disconnect();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
