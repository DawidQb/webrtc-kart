import * as THREE from 'three';
import { SCREAM, SWELL } from './night';
import { isHall, SWAP, type Room, type RoomId } from './rooms';

/**
 * The painters' hands. Everything in a picture (its land, its things and its backdrop) is drawn
 * by one shader written in that painter's manner: van Gogh's dashes, Hokusai's flat blocks,
 * Seurat's dots, Klimt's gold …
 *
 * A picture's walls show no wall but what would be seen in that direction (`sky_*`), or the
 * ground going on (`ground_*`), so the small closed room looks endless. Vertex colours carry the
 * paint; two special values mark the ground and the backdrop.
 */

/** Vertex colours (red channel) that stand for the picture's own ground and backdrop. */
export const GROUND = -1;
export const BACKDROP = -2;
/** Squares that run along a line to the beat: green is the distance along it, blue its lane. */
export const RUNNING = -3;

const rgb = (hex: number) => {
  const p = (s: number) => (((hex >> s) & 255) / 255).toFixed(4);
  return `vec3(${p(16)}, ${p(8)}, ${p(0)})`;
};

const COMMON = /* glsl */ `
uniform float uTime;
uniform float uMid;
uniform float uLow;
uniform float uFog;
uniform vec3 uSun;
uniform vec3 uGateA;
uniform vec3 uGateB;
varying vec3 vPaint;
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vNormal;

/** Size of a pixel on what is being painted (m), and how far away it is. */
float gPx;
float gDist;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
    mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  return vn(p) * .55 + vn(p * 2.1 + 7.3) * .29 + vn(p * 4.3 + 3.1) * .16;
}
/** Rows of dashes: a random number for each, and where we are across and along it (0..1). */
vec3 dash(vec2 q, float around) {
  float row = floor(q.y);
  float x = q.x + hash(vec2(row, 7.)) * 13.;
  float cell = floor(x);
  return vec3(hash(vec2(mod(cell, around), row)), fract(q.y), fract(x));
}
/** The shape of a dash, \`long\` times as long as it is thick, with round ends (0..1). */
float cap(vec3 k, float long_) {
  vec2 p = vec2(max(0., .5 - min(k.z, 1. - k.z) * long_), k.y - .5);
  return smoothstep(.52, .4, length(p));
}
/**
 * Brushstrokes laid over each other, so that no ground shows between them: a random number for
 * the topmost one, and its light (ridges the bristles left, a shade under its edge).
 */
vec2 laid(vec2 q, float around, float long_) {
  vec3 a = dash(q, around), b = dash(q + vec2(.45, .5), around);
  float on = cap(b, long_);
  vec3 k = on > .5 ? b : a;
  float ridge = vn(vec2(k.z * 2. + k.x * 40., k.y * 7. + k.x * 90.));
  float edge = on > .5 ? smoothstep(.5, .95, on) : 1. - .35 * smoothstep(.0, .5, on);
  return vec2(k.x, (.72 + .28 * edge) * (.84 + .32 * ridge));
}
/** Details of this size (m) can be seen from here (0..1). */
float seen(float size) { return 1. - smoothstep(.22, .65, gPx / size); }
/** Noise that repeats every \`n\` along x: for rings round the horizon, without a seam. */
float vnp(vec2 p, float n) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  float a = mod(i.x, n), b = mod(i.x + 1., n);
  return mix(mix(hash(vec2(a, i.y)), hash(vec2(b, i.y)), f.x),
    mix(hash(vec2(a, i.y + 1.)), hash(vec2(b, i.y + 1.)), f.x), f.y);
}
float fbmp(vec2 p, float n) {
  return vnp(p, n) * .55 + vnp(p * vec2(2., 2.1) + vec2(7., 7.3), n * 2.) * .29
    + vnp(p * vec2(4., 4.3) + vec2(3., 3.1), n * 4.) * .16;
}
float az(vec3 d) { return atan(d.z, d.x) / 6.28318531 + .5; }
/** Angle from the direction \`a\` (radians, -pi..pi). */
float from(vec3 d, float a) {
  float c = cos(a), s = sin(a);
  return atan(d.z * c - d.x * s, d.x * c + d.z * s);
}
`;

/** One painter: haze (what far things fade into), sky, ground and brush. */
interface Manner {
  haze: number;
  /** How far one sees before the haze (m). */
  far: number;
  glsl: string;
}

/** Which of the twelve lights in van Gogh's sky is the moon. */
const MOON = 6;

const MANNERS: Record<RoomId, Manner> = {
  starry: {
    haze: 0x3a62a4,
    far: 260,
    glsl: /* glsl */ `
vec3 sky_starry(vec3 d) {
  float e = asin(clamp(d.y, -1., 1.));
  vec2 q = vec2(az(d) * 20., e * 3.1831);
  float wave = .3 * sin(q.x * 1.256637) + .16 * sin(q.x * 2.513274 + q.y * 2.);
  float hill = .42 + .2 * sin(q.x * .942478 + 1.) + .13 * sin(q.x * 2.199115);
  if (q.y < hill) {
    // The Alpilles.
    float deep = (hill - q.y) / hill;
    vec2 k = laid(vec2(q.x * 3., (q.y - hill) * 17.), 60., 6.);
    vec3 c = mix(${rgb(0x4a73b8)}, ${rgb(0x1d3566)}, deep);
    c = mix(c, ${rgb(0x7fa3c4)}, step(.8, k.x) * .6);
    return c * (.8 + .4 * k.x) * k.y * smoothstep(0., .035, hill - q.y);
  }
  float best = 9., big = 0., id = 0.;
  vec2 to = vec2(0.);
  for (int i = 0; i < 12; i++) {
    float f = float(i);
    vec2 c = vec2((f + .5) * 1.6667 + hash(vec2(f, 3.)) - .5, 1. + 1.1 * hash(vec2(f, 9.)));
    float r = .36 + .26 * hash(vec2(f, 5.));
    float g = step(.5, mod(f, 3.) - 1.);
    if (g > 0.) { r = .92; c.y = 1.45 + .25 * sin(f); }
    if (i == ${MOON}) { r = .78; c = vec2(10.95, 1.3); }
    vec2 v = q - c;
    v.x -= 20. * floor(v.x / 20. + .5);
    float l = length(v) / r;
    if (l < best) { best = l; to = v; big = g; id = f; }
  }
  // Inside a whirl or a star none of the sky behind it shows.
  vec2 k = best < .45 ? vec2(.5, 1.) : laid(vec2(q.x * 1.5, (q.y + wave) * 11.), 30., 6.);
  float t = best < .45 ? .5 : fbm(vec2(q.x, (q.y + wave) * 3.));
  vec3 c = mix(${rgb(0x16306e)}, ${rgb(0x4d7fc0)}, clamp(k.x * .7 + t * .7 - .2, 0., 1.));
  c = mix(c, ${rgb(0xa9cdd2)}, step(.84, k.x) * .75);
  c = mix(c, ${rgb(0xd9c878)}, step(.965, k.x) * .55);
  float light = k.y;
  if (best < 1.15) {
    float turn = atan(to.y, to.x) / 6.28318531 + .5;
    vec2 n;
    vec3 w;
    float over;
    if (big > 0.) {
      // A whirl: dashes run round, and light and dark wind into its eye.
      float row = best * 9.;
      float round_ = 5. + 2. * floor(row * .5);
      n = laid(vec2(turn * round_ - uTime * .16, row), round_, 4.);
      float arm = .5 + .5 * sin(best * 8. - turn * 12.5663706 + uTime * .5);
      w = mix(${rgb(0x244f9c)}, ${rgb(0xdcebdc)}, smoothstep(.2, .95, arm * .8 + n.x * .4));
      w = mix(w, ${rgb(0xf0e6a0)}, smoothstep(.34, .08, best + (n.x - .5) * .1));
      over = smoothstep(1.1, .86, best + (n.x - .5) * .22);
    } else {
      // A star with its rings of light, or the moon.
      float moon = step(${MOON - 0.5}, id) * step(id, ${MOON + 0.5});
      float row = best * 6.5 - .15 * sin(uTime * 1.6 + id);
      float round_ = 5. + 3. * floor(max(row, 0.));
      n = laid(vec2(turn * round_ + uTime * .1, row), round_, 3.);
      w = mix(${rgb(0xfff2a6)}, ${rgb(0x8fc0b4)}, smoothstep(.15, .95, best + (n.x - .5) * .4));
      float disc = step(best, .46);
      float bite = step(length(to / .74 - vec2(-.2, .1)), .36);
      w = mix(w, mix(${rgb(0xf08c1e)}, ${rgb(0xf8d25a)}, bite), moon * disc);
      over = smoothstep(1.05, .68, best + (n.x - .5) * .35);
    }
    c = mix(c, w, over);
    light = mix(k.y, n.y, step(.5, over));
  }
  return c * (.12 + .95 * light);
}
vec3 ground_starry(vec2 p) {
  float w = sin(p.x * .11) * 2. + sin(p.y * .07 + p.x * .05) * 3.;
  vec2 k = laid(vec2(p.x * .3 + p.y * .08, (p.y + w) * 1.5), 1e4, 5.);
  float field = vn(p * .035);
  vec3 c = mix(${rgb(0x27496b)}, ${rgb(0x4f7a4a)}, smoothstep(.3, .6, field));
  c = mix(c, ${rgb(0xc9a83c)}, smoothstep(.62, .72, field) * .8);
  c = mix(c, c * (.65 + .8 * k.x), seen(.6));
  c = mix(c, ${rgb(0x8fb6c8)}, step(.9, k.x) * .4 * seen(.6));
  return c * mix(.94, k.y, seen(.5));
}
vec3 brush_starry(vec3 c, vec2 uv, vec3 n, float lit) {
  vec2 q = abs(n.y) > .6 ? uv : uv.yx;
  vec2 k = laid(vec2(q.x * .7, (q.y + .18 * sin(q.x * 1.7) + .1 * vn(q)) * 5.), 1e4, 7.);
  float v = seen(.22);
  c = mix(c * ${rgb(0x5a76c8)}, c * 1.18, .25 + .75 * lit);
  c = mix(c, c * (.62 + .8 * k.x), v);
  return c * mix(.95, k.y, v);
}`,
  },

  wave: {
    haze: 0xd9cfae,
    far: 420,
    glsl: /* glsl */ `
float scallop(float x) { float f = fract(x) - .5; return sqrt(max(0., .25 - f * f)) * 2.; }
vec3 sky_wave(vec3 d) {
  float e = asin(clamp(d.y, -1., 1.));
  float a = az(d);
  // Printed in one sweep: grey over the horizon, then bare paper, a warm band on top.
  vec3 c = mix(${rgb(0x8d8f88)}, ${rgb(0xe9ddba)}, smoothstep(.02, .3, e));
  c = mix(c, ${rgb(0xdcc592)}, smoothstep(.45, .95, e));
  float cloud = fbmp(vec2(a * 14., e * 5.), 14.);
  c = mix(c, ${rgb(0xf4ead0)}, smoothstep(.56, .575, cloud) * smoothstep(.05, .2, e));
  c *= .975 + .05 * vnp(vec2(a * 60., e * 260.), 60.);
  // Fuji, far away.
  float f = from(d, -.62);
  float side = abs(f) / .34;
  float top = .21 * (1. - pow(min(side, 1.), .62)) * step(side, 1.);
  top = min(top, .165 + .006 * sin(f * 190.));
  if (e < top) {
    float snow = .1 + .022 * abs(fract(f * 16.) - .5) * 4.;
    c = mix(${rgb(0x3d5a80)}, ${rgb(0xf6efdc)}, step(snow, e));
    c = mix(c, ${rgb(0x1c2f55)}, step(top - .004, e));
  }
  // Rows of waves up to the horizon.
  for (int i = 0; i < 4; i++) {
    float r = float(i);
    float x = a * (56. - r * 10.) + r * .37 + uTime * .035 * (1. - 2. * mod(r, 2.));
    float edge = .062 - r * .028 + .02 * scallop(x) + .008 * scallop(x * 2. + .3);
    if (e < edge) {
      float in_ = edge - e;
      c = mix(${rgb(0x20416f)}, ${rgb(0x6f93a8)}, step(.5, fract(in_ * 48. + r * .3)));
      c = mix(c, ${rgb(0xf3ead2)}, step(in_, .0075));
      c = mix(c, ${rgb(0x16264a)}, step(in_, .0016));
    }
  }
  return c;
}
vec3 ground_wave(vec2 p) {
  // The sea: bands of two blues that follow the swell, and nets of foam.
  float w = p.x * .115 - p.y * .06 - uTime * 1.25;
  float b = w * 1.6 + .9 * fbm(p * .09 + vec2(0., uTime * .12)) * 3.;
  float s = fract(b);
  vec3 c = mix(${rgb(0x1f3f70)}, ${rgb(0x5f86a2)}, smoothstep(.46, .5, s) * smoothstep(1., .96, s));
  c = mix(c, ${rgb(0x9db7bd)}, smoothstep(.62, .65, s) * smoothstep(.86, .83, s));
  float foam = abs(vn(p * .55 + vec2(uTime * .2, 0.)) - .5);
  c = mix(c, ${rgb(0xf3ead2)}, step(foam, .035) * smoothstep(.55, .7, vn(p * .07 + 4.)) * seen(.5));
  return c;
}
vec3 brush_wave(vec3 c, vec2 uv, vec3 n, float lit) {
  float pale = step(.8, c.g);
  c = mix(c * mix(${rgb(0xb4bccb)}, ${rgb(0xe6e6e6)}, pale), c, step(.36, lit));
  return c * (.96 + .08 * vn(uv * vec2(1.2, 14.)) * seen(.12));
}`,
  },

  seurat: {
    haze: 0xdfe4cf,
    far: 300,
    glsl: /* glsl */ `
/** The colour laid down as dots of purer colours, which the eye mixes again. */
vec3 dots(vec3 c, vec2 q, float much) {
  vec3 o = c * 1.03;
  for (int i = 0; i < 2; i++) {
    vec2 g = q + float(i) * vec2(.5, .37);
    vec2 cell = floor(g);
    float h = hash(cell + float(i) * 31.);
    vec2 at = fract(g) - .5 - (vec2(hash(cell + 5.), hash(cell + 9.)) - .5) * .34;
    vec3 t = h < .2 ? ${rgb(0xf2a03c)} : h < .4 ? ${rgb(0x3f6fc0)} : h < .55 ? ${rgb(0xf4e27a)}
      : h < .7 ? ${rgb(0x8c5aa8)} : h < .85 ? ${rgb(0x4fa35a)} : ${rgb(0xfaf6e6)};
    o = mix(o, mix(c, t, much), smoothstep(.42, .34, length(at)));
  }
  return o;
}
vec3 sky_seurat(vec3 d) {
  float e = asin(clamp(d.y, -1., 1.));
  float a = az(d);
  vec3 c = mix(${rgb(0xf6efd8)}, ${rgb(0xa8cbe6)}, smoothstep(.02, .7, e));
  c = mix(c, ${rgb(0xfdf8ea)}, smoothstep(.5, .75, fbmp(vec2(a * 18., e * 7.), 18.)) * .8);
  // The far bank of the Seine: walls, roofs, trees.
  float bank = .05 + .035 * vnp(vec2(a * 90., 1.), 90.) + .05 * smoothstep(.45, .8, vnp(vec2(a * 24., 4.), 24.));
  if (e < bank) c = mix(${rgb(0x5d8f4c)}, ${rgb(0x9cbf6a)}, vn(vec2(a * 140., e * 90.)));
  if (e < .03 && hash(vec2(floor(a * 130.), 2.)) > .72) c = ${rgb(0xf1e2c4)};
  if (e < .018) c = mix(${rgb(0x7fb0d8)}, ${rgb(0xd9e8ee)}, step(.5, vn(vec2(a * 160., e * 900.))));
  // Sails.
  float cell = floor(a * 40.), x = fract(a * 40.) - .5;
  if (hash(vec2(cell, 8.)) > .5 && e > .008 && e < .085 && x > -.12 && x < .02 + (.085 - e) * 3.) c = ${rgb(0xfffaf0)};
  return dots(c, vec2(a * 540., e * 86.), .2);
}
vec3 ground_seurat(vec2 p) {
  float s = smoothstep(.5, .56, fbm(p * .045 + 2.));
  vec3 c = mix(${rgb(0xa9c653)}, ${rgb(0x4e8a48)}, s);
  return mix(c, dots(c, p * 2.6, .32), seen(.38));
}
vec3 brush_seurat(vec3 c, vec2 uv, vec3 n, float lit) {
  c = mix(c * ${rgb(0x8f8fd0)}, c * 1.06, .3 + .7 * lit);
  return mix(c, dots(c, uv * 5.5, .26), seen(.2));
}`,
  },

  grunwald: {
    haze: 0xa58a5c,
    far: 190,
    glsl: /* glsl */ `
/** Old oil paint: a warm varnish, and a net of fine cracks. */
vec3 varnish(vec3 c, vec2 q, float v) {
  // The nearest two of a handful of points: cracks run half way between them.
  vec2 cell = floor(q * 2.), f = fract(q * 2.);
  float d1 = 9., d2 = 9.;
  for (int i = 0; i < 9; i++) {
    vec2 g = vec2(float(i % 3) - 1., float(i / 3) - 1.);
    float d = length(g + vec2(hash(cell + g), hash(cell + g + 57.)) - f);
    if (d < d1) { d2 = d1; d1 = d; } else d2 = min(d2, d);
  }
  c *= 1. - .22 * smoothstep(.035, .0, d2 - d1) * v;
  return pow(c, vec3(.96, 1.02, 1.12));
}
vec3 sky_grunwald(vec3 d) {
  float e = asin(clamp(d.y, -1., 1.));
  float a = az(d);
  float t = fbmp(vec2(a * 16., e * 5. + uTime * .006), 16.), u = fbmp(vec2(a * 34., e * 13. + 5.), 34.);
  // The brush dragged the clouds along with it.
  float hair = vnp(vec2(a * 90. + e * 14., e * 120.), 90.) * .6 + vnp(vec2(a * 240. + e * 30., e * 330.), 240.) * .4;
  t += (hair - .5) * .16;
  u += (hair - .5) * .14;
  vec3 c = mix(${rgb(0x59616a)}, ${rgb(0xd9c08c)}, smoothstep(.35, .75, t));
  c = mix(c, ${rgb(0x3c3a3c)}, smoothstep(.5, .8, u) * .7);
  c = mix(${rgb(0xe0b878)}, c, smoothstep(0., .22, e)) * (.9 + .2 * hair);
  // Lances and banners over the fray, thick as a forest.
  for (int i = 0; i < 3; i++) {
    float r = float(i), n = 170. + r * 67.;
    float x = a * n + (e - .05) * (hash(vec2(r, 1.)) - .5) * 14.;
    float id = hash(vec2(mod(floor(x), n), r + 4.)), f = fract(x);
    float top = .085 + .09 * id * hash(vec2(id * 90., r));
    if (e < top && abs(f - .5) < .06) c = mix(c, ${rgb(0x2a2019)}, .55 + .2 * r);
    if (id > .66 && e < top && e > top - .045 && f > .5 && f < .98) {
      float fold_ = .82 + .3 * sin(f * 16. + id * 40. + uTime * 2.);
      vec3 flag = id > .91 ? ${rgb(0xe8e2d0)} : id > .82 ? ${rgb(0xa82420)} : id > .74 ? ${rgb(0x27406b)} : ${rgb(0xc8962c)};
      c = mix(c, flag * fold_, .6 + .2 * r);
    }
  }
  // Under them the armies, row upon row: helmets, cloth and shields in the dust.
  for (int i = 0; i < 4; i++) {
    float r = float(i), n = 460. - r * 86.;
    float x = a * n + r * .4 + .12 * sin(uTime * 1.7 + r * 2.);
    float id = hash(vec2(mod(floor(x), n), r + 40.)), id2 = hash(vec2(mod(floor(x), n), r + 60.));
    float f = (fract(x) - .5) * 6.28318531 / n, wide = 3.14159265 / n;
    float h = .074 - r * .017 + (id - .5) * .014 + .003 * sin(uTime * 3. + id * 30.);
    vec3 cloth = id2 < .3 ? ${rgb(0xa82a26)} : id2 < .5 ? ${rgb(0xd8ccb0)} : id2 < .65 ? ${rgb(0x2c4470)} : id2 < .8 ? ${rgb(0xb8862c)} : ${rgb(0x4a3424)};
    float body_ = step(abs(f), wide * (1. - .55 * smoothstep(h - .02, h, e))) * step(e, h);
    vec3 who = cloth * (.6 + .5 * smoothstep(-wide, wide, f)) * (.7 + .5 * vnp(vec2(x * 6., e * 300.), n * 6.));
    vec2 to = vec2(f, e - h - wide * .35);
    float helm = step(length(to), wide * .62);
    who = mix(who, ${rgb(0x8f8c80)} * (.5 + .7 * smoothstep(-wide, wide, to.x + to.y)), helm);
    float shield = step(.45, id) * step(abs(f + wide * .2), wide * .5) * step(abs(e - h + .013), .008);
    who = mix(who, id > .72 ? ${rgb(0xe8dfc6)} : ${rgb(0x8e1f20)}, shield);
    c = mix(c, mix(${rgb(0x8a6a40)}, who, .55 + .14 * r), max(body_, helm));
  }
  // Dust that so many hooves throw up.
  float dust = fbmp(vec2(a * 40. + uTime * .03, e * 30.), 40.);
  c = mix(c, ${rgb(0xcaa46a)}, smoothstep(.055, .0, e - .05 * dust) * .5);
  return pow(c, vec3(.96, 1.02, 1.12));
}
vec3 ground_grunwald(vec2 p) {
  float t = fbm(p * .16), u = vn(p * 1.9);
  vec3 c = mix(${rgb(0x4f5530)}, ${rgb(0x7a6338)}, smoothstep(.35, .65, t));
  c *= mix(1., .72 + .5 * u, seen(.6));
  return pow(c, vec3(.96, 1.02, 1.12));
}
vec3 brush_grunwald(vec3 c, vec2 uv, vec3 n, float lit) {
  float b = vn(uv * vec2(9., 2.2)) * .6 + vn(uv * 3.) * .4;
  c *= mix(1., .7 + .55 * b, seen(.2));
  c = mix(c * ${rgb(0x7a6048)}, c * ${rgb(0xfff0cf)} * 1.35, .15 + .85 * lit);
  return varnish(c, uv * 1.6, seen(.05));
}`,
  },

  klimt: {
    haze: 0xc99a35,
    far: 300,
    glsl: /* glsl */ `
/** Beaten gold: leaves of it, each a little different, and a glitter that moves with the eye. */
vec3 gold(vec2 q, float glint) {
  vec2 cell = floor(q);
  float h = hash(cell);
  vec3 c = mix(${rgb(0xa87420)}, ${rgb(0xf0cc62)}, .25 + .6 * h);
  vec2 f = abs(fract(q) - .5);
  c *= 1. - .18 * smoothstep(.45, .5, max(f.x, f.y));
  vec2 s = floor(q * 5.);
  return c + ${rgb(0xfff2b0)} * step(.965, hash(s + floor(glint * 3. + hash(s) * 7.))) * .55;
}
/** A spiral line in its cell: 1 on the line. */
float curl(vec2 q) {
  vec2 cell = floor(q), f = fract(q) - .5;
  float turn = hash(cell) > .5 ? 1. : -1.;
  float r = length(f), t = atan(f.y * turn, f.x) / 6.28318531;
  float s = abs(fract(r * 8. - t) - .5);
  return smoothstep(.2, .12, s) * step(r, .47);
}
vec3 sky_klimt(vec3 d) {
  float e = asin(clamp(d.y, -1., 1.));
  vec2 q = vec2(az(d) * 24., e * 3.8197);
  vec3 c = gold(q * 4., uTime * .4 + d.x * 9.);
  c = mix(c, ${rgb(0x7a4a12)}, curl(q * 1.) * .75);
  vec2 g = q * 1. + .5;
  float small = curl(g * 2.) * step(.55, hash(floor(g * 2.) + 3.));
  c = mix(c, ${rgb(0x8a5a1c)}, small * .5);
  // Eyes and blossoms sit in some of the curls.
  float h = hash(floor(q) + 17.), r = length(fract(q) - .5);
  if (h > .6) {
    c = mix(c, ${rgb(0xf4e6c0)}, step(r, .13));
    c = mix(c, h > .8 ? ${rgb(0x2f6f7a)} : ${rgb(0xb2402e)}, step(r, .09));
    c = mix(c, ${rgb(0x1a1410)}, step(r, .04));
  }
  // The meadow's edge.
  float edge = .1 + .035 * vn(vec2(q.x * 3., 1.));
  if (e < edge) {
    // Flowers over flowers, small ones between the large.
    c = mix(${rgb(0x35522a)}, ${rgb(0x6f8a34)}, vnp(vec2(q.x * 20., e * 90.), 480.));
    for (int i = 0; i < 3; i++) {
      float g = 14. - float(i) * 4.;
      vec2 m = vec2(q.x * g, e * g * 3.8197) + float(i) * vec2(0., .37), o = floor(m);
      o.x = mod(o.x, 24. * g);
      float k = hash(o + float(i) * 9.);
      vec2 v = fract(m) - .5 - (vec2(hash(o + 3.), hash(o + 8.)) - .5) * .42;
      float l = length(v) * (1. + .22 * sin(atan(v.y, v.x) * 5. + k * 9.));
      vec3 hue = k > .8 ? ${rgb(0xf2cf4a)} : k > .62 ? ${rgb(0x9a70c8)} : k > .45 ? ${rgb(0xee7050)} : k > .3 ? ${rgb(0x6a9ade)} : ${rgb(0xf8eedc)};
      float on = step(.24, hash(o + 21.));
      c = mix(c, hue, step(l, .3) * on);
      c = mix(c, k > .8 ? ${rgb(0xb2402e)} : ${rgb(0xf6d25a)}, step(l, .11) * on);
    }
  }
  return c;
}
vec3 ground_klimt(vec2 p) {
  vec3 c = mix(${rgb(0x3f6128)}, ${rgb(0x7a8f34)}, vn(p * .4));
  for (int i = 0; i < 2; i++) {
    vec2 q = p * (.9 + float(i) * .9) + float(i) * 5.3;
    vec2 cell = floor(q);
    float h = hash(cell);
    vec2 f = fract(q) - .5 - (vec2(hash(cell + 3.), hash(cell + 8.)) - .5) * .4;
    float r = length(f) * (1. + .18 * sin(atan(f.y, f.x) * 5.));
    vec3 k = h < .2 ? ${rgb(0xf2c83a)} : h < .4 ? ${rgb(0x9a6cc8)} : h < .6 ? ${rgb(0xf07a5a)} : h < .8 ? ${rgb(0x6aa0e0)} : ${rgb(0xf8eee0)};
    float v = seen(.7 - float(i) * .3) * step(.3, hash(cell + 1.));
    c = mix(c, k, step(r, .3) * v);
    c = mix(c, ${rgb(0xf6d25a)}, step(r, .1) * v);
  }
  return c;
}
vec3 brush_klimt(vec3 c, vec2 uv, vec3 n, float lit) {
  float metal = smoothstep(.24, .34, c.g - c.b) * step(.45, c.r);
  vec3 g = gold(uv * 2.2, dot(cameraPosition, vec3(.4, .3, .5)));
  g = mix(g, ${rgb(0x7a4a12)}, curl(uv * .55) * .6 * seen(.25));
  c = mix(c, g * (c / ${rgb(0xd9a83c)}) , metal * .85);
  if (n.y > .9 && c.b > c.g * 1.2) {
    // The road is a robe: rings, eyes and little oblongs of gold, silver and black.
    vec2 q = uv * .34, cell = floor(q), f = fract(q) - .5;
    float h = hash(cell + 3.), l = length(f), v = seen(.5);
    vec3 leaf = gold(uv * 2.6, dot(cameraPosition, vec3(.4, .3, .5)));
    if (h < .34) {
      float ring = step(abs(fract(l * 7.) - .5), .2) * step(l, .43);
      c = mix(c, leaf, ring * .8 * v);
      c = mix(c, h < .17 ? ${rgb(0x2f7f8a)} : ${rgb(0xc04a34)}, step(l, .09) * v);
    } else if (h < .62) {
      vec2 g = uv * 1.36 + .5, o = floor(g), b = abs(fract(g) - .5);
      float k = hash(o + 40.);
      vec3 tile = k < .3 ? ${rgb(0x15110f)} : k < .55 ? ${rgb(0xe4dcc8)} : leaf;
      c = mix(c, tile, step(b.x, .13 + .12 * hash(o)) * step(b.y, .32) * step(.35, hash(o + 7.)) * .85 * v);
    }
  }
  return c * mix(.66, 1.12, lit);
}`,
  },

  scream: {
    haze: 0xc8693a,
    far: 300,
    glsl: /* glsl */ `
uniform vec2 uFigure;
/** The scream on its way out from the figure on the bridge: 1 on its front. */
float shout(vec2 p) {
  float r = mod(max(uTime, 0.), ${SCREAM.period.toFixed(2)}) * ${SCREAM.speed.toFixed(1)};
  float w = (length(p - uFigure) - r) / ${SCREAM.front.toFixed(1)};
  return uTime <= 0. ? 0. : exp(-w * w * 1.6) * (.5 + .5 * cos(w * 8.)) * smoothstep(${SCREAM.reach.toFixed(1)}, ${(SCREAM.reach * 0.5).toFixed(1)}, r);
}
vec3 streak(float t) {
  t = fract(t);
  return t < .22 ? mix(${rgb(0xd9481f)}, ${rgb(0xf08a2c)}, t / .22)
    : t < .45 ? mix(${rgb(0xf08a2c)}, ${rgb(0xf6c24c)}, (t - .22) / .23)
    : t < .6 ? mix(${rgb(0xf6c24c)}, ${rgb(0xb8b48c)}, (t - .45) / .15)
    : t < .75 ? mix(${rgb(0xb8b48c)}, ${rgb(0xe07a30)}, (t - .6) / .15)
    : mix(${rgb(0xe07a30)}, ${rgb(0xd9481f)}, (t - .75) / .25);
}
vec3 sky_scream(vec3 d) {
  float e = asin(clamp(d.y, -1., 1.));
  float x = az(d) * 6.28318531;
  // The sky bends, and shivers when the scream goes out.
  float w = .13 * sin(x * 3. + e * 5. + uTime * .25) + .07 * sin(x * 7. - e * 9. - uTime * .4) + .03 * sin(x * 13. + uTime);
  float y = e + w * smoothstep(.03, .4, e);
  vec2 k = laid(vec2(x * 1.59154943, y * 44.), 10., 26.);
  vec3 c = streak(y * 1.9 + k.x * .13) * (.16 + .9 * k.y);
  // Hills and the fjord's far shore.
  float hill = .07 + .05 * sin(x * 2. + 1.) + .025 * sin(x * 5.);
  if (e < hill) {
    k = laid(vec2(x * 1.90985932, (hill - e) * 60.), 12., 24.);
    c = mix(${rgb(0x2b3a5c)}, ${rgb(0x4f6f7a)}, k.x) * k.y;
  }
  return c;
}
vec3 ground_scream(vec2 p) {
  // The fjord: long lines that wind round nothing.
  float w = 5. * sin(p.x * .035 + uTime * .1) + 4. * sin(p.y * .05 + p.x * .02) + 2. * sin(p.x * .11 - p.y * .07);
  w -= 1.5 * shout(p);
  vec2 k = laid(vec2(p.x * .05, (p.y + w) * .8), 1e4, 22.);
  vec3 c = mix(${rgb(0x17264a)}, ${rgb(0x3f6a88)}, k.x);
  c = mix(c, ${rgb(0xd98a3a)}, step(.86, k.x) * .8);
  c = mix(c, ${rgb(0x6f9a78)}, step(k.x, .12) * .7);
  return mix(c * k.y, ${rgb(0xffc766)}, .85 * shout(p));
}
vec3 brush_scream(vec3 c, vec2 uv, vec3 n, float lit) {
  vec2 q = abs(n.y) > .6 ? uv : uv.yx;
  float loud = shout(vWorld.xz);
  vec2 k = laid(vec2(q.x * .16, (q.y + .3 * sin(q.x * .8) + .5 * loud) * 3.), 1e4, 18.);
  float v = seen(.3);
  c = mix(c * ${rgb(0x6a5a86)}, c * ${rgb(0xffe4c4)} * 1.1, .2 + .8 * lit);
  c *= mix(1., (.72 + .5 * k.x) * k.y, v);
  return mix(c, ${rgb(0xffd27a)}, .85 * loud * step(.5, abs(n.y)));
}`,
  },

  leonardo: {
    haze: 0xdcc394,
    far: 340,
    glsl: /* glsl */ `
vec3 paper(vec2 q) {
  float t = fbm(q);
  vec3 c = mix(${rgb(0xcfae78)}, ${rgb(0xecd9ae)}, smoothstep(.2, .7, t));
  float stain = abs(vn(q * .33 + 9.) - .56);
  c = mix(c, ${rgb(0xb98f52)}, .3 * smoothstep(.03, .0, stain));
  return c * (.97 + .05 * hash(floor(q * 90.)));
}
/** The same sheet, bent round the horizon. */
vec3 scroll(float a, float y) {
  vec3 c = mix(${rgb(0xcfae78)}, ${rgb(0xecd9ae)}, smoothstep(.2, .7, fbmp(vec2(a * 40., y), 40.)));
  float stain = abs(vnp(vec2(a * 13., y * .33 + 9.), 13.) - .56);
  c = mix(c, ${rgb(0xb98f52)}, .3 * smoothstep(.03, .0, stain));
  return c * (.97 + .05 * hash(floor(vec2(a * 3600., y * 90.))));
}
/** A thin line of the pen where \`d\` is 0. */
float pen(float d) { return smoothstep(.014, .004, abs(d)); }
/** His sketches, in a square from -1 to 1: a figure of circles, a shell, a flower, a face's measure. */
float sketch(vec2 p, float kind) {
  float r = length(p), t = atan(p.y, p.x), i = 0.;
  if (kind < .25) {
    // Six circles round a seventh.
    for (int j = 0; j < 6; j++) {
      float b = float(j) * 1.04719755;
      i = max(i, pen(length(p - .4 * vec2(cos(b), sin(b))) - .4));
    }
    i = max(max(i, pen(r - .4)), pen(r - .8));
  } else if (kind < .5) {
    // A shell.
    float turn = fract(log(max(r, .02)) * 1.35 - t / 6.28318531);
    i = max(pen((turn - .5) * r * .9), pen(sin(t * 2. + log(max(r, .02)) * 9.) * r * .3) * .6) * step(r, .85);
  } else if (kind < .75) {
    // Square, circle and the lines that divide them.
    vec2 b = abs(p);
    i = max(pen(max(b.x, b.y) - .7), pen(length(p + vec2(0., -.06)) - .78));
    i = max(i, max(pen(p.x), pen(p.y)) * step(max(b.x, b.y), .7) * .7);
    i = max(i, pen((b.x - b.y) * .7) * step(max(b.x, b.y), .7) * .7);
  } else {
    // Water that falls and winds, as he saw it in hair.
    float w = p.y * 7. + 1.4 * sin(p.x * 5. + p.y * 3.) + 2. * exp(-r * r * 6.) * t;
    i = pen((fract(w) - .5) * .13) * smoothstep(.9, .7, r);
  }
  return i;
}
/** Lines of his mirror writing: 1 where there is ink. */
float script(vec2 q) {
  float row = floor(q.y), x = -q.x;
  float y = fract(q.y) - .5;
  float word = step(.24, hash(vec2(floor(x * .33 + hash(vec2(row, 2.)) * 9.), row)));
  float l = .16 * sin(x * 7. + 3. * hash(vec2(floor(x), row))) + .1 * sin(x * 15. + row);
  float tall = step(.82, hash(vec2(floor(x * 2.), row + 5.))) * .22;
  return word * smoothstep(.09, .03, abs(y - l * .8) - tall * step(abs(fract(x * 2.) - .5), .12));
}
vec3 sky_leonardo(vec3 d) {
  float e = asin(clamp(d.y, -1., 1.));
  float a = az(d);
  vec3 c = scroll(a, e * 6.4);
  vec3 ink = ${rgb(0x5a3216)};
  // Notes, in columns.
  float column = step(.35, fract(a * 9.)) * step(.4, hash(vec2(floor(a * 9.), floor(e * 3.2))));
  float notes = script(vec2(a * 420., e * 38.)) * column * step(.22, e) * step(e, .85);
  c = mix(c, ink, notes * .6);
  // Sketches where the columns leave room.
  vec2 at = vec2(floor(a * 9.), floor(e * 3.2));
  if (e > .02 && e < .93 && hash(at) < .4) {
    vec2 p = vec2((fract(a * 9.) - .5) * .698, (fract(e * 3.2) - .5) * .3125) / .165;
    c = mix(c, ink, sketch(p, hash(at + 3.)) * .7);
  }
  // Mountains as he drew them round Lake Maggiore: ridges, and hatching on one side.
  for (int i = 0; i < 3; i++) {
    float r = float(i);
    float h = .2 - r * .065 + (.09 - r * .02) * (fbmp(vec2(a * (22. + r * 9.), r), 22. + r * 9.) - .5) * 2.2;
    float in_ = h - e;
    if (in_ > 0.) {
      c = scroll(a, e * 6.4 + r) * (1.02 - r * .02);
      float slope = fbmp(vec2(a * (22. + r * 9.) + .04, r), 22. + r * 9.) - fbmp(vec2(a * (22. + r * 9.) - .04, r), 22. + r * 9.);
      float hatch = smoothstep(.22, .12, abs(fract((a * 260. + e * 70.)) - .5)) * step(slope, .0) * smoothstep(.09, .0, in_);
      c = mix(c, ink, max(hatch * .55, smoothstep(.0045, .002, in_) * .9));
    }
  }
  return c;
}
vec3 ground_leonardo(vec2 p) {
  vec3 c = paper(p * .09);
  float page = step(.45, hash(floor(p / vec2(26., 19.)) + 2.));
  vec2 in_ = abs(fract(p / vec2(26., 19.)) - .5);
  float s = script(p * vec2(1.2, .8)) * page * step(in_.x, .4) * step(in_.y, .4);
  c = mix(c, ${rgb(0x5a3216)}, s * .5 * seen(.4));
  // The squares he drew to get the proportions right.
  vec2 g = abs(fract(p / 13.) - .5);
  return mix(c, ${rgb(0x9a5a34)}, smoothstep(.492, .497, max(g.x, g.y)) * .35 * seen(.2));
}
vec3 brush_leonardo(vec3 c, vec2 uv, vec3 n, float lit) {
  float dark = 1. - dot(c, vec3(.3, .55, .15));
  vec3 o = mix(paper(uv * .3), c, .2);
  float shade = clamp((1. - lit) * .55 + dark * .55, 0., 1.);
  float line = abs(fract((uv.x + uv.y) * 3.2 + .1 * vn(uv * 2.)) - .5);
  float cross_ = abs(fract((uv.x - uv.y) * 3.2) - .5);
  float ink = smoothstep(shade * .42, shade * .42 - .12, line);
  ink = max(ink, smoothstep(.6, .8, shade) * smoothstep(.22, .1, cross_));
  float v = seen(.2);
  ink = mix(shade * .55, ink, v);
  return mix(o, ${rgb(0x5a3216)}, ink * .72);
}`,
  },

  mondrian: {
    haze: 0xf0eee6,
    far: 420,
    glsl: /* glsl */ `
/** Canvas divided by black lines; some of the fields are red, blue or yellow. */
vec3 fields(vec2 q, float line) {
  // Uneven columns and rows.
  float cx = floor(q.x), fx = fract(q.x), sx = .3 + .4 * hash(vec2(cx, 1.));
  float cy = floor(q.y), fy = fract(q.y), sy = .3 + .4 * hash(vec2(cy, cx + 2.));
  vec2 cell = vec2(cx * 2. + step(sx, fx), cy * 2. + step(sy, fy));
  float h = hash(cell + 11.);
  vec3 c = h < .1 ? ${rgb(0xd21f1a)} : h < .19 ? ${rgb(0x1b3f9c)} : h < .29 ? ${rgb(0xf4c80f)}
    : h < .36 ? ${rgb(0xcfd3d6)} : ${rgb(0xf4f1e8)};
  float l = min(min(abs(fx - sx), min(fx, 1. - fx)), min(abs(fy - sy), min(fy, 1. - fy)));
  return mix(${rgb(0x121212)}, c, step(line, l));
}
vec3 sky_mondrian(vec3 d) {
  float e = asin(clamp(d.y, -1., 1.));
  return fields(vec2(az(d) * 15., e * 2.4 + .37), .022);
}
vec3 ground_mondrian(vec2 p) {
  // Streets of yellow, with squares that run along them to the beat.
  vec2 g = abs(mod(p + 9., 18.) - 9.);
  vec3 c = ${rgb(0xf4f1e8)};
  float w = 1.1;
  if (min(g.x, g.y) < w) {
    float along = g.x < g.y ? p.y : p.x;
    float lane = g.x < g.y ? floor((p.x + 9.) / 18.) : floor((p.y + 9.) / 18.) + 40.;
    float t = along / 2.2 + floor(uTime * 4.3) * (mod(lane, 2.) * 2. - 1.) * .5;
    float h = hash(vec2(floor(t), lane));
    c = h < .22 ? ${rgb(0xd21f1a)} : h < .42 ? ${rgb(0x1b3f9c)} : h < .55 ? ${rgb(0xcfd3d6)} : ${rgb(0xf4c80f)};
    if (g.x < w && g.y < w) c = ${rgb(0xd21f1a)};
  }
  return c;
}
vec3 brush_mondrian(vec3 c, vec2 uv, vec3 n, float lit) {
  return c * mix(.8, 1., lit) * (abs(n.y) > .6 ? 1. : .94 + .06 * step(.5, abs(n.x)));
}`,
  },
  hall: { haze: 0x2a1c18, far: 900, glsl: '' },
  court: { haze: 0x2a1c18, far: 900, glsl: '' },
  sculpture: { haze: 0x2a1c18, far: 900, glsl: '' },
  attic: { haze: 0x2a1c18, far: 900, glsl: '' },
};

/** How many lamps a hall can have. */
const LAMPS = 16;

/** The museum itself: parquet, damask above a wainscot, a skylight with the moon behind it. */
const MUSEUM = /* glsl */ `
uniform vec3 uDamask;
/** 1 in a hall at night; 0 for frames, which hang in any light. */
uniform float uNight;
/** 1 in the painters' attic. */
uniform float uAttic;
uniform vec3 uLamps[${LAMPS}];
/** Pools of lamplight round the pictures. */
float lamps(vec3 p) {
  float g = 0.;
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 v = p - uLamps[i];
    float near = max(0., 1. - dot(v, v) * .0085);
    g += near * near * near;
  }
  return min(g, 1.25);
}
/** The moon through the skylight: its panes lie slanting over the floor. */
float moonlight(vec3 p) {
  vec2 g = p.xz / 5. + p.y * vec2(.14, .1), f = abs(fract(g) - .5);
  float pane = smoothstep(.37, .33, max(f.x, f.y));
  return pane * step(.62, hash(floor(g / vec2(3., 4.)) + 5.));
}
vec3 dusk(vec3 c, vec3 p, vec3 n, float lit) {
  if (uNight < .5) return c * mix(${rgb(0x8a86a8)}, ${rgb(0xfff0d8)} * 1.12, .25 + .75 * lit);
  vec3 l = vec3(.4, .43, .66) * (.35 + .65 * lit) + vec3(1.2, .95, .62) * lamps(p) * (.45 + .75 * lit);
  if (n.y > .5) l += vec3(.3, .4, .62) * moonlight(p);
  // Bright things keep their shape next to a lamp.
  return c * 1.22 * (1. - exp(-1.3 * l));
}
vec3 planks(float u, float v) {
  float row = floor(v / .62), h = hash(vec2(row, floor(u / 5. + hash(vec2(row, 3.)))));
  vec3 c = mix(${rgb(0x4a3322)}, ${rgb(0x85603c)}, h * .8 + .2 * vn(vec2(u * .6, v * 9.)));
  return c * (1. - .45 * smoothstep(.44, .5, abs(fract(v / .62) - .5)) * seen(.1));
}
/** Paint that has dripped there for a hundred years. */
vec3 splash(vec3 c, vec2 p) {
  for (int i = 0; i < 3; i++) {
    vec2 q = p / (6.5 - float(i) * 2.2) + float(i) * 3.7, cell = floor(q);
    float h = hash(cell + 2.);
    vec2 f = fract(q) - .5 - (vec2(hash(cell), hash(cell + 9.)) - .5) * .3;
    float t = atan(f.y, f.x);
    float r = .13 + .16 * h + .05 * sin(t * 7. + h * 20.) + .03 * sin(t * 13. + h * 50.);
    float drop = step(length(f - .36 * vec2(cos(h * 40.), sin(h * 40.))), .035);
    vec3 hue = h < .2 ? ${rgb(0xd23a2a)} : h < .4 ? ${rgb(0x2a5fb4)} : h < .6 ? ${rgb(0xf0c02c)} : h < .8 ? ${rgb(0x3f9a58)} : ${rgb(0xf0e8d6)};
    c = mix(c, hue, max(smoothstep(.02, .0, length(f) - r), drop) * step(.35, hash(cell + 30.)) * .88);
  }
  return c;
}
vec3 damask(vec3 p, vec3 n) {
  if (n.y < -.5) {
    // The night over the skylight, with its stars and the moon.
    vec3 d = normalize(p - cameraPosition);
    vec2 q = d.xz / max(d.y, .02);
    vec3 sky_ = mix(${rgb(0x0b1330)}, ${rgb(0x1d2f63)}, vn(q * 2.2));
    vec2 s = floor(q * 26.);
    sky_ += step(.955, hash(s)) * smoothstep(.34, .1, length(fract(q * 26.) - .5)) * (.6 + .4 * sin(uTime * 2. + hash(s + 1.) * 40.));
    float moon = length(q - vec2(.55, .5));
    sky_ = mix(sky_ + ${rgb(0x5a6a9a)} * exp(-moon * moon * 9.), ${rgb(0xf4efd8)} * (.88 + .12 * vn(q * 30.)), smoothstep(.13, .12, moon));
    float size = uAttic > .5 ? 9. : 5.;
    vec2 g = abs(fract(p.xz / size) - .5);
    float bar = step(uAttic > .5 ? .2 : .4, max(g.x, g.y));
    vec3 wood = uAttic > .5 ? planks(p.x, p.z) * .5 : ${rgb(0x5c5344)} * (.7 + .3 * step(max(g.x, g.y), .44));
    float beam = uAttic * step(abs(fract(p.x / 4.5) - .5), .07);
    return mix(mix(sky_, wood, bar), ${rgb(0x2e1f14)}, beam);
  }
  float u = abs(n.x) > abs(n.z) ? p.z : p.x;
  vec3 c;
  if (uAttic > .5) {
    c = planks(u, p.y);
    c = mix(c, ${rgb(0x35241a)}, step(abs(fract(u / 6.) - .5), .045));
  } else if (p.y < 1.5) {
    float g = abs(fract(u / 2.4) - .5);
    c = ${rgb(0x5a3822)} * (g > .46 || p.y > 1.34 ? 1.35 : 1.);
  } else {
    // Damask: pointed ovals that hold a pomegranate between leaves.
    vec2 q = vec2(u / 2.6, p.y / 3.4);
    q.y += .5 * mod(floor(q.x), 2.);
    vec2 f = vec2(abs(fract(q.x) - .5), fract(q.y) - .5);
    float w = .47 * cos(f.y * 3.14159265);
    float leaf = smoothstep(.035, .015, abs(f.x - w * .92));
    // A palmette that opens upwards, and a small one that hangs below it.
    vec2 b = vec2(f.x * 2.6, f.y * 3.4);
    for (int i = 0; i < 2; i++) {
      float up = 1. - 2. * float(i), size = i > 0 ? .62 : 1.25;
      vec2 o = vec2(b.x, (b.y + .42) * up);
      float t = atan(o.x, o.y), lobe = abs(fract(t / .42 + .5) - .5) * 2.;
      float reach = size * (1. - .3 * abs(t)) * (1. - .28 * lobe * lobe);
      float l = length(o);
      leaf = max(leaf, smoothstep(.0, .03, reach - l) * smoothstep(.16, .2, l)
        * smoothstep(.86, .72, lobe) * step(abs(t), 1.47));
    }
    leaf = max(leaf, smoothstep(.13, .1, length(vec2(b.x, b.y + .42))));
    c = uDamask * (1. + .34 * leaf * seen(.4) + .1 * seen(.4));
    c = mix(c, ${rgb(0xb8862c)}, step(16.2, p.y) * step(p.y, 16.6));
  }
  return c * (vec3(.42, .45, .66) + vec3(1.15, .92, .62) * lamps(p));
}
vec3 parquet(vec2 p) {
  vec2 q = vec2(p.x + p.y, p.x - p.y) * .55;
  vec2 cell = floor(q);
  float way = mod(cell.x + cell.y, 2.);
  vec2 f = fract(q);
  float board = way > .5 ? f.x : f.y;
  float h = hash(cell * 7. + floor(board * 4.));
  vec3 c = mix(${rgb(0x6b4122)}, ${rgb(0xa06a38)}, .3 + .5 * h);
  c *= 1. - .3 * smoothstep(.42, .5, abs(fract(board * 4.) - .5)) * seen(.12);
  c = mix(${rgb(0x855630)}, c, seen(.5));
  if (uAttic > .5) c = splash(planks(p.x, p.y) * 1.25, p);
  return dusk(c, vec3(p.x, 0., p.y), vec3(0., 1., 0.), 1.);
}
vec3 brush_museum(vec3 c, vec2 uv, vec3 n, float lit) {
  if (uAttic > .5 && n.y > .9 && vWorld.y < .3) c = splash(c, vWorld.xz);
  return dusk(c, vWorld, n, lit);
}`;

/** Vertex colours are kept linear by Three.js; the painters mix theirs as they look. */
const VERTEX = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
#ifndef USE_COLOR
attribute vec3 color;
#endif
attribute float aLift;
uniform float uTime;
uniform float uSwell;
varying vec3 vPaint;
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vNormal;
void main() {
  vPaint = color.r < 0. ? color : pow(color, vec3(1. / 2.2));
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  vLocal = transformed;
  vNormal = mat3(modelMatrix) * objectNormal;
  if (aLift > 0.) {
    vec2 at = (modelMatrix * vec4(transformed, 1.)).xz;
    transformed.y += aLift * uSwell * (${SWELL.waves
      .map(
        ([a, kx, kz, w]) =>
          `${a.toFixed(3)} * sin(${kx.toFixed(4)} * at.x + ${kz.toFixed(4)} * at.y - ${w.toFixed(3)} * uTime)`,
      )
      .join(' + ')
      .replace(/\+ -/g, '- ')});
  }
  #include <project_vertex>
  #include <worldpos_vertex>
  vWorld = (modelMatrix * vec4(transformed, 1.)).xyz;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  worldPosition.xyz = vWorld;
  #endif
  #include <shadowmap_vertex>
}`;

/** What far things in a picture fade into: its horizon, of the usual sky or of midnight's. */
export const horizon = (id: RoomId, midnight = false): number =>
  MANNERS[(midnight && SWAP[id]) || id].haze;

export function fragmentOf(id: RoomId): string {
  const hall = isHall(id);
  const other = SWAP[id];
  /** Far things fade into the horizon of whichever sky there is. */
  const haze = other
    ? `mix(${rgb(MANNERS[id].haze)}, ${rgb(MANNERS[other].haze)}, uMid)`
    : rgb(MANNERS[id].haze);
  const sky = hall
    ? ''
    : /* glsl */ `
vec3 sky(vec3 d) {
  float w = uMid <= 0. ? 0. : smoothstep(0., .1, uMid * 1.2 - vn(d.xz * 5. + d.y * 3.) - .08);
  vec3 c = w < 1. ? sky_${id}(d) : vec3(0.);
  if (w > 0.) c = mix(c, sky_${other}(d), w);
  // Wet paint, where one sky runs into the other.
  return c * (1. - .35 * w * (1. - w) * 4.);
}`;
  return /* glsl */ `
#include <common>
#include <bsdfs>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
${COMMON}
${hall ? MUSEUM : (other ? MANNERS[other].glsl : '') + MANNERS[id].glsl + sky}
void main() {
  vec3 to = vWorld - cameraPosition;
  gDist = length(to);
  vec3 d = to / gDist;
  vec3 face = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  // Nothing reaches through a frame. The other walls and the ceiling end a little before the wall
  // with the frame (which itself runs on behind them), not to show as a hairline in the next room.
  vec2 gates = vec2(dot(uGateA.xy, vWorld.xz) + uGateA.z, dot(uGateB.xy, vWorld.xz) + uGateB.z);
  bvec2 across = greaterThan(abs(vec2(dot(uGateA.xy, face.xz), dot(uGateB.xy, face.xz))), vec2(.99));
  bool backdrop = vPaint.r < -1.5 && vPaint.r > -2.5;
  if (gates.x < (backdrop && !across.x ? .1 : -.03) || gates.y < (backdrop && !across.y ? .1 : -.03)) discard;
  // Round things have their own normals; what has none is as flat as it is.
  vec3 soft = dot(vNormal, vNormal) > .01 ? normalize(vNormal) : face;
  if (dot(soft, face) < 0.) soft = -soft;
  vec3 n = abs(face);
  vec2 uv = n.y > .6 ? vLocal.xz : n.x > n.z ? vLocal.zy : vLocal.xy;
  gPx = max(length(dFdx(uv)), length(dFdy(uv)));
  vec3 c;
  if (vPaint.r < -2.5) {
    // Broadway: small squares that jump along a yellow line to the music.
    float lane = floor(vPaint.b + .5);
    float t = vPaint.g / .9 - floor(uTime * 2.2) * (mod(lane, 2.) * 2. - 1.);
    float h = hash(vec2(floor(t), lane + 60.));
    c = h < .16 ? ${rgb(0xd21f1a)} : h < .32 ? ${rgb(0x1b3f9c)} : h < .42 ? ${rgb(0xe6e6e2)} : ${rgb(0xf4c80f)};
    c *= mix(.72, 1., getShadowMask());
  } else if (vPaint.r < -1.5) {
    if (!gl_FrontFacing) discard;
    ${
      hall
        ? 'c = damask(vWorld, face);'
        : /* glsl */ `if (d.y < -.004) {
      float t = (uLow - cameraPosition.y) / d.y;
      vec2 p = cameraPosition.xz + d.xz * t;
      gPx = t * gPx / gDist * (1. + .4 / -d.y);
      c = mix(ground_${id}(p), ${haze}, uFog * (1. - exp(-t * t / ${(MANNERS[id].far ** 2).toFixed(1)})));
    } else c = sky(d);`
    }
  } else {
    float shade = getShadowMask();
    if (vPaint.r < -.5) c = ${hall ? 'parquet(vWorld.xz)' : `ground_${id}(vWorld.xz)`} * mix(vec3(.62, .62, .76), vec3(1.), shade);
    else {
      float lit = clamp(dot(soft, uSun) * .65 + .4, 0., 1.) * shade;
      c = brush_${hall ? 'museum' : id}(vPaint, uv, face, lit);
    }
    c = mix(c, ${haze}, uFog * (1. - exp(-gDist * gDist / ${(MANNERS[id].far ** 2).toFixed(1)})));
  }
  gl_FragColor = vec4(c, 1.);
}`;
}

const DAMASK: Partial<Record<RoomId, number>> = {
  hall: 0x7c1f2c,
  court: 0x1f5a48,
  sculpture: 0x2a4274,
  attic: 0x8c7a5c,
};

/** What all the pictures share: the race clock, midnight, the swell. */
export interface Palette {
  uTime: { value: number };
  uMid: { value: number };
  uSwell: { value: number };
}

export const palette = (): Palette => ({
  uTime: { value: 0 },
  uMid: { value: 0 },
  uSwell: { value: SWELL.calm },
});

/** Light in each room: where it comes from. */
export const SUN: Record<RoomId, [number, number, number]> = {
  hall: [30, 90, 22],
  starry: [-40, 80, -50],
  wave: [40, 80, 30],
  court: [25, 90, 20],
  seurat: [50, 60, 40],
  grunwald: [-50, 55, -40],
  sculpture: [20, 90, 25],
  klimt: [30, 80, 40],
  scream: [-40, 50, 50],
  attic: [40, 80, 20],
  leonardo: [-40, 70, -30],
  mondrian: [50, 90, 30],
};

/**
 * Paint in the manner of `manner`, for things in `room`. A thing that has come from another
 * picture keeps its own painter's manner.
 */
export function paint(
  share: Palette,
  room: Room,
  {
    manner = room.id,
    low = 0,
    lamps,
    figure = [0, 0],
  }: {
    manner?: RoomId;
    low?: number;
    /** Lamps in a hall (none given: it is not a hall at night). */
    lamps?: readonly THREE.Vector3[];
    /** Where the one who screams stands (x, z). */
    figure?: readonly [number, number];
  } = {},
): THREE.ShaderMaterial {
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
    ...share,
    uLow: { value: low },
    uFog: { value: manner === room.id && !isHall(room.id) ? 1 : 0 },
    uSun: { value: new THREE.Vector3(...SUN[room.id]).normalize() },
    uGateA: { value: new THREE.Vector3(...room.gates[0]) },
    uGateB: { value: new THREE.Vector3(...room.gates[1]) },
    uNight: { value: lamps ? 1 : 0 },
    uAttic: { value: room.id === 'attic' ? 1 : 0 },
    uLamps: {
      value: Array.from({ length: LAMPS }, (_, i) => lamps?.[i] ?? new THREE.Vector3(0, -999, 0)),
    },
    uFigure: { value: new THREE.Vector2(...figure) },
    uDamask: { value: new THREE.Color().setHex(DAMASK[room.id] ?? 0, THREE.LinearSRGBColorSpace) },
  };
  const m = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: fragmentOf(isHall(manner) ? 'hall' : manner),
    lights: true,
    side: THREE.DoubleSide,
  });
  m.name = `paint-${manner}`;
  return m;
}
