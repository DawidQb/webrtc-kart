import type { P2 } from '../real-town/roof';
import { KIELEK } from './boar';
import { MATERIAL_MEANS, MATERIALS } from './names';

/**
 * The floor of Plac Artystów (2006, by B&B Arch-Studio): smooth grey slabs of a metre, and in
 * them, every five metres, a square of light granite round a lamp in the ground. Small setts and
 * a band of granite part it from Sienkiewicza, a gutter of rusty steel from the setts under the
 * pillars; towards the park come rows of blocks the colour of sand. Measured in photographs on
 * inwestycje.kielce.pl of July 2006 and May 2014; which way it runs comes from the fountain on
 * OpenStreetMap. It covers the road, too: the race crosses the square, there is no street in it.
 */

/** The corner by the fountain where the squares of granite begin, and the way to the west. */
const FROM: P2 = [-260.02, 47.64];
const WEST: P2 = [-0.9593, -0.2823];
const AWAY: P2 = [WEST[1], -WEST[0]];
/** How far it reaches (m): to the west, and away from Sienkiewicza. */
const REACH = { west: [-25.5, 30], away: [-2.35, 60] };
/** Sienkiewicza: a point in the middle of it, the way along it, and half its width with setts. */
const STREET: P2 = [-256.33, 34.97];
const ALONG: P2 = [-0.893, -0.45];
const HALF = 5.5;

/**
 * The rusty gutter runs before the pillars, along the block: metres from the middle of Sienkiewicza
 * the way it goes. (In reality it is five metres further east, where the race comes by.)
 */
const GUTTER = 11.9;
/** The slabs end here: first come setts, then granite as far as the floor reaches. */
const EDGE = [-0.75, -1.15];
/** From here on the blocks the colour of sand, in rows round a place in the park. */
const SAND = 43;
const ROUND: P2 = [-4, 90];

/** Metres to the west and away from the street, from the corner of a square of granite; and back. */
export const onFloor = ([x, z]: P2): P2 => [
  (x - FROM[0]) * WEST[0] + (z - FROM[1]) * WEST[1],
  (x - FROM[0]) * AWAY[0] + (z - FROM[1]) * AWAY[1],
];
export const floorAt = (west: number, away: number): P2 => [
  FROM[0] + west * WEST[0] + away * AWAY[0],
  FROM[1] + west * WEST[1] + away * AWAY[1],
];
export const isFloor = (at: P2): boolean => {
  const [a, b] = onFloor(at);
  return a > REACH.west[0] && a < REACH.west[1] && b > REACH.away[0] && b < REACH.away[1];
};

const f = (v: number) => v.toFixed(4);
const v2 = ([a, b]: readonly number[]) => `vec2(${f(a)}, ${f(b)})`;
const LAYER = MATERIALS.indexOf('concrete');
const dot = ([a, b]: P2, [c, d]: P2) => a * c + b * d;
/** Shader: how far along Sienkiewicza a place `p` on the floor is. */
const alongStreet = `(${f(dot([FROM[0] - STREET[0], FROM[1] - STREET[1]], ALONG))} + dot(p, ${v2([dot(WEST, ALONG), dot(AWAY, ALONG)])}))`;

/** Shader: `slabsAt` a place on the map, whether there are any, and `squareFloor` with their colour. */
export const SLABS = `
vec2 slabsAt(vec2 xz) {
  vec2 d = xz - ${v2(FROM)};
  return vec2(dot(d, ${v2(WEST)}), dot(d, ${v2(AWAY)}));
}
bool slabsHere(vec2 p) {
  return p.x > ${f(REACH.west[0])} && p.x < ${f(REACH.west[1])} && p.y > ${f(REACH.away[0])} && p.y < ${f(REACH.away[1])};
}
float slabChance(vec2 c) {
  vec3 p = fract(vec3(c.xyx) * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
// How much of a pixel (w wide) is the joint between stones, d from it.
float slabJoint(vec2 d, vec2 w, float wide) {
  vec2 j = clamp((wide * 0.5 + w * 0.5 - d) / w, 0.0, 1.0) * min(vec2(1.0), wide / w);
  return max(j.x, j.y);
}
float slabEdge(float inside, float w) { return clamp(inside / w + 0.5, 0.0, 1.0); }
// The colour of the floor, how rough it is, and which way its stones lean (west, away).
void squareFloor(vec2 p, mediump sampler2DArray stone, out vec3 colour, out vec2 lean, out float rough) {
  vec2 gx = dFdx(p), gy = dFdy(p);
  vec2 w = max(abs(gx) + abs(gy), vec2(1e-4));
  float px = max(w.x, w.y);
  float fine = 1.0 - smoothstep(0.004, 0.02, px);
  float grit = mix(0.5, slabChance(floor(p * 150.0)), fine);
  // The slabs: sawn stone with a grain across the square, each a little different.
  vec2 id = floor(p);
  float one = slabChance(id), two = slabChance(id + 17.3);
  vec2 grain = vec2(0.21, 0.74);
  float vein = textureGrad(stone, vec3(p * grain + vec2(one, two) * 7.0, ${LAYER}.0), gx * grain, gy * grain).r / ${f(MATERIAL_MEANS[LAYER])};
  float broad = textureGrad(stone, vec3(p * 0.043, ${LAYER}.0), gx * 0.043, gy * 0.043).r / ${f(MATERIAL_MEANS[LAYER])};
  colour = vec3(0.186, 0.193, 0.2) * (0.9 + 0.2 * one) * mix(1.0, vein, 0.85) * mix(1.0, broad, 0.6);
  // (It was yellow once, and still is where fewer feet go.)
  colour = mix(colour, colour * vec3(1.1, 1.0, 0.84), smoothstep(0.65, 1.0, two) * 0.5);
  colour *= 1.0 - 0.6 * slabJoint(0.5 - abs(fract(p) - 0.5), w, 0.012);
  lean = (vec2(one, two) - 0.5) * 0.02;
  rough = 0.78;
  // The squares of granite: light slabs around, darker and warmer ones within, then the lamp.
  vec2 q = abs(mod(p - 1.0 + 2.5, 5.0) - 2.5);
  float r = max(q.x, q.y);
  float faint = smoothstep(0.8, 3.0, px);
  float light = mix(slabEdge(1.0 - r, px), 0.16, faint), warm = mix(slabEdge(0.5 - r, px), 0.04, faint);
  vec2 half2 = 0.25 - abs(fract(p * 2.0) - 0.5) * 0.5;
  float tile = slabChance(floor(p * 2.0) + 5.1);
  vec3 granite = mix(vec3(0.302, 0.32, 0.352) * (0.8 + 0.4 * grit), vec3(0.27, 0.25, 0.21) * (0.6 + 0.8 * grit), warm);
  granite *= (0.94 + 0.12 * tile) * mix(1.0, broad, 0.5) * (1.0 - 0.45 * slabJoint(half2, w, 0.008));
  colour = mix(colour, granite, light);
  float frame = slabEdge(0.14 - r, px), glass = slabEdge(0.115 - r, px);
  colour = mix(mix(colour, vec3(0.07, 0.068, 0.065), frame), vec3(0.08, 0.15, 0.15), glass);
  rough = mix(rough, 0.12, glass);
  // Small setts beside the gutter and along the street.
  float beyond = ${alongStreet} - ${f(GUTTER)};
  float setts = max(slabEdge(beyond - 0.2, w.x), slabEdge(${f(EDGE[0])} - p.y, w.y));
  if (setts > 0.0) {
    vec2 s = p * 10.0;
    s.x += 0.5 * mod(floor(s.y), 2.0) + 0.3 * slabChance(vec2(floor(s.y), 3.0));
    float cube = slabChance(floor(s) + 40.0), seen = 1.0 - smoothstep(0.03, 0.12, px);
    vec3 c = mix(vec3(0.21, 0.208, 0.2), vec3(0.24, 0.205, 0.16), step(0.8, cube) * seen);
    c *= mix(0.86, (0.72 + 0.5 * slabChance(floor(s) + 9.0)) * (0.8 + 0.4 * grit), seen);
    c *= 1.0 - 0.65 * slabJoint((0.5 - abs(fract(s) - 0.5)) * 0.1, w, 0.012);
    colour = mix(colour, c * mix(1.0, broad, 0.6), setts);
    lean = mix(lean, (fract(s) - 0.5) * 0.5 * seen, setts);
    rough = mix(rough, 0.85, setts);
  }
  float gutter = slabEdge(0.1 - abs(beyond - 0.1), w.x) * step(${f(EDGE[0])}, p.y);
  colour = mix(colour, vec3(0.11, 0.06, 0.043) * (0.8 + 0.4 * grit) * vein, gutter);
  // A band of light granite is the first thing of the square one comes to.
  float band = slabEdge(${f(EDGE[1])} - p.y, w.y);
  vec2 b = vec2(p.x / 0.9, (p.y - ${f(EDGE[1])}) / 0.6);
  vec3 long2 = vec3(0.295, 0.299, 0.31) * (0.9 + 0.2 * slabChance(floor(b) + 70.0)) * (0.85 + 0.3 * grit);
  long2 *= mix(1.0, broad, 0.5) * (1.0 - 0.5 * slabJoint((0.5 - abs(fract(b) - 0.5)) * vec2(0.9, 0.6), w, 0.01));
  colour = mix(colour, long2, band);
  lean *= 1.0 - band;
  float sand = slabEdge(p.y - ${f(SAND)}, w.y);
  if (sand > 0.0) {
    vec2 o = p - ${v2(ROUND)};
    vec2 s = vec2(atan(o.x, -o.y) * ${f((ROUND[1] - SAND) / 0.2)}, length(o) / 0.15);
    s.x += 0.5 * mod(floor(s.y), 2.0);
    float seen = 1.0 - smoothstep(0.04, 0.16, px);
    vec3 c = vec3(0.33, 0.285, 0.215) * mix(0.95, (0.85 + 0.25 * slabChance(floor(s))) * (0.85 + 0.3 * grit), seen);
    c *= 1.0 - 0.5 * slabJoint((0.5 - abs(fract(s) - 0.5)) * vec2(0.2, 0.15), vec2(px), 0.012);
    colour = mix(colour, c * mix(1.0, broad, 0.6), sand);
    lean *= 1.0 - sand;
    rough = mix(rough, 0.9, sand);
  }
}`;

/** Shader: the land there is the square's, but for Kiełek's round place. */
const onLand = `dot(vGround.xz - ${v2(KIELEK)}, vGround.xz - ${v2(KIELEK)}) > 112.0`;

/**
 * Shader, once the land has its colour, its bumps and how rough it is: the floor of the square,
 * and north of it the bit of Sienkiewicza that the race leaves out, with its setts and pavement.
 */
export const SQUARE_ON_LAND = `
vec2 square = slabsAt(vGround.xz);
if (slabsHere(square) && ${onLand}) {
  vec3 stones;
  vec2 lean;
  float rough, bare = 1.0 - green;
  squareFloor(square, matColour, stones, lean, rough);
  diffuseColor.rgb = mix(diffuseColor.rgb, stones, bare);
  groundRough = mix(groundRough, rough, bare);
}
vec2 street = mat2(${v2([ALONG[1], ALONG[0]])}, ${v2([-ALONG[0], ALONG[1]])}) * (vGround.xz - ${v2(STREET)});
if (abs(square.x) < 32.0 && square.y < ${f(REACH.away[0])} && abs(street.x) < ${f(HALF + 3)}) {
  float w = max(fwidth(street.x), 1e-4), off = abs(street.x) - ${f(HALF)};
  vec2 at = street / 2.5;
  vec3 stones = mix(texture2D(settsMap, at).rgb * mix(1.0, texture2D(settsMap, at * 0.171).g / texture2D(settsMap, at, 12.0).g, 0.4), slab * vec3(0.31, 0.3, 0.27), slabEdge(off, w));
  stones = mix(stones, vec3(0.3), slabEdge(0.12 - abs(off - 0.12), w));
  diffuseColor.rgb = stones;
  groundRough = 0.85;
}`;
