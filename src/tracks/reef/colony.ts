import * as THREE from 'three';
import { mulberry32 } from '../../util/rng';
import type { Track } from '../track';
import { CLOWNS, type Fishes, type Kind } from './fish';
import { backAt, SCHOOL, type School } from './tide';
import { darkness, zone } from './zones';

/** Somebody to keep an eye on. */
export interface Kart {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const TAU = Math.PI * 2;
/** Nearer than this (m), clownfish dive into their anemone; from the second on, they look. */
export const SHY = 12;
const CURIOUS = 34;
/** Farther from the camera than this (m), nobody sees a fish. */
const SEEN = 125;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const nearest = (x: number, z: number, karts: readonly Kart[]) => {
  let [d, who] = [Infinity, null as Kart | null];
  for (const k of karts) {
    const e = Math.hypot(k.x - x, k.z - z);
    if (e < d) [d, who] = [e, k];
  }
  return { d, who };
};

/** An anemone somebody lives in (`r`: its radius). */
export interface Home {
  x: number;
  y: number;
  z: number;
  r: number;
}

interface Resident {
  home: Home;
  kind: Kind;
  size: number;
  /** 0: out and about, 1: deep among the tentacles. */
  hidden: number;
  yaw: number;
  phase: number;
  turn: number;
  beat: number;
}

/**
 * The families in the anemones. The biggest fish of each is the female, as in nature. They come
 * out to have a look at whoever drives up, and dive back in when it comes too near.
 */
export class Residents {
  readonly all: Resident[] = [];

  constructor(homes: readonly Home[], seed = 11) {
    const rnd = mulberry32(seed);
    for (const home of homes) {
      const kind = CLOWNS[Math.floor(rnd() * CLOWNS.length)];
      const n = 4 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++)
        this.all.push({
          home,
          kind,
          size: (i ? 0.62 + rnd() * 0.22 : 1.12) * (0.55 + home.r * 0.28),
          hidden: 0,
          yaw: rnd() * TAU,
          phase: rnd() * TAU,
          turn: rnd() < 0.5 ? -1 : 1,
          beat: rnd() * TAU,
        });
    }
  }

  step(
    f: Fishes,
    dt: number,
    time: number,
    eye: THREE.Vector3,
    karts: readonly Kart[],
    party: number,
  ) {
    let home: Home | null = null;
    let [seen, near] = [false, { d: Infinity, who: null as Kart | null }];
    for (const r of this.all) {
      if (r.home !== home) {
        home = r.home;
        seen = Math.hypot(home.x - eye.x, home.z - eye.z) < SEEN;
        near = seen ? nearest(home.x, home.z, karts) : near;
      }
      if (!seen) continue;
      // On the night of the spawning nobody hides.
      const scared = near.d < SHY && party < 0.5;
      r.hidden += ((scared ? 1 : 0) - r.hidden) * (1 - Math.exp(-dt * (scared ? 7 : 1.1)));
      const { x, y, z, r: R } = r.home;
      const a = r.phase + r.turn * time * (0.35 + 0.5 * party);
      const out = R * (0.75 + 0.45 * Math.sin(time * 0.6 + r.phase * 3)) * (1 - 0.72 * r.hidden);
      const up =
        R * (1.62 + 0.42 * Math.sin(time * 0.9 + r.phase * 5) + party * 0.8) * (1 - r.hidden) +
        R * 0.72 * r.hidden;
      let yaw = Math.atan2(
        Math.cos(a + (r.turn * Math.PI) / 2),
        Math.sin(a + (r.turn * Math.PI) / 2),
      );
      if (near.who && near.d < CURIOUS && !scared) yaw = Math.atan2(near.who.x - x, near.who.z - z);
      r.yaw += wrap(yaw - r.yaw) * Math.min(1, dt * 5);
      r.beat += dt * (7 + 14 * (scared ? 1 : 0) + 4 * party);
      f.put(
        r.kind,
        x + Math.cos(a) * out,
        y + up,
        z + Math.sin(a) * out,
        r.size,
        r.yaw,
        scared ? 0.5 : -0.1 * Math.cos(time * 0.9 + r.phase * 5),
        0.12 * Math.sin(time * 1.3 + r.phase),
        r.beat,
        1,
      );
    }
  }
}

/** Rows of clownfish beside the start, cheering: a wave runs through them. */
export class Crowd {
  constructor(
    private readonly seats: readonly { x: number; y: number; z: number; yaw: number; s: number }[],
  ) {}

  step(f: Fishes, time: number, eye: THREE.Vector3): void {
    this.seats.forEach(({ x, y, z, yaw, s }, i) => {
      if (Math.hypot(x - eye.x, z - eye.z) > SEEN) return;
      const wave = Math.max(0, Math.sin(time * 2.6 - s * 0.32)) ** 4;
      const kind = CLOWNS[(i * 7) % CLOWNS.length];
      f.put(
        kind,
        x,
        y + 0.12 * Math.sin(time * 3 + i) + 1.1 * wave,
        z,
        0.92 + 0.2 * ((i * 13) % 5) * 0.2,
        yaw + 0.25 * Math.sin(time * 0.8 + i * 2.1),
        -0.55 * wave,
        0.35 * wave * Math.sin(time * 9 + i),
        time * 11 + i,
        1,
      );
    });
  }
}

/** Places in a school: arrowheads, one behind the other, that point the way. */
export const FORMATION: readonly (readonly [along: number, across: number, up: number])[] = (() => {
  const out: [number, number, number][] = [];
  for (let row = 0; row < 3; row++)
    for (let i = -5; i <= 5; i++)
      out.push([4.4 - row * 3.1 - Math.abs(i) * 0.62, i * 0.5, 0.75 + 0.14 * Math.abs(i)]);
  for (let i = -2; i <= 2; i++) out.push([2.6 - Math.abs(i) * 1.1, i * 0.85, 2.1]);
  return out;
})();

/** Where a fish of a school is, on the road at (s, d), `h` above it. */
export class Schools {
  private readonly whale;

  constructor(private readonly t: Track) {
    this.whale = zone(t, 'whale');
  }

  /** How high the road is above where it lies on average. */
  lift(s: number, race: number): number {
    const { from, length } = this.whale;
    return backAt((this.t.wrapS(s) - from) / length, race);
  }

  step(
    f: Fishes,
    time: number,
    race: number,
    eye: THREE.Vector3,
    schools: readonly School[],
    karts: readonly Kart[],
    night: number,
  ): void {
    const { t } = this;
    schools.forEach((school, k) => {
      const mid = t.pointAt(school.s, school.d);
      if (Math.hypot(mid.x - eye.x, mid.z - eye.z) > SEEN) return;
      const grow = k < SCHOOL.count ? 1 : night;
      const glow = 0.42 * Math.max(darkness(t, school.s), night * 0.6);
      const close = karts.filter((q) => Math.hypot(q.x - mid.x, q.z - mid.z) < 12);
      FORMATION.forEach(([along, across, up], i) => {
        const w = time * 1.6 + i * 1.7 + k;
        const s = school.s + along + 0.2 * Math.sin(w);
        const p = t.pointAt(s, school.d + across + 0.12 * Math.sin(w * 1.3));
        let [x, y, z] = [p.x, p.y + this.lift(s, race) + up + 0.12 * Math.sin(w * 0.8), p.z];
        // They make way for a kart, and close up again behind it.
        let roll = 0;
        for (const q of close) {
          const [dx, dz] = [x - q.x, z - q.z];
          const d = Math.hypot(dx, dz);
          if (d > 3.6 || Math.abs(y - q.y) > 5) continue;
          const f = 1 - d / 3.6;
          // To the side it is on already.
          const side = Math.sign(dx * Math.cos(q.yaw) - dz * Math.sin(q.yaw)) || 1;
          x += side * Math.cos(q.yaw) * f * 2.3;
          z -= side * Math.sin(q.yaw) * f * 2.3;
          y += f * 1.1;
          roll = side * f;
        }
        f.put('clown', x, y, z, 0.98 * grow, p.yaw, 0, roll, time * 15 + i * 2.1, 1.15, glow);
      });
    });
  }
}

/** On the last lap a troop of clownfish swims along with every kart. */
export const ESCORT = 13;

export class Escort {
  private readonly at = new Map<number, THREE.Vector3[]>();

  step(f: Fishes, dt: number, time: number, karts: readonly Kart[], night: number, dark: number) {
    if (night <= 0) return void this.at.clear();
    karts.forEach((k, who) => {
      let places = this.at.get(who);
      if (!places) {
        places = Array.from({ length: ESCORT }, (_, i) => {
          const a = i * 2.4;
          return new THREE.Vector3(k.x + Math.cos(a) * 9, k.y + 5 + (i % 4), k.z + Math.sin(a) * 9);
        });
        this.at.set(who, places);
      }
      const [s, c] = [Math.sin(k.yaw), Math.cos(k.yaw)];
      places.forEach((p, i) => {
        const side = i % 2 ? 1 : -1;
        const across = side * (2 + (i % 5) * 0.62 + 0.3 * Math.sin(time * 1.4 + i));
        const along = 3.4 - i * 0.62 + 0.4 * Math.sin(time * 1.1 + i * 2);
        const up = 0.75 + (i % 4) * 0.55 + 0.25 * Math.sin(time * 1.9 + i * 1.3);
        const to = [k.x + c * across + s * along, k.y + up, k.z - s * across + c * along];
        // Too far away (a restart): there at once.
        const far = Math.hypot(to[0] - p.x, to[2] - p.z) > 40;
        const e = far ? 1 : 1 - Math.exp(-dt * (6 + (i % 3) * 2));
        p.set(p.x + (to[0] - p.x) * e, p.y + (to[1] - p.y) * e, p.z + (to[2] - p.z) * e);
        f.put(
          CLOWNS[(i * 5 + who) % CLOWNS.length],
          p.x,
          p.y,
          p.z,
          (0.62 + 0.12 * (i % 3)) * night,
          k.yaw + 0.15 * Math.sin(time * 2 + i),
          0,
          0.2 * Math.sin(time * 1.7 + i),
          time * 17 + i * 1.9,
          1.1,
          0.25 + 0.3 * dark,
        );
      });
    });
  }
}

/** Those who hold the lanterns in the dark, on both sides of the road. */
const FRONT = new THREE.Vector3(0, 0, 1);

export interface Bearer {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Which way is up from the ground there. */
  up: THREE.Vector3;
}

export class Lanterns {
  readonly bulbs: THREE.InstancedMesh;
  readonly halos: THREE.InstancedMesh;
  private readonly spin: number[];
  private readonly o = new THREE.Object3D();

  constructor(readonly bearers: readonly Bearer[]) {
    const n = bearers.length;
    this.bulbs = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.24, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xffdf9a, fog: false }),
      n,
    );
    this.halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), halo(0xffa640, 0.6), n * 2);
    this.bulbs.name = 'lanterns';
    this.halos.name = 'halos';
    this.bulbs.frustumCulled = this.halos.frustumCulled = false;
    this.spin = bearers.map(() => 0);
  }

  step(f: Fishes, dt: number, time: number, eye: THREE.Vector3, karts: readonly Kart[]): void {
    const { o } = this;
    let n = 0;
    this.bearers.forEach((b, i) => {
      if (Math.hypot(b.x - eye.x, b.z - eye.z) > 170) return;
      // Whoever has a kart go by turns a somersault for joy.
      if (nearest(b.x, b.z, karts).d < 9.5 && this.spin[i] <= 0) this.spin[i] = 1;
      this.spin[i] = Math.max(0, this.spin[i] - dt * 1.3);
      const turn = this.spin[i];
      const y = b.y + 0.22 * Math.sin(time * 1.3 + i) + 0.7 * Math.sin(turn * Math.PI);
      const yaw = b.yaw + 0.2 * Math.sin(time * 0.7 + i * 1.7);
      f.put('clown', b.x, y, b.z, 1.15, yaw, turn * TAU, 0, time * 9 + i, 1, 0.34);
      // The lantern hangs from its mouth.
      const [lx, lz] = [b.x + Math.sin(yaw) * 0.72, b.z + Math.cos(yaw) * 0.72];
      const swing = 0.07 * Math.sin(time * 2.1 + i);
      o.position.set(lx + swing, y - 0.42, lz);
      o.rotation.set(0, 0, 0);
      o.scale.setScalar(1);
      o.updateMatrix();
      this.bulbs.setMatrixAt(n, o.matrix);
      // Its glow towards the camera, and on the ground.
      o.lookAt(eye);
      // A little nearer than it is, so that the rock behind does not cut it.
      o.position.lerp(eye, Math.min(0.5, 1.3 / o.position.distanceTo(eye)));
      o.scale.setScalar(3.3);
      o.updateMatrix();
      this.halos.setMatrixAt(n * 2, o.matrix);
      o.position.set(lx, b.y - 2.25, lz);
      o.quaternion.setFromUnitVectors(FRONT, b.up);
      o.scale.setScalar(8.5);
      o.updateMatrix();
      this.halos.setMatrixAt(n * 2 + 1, o.matrix);
      n++;
    });
    this.bulbs.count = n;
    this.halos.count = n * 2;
    this.bulbs.instanceMatrix.needsUpdate = this.halos.instanceMatrix.needsUpdate = true;
  }
}

/** A round glow, brightest in the middle, added to what is behind it. */
export function halo(hex: number, strength: number): THREE.MeshBasicMaterial {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const [x, y] = [((i % n) + 0.5) / n - 0.5, (Math.floor(i / n) + 0.5) / n - 0.5];
    const v = Math.max(0, 1 - Math.hypot(x, y) * 2) ** 2.4 * 255;
    data.set([v, v, v, 255], i * 4);
  }
  const map = new THREE.DataTexture(data, n, n);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(hex).multiplyScalar(strength),
    map,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    side: THREE.DoubleSide,
  });
}
