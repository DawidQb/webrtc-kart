import * as THREE from 'three';
import { KIELCE, SILNICA } from './kielce';
import {
  belfry,
  bench,
  bin,
  bishopsPalace,
  C,
  cathedral,
  hotelBristol,
  laszczynskiMonument,
  obelisk,
  pillory,
  planter,
  postOffice,
  pump,
  sienkiewiczMonument,
  streetLamp,
  tenement,
  townHall,
  zeromskiTheatre,
  type FrontSpec,
} from './kielce-landmarks';
import { Kit, arch, rect } from './kit';
import type { Terrain } from './terrain';
import type { Track } from './track';

/**
 * Where Kielce's landmarks stand, and Sienkiewicza Street in its real order (lightly
 * condensed): plac Moniuszki and the Sienkiewicz monument → the Sienkiewiczowska square
 * (four tenements with writers' portraits) and the old post office → Hotel Bristol and the
 * Żeromski Theatre → Plac Artystów (the obelisks and the floor fountain) → the Silnica, its
 * terraces and footbridges → the Paderewskiego crossing and the Łaszczyński monument.
 * Everything is scenery: nothing here is solid.
 */

/** Places along the street, as fractions of the lap (inside KIELCE.sienkiewicza). */
export const STREET = {
  moniuszki: 0.137,
  portraits: [0.153, 0.1625, 0.172, 0.1815],
  postOffice: 0.165,
  bristol: 0.197,
  kapitulna: 0.207, // the side street at Bristol's corner
  theatre: 0.218,
  artystow: { from: 0.245, to: 0.285 },
  silnica: { from: 0.294, to: 0.323 },
  paderewskiego: 0.347,
} as const;

const TENEMENT_WALLS = [0xf2e3c4, 0xe9cfa8, 0xdcd8cf, 0xf0d9cf, 0xe4e0c4, 0xd8c6a8, 0xefe2d0];
const TRIMS = [0xfbf6ea, 0xf4ecd8, 0xf7f1e6];
const ROOFS = [C.slate, 0x8a3b2c, 0x5c5f63, C.roofRed];

/**
 * Where the street's frontage opens (lap fractions, and the side: 1 north, -1 south, 0 both):
 * plac Moniuszki, Kapitulna, Plac Artystów, the Silnica's banks and the Paderewskiego
 * crossing.
 */
export const OPENINGS: [number, number, number][] = [
  [STREET.moniuszki - 0.012, STREET.moniuszki + 0.012, 1],
  [STREET.kapitulna - 0.002, STREET.kapitulna + 0.005, 1],
  [STREET.artystow.from, STREET.artystow.to, 1],
  [STREET.silnica.from, STREET.silnica.to, 0],
  [STREET.paderewskiego - 0.008, STREET.paderewskiego + 0.008, 0],
];

/** Fountain jets on Plac Artystów and the Rynek: animated, one draw call. */
export interface Jets {
  mesh: THREE.InstancedMesh;
  update(time: number): void;
}

export interface Street {
  kit: Kit;
  jets: Jets;
}

/** A footprint: centre, turn, and half sizes along its local x and z. */
interface Spot {
  x: number;
  z: number;
  ry: number;
  hw: number;
  hd: number;
}

export function buildStreet(t: Track, terrain: Terrain): Street {
  const k = new Kit();
  const L = t.length;
  const wall = t.wallOffset;
  const jetSpots: [number, number, number][] = [];

  /** The lowest ground under a footprint (so nothing floats on a slope). */
  const base = (f: Spot) => {
    let y = Infinity;
    const c = Math.cos(f.ry);
    const s = Math.sin(f.ry);
    for (const a of [-1, 0, 1])
      for (const b of [-1, 0, 1]) {
        const lx = a * f.hw;
        const lz = b * f.hd;
        y = Math.min(y, terrain.heightAt(f.x + lx * c + lz * s, f.z - lx * s + lz * c));
      }
    return y;
  };
  /** A footprint beside the road at fraction f, `setback` beyond the barrier, facing it. */
  const facing = (f: number, side: number, setback: number, hw: number, hd: number): Spot => {
    const s = f * L;
    const p = t.pointAt(s, side * (wall + setback + hd));
    const q = t.pointAt(s, 0);
    const tx = Math.sin(q.yaw);
    const tz = Math.cos(q.yaw);
    const ry = side > 0 ? Math.atan2(tz, -tx) : Math.atan2(-tz, tx);
    return { x: p.x, z: p.z, ry, hw, hd };
  };
  /** The highest ground under a footprint (a paved square must cover it all). */
  const top = (f: Spot) => {
    let y = -Infinity;
    const c = Math.cos(f.ry);
    const s = Math.sin(f.ry);
    for (let a = -1; a <= 1; a += 0.1)
      for (let b = -1; b <= 1; b += 0.1) {
        const lx = a * f.hw;
        const lz = b * f.hd;
        y = Math.max(y, terrain.heightAt(f.x + lx * c + lz * s, f.z - lx * s + lz * c));
      }
    return y;
  };
  /**
   * A paved square over a footprint: level, its surface just above the highest ground under
   * it, and deep enough to meet the lowest (so it never floats over a dip). `build` gets the
   * paving's bottom, depth and surface heights in the square's frame.
   */
  const pave = (
    name: string,
    f: Spot,
    build: (y: { y0: number; h: number; surface: number }) => void,
  ) =>
    k.named(name, () => {
      const surface = top(f) + 0.04;
      const bottom = base(f) - 0.3;
      k.at(f.x, 0, f.z, f.ry, () => build({ y0: bottom, h: surface - bottom, surface }));
    });
  const put = (name: string, f: Spot, build: () => void, sink = 0.2) =>
    k.named(name, () => k.at(f.x, base(f) - sink, f.z, f.ry, build));
  /** A small thing on the pavement at fraction f, `d` from the centre line. */
  const onPavement = (name: string, f: number, d: number, build: () => void) => {
    const s = f * L;
    const p = t.pointAt(s, d);
    const q = t.pointAt(s, 0);
    const ry = d > 0 ? q.yaw + Math.PI / 2 : q.yaw - Math.PI / 2;
    k.named(name, () => k.at(p.x, terrain.heightAt(p.x, p.z) - 0.05, p.z, ry, build));
  };

  // ── Castle Hill: the Palace and its garden, the Cathedral and its belfry.
  put('palace', { x: -142, z: -100, ry: Math.PI, hw: 40, hd: 12 }, () => bishopsPalace(k));
  // The Italian garden in front: lawns and clipped hedges either side of a paved path.
  k.named('palaceGarden', () => {
    const y = terrain.heightAt(-142, -78) - 0.25;
    k.at(-142, y, -78, Math.PI, () => {
      k.box(5, 0.3, 14, C.granite);
      for (const sx of [-1, 1])
        for (const z of [-5, 0, 5]) {
          k.box(9, 0.32, 3.6, 0x86b85e, sx * 8, 0, z);
          k.box(9.4, 0.7, 0.4, C.conifer, sx * 8, 0, z - 2);
        }
    });
  });
  put('cathedral', { x: -62, z: -88, ry: 0, hw: 26, hd: 13 }, () => cathedral(k));
  put('belfry', { x: -94, z: -76, ry: 0, hw: 5.5, hd: 5.5 }, () => belfry(k));

  // ── The Rynek: the town hall fills its west frontage; arcaded tenements, the pump, the
  // pillory, young trees, benches and a floor fountain on the square.
  put('townHall', { x: -46, z: -52, ry: -Math.PI / 2, hw: 18, hd: 11 }, () => townHall(k));
  // The square's paving, level, between the town hall and the arcaded fronts.
  const rynek = { x: -3, z: -47, ry: 0, hw: 33, hd: 17 };
  pave('rynekSquare', rynek, (y) => {
    k.box(66, y.h, 34, 0xb7b1a6, 0, y.y0);
    // A grid of lighter granite bands.
    for (let x = -30; x <= 30; x += 8) k.box(0.5, 0.02, 34, 0xcfc9bd, x, y.surface);
    for (let z = -14; z <= 14; z += 7) k.box(66, 0.02, 0.5, 0xcfc9bd, 0, y.surface, z);
  });
  // Things on the square stand on its level paving.
  const rynekY = top(rynek) + 0.04;
  const sq = (_x: number, _z: number) => rynekY;
  k.named('pump', () => k.at(-26, sq(-26, -46), -46, Math.PI / 2, () => pump(k)));
  k.named('pillory', () => k.at(6, sq(6, -54), -54, 0, () => pillory(k)));
  for (const [i, [x, z]] of [
    [-12, -36],
    [4, -38],
    [16, -40],
    [-14, -58],
    [18, -58],
  ].entries()) {
    k.named(`rynekTree${i}`, () =>
      k.at(x, sq(x, z), z, 0, () => {
        k.cyl(0.6, 0.6, 0.15, 8, C.granite);
        k.cyl(0.12, 0.15, 2.2, 5, C.wood, 0, 0.15);
        k.add(new THREE.IcosahedronGeometry(1.5, 0), C.leaf, mat(0, 3.4, 0));
      }),
    );
    k.named(`rynekBench${i}`, () => k.at(x + 2.2, sq(x + 2.2, z), z, Math.PI / 2, () => bench(k)));
  }
  for (const [x, z] of [
    [-30, -38],
    [-30, -42],
    [-30, -50],
    [-30, -54],
  ])
    jetSpots.push([x, sq(x, z), z]);
  const rynekFronts: [number, number, number, FrontSpec][] = [
    [-14, -76, Math.PI, front(0, 16, 3, 11)],
    [4, -76, Math.PI, front(1, 17, 3, 11)],
    [21, -76, Math.PI, front(2, 15, 2, 11)],
    [41, -60, Math.PI / 2, front(3, 16, 3, 11)],
    [41, -42, Math.PI / 2, front(4, 15, 3, 11)],
  ];
  rynekFronts.forEach(([x, z, ry, spec], i) => {
    put(`rynekFront${i}`, { x, z, ry, hw: spec.w / 2, hd: spec.d / 2 }, () => {
      tenement(k, spec);
      // Arcades along the square.
      const arches = Array.from({ length: Math.floor(spec.w / 3.2) }, (_, a) =>
        arch(2.2, 3.0, -spec.w / 2 + 1.6 + a * 3.2, 0),
      );
      k.slab(rect(spec.w, 3.6, 0, 0), 0.6, spec.trim, 0, 0, -spec.d / 2 - 1.6, 0, arches);
      k.box(spec.w, 0.3, 1.6, spec.trim, 0, 3.6, -spec.d / 2 - 0.8);
    });
  });

  // ── Sienkiewicza Street.
  const { from: s0, to: s1 } = KIELCE.sienkiewicza;
  const reserved: [number, number, number][] = [...OPENINGS]; // [from, to, side] (0 = both)
  const reserve = (a: number, b: number, side: number) => reserved.push([a, b, side]);

  // Plac Moniuszki: the monument on an open square (north side).
  const moniuszki = facing(STREET.moniuszki + 0.002, 1, 2.5, 14, 10);
  pave('moniuszkiSquare', moniuszki, (y) => {
    k.box(28, y.h, 20, 0xb7b1a6, 0, y.y0);
    for (const x of [-9, 0, 9]) k.box(0.6, 0.02, 20, 0x9c6a5e, x, y.surface); // red granite
  });
  // On the square (its paving is level with the highest ground under it).
  k.named('sienkiewiczMonument', () => {
    const m = facing(STREET.moniuszki, 1, 6, 4.5, 3.5);
    const sqr = moniuszki;
    k.at(m.x, top(sqr) + 0.04, m.z, m.ry, () => sienkiewiczMonument(k));
  });
  // The Sienkiewiczowska square: four tenements with portraits (south), the post office (north).
  STREET.portraits.forEach((f, i) => {
    const spec = { ...front(i + 2, 14.5, 3, 12), portraits: true, balconies: [1] };
    put(`portrait${i}`, facing(f, -1, 3.5, spec.w / 2, spec.d / 2), () => tenement(k, spec));
  });
  reserve(STREET.portraits[0] - 0.005, STREET.portraits[3] + 0.005, -1);
  put('postOffice', facing(STREET.postOffice, 1, 4.5, 11, 6.5), () => postOffice(k));
  reserve(STREET.postOffice - 0.0075, STREET.postOffice + 0.0075, 1);
  // Hotel Bristol at the corner of Kapitulna; the Żeromski Theatre across the street.
  put('hotelBristol', facing(STREET.bristol, 1, 3.5, 11, 7), () => hotelBristol(k));
  reserve(STREET.bristol - 0.0075, STREET.kapitulna + 0.005, 1);
  put('zeromskiTheatre', facing(STREET.theatre, -1, 3.5, 12, 8), () => zeromskiTheatre(k));
  reserve(STREET.theatre - 0.008, STREET.theatre + 0.008, -1);
  // Plac Artystów (north): a colonnade of obelisks along the street, the floor fountain.
  const { from: a0, to: a1 } = STREET.artystow;
  for (let f = a0 + 0.002, i = 0; f < a1; f += 0.0034, i++) {
    const o = facing(f, 1, 2.2, 0.6, 0.6);
    put(`obelisk${i}`, o, () => obelisk(k), 0.05);
  }
  const plaza = facing((a0 + a1) / 2, 1, 1.5, 24, 12);
  pave('artystowPlaza', plaza, (y) => {
    k.box(48, y.h, 24, 0xb7b1a6, 0, y.y0);
    // Floor lights set into the paving.
    for (let x = -19.5; x <= 19.5; x += 6.5) k.box(1.6, 0.02, 1.6, 0xe6e2d8, x, y.surface, 3);
  });
  for (let j = 0; j < 10; j++) {
    const q = facing(a0 + 0.008 + j * 0.0026, 1, 12, 0, 0);
    jetSpots.push([q.x, top(plaza) + 0.04, q.z]);
  }
  // The Silnica: open banks either side of the bridge, with terraces and footbridges.
  silnicaTerraces(k, terrain);
  // The Paderewskiego crossing: a cross street (both sides open), the raised granite crossing
  // and the Łaszczyński monument on its corner.
  // The raised granite crossing: a pale band of setts across the street, just above the road.
  k.named('crossing', () => {
    const s = STREET.paderewskiego * L;
    const c = t.pointAt(s, 0);
    k.at(c.x, c.y + 0.03, c.z, c.yaw, () => {
      k.box(wall * 2, 0.05, 5, 0xa9a39a);
      for (let x = -wall + 0.6; x < wall; x += 1.2) k.box(0.5, 0.06, 4.6, 0xc4beb4, x);
    });
  });
  put('laszczynskiMonument', facing(STREET.paderewskiego + 0.004, 1, 2.5, 1.3, 1.3), () =>
    laszczynskiMonument(k),
  );

  // Frontages: continuous rows of tenements on both sides, wherever nothing else stands.
  let n = 0;
  for (const side of [1, -1]) {
    let f = s0 + 0.004;
    while (f < s1) {
      const spec = front(n, 13 + ((n * 7) % 5), 3 + (n % 3 === 0 ? 1 : 0), 12);
      const len = (spec.w + 0.6) / L;
      const clash = reserved.some(
        ([a, b, sd]) => (sd === 0 || sd === side) && f + len > a && f < b,
      );
      if (!clash) {
        put(`front${n}`, facing(f + len / 2, side, 3.5, spec.w / 2, spec.d / 2), () =>
          tenement(k, spec),
        );
        n++;
        f += len;
      } else f += 0.002;
    }
  }

  // Street furniture along the whole run: lamps in pairs, planters with maples, conifers and
  // flowers, benches and bins (not on the bridge).
  const lampStep = 18 / L;
  let i = 0;
  for (let f = s0 + 0.003; f < s1; f += lampStep, i++) {
    const onBridge = f > STREET.silnica.from + 0.004 && f < STREET.silnica.to - 0.004;
    for (const side of [1, -1]) {
      onPavement(`lamp${i}${side}`, f, side * (wall + 1.2), () => streetLamp(k));
      if (onBridge) continue;
      const g = f + lampStep / 2;
      const kind = (['maple', 'flowers', 'conifer', 'flowers'] as const)[
        (i + (side > 0 ? 0 : 2)) % 4
      ];
      onPavement(`planter${i}${side}`, g, side * (wall + 1.6), () => planter(k, kind));
      if (i % 3 === 1)
        onPavement(`bench${i}${side}`, g + 3 / L, side * (wall + 1.3), () => bench(k));
      if (i % 4 === 2) onPavement(`bin${i}${side}`, f + 2 / L, side * (wall + 0.8), () => bin(k));
    }
  }

  return { kit: k, jets: buildJets(jetSpots) };
}

function front(n: number, w: number, storeys: number, d: number): FrontSpec {
  return {
    w,
    d,
    storeys,
    wall: TENEMENT_WALLS[n % TENEMENT_WALLS.length],
    trim: TRIMS[n % TRIMS.length],
    roof: ROOFS[n % ROOFS.length],
    balconies: n % 2 === 0 ? [1] : n % 3 === 0 ? [0, 2] : [],
    arched: n % 3 === 1,
  };
}

function mat(x: number, y: number, z: number): THREE.Matrix4 {
  return new THREE.Matrix4().makeTranslation(x, y, z);
}

/**
 * The Silnica beside Sienkiewicza Street: stepped stone terraces down both banks, planted with
 * hanging greenery, and a light arched footbridge over the channel on either side of the street.
 */
function silnicaTerraces(k: Kit, terrain: Terrain) {
  const x0 = SILNICA.x;
  for (const zSide of [-1, 1]) {
    for (const xSide of [-1, 1]) {
      k.named(`terrace${zSide}${xSide}`, () => {
        const zc = zSide * 30;
        const top = terrain.heightAt(x0 + xSide * 16, zc);
        // Four steps from street level down to the water's edge.
        for (let s = 0; s < 4; s++) {
          const x = x0 + xSide * (13 - s * 1.6);
          const y = SILNICA.y + 0.2 + ((top - SILNICA.y) * (3 - s)) / 4;
          k.box(1.6, Math.max(0.4, top - y + 0.2), 26, C.granite, x, y - 0.2, zc);
          if (s % 2 === 0)
            k.box(0.4, 0.5, 24, C.leafDark, x + xSide * 0.6, y + Math.max(0.2, top - y), zc);
        }
      });
    }
    // A footbridge: a shallow arch deck with railings, across the channel.
    k.named(`footbridge${zSide}`, () => {
      const z = zSide * 48;
      const y = terrain.heightAt(x0 + 12, z);
      k.at(x0, y, z, Math.PI / 2, () => {
        const deck: [number, number][] = [];
        for (let i = 0; i <= 10; i++) {
          const u = i / 10;
          deck.push([-12 + u * 24, Math.sin(u * Math.PI) * 1.2]);
        }
        const under = deck.map(([x, yy]) => [x, yy - 0.35] as [number, number]).reverse();
        k.slab([...deck, ...under], 2.4, 0xc8c4bc, 0, 0, 0, Math.PI / 2);
        for (const side of [-1, 1])
          k.slab(
            [
              ...deck.map(([x, yy]) => [x, yy + 1.0] as [number, number]),
              ...deck.map(([x, yy]) => [x, yy + 0.9] as [number, number]).reverse(),
            ],
            0.08,
            C.marble,
            side * 1.15,
            0,
            0,
            Math.PI / 2,
          );
      });
    });
  }
}

/** Floor fountain jets: thin columns of water that rise and fall in a ripple. */
function buildJets(spots: [number, number, number][]): Jets {
  const geo = new THREE.CylinderGeometry(0.06, 0.12, 1, 6).translate(0, 0.5, 0);
  const mesh = new THREE.InstancedMesh(
    geo,
    new THREE.MeshStandardMaterial({
      color: C.water,
      transparent: true,
      opacity: 0.7,
      roughness: 0.1,
    }),
    Math.max(1, spots.length),
  );
  mesh.count = spots.length;
  mesh.name = 'jets';
  const m = new THREE.Matrix4();
  const update = (time: number) => {
    spots.forEach(([x, y, z], i) => {
      const h = 0.4 + 1.6 * (0.5 + 0.5 * Math.sin(time * 2.2 - i * 0.7));
      m.makeScale(1, h, 1).setPosition(x, y, z);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return { mesh, update };
}
