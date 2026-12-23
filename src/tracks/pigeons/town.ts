import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../util/rng';
import { arch, type Kit, type Outline } from '../kit';
import { PIGEONS } from '../pigeons';
import type { Track } from '../track';
import { color, edgeAt, flat, ribbon, runsWhere, type Edge } from '../track-mesh';
import { smallNest, stick } from './props';

export const GROUND_Y = -0.3;

/** A place where a bird can sit. */
export interface Perch {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Tiled roofs begin where the road is this high; below, a brick wall holds it up. */
const EAVES = 6.2;
/** How far a roof slopes down from the road's edge: across, and down. */
const SLOPE = { inner: 8, outer: 13, drop: 5.2 };

const TILES = [0xc4573a, 0xa9452f, 0xd06b42, 0xb8503a, 0x9c4a38];
const WALLS = [0xf0d9a8, 0xe9b89a, 0xcfdcc0, 0xf3e6cf, 0xd9c0d0, 0xbfd3de];

/** Which house (0, 1, 2…) lap sample i is on: a new one about every 34 m. */
const houseAt = (t: Track, i: number) => Math.floor(t.sAt(i) / 34);

/** Is sample i's road carried by a house? */
export const onRoof = (t: Track, i: number) => t.py[i] > EAVES;

/** Over the roofs the lap bends to the left, so the left slope must be the shorter one. */
const reach = (side: number) => (side > 0 ? SLOPE.inner : SLOPE.outer);

/** Roofs and walls that carry the raised part of the road. */
export function raisedRoad(t: Track): THREE.Mesh[] {
  // Parts that cast shadows, and parts that need not.
  const cast: THREE.BufferGeometry[] = [];
  const plain: THREE.BufferGeometry[] = [];
  const wall = t.wallOffset;
  const brick = [0x9c5a44, 0xa8654c].map(color);
  const coping = color(0xd8cfc0);
  const plaster = WALLS.map(color);
  const tiles = TILES.map(color);
  const COURSES = 7;
  const strip = (
    a: Edge,
    b: Edge,
    paint: (i: number) => THREE.Color,
    [from, to]: [number, number],
    step: number,
    shadow = false,
  ) => {
    const g = ribbon(t, a, b, paint, step, from, to, false);
    (shadow ? cast : plain).push(g.toNonIndexed());
    g.dispose();
  };
  const roofs = runsWhere(t.n, (i) => onRoof(t, i), 0);
  const ramps = runsWhere(t.n, (i) => t.py[i] > 0.1 && !onRoof(t, i), 1);
  for (const side of [1, -1]) {
    const far = reach(side);
    const at = (f: number, lift = 0) =>
      edgeAt(t, side * (wall + far * f), -0.1 - SLOPE.drop * f + lift);
    const ground =
      (top: Edge): Edge =>
      (i) => {
        const [x, , z] = top(i);
        return [x, GROUND_Y - 0.2, z];
      };
    for (const run of roofs) {
      // Courses of tiles, each a little darker, overlapping like steps.
      for (let k = 0; k < COURSES; k++) {
        const paint = (i: number) =>
          tiles[(houseAt(t, i) + (((i >> 1) + k) % 5 === 0 ? 1 : 0)) % tiles.length];
        const low = (k + 1) / COURSES;
        strip(at(k / COURSES, 0.32), at(low, 0.32), paint, run, 2, k === COURSES - 1);
        strip(at(low, 0.32), at(low), () => tiles[1], run, 4);
      }
      // The house's wall under the eaves, and its gable ends.
      const eaves = edgeAt(t, side * (wall + far - 1.4), -SLOPE.drop * 0.86);
      strip(eaves, ground(eaves), (i) => plaster[houseAt(t, i) % plaster.length], run, 2, true);
      for (const [i, hex] of [
        [run[0], plaster[0]],
        [run[1] - 1, plaster[3]],
      ] as const) {
        const a = edgeAt(t, side * wall, -0.2)(i);
        const b = at(1, 0.1)(i);
        const c = eaves(i);
        const [d, e] = [ground(eaves)(i), ground(edgeAt(t, side * wall))(i)];
        const pos = [...a, ...b, ...c, ...a, ...c, ...d, ...a, ...d, ...e];
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        const col = Array.from({ length: 9 }, () => hex.toArray()).flat();
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.computeVertexNormals();
        plain.push(g);
      }
    }
    for (const run of ramps) {
      // On the way up and down: brick, with a stone coping.
      const top = edgeAt(t, side * wall, -0.35);
      strip(top, ground(top), (i) => brick[(i >> 1) % 2], run, 2, true);
      strip(edgeAt(t, side * (wall + 0.5), -0.3), top, () => coping, run, 2);
    }
  }
  return [cast, plain].map((parts) => {
    const m = new THREE.Mesh(mergeGeometries(parts), flat({ side: THREE.DoubleSide }));
    for (const g of parts) g.dispose();
    m.castShadow = parts === cast;
    m.receiveShadow = true;
    return m;
  });
}

/** What stands on the roofs: chimneys with nests, aerials, skylights, a weathercock. */
export function roofTop(kit: Kit, t: Track): { doves: Perch[]; mothers: Perch[]; cat: Perch } {
  const rnd = mulberry32(61);
  const doves: Perch[] = [];
  const mothers: Perch[] = [];
  const from = PIGEONS.roofs.from * t.length;
  const to = PIGEONS.roofs.to * t.length;
  const on = (s: number, side: number, f: number) => {
    const w = reach(side);
    const p = t.pointAt(s, side * (t.wallOffset + w * f));
    return { x: p.x, y: p.y - SLOPE.drop * f, z: p.z, yaw: p.yaw };
  };
  kit.named('roofs', () => {
    // Aerials beside the road; every collared dove loves an aerial.
    for (let k = 0; k < 7; k++) {
      const s = from + ((k + 0.3) / 7) * (to - from);
      const side = k % 2 ? 1 : -1;
      const p = on(s, side, side > 0 ? 0.55 : 0.4);
      const h = 9 + (k % 3) * 2;
      const steel = 0x8b9198;
      kit.at(p.x, p.y, p.z, p.yaw + 0.25, () => {
        kit.cyl(0.16, 0.2, h, 6, steel);
        stick(kit, { x: 0, y: h - 1, z: -4.5 }, { x: 0, y: h - 1, z: 4.5 }, 0.13, steel);
        for (let r = -4; r <= 4; r++)
          stick(
            kit,
            { x: -2.1 + Math.abs(r) * 0.12, y: h - 1, z: r },
            { x: 2.1 - Math.abs(r) * 0.12, y: h - 1, z: r },
            0.09,
            steel,
            3,
          );
      });
      const c = Math.cos(p.yaw + 0.25);
      const q = Math.sin(p.yaw + 0.25);
      for (const along of k % 3 === 0 ? [-2.4, 2.2] : [0.9])
        doves.push({
          x: p.x + q * along,
          y: p.y + h - 0.9,
          z: p.z + c * along,
          yaw: p.yaw - side * 1.35 + (rnd() - 0.5),
        });
    }
    // Chimneys, most with a nest on the lee side: eggs in one, chicks in the next.
    for (let k = 0; k < 6; k++) {
      const s = from + ((k + 0.75) / 6.3) * (to - from);
      const side = k % 2 ? -1 : 1;
      const p = on(s, side, 0.7);
      kit.at(p.x, p.y - 2, p.z, p.yaw, () => {
        kit.box(4.6, 7.4, 3.6, 0xa65a42);
        kit.box(5.4, 0.7, 4.4, 0xd8cfc0, 0, 7.4, 0);
        kit.cyl(0.8, 1, 2, 8, 0xc4673f, -1.5, 8.1, 0);
      });
      const nx = p.x + Math.cos(p.yaw) * 0.9;
      const nz = p.z - Math.sin(p.yaw) * 0.9;
      smallNest(kit, nx, p.y + 6.1, nz, 2.1, k % 3 === 1 ? 0 : 2, rnd);
      mothers.push({ x: nx, y: p.y + 6, z: nz, yaw: p.yaw + side * 1.5 });
    }
    // Skylights, looking at the sky.
    kit.detail(() => {
      for (let k = 0; k < 9; k++) {
        const side = k % 2 ? 1 : -1;
        const f = 0.5;
        const p = on(from + ((k + 0.1) / 9) * (to - from), side, f);
        const w = reach(side);
        const tilt = Math.atan2(SLOPE.drop, w);
        const m = new THREE.Matrix4()
          .makeTranslation(p.x, p.y + 0.55, p.z)
          .multiply(new THREE.Matrix4().makeRotationY(p.yaw))
          .multiply(new THREE.Matrix4().makeRotationZ(-side * tilt));
        kit.add(new THREE.BoxGeometry(4, 0.35, 4.6), 0xf3ede0, m);
        kit.add(new THREE.BoxGeometry(3.3, 0.45, 3.9), 0x7fb6d6, m);
      }
    });
    // A weathercock (of course it is a pigeon).
    const w = on((from + to) / 2, -1, 0.75);
    kit.at(w.x, w.y, w.z, w.yaw + 1.1, () => {
      kit.cyl(0.18, 0.25, 11, 6, 0x4a4f55);
      stick(kit, { x: -2.6, y: 8, z: 0 }, { x: 2.6, y: 8, z: 0 }, 0.14, 0x4a4f55);
      stick(kit, { x: 0, y: 8, z: -2.6 }, { x: 0, y: 8, z: 2.6 }, 0.14, 0x4a4f55);
      const bird: Outline = [
        [-3.4, 0.4],
        [-1, 0.6],
        [0.6, 1.9],
        [0.9, 3.4],
        [1.8, 3.8],
        [2.9, 3.1],
        [2, 2.9],
        [2.2, 1],
        [1, -0.2],
        [-0.8, -0.2],
      ];
      kit.slab(bird, 0.25, 0xd9a441, 0, 11, 0);
    });
  });
  const c = on(from + (to - from) * 0.62, 1, 0.95);
  return { doves, mothers, cat: { x: c.x, y: c.y + 0.9, z: c.z, yaw: c.yaw - Math.PI / 2 } };
}

/** The square's far sides: tall old houses all round, a town hall among them. */
export function houses(kit: Kit): void {
  const rnd = mulberry32(19);
  const roofs = [0xb5523a, 0x9c4636, 0x7d4a40, 0x5f6b73];
  const paints = [0xe8c98f, 0xd98f73, 0xa9c0a0, 0xe9dcc0, 0xc7a0a8, 0x9db8c8, 0xf0b56a, 0xcdb7d0];
  let k = 0;
  const house = (w: number) => {
    const paintHex = paints[k % paints.length];
    const floors = 3 + (k % 3);
    const fh = 21;
    const h = 24 + floors * fh;
    const D = 40;
    // The front faces -z in this frame.
    kit.box(w, h, D, paintHex, 0, 0, D / 2);
    kit.box(w + 1.5, 2.4, 2, 0xf6efe0, 0, 22, 0);
    kit.box(w + 2, 3, 3, 0xf6efe0, 0, h - 1, 0);
    const roof = roofs[k % roofs.length];
    if (k % 3 === 0) {
      // A stepped or curved gable to the square.
      const g: Outline = [
        [-w / 2, 0],
        [w / 2, 0],
        [w / 2, 7],
        [w / 3, 9],
        [w / 3.4, 18],
        [w / 6, 21],
        [w / 7, 29],
        [0, 34],
        [-w / 7, 29],
        [-w / 6, 21],
        [-w / 3.4, 18],
        [-w / 3, 9],
        [-w / 2, 7],
      ];
      kit.slab(g, 4, paintHex, 0, h, 2);
      kit.gableRoof(D, w, 28, roof, 0, h, D / 2 + 2, Math.PI / 2);
    } else kit.gableRoof(w + 2, D + 4, 26, roof, 0, h, D / 2);
    kit.detail(() => {
      const n = Math.max(2, Math.round(w / 17));
      for (let f = 0; f <= floors; f++) {
        for (let c = 0; c < n; c++) {
          const x = ((c + 0.5) / n - 0.5) * w;
          if (f === 0) {
            const door = c === n >> 1;
            kit.slab(arch(11, 18, 0, 0, 5), 0.8, door ? 0x5d3a28 : 0x46525c, x, 0, -0.2);
            continue;
          }
          const y = 25 + (f - 1) * fh + 3;
          kit.box(9.4, 15, 0.7, 0xfbf6ea, x, y - 0.8, -0.1);
          kit.box(7.2, 12.6, 0.8, (f * 5 + c + k) % 6 ? 0x4b6274 : 0xf6d98a, x, y + 0.4, -0.3);
          kit.box(0.7, 12.6, 0.9, 0xfbf6ea, x, y + 0.4, -0.4);
          if ((c + f * 2 + k) % 4 === 0) {
            // Geraniums on the sill.
            kit.box(9, 1.8, 2.4, 0x9a5f35, x, y - 1.5, -1.6);
            for (let q = 0; q < 4; q++)
              kit.add(
                new THREE.IcosahedronGeometry(1.5, 0),
                q % 2 ? 0xe23d4c : 0x4f8f45,
                new THREE.Matrix4().makeTranslation(x - 3.3 + q * 2.2, y + 1, -1.7),
              );
          }
        }
      }
    });
    k++;
  };
  const row = (x0: number, z0: number, x1: number, z1: number) => {
    // Houses side by side from one corner to the next, their fronts to the square.
    const len = Math.hypot(x1 - x0, z1 - z0);
    const yaw = Math.atan2(-(z1 - z0), x1 - x0);
    let s = 0;
    while (s < len - 20) {
      const w = Math.min(len - s, 40 + rnd() * 24);
      const m = s + w / 2;
      kit.at(x0 + ((x1 - x0) * m) / len, GROUND_Y, z0 + ((z1 - z0) * m) / len, yaw, () => house(w));
      s += w;
    }
  };
  kit.named('houses', () => {
    // West, south, east and north of the square, with a street mouth at each corner.
    row(-225, -190, -225, 190);
    row(-190, 215, 215, 215);
    row(245, 190, 245, -190);
    row(215, -215, -190, -215);
    // The town hall's tower looks over the northern row.
    kit.at(95, GROUND_Y, -238, 0, () => {
      kit.box(46, 178, 46, 0xe3cfa6);
      kit.box(51, 5, 51, 0xf6efe0, 0, 176, 0);
      kit.pyramid(50, 50, 30, 0x5f8f7f, 0, 181, 0);
      kit.box(17, 20, 17, 0xe3cfa6, 0, 198, 0);
      kit.pyramid(23, 23, 44, 0x5f8f7f, 0, 218, 0);
      kit.detail(() => {
        // The clock faces the square (+z): it is always five to twelve.
        const face = (r: number, hex: number, z: number) =>
          kit.add(
            new THREE.CylinderGeometry(r, r, 1, 32).rotateX(Math.PI / 2),
            hex,
            new THREE.Matrix4().makeTranslation(0, 152, 23 + z),
          );
        face(17, 0x3a3f45, 0.3);
        face(15, 0xfbf6ea, 0.6);
        for (const [len, w, a] of [
          [8.5, 1.7, 0.04],
          [13, 1.2, 0.52],
        ])
          kit.add(
            new THREE.BoxGeometry(w, len, 0.6).translate(0, len / 2, 0).rotateZ(a),
            0x24282c,
            new THREE.Matrix4().makeTranslation(0, 152, 24.4),
          );
        for (const y of [50, 88, 120]) kit.slab(arch(12, 19), 1, 0x46525c, 0, y, 23.2);
      });
    });
  });
}

/** Two street lamps with a wire between them over the road: seats with a view. */
export function wire(kit: Kit, t: Track): Perch[] {
  const s = PIGEONS.wire * t.length;
  const seats: Perch[] = [];
  const H = 15;
  const D = t.wallOffset + 5;
  const p = t.pointAt(s, 0);
  const at = (f: number) => {
    const q = t.pointAt(s, D * f);
    // The wire sags.
    return { x: q.x, y: p.y + H - 1.8 * (1 - f * f), z: q.z };
  };
  kit.named('wire', () => {
    for (const side of [1, -1]) {
      const a = at(side);
      kit.cyl(0.45, 0.8, H + 3 + p.y - GROUND_Y, 8, 0x3f4a45, a.x, GROUND_Y, a.z);
      kit.cyl(1.4, 1.4, 1, 8, 0x3f4a45, a.x, GROUND_Y, a.z);
      kit.lathe(
        [
          [0, 0],
          [0.9, 0],
          [1.6, 3],
          [2, 3.2],
          [0, 5],
        ],
        8,
        0xffe9b0,
        a.x,
        p.y + H + 3,
        a.z,
      );
    }
    for (let k = -8; k < 8; k++) stick(kit, at(k / 8), at((k + 1) / 8), 0.13, 0x2d3134, 4);
  });
  for (const f of [-0.72, -0.5, -0.33, -0.05, 0.12, 0.3, 0.62])
    seats.push({ ...at(f), yaw: p.yaw + (f === 0.12 ? 0 : Math.PI) });
  return seats;
}
