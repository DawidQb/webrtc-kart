import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** The pigeons of the world: town pigeons in their usual coats, fancy breeds, and wild cousins. */
export const BREEDS = [
  'blue', // the common town pigeon: two dark bars on a grey wing
  'checker', // its chequered cousin
  'red',
  'white',
  'pied',
  'fantail', // pawik: a peacock's tail
  'pouter', // garłacz: a crop like a balloon
  'woodpigeon', // grzywacz: white patches on the neck
  'collared', // synogarlica turecka: slim, sandy, a black half-collar
  'squab', // a chick: yellow down and mostly beak
] as const;
export type Breed = (typeof BREEDS)[number];

interface Plumage {
  body: number;
  belly: number;
  neck: [upper: number, lower: number];
  head: number;
  wing: number;
  bar?: number;
  tip: number;
  tail: number;
  tailTip: number;
  beak: number;
  eye: number;
  /** Body width against a town pigeon's. */
  girth?: number;
}

const COATS: Record<Breed, Plumage> = {
  blue: {
    ...{ body: 0x8b96a6, belly: 0x9aa4b2, neck: [0x3f8f6a, 0x7d5a9c], head: 0x5b6678 },
    ...{ wing: 0xa9b3c0, bar: 0x2e333d, tip: 0x454b57 },
    ...{ tail: 0x8b96a6, tailTip: 0x2e333d, beak: 0x3a3a40, eye: 0xf07a1c },
  },
  checker: {
    ...{ body: 0x6d7787, belly: 0x7d8796, neck: [0x2f7f62, 0x6b4a8c], head: 0x454f60 },
    ...{ wing: 0x79828f, bar: 0x2b3039, tip: 0x343a45 },
    ...{ tail: 0x6d7787, tailTip: 0x262a32, beak: 0x333338, eye: 0xf07a1c },
  },
  red: {
    ...{ body: 0xb98573, belly: 0xc99b8a, neck: [0x8a4a4a, 0x9c5a6a], head: 0x9c5b48 },
    ...{ wing: 0xc79a86, bar: 0x8c4532, tip: 0xd9c3b6 },
    ...{ tail: 0xc4a596, tailTip: 0xe0d2c8, beak: 0xc9a79a, eye: 0xf2932b },
  },
  white: {
    ...{ body: 0xf5f3ee, belly: 0xfbfaf6, neck: [0xf5f3ee, 0xefece4], head: 0xf8f6f1 },
    ...{ wing: 0xfaf8f3, tip: 0xe9e6de },
    ...{ tail: 0xf5f3ee, tailTip: 0xe6e2d8, beak: 0xe9b8a4, eye: 0x33251c },
  },
  pied: {
    ...{ body: 0xf1eee7, belly: 0xf6f4ee, neck: [0x34373f, 0x3d3550], head: 0x2c2f36 },
    ...{ wing: 0xf3f0ea, bar: 0x3a3d45, tip: 0x34373f },
    ...{ tail: 0x34373f, tailTip: 0x24262c, beak: 0xd9b0a0, eye: 0xf2932b },
  },
  fantail: {
    ...{ body: 0xfbf8f2, belly: 0xffffff, neck: [0xfbf8f2, 0xf4efe6], head: 0xfdfbf6 },
    ...{ wing: 0xfbf8f2, tip: 0xeee9de },
    ...{ tail: 0xffffff, tailTip: 0xe9dfd2, beak: 0xe9b8a4, eye: 0x33251c, girth: 1.08 },
  },
  pouter: {
    ...{ body: 0x9d8fb0, belly: 0xb6abc4, neck: [0x5b6f9c, 0xb98fc0], head: 0x6f6486 },
    ...{ wing: 0xb2a6c2, bar: 0x4b4160, tip: 0x574c6c },
    ...{ tail: 0x9d8fb0, tailTip: 0x4b4160, beak: 0x4a4350, eye: 0xf2932b, girth: 0.92 },
  },
  woodpigeon: {
    ...{ body: 0x8794a3, belly: 0xb79aa2, neck: [0x5f9a86, 0xb78f9c], head: 0x77879a },
    ...{ wing: 0x8a929b, bar: 0xf4f4f0, tip: 0x3b4048 },
    ...{ tail: 0x7c8794, tailTip: 0x2b2f36, beak: 0xe8a13a, eye: 0xf3e6a0, girth: 1.18 },
  },
  collared: {
    ...{ body: 0xcdbba4, belly: 0xdccbb8, neck: [0xd8c6b2, 0xd9c2b4], head: 0xdccdbb },
    ...{ wing: 0xc4b094, tip: 0x5f564c },
    ...{ tail: 0xbfae98, tailTip: 0xf6f1e6, beak: 0x35322f, eye: 0xb3202a, girth: 0.8 },
  },
  squab: {
    ...{ body: 0xe9d27a, belly: 0xe6b9a0, neck: [0xe3c96e, 0xe9d27a], head: 0xe9d27a },
    ...{ wing: 0xd9c06a, tip: 0xb8a670 },
    ...{ tail: 0xd9c06a, tailTip: 0xb8a670, beak: 0xcf9d8c, eye: 0x2a2320, girth: 1.12 },
  },
};

/** How big each breed is, against a town pigeon. */
export const SIZE: Record<Breed, number> = {
  ...{ blue: 1, checker: 1, red: 0.98, white: 0.97, pied: 1 },
  ...{ fantail: 0.95, pouter: 1.12, woodpigeon: 1.22, collared: 0.84, squab: 0.62 },
};

/** Paint each triangle by where its middle is (crisp low-poly markings). */
function paint(
  geo: THREE.BufferGeometry,
  hex: number | ((x: number, y: number, z: number) => number),
): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  for (const name of ['uv', 'normal']) g.deleteAttribute(name);
  const p = g.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    const mid = (get: (k: number) => number) => (get(i) + get(i + 1) + get(i + 2)) / 3;
    const h =
      typeof hex === 'number'
        ? hex
        : hex(
            mid((k) => p.getX(k)),
            mid((k) => p.getY(k)),
            mid((k) => p.getZ(k)),
          );
    c.setHex(h);
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  g.computeVertexNormals();
  return g;
}

/** An ellipsoid with its rings across z, so that bands of colour run across the bird. */
const egg = (rx: number, ry: number, rz: number, seg = 8, rings = 9) =>
  new THREE.SphereGeometry(1, seg, rings).rotateX(Math.PI / 2).scale(rx, ry, rz);

/** A bird's rigid parts, in units of its length; z forward, feet at y = 0. */
export interface BirdParts {
  body: THREE.BufferGeometry;
  /** Both wings, folded. */
  folded: THREE.BufferGeometry;
  /** One spread wing (towards +x) with its shoulder at the origin. */
  wing: THREE.BufferGeometry;
  /** Neck and head, with the neck's foot at the origin. */
  head: THREE.BufferGeometry;
}

/** Where the moving parts are joined on. */
export const JOINT = {
  neck: new THREE.Vector3(0, 0.49, 0.2),
  shoulder: new THREE.Vector3(0.1, 0.48, 0.06),
  hip: new THREE.Vector3(0.07, 0.28, 0),
};

export function birdParts(breed: Breed): BirdParts {
  const c = COATS[breed];
  const g = c.girth ?? 1;
  const long = breed === 'collared' ? 1.25 : 1;

  const body = [
    paint(
      egg(0.165 * g, 0.165 * g, 0.33)
        .rotateX(-0.3)
        .translate(0, 0.41, 0),
      (_, y, z) => (z > 0.2 ? c.neck[1] : y < 0.36 ? c.belly : c.body),
    ),
  ];
  if (breed === 'fantail') {
    // Feathers in a fan, held up like a peacock's.
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12 - 0.5) * 2.7;
      body.push(
        paint(
          new THREE.BoxGeometry(0.1, 0.4, 0.012)
            .translate(0, 0.24, 0)
            .rotateZ(a)
            .rotateX(-0.25)
            .translate(0, 0.42, -0.25 - (k % 2) * 0.012),
          (x, y) => (Math.hypot(x, y - 0.42) > 0.3 ? c.tailTip : c.tail),
        ),
      );
    }
  } else if (breed !== 'squab') {
    body.push(
      paint(
        new THREE.BoxGeometry(0.17 * g, 0.025, 0.36 * long, 1, 1, 4)
          .rotateX(0.12)
          .translate(0, 0.335, -0.42 * (long * 0.5 + 0.5)),
        (_, __, z) => (z < -0.5 * (long * 0.5 + 0.5) ? c.tailTip : c.tail),
      ),
    );
  }
  if (breed === 'pouter')
    body.push(
      paint(egg(0.19, 0.21, 0.18).translate(0, 0.56, 0.2), (_, y) =>
        y > 0.6 ? c.neck[0] : c.neck[1],
      ),
    );

  const folded: THREE.BufferGeometry[] = [];
  const down = breed === 'squab';
  for (const side of [1, -1]) {
    folded.push(
      paint(
        egg(0.05, down ? 0.06 : 0.115, down ? 0.12 : 0.31, 5, down ? 4 : 10)
          .rotateX(-0.12)
          .translate(side * 0.132 * g, 0.43, down ? 0 : -0.08),
        (_, y, z) => {
          if (z < -0.27) return c.tip;
          if (!c.bar || down) return c.wing;
          if (breed === 'woodpigeon') return y < 0.4 && z > -0.02 ? c.bar : c.wing;
          if (breed === 'checker')
            return (Math.floor(z * 22 + 40) + Math.floor(y * 26)) % 2 ? c.bar : c.wing;
          return (z < -0.17 && z > -0.225) || (z < -0.07 && z > -0.12) ? c.bar : c.wing;
        },
      ),
    );
  }

  return { body: merge(body), folded: merge(folded), wing: spreadWing(breed), head: head(breed) };
}

/** A spread wing: a grid from shoulder to tip, swept back, the flight feathers darker. */
function spreadWing(breed: Breed): THREE.BufferGeometry {
  const c = COATS[breed];
  const SPAN = 0.68;
  const NU = 8;
  const NV = 5;
  const lead = (u: number) => 0.1 + 0.13 * Math.sin(u * Math.PI * 0.75) - 0.26 * u * u;
  const trail = (u: number) => -0.2 - 0.03 * Math.sin(u * 9) + (u > 0.8 ? (u - 0.8) * 0.5 : 0);
  const at = (i: number, j: number): [number, number, number] => {
    const u = i / NU;
    const z = trail(u) + (lead(u) - trail(u)) * (j / NV);
    return [u * SPAN, 0.05 * Math.sin(u * Math.PI) - 0.04 * u, z];
  };
  const pos: number[] = [];
  const col: number[] = [];
  const k = new THREE.Color();
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      const flight = i >= 5 ? j < 3 || i >= 7 : j === 0;
      const bar =
        !!c.bar &&
        (breed === 'woodpigeon' ? i === 4 : breed === 'checker' ? (i + j) % 2 === 0 : j === 1);
      k.setHex(flight ? c.tip : bar ? c.bar! : c.wing);
      const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      for (const v of [0, 2, 1, 0, 3, 2]) {
        pos.push(...q[v]);
        col.push(k.r, k.g, k.b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function head(breed: Breed): THREE.BufferGeometry {
  const c = COATS[breed];
  const chick = breed === 'squab';
  const r = chick ? 0.095 : 0.072;
  const parts = [
    // The neck leans forward: shimmering green above violet.
    paint(
      new THREE.CylinderGeometry(r * 0.85, 0.115 * (c.girth ?? 1), 0.26, 8, 4, true)
        .translate(0, 0.1, 0)
        .rotateX(0.35),
      (x, y, z) => {
        if (breed === 'collared' && y > 0.1 && y < 0.165 && z < 0.06) return 0x26211e;
        if (breed === 'woodpigeon' && y > 0.06 && y < 0.17 && Math.abs(x) > 0.045) return 0xf6f5f0;
        return y > 0.1 ? c.neck[0] : c.neck[1];
      },
    ),
    paint(egg(r, r, r * 1.2, 7, 6).translate(0, 0.235, 0.1), c.head),
    // Beak, with the white cere above it.
    paint(
      new THREE.ConeGeometry(chick ? 0.04 : 0.021, chick ? 0.14 : 0.1, 4, 1, true)
        .rotateX(Math.PI / 2 + 0.2)
        .translate(0, 0.222, 0.1 + r * 1.2 + (chick ? 0.04 : 0.03)),
      c.beak,
    ),
    paint(
      new THREE.BoxGeometry(0.03, 0.02, 0.03).translate(0, 0.243, 0.1 + r * 1.2),
      chick ? c.beak : 0xf3f0ea,
    ),
  ];
  for (const side of [1, -1]) {
    parts.push(
      paint(new THREE.OctahedronGeometry(0.023).translate(side * r * 0.9, 0.25, 0.125), c.eye),
      paint(new THREE.OctahedronGeometry(0.013).translate(side * r * 1.12, 0.25, 0.13), 0x14110f),
    );
  }
  return merge(parts);
}

/** One coral leg, hanging from the hip at the origin, with three toes forward and one back. */
export function legGeometry(): THREE.BufferGeometry {
  const red = 0xd9583f;
  const parts = [
    paint(new THREE.CylinderGeometry(0.03, 0.014, 0.27, 4, 1, true).translate(0, -0.135, 0), red),
  ];
  for (const a of [-0.5, 0, 0.5, Math.PI])
    parts.push(
      paint(
        new THREE.ConeGeometry(0.014, 0.11, 3, 1, true)
          .rotateX(Math.PI / 2)
          .translate(0, -0.27, 0.05)
          .rotateY(a),
        red,
      ),
    );
  return merge(parts);
}

/** How a bird stands, walks or flies at one moment. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Nose up is negative (a turn about the bird's x axis). */
  pitch: number;
  roll: number;
  scale: number;
  /** The head against the body: forward (bird lengths), nodding down, turned. */
  headZ: number;
  headPitch: number;
  headYaw: number;
  /** Spread wings, at this angle above the horizon; null: folded. */
  flap: number | null;
  /** Legs swing in opposite directions; in flight they are tucked away. */
  stride: number;
}

export const restPose = (): Pose => ({
  ...{ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 },
  ...{ headZ: 0, headPitch: 0, headYaw: 0, flap: null, stride: 0 },
});

const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** All birds, drawn as instanced parts: four meshes per breed and one for everybody's legs. */
export class Aviary {
  readonly group = new THREE.Group();
  private readonly flocks = new Map<
    Breed,
    Record<'body' | 'folded' | 'wing' | 'head', THREE.InstancedMesh> & {
      /** Birds of this breed set since the last commit with folded and with spread wings. */
      sitting: number;
      flying: number;
    }
  >();
  private readonly legs: THREE.InstancedMesh;
  private readonly slots: { breed: Breed; k: number }[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly part = new THREE.Matrix4();
  private readonly turn = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  /** `breeds`: one entry per bird. */
  constructor(breeds: readonly Breed[], disposables: { dispose(): void }[]) {
    this.group.name = 'pigeons';
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      side: THREE.DoubleSide,
      roughness: 0.75,
    });
    disposables.push(material);
    const mesh = (geo: THREE.BufferGeometry, n: number, name: string, shadow = true) => {
      const im = new THREE.InstancedMesh(geo, material, n);
      im.name = name;
      // The birds move all over the square: one box round them all would never be culled.
      im.frustumCulled = false;
      im.castShadow = shadow;
      im.receiveShadow = true;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(im);
      disposables.push(geo, im);
      return im;
    };
    const count = new Map<Breed, number>();
    for (const breed of breeds) {
      const k = count.get(breed) ?? 0;
      this.slots.push({ breed, k });
      count.set(breed, k + 1);
    }
    for (const [breed, n] of count) {
      const p = birdParts(breed);
      this.flocks.set(breed, {
        sitting: 0,
        flying: 0,
        body: mesh(p.body, n, `${breed} body`),
        folded: mesh(p.folded, n, `${breed} folded`),
        wing: mesh(p.wing, n * 2, `${breed} wing`),
        head: mesh(p.head, n, `${breed} head`),
      });
    }
    this.legs = mesh(legGeometry(), breeds.length * 2, 'legs', false);
  }

  get size(): number {
    return this.slots.length;
  }

  /** Place bird i. Every bird must be placed before each `commit`. */
  set(i: number, p: Pose): void {
    const { breed, k } = this.slots[i];
    const f = this.flocks.get(breed)!;
    const { m, part, turn, q, e, v, s } = this;
    m.compose(
      v.set(p.x, p.y, p.z),
      q.setFromEuler(e.set(p.pitch, p.yaw, p.roll, 'YXZ')),
      s.setScalar(p.scale * SIZE[breed]),
    );
    f.body.setMatrixAt(k, m);
    // Only the wings that show take up places among the instances.
    if (p.flap === null) f.folded.setMatrixAt(f.sitting++, m);
    part.makeTranslation(JOINT.neck.x, JOINT.neck.y, JOINT.neck.z + p.headZ);
    part.multiply(turn.makeRotationFromEuler(e.set(p.headPitch, p.headYaw, 0, 'YXZ')));
    f.head.setMatrixAt(k, part.premultiply(m));
    for (const side of [0, 1]) {
      const dir = side ? -1 : 1;
      if (p.flap !== null) {
        const { shoulder } = JOINT;
        part.makeTranslation(shoulder.x * dir, shoulder.y, shoulder.z);
        part.multiply(turn.makeRotationAxis(Z, p.flap * dir));
        part.multiply(turn.makeScale(dir, 1, 1));
        f.wing.setMatrixAt(f.flying * 2 + side, part.premultiply(m));
      }
      const swing = p.flap === null ? p.stride * dir : 1.35;
      part.makeTranslation(JOINT.hip.x * dir, JOINT.hip.y, JOINT.hip.z);
      part.multiply(turn.makeRotationAxis(X, swing));
      this.legs.setMatrixAt(i * 2 + side, part.premultiply(m));
    }
    if (p.flap !== null) f.flying++;
  }

  /** Send this frame's places to the GPU. */
  commit(): void {
    for (const f of this.flocks.values()) {
      f.folded.count = f.sitting;
      f.wing.count = f.flying * 2;
      f.sitting = f.flying = 0;
      for (const im of [f.body, f.folded, f.wing, f.head]) im.instanceMatrix.needsUpdate = true;
    }
    this.legs.instanceMatrix.needsUpdate = true;
  }
}
