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
    ['street', o.repeat, o.bump, o.shine, o.calm, o.where, !!stone].join();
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
        `#include <common>\n${PARS}${other ? '\nuniform sampler2D otherMap;\nuniform sampler2D otherBump;' : ''}${stone ? `\nuniform mediump sampler2DArray matColour;${SLABS}` : ''}`,
      )
      .replace(
        '#include <color_fragment>',
        (other
          ? `if (${o.where}) ${read('otherMap', 'otherBump', 1.6)} else ${read('colourMap', 'bumpMap2', o.repeat)}`
          : read('colourMap', 'bumpMap2', o.repeat)) + `\nbumpAt = vStreet;${stone ? floor : ''}`,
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
    }),
    paving: streetMaterial(paving, { repeat: 0.56, shine: 0.92, bump: 0.8, stone }),
    asphalt: streetMaterial(asphalt, { repeat: 4, bump: 0.7, calm: 0.55, tint: 0xf2f6ff }),
    asphaltOld: streetMaterial(old, { repeat: 2, bump: 0.8, calm: 0.3, tint: 0xf4f7ff }),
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
vec3 slab = texture2D(slabMap, g / 3.2).rgb / vec3(0.36, 0.327, 0.294);
vec3 tar = texture2D(tarMap, g / 3.0).rgb / 0.132;
tar *= mix(1.0, texture2D(tarMap, g / 19.0).g / 0.132, 0.5);
vec3 look = mix(mix(tar, slab, slabs), lawn, green);
// (The map is painted lighter than granite is.)
ground *= mix(1.0, 0.62, slabs);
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
