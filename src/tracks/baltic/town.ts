import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';
import { arch, Kit } from '../kit';
import type { Track } from '../track';
import { flat } from '../track-mesh';
import data from './data.json';
import { laneTable, Soup } from './ground';
import { landHeight, offshore } from './sea';

/** The town's ground, just under the paving of the square. */
export const TOWN_Y = 3.45;
/** Turns a building's x axis to the pier's direction (east-north-east, out to sea). */
export const AXIS = 0.529;
/** The square before the pier: the middle of its two colonnades. */
export const SQUARE = { x: 88, z: 19, r: 67 };
/** Where the lighthouse stands, and the height of its light above the sea (m, as on the map). */
export const LIGHTHOUSE = { x: 101, z: 99, light: 25, height: 30 };

const WHITE = 0xf7f5ef;
const TILE = 0xb5452c;
const TILE_DARK = 0x9c3b27;
const GLASS = 0x4d6a7d;
const SLATE = 0x4a4f57;

/** Rows of windows on the front of a box (the front faces -z in the kit's frame). */
function windows(
  k: Kit,
  o: {
    w: number;
    y: number;
    z: number;
    floors: number;
    rise: number;
    every: number;
    tall?: number;
  },
): void {
  const n = Math.max(1, Math.round((o.w - 2) / o.every));
  for (let f = 0; f < o.floors; f++)
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * o.every;
      k.box(1.35, o.tall ?? 1.7, 0.12, GLASS, x, o.y + f * o.rise, o.z);
    }
}

/** Runs `fn` for the four sides of a w × d box: each time the side is in front, `len` wide. */
function round(
  k: Kit,
  w: number,
  d: number,
  fn: (len: number, z: number, i: number) => void,
): void {
  for (let i = 0; i < 4; i++)
    k.at(0, 0, 0, (i * Math.PI) / 2, () => fn(i % 2 ? d : w, -(i % 2 ? w : d) / 2, i));
}

/** One of the two pavilions by the entrance to the pier: white, under a red hipped roof. */
function pavilion(k: Kit): void {
  k.box(15, 4.6, 13, WHITE);
  k.hipRoof(17, 15, 3.6, TILE, 0, 4.6);
  k.box(1.6, 1, 1.6, TILE_DARK, 0, 7.9);
  k.detail(() => {
    round(k, 15, 13, (len, z) => {
      for (let x = -len / 2 + 2.4; x < len / 2 - 1; x += 3.4)
        k.box(2.4, 2.2, 0.1, GLASS, x, 1.3, z - 0.02);
      k.box(len + 0.1, 0.35, 0.2, 0xe4dfd2, 0, 4.2, z - 0.05);
    });
  });
}

/** The colonnade: a covered walk in an arc, white posts under a dark roof. */
function colonnade(k: Kit, from: number, to: number): void {
  const { x, z, r } = SQUARE;
  const n = Math.round((Math.abs(to - from) * r) / 5.5);
  for (let i = 0; i < n; i++) {
    const a = from + ((i + 0.5) / n) * (to - from);
    const len = (Math.abs(to - from) * r) / n;
    k.at(x + Math.cos(a) * r, TOWN_Y, z + Math.sin(a) * r, -a + Math.PI / 2, () => {
      k.box(len * 1.08, 0.5, 8, SLATE, 0, 4.1);
      k.box(len * 1.08, 0.45, 0.25, WHITE, 0, 3.75, 3.9);
      k.box(len * 1.08, 0.45, 0.25, WHITE, 0, 3.75, -3.9);
      for (const d of [-3.5, 3.5]) k.box(0.45, 4.1, 0.45, WHITE, 0, 0, d);
      k.box(len, 0.9, 0.2, 0xe9e4d8, 0, 0, i % 2 ? 3.5 : -3.5);
    });
  }
}

/** The lighthouse: a square white tower on the old balneological institute, red pyramid on top. */
function lighthouse(k: Kit): void {
  const { light, height } = LIGHTHOUSE;
  const shaft = light - TOWN_Y - 3.5;
  k.box(8.4, 9, 8.4, WHITE);
  k.cyl(3.3, 4.2, shaft - 9, 4, WHITE, 0, 9);
  k.at(0, 0, 0, Math.PI / 4, () => {
    // Corbels carry the gallery with the light above it.
    k.cyl(4.6, 3.3, 1.6, 4, 0xe9e4d8, 0, shaft);
    k.cyl(4.6, 4.6, 3, 4, WHITE, 0, shaft + 1.6);
    k.cyl(4.9, 4.9, 0.35, 4, TILE_DARK, 0, shaft + 4.6);
    k.cyl(0.25, 4.9, height - TOWN_Y - shaft - 4.95, 4, TILE, 0, shaft + 4.95);
  });
  k.cyl(0.08, 0.12, 3, 5, SLATE, 0, height - TOWN_Y - 0.2);
  k.detail(() => {
    round(k, 6.5, 6.5, (_, z) => {
      for (const x of [-1.5, 0, 1.5])
        k.slab(arch(1.1, 1.9, x, shaft + 2.1), 0.12, GLASS, 0, 0, z - 0.02);
      for (let y = 11; y < shaft - 1; y += 3.4) k.box(0.6, 1.3, 0.1, GLASS, 0, y, z * 0.86);
    });
  });
}

/** The balneological institute (1903–1904): cream walls, round corner towers, red cones. */
function institute(k: Kit): void {
  const CREAM = 0xf0dfae;
  k.box(26, 9.3, 19, CREAM);
  k.hipRoof(28, 21, 6, TILE, 0, 9.3);
  k.box(17, 7.5, 34, CREAM, 9, 0, 25);
  k.gableRoof(36, 19, 4.6, TILE, 9, 7.5, 25, Math.PI / 2);
  for (const x of [-13, 13])
    for (const z of [-9.5, 9.5]) {
      k.cyl(3, 3.1, 10.6, 10, CREAM, x, 0, z);
      k.cyl(0, 3.6, 5.4, 10, TILE, x, 10.6, z);
    }
  // The porch under its own gable.
  k.box(8, 11, 3, CREAM, 0, 0, -10.5);
  k.gableRoof(4, 9, 3.4, TILE_DARK, 0, 11, -10.5, Math.PI / 2);
  k.detail(() => {
    k.slab(arch(4.4, 6, 0, 0), 0.3, 0x6d4a33, 0, 0, -12.05);
    for (const y of [1.6, 5.6])
      for (const x of [-9.4, -6.4, 6.4, 9.4])
        k.slab(arch(1.5, 2.5, x, y), 0.14, GLASS, 0, 0, -9.55);
    for (let z = 12; z < 41; z += 3.4)
      for (const y of [1.4, 4.7]) k.box(0.14, 1.9, 1.4, GLASS, 0.45, y, z);
    k.box(26.4, 0.4, 19.4, 0xd9714a, 0, 4.6);
  });
}

/** The spa house in the middle of the square: white, broad, glass bays under red roofs. */
function spaHouse(k: Kit): void {
  k.box(94, 13, 44, WHITE);
  for (const x of [-31, 31]) k.hipRoof(34, 46, 6.5, TILE, x, 13);
  k.box(26, 17, 47, WHITE);
  k.hipRoof(29, 50, 9, TILE, 0, 17);
  k.pyramid(6, 6, 5, TILE_DARK, 0, 25);
  k.detail(() => {
    for (const s of [0, Math.PI])
      k.at(0, 0, 0, s, () => {
        for (const x of [-31, 31]) {
          k.box(22, 8.5, 1.4, 0x7fa3b5, x, 1.5, -22.4);
          for (let i = -4; i <= 4; i++) k.box(0.2, 8.6, 1.5, WHITE, x + i * 2.6, 1.5, -22.5);
          k.box(22.4, 0.25, 1.6, WHITE, x, 5.6, -22.5);
        }
        k.slab(arch(9, 14, 0, 0.5), 0.5, 0x86aabb, 0, 0, -23.6);
        for (let i = -1; i <= 1; i++) k.box(0.25, 13, 0.7, WHITE, i * 2.4, 0.5, -23.7);
        windows(k, { w: 12, y: 14.4, z: -23.6, floors: 1, rise: 3, every: 3 });
      });
    for (const s of [Math.PI / 2, -Math.PI / 2])
      k.at(0, 0, 0, s, () =>
        windows(k, { w: 40, y: 1.8, z: -47.05, floors: 3, rise: 3.7, every: 3.3 }),
      );
  });
}

/** A long white hotel under a red mansard with dormers. */
function hotel(k: Kit, w: number, d: number, floors: number, roof: number): void {
  const h = floors * 3.6 + 1;
  k.box(w, h, d, WHITE);
  k.box(w + 0.8, 0.5, d + 0.8, 0xe4dfd2, 0, h);
  k.slab(
    [
      [-d / 2 - 0.4, 0],
      [d / 2 + 0.4, 0],
      [d / 2 - 2.6, 5],
      [-d / 2 + 2.6, 5],
    ],
    w + 0.8,
    roof,
    0,
    h + 0.5,
    0,
    Math.PI / 2,
  );
  k.hipRoof(w - 1, d - 5, 2.4, TILE_DARK, 0, h + 5.4);
  k.detail(() => {
    for (const s of [0, Math.PI])
      k.at(0, 0, 0, s, () => {
        windows(k, { w, y: 1.6, z: -d / 2 - 0.03, floors, rise: 3.6, every: 3.4 });
        for (let x = -w / 2 + 4; x < w / 2 - 3; x += 6.8) {
          k.box(2, 2.3, 2.2, WHITE, x, h + 1.4, -d / 2 + 1.3);
          k.box(1.2, 1.5, 0.1, GLASS, x, h + 1.7, -d / 2 + 0.16);
          k.box(2.4, 0.3, 2.4, TILE_DARK, x, h + 3.7, -d / 2 + 1.3);
        }
      });
  });
}

/** The Grand Hotel (1924–1927, 35 m high): two wings and a taller middle with a cupola. */
function grandHotel(k: Kit): void {
  hotel(k, 112, 20, 4, TILE);
  for (const x of [-48, 48]) k.at(x, 0, -4, 0, () => hotel(k, 17, 28, 4, TILE));
  k.at(0, 0, -3, 0, () => hotel(k, 26, 27, 5, TILE));
  k.cyl(3.4, 3.8, 5, 8, WHITE, 0, 25);
  k.lathe(
    [
      [4, 30],
      [3.7, 31.6],
      [2.2, 33.2],
      [0.5, 34],
      [0.3, 35],
      [0, 35],
    ],
    8,
    0x5f8f7f,
  );
  k.detail(() => {
    for (let x = -10; x <= 10; x += 4) k.slab(arch(2.6, 5.4, x, 0.4), 0.3, 0x7fa3b5, 0, 0, -16.7);
    // The terrace towards the beach.
    k.box(60, 1, 9, 0xe4dfd2, 0, 0, -21);
    for (let x = -28; x <= 28; x += 4) k.box(0.4, 1.1, 0.4, WHITE, x, 1, -25.2);
    k.box(60, 0.2, 0.4, WHITE, 0, 2, -25.2);
  });
}

/** The glazed passage over Parkowa Street, on the first floor (as mapped): the race goes under it. */
function passage(k: Kit): void {
  k.box(36, 3.4, 3.4, 0xf0dfae, 0, 4.9);
  k.box(36.4, 0.35, 4, TILE_DARK, 0, 8.3);
  k.detail(() => {
    for (const s of [0, Math.PI])
      k.at(0, 0, 0, s, () => {
        for (let x = -16.2; x <= 16.2; x += 2.7) k.box(2.1, 1.7, 0.1, GLASS, x, 5.8, -1.72);
      });
  });
}

/** The Church of the Saviour: red brick, a pointed tower. */
function church(k: Kit): void {
  const BRICK = 0xa8503a;
  k.box(24, 8.5, 12, BRICK);
  k.gableRoof(25, 13.5, 7, 0x6d3527, 0, 8.5);
  k.box(6.5, 17, 6.5, BRICK, -14);
  k.at(-14, 17, 0, 0, () => k.pyramid(7.4, 7.4, 13, 0x5d7a6c));
  k.detail(() => {
    for (const s of [0, Math.PI])
      k.at(0, 0, 0, s, () => {
        for (let x = -8; x <= 10; x += 4.5)
          k.slab(arch(1.4, 4.6, x, 2), 0.15, 0x35424d, 0, 0, -6.03);
      });
    k.box(0.15, 2.4, 0.15, 0xe2c25a, -14, 30);
    k.box(0.9, 0.15, 0.15, 0xe2c25a, -14, 31.4);
  });
}

/** The round restaurant on the pier's head. */
function meridian(k: Kit): void {
  k.cyl(7, 7, 4, 10, 0xeef1f1, 0, 0);
  k.cyl(7.06, 7.06, 2.1, 10, GLASS, 0, 1.2);
  k.cyl(8.4, 8.4, 0.4, 10, WHITE, 0, 4);
  k.cyl(4.6, 5, 2.8, 10, GLASS, 0, 4.4);
  k.cyl(0.4, 6, 2, 10, SLATE, 0, 7.2);
}

/** The fountain on the axis of the square, with a pool as in the aerial photographs. */
function fountain(k: Kit): void {
  k.box(24, 0.6, 15, 0xd8d2c5);
  k.box(22.6, 0.12, 13.6, 0x4fa7c4, 0, 0.55);
  k.cyl(3, 3.4, 1, 12, 0x6b6660, 0, 0.6);
  k.cyl(1.2, 1.6, 1, 10, 0x6b6660, 0, 1.6);
}

/** Everything modelled by hand, merged; the kit's footprints say what stands where. */
export function landmarks(): { mesh: THREE.Mesh; kit: Kit } {
  const kit = new Kit();
  const put = (name: string, x: number, z: number, ry: number, fn: (k: Kit) => void, y = TOWN_Y) =>
    kit.named(name, () => kit.at(x, y, z, ry, () => fn(kit)));
  put('north pavilion', 133, -31, AXIS, pavilion);
  put('south pavilion', 157, 12.5, AXIS, pavilion);
  kit.named('north colonnade', () => colonnade(kit, -2.04, -0.99));
  kit.named('south colonnade', () => colonnade(kit, 0.16, 1.36));
  put('lighthouse', LIGHTHOUSE.x, LIGHTHOUSE.z, AXIS, lighthouse);
  put('balneological institute', 91, 118, AXIS + 2.1, institute);
  // Their long sides lie across the axis: the fronts look out to sea.
  put('spa house', -4, 47, AXIS - Math.PI / 2, spaHouse);
  put('white hotel', 14, -42, AXIS - Math.PI / 2, (k) => hotel(k, 60, 32, 4, TILE));
  put('Grand Hotel', -40, -138, AXIS - Math.PI / 2 + 0.03, grandHotel);
  put('passage', 69.4, 147.3, 0.58, passage);
  put('church', 143, 228, AXIS + 0.55, church);
  put('Meridian', 515, -231, AXIS, meridian, 2.4);
  put('fountain', 53, 42, AXIS - Math.PI / 2, fountain);
  const mesh = kit.build(flat());
  mesh.name = 'landmarks';
  return { mesh, kit };
}

/** Does a wall of this house (not only a corner of it) come within `reach` of the road? */
export function crowds(
  pts: [number, number][],
  near: ReturnType<typeof laneTable>,
  reach: number,
): boolean {
  return pts.some(([x, z], i) => {
    const [u, w] = pts[(i + 1) % pts.length];
    const n = Math.ceil(Math.hypot(u - x, w - z) / 2);
    for (let k = 0; k < n; k++)
      if (near(x + ((u - x) * k) / n, z + ((w - z) * k) / n).d < reach) return true;
    return false;
  });
}

/** The rest of the town on its real footprints: plain houses, tiled roofs. */
export function houses(t: Track): THREE.Mesh {
  const s = new Soup();
  const rnd = mulberry32(1901);
  const WALLS = [0xf3ead6, 0xefe0c4, 0xf6f2ea, 0xe7d3b1, 0xead9cf, 0xdfe3df, 0xf1d9b8, 0xd9c5a9];
  const ROOFS = [0xb0492f, 0xa5432d, 0xbb5638, 0x8f3f2e, 0x7b4a3b, 0x6c6f74];
  const near = laneTable([t, t.detour!], 130);
  for (const [h, ...ring] of data.houses) {
    const pts: [number, number][] = [];
    for (let i = 0; i < ring.length; i += 2) pts.push([ring[i], ring[i + 1]]);
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    const cz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    // Kiosks where the race passes have been moved for the day.
    if (crowds(pts, near, t.wallOffset + 3)) continue;
    const base = Math.min(TOWN_Y, landHeight(offshore(cx, cz))) - 0.4;
    const top = base + 0.4 + h;
    const wall = WALLS[Math.floor(rnd() * WALLS.length)];
    const roof = ROOFS[Math.floor(rnd() * ROOFS.length)];
    const seen = [[cx, cz], ...pts].some(([x, z]) => near(x, z).d < 120);
    let area = 0;
    pts.forEach(([x, z], i) => {
      const [u, w] = pts[(i + 1) % pts.length];
      area += x * w - u * z;
      s.quad([x, base, z], [u, base, w], [u, top, w], [x, top, z], wall);
      const len = Math.hypot(u - x, w - z);
      if (!seen || len < 4) return;
      // Windows on the sides that can be seen from the road.
      const [ex, ez] = [(u - x) / len, (w - z) / len];
      const n = Math.floor((len - 1.5) / 3);
      for (let y = base + 1.8; y < top - 1.8; y += 3.3)
        for (let k = 0; k < n; k++) {
          const m = (len - (n - 1) * 3) / 2 + k * 3;
          for (const out of [0.06, -0.06]) {
            const p = (d: number, v: number) => [x + ex * d + ez * out, v, z + ez * d - ex * out];
            s.quad(p(m - 0.6, y), p(m + 0.6, y), p(m + 0.6, y + 1.5), p(m - 0.6, y + 1.5), GLASS);
          }
        }
    });
    area = Math.abs(area / 2);
    // A roof that rises to the middle where the plan is compact, else a flat one.
    const hull = THREE.ShapeUtils.triangulateShape(
      pts.map(([x, z]) => new THREE.Vector2(x, z)),
      [],
    );
    const compact = pts.length <= 6 && area < 700;
    const rise = compact ? Math.min(4.5, Math.sqrt(area) * 0.24) : 0;
    if (compact)
      pts.forEach(([x, z], i) => {
        const [u, w] = pts[(i + 1) % pts.length];
        s.tri([x, top, z], [u, top, w], [cx, top + rise, cz], roof);
      });
    else
      for (const f of hull)
        s.tri(
          ...(f.map((k) => [pts[k][0], top, pts[k][1]]) as [number[], number[], number[]]),
          roof,
        );
  }
  const m = s.mesh('houses');
  m.castShadow = true;
  return m;
}

/** Trees of the parks, clipped rows of them on the square, and hedges along the lawns. */
export function trees(t: Track, taken: (x: number, z: number) => boolean): THREE.Group {
  const rnd = mulberry32(88);
  const near = laneTable([t, t.detour!], 24);
  const free = (x: number, z: number, r: number) =>
    near(x, z).d > t.wallOffset + r && offshore(x, z) < -88 && !taken(x, z);
  const crowns: { x: number; z: number; r: number; h: number; hex: number }[] = [];
  const GREENS = [0x4f7f3a, 0x5b8b40, 0x476f35, 0x679648, 0x3f6a38];
  const add = (x: number, z: number, r: number, h: number) => {
    if (free(x, z, r * 0.7)) crowns.push({ x, z, r, h, hex: GREENS[Math.floor(rnd() * 5)] });
  };
  for (const [x, z] of data.trees) add(x, z, 2.2 + rnd() * 1.6, 3 + rnd() * 2);
  for (const ring of data.greens) {
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < ring.length; i += 2) {
      [x0, x1] = [Math.min(x0, ring[i]), Math.max(x1, ring[i])];
      [z0, z1] = [Math.min(z0, ring[i + 1]), Math.max(z1, ring[i + 1])];
    }
    const n = Math.min(120, ((x1 - x0) * (z1 - z0)) / 260);
    for (let i = 0; i < n; i++) {
      const [x, z] = [x0 + rnd() * (x1 - x0), z0 + rnd() * (z1 - z0)];
      let inside = false;
      for (let a = 0, b = ring.length - 2; a < ring.length; b = a, a += 2)
        if (
          ring[a + 1] > z !== ring[b + 1] > z &&
          x < ((ring[b] - ring[a]) * (z - ring[a + 1])) / (ring[b + 1] - ring[a + 1]) + ring[a]
        )
          inside = !inside;
      if (inside) add(x, z, 2.4 + rnd() * 2, 3.2 + rnd() * 2.6);
    }
  }
  // Rows of small trees along the colonnades.
  for (const r of [58, 52])
    for (let a = -2.2; a < 1.5; a += 5.2 / r)
      if (Math.abs(a + 0.42) > 0.42)
        add(SQUARE.x + Math.cos(a) * r, SQUARE.z + Math.sin(a) * r, 2, 1.7);
  const group = new THREE.Group();
  group.name = 'trees';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const c = new THREE.Color();
  const crown = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshStandardMaterial({ flatShading: true }),
    crowns.length * 2,
  );
  const trunk = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.16, 0.26, 1, 5).translate(0, 0.5, 0),
    new THREE.MeshStandardMaterial({ color: 0x6b5138, flatShading: true }),
    crowns.length,
  );
  crowns.forEach(({ x, z, r, h, hex }, i) => {
    trunk.setMatrixAt(i, m.makeScale(1, h + r * 0.4, 1).setPosition(x, TOWN_Y - 0.1, z));
    for (const k of [0, 1]) {
      const s = k ? r * 0.7 : r;
      q.setFromEuler(e.set(rnd() * 3, rnd() * 3, 0));
      m.compose(
        new THREE.Vector3(
          x + (k ? r * 0.45 : 0),
          TOWN_Y + h + r * (k ? 1.05 : 0.5),
          z + (k ? r * 0.3 : 0),
        ),
        q,
        new THREE.Vector3(s, s * 0.88, s),
      );
      crown.setMatrixAt(i * 2 + k, m);
      crown.setColorAt(i * 2 + k, c.setHex(hex).offsetHSL(0, 0, k ? 0.03 : 0));
    }
  });
  crown.castShadow = crown.receiveShadow = true;
  group.add(crown, trunk);
  return group;
}

/** What lies beyond: the wooded moraine behind the town, the cliff of Orłowo, the port of Gdańsk. */
export function horizon(): THREE.Mesh {
  const s = new Soup();
  const wood = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    h: number,
    hex: number,
    seed: number,
  ) => {
    const n = 26;
    const top = (f: number) =>
      h *
      (0.55 + 0.25 * Math.sin(f * 7 + seed) + 0.2 * Math.sin(f * 17 + seed * 2)) *
      Math.min(1, f * 6, (1 - f) * 6);
    for (let i = 0; i < n; i++) {
      const [f, g] = [i / n, (i + 1) / n];
      const p = (u: number, y: number) => [x0 + (x1 - x0) * u, y, z0 + (z1 - z0) * u];
      s.quad(p(f, -2), p(g, -2), p(g, top(g)), p(f, top(f)), hex);
    }
  };
  wood(-780, 1500, -900, -1300, 105, 0x5c7f5a, 1);
  wood(-1000, 1500, -1150, -1400, 150, 0x73947a, 4);
  // The upper town, up to the woods.
  s.quad([-515, 3, -780], [-515, 3, 780], [-1150, 30, 1500], [-1150, 30, -1400], 0x7d9a72);
  // North: the wooded cliff of Kępa Redłowska, its foot bare clay.
  wood(-900, -1250, 60, -1480, 62, 0x5a7d58, 2);
  wood(-300, -1330, 90, -1500, 20, 0xd2b98d, 3);
  // South-east: Gdańsk, low and grey, with the cranes of its port.
  wood(300, 1150, 1500, 1420, 16, 0x8fa3ad, 5);
  for (let i = 0; i < 9; i++) {
    const [x, z] = [760 + i * 74, 1235 + i * 17];
    const h = 34 + ((i * 7) % 4) * 6;
    for (const d of [-6, 6])
      s.quad([x + d - 1, 0, z], [x + d + 1, 0, z], [x + d + 1, h, z], [x + d - 1, h, z], 0x7f95a1);
    s.quad([x - 24, h, z], [x + 14, h, z], [x + 14, h + 2, z], [x - 24, h + 2, z], 0x7f95a1);
  }
  const m = s.mesh('horizon');
  m.receiveShadow = false;
  return m;
}
