import * as THREE from 'three';
import { Kit } from '../kit';
import { WHALE } from './tide';

/** How many karts light their way (the nearest ones). */
export const LAMPS = 4;

/** What everything in the sea shares: the clock, the dark, the karts' lamps. */
export interface Water {
  uTime: { value: number };
  /** Race clock, for what goes with the race (the whale's back). */
  uRace: { value: number };
  /** 0: a sunny reef, 1: a trench no light gets to. */
  uDark: { value: number };
  /** 0: day, 1: the night the corals spawn. */
  uSpawn: { value: number };
  uLampP: { value: THREE.Vector3[] };
  uLampD: { value: THREE.Vector3[] };
  /** What is behind everything: the colour in the lower half of the picture and at its top. */
  uSkyLow: { value: THREE.Color };
  uSkyTop: { value: THREE.Color };
  /** Height of the picture (pixels). */
  uHigh: { value: number };
}

export const water = (): Water => ({
  uTime: { value: 0 },
  uRace: { value: 0 },
  uDark: { value: 0 },
  uSpawn: { value: 0 },
  uLampP: { value: Array.from({ length: LAMPS }, () => new THREE.Vector3(0, -9999, 0)) },
  uLampD: { value: Array.from({ length: LAMPS }, () => new THREE.Vector3(0, 0, 1)) },
  uSkyLow: { value: new THREE.Color() },
  uSkyTop: { value: new THREE.Color() },
  uHigh: { value: 1000 },
});

/**
 * A kit of living things: every part also says how far it sways in the water and how brightly it
 * glows by itself (`aFx`: metres, 0..1; a negative glow is only seen on the night of the spawning).
 */
export class Living extends Kit {
  private sway: { from: number; to: number; by: number } | null = null;
  private light = 0;
  /** How round things are made: how many times as many faces they get (more near the road). */
  round = 1;

  constructor() {
    super(true);
  }

  /** `n` faces round something, or more. */
  faces(n: number): number {
    return Math.max(3, Math.round(n * this.round));
  }

  override cyl(...[top, bottom, h, seg, ...rest]: Parameters<Kit['cyl']>): void {
    super.cyl(top, bottom, h, this.faces(seg), ...rest);
  }

  override lathe(...[profile, seg, ...rest]: Parameters<Kit['lathe']>): void {
    super.lathe(profile, this.faces(seg), ...rest);
  }

  /** Parts of `fn` sway `by` metres at height `to`, and not at all at `from` (world heights). */
  swaying(from: number, to: number, by: number, fn: () => void): void {
    const prev = this.sway;
    this.sway = { from, to, by };
    fn();
    this.sway = prev;
  }

  glowing(light: number, fn: () => void): void {
    const prev = this.light;
    this.light = light;
    fn();
    this.light = prev;
  }

  override add(geo: THREE.BufferGeometry, hex: number, local?: THREE.Matrix4): void {
    super.add(geo, hex, local);
    const g = this.parts[this.parts.length - 1];
    const p = g.getAttribute('position');
    const fx = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      if (this.sway) {
        const { from, to, by } = this.sway;
        const f = Math.max(0, (p.getY(i) - from) / (to - from));
        fx[i * 2] = by * f * Math.sqrt(f);
      }
      fx[i * 2 + 1] = this.light;
    }
    g.setAttribute('aFx', new THREE.BufferAttribute(fx, 2));
  }
}

/** Give a geometry made without a `Living` kit the same `aFx` everywhere. */
export function still(g: THREE.BufferGeometry, sway = 0, glow = 0): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  const fx = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) fx.set([sway, glow], i * 2);
  g.setAttribute('aFx', new THREE.BufferAttribute(fx, 2));
  return g;
}

export const NOISE = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x),
    mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}
/** Knobs of coral side by side: how far up its knob (0..1) a point is, and which knob. */
vec2 knobs(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float best = 9., who = 0.;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 c = vec2(x, y);
      float h = hash21(i + c), g = hash21(i + c + 57.);
      vec2 r = c + .5 + .42 * (vec2(h, g) * 2. - 1.) - f;
      float d = dot(r, r);
      if (d < best) { best = d; who = h; }
    }
  return vec2(1. - smoothstep(.02, .55, best), who);
}
/** Light gathered by the waves into a moving net. */
float caustics(vec2 p, float t) {
  float c = 1.;
  vec2 q = mod(p * .42, 6.28318) - 250.;
  vec2 i = q;
  for (int n = 0; n < 3; n++) {
    float a = t * .55 * (1. - 3.5 / float(n + 1));
    i = q + vec2(cos(a - i.x) + sin(a + i.y), sin(a - i.y) + cos(a + i.x));
    c += 1. / length(vec2(q.x / (sin(i.x + a) / .005), q.y / (cos(i.y + a) / .005)));
  }
  c = 1.17 - pow(c / 3., 1.4);
  return pow(abs(c), 8.);
}
`;

const LIGHT = /* glsl */ `
/** The karts' headlamps on a surface. */
vec3 lamps(vec3 at, vec3 n) {
  if (uDark < .02) return vec3(0.);
  float sum = 0.;
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 to = at - uLampP[i];
    float far = length(to);
    vec3 dir = to / max(far, .01);
    float cone = smoothstep(.62, .95, dot(dir, uLampD[i]));
    float near = .35 * exp(-far * .28);
    float face = .45 + .55 * abs(dot(dir, n));
    sum += (cone * exp(-far * .042) * smoothstep(.5, 5., far) + near) * face;
  }
  return vec3(1., .93, .78) * sum * uDark;
}
`;

const FISH_PAINT = /* glsl */ `
/** A band across the body at z (nose at +.5), w wide: white with a thin black rim. */
vec3 band(vec3 c, float z, float at, float w, vec3 white) {
  float d = abs(z - at) - w * .5;
  c = mix(vec3(.03, .025, .03), c, smoothstep(.016, .026, d));
  return mix(white, c, smoothstep(-.004, .006, d));
}
vec3 fishPaint(vec3 p, float kind, float fin, float seed) {
  float z = p.z, y = p.y;
  float bow = .055 * (1. - pow(min(1., abs(y) * 4.2), 2.));
  vec3 c;
  float rim = smoothstep(.55, .95, fin);
  if (kind < .5) {
    // The common clownfish: orange with three white bands, the middle one bulging forward.
    c = mix(vec3(.98, .3, .025), vec3(1., .47, .05), smoothstep(.12, -.16, y));
    c = band(c, z, .235 - bow * .3, .078, vec3(1.));
    c = band(c, z, -.02 + bow * 1.35, .1, vec3(1.));
    c = band(c, z, -.265, .055, vec3(1.));
    c = mix(c, vec3(.03, .025, .03), rim);
  } else if (kind < 1.5) {
    // Tomato clownfish: deep red, one band.
    c = mix(vec3(.75, .08, .02), vec3(.95, .22, .03), smoothstep(.1, -.14, y));
    c = band(c, z, .2, .07, vec3(.93, .97, 1.));
  } else if (kind < 2.5) {
    // Clark's clownfish: dark above, yellow below, yellow fins.
    c = mix(vec3(1., .62, .04), vec3(.1, .055, .04), smoothstep(-.09, .03, y + z * .12));
    c = band(c, z, .215, .07, vec3(1.));
    c = band(c, z, -.05, .085, vec3(1.));
    if (z < -.29 || fin > .3) c = vec3(1., .74, .1);
  } else if (kind < 3.5) {
    // Pink skunk clownfish: a white line along the back and one behind the eye.
    c = mix(vec3(.98, .42, .3), vec3(1., .62, .46), smoothstep(.1, -.12, y));
    c = mix(c, vec3(1.), smoothstep(.115, .135, y));
    c = band(c, z, .215, .035, vec3(1.));
  } else if (kind < 4.5) {
    // Yellow tang.
    c = mix(vec3(1., .86, .08), vec3(1., .7, .02), smoothstep(.1, .3, abs(y)));
    c = mix(c, vec3(1.), smoothstep(.02, 0., abs(y)) * smoothstep(-.32, -.28, -abs(z + .3)));
  } else if (kind < 5.5) {
    // Blue-green chromis.
    c = mix(vec3(.12, .62, .72), vec3(.62, .95, .86), smoothstep(.1, -.12, y));
  } else if (kind < 6.5) {
    // Anthias.
    c = mix(vec3(.93, .2, .5), vec3(1., .55, .34), smoothstep(.1, -.12, y));
    c = mix(c, vec3(.75, .2, .8), rim);
  } else if (kind < 7.5) {
    // Butterflyfish.
    c = mix(vec3(1., .82, .12), vec3(1., .97, .85), smoothstep(-.2, .2, z));
    c = mix(vec3(.05), c, smoothstep(.022, .034, abs(z - .3)));
    c = mix(vec3(.05), c, smoothstep(.022, .034, abs(z + .3)));
    c *= .82 + .18 * smoothstep(.2, .5, abs(fract((z + y * .8) * 11.) - .5) * 2.);
  } else if (kind < 8.5) {
    // Parrotfish.
    c = mix(vec3(.05, .55, .62), vec3(.95, .42, .55), smoothstep(-.06, .06, sin(z * 26. + y * 9.) * .05 - y * .6));
    c = mix(c, vec3(.2, .85, .4), rim);
  } else {
    // Silvery, of the open sea.
    c = mix(vec3(.2, .32, .42), vec3(.86, .94, .97), smoothstep(.06, -.03, y));
  }
  // The eye: big, black, with a glint.
  if (abs(p.x) > .012 && fin < .02) {
    vec2 e = vec2(z - .345, (y - .035) * 1.0);
    float r = length(e);
    vec3 iris = kind < 3.5 ? vec3(1., .72, .28) : vec3(.95, .92, .8);
    c = mix(iris, c, smoothstep(.04, .046, r));
    c = mix(vec3(.01), c, smoothstep(.028, .033, r));
    c = mix(vec3(1.), c, smoothstep(.009, .013, length(e - vec2(.011, .012))));
    // A smile.
    if (kind < 3.5) {
      float m = abs(y + .035 - (z - .43) * (z - .43) * 9.);
      c = mix(vec3(.25, .05, .02), c, max(smoothstep(.004, .008, m), step(z, .395)));
    }
  }
  return c;
}
`;

export type Sort = 'plain' | 'ground' | 'fish' | 'whale';

/** Dress a Lambert material for the sea. `ground`: with sand and rock drawn on it. */
export function sea(
  w: Water,
  sort: Sort = 'plain',
  opts: THREE.MeshLambertMaterialParameters = {},
): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({
    vertexColors: sort !== 'fish',
    side: THREE.DoubleSide,
    ...opts,
  });
  m.name = `sea-${sort}`;
  m.customProgramCacheKey = () => `sea-${sort}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, w);
    const define = `#define SEA_${sort.toUpperCase()}\n`;
    s.vertexShader = (define + s.vertexShader)
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform float uTime;
uniform float uRace;
#ifdef SEA_FISH
/** Kind, phase of its tail's beat, how hard it beats, glow. */
attribute vec4 aFish;
attribute float aFin;
varying vec4 vFish;
varying float vFin;
varying vec3 vLocal;
#else
attribute vec2 aFx;
#endif
varying float vGlow;
varying float vGrown;
varying float vAlong;
varying vec3 vSea;
varying vec3 vFace;`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
#ifdef SEA_FISH
vFish = aFish;
// The breast fins (from 2 on) row.
vFin = aFin >= 2. ? aFin - 2. : aFin;
if (aFin >= 2.) transformed.z += vFin * .1 * sin(aFish.y * .7 + sign(position.x));
vLocal = position;
vGlow = aFish.w;
float back = .5 - position.z;
transformed.x += sin(aFish.y - back * 3.6) * aFish.z * back * back * .42;
#elif defined(SEA_WHALE)
vGlow = aFx.y;
vAlong = aFx.x;
transformed.y += ${WHALE.height.toFixed(3)} * pow(max(0., sin(PI * clamp(aFx.x, 0., 1.))), 1.5)
  * sin(PI2 * (${WHALE.waves.toFixed(3)} * aFx.x + uRace / ${WHALE.period.toFixed(3)}));
#elif defined(SEA_GROUND)
vGlow = aFx.y;
vGrown = aFx.x;
#else
vGlow = aFx.y;
{
  vec4 here = vec4(position, 1.);
  #ifdef USE_INSTANCING
  here = instanceMatrix * here;
  #endif
  vec2 at = (modelMatrix * here).xz;
  float a = uTime * 1.25 + at.x * .19 + at.y * .13;
  transformed += aFx.x * vec3(sin(a) + .35 * sin(a * 2.3 + at.y), -.22 * abs(sin(a)), .7 * cos(a * .83 + at.x * .2));
}
#endif`,
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
{
  vec4 q = vec4(transformed, 1.);
  vec3 face = objectNormal;
  #ifdef USE_INSTANCING
  q = instanceMatrix * q;
  face = mat3(instanceMatrix) * face;
  #endif
  vSea = (modelMatrix * q).xyz;
  vFace = mat3(modelMatrix) * face;
}`,
      );
    s.fragmentShader = (define + s.fragmentShader)
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform float uTime;
uniform float uDark;
uniform float uSpawn;
uniform vec3 uLampP[${LAMPS}];
uniform vec3 uLampD[${LAMPS}];
varying float vGlow;
varying float vGrown;
varying float vAlong;
uniform vec3 uSkyLow;
uniform vec3 uSkyTop;
uniform float uHigh;
varying vec3 vSea;
varying vec3 vFace;
${NOISE}
${LIGHT}
#ifdef SEA_FISH
varying vec4 vFish;
varying float vFin;
varying vec3 vLocal;
${FISH_PAINT}
#endif`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
// How far this point stands out (m), for its light and shade.
float relief = 0.;
#ifdef SEA_FISH
{
  vec3 paint = fishPaint(vLocal, floor(vFish.x + .5), vFin, vFish.y);
  diffuseColor.rgb = pow(paint, vec3(2.2));
}
#endif
#ifdef SEA_PLAIN
// Nothing that grows is of one colour all over.
{
  float grain = vnoise(vSea.xy * 5. + vSea.z * 4.3);
  diffuseColor.rgb *= .8 + .42 * grain;
  relief = .05 * grain;
}
#endif
#ifdef SEA_WHALE
{
  // Mottled like a night sky, with scratches from long ago.
  vec2 at = vSea.xz + vSea.y * vec2(.8, .55);
  float spots = smoothstep(.74, .8, vnoise(at * 1.1)) * .4 + smoothstep(.76, .84, vnoise(at * 2.6 + 9.)) * .45;
  float cloud = vnoise(at * .17 + 3.);
  float scratch = smoothstep(.035, 0., abs(vnoise(at * .21 + 20.) - .5)) * smoothstep(.55, .7, vnoise(at.yx * .4));
  diffuseColor.rgb = mix(diffuseColor.rgb * (.6 + .75 * cloud), vec3(.5, .74, .82), clamp(spots + scratch * .35, 0., .75) * smoothstep(-.5, 0., vFace.y * (gl_FrontFacing ? 1. : -1.)));
  // Sand from the road has drifted onto it at both ends.
  float drift = max(smoothstep(.05, 0., vAlong), smoothstep(.955, 1., vAlong));
  float sand = smoothstep(.42, .58, drift + (vnoise(at * .5 + 3.) - .5) * .8) * smoothstep(.5, .8, abs(vFace.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.102, .127, .162) * (.85 + .3 * vnoise(at * .8)), sand);
}
#endif
#ifdef SEA_GROUND
{
  float up = normalize(vFace).y * (gl_FrontFacing ? 1. : -1.);
  float big = vnoise(vSea.xz * .11), fine = vnoise(vSea.xz * 1.7), grain = hash21(floor(vSea.xz * 9.));
  // Ripples in the sand, across the current.
  float wave = sin(vSea.x * 1.9 + vSea.z * 2.6 + 3.2 * vnoise(vSea.xz * .27));
  float sand = smoothstep(.72, .95, up) * smoothstep(-40., -18., vSea.y);
  diffuseColor.rgb *= .8 + .3 * big + .13 * fine + .06 * grain * sand;
  diffuseColor.rgb *= 1. + .085 * wave * sand;
  // Where the reef has grown over the sand: knobs of coral, big ones and small ones.
  float over = smoothstep(.3, .62, vGrown + .5 * (vnoise(vSea.xz * .34 + 5.) - .5) + .25 * (fine - .5));
  // How much of it one dot of the screen covers: what is finer than that would only flicker.
  float dot1 = max(length(dFdx(vSea.xz)), length(dFdy(vSea.xz)));
  if (over > 0.) {
    float blurA = smoothstep(.25, .9, dot1 * .62), blurB = smoothstep(.2, .7, dot1 * 1.9);
    vec2 a = knobs(vSea.xz * .62), b = knobs(vSea.xz * 1.9 + 7.);
    float pick = fract(a.y * 5.3 + floor(vnoise(vSea.xz * .09) * 5.) * .21);
    vec3 c = pick < .2 ? vec3(.74, .27, .36) : pick < .38 ? vec3(.80, .47, .17) : pick < .55 ? vec3(.45, .29, .62)
      : pick < .7 ? vec3(.20, .50, .45) : pick < .86 ? vec3(.72, .62, .30) : vec3(.80, .52, .60);
    // Mostly of the colour of its neighbours.
    c = mix(c, mix(vec3(.62, .40, .42), vec3(.45, .47, .40), vnoise(vSea.xz * .06 + 11.)), .5 + .45 * blurA);
    a.x = mix(a.x, .6, blurA);
    b = mix(b, vec2(.6, .5), blurB);
    c = pow(c, vec3(1.6)) * (.34 + .62 * a.x) * (.62 + .55 * b.x);
    c = mix(c, vec3(.95, .85, .75), .35 * smoothstep(.75, 1., b.x) * step(.6, b.y) * (1. - blurB));
    over *= smoothstep(-26., -8., vSea.y) * smoothstep(.3, .6, up);
    diffuseColor.rgb = mix(diffuseColor.rgb, c * 1.25, over);
    relief = over * (.42 * a.x + .13 * b.x);
  }
  // Rock in layers.
  float layer = vnoise(vec2(vSea.y * .9 + 1.6 * big, (vSea.x + vSea.z) * .13));
  float crack = vnoise(vec2((vSea.x - vSea.z) * .5 + .8 * layer, vSea.y * .8) + 40.);
  float level = smoothstep(.45, .85, up);
  diffuseColor.rgb *= mix(.62 + .5 * layer + .28 * crack, 1., level);
  // Ledges, lumps and cracks.
  float lump = vnoise(vec2(vSea.x + vSea.z, vSea.y * 1.3 + vSea.x * .6) * .42);
  relief += (1. - level) * (.5 * layer + .3 * crack + .9 * lump + .12 * vnoise(vec2(vSea.x - vSea.z, vSea.y) * 1.9));
}
#endif`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
#if defined(SEA_PLAIN) || defined(SEA_GROUND)
{
  // The light falls on the relief, not on the flat face it is drawn on.
  float fade = smoothstep(70., 25., vViewPosition.z);
  if (fade > 0.) {
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
    vec3 rx = cross(py, normal), ry = cross(normal, px);
    float det = dot(px, rx);
    vec3 rise = sign(det) * (dFdx(relief) * rx + dFdy(relief) * ry);
    vec3 bent = normalize(abs(det) * normal - rise * faceDirection);
    normal = normalize(mix(normal, bent, fade * .8));
  }
}
#endif`,
      )
      .replace(
        '#include <fog_fragment>',
        /* glsl */ `
// Into the water behind it, whatever its colour is there: nothing far away has an outline.
{
  float v = clamp((gl_FragCoord.y / uHigh - .45) / .55, 0., 1.);
  vec3 behind = sRGBTransferOETF(vec4(mix(uSkyLow, uSkyTop, v * v * (3. - 2. * v)), 1.)).rgb;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, behind, smoothstep(fogNear, fogFar, vFogDepth));
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
{
  vec3 n = normalize(vFace) * (gl_FrontFacing ? 1. : -1.);
  float lit = smoothstep(-34., -4., vSea.y) * (1. - uSpawn * .55);
  // (Neither in the deep, where no such light comes, nor far off, where it is too fine to see.)
  float far = distance(vSea, cameraPosition);
  #ifdef SEA_GROUND
  lit *= smoothstep(95., 65., far);
  #else
  lit *= smoothstep(60., 40., far);
  #endif
  float net = lit > .01 && n.y > -.4 ? caustics(vSea.xz + vSea.y * .35, uTime) : .1;
  outgoingLight *= 1. + lit * (.25 + .75 * max(0., n.y)) * (net * 1.5 - .16);
  #ifdef SEA_FISH
  outgoingLight += diffuseColor.rgb * min(vec3(.7), lamps(vSea, n));
  #else
  outgoingLight += diffuseColor.rgb * lamps(vSea, n) * 1.5;
  #endif
  float glow = max(0., vGlow) + max(0., -vGlow) * uSpawn * (.62 + .38 * sin(uTime * 1.7 + vSea.x * .3 + vSea.z * .24));
  outgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.7, min(1., glow));
}
#include <opaque_fragment>`,
      );
  };
  return m;
}
