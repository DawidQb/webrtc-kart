import * as THREE from 'three';
import { ball, bar as limb, tube } from './corals';
import { halo } from './colony';
import { boulder } from './corals';
import { Living } from './water';

type P3 = [number, number, number];
const TAU = Math.PI * 2;

/** Something that lives here and moves by itself: `step` puts it where it is at `time`. */
export interface Creature {
  object: THREE.Object3D;
  /** Where it is at home (it is only moved and drawn when the camera is near). */
  home: { x: number; z: number };
  step(time: number, dt: number, near: number): void;
}

type Skin = THREE.Material;
const part = (skin: Skin, fn: (k: Living) => void): THREE.Mesh => {
  const k = new Living();
  k.round = 1.7;
  fn(k);
  const m = k.build(skin);
  m.castShadow = false;
  return m;
};

/** A path to swim along: at each moment a place; what swims looks where it goes. */
type Way = (t: number) => P3;
const follow = (o: THREE.Object3D, way: Way, t: number, bank = 0) => {
  const [a, b] = [way(t), way(t + 0.12)];
  o.position.set(...a);
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  o.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)) * 0.8, Math.atan2(dx, dz), bank, 'YXZ');
};

/** Round and round, high over the road. */
export const circle =
  (x: number, y: number, z: number, r: number, speed: number, phase = 0, squash = 1): Way =>
  (t) => {
    const a = phase + (t * speed) / r;
    return [x + Math.cos(a) * r, y + 1.4 * Math.sin(a * 2 + phase), z + Math.sin(a) * r * squash];
  };

export function turtle(skin: Skin, way: Way, home: Creature['home'], size = 1.7): Creature {
  const g = new THREE.Group();
  g.add(
    part(skin, (k) => {
      ball(k, 1, 0x5c6b34, [0, 0.12, 0], [0.95, 0.42, 1.2], 14);
      ball(k, 0.97, 0xe9dca6, [0, -0.02, 0], [0.92, 0.32, 1.18], 12);
      // The scutes of its shell.
      for (let i = 0; i < 5; i++)
        ball(
          k,
          0.24,
          0x93803d,
          [0, 0.47 - 0.05 * (i - 2) ** 2, (i - 2) * 0.42],
          [1.05, 0.34, 0.8],
          6,
        );
      for (const s of [1, -1])
        for (let i = 0; i < 4; i++)
          ball(k, 0.25, 0x7b8a3f, [s * 0.52, 0.33, (i - 1.5) * 0.47], [1, 0.34, 0.85], 6);
      ball(k, 0.32, 0x8a9a50, [0, 0.12, 1.45], [0.85, 0.8, 1.15], 9);
      limb(k, [0, 0.05, 1], [0, 0.1, 1.4], 0.26, 0.24, 0xb8b878, 7);
      for (const s of [1, -1]) ball(k, 0.07, 0x101010, [s * 0.23, 0.2, 1.58], [1, 1, 1], 6);
      for (const s of [1, -1])
        ball(k, 0.36, 0x7b8a4a, [s * 0.72, -0.05, -1.05], [0.6, 0.14, 1.15], 7);
    }),
  );
  const arms = [1, -1].map((s) => {
    const m = part(skin, (k) => ball(k, 1, 0x7b8a4a, [s * 0.75, 0, -0.18], [0.95, 0.09, 0.32], 9));
    m.position.set(s * 0.68, 0, 0.78);
    m.rotation.order = 'YZX';
    g.add(m);
    return { m, s };
  });
  g.scale.setScalar(size);
  return {
    object: g,
    home,
    step(t) {
      follow(g, way, t, 0.12 * Math.sin(t * 0.4));
      const beat = Math.sin(t * 1.9);
      for (const { m, s } of arms)
        m.rotation.set(0, s * (0.35 + 0.3 * Math.cos(t * 1.9)), s * beat * 0.6);
    },
  };
}

export function manta(skin: Skin, way: Way, home: Creature['home'], size = 4): Creature {
  const g = new THREE.Group();
  g.add(
    part(skin, (k) => {
      ball(k, 1, 0x24323f, [0, 0.03, 0], [0.55, 0.17, 1], 12);
      ball(k, 0.98, 0xe8eef0, [0, -0.04, 0], [0.52, 0.15, 0.98], 12);
      limb(k, [0, 0, -0.9], [0, 0.05, -2.6], 0.045, 0.01, 0x24323f, 4);
      for (const s of [1, -1]) {
        tube(
          k,
          [
            [s * 0.33, 0, 0.8],
            [s * 0.4, -0.02, 1.1],
            [s * 0.28, -0.08, 1.32],
          ],
          0.075,
          0x24323f,
          5,
          5,
        );
        ball(k, 0.06, 0x080808, [s * 0.47, 0.05, 0.72], [1, 1, 1], 5);
      }
    }),
  );
  const wings = [1, -1].map((s) => {
    const m = part(skin, (k) => {
      for (const [y, hex] of [
        [0.02, 0x24323f],
        [-0.03, 0xdfe8ea],
      ]) {
        const pos: number[] = [];
        const n = 14;
        const row = (i: number): [P3, P3] => {
          const u = i / n;
          const x = s * u * 1.75;
          return [
            [x, y * (1 - u) + 0.1 * u * u, 0.72 * (1 - u) ** 0.8 - u * 0.25],
            [x, y * (1 - u) + 0.1 * u * u, -0.75 * (1 - u ** 1.6) - u * 0.42],
          ];
        };
        for (let i = 0; i < n; i++) {
          const [[a, b], [c, d]] = [row(i), row(i + 1)];
          pos.push(...a, ...b, ...c, ...c, ...b, ...d);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        k.add(geo, hex);
      }
    });
    m.position.x = s * 0.32;
    g.add(m);
    return { m, s };
  });
  g.scale.setScalar(size);
  return {
    object: g,
    home,
    step(t) {
      follow(g, way, t, 0.18 * Math.sin(t * 0.3));
      for (const { m, s } of wings) m.rotation.z = s * (0.1 + 0.42 * Math.sin(t * 1.15));
    },
  };
}

/** A shark; `hammer`: a hammerhead, else a reef shark. */
export function shark(
  skin: Skin,
  way: Way,
  home: Creature['home'],
  size: number,
  hammer = false,
): Creature {
  const g = new THREE.Group();
  const [top, low] = hammer ? [0x5f6f78, 0xd8dfe0] : [0x6d8390, 0xe6ecec];
  g.add(
    part(skin, (k) => {
      ball(k, 1, top, [0, 0.02, 0.15], [0.27, 0.3, 1.25], 12);
      ball(k, 0.97, low, [0, -0.045, 0.17], [0.25, 0.27, 1.22], 12);
      const plate = (pts: [number, number][], at: P3, rx: number, rz: number) => {
        const shape = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false });
        k.add(
          geo
            .translate(0, 0, -0.02)
            .rotateY(-Math.PI / 2)
            .rotateX(rx)
            .rotateZ(rz)
            .translate(...at),
          top,
        );
      };
      const finShape: [number, number][] = [
        [0.28, 0],
        [-0.25, 0],
        [-0.38, 0.55],
      ];
      plate(finShape, [0, 0.24, 0.25], 0, 0);
      for (const s of [1, -1])
        plate(
          [
            [0.25, 0],
            [-0.2, 0],
            [-0.5, 0.95],
          ],
          [s * 0.2, -0.1, 0.55],
          0,
          -s * 1.9,
        );
      if (hammer) {
        ball(k, 1, top, [0, 0.02, 1.36], [0.72, 0.09, 0.17], 10);
        for (const s of [1, -1]) ball(k, 0.06, 0x0a0a0a, [s * 0.71, 0.03, 1.38], [1, 1, 1], 5);
      } else
        for (const s of [1, -1]) ball(k, 0.045, 0x0a0a0a, [s * 0.19, 0.08, 1.02], [1, 1, 1], 5);
    }),
  );
  const tail = part(skin, (k) => {
    limb(k, [0, 0, 0.25], [0, 0, -0.75], 0.17, 0.05, top, 7);
    const shape = new THREE.Shape(
      [
        [0.12, 0],
        [-0.1, 0.12],
        [-0.6, 0.72],
        [-0.3, 0],
        [-0.48, -0.42],
        [-0.05, -0.1],
      ].map(([a, b]) => new THREE.Vector2(a, b)),
    );
    k.add(
      new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false })
        .rotateY(-Math.PI / 2)
        .translate(0.02, 0, -0.7),
      top,
    );
  });
  tail.position.z = -0.85;
  g.add(tail);
  g.scale.setScalar(size);
  return {
    object: g,
    home,
    step(t) {
      follow(g, way, t);
      const a = Math.sin(t * 3.2);
      g.rotation.y += 0.09 * a;
      tail.rotation.y = -0.4 * Math.sin(t * 3.2 - 0.9);
    },
  };
}

/** A jellyfish, glowing: its bell opens and closes. */
export function jelly(skin: Skin, at: P3, size: number, hex: number, phase: number): Creature {
  const g = new THREE.Group();
  const bell = part(skin, (k) =>
    k.glowing(0.7, () => {
      k.lathe(
        [
          [0.92, -0.12],
          [1, 0.05],
          [0.93, 0.38],
          [0.66, 0.7],
          [0.3, 0.86],
          [0.001, 0.9],
        ],
        14,
        hex,
      );
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        tube(
          k,
          [
            [Math.cos(a) * 0.98, 0.02, Math.sin(a) * 0.98],
            [Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8],
            [0, 0.93, 0],
          ],
          0.035,
          0xffffff,
          6,
          3,
        );
      }
    }),
  );
  const legs = part(skin, (k) =>
    k.swaying(at[1], at[1] - 5, 1.1, () =>
      k.at(0, at[1], 0, 0, () =>
        k.glowing(0.5, () => {
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * TAU;
            const d = i % 2 ? 0.82 : 0.3;
            const long = i % 2 ? 3.6 : 2.2;
            const [x, z] = [Math.cos(a) * d, Math.sin(a) * d];
            tube(
              k,
              [
                [x, 0, z],
                [x * 1.15, -long * 0.4, z * 1.15],
                [x * 0.7, -long, z * 0.7],
              ],
              i % 2 ? 0.03 : 0.09,
              hex,
              7,
              3,
            );
          }
        }),
      ),
    ),
  );
  legs.position.y = -at[1];
  g.add(bell, legs);
  const h = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), halo(hex, 0.32));
  h.scale.setScalar(6.5);
  h.name = 'halo';
  g.add(h);
  g.scale.setScalar(size);
  return {
    object: g,
    home: { x: at[0], z: at[2] },
    step(t) {
      const b = t * 1.5 + phase;
      const squeeze = Math.sin(b);
      bell.scale.set(1 - 0.14 * squeeze, 1 + 0.16 * squeeze, 1 - 0.14 * squeeze);
      g.position.set(
        at[0] + 1.6 * Math.sin(t * 0.13 + phase),
        at[1] + 1.8 * Math.sin(t * 0.21 + phase * 2) + 0.25 * Math.sin(b - 0.8),
        at[2] + 1.6 * Math.cos(t * 0.11 + phase * 3),
      );
    },
  };
}

/**
 * An anglerfish as big as a van: all one sees at first is its little light. When a kart comes
 * near, it opens its mouth.
 */
export function angler(skin: Skin, at: P3, yaw: number, size: number): Creature {
  const g = new THREE.Group();
  const BODY = 0x4a3d46;
  g.add(
    part(skin, (k) => {
      ball(k, 1, BODY, [0, 0, -0.35], [0.85, 0.95, 1.1], 14);
      ball(k, 0.8, 0x392f38, [0, 0.35, 0.1], [0.95, 0.7, 0.95], 12);
      ball(k, 0.6, 0x160a10, [0, -0.02, 0.32], [1.1, 0.85, 0.7], 10);
      // The upper teeth.
      for (let i = 0; i < 9; i++) {
        const a = (i / 8 - 0.5) * 2.3;
        const long = 0.24 + 0.14 * ((i * 3) % 4) * 0.33;
        limb(
          k,
          [Math.sin(a) * 0.7, 0.3, 0.12 + Math.cos(a) * 0.72],
          [Math.sin(a) * 0.72, 0.3 - long, 0.2 + Math.cos(a) * 0.76],
          0.045,
          0.006,
          0xe8f0e2,
          4,
        );
      }
      for (const s of [1, -1]) {
        ball(k, 0.17, 0xc8d8cf, [s * 0.5, 0.62, 0.62], [1, 1, 1], 8);
        ball(k, 0.09, 0x050505, [s * 0.53, 0.64, 0.75], [1, 1, 1], 6);
        ball(k, 0.42, 0x5a4a54, [s * 0.92, -0.05, -0.55], [0.22, 0.7, 1], 7);
      }
      ball(k, 0.6, 0x5a4a54, [0, 0.1, -1.55], [0.12, 1.05, 0.8], 8);
      for (let i = 0; i < 5; i++)
        limb(
          k,
          [0, 0.85 - i * 0.05, -0.5 - i * 0.2],
          [0, 1.25 - i * 0.1, -0.8 - i * 0.24],
          0.04,
          0.01,
          0x5a4a54,
          4,
        );
      tube(
        k,
        [
          [0, 0.88, 0.2],
          [0, 1.65, 0.55],
          [0, 1.72, 1.25],
          [0, 1.35, 1.6],
        ],
        0.035,
        0x6a5964,
        10,
        4,
      );
      k.glowing(1, () => ball(k, 0.13, 0xc8fff0, [0, 1.28, 1.62], [1, 1.2, 1], 8));
    }),
  );
  const jaw = part(skin, (k) => {
    ball(k, 0.8, BODY, [0, -0.12, 0.42], [1.02, 0.36, 0.95], 12);
    ball(k, 0.72, 0x1c0d14, [0, -0.0, 0.44], [1, 0.3, 0.9], 10);
    for (let i = 0; i < 11; i++) {
      const a = (i / 10 - 0.5) * 2.5;
      const long = 0.26 + 0.2 * ((i * 5) % 4) * 0.33;
      limb(
        k,
        [Math.sin(a) * 0.76, 0, 0.42 + Math.cos(a) * 0.7],
        [Math.sin(a) * 0.72, long, 0.46 + Math.cos(a) * 0.7],
        0.05,
        0.006,
        0xe8f0e2,
        4,
      );
    }
  });
  jaw.position.set(0, -0.34, 0.05);
  g.add(jaw);
  const h = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), halo(0x8affe0, 0.7));
  h.name = 'halo';
  h.position.set(0, 1.28, 1.62);
  h.scale.setScalar(1.7);
  g.add(h);
  g.scale.setScalar(size);
  g.rotation.order = 'YXZ';
  let open = 0;
  return {
    object: g,
    home: { x: at[0], z: at[2] },
    step(t, dt, near) {
      open += ((near < 26 ? 1 : 0) - open) * Math.min(1, dt * 5);
      g.position.set(at[0], at[1] + 0.7 * Math.sin(t * 0.6 + at[0]), at[2]);
      g.rotation.set(-0.12 * open, yaw + 0.12 * Math.sin(t * 0.35), 0);
      jaw.rotation.x = 0.08 + 0.62 * open + 0.04 * Math.sin(t * 2);
    },
  };
}

/** A moray in a hole in the rock: it shoots out when a kart comes by. */
export function moray(skin: Skin, at: P3, yaw: number, hex: number): Creature {
  const g = new THREE.Group();
  g.add(
    part(skin, (k) => {
      tube(
        k,
        [
          [0, 0, -3.4],
          [0.25, 0.1, -2],
          [-0.15, 0.1, -0.8],
          [0, 0.25, 0],
        ],
        0.42,
        hex,
        12,
        8,
      );
      ball(k, 0.5, hex, [0, 0.33, 0.25], [0.85, 0.8, 1.25], 9);
      ball(k, 0.36, 0x2a1210, [0, 0.16, 0.6], [0.9, 0.4, 1], 7);
      ball(k, 0.34, hex, [0, 0.02, 0.5], [0.85, 0.36, 1.2], 7);
      for (const s of [1, -1]) {
        ball(k, 0.1, 0xfff0c0, [s * 0.32, 0.52, 0.5], [1, 1, 1], 6);
        ball(k, 0.055, 0x050505, [s * 0.37, 0.53, 0.56], [1, 1, 1], 5);
        for (let i = 0; i < 3; i++)
          limb(
            k,
            [s * (0.08 + i * 0.07), 0.28, 0.85 - i * 0.09],
            [s * (0.08 + i * 0.07), 0.12, 0.87 - i * 0.09],
            0.025,
            0.004,
            0xffffff,
            3,
          );
      }
    }),
  );
  let out = 0;
  g.rotation.order = 'YXZ';
  return {
    object: g,
    home: { x: at[0], z: at[2] },
    step(t, dt, near) {
      out += ((near < 24 ? 1 : 0.18) - out) * Math.min(1, dt * (near < 24 ? 6 : 1.5));
      const f = -2.6 + 2.7 * out;
      g.position.set(at[0] + Math.sin(yaw) * f, at[1], at[2] + Math.cos(yaw) * f);
      g.rotation.set(0.1 * Math.sin(t * 1.7), yaw + 0.22 * Math.sin(t * 1.2 + at[0]) * out, 0);
    },
  };
}

/** A seahorse upright in the kelp. */
export function seahorse(skin: Skin, at: P3, yaw: number, hex: number, size: number): Creature {
  const g = new THREE.Group();
  g.add(
    part(skin, (k) => {
      const tail: P3[] = [];
      for (let i = 0; i < 9; i++) {
        const a = -0.6 + i * 0.75;
        const r = 0.5 * (1 - i / 11);
        tail.push([0, -1.35 - Math.sin(a) * r - 0.28, 0.25 + Math.cos(a) * r * 0.9 - 0.35]);
      }
      tube(k, [[0, -0.2, 0.12], [0, -0.75, 0.05], ...tail], 0.14, hex, 26, 6);
      ball(k, 0.36, hex, [0, 0.2, 0.05], [0.72, 1.5, 0.95], 9);
      tube(
        k,
        [
          [0, 0.6, 0],
          [0, 0.95, -0.08],
          [0, 1.2, 0.06],
        ],
        0.19,
        hex,
        6,
        7,
      );
      ball(k, 0.27, hex, [0, 1.24, 0.1], [0.75, 0.85, 1.1], 8);
      limb(k, [0, 1.2, 0.3], [0, 1.1, 0.78], 0.085, 0.075, hex, 6);
      for (let i = 0; i < 6; i++)
        limb(
          k,
          [0, 1.35 - i * 0.32, -0.12 - (i === 0 ? -0.05 : 0.14)],
          [0, 1.48 - i * 0.32, -0.34 - (i % 2) * 0.1],
          0.07,
          0.01,
          0xffd76a,
          4,
        );
      for (let i = 0; i < 5; i++)
        k.add(
          new THREE.TorusGeometry(0.3 - Math.abs(i - 2) * 0.025, 0.025, 4, 10)
            .rotateX(Math.PI / 2)
            .translate(0, 0.62 - i * 0.2, 0.05),
          0xffc94a,
        );
      for (const s of [1, -1]) {
        ball(k, 0.075, 0xffffff, [s * 0.19, 1.3, 0.2], [1, 1, 1], 6);
        ball(k, 0.045, 0x080808, [s * 0.235, 1.31, 0.22], [1, 1, 1], 5);
      }
      ball(k, 0.3, 0xffe08a, [0, 0.2, -0.42], [0.08, 0.9, 0.8], 7);
    }),
  );
  g.scale.setScalar(size);
  g.rotation.order = 'YXZ';
  return {
    object: g,
    home: { x: at[0], z: at[2] },
    step(t) {
      g.position.set(at[0], at[1] + 0.5 * Math.sin(t * 0.9 + at[0]), at[2]);
      g.rotation.set(0.08 * Math.sin(t * 1.1), yaw + 0.35 * Math.sin(t * 0.5 + at[2]), 0);
    },
  };
}

/** An octopus sitting on something, its arms hanging down and never still. */
export function octopus(k: Living, y: number, size: number, hex: number): void {
  k.at(0, 0, 0, 0, () =>
    k.scaled(size, () => {
      ball(k, 1, hex, [0, 1.35, 0.35], [0.95, 1.15, 1.05], 14);
      ball(k, 0.72, hex, [0, 0.42, -0.25], [1.15, 0.75, 0.9], 12);
      for (const s of [1, -1]) {
        ball(k, 0.27, 0xffe9b0, [s * 0.52, 0.82, -0.62], [1, 1, 0.8], 9);
        ball(k, 0.15, 0x0a0a0a, [s * 0.55, 0.82, -0.8], [1.3, 0.55, 0.7], 7);
      }
      for (let i = 0; i < 7; i++)
        ball(
          k,
          0.09 + (i % 3) * 0.04,
          0xffb59a,
          [
            Math.sin(i * 2.4) * 0.75,
            1.7 + Math.cos(i * 1.9) * 0.5,
            0.35 + Math.cos(i * 2.4) * 0.85,
          ],
          [1, 1, 1],
          5,
        );
      k.swaying(y, y - 6 * size, 1.3 * size, () => {
        for (let i = 0; i < 8; i++) {
          const x = (i - 3.5) * 0.3;
          const s = Math.sign(x);
          const long = 2.3 + ((i * 3) % 4) * 0.55;
          const wide = Math.abs(x) * 2.6;
          const curl = i % 2 ? 0.7 : -0.6;
          const pts: P3[] = [
            [x, 0.45, -0.3],
            [x * 1.7, 0.25, -0.95],
            [x * 1.7 + s * wide * 0.35, -long * 0.35, -0.85],
            [x * 1.7 + s * wide * 0.6, -long * 0.75, -0.7],
            [x * 1.7 + s * wide * 0.6 + curl, -long, -0.8],
            [x * 1.7 + s * wide * 0.6 + curl * 1.3, -long * 0.86, -1],
          ];
          for (let q = 0; q < pts.length - 1; q++)
            limb(k, pts[q], pts[q + 1], 0.25 - q * 0.042, 0.21 - q * 0.042, hex, 6);
          for (let q = 1; q < pts.length - 1; q++)
            ball(k, 0.235 - q * 0.04, hex, pts[q], [1, 1, 1], 6);
        }
      });
    }),
  );
}

/** Ribs and spine of a whale that sank here long ago: the road leads through its chest. */
export function ribs(k: Living, half: number, high: number, i: number): void {
  const BONE = 0xd9d6c4;
  for (const s of [1, -1]) {
    const broken = (i * 7 + (s > 0 ? 3 : 0)) % 11 === 5;
    const pts: P3[] = [
      [0, high, 0],
      [s * half * 0.5, high * 0.97, 0.5],
      [s * half * 0.96, high * 0.68, 1.1],
      [s * half * 1.06, high * 0.3, 1],
      [s * half * 0.98, -0.8, 0.3],
    ];
    k.glowing(0.16, () => tube(k, broken ? pts.slice(0, 3) : pts, 0.42, BONE, 14, 6));
    // Mats of glowing bacteria feed on it.
    k.glowing(0.85, () => {
      for (let q = 0; q < 5; q++) {
        const u = (q * 0.23 + i * 0.13) % 1;
        const [a, b] = [pts[2], broken ? pts[1] : pts[3]];
        ball(
          k,
          0.16,
          0x4affc8,
          [a[0] + (b[0] - a[0]) * u - s * 0.4, a[1] + (b[1] - a[1]) * u, a[2]],
          [1, 1.4, 1],
          5,
        );
      }
    });
  }
  boulder(k, 1.15, 0xcdc9b4, [0, high + 0.25, 0], () => (i * 0.37) % 1, 0.8, 8);
  limb(k, [0, high + 0.7, 0], [0, high + 2.2, -0.5], 0.3, 0.12, 0xcdc9b4, 5);
}

/** A bathyscaphe in the colours of its captain, a clownfish. */
export function bathyscaphe(
  skin: Skin,
  at: P3,
  yaw: number,
): Creature & { captain: THREE.Vector3; turn(): number } {
  const g = new THREE.Group();
  g.add(
    part(skin, (k) => {
      const ORANGE = 0xff6a14;
      const rings = 12;
      // A hull in bands: orange and white, with black seams.
      const profile = (u: number): [number, number] => [
        Math.sin(u * Math.PI) ** 0.62 * 1.75,
        -2.6 + u * 5.2,
      ];
      const colour = (u: number) =>
        Math.abs(u - 0.36) < 0.075 || Math.abs(u - 0.74) < 0.06 ? 0xffffff : ORANGE;
      const seams = [0.285, 0.435, 0.68, 0.8];
      const stops = [0, 0.1, 0.2, 0.285, 0.36, 0.435, 0.52, 0.6, 0.68, 0.74, 0.8, 0.9, 1];
      for (let i = 0; i < rings; i++) {
        const [a, b] = [stops[i], stops[i + 1]];
        const [p, q] = [profile(a), profile(b)];
        k.add(
          new THREE.CylinderGeometry(q[0], p[0], q[1] - p[1], 18, 1, true)
            .rotateX(Math.PI / 2)
            .translate(0, 0, (p[1] + q[1]) / 2),
          colour((a + b) / 2),
        );
      }
      for (const u of seams) {
        const [r, z] = profile(u);
        k.add(new THREE.TorusGeometry(r, 0.08, 5, 20).translate(0, 0, z), 0x14121a);
      }
      // The window at the front, the tower, the fins, the lamp.
      k.add(new THREE.TorusGeometry(1.0, 0.2, 7, 18).translate(0, 0.1, 2.12), 0x2b2f38);
      k.glowing(0.55, () =>
        k.add(new THREE.CircleGeometry(0.98, 18).translate(0, 0.1, 2.02), 0xffe2a0),
      );
      k.cyl(0.62, 0.75, 0.9, 12, ORANGE, 0, 1.6, -0.2);
      k.cyl(0.7, 0.7, 0.14, 12, 0x14121a, 0, 2.5, -0.2);
      limb(k, [0.2, 2.5, -0.3], [0.2, 3.6, -0.3], 0.07, 0.07, 0x2b2f38, 5);
      limb(k, [0.2, 3.6, -0.3], [0.2, 3.6, 0.15], 0.1, 0.12, 0x2b2f38, 5);
      for (const s of [1, -1]) {
        ball(k, 0.7, ORANGE, [s * 1.75, 0, -1.2], [0.8, 0.1, 0.7], 8);
        k.box(0.12, 0.12, 4.2, 0x2b2f38, s * 1.1, -2.0, -0.2);
        limb(k, [s * 1.1, -1.95, 1], [s * 0.9, -1.2, 1], 0.07, 0.07, 0x2b2f38, 4);
        limb(k, [s * 1.1, -1.95, -1.3], [s * 0.9, -1.2, -1.3], 0.07, 0.07, 0x2b2f38, 4);
        k.glowing(1, () => ball(k, 0.2, 0xfff6d0, [s * 1.15, -0.95, 1.95], [1, 1, 0.7], 7));
      }
      ball(k, 0.9, ORANGE, [0, 1.2, -2.3], [0.12, 1, 0.7], 8);
    }),
  );
  const screw = part(skin, (k) => {
    for (let i = 0; i < 3; i++)
      k.add(
        new THREE.BoxGeometry(0.28, 1.0, 0.06)
          .rotateY(0.5)
          .translate(0, 0.5, 0)
          .rotateZ((i / 3) * TAU),
        0xd8b04a,
      );
  });
  screw.position.z = -2.85;
  g.add(screw);
  for (const s of [1, -1]) {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(3.6, 20, 18, 1, true).translate(0, -10, 0).rotateX(-Math.PI / 2),
      beamLight(0xfff0c0, 0.16),
    );
    cone.position.set(s * 1.15, -0.95, 2.1);
    cone.rotation.set(0.16, s * 0.08, 0);
    cone.name = 'beam';
    g.add(cone);
  }
  g.rotation.order = 'YXZ';
  const captain = new THREE.Vector3();
  return {
    object: g,
    home: { x: at[0], z: at[2] },
    captain,
    turn: () => g.rotation.y,
    step(t) {
      g.position.set(at[0] + 2 * Math.sin(t * 0.17), at[1] + 0.6 * Math.sin(t * 0.7), at[2]);
      g.rotation.set(0.05 * Math.sin(t * 0.6), yaw + 0.25 * Math.sin(t * 0.23), 0);
      screw.rotation.z = t * 7;
      g.updateMatrix();
      captain.set(0, 0.1, 2.25).applyMatrix4(g.matrix);
    },
  };
}

/** Light in the water: strongest at the near end (uv.y = 1), fading out. */
export function beamLight(
  hex: number,
  strength: number,
  flicker = 0,
  time?: { value: number },
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uC: { value: new THREE.Color(hex).multiplyScalar(strength) },
      uTime: time ?? { value: 0 },
      uFlicker: { value: flicker },
      uOn: { value: 1 },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vW;
void main() { vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = p.xyz;
vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: /* glsl */ `varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vW;
uniform vec3 uC; uniform float uTime; uniform float uFlicker; uniform float uOn;
void main() {
  float face = abs(dot(normalize(vN), normalize(vV)));
  float a = (uFlicker > 0. ? smoothstep(0., .35, vUv.y) * smoothstep(1., .55, vUv.y) : pow(vUv.y, 1.6)) * pow(smoothstep(0., .9, face), uFlicker > 0. ? 2.2 : 1.) * smoothstep(3., uFlicker > 0. ? 26. : 13., length(vV));
  a *= 1. - uFlicker * (.5 + .5 * sin(uTime * .8 + vW.x * .37 + vW.z * .29) * sin(uTime * .47 + vW.z * .41));
  a *= exp(-length(vV) * .012);
  gl_FragColor = vec4(uC * a * uOn, 1.);
  #include <colorspace_fragment>
}`,
  });
}
