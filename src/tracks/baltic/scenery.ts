import * as THREE from 'three';
import { Kit } from '../kit';
import type { Track, World } from '../track';
import { flat, type Mood } from '../track-mesh';
import { Bay, land, piles, Pontoon, quays, roads } from './ground';
import { laneTable } from '../soup';
import { bathers, beachChairs, boats, gulls, rain, breakers, type Alive } from './life';
import { landHeight, offshore, Sea, SURGE, WAVE_DIR } from './sea';
import { AXIS, horizon, houses, landmarks, LIGHTHOUSE, TOWN_Y, trees } from './town';

type Disposable = { dispose(): void };

/** The light of the lighthouse: 0.3 s of light every 4 s, as in the list of lights. */
export const FLASH = { period: 4, on: 0.3 };
export function flashing(time: number): boolean {
  return ((time % FLASH.period) + FLASH.period) % FLASH.period < FLASH.on;
}

/** Colours of the day at the two ends of the race. */
const DAY = { sky: 0xd6ecf8, top: 0x3f8fd6, fog: 0xcfe5f1, sun: 0xfff2d6 };
const GALE = { sky: 0x8e9ba2, top: 0x4b5862, fog: 0x8b989f, sun: 0xc9d6de };

/** Sky, fog and light for this much cloud and storm. */
export function moodOf(clouds: number, storm: number): Mood {
  const mix = (a: number, b: number) =>
    new THREE.Color(a).lerp(new THREE.Color(b), clouds).getHex();
  return {
    sky: mix(DAY.sky, GALE.sky),
    skyTop: mix(DAY.top, GALE.top),
    fog: mix(DAY.fog, GALE.fog),
    fogNear: 320 - 230 * clouds - 40 * storm,
    fogFar: 1500 - 560 * clouds - 400 * storm,
    sun: mix(DAY.sun, GALE.sun),
    sunlight: 2.7 - 1.55 * clouds - 0.3 * storm,
    skylight: 1.65 - 0.15 * clouds,
  };
}

/** The pier's furniture: lamps, white benches, lower decks for boats, the tide gauge, kiosks. */
function furniture(t: Track, k: Kit): void {
  const WHITE = 0xfafafa;
  const wall = t.wallOffset;
  const pierTo = t.project(470, 3, -193).s;
  for (let s = 40, i = 0; s < pierTo; s += 17, i++) {
    const d = i % 2 ? wall + 0.35 : -wall - 0.35;
    const p = t.pointAt(s, d);
    k.at(p.x, p.y, p.z, p.yaw, () => {
      k.cyl(0.07, 0.1, 4.6, 6, 0x2f3a40);
      k.box(1.5, 0.08, 0.08, 0x2f3a40, 0, 4.5);
      for (const x of [-0.7, 0.7])
        k.add(new THREE.IcosahedronGeometry(0.26, 1).translate(x, 4.25, 0), 0xfff4d2);
    });
  }
  // The lower decks, where boats put in: two on each side, as on the map.
  for (const [x, z] of [
    [293, -92],
    [376, -140],
  ])
    k.at(x, 0, z, AXIS, () => {
      for (const s of [1, -1]) {
        k.box(10, 0.4, 7.5, 0xa9835e, 0, 1.7, s * (wall + 4.4));
        for (const a of [-4.8, 4.8])
          for (const b of [1.2, 7.6]) k.cyl(0.25, 0.25, 5, 6, 0x4a3a2c, a, -2.8, s * (wall + b));
        for (let a = -4.8; a <= 4.8; a += 1.6) k.box(0.1, 1, 0.1, WHITE, a, 2.1, s * (wall + 8));
        k.box(9.8, 0.1, 0.1, WHITE, 0, 3.1, s * (wall + 8));
      }
    });
  // The tide gauge at the pier's head: a staff in decimetres, red where the record is.
  const g = t.pointAt(pierTo - 6, -wall - 1.2);
  k.at(g.x, 0, g.z, g.yaw, () => {
    k.box(1.4, 8, 0.3, 0x35424d, 0, -2.5, 0.2);
    for (let d = -10; d < 36; d++)
      k.box(
        d % 5 ? 0.5 : 0.95,
        0.09,
        0.05,
        d % 10 === 0 ? 0xf6c026 : WHITE,
        d % 5 ? -0.3 : -0.08,
        d / 10,
        0.02,
      );
    k.box(1.4, 0.1, 0.08, 0xd7263d, 0, SURGE, 0);
  });
}

/** A mast with a flag that flies with the wind. */
class Flags {
  readonly object: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();

  constructor(private readonly at: { x: number; y: number; z: number; hex: number }[]) {
    const g = new THREE.PlaneGeometry(2.6, 1.5, 6, 1).translate(1.3, 0, 0);
    this.object = new THREE.InstancedMesh(
      g,
      new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, flatShading: true }),
      at.length,
    );
    this.object.name = 'flags';
    this.object.frustumCulled = false;
    at.forEach((f, i) => this.object.setColorAt(i, new THREE.Color(f.hex)));
  }

  update(time: number, storm: number): void {
    const wind = Math.atan2(-WAVE_DIR.z, WAVE_DIR.x);
    this.at.forEach((f, i) => {
      const wave = Math.sin(time * (3 + storm * 9) + i * 1.7) * (0.12 + storm * 0.1);
      this.q.setFromEuler(this.e.set(0, wind + wave, -0.5 * (1 - Math.min(1, storm * 1.5)), 'YXZ'));
      this.m.compose(new THREE.Vector3(f.x, f.y, f.z), this.q, new THREE.Vector3(1, 1, 1));
      this.object.setMatrixAt(i, this.m);
    });
    this.object.instanceMatrix.needsUpdate = true;
  }
}

/** The fork above the beach: two arrows on a gantry, and the lifeguards' flag. */
function fork(t: Track, k: Kit) {
  const way = t.detour!;
  const mid = t.pointAt(way.from + way.mouth[0] * 0.8);
  const right = t.pointAt(
    way.from + (way.mouth[0] * 0.8 * (way.to - way.from)) / way.length,
    0,
    true,
  );
  const nose = { x: (mid.x + right.x) / 2, z: (mid.z + right.z) / 2 };
  // The point between the two roads, a little further on, where neither runs.
  const near = laneTable([t, way], 40);
  const p = t.pointAt(way.from + 6);
  const dir = { x: Math.sin(p.yaw), z: Math.cos(p.yaw) };
  let along = 0;
  while (along < 40 && near(nose.x + dir.x * along, nose.z + dir.z * along).d < t.wallOffset + 1.1)
    along += 0.5;
  const at = { x: nose.x + dir.x * along, z: nose.z + dir.z * along };
  const foot = landHeight(offshore(at.x, at.z)) - 1;
  k.at(at.x, 0, at.z, p.yaw + Math.PI, () => {
    k.cyl(0.14, 0.18, 13 - foot, 8, 0xf4f4f4, 0, foot);
    for (const x of [-1.5, 1.5]) k.cyl(0.12, 0.12, 9.6 - foot, 6, 0x6d5136, x, foot, 0.15);
    // Two boards. For the karts +x is on the left: there lies the shore.
    const arrow = (side: number, hex: number) =>
      k.slab(
        [
          [0, -0.55],
          [2.6, -0.55],
          [2.6, -1],
          [3.9, 0],
          [2.6, 1],
          [2.6, 0.55],
          [0, 0.55],
        ].map(([x, y]) => [-x * side * 1.5, y * 1.5]) as [number, number][],
        0.16,
        hex,
        0,
        side > 0 ? 8.8 : 6.2,
        0,
      );
    arrow(1, 0x1b7fbd);
    arrow(-1, 0xf07818);
    k.detail(() => {
      // Waves on the one, planks on the other.
      for (let i = 0; i < 3; i++)
        for (const j of [0, 1])
          k.box(
            0.75,
            0.16,
            0.06,
            0xffffff,
            -0.9 - i * 1.05,
            8.45 + j * 0.55 + (i % 2) * 0.16,
            -0.1,
          );
      for (let i = 0; i < 4; i++) k.box(0.45, 1.2, 0.06, 0xffffff, 0.8 + i * 0.75, 5.6, -0.1);
    });
  });
  return at;
}

/** A stand with chips, and the gull that has just stolen one. */
function chips(k: Kit): void {
  k.box(4.6, 2.8, 3.2, 0xf6c026);
  k.box(5.4, 0.3, 4.2, 0xd7263d, 0, 2.8);
  k.detail(() => {
    k.box(3.4, 1.1, 0.1, 0x5a3a22, 0, 1.2, -1.62);
    k.box(3.8, 0.14, 0.7, 0xffffff, 0, 1.1, -1.9);
    for (let i = 0; i < 8; i++)
      k.box(0.55, 0.05, 1, i % 2 ? 0xffffff : 0xd7263d, -1.93 + i * 0.55, 2.55, -2);
  });
  // The sign: a bag of chips.
  k.at(0, 3.1, 0, 0, () => {
    k.slab(
      [
        [-0.8, 1.5],
        [-0.5, 0],
        [0.5, 0],
        [0.8, 1.5],
      ],
      0.6,
      0xd7263d,
      0,
      0,
    );
    for (let i = 0; i < 7; i++)
      k.box(0.16, 0.9 + (i % 3) * 0.25, 0.16, 0xffd95a, -0.6 + i * 0.2, 1.2, (i % 2) * 0.2 - 0.1);
  });
  k.at(1.8, 3.1, -0.8, 2.6, () => {
    k.add(
      new THREE.SphereGeometry(1, 8, 6).scale(0.24, 0.24, 0.5).rotateX(-0.25).translate(0, 0.5, 0),
      0xffffff,
    );
    k.add(
      new THREE.SphereGeometry(1, 6, 5)
        .scale(0.22, 0.14, 0.52)
        .rotateX(-0.2)
        .translate(0, 0.62, -0.12),
      0xaeb8c1,
    );
    k.add(new THREE.SphereGeometry(0.18, 7, 6).translate(0, 0.92, 0.4), 0xffffff);
    k.add(
      new THREE.ConeGeometry(0.06, 0.32, 4).rotateX(Math.PI / 2).translate(0, 0.9, 0.68),
      0xf2a01e,
    );
    k.box(0.7, 0.09, 0.09, 0xffd95a, 0, 0.84, 0.76);
    for (const x of [-0.1, 0.1]) k.box(0.05, 0.3, 0.05, 0xf0a0a0, x, 0);
  });
}

export function buildBalticScenery(t: Track, group: THREE.Group, disposables: Disposable[]) {
  // In the menu nobody races: the sea is as on a fine day.
  let sea = new Sea(t);
  const own = sea;
  const shared = new Sea(t);

  const { mesh: marks, kit } = landmarks();
  const taken = (x: number, z: number) =>
    kit.footprints.some(({ name, box, parts }) =>
      name.endsWith('colonnade')
        ? parts.some(
            (b) => x > b.min.x - 1 && x < b.max.x + 1 && z > b.min.z - 1 && z < b.max.z + 1,
          )
        : x > box.min.x - 2 && x < box.max.x + 2 && z > box.min.z - 2 && z < box.max.z + 2,
    );
  const bits = new Kit();
  furniture(t, bits);
  const mast = fork(t, bits);
  const stand = t.pointAt(t.length * 0.835, -t.wallOffset - 5);
  bits.at(stand.x, TOWN_Y, stand.z, stand.yaw + Math.PI / 2, () => chips(bits));
  const masts: { x: number; y: number; z: number; hex: number }[] = [];
  for (const d of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const p = t.pointAt(26 + i * 5, d * (t.wallOffset + 2.2));
      bits.cyl(0.07, 0.1, 8.5, 6, 0xf4f4f4, p.x, TOWN_Y, p.z);
      masts.push({ x: p.x, y: TOWN_Y + 7.7, z: p.z, hex: i % 2 ? 0xffffff : 0xd7263d });
    }
  const furnishing = bits.build(flat());
  furnishing.name = 'furniture';

  const flags = new Flags(masts);
  const warning = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 2.2).translate(1.7, 0, 0),
    new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
  );
  warning.name = 'beach flag';
  warning.position.set(mast.x, 11.6, mast.z);
  warning.rotation.y = Math.atan2(-WAVE_DIR.z, WAVE_DIR.x);

  // The lighthouse's lamp, and its glow against the storm.
  const lamp = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.1, 1),
    new THREE.MeshBasicMaterial({ color: 0xfff6d8, fog: false }),
  );
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      color: 0xfff0c0,
      map: halo(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  for (const o of [lamp, glow]) o.position.set(LIGHTHOUSE.x, LIGHTHOUSE.light, LIGHTHOUSE.z);
  lamp.position.y = LIGHTHOUSE.height + 1.2;
  glow.position.y = lamp.position.y;
  lamp.name = 'lamp';

  const living: Alive[] = [bathers(t), gulls(t), rain()];
  group.add(
    land(t),
    roads(t),
    quays(),
    piles(t),
    marks,
    furnishing,
    houses(t),
    trees(t, taken),
    horizon(),
    beachChairs(t),
    flags.object,
    warning,
    lamp,
    glow,
    ...living.map((l) => l.object),
  );
  // These follow the race's own sea (given with every update), so they look it up themselves.
  const bay = new Bay(shared, t);
  const pontoon = new Pontoon(t, shared);
  const afloat = [boats(shared), breakers(t, shared)];
  group.add(bay.group, pontoon.mesh, ...afloat.map((l) => l.object));

  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.geometry) return;
    disposables.push(m.geometry, ...[m.material].flat());
    if (o instanceof THREE.InstancedMesh) disposables.push(o);
  });
  disposables.push(glow.material.map!);

  let mood = moodOf(0, 0);
  let known = -1;
  const update = (time: number, _?: unknown, world?: World | null, at?: number): void => {
    const race = world instanceof Sea ? world : null;
    sea = race ?? own;
    const now = race ? (at ?? race.time) : time;
    if (!race) own.advance(time, 0);
    shared.weather = sea.weather;
    shared.amp = sea.amp;
    shared.time = now;
    const w = sea.weather;
    bay.update(now, w);
    pontoon.update(now);
    for (const l of afloat) l.update(now, w);
    for (const l of living) l.update(now, w);
    flags.update(now, w.storm);
    warning.rotation.z = Math.sin(now * (4 + w.storm * 8)) * 0.06;
    (warning.material as THREE.MeshStandardMaterial).color.setHex(
      sea.flooded ? 0xd7263d : 0xffffff,
    );
    const lit = flashing(now);
    (lamp.material as THREE.MeshBasicMaterial).color.setHex(lit ? 0xfffbe8 : 0x8a8672);
    glow.visible = lit;
    glow.scale.setScalar(16 + 46 * w.clouds);
    // The sky is repainted only when the weather has moved on a little.
    const key = Math.round((w.clouds + w.storm) * 100);
    if (key !== known) {
      known = key;
      mood = moodOf(w.clouds, w.storm);
    }
  };
  update(0);
  return { update, mood: () => mood };
}

function halo(): THREE.DataTexture {
  const n = 64;
  const px = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - n / 2 + 0.5, y - n / 2 + 0.5) / (n / 2);
      const v = Math.max(0, 1 - r) ** 2.4;
      px.set([255, 255, 255, Math.round(255 * v)], (y * n + x) * 4);
    }
  const tex = new THREE.DataTexture(px, n, n);
  tex.needsUpdate = true;
  return tex;
}
