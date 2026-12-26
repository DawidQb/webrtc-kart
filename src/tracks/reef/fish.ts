import * as THREE from 'three';
import { sea, type Water } from './water';

/** What a fish is painted as (the numbers go into the shader, see water.ts). */
export const KIND = {
  clown: 0,
  tomato: 1,
  clark: 2,
  skunk: 3,
  tang: 4,
  chromis: 5,
  anthias: 6,
  butterfly: 7,
  parrot: 8,
  silver: 9,
} as const;
export type Kind = keyof typeof KIND;

/** The four kinds of clownfish, in about the numbers they come in. */
export const CLOWNS: readonly Kind[] = [
  ...(['clown', 'clown', 'clown', 'clown', 'clown', 'clown'] as const),
  ...(['tomato', 'clark', 'skunk'] as const),
];

/** Body shapes: how wide and how high for a length of one. */
const SHAPE: Record<Kind, readonly [number, number]> = {
  clown: [1.25, 1.12],
  tomato: [1.25, 1.22],
  clark: [1.2, 1.2],
  skunk: [1.15, 1],
  tang: [0.75, 1.6],
  chromis: [0.9, 0.95],
  anthias: [0.9, 0.9],
  butterfly: [0.7, 1.75],
  parrot: [1.1, 0.95],
  silver: [0.8, 0.62],
};

/** A fish a metre long, its nose at z = +0.5; `aFin`: 0 on the body, up to 1 at a fin's edge. */
export function fishGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const fin: number[] = [];
  const idx: number[] = [];
  const rings: [number, number, number, number][] = [
    // z, half its height, half its width, middle
    [0.5, 0.018, 0.012, -0.012],
    [0.455, 0.07, 0.05, -0.006],
    [0.36, 0.13, 0.085, 0],
    [0.2, 0.188, 0.105, 0],
    [0.02, 0.205, 0.105, 0],
    [-0.15, 0.165, 0.08, 0],
    [-0.28, 0.095, 0.042, 0],
    [-0.36, 0.066, 0.018, 0],
  ];
  const N = 8;
  for (const [z, h, w, m] of rings)
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      pos.push(Math.sin(a) * w, m + Math.cos(a) * h, z);
      fin.push(0);
    }
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < N; i++) {
      const [a, b] = [j * N + i, j * N + ((i + 1) % N)];
      idx.push(a, a + N, b, b, a + N, b + N);
    }
  // The tip of the nose.
  for (let i = 1; i < N - 1; i++) idx.push(0, i, i + 1);
  /** A fin: a strip from its root to its edge. */
  const blade = (root: number[][], edge: number[][], add = 0) => {
    const v = pos.length / 3;
    root.forEach((p, i) => {
      pos.push(...p, ...edge[i]);
      fin.push(add + 0.05, add + 1);
      if (i) {
        const q = v + i * 2;
        idx.push(q - 2, q - 1, q, q, q - 1, q + 1);
      }
    });
  };
  // Tail, back, belly, breast.
  blade(
    [-0.066, -0.035, 0, 0.035, 0.066].map((y) => [0, y, -0.355]),
    [
      [0, -0.125, -0.46],
      [0, -0.085, -0.515],
      [0, 0, -0.525],
      [0, 0.085, -0.515],
      [0, 0.125, -0.46],
    ],
  );
  blade(
    [
      [0, 0.17, 0.2],
      [0, 0.19, 0.08],
      [0, 0.18, -0.06],
      [0, 0.13, -0.17],
      [0, 0.09, -0.27],
    ],
    [
      [0, 0.24, 0.15],
      [0, 0.275, 0.05],
      [0, 0.235, -0.08],
      [0, 0.255, -0.2],
      [0, 0.12, -0.32],
    ],
  );
  blade(
    [
      [0, -0.185, 0.04],
      [0, -0.16, -0.12],
      [0, -0.09, -0.26],
    ],
    [
      [0, -0.24, 0],
      [0, -0.27, -0.16],
      [0, -0.12, -0.31],
    ],
  );
  for (const s of [1, -1])
    blade(
      [
        [s * 0.098, 0.03, 0.2],
        [s * 0.104, -0.02, 0.19],
        [s * 0.1, -0.07, 0.18],
      ],
      [
        [s * 0.17, 0.05, 0.07],
        [s * 0.215, -0.05, 0.04],
        [s * 0.17, -0.13, 0.08],
      ],
      2,
    );
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFin', new THREE.Float32BufferAttribute(fin, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** All the fish that are drawn, in one go: whoever swims asks for a place each frame. */
export class Fishes {
  readonly mesh: THREE.InstancedMesh;
  private readonly data: THREE.InstancedBufferAttribute;
  private n = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(
    w: Water,
    readonly capacity: number,
  ) {
    const g = fishGeometry();
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.data.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aFish', this.data);
    this.mesh = new THREE.InstancedMesh(g, sea(w, 'fish'), capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = 'fishes';
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  get count(): number {
    return this.n;
  }

  begin(): void {
    this.n = 0;
  }

  /** `beat`: phase of the tail (radians), `hard`: how hard it beats (about 1). */
  put(
    kind: Kind,
    x: number,
    y: number,
    z: number,
    size: number,
    yaw: number,
    pitch: number,
    roll: number,
    beat: number,
    hard = 1,
    glow = 0,
  ): void {
    if (this.n >= this.capacity || size < 0.02) return;
    const [w, h] = SHAPE[kind];
    this.q.setFromEuler(this.e.set(pitch, yaw, roll));
    this.m.compose(this.p.set(x, y, z), this.q, this.s.set(size * w, size * h, size));
    this.mesh.setMatrixAt(this.n, this.m);
    this.data.setXYZW(this.n, KIND[kind], beat, hard, glow);
    this.n++;
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.data.needsUpdate = true;
  }
}
