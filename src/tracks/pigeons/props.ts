import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';
import { arch, type Kit, type Outline } from '../kit';
import { NEST, PIGEONS, SITES } from '../pigeons';
import type { Track } from '../track';
import { birdParts } from './birds';

/** Everything here is about ten times life size: the karts are as small as mice. */

const GROUND = -0.3;
const UP = new THREE.Vector3(0, 1, 0);

/** A thin round stick from a to b. */
export function stick(
  kit: Kit,
  a: THREE.Vector3Like,
  b: THREE.Vector3Like,
  r: number,
  hex: number,
  seg = 4,
): void {
  const from = new THREE.Vector3().copy(a);
  const way = new THREE.Vector3().copy(b).sub(from);
  const len = way.length();
  kit.add(
    new THREE.CylinderGeometry(r * 0.7, r, len, seg, 1, seg < 5 && len > r * 12).translate(
      0,
      len / 2,
      0,
    ),
    hex,
    new THREE.Matrix4().compose(
      from,
      new THREE.Quaternion().setFromUnitVectors(UP, way.normalize()),
      new THREE.Vector3(1, 1, 1),
    ),
  );
}

/** An ellipsoid, turned. */
export function blob(
  kit: Kit,
  size: [number, number, number],
  hex: number,
  at: [number, number, number],
  turn: [number, number, number] = [0, 0, 0],
  detail: [number, number] = [10, 8],
): void {
  kit.add(
    new THREE.SphereGeometry(1, ...detail),
    hex,
    new THREE.Matrix4().compose(
      new THREE.Vector3(...at),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)),
      new THREE.Vector3(...size),
    ),
  );
}

/** An egg's outline as a body of revolution: `r` its half width, standing on y = 0. */
export function eggGeometry(r: number, seg = 14, rings = 12): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  for (let k = 0; k <= rings; k++) {
    const a = (k / rings) * Math.PI;
    const y = 1 - Math.cos(a);
    // Blunt below, pointed above.
    pts.push(new THREE.Vector2(Math.sin(a) * r * (1 - 0.1 * (y - 1)), y * r * 1.32));
  }
  return new THREE.LatheGeometry(pts, seg);
}

const TWIGS = [0x7a5a3a, 0x8d6b45, 0x6a4c30, 0x9c7b52, 0xb0925f, 0x5d4530];
const EGG = 0xfaf4e6;

/** A pigeon's nest is a careless thing: some twigs in a ring, and (nearly always) two eggs. */
export function smallNest(
  kit: Kit,
  x: number,
  y: number,
  z: number,
  r: number,
  eggs: number,
  rnd: () => number,
): void {
  for (let k = 0; k < 34; k++) {
    const a = rnd() * Math.PI * 2;
    const len = r * (0.5 + rnd() * 0.7);
    const rr = r * (0.8 + rnd() * 0.25);
    const h = rnd() * r * 0.34;
    const t = a + Math.PI / 2 + (rnd() - 0.5) * 0.9;
    const c = new THREE.Vector3(x + Math.cos(a) * rr, y + h, z + Math.sin(a) * rr);
    const d = new THREE.Vector3(Math.cos(t), (rnd() - 0.5) * 0.5, Math.sin(t)).multiplyScalar(len);
    stick(kit, c.clone().sub(d), c.clone().add(d), 0.09, TWIGS[k % TWIGS.length], 3);
  }
  kit.cyl(r * 0.85, r * 0.6, 0.25, 9, 0x8d6b45, x, y, z);
  for (let k = 0; k < eggs; k++) {
    const a = 0.6 + (k * Math.PI * 2) / Math.max(1, eggs);
    kit.add(
      eggGeometry(r * 0.24, 9, 8).rotateX(1.2),
      EGG,
      new THREE.Matrix4()
        .makeTranslation(x + Math.cos(a) * r * 0.3, y + r * 0.34, z + Math.sin(a) * r * 0.3)
        .multiply(new THREE.Matrix4().makeRotationY(a)),
    );
  }
}

/** The great nest the road runs through: a wall of twigs with a gap where the karts pass. */
export function greatNest(kit: Kit, clear: (x: number, z: number) => number): void {
  const rnd = mulberry32(77);
  const { cx, cz, r } = NEST;
  kit.named('nest', () => {
    for (let k = 0; k < 900; k++) {
      const a = rnd() * Math.PI * 2;
      const t = rnd();
      // The wall leans out: higher up, further from the middle.
      const h = 0.3 + t * 8.5;
      const rr = r - 3 + t * 5 + (rnd() - 0.5) * 3;
      const len = 3 + rnd() * 4.5;
      const w = a + Math.PI / 2 + (rnd() - 0.5) * 0.8;
      const c = new THREE.Vector3(cx + Math.cos(a) * rr, h, cz + Math.sin(a) * rr);
      const d = new THREE.Vector3(Math.cos(w), (rnd() - 0.5) * 0.55, Math.sin(w));
      d.multiplyScalar(len);
      const p = c.clone().sub(d);
      const q = c.clone().add(d);
      // Lower (and thinner) towards the gaps, and nothing over the road.
      const gap = Math.min(clear(p.x, p.z), clear(q.x, q.z), clear(c.x, c.z));
      if (gap < 1.5 || h > 1.5 + gap * 1.1) continue;
      stick(kit, p, q, 0.2 + rnd() * 0.22, TWIGS[k % TWIGS.length], 4);
    }
    // A few loose straws and a borrowed ribbon.
    for (let k = 0; k < 46; k++) {
      const a = rnd() * Math.PI * 2;
      const rr = r * (0.3 + rnd() * 0.55);
      const x = cx + Math.cos(a) * rr;
      const z = cz + Math.sin(a) * rr;
      const w = rnd() * Math.PI;
      const dx = Math.cos(w) * 3;
      const dz = Math.sin(w) * 3;
      if (Math.min(clear(x + dx, z + dz), clear(x - dx, z - dz), clear(x, z)) < 0.8) continue;
      stick(
        kit,
        { x: x - dx, y: 0.1, z: z - dz },
        { x: x + dx, y: 0.3, z: z + dz },
        0.13,
        0xd9bd72,
        3,
      );
    }
  });
}

/** Where the great nest's eggs lie: beside the road, one on each side. */
export function eggSites(t: Track): { whole: THREE.Vector3; hatching: THREE.Vector3 } {
  const s = ((PIGEONS.nest.from + PIGEONS.nest.to) / 2) * t.length;
  const a = t.pointAt(s, t.wallOffset + 8.5);
  const b = t.pointAt(s + 2, -(t.wallOffset + 8.5));
  return { whole: new THREE.Vector3(a.x, 0, a.z), hatching: new THREE.Vector3(b.x, 0, b.z) };
}

/** An obwarzanek (a twisted, poppy-seeded bread ring) stood on edge; the road goes through. */
export function breadRing(kit: Kit, t: Track): void {
  const p = t.pointAt(PIGEONS.ring * t.length, 0);
  const R = 17;
  const tube = 2.1;
  const y = 9;
  const rnd = mulberry32(5);
  kit.named('ring', () =>
    kit.at(p.x, p.y + y, p.z, p.yaw, () => {
      // Two strands of dough wound round each other.
      const strand = (phase: number, a: number) => {
        const w = a * 11 + phase;
        const rr = R + Math.cos(w) * 1.25;
        return new THREE.Vector3(Math.cos(a) * rr, Math.sin(a) * rr, Math.sin(w) * 1.25);
      };
      for (const phase of [0, Math.PI]) {
        const pts = Array.from({ length: 88 }, (_, k) => strand(phase, (k / 88) * Math.PI * 2));
        const curve = new THREE.CatmullRomCurve3(pts, true);
        kit.add(new THREE.TubeGeometry(curve, 132, tube, 7, true), phase ? 0xc98a3e : 0xd99a4b);
      }
      kit.detail(() => {
        for (let k = 0; k < 420; k++) {
          const phase = k % 2 ? Math.PI : 0;
          const a = rnd() * Math.PI * 2;
          const c = strand(phase, a);
          const n = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
          c.addScaledVector(n, tube * 0.98);
          kit.add(
            new THREE.TetrahedronGeometry(0.24),
            k % 5 ? 0x34302f : 0xf7f3e8,
            new THREE.Matrix4().makeTranslation(c.x, c.y, c.z),
          );
        }
      });
    }),
  );
}

/** A dovecote: a painted octagonal house on a post, a door and a ledge on every side. */
export function dovecote(kit: Kit): void {
  const { x, z } = SITES.dovecote;
  kit.named('dovecote', () =>
    kit.at(x, -0.3, z, 0, () => {
      kit.cyl(1.7, 2.1, 9, 8, 0x8a5f3c);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        stick(
          kit,
          { x: c * 1.5, y: 5.5, z: s * 1.5 },
          { x: c * 6.5, y: 9.2, z: s * 6.5 },
          0.5,
          0x6f4a2d,
        );
      }
      for (let floor = 0; floor < 2; floor++) {
        const y = 9 + floor * 6.4;
        const r = 7.6 - floor * 1.2;
        kit.cyl(r + 1.3, r + 1.3, 0.5, 8, 0xc4523f, 0, y, 0);
        kit.cyl(r, r, 5.9, 8, floor ? 0xfaf0d8 : 0xf4e4c0, 0, y + 0.5, 0);
        for (let k = 0; k < 8; k++) {
          const a = ((k + 0.5) / 8) * Math.PI * 2;
          const d = r * Math.cos(Math.PI / 8);
          kit.at(Math.sin(a) * d, y + 1.2, Math.cos(a) * d, a, () => {
            kit.slab(arch(2.9, 3.9), 0.2, 0xffffff, 0, -0.2, 0.05);
            kit.slab(arch(2.2, 3.3), 0.24, 0x2c211c, 0, 0, 0.08);
          });
        }
      }
      kit.cyl(0.4, 9, 7, 8, 0xc4523f, 0, 21.9, 0);
      kit.cyl(0.15, 0.3, 3, 6, 0xd9a441, 0, 28.6, 0);
      blob(kit, [0.9, 0.9, 0.9], 0xe6b84a, [0, 31.6, 0]);
    }),
  );
}

/** The fountain: two basins where pigeons bathe. The water itself is drawn by the scenery. */
export function fountain(kit: Kit): void {
  const { x, z } = SITES.fountain;
  kit.named('fountain', () => {
    const stone = 0xd8d0c2;
    kit.lathe(
      [
        [12.6, 0],
        [14.4, 0],
        [14.6, 2.4],
        [15, 2.6],
        [15, 3.2],
        [12.8, 3.2],
        [12.6, 0.4],
      ],
      24,
      stone,
      x,
      -0.3,
      z,
    );
    kit.lathe(
      [
        [0, 0],
        [2.6, 0],
        [1.7, 1.4],
        [1.4, 6.8],
        [2.4, 7.6],
        [6, 9],
        [6.3, 9.7],
        [5.6, 9.7],
        [2, 8.6],
        [0.9, 8.6],
        [0.8, 12],
        [0, 12.6],
      ],
      16,
      0xc9c0b0,
      x,
      -0.3,
      z,
    );
  });
}

/** The monument: a bronze hero of the pigeon post on a plinth; living pigeons don't mind. */
export function monument(kit: Kit): void {
  const { x, z } = SITES.monument;
  kit.named('monument', () => {
    kit.box(20, 1.6, 20, 0xb7afa3, x, -0.3, z);
    kit.box(15, 1.6, 15, 0xc5bdb0, x, 1.3, z);
    kit.box(10, 13, 10, 0xa99f91, x, 2.9, z);
    kit.box(12, 1.4, 12, 0xc5bdb0, x, 15.9, z);
    // A brass plate with a letter on it.
    kit.box(0.3, 4.4, 6.6, 0xc99b3f, x + 5.1, 7, z);
    kit.box(0.4, 2.8, 4.4, 0xf0dfae, x + 5.15, 7.8, z);
    // The hero, looking over the square to the east.
    const S = 21;
    const parts = birdParts('blue');
    const at = new THREE.Matrix4().compose(
      new THREE.Vector3(x, 16.2, z),
      new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2),
      new THREE.Vector3(S, S, S),
    );
    kit.add(parts.body, 0x5f8a72, at);
    kit.add(parts.folded, 0x54806a, at);
    kit.add(
      parts.head,
      0x689479,
      at.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.49, 0.2)),
    );
    parts.wing.dispose();
    for (const s of [1, -1]) kit.cyl(0.6, 0.6, 6.5, 6, 0x54806a, x, 17.2, z + s * 1.6);
    // What pigeons leave on monuments.
    for (const [dx, dy, dz, r] of [
      [4.4, 32.1, 0.5, 0.8],
      [-4, 27, 2.2, 1],
      [6.2, 17.35, 3, 0.7],
      [5.4, 17.35, -4, 0.9],
    ])
      blob(kit, [r, 0.14, r * 0.8], 0xf6f5ee, [x + dx, dy, z + dz], [0, 0, 0], [7, 4]);
  });
}

/** A park bench, and on it the pigeons' best friend with her bag of bread and grain. */
export function granny(kit: Kit): void {
  const { x, z } = SITES.bench;
  kit.named('bench', () =>
    kit.at(x, -0.3, z, 0, () => {
      const wood = 0x9a5f35;
      for (const s of [-13, 13]) {
        kit.box(1.2, 5.4, 7.5, 0x3a4640, s, 0, 0);
        kit.box(1.2, 8.5, 1.2, 0x3a4640, s, 5.2, -4);
      }
      for (let k = 0; k < 4; k++) kit.box(31, 0.6, 1.6, wood, 0, 5.4, -2.7 + k * 1.95);
      for (let k = 0; k < 3; k++) kit.box(31, 1.6, 0.6, wood, 0, 7.6 + k * 2.2, -4.2);
      // Shoes, stockings, a flowered skirt, a cardigan, a headscarf.
      for (const s of [-1.5, 1.5]) {
        blob(kit, [1.1, 0.95, 2.1], 0x5b3a2c, [s, 0.9, 6.3]);
        kit.cyl(0.8, 0.65, 5, 8, 0xe2c2a6, s, 1.2, 5.4);
      }
      kit.add(
        new THREE.CylinderGeometry(3.1, 3.9, 7.4, 12).rotateX(Math.PI / 2),
        0x7a4c9a,
        new THREE.Matrix4()
          .makeTranslation(0, 7.4, 1.9)
          .multiply(new THREE.Matrix4().makeScale(1, 0.68, 1)),
      );
      kit.detail(() => {
        const rnd = mulberry32(8);
        for (let k = 0; k < 26; k++) {
          const a = (rnd() - 0.5) * 2.6;
          const w = 3.5;
          blob(
            kit,
            [0.34, 0.14, 0.34],
            [0xffd75e, 0xff8fb0, 0xffffff][k % 3],
            [Math.sin(a) * w, 7.4 + Math.cos(a) * w * 0.68, -1 + rnd() * 5.6],
            [0, 0, -a],
            [6, 4],
          );
        }
      });
      kit.lathe(
        [
          [3.2, 0],
          [3.5, 1.5],
          [3, 5],
          [1.9, 7],
          [0.9, 7.5],
        ],
        12,
        0xd9778a,
        0,
        6.8,
        -1.2,
      );
      blob(kit, [1.95, 2.2, 1.95], 0xf0cdb0, [0, 16, -0.8]);
      blob(kit, [2.3, 2.45, 2.15], 0xe0473f, [0, 16.2, -1.25]);
      blob(kit, [0.7, 0.55, 0.6], 0xe0473f, [0, 13.9, 0.5]);
      for (const s of [-0.7, 0.7]) {
        kit.add(
          new THREE.TorusGeometry(0.52, 0.09, 4, 12),
          0x3a3a3a,
          new THREE.Matrix4().makeTranslation(s, 16.3, 1.18),
        );
        blob(kit, [0.17, 0.17, 0.1], 0x2f3a44, [s, 16.3, 1.05], [0, 0, 0], [6, 5]);
      }
      blob(kit, [0.32, 0.32, 0.4], 0xe6b394, [0, 15.7, 1.2]);
      kit.box(1, 0.16, 0.2, 0xb5524a, 0, 14.9, 1);
      // Her left hand holds the bag; the right arm (drawn apart) throws.
      stick(kit, { x: -2.6, y: 12.6, z: -1 }, { x: -3.6, y: 9.6, z: 2 }, 0.95, 0xd9778a, 7);
      kit.cyl(1.9, 1.7, 3.6, 8, 0xc8a26a, -3.4, 8.7, 3.6);
      kit.cyl(1.6, 1.6, 0.4, 8, 0xe8c561, -3.4, 12.1, 3.6);
      // The handbag beside her.
      kit.box(5, 4, 2.2, 0x2f5d62, 7.6, 6.1, -0.4);
      kit.add(
        new THREE.TorusGeometry(1.7, 0.2, 5, 12, Math.PI),
        0x24474b,
        new THREE.Matrix4().makeTranslation(7.6, 10, -0.4),
      );
    }),
  );
}

/** A burst sack of wheat lying on its side, its grain poured out in a heap. */
export function sack(kit: Kit): void {
  const { x, z } = SITES.sack;
  kit.named('sack', () => {
    blob(kit, [5.2, 3.6, 3.8], 0xcaa873, [x - 3.2, 3, z], [0, 0, 0.12], [12, 9]);
    blob(kit, [1.3, 1.5, 1.6], 0xb8945f, [x - 8.2, 2.8, z], [0, 0, 0.2]);
    kit.add(
      new THREE.CylinderGeometry(3.3, 2.7, 2.6, 12, 1, true).rotateZ(-Math.PI / 2),
      0xb8945f,
      new THREE.Matrix4().makeTranslation(x + 1.6, 2.8, z),
    );
    kit.add(
      new THREE.ConeGeometry(5.6, 3.4, 14).translate(0, 1.7, 0),
      0xe6bb58,
      new THREE.Matrix4().makeTranslation(x + 4.4, -0.35, z),
    );
    blob(kit, [2.6, 2.3, 2.5], 0xe6bb58, [x + 2.2, 2.7, z], [0, 0, 0], [10, 7]);
    // An ear of wheat printed on the sack.
    kit.detail(() => {
      for (let k = 0; k < 7; k++)
        blob(
          kit,
          [0.55, 0.2, 0.28],
          0x6a7f3a,
          [x - 5.6 + k * 0.7, 6.25 - Math.abs(k - 3) * 0.05, z + (k % 2 ? 0.45 : -0.45)],
          [0, k % 2 ? -0.5 : 0.5, 0],
          [6, 4],
        );
    });
  });
}

/** Do not feed the pigeons: a sign that nobody has ever read. */
export function sign(kit: Kit, x: number, z: number, yaw: number): void {
  kit.named('sign', () =>
    kit.at(x, -0.3, z, yaw, () => {
      kit.cyl(0.4, 0.4, 13, 7, 0x9aa0a6, 0, 0, -0.5);
      const disc = (r: number, hex: number, dz: number) =>
        kit.add(
          new THREE.CylinderGeometry(r, r, 0.3, 28).rotateX(Math.PI / 2),
          hex,
          new THREE.Matrix4().makeTranslation(0, 14.5, dz),
        );
      disc(4.6, 0xd63a34, 0);
      disc(3.7, 0xffffff, 0.12);
      const bird: Outline = [
        [-2.6, -0.5],
        [-1, 0.1],
        [0.3, 1.1],
        [0.9, 2.1],
        [1.6, 2.2],
        [2.3, 1.7],
        [1.8, 1.5],
        [1.7, 0.2],
        [0.8, -0.9],
        [0.3, -1],
        [0.3, -1.9],
        [0, -1.9],
        [0, -1],
        [-1, -0.9],
      ];
      kit.slab(bird, 0.2, 0x2b2b2e, 0, 14.5, 0.3);
      kit.add(
        new THREE.BoxGeometry(7.8, 0.85, 0.24).rotateZ(-Math.PI / 4),
        0xd63a34,
        new THREE.Matrix4().makeTranslation(0, 14.5, 0.36),
      );
    }),
  );
}

/** Things people drop on squares. */
export function litter(kit: Kit, clear: (x: number, z: number) => number): void {
  const rnd = mulberry32(404);
  kit.named('litter', () => {
    const at = (x: number, z: number, fn: () => void) => {
      if (clear(x, z) > 4) kit.at(x, -0.3, z, rnd() * 6, fn);
    };
    // A slice of bread with a bite out of it.
    const slice: Outline = [
      [-4, -4],
      [4, -4],
      [4, 1.2],
      [2.6, 1.6],
      [2.4, 2.8],
      [1, 3],
      [0.8, 4.4],
      [-2.6, 4.6],
      [-4.6, 3.4],
      [-4.4, 1.6],
    ];
    const lying = (hex: number, y: number, k: number, depth: number) =>
      kit.add(
        new THREE.ExtrudeGeometry(
          new THREE.Shape(slice.map(([a, b]) => new THREE.Vector2(a * k, b * k))),
          { depth, bevelEnabled: false },
        ).rotateX(-Math.PI / 2),
        hex,
        new THREE.Matrix4().makeTranslation(0, y, 0),
      );
    for (const [x, z] of [
      [60, 66],
      [-6, -44],
      [150, 86],
    ])
      at(x, z, () => {
        lying(0xb5763a, 0, 1, 1.1);
        lying(0xf3dfb4, 0.08, 0.88, 1.15);
      });
    // Coins, a button, a cork, chips with their wooden fork.
    for (const [x, z, r, hex] of [
      [18, 72, 2.3, 0xd2d4d6],
      [70, 8, 2.1, 0xd9a857],
      [-112, 110, 2.4, 0xd2d4d6],
      [152, 34, 1.9, 0xd9a857],
    ])
      at(x, z, () => {
        kit.cyl(r, r, 0.3, 22, hex);
        kit.cyl(r * 0.82, r * 0.82, 0.36, 22, new THREE.Color(hex).multiplyScalar(0.88).getHex());
        kit.cyl(r * 0.4, r * 0.4, 0.42, 5, hex);
      });
    at(62, -28, () => {
      kit.cyl(2.6, 2.6, 0.7, 18, 0x3f7fc4);
      for (const s of [-0.8, 0.8])
        for (const q of [-0.8, 0.8]) kit.cyl(0.4, 0.4, 0.74, 8, 0x1d2c3c, s, 0, q);
    });
    at(-20, 112, () => {
      for (let k = 0; k < 9; k++)
        kit.at((rnd() - 0.5) * 9, 0.1 + (k % 3) * 0.5, (rnd() - 0.5) * 8, rnd() * 3, () =>
          kit.box(6.5, 0.9, 0.9, k % 3 ? 0xf2c34c : 0xe8b03a),
        );
    });
  });
}

/** Dandelions, clocks and grass growing out of the joints: trees, to a pigeon. */
export function weeds(kit: Kit, clear: (x: number, z: number) => number): void {
  const rnd = mulberry32(55);
  kit.named('weeds', () => {
    for (let k = 0, guard = 0; k < 64 && guard < 900; guard++) {
      const x = -190 + rnd() * 395;
      const z = -165 + rnd() * 340;
      const gap = clear(x, z);
      if (gap < 4.5 || Object.values(SITES).some((s) => Math.hypot(x - s.x, z - s.z) < s.r + 4))
        continue;
      if (Math.hypot(x - NEST.cx, z - NEST.cz) < NEST.r + 6) continue;
      k++;
      const green = [0x5c9440, 0x6fa84a, 0x4d8238][k % 3];
      for (let q = 0; q < 6; q++) {
        const a = (q / 6) * Math.PI * 2 + rnd();
        const r = 1.6 + rnd() * 1.8;
        const tip = { x: x + Math.cos(a) * r, y: 0.5 + rnd() * 2.4, z: z + Math.sin(a) * r };
        stick(kit, { x, y: GROUND, z }, tip, 0.34, green, 3);
      }
      if (k % 3 === 0) continue;
      const h = 4 + rnd() * 3.5;
      const top = { x: x + rnd() - 0.5, y: h, z: z + rnd() - 0.5 };
      stick(kit, { x, y: GROUND, z }, top, 0.16, 0x7fa85a);
      if (k % 3 === 1) kit.cyl(1.3, 0.5, 0.7, 9, 0xffd02e, top.x, h - 0.2, top.z);
      else blob(kit, [1.1, 1.1, 1.1], 0xf4f4ee, [top.x, h + 0.7, top.z], [0, 0, 0], [7, 5]);
    }
  });
}

/** A ginger cat who has climbed up for the view (and has been told that it is only looking). */
export function cat(kit: Kit): void {
  const fur = 0xe08a3c;
  const dark = 0xb9652a;
  const cream = 0xf8e2c4;
  // Lying like a loaf, looking along +z.
  blob(kit, [4.2, 3.6, 7], fur, [0, 3.5, 0]);
  for (let k = 0; k < 4; k++)
    blob(kit, [4.15, 3.65, 0.5], dark, [0, 3.65, -4 + k * 2], [0, 0, 0], [12, 7]);
  blob(kit, [2.7, 2.6, 1.6], cream, [0, 3.1, 5.8]);
  for (const s of [-1, 1]) blob(kit, [1.1, 0.9, 2.2], cream, [s * 1.6, 0.9, 7.2]);
}

/** The cat's head, with its neck at the origin (it turns to watch the karts). */
export function catHead(kit: Kit): void {
  const fur = 0xe08a3c;
  blob(kit, [3, 2.6, 2.6], fur, [0, 1.6, 0.8], [0, 0, 0], [12, 9]);
  blob(kit, [1.5, 1, 1], 0xf8e2c4, [0, 0.8, 2.9]);
  blob(kit, [0.4, 0.28, 0.3], 0xd9727a, [0, 1.3, 3.8], [0, 0, 0], [6, 5]);
  for (const s of [-1, 1]) {
    kit.add(
      new THREE.ConeGeometry(1.1, 2.4, 4),
      fur,
      new THREE.Matrix4()
        .makeTranslation(s * 1.9, 4.4, 0.6)
        .multiply(new THREE.Matrix4().makeRotationZ(-s * 0.25)),
    );
    blob(kit, [0.62, 0.7, 0.35], 0xb7e05a, [s * 1.2, 2.2, 3.05], [0, s * 0.35, 0], [8, 6]);
    blob(kit, [0.17, 0.6, 0.3], 0x16130f, [s * 1.22, 2.2, 3.25], [0, s * 0.35, 0], [6, 6]);
    for (const k of [-0.2, 0.15])
      stick(
        kit,
        { x: s * 1.2, y: 0.9, z: 3.3 },
        { x: s * 4.6, y: 0.9 + k * 4, z: 3 },
        0.05,
        0xffffff,
        3,
      );
  }
}
