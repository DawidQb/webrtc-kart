import * as THREE from 'three';
import { Kit } from '../tracks/kit';
import type { DriverId } from './drivers';

type V3 = [number, number, number];

const SKIN = 0xf2c199;
const INK = 0x1b1b22;
const WHITE = 0xf5f3ea;
const GOLD = 0xe3b23c;
const STEEL = 0xb4bec8;
const WOOD = 0x8a5a33;

/** Centre of the head. */
const HEAD: V3 = [0, 1.5, -0.15];
const HEAD_R = 0.32;
/** Where the cargo stands: the top of the rear spoiler, in full view of the chase camera. */
const SHELF_Y = 0.99;
const SHELF_Z = -1.15;

/**
 * Builds a driver out of simple solids, all merged into one mesh. Same axes as the kart: +z is
 * forward, +x is the driver's left. Unlike in a plain Kit, solids are placed by their centre.
 */
class Figure {
  readonly solid = new Kit();
  /** Parts that shine by themselves. */
  readonly glow = new Kit();
  private kit = this.solid;

  glowing(fn: () => void): void {
    this.kit = this.glow;
    fn();
    this.kit = this.solid;
  }

  put(g: THREE.BufferGeometry, hex: number, at: V3, rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot, 'YXZ'));
    this.kit.add(
      g,
      hex,
      new THREE.Matrix4().compose(new THREE.Vector3(...at), q, new THREE.Vector3(...scale)),
    );
  }

  ball(r: number, hex: number, at: V3, scale?: V3, detail = 1): void {
    this.put(new THREE.IcosahedronGeometry(r, detail), hex, at, undefined, scale);
  }

  box(size: V3, hex: number, at: V3, rot?: V3): void {
    this.put(new THREE.BoxGeometry(...size), hex, at, rot);
  }

  /** A cylinder or (rTop = 0) cone. */
  cone(rTop: number, rBot: number, h: number, hex: number, at: V3, rot?: V3, seg = 10): void {
    this.put(new THREE.CylinderGeometry(rTop, rBot, h, seg), hex, at, rot);
  }

  ring(r: number, tube: number, hex: number, at: V3, rot?: V3, scale?: V3): void {
    this.put(new THREE.TorusGeometry(r, tube, 5, 16), hex, at, rot, scale);
  }

  /** The upper part of a sphere, down to `theta` (radians from the top). */
  dome(r: number, theta: number, hex: number, at: V3, rot?: V3, scale?: V3): void {
    const profile: THREE.Vector2[] = [];
    // A shell with some thickness, so that it is not see-through from below.
    for (let i = 0; i <= 5; i++) {
      const a = (i / 5) * theta;
      profile.push(new THREE.Vector2(Math.sin(a) * r, Math.cos(a) * r));
    }
    for (let i = 5; i >= 0; i--) {
      const a = (i / 5) * theta;
      profile.push(new THREE.Vector2(Math.sin(a) * r * 0.9, Math.cos(a) * r * 0.9));
    }
    this.put(new THREE.LatheGeometry(profile.reverse(), 12), hex, at, rot, scale);
  }

  /** A straight rod between two points, tapering from rA to rB. */
  rod(a: V3, b: V3, rA: number, hex: number, rB = rA, seg = 6): void {
    const from = new THREE.Vector3(...a);
    const d = new THREE.Vector3(...b).sub(from);
    const g = new THREE.CylinderGeometry(rB, rA, d.length(), seg).translate(0, d.length() / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    this.kit.add(g, hex, new THREE.Matrix4().compose(from, q, new THREE.Vector3(1, 1, 1)));
  }

  /** A bent rod through several points, tapering from rA to rB. */
  hose(points: V3[], rA: number, hex: number, rB = rA): void {
    const n = points.length - 1;
    const r = (i: number) => rA + ((rB - rA) * i) / n;
    for (let i = 0; i < n; i++) {
      this.rod(points[i], points[i + 1], r(i), hex, r(i + 1));
      if (i) this.ball(r(i), hex, points[i], undefined, 0);
    }
  }

  // -------------------------------------------------------------- body parts

  /**
   * Torso, legs (if any) and arms on the steering wheel. `right` lifts the right hand to a
   * point.
   */
  body(c: { coat: number; legs?: number; sleeves?: number; hands?: number; right?: V3 }): void {
    const { coat, legs, sleeves = coat, hands = SKIN } = c;
    this.put(
      new THREE.CylinderGeometry(0.27, 0.32, 0.62, 10),
      coat,
      [0, 0.87, -0.2],
      undefined,
      [1.1, 1, 0.78],
    );
    for (const s of [1, -1]) {
      if (legs !== undefined)
        this.rod([s * 0.15, 0.62, -0.1], [s * 0.2, 0.64, 0.45], 0.12, legs, 0.09);
      const shoulder: V3 = [s * 0.31, 1.08, -0.18];
      const hand: V3 = s < 0 && c.right ? c.right : [s * 0.18, 0.92, 0.33];
      const elbow: V3 =
        s < 0 && c.right
          ? [(shoulder[0] + hand[0]) / 2 - 0.08, (shoulder[1] + hand[1]) / 2 - 0.06, hand[2] - 0.1]
          : [s * 0.42, 0.86, 0.06];
      this.ball(0.125, sleeves, shoulder);
      this.hose([shoulder, elbow, hand], 0.105, sleeves, 0.075);
      this.ball(0.085, hands, hand);
    }
  }

  /** Neck, head, ears, eyes and nose. */
  head(skin = SKIN, nose = 0.055): void {
    const [x, y, z] = HEAD;
    this.cone(0.11, 0.13, 0.16, skin, [0, 1.21, -0.18]);
    this.ball(HEAD_R, skin, HEAD, [0.95, 1.04, 0.96], 2);
    for (const s of [1, -1]) this.ball(0.06, skin, [s * 0.31, y - 0.02, z], [0.5, 1, 0.8]);
    this.eyes();
    this.ball(nose, skin, [x, y - 0.04, z + HEAD_R], [0.8, 1, 1.2]);
  }

  eyes(hex = INK, r = 0.042, spread = 0.115): void {
    for (const s of [1, -1]) {
      this.ball(r, hex, [s * spread, HEAD[1] + 0.05, HEAD[2] + 0.285], [0.9, 1.2, 0.5]);
    }
  }

  brows(hex: number, tilt = 0): void {
    for (const s of [1, -1]) {
      this.box(
        [0.13, 0.03, 0.04],
        hex,
        [s * 0.12, HEAD[1] + 0.13, HEAD[2] + 0.29],
        [0, s * 0.35, s * tilt],
      );
    }
  }

  moustache(hex: number, len = 0.15, droop = 0.05): void {
    const [, y, z] = HEAD;
    for (const s of [1, -1]) {
      this.rod([0, y - 0.1, z + 0.325], [s * len, y - 0.1 - droop, z + 0.27], 0.04, hex, 0.015);
    }
  }

  /** A beard hanging `len` below the chin. */
  beard(hex: number, len: number, width = 0.24): void {
    const [, y, z] = HEAD;
    this.put(
      new THREE.SphereGeometry(0.29, 10, 5, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
      hex,
      [0, y - 0.08, z + 0.055],
      undefined,
      [width / 0.24, 0.95, 1],
    );
    this.cone(width, 0.03, len, hex, [0, y - 0.24 - len / 2, z + 0.16], [-0.12, 0, 0], 8);
  }

  /** Short hair: a cap that leaves the face free. */
  hair(hex: number, r = HEAD_R + 0.03, back = 0.45): void {
    this.dome(r, Math.PI * 0.5, hex, [0, HEAD[1] + 0.03, HEAD[2] - 0.02], [-back, 0, 0]);
  }

  /** Buttons down the front. */
  buttons(hex: number, n = 3): void {
    for (let i = 0; i < n; i++) this.ball(0.028, hex, [0, 1.08 - i * 0.13, 0.03 + i * 0.012]);
  }
}

const MODELS: Record<DriverId, (f: Figure) => void> = {
  /** Winged hussar: steel, crimson, a leopard skin and two feathered wings. */
  hussar(f) {
    f.body({ coat: STEEL, legs: 0xa3212b, sleeves: 0xa3212b, hands: 0x6d4a2f });
    f.head();
    f.brows(0x4a2f1c, 0.2);
    f.moustache(0x4a2f1c, 0.24, 0.09);
    // Cuirass: gold edges and a cross.
    f.ring(0.29, 0.03, GOLD, [0, 1.17, -0.2], [Math.PI / 2, 0, 0], [1.1, 0.8, 1]);
    f.box([0.04, 0.18, 0.03], GOLD, [0, 0.98, 0.05]);
    f.box([0.13, 0.04, 0.03], GOLD, [0, 1.01, 0.05]);
    // Szyszak helmet: ribbed bowl, brim, nose guard, cheek pieces, neck guard.
    f.dome(0.36, Math.PI * 0.5, STEEL, [0, 1.56, -0.16]);
    f.cone(0.37, 0.38, 0.05, GOLD, [0, 1.57, -0.16], undefined, 12);
    f.box([0.035, 0.12, 0.62], GOLD, [0, 1.9, -0.16]);
    f.cone(0, 0.05, 0.16, GOLD, [0, 2.02, -0.16]);
    f.box([0.42, 0.03, 0.16], STEEL, [0, 1.6, 0.24], [0.25, 0, 0]);
    f.box([0.035, 0.26, 0.03], GOLD, [0, 1.52, 0.24]);
    for (const s of [1, -1]) f.box([0.04, 0.26, 0.18], STEEL, [s * 0.32, 1.42, -0.06]);
    for (let i = 0; i < 3; i++)
      f.box(
        [0.44 - i * 0.03, 0.09, 0.05],
        STEEL,
        [0, 1.45 - i * 0.075, -0.49 - i * 0.03],
        [0.35, 0, 0],
      );
    // Leopard skin over the shoulders.
    f.box([0.74, 0.05, 0.36], 0xe2a13f, [0, 1.19, -0.27], [-0.1, 0, 0]);
    f.box([0.62, 0.4, 0.05], 0xe2a13f, [0, 1.0, -0.47], [0.08, 0, 0]);
    for (const [x, y] of [
      [-0.2, 1.1],
      [0.05, 1.12],
      [0.22, 1.02],
      [-0.08, 0.98],
      [-0.24, 0.92],
      [0.14, 0.88],
    ])
      f.ball(0.035, 0x3b2414, [x, y, -0.5], [1, 1, 0.5], 0);
    // Wings: curved frames set with feathers.
    for (const s of [1, -1]) {
      const at = (t: number): V3 => [
        s * (0.27 + 0.16 * t),
        0.75 + 1.5 * t,
        -0.56 - 0.16 * Math.sin(Math.PI * t) + 0.3 * t ** 3,
      ];
      const pts = Array.from({ length: 9 }, (_, i) => at(i / 8));
      f.hose(pts, 0.035, 0x9c2027, 0.025);
      for (let i = 0; i < 14; i++) {
        const t = 0.08 + (i / 13) * 0.92;
        const [x, y, z] = at(t);
        const len = 0.3 + 0.12 * Math.sin(Math.PI * t);
        const out = s * 0.95;
        const lift = t * 0.95 - 0.1;
        const reach = (len / 2) * Math.cos(lift);
        f.box(
          [0.025, 0.115, len],
          i % 2 ? WHITE : 0xd9d5c8,
          [x + Math.sin(out) * reach, y + Math.sin(lift) * (len / 2), z - Math.cos(out) * reach],
          [lift, -out, 0],
        );
      }
    }
  },

  /** Copernicus: the bobbed hair and red coat of the Toruń portrait; the Sun in the middle. */
  copernicus(f) {
    const hair = 0x2e211b;
    f.body({ coat: 0xa82c2c, legs: 0x3a2320 });
    f.head(SKIN, 0.065);
    f.brows(hair);
    f.box([0.1, 0.5, 0.04], 0x2a1a17, [0, 0.95, 0.045], [-0.06, 0, 0]);
    f.ring(0.17, 0.05, 0x5b2320, [0, 1.17, -0.18], [Math.PI / 2, 0, 0]);
    f.hair(hair, 0.36, 0.3);
    // The bob: hair down to the jaw at the sides and the back.
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (1.02 + (i / 8) * 0.96);
      f.box(
        [0.16, 0.42, 0.1],
        hair,
        [Math.cos(a) * 0.32, 1.39, -0.13 + Math.sin(a) * 0.32],
        [0, Math.PI / 2 - a, 0],
      );
    }
    f.box([0.44, 0.1, 0.06], hair, [0, 1.72, 0.1], [-0.35, 0, 0]);
    // Heliocentric model on the spoiler.
    const y = SHELF_Y + 0.55;
    f.cone(0.05, 0.12, 0.1, GOLD, [0, SHELF_Y + 0.03, SHELF_Z]);
    f.rod([0, SHELF_Y, SHELF_Z], [0, y, SHELF_Z], 0.025, GOLD);
    f.glowing(() => f.ball(0.14, 0xffc928, [0, y, SHELF_Z]));
    const planets: [number, number, number, number][] = [
      [0.27, 0.6, 0.045, 0xc97b4a],
      [0.42, 2.6, 0.07, 0x2f7fd6],
      [0.58, 4.4, 0.085, 0xc9a06a],
    ];
    for (const [r, a, size, hex] of planets) {
      const tilt = 0.45;
      f.ring(r, 0.014, GOLD, [0, y, SHELF_Z], [Math.PI / 2 - tilt, 0, 0]);
      const [px, pz] = [Math.cos(a) * r, Math.sin(a) * r];
      f.ball(size, hex, [px, y + pz * Math.sin(tilt), SHELF_Z + pz * Math.cos(tilt)]);
    }
  },

  /** Marie Skłodowska-Curie: a plain black dress, hair pinned up, and glowing radium. */
  curie(f) {
    const hair = 0x8d7a66;
    f.body({ coat: 0x2b2b36, legs: 0x2b2b36 });
    f.head(0xf6cfae, 0.05);
    f.brows(0x6d5c4b);
    f.ring(0.12, 0.035, 0xe9e4da, [0, 1.24, -0.18], [Math.PI / 2, 0, 0]);
    f.ball(0.045, GOLD, [0, 1.17, -0.01]);
    f.hair(hair, 0.36, 0.5);
    f.ball(0.17, hair, [0, 1.86, -0.22], [1.1, 0.8, 1.1]);
    for (const s of [1, -1]) f.ball(0.14, hair, [s * 0.25, 1.67, -0.05], [0.8, 0.9, 1]);
    f.ball(0.035, 0xc05a55, [0, 1.36, 0.145], [1.6, 0.6, 0.5]);
    // Laboratory on the spoiler: a flask of radium between two test tubes.
    f.box([1.0, 0.05, 0.3], WOOD, [0, SHELF_Y + 0.02, SHELF_Z]);
    f.glowing(() => {
      f.cone(0.1, 0.23, 0.3, 0x7dff9a, [0, SHELF_Y + 0.2, SHELF_Z]);
      f.cone(0.055, 0.055, 0.22, 0x63d8ff, [0.38, SHELF_Y + 0.17, SHELF_Z]);
      f.cone(0.055, 0.055, 0.28, 0xb6ff5e, [-0.38, SHELF_Y + 0.2, SHELF_Z]);
    });
    const glass = 0xdff1f3;
    f.cone(0.065, 0.1, 0.24, glass, [0, SHELF_Y + 0.46, SHELF_Z]);
    f.ring(0.075, 0.02, glass, [0, SHELF_Y + 0.58, SHELF_Z], [Math.PI / 2, 0, 0]);
    f.cone(0.055, 0.055, 0.2, glass, [0.38, SHELF_Y + 0.37, SHELF_Z]);
    f.cone(0.055, 0.055, 0.14, glass, [-0.38, SHELF_Y + 0.4, SHELF_Z]);
  },

  /** Chopin: tailcoat, white cravat, wavy hair, and his grand piano along for the ride. */
  chopin(f) {
    const hair = 0x5a3a22;
    f.body({ coat: 0x20263d, legs: 0x55545c });
    f.head(0xf7d3b6, 0.075);
    f.brows(hair, -0.08);
    f.box([0.2, 0.42, 0.04], WHITE, [0, 1.0, 0.03], [-0.05, 0, 0]);
    for (const s of [1, -1]) {
      f.box([0.1, 0.44, 0.05], 0x161b2e, [s * 0.13, 1.0, 0.045], [-0.05, 0, s * 0.18]);
      f.box([0.13, 0.1, 0.06], WHITE, [s * 0.07, 1.2, 0.04], [0, 0, s * 0.4]);
    }
    f.hair(hair, 0.36, 0.42);
    // Waves brushed to one side and down over the collar.
    for (const [x, y, z, r] of [
      [0.12, 1.79, 0.02, 0.15],
      [-0.1, 1.8, -0.02, 0.14],
      [0.26, 1.69, -0.02, 0.13],
      [-0.26, 1.67, -0.06, 0.12],
      [0.31, 1.5, -0.14, 0.12],
      [-0.31, 1.5, -0.14, 0.12],
      [0.24, 1.36, -0.32, 0.14],
      [-0.24, 1.36, -0.32, 0.14],
      [0, 1.36, -0.42, 0.16],
    ])
      f.ball(r, hair, [x, y, z]);
    // The piano: keyboard to the back, lid propped open.
    f.box([1.4, 0.1, 0.42], INK, [0, SHELF_Y + 0.04, SHELF_Z]);
    for (let i = 0; i < 14; i++)
      f.box([0.082, 0.05, 0.2], WHITE, [-0.585 + i * 0.09, SHELF_Y + 0.1, SHELF_Z - 0.13]);
    for (let i = 0; i < 13; i++)
      if (![2, 6, 9].includes(i))
        f.box([0.045, 0.05, 0.12], INK, [-0.54 + i * 0.09, SHELF_Y + 0.14, SHELF_Z - 0.09]);
    f.box([1.4, 0.24, 0.1], INK, [0, SHELF_Y + 0.18, SHELF_Z + 0.08]);
    f.box([0.5, 0.26, 0.02], WHITE, [0, SHELF_Y + 0.42, SHELF_Z + 0.05], [0.15, 0, 0]);
    for (let i = 0; i < 4; i++)
      f.box(
        [0.4, 0.015, 0.02],
        INK,
        [0, SHELF_Y + 0.34 + i * 0.05, SHELF_Z + 0.027 + i * 0.008],
        [0.15, 0, 0],
      );
  },

  /** The Wawel dragon. */
  dragon(f) {
    const [skin, belly, spike] = [0x4f9d3a, 0xe9dc8f, 0xe06a2c];
    f.body({ coat: skin, legs: skin, hands: skin });
    f.ball(0.27, belly, [0, 0.9, -0.08], [0.85, 1.1, 0.75]);
    f.cone(0.15, 0.19, 0.2, skin, [0, 1.21, -0.18]);
    f.ball(HEAD_R, skin, [0, 1.52, -0.17], [1, 0.95, 1], 2);
    // Snout, nostrils, teeth.
    f.ball(0.23, skin, [0, 1.42, 0.17], [1, 0.72, 1.25]);
    f.ball(0.2, belly, [0, 1.35, 0.16], [0.95, 0.55, 1.2]);
    for (const s of [1, -1]) {
      f.ball(0.04, 0x2b5a20, [s * 0.09, 1.53, 0.4], undefined, 0);
      f.cone(0.03, 0, 0.09, WHITE, [s * 0.12, 1.33, 0.36], undefined, 5);
      f.ball(0.105, WHITE, [s * 0.15, 1.7, 0.03]);
      f.ball(0.052, INK, [s * 0.155, 1.71, 0.115], [0.7, 1.3, 0.6]);
      f.hose(
        [
          [s * 0.16, 1.76, -0.24],
          [s * 0.23, 1.94, -0.32],
          [s * 0.2, 2.1, -0.28],
        ],
        0.06,
        belly,
        0.015,
      );
      // Wings.
      const root: V3 = [s * 0.18, 1.05, -0.45];
      const tips: V3[] = [
        [s * 0.6, 1.85, -0.72],
        [s * 0.95, 1.5, -0.86],
        [s * 0.88, 1.08, -0.86],
        [s * 0.5, 0.88, -0.7],
      ];
      for (const t of tips) f.rod(root, t, 0.035, skin, 0.02);
      for (let i = 0; i < 3; i++) f.put(sheet(root, tips[i], tips[i + 1]), spike, [0, 0, 0]);
    }
    // Spikes from the forehead down the back, then the tail over the spoiler.
    for (const [y, z, a] of [
      [1.88, -0.12, 0],
      [1.82, -0.34, -0.6],
      [1.64, -0.49, -1.2],
      [1.4, -0.5, -1.6],
      [1.16, -0.52, -1.7],
    ])
      f.cone(0, 0.075, 0.2, spike, [0, y, z], [a, 0, 0], 4);
    const tail: V3[] = [
      [0, 0.85, -0.45],
      [0.05, 0.98, -0.8],
      [0.18, 1.08, -1.15],
      [0.32, 1.28, -1.42],
      [0.28, 1.52, -1.5],
    ];
    f.hose(tail, 0.17, skin, 0.05);
    f.cone(0, 0.13, 0.26, spike, [0.25, 1.68, -1.51], [0, 0, 0.12], 4);
  },

  /** The Mermaid of Warsaw's coat of arms, sword raised. */
  mermaid(f) {
    const [hair, scales, fin] = [0xc98a3a, 0x1f8a8c, 0x49c5b1];
    const hand: V3 = [-0.6, 1.42, 0.02];
    f.body({ coat: scales, sleeves: fin, right: hand });
    f.head(0xf6cfae, 0.045);
    f.brows(0x8a5a22);
    f.ball(0.035, 0xc9504e, [0, 1.36, 0.145], [1.6, 0.6, 0.5]);
    // Long hair.
    f.hair(hair, 0.365, 0.45);
    for (const s of [1, -1])
      f.hose(
        [
          [s * 0.28, 1.6, -0.2],
          [s * 0.34, 1.35, -0.25],
          [s * 0.3, 1.1, -0.34],
          [s * 0.33, 0.88, -0.42],
        ],
        0.11,
        hair,
        0.05,
      );
    f.ball(0.3, hair, [0, 1.28, -0.38], [1, 1.35, 0.5]);
    // Sword.
    f.rod([hand[0], hand[1] - 0.14, hand[2]], [hand[0], hand[1] + 0.12, hand[2]], 0.035, WOOD);
    f.ball(0.05, GOLD, [hand[0], hand[1] - 0.17, hand[2]]);
    f.box([0.32, 0.05, 0.07], GOLD, [hand[0], hand[1] + 0.13, hand[2]]);
    f.box([0.09, 0.72, 0.025], 0xdfe7ee, [hand[0], hand[1] + 0.5, hand[2]]);
    f.cone(0, 0.0636, 0.12, 0xdfe7ee, [hand[0], hand[1] + 0.92, hand[2]], [0, Math.PI / 4, 0], 4);
    // Round shield on the left arm.
    f.put(
      new THREE.CylinderGeometry(0.3, 0.3, 0.05, 14),
      0xb3262e,
      [0.56, 1.0, 0.08],
      [0, -0.5, -Math.PI / 2],
    );
    f.ball(0.08, GOLD, [0.6, 1.0, 0.06]);
    f.ring(0.3, 0.03, GOLD, [0.56, 1.0, 0.08], [0, Math.PI / 2 - 0.5, 0]);
    // The tail lies across the lap, out to the right and up behind.
    const tail: V3[] = [
      [0.12, 0.66, -0.02],
      [-0.28, 0.74, 0.12],
      [-0.66, 0.86, -0.22],
      [-0.86, 1.02, -0.72],
      [-0.82, 1.24, -1.12],
      [-0.66, 1.44, -1.28],
    ];
    f.hose(tail, 0.2, scales, 0.07);
    for (const s of [1, -1]) f.ball(0.2, fin, [-0.58 + s * 0.15, 1.6, -1.32], [0.75, 1.15, 0.2]);
  },

  /** Neptune from the fountain in Gdańsk's Long Market. */
  neptune(f) {
    const [beard, cloth] = [0xcfe9e4, 0x1c6f8c];
    const hand: V3 = [-0.6, 1.2, 0.1];
    f.body({ coat: cloth, legs: 0x15536b, sleeves: SKIN, right: hand });
    f.head(SKIN, 0.065);
    f.brows(beard, 0.2);
    f.beard(beard, 0.4);
    f.moustache(beard, 0.2, 0.08);
    f.hair(beard, 0.36, 0.45);
    f.ball(0.3, beard, [0, 1.36, -0.32], [1.05, 1.1, 0.6]);
    // Seaweed sash and a shell clasp.
    f.box([0.1, 0.66, 0.05], 0x4fa05a, [0, 0.9, 0.05], [-0.06, 0, -0.85]);
    f.ball(0.07, 0xf2a08c, [0.24, 1.12, 0.03]);
    // Crown.
    f.ring(0.3, 0.045, GOLD, [0, 1.78, -0.2], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const at: V3 = [Math.cos(a) * 0.3, 1.88, -0.2 + Math.sin(a) * 0.3];
      f.cone(0, 0.065, 0.2, GOLD, at, undefined, 4);
      f.ball(0.035, i % 2 ? 0xd7413f : 0x3fb5c9, [at[0], 2.0, at[2]]);
    }
    // Trident.
    const [x, , z] = hand;
    f.rod([x, 0.45, z], [x, 2.0, z], 0.032, GOLD);
    f.box([0.4, 0.05, 0.05], GOLD, [x, 1.98, z]);
    for (const s of [-1, 0, 1]) {
      f.rod([x + s * 0.18, 1.97, z], [x + s * 0.18, 2.24, z], 0.026, GOLD);
      f.cone(0, 0.06, 0.13, GOLD, [x + s * 0.18, 2.3, z], undefined, 4);
    }
    // A fish came along.
    f.ball(0.2, 0xf08a3c, [0.1, SHELF_Y + 0.14, SHELF_Z], [1.5, 0.8, 0.6]);
    f.put(sheet([0.35, 0, 0], [0.62, 0.17, 0], [0.62, -0.17, 0]), 0xd86a22, [
      0,
      SHELF_Y + 0.14,
      SHELF_Z,
    ]);
    f.ball(0.035, INK, [-0.1, SHELF_Y + 0.2, SHELF_Z - 0.1]);
  },

  /** A billy goat of Poznań's town hall clock. It is always noon. */
  goat(f) {
    const [fur, shade, horn] = [0xf1ede2, 0xd8cfbd, 0x7d6a55];
    f.body({ coat: 0x2d5fa8, legs: fur, sleeves: fur, hands: 0x4a4038 });
    f.buttons(GOLD);
    f.ring(0.17, 0.05, 0xb3262e, [0, 1.18, -0.18], [Math.PI / 2, 0, 0]);
    f.cone(0.13, 0.16, 0.18, fur, [0, 1.24, -0.18]);
    f.ball(0.28, fur, [0, 1.54, -0.18], [0.95, 1.05, 1], 2);
    // Long muzzle, nose, beard.
    f.cone(0.13, 0.2, 0.36, fur, [0, 1.46, 0.12], [1.85, 0, 0], 8);
    f.ball(0.13, shade, [0, 1.41, 0.29], [1, 0.85, 0.7]);
    f.box([0.11, 0.05, 0.05], 0x5b4a44, [0, 1.46, 0.375]);
    f.cone(0.08, 0.01, 0.28, shade, [0, 1.17, 0.21], [-0.1, 0, 0], 6);
    for (const s of [1, -1]) {
      f.ball(0.05, INK, [s * 0.17, 1.62, 0.06], [0.7, 1.2, 0.8]);
      f.ball(0.13, fur, [s * 0.36, 1.58, -0.2], [1.3, 0.45, 0.6]);
      f.hose(
        [
          [s * 0.11, 1.76, -0.14],
          [s * 0.16, 2.0, -0.24],
          [s * 0.21, 2.12, -0.46],
          [s * 0.27, 2.04, -0.68],
        ],
        0.075,
        horn,
        0.02,
      );
    }
    f.ball(0.1, fur, [0, 1.82, -0.1], [1, 0.7, 1]);
    // The town hall clock.
    const at: V3 = [0, SHELF_Y + 0.36, SHELF_Z];
    f.box([0.5, 0.12, 0.2], 0x9b4a35, [0, SHELF_Y + 0.05, SHELF_Z]);
    f.put(new THREE.CylinderGeometry(0.33, 0.33, 0.12, 20), 0x26407a, at, [Math.PI / 2, 0, 0]);
    f.put(new THREE.CylinderGeometry(0.27, 0.27, 0.14, 20), WHITE, at, [Math.PI / 2, 0, 0]);
    f.ring(0.33, 0.03, GOLD, at);
    for (const side of [1, -1]) {
      const z = at[2] + side * 0.08;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        f.ball(0.018, INK, [Math.sin(a) * 0.22, at[1] + Math.cos(a) * 0.22, z], undefined, 0);
      }
      f.box([0.035, 0.13, 0.02], INK, [0, at[1] + 0.06, z]);
      f.box([0.018, 0.2, 0.02], INK, [0, at[1] + 0.1, z + side * 0.01]);
    }
  },

  /**
   * A Jukac, one of the New Year's revellers of Zabłocie in Żywiec: sheepskin mask, a tall
   * conical "ciaka" with a tissue-paper pompom, a fringed suit, a belt of bells and a whip.
   */
  jukac(f) {
    const bands = [0xd8302f, 0xf5c531, 0x2f9e52, 0x2d6fc4, 0xe8579a];
    const hand: V3 = [-0.6, 1.22, 0.06];
    f.body({ coat: 0x2d6fc4, legs: 0xd8302f, sleeves: 0x2f9e52, hands: 0x5b3b26, right: hand });
    // Rows of fringe.
    for (let row = 0; row < 3; row++) {
      const y = 1.1 - row * 0.15;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        f.box(
          [0.1, 0.12, 0.035],
          bands[(i + row * 2) % bands.length],
          [Math.cos(a) * (0.33 + row * 0.015), y, -0.2 + Math.sin(a) * (0.25 + row * 0.012)],
          [0, Math.PI / 2 - a, 0],
        );
      }
    }
    // Belt of bells.
    f.ring(0.34, 0.035, 0x4b2e1b, [0, 0.68, -0.2], [Math.PI / 2, 0, 0], [1.08, 0.82, 1]);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      f.ball(0.055, GOLD, [Math.cos(a) * 0.4, 0.67, -0.2 + Math.sin(a) * 0.31]);
    }
    // Mask: shaggy fleece with holes for the eyes and the mouth.
    f.ball(0.34, 0xd9c7a0, HEAD, [1, 1.08, 1], 2);
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4;
      const y = -0.9 + (i / 25) * 1.2;
      const r = Math.sqrt(1 - Math.min(0.99, y * y)) * 0.33;
      const p: V3 = [Math.cos(a) * r, HEAD[1] + y * 0.36, HEAD[2] + Math.sin(a) * r];
      const face = p[2] > HEAD[2] + 0.12 && Math.abs(p[0]) < 0.24 && y > -0.62;
      if (!face) f.ball(0.09, [0xc2ab80, 0xe6d8b8, 0xa98f68][i % 3], p, undefined, 0);
    }
    f.eyes(INK, 0.07, 0.125);
    f.ball(0.07, INK, [0, HEAD[1] - 0.14, HEAD[2] + 0.3], [1.5, 0.7, 0.5]);
    f.cone(0.02, 0.05, 0.16, 0xc7a77a, [0, HEAD[1] - 0.02, HEAD[2] + 0.37], [1.2, 0, 0], 5);
    // The ciaka.
    const h = 0.62;
    const [base, r0] = [1.7, 0.33];
    for (let i = 0; i < 5; i++) {
      const r = (k: number) => r0 * (1 - (k / 5) * 0.85);
      f.cone(r(i + 1), r(i), h / 5, bands[i], [0, base + (h / 5) * (i + 0.5), -0.17]);
    }
    f.ring(0.33, 0.05, 0xf3ead6, [0, base, -0.17], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const y = -1 + (i / 8) * 2;
      const r = Math.sqrt(1 - y * y) * 0.09;
      f.ball(0.07, i % 2 ? 0xe8579a : WHITE, [
        Math.cos(a) * r,
        base + h + 0.07 + y * 0.08,
        -0.17 + Math.sin(a) * r,
      ]);
    }
    // The whip: a wooden handle and the long lash flying behind.
    f.rod([hand[0], 1.02, 0.16], [hand[0] - 0.02, 1.58, -0.1], 0.035, WOOD);
    f.hose(
      [
        [hand[0] - 0.02, 1.57, -0.1],
        [-0.72, 1.86, -0.4],
        [-0.86, 1.8, -0.8],
        [-0.78, 1.45, -1.1],
        [-0.92, 1.22, -1.4],
        [-0.8, 1.3, -1.7],
      ],
      0.03,
      0x3a2618,
      0.012,
    );
  },

  /** Archduke Karl Stephan of Żywiec: an admiral's uniform, and a cask from the family brewery. */
  archduke(f) {
    const [navy, beard] = [0x1d2c54, 0x7a5a3c];
    f.body({ coat: navy, legs: navy, hands: WHITE });
    f.head(SKIN, 0.06);
    f.brows(beard);
    f.beard(beard, 0.14, 0.2);
    f.moustache(beard, 0.22, -0.02);
    f.hair(beard, 0.34, 0.6);
    f.ring(0.15, 0.045, GOLD, [0, 1.19, -0.18], [Math.PI / 2, 0, 0]);
    for (const s of [1, -1]) {
      // Double row of buttons, epaulettes, cuffs.
      for (let i = 0; i < 4; i++)
        f.ball(0.026, GOLD, [s * 0.1, 1.08 - i * 0.12, 0.035 + i * 0.012]);
      f.box([0.24, 0.05, 0.2], GOLD, [s * 0.34, 1.21, -0.18], [0, 0, -s * 0.2]);
      for (let i = 0; i < 4; i++)
        f.rod([s * 0.45, 1.18, -0.26 + i * 0.055], [s * 0.47, 1.08, -0.26 + i * 0.055], 0.02, GOLD);
      f.ball(0.09, GOLD, [s * 0.225, 0.905, 0.27], [1, 1, 0.6]);
    }
    // Sash in red and white.
    f.box([0.09, 0.6, 0.03], 0xb3262e, [0, 0.93, 0.05], [-0.06, 0, -0.75]);
    f.box([0.03, 0.6, 0.035], WHITE, [0, 0.93, 0.05], [-0.06, 0, -0.75]);
    // Naval cap.
    f.cone(0.33, 0.31, 0.12, navy, [0, 1.75, -0.17], [-0.08, 0, 0], 14);
    f.ring(0.325, 0.025, GOLD, [0, 1.74, -0.17], [Math.PI / 2 - 0.08, 0, 0]);
    f.cone(0.4, 0.35, 0.1, WHITE, [0, 1.85, -0.19], [-0.08, 0, 0], 14);
    f.box([0.42, 0.03, 0.2], INK, [0, 1.71, 0.2], [0.35, 0, 0]);
    f.ball(0.06, GOLD, [0, 1.8, 0.16], [1, 1.2, 0.5]);
    // The cask.
    const y = SHELF_Y + 0.29;
    const lying: V3 = [0, 0, Math.PI / 2];
    f.cone(0.29, 0.24, 0.36, 0xb07a42, [-0.18, y, SHELF_Z], lying, 12);
    f.cone(0.24, 0.29, 0.36, 0xb07a42, [0.18, y, SHELF_Z], lying, 12);
    for (const x of [-0.29, -0.13, 0.13, 0.29])
      f.ring(
        Math.abs(x) > 0.2 ? 0.262 : 0.284,
        0.018,
        0x4b4f55,
        [x, y, SHELF_Z],
        [0, Math.PI / 2, 0],
      );
    for (const s of [1, -1]) f.box([0.08, 0.12, 0.4], WOOD, [s * 0.24, SHELF_Y + 0.04, SHELF_Z]);
  },

  /** A witch of Łysa Góra, with her broom and cat. */
  witch(f) {
    const [cloth, hair, hat] = [0x5b2a86, 0xd9692b, 0x241a33];
    f.body({ coat: cloth, legs: hat });
    f.head(0xe6c79a, 0.05);
    f.brows(0x7a3a18, 0.35);
    f.cone(0.02, 0.065, 0.26, 0xe6c79a, [0, 1.45, 0.24], [1.95, 0, 0], 6);
    f.ball(0.025, 0x7b4a3a, [0.05, 1.45, 0.27]);
    f.cone(0.02, 0.08, 0.14, 0xe6c79a, [0, 1.24, 0.11], [2.3, 0, 0], 6);
    f.box([0.16, 0.025, 0.03], 0x7b2a3a, [0, 1.34, 0.155], [0, 0, 0.12]);
    // Shawl and a patch.
    f.cone(0.16, 0.38, 0.2, 0x3f8f4a, [0, 1.12, -0.2]);
    f.box([0.13, 0.13, 0.03], 0xd8a13a, [0.12, 0.84, 0.05], [0, 0.2, 0.2]);
    // Wild hair.
    f.hair(hair, 0.35, 0.5);
    for (const [x, y, z, a] of [
      [0.31, 1.42, -0.12, -0.5],
      [-0.31, 1.42, -0.12, 0.5],
      [0.27, 1.38, -0.32, -0.35],
      [-0.27, 1.38, -0.32, 0.35],
      [0.09, 1.34, -0.44, -0.1],
      [-0.09, 1.34, -0.44, 0.1],
    ])
      f.cone(0.12, 0.02, 0.5, hair, [x, y, z], [0, 0, -a], 5);
    // Crooked pointed hat.
    f.cone(0.56, 0.58, 0.04, hat, [0, 1.7, -0.18], [-0.12, 0, 0], 16);
    f.cone(0.21, 0.33, 0.28, hat, [0, 1.84, -0.2], [-0.12, 0, 0]);
    f.ring(0.31, 0.04, 0x3f8f4a, [0, 1.75, -0.19], [Math.PI / 2 - 0.12, 0, 0]);
    f.cone(0.11, 0.215, 0.26, hat, [0.03, 2.07, -0.27], [-0.4, 0, -0.15]);
    f.cone(0.01, 0.115, 0.26, hat, [0.13, 2.24, -0.42], [-0.9, 0, -0.7]);
    // Broom strapped across the back.
    f.rod([0.62, 1.62, -0.62], [-0.55, 0.92, -0.8], 0.032, WOOD);
    f.rod([-0.42, 1.0, -0.78], [-0.98, 0.66, -0.87], 0.07, 0xd2a24c, 0.2);
    f.ring(0.085, 0.03, 0x9c2027, [-0.5, 0.95, -0.79], [0, Math.PI / 2, 0.55]);
    // Black cat on the spoiler, looking back at whoever follows.
    const [cy, cz] = [SHELF_Y, SHELF_Z];
    f.ball(0.17, INK, [0.3, cy + 0.16, cz + 0.02], [0.9, 1.1, 1]);
    f.ball(0.13, INK, [0.3, cy + 0.41, cz - 0.05]);
    for (const s of [1, -1]) {
      f.cone(0, 0.05, 0.11, INK, [0.3 + s * 0.075, cy + 0.54, cz - 0.04], undefined, 4);
      f.glowing(() => f.ball(0.028, 0xd8ff4a, [0.3 + s * 0.05, cy + 0.43, cz - 0.165]));
    }
    f.hose(
      [
        [0.42, cy + 0.06, cz + 0.05],
        [0.6, cy + 0.12, cz],
        [0.66, cy + 0.32, cz],
        [0.6, cy + 0.44, cz],
      ],
      0.04,
      INK,
      0.03,
    );
  },

  /** Henryk Sienkiewicz: a goatee, a three-piece suit, the Trilogy and a quill. */
  sienkiewicz(f) {
    const grey = 0xb9b4ac;
    f.body({ coat: 0x4c4a52, legs: 0x3a3940 });
    f.head(SKIN, 0.06);
    f.brows(0x8f8a83);
    f.hair(grey, 0.35, 0.6);
    f.ball(0.13, grey, [0.08, 1.8, -0.1], [1.5, 0.7, 1.2]);
    f.moustache(grey, 0.2, 0.06);
    f.cone(0.1, 0.02, 0.26, grey, [0, 1.19, 0.12], [-0.1, 0, 0], 7);
    // Waistcoat, shirt, cravat, lapels, watch chain.
    f.box([0.24, 0.44, 0.04], 0x8c6b3f, [0, 0.96, 0.03], [-0.05, 0, 0]);
    f.box([0.16, 0.16, 0.05], WHITE, [0, 1.13, 0.025]);
    for (const s of [1, -1]) {
      f.box([0.1, 0.44, 0.06], 0x36343c, [s * 0.14, 0.99, 0.04], [-0.05, 0, s * 0.18]);
      f.box([0.11, 0.08, 0.05], 0x8e1f2d, [s * 0.055, 1.13, 0.065], [0, 0, s * 0.35]);
      // Pince-nez.
      f.ring(0.075, 0.012, GOLD, [s * 0.115, HEAD[1] + 0.045, HEAD[2] + 0.335]);
    }
    f.rod([-0.045, HEAD[1] + 0.06, 0.19], [0.045, HEAD[1] + 0.06, 0.19], 0.012, GOLD);
    f.rod([0.08, 0.9, 0.065], [-0.08, 0.86, 0.065], 0.014, GOLD);
    // The Trilogy, spines to the back, with inkwell and quill on top.
    const books: [number, number, number, number][] = [
      [0.95, 0.17, 0x9c2027, 0.04],
      [0.86, 0.2, 0x23498c, -0.08],
      [0.8, 0.13, 0x2f7a46, 0.1],
    ];
    let y = SHELF_Y;
    for (const [w, h, hex, turn] of books) {
      f.box([w, h, 0.42], hex, [0, y + h / 2, SHELF_Z], [0, turn, 0]);
      f.box([w - 0.06, h - 0.06, 0.43], WHITE, [0, y + h / 2, SHELF_Z + 0.02], [0, turn, 0]);
      for (const s of [1, -1])
        f.box(
          [0.05, h + 0.005, 0.425],
          GOLD,
          [s * w * 0.33, y + h / 2, SHELF_Z - 0.004],
          [0, turn, 0],
        );
      y += h;
    }
    f.cone(0.06, 0.1, 0.12, INK, [0.18, y + 0.06, SHELF_Z]);
    f.rod([0.18, y + 0.08, SHELF_Z], [0.36, y + 0.62, SHELF_Z - 0.06], 0.014, WHITE);
    f.put(
      new THREE.IcosahedronGeometry(0.2, 1),
      WHITE,
      [0.32, y + 0.42, SHELF_Z - 0.04],
      [0, 0, -0.32],
      [0.38, 1.25, 0.12],
    );
  },
};

/** A triangle visible from both sides. */
function sheet(a: V3, b: V3, c: V3): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...b], 3),
  );
  return g;
}

/** The driver, seated in kart space. The caller disposes `disposables`. */
export function buildDriver(id: DriverId): {
  object: THREE.Object3D;
  disposables: { dispose(): void }[];
} {
  const f = new Figure();
  MODELS[id](f);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const mesh = f.solid.build(material);
  mesh.name = `driver-${id}`;
  mesh.receiveShadow = false; // like the rest of the kart
  const disposables: { dispose(): void }[] = [material, mesh.geometry];
  if (!f.glow.empty) {
    const glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
    const glow = f.glow.build(glowMaterial);
    glow.castShadow = glow.receiveShadow = false;
    mesh.add(glow);
    disposables.push(glowMaterial, glow.geometry);
  }
  return { object: mesh, disposables };
}
