import * as THREE from 'three';
import {
  Chunk,
  Masonry,
  type FlatsWall,
  type LayerName,
  type Numbers,
  type ParkedCar,
} from '../real-town/masonry';
import { LAYER } from '../real-town/textures';
import type { Track } from '../track';
import { contains } from '../real-town/roof';
import { artistsRoof, artistsWall, isArtistsBlock } from './artists-block';
import type { Shrub } from './estate';
import { flatsWall, plan, roofHouses, type Block, type Yard } from './flats';
import { Fronts } from './fronts';
import { CODE } from './materials';
import type { MaterialName } from './names';
import { hash, shops, Wall, windows, type Put, type ReliefLayer } from './relief';

type TypedArray = Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>;
type Bytes = Uint8Array<ArrayBuffer> | Int8Array<ArrayBuffer>;

/** Numbers in a typed array that grows: millions of them would not fit into plain lists. */
class Growing<T extends TypedArray | Bytes> implements Numbers {
  length = 0;
  constructor(private data: T) {}
  push(...v: number[]): void {
    if (this.length + v.length > this.data.length) {
      const more = new (this.data.constructor as new (n: number) => T)(this.data.length * 2);
      more.set(this.data as never);
      this.data = more;
    }
    for (const x of v) this.data[this.length++] = x;
  }
  view(): T {
    return this.data.subarray(0, this.length) as T;
  }
  done(): T {
    return this.data.slice(0, this.length) as T;
  }
}

/** A net of points in rows (upwards; seen from outside, columns from left to right). */
export type Net = (
  rows: number[][][],
  hex: (row: number, column: number) => number,
  o: {
    code: number;
    /** 0 for cloth, 1 for glass. */
    gloss?: number;
    /** Where between two white stripes a row is. */
    stripe?: (row: number) => number;
    /** For carved stone: strands across and metres along, instead of the two above. */
    hair?: (row: number, column: number) => [across: number, along: number];
    /** The last column does not join the first. */
    open?: boolean;
    /** Throws a shadow from further off as well. */
    bold?: boolean;
  },
) => void;

class BigChunk extends Chunk {
  /** Stretches of the index that throw shadows however narrow they are. */
  readonly bold: [from: number, to: number][] = [];
  override readonly pos = new Growing(new Float32Array(3072));
  override readonly nor = new Growing(new Int8Array(4096));
  override readonly col = new Growing(new Uint8Array(4096));
  override readonly tex = new Growing(new Float32Array(3072));
  override readonly idx = new Growing(new Uint32Array(4096));

  override geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.done(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.done(), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.done(), 4, true));
    g.setAttribute('surface', new THREE.BufferAttribute(this.tex.done(), 3));
    g.setIndex(new THREE.BufferAttribute(this.idx.done(), 1));
    return g;
  }
}

/** Plain surfaces of the shared town, and the photographed material each becomes. */
const PLAIN: Partial<Record<LayerName, MaterialName>> = {
  plaster: 'plaster',
  wood: 'wood',
  tiles: 'tiles',
  sheet: 'sheet',
  bitumen: 'bitumen',
  stone: 'stone',
  concrete: 'concrete',
  brick: 'brick',
};

/** Shops and malls, which the shader draws. */
const DRAWN = {
  retail: CODE.retail,
  glazing: CODE.glazing,
  curtain: CODE.curtain,
  perforated: CODE.perforated,
} satisfies Partial<Record<LayerName, number>>;

/** Walls with windows: bays and floors in one repeat of the painted picture. */
const RELIEF: Partial<Record<LayerName, [ReliefLayer | 'shop', number, number]>> = {
  house: ['house', 3, 2],
  tenement: ['tenement', 3, 2],
  tenementArch: ['tenementArch', 3, 2],
  block: ['block', 1, 2],
  blockPlain: ['blockPlain', 3, 2],
  public: ['public', 3, 2],
  shop: ['shop', 3, 2],
};

/** Walls shorter than this (m) have no windows. */
const NARROW: Record<ReliefLayer | 'shop', number> = {
  house: 2.05,
  tenement: 1.67,
  tenementArch: 1.67,
  block: 2.2,
  blockPlain: 2.2,
  public: 2.23,
  shop: 1.67,
};

/** Side of the squares that change between relief and picture (m), and how far off they do. */
const CELL = 56;
export const RELIEF_TO = 150;
/** Walls further from the lap than this never get any relief. */
const NEAR = 62;
/** (Blocks of flats stand back from the road, and tower over what is before them.) */
const NEAR_FLATS = 120;

/** Which places lie near the lap, and which way it is from there. */
export function lapFinder(t: Track, reach: number) {
  const SIZE = 16;
  const cells = new Map<string, number[]>();
  const key = (i: number, j: number) => `${i},${j}`;
  for (let i = 0; i < t.n; i += 2) {
    const k = key(Math.floor(t.px[i] / SIZE), Math.floor(t.pz[i] / SIZE));
    const l = cells.get(k);
    if (l) l.push(i);
    else cells.set(k, [i]);
  }
  /** Direction and distance to the nearest point of the lap, or null. */
  return (x: number, z: number): { dx: number; dz: number; d: number } | null => {
    const r = Math.ceil(reach / SIZE);
    const [ci, cj] = [Math.floor(x / SIZE), Math.floor(z / SIZE)];
    let best: { dx: number; dz: number; d: number } | null = null;
    for (let i = ci - r; i <= ci + r; i++)
      for (let j = cj - r; j <= cj + r; j++)
        for (const k of cells.get(key(i, j)) ?? []) {
          const [dx, dz] = [t.px[k] - x, t.pz[k] - z];
          const d = Math.hypot(dx, dz);
          if (d < (best?.d ?? reach)) best = { dx, dz, d };
        }
    return best;
  };
}

/**
 * The town's walls again, but of photographed materials; near the lap their windows, mouldings and
 * shops stand in relief, and houses that were photographed carry their own fronts.
 */
export class HdMasonry extends Masonry {
  /** Near walls twice: in relief, and flat for further away. */
  private readonly cells = new Map<string, { relief: BigChunk; flat: BigChunk }>();
  private readonly find: ReturnType<typeof lapFinder>;
  private readonly findFlats: ReturnType<typeof lapFinder>;
  private readonly blocks = new WeakMap<FlatsWall['ring'], Block>();
  override readonly fine = true;
  override readonly cars: ParkedCar[] = [];
  readonly fronts: Fronts;
  /** Hedges and the like, that landmarks have. */
  readonly shrubs: Shrub[] = [];
  /** Sheets of glass that one can see through: where each stands, its size and its turn. */
  readonly panes: { at: number[]; size: number[]; a: number }[] = [];
  /** How high the block with the painted kite is. */
  kiteTop = 0;
  /** Along the feet of the blocks of flats near the lap. */
  readonly yards: Yard[] = [];

  constructor(
    t: Track,
    private readonly ground: (x: number, z: number) => number,
  ) {
    super();
    this.find = lapFinder(t, NEAR);
    this.findFlats = lapFinder(t, NEAR_FLATS);
    this.fronts = new Fronts();
  }

  protected override newChunk(fine: boolean): Chunk {
    return new BigChunk(fine);
  }

  /** Down in the street less of the sky is to be seen than up by the roofs. */
  private readonly open = ([x, y, z]: number[]) =>
    Math.min(1, 0.55 + 0.45 * Math.max(0, (y - this.ground(x, z)) / 9));

  private cell(x: number, z: number) {
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    let c = this.cells.get(key);
    if (!c) this.cells.set(key, (c = { relief: new BigChunk(false), flat: new BigChunk(false) }));
    return c;
  }

  override face(p: number[][], uv: number[][], layer: LayerName, hex: number, shade = 1): void {
    const wall = p.length === 4 && Math.abs(p[0][1] - p[1][1]) < 1e-6 && upright(p);
    if (wall && this.fronts.take(p, layer)) return;
    const board = wall && layer === 'plaster' && p[2][1] - p[1][1] < 0.3;
    if (board && this.fronts.hidesBoard(p)) return;
    const relief = wall ? RELIEF[layer] : undefined;
    const mid = [(p[0][0] + p[1][0]) / 2, (p[0][2] + p[1][2]) / 2];
    if (relief) {
      // Round a corner in short steps the wall has no room for windows.
      const l = Math.hypot(p[1][0] - p[0][0], p[1][2] - p[0][2]);
      const bare = l < NARROW[relief[0]];
      const far = (chunk: Chunk) => {
        const h = (p[2][1] - p[1][1]) / 6;
        const plain = p.map((_, i) => [i === 1 || i === 2 ? l / 6 : 0, i > 1 ? h : 0]);
        const code = bare ? this.code(p, 'plaster', hex) : LAYER[layer];
        this.put(chunk, p, bare ? plain : uv, code, hex, shade, this.open);
      };
      const lap = this.find(mid[0], mid[1]);
      const [ex, ez] = [p[1][0] - p[0][0], p[1][2] - p[0][2]];
      // (Backs of houses only where they are very near.)
      if (lap && (lap.d < 18 || lap.dz * ex - lap.dx * ez > -0.15 * lap.d * Math.hypot(ex, ez))) {
        const cell = this.cell(mid[0], mid[1]);
        far(cell.flat);
        const [kind, tu, tv] = relief;
        const w = new Wall(
          this.into(cell.relief),
          [p[0][0], p[0][1], p[0][2]],
          [p[1][0], p[1][2]],
          p[2][1] - p[1][1],
          hex,
        );
        const bays = bare ? 0 : Math.max(1, Math.round(Math.abs(uv[1][0] - uv[0][0]) * tu));
        // (All walls of a house stand on one level.)
        const house = hash(hex, p[0][1] * 7, Math.round(mid[0] / 90), Math.round(mid[1] / 90));
        if (kind === 'shop') shops(w, bays, house);
        else
          windows(
            w,
            kind,
            bays,
            Math.max(1, Math.round((uv[2][1] - uv[1][1]) * tv)),
            [Math.round(uv[0][0] * tu), Math.round(uv[0][1] * tv)],
            house,
            this.ways,
          );
      } else far(this.chunk);
      return;
    }
    this.put(this.chunk, p, uv, this.code(p, layer, hex), hex, shade, this.open);
  }

  override pane(at: number[], size: [number, number, number], a: number): void {
    this.panes.push({ at, size, a });
  }

  override flats(w: FlatsWall): void {
    const puts = (x: number, z: number, nx: number, nz: number) => {
      const lap = this.findFlats(x, z);
      if (!lap || (lap.d > 18 && lap.dx * nx + lap.dz * nz < -0.15 * lap.d))
        return { near: null, far: this.into(this.chunk) };
      const cell = this.cell(x, z);
      return { near: this.into(cell.relief), far: this.into(cell.flat) };
    };
    const box = (...[x, y, z, size, a, hex]: Parameters<Parameters<typeof roofHouses>[3]>) =>
      this.box(x, y, z, size, a, 'plaster', hex);
    if (isArtistsBlock(w.ring)) {
      // (All its walls come one after another; the roof is wanted once.)
      if (w.from === w.ring[1]) artistsRoof(w, box);
      return artistsWall(w, puts);
    }
    let block = this.blocks.get(w.ring);
    if (!block) {
      this.blocks.set(w.ring, (block = plan(w)));
      if (block.scheme.kites) this.kiteTop = w.top;
      roofHouses(w, block, (x, z) => contains(w.ring, [x, z]), box);
    }
    flatsWall(w, block, puts, (y) => this.yards.push(y));
  }

  /** For what stands in the street: in full close by, and a simpler one for further away. */
  standing(x: number, z: number): { near: Put; far: Put } {
    const cell = this.cell(x, z);
    return { near: this.into(cell.relief), far: this.into(cell.flat) };
  }

  /** The same for round things, with a normal of its own at each point. */
  rounded(x: number, z: number): { near: Net; far: Net } {
    const cell = this.cell(x, z);
    return { near: this.net(cell.relief), far: this.net(cell.flat) };
  }

  private net(chunk: BigChunk): Net {
    const { pos, nor, col, tex, idx } = chunk;
    const c = new THREE.Color();
    return (rows, hex, { code, gloss = 0, stripe, hair, open = false, bold = false }) => {
      const n = rows[0].length;
      const [base, start] = [pos.length / 3, idx.length];
      const normals = new Float64Array(rows.length * n * 3);
      for (let i = 0; i + 1 < rows.length; i++)
        for (let k = 0; k < (open ? n - 1 : n); k++) {
          const l = (k + 1) % n;
          const corners = [i * n + k, i * n + l, (i + 1) * n + l, (i + 1) * n + k];
          const [p, q, r, s] = [rows[i][k], rows[i][l], rows[i + 1][l], rows[i + 1][k]];
          const [ax, ay, az] = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
          const [bx, by, bz] = [s[0] - q[0], s[1] - q[1], s[2] - q[2]];
          const face = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
          for (const v of corners) for (let j = 0; j < 3; j++) normals[v * 3 + j] += face[j];
          const [a, b, d, e] = corners.map((v) => base + v);
          idx.push(a, b, d, a, d, e);
        }
      rows.forEach((row, i) =>
        row.forEach((p, k) => {
          const v = normals.subarray((i * n + k) * 3, (i * n + k) * 3 + 3);
          const l = Math.hypot(...v) || 1;
          pos.push(p[0], p[1], p[2]);
          nor.push((v[0] / l) * 127, (v[1] / l) * 127, (v[2] / l) * 127, 0);
          c.setHex(hex(i, k));
          col.push(c.r * 255, c.g * 255, c.b * 255, this.open(p) * 255);
          const [across, along] = hair?.(i, k) ?? [gloss, stripe?.(i) ?? 0];
          tex.push(across, along, code);
        }),
      );
      if (bold) chunk.bold.push([start, idx.length]);
    };
  }

  /** Which of these upright posts something in relief gets in the way of. (After `build`.) */
  touches(posts: { x: number; z: number; r: number; y0: number; y1: number }[]): boolean[] {
    const hit = posts.map(() => false);
    // (Squares of a metre, by one number each: this looks at every triangle near the posts.)
    const square = (i: number, j: number) => (i + 5000) * 10000 + j + 5000;
    const squares = new Map<number, number[]>();
    const all = new Set<BigChunk>();
    posts.forEach(({ x, z, r }, i) => {
      for (const [dx, dz] of [
        [-r, -r],
        [r, -r],
        [r, r],
        [-r, r],
      ]) {
        const key = square(Math.floor(x + dx), Math.floor(z + dz));
        const l = squares.get(key);
        if (!l) squares.set(key, [i]);
        else if (!l.includes(i)) l.push(i);
      }
      // (A wall belongs to the cell its middle lies in.)
      for (const dx of [-CELL / 2, 0, CELL / 2])
        for (const dz of [-CELL / 2, 0, CELL / 2]) {
          const c = this.cells.get(`${Math.floor((x + dx) / CELL)},${Math.floor((z + dz) / CELL)}`);
          if (c) all.add(c.relief);
        }
    });
    for (const c of all) {
      const at = c.pos.view();
      const index = c.idx.view();
      for (let k = 0; k < index.length; k += 3) {
        const [a, b, d] = [index[k] * 3, index[k + 1] * 3, index[k + 2] * 3];
        const x0 = Math.min(at[a], at[b], at[d]);
        const z0 = Math.min(at[a + 2], at[b + 2], at[d + 2]);
        const i1 = Math.floor(Math.max(at[a], at[b], at[d]));
        const j1 = Math.floor(Math.max(at[a + 2], at[b + 2], at[d + 2]));
        for (let i = Math.floor(x0); i <= i1; i++)
          for (let j = Math.floor(z0); j <= j1; j++) {
            const here = squares.get(square(i, j));
            if (!here) continue;
            const y0 = Math.min(at[a + 1], at[b + 1], at[d + 1]);
            const y1 = Math.max(at[a + 1], at[b + 1], at[d + 1]);
            for (const n of here) {
              const q = posts[n];
              if (!hit[n] && y1 > q.y0 && y0 < q.y1 && overlaps(at, [a, b, d], q)) hit[n] = true;
            }
          }
      }
    }
    return hit;
  }

  /** What a plain face is made of. */
  private code(p: number[][], layer: LayerName, hex: number): number {
    const m = PLAIN[layer];
    if (layer in DRAWN) return DRAWN[layer as keyof typeof DRAWN];
    if (!m) return LAYER[layer];
    if (this.lacquer) return CODE.paint;
    const [r, g, b] = [hex >> 16, (hex >> 8) & 255, hex & 255];
    const red = r > b * 1.35 && r > g * 1.15;
    if (m === 'tiles') return CODE.material(red ? 'tiles' : 'slate');
    if (m === 'stone') return CODE.material(red ? 'brick' : 'stone');
    // Thin and small things are painted: a rail has no room for the ribs of a metal sheet.
    const a = Math.hypot(...p[1].map((v, i) => v - p[0][i]));
    const c = Math.hypot(...p[p.length - 1].map((v, i) => v - p[0][i]));
    const small = Math.min(a, c) < 0.35 || a * c < 0.7;
    if (small && m !== 'wood') return CODE.paint;
    if (m === 'sheet' && a * c < 6) return CODE.paint;
    // Walls of rusty steel are smooth, not ribbed like a roof.
    if (m === 'sheet' && red && p.length === 4 && upright(p)) return CODE.material('worn');
    return CODE.material(m);
  }

  /** Lets the relief write where the masonry is at work. */
  here(): Put {
    return this.into(this.chunk);
  }

  /** Lets the relief write into a chunk. */
  into(chunk: Chunk): Put {
    return (p, uv, code, hex, open = 1) =>
      this.put(chunk, p, uv, code, hex, 1, (q) => open * this.open(q));
  }

  /** A stretch of wall from its left end to its right one, for the landmarks. */
  wall(
    from: [x: number, y: number, z: number],
    to: [x: number, z: number],
    h: number,
    hex: number,
  ) {
    return new Wall(this.into(this.chunk), from, to, h, hex);
  }

  override build(material: THREE.Material): THREE.Mesh[] {
    this.fronts.build(
      (x, z) => this.into(this.cell(x, z).relief),
      (x, z) => this.into(this.cell(x, z).flat),
    );
    return super.build(material);
  }

  /** The near walls: relief close by, pictures further off. */
  buildNear(material: THREE.Material): { lods: THREE.LOD[]; meshes: THREE.Mesh[] } {
    const lods: THREE.LOD[] = [];
    const meshes: THREE.Mesh[] = [];
    for (const [key, { relief, flat }] of this.cells) {
      const [i, j] = key.split(',').map(Number);
      const lod = new THREE.LOD();
      lod.name = `near ${key}`;
      lod.position.set((i + 0.5) * CELL, 0, (j + 0.5) * CELL);
      for (const [c, from] of [
        [relief, 0],
        [flat, RELIEF_TO],
      ] as const) {
        if (!c.idx.length) continue;
        const g = c.geometry();
        const m = new THREE.Mesh(g, material);
        m.position.copy(lod.position).negate();
        m.castShadow = m.receiveShadow = true;
        m.name = from ? `walls ${key}` : `relief ${key}`;
        if (!from) thinShadow(m, c.bold);
        lod.addLevel(m, from, 0.04);
        meshes.push(m);
      }
      if (lod.levels.length) {
        lod.position.y = this.ground(lod.position.x, lod.position.z);
        for (const l of lod.levels) l.object.position.y = -lod.position.y;
        lods.push(lod);
      }
    }
    this.cells.clear();
    return { lods, meshes };
  }
}

/** Narrower than this (m) and it can't be seen in the shadows further off: about a texel there. */
const THIN = 0.16;

/**
 * Relief throws its whole shadow close by. In the wide shadow map behind that, only what is broad
 * enough to show is drawn: most of a front is mouldings and window bars a few centimetres wide.
 */
function thinShadow(m: THREE.Mesh, bold: [from: number, to: number][]) {
  const index = m.geometry.index!;
  const at = m.geometry.getAttribute('position').array;
  const [broad, thin]: number[][] = [[], []];
  let next = 0;
  for (let i = 0; i < index.count; i += 3) {
    while (next < bold.length && bold[next][1] <= i) next++;
    const kept = next < bold.length && bold[next][0] <= i;
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    (!kept && width(at, a * 3, b * 3, c * 3) < THIN ? thin : broad).push(a, b, c);
  }
  (index.array as Uint32Array).set(broad);
  (index.array as Uint32Array).set(thin, broad.length);
  m.onBeforeShadow = (_renderer, _object, _camera, sun, geometry) => {
    const { left, right } = sun as THREE.OrthographicCamera;
    if (right - left > 120) geometry.setDrawRange(0, broad.length);
  };
  m.onAfterShadow = (_renderer, _object, _camera, _sun, geometry) => {
    geometry.setDrawRange(0, Infinity);
  };
}

/** The height of a triangle over its longest side; its corners start at a, b and c in `p`. */
function width(p: ArrayLike<number>, a: number, b: number, c: number) {
  const [ux, uy, uz] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
  const [vx, vy, vz] = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
  const longest = Math.max(
    Math.hypot(ux, uy, uz),
    Math.hypot(vx, vy, vz),
    Math.hypot(ux - vx, uy - vy, uz - vz),
  );
  return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / (longest || 1);
}

/** Does a triangle, seen from above, come within a circle? */
function overlaps(at: ArrayLike<number>, p: number[], o: { x: number; z: number; r: number }) {
  let [left, right] = [false, false];
  for (let i = 0; i < 3; i++) {
    const [a, b] = [p[i], p[(i + 1) % 3]];
    const [dx, dz] = [at[b] - at[a], at[b + 2] - at[a + 2]];
    const [ux, uz] = [o.x - at[a], o.z - at[a + 2]];
    const f = Math.min(1, Math.max(0, (ux * dx + uz * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(ux - f * dx, uz - f * dz) < o.r) return true;
    if (dx * uz - dz * ux > 0) left = true;
    else right = true;
  }
  return left !== right;
}

/** Is it an upright rectangle with its long sides level? */
const upright = (p: number[][]) =>
  Math.hypot(p[3][0] - p[0][0], p[3][2] - p[0][2]) < 1e-6 &&
  Math.hypot(p[2][0] - p[1][0], p[2][2] - p[1][2]) < 1e-6 &&
  Math.abs(p[2][1] - p[3][1]) < 1e-6 &&
  p[3][1] > p[0][1];
