import { CatmullRomCurve3, Vector3 } from 'three';
import type { TrackDef } from './types';

export type Surface = 'road' | 'offroad';

/** Where a world position sits relative to the track. */
export interface Projection {
  /** Segment index (from sample `index` to `index + 1`). */
  index: number;
  /** Distance along the lap, 0..length. */
  s: number;
  /** Signed lateral offset from the centre line (metres, + = left of travel direction). */
  d: number;
  /** Centre-line height at this point. */
  centerY: number;
  /** Unit horizontal tangent (direction of travel). */
  tx: number;
  tz: number;
  halfWidth: number;
}

export interface Placed {
  x: number;
  y: number;
  z: number;
  /** Yaw (radians): 0 faces +z, rotation.y convention of Three.js. */
  yaw: number;
}

const SAMPLE_SPACING = 1; // metres between centre-line samples
const CELL = 16; // spatial hash cell size (metres)
const LOCAL_WINDOW = 12; // segments searched around a hint

export const CHECKPOINT_COUNT = 16;
export const BOOST_PAD_LENGTH = 5;
export const BOOST_PAD_HALF_WIDTH = 1.8;

/**
 * Track geometry and spatial queries, built from a TrackDef.
 * Pure math: no rendering, usable in tests and on any client.
 */
export class Track {
  readonly def: TrackDef;
  readonly length: number;
  readonly n: number;
  readonly px: Float64Array;
  readonly py: Float64Array;
  readonly pz: Float64Array;
  readonly tx: Float64Array;
  readonly tz: Float64Array;
  readonly halfWidth: number;
  readonly shoulder: number;
  private readonly grid = new Map<string, number[]>();

  constructor(def: TrackDef) {
    this.def = def;
    this.halfWidth = def.halfWidth;
    this.shoulder = def.shoulder;
    const curve = new CatmullRomCurve3(
      def.points.map(([x, y, z]) => new Vector3(x, y, z)),
      true,
      'centripetal',
    );
    // Long laps have hundreds of points: keep the samples evenly spaced along them too.
    if (def.points.length > 100) curve.arcLengthDivisions = def.points.length * 12;
    const approx = curve.getLength();
    this.n = Math.max(16, Math.round(approx / SAMPLE_SPACING));
    const pts = curve.getSpacedPoints(this.n).slice(0, this.n);
    this.px = new Float64Array(this.n);
    this.py = new Float64Array(this.n);
    this.pz = new Float64Array(this.n);
    pts.forEach((p, i) => {
      this.px[i] = p.x;
      this.py[i] = p.y;
      this.pz[i] = p.z;
    });
    // Measure the real horizontal-ish length from the samples (3D distance).
    let len = 0;
    for (let i = 0; i < this.n; i++) {
      const j = (i + 1) % this.n;
      len += Math.hypot(this.px[j] - this.px[i], this.py[j] - this.py[i], this.pz[j] - this.pz[i]);
    }
    this.length = len;
    this.tx = new Float64Array(this.n);
    this.tz = new Float64Array(this.n);
    for (let i = 0; i < this.n; i++) {
      const a = (i - 1 + this.n) % this.n;
      const b = (i + 1) % this.n;
      const dx = this.px[b] - this.px[a];
      const dz = this.pz[b] - this.pz[a];
      const l = Math.hypot(dx, dz) || 1;
      this.tx[i] = dx / l;
      this.tz[i] = dz / l;
    }
    this.buildGrid();
  }

  /** Distance along the lap of sample i. */
  sAt(i: number): number {
    return (((i % this.n) + this.n) % this.n) * (this.length / this.n);
  }

  /**
   * Is (x, z) within `margin` metres (horizontally) of the corridor of a lower part of the
   * road, at least 4 m below sample `i`? Used to keep the space under a bridge open.
   */
  overOtherRoad(i: number, x: number, z: number, margin = 1): boolean {
    const reach = (this.wallOffset + margin) ** 2;
    const si = this.sAt(i);
    for (let j = 0; j < this.n; j++) {
      if (this.py[i] - this.py[j] < 4) continue;
      if (Math.abs(this.deltaS(si, this.sAt(j))) < 4 * this.wallOffset) continue;
      const dx = this.px[j] - x;
      const dz = this.pz[j] - z;
      if (dx * dx + dz * dz < reach) return true;
    }
    return false;
  }

  /** Does any part of the track pass over another (a bridge)? */
  get hasBridge(): boolean {
    this.bridgeCache ??= Array.from({ length: this.n }, (_, i) => i).some(
      (i) => this.py[i] > 4 && this.overOtherRoad(i, this.px[i], this.pz[i]),
    );
    return this.bridgeCache;
  }
  private bridgeCache: boolean | undefined;

  /** Sample index at lap distance s (a good `hint` for project()). */
  index(s: number): number {
    return Math.floor(this.wrapS(s) / (this.length / this.n)) % this.n;
  }

  /** Wrap any distance into [0, length). */
  wrapS(s: number): number {
    return ((s % this.length) + this.length) % this.length;
  }

  /** Shortest signed difference a - b along the lap, in [-length/2, length/2). */
  deltaS(a: number, b: number): number {
    const d = this.wrapS(a - b);
    return d >= this.length / 2 ? d - this.length : d;
  }

  /** Lateral distance from the centre to the barrier. */
  get wallOffset(): number {
    return this.halfWidth + this.shoulder;
  }

  private buildGrid(): void {
    const pad = this.wallOffset + 4;
    for (let i = 0; i < this.n; i++) {
      const j = (i + 1) % this.n;
      const x0 = Math.min(this.px[i], this.px[j]) - pad;
      const x1 = Math.max(this.px[i], this.px[j]) + pad;
      const z0 = Math.min(this.pz[i], this.pz[j]) - pad;
      const z1 = Math.max(this.pz[i], this.pz[j]) + pad;
      for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
        for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
          const k = `${cx},${cz}`;
          let list = this.grid.get(k);
          if (!list) this.grid.set(k, (list = []));
          list.push(i);
        }
      }
    }
  }

  /**
   * Project a world position onto the track. `hint` (a previous projection index) makes the
   * lookup local and cheap, and keeps the kart on the right level where the track crosses itself.
   * `y` breaks ties between overlapping levels (e.g. bridge vs underpass).
   */
  project(x: number, y: number, z: number, hint = -1): Projection {
    let best = -1;
    let bestScore = Infinity;
    let bestF = 0;
    const consider = (i: number) => {
      const j = (i + 1) % this.n;
      const ax = this.px[i];
      const az = this.pz[i];
      const ex = this.px[j] - ax;
      const ez = this.pz[j] - az;
      const l2 = ex * ex + ez * ez || 1;
      let f = ((x - ax) * ex + (z - az) * ez) / l2;
      f = f < 0 ? 0 : f > 1 ? 1 : f;
      const qx = ax + ex * f - x;
      const qz = az + ez * f - z;
      const dy = this.py[i] + (this.py[j] - this.py[i]) * f - y;
      // Height differences only matter where levels overlap (bridges); small ones are hills.
      const dyPen = Math.abs(dy) > 2.5 ? (Math.abs(dy) - 2.5) * 3 : 0;
      const score = qx * qx + qz * qz + dyPen * dyPen;
      if (score < bestScore) {
        bestScore = score;
        best = i;
        bestF = f;
      }
    };

    if (hint >= 0) {
      for (let k = -LOCAL_WINDOW; k <= LOCAL_WINDOW; k++) consider((hint + k + this.n) % this.n);
    }
    const limit = (this.wallOffset + 3) ** 2;
    if (best < 0 || bestScore > limit) {
      const cell = this.grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
      if (cell) for (const i of cell) consider(i);
      else for (let i = 0; i < this.n; i++) consider(i);
    }

    const i = best;
    const j = (i + 1) % this.n;
    const f = bestF;
    const cx = this.px[i] + (this.px[j] - this.px[i]) * f;
    const cz = this.pz[i] + (this.pz[j] - this.pz[i]) * f;
    const tx = this.tx[i] + (this.tx[j] - this.tx[i]) * f;
    const tz = this.tz[i] + (this.tz[j] - this.tz[i]) * f;
    const tl = Math.hypot(tx, tz) || 1;
    const ux = tx / tl;
    const uz = tz / tl;
    // The driver's left (facing along the tangent, +y up) is (tz, -tx).
    const d = (x - cx) * uz + (z - cz) * -ux;
    return {
      index: i,
      s: this.wrapS(this.sAt(i) + f * (this.length / this.n)),
      d,
      centerY: this.py[i] + (this.py[j] - this.py[i]) * f,
      tx: ux,
      tz: uz,
      halfWidth: this.halfWidth,
    };
  }

  /** Ground height including ramps. */
  groundHeight(p: Projection): number {
    let y = p.centerY;
    for (const r of this.def.ramps) {
      const s0 = r.at * this.length;
      const into = this.deltaS(p.s, s0);
      if (into >= 0 && into <= r.length && Math.abs(p.d - r.offset) <= r.halfWidth) {
        y += (r.height * into) / r.length;
      }
    }
    return y;
  }

  surface(p: Projection): Surface {
    return Math.abs(p.d) <= this.halfWidth ? 'road' : 'offroad';
  }

  /** Is this point on a boost pad? */
  onBoostPad(p: Projection): boolean {
    for (const b of this.def.boostPads) {
      const into = this.deltaS(p.s, b.at * this.length);
      if (
        into >= 0 &&
        into <= BOOST_PAD_LENGTH &&
        Math.abs(p.d - b.offset) <= BOOST_PAD_HALF_WIDTH
      ) {
        return true;
      }
    }
    return false;
  }

  /** World position at lap distance `s` with lateral offset `d` (+ = left). */
  pointAt(s: number, d = 0): Placed {
    const sw = this.wrapS(s);
    const fi = sw / (this.length / this.n);
    const i = Math.floor(fi) % this.n;
    const j = (i + 1) % this.n;
    const f = fi - Math.floor(fi);
    const tx0 = this.tx[i] + (this.tx[j] - this.tx[i]) * f;
    const tz0 = this.tz[i] + (this.tz[j] - this.tz[i]) * f;
    const tl = Math.hypot(tx0, tz0) || 1;
    const tx = tx0 / tl;
    const tz = tz0 / tl;
    return {
      x: this.px[i] + (this.px[j] - this.px[i]) * f + tz * d,
      y: this.py[i] + (this.py[j] - this.py[i]) * f,
      z: this.pz[i] + (this.pz[j] - this.pz[i]) * f - tx * d,
      yaw: Math.atan2(tx, tz),
    };
  }

  /** Index (0..CHECKPOINT_COUNT-1) of the checkpoint section containing lap distance s. */
  checkpointAt(s: number): number {
    return Math.min(
      CHECKPOINT_COUNT - 1,
      Math.floor((this.wrapS(s) / this.length) * CHECKPOINT_COUNT),
    );
  }

  /**
   * Starting grid slot `i` (0 = pole): 2-wide, staggered, behind the start line.
   */
  gridSlot(i: number): Placed {
    const side = i % 2 === 0 ? 1 : -1;
    return this.pointAt(-(8 + i * 5), side * this.halfWidth * 0.45);
  }

  /** Item box positions: each row spreads `count` boxes across the road. */
  itemBoxes(): Placed[] {
    const out: Placed[] = [];
    for (const row of this.def.itemRows) {
      for (let k = 0; k < row.count; k++) {
        const d = (k - (row.count - 1) / 2) * ((this.halfWidth * 1.4) / Math.max(1, row.count - 1));
        out.push(this.pointAt(row.at * this.length, d));
      }
    }
    return out;
  }

  /** Horizontal radius of curvature at sample i (Infinity on straights). */
  curvatureRadius(i: number, span = 4): number {
    const a = (i - span + this.n) % this.n;
    const b = (i + span) % this.n;
    const ax = this.px[a];
    const az = this.pz[a];
    const bx = this.px[i];
    const bz = this.pz[i];
    const cx = this.px[b];
    const cz = this.pz[b];
    const ab = Math.hypot(bx - ax, bz - az);
    const bc = Math.hypot(cx - bx, cz - bz);
    const ca = Math.hypot(ax - cx, az - cz);
    const area2 = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax));
    return area2 < 1e-9 ? Infinity : (ab * bc * ca) / (2 * area2);
  }
}
