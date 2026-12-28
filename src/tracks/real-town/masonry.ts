import * as THREE from 'three';
import type { Kit } from '../kit';
import type { Building } from './map';
import type { RoofPlan } from './roof';
import { buildingAtlas, LAYER } from './textures';

export type LayerName = keyof typeof LAYER;

/** A car or van at the kerb: where it stands, which way (radians from +x towards +z), its paint. */
export interface ParkedCar {
  at: [x: number, y: number, z: number];
  a: number;
  hex: number;
  van?: boolean;
}

/** A wall of a block of flats, seen from outside from left to right, and the block it belongs to. */
export interface FlatsWall {
  /** The block's outline; walls of one block share it. */
  ring: [x: number, z: number][];
  angle: number;
  hex: number;
  from: [x: number, z: number];
  to: [x: number, z: number];
  base: number;
  /** Top of the wall, a little above the last floor. */
  top: number;
  floor: number;
  floors: number;
}

/** The roof of a house: its plan, how high its eaves are, and how steep it is. */
export interface HouseRoof {
  b: Building;
  ring: [x: number, z: number][];
  plan: RoofPlan;
  /** The level of the eaves; of a flat roof, that of its surface. */
  top: number;
  pitch: number;
  hex: number;
}

/**
 * Collects textured, coloured faces for everything built of brick, plaster, tiles and
 * concrete. One material draws them all (a texture array picks the surface); the faces are
 * split into square tiles of the map, so the camera only draws the streets it can see.
 */
export class Masonry {
  protected readonly chunks = new Map<string, Chunk>();
  protected chunk!: Chunk;
  protected readonly c = new THREE.Color();
  /** Small things in more detail, with twice the sides on round ones. */
  readonly fine: boolean = false;
  /** Cars are kept here to be drawn by someone else, instead of being built of faces. */
  readonly cars?: ParkedCar[];
  /** Builds a wall of a block of flats in its own way, with balconies and what is on the roof. */
  flats?(w: FlatsWall): void;
  /** Puts chimneys and all else on a house's roof in its own way. */
  roof?(r: HouseRoof): void;
  /** Builds a café table under a parasol of this colour in its own way. */
  cafe?(x: number, y: number, z: number, hex: number): void;
  /** The bays of the wall that follows from which one steps out on a balcony. */
  ways: number[] = [];
  /** What follows is lacquered sheet, not plaster. */
  lacquer = false;
  /** Where something stands in the street (x, z, radius): nobody else does. */
  readonly busy: [x: number, z: number, r: number][] = [];

  constructor(private readonly size = 260) {
    this.goto(0, 0);
  }

  /** Following faces belong to the map tile at (x, z). */
  goto(x: number, z: number, fine = false): void {
    const key = `${Math.floor(x / this.size)},${Math.floor(z / this.size)}${fine ? 'f' : ''}`;
    let c = this.chunks.get(key);
    if (!c) this.chunks.set(key, (c = this.newChunk(fine)));
    this.chunk = c;
  }

  protected newChunk(fine: boolean): Chunk {
    return new Chunk(fine);
  }

  /** Is something in the way of a thing `r` round at (x, z)? */
  blocked(x: number, z: number, r: number): boolean {
    return this.busy.some(
      ([u, w, q]) => Math.abs(u - x) < q + r && Math.hypot(u - x, w - z) < q + r,
    );
  }

  /** A convex polygon (counter-clockwise seen from outside) with a uv per corner. */
  face(p: number[][], uv: number[][], layer: LayerName, hex: number, shade = 1): void {
    this.put(this.chunk, p, uv, LAYER[layer], hex, shade);
  }

  /** Add a polygon to a chunk; `code` says what it is made of, `open` how much sky it sees. */
  protected put(
    { pos, nor, col, tex, idx }: Chunk,
    p: number[][],
    uv: number[][],
    code: number,
    hex: number,
    shade: number,
    open?: (p: number[]) => number,
  ): void {
    const base = pos.length / 3;
    // Newell's normal: right for any planar polygon.
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    const c = this.c.setHex(hex);
    const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * shade * 255)));
    for (let i = 0; i < p.length; i++) {
      pos.push(p[i][0], p[i][1], p[i][2]);
      nor.push((nx / l) * 127, (ny / l) * 127, (nz / l) * 127, 0);
      col.push(byte(c.r), byte(c.g), byte(c.b), open ? Math.round(open(p[i]) * 255) : 255);
      tex.push(uv[i][0], uv[i][1], code);
    }
    for (let i = 1; i < p.length - 1; i++) idx.push(base, base + i, base + i + 1);
  }

  /** Any flat polygon (x, z) given as triangles, at heights y(x, z), facing up. */
  cap(
    outline: [number, number][],
    y: (x: number, z: number) => number,
    uv: (x: number, z: number) => [number, number],
    layer: LayerName,
    hex: number,
  ): void {
    // (Two points in one place would leave holes.)
    const ring = outline.filter(([x, z], i) => {
      const [a, b] = outline[(i + 1) % outline.length];
      return Math.hypot(a - x, b - z) > 0.002;
    });
    const v2 = ring.map(([x, z]) => new THREE.Vector2(x, z));
    if (v2.length < 3) return;
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v2, [])) {
      const t = [ring[a], ring[b], ring[c]];
      const area =
        (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[2][0] - t[0][0]) * (t[1][1] - t[0][1]);
      if (Math.abs(area) < 1e-4) continue;
      if (area > 0) t.reverse();
      this.face(
        t.map(([x, z]) => [x, y(x, z), z]),
        t.map(([x, z]) => uv(x, z)),
        layer,
        hex,
      );
    }
  }

  /** A sheet of glass one can walk round, as a thin box. */
  pane([x, y, z]: number[], size: [number, number, number], a: number, hex: number): void {
    this.box(x, y, z, size, a, 'plaster', hex);
  }

  /** A box standing on y, turned by `a` (radians from +x towards +z). */
  box(
    x: number,
    y: number,
    z: number,
    [w, h, d]: [number, number, number],
    a: number,
    layer: LayerName,
    hex: number,
    metres = 3,
  ): void {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const at = (u: number, v: number, up: number) => [x + u * c - v * s, up, z + u * s + v * c];
    const hw = w / 2;
    const hd = d / 2;
    const corners: [number, number][] = [
      [-hw, hd],
      [hw, hd],
      [hw, -hd],
      [-hw, -hd],
    ];
    for (let i = 0; i < 4; i++) {
      const p = corners[i];
      const q = corners[(i + 1) % 4];
      const len = (i % 2 ? d : w) / metres;
      this.face(
        [at(...p, y), at(...q, y), at(...q, y + h), at(...p, y + h)],
        [
          [0, 0],
          [len, 0],
          [len, h / metres],
          [0, h / metres],
        ],
        layer,
        hex,
      );
    }
    this.face(
      corners.map((p) => at(...p, y + h)),
      corners.map(([u, v]) => [u / metres, v / metres]),
      layer,
      hex,
      1.02,
    );
  }

  /**
   * Take over a Kit model (vertex colours only) and give it surfaces: `surface` picks a layer
   * for each colour; texture coordinates come from the face's own plane.
   */
  kit(kit: Kit, place: THREE.Matrix4, surface: (hex: number) => LayerName, metres = 4): void {
    const tmp = new THREE.MeshBasicMaterial();
    const mesh = kit.build(tmp);
    const q = new THREE.Vector3();
    const c = new THREE.Color();
    mesh.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      const p = g?.getAttribute('position');
      const col = g?.getAttribute('color');
      if (!p || !col) return;
      const index = g.index!;
      for (let i = 0; i < index.count; i += 3) {
        const v = [0, 1, 2].map((k) =>
          q
            .fromBufferAttribute(p, index.getX(i + k))
            .applyMatrix4(place)
            .toArray(),
        );
        const e1 = v[1].map((q, k) => q - v[0][k]);
        const e2 = v[2].map((q, k) => q - v[0][k]);
        const ny = Math.abs(e1[2] * e2[0] - e1[0] * e2[2]);
        const nx = e1[1] * e2[2] - e1[2] * e2[1];
        const nz = e1[0] * e2[1] - e1[1] * e2[0];
        const h = Math.hypot(nx, nz);
        if (h + ny < 1e-7) continue;
        // Along the wall and up it; flat faces take the plan's x and z.
        const [tx, tz] = h > 1e-6 ? [nz / h, -nx / h] : [1, 0];
        const steep = h > ny * 0.2;
        const uv = v.map(([x, y, z]) =>
          steep
            ? [(x * tx + z * tz) / metres, (y * Math.hypot(1, ny / (h || 1))) / metres]
            : [x / metres, z / metres],
        );
        const first = index.getX(i);
        c.setRGB(col.getX(first), col.getY(first), col.getZ(first));
        const hex = c.getHex();
        this.face(v, uv, surface(hex), hex);
      }
      g.dispose();
    });
    tmp.dispose();
  }

  build(material: THREE.Material): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [key, c] of this.chunks) {
      if (!c.idx.length) continue;
      const m = new THREE.Mesh(c.geometry(), material);
      m.name = `town ${key}`;
      m.castShadow = !c.fine;
      m.receiveShadow = true;
      out.push(m);
    }
    this.chunks.clear();
    return out;
  }
}

/** Numbers added one after the other. */
export interface Numbers {
  readonly length: number;
  push(...v: number[]): void;
}

export class Chunk {
  readonly pos: Numbers = [];
  readonly nor: Numbers = [];
  readonly col: Numbers = [];
  readonly tex: Numbers = [];
  readonly idx: Numbers = [];
  constructor(readonly fine: boolean) {}

  geometry(): THREE.BufferGeometry {
    const [pos, nor, col, tex, idx] = [this.pos, this.nor, this.col, this.tex, this.idx].map(
      (v) => v as number[],
    );
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(nor), 4, true));
    g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(col), 4, true));
    g.setAttribute('surface', new THREE.Float32BufferAttribute(tex, 3));
    g.setIndex(idx);
    return g;
  }
}

/** A straight beam (width × height) between two points. */
export function beam(
  m: Masonry,
  a: number[],
  b: number[],
  [w, h]: [number, number],
  layer: LayerName,
  hex: number,
): void {
  const d = b.map((v, i) => v - a[i]);
  const l = Math.hypot(...d) || 1;
  const flat = Math.hypot(d[0], d[2]);
  // Sideways (level), and "up" at right angles to the beam.
  const s = flat > 1e-4 ? [-d[2] / flat, 0, d[0] / flat] : [1, 0, 0];
  const u = [
    (s[1] * d[2] - s[2] * d[1]) / -l,
    (s[2] * d[0] - s[0] * d[2]) / -l,
    (s[0] * d[1] - s[1] * d[0]) / -l,
  ];
  const at = (p: number[], i: number, j: number) =>
    p.map((v, k) => v + s[k] * i * (w / 2) + u[k] * j * (h / 2));
  const ring = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (let k = 0; k < 4; k++) {
    const [p, q] = [ring[k], ring[(k + 1) % 4]];
    m.face(
      [at(a, p[0], p[1]), at(a, q[0], q[1]), at(b, q[0], q[1]), at(b, p[0], p[1])],
      [
        [0, 0],
        [0.1, 0],
        [0.1, l / 4],
        [0, l / 4],
      ],
      layer,
      hex,
    );
  }
}

/** The sky's colour in a direction, as seen in window panes and water. */
export const SKY_GLSL = /* glsl */ `
vec3 skyReflection(vec3 dir) {
  float h = clamp(dir.y, 0.0, 1.0);
  vec3 sky = mix(vec3(0.62, 0.73, 0.81), vec3(0.13, 0.28, 0.55), pow(h, 0.55));
  // Roofs and trees across the street, near the horizon.
  sky = mix(vec3(0.085, 0.1, 0.085), sky, smoothstep(0.05, 0.2, dir.y));
  float sun = max(0.0, dot(dir, normalize(vec3(-66.0, 60.0, 48.0))));
  return sky + vec3(1.0, 0.86, 0.62) * (pow(sun, 420.0) * 6.0 + pow(sun, 24.0) * 0.25);
}`;

/** The one material of the town: texture array × building colour, with sky in the glass. */
export function masonryMaterial(scale = 1): { material: THREE.Material; atlas: THREE.Texture } {
  const atlas = buildingAtlas(scale);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.surfaces = { value: atlas };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 surface;\nvarying vec3 vSurface;\nvarying vec3 vWorld;\nvarying vec3 vFace;',
      )
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvSurface = surface;\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvFace = normal;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform mediump sampler2DArray surfaces;
varying vec3 vSurface;
varying vec3 vWorld;
varying vec3 vFace;
${SKY_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        `vec4 surf = texture(surfaces, vec3(vSurface.xy, floor(vSurface.z + 0.5)));
float tinted = smoothstep(0.6, 0.95, surf.a);
float glass = 1.0 - smoothstep(0.08, 0.4, surf.a);
diffuseColor.rgb = surf.rgb * mix(vec3(1.0), vColor.rgb * 1.08, tinted);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `if (glass > 0.01) {
  vec3 eye = normalize(vWorld - cameraPosition);
  vec3 r = reflect(eye, normalize(vFace));
  float f = 0.17 + 0.83 * pow(1.0 - abs(dot(eye, normalize(vFace))), 3.0);
  outgoingLight = mix(outgoingLight, skyReflection(r), glass * f * 0.85);
}
#include <opaque_fragment>`,
      );
  };
  return { material, atlas };
}
