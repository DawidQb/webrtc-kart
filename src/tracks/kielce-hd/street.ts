import * as THREE from 'three';
import {
  GROUND_PARS,
  groundColour,
  groundPictures,
  groundVertex,
  trace,
} from '../real-town/ground';
import { bounds } from '../real-town/place';
import { roadMaterials, type RoadMaterial } from '../real-town/road';
import type { P2 } from '../real-town/roof';
import type { Town } from '../real-town/spec';
import type { Track } from '../track';
import type { KielceAssets } from './assets';
import { NOISE } from './materials';
import { MATERIALS, type RoadSurface } from './names';
import { SLABS, SQUARE_ON_LAND } from './slabs';

type Pair = { colour: THREE.Texture; normal: THREE.Texture };

/** The photographed ground: setts, slabs and tarmac, each with its bumps and its roughness. */
export function streetTextures(assets: KielceAssets | null): {
  pairs: Record<RoadSurface, Pair>;
  textures: THREE.Texture[];
} {
  const textures: THREE.Texture[] = [];
  const one = (image: ImageBitmap | undefined, srgb: boolean, blank: number[]) => {
    const t = image
      ? new THREE.Texture(image)
      : new THREE.DataTexture(new Uint8Array(blank), 1, 1, THREE.RGBAFormat);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 16;
    t.needsUpdate = true;
    textures.push(t);
    return t;
  };
  const pair = (name: RoadSurface): Pair => ({
    colour: one(assets?.roads[name].colour, true, [130, 128, 124, 255]),
    normal: one(assets?.roads[name].normal, false, [128, 128, 220, 255]),
  });
  return {
    pairs: {
      setts: pair('setts'),
      fans: pair('fans'),
      paving: pair('paving'),
      asphalt: pair('asphalt'),
      old: pair('old'),
    },
    textures,
  };
}

const PARS = `uniform sampler2D colourMap;
uniform sampler2D bumpMap2;
varying vec2 vStreet;
varying vec3 vPlace;
float streetRough;
vec2 streetBump;
vec2 bumpAt;`;

/** Lights a level surface with a bump map laid along the street. */
const BUMPS = `{
  vec2 b = streetBump * (1.0 - smoothstep(12.0, 60.0, length(vViewPosition)) * 0.85);
  // The way the picture runs across the ground, from how it changes on the screen.
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 st0 = dFdx(bumpAt), st1 = dFdy(bumpAt);
  vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);
  vec3 T = q1p * st0.x + q0p * st1.x, B = q1p * st0.y + q0p * st1.y;
  float d = max(dot(T, T), dot(B, B));
  float s = d == 0.0 ? 0.0 : inversesqrt(d);
  normal = normalize(T * (b.x * s) - B * (b.y * s) + normal * sqrt(max(0.05, 1.0 - dot(b, b))));
}`;

/**
 * What years of use have left on a surface: tarmac has been dug up and patched, its cracks are
 * filled and cars have dripped oil on it; setts were taken up and laid again; and there is
 * chewing gum on the slabs. (All of it flat: nothing one would steer round.)
 */
const WEAR = {
  tar: `{
  // (One unit of the texture is six metres of tarmac, or three of setts.)
  vec2 q = vStreet * 6.0;
  float fine = fwidth(q.x) + fwidth(q.y);
  // Every eleven metres of a lane one patch in six, with a seam of tar round it.
  vec2 cell = vec2(floor(q.x / 5.5), floor(q.y / 11.0));
  vec4 r = dice(cell);
  vec2 half2 = vec2(0.5 + 1.1 * r.y, 0.7 + 2.6 * r.z);
  vec2 mid = vec2((cell.x + 0.5) * 5.5 + (r.w - 0.5) * 1.8, (cell.y + 0.5) * 11.0);
  vec2 d2 = abs(q - mid) - half2;
  float edge = max(d2.x, d2.y) + 0.03 * soft2(q * 5.0);
  float has = step(r.x, 0.17);
  // And now and then a trench right across it.
  float block = floor(q.y / 67.0);
  vec4 b = dice(vec2(block, 77.0));
  float over = abs(q.y - (block + 0.2 + 0.6 * b.y) * 67.0 + (q.x - 5.0) * (b.z - 0.5) * 0.3) - 0.45 - 0.3 * b.w;
  over += 0.03 * soft2(q * 5.0);
  if (b.x < 0.45 && over < edge * has + 9.0 * (1.0 - has)) { edge = over; has = 1.0; }
  float soft = 0.012 + fine * 0.6;
  float patch_ = has * (1.0 - smoothstep(-soft, soft, edge));
  float seam = has * (1.0 - smoothstep(0.02, 0.03 + fine, abs(edge))) * min(1.0, 0.05 / (0.02 + fine));
  diffuseColor.rgb *= mix(1.0, mix(0.6, 0.84, r.w), patch_);
  streetBump *= mix(1.0, 0.7, patch_);
  // Cracks wander along it, and have been poured out with tar.
  float part = floor(q.y / 23.0);
  vec4 c = dice(vec2(part, 13.0));
  float v = fract(q.y / 23.0);
  float way = 1.2 + 8.6 * c.y + 1.3 * soft2(vec2(q.y * 0.35, part)) + 0.35 * soft2(vec2(q.y * 1.9, part + 5.0));
  float wide = 0.028 * step(c.x, 0.5) * smoothstep(0.0, 0.06, v - 0.1 * c.z) * smoothstep(0.0, 0.06, 0.95 - 0.4 * c.w - v);
  float crack = min(1.0, wide / (0.01 + fine * 0.7)) * (1.0 - smoothstep(wide, wide + 0.012 + fine * 0.7, abs(q.x - way)));
  float tar_ = max(seam * 0.8, crack * step(0.001, wide));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.016), tar_ * 0.85);
  // (Hardly smoother than the tarmac: against the sun it would shine white.)
  streetRough = mix(streetRough, 0.72, tar_);
  // Oil in the middle of the lanes, most of it dried up.
  vec2 lane = vec2(floor(q.x / 5.5), floor(q.y / 4.3));
  vec4 o = dice(lane + 31.0);
  vec2 to = q - vec2((lane.x + 0.5) * 5.5 + (o.y - 0.5) * 1.1, (lane.y + 0.2 + 0.6 * o.z) * 4.3);
  float drop = length(to * vec2(1.0, 0.7)) + 0.18 * soft2(q * 6.0);
  float oil = step(o.x, 0.42) * smoothstep(0.2 + 0.32 * o.w, 0.05, drop);
  diffuseColor.rgb *= 1.0 - 0.42 * oil;
}`,
  setts: `{
  vec2 q = vStreet * 3.0;
  vec2 cell = floor(q / vec2(4.0, 9.0));
  vec4 r = dice(cell);
  // (The stones laid again are cleaner than those round them, or were turned over.)
  vec2 d2 = abs(q - (cell + 0.5) * vec2(4.0, 9.0) - (r.zw - 0.5) * 1.4) - vec2(0.6 + r.y, 0.8 + 2.2 * r.z);
  float edge = max(d2.x, d2.y) + 0.24 * (soft2(q * 6.0) - 0.5);
  float again = step(r.x, 0.2) * (1.0 - smoothstep(-0.05, 0.05 + fwidth(q.x), edge));
  diffuseColor.rgb *= mix(1.0, r.w < 0.5 ? 1.24 : 0.8, again);
  float dark = smoothstep(0.62, 0.9, soft2(q * 0.55) * 0.7 + soft2(q * 2.7) * 0.3);
  diffuseColor.rgb *= 1.0 - 0.3 * dark;
}`,
  slabs: `{
  vec2 q = vPlace.xz;
  float fine = fwidth(q.x) + fwidth(q.y);
  vec2 cell = floor(q / 0.42);
  vec4 r = dice(cell);
  float spot = length(q - (cell + 0.2 + 0.6 * r.yz) * 0.42);
  float gum = step(r.x, 0.3) * (1.0 - smoothstep(0.012 + 0.014 * r.w, 0.02 + 0.014 * r.w + fine, spot));
  diffuseColor.rgb *= 1.0 - 0.42 * gum * (1.0 - smoothstep(0.01, 0.05, fine));
  float stain = smoothstep(0.66, 0.92, soft2(q * 0.45) * 0.65 + soft2(q * 2.1) * 0.35);
  diffuseColor.rgb *= 1.0 - 0.3 * stain;
}`,
};
const DICE = `${NOISE}
vec4 dice(vec2 v) {
  return fract(sin(vec4(0.0, 1.7, 3.1, 4.9) + dot(mod(v, 811.0), vec2(12.9898, 78.233))) * 43758.5453);
}`;

function streetMaterial(
  { colour, normal }: Pair,
  o: {
    repeat: number;
    tint?: number;
    bump?: number;
    shine?: number;
    /** Take this much of the picture's own contrast and colour away. */
    calm?: number;
    other?: Pair;
    where?: string;
    /** The pictures of all materials, where the floor of Plac Artystów takes its place. */
    stone?: THREE.Texture;
    wear?: keyof typeof WEAR;
  },
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: o.tint ?? 0xffffff,
    side: THREE.DoubleSide,
  });
  const { other, stone } = o;
  material.defines = { ...material.defines, USE_UV: '' };
  // (Three.js tells programs apart by the source of the function below, the same for all.)
  material.customProgramCacheKey = () =>
    ['street', o.repeat, o.bump, o.shine, o.calm, o.where, !!stone, o.wear].join();
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      colourMap: { value: colour },
      bumpMap2: { value: normal },
      ...(other && { otherMap: { value: other.colour }, otherBump: { value: other.normal } }),
      ...(stone && { matColour: { value: stone } }),
    });
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vStreet;\nvarying vec3 vPlace;',
      )
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvStreet = uv;\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    const read = (map: string, bump: string, repeat: number) => `{
  vec2 at = vStreet * ${repeat.toFixed(4)};
  vec3 c = texture2D(${map}, at).rgb;
  vec3 far = texture2D(${map}, at * 0.171 + 0.37).rgb;
  // Worn and dirty in broad patches, which also hides that the picture repeats.
  float lum = dot(far, vec3(0.33)) / max(0.01, dot(texture2D(${map}, at, 12.0).rgb, vec3(0.33)));
  vec3 mean = vec3(dot(texture2D(${map}, at, 12.0).rgb, vec3(0.33)));
  diffuseColor.rgb *= mix(c, mean, ${(o.calm ?? 0).toFixed(2)}) * mix(1.0, lum, 0.4);
  vec3 n = texture2D(${bump}, at).rgb;
  streetBump = (n.xy * 2.0 - 1.0) * ${(o.bump ?? 1).toFixed(2)};
  streetRough = clamp(n.z * ${(o.shine ?? 1).toFixed(2)}, 0.12, 1.0);
}`;
    // (It lies as the square does, whichever way the road bends.)
    const floor = `
vec2 square = slabsAt(vPlace.xz);
if (slabsHere(square)) {
  vec2 lean;
  squareFloor(square, matColour, diffuseColor.rgb, lean, streetRough);
  streetBump = vec2(lean.x, -lean.y);
  bumpAt = square;
}`;
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n${PARS}${other ? '\nuniform sampler2D otherMap;\nuniform sampler2D otherBump;' : ''}${stone ? `\nuniform mediump sampler2DArray matColour;${SLABS}` : ''}${o.wear ? `\n${DICE}` : ''}`,
      )
      .replace(
        '#include <color_fragment>',
        (other
          ? `if (${o.where}) ${read('otherMap', 'otherBump', 1.6)} else ${read('colourMap', 'bumpMap2', o.repeat)}`
          : read('colourMap', 'bumpMap2', o.repeat)) +
          `\nbumpAt = vStreet;${o.wear ? WEAR[o.wear] : ''}${stone ? floor : ''}`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = streetRough;')
      .replace('#include <normal_fragment_maps>', BUMPS);
  };
  return material;
}

/** Banners are printed on both sides: whoever is behind one can read it too. */
function legibleBehind(material: THREE.Material, count: number): void {
  material.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <map_fragment>',
      `vec2 bannerAt = vMapUv;
vec2 toRight = dFdx(vMapUv), upwards = dFdy(vMapUv);
if (toRight.x * upwards.y < toRight.y * upwards.x) {
  float k = bannerAt.x * ${count.toFixed(1)};
  bannerAt.x = (floor(k) + 1.0 - fract(k)) / ${count.toFixed(1)};
}
diffuseColor *= textureGrad(map, bannerAt, toRight, upwards);`,
    );
  };
  material.customProgramCacheKey = () => `banner ${count}`;
}

/** The road's materials, with photographs where the shared town has painted pictures. */
export function hdRoadMaterials(
  ground: THREE.Material,
  town: Town,
  t: Track,
  { setts, fans, paving, asphalt, old }: Record<RoadSurface, Pair>,
  stone: THREE.Texture,
): { materials: Record<RoadMaterial, THREE.Material>; textures: THREE.Texture[] } {
  const painted = roadMaterials(ground, town.banners);
  legibleBehind(painted.materials.banner, town.banners.length);
  const sienkiewicza = town.sections.find((s) => s.name === 'sienkiewicza')!;
  const bodzentynska = town.sections.find((s) => s.name === 'bodzentynska')!;
  // Along the road one unit of the texture is 3 m of setts.
  const at = (f: number) => ((f * t.length) / 3).toFixed(2);
  const photographed = {
    // The Rynek and the streets round it are laid in fans, Sienkiewicza in rows.
    setts: streetMaterial(setts, {
      repeat: 1.2,
      shine: 0.86,
      other: fans,
      where: `vStreet.y < ${at(sienkiewicza.from)} || vStreet.y > ${at(bodzentynska.from)}`,
      stone,
      wear: 'setts',
    }),
    paving: streetMaterial(paving, { repeat: 0.56, shine: 0.92, bump: 0.8, stone, wear: 'slabs' }),
    asphalt: streetMaterial(asphalt, {
      repeat: 4,
      bump: 0.7,
      calm: 0.55,
      tint: 0xf2f6ff,
      wear: 'tar',
    }),
    asphaltOld: streetMaterial(old, {
      repeat: 2,
      bump: 0.8,
      calm: 0.3,
      tint: 0xf4f7ff,
      wear: 'tar',
    }),
    kerb: streetMaterial(old, { repeat: 0.5, bump: 0.5, tint: 0xfff8ee, stone }),
    concrete: streetMaterial(old, { repeat: 1, bump: 0.6, tint: 0xfffaf2 }),
    ballast: streetMaterial(asphalt, { repeat: 1, tint: 0xfff0dd }),
  } satisfies Partial<Record<RoadMaterial, THREE.Material>>;
  for (const k of Object.keys(photographed) as (keyof typeof photographed)[])
    painted.materials[k].dispose();
  // (Sun and tyres have bleached the tarmac since.)
  photographed.asphalt.color.multiplyScalar(1.35);
  photographed.kerb.color.multiplyScalar(2.6);
  photographed.concrete.color.multiplyScalar(2.2);
  photographed.ballast.color.multiplyScalar(2);
  return { materials: { ...painted.materials, ...photographed }, textures: painted.textures };
}

/** Shader: no ground inside this outline. */
function cutOut(ring: P2[]): string {
  const [x0, x1, z0, z1] = bounds(ring).map((v) => v.toFixed(2));
  const points = ring.map((p) => `vec2(${p.map((v) => v.toFixed(2)).join()})`);
  return `if (vGround.x > ${x0} && vGround.x < ${x1} && vGround.z > ${z0} && vGround.z < ${z1}) {
  vec2 hole[${ring.length}] = vec2[${ring.length}](${points.join()});
  bool inside = false;
  for (int i = 0, j = ${ring.length - 1}; i < ${ring.length}; j = i++) {
    vec2 a = hole[i], b = hole[j];
    if ((a.y > vGround.z) != (b.y > vGround.z) &&
        vGround.x < (b.x - a.x) * (vGround.z - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  if (inside) discard;
}`;
}

/** The land: the painted map decides what lies where, photographs what it looks like. */
export function hdGround(
  t: Track,
  town: Town,
  { setts, paving, old }: Record<RoadSurface, Pair>,
  { colours, normals }: { colours: THREE.Texture; normals: THREE.Texture },
  holes: P2[][],
): { material: THREE.Material; floor: THREE.Material; textures: THREE.Texture[] } {
  const { textures, uniforms } = groundPictures(t, town, (c, k) => {
    // Little light gets down between houses, and rain splashes the foot of their walls.
    for (const b of town.map.buildings()) {
      if (b.dist > 200) continue;
      trace(c, town.paint, b.ring, k, true);
      for (const [w, a] of [
        [5, 0.1],
        [3, 0.14],
        [1.4, 0.2],
      ]) {
        c.strokeStyle = `rgba(38,36,32,${a})`;
        c.lineWidth = w * k;
        c.stroke();
      }
    }
  });
  const layer = MATERIALS.indexOf('grass').toFixed(1);
  const compile = (floor: boolean) => (s: THREE.WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, uniforms, {
      matColour: { value: colours },
      matNormal: { value: normals },
      slabMap: { value: paving.colour },
      slabBump: { value: paving.normal },
      settsMap: { value: setts.colour },
      tarMap: { value: old.colour },
      tarBump: { value: old.normal },
    });
    s.vertexShader = groundVertex(s.vertexShader);
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
${GROUND_PARS}
uniform mediump sampler2DArray matColour;
uniform mediump sampler2DArray matNormal;
uniform sampler2D slabMap;
uniform sampler2D slabBump;
uniform sampler2D settsMap;
uniform sampler2D tarMap;
uniform sampler2D tarBump;
float groundRough;
vec2 groundBump;
${NOISE}
${SLABS}`,
      )
      .replace(
        '#include <color_fragment>',
        `${floor ? '' : holes.map(cutOut).join('\n')}
${groundColour(town)}
// Which photograph: grass where it is green, slabs where it is light, else tarmac and gravel.
float light = dot(ground, vec3(0.3, 0.6, 0.1));
float slabs = (1.0 - green) * smoothstep(0.3, 0.42, light) * smoothstep(0.01, 0.05, ground.r - ground.b);
// (Sand is yellower than any slab.)
slabs *= 1.0 - smoothstep(0.14, 0.22, ground.r - ground.b);
float near = 1.0 - smoothstep(30.0, 130.0, dist);
vec3 lawn = texture(matColour, vec3(g / 2.0, ${layer})).rgb / 0.19;
lawn *= mix(1.0, texture(matColour, vec3(g / 13.7, ${layer})).g / 0.19, 0.6);
// (The photograph's autumn leaves would be out of season.)
lawn = mix(vec3(dot(lawn, vec3(0.33))), lawn, 0.35);
// Trodden down to the soil in places, and dry in others.
float trodden = soft2(g / 6.1) * 0.6 + soft2(g / 1.9 + 9.0) * 0.28 + soft2(g / 0.6) * 0.12;
float bare = smoothstep(0.68, 0.78, trodden) * near;
float dry = smoothstep(0.45, 0.85, soft2(g / 17.0) * 0.7 + soft2(g / 3.3) * 0.3);
vec3 slab = texture2D(slabMap, g / 3.2).rgb / vec3(0.36, 0.327, 0.294);
vec3 tar = texture2D(tarMap, g / 3.0).rgb / 0.132;
tar *= mix(1.0, texture2D(tarMap, g / 19.0).g / 0.132, 0.5);
vec3 look = mix(mix(tar, slab, slabs), lawn, green);
// (The map is painted lighter than granite is.)
ground *= mix(1.0, 0.62, slabs);
ground = mix(ground, ground * vec3(1.35, 1.08, 0.8), dry * 0.5 * green);
ground = mix(ground, vec3(0.2, 0.15, 0.1), bare * green * 0.85);
look = mix(look, tar * 0.7 + 0.3, bare * green * 0.85);
diffuseColor.rgb = ground * mix(vec3(1.0 + (bladed - 0.5) * mix(0.3, 0.9, green)), look, near * 0.85) * (0.8 + broad * 0.4);
vec3 nGrass = texture(matNormal, vec3(g / 2.0, ${layer})).rgb;
vec3 nHard = mix(texture2D(tarBump, g / 3.0).rgb, texture2D(slabBump, g / 3.2).rgb, slabs);
vec3 nAll = mix(nHard, nGrass, green);
groundBump = (nAll.xy * 2.0 - 1.0) * near;
groundRough = mix(1.0, nAll.z, near);
${SQUARE_ON_LAND}
${floor ? 'diffuseColor.rgb *= vColor.rgb;' : ''}`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = groundRough;')
      .replace(
        '#include <normal_fragment_maps>',
        `{
  vec3 up = inverseTransformDirection(normal, viewMatrix);
  up = normalize(up + vec3(groundBump.x, 0.0, -groundBump.y));
  normal = normalize((viewMatrix * vec4(up, 0.0)).xyz);
}`,
      );
  };
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff });
  material.onBeforeCompile = compile(false);
  // The same for a floor of its own, shaded by the colours of its corners.
  const floor = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true });
  floor.onBeforeCompile = compile(true);
  floor.customProgramCacheKey = () => 'ground floor';
  return { material, floor, textures };
}
