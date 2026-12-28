import type { HdMasonry } from './masonry';
import { CODE } from './materials';
import { Piece, type P2, type P3 } from './pieces';

/**
 * The green copper domes on two corners of Sienkiewicza, after photographs of them: a square one
 * with a lantern on Hotel Versal, and a round one with a bull's eye on number 19.
 */

const [COPPER, SHADE, STONE] = [0x7fae98, 0x47685c, 0xe4ded0];
const [DARK, IRON] = [0x1a201f, 0x23282a];
const plaster = CODE.material('worn');

/** The corner of the house, how far in from it the dome's middle is, and which way it looks. */
interface Place {
  corner: P2;
  /** The way along the wall that faces Sienkiewicza, away from the corner. */
  along: P2;
}
const VERSAL: Place = { corner: [-312.7, 18.6], along: [22.7, 11.5] };
const NUMBER_19: Place = { corner: [-113, 115.5], along: [-25.4, -12.6] };

export function buildDomes(m: HdMasonry): void {
  for (const [place, build] of [
    [VERSAL, square],
    [NUMBER_19, round],
  ] as const) {
    const house = m.roofs.find(({ ring }) =>
      ring.some(([x, z]) => Math.hypot(x - place.corner[0], z - place.corner[1]) < 0.3),
    );
    if (!house) continue;
    const [ux, uz] = place.along.map((v) => v / Math.hypot(...place.along));
    const middle = house.ring.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]);
    const [mx, mz] = middle.map((v) => v / house.ring.length);
    // Into the house from the wall.
    const [cx, cz] = place.corner;
    const side = Math.sign((mx - cx) * -uz + (mz - cz) * ux);
    const [ix, iz] = [-uz * side, ux * side];
    const deep = build === square ? 2 : 2.1;
    const [x, z] = [cx + (ux + ix) * deep, cz + (uz + iz) * deep];
    const { near, far } = m.aloft(x, z);
    // The round one looks over the corner.
    const [fx, fz] = build === square ? [ix, iz] : [ux + ix, uz + iz];
    const yaw = Math.atan2(-fx, -fz);
    build(new Piece(near, [x, house.top, z], yaw), true);
    build(new Piece(far, [x, house.top, z], yaw), false);
  }
}

/** A block of four sides, narrower (or wider) towards its top: half its width, and the height. */
function tiers(p: Piece, rings: [half: number, up: number][], hex: number, code?: number): void {
  p.turned(
    [0, 0],
    rings.map(([r, h]) => [r * Math.SQRT2, h]),
    4,
    hex,
    code,
    1 / 8,
  );
}

function square(p: Piece, fine: boolean): void {
  const plinth = 1.25;
  tiers(
    p,
    [
      [1.95, -0.6],
      [1.95, plinth],
      [2.12, plinth + 0.04],
      [2.12, plinth + 0.16],
      [1.7, plinth + 0.2],
    ],
    STONE,
    plaster,
  );
  const y = plinth + 0.16;
  // The dome bulges out below, and gets steep towards its top.
  const body: P2[] = [
    [1.86, 0],
    [1.84, 0.35],
    [1.72, 0.9],
    [1.5, 1.45],
    [1.24, 1.95],
    [1.02, 2.3],
    [0.94, 2.5],
  ];
  tiers(
    p,
    body.map(([r, h]) => [r, y + h]),
    COPPER,
    plaster,
  );
  const t = y + 2.5;
  // The rail round the lantern, the lantern and its little roof.
  tiers(
    p,
    [
      [0.94, t],
      [1.06, t + 0.08],
      [1.06, t + 0.16],
      [0.86, t + 0.18],
      [0.86, t + 0.5],
      [0.92, t + 0.52],
      [0.92, t + 0.62],
      [0.5, t + 0.62],
    ],
    SHADE,
  );
  tiers(
    p,
    [
      [0.52, t + 0.6],
      [0.52, t + 1.42],
      [0.86, t + 1.5],
      [0.86, t + 1.6],
      [0.62, t + 1.72],
      [0.5, t + 2],
      [0.24, t + 2.2],
      [0.06, t + 2.28],
    ],
    SHADE,
  );
  const arch = (w: number, foot: number, high: number, out: number): P3[] => [
    [-w, foot, out],
    [w, foot, out],
    [w, high, out],
    [0, high + w, out],
    [-w, high, out],
  ];
  spike(p, t + 2.26, 1.5, fine);
  // A window under a gable of its own on each side, and the urns on the corners.
  for (let k = 0; k < 4; k++) {
    const q = p.facing((k * Math.PI) / 2);
    q.box([-0.42, y, 1.2], [0.42, y + 1.15, 1.9], SHADE);
    q.box([-0.54, y + 1.15, 1.15], [0.54, y + 1.25, 2], SHADE, { under: true });
    q.flat(arch(0.24, y + 0.2, y + 0.66, 1.91), DARK);
    q.flat(arch(0.3, t + 0.66, t + 1.02, 0.53), DARK);
    if (!fine) continue;
    q.turned(
      [1.72, 1.72],
      [
        [0.2, y],
        [0.2, y + 0.12],
        [0.09, y + 0.2],
        [0.13, y + 0.3],
        [0.3, y + 0.5],
        [0.33, y + 0.78],
        [0.24, y + 0.8],
        [0.02, y + 0.76],
      ],
      10,
      STONE,
      plaster,
    );
  }
}

function round(p: Piece, fine: boolean): void {
  const plinth = 1.05;
  const n = fine ? 16 : 8;
  p.turned(
    [0, 0],
    [
      [1.95, -0.6],
      [1.95, plinth],
      [2.1, plinth + 0.05],
      [2.1, plinth + 0.17],
      [1.8, plinth + 0.2],
    ],
    8,
    STONE,
    plaster,
    1 / 16,
  );
  const y = plinth + 0.17;
  const body: P2[] = [
    [1.82, 0],
    [1.76, 0.5],
    [1.6, 0.98],
    [1.34, 1.4],
    [1, 1.72],
    [0.66, 1.9],
  ];
  p.turned(
    [0, 0],
    body.map(([r, h]) => [r, y + h]),
    n,
    COPPER,
    plaster,
  );
  const t = y + 1.88;
  tiers(
    p,
    [
      [0.62, t],
      [0.62, t + 0.4],
      [0.7, t + 0.44],
      [0.5, t + 0.5],
      [0.46, t + 0.86],
      [0.56, t + 0.9],
      [0.3, t + 1],
      [0.1, t + 1.1],
    ],
    SHADE,
  );
  p.turned(
    [0, 0],
    [
      [0.05, t + 1.08],
      [0.18, t + 1.26],
      [0.16, t + 1.44],
      [0.03, t + 1.56],
    ],
    fine ? 10 : 5,
    SHADE,
  );
  spike(p, t + 1.5, 1.5, fine);
  // The bull's eye that looks over the corner.
  const eye = (r: number, out: number) =>
    Array.from({ length: n }, (_, k): P3 => {
      const a = (k / n) * Math.PI * 2;
      return [Math.cos(a) * r, y + 0.78 + Math.sin(a) * r, out];
    });
  const [outer, back, inner] = [eye(0.62, 1.98), eye(0.62, 1.1), eye(0.42, 1.9)];
  for (let k = 0; k < n; k++) {
    const l = (k + 1) % n;
    p.flat([outer[k], outer[l], inner[l], inner[k]], SHADE);
    p.flat([back[k], back[l], outer[l], outer[k]], COPPER, plaster);
    p.flat([[0, y + 0.78, 1.9], inner[k], inner[l], inner[l]], DARK);
  }
}

/** The iron spike on top, with its scrolls. */
function spike(p: Piece, from: number, high: number, fine: boolean): void {
  p.box([-0.025, from, -0.025], [0.025, from + high, 0.025], IRON);
  p.box([-0.22, from + high * 0.6, -0.02], [0.22, from + high * 0.6 + 0.04, 0.02], IRON);
  if (!fine) return;
  for (const r of [-0.13, 0.13]) p.hoop([r, from + high * 0.6 - 0.1, 0], 0.09, 0.012, 8, 4, IRON);
}
