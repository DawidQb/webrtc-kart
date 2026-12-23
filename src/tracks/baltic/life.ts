import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';
import { Kit } from '../kit';
import type { Track } from '../track';
import { flat } from '../track-mesh';
import { laneTable } from './ground';
import { BREAKERS, landHeight, offshore, swell, WAVE_DIR, type Sea, type Weather } from './sea';

/** Something that lives by the sea: moved every frame. */
export interface Alive {
  readonly object: THREE.Object3D;
  update(time: number, w: Weather): void;
}

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const place = (x: number, y: number, z: number, yaw: number, s = 1, pitch = 0, roll = 0) =>
  M.compose(P.set(x, y, z), Q.setFromEuler(E.set(pitch, yaw, roll, 'YXZ')), S.setScalar(s));

const instanced = (geo: THREE.BufferGeometry, n: number, name: string, shadow = true) => {
  const im = new THREE.InstancedMesh(geo, flat({ side: THREE.DoubleSide }), n);
  im.name = name;
  im.frustumCulled = false;
  im.castShadow = shadow;
  im.receiveShadow = true;
  return im;
};
const model = (fn: (k: Kit) => void) => {
  const k = new Kit();
  fn(k);
  return k.build(flat()).geometry;
};

/** A free place on the beach, `from`…`to` metres from the waterline. */
function beachSpots(t: Track, n: number, seed: number, room: number, from = 9, to = 84) {
  const rnd = mulberry32(seed);
  const near = laneTable([t, t.detour!], 30);
  const out: { x: number; y: number; z: number; r: () => number }[] = [];
  for (let k = 0; k < n * 60 && out.length < n; k++) {
    const x = 60 + rnd() * 350;
    const z = -330 + rnd() * 700;
    const off = -offshore(x, z);
    if (off < from || off > to) continue;
    // Not under the pier, and not on the race's roads.
    if (near(x, z).d < t.wallOffset + room) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < room)) continue;
    out.push({ x, y: landHeight(-off), z, r: rnd });
  }
  return out;
}

const SWIM = [0xd7263d, 0x1b7fbd, 0xf6c026, 0x2a9d6f, 0xe86fa0, 0x5b3a8c, 0xf07818, 0x20bfc4];
const SKIN = [0xe8b48c, 0xd99a6c, 0xf0c8a4, 0xb97a50];

/** Bathers on their towels behind their windbreaks: gone home when the clouds come. */
export function bathers(t: Track): Alive {
  const spots = beachSpots(t, 150, 1927, 4.5);
  const lying = instanced(
    model((k) => {
      k.box(0.95, 0.04, 2.1, 0xffffff, 0, 0.02);
      k.box(0.42, 0.24, 0.95, 0xd9a27a, 0, 0.06, 0.25);
      k.box(0.44, 0.26, 0.34, 0xffffff, 0, 0.06, -0.3);
      k.box(0.36, 0.18, 0.75, 0xd9a27a, 0, 0.06, -0.75);
      k.box(0.24, 0.24, 0.26, 0x5a3d28, 0, 0.06, 0.88);
    }),
    spots.length,
    'bathers',
    false,
  );
  // A windbreak: three panels round the towel, each in its own colours.
  const breaks = instanced(
    model((k) => {
      const strip = [0xffffff, 0xd0d0d0, 0xffffff, 0xb8b8b8];
      const panel = (len: number) => {
        for (let i = 0; i < 4; i++)
          k.box(len / 4, 0.95, 0.04, strip[i], -len / 2 + (i + 0.5) * (len / 4), 0.08);
        for (const x of [-len / 2, len / 2]) k.box(0.05, 1.25, 0.05, 0x8f6d45, x, -0.05);
      };
      k.at(0, 0, -1.7, 0, () => panel(3.2));
      k.at(-1.6, 0, -0.4, Math.PI / 2, () => panel(2.6));
      k.at(1.6, 0, -0.4, Math.PI / 2, () => panel(2.6));
    }),
    spots.length,
    'windbreaks',
  );
  // Children and players standing about.
  const standing = instanced(
    model((k) => {
      k.box(0.34, 0.75, 0.2, 0xd9a27a, 0, 0);
      k.box(0.38, 0.28, 0.24, 0xffffff, 0, 0.62);
      k.box(0.42, 0.55, 0.24, 0xd9a27a, 0, 0.9);
      k.box(0.26, 0.28, 0.26, 0x5a3d28, 0, 1.46);
    }),
    spots.length,
    'standing',
    false,
  );
  const c = new THREE.Color();
  const who = spots.map(({ r }, i) => {
    const hex = SWIM[Math.floor(r() * SWIM.length)];
    breaks.setColorAt(i, c.setHex(hex));
    lying.setColorAt(i, c.setHex(SKIN[Math.floor(r() * 4)]).lerp(new THREE.Color(0xffffff), 0.45));
    standing.setColorAt(
      i,
      c.setHex(SWIM[Math.floor(r() * SWIM.length)]).lerp(new THREE.Color(0xffffff), 0.35),
    );
    return { yaw: r() * 6.28, leaves: 0.1 + r() * 0.45, walk: 3 + r() * 4, hop: r() * 6.28 };
  });
  const object = new THREE.Group();
  object.add(lying, breaks, standing);
  return {
    object,
    update(time, w) {
      spots.forEach(({ x, y, z }, i) => {
        const p = who[i];
        const home = w.clouds > p.leaves;
        // The windbreaks that nobody took down are blown inland, tumbling.
        const gone = Math.max(0, w.storm - 0.2 - (i % 7) * 0.05) * 90;
        const off = gone > 0 && i % 3 === 0;
        lying.setMatrixAt(i, place(x, home ? -50 : y, z, p.yaw));
        breaks.setMatrixAt(
          i,
          off
            ? place(
                x - gone * 0.6,
                y + 1 + Math.abs(Math.sin(time * 5 + i)) * 2,
                z + gone * 0.9,
                time * 3 + i,
                1,
                time * 6 + i,
                0,
              )
            : place(x, (home && i % 3) || gone > 60 ? -50 : y, z, p.yaw),
        );
        const out = home ? Math.min(1, (w.clouds - p.leaves) * 6) : 0;
        const hop = home
          ? Math.abs(Math.sin(time * 9 + i)) * 0.12
          : Math.max(0, Math.sin(time * 2.2 + p.hop)) * 0.25;
        // Off they go, up the beach to the promenade.
        standing.setMatrixAt(
          i,
          place(
            x + 2.6 - out * 34,
            out >= 1 ? -50 : y + hop + out * 0.6,
            z + 1.4 + out * 12,
            home ? -1.2 : p.yaw + Math.sin(time * 0.6 + p.hop),
          ),
        );
      });
      for (const m of [lying, breaks, standing]) m.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Roofed wicker beach chairs, and white parasols by the bars. */
export function beachChairs(t: Track): THREE.Object3D {
  const spots = beachSpots(t, 46, 77, 5, 34, 88);
  const im = instanced(
    model((k) => {
      k.box(1.3, 0.5, 0.95, 0xd9b77e);
      k.box(1.3, 1.25, 0.16, 0xc9a366, 0, 0.45, 0.42);
      k.box(1.36, 0.14, 0.85, 0xffffff, 0, 1.62, 0.1);
      for (const x of [-0.62, 0.62]) k.box(0.1, 1.2, 0.8, 0xc9a366, x, 0.45, 0.1);
      k.box(1.1, 0.16, 0.7, 0x2f6fb0, 0, 0.5, -0.05);
      k.box(1.1, 0.7, 0.1, 0xffffff, 0, 0.7, 0.32);
    }),
    spots.length,
    'beach chairs',
  );
  spots.forEach(({ x, y, z, r }, i) => im.setMatrixAt(i, place(x, y, z, AWAY + (r() - 0.5) * 0.7)));
  return im;
}
/** Facing the sea, back to the wind. */
const AWAY = -Math.PI / 2 - 0.3;

/** Boats: the marina's yachts, a white passenger ship, a galleon for tourists, dinghies far out. */
export function boats(sea: Sea): Alive {
  const rnd = mulberry32(100);
  const object = new THREE.Group();
  object.name = 'boats';
  const hull = (k: Kit, len: number, beam: number, h: number, hex: number, line: number) => {
    k.slab(
      [
        [-len / 2, h],
        [-len / 2 + len * 0.06, -0.5],
        [len * 0.34, -0.5],
        [len / 2, h * 1.15],
      ],
      beam,
      hex,
    );
    k.box(len * 0.86, 0.16, beam * 1.03, line, -len * 0.04, h * 0.62);
  };
  const yachtGeo = model((k) => {
    hull(k, 9, 2.7, 1.1, 0xfbfbfb, 0x1f4f8a);
    k.box(3.6, 0.6, 1.8, 0xf1f1f1, 0.2, 1.05);
    k.box(3, 0.3, 1.84, 0x38505f, 0.2, 1.2);
    k.box(0.12, 11, 0.12, 0xd9dde0, 0.9, 1);
    k.box(3.9, 0.3, 0.3, 0x2f5d9c, -1.1, 2.2);
  });
  const berths: [number, number, number][] = [];
  for (const [x0, z0, x1, z1] of [
    [522, -160, 594, -116],
    [506, -193, 577, -150],
  ])
    for (let i = 0; i < 9; i++)
      for (const s of [1, -1]) {
        const f = (i + 0.5) / 9;
        if (rnd() < 0.15) continue;
        berths.push([
          x0 + (x1 - x0) * f + s * 3.9,
          z0 + (z1 - z0) * f + s * 6.6,
          s > 0 ? -1.04 : 2.1,
        ]);
      }
  const yachts = instanced(yachtGeo, berths.length, 'yachts');
  const dinghyGeo = model((k) => {
    hull(k, 5, 1.7, 0.6, 0xffffff, 0xd7263d);
    k.box(0.1, 7, 0.1, 0xdddddd, 0.7, 0.5);
    k.slab(
      [
        [-2.3, 1.2],
        [0.6, 1.2],
        [0.6, 7.2],
      ],
      0.06,
      0xffffff,
    );
    k.slab(
      [
        [0.8, 1],
        [2.3, 0.7],
        [0.8, 5.6],
      ],
      0.06,
      0xf6c026,
    );
  });
  const regatta = Array.from({ length: 12 }, (_, i) => ({
    x: 700 + rnd() * 330,
    z: -420 + i * 68 + rnd() * 30,
    v: 1.5 + rnd(),
  }));
  const dinghies = instanced(dinghyGeo, regatta.length, 'dinghies');

  const ship = new THREE.Mesh(
    model((k) => {
      hull(k, 34, 7, 3, 0xfdfdfd, 0x1b5fa8);
      k.box(22, 2.5, 5.6, 0xffffff, -2, 3);
      k.box(21, 1, 5.7, 0x2f4a5c, -2, 3.9);
      k.box(15, 2.2, 4.6, 0xffffff, -3, 5.5);
      k.box(14, 0.9, 4.7, 0x2f4a5c, -3, 6.2);
      k.box(4, 2, 4.2, 0xffffff, 3, 7.7);
      k.box(2, 3, 2, 0x1b5fa8, -6, 7.7);
    }),
    flat(),
  );
  const galleon = new THREE.Mesh(
    model((k) => {
      const [dark, gold] = [0x4a2f1f, 0xd6a441];
      hull(k, 26, 6.4, 3.4, dark, gold);
      k.box(7, 2.6, 6, 0x5b3a26, -9.4, 3.2);
      k.box(7.2, 0.3, 6.3, gold, -9.4, 5.8);
      k.box(4.6, 1.5, 5.4, 0x5b3a26, 8.6, 3.4);
      for (const [x, h] of [
        [-7, 15],
        [0, 19],
        [7.5, 15],
      ]) {
        k.box(0.4, h, 0.4, 0x3a2618, x, 3);
        for (const [y, w] of [
          [0.42, 9],
          [0.72, 6.4],
        ]) {
          k.box(0.24, 0.24, w + 0.8, 0x3a2618, x, 3 + h * (y + 0.2));
          k.box(0.9, h * 0.2, w, 0xefe6d0, x, 3 + h * y, 0);
        }
        k.box(1.6, 0.8, 0.05, 0xd7263d, x - 0.9, 3 + h);
      }
      k.at(14.5, 4.2, 0, 0, () => k.box(7, 0.3, 0.3, 0x3a2618, 0, 0.6));
    }),
    flat(),
  );
  for (const m of [ship, galleon]) m.castShadow = m.receiveShadow = true;
  ship.name = 'ship';
  galleon.name = 'galleon';
  object.add(yachts, dinghies, ship, galleon);

  /** Height and tilt of a boat lying at (x, z), `calm` times the open sea's waves. */
  const ride = (
    x: number,
    z: number,
    time: number,
    calm: number,
    yaw: number,
    set: (p: THREE.Matrix4) => void,
  ) => {
    const { amp } = sea;
    const y = swell(x, z, time, amp) * calm;
    const fx = Math.cos(yaw);
    const fz = -Math.sin(yaw);
    const along =
      (swell(x + fx * 4, z + fz * 4, time, amp) - swell(x - fx * 4, z - fz * 4, time, amp)) * calm;
    const across =
      (swell(x + fz * 3, z - fx * 3, time, amp) - swell(x - fz * 3, z + fx * 3, time, amp)) * calm;
    // The bow points along +x: pitch is a turn about z.
    M.compose(
      P.set(x, sea.weather.level + y, z),
      Q.setFromEuler(E.set(-Math.atan2(across, 6), yaw, Math.atan2(along, 8), 'YXZ')),
      S.setScalar(1),
    );
    set(M);
  };
  const lay = (m: THREE.Mesh) => (p: THREE.Matrix4) => {
    m.matrixAutoUpdate = false;
    m.matrix.copy(p);
    m.matrixWorldNeedsUpdate = true;
  };
  const [layShip, layGalleon] = [lay(ship), lay(galleon)];
  return {
    object,
    update(time, w) {
      berths.forEach(([x, z, yaw], i) =>
        ride(x, z, time, 0.3, yaw, (p) => yachts.setMatrixAt(i, p)),
      );
      regatta.forEach((b, i) => {
        // When the weather turns, everybody makes for the harbour.
        const run = w.storm > 0.4 ? -300 : 0;
        const x = b.x + 40 * Math.sin(time * 0.02 * b.v + i);
        ride(x, b.z, time, 1, i % 2 ? 0.4 : 2.7, (p) => {
          p.elements[13] += run;
          dinghies.setMatrixAt(i, p);
        });
      });
      yachts.instanceMatrix.needsUpdate = dinghies.instanceMatrix.needsUpdate = true;
      ride(404, -178, time, 0.55, 0.529, layShip);
      ride(415, -140, time, 0.55, 0.529, layGalleon);
    },
  };
}

/** Herring gulls: they glide in circles, and hang on the wind when it blows. */
export function gulls(t: Track): Alive {
  const rnd = mulberry32(51);
  const n = 34;
  const body = instanced(
    model((k) => {
      k.add(new THREE.SphereGeometry(1, 7, 5).scale(0.17, 0.15, 0.42), 0xffffff);
      k.add(new THREE.SphereGeometry(0.12, 6, 5).translate(0, 0.08, 0.44), 0xffffff);
      k.add(
        new THREE.ConeGeometry(0.045, 0.2, 4).rotateX(Math.PI / 2).translate(0, 0.06, 0.64),
        0xf2b01e,
      );
      k.box(0.22, 0.04, 0.3, 0xffffff, 0, 0, -0.5);
    }),
    n,
    'gulls',
    false,
  );
  const wing = instanced(
    model((k) => {
      const grey = new THREE.BufferGeometry();
      const tip = new THREE.BufferGeometry();
      const v = (g: THREE.BufferGeometry, p: number[]) =>
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      v(
        grey,
        [
          0.1, 0, 0.2, 0.1, 0, -0.18, 0.75, 0.1, 0.24, 0.75, 0.1, 0.24, 0.1, 0, -0.18, 0.75, 0.1,
          -0.06,
        ],
      );
      v(tip, [0.75, 0.1, 0.24, 0.75, 0.1, -0.06, 1.35, 0.02, -0.14]);
      k.add(grey, 0xb9c2ca);
      k.add(tip, 0x33383d);
    }),
    n * 2,
    'gull wings',
    false,
  );
  const birds = Array.from({ length: n }, (_, i) => {
    const s = (0.02 + 0.8 * (i / n)) * t.length;
    const p = t.pointAt(s, (rnd() - 0.5) * 60);
    return {
      x: p.x,
      z: p.z,
      r: 10 + rnd() * 26,
      h: 11 + rnd() * 16,
      v: (0.16 + rnd() * 0.14) * (rnd() < 0.5 ? 1 : -1),
      phase: rnd() * 6.28,
    };
  });
  const turn = new THREE.Matrix4();
  const at = new THREE.Matrix4();
  const object = new THREE.Group();
  object.add(body, wing);
  return {
    object,
    update(time, w) {
      birds.forEach((b, i) => {
        const a = b.phase + time * b.v;
        const dir = Math.sign(b.v);
        // In the storm they fly low, facing the wind, thrown about by the gusts.
        const gust = Math.sin(time * 1.7 + b.phase * 3) * w.storm;
        const x = b.x + Math.cos(a) * b.r * (1 - w.storm * 0.7) + gust * 3;
        const z = b.z + Math.sin(a) * b.r * (1 - w.storm * 0.7) + gust * 2;
        const y = b.h * (1 - w.storm * 0.35) + Math.sin(time * 0.8 + b.phase) * 1.4 + gust * 1.5;
        const circling = Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir);
        const wind = Math.atan2(-WAVE_DIR.x, -WAVE_DIR.z);
        const yaw = w.storm > 0.4 ? wind : circling;
        at.copy(place(x, y, z, yaw, 1.5, 0, w.storm > 0.4 ? gust * 0.3 : -dir * 0.32));
        body.setMatrixAt(i, at);
        // Mostly gliding, with a few beats now and then.
        const beat = Math.max(w.storm, Math.sin(time * 0.5 + b.phase * 5) > 0.45 ? 1 : 0);
        const flap = 0.16 + beat * 0.45 * Math.sin(time * 9 + b.phase);
        for (const s of [0, 1]) {
          turn.makeRotationZ(s ? -flap : flap);
          if (s) turn.multiply(M.makeScale(-1, 1, 1));
          wing.setMatrixAt(i * 2 + s, turn.premultiply(at));
        }
      });
      body.instanceMatrix.needsUpdate = wing.instanceMatrix.needsUpdate = true;
    },
  };
}

/** How a wave comes over the edge of the road, `a` seconds after it can first be seen. */
function overtopping(a: number) {
  const ease = (from: number, to: number) => {
    const f = Math.min(1, Math.max(0, (a - from) / (to - from)));
    return f * f * (3 - 2 * f);
  };
  return {
    /** Up it goes behind the railing… */
    rise: ease(0, 0.95),
    /** …over the road, from one edge to the other… */
    over: ease(0.75, BREAKERS.warning + BREAKERS.sweep),
    /** …falls… */
    fall: ease(0.95, 1.9),
    /** …and runs off between the planks. */
    fade: 1 - ease(1.7, 2.7),
  };
}

/** Waves breaking over the pier and the breakwater: a wall of water, and spray. */
export function breakers(t: Track, sea: Sea): Alive {
  const EACH = 70;
  const ALONG = 12;
  const PROFILE = 7;
  const rnd = mulberry32(6);
  const from = sea.breakers.map(({ s }) => {
    const p = t.projectionAt(s);
    // Which way the waves go across the road: +1 towards its left edge.
    return { s, way: Math.sign(p.tz * WAVE_DIR.x - p.tx * WAVE_DIR.z) };
  });
  const count = from.length * (ALONG + 1) * (PROFILE + 1);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 4).fill(1);
  const idx: number[] = [];
  from.forEach((_, b) => {
    const base = b * (ALONG + 1) * (PROFILE + 1);
    for (let u = 0; u < ALONG; u++)
      for (let v = 0; v < PROFILE; v++) {
        const k = base + u * (PROFILE + 1) + v;
        idx.push(k, k + 1, k + PROFILE + 2, k, k + PROFILE + 2, k + PROFILE + 1);
      }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  g.setIndex(idx);
  const wall = new THREE.Mesh(
    g,
    flat({ side: THREE.DoubleSide, transparent: true, depthWrite: false, roughness: 0.4 }),
  );
  wall.name = 'breakers';
  wall.frustumCulled = false;
  const ragged = Array.from({ length: ALONG + 1 }, () => 0.7 + rnd() * 0.5);

  const drops = new THREE.InstancedMesh(
    new THREE.TetrahedronGeometry(1, 0),
    new THREE.MeshBasicMaterial({ color: 0xe6eff2 }),
    from.length * EACH,
  );
  drops.name = 'spray';
  drops.frustumCulled = false;
  const each = Array.from({ length: EACH }, () => ({
    along: (rnd() - 0.5) * 2 * BREAKERS.reach,
    lag: 0.25 + rnd() * 0.6,
    up: 6 + rnd() * 6,
    over: 5 + rnd() * 11,
    size: 0.07 + rnd() * 0.17,
  }));
  const object = new THREE.Group();
  object.add(wall, drops);
  const edge = t.wallOffset;
  return {
    object,
    update(time) {
      const { fury } = sea;
      object.visible = fury > 0;
      if (!object.visible) return;
      from.forEach(({ s, way }, b) => {
        const a = sea.sweepTime(b, time) + BREAKERS.warning;
        const { rise, over, fall, fade } = overtopping(a);
        for (let u = 0; u <= ALONG; u++) {
          const f = (u / ALONG) * 2 - 1;
          const high = Math.sqrt(1 - f * f) * ragged[u];
          for (let v = 0; v <= PROFILE; v++) {
            const e = v / PROFILE;
            // From the sea beside the road, up and over, to the lip that curls ahead.
            const d =
              -edge -
              1.8 +
              e * (0.6 + 1.2 * rise * high + over * (2 * edge + 1.4) * (0.6 + 0.4 * high));
            const p = t.pointAt(s + f * BREAKERS.reach * 1.15, way * d);
            const k = b * (ALONG + 1) * (PROFILE + 1) + u * (PROFILE + 1) + v;
            const arc = Math.sin(Math.PI * Math.min(1, 0.12 + e * 0.8));
            pos[k * 3] = p.x;
            pos[k * 3 + 1] =
              p.y -
              (d < -edge ? 1.6 * (1 - rise) : 0) +
              0.09 +
              arc * high * rise * (1 - fall) * 4.6 * fury;
            pos[k * 3 + 2] = p.z;
            // Green water below, white at the top; it thins out as it drains away.
            const white = Math.min(1, 0.35 + e * 0.8 + fall);
            col[k * 4] = 0.42 + 0.53 * white;
            col[k * 4 + 1] = 0.56 + 0.41 * white;
            col[k * 4 + 2] = 0.58 + 0.4 * white;
            col[k * 4 + 3] =
              a > 0 ? rise * fade * fury * (0.88 - 0.4 * fall) * Math.min(1, high * 2) : 0;
          }
        }
        each.forEach((o, i) => {
          const age = a - o.lag;
          const life = 1.7;
          const p = t.pointAt(s + o.along, way * (-edge - 1 + o.over * Math.max(0, age - 0.3)));
          const y = p.y - 0.6 + o.up * age * 1.35 - 6.5 * age * age;
          const on = age > 0 && age < life && y > p.y - 0.6;
          drops.setMatrixAt(
            b * EACH + i,
            on
              ? place(p.x, y, p.z, i + age * 5, o.size * (0.5 + 0.5 * fury), i)
              : place(0, -60, 0, 0, 0.01),
          );
        });
      });
      g.getAttribute('position').needsUpdate = g.getAttribute('color').needsUpdate = true;
      drops.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Rain driven by the wind, round wherever the camera is. */
export function rain(): Alive {
  const N = 1100;
  const rnd = mulberry32(12);
  const pos = new Float32Array(N * 6);
  const end = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const p = [rnd() * 44, rnd() * 26, rnd() * 44];
    pos.set([...p, ...p], i * 6);
    end[i * 2 + 1] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('end', new THREE.BufferAttribute(end, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 }, amount: { value: 0 } },
    vertexShader: `
      attribute float end; uniform float time; varying float fade;
      const vec3 BOX = vec3(44., 26., 44.); const vec3 FALL = vec3(-6., -21., 12.);
      void main() {
        vec3 p = mod(position + FALL * time - cameraPosition, BOX) - BOX * .5;
        fade = 1. - smoothstep(12., 22., length(p.xz));
        p += cameraPosition + FALL * end * .034;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `
      uniform float amount; varying float fade;
      void main() { gl_FragColor = vec4(.82, .88, .92, .42 * amount * fade); }`,
  });
  const object = new THREE.LineSegments(g, material);
  object.name = 'rain';
  object.frustumCulled = false;
  return {
    object,
    update(time, w) {
      const amount = Math.max(0, (w.storm - 0.15) / 0.6);
      object.visible = amount > 0.02;
      material.uniforms.time.value = time;
      material.uniforms.amount.value = Math.min(1, amount);
    },
  };
}
