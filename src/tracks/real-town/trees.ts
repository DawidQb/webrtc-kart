import * as THREE from 'three';
import type { Track } from '../track';
import { mulberry32 } from '../../util/rng';
import { TREE_KINDS, type TreeKind } from './map';
import { busStopPlace, polePlaces, signPlace } from './props';
import { contains, type P2 } from './roof';
import type { Town } from './spec';
import type { RealTerrain } from './terrain';
import { bounds, squares, type FreeGround } from './place';
import { Square } from './square';
import { canvas, paint } from './textures';

/**
 * Trees where trees really stand (from the map and the satellite picture). Near the road each
 * is a trunk with leafy sprays; further off, crossed pictures of the same trees.
 */
export interface Species {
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
type Kind = TreeKind;
export const SPECIES: Record<Kind, Species> = {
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
      c.lineTo(cx + (k % 2 ? 1 : -1) * w * (0.08 + rnd() * 0.12), y - h * (0.09 + rnd() * 0.08));
      c.stroke();
    }
  const top = h * 0.03;
  const bottom = h * (1 - s.from);
  // Dark leaves first and deepest, light ones last, towards the sun and the top.
  const lumps = s.conifer
    ? []
    : Array.from({ length: 26 }, () => [rnd(), rnd() * 2 - 1, 0.1 + rnd() * 0.1]);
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
      const half = s.crown(lt) * w * 0.29;
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * lr * w;
      x = cx + lu * half + Math.cos(a) * r - layer * w * 0.03;
      y =
        bottom - lt * (bottom - top) * 0.76 - h * 0.05 + Math.sin(a) * r * 0.85 - layer * h * 0.025;
      // (Cut off at the edge, a crown would have a flat top.)
      if (y < top + 3 || Math.abs(x - cx) > w * 0.45) continue;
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
 * The sprays of leafy trees turn to the camera (see `spray`): seen edge-on, a flat one would
 * be a green streak hanging in the air.
 */
function leafyTree(s: Species, tile: number, tiles: number, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const spray: number[] = []; // centre, and where the corner is from it
  const idx: number[] = [];
  const aspect = s.height / s.width; // sprays are square on the real tree
  const quad = (
    c: THREE.Vector3,
    right: THREE.Vector3,
    up: THREE.Vector3,
    n: THREE.Vector3,
    shade: number,
    turns = false,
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
      // The atlas row below holds the sprays.
      uv.push((tile + 0.5 + i * 0.44) / tiles, 0.25 + (j * 0.44) / 2);
      if (turns) {
        // Each at its own slant, or the same picture would show everywhere.
        const a = b * 0.7;
        const r = right.length();
        const [x, y] = [i * r, j * r];
        spray.push(c.x, c.y, c.z);
        spray.push(x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a));
      } else spray.push(...pos.slice(-3), 0, 0);
      col.push(shade, shade, shade);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Trunk: a tapering prism up into the crown.
  const topT = s.conifer ? 0.9 : s.from + 0.14;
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
      spray.push(...pos.slice(-3), 0, 0);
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
    const N = 44;
    // Tall, slim crowns have more to cover.
    const full = Math.min(1.3, Math.max(1, Math.sqrt(aspect * (1 - s.from))));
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
      const size = (0.165 + rnd() * 0.07) * (inner ? 1.25 : 1) * full;
      const shade = inner ? 0.6 : 0.95 + 0.45 * Math.max(0, h * 0.9 + rnd() * 0.25);
      quad(
        c,
        right.multiplyScalar(size),
        up.multiplyScalar(size),
        n.setY(n.y + 0.35).normalize(),
        shade,
        true,
      );
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const five = new THREE.InterleavedBuffer(Float32Array.from(spray), 5);
  g.setAttribute('heart', new THREE.InterleavedBufferAttribute(five, 3, 0));
  g.setAttribute('corner', new THREE.InterleavedBufferAttribute(five, 2, 3));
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

/** The size of one picture of a tree. */
export const TILE = 512;

/** So many cells of near trees, each way, are drawn as one from afar. */
const SIDE = 4;

/** How trees look: whole ones for close by, and pictures of them for further off. */
export interface Foliage {
  /** The geometry of a near tree (unit height and width) and its material. */
  tree(kind: TreeKind): THREE.BufferGeometry;
  leaves: THREE.Material;
  /** Pictures side by side, one for each of TREE_KINDS. */
  far: THREE.Material;
  textures: THREE.Texture[];
  /** Trees nearer to the lap than this are whole ones (m), in map squares of this size. */
  near: number;
  cell: number;
  /** Whole trees become pictures this far from the camera (default: they never do). */
  until?: number;
  /** Of two near trees that stand in each other's crown, only the taller one stays. */
  apart?: boolean;
  /** What needs room beside the road, besides the town's own signs, stops and poles. */
  clear?: { x: number; z: number }[];
}

/** A tree where it stands: its trunk, half the width of its crown, and its height (m). */
export interface Standing {
  x: number;
  z: number;
  r: number;
  high: number;
  conifer: boolean;
}

/** Those of the trees that are in the way of a taller one: the map can have both. */
export function crowded(trees: Standing[]): Set<Standing> {
  const out = new Set<Standing>();
  const tallest = [...trees].sort((a, b) => b.high - a.high);
  // (Those that stay, by squares as wide as the widest crown.)
  const SIDE = 16;
  const kept = new Map<string, Standing[]>();
  const key = (x: number, z: number) => `${Math.floor(x / SIDE)},${Math.floor(z / SIDE)}`;
  for (const a of tallest) {
    const near = [-1, 0, 1].flatMap((i) =>
      [-1, 0, 1].flatMap((k) => kept.get(key(a.x + i * SIDE, a.z + k * SIDE)) ?? []),
    );
    const clash = near.some((b) => {
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      // A spruce's twigs would come out through leaves; crowns of leaves run into one another.
      return a.conifer === b.conifer ? d < 1.6 : d < (a.conifer ? b.r : a.r) * 0.85 + 0.6;
    });
    if (clash) out.add(a);
    else {
      const k = key(a.x, a.z);
      if (!kept.has(k)) kept.set(k, []);
      kept.get(k)!.push(a);
    }
  }
  return out;
}

/** Whole trees on crossed cards: `atlas` has one picture for each of TREE_KINDS, side by side. */
export function treePictures(atlas: THREE.Texture): THREE.MeshLambertMaterial {
  const names = TREE_KINDS;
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
  return material;
}

/** Trees painted by the program itself, `scale` times as large as usual. */
export function paintedFoliage(scale = 1): Foliage {
  const names = [...TREE_KINDS];
  const atlas = paint(
    TILE * names.length,
    TILE * 2,
    (c, _w, h) => names.forEach((k, i) => drawTree(c, i * TILE, TILE, h, SPECIES[k], 300 + i)),
    { repeat: false, fallback: 0x3f6230, scale },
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
    { repeat: false, fallback: 0x3f6230, scale },
  );
  const leaves = new THREE.MeshLambertMaterial({
    map: sprays,
    vertexColors: true,
    alphaTest: canvas(1, 1) ? 0.4 : 0,
    side: THREE.DoubleSide,
  });
  leaves.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 heart;\nattribute vec2 corner;',
      )
      .replace(
        '#include <project_vertex>',
        `transformed = heart;
#include <project_vertex>
mvPosition.xy += corner * length(instanceMatrix[0].xyz);
gl_Position = projectionMatrix * mvPosition;`,
      );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal = normalize(vNormal);',
    );
  };
  const material = treePictures(atlas);
  return {
    tree: (k) => leafyTree(SPECIES[k], names.indexOf(k), names.length, 77),
    leaves,
    far: material,
    textures: [atlas, sprays],
    near: 48,
    cell: 200,
  };
}

export function buildTrees(
  t: Track,
  town: Town,
  terrain: RealTerrain,
  free: FreeGround,
  look: Foliage = paintedFoliage(),
): { meshes: THREE.InstancedMesh[]; lods: Square[]; textures: THREE.Texture[] } {
  const names = [...TREE_KINDS];
  const map = town.map.trees();
  const extra = town.trees;
  const count = map.count + extra.length;
  const pos = [...map.pos, ...extra.flatMap(([x, z]) => [x, z])];
  const kind = [...map.kind, ...extra.map((e) => names.indexOf(e[2]))];
  const size = [...map.size, ...extra.map((e) => e[3])];
  const ponds = town.map
    .water()
    .filter((w) => w.kind === 'pond')
    .map(({ outline: o }) => {
      const ring = Array.from({ length: o.length / 2 }, (_, i): P2 => [o[i * 2], o[i * 2 + 1]]);
      const [xs, zs] = [0, 1].map((k) => ring.map((p) => p[k]));
      return { ring, box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] };
    });
  const wet = (x: number, z: number) =>
    ponds.some(
      ({ ring, box: [x0, x1, z0, z1] }) =>
        x > x0 && x < x1 && z > z0 && z < z1 && contains(ring, [x, z]),
    );
  const rnd = mulberry32(88);
  // Room for signs, with the view of them, and for the poles of the power line.
  const clear = town.signs.flatMap((s) =>
    [0, 6, 12].map((back) => {
      const p = signPlace(t, s, free);
      return {
        x: p.x - Math.sin(p.yaw) * back,
        z: p.z - Math.cos(p.yaw) * back,
        r: back ? 0.7 : 1,
      };
    }),
  );
  for (const [f, sd] of town.busStops) {
    const s = busStopPlace(t, f * t.length, sd, free);
    if (s === undefined) continue;
    for (const ds of [-2.2, 0, 2.2]) {
      const p = t.pointAt(s + ds, sd * (t.wallOffset + 1.7));
      clear.push({ x: p.x, z: p.z, r: 0.95 });
    }
  }
  for (const [a, b] of town.poles)
    for (const p of polePlaces(t, [a * t.length, b * t.length], free))
      clear.push({ x: p.x, z: p.z, r: 0.75 });
  for (const p of look.clear ?? []) clear.push({ ...p, r: 0.75 });
  // Map squares, so that only the trees in view are drawn.
  type Placed = { m: THREE.Matrix4; c: THREE.Color; kind: number; stands: Standing };
  const lists = new Map<string, Placed[]>();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const x = pos[i * 2];
    const z = pos[i * 2 + 1];
    const name = names[kind[i]];
    const s = SPECIES[name];
    const pr = t.project(x, terrain.heightAt(x, z), z);
    const bare = ([a, b]: [number, number]) => pr.s > a * t.length - 8 && pr.s < b * t.length + 8;
    if (Math.abs(pr.d) < 15 && town.treeless.some(bare)) continue;
    if (wet(x, z)) continue;
    const at = t.pointAt(pr.s, 0);
    const d = Math.hypot(x - at.x, z - at.z);
    const near = d < look.near;
    let k = (size[i] / 100) * (0.9 + rnd() * 0.2);
    let wide = s.width * k * (0.9 + rnd() * 0.2);
    if (d < 60) {
      // Clear of the houses: a slimmer tree close to a wall, none right against it.
      if (!free(x, z, 0.9)) continue;
      if (clear.some((c) => Math.hypot(c.x - x, c.z - z) < (c.r * wide) / 2 + 0.4)) continue;
      const reach = [0.5, 0.36, 0.24].find((f) => free(x, z, wide * f)) ?? 0.18;
      if (reach < 0.5) {
        k *= 0.72 + reach * 0.5;
        wide *= Math.max(0.55, reach * 2);
      }
      // Low branches stay behind the railing, and off the parked cars.
      const cars = (town.parked ?? []).some(
        ([a, b, side]) => bare([a, b]) && (!side || side * pr.d > 0) && d < t.wallOffset + 6,
      );
      if (cars && s.from < 0.1 && d < t.wallOffset + 3.6) continue;
      if (cars && s.from < 0.1) wide = Math.min(wide, 2 * (d - t.wallOffset - 2.6));
      if (s.from < 0.1) wide = Math.min(wide, Math.max(1.6, 2 * (d - t.wallOffset - 0.2)));
    }
    const cell = near ? look.cell : 420;
    const key = `${near ? name : 'all'}:${near ? 'near' : 'far'}:${Math.floor(x / cell)},${Math.floor(z / cell)}`;
    let l = lists.get(key);
    if (!l) lists.set(key, (l = []));
    q.setFromAxisAngle(up, rnd() * Math.PI);
    const shade = 0.82 + rnd() * 0.36;
    l.push({
      m: new THREE.Matrix4().compose(
        new THREE.Vector3(x, terrain.heightAt(x, z) - 0.25, z),
        q,
        new THREE.Vector3(wide, s.height * k, wide),
      ),
      c: new THREE.Color(shade * (0.96 + rnd() * 0.12), shade, shade * (0.88 + rnd() * 0.12)),
      kind: kind[i],
      stands: { x, z, r: wide / 2, high: s.height * k, conifer: !!s.conifer },
    });
  }
  if (look.apart) {
    const near = [...lists].filter(([key]) => key.includes(':near:'));
    const out = crowded(near.flatMap(([, list]) => list.map((l) => l.stands)));
    for (const [key, list] of near) {
      const rest = list.filter((l) => !out.has(l.stands));
      if (rest.length) lists.set(key, rest);
      else lists.delete(key);
    }
  }
  const geos = new Map<string, THREE.BufferGeometry>();
  const card = cards(3, 0, names.length);
  const meshes: THREE.InstancedMesh[] = [];
  const lods: Square[] = [];
  const instances = (key: string, geo: THREE.BufferGeometry, list: Placed[], whole: boolean) => {
    const im = new THREE.InstancedMesh(geo, whole ? look.leaves : look.far, list.length);
    list.forEach(({ m, c }, i) => {
      im.setMatrixAt(i, m);
      im.setColorAt(i, c);
    });
    im.name = `trees ${key}`;
    im.castShadow = whole;
    im.receiveShadow = false;
    meshes.push(im);
    return im;
  };
  const pictures = (key: string, list: Placed[]) => {
    const geo = card.clone();
    const kinds = Float32Array.from(list, (l) => l.kind);
    geo.setAttribute('picture', new THREE.InstancedBufferAttribute(kinds, 1));
    return instances(key, geo, list, false);
  };
  const cells = new Map<string, { whole: THREE.Mesh[]; trees: Placed[] }>();
  for (const [key, list] of lists) {
    const [name, range] = key.split(':');
    if (range !== 'near') {
      pictures(key, list);
      continue;
    }
    if (!geos.has(name)) geos.set(name, look.tree(name as Kind));
    const whole = instances(key, geos.get(name)!, list, true);
    if (!look.until) continue;
    const place = key.slice(key.lastIndexOf(':') + 1);
    const cell = cells.get(place) ?? { whole: [], trees: [] };
    cell.whole.push(whole);
    cell.trees.push(...list);
    cells.set(place, cell);
  }
  // Close by the trees of a cell are whole ones; further off pictures, of all kinds at once.
  const quarters = new Map<string, { cells: THREE.LOD[]; trees: Placed[] }>();
  for (const [place, { whole, trees }] of cells) {
    const lod = new THREE.LOD();
    const p = new THREE.Vector3();
    for (const { m } of trees) lod.position.add(p.setFromMatrixPosition(m));
    lod.position.divideScalar(trees.length);
    const group = new THREE.Group().add(...whole);
    const twin = pictures(`pictures ${place}`, trees);
    twin.castShadow = true;
    for (const o of [group, twin]) o.position.copy(lod.position).negate();
    lod.addLevel(group, 0);
    lod.addLevel(twin, look.until!, 0.06);
    const key = place
      .split(',')
      .map((v) => Math.floor(Number(v) / SIDE))
      .join();
    const square = quarters.get(key) ?? { cells: [], trees: [] };
    square.cells.push(lod);
    square.trees.push(...trees);
    quarters.set(key, square);
  }
  for (const [key, square] of quarters)
    lods.push(new Square(square.cells, pictures(`far ${key}`, square.trees), look.until!));
  return { meshes, lods, textures: look.textures };
}

const paintedGrass = () =>
  paint(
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

/** Tufts of grass and meadow flowers along the open parts of the road. */
export function buildGrass(
  t: Track,
  town: Town,
  terrain: RealTerrain,
  look: { map: THREE.Texture; every: number; tall: number } = {
    map: paintedGrass(),
    every: 1,
    tall: 1,
  },
): { meshes: THREE.InstancedMesh[]; textures: THREE.Texture[] } {
  const { map } = look;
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
  const area = town.paint;
  const paved = new Set<string>();
  const square = (x: number, z: number) => `${Math.floor(x / 2)},${Math.floor(z / 2)}`;
  for (const { width, line } of town.map.roads())
    for (let i = 0; i < line.length - 2; i += 2) {
      const [ax, az, bx, bz] = line.subarray(i, i + 4);
      if (Math.min(ax, bx) > area.x + area.w || Math.max(ax, bx) < area.x) continue;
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
  // Nor on squares, yards, car parks, playgrounds and running tracks.
  const hard = squares(
    town.map
      .ground()
      .filter((g) => 'ziabyt'.includes(g.kind))
      .map(({ ring: o }) => {
        const ring = Array.from({ length: o.length / 2 }, (_, i): P2 => [o[i * 2], o[i * 2 + 1]]);
        return { ring, box: bounds(ring) };
      }),
  );
  const rnd = mulberry32(402);
  const lists = new Map<number, THREE.Matrix4[]>();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const skip = Object.values(town.bridges).map((b) => [b.from * t.n - 6, b.to * t.n + 6]);
  const open: number[] = [];
  for (const [a, b] of town.grass)
    for (let i = Math.round(a * t.n); i < Math.round(b * t.n); i++) open.push(i);
  for (const i of open) {
    if (skip.some(([a, b]) => i > a && i < b)) continue;
    for (const sd of [-1, 1])
      for (let k = 0; k < 2 * look.every; k++) {
        const o = rnd();
        const d =
          sd * (o < 0.4 ? t.wallOffset + 0.25 + rnd() * 0.5 : t.wallOffset + 0.7 + rnd() * 5.5);
        const p = t.pointAt(t.sAt(i) + rnd(), d);
        if (paved.has(square(p.x, p.z))) continue;
        if (hard(p.x, p.z, 0, (g) => contains(g.ring, [p.x, p.z]))) continue;
        const own = Math.abs(d) - t.wallOffset;
        const y =
          own < 1.6
            ? p.y - 0.05
            : Math.max(terrain.heightAt(p.x, p.z), p.y - 0.03 - (own - 1.6) * 0.17);
        const s = (0.3 + rnd() * 0.35) * look.tall;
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
