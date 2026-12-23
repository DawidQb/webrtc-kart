import * as THREE from 'three';
import type { Town } from './spec';

/** Haze colour at the horizon (matches the fog). */
const HAZE = new THREE.Color(0xbfd0db);

/** A dome that stays round the camera: blue sky, a warm sun, fair-weather cumulus. */
export function buildSky(sunDir: [number, number, number]): {
  mesh: THREE.Mesh;
  update(time: number): void;
} {
  const time = { value: 0 };
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: { sun: { value: new THREE.Vector3(...sunDir).normalize() }, time },
    vertexShader: `varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
}`,
    fragmentShader: `uniform vec3 sun;
uniform float time;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 6; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; }
  return s;
}
void main() {
  vec3 d = normalize(vDir);
  float h = max(0.0, d.y);
  vec3 col = mix(vec3(0.52, 0.63, 0.71), vec3(0.09, 0.225, 0.52), pow(h, 0.5));
  float m = max(0.0, dot(d, sun));
  col += vec3(1.0, 0.8, 0.52) * (pow(m, 7.0) * 0.16 + pow(m, 90.0) * 0.3);
  col += vec3(1.0, 0.95, 0.85) * smoothstep(0.99955, 0.99985, m) * 6.0;
  if (d.y > 0.015) {
    // A flat cloud layer, thinning towards the horizon.
    vec2 p = d.xz / (d.y + 0.09) * 1.05 + vec2(time * 0.0035, 1.7);
    float n = fbm(p);
    float cover = smoothstep(0.52, 0.72, n);
    // Lit from the sun's side: compare with the density a step towards it.
    float lit = clamp((n - fbm(p + sun.xz * 0.16)) * 3.2 + 0.62, 0.0, 1.0);
    vec3 cloud = mix(vec3(0.47, 0.53, 0.61), vec3(1.0, 0.96, 0.89), lit);
    col = mix(col, cloud, cover * 0.93 * smoothstep(0.015, 0.16, d.y));
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), material);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -20;
  return { mesh, update: (v) => (time.value = v) };
}

/**
 * The hills as they stand round the town: the surveyed heights from 2.5 to 46 km out, seen
 * from the town at their true angles. Drawn behind everything.
 */
export function buildHorizon(town: Town, sunDir: [number, number, number]): THREE.Mesh {
  const HORIZON = town.map.horizon;
  const angle = town.map.horizonAngles();
  const { az, radii } = HORIZON;
  const n = radii.length;
  const sun = new THREE.Vector3(...sunDir).normalize();
  const pos = new Float32Array(n * az * 3);
  const col = new Float32Array(n * az * 3);
  // Real distance → drawing distance (the order matters, not the size).
  const reach = (r: number) => 2600 + 2200 * (1 - Math.exp(-(r - radii[0]) / 14000));
  const real = (i: number, k: number) => {
    const r = radii[i];
    const a = (((k % az) + az) % az) / az;
    return new THREE.Vector3(
      Math.cos(a * 2 * Math.PI) * r,
      Math.tan(angle[i * az + (((k % az) + az) % az)]) * r,
      Math.sin(a * 2 * Math.PI) * r,
    );
  };
  const c = new THREE.Color();
  const forest = new THREE.Color(0x35512f);
  const spruce = new THREE.Color(0x27402b);
  const meadow = new THREE.Color(0x7d9450);
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++)
    for (let k = 0; k < az; k++) {
      const p = real(i, k);
      const q = i * az + k;
      const s = reach(radii[i]) / radii[i];
      pos.set([p.x * s, p.y * s, p.z * s], q * 3);
      // Light on the real slope.
      u.subVectors(real(i, k + 1), real(i, k - 1));
      v.subVectors(real(Math.min(n - 1, i + 1), k), real(Math.max(0, i - 1), k));
      u.cross(v).normalize();
      if (u.y < 0) u.negate();
      const light = 0.42 + 0.75 * Math.max(0, u.dot(sun));
      const high = p.y + radii[i] ** 2 / 14.6e6; // metres above the town
      const patch = Math.sin(k * 0.61 + i * 2.3) * Math.sin(k * 0.23 - i * 1.7);
      const wooded = Math.min(1, Math.max(0, (high - 40) / 130 + patch * 0.35));
      c.copy(meadow).lerp(high > 550 ? spruce : forest, wooded);
      // Above the tree line on Babia Góra and Pilsko.
      if (high > 1080) c.lerp(new THREE.Color(0x8c8f72), Math.min(1, (high - 1080) / 120));
      c.multiplyScalar(light);
      // Clear summer air: blue haze, thicker with the distance and in the valleys.
      const haze = 1 - Math.exp(-radii[i] / 15500);
      const low = Math.exp(-Math.max(0, high) / 220) * 0.22;
      c.lerp(
        new THREE.Color(0x8fb0cd).lerp(HAZE, Math.min(1, haze * 0.9 + low)),
        Math.min(0.96, haze + low),
      );
      col.set([c.r, c.g, c.b], q * 3);
    }
  const idx: number[] = [];
  // Far rings first: painted back to front, without the depth buffer.
  for (let i = n - 2; i >= 0; i--)
    for (let k = 0; k < az; k++) {
      const a = i * az + k;
      const b = i * az + ((k + 1) % az);
      idx.push(a, b, a + az, b, b + az, a + az);
    }
  // A transmitter mast on one of the summits, red and white; towers on the skyline.
  const extra: number[] = [];
  const tint: number[] = [];
  const silhouette = (peak: string, parts: NonNullable<Town['towers']>[number]['parts']) => {
    const [th, el, d] = HORIZON.peaks[peak];
    const side = new THREE.Vector3(-Math.sin(th), 0, Math.cos(th));
    const foot = new THREE.Vector3(Math.cos(th) * d, Math.tan(el) * d, Math.sin(th) * d);
    const s = reach(d) / d;
    for (const [y0, y1, w0, w1, hex] of parts) {
      const base = n * az + extra.length / 3;
      for (const [w, y] of [
        [-w0, y0],
        [w0, y0],
        [w1, y1],
        [-w1, y1],
      ])
        extra.push((foot.x + side.x * w) * s, (foot.y + y) * s, (foot.z + side.z * w) * s);
      c.setHex(hex);
      for (let k = 0; k < 4; k++) tint.push(c.r, c.g, c.b);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };
  if (town.mast) {
    const h = town.mast.height / 7;
    silhouette(
      town.mast.peak,
      Array.from({ length: 7 }, (_, b) => [
        b * h - 12,
        (b + 1) * h - 12,
        7,
        7,
        b % 2 ? 0xd9dde0 : 0xb07a78,
      ]),
    );
  }
  for (const { peak, parts } of town.towers ?? []) silhouette(peak, parts);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...pos, ...extra], 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute([...col, ...tint], 3));
  g.setIndex(idx);
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    fog: false,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'horizon';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  // Far mountains barely move as you cross the town: the rings follow the camera, less a
  // little parallax.
  mesh.onBeforeRender = (_r, _s, camera) => {
    const e = camera.matrixWorld.elements;
    const k = 0.85;
    const eye = HORIZON.eye ?? 16;
    mesh.matrixWorld.makeTranslation(
      HORIZON.cx + (e[12] - HORIZON.cx) * k,
      eye + (e[13] - eye) * k,
      HORIZON.cz + (e[14] - HORIZON.cz) * k,
    );
  };
  mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false;
  return mesh;
}
