import * as THREE from 'three';
import { strainOf } from '../../game/renderer';

/**
 * Shade in nooks: less of the sky's light gets under a balcony or a car, into a gateway, and to
 * where a wall meets the pavement. Before each picture what is near the camera is drawn once more,
 * only how far off it is and at half the size; from that follows how much stands in the way of the
 * light at each spot, and the materials take that much of it away.
 *
 * The first thing a slow computer leaves out (`userData.spared` of the scene).
 */

/** How far from the camera there is such shade (m); it fades out over the last part. */
const REACH = 50;
/** What stands further away than this from a spot doesn't darken it (m). */
const RADIUS = 1.5;
/** On a layer of its own: what takes away light, seen by the camera that looks for it. */
const LAYER = 7;
const TAPS = 14;
/** What is left of the light in the deepest nook. */
const LEFT = 0.25;

const quad = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({
    vertexShader: `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

/** Red: how much light gets there. The rest: how far off it is. */
const PACK = `
vec3 pack(float v) {
  vec3 p = fract(clamp(v, 0.0, 0.9999) * vec3(1.0, 255.0, 65025.0));
  return p - vec3(p.yz / 255.0, 0.0);
}
float unpack(vec3 p) { return dot(p, vec3(1.0, 1.0 / 255.0, 1.0 / 65025.0)); }`;

const LOOK = `
uniform highp sampler2D depth;
uniform vec2 size;
/** Half the width and height of the view 1 m away. */
uniform vec2 lens;
uniform vec2 clip;
${PACK}
float away(ivec2 p) {
  float d = texelFetch(depth, clamp(p, ivec2(0), ivec2(size) - 1), 0).r;
  return clip.x * clip.y / (clip.y - d * (clip.y - clip.x));
}
vec3 spot(ivec2 p, float d) { return vec3((((vec2(p) + 0.5) / size) * 2.0 - 1.0) * lens * d, -d); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float d = away(p);
  if (d > ${(REACH * 0.98).toFixed(1)}) { gl_FragColor = vec4(1.0); return; }
  vec3 at = spot(p, d);
  // The way the surface looks: from the neighbours that lie on it too, not beyond its edge.
  float l = away(p - ivec2(1, 0)), r = away(p + ivec2(1, 0));
  float b = away(p - ivec2(0, 1)), t = away(p + ivec2(0, 1));
  float l2 = away(p - ivec2(2, 0)), r2 = away(p + ivec2(2, 0));
  float b2 = away(p - ivec2(0, 2)), t2 = away(p + ivec2(0, 2));
  vec3 dx = abs(l * l2 / (2.0 * l2 - l) - d) < abs(r * r2 / (2.0 * r2 - r) - d)
    ? at - spot(p - ivec2(1, 0), l) : spot(p + ivec2(1, 0), r) - at;
  vec3 dy = abs(b * b2 / (2.0 * b2 - b) - d) < abs(t * t2 / (2.0 * t2 - t) - d)
    ? at - spot(p - ivec2(0, 1), b) : spot(p + ivec2(0, 1), t) - at;
  vec3 n = normalize(cross(dx, dy));
  // (So wide on the screen; not over all of it for what is right before the camera.)
  float wide = min(${RADIUS.toFixed(2)} / (d * lens.y) * size.y * 0.5, size.y * 0.22);
  if (wide < 1.5) { gl_FragColor = vec4(1.0, pack(d / ${REACH.toFixed(1)})); return; }
  ivec2 cell = p & 3;
  float turn = float((cell.x * 5 + cell.y * 7 + ((cell.x ^ cell.y) << 1)) & 15) / 16.0;
  float shut = 0.0;
  for (int i = 0; i < ${TAPS}; i++) {
    float f = (float(i) + 0.3 + turn * 0.7) / ${TAPS.toFixed(1)};
    float a = float(i) * 2.399963 + turn * 6.2831853;
    ivec2 q = p + ivec2(round(vec2(cos(a), sin(a)) * max(1.5, f * wide)));
    vec3 v = spot(q, away(q)) - at;
    float far = length(v);
    float up = dot(v, n) / (far + 1e-4);
    float k = clamp(1.0 - far / ${RADIUS.toFixed(2)}, 0.0, 1.0);
    shut += max(0.0, up - 0.08 - d * 0.002 / (far + 0.02)) * sqrt(k);
  }
  // (Some light gets everywhere: it comes off the walls and the ground, too.)
  float open = mix(1.0, ${LEFT.toFixed(2)}, 1.0 - exp(-shut * ${(8 / TAPS).toFixed(4)}));
  open = mix(open, 1.0, smoothstep(${(REACH * 0.6).toFixed(1)}, ${(REACH * 0.95).toFixed(1)}, d));
  gl_FragColor = vec4(open, pack(d / ${REACH.toFixed(1)}));
}`;

/** The pattern of the taps repeats every four dots: take the mean of as many, on one surface. */
const SMOOTH = `
uniform sampler2D seen;
${PACK}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 own = texelFetch(seen, p, 0);
  float d = unpack(own.gba);
  ivec2 last = textureSize(seen, 0) - 1;
  vec2 sum = vec2(own.r, 1.0) * 0.01;
  for (int y = -2; y < 2; y++)
    for (int x = -2; x < 2; x++) {
      vec4 q = texelFetch(seen, clamp(p + ivec2(x, y), ivec2(0), last), 0);
      float w = max(0.0, 1.0 - abs(unpack(q.gba) - d) / (d * 0.04 + 0.002));
      sum += vec2(q.r, 1.0) * w;
    }
  gl_FragColor = vec4(vec3(sum.x / sum.y), 1.0);
}`;

const target = (depth = false) =>
  new THREE.WebGLRenderTarget(1, 1, {
    depthBuffer: depth,
    minFilter: depth ? THREE.NearestFilter : THREE.LinearFilter,
    magFilter: depth ? THREE.NearestFilter : THREE.LinearFilter,
    ...(depth && { depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) }),
  });

export class Nooks {
  /** Draws nothing: its turn comes before all else, which is when the shade is worked out. */
  readonly mesh: THREE.Mesh;
  private readonly uniforms = {
    nooks: { value: null as THREE.Texture | null },
    /** Where on the canvas the picture is, and how large (dots). */
    nookView: { value: new THREE.Vector4(0, 0, 1, 1) },
    nookShade: { value: 0 },
  };
  private readonly shaded = new Set<THREE.Material>();
  private readonly eye = new THREE.PerspectiveCamera();
  private readonly near = new THREE.Scene();
  /** The game's own, once it has been seen. */
  private scene?: THREE.Scene;
  private readonly depth = target(true);
  private readonly rough = target();
  private readonly smooth = target();
  private readonly look = quad(LOOK, {
    depth: { value: this.depth.depthTexture },
    size: { value: new THREE.Vector2() },
    lens: { value: new THREE.Vector2() },
    clip: { value: new THREE.Vector2() },
  });
  private readonly blur = quad(SMOOTH, { seen: { value: this.rough.texture } });
  private readonly screen = new THREE.Mesh(
    new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    ),
    this.look,
  );

  /** `town`: all that is built. Of it, only what `casts` was told of takes away light. */
  constructor(town: THREE.Object3D) {
    this.near.overrideMaterial = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    this.near.overrideMaterial.colorWrite = false;
    this.near.matrixWorldAutoUpdate = false;
    // (Not `add`, which would take the town out of the game's scene.)
    this.near.children.push(town);
    this.screen.frustumCulled = false;
    this.screen.layers.set(LAYER);
    this.eye.matrixWorldAutoUpdate = false;
    this.eye.layers.set(LAYER);
    this.mesh = new THREE.Mesh(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.Float32BufferAttribute(new Float32Array(9), 3),
      ),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }),
    );
    this.mesh.name = 'nooks';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.mesh.onBeforeRender = (renderer, scene, camera) => this.work(renderer, scene, camera);
  }

  /** Is this the camera that looks for what takes away light? */
  static sees(camera: THREE.Camera): boolean {
    return camera.layers.isEnabled(LAYER);
  }

  /** These stand in the light's way. */
  casts(...meshes: THREE.Object3D[]): void {
    for (const m of meshes) m.layers.enable(LAYER);
  }

  /** What is made of this gets the shade. */
  on(material: THREE.Material): void {
    if (this.shaded.has(material)) return;
    this.shaded.add(material);
    const { onBeforeCompile, customProgramCacheKey } = material;
    // (Three.js tells programs apart by the source of the function, which is the same for all here.)
    const key =
      customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey
        ? onBeforeCompile.toString()
        : customProgramCacheKey.call(material);
    material.customProgramCacheKey = () => `nooks ${key}`;
    material.onBeforeCompile = (s, renderer) => {
      onBeforeCompile.call(material, s, renderer);
      Object.assign(s.uniforms, this.uniforms);
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform sampler2D nooks;
uniform vec4 nookView;
uniform float nookShade;`,
        )
        .replace(
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
if (nookShade > 0.0) {
  float open = mix(1.0, texture2D(nooks, (gl_FragCoord.xy - nookView.xy) / nookView.zw).r, nookShade);
  reflectedLight.indirectDiffuse *= open;
  reflectedLight.indirectSpecular *= mix(1.0, open, 0.7);
  reflectedLight.directDiffuse *= mix(1.0, open, 0.3);
}`,
        );
    };
  }

  private work(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    const { nooks, nookView, nookShade } = this.uniforms;
    const idle =
      scene.userData.spared || strainOf(scene) > 0 || !(camera instanceof THREE.PerspectiveCamera);
    nookShade.value = idle ? 0 : 1;
    if (idle) return;
    this.scene = scene;
    scene.userData.extra = true;
    renderer.getCurrentViewport(nookView.value);
    const [w, h] = [nookView.value.z, nookView.value.w].map((v) => Math.max(1, Math.ceil(v / 2)));
    for (const t of [this.depth, this.rough, this.smooth]) t.setSize(w, h);
    nooks.value = this.smooth.texture;

    const { eye, look } = this;
    eye.fov = camera.fov;
    eye.zoom = camera.zoom;
    eye.aspect = camera.aspect;
    [eye.near, eye.far] = [Math.max(camera.near, 0.2), REACH];
    eye.updateProjectionMatrix();
    eye.matrixWorld.copy(camera.matrixWorld);
    eye.matrixWorldInverse.copy(camera.matrixWorldInverse);
    look.uniforms.size.value.set(w, h);
    const tall = Math.tan((eye.fov * Math.PI) / 360) / eye.zoom;
    look.uniforms.lens.value.set(tall * eye.aspect, tall);
    look.uniforms.clip.value.set(eye.near, eye.far);
    this.near.userData.strain = scene.userData.strain;

    const before = renderer.getRenderTarget();
    const { shadowMap, info, autoClear } = renderer;
    const [again, counted] = [shadowMap.autoUpdate, info.autoReset];
    shadowMap.autoUpdate = info.autoReset = false;
    renderer.autoClear = true;
    renderer.setRenderTarget(this.depth);
    renderer.render(this.near, eye);
    renderer.autoClear = false;
    for (const [material, to] of [
      [look, this.rough],
      [this.blur, this.smooth],
    ] as const) {
      this.screen.material = material;
      renderer.setRenderTarget(to);
      renderer.render(this.screen, eye);
    }
    [shadowMap.autoUpdate, info.autoReset] = [again, counted];
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(before);
  }

  dispose(): void {
    if (this.scene) this.scene.userData.extra = false;
    for (const t of [this.depth, this.rough, this.smooth]) t.dispose();
    this.depth.depthTexture!.dispose();
    this.look.dispose();
    this.blur.dispose();
    this.screen.geometry.dispose();
    (this.near.overrideMaterial as THREE.Material).dispose();
  }
}
