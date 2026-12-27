import * as THREE from 'three';
import { terrainMesh } from '../terrain';
import type { Track } from '../track';
import { mulberry32 } from '../../util/rng';
import type { Water } from './map';
import { SKY_GLSL } from './masonry';
import { clipHalf, type P2 } from './roof';
import type { Town } from './spec';
import type { RealTerrain } from './terrain';
import { blotches, canvas, grain, grey, paint } from './textures';

type Ctx = CanvasRenderingContext2D;

export function trace(
  c: CanvasRenderingContext2D,
  MAP: Town['paint'],
  p: Float32Array,
  k: number,
  close: boolean,
) {
  c.beginPath();
  c.moveTo((p[0] - MAP.x) * k, (p[1] - MAP.z) * k);
  for (let i = 2; i < p.length; i += 2) c.lineTo((p[i] - MAP.x) * k, (p[i + 1] - MAP.z) * k);
  if (close) c.closePath();
}

const AREAS: Record<string, string> = {
  g: 'rgba(104,136,62,0.72)', // parks and lawns
  m: 'rgba(122,146,72,0.6)',
  f: 'rgba(150,146,84,0.35)',
  c: 'rgba(118,130,96,0.8)', // the cemetery
  s: 'rgba(92,140,66,0.95)', // pitches
  t: 'rgba(158,82,62,0.95)', // running tracks
  y: 'rgba(196,176,132,0.9)', // playgrounds
  z: 'rgba(186,180,170,0.95)', // squares
  i: 'rgba(168,166,158,0.6)', // yards
  b: 'rgba(126,116,102,0.95)', // railway land
  a: 'rgba(122,122,122,0.95)', // car parks
  w: 'rgba(58,74,38,0.85)', // the forest floor
};

/** Streets, pavements, car parks, lawns and rails, as seen from above. */
function paintMap(
  t: Track,
  town: Town,
  dress?: (c: Ctx, k: number) => void,
): HTMLCanvasElement | null {
  const { map, paint: MAP } = town;
  const MAP_PX = MAP.px;
  const cv = canvas(MAP_PX, Math.round((MAP_PX * MAP.h) / MAP.w));
  if (!cv) return null;
  const { c, el } = cv;
  const k = MAP_PX / MAP.w;
  c.lineJoin = c.lineCap = 'round';
  // Grass along the open road and in the park (the satellite's pixels are 10 m wide).
  const lap = (from: number, to: number, width: number, style: string) => {
    c.beginPath();
    for (let i = Math.round(from * t.n); i <= to * t.n; i += 3) {
      const j = i % t.n;
      c.lineTo((t.px[j] - MAP.x) * k, (t.pz[j] - MAP.z) * k);
    }
    c.strokeStyle = style;
    c.lineWidth = width * k;
    c.stroke();
  };
  if (town.wash) for (const w of [330, 270, 210, 150]) lap(0, 1, w, town.wash);
  for (const w of [46, 38, 30])
    for (const [a, b] of town.green) lap(a, b, w, 'rgba(108,138,64,0.45)');
  const order = 'wfmgicstyzba';
  const areas = map.ground().sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  for (const { kind, ring } of areas) {
    trace(c, MAP, ring, k, true);
    c.fillStyle = (kind === 'm' && town.meadow) || AREAS[kind] || 'rgba(0,0,0,0)';
    c.fill();
  }
  for (const [x, z, r, colour] of town.patches ?? []) {
    c.beginPath();
    c.arc((x - MAP.x) * k, (z - MAP.z) * k, r * k, 0, Math.PI * 2);
    c.fillStyle = colour;
    c.fill();
  }
  for (const { on, d, colour } of town.strips ?? []) {
    c.beginPath();
    const n = Math.ceil(((on[1] - on[0]) * t.length) / 4);
    for (const sd of [0, 1])
      for (let i = 0; i <= n; i++) {
        const f = (sd ? n - i : i) / n;
        const p = t.pointAt((on[0] + (on[1] - on[0]) * f) * t.length, d[sd]);
        c.lineTo((p.x - MAP.x) * k, (p.z - MAP.z) * k);
      }
    c.closePath();
    c.fillStyle = colour;
    c.fill();
  }
  for (const { line, w, colour, dash } of town.drawn ?? []) {
    trace(c, MAP, Float32Array.from(line.flat()), k, false);
    c.lineCap = 'butt';
    c.setLineDash((dash ?? []).map((d) => d * k));
    c.strokeStyle = colour;
    c.lineWidth = w * k;
    c.stroke();
    c.setLineDash([]);
    c.lineCap = 'round';
  }
  // Paved strips round the houses.
  c.strokeStyle = 'rgba(176,170,158,0.55)';
  c.lineWidth = 3.4 * k;
  for (const b of map.buildings()) {
    trace(c, MAP, b.ring, k, true);
    c.stroke();
  }
  // Muddy, reedy banks.
  for (const { kind, outline } of map.water()) {
    trace(c, MAP, kind === 'pond' ? smooth(outline) : outline, k, true);
    for (const [w, style] of [
      [3.6, 'rgba(96,104,58,0.5)'],
      [1.8, 'rgba(84,78,56,0.8)'],
    ] as const) {
      c.strokeStyle = style;
      c.lineWidth = w * k;
      c.stroke();
    }
  }
  const roads = map.roads();
  const stroke = (p: Float32Array, w: number, style: string, dash: number[] = []) => {
    trace(c, MAP, p, k, false);
    c.setLineDash(dash.map((d) => d * k));
    c.strokeStyle = style;
    c.lineWidth = w * k;
    c.stroke();
  };
  for (const r of roads) if (r.kind === 'd') stroke(r.line, r.width, 'rgba(168,150,116,0.85)');
  for (const r of roads) if (r.kind === 'f') stroke(r.line, r.width, '#b7b1a5');
  // (No kerbs or centre lines: finer than the map's pixels, they would come out in crumbs.)
  for (const r of roads)
    if (r.kind === 'r') stroke(r.line, r.width, r.width > 4 ? '#6c6d6f' : '#85837e');
  for (const p of map.rails()) {
    stroke(p, 5.4, '#80776a');
    c.lineCap = 'butt';
    stroke(p, 2.5, '#5a5148', [0.35, 0.35]);
    c.lineCap = 'round';
  }
  c.setLineDash([]);
  dress?.(c, k);
  return el;
}

/** The pictures the ground is coloured from: the satellite's, the painted map, blades of grass. */
export function groundPictures(t: Track, town: Town, dress?: (c: Ctx, k: number) => void) {
  const map = paintMap(t, town, dress);
  const sat = new THREE.Texture();
  sat.colorSpace = THREE.SRGBColorSpace;
  sat.flipY = false;
  if (map) {
    const img = new Image();
    img.onload = () => {
      sat.image = img;
      sat.needsUpdate = true;
    };
    img.src = `data:image/jpeg;base64,${town.map.satellite.jpeg}`;
  }
  const detail = map
    ? new THREE.CanvasTexture(map)
    : new THREE.DataTexture(new Uint8Array(4), 1, 1);
  detail.colorSpace = THREE.SRGBColorSpace;
  detail.flipY = false;
  detail.anisotropy = 8;
  detail.needsUpdate = true;
  const grass = paint(
    1024,
    1024,
    (c, w, h) => {
      c.fillStyle = grey(128);
      c.fillRect(0, 0, w, h);
      blotches(c, w, h, 90, [30, 160], (r) => grey(r() < 0.5 ? 70 : 190, 0.22), 201);
      const rnd = mulberry32(202);
      c.lineWidth = 1.4;
      for (let i = 0; i < 26000; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        c.strokeStyle = grey(60 + rnd() * 150, 0.5);
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + (rnd() - 0.5) * 7, y - 3 - rnd() * 8);
        c.stroke();
      }
      grain(c, w, h, 12, 203);
    },
    { fallback: 0x808080 },
  );
  grass.colorSpace = THREE.NoColorSpace;
  const textures = [sat, detail, grass];
  const uniforms = {
    satMap: { value: sat },
    cityMap: { value: detail },
    grassMap: { value: grass },
  };
  return { textures, uniforms };
}

/** Shader: `ground`, the colour of the land at vGround; `green` is 1 on grass, `fine` and `broad` are blades. */
export function groundColour({ map: { satellite: SATELLITE }, paint: MAP }: Town): string {
  return `vec2 g = vGround.xz;
vec2 su = (g - vec2(${SATELLITE.x.toFixed(1)}, ${SATELLITE.z.toFixed(1)})) / ${SATELLITE.size.toFixed(1)};
// The satellite's picture is dark (raw reflectance): lift it to daylight, a touch greener.
vec3 land = pow(texture2D(satMap, su).rgb, vec3(0.8)) * vec3(1.5, 1.62, 1.35);
// Bare gravel and mown hay would burn out.
float lum = dot(land, vec3(0.3, 0.6, 0.1));
land *= min(1.0, (0.2 + 0.4 * lum) / max(lum, 0.01));
float dist = length(vGround - cameraPosition);
float fine = texture2D(grassMap, g / 5.3).r;
float broad = texture2D(grassMap, g / 47.0).r;
float bladed = mix(fine, 0.5, smoothstep(25.0, 160.0, dist));
vec2 cu = (g - vec2(${MAP.x.toFixed(1)}, ${MAP.z.toFixed(1)})) / vec2(${MAP.w.toFixed(1)}, ${MAP.h.toFixed(1)});
vec4 city = vec4(0.0);
if (cu.x > 0.0 && cu.x < 1.0 && cu.y > 0.0 && cu.y < 1.0) {
  city = texture2D(cityMap, cu);
  // One pixel of the map is wider than a hand is long: where two colours meet, cut the soft
  // step between them down to an edge.
  float sharp = 1.0 - smoothstep(70.0, 170.0, dist);
  if (sharp > 0.0) {
    vec2 o = 1.1 / vec2(textureSize(cityMap, 0));
    vec4 a0 = texture2D(cityMap, cu + o), a1 = texture2D(cityMap, cu - o);
    vec4 b0 = texture2D(cityMap, cu + vec2(o.x, -o.y)), b1 = texture2D(cityMap, cu + vec2(-o.x, o.y));
    vec4 da = a1 - a0, db = b1 - b0;
    bool first = dot(da, da) > dot(db, db);
    vec4 from = first ? a0 : b0, step = first ? da : db;
    float size = dot(step, step);
    float at = clamp(dot(city - from, step) / max(size, 1e-6), 0.0, 1.0);
    vec4 edge = from + step * smoothstep(0.38, 0.62, at + (fine - 0.5) * 0.12);
    city = mix(city, edge, sharp * smoothstep(0.0004, 0.004, size));
  }
}
vec3 painted = city.a > 0.01 ? city.rgb : land;
vec3 ground = mix(land, painted, city.a);
float green = smoothstep(0.0, 0.05, ground.g - max(ground.r, ground.b) * 1.02);`;
}

export const GROUND_PARS = `uniform sampler2D satMap;
uniform sampler2D cityMap;
uniform sampler2D grassMap;
varying vec3 vGround;`;

/** The land: satellite colour far away, the painted map near by, grass blades up close. */
export function groundMaterial(
  t: Track,
  town: Town,
): { material: THREE.Material; textures: THREE.Texture[] } {
  const { textures, uniforms } = groundPictures(t, town);
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = groundVertex(s.vertexShader);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GROUND_PARS}`)
      .replace(
        '#include <color_fragment>',
        `${groundColour(town)}
float rough = mix(0.45, 1.5, green);
diffuseColor.rgb = ground * (1.0 + (bladed - 0.5) * rough) * (0.75 + broad * 0.5);`,
      );
  };
  return { material, textures };
}

/** The vertex shader that tells the fragments where on the ground they are. */
export const groundVertex = (shader: string) =>
  shader
    .replace('#include <common>', '#include <common>\nvarying vec3 vGround;')
    .replace(
      '#include <project_vertex>',
      '#include <project_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    );

export function groundMesh(terrain: RealTerrain, material: THREE.Material): THREE.Mesh {
  const mesh = terrainMesh(terrain, (_x, _y, _z, c) => c.setRGB(1, 1, 1));
  (mesh.material as THREE.Material).dispose();
  mesh.geometry.deleteAttribute('color');
  mesh.material = material;
  return mesh;
}

/** Round off the corners of a closed outline (x and z alternating). */
export function smooth(ring: Float32Array): Float32Array {
  let r = [...ring];
  for (let k = 0; k < 2; k++) {
    const out: number[] = [];
    for (let i = 0; i < r.length; i += 2) {
      const [x, z, u, w] = [r[i], r[i + 1], r[(i + 2) % r.length], r[(i + 3) % r.length]];
      out.push(x + (u - x) / 4, z + (w - z) / 4, x + ((u - x) * 3) / 4, z + ((w - z) * 3) / 4);
    }
    r = out;
  }
  return Float32Array.from(r);
}

function areaOf(ring: Float32Array): number {
  let a = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2)
    a += ring[j] * ring[i + 1] - ring[i] * ring[j + 1];
  return Math.abs(a / 2);
}

/** Rivers, ponds and lakes: rippling, reflecting the sky. */
export function buildWater(
  t: Track,
  town: Town,
  terrain: RealTerrain,
): { mesh: THREE.Mesh; update(time: number): void } {
  const pos: number[] = [];
  const kind: number[] = [];
  const idx: number[] = [];
  const off = (x: number, y: number, z: number) => {
    const c = t.pointAt(t.project(x, y, z).s, 0);
    return Math.hypot(x - c.x, z - c.z);
  };
  const underRoad = (x: number, z: number) => {
    const { s } = t.project(x, 0, z);
    if (Object.values(town.bridges).some((b) => s > b.from * t.length && s < b.to * t.length))
      return false;
    return off(x, 0, z) < t.wallOffset + 2.5;
  };
  const nearRace = (ring: Float32Array) => {
    for (let i = 0; i < ring.length; i += 8) if (off(ring[i], 0, ring[i + 1]) < 260) return true;
    return false;
  };
  /**
   * A pond or a stream is smaller than the cells of the ground, which would cut straight
   * through it: lay it over them in little squares, but not over the road.
   */
  const drape = (w: Water, o: Float32Array) => {
    /** The surface at the nearest point of the bank. */
    const surface = (x: number, z: number) => {
      let [best, y] = [Infinity, 0];
      w.y.forEach((v, i) => {
        const d = Math.hypot(w.outline[i * 2] - x, w.outline[i * 2 + 1] - z);
        if (d < best) [best, y] = [d, v];
      });
      return y;
    };
    const ring = Array.from({ length: o.length / 2 }, (_, i): P2 => [o[i * 2], o[i * 2 + 1]]);
    const [xs, zs] = [0, 1].map((k) => ring.map((p) => p[k]));
    const [x1, z1] = [Math.max(...xs), Math.max(...zs)];
    const S = 3;
    for (let x = Math.min(...xs); x < x1; x += S) {
      const strip = clipHalf(clipHalf(ring, 1, 0, -x), -1, 0, x + S);
      if (strip.length < 3) continue;
      for (let z = Math.min(...zs); z < z1; z += S) {
        const bit = clipHalf(clipHalf(strip, 0, 1, -z), 0, -1, z + S);
        if (bit.length < 3 || underRoad(x + S / 2, z + S / 2)) continue;
        const v = bit.map(([a, b]) => new THREE.Vector2(a, b));
        const base = pos.length / 3;
        for (const p of v) {
          pos.push(p.x, Math.max(surface(p.x, p.y), terrain.heightAt(p.x, p.y) + 0.05), p.y);
          kind.push(w.kind === 'river' ? 1 : 0);
        }
        triangles(v, base);
      }
    }
  };
  const triangles = (ring: THREE.Vector2[], base: number) => {
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(ring, [])) {
      const area =
        (ring[b].x - ring[a].x) * (ring[c].y - ring[a].y) -
        (ring[c].x - ring[a].x) * (ring[b].y - ring[a].y);
      if (area > 0) idx.push(base + a, base + c, base + b);
      else idx.push(base + a, base + b, base + c);
    }
  };
  const add = (water: Water) => {
    let w = water;
    if (w.kind === 'pond' || areaOf(w.outline) < 20_000) {
      const outline = smooth(w.outline);
      if (nearRace(outline)) return drape(w, outline);
      if (w.kind === 'pond')
        w = { ...w, outline, y: new Float32Array(outline.length / 2).fill(w.y[0]) };
    }
    const n = w.outline.length / 2;
    const ring = Array.from(
      { length: n },
      (_, i) => new THREE.Vector2(w.outline[i * 2], w.outline[i * 2 + 1]),
    );
    const base = pos.length / 3;
    ring.forEach((p, i) => {
      pos.push(p.x, w.y[i], p.y);
      kind.push(w.kind === 'river' ? 1 : 0);
    });
    triangles(ring, base);
  };
  town.map.water().forEach(add);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('river', new THREE.Float32BufferAttribute(kind, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  const time = { value: 0 };
  const material = new THREE.MeshLambertMaterial({
    color: 0x39504a,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  material.onBeforeCompile = (s) => {
    s.uniforms.time = time;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float river;\nvarying float vRiver;\nvarying vec3 vWater;',
      )
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvWater = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvRiver = river;',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float time;
varying float vRiver;
varying vec3 vWater;
${SKY_GLSL}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `vec2 p = vWater.xz;
// The river runs quick and shallow over its gravel.
vec2 flow = vec2(${town.flow.map((v) => v.toFixed(2)).join(', ')}) * time * mix(0.15, 1.5, vRiver);
float far = clamp(length(vWater - cameraPosition) / 260.0, 0.0, 1.0);
// Ripples smaller than a pixel melt into a smooth sheen, or the water would look like gravel.
float px = max(length(dFdx(p)), length(dFdy(p)));
vec2 q = (p - flow) * 0.55;
vec2 slope = vec2(0.0);
float size = 1.0;
for (int k = 0; k < 3; k++) {
  float seen = 1.0 - smoothstep(0.12, 0.6, px * 0.55 * size);
  if (seen > 0.0) {
    vec2 w = q * size + flow * 0.3 * float(k);
    float e = 0.2;
    float n0 = noise(w);
    slope += seen / sqrt(size) * vec2(n0 - noise(w + vec2(e, 0.0)), n0 - noise(w + vec2(0.0, e))) / e;
  }
  size *= 2.3;
}
slope *= mix(0.025, 0.055, vRiver);
vec3 nrm = normalize(vec3(slope.x, 1.0, slope.y));
vec3 eye = normalize(vWater - cameraPosition);
float fres = 0.04 + 0.96 * pow(1.0 - max(0.0, dot(-eye, nrm)), 4.0);
vec3 r = reflect(eye, nrm);
r.y = abs(r.y);
vec3 bed = mix(vec3(0.03, 0.065, 0.055), vec3(0.075, 0.105, 0.08), vRiver * (0.35 + 0.65 * noise(p * 0.12)));
// A little white water, in long streaks down the stream.
vec2 along = normalize(vec2(${town.flow.map((v) => v.toFixed(2)).join(', ')}) + 1e-4);
vec2 st = vec2(dot(p, along) * 0.16 - time * 0.25, dot(p, vec2(-along.y, along.x)) * 0.9);
float foam = vRiver * (1.0 - smoothstep(0.1, 0.5, px)) * smoothstep(0.8, 0.98, noise(st) * 0.7 + noise(st * 3.1) * 0.35);
outgoingLight = mix(bed, skyReflection(r), fres) + foam * 0.16;
#include <opaque_fragment>`,
      );
  };
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'water';
  mesh.receiveShadow = false;
  return { mesh, update: (v) => (time.value = v) };
}
