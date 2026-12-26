import { CatmullRomCurve3, Vector3 } from 'three';
import type { TrackDef } from './types';

export type Surface = 'road' | 'offroad';

/** Where a world position sits relative to the track. */
export interface Projection {
  /** Segment index (from sample `index` to `index + 1`); from `Track.n` on, of the detour. */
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

/** A boulder lying on the road (metres). */
export interface Rock {
  x: number;
  z: number;
  r: number;
}

/** What moves, floods, sweeps or blocks the road during a race (metres; see baltic/sea.ts). */
export interface Conditions {
  /** How much higher than `Track.groundHeight` the road is here now (a pontoon on the swell). */
  lift(p: Projection): number;
  /** Depth of the water standing on the road here now. */
  depth(p: Projection): number;
  /** Sideways push of a wave washing over the road (m/s², x and z), or null. */
  push(p: Projection): { x: number; z: number } | null;
  /** Is a kart carried along here now, as by a boost pad (in the midst of a school of fish)? */
  boosts?(p: Projection): boolean;
  /** What lies on the road now and has to be driven round. */
  rocks?(): readonly Rock[];
}

/** Something heard at a place: a wave coming down, a gun, a firework, a cliff falling. */
export interface Noise {
  sound:
    | 'crash'
    | 'gun'
    | 'bell'
    | 'firework'
    | 'collapse'
    | 'gate'
    | 'toll'
    | 'scream'
    | 'whale'
    | 'bubbles'
    | 'spawning';
  x: number;
  z: number;
}

/**
 * A track's surroundings that take part in the race: they change as it goes on, the same way on
 * both devices of an online race.
 */
export interface World extends Conditions {
  /** Race clock (s). */
  readonly time: number;
  reset(): void;
  /** How much of the race (0..1) its leader has driven, and the first of the people in it. */
  advance(time: number, leader: number, human: number): void;
  /** May the road move up and down here (so things lying on it move too)? */
  moves(p: Projection): boolean;
  /** What to tell the player now, once: a message key. */
  readonly news:
    'sea.clouds' | 'sea.storm' | 'malta.window' | 'museum.midnight' | 'reef.spawning' | null;
  /** What has been heard since `before` (race clock). */
  noises(before: number): Noise[];
}

/** The second way round part of the lap (see DetourDef), sampled like the lap itself. */
export interface Detour {
  readonly n: number;
  readonly px: Float64Array;
  readonly py: Float64Array;
  readonly pz: Float64Array;
  readonly tx: Float64Array;
  readonly tz: Float64Array;
  /** Metres from end to end. */
  readonly length: number;
  /** Lap distance where it leaves and where it joins again (from < to). */
  readonly from: number;
  readonly to: number;
  /** Samples at its start / end that overlap the lap's own corridor: here karts can change over. */
  readonly mouth: readonly [number, number];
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
  readonly detour: Detour | null = null;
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
    if (def.detour) {
      this.detour = this.buildDetour(def.detour.points);
      const { n, px, pz } = this.detour;
      for (let k = 0; k < n - 1; k++)
        this.addToGrid(this.n + k, px[k], pz[k], px[k + 1], pz[k + 1]);
    }
  }

  private buildDetour(points: [number, number, number][]): Detour {
    const first = this.project(...points[0]);
    const last = this.project(...points[points.length - 1]);
    // Leave and join along the lap's own direction, so the two roads part gently.
    const lead = (p: Projection, by: number): Vector3 => {
      const q = this.pointAt(p.s + by, 0);
      return new Vector3(q.x, q.y, q.z);
    };
    const curve = new CatmullRomCurve3(
      [
        lead(first, 0),
        lead(first, 5),
        ...points.slice(1, -1).map(([x, y, z]) => new Vector3(x, y, z)),
        lead(last, -5),
        lead(last, 0),
      ],
      false,
      'centripetal',
    );
    const n = Math.max(16, Math.round(curve.getLength() / SAMPLE_SPACING)) + 1;
    const pts = curve.getSpacedPoints(n - 1);
    const px = Float64Array.from(pts, (p) => p.x);
    const py = Float64Array.from(pts, (p) => p.y);
    const pz = Float64Array.from(pts, (p) => p.z);
    const tx = new Float64Array(n);
    const tz = new Float64Array(n);
    let length = 0;
    for (let k = 0; k < n; k++) {
      const a = Math.max(0, k - 1);
      const b = Math.min(n - 1, k + 1);
      const l = Math.hypot(px[b] - px[a], pz[b] - pz[a]) || 1;
      tx[k] = (px[b] - px[a]) / l;
      tz[k] = (pz[b] - pz[a]) / l;
      if (k) length += Math.hypot(px[k] - px[k - 1], py[k] - py[k - 1], pz[k] - pz[k - 1]);
    }
    const apart = (k: number) =>
      Math.abs(this.project(px[k], py[k], pz[k]).d) > 2 * this.wallOffset + 2;
    let a = 0;
    while (a < n - 1 && !apart(a)) a++;
    let b = 0;
    while (b < n - 1 && !apart(n - 1 - b)) b++;
    return { n, px, py, pz, tx, tz, length, from: first.s, to: last.s, mouth: [a, b] };
  }

  /** Is this segment index (a projection's, or a kart's hint) on the detour? */
  onDetour(index: number): boolean {
    return index >= this.n;
  }

  /** Lap distance of detour sample `k`: the detour covers the same stretch of the lap. */
  private detourS(k: number): number {
    const d = this.detour!;
    return d.from + ((d.to - d.from) * k) / (d.n - 1);
  }

  /** May a kart at this segment index change between the lap and the detour? */
  private atMouth(index: number): boolean {
    const d = this.detour;
    if (!d) return false;
    if (index >= this.n) {
      const k = index - this.n;
      return k <= d.mouth[0] + 2 || k >= d.n - d.mouth[1] - 3;
    }
    const s = this.sAt(index);
    // The lap is the shorter way: as many metres of it (and some) as the mouth is long.
    return (
      (s > d.from - 12 && s < d.from + d.mouth[0] + 8) ||
      (s > d.to - d.mouth[1] - 8 && s < d.to + 12)
    );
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
    for (let i = 0; i < this.n; i++) {
      const j = (i + 1) % this.n;
      this.addToGrid(i, this.px[i], this.pz[i], this.px[j], this.pz[j]);
    }
  }

  private addToGrid(i: number, xa: number, za: number, xb: number, zb: number): void {
    const pad = this.wallOffset + 4;
    const x0 = Math.min(xa, xb) - pad;
    const x1 = Math.max(xa, xb) + pad;
    const z0 = Math.min(za, zb) - pad;
    const z1 = Math.max(za, zb) + pad;
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
      for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
        const k = `${cx},${cz}`;
        let list = this.grid.get(k);
        if (!list) this.grid.set(k, (list = []));
        list.push(i);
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
    const consider = (index: number) => {
      const lane = index < this.n ? this : this.detour!;
      const i = lane === this ? index : index - this.n;
      const j = lane === this ? (i + 1) % this.n : i + 1;
      const ax = lane.px[i];
      const az = lane.pz[i];
      const ex = lane.px[j] - ax;
      const ez = lane.pz[j] - az;
      const l2 = ex * ex + ez * ez || 1;
      let f = ((x - ax) * ex + (z - az) * ez) / l2;
      f = f < 0 ? 0 : f > 1 ? 1 : f;
      const qx = ax + ex * f - x;
      const qz = az + ez * f - z;
      const dy = lane.py[i] + (lane.py[j] - lane.py[i]) * f - y;
      // Height differences only matter where levels overlap (bridges); small ones are hills.
      const dyPen = Math.abs(dy) > 2.5 ? (Math.abs(dy) - 2.5) * 3 : 0;
      const score = qx * qx + qz * qz + dyPen * dyPen;
      if (score < bestScore) {
        bestScore = score;
        best = index;
        bestF = f;
      }
    };

    if (hint >= this.n) {
      const last = this.n + this.detour!.n - 2;
      const from = Math.max(this.n, hint - LOCAL_WINDOW);
      for (let i = from; i <= Math.min(last, hint + LOCAL_WINDOW); i++) consider(i);
    } else if (hint >= 0) {
      for (let k = -LOCAL_WINDOW; k <= LOCAL_WINDOW; k++) consider((hint + k + this.n) % this.n);
    }
    const limit = (this.wallOffset + 3) ** 2;
    if (best < 0 || bestScore > limit || (hint >= 0 && this.atMouth(hint))) {
      const cell = this.grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
      if (cell) for (const i of cell) consider(i);
      else for (let i = 0; i < this.n; i++) consider(i);
    }

    const lane = best < this.n ? this : this.detour!;
    const i = lane === this ? best : best - this.n;
    const j = lane === this ? (i + 1) % this.n : i + 1;
    const f = bestF;
    const cx = lane.px[i] + (lane.px[j] - lane.px[i]) * f;
    const cz = lane.pz[i] + (lane.pz[j] - lane.pz[i]) * f;
    const tx = lane.tx[i] + (lane.tx[j] - lane.tx[i]) * f;
    const tz = lane.tz[i] + (lane.tz[j] - lane.tz[i]) * f;
    const tl = Math.hypot(tx, tz) || 1;
    const ux = tx / tl;
    const uz = tz / tl;
    // The driver's left (facing along the tangent, +y up) is (tz, -tx).
    const d = (x - cx) * uz + (z - cz) * -ux;
    return {
      index: best,
      s: this.wrapS(lane === this ? this.sAt(i) + f * (this.length / this.n) : this.detourS(i + f)),
      d,
      centerY: lane.py[i] + (lane.py[j] - lane.py[i]) * f,
      tx: ux,
      tz: uz,
      halfWidth: this.halfWidth,
    };
  }

  /** Ground height including ramps. */
  groundHeight(p: Projection): number {
    let y = p.centerY;
    if (this.onDetour(p.index)) return y;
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
    if (this.onDetour(p.index)) return false;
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

  /** The projection of the point at lap distance `s` (on the lap itself, not the detour). */
  projectionAt(s: number, d = 0): Projection {
    const p = this.pointAt(s, d);
    return this.project(p.x, p.y, p.z, this.index(s));
  }

  /**
   * World position at lap distance `s` with lateral offset `d` (+ = left); on the detour if
   * `detour` is set and it covers that part of the lap.
   */
  pointAt(s: number, d = 0, detour = false): Placed {
    const sw = this.wrapS(s);
    const way = this.detour;
    if (detour && way && sw >= way.from && sw < way.to) {
      const k = ((sw - way.from) / (way.to - way.from)) * (way.n - 1);
      const i = Math.min(way.n - 2, Math.floor(k));
      return placeOn(way, i, i + 1, k - i, d);
    }
    const fi = sw / (this.length / this.n);
    const i = Math.floor(fi) % this.n;
    const j = (i + 1) % this.n;
    return placeOn(this, i, j, fi - Math.floor(fi), d);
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
        out.push(this.pointAt(row.at * this.length, d, row.detour));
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

/** The point a fraction `f` of the way from sample i to sample j, `d` metres to its left. */
function placeOn(
  lane: Pick<Track, 'px' | 'py' | 'pz' | 'tx' | 'tz'>,
  i: number,
  j: number,
  f: number,
  d: number,
): Placed {
  const tx0 = lane.tx[i] + (lane.tx[j] - lane.tx[i]) * f;
  const tz0 = lane.tz[i] + (lane.tz[j] - lane.tz[i]) * f;
  const tl = Math.hypot(tx0, tz0) || 1;
  const tx = tx0 / tl;
  const tz = tz0 / tl;
  return {
    x: lane.px[i] + (lane.px[j] - lane.px[i]) * f + tz * d,
    y: lane.py[i] + (lane.py[j] - lane.py[i]) * f,
    z: lane.pz[i] + (lane.pz[j] - lane.pz[i]) * f - tx * d,
    yaw: Math.atan2(tx, tz),
  };
}
