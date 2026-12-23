import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';
import { Kit } from '../kit';
import { NEST, PIGEONS, SITES } from '../pigeons';
import type { Track } from '../track';
import { flat } from '../track-mesh';
import { Aviary, SIZE, type Breed } from './birds';
import { ALARM, Courier, Flyer, JUMPY, Percher, Strutter, type Actor, type Spot } from './flock';
import {
  breadRing,
  cat,
  catHead,
  dovecote,
  eggGeometry,
  eggSites,
  fountain,
  granny,
  greatNest,
  litter,
  monument,
  sack,
  sign,
  smallNest,
  stick,
  weeds,
} from './props';
import { GROUND_Y, houses, raisedRoad, roofTop, wire } from './town';

type Disposable = { dispose(): void };

/** Town pigeons as you meet them on a square: mostly blue bars and chequers, some others. */
const STREET: Breed[] = [
  ...(['blue', 'checker', 'blue', 'white', 'checker', 'blue', 'red', 'pied'] as const),
  ...(['blue', 'checker', 'collared', 'blue', 'red', 'checker', 'woodpigeon', 'blue'] as const),
];

/** Distance from (x, z) to the road's outer edge, from a table (negative: on the road). */
function roadDistance(t: Track): (x: number, z: number) => number {
  const STEP = 2;
  const minX = -260;
  const minZ = -230;
  const nx = 260;
  const nz = 235;
  const d = new Float32Array(nx * nz).fill(60);
  const REACH = 50;
  for (let i = 0; i < t.n; i++) {
    const b0 = Math.max(0, Math.ceil((t.px[i] - REACH - minX) / STEP));
    const b1 = Math.min(nx - 1, Math.floor((t.px[i] + REACH - minX) / STEP));
    const a0 = Math.max(0, Math.ceil((t.pz[i] - REACH - minZ) / STEP));
    const a1 = Math.min(nz - 1, Math.floor((t.pz[i] + REACH - minZ) / STEP));
    for (let a = a0; a <= a1; a++)
      for (let b = b0; b <= b1; b++) {
        const e = Math.hypot(minX + b * STEP - t.px[i], minZ + a * STEP - t.pz[i]) - t.wallOffset;
        if (e < d[a * nx + b]) d[a * nx + b] = e;
      }
  }
  return (x, z) => {
    const b = Math.round((x - minX) / STEP);
    const a = Math.round((z - minZ) / STEP);
    return a < 0 || b < 0 || a >= nz || b >= nx ? 60 : d[a * nx + b];
  };
}

/** The square's paving: big slabs in slightly different greys, darker joints between them. */
function paving(): THREE.Mesh[] {
  const joints = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x8f867b }),
  );
  joints.position.y = GROUND_Y - 0.06;
  const SIZE_M = 9;
  const GAP = 0.35;
  const rnd = mulberry32(9);
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  for (let a = -24; a < 25; a++) {
    for (let b = -26; b < 29; b++) {
      const x = b * SIZE_M + (a & 1 ? SIZE_M / 2 : 0);
      const z = a * SIZE_M;
      const [x1, z1] = [x + SIZE_M - GAP, z + SIZE_M - GAP];
      c.setHex([0xb9b0a4, 0xc2b9ac, 0xb0a79b, 0xbdb2a2][Math.floor(rnd() * 4)]);
      c.offsetHSL(0, 0, (rnd() - 0.5) * 0.03);
      for (const [px, pz] of [
        [x, z],
        [x, z1],
        [x1, z],
        [x1, z],
        [x, z1],
        [x1, z1],
      ]) {
        pos.push(px, GROUND_Y, pz);
        col.push(c.r, c.g, c.b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const slabs = new THREE.Mesh(g, flat());
  for (const m of [joints, slabs]) m.receiveShadow = true;
  slabs.name = 'ground';
  return [joints, slabs];
}

/** Wheat, maize, peas and sunflower seeds: dense round the feeding places, thin elsewhere. */
function grain(t: Track, clear: (x: number, z: number) => number): THREE.InstancedMesh[] {
  const rnd = mulberry32(2024);
  const kinds = [
    { hex: 0xe3b24e, scale: [0.24, 0.2, 0.5], n: 760 }, // wheat
    { hex: 0xf5c62f, scale: [0.42, 0.26, 0.5], n: 260 }, // maize
    { hex: 0x9fb55a, scale: [0.3, 0.3, 0.3], n: 150 }, // peas
    { hex: 0x3a3634, scale: [0.26, 0.15, 0.62], n: 170 }, // sunflower
  ] as const;
  const { bench, sack: s } = SITES;
  const spots: [x: number, z: number, r: number][] = [
    [bench.x + 2, bench.z + 17, 13],
    [bench.x + 2, bench.z + 17, 13],
    [s.x + 7, s.z, 13],
    [s.x + 7, s.z, 13],
    [NEST.cx, NEST.cz, 24],
  ];
  for (const f of PIGEONS.flocks) {
    const p = t.pointAt(f * t.length, 0);
    if (p.y < 0.5) spots.push([p.x, p.z, 11]);
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  return kinds.map(({ hex, scale, n }) => {
    const geo = new THREE.OctahedronGeometry(1.1);
    const im = new THREE.InstancedMesh(
      geo,
      new THREE.MeshStandardMaterial({ color: hex, flatShading: true }),
      n,
    );
    im.name = 'grain';
    im.receiveShadow = true;
    for (let k = 0; k < n; k++) {
      const near = spots[Math.floor(rnd() * spots.length * 1.25)];
      const a = rnd() * Math.PI * 2;
      const r = near ? Math.sqrt(rnd()) * near[2] : 0;
      const x = near ? near[0] + Math.cos(a) * r : -170 + rnd() * 350;
      const z = near ? near[1] + Math.sin(a) * r : -80 + rnd() * 200;
      const gap = clear(x, z);
      // On the road itself only crumbs, flat enough to drive over.
      const road = gap < 0.5;
      const up = road ? 0.03 + t.project(x, 0, z).centerY : GROUND_Y;
      const size = (0.75 + rnd() * 0.6) * (road ? 0.55 : 1);
      // The raised road is no place for it.
      const y = road && up > 0.6 ? -5 : up + scale[1] * size * (road ? 0.15 : 0.6);
      m.compose(
        new THREE.Vector3(x, y, z),
        q.setFromEuler(e.set(0, rnd() * 6, (rnd() - 0.5) * 0.5)),
        new THREE.Vector3(scale[0], scale[1] * (road ? 0.4 : 1), scale[2]).multiplyScalar(size),
      );
      im.setMatrixAt(k, m);
    }
    return im;
  });
}

/** Feathers that drift down over the square, for ever. */
function feathers(rnd: () => number): { mesh: THREE.InstancedMesh; update(time: number): void } {
  const N = 46;
  const g = new THREE.BufferGeometry();
  // A curved quill's vane: two rows of triangles.
  const pos: number[] = [];
  const w = [0.05, 0.24, 0.3, 0.26, 0.05];
  for (let k = 0; k < 4; k++) {
    const y = (i: number) => 0.12 * Math.sin((i / 4) * Math.PI);
    const a = [-w[k], y(k), k * 0.4 - 0.8];
    const b = [w[k], y(k), k * 0.4 - 0.8];
    const c = [-w[k + 1], y(k + 1), k * 0.4 - 0.4];
    const d = [w[k + 1], y(k + 1), k * 0.4 - 0.4];
    pos.push(...a, ...c, ...b, ...b, ...c, ...d);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(
    g,
    new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }),
    N,
  );
  mesh.name = 'feathers';
  mesh.frustumCulled = false;
  const hue = [0xffffff, 0xb5bfca, 0x8b96a6, 0xdccbb8].map((h) => new THREE.Color(h));
  const seeds = Array.from({ length: N }, (_, k) => {
    mesh.setColorAt(k, hue[k % hue.length]);
    return [-150 + rnd() * 310, -110 + rnd() * 220, rnd() * 40, rnd() * 6.3, 0.9 + rnd() * 0.8];
  });
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3(1.5, 1.5, 1.5);
  return {
    mesh,
    update(time) {
      seeds.forEach(([x, z, h, a, v], k) => {
        const y = 40 - ((h + time * v) % 40);
        const swing = Math.sin(time * 1.3 + a);
        p.set(x + swing * 2.5 + Math.sin(time * 0.2 + a) * 4, y, z + Math.cos(time * 0.9 + a) * 2);
        q.setFromEuler(e.set(0.3 * Math.cos(time * 1.3 + a), a + time * 0.4, swing * 0.7));
        mesh.setMatrixAt(k, m.compose(p, q, s));
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Points that keep flying along arcs: the fountain's jets, the grain from granny's hand. */
function arcs(
  n: number,
  hex: number,
  size: number,
  path: (k: number, u: number, out: THREE.Vector3) => void,
  speed: number,
): { points: THREE.Points; update(time: number): void } {
  const pos = new Float32Array(n * 3);
  const g = new THREE.BufferGeometry();
  const at = new THREE.BufferAttribute(pos, 3);
  g.setAttribute('position', at);
  const points = new THREE.Points(g, new THREE.PointsMaterial({ color: hex, size }));
  points.frustumCulled = false;
  const v = new THREE.Vector3();
  const update = (time: number) => {
    for (let k = 0; k < n; k++) {
      path(k, (time * speed + k * 0.6180339) % 1, v);
      v.toArray(pos, k * 3);
    }
    at.needsUpdate = true;
  };
  update(0);
  return { points, update };
}

/** The whole cast: who lives where. */
export function cast(
  t: Track,
  clear: (x: number, z: number) => number,
  roof: ReturnType<typeof roofTop>,
  onWire: ReturnType<typeof wire>,
): Actor[] {
  const rnd = mulberry32(t.def.seed);
  const actors: Actor[] = [];
  const { bench, sack: grainSack, fountain: water, dovecote: cote, monument: hero } = SITES;
  const solid = Object.values(SITES);
  const beside = (x: number, z: number) =>
    clear(x, z) > 2.5 && solid.every((s) => Math.hypot(x - s.x, z - s.z) > s.r + 1.5);
  let k = 0;
  const street = () => STREET[k++ % STREET.length];

  // Crowds where there is food, and some birds all over the square.
  const crowd = (x: number, z: number, r: number, n: number) => {
    for (let i = 0; i < n; i++)
      actors.push(new Strutter(street(), rnd, { x, z, y: GROUND_Y, r }, beside));
  };
  crowd(bench.x + 2, bench.z + 19, 15, 13);
  crowd(grainSack.x + 8, grainSack.z, 17, 10);
  crowd(water.x, water.z, 26, 7);
  crowd(cote.x, cote.z, 19, 6);
  crowd(66, 66, 20, 6);
  crowd(-134, 56, 22, 6);
  crowd(152, 60, 14, 5);
  crowd(4, 120, 18, 5);
  crowd(-60, 114, 16, 5);
  crowd(-122, 88, 12, 4);
  crowd(100, -92, 14, 4);
  // The posh ones: fantails and pouters by the dovecote.
  for (const breed of ['fantail', 'pouter', 'fantail', 'pouter', 'fantail'] as const)
    actors.push(new Strutter(breed, rnd, { x: cote.x, z: cote.z, y: GROUND_Y, r: 18 }, beside));

  // Gangs sitting on the road itself until the karts come.
  for (const f of PIGEONS.flocks) {
    const p = t.pointAt(f * t.length, 0);
    const inside = (x: number, z: number) => clear(x, z) < -1.5;
    for (let i = 0; i < 7; i++)
      actors.push(new Strutter(street(), rnd, { x: p.x, z: p.z, y: p.y, r: 8.5 }, inside, ALARM));
  }

  // All along the lap: little parties behind the barrier, and birds sitting on it.
  const anywhere = () => true;
  for (let s = 14, i = 0; s < t.length; s += 21, i++) {
    const side = i % 2 ? 1 : -1;
    const p = t.pointAt(s, side * (t.wallOffset + 6.5));
    if (p.y < 0.4 && beside(p.x, p.z))
      for (let n = 0; n < 3; n++)
        actors.push(new Strutter(street(), rnd, { x: p.x, z: p.z, y: GROUND_Y, r: 5 }, beside));
    for (let n = 0; n < 1 + (i % 3); n++) {
      const q = t.pointAt(s + 8 + n * 2.6, -side * t.wallOffset);
      const breed = i % 3 === 1 ? 'collared' : street();
      const on = { x: q.x, z: q.z, y: q.y + 0.98, r: 0.1 };
      actors.push(new Strutter(breed, rnd, on, anywhere, JUMPY, 3.6));
    }
  }

  // Sitters: collared doves on the aerials and the wire, others on whatever is high enough.
  roof.doves.forEach((at) => actors.push(new Percher('collared', rnd, at)));
  onWire.forEach((at, i) => actors.push(new Percher(i % 3 === 2 ? 'blue' : 'collared', rnd, at)));
  roof.mothers.forEach((at, i) => {
    if (i % 3 === 1) {
      // Two chicks, all beak, and a parent on the chimney's edge.
      for (const s of [-0.6, 0.6])
        actors.push(
          new Percher('squab', rnd, { ...at, x: at.x + s, z: at.z + s * 0.3 }, 3, 'begging'),
        );
      actors.push(new Percher('blue', rnd, { ...at, y: at.y - 0.6, x: at.x + 3 }));
    } else if (i % 3 === 2)
      actors.push(new Percher('checker', rnd, { ...at, y: at.y - 0.2 }, 3.4, 'brooding'));
  });
  const perch = (breed: Breed, x: number, y: number, z: number, yaw: number) =>
    actors.push(new Percher(breed, rnd, { x, y, z, yaw }));
  perch('white', hero.x + 5.4, 34.6, hero.z, 1.6);
  perch('blue', hero.x - 3, 29.6, hero.z, 1.2);
  perch('checker', hero.x + 5, 17.3, hero.z - 2, 1.9);
  perch('pied', bench.x + 10, 13.6, bench.z - 4.2, 0.2);
  perch('collared', bench.x - 11, 13.6, bench.z - 4.2, -0.3);
  perch('red', bench.x + 0.2, 18.4, bench.z - 1.2, 0.1);
  for (const [a, y] of [
    [0.4, 9.4],
    [2, 9.4],
    [3.5, 15.8],
    [5.2, 15.8],
  ])
    perch(
      y > 10 ? 'white' : 'fantail',
      cote.x + Math.sin(a) * (y > 10 ? 7 : 8.2),
      y - 0.3,
      cote.z + Math.cos(a) * (y > 10 ? 7 : 8.2),
      a,
    );
  perch('collared', 24, 18.5, 116, 2.9);
  // On the start line's banner.
  const line = t.pointAt(0, 0);
  for (const [d, breed] of [
    [-5.5, 'blue'],
    [-2.4, 'collared'],
    [0.8, 'collared'],
    [4.9, 'white'],
  ] as const) {
    const p = t.pointAt(0, d);
    perch(breed, p.x, line.y + 6.6, p.z, p.yaw + Math.PI + d * 0.05);
  }
  // Bathing in the fountain's upper basin.
  perch('checker', water.x + 3.6, 9.3, water.z, 2);
  perch('white', water.x - 3.2, 9.3, water.z + 1.6, -1);

  // In the air: a wheeling flock, white doves, tumblers and the pigeon post.
  const flock = { x: 0, z: 0, y: 46, r: 88, speed: 15 };
  for (let i = 0; i < 16; i++) actors.push(new Flyer(street(), rnd, flock, i * 0.035, 13));
  const doves = { x: 40, z: 20, y: 33, r: 52, speed: 12 };
  for (let i = 0; i < 6; i++) actors.push(new Flyer('white', rnd, doves, 2 + i * 0.05, 8));
  const tumblers = { x: -60, z: 30, y: 36, r: 30, speed: 9 };
  for (let i = 0; i < 4; i++)
    actors.push(new Flyer(i % 2 ? 'red' : 'pied', rnd, tumblers, i * 1.55, 5, true));
  for (let i = 0; i < 3; i++) {
    // Each postman has company, a little behind and to the sides.
    const at = 0.12 + i / 3;
    actors.push(new Courier(i === 1 ? 'white' : 'blue', t, at));
    for (let n = 1; n <= 4; n++)
      actors.push(
        new Courier(street(), t, at - n * 0.005, 21, 10 + (n % 3), n % 2 ? 2 + n : -n - 1),
      );
  }
  return actors;
}

/**
 * Pigeon World: an old town square at ten times life size, and the birds who own it. They
 * strut, peck, court, brood and wheel; those on the road take off as the karts come.
 */
export function buildPigeonScenery(
  t: Track,
  group: THREE.Group,
  disposables: Disposable[],
): { update(time: number, karts?: readonly Spot[]): void; startled(): Spot[] } {
  const clear = roadDistance(t);
  const add = <T extends THREE.Mesh | THREE.Points>(o: T): T => {
    group.add(o);
    disposables.push(o.geometry, o.material as THREE.Material);
    if (o instanceof THREE.InstancedMesh) disposables.push(o);
    return o;
  };
  const solid = () =>
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });

  for (const m of paving()) add(m);
  for (const m of raisedRoad(t)) add(m);
  for (const m of grain(t, clear)) add(m);

  // The nest's soft floor: straw, under the road.
  const floor = add(
    new THREE.Mesh(
      new THREE.CircleGeometry(NEST.r - 1, 30).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xc2a263 }),
    ),
  );
  floor.position.set(NEST.cx, GROUND_Y + 0.1, NEST.cz);
  floor.receiveShadow = true;

  const town = new Kit();
  houses(town);
  const far = add(town.build(solid()));
  far.name = 'houses';
  // The houses are far beyond the sun's shadow box.
  far.castShadow = false;

  const kit = new Kit();
  greatNest(kit, clear);
  breadRing(kit, t);
  dovecote(kit);
  fountain(kit);
  monument(kit);
  granny(kit);
  sack(kit);
  sign(kit, 24, 116, Math.PI);
  // Somebody has put up the sign; somebody else has moved in on it.
  smallNest(kit, 24, 18.6, 116, 2.2, 2, mulberry32(3));
  sign(kit, -112, 34, 2.4);
  litter(kit, clear);
  weeds(kit, clear);
  const roof = roofTop(kit, t);
  const seats = wire(kit, t);
  add(kit.build(solid())).name = 'props';

  // Water: in the fountain's basins, and in puddles.
  const water = new THREE.MeshStandardMaterial({
    color: 0x79b7d4,
    roughness: 0.15,
    metalness: 0.1,
  });
  const pool = (x: number, y: number, z: number, r: number, sz = 1) => {
    const m = add(new THREE.Mesh(new THREE.CircleGeometry(r, 22).rotateX(-Math.PI / 2), water));
    m.scale.z = sz;
    m.position.set(x, y, z);
    m.receiveShadow = true;
  };
  const f = SITES.fountain;
  pool(f.x, 2.3, f.z, 12.8);
  pool(f.x, 9.1, f.z, 5.8);
  pool(-8, GROUND_Y + 0.03, 72, 8, 0.55);
  pool(62, GROUND_Y + 0.03, -56, 9, 0.6);
  const jets = arcs(
    260,
    0xe9f7ff,
    0.45,
    (k, u, out) => {
      const a = k * k * 0.731;
      const upper = k % 2;
      const r = upper ? u * 4.6 : 6 + u * 4.4;
      const y = upper ? 12 + 7 * u - 10 * u * u : 9.2 + 1.5 * u - 8.3 * u * u;
      out.set(f.x + Math.cos(a) * r, y, f.z + Math.sin(a) * r);
    },
    0.75,
  );
  add(jets.points);

  // Granny's right arm, throwing a handful of grain every few seconds.
  const armKit = new Kit();
  stick(armKit, { x: 0, y: 0, z: 0 }, { x: 0.4, y: -0.6, z: 5.4 }, 0.95, 0xd9778a, 7);
  armKit.add(
    new THREE.SphereGeometry(0.85, 8, 6),
    0xf0cdb0,
    new THREE.Matrix4().makeTranslation(0.45, -0.6, 5.8),
  );
  const arm = add(armKit.build(solid()));
  const b = SITES.bench;
  arm.position.set(b.x + 2.6, 12.6, b.z - 0.8);
  const swing = (time: number) => Math.max(0, Math.sin(time * 1.7)) ** 3;
  const thrown = arcs(
    60,
    0xf0c453,
    0.55,
    (k, u, out) => {
      const side = (((k * k * 0.37) % 1) - 0.5) * 1.5;
      const r = u * (10 + ((k * k * 0.73) % 1) * 9);
      out.set(b.x + 3 + side * r, 13 + 5 * u - 18.2 * u * u, b.z + 5 + r);
    },
    0.27,
  );
  add(thrown.points);

  // The two great eggs: one rocks a little; in the other somebody is at work.
  const eggs = eggSites(t);
  const shell = new THREE.MeshStandardMaterial({
    color: 0xfaf4e6,
    roughness: 0.45,
    side: THREE.DoubleSide,
  });
  const egg = add(new THREE.Mesh(eggGeometry(5.2, 28, 20), shell));
  egg.name = 'egg';
  egg.position.copy(eggs.whole).setY(GROUND_Y);
  const [bottom, cap] = crackedEgg(5.2);
  const base = add(new THREE.Mesh(bottom, shell));
  base.name = 'egg';
  base.position.copy(eggs.hatching).setY(GROUND_Y);
  const lid = add(new THREE.Mesh(cap, shell));
  for (const m of [egg, base, lid]) m.castShadow = m.receiveShadow = true;

  // The cat on the roof.
  const catKit = new Kit();
  cat(catKit);
  const tom = add(catKit.build(solid()));
  tom.position.set(roof.cat.x, roof.cat.y - 1.2, roof.cat.z);
  tom.rotation.y = roof.cat.yaw + Math.PI;
  const headKit = new Kit();
  catHead(headKit);
  const tomHead = headKit.build(solid());
  tomHead.position.set(0, 5, 5.2);
  tom.add(tomHead);
  disposables.push(tomHead.geometry, tomHead.material as THREE.Material);
  const tail: THREE.Mesh[] = [];
  let joint: THREE.Object3D = tom;
  for (let k = 0; k < 6; k++) {
    const g = new THREE.CylinderGeometry(0.75 - k * 0.07, 0.8 - k * 0.07, 1.9, 7);
    const m = new THREE.Mesh(
      g.translate(0, 0.8, 0),
      new THREE.MeshStandardMaterial({ color: k % 2 ? 0xb9652a : 0xe08a3c, flatShading: true }),
    );
    m.castShadow = true;
    m.position.set(0, k ? 1.6 : 2.6, k ? 0 : -6.4);
    disposables.push(m.geometry, m.material as THREE.Material);
    joint.add(m);
    joint = m;
    tail.push(m);
  }

  // Everybody else.
  const actors = cast(t, clear, roof, seats);
  const chick =
    actors.push(
      new Percher(
        'squab',
        mulberry32(1),
        { x: eggs.hatching.x, y: 0, z: eggs.hatching.z, yaw: 0 },
        24,
        'begging',
      ),
    ) - 1;
  const p0 = t.pointAt(PIGEONS.nest.from * t.length, 0);
  actors[chick].pose.yaw = Math.atan2(p0.x - eggs.hatching.x, p0.z - eggs.hatching.z);
  const birds = new Aviary(
    actors.map((a) => a.breed),
    disposables,
  );
  group.add(birds.group);
  // The pigeon post's letters.
  const letters = actors
    .filter((a) => a instanceof Courier && a.post)
    .map((who) => {
      const m = add(
        new THREE.Mesh(
          new THREE.BoxGeometry(1.7, 1.1, 0.12),
          new THREE.MeshStandardMaterial({ color: 0xfffdf4 }),
        ),
      );
      const seal = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.2, 0.2, 8).rotateX(Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0xc8322e }),
      );
      m.add(seal);
      disposables.push(seal.geometry, seal.material);
      return { who, m };
    });

  const down = feathers(mulberry32(12));
  add(down.mesh);

  let last = 0;
  let scared: Spot[] = [];
  const update = (time: number, karts: readonly Spot[] = []) => {
    const dt = Math.min(0.1, Math.max(0, time - last));
    last = time;
    actors.forEach((a, i) => {
      const before = a instanceof Strutter ? a.takeoffs : 0;
      a.step(dt, time, karts);
      if (a instanceof Strutter && a.takeoffs > before) scared.push({ x: a.pose.x, z: a.pose.z });
      birds.set(i, a.pose);
    });
    birds.commit();
    for (const { who, m } of letters) {
      const p = who.pose;
      const reach = 0.62 * p.scale * SIZE[who.breed];
      m.position.set(
        p.x + Math.sin(p.yaw) * reach,
        p.y + 0.3 * p.scale,
        p.z + Math.cos(p.yaw) * reach,
      );
      m.rotation.y = p.yaw;
    }
    down.update(time);
    jets.update(time);
    thrown.update(time);
    arm.rotation.x = 0.5 - 0.9 * swing(time);
    // Little kicks from inside, now and then.
    const kick = Math.max(0, Math.sin(time * 0.9)) ** 8;
    egg.rotation.z = 0.06 * kick * Math.sin(time * 21);
    const lift = 0.5 + 0.5 * Math.sin(time * 1.3);
    lid.position.copy(base.position);
    lid.position.y += 7.6 + lift * 1.1;
    lid.rotation.set(0.12 * Math.sin(time * 1.3 + 1), 0, 0.22 + 0.08 * lift);
    const near = karts[0];
    if (near) {
      const to = Math.atan2(near.x - tom.position.x, near.z - tom.position.z) - tom.rotation.y;
      const turn = Math.max(-1.1, Math.min(1.1, Math.atan2(Math.sin(to), Math.cos(to))));
      tomHead.rotation.y += (turn - tomHead.rotation.y) * Math.min(1, dt * 3);
    }
    tail.forEach((m, k) => {
      m.rotation.z = 0.3 * Math.sin(time * 1.4 - k * 0.6);
      m.rotation.x = k ? 0.12 : -1.1;
    });
  };
  update(0);
  return {
    update,
    startled() {
      const s = scared;
      scared = [];
      return s;
    },
  };
}

/** An egg broken round its middle: the lower shell with a jagged edge, and the cap. */
function crackedEgg(r: number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const SEG = 28;
  const RINGS = 20;
  const CUT = 12;
  const at = (k: number, i: number): [number, number, number] => {
    const jag = k === CUT ? (i % 2 ? 0.42 : -0.42) : 0;
    const a = ((k + jag) / RINGS) * Math.PI;
    const y = 1 - Math.cos(a);
    const w = Math.sin(a) * r * (1 - 0.1 * (y - 1));
    const b = (i / SEG) * Math.PI * 2;
    return [Math.sin(b) * w, y * r * 1.32, Math.cos(b) * w];
  };
  const part = (from: number, to: number, drop: number) => {
    const pos: number[] = [];
    for (let k = from; k < to; k++)
      for (let i = 0; i < SEG; i++) {
        const [a, b, c, d] = [at(k, i), at(k, i + 1), at(k + 1, i), at(k + 1, i + 1)];
        for (const p of [a, b, c, c, b, d]) pos.push(p[0], p[1] - drop, p[2]);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  };
  return [part(0, CUT, 0), part(CUT, RINGS, 0)];
}
