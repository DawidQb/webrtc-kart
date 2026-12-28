import * as THREE from 'three';
import { isLight } from '../../game/touch';
import { sendOnce } from '../../util/memory';
import { mulberry32 } from '../../util/rng';
import { pick } from '../paintings/things';
import { HOLE } from '../reef';
import { laneTable } from '../soup';
import type { Track, World } from '../track';
import type { Mood, Passer } from '../track-mesh';
import {
  Crowd,
  Escort,
  Lanterns,
  Residents,
  Schools,
  type Bearer,
  type Home,
  type Kart,
} from './colony';
import {
  anemone,
  ANEMONE_TIPS,
  anyCoral,
  ball,
  boulder,
  brain,
  clam,
  CORALS,
  fan,
  kelp,
  limb,
  rock,
  smoker,
  soft,
  sponge,
  staghorn,
  starfish,
  tube,
  urchin,
  whips,
  worms,
} from './corals';
import {
  angler,
  bathyscaphe,
  beamLight,
  circle,
  jelly,
  manta,
  moray,
  octopus,
  ribs,
  seahorse,
  shark,
  turtle,
  type Creature,
} from './creatures';
import { snow, surface, vents, Wake, whirl, type Vent } from './effects';
import { Fishes, type Kind } from './fish';
import { Bed, bedColour, holeGeometries, PIT, roadGeometries, vergeGeometries } from './ground';
import { moods } from './mood';
import { BUBBLES, Tide } from './tide';
import { LAMPS, Living, sea, water } from './water';
import { whales } from './whales';
import { HULL, wreck } from './wreck';
import { darkness, zone } from './zones';

type P3 = [number, number, number];
const TAU = Math.PI * 2;

/** Height of the surface above the reef (m). */
const SURFACE = 27;

/** A shoal that keeps to its place. */
interface Shoal {
  x: number;
  y: number;
  z: number;
  r: number;
  n: number;
  kind: Kind;
  size: number;
  speed: number;
}

export function buildReefScenery(t: Track, group: THREE.Group, disposables: { dispose(): void }[]) {
  const rnd = mulberry32(t.def.seed);
  const L = t.length;
  const w = water();
  const skin = sea(w, 'plain');
  const bed = new Bed(t);
  const near = laneTable([t], 40);
  /** Is there room for something `r` metres wide, away from the road? */
  const free = (x: number, z: number, r: number) => near(x, z).d > t.wallOffset + r + 0.4;
  const inPit = (x: number, z: number, r = 0) => Math.hypot(x - HOLE.x, z - HOLE.z) < PIT + 4 + r;
  const Z = (
    ['reef', 'kelp', 'wreck', 'wall', 'trench', 'whale', 'hole', 'garden'] as const
  ).reduce(
    (o, id) => ({ ...o, [id]: zone(t, id) }),
    {} as Record<Parameters<typeof zone>[1], ReturnType<typeof zone>>,
  );

  // ---------------------------------------------------------------- What is far is not drawn
  const parts: { o: THREE.Mesh; fine: THREE.Mesh[]; x: number; z: number; r: number }[] = [];
  const part = (m: THREE.Mesh, name: string, shadow: boolean) => {
    m.name = name;
    m.receiveShadow = true;
    m.castShadow = shadow;
    m.geometry.computeBoundingSphere();
    const { center, radius } = m.geometry.boundingSphere!.clone();
    const fine = [...m.children] as THREE.Mesh[];
    for (const d of fine) d.name = name;
    // Its origin in its middle: things are drawn from front to back, by where their origins are,
    // so that nothing is painted that something nearer will cover.
    for (const o of [m, ...fine]) o.geometry.translate(-center.x, -center.y, -center.z);
    m.position.copy(center);
    parts.push({ o: m, fine, x: m.position.x, z: m.position.z, r: radius });
    group.add(m);
    return m;
  };
  const sectors = (k: Living, name: string, shadow = false, size = 46) => {
    if (k.empty) return;
    for (const m of [...k.buildSectors(skin, size).children] as THREE.Mesh[]) part(m, name, shadow);
  };

  // ---------------------------------------------------------------- Ground
  const earth = sea(w, 'ground');
  for (const g of bed.geometries()) part(new THREE.Mesh(g, earth), 'bed', false);
  for (const g of vergeGeometries(bed)) part(new THREE.Mesh(g, earth), 'verge', false);
  for (const g of holeGeometries(bed)) part(new THREE.Mesh(g, earth), 'cliff', false);
  for (const g of roadGeometries(t)) part(new THREE.Mesh(g, earth), 'road', false);

  // ---------------------------------------------------------------- What grows
  const k = new Living();
  /** Bigger things, whose shadows are seen. */
  const big = new Living();
  const homes: Home[] = [];
  const vent: Vent[] = [];
  /** What one drives past closely is made rounder than what one only sees from afar. */
  const roundness = (d: number) => (Math.abs(d) < 13.5 ? 1.55 : Math.abs(d) < 19 ? 1.2 : 0.9);
  /** Build `fn` on the sea bed at (s, d); `y`: its height there. */
  const plant = (
    kit: Living,
    s: number,
    d: number,
    fn: (y: number) => void,
    sink = 0.15,
    turn = rnd() * TAU,
  ) => {
    const p = t.pointAt(s, d);
    const y = bed.at(p.x, p.z) - sink;
    kit.round = roundness(d);
    kit.at(p.x, y, p.z, turn, () => {
      fn(y);
      // On a steep slope it grows on a ledge.
      if (kit === k && bed.slope(p.x, p.z) > 0.55)
        boulder(k, 1.15, bedColour(p.x, y, p.z, 1).getHex(), [0, -0.4, 0], rnd, 0.6, 7);
    });
    kit.round = 1;
    return { ...p, y };
  };
  /** The same at the edge of the road, level with it. */
  const edge = (
    kit: Living,
    s: number,
    d: number,
    fn: (y: number) => void,
    h = 0,
    turn?: number,
  ) => {
    const p = t.pointAt(s, d);
    kit.round = roundness(d);
    kit.at(p.x, p.y + h, p.z, turn ?? rnd() * TAU, () => fn(p.y + h));
    kit.round = 1;
    return p;
  };
  const home = (s: number, across: number, r: number, h = -0.35) => {
    // Its tentacles do not reach the road.
    const d = Math.sign(across) * Math.max(Math.abs(across), t.wallOffset + 0.3 + r * 1.42);
    const p = edge(k, s, d, (y) => anemone(k, r, y, rnd, pick(ANEMONE_TIPS, rnd)), h);
    homes.push({ x: p.x, y: p.y + h, z: p.z, r });
    // It sits on a stone.
    edge(k, s, d, () => boulder(k, r * 0.95, 0x8a6f7a, [0, -r * 0.35, 0], rnd, 0.6, 8), h);
  };

  // A row of stones and small corals along both edges: that is how far one can go.
  const kerb = (from: number, to: number, sides: readonly number[]) => {
    for (const side of sides)
      for (let s = from; s < to; s += 1.75 + rnd() * 0.6) {
        const dark = darkness(t, s);
        const r = 0.5 + rnd() * 0.4;
        const f = rnd();
        edge(k, s, side * (t.wallOffset + 0.45 + r * 0.95), (y) => {
          const c = pick(CORALS, rnd);
          const grey = new THREE.Color(0x3c4452).lerp(new THREE.Color(0xa88f94), 1 - dark).getHex();
          if (f < 0.42 || dark > 0.75)
            boulder(k, r, dark < 0.5 && f < 0.2 ? c : grey, [0, r * 0.3, 0], rnd, 0.85, 6);
          else if (f < 0.62) brain(k, r * 0.8, c, rnd);
          else if (f < 0.8) soft(k, r * 1.7, c, y, rnd);
          else sponge(k, r * 1.9, c, rnd);
          if (dark > 0.6 && f < 0.3)
            k.glowing(0.9, () => ball(k, 0.13, 0x35e0ff, [0, r * 1.05, 0], [1, 0.6, 1], 5));
        });
      }
  };
  kerb(2, Z.wreck.from + 1, [1, -1]);
  kerb(Z.wreck.to - 3, Z.whale.from - 2, [1, -1]);
  kerb(Z.hole.from + 3, Z.hole.to, [-1]);
  kerb(Z.hole.to, L - 1, [1, -1]);

  /** Corals strewn on both sides from `from` to `to`, thicker near the road. */
  const strew = (from: number, to: number, gap: number, size: number, reach = 44) => {
    for (let s = from; s < to; s += gap * (0.6 + rnd() * 0.8))
      for (const side of [1, -1]) {
        const u = rnd() ** 1.7;
        const d = side * (12 + u * reach);
        const f = size * (0.7 + rnd() * 0.8 + u * 1.3);
        const p = t.pointAt(s, d);
        if (!free(p.x, p.z, f * 1.3) || inPit(p.x, p.z, f)) continue;
        // Not among the seats at the start.
        if (s > 3 && s < 48 && Math.abs(d) < 18.5) continue;
        // On a slope things go deeper into the ground, so that no side of them hangs in the water.
        const steep = Math.min(1.3, bed.slope(p.x, p.z));
        if (rnd() < 0.2)
          plant(
            big,
            s,
            d,
            (y) => rock(big, f * 1.25, bedColour(p.x, y, p.z, 1).getHex(), y, rnd),
            0.15 + steep * f * 0.8,
          );
        else if (steep < 0.9)
          plant(k, s, d, (y) => anyCoral(k, f, y, rnd), 0.15 + steep * f * 0.22);
      }
  };
  strew(-6, Z.kelp.from + 20, 1.7, 1.5);
  strew(Z.garden.from + 14, L - 6, 1.7, 1.5);
  strew(Z.kelp.from + 20, Z.wreck.from, 6, 1.4, 30);
  strew(Z.wreck.from, Z.wall.from + 20, 6.5, 1.5, 34);

  /** A pinnacle: rocks heaped up, grown over from top to bottom. */
  const pinnacle = (s: number, d: number, high: number, wide: number) => {
    const p = t.pointAt(s, d);
    if (!free(p.x, p.z, wide * 1.35) || inPit(p.x, p.z, wide)) return;
    const grown: P3[] = [];
    plant(
      big,
      s,
      d,
      (y) => {
        const n = Math.ceil(high / (wide * 0.6));
        for (let i = 0; i < n; i++) {
          const u = i / n;
          const r = wide * (1.12 - 0.5 * u) * (0.85 + rnd() * 0.3);
          const [x, z] = [(rnd() - 0.5) * wide * 0.4, (rnd() - 0.5) * wide * 0.4];
          const c = bedColour(p.x + i * 9, y + high * u, p.z, 1);
          boulder(big, r, c.getHex(), [x, high * u, z], rnd, 0.75, 10);
          for (let q = 0; q < 5; q++) {
            const a = rnd() * TAU;
            const up = high * u + r * 0.42;
            grown.push([x + Math.cos(a) * r * 0.82, up, z + Math.sin(a) * r * 0.82]);
          }
        }
      },
      0.15,
      0,
    );
    plant(
      k,
      s,
      d,
      (y) => {
        for (const [x, up, z] of grown)
          k.at(x, up, z, rnd() * TAU, () => anyCoral(k, 0.9 + rnd() * 1.1, y + up, rnd));
      },
      0.15,
      0,
    );
  };
  for (const [s, d, h, r] of [
    [52, 34, 12, 5],
    [88, -30, 9, 4.5],
    [124, 30, 15, 6],
    [190, -27, 13, 5],
    [214, 33, 11, 5],
    [262, 30, 16, 6],
    [286, -28, 9, 4],
    [Z.garden.from + 62, 30, 13, 5],
    [Z.garden.from + 118, -28, 12, 5],
    [Z.garden.from + 172, 30, 14, 5.5],
    [Z.garden.from + 214, -26, 9, 4],
  ])
    pinnacle(s, d, h, r);

  /** An arch over the road, of rock and coral. */
  const arch = (s: number, high: number, thick: number, c: number) =>
    edge(
      big,
      s,
      0,
      (y) => {
        const half = t.wallOffset + thick + 0.9;
        const n = 15;
        for (let i = 0; i <= n; i++) {
          const a = (i / n) * Math.PI;
          const at: P3 = [
            Math.cos(a) * half * 1.04,
            Math.sin(a) ** 0.8 * high - 0.6,
            (rnd() - 0.5) * 0.8,
          ];
          boulder(big, thick * (0.95 + rnd() * 0.3), i % 3 ? c : 0xa08478, at, rnd, 0.95, 9);
          for (let q = 0; q < 3; q++) {
            const b = a + (rnd() - 0.5) * 0.12;
            const to: P3 = [
              Math.cos(b) * (half + thick * 0.75),
              at[1] + Math.sin(a) * thick * 0.8,
              at[2] + (q - 1) * thick * 0.75,
            ];
            big.at(...to, rnd() * TAU, () => anyCoral(big, 0.75 + rnd() * 0.6, y + to[1], rnd));
          }
          // Soft corals hang from it, high enough.
          if (i > 3 && i < n - 3 && i % 2)
            big.at(at[0], at[1] - thick * 0.75, at[2], 0, () => {
              big.swaying(y + at[1], y + at[1] - 2.4, 0.25, () =>
                big.glowing(-0.7, () => {
                  for (let q = 0; q < 5; q++)
                    tube(
                      big,
                      [
                        [(q - 2) * 0.35, 0, 0],
                        [(q - 2) * 0.42, -0.7, 0.1],
                        [(q - 2) * 0.5, -1.2 - (q % 2) * 0.4, 0],
                      ],
                      0.09,
                      pick(CORALS, rnd),
                      5,
                      4,
                    );
                }),
              );
            });
        }
      },
      0,
      t.pointAt(s).yaw,
    );
  arch(172, 10.5, 2.2, 0xb87c8c);
  arch(Z.garden.from + 98, 10, 2.1, 0xb48a9c);
  arch(Z.garden.from + 187, 10.5, 2.3, 0xb8785a);

  // Anemones: here and there on the reef, one after another in the garden.
  for (let s = 58, i = 0; s < Z.kelp.from - 8; s += 15 + rnd() * 5, i++) {
    const side = i % 2 ? 1 : -1;
    home(s, side * (10.9 + rnd() * 0.9), 1.8 + rnd() * 0.6);
    if (i % 2 === 0) home(s + 4.2, side * (13.2 + rnd()), 1.4);
  }
  for (let s = Z.garden.from + 12, i = 0; s < L - 40; s += 9.5, i++)
    for (const side of [1, -1]) {
      if ((i + (side > 0 ? 0 : 1)) % 4 === 3) continue;
      const p = t.pointAt(s, side * 11);
      if (inPit(p.x, p.z, -3)) continue;
      home(s + side * 2, side * (10.8 + rnd() * 1), 1.7 + rnd() * 0.6);
      if (i % 2 === 0) home(s + 4 + side, side * (13.6 + rnd()), 1.35 + rnd() * 0.4, 0.1);
    }
  // Small things in the sand.
  for (let i = 0; i < 90; i++) {
    const s = rnd() < 0.6 ? rnd() * Z.kelp.to : Z.garden.from + 10 + rnd() * (Z.garden.length - 12);
    const d = (rnd() < 0.5 ? 1 : -1) * (9.6 + rnd() * 1.4);
    if (s > 3 && s < 48) continue;
    edge(
      k,
      s,
      d,
      () =>
        i % 3
          ? starfish(
              k,
              0.55 + rnd() * 0.35,
              pick([0xff7a3a, 0xe8405a, 0x4a7fe8, 0xf6c84a], rnd),
              rnd,
            )
          : urchin(k, 0.7 + rnd() * 0.4, rnd),
      0.05,
    );
  }
  // Giant clams, one of them with a pearl.
  for (const [s, d, r, pearl] of [
    [70, -11.6, 1.5, 0],
    [231, 12.2, 2.6, 1],
    [300, -12, 1.7, 0],
    [Z.garden.from + 54, -12.4, 2, 0],
    [Z.garden.from + 140, 12.6, 2.4, 1],
  ]) {
    edge(
      big,
      s,
      d,
      () => clam(big, r, rnd, !!pearl),
      -0.3,
      t.pointAt(s).yaw + (d > 0 ? -Math.PI / 2 : Math.PI / 2),
    );
    const p = t.pointAt(s, d);
    vent.push({ x: p.x, y: p.y + r * 0.6, z: p.z, high: 14, wide: 1.6, n: 18, size: 0.22 });
  }

  // ---------------------------------------------------------------- The start
  const seats: ConstructorParameters<typeof Crowd>[0][number][] = [];
  for (const side of [1, -1])
    for (const [row, d] of [10.9, 12.9, 14.9].entries()) {
      const h = 0.35 + row * 1.15;
      for (let s = 7; s < 45; s += 2.1) {
        const p = edge(big, s, side * d, () => {}, h);
        big.at(p.x, p.y - 1.2, p.z, p.yaw, () => {
          big.box(2, 1.2 + h, 2.16, [0xf28ca8, 0xf2b45a, 0x6cc7c0][row]);
          big.box(2.06, 0.18, 2.2, 0xfff0d8, 0, 1.1 + h);
        });
        const q = t.pointAt(s + (row % 2) * 1.05, side * d);
        seats.push({ x: q.x, y: p.y + h + 0.85, z: q.z, yaw: q.yaw - (side * Math.PI) / 2, s });
      }
    }
  {
    // The banner is painted like one of them.
    const p = t.pointAt(0);
    big.at(p.x, p.y + 6 - 0.62, p.z, p.yaw, () => {
      const wide = 2 * t.halfWidth + 3;
      for (const [x, b] of [
        [-0.3, 1.5],
        [0, 1.8],
        [0.31, 1.2],
      ]) {
        big.box(b + 0.5, 1.27, 0.34, 0x101014, x * wide, -0.015);
        big.box(b, 1.3, 0.38, 0xffffff, x * wide, -0.03);
      }
    });
  }

  // ---------------------------------------------------------------- Kelp
  for (let i = 0; i < 230; i++) {
    const s = Z.kelp.from - 6 + rnd() * (Z.kelp.length + 6);
    const d = (rnd() < 0.5 ? 1 : -1) * (11.8 + rnd() ** 1.6 * 29);
    const p = t.pointAt(s, d);
    if (!free(p.x, p.z, 1)) continue;
    plant(k, s, d, (y) => kelp(k, 9 + rnd() * 11, y, rnd));
  }

  // ---------------------------------------------------------------- The wreck
  const ship = new Living();
  wreck(ship, t, rnd, homes);
  {
    // An octopus has settled on the stern.
    const p = t.pointAt(Z.wreck.from + HULL.stern, 4.6);
    ship.at(p.x, p.y + 11.6, p.z, p.yaw, () => octopus(ship, p.y + 11.6, 1.7, 0xc2483e));
  }
  sectors(ship, 'wreck', true, 60);

  // ---------------------------------------------------------------- The wall
  for (let s = Z.wall.from + 12; s < Z.trench.from + 30; s += 2.6) {
    const dark = darkness(t, s);
    const d = -(11.6 + rnd() * 5);
    const p = t.pointAt(s, d);
    if (free(p.x, p.z, 1))
      plant(k, s, d, (y) => {
        const c = new THREE.Color(pick(CORALS, rnd))
          .lerp(new THREE.Color(0x8fb8d8), dark * 0.5)
          .getHex();
        const f = rnd();
        if (f < 0.45) fan(k, 2.6 + rnd() * 3, c, y, rnd);
        else if (f < 0.65) sponge(k, 2 + rnd() * 1.6, c, rnd);
        else if (f < 0.85) whips(k, 2.6 + rnd() * 2, c, y, rnd);
        else soft(k, 2 + rnd(), c, y, rnd);
      });
    if (rnd() < 0.4)
      edge(
        k,
        s,
        10.6 + rnd() * 0.8,
        (y) => whips(k, 1.7 + rnd() * 1.4, pick(CORALS, rnd), y, rnd),
        -0.6,
      );
  }

  // ---------------------------------------------------------------- The trench
  const deep = Z.trench;
  for (let s = deep.from; s < deep.to - 6; s += 3.2)
    for (const side of [1, -1]) {
      const d = side * (11 + rnd() * 7);
      if (rnd() < 0.42) plant(k, s, d, (y) => worms(k, 1.3 + rnd() * 1.8, y, rnd));
      else if (rnd() < 0.4)
        plant(big, s, d * 1.15, (y) => rock(big, 1.4 + rnd() * 2, 0x39414e, y, rnd, false));
      else if (rnd() < 0.5)
        // Something like a flower, that catches what sinks.
        plant(k, s, d, (y) => {
          const [h, c] = [1.6 + rnd() * 1.6, pick([0x5fd8ff, 0xb07aff, 0x7affb0, 0xff8ad0], rnd)];
          k.swaying(y, y + h, 0.25, () => {
            limb(k, [0, 0, 0], [0, h, 0], 0.06, 0.05, 0x8f9aa8, 4);
            k.glowing(0.8, () => {
              for (let q = 0; q < 8; q++) {
                const a = (q / 8) * TAU;
                limb(
                  k,
                  [0, h, 0],
                  [Math.cos(a) * 0.45, h + 0.3, Math.sin(a) * 0.45],
                  0.04,
                  0.015,
                  c,
                  3,
                );
              }
            });
          });
        });
    }
  for (const [into, d, h] of [
    [18, 14, 6],
    [44, -15, 8],
    [70, 16, 9],
    [76, 19, 6],
    [196, -14.5, 7],
    [203, -18, 10],
    [240, 15, 7],
    [264, -15, 6],
  ]) {
    const p = plant(big, deep.from + into, d, () => smoker(big, h, rnd));
    vent.push({ x: p.x, y: p.y + h, z: p.z, high: 15, wide: 5, n: 46, size: 0.8, smoke: true });
  }
  // The skeleton of a whale.
  for (let i = 0; i < 9; i++) {
    const s = deep.from + 112 + i * 7;
    const f = Math.sin(((i + 1.6) / 11) * Math.PI);
    edge(big, s, 0, () => ribs(big, 10.2 + 1.3 * f, 8 + 3.4 * f, i), 0, t.pointAt(s).yaw);
  }
  {
    // Its skull lies beside the road.
    edge(
      big,
      deep.from + 184,
      13.5,
      () => {
        const BONE = 0xd9d6c4;
        big.glowing(0.16, () => {
          boulder(big, 2.4, BONE, [0, 1.6, -1], rnd, 0.8, 10);
          tube(
            big,
            [
              [-0.6, 2, 0],
              [-0.9, 1.6, 4],
              [-0.1, 0.4, 8.5],
            ],
            0.5,
            BONE,
            12,
            6,
          );
          tube(
            big,
            [
              [0.6, 2, 0],
              [0.9, 1.6, 4],
              [0.1, 0.4, 8.5],
            ],
            0.5,
            BONE,
            12,
            6,
          );
          for (const x of [-1, 1])
            tube(
              big,
              [
                [x * 1.9, 0.9, -1.4],
                [x * 3, 0.1, 3],
                [x * 0.8, -0.2, 8.4],
              ],
              0.34,
              BONE,
              12,
              6,
            );
        });
        for (const x of [-1, 1]) ball(big, 0.7, 0x05070a, [x * 1.75, 1.8, 0.1], [0.7, 1, 1], 8);
      },
      -0.3,
      t.pointAt(deep.from + 184).yaw + Math.PI - 0.2,
    );
  }
  // Siphonophores: long chains of light, that wind over the road.
  for (const [from, turns, c, c2] of [
    [deep.from + 26, 2.5, 0x62f0ff, 0xff7ad8],
    [deep.from + 214, 2.2, 0xffb05a, 0x9a7aff],
  ] as const) {
    const pts: P3[] = [];
    const n = 90;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const a = u * turns * TAU + 0.6;
      const p = t.pointAt(from + u * 46, Math.cos(a) * 12.4);
      pts.push([p.x, p.y + 9.4 + Math.sin(a) * 3 + Math.sin(u * 20) * 0.3, p.z]);
    }
    k.round = 1.7;
    k.glowing(0.95, () => {
      for (let i = 0; i < n; i++) {
        limb(k, pts[i], pts[i + 1], 0.07, 0.07, c, 4);
        ball(k, 0.24 + 0.1 * (i % 3), i % 4 ? c : c2, pts[i], [1, 1.25, 1], 6);
        const [x, y, z] = pts[i];
        if (i % 2) limb(k, [x, y, z], [x + 0.2, y - 1 - (i % 5) * 0.3, z], 0.035, 0.01, c2, 3);
      }
      ball(k, 0.9, c2, pts[n], [1, 1.3, 1], 10);
    });
    k.round = 1;
  }

  // ---------------------------------------------------------------- The Blue Hole
  for (let s = Z.hole.from + 16; s < Z.hole.to - 6; s += 2.7) {
    const dark = darkness(t, s);
    const c = new THREE.Color(pick(CORALS, rnd)).lerp(new THREE.Color(0x7fa8c8), dark).getHex();
    const f = rnd();
    // Along the foot of its wall, and on the wall above.
    edge(k, s, t.wallOffset + 0.75, (y) => {
      if (f < 0.3) soft(k, 1.1 + rnd() * 0.6, c, y, rnd);
      else if (f < 0.55) sponge(k, 1.2 + rnd() * 0.7, c, rnd);
      else if (f < 0.7) staghorn(k, 1.1, c, rnd);
      else boulder(k, 0.5 + rnd() * 0.25, 0x6f7f8a, [0, 0.2, 0], rnd, 0.8, 7);
    });
    // Dripstone, from the time when this was a cave above the sea.
    if (rnd() < 0.55) {
      const p = t.pointAt(s, t.wallOffset - 3 + rnd() * 3.4);
      const roof = Array.from({ length: t.n }, (_, j) => j).find(
        (j) => t.py[j] > p.y + 6 && Math.hypot(t.px[j] - p.x, t.pz[j] - p.z) < 3.4,
      );
      if (roof !== undefined) {
        const y = t.py[roof] - 7.5;
        const h = 2 + rnd() * 3.2;
        k.at(p.x, y, p.z, 0, () =>
          limb(k, [0, 0.5, 0], [0, -h, 0], 0.5 + rnd() * 0.3, 0.05, 0x8d8a86, 6),
        );
      }
    }
  }
  for (const [f, r] of [
    [0.3, 1.2],
    [0.5, 1.3],
    [0.68, 1.4],
    [0.84, 1.4],
  ])
    home(Z.hole.from + f * Z.hole.length, t.wallOffset + 1.1, r, 0.2);

  // Where the road runs onto the whale and off it, rocks lie on both sides.
  for (const [s, turn] of [
    [Z.whale.from, -1],
    [Z.hole.from, 1],
  ])
    for (const side of [1, -1])
      for (let i = 0; i < 7; i++) {
        const r = 1.3 + rnd() * 1.1;
        const d = side * (t.wallOffset + 1 + r + (i % 3) * 1.5);
        edge(
          big,
          s + turn * (0.6 + i * 1.5),
          d,
          () => boulder(big, r, i % 2 ? 0x4a5260 : 0x5a5f6c, [0, 0, 0], rnd, 0.85, 9),
          -0.5,
        );
      }

  // An outcrop where the wall of the Blue Hole ends and the hole is open to the sea.
  for (let i = 0; i < 16; i++) {
    const r = 2 + rnd() * 1.6;
    const up = Math.floor(i / 6) * 2.4;
    edge(
      big,
      1518 + (i % 6) * 2.4,
      t.wallOffset + 2.4 + r + up * 0.35 + rnd() * 1.5,
      (y) => {
        rock(big, r, bedColour(i * 7, -12, 5, 1).getHex(), y, rnd, i > 8);
      },
      up - 0.8,
    );
  }

  sectors(k, 'growth');
  sectors(big, 'rocks', true);

  // ---------------------------------------------------------------- The whales
  const swimming = whales(t, w);
  group.add(swimming.group);

  // ---------------------------------------------------------------- Garden eels
  const eels = new THREE.InstancedMesh(
    (() => {
      const e = new Living();
      e.swaying(0, 1.6, 0.35, () => {
        tube(
          e,
          [
            [0, -0.3, 0],
            [0.05, 0.6, 0],
            [0, 1.3, 0.05],
            [0, 1.6, 0.3],
          ],
          0.085,
          0xf2e8d0,
          9,
          5,
        );
        ball(e, 0.12, 0xf2e8d0, [0, 1.62, 0.36], [0.8, 0.8, 1.4], 6);
        for (let q = 0; q < 4; q++) e.cyl(0.09, 0.09, 0.09, 5, 0xe08a3a, 0.03, 0.25 + q * 0.3, 0);
        for (const s of [1, -1]) ball(e, 0.04, 0x101010, [s * 0.08, 1.66, 0.4], [1, 1, 1], 4);
      });
      return e.build(skin).geometry;
    })(),
    skin,
    110,
  );
  const nests: { x: number; y: number; z: number; yaw: number; up: number }[] = [];
  for (let i = 0; nests.length < 110 && i < 900; i++) {
    const s = i % 2 ? 196 + rnd() * 60 : Z.garden.from + 104 + rnd() * 60;
    const d = (rnd() < 0.5 ? 1 : -1) * (9.7 + rnd() * 5);
    const p = t.pointAt(s, d);
    if (homes.some((h) => Math.hypot(h.x - p.x, h.z - p.z) < h.r + 0.7)) continue;
    const low = Math.max(bed.at(p.x, p.z), p.y - 0.5);
    nests.push({ x: p.x, y: low, z: p.z, yaw: rnd() * TAU, up: 1 });
  }
  eels.name = 'eels';
  eels.frustumCulled = false;
  group.add(eels);

  // ---------------------------------------------------------------- Creatures
  const at = (s: number, d: number, h: number): P3 => {
    const p = t.pointAt(s, d);
    return [p.x, p.y + h, p.z];
  };
  const face = (s: number, turn = Math.PI) => t.pointAt(s).yaw + turn;
  const creatures: Creature[] = [];
  const round = (s: number, d: number, h: number, r: number, speed: number, phase = 0) => {
    const [x, y, z] = at(s, d, h);
    return [circle(x, y, z, r, speed, phase), { x, z }] as const;
  };
  creatures.push(
    turtle(skin, ...round(110, 6, 8, 17, 2.6), 1.8),
    turtle(skin, ...round(250, -4, 8.5, 20, -2.4, 2), 1.5),
    turtle(skin, ...round(Z.garden.from + 130, 8, 9, 19, 2.8, 1), 2),
    turtle(skin, ...round(Z.garden.from + 60, -6, 10, 15, -2.2, 4), 1.4),
    manta(skin, ...round(295, 10, 13, 30, 5.5), 4.6),
    manta(skin, ...round(Z.wall.from + 60, 26, 9, 26, 5, 2), 5),
    manta(skin, ...round(Z.garden.from + 30, 20, 15, 28, -5, 1), 4),
    shark(skin, ...round(150, -24, 10, 24, 5.5), 2.1),
    shark(skin, ...round(Z.wreck.from + 60, 0, 25, 27, 6), 2.6),
    shark(skin, ...round(Z.wreck.from + 60, 0, 21, 24, 6, 3), 2.3),
    shark(skin, ...round(Z.wall.from + 110, 30, 6, 18, -6), 3),
  );
  for (let i = 0; i < 6; i++) {
    const r = 9 + (i % 3) * 3.5;
    creatures.push(
      shark(
        skin,
        circle(HOLE.x, -31 + i * 4.2, HOLE.z, r, i % 2 ? 5 : -5, i * 1.1),
        { x: HOLE.x, z: HOLE.z },
        2.5,
        true,
      ),
    );
  }
  for (let i = 0; i < 7; i++) {
    const s = Z.kelp.from + 14 + i * 13.5;
    const side = i % 2 ? 1 : -1;
    creatures.push(
      seahorse(
        skin,
        at(s, side * 10.6, 2.9),
        face(s, (side * -Math.PI) / 2 + Math.PI),
        pick([0xff9a3a, 0xf25a7a, 0xffd04a, 0xa86ad8], rnd),
        1.35,
      ),
    );
  }
  for (let i = 0; i < 6; i++) {
    const s = Z.wall.from + 26 + i * 31;
    creatures.push(
      moray(
        skin,
        at(s, -11.4, 2 + (i % 3) * 0.7),
        t.pointAt(s).yaw + Math.PI / 2 + 0.5,
        [0x6b8f3a, 0xc9a03a, 0x5a4a8a][i % 3],
      ),
    );
  }
  const JELLY = [0xff7ac8, 0x6ad8ff, 0xb48aff, 0xffb46a, 0x7affc8];
  for (let i = 0; i < 17; i++) {
    const s = deep.from - 34 + i * 19 + rnd() * 8;
    const over = i % 3 === 0;
    const d = over ? (rnd() - 0.5) * 10 : (i % 2 ? 1 : -1) * (10.5 + rnd() * 4.5);
    creatures.push(
      jelly(
        skin,
        at(s, d, over ? 15 + rnd() * 3 : 6 + rnd() * 8),
        1.1 + rnd() * 1.1,
        JELLY[i % 5],
        i * 1.3,
      ),
    );
  }
  for (let i = 0; i < 6; i++) {
    const s = Z.whale.from + 30 + i * 26;
    creatures.push(
      jelly(
        skin,
        at(s, (i % 2 ? 1 : -1) * (24 + rnd() * 10), 6 + rnd() * 8),
        1.8 + rnd(),
        JELLY[i % 5],
        i * 2.1,
      ),
    );
  }
  creatures.push(
    angler(skin, at(deep.from + 92, 14.5, 7.5), face(deep.from + 92, Math.PI + 0.75), 2.9),
    angler(skin, at(deep.from + 158, -15, 8.6), face(deep.from + 158, Math.PI - 0.8), 3.4),
    angler(skin, at(deep.from + 268, 14, 8), face(deep.from + 272, Math.PI + 0.7), 3),
  );
  const sub = bathyscaphe(
    skin,
    at(deep.from + 226, 17, 8.5),
    face(deep.from + 226, Math.PI + 0.55),
  );
  creatures.push(sub);
  for (const c of creatures) {
    c.step(0, 0, 999);
    c.object.traverse((o) => ((o as THREE.Mesh).castShadow = false));
    group.add(c.object);
  }

  // ---------------------------------------------------------------- The colony
  const fishes = new Fishes(w, 1500);
  group.add(fishes.mesh);
  const residents = new Residents(homes, t.def.seed);
  const crowd = new Crowd(seats);
  const schools = new Schools(t);
  const escort = new Escort();
  const bearers: Bearer[] = [];
  for (let s = Z.wall.from + 96; s < Z.whale.from - 4; s += 9.5)
    for (const side of [1, -1]) {
      const u = s + (side > 0 ? 0 : 4.7);
      const p = t.pointAt(u, side * (t.wallOffset + 0.75));
      const rise = (t.pointAt(u + 4).y - t.pointAt(u - 4).y) / 8;
      const up = new THREE.Vector3(-rise * Math.sin(p.yaw), 1, -rise * Math.cos(p.yaw)).normalize();
      bearers.push({ ...p, y: p.y + 2.35, yaw: p.yaw + Math.PI + side * 0.75, up });
    }
  const lanterns = new Lanterns(bearers);
  group.add(lanterns.bulbs, lanterns.halos);

  const shoals: Shoal[] = [];
  const shoal = (
    s: number,
    d: number,
    h: number,
    r: number,
    n: number,
    kind: Kind,
    size: number,
    speed = 2.4,
  ) => {
    const [x, y, z] = at(s, d, h);
    shoals.push({ x, y, z, r, n, kind, size, speed });
  };
  for (let i = 0; i < 9; i++) {
    const s = 60 + i * 31;
    const side = i % 2 ? 1 : -1;
    shoal(s, side * 17, 4 + (i % 3), 7, 16, (['anthias', 'chromis', 'tang'] as const)[i % 3], 0.75);
    if (i % 2)
      shoal(
        s + 12,
        -side * 15,
        3,
        6,
        7,
        (['butterfly', 'parrot'] as const)[(i >> 1) % 2],
        i % 4 === 1 ? 0.95 : 1.7,
        1.7,
      );
  }
  for (let i = 0; i < 7; i++) {
    const s = Z.garden.from + 24 + i * 33;
    const side = i % 2 ? -1 : 1;
    shoal(
      s,
      side * 17,
      5 + (i % 3),
      7,
      16,
      (['chromis', 'anthias', 'butterfly'] as const)[i % 3],
      0.8,
    );
  }
  shoal(Z.kelp.from + 40, 14, 5, 7, 18, 'silver', 1.1, 3);
  shoal(Z.kelp.from + 75, -14, 6, 7, 18, 'silver', 1.1, -3);
  shoal(Z.wreck.from + 34, 0, 6.8, 6, 20, 'silver', 0.9, 2);
  shoal(Z.wreck.from + 74, 0, 7.4, 6, 18, 'anthias', 0.8, -2);
  shoal(Z.wall.from + 40, -16, 6, 7, 18, 'anthias', 0.85);
  shoal(Z.wall.from + 84, 16, 3, 8, 20, 'silver', 1.3, 3.4);

  // ---------------------------------------------------------------- Water
  const top = surface(w, SURFACE);
  const dust = snow(w);
  const wake = new Wake(w);
  const silver = whirl(w);
  group.add(top, dust, wake.points, silver);
  for (const s of [108, 205, 268, Z.garden.from + 84, Z.garden.from + 160, Z.kelp.from + 60]) {
    const [x, , z] = at(s, (rnd() < 0.5 ? 1 : -1) * 12.5, 0);
    vent.push({ x, y: bed.at(x, z), z, high: 22, wide: 1.8, n: 34, size: 0.3 });
  }
  vent.push({
    x: HOLE.x,
    y: -52,
    z: HOLE.z,
    high: 52,
    wide: 13,
    n: 420,
    size: 0.95,
    every: BUBBLES,
  });
  vent.push({ x: HOLE.x, y: -48, z: HOLE.z, high: 48, wide: 8, n: 90, size: 0.5 });
  const spout = t.pointAt(Z.whale.from + 0.83 * Z.whale.length);
  vent.push({ x: spout.x, y: spout.y, z: spout.z, high: 12, wide: 3.2, n: 70, size: 0.42 });
  group.add(vents(w, vent));

  // Sunbeams: on the reef, in the kelp, through the deck of the ship, and one great one.
  const rays = beamLight(0xcffcf0, 0.1, 0.7, w.uTime);
  const shafts: { m: THREE.Mesh; x: number; z: number }[] = [];
  const shaft = (x: number, y: number, z: number, high: number, r: number, mat = rays) => {
    const g = new THREE.CylinderGeometry(r * 0.55, r, high, 14, 1, true).translate(0, high / 2, 0);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    m.rotation.set(0.2, 0, -0.24);
    m.name = 'beam';
    group.add(m);
    shafts.push({ m, x, z });
  };
  for (const s of [40, 76, 100, 134, 158, 196, 226, 250, 284, 312])
    shaft(...at(s, (rnd() - 0.5) * 30, -1), 30, 2 + rnd() * 2.4);
  for (let i = 0; i < 9; i++)
    shaft(...at(Z.kelp.from + 6 + i * 11, (rnd() - 0.5) * 34, -1), 34, 1.6 + rnd() * 2);
  for (const u of [26, 47, 63, 80]) shaft(...at(Z.wreck.from + u, (rnd() - 0.5) * 9, 0), 40, 1.7);
  for (let i = 0; i < 8; i++)
    shaft(...at(Z.garden.from + 40 + i * 26, (rnd() - 0.5) * 30, -1), 27, 2 + rnd() * 2.4);
  const great = beamLight(0x9fe8ff, 0.13, 0.25, w.uTime);
  {
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(15, 11, 74, 28, 1, true).translate(0, 0, 0),
      great,
    );
    m.position.set(HOLE.x, -15, HOLE.z);
    m.name = 'beam';
    group.add(m);
    shafts.push({ m, x: HOLE.x, z: HOLE.z });
  }

  // The karts: a bubble of air round every driver's head, and their headlights.
  const helmets = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.62, 16, 12),
    new THREE.MeshStandardMaterial({
      color: 0xdffcff,
      transparent: true,
      opacity: 0.2,
      roughness: 0.05,
      metalness: 0.1,
      depthWrite: false,
    }),
    8,
  );
  helmets.name = 'helmets';
  helmets.frustumCulled = false;
  helmets.count = 0;
  const cones = Array.from({ length: LAMPS }, () => {
    const m = new THREE.Mesh(
      new THREE.ConeGeometry(4.6, 17, 18, 1, true).translate(0, -8.5, 0).rotateX(-Math.PI / 2),
      beamLight(0xfff0cc, 0.12),
    );
    m.rotation.order = 'YXZ';
    m.name = 'beam';
    m.visible = false;
    group.add(m);
    return m;
  });
  group.add(helmets);

  // (All this stands still: a phone need not keep what the GPU has.)
  if (isLight()) for (const { o, fine } of parts) for (const m of [o, ...fine]) sendOnce(m);
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.geometry) return;
    disposables.push(m.geometry);
    for (const q of [m.material].flat()) {
      disposables.push(q);
      const { map } = q as THREE.MeshBasicMaterial;
      if (map) disposables.push(map);
    }
  });

  // Where the camera is: known from the last frame.
  const eye = new THREE.Vector3(NaN, 0, 0);
  const size = new THREE.Vector2();
  fishes.mesh.onBeforeRender = (r, _s, camera) => {
    eye.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(look);
    // Points are sized in pixels.
    w.uHigh.value = r.getDrawingBufferSize(size).y;
    const px =
      (r.getDrawingBufferSize(size).y / 2) *
      (camera as THREE.PerspectiveCamera).projectionMatrix.elements[5];
    for (const p of [dust, wake.points, group.getObjectByName('vents') as THREE.Points])
      (p.material as THREE.ShaderMaterial).uniforms.uScale.value = px;
  };
  const look = new THREE.Vector3(0, 0, 1);
  /** How far in front of the camera a kart is (m). */
  const ahead = (q: Kart) => (q.x - eye.x) * look.x + (q.z - eye.z) * look.z;
  const light = moods(t);
  let mood: Mood = light(0, 0);
  let last = 0;
  const karts: (Kart & { speed: number })[] = [];
  const o = new THREE.Object3D();
  o.rotation.order = 'YXZ';

  const update = (
    time: number,
    passers: readonly Passer[] = [],
    world?: World | null,
    when = 0,
  ): void => {
    const dt = Math.min(0.1, Math.max(0, time - last));
    last = time;
    const tide = world instanceof Tide ? world : null;
    const race = Math.max(0, when);
    const night = tide?.night(when) ?? 0;

    // The karts: which way they go is seen from where they were.
    karts.length = passers.length;
    passers.forEach((p, i) => {
      const y = p.y ?? t.project(p.x, 0, p.z).centerY;
      const was = karts[i];
      if (!was || Math.hypot(p.x - was.x, p.z - was.z) > 12) {
        const q = t.project(p.x, y, p.z);
        karts[i] = { x: p.x, y, z: p.z, yaw: Math.atan2(q.tx, q.tz), speed: 0 };
        return;
      }
      const [dx, dz] = [p.x - was.x, p.z - was.z];
      const far = Math.hypot(dx, dz);
      if (far > 0.04) {
        const turn = Math.atan2(dx, dz) - was.yaw;
        was.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 12);
      }
      was.speed = dt > 0 ? far / dt : was.speed;
      [was.x, was.y, was.z] = [p.x, y, p.z];
    });

    if (Number.isNaN(eye.x)) eye.set(...at(0, 0, 3));
    const here = t.project(eye.x, eye.y - 2.5, eye.z).s;
    const dark = darkness(t, here);
    mood = light(here, night);
    w.uSkyLow.value.setHex(mood.sky);
    w.uSkyTop.value.setHex(mood.skyTop);
    w.uTime.value = time;
    w.uRace.value = race;
    w.uDark.value = Math.max(dark, 0.5 * night);
    w.uSpawn.value = night;
    const u = (top.material as THREE.ShaderMaterial).uniforms;
    u.uFog.value.setHex(mood.fog);
    u.uFar.value = mood.fogFar;
    top.visible = eye.y > -34;

    // The nearest karts light their way.
    const lit = [...karts].sort(
      (a, b) => Math.hypot(a.x - eye.x, a.z - eye.z) - Math.hypot(b.x - eye.x, b.z - eye.z),
    );
    for (let i = 0; i < LAMPS; i++) {
      const q = lit[i];
      const on = !!q && w.uDark.value > 0.03;
      // (Not of those behind the camera: it would look out of their beam.)
      cones[i].visible = on && ahead(q) > 1;
      if (!on) {
        w.uLampP.value[i].set(0, -9999, 0);
        continue;
      }
      const [s, c] = [Math.sin(q.yaw), Math.cos(q.yaw)];
      w.uLampP.value[i].set(q.x + s * 0.9, q.y + 0.8, q.z + c * 0.9);
      w.uLampD.value[i].set(s, -0.1, c).normalize();
      cones[i].position.set(q.x + s * 1.2, q.y + 0.6, q.z + c * 1.2);
      cones[i].rotation.set(0.02, q.yaw, 0);
      (cones[i].material as THREE.ShaderMaterial).uniforms.uOn.value = w.uDark.value;
    }
    helmets.count = Math.min(8, karts.length);
    karts.slice(0, 8).forEach((q, i) => {
      o.position.set(q.x - Math.sin(q.yaw) * 0.12, q.y + 1.52, q.z - Math.cos(q.yaw) * 0.12);
      o.rotation.set(0, q.yaw, 0);
      o.scale.setScalar(1);
      o.updateMatrix();
      helmets.setMatrixAt(i, o.matrix);
    });
    helmets.instanceMatrix.needsUpdate = true;
    wake.step(dt, karts);

    // What can be seen at all.
    const see = mood.fogFar + 6;
    for (const p of parts) {
      const far = Math.hypot(p.x - eye.x, p.z - eye.z) - p.r;
      p.o.visible = far < see;
      // What is small is only drawn close by.
      for (const d of p.fine) d.visible = far < 26;
    }
    for (const { m, x, z } of shafts)
      m.visible = Math.hypot(x - eye.x, z - eye.z) < 130 && night < 1;
    rays.uniforms.uOn.value = 1 - night * 0.7;
    great.uniforms.uOn.value = 1 - night * 0.45;
    silver.visible = Math.hypot(HOLE.x - eye.x, HOLE.z - eye.z) < 170;
    swimming.update(time, race, eye);

    for (const c of creatures) {
      const far = Math.hypot(c.home.x - eye.x, c.home.z - eye.z);
      c.object.visible = far < Math.min(170, see + 20);
      if (!c.object.visible) continue;
      let close = Infinity;
      for (const q of karts) close = Math.min(close, Math.hypot(q.x - c.home.x, q.z - c.home.z));
      c.step(time, dt, close);
      c.object.traverse((q) => q.name === 'halo' && q.lookAt(eye));
    }

    // Garden eels: gone into the sand as soon as anybody comes near.
    if (eels.visible)
      nests.forEach((e, i) => {
        let close = Infinity;
        for (const q of karts) close = Math.min(close, Math.hypot(q.x - e.x, q.z - e.z));
        const to = close < 13 ? 0 : 1;
        e.up += (to - e.up) * (1 - Math.exp(-dt * (to ? 0.7 : 8)));
        o.position.set(e.x, e.y - 1.75 * (1 - e.up), e.z);
        o.rotation.set(0, e.yaw, 0);
        o.scale.setScalar(1.15);
        o.updateMatrix();
        eels.setMatrixAt(i, o.matrix);
      });
    eels.instanceMatrix.needsUpdate = true;

    // Fish.
    fishes.begin();
    for (const side of [1, -1]) {
      // Two great ones on the posts of the start banner.
      const p = t.pointAt(0, side * (t.halfWidth + 1.2));
      if (Math.hypot(p.x - eye.x, p.z - eye.z) < 150)
        fishes.put(
          'clown',
          p.x,
          p.y + 7.9 + 0.2 * Math.sin(time * 1.3 + side),
          p.z,
          3.1,
          p.yaw + Math.PI - side * 0.9 + 0.2 * Math.sin(time * 0.7),
          0,
          0.06 * Math.sin(time),
          time * 6 + side,
        );
    }
    crowd.step(fishes, time, eye);
    residents.step(fishes, dt, time, eye, karts, night);
    if (tide) schools.step(fishes, time, race, eye, tide.schools(when), karts, night);
    lanterns.step(fishes, dt, time, eye, karts);
    escort.step(fishes, dt, time, karts, night, w.uDark.value);
    if (sub.object.visible)
      fishes.put(
        'clown',
        sub.captain.x,
        sub.captain.y,
        sub.captain.z,
        1.35,
        sub.turn() + 0.3 * Math.sin(time * 0.9),
        0,
        0,
        time * 8,
        1,
        0.6,
      );
    for (const q of shoals) {
      if (Math.hypot(q.x - eye.x, q.z - eye.z) > 115) continue;
      for (let i = 0; i < q.n; i++) {
        const f = i / q.n;
        const r = q.r * (0.45 + 0.55 * ((i * 0.618) % 1));
        const turn = Math.sign(q.speed);
        const a = f * TAU * 1.0 + (time * q.speed) / q.r + 0.4 * Math.sin(time * 0.3 + i);
        fishes.put(
          q.kind,
          q.x + Math.cos(a) * r,
          q.y + 1.5 * Math.sin(i * 2.7 + time * 0.4) + ((i * 0.37) % 1) * 1.6,
          q.z + Math.sin(a) * r,
          q.size * (0.8 + 0.4 * ((i * 0.77) % 1)),
          Math.atan2(-Math.sin(a) * turn, Math.cos(a) * turn),
          0,
          -0.15 * turn,
          time * 12 + i * 1.3,
        );
      }
    }
    fishes.end();
  };
  update(0);
  return { update, mood: () => mood };
}
