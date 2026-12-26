import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';
import { HOLE } from '../reef';
import { NOISE, type Water } from './water';

const additive = {
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
} as const;

/** The surface of the sea from below: a net of light, brightest where the sun stands. */
export function surface(w: Water, y: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(1100, 900).rotateX(Math.PI / 2),
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      uniforms: { ...w, uFog: { value: new THREE.Color() }, uFar: { value: 170 } },
      vertexShader: /* glsl */ `varying vec3 vW; void main() {
  vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
      fragmentShader: /* glsl */ `varying vec3 vW; uniform float uTime; uniform float uSpawn; uniform vec3 uFog; uniform float uFar;
${NOISE}
void main() {
  vec3 to = vW - cameraPosition;
  float far = length(to);
  float net = caustics(vW.xz * .55, uTime * .8) * .8 + caustics(vW.zx * .23 + 7., uTime * .5);
  // The window one sees the sky through, and the sun in it (or the full moon).
  float up = to.y / far;
  float window = smoothstep(.5, .78, up);
  float sun = pow(max(0., dot(to / far, normalize(vec3(.3, 1., .24)))), 60.);
  vec3 day = mix(vec3(.16, .62, .74), vec3(.62, .95, .97), window) + vec3(.9, 1., .92) * net * .55 + vec3(1., .98, .85) * sun * 1.6;
  vec3 night = mix(vec3(.03, .07, .24), vec3(.16, .15, .46), window) + vec3(.5, .55, 1.) * net * .2 + vec3(.9, .9, 1.) * smoothstep(.55, .75, sun) * 1.5;
  vec3 c = mix(day, night, uSpawn);
  float fog = smoothstep(18., uFar, far);
  gl_FragColor = vec4(mix(c, uFog, fog), (1. - fog) * .92);
  #include <colorspace_fragment>
}`,
    }),
  );
  m.position.set(50, y, 170);
  m.name = 'surface';
  m.frustumCulled = false;
  return m;
}

/** Specks in the water round the camera; on the night of the spawning pink eggs that rise. */
export function snow(w: Water, n = 900): THREE.Points {
  const rnd = mulberry32(4);
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos.set([rnd(), rnd(), rnd()], i * 3);
    seed[i] = rnd();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      ...additive,
      uniforms: { ...w, uScale: { value: 600 } },
      vertexShader: /* glsl */ `attribute float aSeed; uniform float uTime; uniform float uSpawn; uniform float uDark; uniform float uScale;
varying vec3 vC; varying float vEgg;
void main() {
  // On that night every other speck is an egg.
  vEgg = step(.42, aSeed) * uSpawn;
  vec3 box = vec3(56., 30., 56.);
  vec3 p = position * box;
  p.y += uTime * mix(-.35, 1.5 + aSeed, vEgg);
  p.x += uTime * .4 + sin(uTime * .7 + aSeed * 40.) * .6;
  p.z += cos(uTime * .6 + aSeed * 30.) * .6;
  p = mod(p - cameraPosition, box) - box * .5 + cameraPosition;
  vec4 v = viewMatrix * vec4(p, 1.);
  float far = length(v.xyz);
  float size = mix(.05 + .05 * aSeed, .16 + .1 * aSeed, vEgg);
  gl_PointSize = clamp(uScale * size / max(.5, -v.z), 1., mix(26., 15., vEgg));
  float see = smoothstep(27., 12., far) * smoothstep(1., mix(3., 6., vEgg), far);
  // In the trench some of it shines when it is touched.
  vec3 dust = mix(vec3(.5, .75, .75) * .35, mix(vec3(.25, .4, .5), vec3(.1, 1., .85), step(.72, fract(aSeed * 7.))) * .55, uDark);
  vC = mix(dust, mix(vec3(1., .42, .62), vec3(1., .7, .5), fract(aSeed * 13.)) * (1. - uDark * .35), vEgg) * see;
  gl_Position = projectionMatrix * v;
}`,
      fragmentShader: /* glsl */ `varying vec3 vC; varying float vEgg; void main() {
  float r = length(gl_PointCoord - .5) * 2.;
  float a = mix(1. - smoothstep(.2, 1., r), (1. - smoothstep(.8, 1., r)) * (.55 + .45 * smoothstep(.9, .1, length(gl_PointCoord - .38) * 2.)), vEgg);
  gl_FragColor = vec4(vC * a, 1.);
  #include <colorspace_fragment>
}`,
    }),
  );
  m.frustumCulled = false;
  m.name = 'snow';
  return m;
}

/** Where bubbles (or a smoker's smoke) rise from. */
export interface Vent {
  x: number;
  y: number;
  z: number;
  /** How high, how wide at the top (m), how many, how big. */
  high: number;
  wide: number;
  n: number;
  size: number;
  smoke?: boolean;
  /** Bursts, one every so many seconds of the race (0: always). */
  every?: number;
}

const BUBBLE = /* glsl */ `varying vec4 vC; varying float vSmoke; void main() {
  vec2 q = gl_PointCoord - .5;
  float r = length(q) * 2.;
  if (r > 1.) discard;
  float rim = smoothstep(.55, .95, r) * (1. - smoothstep(.95, 1., r));
  float glint = 1. - smoothstep(.05, .22, length(q - vec2(-.16, -.18)));
  float a = mix(.12 + .75 * rim + glint, (1. - smoothstep(.1, 1., r)) * .5, vSmoke);
  gl_FragColor = vec4(vC.rgb, a * vC.a);
  #include <colorspace_fragment>
}`;

export function vents(w: Water, list: readonly Vent[]): THREE.Points {
  const rnd = mulberry32(9);
  const [pos, a, b]: number[][] = [[], [], []];
  for (const v of list)
    for (let i = 0; i < v.n; i++) {
      pos.push(v.x, v.y, v.z);
      a.push(rnd(), rnd() * 6.28, v.high, v.wide);
      b.push(v.size * (0.4 + rnd()), v.smoke ? 1 : 0, v.every ?? 0, rnd());
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aA', new THREE.Float32BufferAttribute(a, 4));
  g.setAttribute('aB', new THREE.Float32BufferAttribute(b, 4));
  const m = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...w, uScale: { value: 600 } },
      vertexShader: /* glsl */ `attribute vec4 aA; attribute vec4 aB; uniform float uTime; uniform float uRace; uniform float uScale;
varying vec4 vC; varying float vSmoke;
void main() {
  float speed = mix(3.6, 1.7, aB.y) * (.8 + .4 * aB.w);
  float u, on = 1.;
  if (aB.z > 0.) {
    // A burst: they set off within a second and a half.
    float since = mod(max(0., uRace), aB.z) - aA.x * 1.6;
    u = since * 9. * (.8 + .4 * aB.w) / aA.z;
    on = step(0., u) * step(u, 1.) * step(.01, uRace);
  } else u = fract(aA.x + uTime * speed / aA.z);
  vec3 p = position;
  float spread = aA.w * (.12 + .88 * u) * sqrt(aB.w);
  float turn = aA.y + u * mix(5., 1.5, aB.y);
  p += vec3(cos(turn) * spread, u * aA.z, sin(turn) * spread);
  p.x += sin(uTime * 3. + aA.y * 5.) * .12 * (1. - aB.y);
  vec4 v = viewMatrix * vec4(p, 1.);
  float size = aB.x * mix(.7 + .6 * u, 1. + 5. * u, aB.y);
  gl_PointSize = clamp(uScale * size / max(.5, -v.z), 1., 90.);
  vSmoke = aB.y;
  float see = smoothstep(0., .06, u) * smoothstep(1., .8, u) * on * smoothstep(125., 40., length(v.xyz));
  vC = vec4(mix(vec3(.78, .95, 1.), mix(vec3(.5, .22, .1), vec3(.05, .06, .08), smoothstep(0., .25, u)), aB.y), see * mix(.8, .62, aB.y));
  gl_Position = projectionMatrix * v;
}`,
      fragmentShader: BUBBLE,
    }),
  );
  m.frustumCulled = false;
  m.name = 'vents';
  return m;
}

/** Bubbles the karts leave behind them. */
export class Wake {
  readonly points: THREE.Points;
  private readonly at: Float32Array;
  private readonly how: Float32Array;
  private readonly v: { x: number; y: number; z: number; life: number }[];
  private next = 0;
  private owed = 0;

  constructor(
    w: Water,
    private readonly n = 220,
  ) {
    this.at = new Float32Array(n * 3).fill(-9999);
    this.how = new Float32Array(n * 2);
    this.v = Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0, life: 0 }));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.at, 3));
    g.setAttribute('aHow', new THREE.BufferAttribute(this.how, 2));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { ...w, uScale: { value: 600 } },
        vertexShader: /* glsl */ `attribute vec2 aHow; uniform float uScale; varying vec4 vC; varying float vSmoke;
void main() { vec4 v = viewMatrix * vec4(position, 1.); vSmoke = 0.;
  gl_PointSize = clamp(uScale * aHow.x / max(.5, -v.z), 1., 60.);
  vC = vec4(.8, .96, 1., aHow.y * smoothstep(1., 3., -v.z) * smoothstep(80., 40., -v.z)); gl_Position = projectionMatrix * v; }`,
        fragmentShader: BUBBLE,
      }),
    );
    this.points.frustumCulled = false;
    this.points.name = 'wake';
  }

  step(
    dt: number,
    karts: readonly { x: number; y: number; z: number; yaw: number; speed: number }[],
  ): void {
    this.owed = Math.min(12, this.owed + dt * 34);
    while (this.owed >= 1 && karts.length) {
      this.owed--;
      const k = karts[this.next % karts.length];
      const i = this.next++ % this.n;
      if (k.speed < 1.5) continue;
      const r = Math.random;
      const side = (r() - 0.5) * 1.2;
      this.at.set(
        [
          k.x - Math.sin(k.yaw) * 1.3 + Math.cos(k.yaw) * side,
          k.y + 0.35 + r() * 0.3,
          k.z - Math.cos(k.yaw) * 1.3 - Math.sin(k.yaw) * side,
        ],
        i * 3,
      );
      this.how[i * 2] = 0.07 + r() * 0.17;
      this.v[i] = { x: (r() - 0.5) * 1.4, y: 1 + r() * 1.6, z: (r() - 0.5) * 1.4, life: 1 };
    }
    this.v.forEach((v, i) => {
      if (v.life <= 0) return;
      v.life -= dt / 1.9;
      this.at[i * 3] += v.x * dt;
      this.at[i * 3 + 1] += v.y * dt;
      this.at[i * 3 + 2] += v.z * dt;
      this.how[i * 2 + 1] = Math.max(0, Math.min(1, v.life * 3)) * 0.85;
    });
    const g = this.points.geometry;
    g.getAttribute('position').needsUpdate = g.getAttribute('aHow').needsUpdate = true;
  }
}

/** Thousands of silver fish going round and round in the Blue Hole. */
export function whirl(w: Water, n = 1500): THREE.Mesh {
  const rnd = mulberry32(21);
  const g = new THREE.InstancedBufferGeometry();
  const p = [
    // A lozenge and a tail, seen from both sides.
    [0, 0, 0.5, 0, 0.2, 0.05, 0.07, 0, 0.05],
    [0, 0, 0.5, 0.07, 0, 0.05, 0, -0.2, 0.05],
    [0, 0.2, 0.05, 0, 0, -0.34, 0.07, 0, 0.05],
    [0.07, 0, 0.05, 0, 0, -0.34, 0, -0.2, 0.05],
    [0, 0, -0.3, 0, 0.17, -0.52, 0, -0.17, -0.52],
  ];
  const all = [...p, ...p.slice(0, 4).map((t) => t.map((v, i) => (i % 3 ? v : -v)))].flat();
  g.setAttribute('position', new THREE.Float32BufferAttribute(all, 3));
  const a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    // More of them in the middle depths, in a ring.
    const u = (rnd() + rnd()) / 2;
    a.set(
      [5 + 15 * Math.sqrt(rnd()) * (0.55 + 0.45 * Math.sin(u * Math.PI)), rnd() * 6.283, u, rnd()],
      i * 4,
    );
  }
  g.setAttribute('aW', new THREE.InstancedBufferAttribute(a, 4));
  g.instanceCount = n;
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...w },
      vertexShader: /* glsl */ `#include <fog_pars_vertex>
attribute vec4 aW; uniform float uTime; varying float vL;
void main() {
  float speed = (.62 + .25 * aW.w) * (9. / (aW.x + 4.));
  float a = aW.y - uTime * speed;
  float y = mix(-46., -4., aW.z) + 2.2 * sin(uTime * .35 + aW.z * 9. + a);
  float r = aW.x + 1.6 * sin(uTime * .5 + aW.z * 14.);
  vec3 c = vec3(${HOLE.x.toFixed(1)} + cos(a) * r, y, ${HOLE.z.toFixed(1)} + sin(a) * r);
  // Ahead: against the angle, as the road goes the other way round.
  vec3 f = vec3(sin(a), .12 * cos(uTime * .35 + a), -cos(a));
  vec3 s = normalize(cross(vec3(0., 1., 0.), f));
  vec3 u = cross(f, s);
  vec3 q = position * (1.15 + .5 * aW.w);
  q.x += sin(uTime * 13. + aW.y * 9. - position.z * 5.) * .16 * (.5 - position.z);
  vec3 at = c + s * q.x + u * q.y + f * q.z;
  // They flash as they turn in the light.
  float flash = pow(max(0., sin(a * 3. + uTime * .9 + aW.z * 6.)), 8.);
  vL = (.3 + .42 * smoothstep(-46., -6., y)) * (.75 + .5 * u.y * step(0., position.y)) + flash * .6;
  vec4 mvPosition = viewMatrix * vec4(at, 1.);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
      fragmentShader: /* glsl */ `#include <fog_pars_fragment>
varying float vL; uniform float uSpawn;
void main() {
  gl_FragColor = vec4(mix(vec3(.55, .78, .86), vec3(.5, .45, .95), uSpawn) * vL, 1.);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
    }),
  );
  m.frustumCulled = false;
  m.name = 'whirl';
  return m;
}
