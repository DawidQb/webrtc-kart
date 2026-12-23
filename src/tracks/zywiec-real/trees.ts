import * as THREE from 'three';
import type { Track } from '../track';
import { mulberry32 } from '../../util/rng';
import { loadRoads, loadTrees, PLACES, TREE_KINDS } from './data';
import type { RealTerrain } from './terrain';
import { canvas, paint } from './textures';

/**
 * Trees where trees really stand (from the map and the satellite picture). Near the road each
 * is a trunk with leafy sprays; further off, crossed pictures of the same trees.
 */
interface Species {
  tones: string[];
  trunk: string;
  height: number;
  width: number;
  /** Crown outline: half-width (0..1) at a height t (0 = lowest leaves, 1 = top). */
  crown: (t: number) => number;
  /** Where the crown starts, as a fraction of the height. */
  from: number;
  conifer?: boolean;
}

const round = (t: number) => Math.sqrt(Math.max(0, 1 - (2 * t - 0.85) ** 2 / 1.32));
type Kind = (typeof TREE_KINDS)[number];
const SPECIES: Record<Kind, Species> = {
  broadleaf: {
    tones: ['#22381a', '#2f4d22', '#40642c', '#557d38', '#6f9548'],
    trunk: '#5a4a3a',
    height: 12,
    width: 8.5,
    crown: round,
    from: 0.16,
  },
  conifer: {
    tones: ['#14261a', '#1c3423', '#27452d', '#325638', '#426a45'],
    trunk: '#54402f',
    height: 19,
    width: 8.6,
    crown: (t) => Math.pow(1 - t, 0.82) * (0.88 + 0.12 * Math.sin(t * 42)) + 0.02,
    from: 0.07,
    conifer: true,
  },
  riverside: {
    tones: ['#2c4326', '#3d5a33', '#527343', '#6a8b57', '#8ba674'],
    trunk: '#5d5246',
    height: 11,
    width: 8,
    crown: round,
    from: 0.08,
  },
  park: {
    tones: ['#1c3016', '#29441d', '#385a27', '#4b7032', '#648840'],
    trunk: '#493c30',
    height: 21,
    width: 15,
    crown: round,
    from: 0.2,
  },
  lime: {
    tones: ['#223a18', '#315321', '#446c2c', '#5b8639', '#7ba24c'],
    trunk: '#463a2f',
    height: 19,
    width: 11,
    crown: round,
    from: 0.2,
  },
  birch: {
    tones: ['#31502a', '#426636', '#577d44', '#6f9555', '#8fae6c'],
    trunk: '#d8d4ca',
    height: 14,
    width: 6.5,
    crown: round,
    from: 0.18,
  },
};

/** Paints a whole tree of one species into a w × h box (sun from the upper left). */
function drawTree(
  c: CanvasRenderingContext2D,
  x0: number,
  w: number,
  h: number,
  s: Species,
  seed: number,
) {
  const rnd = mulberry32(seed);
  const cx = x0 + w / 2;
  c.strokeStyle = s.trunk;
  c.lineCap = 'round';
  c.lineWidth = w * (s.conifer ? 0.04 : 0.05);
  c.beginPath();
  c.moveTo(cx, h);
  c.lineTo(cx, h * 0.3);
  c.stroke();
  if (!s.conifer)
    for (let k = 0; k < 9; k++) {
      const y = h * (0.78 - k * 0.055);
      c.lineWidth = w * (0.03 - k * 0.0022);
      c.beginPath();
      c.moveTo(cx, y);
      c.lineTo(cx + (k % 2 ? 1 : -1) * w * (0.16 + rnd() * 0.16), y - h * (0.09 + rnd() * 0.1));
      c.stroke();
    }
  const top = h * 0.03;
  const bottom = h * (1 - s.from);
  // Dark leaves first and deepest, light ones last, towards the sun and the top.
  const lumps = s.conifer
    ? []
    : Array.from({ length: 26 }, () => [rnd(), rnd() * 2 - 1, 0.1 + rnd() * 0.14]);
  const total = s.conifer ? 3600 : 5200;
  for (let k = 0; k < total; k++) {
    const layer = k / total;
    let x: number;
    let y: number;
    if (s.conifer) {
      const t = Math.pow(rnd(), 1.4);
      const half = s.crown(t) * w * 0.44;
      const u = (rnd() * 2 - 1) * (1 - layer * 0.12);
      x = cx + u * half - layer * w * 0.015;
      y = bottom - t * (bottom - top) + Math.abs(u) * h * 0.028;
    } else {
      const [lt, lu, lr] = lumps[Math.floor(rnd() * lumps.length)];
      const half = s.crown(lt) * w * 0.37;
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * lr * w;
      x = cx + lu * half + Math.cos(a) * r - layer * w * 0.03;
      y =
        bottom - lt * (bottom - top) * 0.88 - h * 0.05 + Math.sin(a) * r * 0.85 - layer * h * 0.025;
      y = Math.max(top + 3, y);
    }
    // Clear of the tile's edges, or the neighbours bleed in from afar.
    x = Math.min(x0 + w * 0.95, Math.max(x0 + w * 0.05, x));
    // The underside and the far side stay dark.
    const lift = (bottom - y) / (bottom - top) - (x - cx) / w;
    const tone = Math.max(0, Math.min(4, Math.floor(layer * 3.4 + lift * 1.5 + rnd() * 1.2 - 0.5)));
    c.fillStyle = s.tones[tone];
    c.beginPath();
    const r = (s.conifer ? 2.2 : 3.1) * (w / 256) * (0.7 + rnd() * 0.7);
    if (s.conifer) c.ellipse(x, y, r * 2.4, r * 0.65, (x < cx ? 1 : -1) * 0.4, 0, Math.PI * 2);
    else c.ellipse(x, y, r * 1.35, r * 0.8, rnd() * Math.PI, 0, Math.PI * 2);
    c.fill();
  }
}

/** Crossed upright cards of unit height and width; the shader rounds them off. */
function cards(n: number, tile: number, tiles: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const u0 = (tile + 0.03) / tiles;
  const u1 = (tile + 0.97) / tiles;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI;
    const c = Math.cos(a) / 2;
    const s = Math.sin(a) / 2;
    const b = pos.length / 3;
    pos.push(-c, 0, -s, c, 0, s, c, 1, s, -c, 1, -s);
    uv.push(u0, 0, u1, 0, u1, 1, u0, 1);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0.577), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/**
 * A whole tree for close by: a trunk and dozens of leafy sprays set round the crown, each lit
 * as part of the crown's round surface and darker towards the inside. Unit height and width.
 */
function leafyTree(s: Species, tile: number, tiles: number, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const aspect = s.height / s.width; // sprays are square on the real tree
  const quad = (
    c: THREE.Vector3,
    right: THREE.Vector3,
    up: THREE.Vector3,
    n: THREE.Vector3,
    shade: number,
    bark = false,
  ) => {
    const b = pos.length / 3;
    for (const [i, j] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      pos.push(
        c.x + right.x * i + up.x * j,
        c.y + (right.y * i + up.y * j) / aspect,
        c.z + right.z * i + up.z * j,
      );
      nor.push(n.x, n.y, n.z);
      // The atlas row below holds the sprays; the last tile's corner is bark.
      if (bark) uv.push((tile + 0.02 + (i + 1) * 0.02) / tiles, 0.02 + (j + 1) * 0.02);
      else uv.push((tile + 0.5 + i * 0.44) / tiles, 0.25 + (j * 0.44) / 2 + 0);
      col.push(shade, shade, shade);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Trunk: a tapering prism up into the crown.
  const topT = s.conifer ? 0.9 : s.from + 0.24;
  const r0 = s.conifer ? 0.028 : 0.032;
  for (let k = 0; k < 6; k++) {
    const [a, b] = [k, k + 1].map((q) => (q / 6) * Math.PI * 2);
    const base = pos.length / 3;
    for (const [an, y, r] of [
      [a, 0, r0 * 1.3],
      [b, 0, r0 * 1.3],
      [b, topT, r0 * 0.45],
      [a, topT, r0 * 0.45],
    ]) {
      pos.push(Math.cos(an) * r, y, Math.sin(an) * r);
      nor.push(Math.cos(an) * 0.95, 0.3, Math.sin(an) * 0.95);
      uv.push((tile + 0.03) / tiles, 0.47);
      col.push(1, 1, 1);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  if (s.conifer) {
    // Whorls of drooping branches.
    const tiers = 24;
    for (let k = 0; k < tiers; k++) {
      const h = (k + 0.4) / tiers;
      const y = s.from + h * (1 - s.from);
      const r = Math.max(0.05, s.crown(h) * 0.5);
      const m = k > 18 ? 4 : 6;
      for (let q = 0; q < m; q++) {
        const a = ((q + (k % 2) / 2 + rnd() * 0.3) / m) * Math.PI * 2;
        const out = v(Math.cos(a), 0, Math.sin(a));
        const side = v(-Math.sin(a), 0, Math.cos(a));
        const len = r * (0.75 + rnd() * 0.4);
        const tilt = 0.85 - h * 0.5 + rnd() * 0.3; // lower branches hang more
        quad(
          out
            .clone()
            .multiplyScalar(len / 2)
            .setY(y - (tilt * len) / 2 / aspect),
          side.multiplyScalar(len * 0.8),
          out
            .clone()
            .multiplyScalar(len / 2)
            .setY((-tilt * len) / 2),
          out.clone().multiplyScalar(0.75).setY(0.7).normalize(),
          0.8 + h * 0.6,
        );
      }
    }
    quad(v(0, 0.975, 0), v(0.035, 0, 0), v(0, 0.06 * aspect, 0), v(0, 1, 0), 1.1);
    quad(v(0, 0.975, 0), v(0, 0, 0.035), v(0, 0.06 * aspect, 0), v(0, 1, 0), 1.1);
  } else {
    const mid = s.from + (1 - s.from) * 0.48;
    const N = 38;
    for (let k = 0; k < N; k++) {
      // Even spread over a ball; the first few fill the dark inside.
      const inner = k < 7;
      const w = 1 - (2 * (k + 0.5)) / N;
      const a = k * 2.399963 + rnd() * 0.6;
      const f = inner ? 0.35 : 0.72 + rnd() * 0.18;
      const hy = inner ? rnd() * 0.8 - 0.4 : w;
      const h = 0.5 + hy * 0.42 * (inner ? 1 : f / 0.8);
      const rad = s.crown(h) * 0.5 * f * (inner ? 1 : 0.92);
      const c = v(Math.cos(a) * rad, s.from + h * (1 - s.from), Math.sin(a) * rad);
      const n = v(c.x, (c.y - mid) * 0.75, c.z).normalize();
      // Each spray turns roughly outwards, at its own angle.
      const face = n
        .clone()
        .add(v(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(1.3))
        .normalize();
      const right = v(0, 1, 0).cross(face);
      if (right.lengthSq() < 0.01) right.set(1, 0, 0);
      right.normalize();
      const up = face.clone().cross(right);
      const size = (0.165 + rnd() * 0.07) * (inner ? 1.25 : 1);
      const shade = inner ? 0.6 : 0.95 + 0.45 * Math.max(0, h * 0.9 + rnd() * 0.25);
      quad(
        c,
        right.multiplyScalar(size),
        up.multiplyScalar(size),
        n.setY(n.y + 0.35).normalize(),
        shade,
      );
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** One leafy spray (or a spruce branch) for each species, over its patch of bark. */
function drawSpray(
  c: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  w: number,
  s: Species,
  seed: number,
) {
  const rnd = mulberry32(seed);
  const cx = x0 + w / 2;
  if (s.conifer) {
    // The branch runs from the bottom (at the trunk) to its tip at the top.
    c.strokeStyle = s.trunk;
    c.lineWidth = w * 0.014;
    c.beginPath();
    c.moveTo(cx, y0 + w * 0.95);
    c.lineTo(cx, y0 + w * 0.08);
    c.stroke();
    for (let k = 0; k < 2600; k++) {
      const h = rnd();
      const half = Math.pow(1 - h, 0.5) * 0.45 * w * (0.72 + 0.28 * Math.sin(h * 40));
      const u = rnd() * 2 - 1;
      const x = cx + u * half;
      const y = y0 + w * (0.95 - h * 0.86) - Math.abs(u) * w * 0.05;
      c.strokeStyle = s.tones[Math.min(4, Math.floor((k / 2600) * 3.4 + rnd() * 1.6))];
      c.lineWidth = w * 0.008;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.sign(u) * w * 0.035, y - w * 0.03);
      c.stroke();
    }
    return;
  }
  for (let k = 0; k < 7; k++) {
    const a = rnd() * Math.PI * 2;
    c.strokeStyle = s.trunk;
    c.lineWidth = w * 0.012;
    c.beginPath();
    c.moveTo(cx, y0 + w / 2);
    c.lineTo(cx + Math.cos(a) * w * 0.33, y0 + w / 2 + Math.sin(a) * w * 0.33);
    c.stroke();
  }
  const N = 560;
  const lobes = Array.from({ length: 11 }, (_, i) => {
    const a = (i / 11) * Math.PI * 2 + rnd();
    const d = (0.12 + rnd() * 0.17) * w;
    return [Math.cos(a) * d, Math.sin(a) * d];
  });
  for (let k = 0; k < N; k++) {
    const [lx, ly] = lobes[Math.floor(rnd() * lobes.length)];
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * 0.15 * w;
    const x = cx + lx + Math.cos(a) * d;
    const y = y0 + w / 2 + ly + Math.sin(a) * d;
    const lift = (y0 + w / 2 - y) / w;
    c.fillStyle =
      s.tones[Math.max(0, Math.min(4, Math.floor((k / N) * 3 + lift * 1.6 + rnd() * 1.6)))];
    c.beginPath();
    const r = w * 0.0155 * (0.7 + rnd() * 0.7);
    c.ellipse(x, y, r * 1.5, r * 0.85, rnd() * Math.PI, 0, Math.PI * 2);
    c.fill();
  }
}

/** Small round trees in tubs on the Rynek. */
const SQUARE_TREES = [
  [-5, -68],
  [1, -69],
  [7, -68],
  [11, -52],
  [12, -36],
  [-9, -45],
  [-10, -35],
  [2, -34],
];

const TILE = 512;

export function buildTrees(
  t: Track,
  terrain: RealTerrain,
): { meshes: THREE.InstancedMesh[]; textures: THREE.Texture[] } {
  const names = [...TREE_KINDS];
  const atlas = paint(
    TILE * names.length,
    TILE * 2,
    (c, _w, h) => names.forEach((k, i) => drawTree(c, i * TILE, TILE, h, SPECIES[k], 300 + i)),
    { repeat: false, fallback: 0x3f6230 },
  );
  const sprays = paint(
    TILE * names.length,
    TILE * 2,
    (c) =>
      names.forEach((k, i) => {
        drawSpray(c, i * TILE, TILE, TILE, SPECIES[k], 500 + i);
        c.fillStyle = SPECIES[k].trunk;
        // (Narrower than the sprays' margin, or bits of bark would float at their corners.)
        c.fillRect(i * TILE, TILE + 4, TILE * 0.048, TILE * 0.12);
      }),
    { repeat: false, fallback: 0x3f6230 },
  );
  const leaves = new THREE.MeshLambertMaterial({
    map: sprays,
    vertexColors: true,
    alphaTest: canvas(1, 1) ? 0.4 : 0,
    side: THREE.DoubleSide,
  });
  leaves.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal = normalize(vNormal);',
    );
  };
  const material = new THREE.MeshLambertMaterial({
    map: atlas,
    alphaTest: canvas(1, 1) ? 0.42 : 0,
    side: THREE.DoubleSide,
  });
  // Leaves let light through and never go black on the shaded side; crowns are darker inside.
  material.onBeforeCompile = (s) => {
    // One draw for all species of a map square: each tree brings its picture's number.
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float picture;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>\nvMapUv.x += picture / ${names.length.toFixed(1)};`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
// Round crowns out of flat cards: the normal swells with the place in the picture.
vec2 q = vec2(fract(vMapUv.x * TILES) * 2.0 - 1.0, vMapUv.y * 1.5 - 0.65);
q.x *= gl_FrontFacing ? 1.0 : -1.0;
vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
vec3 right = normalize(cross(up, vec3(0.0, 0.0, 1.0)));
normal = normalize(right * q.x + up * q.y + cross(right, up) * 0.75);`.replace(
          'TILES',
          names.length.toFixed(1),
        ),
      )
      .replace(
        '#include <alphatest_fragment>',
        `// Keep the crowns full in the distance, where mipmaps thin them out.
diffuseColor.a *= 1.0 + 0.35 * clamp(log2(max(length(dFdx(vMapUv)), length(dFdy(vMapUv))) * ${(TILE * 6).toFixed(1)}), 0.0, 4.0);
#include <alphatest_fragment>`,
      );
  };
  const map = loadTrees();
  // The trimmed little trees on the Rynek,.
  const extra: [number, number, Kind, number][] = [
    ...SQUARE_TREES.map(([x, z]): [number, number, Kind, number] => [x, z, 'lime', 24]),
  ];
  const count = map.count + extra.length;
  const pos = [...map.pos, ...extra.flatMap(([x, z]) => [x, z])];
  const kind = [...map.kind, ...extra.map((e) => names.indexOf(e[2]))];
  const size = [...map.size, ...extra.map((e) => e[3])];
  const rnd = mulberry32(88);
  // Nothing grows up through the footbridge's arches.
  const clear = [PLACES.footFrom * t.length - 8, PLACES.footTo * t.length + 8];
  // Map squares, so that only the trees in view are drawn.
  const lists = new Map<string, { m: THREE.Matrix4; c: THREE.Color; kind: number }[]>();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const x = pos[i * 2];
    const z = pos[i * 2 + 1];
    const name = names[kind[i]];
    const s = SPECIES[name];
    const pr = t.project(x, 0, z);
    if (pr.s > clear[0] && pr.s < clear[1] && Math.abs(pr.d) < 15) continue;
    const at = t.pointAt(pr.s, 0);
    const d = Math.hypot(x - at.x, z - at.z);
    const near = d < 48;
    const k = (size[i] / 100) * (0.9 + rnd() * 0.2);
    const cell = near ? 200 : 420;
    const key = `${near ? name : 'all'}:${near ? 'near' : 'far'}:${Math.floor(x / cell)},${Math.floor(z / cell)}`;
    let l = lists.get(key);
    if (!l) lists.set(key, (l = []));
    q.setFromAxisAngle(up, rnd() * Math.PI);
    const shade = 0.82 + rnd() * 0.36;
    l.push({
      m: new THREE.Matrix4().compose(
        new THREE.Vector3(x, terrain.heightAt(x, z) - 0.25, z),
        q,
        new THREE.Vector3(s.width * k * (0.9 + rnd() * 0.2), s.height * k, s.width * k),
      ),
      c: new THREE.Color(shade * (0.96 + rnd() * 0.12), shade, shade * (0.88 + rnd() * 0.12)),
      kind: kind[i],
    });
  }
  const geos = new Map<string, THREE.BufferGeometry>();
  const card = cards(3, 0, names.length);
  const meshes: THREE.InstancedMesh[] = [];
  for (const [key, list] of lists) {
    const [name, range] = key.split(':');
    const near = range === 'near';
    let geo: THREE.BufferGeometry;
    if (near) {
      if (!geos.has(name))
        geos.set(
          name,
          leafyTree(SPECIES[name as Kind], names.indexOf(name as Kind), names.length, 77),
        );
      geo = geos.get(name)!;
    } else {
      geo = card.clone();
      const pictures = Float32Array.from(list, (l) => l.kind);
      geo.setAttribute('picture', new THREE.InstancedBufferAttribute(pictures, 1));
    }
    const im = new THREE.InstancedMesh(geo, near ? leaves : material, list.length);
    list.forEach(({ m, c }, i) => {
      im.setMatrixAt(i, m);
      im.setColorAt(i, c);
    });
    im.name = `trees ${key}`;
    im.castShadow = near;
    im.receiveShadow = false;
    meshes.push(im);
  }
  return { meshes, textures: [atlas, sprays] };
}

/** Tufts of grass and meadow flowers along the open parts of the road. */
export function buildGrass(
  t: Track,
  terrain: RealTerrain,
): { meshes: THREE.InstancedMesh[]; textures: THREE.Texture[] } {
  const map = paint(
    256,
    128,
    (c, w, h) => {
      const rnd = mulberry32(401);
      for (let k = 0; k < 190; k++) {
        const x = 8 + rnd() * (w - 16);
        const l = h * (0.35 + rnd() * 0.6);
        c.strokeStyle = ['#3f5a24', '#557630', '#6d8f3d', '#87a550', '#a9b26a'][
          Math.floor(rnd() * 5)
        ];
        c.lineWidth = 1.6 + rnd() * 1.8;
        c.beginPath();
        c.moveTo(x, h);
        c.quadraticCurveTo(x, h - l * 0.6, x + (rnd() - 0.5) * 34, h - l);
        c.stroke();
        if (rnd() < 0.06) {
          c.fillStyle = ['#f4f2ea', '#e8c93a', '#b88bc4'][Math.floor(rnd() * 3)];
          c.beginPath();
          c.arc(x + (rnd() - 0.5) * 20, h - l, 3.2, 0, 7);
          c.fill();
        }
      }
    },
    { repeat: false, fallback: 0x6d8f3d },
  );
  const material = new THREE.MeshLambertMaterial({
    map,
    alphaTest: canvas(1, 1) ? 0.35 : 0,
    side: THREE.DoubleSide,
  });
  // Lit like the lawn they stand on.
  material.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);',
    );
  };
  const geo = cards(2, 0, 1);
  // No grass on the side streets and paths: 2 m squares of the map that a road covers.
  const paved = new Set<string>();
  const square = (x: number, z: number) => `${Math.floor(x / 2)},${Math.floor(z / 2)}`;
  for (const { width, line } of loadRoads())
    for (let i = 0; i < line.length - 2; i += 2) {
      const [ax, az, bx, bz] = line.subarray(i, i + 4);
      if (Math.min(ax, bx) > 1100 || Math.max(ax, bx) < -400) continue;
      const l = Math.hypot(bx - ax, bz - az) || 1;
      const w = width / 2 + 0.6;
      for (let a = 0; a <= l; a += 1)
        for (let o = -w; o <= w; o += 1)
          paved.add(
            square(
              ax + ((bx - ax) * a - (bz - az) * o) / l,
              az + ((bz - az) * a + (bx - ax) * o) / l,
            ),
          );
    }
  const rnd = mulberry32(402);
  const lists = new Map<number, THREE.Matrix4[]>();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const from = Math.round(PLACES.witosa * t.n);
  const to = Math.round(PLACES.castleGarden * t.n);
  const skip = [
    [PLACES.bridgeFrom, PLACES.bridgeTo],
    [PLACES.footFrom, PLACES.footTo],
  ].map(([a, b]) => [a * t.n - 6, b * t.n + 6]);
  for (let i = from; i < to; i++) {
    if (skip.some(([a, b]) => i > a && i < b)) continue;
    for (const sd of [-1, 1])
      for (let k = 0; k < 2; k++) {
        const o = rnd();
        const d =
          sd * (o < 0.4 ? t.wallOffset + 0.25 + rnd() * 0.5 : t.wallOffset + 0.7 + rnd() * 5.5);
        const p = t.pointAt(t.sAt(i) + rnd(), d);
        if (paved.has(square(p.x, p.z))) continue;
        const own = Math.abs(d) - t.wallOffset;
        const y =
          own < 1.6
            ? p.y - 0.05
            : Math.max(terrain.heightAt(p.x, p.z), p.y - 0.03 - (own - 1.6) * 0.17);
        const s = 0.3 + rnd() * 0.35;
        const key = Math.floor(i / 100);
        let l = lists.get(key);
        if (!l) lists.set(key, (l = []));
        q.setFromAxisAngle(up, rnd() * Math.PI);
        l.push(
          new THREE.Matrix4().compose(
            new THREE.Vector3(p.x, y - 0.04, p.z),
            q,
            new THREE.Vector3(1 + rnd() * 0.8, s, 1 + rnd() * 0.8),
          ),
        );
      }
  }
  const meshes = [...lists].map(([key, list]) => {
    const im = new THREE.InstancedMesh(geo, material, list.length);
    list.forEach((m, i) => im.setMatrixAt(i, m));
    im.name = `grass ${key}`;
    im.receiveShadow = true;
    return im;
  });
  return { meshes, textures: [map] };
}
