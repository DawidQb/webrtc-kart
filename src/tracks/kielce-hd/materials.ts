import * as THREE from 'three';
import { buildingAtlas } from '../real-town/textures';
import type { KielceAssets, Layers } from './assets';
import {
  MATERIALS,
  MATERIAL_MEANS,
  MATERIAL_SIZES,
  ROOMS,
  WINDOWS,
  type MaterialName,
} from './names';
import { BESIDE, LEAK, RUN, RUNS, runsTexture } from './runs';

/**
 * What a face of the town is made of, as the number in its third texture coordinate: below
 * PAINTED the layers of the painted atlas (houses far away), then photographed materials, windows,
 * rooms behind glass, and whole fronts.
 */
export const CODE = {
  material: (m: MaterialName) => 32 + MATERIALS.indexOf(m),
  /**
   * Plaster that water runs down from the end of a sill: how far from there towards its middle
   * (m), plus 64 times the number of a run and 1024 times how strong it is (to 7); and how many
   * metres below it.
   */
  stained: 50,
  /** Plaster below eaves: a number, plus 16 times how much runs down (to 7); and metres below. */
  leaking: 51,
  /** Carved sandstone: how many strands of hair across, and metres along them. */
  carved: 52,
  /** Coloured glass, in slabs like the granite below. */
  tinted: 53,
  /** Clothes and skin: how glossy, and where between two white stripes. */
  cloth: 54,
  /** Smooth new render over insulation. */
  render: 55,
  /** Blocks of flats from afar: storeys and rooms, on the side of the loggias and the other. */
  flatsSun: 56,
  flatsBack: 57,
  /** Walls of shops and malls, drawn by the shader in the painted ones' measures. */
  retail: 58,
  glazing: 59,
  curtain: 60,
  perforated: 61,
  /** Slabs of polished granite, whose joints lie on the whole texture coordinates. */
  granite: 62,
  /** Smooth paint: railings, frames, cars. */
  paint: 63,
  window: (i: number) => 64 + i,
  room: (i: number) => 96 + i,
  front: (i: number) => 128 + i,
  /** The same picture, where it shows glass. */
  frontGlass: (i: number) => 192 + i,
} as const;

/** A byte that goes down to -127 holds a code less this. */
export const CODE_LESS = 100;

/** Shader: noise that changes softly, about 1 from one hill to the next. */
export const NOISE = `float soft2(vec2 v) {
  vec2 i = floor(v), f = fract(v);
  f = f * f * (3.0 - 2.0 * f);
  vec4 h = fract(sin(vec4(0.0, 1.0, 57.0, 58.0) + dot(mod(i, 289.0), vec2(1.0, 57.0))) * 43758.5453);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}`;

/** How much of the lit rooms comes through the panes on a sunny day. */
const BY_DAY = { mall: '0.05', shop: '0.2' };

/** How deep a room behind a shop window looks (m), and how wide its picture is. */
const ROOM = { deep: 1.6, wide: 3.4 };

export function arrayTexture(l: Layers | null, srgb: boolean): THREE.DataArrayTexture {
  const t = l?.depth
    ? new THREE.DataArrayTexture(l.data, l.width, l.height, l.depth)
    : new THREE.DataArrayTexture(new Uint8Array([128, 128, 200, 255]), 1, 1, 1);
  t.format = THREE.RGBAFormat;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = srgb ? 8 : 4;
  t.needsUpdate = true;
  return t;
}

/**
 * The wide shadow map's pixels are as large as a hand is long: on walls that the sun only grazes
 * they would throw stripes, unless looked up a little way in front of the wall.
 */
const FAR_SHADE = THREE.ShaderChunk.lights_fragment_begin.replace(
  'sunLightShadow = sunLightShadows[ i ];',
  `$&
sunLightShadow.shadowNormalBias += 0.24 * smoothstep(24.0, 34.0, vSunShadowWorldPosition.w);`,
);

const floats = (v: number[]) => `float[${v.length}](${v.map((x) => x.toFixed(4)).join(', ')})`;

/** The paint of Orzeszkowej 32, from the top down. */
export const BANDS = { flame: 0xe07a4c, butter: 0xeedb84, sand: 0xdabd86, jade: 0x4fae7e };
/** Not a colour: where the shader paints that block's kite (see ./flats). */
export const KITES = 0xff00ff;
const glsl = (hex: number) =>
  `vec3(${new THREE.Color(hex)
    .toArray()
    .map((v) => v.toFixed(4))
    .join(', ')})`;

const CONCRETE = MATERIALS.indexOf('concrete');

/** The one material of everything built: photographed surfaces, windows, fronts. */
export function townMaterial(assets: KielceAssets | null): {
  material: THREE.MeshStandardMaterial;
  textures: THREE.Texture[];
  /** How high up the wall with the kite ends. */
  kiteTop: { value: number };
} {
  const kiteTop = { value: 0 };
  const atlas = buildingAtlas(assets?.light ? 0.5 : 1);
  const colours = arrayTexture(assets?.colours ?? null, true);
  const normals = arrayTexture(assets?.normals ?? null, false);
  const pictures = arrayTexture(assets?.pictures ?? null, true);
  const fronts = arrayTexture(assets?.fronts ?? null, true);
  fronts.wrapS = fronts.wrapT = THREE.ClampToEdgeWrapping;
  const runs = runsTexture();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      atlas: { value: atlas },
      matColour: { value: colours },
      matNormal: { value: normals },
      pictures: { value: pictures },
      fronts: { value: fronts },
      runs: { value: runs },
      kiteTop,
    });
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec2 surface;
attribute vec4 made;
varying vec2 vSurface;
flat varying float vCode;
varying vec3 vWorld;
varying vec3 vFace;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vSurface = surface;
vCode = floor(made.w * 127.0 + ${CODE_LESS.toFixed(1)} + 0.5);
vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
vFace = normal;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform mediump sampler2DArray atlas;
uniform mediump sampler2DArray matColour;
uniform mediump sampler2DArray matNormal;
uniform mediump sampler2DArray pictures;
uniform mediump sampler2DArray fronts;
uniform mediump sampler2DArray runs;
const float RUNS = ${RUNS.toFixed(1)};
uniform float kiteTop;
varying vec2 vSurface;
flat varying float vCode;
varying vec3 vWorld;
varying vec3 vFace;
const float SIZES[${MATERIALS.length}] = ${floats(MATERIAL_SIZES)};
const float MEANS[${MATERIALS.length}] = ${floats(MATERIAL_MEANS)};
${NOISE}
float luck(vec2 v) { return fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453); }
/** 1 on lines of this half width along the edges of unit squares, soft from afar. */
float bars(float x, float half_) {
  float w = fwidth(x) * 0.7 + 1e-4;
  float d = 0.5 - abs(fract(x) - 0.5);
  return min(1.0, half_ / w) * (1.0 - smoothstep(half_ - w * 0.5, half_ + w, d));
}
/** 1 inside the rectangle (left, bottom, right, top), soft from afar. */
float within(vec2 p, vec4 r) {
  vec2 w = fwidth(p) * 0.6 + 1e-4;
  vec2 a = smoothstep(r.xy - w, r.xy + w, p) * (1.0 - smoothstep(r.zw - w, r.zw + w, p));
  return a.x * a.y;
}
/** Orzeszkowej 32, side of the stairs: a green kite, and each band coming down to a point. */
vec3 kites(vec3 at) {
  float u = dot(at.xz - vec2(1573.0, -1671.0), vec2(0.784, 0.621)) / 30.6;
  float edge = min(u, 1.0 - u);
  float down = (kiteTop - at.y) / 2.8;
  float soft = fwidth(down) + 0.004;
  vec3 c = mix(${glsl(BANDS.flame)}, ${glsl(BANDS.butter)}, smoothstep(3.2 - soft, 3.2 + soft, down));
  c = mix(c, ${glsl(BANDS.sand)}, smoothstep(-soft, soft, down - 6.4 - 5.4 * edge));
  vec3 jade = ${glsl(BANDS.jade)};
  c = mix(c, jade, smoothstep(-soft, soft, down - 9.5 - 7.0 * edge));
  float kite = abs(u - 0.5) / 0.47 + abs(down - 3.3) / 1.95 - 1.0;
  return mix(jade, c, smoothstep(-soft, soft, kite));
}
/** What is behind shop glass: a picture \`wide\` panes across, seen at an angle. */
vec3 inside(vec2 pane, float wide, float floor_, vec2 slide) {
  vec2 at = vec2(pane.x / wide, 1.0 - pane.y * 1.1);
  float shop = floor(at.x);
  vec2 k = at + slide * 0.42;
  float layer = floor(luck(vec2(shop, floor_)) * ${ROOMS.toFixed(1)});
  vec2 m = abs(mod(k - vec2(shop, 0.0) + 1.0, 2.0) - 1.0);
  return textureGrad(pictures, vec3(m, layer + ${WINDOWS.length.toFixed(1)}), dFdx(at), dFdy(at)).rgb;
}`,
      )
      .replace(
        '#include <color_fragment>',
        `int code = int(vCode + 0.5);
bool stained = code == 50;
bool leaking = code == 51;
if (stained || leaking) code = 32;
vec3 faceN = normalize(vFace) * (gl_FrontFacing ? 1.0 : -1.0);
vec3 faceT = abs(faceN.y) > 0.995 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(faceN.z, 0.0, -faceN.x));
vec3 faceB = cross(faceN, faceT);
// (Pictures start at their top.)
vec2 flatAt = vec2(dot(vWorld, faceT), -dot(vWorld, faceB));
vec2 bump = vec2(0.0);
float rough = 0.88;
float glass = 0.0;
float metal = 0.0;
vec3 room = vec3(0.0);
// Coated panes mirror more than a plain one, and each hangs a little askew.
float coat = 0.0;
vec2 askew = vec2(0.0);
// (Filmic tones make colours louder than they are.)
vec3 paint = vColor.rgb;
if (paint.r > 0.9 && paint.g < 0.05 && paint.b > 0.9) paint = kites(vWorld);
vec3 tone = mix(vec3(dot(paint, vec3(0.25, 0.65, 0.1))), paint, 0.82);
if (code < 32) {
  vec4 surf = texture(atlas, vec3(vSurface, vCode));
  glass = 1.0 - smoothstep(0.08, 0.4, surf.a);
  tone = surf.rgb * mix(vec3(1.0), tone * 1.08, smoothstep(0.6, 0.95, surf.a));
  bump = (texture(matNormal, vec3(flatAt / 1.8, 0.0)).xy * 2.0 - 1.0) * (1.0 - glass) * 0.8;
} else if (code >= 58 && code <= 61) {
  vec3 eye = normalize(vWorld - cameraPosition);
  vec2 slide = vec2(dot(eye, faceT), -dot(eye, faceB)) / max(0.25, -dot(eye, faceN));
  vec2 q = vSurface;
  if (code == 61) {
    // Golden sheets with holes of many sizes, three panels to a repeat.
    vec2 h = q * 9.0;
    float w = (fwidth(h.x) + fwidth(h.y)) * 0.6;
    vec2 c = fract(h) - 0.5, d = fract(h + 0.5) - 0.5;
    float r = 0.15 + 0.2 * luck(mod(floor(h), 27.0));
    float r2 = 0.05 + 0.08 * luck(mod(floor(h + 0.5), 27.0) + 5.0);
    float hole = max(1.0 - smoothstep(r - w, r + w, length(c)), 1.0 - smoothstep(r2 - w, r2 + w, length(d)));
    float seam = max(bars(q.x * 3.0, 0.012), bars(q.y * 3.0, 0.012));
    tone *= mix(1.0, 0.035, hole) * (1.0 - 0.4 * seam) * (0.94 + 0.12 * luck(floor(q * 3.0)));
    rough = mix(0.36, 0.9, hole);
    metal = 0.55 * (1.0 - hole);
  } else if (code == 60) {
    // Milky panes in black steel, five by four to a bay.
    float steel = max(max(bars(q.x, 0.035), bars(q.x * 5.0, 0.028)), bars(q.y * 4.0, 0.03));
    vec2 id = floor(q * vec2(5.0, 4.0));
    tone *= 0.88 + 0.16 * luck(id);
    room = tone * 0.13 * (1.0 - steel);
    tone = mix(tone, vec3(0.018, 0.02, 0.022), steel);
    glass = 0.4 * (1.0 - steel);
    rough = 0.45;
  } else {
    // Shop glass from floor to ceiling, or (58) below a plain wall.
    bool box = code == 58;
    vec2 pane = box ? vec2(q.x * 5.0, (fract(q.y) - 0.06) / 0.45) : vec2(q.x * 4.0, fract(q.y));
    float frame = max(bars(pane.x, 0.03), bars(pane.y / 0.73, 0.016));
    frame = max(frame, max(step(pane.y, 0.02), step(0.98, pane.y)));
    vec3 seen = inside(pane, 3.0, floor(q.y), slide) * 0.6;
    if (pane.y > 0.73) seen *= 0.25;
    if (box && (pane.y < 0.0 || pane.y > 1.0)) {
      float seam = max(bars(q.x * 4.0, 0.01), bars(q.y * 8.0, 0.02));
      float ledge = step(0.53, fract(q.y)) * step(fract(q.y), 0.59);
      tone = mix(tone * (1.0 - 0.3 * seam), vec3(0.62), ledge);
      rough = 0.6;
    } else {
      // In daylight the street outside is far brighter than any shop: little of it comes through.
      room = seen * ${BY_DAY.mall} * (1.0 - frame);
      tone = vec3(0.03) * frame;
      glass = coat = 1.0 - frame;
      rough = 0.4;
      vec2 id = vec2(floor(pane.x), floor(q.y) * 2.0 + step(0.73, pane.y));
      askew = vec2(luck(id), luck(id + 17.3)) - 0.5;
    }
  }
} else if (code == 55) {
  tone *= mix(1.0, texture(matColour, vec3(flatAt / 1.8, 0.0)).g / MEANS[0], 0.4);
  bump = (texture(matNormal, vec3(flatAt / 1.8, 0.0)).xy * 2.0 - 1.0) * 0.6;
} else if (code == 56 || code == 57) {
  // Rooms 3 m wide and storeys 2.8 m high: loggias in pairs beside pairs of windows, or stairs.
  vec2 at = fract(vSurface);
  vec2 id = floor(vSurface);
  float k = mod(id.x + 0.01, 4.0);
  float some = luck(id + floor(vWorld.xz / 40.0));
  float grain = texture(matColour, vec3(flatAt / 1.8, 0.0)).g / MEANS[0];
  tone *= mix(1.0, grain, 0.45);
  if (code == 56 && k < 1.9) {
    float open = within(at, vec4(0.03, 0.0, 0.97, 0.93));
    float glazed = step(0.84, some);
    float pane = max(within(at, vec4(0.1, 0.05, 0.36, 0.79)), within(at, vec4(0.42, 0.31, 0.92, 0.79)));
    vec3 back = mix(tone * 0.42, vec3(0.05, 0.055, 0.06), pane);
    vec3 shut = mix(vec3(0.72), vec3(0.06, 0.07, 0.08), 1.0 - bars(at.x * 3.0, 0.05));
    tone = mix(tone, mix(back, shut, glazed), open);
    float rail = within(at, vec4(0.01, -0.03, 0.99, 0.37));
    tone = mix(tone, vec3(0.8, 0.79, 0.76) * mix(1.0, 0.55, within(at, vec4(0.0, 0.36, 1.0, 0.385))), rail);
    glass = 0.5 * open * (1.0 - rail) * mix(pane, 1.0, glazed);
  } else {
    vec4 hole = code == 57 && k > 1.9 && k < 2.9 ? vec4(0.29, 0.48, 0.71, 0.82) : vec4(0.254, 0.307, 0.746, 0.8);
    float pane = within(at, hole);
    float frame = pane * (1.0 - within(at, hole + vec4(0.022, 0.024, -0.022, -0.024)));
    frame = max(frame, pane * within(at, vec4(0.49, 0.0, 0.51, 1.0)));
    vec3 behind = mix(vec3(0.05, 0.055, 0.06), vec3(0.34, 0.34, 0.33), step(0.45, some) * 0.6);
    tone = mix(tone, mix(behind, vec3(0.8), frame), pane);
    glass = 0.8 * pane * (1.0 - frame);
    coat = 0.35 * pane * (1.0 - frame);
  }
} else if (code == 62 || code == 53) {
  vec2 q = vSurface;
  q.x += 0.5 * mod(floor(q.y), 2.0);
  float joint = max(bars(q.x, 0.008), bars(q.y, 0.014));
  tone *= (0.75 + 0.5 * luck(floor(q))) * (1.0 - 0.6 * joint);
  glass = 1.0 - joint;
  coat = 0.3 * glass;
  if (code == 62) {
    // Stone, however well it is polished: a dull mirror over crystals, light and dark.
    float close = 1.0 - smoothstep(0.2, 0.8, fwidth(flatAt.x * 60.0) + fwidth(flatAt.y * 60.0));
    float crystal = luck(floor(flatAt * 60.0)) + luck(floor(flatAt * 27.0 + 3.7)) - 1.0;
    tone *= 1.0 + 0.55 * crystal * close;
    glass *= 0.42;
    coat = 0.0;
  }
  askew = (vec2(luck(floor(q)), luck(floor(q) + 9.1)) - 0.5) * 0.6;
} else if (code == 54) {
  float s = vSurface.y;
  float w = fwidth(s) * 0.7 + 1e-4;
  float stripe = smoothstep(0.25 - w, 0.25 + w, abs(fract(s) - 0.5)) * step(0.01, s);
  tone = mix(tone, vec3(0.75), stripe * (1.0 - smoothstep(0.4, 1.0, w)));
  float soft = 1.0 - smoothstep(0.05, 0.3, vSurface.x);
  // Soft folds. (By the place, not by the face: the limbs are round.)
  vec3 q3 = vWorld * vec3(9.0, 21.0, 9.0);
  vec2 fold = vec2(sin(q3.x + q3.y + 2.0 * sin(q3.z)), sin(q3.z - q3.y * 0.8 + 2.0 * sin(q3.x)));
  bump = fold * 0.12 * soft;
  tone *= 1.0 + 0.05 * (fold.x + fold.y) * soft;
  rough = mix(0.95, 0.22, vSurface.x);
} else if (code == 52) {
  // Wavy strands of hair under the chisel, in locks. (Where there are none, it is plain stone.)
  vec2 q = vSurface;
  vec2 a = vec2(q.y * 13.0 + q.x * 0.9, q.y * 29.0 - q.x * 1.7);
  float s = q.x + 0.42 * sin(a.x) + 0.25 * sin(a.y);
  float c = q.y * 9.0 + q.x * 0.35;
  float lock = q.x * 0.21 + 0.3 * sin(c);
  float sharp = 1.0 - smoothstep(0.3, 0.9, fwidth(s));
  float hair = cos(6.2832 * s) * sharp;
  float tuft = cos(6.2832 * lock);
  // (How they change with x and with y. By the pixel, the slopes would come out in steps.)
  vec2 ds = vec2(1.0 + 0.378 * cos(a.x) - 0.425 * cos(a.y), 5.46 * cos(a.x) + 7.25 * cos(a.y));
  vec2 dl = vec2(0.21 + 0.105 * cos(c), 2.7 * cos(c));
  vec2 steep = -6.2832 * (0.0011 * sin(6.2832 * s) * sharp * ds + 0.0036 * sin(6.2832 * lock) * dl);
  vec3 px = dFdx(vWorld), py = dFdy(vWorld);
  vec3 r1 = cross(py, faceN), r2 = cross(faceN, px);
  float det = dot(px, r1);
  vec3 slope = (dot(dFdx(q), steep) * r1 + dot(dFdy(q), steep) * r2) * sign(det) / max(abs(det), 1e-9);
  bump = -vec2(dot(slope, faceT), dot(slope, faceB));
  bump *= 0.45 / max(0.45, length(bump));
  bool plain = fwidth(q.x) < 1e-6;
  vec3 grain = texture(matColour, vec3(flatAt / 1.1, ${CONCRETE}.0)).rgb / MEANS[${CONCRETE}];
  tone *= mix(vec3(1.0), grain, 0.55);
  // Dirt stays in the grooves.
  if (!plain) tone *= 0.98 + 0.13 * hair + 0.12 * tuft;
  rough = 0.93;
  // The bright paving round it shines up at it.
  room = tone * 0.05;
} else if (code < 63) {
  int m = code - 32;
  vec2 at = flatAt / SIZES[m];
  // (Once more, much larger, against the eye finding the repeats.)
  float broad = texture(matColour, vec3(at * 0.137 + 0.31, float(m))).g / MEANS[m];
  vec3 grain = texture(matColour, vec3(at, float(m))).rgb / MEANS[m];
  // (Plaster is painted: its picture was not.)
  if (m < 2) grain = mix(vec3(1.0), vec3(grain.g), 0.45);
  tone *= grain * mix(1.0, broad, m < 2 ? 0.25 : 0.45);
  vec3 n = texture(matNormal, vec3(at, float(m))).rgb;
  bump = n.xy * 2.0 - 1.0;
  rough = n.z;
} else if (code == 63) {
  rough = 0.42;
} else if (code < 96) {
  vec4 p = texture(pictures, vec3(vSurface, float(code - 64)));
  glass = smoothstep(0.95, 0.55, p.a);
  tone = p.rgb * mix(tone, vec3(0.62), glass);
  rough = 0.5;
  // (Two panes mirror more than one, and that is all one sees of a dark room.)
  coat = mix(0.62, 0.35, smoothstep(0.03, 0.22, dot(tone, vec3(0.33)))) * glass;
} else if (code < 128) {
  // A room: its far wall slides behind the pane as you pass.
  vec3 eye = normalize(vWorld - cameraPosition);
  vec2 slide = vec2(dot(eye, faceT), -dot(eye, faceB)) / max(0.18, -dot(eye, faceN));
  vec2 at = vSurface + slide * ${(ROOM.deep / ROOM.wide).toFixed(3)};
  at = abs(mod(at + 1.0, 2.0) - 1.0);
  room = texture(pictures, vec3(at, float(code - 96 + ${WINDOWS.length}))).rgb * tone * ${BY_DAY.shop};
  tone = vec3(0.0);
  glass = 1.0;
  coat = 0.6;
} else {
  bool pane = code >= 192;
  tone = texture(fronts, vec3(vSurface, float(code - (pane ? 192 : 128)))).rgb * tone;
  glass = pane ? 0.8 : 0.0;
  bump = (texture(matNormal, vec3(flatAt / 1.8, 0.0)).xy * 2.0 - 1.0) * (1.0 - glass) * 0.7;
}
// Near the ground rain splashes dirt up the walls. (The corners know how high they are.)
float above = (vColor.a - 0.55) * 20.0;
if ((code < 34 || code == 55 || code == 38) && abs(faceN.y) < 0.3 && above > -0.1 && above < 2.0) {
  float along = flatAt.x;
  float wet = above + 0.55 * soft2(vec2(along * 2.3, above * 1.1)) + 0.35 * soft2(vec2(along * 0.5, 7.0));
  tone *= mix(vec3(1.0), vec3(0.66, 0.63, 0.57), smoothstep(1.15, 0.2, wet) * (1.0 - glass));
}
if (stained || leaking) {
  float dirt = 0.0;
  if (stained) {
    // (How far from the end of the sill comes with a number: which run it is, and how strong.)
    float id = floor(vSurface.x / 64.0 + 0.5);
    float side = vSurface.x - id * 64.0;
    float kind = mod(id, RUNS);
    vec2 at = vec2(side + ${BESIDE.toFixed(2)}, vSurface.y) / vec2(${RUN.wide.toFixed(1)}, ${RUN.high.toFixed(1)});
    dirt = texture(runs, vec3(clamp(at, 0.0, 1.0), kind)).r;
    vec2 along = vec2(flatAt.x, vSurface.y) / vec2(${RUN.wide.toFixed(1)}, ${RUN.high.toFixed(1)});
    dirt += texture(runs, vec3(along, mod(kind * 5.0 + 3.0, RUNS))).b * step(0.0, side);
    // (What gets past the end of the sill does so in drops, not along a line.)
    dirt *= max(smoothstep(-0.05, 0.0, side), smoothstep(0.02, 0.25, vSurface.y));
    dirt *= floor(id / RUNS) / 7.0;
  } else {
    // Now and then the gutter leaks, or the board under the eaves.
    // (The same all over the wall, but for what is lost on the way here.)
    float number = floor(vSurface.x + 0.5);
    float much = floor(number / RUNS) / 7.0;
    vec2 at = vec2(flatAt.x / 2.9 + number * 0.37, vSurface.y);
    vec2 id = vec2(floor(at.x), number);
    float where = (fract(at.x) - 0.5) * 2.9 + (luck(id) - 0.5) * 0.7;
    float size = ${LEAK.toFixed(1)} * mix(0.75, 1.15, luck(id + 3.1));
    vec2 q = vec2(where / size + 0.5, at.y / (size * 2.0));
    vec2 unit = vec2(1.0, 0.5) / size;
    float there = step(luck(id + 7.7), 0.15 + 0.5 * much) * step(abs(q.x - 0.5), 0.5);
    dirt = there * textureGrad(runs, vec3(q, floor(luck(id + 1.3) * RUNS)), dFdx(flatAt) * unit, dFdy(flatAt) * unit).g;
    // And soot stays where no rain washes it off.
    dirt += 0.35 * smoothstep(0.9, 0.0, at.y) * smoothstep(0.25, 0.8, soft2(vec2(flatAt.x * 0.6, 5.0 + number)));
    dirt *= 0.3 + 0.7 * much;
  }
  // It gathers in the hollows of the plaster, and turns green where the sun never comes.
  float hollow = 1.0 - texture(matColour, vec3(flatAt / 1.1, 0.0)).g / MEANS[0];
  dirt = min(0.92, dirt * clamp(1.0 + 1.7 * hollow, 0.45, 1.6));
  float damp = smoothstep(0.1, 0.8, -faceN.z) * soft2(vec2(flatAt.x * 0.13, 2.0));
  tone *= mix(vec3(1.0), mix(vec3(0.15, 0.135, 0.115), vec3(0.15, 0.155, 0.095), damp), dirt);
}
rough = mix(rough, 0.06, glass);
metal = max(metal, coat);
diffuseColor.rgb = mix(tone, vec3(0.23, 0.28, 0.29), coat);
vec3 paneN = faceN;`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace(
        '#include <normal_fragment_maps>',
        `{
  // Bumps finer than a pixel only sparkle.
  bump *= 1.0 - smoothstep(18.0, 70.0, length(vViewPosition));
  vec3 n = faceT * bump.x + faceB * bump.y + faceN * sqrt(max(0.05, 1.0 - dot(bump, bump)));
  // Panes are never quite flat: the houses opposite wobble in them.
  n += glass * mix(0.012, 0.003, coat) * vec3(sin(vWorld.y * 5.0 + vWorld.x), 0.0, sin(vWorld.y * 4.1 + vWorld.z));
  n += coat * 0.03 * (faceT * askew.x + faceB * askew.y);
  paneN = normalize(n);
  normal = normalize((viewMatrix * vec4(n, 0.0)).xyz);
}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += room;',
      )
      .replace('#include <lights_fragment_begin>', FAR_SHADE)
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
// How much of the sky the place sees.
reflectedLight.indirectDiffuse *= vColor.a;
reflectedLight.indirectSpecular *= mix(vColor.a * vColor.a, 0.9, glass);
if (glass > 0.01) {
  // The other side of the street in the panes: trees and houses before the sky, paving below.
  vec3 r = reflect(normalize(vWorld - cameraPosition), paneN);
  vec3 hit = vWorld + r * (26.0 / max(0.08, dot(r, faceN)));
  float along = dot(hit, faceT) / 9.0;
  float up = hit.y - cameraPosition.y + 1.5;
  float line = 5.5 + 5.0 * mix(luck(vec2(floor(along), 3.0)), luck(vec2(floor(along) + 1.0, 3.0)), smoothstep(0.42, 0.58, fract(along)));
  float soft = 0.9 + fwidth(up);
  float there = smoothstep(line + soft, line - soft, up);
  vec3 seen = mix(vec3(0.3, 0.36, 0.25), vec3(0.56, 0.52, 0.47), luck(vec2(floor(along + 0.5), 8.0)));
  seen *= 0.8 + 0.4 * luck(vec2(floor(along * 4.0), floor(up / 2.8)));
  // (Under trees and eaves it is darker than out in the open.)
  seen *= mix(0.55, 1.0, smoothstep(0.0, 5.0, up));
  seen = mix(seen, vec3(0.5), smoothstep(0.4, -0.4, up));
  // (As bright as things are in the sun, and as much of it as such a pane mirrors.)
  vec3 mirror = mix(vec3(0.04), diffuseColor.rgb, metal);
  mirror += (1.0 - mirror) * pow(1.0 - clamp(dot(r, paneN), 0.0, 1.0), 5.0);
  reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, seen * mirror * 0.95, there * glass);
}`,
      );
  };
  return { material, textures: [atlas, colours, normals, pictures, fronts], kiteTop };
}
