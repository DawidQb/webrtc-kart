import * as THREE from 'three';
import type { Track } from '../track';
import { ball, bar as limb } from './corals';
import { noise } from './ground';
import { backAt } from './tide';
import { Living } from './water';
import { zone } from './zones';

type P3 = [number, number, number];

/** Along the whale from its tail (0) to its nose (1): half its width and its height (m). */
const FORM: readonly (readonly [u: number, wide: number, deep: number])[] = [
  [0, 9, 1.6],
  [0.06, 9.1, 3.6],
  [0.13, 9.7, 7],
  [0.26, 13.4, 13.5],
  [0.42, 20, 21],
  [0.6, 24.5, 26],
  [0.78, 23.5, 25],
  [0.89, 19, 18.5],
  [0.96, 13.6, 11.5],
  [1, 9.2, 4.5],
];

/** Half of the road on its back is this flat and wide (m). */
const FLAT = 8.7;

function form(u: number): [number, number] {
  let i = 0;
  while (i < FORM.length - 2 && FORM[i + 1][0] < u) i++;
  const [a, b] = [FORM[i], FORM[i + 1]];
  const f = Math.min(1, Math.max(0, (u - a[0]) / (b[0] - a[0])));
  const e = f * f * (3 - 2 * f) * 0.5 + f * 0.5;
  return [a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e];
}

const SKIN = new THREE.Color(0x3f6379);
const PALE = new THREE.Color(0x9fc3cf);
const BELLY = new THREE.Color(0xd9e6e4);
const GROOVE = new THREE.Color(0x6d8894);
const INK = new THREE.Color(0x16242e);

/** The path a whale lies along: (u, metres to the left, metres up) → the world. */
type Path = (u: number, d: number, h: number) => P3;

/** Its body: `u` goes into `aFx.x`, by which the shader lets it swim. */
function body(path: Path, rings = 90): THREE.BufferGeometry {
  const around: number[] = [];
  const half = 15;
  for (let i = -half - 3; i <= half + 3; i++) around.push(i);
  const [pos, col, fx, idx]: number[][] = [[], [], [], []];
  const w = around.length;
  for (let j = 0; j <= rings; j++) {
    const u = j / rings;
    const [wide, deep] = form(u);
    for (const i of around) {
      const s = Math.sign(i);
      const k = Math.abs(i);
      let h = -0.02 * (Math.min(k, 3) / 3) ** 2;
      let v = 0;
      let d = (Math.min(k, 3) / 3) * FLAT;
      if (k > 3) {
        v = (k - 3) / half;
        if (v < 0.5) {
          d = FLAT + (wide - FLAT) * Math.sin(v * Math.PI);
          h = -0.4 * deep * (1 - Math.cos(v * Math.PI));
        } else {
          const a = (v - 0.5) * Math.PI;
          d = wide * Math.cos(a);
          h = -0.4 * deep - 0.6 * deep * Math.sin(a);
        }
      }
      const p = path(u, s * d, h);
      pos.push(...p);
      fx.push(u, 0);
      // Dark above and mottled; pale and pleated below, from the chin to the middle.
      const x = u * 200;
      const spot = noise(x * 0.42 + 90, s * d * 0.42 + h * 0.4);
      const c = SKIN.clone().lerp(PALE, spot > 0.7 ? 0.5 : 0.22 * noise(x * 0.09, d * 0.13));
      const throat =
        Math.min(1, Math.max(0, (u - 0.42) * 9)) * Math.min(1, Math.max(0, (v - 0.46) * 9));
      c.lerp(k % 2 ? BELLY : GROOVE, throat);
      // The mouth: from the nose back to below the eye, bent like a smile.
      const lip = 0.42 - 0.1 * Math.sin(Math.min(1, (1 - u) / 0.24) * Math.PI);
      if (u > 0.76 && Math.abs(v - lip) < 0.034) c.copy(INK);
      col.push(c.r, c.g, c.b);
    }
    if (j)
      for (let i = 1; i < w; i++) {
        const q = j * w + i;
        idx.push(q - w - 1, q - w, q - 1, q - w, q, q - 1);
      }
  }
  // Closed at both ends.
  for (const j of [0, rings]) {
    const mid = pos.length / 3;
    pos.push(...path(j ? 1 : 0, 0, -form(j ? 1 : 0)[1] * 0.4));
    col.push(SKIN.r, SKIN.g, SKIN.b);
    fx.push(j ? 1 : 0, 0);
    for (let i = 1; i < w; i++) idx.push(j * w + i - 1, j * w + i, mid);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aFx', new THREE.Float32BufferAttribute(fx, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The flukes of its tail: a wide plate, level, with a notch behind. */
function flukes(path: Path): THREE.BufferGeometry {
  // One side: from the tail stock out to the tip and back (u, d).
  const lead = [
    [0.115, 8.4],
    [0.1, 12],
    [0.075, 17],
    [0.04, 22],
    [-0.005, 26.5],
  ];
  const trail = [
    [-0.002, 8.4],
    [0.002, 12],
    [0.008, 17],
    [0.006, 22],
    [-0.007, 26.6],
  ];
  const [pos, col, fx, idx]: number[][] = [[], [], [], []];
  for (const s of [1, -1])
    for (const under of [0, 1]) {
      const v = pos.length / 3;
      lead.forEach((a, i) => {
        const b = trail[i];
        for (let j = 0; j <= 3; j++) {
          const u = a[0] + ((b[0] - a[0]) * j) / 3;
          const thick = under * -1.7 * (1 - i / 4.2) * Math.sin(((j + 0.6) / 4) * Math.PI);
          pos.push(...path(Math.max(-0.01, u), s * a[1], -0.12 - i * 0.05 + thick));
          const c = SKIN.clone().lerp(PALE, under ? 0.7 : 0.35 * noise(u * 90, a[1] * 0.4));
          col.push(c.r, c.g, c.b);
          fx.push(Math.max(0, u), 0);
          if (i && j) {
            const q = v + i * 4 + j;
            idx.push(q - 5, q - 4, q - 1, q - 4, q, q - 1);
          }
        }
      });
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aFx', new THREE.Float32BufferAttribute(fx, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A flipper, from its root at the origin out along +x. */
function flipper(long: number): THREE.BufferGeometry {
  const k = new Living();
  k.round = 1.8;
  const g = new THREE.SphereGeometry(1, 28, 16);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = (p.getX(i) + 1) / 2;
    const bend = -0.16 * x * x * long;
    p.setXYZ(
      i,
      x * long,
      p.getY(i) * 0.9 * (1 - x * 0.6),
      p.getZ(i) * long * 0.13 * (1.15 - x * 0.5) + bend,
    );
  }
  g.computeVertexNormals();
  k.add(g, 0x54798c);
  // Knobs along its edge, as humpbacks have them.
  for (let i = 1; i < 8; i++)
    ball(
      k,
      0.6,
      0x8fb2bf,
      [i * long * 0.115, 0, long * 0.115 * (1.1 - i * 0.055) - 0.16 * (i * 0.115) ** 2 * long],
      [1, 0.8, 1],
      5,
    );
  const m = k.build(new THREE.MeshBasicMaterial());
  return m.geometry;
}

/** Everything that is fixed to the whale's skin gets its `u`, so that it swims along. */
export function fixed(
  g: THREE.BufferGeometry,
  uOf: (x: number, z: number) => number,
): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  const fx = g.getAttribute('aFx');
  for (let i = 0; i < p.count; i++) fx.setX(i, uOf(p.getX(i), p.getZ(i)));
  return g;
}

/** The whale the road runs over. */
export class Whale {
  readonly group = new THREE.Group();
  private readonly wings: { m: THREE.Mesh; side: number; y: number }[] = [];

  constructor(
    private readonly t: Track,
    skin: THREE.Material,
  ) {
    const { from, length } = zone(t, 'whale');
    const path: Path = (u, d, h) => {
      // Beyond the bend's middle the inner side would fold up: it does not get that far.
      const p = t.pointAt(from + u * length, d);
      return [p.x, p.y + h + 0.01, p.z];
    };
    const add = (name: string, g: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(g, skin);
      m.name = name;
      m.receiveShadow = true;
      this.group.add(m);
      return m;
    };
    add('whale', body(path));
    add('flukes', flukes(path));

    const k = new Living();
    k.round = 1.4;
    const uOf = (x: number, z: number) => {
      const p = t.project(x, -40, z);
      return Math.min(1, Math.max(0, (p.s - from) / length));
    };
    // Barnacles along both edges of the way, with light in them: the way over its back.
    for (let u = 0.012; u < 0.99; u += 3.1 / length)
      for (const s of [1, -1]) {
        const [x, y, z] = path(u, s * (FLAT + 0.12), -0.05);
        k.at(x, y, z, u * 90, () => {
          // A little crater.
          k.lathe(
            [
              [0.58, -0.05],
              [0.5, 0.2],
              [0.36, 0.48],
              [0.29, 0.56],
              [0.22, 0.5],
              [0.2, 0.36],
            ],
            8,
            0xc9d3cc,
          );
          k.glowing(0.95, () => ball(k, 0.24, 0x7dffe6, [0, 0.58, 0], [1, 0.7, 1], 6));
          k.cyl(0.14, 0.3, 0.32, 6, 0xb4c2bd, 0.6, 0, 0.2);
          k.cyl(0.12, 0.26, 0.26, 6, 0xb4c2bd, -0.4, 0, -0.5);
        });
      }
    // Freckles of light down its spine.
    k.glowing(0.7, () => {
      for (let u = 0.05; u < 0.97; u += 8 / length)
        for (const [a, r] of [
          [0, 0.26],
          [1.5, 0.17],
          [2.8, 0.12],
        ]) {
          const [x, y, z] = path(u + a / length, 0, 0.03);
          k.cyl(r, r, 0.015, 8, 0x4fd8e8, x, y, z);
        }
    });
    // Its eyes, under the brow, and the blowhole.
    for (const s of [1, -1]) {
      const u = 0.775;
      const [wide, deep] = form(u);
      const v = 0.36;
      const d = FLAT + (wide - FLAT) * Math.sin(v * Math.PI);
      const h = -0.4 * deep * (1 - Math.cos(v * Math.PI));
      const [x, y, z] = path(u, s * d, h);
      const yaw = t.pointAt(from + u * length).yaw + (s * Math.PI) / 2;
      k.at(x, y, z, yaw, () => {
        ball(k, 1.75, 0x2c4757, [0, 0, -0.55], [1.25, 0.95, 0.8], 12);
        ball(k, 1.15, 0x0c1216, [0, -0.05, 0.12], [1, 1, 0.8], 12);
        k.glowing(0.9, () => ball(k, 0.24, 0xffffff, [0.35, 0.4, 0.92], [1, 1, 0.6], 6));
        k.glowing(0.25, () => ball(k, 1.0, 0x5a3a1a, [0, -0.05, 0.2], [0.8, 0.8, 0.75], 10));
        limb(k, [-1.9, 0.75, 0], [1.9, 0.75, 0], 0.34, 0.34, 0x38586a, 6);
      });
    }
    const hole = path(0.83, 0, 0.02);
    const turn = t.pointAt(from + 0.83 * length).yaw;
    k.at(...hole, turn, () => {
      for (const s of [1, -1])
        k.add(
          new THREE.CylinderGeometry(0.5, 0.5, 0.02, 10)
            .scale(0.55, 1, 1.5)
            .rotateY(s * 0.3)
            .translate(s * 0.55, 0.01, 0),
          0x0f1a21,
        );
    });
    const m = k.build(skin);
    fixed(m.geometry, uOf);
    m.name = 'barnacles';
    this.group.add(m);

    // Flippers, longer than the ship.
    for (const s of [1, -1]) {
      const u = 0.66;
      const [wide, deep] = form(u);
      const [x, y, z] = path(u, s * (wide - 2), -0.36 * deep);
      const f = new THREE.Mesh(still(flipper(40)), skin);
      f.name = 'flipper';
      f.position.set(x, y, z);
      f.rotation.order = 'YXZ';
      // Out to the side, and back towards the tail.
      f.rotation.y = t.pointAt(from + u * length).yaw + (s > 0 ? 0.5 : Math.PI - 0.5);
      if (s < 0) f.scale.z = -1;
      this.group.add(f);
      this.wings.push({ m: f, side: s, y });
    }
  }

  update(race: number): void {
    for (const { m, y } of this.wings) {
      m.position.y = y + backAt(0.66, race);
      m.rotation.z = -0.06 + 0.3 * Math.sin(race * 0.75);
    }
  }

  get track(): Track {
    return this.t;
  }
}

const still = (g: THREE.BufferGeometry) => fixed(g, () => 0);

/** A whole whale of its own, `long` metres, its nose towards +z, for the open water. */
export function wildWhale(long: number, skin: THREE.Material): THREE.Group {
  const f = long / 200;
  const path: Path = (u, d, h) => [
    d * f,
    h * f + 1.5 * Math.sin(u * Math.PI) * f,
    (u - 0.5) * long,
  ];
  const g = new THREE.Group();
  for (const geo of [body(path, 40), flukes(path)]) g.add(new THREE.Mesh(geo, skin));
  for (const s of [1, -1]) {
    const w = new THREE.Mesh(still(flipper(36 * f)), skin);
    w.position.set(s * 21 * f, -10 * f, 0.16 * long);
    w.rotation.set(0, s > 0 ? 0.5 : Math.PI - 0.5, -0.35, 'YXZ');
    if (s < 0) w.scale.z = -1;
    g.add(w);
  }
  g.name = 'wild-whale';
  return g;
}
