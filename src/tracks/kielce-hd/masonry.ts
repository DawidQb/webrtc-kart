import * as THREE from 'three';
import {
  Chunk,
  Masonry,
  type FlatsWall,
  type HouseRoof,
  type LayerName,
  type Numbers,
  type ParkedCar,
} from '../real-town/masonry';
import { Square } from '../real-town/square';
import { moved } from '../../util/memory';
import { LAYER } from '../real-town/textures';
import type { Track } from '../track';
import { contains } from '../real-town/roof';
import { artistsRoof, artistsWall, isArtistsBlock } from './artists-block';
import type { Shrub } from './estate';
import { flatsWall, plan, roofHouses, type Block, type Yard } from './flats';
import { Fronts } from './fronts';
import { CODE } from './materials';
import { SUN } from './lap';
import type { MaterialName } from './names';
import {
  hash,
  shops,
  Wall,
  windows,
  type Put,
  type ReliefLayer,
  pavilion,
  pavilionFar,
} from './relief';
import { Nooks } from './shade';

type TypedArray = Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>;
type Bytes = Uint8Array<ArrayBuffer> | Int8Array<ArrayBuffer>;

/** Numbers in a typed array that grows: millions of them would not fit into plain lists. */
class Growing<T extends TypedArray | Bytes> implements Numbers {
  length = 0;
  constructor(private data: T) {}
  /** The same numbers, with room for `n`. */
  private sized(n: number): T {
    const { buffer, constructor, BYTES_PER_ELEMENT: size } = this.data;
    return new (constructor as new (b: ArrayBuffer) => T)(moved(buffer, n * size));
  }
  push(...v: number[]): void {
    if (this.length + v.length > this.data.length) {
      this.data = this.sized(Math.max(1024, this.data.length * 2));
    }
    for (const x of v) this.data[this.length++] = x;
  }
  set(i: number, v: number): void {
    this.data[i] = v;
  }
  view(): T {
    return this.data.subarray(0, this.length) as T;
  }
  /** All of them, and starts anew: two copies of a whole town would be too much for a phone. */
  done(): T {
    const all = this.sized(this.length);
    this.data = new (all.constructor as new (n: number) => T)(0);
    this.length = 0;
    return all;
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

  /** What another one holds as well. */
  add(o: BigChunk): void {
    const first = this.pos.length / 3;
    for (const k of ['pos', 'nor', 'col', 'tex'] as const)
      for (const v of o[k].view()) this[k].push(v);
    for (const i of o.idx.view()) this.idx.push(first + i);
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
/** So many of them, each way, are drawn as one from afar. */
const SIDE = 4;
export const RELIEF_TO = 120;
/** And how far off the smallest carvings of the photographed fronts are left out. */
const FINE_TO = 55;
/** Walls further from the lap than this never get any relief. */
const NEAR = 62;
/** (Blocks of flats stand back from the road, and tower over what is before them.) */
const NEAR_FLATS = 120;
/** The same on a phone, whose screen shows less of it, and whose memory would not hold it all. */
const LIGHT = { reliefTo: 70, near: 24, nearFlats: 40 };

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
  private readonly cells = new Map<string, { relief: BigChunk; flat: BigChunk; fine: BigChunk }>();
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
  /** Rows of shops in pavilions: a wall from a to b, on the left of which is the street. */
  readonly parades: { a: [number, number]; b: [number, number]; y: number }[] = [];
  /** Tables under parasols (see ./cafe): where, and the parasol's colour. */
  readonly cafes: { at: [x: number, y: number, z: number]; hex: number }[] = [];
  /** Walls near the street without windows, from left to right: from where, to where, how high. */
  readonly blank: {
    from: [x: number, y: number, z: number];
    to: [x: number, z: number];
    high: number;
    kind: 'plaster' | 'shop' | 'fence';
  }[] = [];
  /** The windows such walls have after all: how high they reach, and how wide they are. */
  readonly holes: { x: number; z: number; r: number; y0: number; y1: number }[] = [];
  /** Are the walls that come now those of common houses? */
  common = false;
  /** The roofs of all houses (see ./roofs). */
  readonly roofs: HouseRoof[] = [];
  /** How high the block with the painted kite is. */
  kiteTop = 0;
  /** Along the feet of the blocks of flats near the lap. */
  readonly yards: Yard[] = [];

  /** How far off relief changes to pictures (m). */
  readonly reliefTo: number;

  constructor(
    t: Track,
    private readonly ground: (x: number, z: number) => number,
    /** For a phone: relief only right at the road, plainer lamps, roofs without their small things. */
    readonly light = false,
  ) {
    super();
    this.reliefTo = light ? LIGHT.reliefTo : RELIEF_TO;
    this.find = lapFinder(t, light ? LIGHT.near : NEAR);
    this.findFlats = lapFinder(t, light ? LIGHT.nearFlats : NEAR_FLATS);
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
    if (!c) {
      const chunk = () => new BigChunk(false);
      this.cells.set(key, (c = { relief: chunk(), flat: chunk(), fine: chunk() }));
    }
    return c;
  }

  override face(p: number[][], uv: number[][], layer: LayerName, hex: number, shade = 1): void {
    const wall = p.length === 4 && Math.abs(p[0][1] - p[1][1]) < 1e-6 && upright(p);
    if (wall && this.fronts.take(p, layer)) return;
    if (!wall) p = this.fronts.tuck(p);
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
    if (wall && layer === 'retail' && this.parade(p, uv, hex, shade)) return;
    if (wall && this.common && (layer === 'plaster' || layer === 'retail'))
      this.note(p, layer === 'retail' ? 'shop' : 'plaster');
    this.put(this.chunk, p, uv, this.code(p, layer, hex), hex, shade, this.open);
  }

  private note([[ax, y, az], [bx, , bz], [, top]]: number[][], kind: 'plaster' | 'shop'): void {
    const long = Math.hypot(bx - ax, bz - az);
    const [x, z] = [(ax + bx) / 2, (az + bz) / 2];
    if (long < 2.6 || top - y < 2.4) {
      if (long > 0.4 && top - y > 0.4) this.holes.push({ x, z, r: long / 2, y0: y, y1: top });
      return;
    }
    const lap = this.find(x, z);
    if (!lap || lap.d > 46 || lap.dz * (bx - ax) - lap.dx * (bz - az) < 0.25 * lap.d * long) return;
    this.blank.push({ from: [ax, y, az], to: [bx, bz], high: top - y, kind });
  }

  /** A pavilion's wall right at the street has shops in it, if there is room for them. */
  private parade(p: number[][], uv: number[][], hex: number, shade: number): boolean {
    const [[ax, y, az], [bx, , bz]] = p;
    const long = Math.hypot(bx - ax, bz - az);
    const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
    const lap = this.find(mx, mz);
    if (!lap || lap.d > 26 || long < 3.2) return false;
    if (lap.dz * (bx - ax) - lap.dx * (bz - az) < 0.5 * lap.d * long) return false;
    const storeys = Math.max(1, Math.round(uv[2][1] - uv[1][1]));
    const high = (p[2][1] - y) / storeys;
    const cell = this.cell(mx, mz);
    const house = hash(hex, y * 7, Math.round(mx / 90), Math.round(mz / 90));
    this.put(cell.flat, p, uv, this.code(p, 'retail', hex), hex, shade, this.open);
    const wall = (chunk: BigChunk) => new Wall(this.into(chunk), [ax, y, az], [bx, bz], high, hex);
    pavilionFar(wall(cell.flat), house);
    pavilion(wall(cell.relief), high, house);
    if (storeys > 1) {
      const foot = y + high;
      const above = [[ax, foot, az], [bx, foot, bz], p[2], p[3]];
      const v = uv[0][1] + 1;
      const at = [[uv[0][0], v], [uv[1][0], v], uv[2], uv[3]];
      this.put(cell.relief, above, at, this.code(above, 'retail', hex), hex, shade, this.open);
    }
    this.parades.push({ a: [ax, az], b: [bx, bz], y });
    return true;
  }

  override box(...a: Parameters<Masonry['box']>): void {
    const [x, y, z, [w, h], , layer] = a;
    // The door of a garage: nothing is to be sprayed under it.
    if (this.common && layer === 'sheet' && w > 1.2 && h > 1.8)
      this.holes.push({ x, z, r: w / 2 + 0.12, y0: y, y1: y + h });
    super.box(...a);
  }

  override pane(at: number[], size: [number, number, number], a: number): void {
    this.panes.push({ at, size, a });
  }

  override roof(r: HouseRoof): void {
    this.roofs.push(r);
  }

  override cafe(x: number, y: number, z: number, hex: number): void {
    this.cafes.push({ at: [x, y, z], hex });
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
    return this.forms(x, z);
  }

  private forms(x: number, z: number): { near: Put; far: Put } {
    const cell = this.cell(x, z);
    return { near: this.into(cell.relief), far: this.into(cell.flat) };
  }

  /** For what is on a roof there. */
  aloft(x: number, z: number): { near: Put; far: Put } {
    const forms = this.forms(x, z);
    if (!this.light) return forms;
    // (The simpler one close by as well.)
    const { near, far } = forms;
    return {
      near: () => {},
      far: (...a) => {
        near(...a);
        far(...a);
      },
    };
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
              if (hit[n] || y1 <= q.y0 || y0 >= q.y1) continue;
              const p = [a, b, d].map((i) => [at[i], at[i + 1], at[i + 2]]);
              if (overlaps(between(p, q.y0, q.y1), q)) hit[n] = true;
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
    return (p, uv, code, hex, open = 1, normals) => {
      const first = chunk.nor.length;
      this.put(chunk, p, uv, code, hex, 1, (q) => open * this.open(q));
      if (normals && chunk instanceof BigChunk)
        normals.forEach((n, i) => n.forEach((v, k) => chunk.nor.set(first + i * 4 + k, v * 127)));
    };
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
      (x, z) => this.into(this.cell(x, z).fine),
    );
    return super.build(material).map((m) => (m.castShadow ? throwLess(m) : m));
  }

  /** The near walls: relief close by, pictures further off. */
  buildNear(material: THREE.Material): { lods: Square[]; meshes: THREE.Mesh[] } {
    const meshes: THREE.Mesh[] = [];
    const mesh = (name: string, chunk: BigChunk) => {
      const m = new THREE.Mesh(chunk.geometry(), material);
      m.castShadow = m.receiveShadow = true;
      m.name = name;
      meshes.push(m);
      return m;
    };
    const squares = new Map<string, { cells: THREE.LOD[]; far: BigChunk }>();
    for (const [key, { relief, flat, fine }] of this.cells) {
      const [i, j] = key.split(',').map(Number);
      const lod = new THREE.LOD();
      lod.name = `near ${key}`;
      const [x, z] = [(i + 0.5) * CELL, (j + 0.5) * CELL];
      lod.position.set(x, this.ground(x, z), z);
      const [near, far] = [relief, flat].map((c) => c.idx.length > 0);
      if (!near && !far) continue;
      const square = `${Math.floor(i / SIDE)},${Math.floor(j / SIDE)}`;
      const s = squares.get(square) ?? { cells: [], far: new BigChunk(false) };
      s.cells.push(lod);
      s.far.add(far ? flat : relief);
      squares.set(square, s);
      const full = near && throwLess(mesh(`relief ${key}`, relief), relief.bold);
      if (full) lod.addLevel(full, 0, 0.04);
      if (far) lod.addLevel(throwLess(mesh(`walls ${key}`, flat)), this.reliefTo, 0.04);
      for (const l of lod.levels) l.object.position.copy(lod.position).negate();
      if (full && fine.idx.length) {
        const carving = new THREE.LOD();
        carving.name = `carving ${key}`;
        carving.position.copy(lod.position);
        const all = throwLess(mesh(`relief ${key} fine`, fine));
        all.position.copy(lod.position).negate();
        carving.addLevel(all, 0, 0.04);
        carving.addLevel(new THREE.Object3D(), FINE_TO, 0.04);
        full.add(carving);
      }
    }
    this.cells.clear();
    const lods = [...squares].map(
      ([key, { cells, far }]) =>
        new Square(cells, throwLess(mesh(`walls ${key} far`, far)), this.reliefTo),
    );
    return { lods, meshes };
  }
}

/**
 * Lets go of a mesh's numbers once the GPU has them, for want of memory on a phone. Should the
 * browser ever take the GPU away for a while, they can't be sent again: `spent` tells (see app.ts).
 */
export function sendOnce(m: THREE.Mesh): void {
  const g = m.geometry;
  g.computeBoundingSphere();
  for (const a of [...Object.values(g.attributes), g.index!] as THREE.BufferAttribute[])
    a.onUpload(function (this: THREE.BufferAttribute) {
      (this as { array: unknown }).array = null;
      m.userData.spent = true;
    });
}

/** Narrower than this (m) and it can't be seen in the shadows further off: about a texel there. */
const THIN = 0.16;
/** What is narrower than this throws no shadow at all: window bars and the edges of boards (m). */
const FINE = 0.07;
/** From this width on a piece may be a wall with nothing behind it, such as a parapet (m). */
const SHEET = 0.4;
/** A shadow map up to this wide shows relief (m); the other one is some 440 m wide. */
const SHARP = 120;

/**
 * Where a body does not face the sun it throws no shadow that its other side does not throw. And
 * relief throws its whole shadow only close by: in the wide shadow map behind that, only what is
 * broad enough to show is drawn, for most of a front is mouldings and window bars a few
 * centimetres wide. (But for the stretches of the index that are `bold`.) The
 * finest of it throws none, nor does it darken the nooks round it.
 */
function throwLess(m: THREE.Mesh, bold: [from: number, to: number][] = []): THREE.Mesh {
  const index = m.geometry.index!;
  const at = m.geometry.getAttribute('position').array;
  const normal = m.geometry.getAttribute('normal').array;
  const sunny = (i: number) =>
    normal[i * 4] * SUN[0] + normal[i * 4 + 1] * SUN[1] + normal[i * 4 + 2] * SUN[2] > 0;
  // (In an order in which all that is drawn at a time lies together.)
  const lit: number[][] = [[], [], []];
  const dark: number[][] = [[], [], []];
  let next = 0;
  for (let i = 0; i < index.count; i += 3) {
    while (next < bold.length && bold[next][1] <= i) next++;
    const kept = next < bold.length && bold[next][0] <= i;
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const w = width(at, a * 3, b * 3, c * 3);
    const sun = w > SHEET || sunny(a) || sunny(b) || sunny(c);
    (sun ? lit : dark)[kept || w >= THIN ? 2 : w >= FINE ? 1 : 0].push(a, b, c);
  }
  const order = index.array as Uint32Array;
  let end = 0;
  for (const part of [...lit, ...dark.reverse()]) {
    order.set(part, end);
    end += part.length;
  }
  const fine = lit[0].length;
  const thin = fine + lit[1].length;
  const sunlit = thin + lit[2].length;
  const coarse = end - dark[2].length - fine;
  const all = (geometry: THREE.BufferGeometry) => geometry.setDrawRange(0, Infinity);
  m.onBeforeShadow = (_renderer, _object, _camera, sun, geometry) => {
    const { left, right } = sun as THREE.OrthographicCamera;
    const from = right - left > SHARP ? thin : fine;
    geometry.setDrawRange(from, sunlit - from);
  };
  m.onAfterShadow = (_renderer, _object, _camera, _sun, geometry) => all(geometry);
  m.onBeforeRender = (_renderer, _scene, camera, geometry) => {
    if (Nooks.sees(camera)) geometry.setDrawRange(fine, coarse);
  };
  m.onAfterRender = (_renderer, _scene, _camera, geometry) => all(geometry);
  return m;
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

/** What of a polygon is between two heights. */
function between(p: number[][], y0: number, y1: number): number[][] {
  const above = (q: number[][], up: number, y: number) =>
    q.flatMap((v, i) => {
      const w = q[(i + 1) % q.length];
      const [a, b] = [up * (v[1] - y), up * (w[1] - y)];
      const cut = a * b < 0 ? [v.map((c, k) => c + ((w[k] - c) * a) / (a - b))] : [];
      return a >= 0 ? [v, ...cut] : cut;
    });
  return above(above(p, 1, y0), -1, y1);
}

/** Does a polygon without dents, seen from above, come within a circle? */
function overlaps(p: number[][], o: { x: number; z: number; r: number }): boolean {
  let [left, right] = [false, false];
  for (let i = 0; i < p.length; i++) {
    const [a, b] = [p[i], p[(i + 1) % p.length]];
    const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
    const [ux, uz] = [o.x - a[0], o.z - a[2]];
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
