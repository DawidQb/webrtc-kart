import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { compact } from '../util/compact';

/** A 2D outline in a facade's plane (x across, y up). */
export type Outline = [number, number][];

/**
 * A kit for procedural buildings: coloured, transformed parts collected in local frames and
 * merged into one mesh (one draw call, one material with vertex colours).
 *
 * Conventions: in a frame, y is up and parts are placed by their base (y = bottom); a facade
 * built "on the front" faces -z.
 */
export class Kit {
  protected readonly parts: THREE.BufferGeometry[] = [];
  /** Which parts are small detail (windows, mouldings) that need not cast shadows. */
  private readonly fine: boolean[] = [];
  private inDetail = false;
  private frame = new THREE.Matrix4();
  /** Named world-space footprints (for checks that nothing stands on the road). */
  readonly footprints: { name: string; box: THREE.Box3; parts: THREE.Box3[] }[] = [];
  private readonly tmp = new THREE.Matrix4();

  /** `smooth`: round parts keep their own normals; otherwise every face is flat. */
  constructor(private readonly smooth = false) {}

  /** Build `fn` in a frame moved to (x, y, z) and turned by `ry` around +y. */
  at(x: number, y: number, z: number, ry: number, fn: () => void): void {
    const prev = this.frame;
    this.frame = prev
      .clone()
      .multiply(new THREE.Matrix4().makeTranslation(x, y, z))
      .multiply(new THREE.Matrix4().makeRotationY(ry));
    fn();
    this.frame = prev;
  }

  /** Build `fn` `f` times as big. */
  scaled(f: number, fn: () => void): void {
    const prev = this.frame;
    this.frame = prev.clone().multiply(new THREE.Matrix4().makeScale(f, f, f));
    fn();
    this.frame = prev;
  }

  /** Record the world-space box of everything added by `fn` under `name`. */
  named(name: string, fn: () => void): void {
    const from = this.parts.length;
    fn();
    const box = new THREE.Box3();
    const parts = this.parts.slice(from).map((g) => {
      g.computeBoundingBox();
      box.union(g.boundingBox!);
      return g.boundingBox!.clone();
    });
    this.footprints.push({ name, box, parts });
  }

  /**
   * Build `fn` as fine detail: it is drawn, and receives shadows, but casts none (the shadow
   * pass then skips thousands of window frames that could not change a shadow's shape).
   */
  detail(fn: () => void): void {
    const prev = this.inDetail;
    this.inDetail = true;
    fn();
    this.inDetail = prev;
  }

  /** Add a geometry (consumed), with a local transform, in one colour. */
  add(geo: THREE.BufferGeometry, hex: number, local?: THREE.Matrix4): void {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    g.deleteAttribute('uv');
    if (!this.smooth) g.deleteAttribute('normal');
    else if (!g.getAttribute('normal')) g.computeVertexNormals();
    g.applyMatrix4(local ? this.tmp.multiplyMatrices(this.frame, local) : this.frame);
    const c = new THREE.Color(hex);
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // Reverse faces that the transform mirrored, so they still face out.
    if (this.frame.determinant() < 0) g = flip(g);
    this.parts.push(g);
    this.fine.push(this.inDetail);
  }

  private place(x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1) {
    return new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
      new THREE.Vector3(sx, sy, sz),
    );
  }

  box(w: number, h: number, d: number, hex: number, x = 0, y = 0, z = 0, ry = 0): void {
    this.add(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), hex, this.place(x, y, z, ry));
  }

  cyl(rTop: number, rBot: number, h: number, seg: number, hex: number, x = 0, y = 0, z = 0) {
    this.add(
      new THREE.CylinderGeometry(rTop, rBot, h, seg).translate(0, h / 2, 0),
      hex,
      this.place(x, y, z),
    );
  }

  /** A rectangular pyramid (w across x, d across z). */
  pyramid(w: number, d: number, h: number, hex: number, x = 0, y = 0, z = 0): void {
    const g = new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0);
    this.add(g, hex, this.place(x, y, z, 0, w / Math.SQRT2, h, d / Math.SQRT2));
  }

  /** A hip roof over a w × d rectangle (ridge along the longer side). */
  hipRoof(w: number, d: number, h: number, hex: number, x = 0, y = 0, z = 0, ry = 0): void {
    const along = w >= d;
    const [a, b] = along ? [w / 2, d / 2] : [d / 2, w / 2];
    const r = Math.max(0, a - b);
    // Long axis along x in the roof's own frame.
    const p = [
      [-a, 0, -b],
      [a, 0, -b],
      [a, 0, b],
      [-a, 0, b],
      [-r, h, 0],
      [r, h, 0],
    ];
    const tris = [
      [0, 4, 5],
      [0, 5, 1],
      [1, 5, 2],
      [2, 5, 4],
      [2, 4, 3],
      [3, 4, 0],
      [0, 1, 2],
      [0, 2, 3],
    ];
    this.add(fromTris(p, tris), hex, this.place(x, y, z, ry + (along ? 0 : Math.PI / 2)));
  }

  /** A gable roof over w × d with the ridge along x, gable ends at ±x. */
  gableRoof(w: number, d: number, h: number, hex: number, x = 0, y = 0, z = 0, ry = 0): void {
    const a = w / 2;
    const b = d / 2;
    const p = [
      [-a, 0, -b],
      [a, 0, -b],
      [a, 0, b],
      [-a, 0, b],
      [-a, h, 0],
      [a, h, 0],
    ];
    const tris = [
      [0, 4, 5],
      [0, 5, 1],
      [2, 5, 4],
      [2, 4, 3],
      [3, 4, 0],
      [1, 5, 2],
    ];
    this.add(fromTris(p, tris), hex, this.place(x, y, z, ry));
  }

  /** An outline (in the x/y plane) extruded `depth` along z, centred on z. */
  slab(
    outline: Outline,
    depth: number,
    hex: number,
    x = 0,
    y = 0,
    z = 0,
    ry = 0,
    holes: Outline[] = [],
  ) {
    const shape = new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)));
    for (const hole of holes)
      shape.holes.push(new THREE.Path(hole.map(([a, b]) => new THREE.Vector2(a, b))));
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });
    g.translate(0, 0, -depth / 2);
    this.add(g, hex, this.place(x, y, z, ry));
  }

  /** A body of revolution from (radius, height) points. */
  lathe(profile: [number, number][], seg: number, hex: number, x = 0, y = 0, z = 0): void {
    const g = new THREE.LatheGeometry(
      profile.map(([r, h]) => new THREE.Vector2(r, h)),
      seg,
    );
    this.add(g, hex, this.place(x, y, z));
  }

  /** Nothing has been added (since the last build). */
  get empty(): boolean {
    return this.parts.length === 0;
  }

  /**
   * Like `build`, but as one mesh for each `size` × `size` square of the map, so that what is out
   * of sight need not be drawn.
   */
  buildSectors(material: THREE.Material, size: number): THREE.Group {
    const group = new THREE.Group();
    const sectors = new Map<string, number[]>();
    const c = new THREE.Vector3();
    this.parts.forEach((g, i) => {
      g.computeBoundingBox();
      g.boundingBox!.getCenter(c);
      const key = `${Math.floor(c.x / size)},${Math.floor(c.z / size)}`;
      const list = sectors.get(key);
      if (list) list.push(i);
      else sectors.set(key, [i]);
    });
    const parts = this.parts.splice(0);
    const fine = this.fine.splice(0);
    for (const list of sectors.values()) {
      this.parts.push(...list.map((i) => parts[i]));
      this.fine.push(...list.map((i) => fine[i]));
      group.add(this.build(material));
    }
    return group;
  }

  /**
   * Everything merged into one mesh; fine detail (if any) into a second one, its child, that
   * casts no shadow.
   */
  build(material: THREE.Material): THREE.Mesh {
    const merge = (parts: THREE.BufferGeometry[]) => {
      const merged = mergeGeometries(parts) ?? new THREE.BufferGeometry();
      if (!this.smooth) merged.computeVertexNormals();
      return compact(merged);
    };
    // (If there is nothing but detail, it is no detail.)
    if (this.fine.every((f) => f)) this.fine.fill(false);
    const mesh = new THREE.Mesh(merge(this.parts.filter((_, i) => !this.fine[i])), material);
    mesh.castShadow = mesh.receiveShadow = true;
    const fine = this.parts.filter((_, i) => this.fine[i]);
    if (fine.length) {
      const detail = new THREE.Mesh(merge(fine), material);
      detail.name = 'detail';
      detail.receiveShadow = true;
      mesh.add(detail);
    }
    for (const p of this.parts) p.dispose();
    this.parts.length = this.fine.length = 0;
    return mesh;
  }
}

function fromTris(p: number[][], tris: number[][]): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const t of tris) for (const i of t) pos.push(...p[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

function flip(g: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const name of Object.keys(g.attributes)) {
    const a = g.getAttribute(name) as THREE.BufferAttribute;
    for (let i = 0; i < a.count; i += 3) {
      for (let k = 0; k < a.itemSize; k++) {
        const t = a.array[(i + 1) * a.itemSize + k];
        a.array[(i + 1) * a.itemSize + k] = a.array[(i + 2) * a.itemSize + k];
        a.array[(i + 2) * a.itemSize + k] = t;
      }
    }
  }
  return g;
}

/** A round-topped arch outline, width w, total height h, bottom at y0 (centred on x0). */
export function arch(w: number, h: number, x0 = 0, y0 = 0, seg = 8): Outline {
  const r = w / 2;
  const spring = y0 + Math.max(0, h - r);
  const pts: Outline = [
    [x0 - r, y0],
    [x0 + r, y0],
  ];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI;
    pts.push([x0 + Math.cos(a) * r, spring + Math.sin(a) * r]);
  }
  return pts;
}

/** A rectangle outline. */
export function rect(w: number, h: number, x0 = 0, y0 = 0): Outline {
  return [
    [x0 - w / 2, y0],
    [x0 + w / 2, y0],
    [x0 + w / 2, y0 + h],
    [x0 - w / 2, y0 + h],
  ];
}
