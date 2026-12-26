import * as THREE from 'three';
import { pick } from '../paintings/things';
import type { Track } from '../track';
import type { Home } from './colony';
import { anemone, ANEMONE_TIPS, ball, CORALS, fan, limb, soft, sponge, tube } from './corals';
import type { Living } from './water';
import { zone } from './zones';

type P3 = [number, number, number];
type Rnd = () => number;

const WOOD = [0x5f4632, 0x54402f, 0x6b5038, 0x4a3a2c, 0x665540] as const;
const DARK = 0x3a2c20;

/** The ship on the road: where its stern stands, how long it is, how wide and how high there. */
export const HULL = { stern: 5, bow: 104, deck: 8.6 } as const;
const beam = (u: number) =>
  11.4 + 1.3 * Math.sin((u / HULL.bow) * Math.PI) - 1.1 * (u / HULL.bow) ** 3;
const gunwale = (u: number) => 9.6 + 2.4 * ((u - 45) / 55) ** 2;
/** How far out the planking is at `v` (0: keel side, 1: gunwale). */
const flank = (v: number) => 0.84 + 0.16 * Math.sin(Math.min(1, v * 1.25) * Math.PI * 0.62);

/** A galleon that sank long ago: in through its stern, out where its bow has broken away. */
export function wreck(k: Living, t: Track, rnd: Rnd, homes: Home[]): void {
  const { from } = zone(t, 'wreck');
  /** A place in the ship, in the world. */
  const at = (u: number, d: number, h: number): P3 => {
    const p = t.pointAt(from + u, d);
    return [p.x, p.y + h, p.z];
  };
  const inside = (u: number, fn: () => void, d = 0, h = 0, turn = 0) => {
    const p = t.pointAt(from + u, d);
    k.at(p.x, p.y + h, p.z, p.yaw + turn, fn);
  };
  const plank = (a: P3, b: P3, c: P3, d: P3, hex: number) => {
    // Two faces a hand apart.
    const n = new THREE.Vector3()
      .subVectors(new THREE.Vector3(...b), new THREE.Vector3(...a))
      .cross(new THREE.Vector3().subVectors(new THREE.Vector3(...d), new THREE.Vector3(...a)))
      .normalize()
      .multiplyScalar(0.16);
    const g = new THREE.BufferGeometry();
    const off = (p: P3, s: number): P3 => [p[0] + n.x * s, p[1] + n.y * s, p[2] + n.z * s];
    const pos: number[] = [];
    for (const s of [1, -1]) {
      const q = [a, b, c, d].map((p) => off(p, s));
      pos.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    k.add(g, hex);
  };

  // The planking.
  const strakes = 9;
  for (const side of [1, -1])
    for (let j = 0; j < strakes; j++)
      for (let u: number = HULL.stern; u < HULL.bow - 1;) {
        const long = Math.min(6 + rnd() * 5, HULL.bow - u);
        const v = (j + 0.5) / strakes;
        // Rotten through: here and there, and more and more of it towards the bow.
        const gone = 0.07 + 0.55 * Math.max(0, u / HULL.bow - 0.42) + (v > 0.75 ? 0.14 : 0);
        if (rnd() > gone) {
          const [lo, hi] = [j / strakes, (j + 0.94) / strakes];
          const p = (x: number, w: number) =>
            at(x, side * beam(x) * flank(w), -1.6 + w * (gunwale(x) + 1.6));
          plank(
            p(u, lo),
            p(u + long - 0.12, lo),
            p(u + long - 0.12, hi),
            p(u, hi),
            pick(WOOD, rnd),
          );
        }
        u += long;
      }

  // Ribs, and the beams of the deck above; some of them have come down at one end.
  for (let u = HULL.stern + 2, i = 0; u < HULL.bow + 6; u += 5.4, i++) {
    const wide = beam(Math.min(u, HULL.bow));
    const top = gunwale(Math.min(u, HULL.bow)) + (u > 80 ? (i % 3) - 1 : 0.4);
    for (const side of [1, -1]) {
      if (u > 92 && (i + side) % 3 === 0) continue;
      const pts = [0, 0.3, 0.6, 1].map((v) =>
        at(u, side * (wide * flank(v) - 0.42), -1.6 + v * (top + 1.6)),
      );
      tube(k, pts, 0.3, DARK, 7, 5);
    }
    if (u > 88 || i % 6 === 4) continue;
    const reach = wide * flank(0.85) - 0.3;
    const y = HULL.deck - 0.3;
    if (i % 5 === 3) {
      limb(k, at(u, -reach, y), at(u + 1, reach * 0.35, y + 0.4), 0.26, 0.2, DARK, 5);
    } else limb(k, at(u, -reach, y), at(u, reach, y), 0.26, 0.26, DARK, 5);
  }
  // What is left of the deck.
  for (let d = -9.6; d < 9.6; d += 1.3)
    for (let u = HULL.stern + 1; u < 84;) {
      const long = 5 + rnd() * 6;
      const gone = u < 30 ? 0.2 : 0.42 + 0.4 * Math.max(0, (u - 40) / 45);
      if (rnd() > gone) {
        const y = HULL.deck + 0.05;
        const [a, b] = [d + 0.06, d + 1.24];
        plank(at(u, a, y), at(u + long, a, y), at(u + long, b, y), at(u, b, y), pick(WOOD, rnd));
      }
      u += long + 0.2;
    }

  // The stern: a gallery of windows over a great hole.
  inside(HULL.stern, () => {
    const outline: [number, number][] = [
      [-11.4, -2],
      [11.4, -2],
      [12.4, 4],
      [11.2, 10],
      [9.8, 17],
      [6, 19.2],
      [0, 20],
      [-6, 19.2],
      [-9.8, 17],
      [-11.2, 10],
      [-12.4, 4],
    ];
    const hole: [number, number][] = [
      [-9.4, -1.9],
      [-9.8, 3],
      [-9.2, 5.6],
      [-7.4, 6.2],
      [-6.6, 7.4],
      [-4, 7],
      [-2.2, 7.9],
      [0.6, 7.3],
      [3, 8],
      [4.6, 7],
      [7.2, 6.9],
      [8.6, 5.4],
      [9.7, 4.4],
      [9.4, -1.9],
    ];
    k.slab(outline, 0.7, 0x5a4331, 0, 0, 0, 0, [hole]);
    const GOLD = 0xc99a3e;
    for (const [y, n, w, h] of [
      [9.4, 7, 1.5, 2.2],
      [13.4, 5, 1.6, 2.4],
    ]) {
      for (const [dy, hh] of [
        [-0.55, 0.32],
        [h + 0.25, 0.32],
      ])
        k.box(n * 2.45 + 1.4, hh, 1.1, GOLD, 0, y + dy, 0);
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 2.45;
        k.box(w + 0.35, h + 0.3, 0.85, DARK, x, y - 0.15, 0);
        // Somebody has left the light on (it is a shoal of glowing plankton).
        k.glowing((i * 5 + n) % 4 ? 0 : 0.75, () =>
          k.box(w, h, 1, (i * 5 + n) % 4 ? 0x1e3a44 : 0xffc866, x, y, 0),
        );
        k.box(0.1, h, 1.1, GOLD, x, y, 0);
        k.box(w, 0.1, 1.1, GOLD, x, y + h * 0.5, 0);
      }
    }
    // A carved sun, and three lanterns on top.
    ball(k, 1, GOLD, [0, 17.7, -0.4], [1, 1, 0.4], 12);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      limb(
        k,
        [0, 17.7, -0.4],
        [Math.cos(a) * 1.8, 17.7 + Math.sin(a) * 1.8, -0.4],
        0.2,
        0.03,
        GOLD,
        4,
      );
    }
    for (const x of [-7, 0, 7]) {
      const y = 20 - Math.abs(x) * 0.13;
      k.cyl(0.1, 0.14, 1.3, 5, DARK, x, y, 0);
      k.glowing(0.95, () => k.cyl(0.5, 0.34, 1.1, 6, 0xffb14a, x, y + 1.3, 0));
      k.cyl(0.08, 0.62, 0.5, 6, GOLD, x, y + 2.4, 0);
    }
    // Columns at the corners.
    for (const s of [1, -1]) {
      limb(k, [s * 11.6, -1.5, -0.3], [s * 11.5, 8.6, -0.3], 0.5, 0.5, 0x6e523a, 7);
      limb(k, [s * 11.4, 8.6, -0.3], [s * 9.6, 17.2, -0.3], 0.45, 0.35, GOLD, 7);
    }
  });

  // One mast has fallen over the deck, the other still stands, with a rag of a sail.
  limb(k, at(36, -10.6, 9.4), at(58, 13, 27), 0.75, 0.35, 0x5b4633, 8);
  inside(52, () => k.cyl(1.7, 1.2, 1.4, 9, 0x4f3c2b), 8.2, 22.6);
  limb(k, at(76, 10.9, 7), at(79, 11.4, 34), 0.8, 0.4, 0x5b4633, 8);
  limb(k, at(78, 1.5, 24), at(78, 20, 26), 0.36, 0.26, 0x4f3c2b, 6);
  const base = at(78, 11, 25);
  k.swaying(base[1], base[1] - 12, 1.5, () => {
    const w = 12;
    const g = new THREE.PlaneGeometry(w, 11, 8, 8).translate(0, -5.5, 0);
    const p = g.getAttribute('position');
    // Torn: strips of different lengths, and a belly.
    for (let i = 0; i < p.count; i++) {
      const [x, y] = [p.getX(i), p.getY(i)];
      const torn = 0.55 + 0.45 * Math.abs(Math.sin(x * 1.9 + 1));
      p.setXYZ(i, x, y * torn, 1.3 * Math.sin((-y / 11) * Math.PI * 0.8));
    }
    g.computeVertexNormals();
    inside(78, () => k.add(g, 0xb9ab8c), 11, 24.7);
  });
  // Ropes from the mast to the side.
  for (const [u, h] of [
    [66, 10],
    [71, 9],
    [86, 10],
    [91, 11],
  ])
    limb(k, at(78.6, 11.3, 31), at(u, 12.4, h), 0.07, 0.07, 0x2f2a20, 3);

  // Guns, still at their ports; casks; and what everybody has been looking for.
  for (let i = 0; i < 6; i++)
    for (const side of [1, -1]) {
      const u = 16 + i * 11.5;
      inside(
        u,
        () => {
          k.box(1.1, 0.55, 0.8, 0x4a3726, 0, 0.1, 0);
          limb(k, [-0.7, 0.95, 0], [1.9, 1.05, 0], 0.36, 0.24, 0x2b3138, 8);
          for (const z of [0.45, -0.45]) k.cyl(0.24, 0.24, 0.2, 7, 0x2e2318, -0.3, 0, z);
        },
        side * 9.6,
        0,
        side > 0 ? 0 : Math.PI,
      );
    }
  for (const [u, d] of [
    [21, 9.5],
    [23, 9.7],
    [45, -9.6],
    [47, -9.5],
    [58, 9.6],
  ])
    inside(
      u,
      () => {
        k.lathe(
          [
            [0.42, 0],
            [0.58, 0.4],
            [0.6, 0.65],
            [0.58, 0.9],
            [0.42, 1.3],
          ],
          9,
          0x6e4d2e,
        );
        for (const y of [0.25, 0.95]) k.cyl(0.6, 0.6, 0.1, 9, 0x2b2b2b, 0, y, 0);
      },
      d,
    );
  inside(
    66.5,
    () => {
      k.box(1.5, 0.9, 1.1, 0x5c3a20);
      for (const x of [-0.6, 0.6]) k.box(0.14, 0.94, 1.14, 0xc99a3e, x, 0, 0);
      k.glowing(0.55, () => {
        for (let i = 0; i < 26; i++)
          ball(
            k,
            0.13 + rnd() * 0.08,
            pick([0xffd24a, 0xffe58a, 0xffc12e, 0xff5d73, 0x57e0c0], rnd),
            [(rnd() - 0.5) * 1.3, 0.88 + rnd() * 0.3, (rnd() - 0.5) * 0.9],
            [1, 0.6, 1],
            5,
          );
      });
      // The lid, thrown back.
      k.add(new THREE.BoxGeometry(1.5, 1.1, 0.14).rotateX(-0.35).translate(0, 1.35, 0.7), 0x5c3a20);
    },
    -9.55,
    0,
    -Math.PI / 2,
  );

  // What has grown on her.
  for (let i = 0; i < 54; i++) {
    const side = rnd() < 0.5 ? 1 : -1;
    const u = 8 + rnd() * 92;
    const [x, y, z] = at(u, side * (beam(u) * flank(1) + 0.1), gunwale(u) - 0.15);
    k.at(x, y, z, rnd() * 6, () => {
      const [c, f] = [pick(CORALS, rnd), rnd()];
      if (f < 0.4) soft(k, 1.5 + rnd(), c, y, rnd);
      else if (f < 0.7) sponge(k, 1.4 + rnd(), c, rnd);
      else fan(k, 2 + rnd() * 1.4, c, y, rnd);
    });
  }
  for (const [u, d] of [
    [12, 11],
    [30, -11.4],
    [48, 11.6],
    [68, -11.6],
  ]) {
    const [x, y, z] = at(u, d, gunwale(u) - 0.3);
    const r = 1.35;
    k.at(x, y, z, 0, () => anemone(k, r, y, rnd, pick(ANEMONE_TIPS, rnd)));
    homes.push({ x, y, z, r });
  }

  // The bow, a little way off in the sand.
  inside(
    112,
    () => {
      for (let i = 0; i < 5; i++) {
        const w = 5 - i * 0.9;
        for (const s of [1, -1])
          tube(
            k,
            [
              [0, -1, i * 2.2],
              [s * w * 0.8, 1, i * 2.2],
              [s * w, 5 + i * 0.4, i * 2.2],
            ],
            0.26,
            DARK,
            6,
            4,
          );
      }
      limb(k, [0, 4, 4], [1.5, 11, 24], 0.6, 0.22, 0x5b4633, 7);
      for (let j = 0; j < 4; j++)
        for (const s of [1, -1])
          if (rnd() > 0.25)
            k.add(
              new THREE.BoxGeometry(0.2, 0.9, 10)
                .rotateY(-s * 0.38)
                .translate(s * (3.6 - 0.2), 0.8 + j * 1.05, 4.6),
              pick(WOOD, rnd),
            );
    },
    26,
    -2.5,
    0.7,
  );
}
