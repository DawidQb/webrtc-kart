import { CODE } from './materials';
import type { Put } from './relief';

/** Things built of boxes, pipes and turned bodies: street furniture, and what stands on roofs. */

export type P2 = [x: number, z: number];
/** To the right of whoever looks at it, up, and towards them (m). */
export type P3 = [right: number, up: number, out: number];

const FLAT = [
  [0, 0],
  [0.3, 0],
  [0.3, 0.3],
  [0, 0.3],
];

export class Piece {
  /** `yaw`: which way its front looks (0 = +z). */
  constructor(
    private readonly put: Put,
    readonly place: [x: number, y: number, z: number],
    private readonly yaw: number,
    private readonly c = Math.cos(yaw),
    private readonly s = Math.sin(yaw),
  ) {}

  readonly at: (p: P3) => number[] = ([r, u, o]) => [
    this.place[0] + this.c * r + this.s * o,
    this.place[1] + u,
    this.place[2] - this.s * r + this.c * o,
  ];

  /** The same place, looking another way. */
  facing(more: number): Piece {
    return new Piece(this.put, this.place, this.yaw + more);
  }

  /** A flat piece; its corners run anticlockwise for whoever it faces. */
  flat(ring: P3[], hex: number, code: number = CODE.paint, open = 1): void {
    this.put(
      ring.map(this.at),
      ring.map((_, i) => FLAT[i % 4]),
      code,
      hex,
      open,
    );
  }

  /** `under`: is its bottom to be seen? */
  box(
    [r0, u0, o0]: P3,
    [r1, u1, o1]: P3,
    hex: number,
    { code = CODE.paint as number, top = hex, under = false, open = 1 } = {},
  ): void {
    const q = (...ring: P3[]) => this.flat(ring, hex, code, open);
    q([r0, u0, o1], [r1, u0, o1], [r1, u1, o1], [r0, u1, o1]);
    q([r1, u0, o0], [r0, u0, o0], [r0, u1, o0], [r1, u1, o0]);
    q([r1, u0, o1], [r1, u0, o0], [r1, u1, o0], [r1, u1, o1]);
    q([r0, u0, o0], [r0, u0, o1], [r0, u1, o1], [r0, u1, o0]);
    this.flat(
      [
        [r0, u1, o1],
        [r1, u1, o1],
        [r1, u1, o0],
        [r0, u1, o0],
      ],
      top,
      code,
      open,
    );
    if (under) q([r0, u0, o0], [r1, u0, o0], [r1, u0, o1], [r0, u0, o1]);
  }

  /** A pipe along a line; one that ends where it began is a ring. */
  pipe(line: P3[], r: number, n: number, hex: number, code: number = CODE.paint): void {
    const last = line.length - 1;
    const round = line[0].every((v, i) => Math.abs(v - line[last][i]) < 1e-6);
    const rings = line.map((p, i) => {
      const a = line[i ? i - 1 : round ? last - 1 : 0];
      const b = line[i < last ? i + 1 : round ? 1 : last];
      const d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      const side = unit(cross(Math.abs(d[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], d));
      const up = cross(d, side);
      return Array.from({ length: n }, (_, k): P3 => {
        const t = (k / n) * Math.PI * 2;
        const [c, s] = [Math.cos(t) * r, Math.sin(t) * r];
        return [0, 1, 2].map((j) => p[j] + side[j] * c + up[j] * s) as P3;
      });
    });
    for (let i = 0; i < last; i++)
      for (let k = 0; k < n; k++) {
        const l = (k + 1) % n;
        this.flat([rings[i][k], rings[i][l], rings[i + 1][l], rings[i + 1][k]], hex, code);
      }
  }

  /** A body of revolution round (r, o), from its lowest ring up; `turn`: of a whole one. */
  turned(
    [r, o]: [number, number],
    rings: [r: number, h: number][],
    n: number,
    hex: number,
    code: number = CODE.paint,
    turn = 0,
  ): void {
    const p = ([w, h]: [number, number], k: number): P3 => {
      const t = (k / n + turn) * Math.PI * 2;
      return [r + Math.cos(t) * w, h, o - Math.sin(t) * w];
    };
    for (let i = 0; i + 1 < rings.length; i++)
      for (let k = 0; k < n; k++)
        this.flat(
          [p(rings[i], k), p(rings[i], k + 1), p(rings[i + 1], k + 1), p(rings[i + 1], k)],
          hex,
          code,
        );
  }

  /** A ring standing upright along the way the thing is long (its right). */
  hoop([r, u, o]: P3, radius: number, thick: number, n: number, sides: number, hex: number): void {
    this.pipe(
      Array.from({ length: n + 1 }, (_, k): P3 => {
        const t = ((k % n) / n) * Math.PI * 2;
        return [r + Math.cos(t) * radius, u + Math.sin(t) * radius, o];
      }),
      thick,
      sides,
      hex,
    );
  }
}

/** The same on a slope: its right, the way up it, and out of it are given in the world's axes. */
export class Sloping extends Piece {
  override readonly at: (p: P3) => number[];
  constructor(put: Put, from: number[], right: P3, up: P3) {
    super(put, [from[0], from[1], from[2]], 0);
    const [a, b] = [unit(right), unit(up)];
    const out = cross(a, b);
    this.at = ([r, u, o]) => from.map((v, i) => v + a[i] * r + b[i] * u + out[i] * o);
  }
}

const cross = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (v: P3): P3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
