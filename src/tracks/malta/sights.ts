import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';
import { arch, rect, type Kit } from '../kit';
import { SIGHTS, type Sight } from '../malta';
import {
  across,
  bastion,
  beside,
  church,
  domeProfile,
  gate,
  PAINT,
  pane,
  pick,
  STONE,
  townhouse,
  type Site,
} from './houses';

/** The sights themselves, in the order of the tour. */

/** Where the big free-standing ones are (x, z). */
export const SPOTS = {
  fountain: [6, -25],
  angelo: [420, 220],
  carmel: [128, -33],
  mostaDome: [-164, 48],
  citadel: [-537, -521],
  portomaso: [-50, -345],
  mdinaCathedral: [-158, 203],
} as const;

const up = (y: number) => new THREE.Matrix4().makeTranslation(0, y, 0);

/** A rough block: a box with its corners knocked about. */
export function boulder(w: number, h: number, d: number, seed: number, jag = 0.16) {
  const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2);
  const p = g.getAttribute('position');
  const rnd = mulberry32(seed);
  const seen = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(2)).join();
    let v = seen.get(key);
    if (!v) {
      const pull = 1 - jag * rnd();
      v = [
        p.getX(i) * pull + (rnd() - 0.5) * w * jag * 0.6,
        p.getY(i) * (1 - jag * 0.5 * rnd()),
        p.getZ(i) * pull + (rnd() - 0.5) * d * jag * 0.6,
      ];
      seen.set(key, v);
    }
    p.setXYZ(i, v[0], v[1], v[2]);
  }
  return g;
}

/** A person's figure, in bronze or stone, about `h` metres tall. */
function figure(k: Kit, h: number, hex: number, skin = hex): void {
  const u = h / 7;
  for (const x of [-0.45, 0.45]) k.cyl(0.42 * u, 0.32 * u, 3.2 * u, 6, hex, x * u, 0, 0);
  k.cyl(0.95 * u, 0.72 * u, 2.6 * u, 7, hex, 0, 3 * u, 0);
  k.add(new THREE.SphereGeometry(0.62 * u, 8, 6), skin, up(6.3 * u));
}

/** 1. The Triton Fountain: three bronze tritons hold up a great bronze plate. */
function fountain({ k }: Site, y: number): void {
  const [x, z] = SPOTS.fountain;
  k.at(x, y, z, 0.4, () => {
    k.cyl(10.4, 10.8, 1, 28, STONE[4], 0, -0.3);
    k.cyl(9.8, 9.8, 0.1, 28, 0x49b3c6, 0, 0.62);
    k.cyl(2.6, 3.4, 1.4, 10, STONE[2]);
    for (let i = 0; i < 3; i++)
      k.at(0, 0, 0, (i * Math.PI * 2) / 3, () => {
        const bronze = 0x5f6e4e;
        // Sitting or kneeling, arms up under the plate, a tail coiled behind.
        k.at(0, 1.2, -2.7, 0, () => {
          k.cyl(0.62, 0.5, 2, 7, bronze, 0, 0.7);
          k.add(new THREE.SphereGeometry(0.42, 8, 6), bronze, up(3.15));
          for (const e of [-1, 1]) {
            k.add(
              new THREE.CylinderGeometry(0.17, 0.2, 2.5, 5)
                .rotateZ(e * -0.22)
                .translate(e * 0.85, 3.6, 0.2),
              bronze,
            );
            k.add(
              new THREE.TorusGeometry(1, 0.28, 6, 10, Math.PI * 1.3)
                .rotateX(Math.PI / 2)
                .translate(e * 0.9, 0.35, 0.3),
              bronze,
            );
          }
        });
      });
    k.lathe(
      [
        [0.4, 0],
        [4.2, 0.55],
        [4.5, 0.9],
        [4.2, 0.85],
        [0, 0.55],
      ],
      24,
      0x6f7d58,
      0,
      5.9,
    );
  });
}

/** The gate: two huge stone blades where the bastion is cut through, and the new parliament. */
function cityGate(site: Site, s: number): void {
  const { k } = site;
  across(site, s, () => {
    for (const e of [-1, 1]) {
      k.at(e * 23.5, 0, 0, 0, () => bastion(k, 28, 9, 9, STONE[1]));
      k.box(1.6, 12, 11, STONE[4], e * 8.6, -2);
      k.box(0.25, 15, 1.4, 0x5d5148, e * 9.8, -2, -5.4);
      // Echaugette: a sentry box on the corner of the wall.
      k.cyl(1.2, 0.5, 1.4, 6, STONE[0], e * 30, 7.4, -4.6);
      k.cyl(1.2, 1.2, 2, 6, STONE[0], e * 30, 8.8, -4.6);
      k.add(
        new THREE.SphereGeometry(1.25, 6, 4, 0, 7, 0, 1.6).translate(e * 30, 10.8, -4.6),
        STONE[1],
      );
    }
  });
}

function parliament(site: Site, s: number): void {
  const { k, rnd } = site;
  for (const at of [s, s + 19])
    beside(site, at, -(site.t.wallOffset + 3), () => {
      for (const x of [-6, 0, 6])
        for (const z of [1, 9]) k.cyl(0.35, 0.35, 4, 8, 0x8c8f90, x, 0, z);
      k.box(16, 8, 11, STONE[0], 0, 4, 5.5);
      // Its stones are cut away like a honeycomb.
      k.detail(() => {
        for (let a = 0; a < 15; a++)
          for (let b = 0; b < 8; b++)
            if (rnd() < 0.55)
              k.box(
                0.62,
                0.55 + rnd() * 0.3,
                0.2,
                rnd() < 0.5 ? 0xb99d63 : 0x6d5f45,
                -7.2 + a * 1.03,
                4.4 + b * 0.95,
                -0.05,
              );
      });
    });
}

/** 3. St John's: as plain outside as a barracks (inside it is all gold). */
function cathedral(site: Site, s: number): void {
  // At the end of the street, on the outside of the bend.
  const p = site.t.pointAt(s);
  const [x, z] = [p.x + 24, p.z - 13.5];
  const put = () => {
    church(site, { w: 25, h: 13, tower: 18.5, depth: 30, hex: STONE[3] });
    site.k.detail(() => {
      // The balcony over the door, from which grand masters blessed the crowd.
      for (const e of [-1, 1]) site.k.cyl(0.35, 0.35, 5, 8, STONE[4], e * 2.6, 0, -1.6);
      site.k.box(6.6, 0.4, 2.2, STONE[4], 0, 5, -1);
      for (let i = 0; i < 9; i++)
        site.k.cyl(0.12, 0.12, 0.9, 5, STONE[4], -2.9 + i * 0.72, 5.4, -1.9);
      site.k.box(6.6, 0.18, 0.3, STONE[4], 0, 6.3, -1.9);
    });
  };
  const ry = p.yaw;
  site.k.at(x, p.y, z, ry, () => site.lit.at(x, p.y, z, ry, put));
}

/** 4. Upper Barrakka: a garden behind two rows of arches, high above the Grand Harbour. */
function barrakka(site: Site, s: number): void {
  const { k, t } = site;
  const wall = t.wallOffset;
  for (let i = 0; i < 7; i++)
    for (const [d, h] of [
      [wall + 2.2, 6.4],
      [wall + 9.5, 6.4],
    ])
      beside(site, s - 34 + i * 5, d, () => {
        k.slab(rect(5.1, h + 2, 0, -2), 0.9, STONE[i % 3], 0, 0, 0, 0, [arch(3.5, 5.4, 0, -1.2)]);
        k.box(5.2, 0.35, 1.3, STONE[4], 0, h);
      });
  // A bust and flower beds between them.
  for (const i of [0, 2, 4])
    beside(site, s - 28 + i * 5, wall + 6, () => {
      k.box(3, 0.5, 3, STONE[4]);
      k.box(2.6, 0.5, 2.6, 0x4f8a3d, 0, 0.3);
      for (let a = 0; a < 6; a++)
        k.add(
          new THREE.IcosahedronGeometry(0.34).translate(Math.sin(a) * 0.9, 1, Math.cos(a) * 0.9),
          [0xe2574c, 0xf6c026, 0xe886b0][a % 3],
        );
      if (i === 2) {
        k.box(1, 2.4, 1, STONE[2]);
        k.at(0, 2.4, 0, 0, () => figure(k, 2.6, 0x4c5a44));
      }
    });
}

/** The guns of the saluting battery. */
function battery(site: Site, guns: { x: number; z: number }[], s: number): void {
  const { k, t } = site;
  guns.forEach((g, i) => {
    const p = t.pointAt(s + i * 4.4);
    // They point away from the road, over the harbour.
    k.at(g.x, p.y - 0.1, g.z, p.yaw - Math.PI / 2, () => {
      k.box(3.8, 0.25, 4.6, STONE[2], 0, -0.1);
      k.add(
        new THREE.CylinderGeometry(0.24, 0.42, 3.4, 9)
          .rotateX(-Math.PI / 2 + 0.06)
          .translate(0, 1.2, -0.7),
        0x26282a,
      );
      k.box(0.9, 0.6, 2, 0x5b4630, 0, 0.35, 0.3);
      for (const e of [-1, 1])
        for (const z of [-0.5, 1])
          k.add(
            new THREE.CylinderGeometry(0.42, 0.42, 0.2, 10)
              .rotateZ(Math.PI / 2)
              .translate(e * 0.6, 0.45, z),
            0x3a2c1e,
          );
    });
  });
}

/** 5. Fort St Angelo, across the Grand Harbour. */
function angelo(site: Site): void {
  const { k, lit } = site;
  const [x, z] = SPOTS.angelo;
  k.at(x, 0, z, 0, () => {
    const tier = (r: number, y: number, h: number, hex: number, sx = 1, sz = 1) =>
      k.add(
        new THREE.CylinderGeometry(r * 0.9, r, h, 8, 1)
          .scale(sx, 1, sz)
          .rotateY(0.4)
          .translate(0, y + h / 2, 0),
        hex,
      );
    tier(50, -4, 14, STONE[1], 0.98, 0.78);
    tier(38, 9, 9, STONE[3], 0.98, 0.78);
    tier(25, 17, 8, STONE[0], 1, 0.8);
    k.box(17, 7, 12, STONE[2], 4, 25, 0);
    k.box(6, 9, 6, STONE[0], -8, 25, 0);
    k.cyl(0.12, 0.2, 9, 5, 0xeeeeee, -8, 34, 0);
    k.detail(() => {
      for (let a = 0; a < 9; a++) k.box(0.2, 1.6, 1, 0x3b3226, -44.5 + a * 0.2, 4, -20 + a * 5);
    });
    k.box(4.4, 2.6, 0.1, 0xffffff, -5.8, 40, 0);
    k.box(2.2, 2.6, 0.12, 0xcf142b, -4.7, 40, 0);
  });
  lit.at(x, 0, z, 0, () => {
    for (let a = 0; a < 10; a++) lit.box(0.4, 1.4, 1, 0xffcf80, -37.6, 13, -18 + a * 4);
  });
}

/** 6. Marsaxlokk's church, its market stalls with their awnings, nets drying on the quay. */
function marsaxlokk(site: Site, s: number): void {
  const { k, t, rnd } = site;
  beside(site, s - 3, -(t.wallOffset + 13), () =>
    church(site, { w: 17, h: 11, tower: 17, depth: 22, dome: 4.6, hex: STONE[2] }),
  );
  for (let i = 0; i < 9; i++) {
    const at = s - 52 + i * 5.4 + (i > 4 ? 35 : 0);
    beside(site, at, -(t.wallOffset + 1.7), () => {
      const cloth = [0xd7263d, 0x1b7fbd, 0xf6c026, 0x1f8a5b][i % 4];
      for (const x of [-1.8, 1.8])
        for (const z of [0, 2.4]) k.cyl(0.05, 0.05, 2.7, 4, 0xdddddd, x, 0, z);
      for (let a = 0; a < 6; a++)
        k.box(0.68, 0.08, 3.1, a % 2 ? 0xffffff : cloth, -1.7 + a * 0.68, 2.65, 1.2);
      k.box(3.7, 0.9, 1.3, 0x8a6a49, 0, 0, 0.9);
      k.detail(() => {
        // Fish on ice, honey, lace.
        k.box(3.5, 0.12, 1.1, 0xeef6f8, 0, 0.9, 0.9);
        for (let a = 0; a < 7; a++)
          k.add(
            new THREE.SphereGeometry(0.2, 6, 4)
              .scale(0.55, 0.5, 1.7)
              .rotateY(rnd() - 0.5)
              .translate(-1.45 + a * 0.48, 1.08, 0.8),
            [0x9fb4bf, 0xe07b5a, 0x6f8fa0][a % 3],
          );
      });
    });
  }
}

/** 7. The Blue Grotto: arches of rock over the road, which here runs just above the water. */
function grotto(site: Site, s: number): void {
  const { k, t } = site;
  const rocky = (ds: number, thick: number, span: number, high: number, seed: number) =>
    across(site, s + ds, () => {
      const w = t.wallOffset;
      const g = new THREE.ExtrudeGeometry(
        (() => {
          const o = new THREE.Shape();
          o.moveTo(-(w + 24), -6);
          o.lineTo(-(w + 21), high * 0.75);
          o.lineTo(-w - 8, high + 3.4);
          o.lineTo(-2, high + 5.2);
          o.lineTo(w + 5, high + 3);
          o.lineTo(w + span * 0.75, high * 0.72);
          o.lineTo(w + span, -6);
          o.lineTo(w + span * 0.32, -6);
          o.lineTo(w + 1.4, high * 0.42);
          o.lineTo(w * 0.72, high * 0.82);
          o.lineTo(0, high);
          o.lineTo(-w * 0.76, high * 0.85);
          o.lineTo(-w - 1.2, high * 0.4);
          o.lineTo(-w - 2, -6);
          o.closePath();
          return o;
        })(),
        { depth: thick, bevelEnabled: false, steps: 3 },
      ).translate(0, 0, -thick / 2);
      // Knock the rock about, but never into the way.
      const rnd = mulberry32(seed);
      const p = g.getAttribute('position');
      const shift = new Map<string, number[]>();
      for (let i = 0; i < p.count; i++) {
        const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(1)).join();
        let v = shift.get(key);
        if (!v) shift.set(key, (v = [rnd() * 1.3, rnd() * 1.6, (rnd() - 0.5) * 2.6]));
        const x = p.getX(i);
        p.setXYZ(i, x + Math.sign(x) * v[0], p.getY(i) + v[1], p.getZ(i) + v[2]);
      }
      k.add(g, seed % 2 ? 0xd2bb8a : 0xc6ad7a);
    });
  rocky(-26, 9, 15, 9.5, 3);
  rocky(0, 17, 23, 13, 4);
  rocky(27, 8, 13, 10, 5);
}

/** 8. Ħaġar Qim: a temple of standing slabs, older than Stonehenge, under its white tent. */
function hagarQim(site: Site, s: number): void {
  const { k, t } = site;
  const rnd = mulberry32(3600);
  beside(site, s, -(t.wallOffset + 19), () => {
    const slab = (w: number, h: number, d: number, x: number, z: number, ry: number, y = 0) =>
      k.at(x, y + h / 2, z, ry, () =>
        k.add(
          boulder(w, h, d, Math.floor(rnd() * 1e6), 0.1),
          pick([0xd2b176, 0xc6a267, 0xdabd86], rnd),
        ),
      );
    // The doorway: two uprights and a lintel, then the facade's big slabs either side.
    for (const e of [-1, 1]) slab(1.3, 3.8, 1.5, e * 1.6, -9, 0);
    slab(5, 1.1, 1.8, 0, -9, 0, 3.7);
    for (const e of [-1, 1])
      for (let i = 0; i < 4; i++)
        slab(2.4, 3.6 - i * 0.2, 1.1, e * (3.7 + i * 2.35), -9 + i * i * 0.35, e * i * 0.16);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 1.55 + Math.PI * 1.72;
      slab(2.5, 2.8 + rnd() * 2.2, 1.1, Math.sin(a) * 11.5, -Math.cos(a) * 8.6 + 0.6, -a);
    }
    for (const [cx, cz] of [
      [-4.5, -2],
      [4.5, -2],
      [-3.6, 4],
      [4, 4],
    ])
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        slab(1.5, 1.8 + rnd() * 0.8, 0.7, cx + Math.sin(a) * 2.8, cz + Math.cos(a) * 2.6, a);
      }
    // The tallest stone, over five metres.
    slab(1.5, 5.6, 1.2, 9.4, 5.5, 0.4);
    // The shelter: a white skin stretched over arches.
    for (const x of [-15, 15])
      k.add(
        new THREE.TorusGeometry(14.5, 0.26, 5, 20, Math.PI)
          .rotateY(Math.PI / 2 + Math.sign(x) * 0.22)
          .scale(1, 0.92, 1)
          .translate(x, -0.6, 0),
        0xf2f2f0,
      );
    const skin = new THREE.PlaneGeometry(1, 1, 8, 8);
    const p = skin.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [u, v] = [p.getX(i) * 2, p.getY(i) * 2];
      const sag = 1 - 0.16 * (1 - u * u);
      p.setXYZ(
        i,
        u * 14.6,
        5.6 + 7.6 * sag * Math.cos(v * 1.05),
        v * 12.5 * (1 - 0.12 * (1 - u * u)),
      );
    }
    k.add(skin.clone(), 0xf7f6f1);
    skin.rotateZ(Math.PI).scale(1, 1, 1);
    const under = skin.toNonIndexed();
    // The same skin seen from below: turned inside out.
    const q = under.getAttribute('position');
    for (let i = 0; i < q.count; i++) q.setY(i, -q.getY(i) - 0.06);
    k.add(under, 0xe6e4dc);
  });
}

/** 9. Dingli: the radar's white ball inland, the little chapel at the very edge of the cliff. */
function dingli(site: Site, s: number): void {
  const { k, t } = site;
  beside(site, s + 34, -(t.wallOffset + 27), () => {
    k.box(12, 6, 12, 0xe9e4d8);
    k.cyl(5, 5.4, 5, 14, 0xd8d3c6, 0, 6);
    k.add(new THREE.IcosahedronGeometry(8.6, 2), 0xf8f8f6, up(18));
    k.detail(() => k.box(1.6, 2.4, 0.1, 0x3a5b74, 0, 0, -6.03));
  });
  beside(site, s - 34, t.wallOffset + 4.5, () => {
    k.box(6, 4.4, 7.5, STONE[2], 0, -0.8, 3.7);
    k.gableRoof(8, 6.2, 0.9, STONE[0], 0, 3.6, 3.7, Math.PI / 2);
    k.slab(
      [
        [-0.7, 0],
        [0.7, 0],
        [0.7, 1.3],
        [0, 2],
        [-0.7, 1.3],
      ],
      0.6,
      STONE[4],
      0,
      4.2,
      0.2,
    );
    k.detail(() => {
      k.slab(arch(1.4, 2.5), 0.12, 0x7a4a26, 0, 0, -0.05);
      k.box(1.2, 0.2, 0.2, STONE[4], 0, 6.6, 0.2);
    });
  });
  // Benches with the best view in Malta, and the warning not to go nearer.
  for (let i = 0; i < 4; i++)
    beside(site, s - 14 + i * 13, t.wallOffset + 3.4, () => {
      k.box(2.2, 0.14, 0.6, 0x7a4a26, 0, 0.5, 0);
      for (const x of [-0.8, 0.8]) k.box(0.16, 0.5, 0.5, STONE[4], x, 0, 0);
    });
}

/** 10. Mdina: the baroque gate over the road, walls either side, St Paul's, the way out. */
function mdina(site: Site, s: number): void {
  const { k, t } = site;
  across(site, s - 26, () => {
    gate(site, { open: 14.4, clear: 8.6, w: 23, h: 13, depth: 5 });
    // The arms and the scrolls over the arch.
    k.box(9, 3.4, 4, STONE[2], 0, 13.6);
    for (const e of [-1, 1]) {
      k.cyl(1.5, 1.5, 4, 12, STONE[4], e * 5.7, 13.6);
      k.at(e * 9.6, 13.6, 0, 0, () => {
        k.cyl(0.5, 0.7, 1.4, 8, STONE[4]);
        k.add(new THREE.SphereGeometry(0.8, 8, 6), STONE[4], up(2));
      });
      k.at(e * 26.5, 0, 0, 0, () => bastion(k, 30, 9.5, 6, STONE[1]));
      k.cyl(1.3, 0.5, 1.5, 6, STONE[0], e * 13, 8, -3.2);
      k.cyl(1.3, 1.3, 2.2, 6, STONE[0], e * 13, 9.5, -3.2);
      k.add(
        new THREE.SphereGeometry(1.35, 6, 4, 0, 7, 0, 1.6).translate(e * 13, 11.7, -3.2),
        STONE[1],
      );
    }
    k.detail(() => {
      k.slab(
        [
          [-1.3, 0.8],
          [0, 0],
          [1.3, 0.8],
          [1.3, 2.6],
          [-1.3, 2.6],
        ],
        0.4,
        0xcf142b,
        0,
        13.9,
        -2.1,
      );
      k.box(0.5, 1.8, 0.1, 0xffffff, 0, 14.4, -2.35);
      k.box(1.8, 0.5, 0.1, 0xffffff, 0, 15.1, -2.35);
      // Two lions with shields before the gate.
      for (const e of [-1, 1])
        k.at(e * 8.6, 0, -4.6, 0, () => {
          k.box(1.5, 2.6, 1.5, STONE[4]);
          k.add(boulder(1, 1.5, 1.4, 8 + e, 0.2).translate(0, 3.3, 0), STONE[1]);
          k.add(new THREE.SphereGeometry(0.6, 7, 6), STONE[1], up(4.3));
        });
    });
  });
  const [cx, cz] = SPOTS.mdinaCathedral;
  const p = t.pointAt(t.project(cx, 34, cz).s);
  const ry = Math.atan2(cx - p.x, cz - p.z);
  k.at(cx, p.y, cz, ry, () =>
    site.lit.at(cx, p.y, cz, ry, () =>
      church(site, { w: 24, h: 15, tower: 25, depth: 28, dome: 7.4, hex: STONE[1], red: true }),
    ),
  );
  // The Greeks' Gate, on the way out.
  across(site, t.project(-221, 33, 143).s, () => {
    gate(site, { open: 17.4, clear: 8.8, w: 23, h: 11.5, depth: 4, hex: STONE[3] });
    for (const e of [-1, 1]) k.at(e * 23, 0, 0, 0, () => bastion(k, 24, 8, 5, STONE[1]));
  });
}

/** 11. The Rotunda: one of the widest domes in the world, and the bomb that did not go off. */
function mosta(site: Site): void {
  const { k, lit, t } = site;
  const [x, z] = SPOTS.mostaDome;
  const p = t.pointAt(t.project(x + 40, 24, z).s);
  const ry = Math.atan2(x - p.x, z - p.z);
  const y = p.y;
  const r = 19;
  const work = () => {
    // The drum, its cornices and windows, and the dome with its carved ribs.
    k.cyl(r, r, 16, 36, STONE[0], 0, -2, 0);
    k.cyl(r + 0.7, r + 0.7, 0.8, 36, STONE[4], 0, 13.4);
    k.cyl(r * 0.93, r * 0.95, 4.4, 36, STONE[2], 0, 14);
    k.lathe(
      Array.from({ length: 9 }, (_, i): [number, number] => {
        const a = (i / 8) * 1.45;
        return [Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.86];
      }),
      36,
      0xd9c08a,
      0,
      18.3,
    );
    k.cyl(2, 2.3, 4, 12, STONE[4], 0, 34);
    k.lathe(
      [
        [2.3, 0],
        [1.9, 1.3],
        [0.4, 2.2],
        [0.1, 4],
        [0, 4.1],
      ],
      12,
      0xd9c08a,
      0,
      38,
    );
    k.detail(() => {
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        k.at(Math.sin(a) * r * 0.95, 14.9, Math.cos(a) * r * 0.95, a + Math.PI, () => {
          k.box(1.3, 2.4, 0.16, 0x33424b);
        });
        // Ribs.
        for (let b = 0; b < 7; b++) {
          const [f, g] = [(b / 8) * 1.45, ((b + 1) / 8) * 1.45];
          const from = new THREE.Vector3(
            Math.sin(a) * Math.cos(f),
            Math.sin(f) * 0.955,
            Math.cos(a) * Math.cos(f),
          ).multiplyScalar(r * 0.905);
          const to = new THREE.Vector3(
            Math.sin(a) * Math.cos(g),
            Math.sin(g) * 0.955,
            Math.cos(a) * Math.cos(g),
          ).multiplyScalar(r * 0.905);
          const len = from.distanceTo(to);
          k.add(
            new THREE.BoxGeometry(0.5, 0.4, len),
            STONE[4],
            new THREE.Matrix4().lookAt(from, to, new THREE.Vector3(0, 1, 0)).setPosition(
              from
                .add(to)
                .multiplyScalar(0.5)
                .setY(from.y + 18.3),
            ),
          );
        }
      }
    });
    // The portico: six Ionic columns below, a row above, a tower at each side.
    k.at(0, 0, -r - 3.6, 0, () => {
      k.box(23, 12.6, 6, STONE[2], 0, -2, 4.4);
      for (let i = 0; i < 6; i++) {
        k.cyl(0.55, 0.65, 8, 10, STONE[4], -6.5 + i * 2.6, 0, 0);
        k.box(1.7, 0.5, 1.5, STONE[4], -6.5 + i * 2.6, 8, 0);
      }
      k.box(17, 1.3, 3, STONE[4], 0, 8.5, 0.5);
      k.slab(
        [
          [-8.8, 0],
          [8.8, 0],
          [0, 3.4],
        ],
        2.4,
        STONE[2],
        0,
        9.8,
        0.5,
      );
      k.box(20, 0.5, 5, STONE[4], 0, -0.3, -0.6);
      for (const e of [-1, 1]) {
        k.box(5, 18, 5, STONE[0], e * 10.5, -2, 3.6);
        k.box(5.5, 0.5, 5.5, STONE[4], e * 10.5, 15.8, 3.6);
        k.box(3.9, 4.6, 3.9, STONE[2], e * 10.5, 16.2, 3.6);
        k.lathe(
          [
            [2.3, 0],
            [2, 1.1],
            [0.6, 2.1],
            [0.12, 3.6],
            [0, 3.7],
          ],
          10,
          0xd9c08a,
          e * 10.5,
          20.8,
          3.6,
        );
        k.detail(() => {
          k.slab(arch(1.7, 3.4), 0.1, 0x3b3226, e * 10.5, 16.7, 1.62);
          k.add(
            new THREE.CylinderGeometry(1.2, 1.2, 0.12, 14)
              .rotateX(Math.PI / 2)
              .translate(e * 10.5, 12.6, 1.05),
            0xf6f2e6,
          );
        });
      }
      lit.slab(arch(2.4, 5.2), 0.1, 0xffd58a, 0, 0, 1.32);
    });
  };
  k.at(x, y, z, ry, () => lit.at(x, y, z, ry, work));
  // On its pedestal: a copy of the bomb of 9 April 1942.
  const at = t.pointAt(t.project(x + 40, 24, z).s + 17, t.wallOffset + 3);
  k.at(at.x, at.y, at.z, 0, () => {
    k.box(2, 1.4, 2, STONE[4], 0, -0.4);
    k.cyl(0.55, 0.5, 1.7, 10, 0x4f5a4a, 0, 2.2);
    k.add(
      new THREE.SphereGeometry(0.55, 10, 6, 0, 7, 0, 1.6).rotateX(Math.PI).translate(0, 2.2, 0),
      0x4f5a4a,
    );
    k.cyl(0.6, 0.25, 0.8, 4, 0x4f5a4a, 0, 3.9);
    k.box(0.16, 0.8, 0.16, 0x8c8f90, 0, 1);
  });
}

/** 12. Popeye Village: the crooked timber houses of a film set, on the rocks round a small bay. */
function popeye(site: Site, s: number): void {
  const { k, t, terrain } = site;
  const rnd = mulberry32(1980);
  const walls = [0xf0dfae, 0xf4f1e6, 0xd98a52, 0x8db7a4, 0xe8c86a, 0xc9765a, 0xb9d0d6];
  const cabin = (w: number, h: number, dep: number, hex: number) => {
    const lean = (rnd() - 0.5) * 0.12;
    k.at(0, 0, 0, 0, () => {
      k.box(w, h + 5, dep, hex, 0, -5, dep / 2);
      // Planks.
      k.detail(() => {
        for (let y = 0.5; y < h; y += 0.62)
          k.box(w + 0.06, 0.07, dep + 0.06, 0x9c8a66, 0, y, dep / 2);
        k.box(1.2, 2.3, 0.12, pick([0xa3262a, 0x1d4f91, 0x7a4a26], rnd), -w * 0.2, 0, -0.05);
        for (const y of h > 4.6 ? [1.1, 4] : [1.1]) {
          k.box(1.5, 1.5, 0.1, 0xb5402f, w * 0.22, y - 0.15, -0.04);
          pane(site, 1.1, 1.1, w * 0.22, y, -0.09, 0.6);
        }
      });
      // A shingle roof with a sagging, crooked ridge.
      const rise = 2.4 + rnd() * 1.8;
      const o = 0.55;
      const g = new THREE.BufferGeometry();
      const v = (x: number, y: number, z: number) => [x, y, z];
      const [a, b] = [w / 2 + o, dep + o];
      const ridgeL = v(-a, h + rise * (1 + lean * 3), dep / 2 + lean * 6);
      const ridgeM = v(0, h + rise * 0.72, dep / 2 - lean * 5);
      const ridgeR = v(a, h + rise * (1.1 - lean * 3), dep / 2 + lean * 3);
      const f = [v(-a, h - 0.3, -o), v(0, h - 0.35, -o), v(a, h - 0.3, -o)];
      const r = [v(-a, h - 0.3, b), v(0, h - 0.35, b), v(a, h - 0.3, b)];
      const m = [ridgeL, ridgeM, ridgeR];
      const tri = [
        ...[0, 1].flatMap((i) => [f[i], m[i], m[i + 1], f[i], m[i + 1], f[i + 1]]),
        ...[0, 1].flatMap((i) => [r[i], m[i + 1], m[i], r[i], r[i + 1], m[i + 1]]),
        ...[f[0], r[0], m[0], f[2], m[2], r[2]],
      ].flat();
      g.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
      k.add(g, pick([0x9a938a, 0x8a8279, 0xa3917c, 0x9e5a48], rnd));
      k.box(0.9, 2.6, 0.9, 0xa5553c, w * 0.26, h + rise * 0.3, dep * 0.6);
    });
  };
  const fence = (len: number, y = 0) => {
    for (let x = -len / 2; x <= len / 2; x += 1.5) k.box(0.14, 1.1, 0.14, 0x9e3b2c, x, y, 0);
    for (const h of [0.45, 1]) k.box(len, 0.1, 0.08, 0x9e3b2c, 0, y + h, 0);
  };
  // On the land side, one row above another.
  for (let i = 0; i < 9; i++) {
    const back = i % 3 === 1 ? 8 : 0;
    const at = s - 44 + i * 9.4;
    const w = 5 + rnd() * 2.4;
    beside(site, at, -(t.wallOffset + 3.6 + back), () => {
      k.at(0, back * 0.42, 0, (rnd() - 0.5) * 0.3, () => {
        cabin(w, 3.6 + (i % 2) * 2.4, 6.5, walls[i % walls.length]);
        k.at(0, 0, -1.6, 0, () => fence(w + 2));
      });
    });
  }
  // On stilts over the bay.
  for (let i = 0; i < 4; i++) {
    const at = s - 38 + i * 21;
    const d = t.wallOffset + 6.5;
    const p = t.pointAt(at, d + 3);
    if (terrain.heightAt(p.x, p.z) > 3) continue;
    beside(site, at, d, () => {
      const y = -1.6;
      k.box(11, 0.3, 9, 0x9e4a38, 0, y - 0.3, 2);
      for (const x of [-5, 0, 5])
        for (const z of [-1.8, 6]) k.cyl(0.2, 0.2, 8, 5, 0x5a4532, x, y - 8, z);
      k.at(0, y, 0, 0, () => {
        cabin(6, 3.4, 5.5, walls[(i * 2 + 1) % walls.length]);
        k.at(0, 0, 6.3, 0, () => fence(10));
      });
    });
  }
  // A mast with a lookout's barrel.
  beside(site, s + 34, -(t.wallOffset + 3), () => {
    k.cyl(0.18, 0.28, 15, 6, 0x6d5136);
    k.cyl(1, 0.8, 1.6, 8, 0x8a5a34, 0, 11);
    k.box(5, 0.2, 0.2, 0x6d5136, 0, 9);
  });
}

/** 13. St Agatha's: the Red Tower, four turrets and a view as far as Gozo. */
function redTower(site: Site, s: number): void {
  const { k, t, terrain } = site;
  const red = 0xb23a2a;
  const p = t.pointAt(s, -(t.wallOffset + 17));
  beside(
    site,
    s,
    -(t.wallOffset + 17),
    () => {
      k.slab(
        [
          [-9.5, -6],
          [9.5, -6],
          [8.6, 3],
          [8.6, 10],
          [-8.6, 10],
          [-9.5, 0],
        ],
        17,
        red,
        0,
        0,
        8.5,
      );
      k.box(18.2, 0.5, 18, 0xc44b38, 0, 8.6, 8.5);
      for (const x of [-1, 1])
        for (const z of [0, 17]) {
          k.box(4.6, 6.4, 4.6, red, x * 7, 9.2, z + (z ? -1.6 : 1.6));
          for (let a = -1; a <= 1; a++)
            for (const e of [-1, 1]) {
              k.box(1, 1, 0.6, red, x * 7 + a * 1.8, 15.6, z + (z ? -1.6 : 1.6) + e * 2);
              k.box(0.6, 1, 1, red, x * 7 + e * 2, 15.6, z + (z ? -1.6 : 1.6) + a * 1.8);
            }
        }
      for (let a = -2; a <= 2; a++) k.box(1.2, 1, 0.7, red, a * 2, 10, 0.4);
      k.detail(() => {
        // The door is high up, over a stair and a little bridge.
        k.slab(arch(1.6, 2.8), 0.14, 0x4a2c1c, 0, 3.2, -0.5);
        for (let i = 0; i < 9; i++)
          k.box(2.4, 0.4, 0.62, STONE[2], 0, i * 0.36 - 0.2, -6.4 + i * 0.62);
        for (const x of [-4.6, 4.6]) pane(site, 0.7, 1.1, x, 5.8, -0.2, 1);
      });
      k.cyl(0.08, 0.12, 6, 5, 0xeeeeee, 0, 10, 8.5);
      k.box(1.3, 1.6, 0.08, 0xffffff, 0.7, 14.2, 8.5);
      k.box(1.3, 1.6, 0.08, 0xcf142b, 2, 14.2, 8.5);
    },
    Math.min(terrain.heightAt(p.x, p.z), t.pointAt(s).y + 3.4),
  );
}

/** 14. The ferry to Gozo: the road runs over its car deck, in at the stern, off at the bow. */
export const FERRY = { from: 0.5108, to: 0.5219 } as const;
function ferry(site: Site): void {
  const { k, t, lit } = site;
  const L = t.length;
  const [a, b] = [FERRY.from * L, FERRY.to * L];
  const mid = (a + b) / 2;
  const len = b - a;
  const p = t.pointAt(mid);
  const deck = t.pointAt(mid).y;
  const w = t.wallOffset;
  k.at(p.x, 0, p.z, p.yaw, () =>
    lit.at(p.x, 0, p.z, p.yaw, () => {
      // Two halves of a white and blue hull outside the deck, and the deck's own flanks.
      for (const e of [-1, 1]) {
        k.slab(
          [
            [-len / 2 + 1, -1.4],
            [len / 2 - 5, -1.4],
            [len / 2 - 1, deck + 0.4],
            [-len / 2, deck + 0.4],
          ].map(([x, y]) => [x, y]) as [number, number][],
          3.4,
          0x1d4f91,
          e * (w + 2.2),
          0,
          0,
          -Math.PI / 2,
        );
        k.box(3.4, 1.4, len - 4, 0xf4f6f7, e * (w + 2.2), deck + 0.3, -1);
        k.box(3.45, 0.35, len - 6, 0xf6c026, e * (w + 2.2), deck - 1, -2);
        // Passenger saloons on both sides, over them the bridge from side to side.
        k.box(3.2, 5.4, len * 0.6, 0xf4f6f7, e * (w + 2.3), deck + 1.6, -4);
        k.detail(() => {
          for (let i = 0; i < 9; i++)
            for (const y of [2.6, 5]) {
              const z = -4 - len * 0.27 + i * len * 0.067;
              (i % 3 ? lit : k).box(
                0.1,
                1.1,
                1.7,
                i % 3 ? 0xffe3ae : 0x2c4152,
                e * (w + 0.66),
                deck + y,
                z,
              );
              (i % 2 ? lit : k).box(
                0.1,
                1.1,
                1.7,
                i % 2 ? 0xffe3ae : 0x2c4152,
                e * (w + 3.95),
                deck + y,
                z,
              );
            }
        });
        // Lifeboats.
        k.add(
          new THREE.SphereGeometry(1, 8, 6)
            .scale(0.8, 0.7, 2.4)
            .translate(e * (w + 3.4), deck + 8, -9),
          0xf07818,
        );
      }
      k.box(2 * w + 7.8, 0.5, len * 0.42, 0xf4f6f7, 0, deck + 7, -2);
      k.box(2 * w + 5, 3, 7, 0xf4f6f7, 0, deck + 7.5, 1.5);
      k.detail(() => k.box(2 * w + 4.4, 1.2, 0.1, 0x2c4152, 0, deck + 8.8, 5.05));
      k.detail(() => k.box(2 * w + 4.4, 1.2, 0.1, 0x2c4152, 0, deck + 8.8, -2.05));
      for (const e of [-1, 1]) {
        k.box(2.2, 4.4, 3.4, 0x1d4f91, e * 4.6, deck + 7.5, -7.5);
        k.box(2.3, 1, 3.5, 0xf6c026, e * 4.6, deck + 10, -7.5);
      }
      k.cyl(0.12, 0.18, 6, 5, 0xeeeeee, 0, deck + 10.5, 2);
    }),
  );
  // The pontoon that a kart lands on if it jumps short.
  for (const d of [-w - 0.7, w + 0.7])
    for (let i = 0; i < 4; i++) {
      const q = t.pointAt(b + 4 + i * 6, d);
      k.cyl(0.45, 0.45, 9, 8, 0x33424b, q.x, -4, q.z);
      k.cyl(0.5, 0.5, 0.4, 8, 0xf6c026, q.x, 5, q.z);
    }
}

/** 15. Ġgantija, and the giantess who, they say, built it in a night with her child in her arms. */
function ggantija(site: Site, s: number): void {
  const { k, t } = site;
  const rnd = mulberry32(3600);
  const grey = [0xb9ab8c, 0xa99a7a, 0xc7ba9b, 0x9f9172];
  beside(site, s, -(t.wallOffset + 12), () => {
    const stack = (x: number, z: number, ry: number, n: number) => {
      let y = -0.6;
      for (let i = 0; i < n; i++) {
        const h = i === 0 ? 3 : 1.3 + rnd() * 0.7;
        k.at(x, y + h / 2, z, ry + (rnd() - 0.5) * 0.12, () =>
          k.add(boulder(2.9 - i * 0.1, h, 2, Math.floor(rnd() * 1e6), 0.2), pick(grey, rnd)),
        );
        y += h * 0.93;
      }
    };
    // Two temples side by side inside one great wall.
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const [x, z] = [Math.sin(a) * 18, -Math.cos(a) * 9.5 + 6];
      if (z < -1.5 && (Math.abs(x - 6) < 1.9 || Math.abs(x + 6) < 1.9)) continue;
      stack(x, z, -a, z > 6 ? 4 : 3);
    }
    for (const e of [-6, 6]) {
      for (const x of [-1.9, 1.9]) stack(e + x, -2.4, 0, 2);
      k.at(e, 4.9, -2.4, 0, () => k.add(boulder(6, 1, 2.2, 40 + e, 0.12), grey[2]));
    }
  });
  // Sansuna carries a slab on her head.
  beside(site, s + 27, -(t.wallOffset + 9), () => {
    const skin = 0xc98f63;
    k.cyl(1.5, 2.9, 7.6, 9, 0x8f5a3a, 0, -0.6);
    k.cyl(1.7, 1.45, 3.9, 9, 0x8f5a3a, 0, 6.9);
    k.add(new THREE.SphereGeometry(1.25, 10, 8), skin, up(12.3));
    k.add(new THREE.SphereGeometry(1.36, 9, 7).scale(1, 1, 0.9).translate(0, 12.6, 0.4), 0x2c1c14);
    for (const e of [-1, 1])
      k.add(
        new THREE.CylinderGeometry(0.36, 0.45, 5, 6).rotateZ(e * -0.32).translate(e * 2.2, 12, 0),
        skin,
      );
    k.at(0, 15, 0, 0.2, () => k.add(boulder(8, 2.1, 3.6, 77, 0.16), 0xb9ab8c));
    // The child, in a sling.
    k.add(new THREE.SphereGeometry(0.9, 8, 6).translate(0.5, 8.7, -1.7), 0xe8dcc0);
    k.add(new THREE.SphereGeometry(0.48, 8, 6).translate(0.95, 9.6, -1.9), skin);
    k.detail(() => {
      for (const e of [-1, 1])
        k.add(new THREE.SphereGeometry(0.15, 5, 4).translate(e * 0.45, 12.5, -1.16), 0x1d1410);
      k.box(3.2, 0.35, 3.2, 0xd8a43c, 0, 6.8, 0);
    });
  });
}

/** 16. The Citadel of Victoria, on its rock in the middle of the road's coils. */
function citadel(site: Site, s: number): void {
  const { k, t, terrain, lit } = site;
  const [x, z] = SPOTS.citadel;
  const y = terrain.heightAt(x, z) - 2;
  k.at(x, y, z, 0, () => {
    const points = 7;
    const r = 17;
    for (let i = 0; i < points; i++) {
      const a = (i / points) * Math.PI * 2 + 0.3;
      const n = ((i + 1) / points) * Math.PI * 2 + 0.3;
      const [ax, az, bx, bz] = [Math.sin(a) * r, Math.cos(a) * r, Math.sin(n) * r, Math.cos(n) * r];
      const m = (a + n) / 2;
      const len = Math.hypot(bx - ax, bz - az);
      k.at((ax + bx) / 2, 0, (az + bz) / 2, m + Math.PI, () =>
        bastion(k, len + 1, 9, 4, STONE[i % 2 ? 1 : 3]),
      );
      k.cyl(3.4, 4.2, 14, 6, STONE[0], ax, -4, az);
      k.cyl(0.9, 0.9, 2, 6, STONE[2], ax * 1.05, 10, az * 1.05);
      k.add(
        new THREE.SphereGeometry(1, 6, 4, 0, 7, 0, 1.6).translate(ax * 1.05, 12, az * 1.05),
        STONE[1],
      );
    }
    k.cyl(r - 1, r - 1, 8, points, STONE[1]);
  });
  const p = t.pointAt(s);
  const ry = Math.atan2(x - p.x, z - p.z);
  k.at(x, y + 8, z, ry, () =>
    lit.at(x, y + 8, z, ry, () => {
      k.at(0, 0, -5, 0, () => {
        lit.at(0, 0, -5, 0, () => {
          church(site, { w: 13, h: 9, tower: 9.6, depth: 16, hex: STONE[2] });
          // One bell tower only, at the back; the dome was never built (it is painted inside).
          k.box(4, 17, 4, STONE[0], 4.5, 0, 14);
          k.pyramid(4.6, 4.6, 4.5, STONE[1], 4.5, 17, 14);
          k.detail(() => k.slab(arch(1.4, 3), 0.1, 0x3b3226, 4.5, 12, 11.96));
        });
      });
      for (const e of [-1, 1])
        k.at(e * 11.5, 0, 1, 0, () => {
          k.box(6, 6.5, 8, STONE[e > 0 ? 3 : 0]);
          k.box(6.3, 0.4, 8.3, STONE[4], 0, 6.2);
        });
    }),
  );
  // Buttresses with battlements beside the road, as if it ran along the walls.
  for (const at of [-70, -44, -18, 12, 40, 66]) {
    for (const e of [-1, 1])
      beside(site, s + at, e * (t.wallOffset + 1.7), () => {
        k.box(4.6, 10.6, 2.2, STONE[1], 0, -8);
        for (const a of [-1.7, 0, 1.7]) k.box(0.9, 0.9, 0.7, STONE[0], a, 2.6, -0.6);
      });
  }
}

/** A windmill, as on many a Gozitan hill (that at Xagħra dates from 1725). */
function windmill(site: Site, s: number, d: number): void {
  const { k } = site;
  beside(site, s, d, () => {
    k.box(13, 5, 9, STONE[0], 0, -1, 4);
    k.cyl(2.7, 3.2, 13, 12, STONE[2], 0, -1, 4);
    k.cyl(0.4, 3, 2.2, 12, 0x7a4a26, 0, 12, 4);
    k.at(0, 11.4, 0.4, 0, () => {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.2;
        k.add(new THREE.BoxGeometry(0.22, 7, 0.18).translate(0, 3.6, 0).rotateZ(a), 0x7a4a26);
        k.add(
          new THREE.BoxGeometry(1.5, 4.8, 0.06).translate(0.85, 4.5, 0.05).rotateZ(a),
          0xf4eedd,
        );
      }
    });
    k.detail(() => k.slab(arch(1.3, 2.4), 0.12, PAINT[0], 3.5, 0, -0.56));
  });
}

/** Salt pans cut into the flat rock between the road and the sea, with their white heaps. */
function saltPans(site: Site, from: number, to: number): void {
  const { k, t, terrain } = site;
  const rnd = mulberry32(12);
  k.detail(() => {
    for (let s = from; s < to; s += 5.4)
      for (let d = t.wallOffset + 5; d < t.wallOffset + 30; d += 4.7) {
        const p = t.pointAt(s + (rnd() - 0.5) * 0.6, d);
        const y = terrain.heightAt(p.x, p.z);
        if (y < 0.7) continue;
        const y2 = y + 0.12;
        k.at(p.x, y2, p.z, p.yaw + (rnd() - 0.5) * 0.12, () => {
          k.box(4, 0.4, 4.6, 0xe9dcb8, 0, -0.3);
          k.box(3.3, 0.06, 3.9, pick([0x8fc7cc, 0xa9d8d8, 0xd8e8e4, 0xf4f4f0], rnd), 0, 0.1);
          if (rnd() < 0.16) k.cyl(0, 1, 1, 8, 0xffffff, 0, 0.12);
        });
      }
  });
}

/** 18. Comino's watchtower above the lagoon, parasols on the rocks. */
function comino(site: Site): void {
  const { k, terrain } = site;
  const [x, z] = [-196, -588];
  const y = terrain.heightAt(x, z);
  k.at(x, y - 1, z, 0.7, () => {
    k.box(13, 7, 13, STONE[1]);
    k.box(10.5, 8, 10.5, STONE[2], 0, 7);
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        k.box(3, 3.4, 3, STONE[0], a * 4.4, 14.4, b * 4.4);
        for (const e of [-1, 0, 1]) k.box(0.6, 0.7, 3, STONE[0], a * 4.4 + e * 1.15, 17.8, b * 4.4);
      }
    k.detail(() => {
      for (const s of [-1, 1]) k.box(0.9, 1.4, 0.1, 0x3b3226, s * 2.6, 10, -5.28);
    });
  });
  const rnd = mulberry32(88);
  for (let i = 0; i < 90; i++) {
    const [px, pz] = [-290 + rnd() * 120, -600 + rnd() * 130];
    const h = terrain.heightAt(px, pz);
    const d = site.t.project(px, 0, pz).d;
    if (h < 0.5 || h > 7 || Math.abs(d) < site.t.wallOffset + 5) continue;
    k.at(px, h, pz, rnd() * 3, () => {
      k.cyl(0.05, 0.05, 2.3, 4, 0xffffff);
      k.cyl(
        0.1,
        1.7,
        0.6,
        8,
        pick([0x1b7fbd, 0xffffff, 0xf6c026, 0xe2574c, 0x2a8a86], rnd),
        0,
        2.1,
      );
      k.box(0.8, 0.3, 2, 0xffffff, 1.3, 0.1);
    });
  }
}

/** 19. St Julian's: the tower of Portomaso, cafés round the bay, LOVE upside down. */
function julians(site: Site, s: number): void {
  const { k, lit, t, rnd } = site;
  const [x, z] = SPOTS.portomaso;
  const y = t.pointAt(s).y;
  const H = 62;
  k.at(x, y, z, 0.35, () =>
    lit.at(x, y, z, 0.35, () => {
      k.box(26, 6, 22, 0xd9cdb4, 0, -2);
      k.add(
        new THREE.CylinderGeometry(7.6, 7.6, H, 10, 1).scale(1, 1, 0.72).translate(0, H / 2, 0),
        0x3f6f93,
      );
      k.box(3.4, H + 5, 8.6, 0xe9e4d8, 7, 0, 0);
      for (let f = 1; f < 23; f++) k.box(15.4, 0.22, 11.2, 0xb9cfdc, -0.2, f * (H / 23), 0);
      k.box(9, 4, 6, 0x35536b, -1, H, 0);
      k.cyl(0.1, 0.2, 9, 5, 0xeeeeee, 0, H + 4, 0);
      // Offices with somebody still in, on every side.
      for (let f = 2; f < 23; f++)
        for (let i = 0; i < 12; i++) {
          if (rnd() < 0.45) continue;
          const a = (i / 12) * Math.PI * 2;
          lit.box(
            2,
            1.6,
            0.2,
            pick([0xfff0c4, 0xd9ecff, 0xffd58a], rnd),
            Math.sin(a) * 7.75,
            f * (H / 23) + 0.6,
            Math.cos(a) * 5.65,
            a,
          );
        }
      lit.box(3, 0.4, 3, 0xff4a3a, 0, H + 13);
    }),
  );
  // The monument in Spinola: its letters stand on their heads, to read right in the water.
  beside(site, s + 24, t.wallOffset + 5, () => {
    const c = 0xf4f1e6;
    k.box(14, 0.8, 3, STONE[2], 0, -0.6);
    const letters: ((x: number) => void)[] = [
      (q) => {
        k.box(0.8, 4, 0.9, c, q - 0.9, 0.2);
        k.box(2.4, 0.8, 0.9, c, q, 3.4);
      },
      (q) => k.slab(rect(2.7, 4, 0, 0), 0.9, c, q, 0.2, 0, 0, [rect(1.1, 2.4, 0, 0.8)]),
      (q) =>
        k.slab(
          [
            [-1.5, 0],
            [-0.7, 0],
            [0, 2.7],
            [0.7, 0],
            [1.5, 0],
            [0.5, 4],
            [-0.5, 4],
          ],
          0.9,
          c,
          q,
          0.2,
        ),
      (q) => {
        k.box(0.8, 4, 0.9, c, q - 0.9, 0.2);
        for (const h of [0, 1.6, 3.2]) k.box(2.4, 0.8, 0.9, c, q, 0.2 + h);
      },
    ];
    // Read from the road, left to right is +x to -x.
    letters.forEach((put, i) => k.at(-(i - 1.5) * -3.3, 0, 0, 0, () => put(0)));
  });
  // Café tables under parasols along the water.
  for (let i = 0; i < 12; i++)
    beside(site, s - 44 + i * 4.6 + (i > 6 ? 30 : 0), t.wallOffset + 2.8, () => {
      k.cyl(0.05, 0.05, 2.4, 4, 0xffffff);
      k.cyl(0.1, 1.6, 0.55, 6, [0xa3262a, 0xf4eedd, 0x1d4f91][i % 3], 0, 2.2);
      k.cyl(0.6, 0.6, 0.08, 8, 0xf4eedd, 0, 0.75);
      lit.box(0.16, 0.2, 0.16, 0xffc56b, 0, 0.83);
      for (const e of [-1, 1]) k.box(0.45, 0.5, 0.45, 0x7a4a26, e * 0.9, 0);
    });
}

/** 20. What Sliema looks out on: the great dome of the Carmelites and St Paul's spire. */
function skyline(site: Site): void {
  const { k, lit, rnd } = site;
  const [x, z] = SPOTS.carmel;
  const y = 16;
  k.at(x, y, z, 0, () =>
    lit.at(x, y, z, 0, () => {
      k.box(20, 20, 18, STONE[1], 0, -6);
      k.add(
        new THREE.CylinderGeometry(8.2, 8.4, 8, 16).scale(1.18, 1, 0.92).translate(0, 17, 0),
        STONE[0],
      );
      k.add(
        new THREE.LatheGeometry(
          domeProfile(8.3).map(([r, h]) => new THREE.Vector2(r, h * 1.28)),
          18,
        ).scale(1.18, 1, 0.92),
        0xd9c08a,
        up(21),
      );
      k.detail(() => {
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          (i % 2 ? lit : k).box(
            1.2,
            3.4,
            0.2,
            i % 2 ? 0xffd58a : 0x33424b,
            Math.sin(a) * 9.8,
            15,
            Math.cos(a) * 7.65,
            a,
          );
        }
      });
      // The Anglican spire beside it.
      k.box(5, 26, 5, STONE[2], -20, -6, 3);
      k.box(5.6, 0.5, 5.6, STONE[4], -20, 20, 3);
      k.cyl(1.9, 2.2, 5, 8, STONE[2], -20, 20, 3);
      k.cyl(0.05, 2.1, 17, 8, STONE[4], -20, 25, 3);
    }),
  );
  // The northern flank of Valletta: houses piled up the slope above the bastions.
  for (let i = 0; i < 17; i++) {
    const w = 8 + rnd() * 4;
    const px = 32 + i * 11.6;
    if (Math.abs(px - x) < 13 || Math.abs(px - x + 20) < 6) continue;
    const pz = -44 + rnd() * 5;
    const floors = 4 + Math.floor(rnd() * 3);
    k.at(px, 11, pz, 0, () =>
      lit.at(px, 11, pz, 0, () => townhouse(site, w, { floors, depth: 10, balconies: 0.35 })),
    );
  }
}

/** Pastizzi: hot pastries with ricotta or peas, and one the size of a car on the roof. */
function pastizzi(site: Site, s: number, d: number): void {
  const { k, lit } = site;
  beside(site, s, d, () => {
    k.box(5, 3, 3.6, 0x1f6b45);
    k.box(5.8, 0.25, 4.6, 0xf4eedd, 0, 3, -0.2);
    k.detail(() => {
      lit.box(3.8, 1.2, 0.1, 0xffe3ae, 0, 1.25, -1.84);
      k.box(4.2, 0.14, 0.9, 0xf4eedd, 0, 1.1, -2.1);
      for (let i = 0; i < 6; i++)
        k.add(
          new THREE.OctahedronGeometry(0.28)
            .scale(1.3, 0.6, 0.8)
            .translate(-1.5 + i * 0.6, 1.36, -2.1),
          0xd9963f,
        );
      for (let i = 0; i < 9; i++)
        k.box(0.62, 0.06, 1.1, i % 2 ? 0xffffff : 0xcf142b, -2.5 + i * 0.62, 2.75, -2.3);
    });
    // The giant: a boat-shaped leaf of pastry, open along the top.
    k.at(0, 4.5, 0, 0, () => {
      for (const [f, hex] of [
        [1, 0xc97f2c],
        [0.84, 0xe0a04a],
        [0.64, 0xf0be6e],
      ] as const)
        k.add(
          new THREE.SphereGeometry(1, 10, 7)
            .scale(2.9 * f, 1.15 / Math.sqrt(f), 1.35 * f)
            .translate(0, (1 - f) * 0.6, 0),
          hex,
        );
      k.add(new THREE.SphereGeometry(1, 8, 5).scale(1.4, 0.4, 0.42).translate(0, 1.3, 0), 0xfaf3df);
    });
  });
}

/** Lap distance of a sight. */
export const lapAt = (site: Pick<Site, 't'>, name: Sight): number => {
  const [x, z] = SIGHTS[name];
  return site.t.project(x, 10, z).s;
};

/** Build them all; each has its footprint recorded under its name. */
export function sights(site: Site, guns: { x: number; z: number }[]): void {
  const { k, t } = site;
  const at = (name: Sight) => lapAt(site, name);
  const wall = t.wallOffset;
  const all: [string, () => void][] = [
    ['Triton Fountain', () => fountain(site, t.pointAt(8).y)],
    ['City Gate', () => cityGate(site, 46)],
    ['Parliament', () => parliament(site, 65)],
    ["St John's", () => cathedral(site, at('cathedral'))],
    ['Upper Barrakka', () => barrakka(site, at('barrakka'))],
    ['Saluting Battery', () => battery(site, guns, at('barrakka') + 12)],
    ['Fort St Angelo', () => angelo(site)],
    ['Marsaxlokk', () => marsaxlokk(site, at('marsaxlokk'))],
    ['Blue Grotto', () => grotto(site, at('grotto'))],
    ['Ħaġar Qim', () => hagarQim(site, at('hagarQim'))],
    ['Dingli', () => dingli(site, at('dingli'))],
    ['Mdina', () => mdina(site, at('mdina'))],
    ['Mosta Rotunda', () => mosta(site)],
    ['Popeye Village', () => popeye(site, at('popeye'))],
    ['Red Tower', () => redTower(site, at('redTower'))],
    ['Gozo ferry', () => ferry(site)],
    ['Ġgantija', () => ggantija(site, at('ggantija'))],
    ['Citadel', () => citadel(site, at('citadel'))],
    ['windmill', () => windmill(site, at('window') + 128, -(wall + 13))],
    ['salt pans', () => saltPans(site, at('window') + 150, at('window') + 285)],
    ['Comino', () => comino(site)],
    ["St Julian's", () => julians(site, at('julians'))],
    ['Valletta skyline', () => skyline(site)],
    ['pastizzi', () => pastizzi(site, at('mosta') + 74, wall + 4.5)],
    ['pastizzi', () => pastizzi(site, at('sliema') - 70, wall + 4)],
  ];
  for (const [name, build] of all) k.named(name, build);
}
