import * as THREE from 'three';
import { terrainMesh } from '../terrain';
import type { Track } from '../track';
import { mulberry32 } from '../../util/rng';
import type { Water } from './map';
import { SKY_GLSL } from './masonry';
import type { Town } from './spec';
import type { RealTerrain } from './terrain';
import { blotches, canvas, grain, grey, paint } from './textures';

function trace(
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
function paintMap(t: Track, town: Town): HTMLCanvasElement | null {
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
  for (const r of roads) if (r.kind === 'r') stroke(r.line, r.width + 0.7, '#c2beb5');
  for (const r of roads)
    if (r.kind === 'r') stroke(r.line, r.width, r.width > 4 ? '#6c6d6f' : '#85837e');
  for (const r of roads) if (r.kind === 'r' && r.width > 6) stroke(r.line, 0.16, '#e6e6e0', [2, 4]);
  for (const p of map.rails()) {
    stroke(p, 5.4, '#80776a');
    c.lineCap = 'butt';
    stroke(p, 2.5, '#5a5148', [0.35, 0.35]);
    c.lineCap = 'round';
  }
  c.setLineDash([]);
  return el;
}

/** The land: satellite colour far away, the painted map near by, grass blades up close. */
export function groundMaterial(
  t: Track,
  town: Town,
): { material: THREE.Material; textures: THREE.Texture[] } {
  const MAP = town.paint;
  const SATELLITE = town.map.satellite;
  const map = paintMap(t, town);
  const sat = new THREE.Texture();
  sat.colorSpace = THREE.SRGBColorSpace;
  sat.flipY = false;
  if (map) {
    const img = new Image();
    img.onload = () => {
      sat.image = img;
      sat.needsUpdate = true;
    };
    img.src = `data:image/jpeg;base64,${SATELLITE.jpeg}`;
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
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  material.onBeforeCompile = (s) => {
    s.uniforms.satMap = { value: sat };
    s.uniforms.cityMap = { value: detail };
    s.uniforms.grassMap = { value: grass };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D satMap;\nuniform sampler2D cityMap;\nuniform sampler2D grassMap;\nvarying vec3 vGround;',
      )
      .replace(
        '#include <color_fragment>',
        `vec2 g = vGround.xz;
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
if (cu.x > 0.0 && cu.x < 1.0 && cu.y > 0.0 && cu.y < 1.0) city = texture2D(cityMap, cu);
vec3 painted = city.a > 0.01 ? city.rgb : land;
vec3 ground = mix(land, painted, city.a);
float green = smoothstep(0.0, 0.05, ground.g - max(ground.r, ground.b) * 1.02);
float rough = mix(0.45, 1.5, green);
diffuseColor.rgb = ground * (1.0 + (bladed - 0.5) * rough) * (0.75 + broad * 0.5);`,
      );
  };
  return { material, textures: [sat, detail, grass] };
}

export function groundMesh(terrain: RealTerrain, material: THREE.Material): THREE.Mesh {
  const mesh = terrainMesh(terrain, (_x, _y, _z, c) => c.setRGB(1, 1, 1));
  (mesh.material as THREE.Material).dispose();
  mesh.geometry.deleteAttribute('color');
  mesh.material = material;
  return mesh;
}

/** Rivers, ponds and lakes: rippling, reflecting the sky. */
export function buildWater(town: Town): { mesh: THREE.Mesh; update(time: number): void } {
  const pos: number[] = [];
  const kind: number[] = [];
  const idx: number[] = [];
  const add = (w: Water) => {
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
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(ring, [])) {
      const area =
        (ring[b].x - ring[a].x) * (ring[c].y - ring[a].y) -
        (ring[c].x - ring[a].x) * (ring[b].y - ring[a].y);
      if (area > 0) idx.push(base + a, base + c, base + b);
      else idx.push(base + a, base + b, base + c);
    }
  };
  town.map.water().forEach(add);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('river', new THREE.Float32BufferAttribute(kind, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  const time = { value: 0 };
  const material = new THREE.MeshLambertMaterial({ color: 0x39504a });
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
float e = 0.12;
float amp = mix(0.05, 0.15, vRiver) * (1.0 - far * 0.8);
vec2 q = (p - flow) * 0.9;
float n0 = noise(q) + 0.5 * noise(q * 2.7 + flow);
float nx = noise(q + vec2(e, 0.0)) + 0.5 * noise((q + vec2(e, 0.0)) * 2.7 + flow);
float nz = noise(q + vec2(0.0, e)) + 0.5 * noise((q + vec2(0.0, e)) * 2.7 + flow);
vec3 nrm = normalize(vec3((n0 - nx) / e * amp, 1.0, (n0 - nz) / e * amp));
vec3 eye = normalize(vWater - cameraPosition);
float fres = 0.04 + 0.96 * pow(1.0 - max(0.0, dot(-eye, nrm)), 4.0);
vec3 r = reflect(eye, nrm);
r.y = abs(r.y);
vec3 bed = mix(vec3(0.035, 0.06, 0.05), vec3(0.15, 0.145, 0.1), vRiver * (0.45 + 0.55 * noise(p * 0.45)));
// White water over the stones.
float foam = vRiver * (1.0 - far * 0.7) * smoothstep(0.86, 1.04, noise(p * vec2(0.9, 0.9) - flow * 0.7) * 0.6 + noise(p * 3.1 - flow * 2.0) * 0.5);
outgoingLight = mix(bed, skyReflection(r), fres) + foam * 0.32;
#include <opaque_fragment>`,
      );
  };
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'water';
  mesh.receiveShadow = false;
  return { mesh, update: (v) => (time.value = v) };
}
