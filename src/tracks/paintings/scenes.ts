import * as THREE from 'three';
import { Kit } from '../kit';
import { Soup } from '../soup';
import { beside, keep, scatter, towards, type Site } from './build';
import { SCREAM } from './night';
import type { RoomId } from './rooms';
import * as T from './things';

/** What stands where in each picture and each hall. */

/** To and fro over `long` metres. */
const there = (u: number, long: number) => {
  const f = (((u / long) % 2) + 2) % 2;
  return (f > 1 ? 2 - f : f) * long;
};

/** A thing that moves by itself: built at the origin, then placed and moved by `pose`. */
export interface Mover {
  k: Kit;
  /** The painter it belongs to, if not the room's own. */
  manner?: RoomId;
  /** Only from midnight on. */
  guest?: boolean;
  pose(o: THREE.Object3D, time: number, since: number, eye: THREE.Vector3): void;
}

export interface Scene {
  movers: Mover[];
  /** Guests from other pictures, who come at midnight. */
  guests: { manner: RoomId; k: Kit }[];
  /** Ink the edges of what stands here (Hokusai, Leonardo). */
  outline?: number;
  /** A hall's lamps. */
  lamps?: THREE.Vector3[];
}

const mover = (build: (k: Kit) => void, rest: Omit<Mover, 'k'>): Mover => {
  const k = new Kit(true);
  build(k);
  return { k, ...rest };
};

/** Guests are built in the room's frame, but painted by their own painter. */
function visit(site: Site, manner: RoomId, fn: (s: Site) => void): Scene['guests'][number] {
  const k = new Kit(true);
  fn({ ...site, k });
  return { manner, k };
}

/** Where something `into` metres into the room and `d` to the left of the road is. */
const spot = ({ t, room, ground }: Site, into: number, d: number) => {
  const p = t.pointAt(room.from + into, d);
  return { x: p.x, y: ground(p.x, p.z), z: p.z, yaw: p.yaw };
};

function starry(site: Site): Scene {
  const { k, rnd } = site;
  // The great cypress in front of everything, and the village below the hills.
  keep(site, 16, 14, 6);
  beside(site, 16, 14, () => T.cypress(k, 25, rnd));
  beside(site, 22, 17.5, () => T.cypress(k, 15, rnd));
  keep(site, 88, -27, 8);
  beside(site, 88, -27, () => T.church(k), 0.5);
  const c = spot(site, 88, -27);
  scatter(site, 13, 4.2, () => T.cottage(k, rnd), {
    where: (x, z) => Math.hypot(x - c.x, z - c.z) < 34,
  });
  scatter(site, 6, 4.2, () => T.cottage(k, rnd));
  scatter(site, 9, 2.2, () => T.cypress(k, 8 + rnd() * 7, rnd));
  scatter(site, 26, 1.8, () => T.olive(k, rnd));
  for (let s = 34; s < 150; s += 2.6)
    if (rnd() < 0.55)
      beside(site, s, (rnd() < 0.5 ? 1 : -1) * (9 + rnd() * 1.6), () => T.sunflower(k, rnd));
  // The café terrace, its awning yellow with gaslight.
  keep(site, 122, 15, 6);
  beside(site, 122, 15, () => T.cafe(k, rnd));
  // At midnight: ladies float down under their parasols.
  const movers = [
    [30, 3, 9],
    [58, -5, 12],
    [82, 4, 8],
    [104, -2, 13],
    [128, 5, 9],
    [70, 17, 10],
    [48, -17, 9],
  ].map(([s, d, h], i) => {
    const p = spot(site, s, d);
    return mover((m) => m.scaled(1.5, () => T.lady(m, () => 0.1 + i * 0.1)), {
      manner: 'seurat',
      guest: true,
      pose(o, time) {
        o.position.set(
          p.x + Math.sin(time * 0.5 + i) * 1.5,
          p.y + h + Math.sin(time * 0.8 + i * 2) * 1.6,
          p.z,
        );
        o.rotation.set(Math.sin(time * 0.7 + i) * 0.16, time * 0.3 + i, 0);
      },
    });
  });
  return { movers, guests: [] };
}

function wave(site: Site): Scene {
  const { k, rnd } = site;
  // The great wave hangs over the road from the left; another waits on the right.
  const crest = (into: number, d: number, h: number, long: number, sway: number): Mover => {
    const p = spot(site, into, d);
    keep(site, into, d, long * 0.45);
    return mover((m) => T.greatWave(m, h, long, rnd, h > 15 ? 2 : 1), {
      pose(o, time) {
        o.position.set(p.x, 0.2 + Math.sin(time * 0.9 + into) * 0.35, p.z);
        // Local +x, where it breaks to, looks at the road.
        o.rotation.set(0, p.yaw + (d > 0 ? Math.PI : 0), Math.sin(time * 0.7 + into) * sway, 'YXZ');
      },
    });
  };
  const movers = [
    crest(73, 16.3, 21, 42, 0.022),
    crest(150, -21, 13, 34, 0.03),
    crest(28, -22, 9, 26, 0.04),
  ];
  for (const [s, d, turn] of [
    [34, 13, 0.3],
    [58, -14, -0.4],
    [104, -13, 0.5],
    [128, 15, 0.2],
    [116, -24, 0.9],
  ]) {
    keep(site, s, d, 7.5);
    towards(site, s, d, () => T.barge(k, rnd), turn);
  }
  scatter(site, 16, 6.5, () => T.greatWave(k, 2.6 + rnd() * 3, 9 + rnd() * 5, rnd, 1));
  return {
    movers,
    outline: 0x16264a,
    guests: [
      visit(site, 'grunwald', (s) => {
        for (const [into, d, turn] of [
          [34, 13, 0.3],
          [58, -14, -0.4],
          [104, -13, 0.5],
          [128, 15, 0.2],
        ])
          towards(s, into, d, () => T.knight(s.k, rnd, { arm: 'sword', order: d > 0 }), turn);
      }),
    ],
  };
}

function seurat(site: Site): Scene {
  const { k, rnd, t, room } = site;
  // The Seine on the right-hand side, with its sails.
  const river = (x: number, z: number) => {
    const p = t.project(x, 0, z);
    const into = t.wrapS(p.s - room.from);
    return into > 70 && into < 215 && site.off(x, z) > 25 && side(x, z) < 0;
  };
  const side = (x: number, z: number) => {
    const p = t.project(x, 0, z);
    const q = t.pointAt(p.s);
    return (x - q.x) * p.tz - (z - q.z) * p.tx;
  };
  const [water, shore] = [new Soup(), new Soup()];
  for (let i = 0; i < 48; i++) {
    const [a, b] = [70 + i * 3, 73 + i * 3];
    const e = (s: number, d: number) => {
      const p = spot(site, s, d);
      return [p.x, 0.3, p.z];
    };
    const bank = (s: number) => -(26 + 2 * Math.sin(s * 0.08));
    water.quad(e(a, bank(a)), e(a, -60), e(b, -60), e(b, bank(b)), 0x7fb4dc);
    shore.quad(e(a, bank(a) + 1.2), e(a, bank(a)), e(b, bank(b)), e(b, bank(b) + 1.2), 0xe4d6a4);
  }
  k.add(water.geometry(), 0x7fb4dc);
  k.add(shore.geometry(), 0xe4d6a4);
  // Boats go up and down the river, and people walk along the hedges.
  const boats = [
    [-33, 2.2, 0],
    [-38, -1.7, 40],
    [-31.5, 1.4, 75],
    [-36, -2.6, 105],
  ].map(([d, pace, phase]) =>
    mover((m) => m.scaled(1.4, () => T.sailboat(m)), {
      pose(o, time) {
        const p = spot(site, 82 + there(time * Math.abs(pace) + phase, 116), d);
        o.position.set(p.x, 0.3 + Math.sin(time + phase) * 0.08, p.z);
        o.rotation.set(0, p.yaw + Math.PI / 2, Math.sin(time * 0.8 + phase) * 0.05, 'YXZ');
      },
    }),
  );
  const walkers = [
    [12, 60, 10.2, 1.1],
    [84, 40, 10.4, 0.9],
    [150, 60, 10.2, 1.2],
    [20, 44, -10.2, 1],
    [140, 70, -10.3, 1.1],
  ].map(([from, long, d, pace], i) =>
    mover(
      (m) =>
        m.scaled(1.5, () => {
          T.lady(m, () => 0.1 + i * 0.17);
          m.at(0.95, 0, 0.15, 0, () => (i % 2 ? T.sitter : T.gent)(m, () => 0.2));
          if (i % 2 === 0) m.at(-0.9, 0, -0.4, 0, () => T.dog(m));
        }),
      {
        pose(o, time) {
          const u = time * pace + i * 17;
          const s = there(u, long);
          const p = spot(site, from + s, d);
          const back = Math.floor(u / long) % 2;
          o.position.set(p.x, p.y + Math.abs(Math.sin(time * 4)) * 0.05, p.z);
          o.rotation.set(0, p.yaw + (back ? 0 : Math.PI), Math.sin(time * 4) * 0.025, 'YXZ');
        },
      },
    ),
  );
  // The couple of the picture, large in front, with the monkey; the others all about.
  keep(site, 44, 11.5, 2.5);
  beside(
    site,
    44,
    11.5,
    () =>
      k.scaled(1.9, () => {
        T.lady(k, () => 0.3, 0x4a3a6a);
        k.at(0.95, 0, 0.2, 0, () => T.gent(k, () => 0.1));
        k.at(-1, 0, -0.5, 0.5, () => T.monkey(k));
        k.at(-1.7, 0, 0.3, 0.8, () => T.dog(k));
      }),
    0.5,
  );
  scatter(site, 24, 2.6, () => T.parkTree(k, rnd, 8 + rnd() * 5), {
    near: 1.5,
    where: (x, z) => !river(x, z),
  });
  const land = { near: 2.6, far: 25, where: (x: number, z: number) => !river(x, z) };
  scatter(site, 30, 0.9, () => k.scaled(1.35, () => T.lady(k, rnd)), land);
  scatter(
    site,
    14,
    0.8,
    () => k.scaled(1.35, () => T.gent(k, rnd, T.pick([0x2c2c3e, 0x5a4a3a, 0x3a4a6a], rnd))),
    land,
  );
  scatter(site, 22, 1, () => k.scaled(1.35, () => T.sitter(k, rnd)), land);
  scatter(
    site,
    8,
    0.8,
    () => k.scaled(1.3, () => T.dog(k, T.pick([0x2a2024, 0xb0764a, 0xe9dcc4], rnd))),
    land,
  );
  const c = spot(site, 128, 21);
  return {
    movers: [
      ...boats,
      ...walkers,
      // At midnight a wave washes into the park.
      mover((m) => T.greatWave(m, 11, 30, rnd, 1), {
        manner: 'wave',
        guest: true,
        pose(o, time, since) {
          o.position.set(c.x, -11 + 11 * Math.min(1, since / 5) + Math.sin(time) * 0.3, c.z);
          o.rotation.set(0, c.yaw + Math.PI, Math.sin(time * 0.8) * 0.04, 'YXZ');
        },
      }),
    ],
    guests: [
      visit(site, 'scream', (s) => {
        for (const [into, d] of [
          [62, -11],
          [178, 11],
        ])
          beside(s, into, d, () => T.screamer(s.k));
      }),
    ],
  };
}

function grunwald(site: Site): Scene {
  const { k, rnd, t, room } = site;
  // Grand Duke Witold in red, sword up, on the top of the hill; the Grand Master opposite.
  keep(site, 112, -14, 4.5);
  beside(
    site,
    112,
    -14,
    () => k.scaled(2.3, () => T.knight(k, () => 0.1, { arm: 'sword', horse: 0xd8d0c0 })),
    0.5,
  );
  keep(site, 126, 14, 4.5);
  beside(
    site,
    126,
    14,
    () =>
      k.scaled(2.2, () => T.knight(k, () => 0.2, { arm: 'sword', order: true, horse: 0xe6e0d2 })),
    -0.4,
  );
  // Two armies ride at each other from both sides.
  const left = (x: number, z: number) => {
    const p = t.project(x, 0, z);
    const q = t.pointAt(p.s);
    return (x - q.x) * p.tz - (z - q.z) * p.tx > 0;
  };
  for (const order of [true, false]) {
    scatter(
      turned(site),
      38,
      1.8,
      () => T.knight(k, rnd, { order, arm: rnd() < 0.62 ? 'lance' : 'sword' }),
      {
        near: 4.2,
        far: 34,
        where: (x, z) =>
          left(x, z) === order && t.wrapS(t.project(x, 0, z).s - room.from) < room.length,
      },
    );
    scatter(site, 13, 1, () => T.banner(k, order ? 1 : T.pick([0, 0, 2, 3], rnd), 9 + rnd() * 3), {
      where: (x, z) => left(x, z) === order,
    });
  }
  scatter(site, 26, 1.6, () => T.wreck(k, rnd), { near: 4, far: 26 });
  for (const order of [true, false])
    scatter(turned(site), 120, 0.7, () => T.soldier(k, rnd, order), {
      near: 4,
      far: 42,
      where: (x, z) => left(x, z) === order,
    });
  // Riders gallop along both sides of the road: with the karts on the right, against them on the left.
  const long = room.length - 24;
  const riders = Array.from({ length: 10 }, (_, i): Mover => {
    const order = i % 2 === 0;
    const pace = 9 + (i % 3);
    const d = (order ? 1 : -1) * (10.6 + (i % 4 > 1 ? 1.9 : 0));
    return mover(
      (m) => T.knight(m, () => 0.4 + i * 0.05, { order, arm: i % 5 ? 'lance' : 'sword' }),
      {
        pose(o, time) {
          const u = (((time * pace + (i * long) / 10) % long) + long) % long;
          const p = spot(site, 12 + (order ? long - u : u), d);
          const leap = Math.sin(time * 7 + i * 2);
          o.position.set(p.x, p.y + 0.25 + leap * 0.25, p.z);
          o.rotation.set(
            Math.cos(time * 7 + i * 2) * 0.13,
            p.yaw + (order ? 0 : Math.PI),
            0,
            'YXZ',
          );
          // Out of the dust, and into it again.
          o.scale.setScalar(
            1.15 * Math.min(1, Math.max(0.01, u / 8), Math.max(0.01, (long - u) / 8)),
          );
        },
      },
    );
  });
  return {
    movers: riders,
    guests: [
      visit(site, 'mondrian', (s) => {
        for (const [into, d, h] of [
          [44, 15, 12],
          [72, -15, 9],
          [96, 16, 15],
          [150, -16, 13],
          [178, 15, 10],
        ])
          beside(s, into, d, () => T.block(s.k, 6, h, 6, rnd));
      }),
    ],
  };
}

/** Scattered things turn to the road (more or less), not just anywhere. */
function turned(site: Site): Site {
  const { t } = site;
  return {
    ...site,
    turn(x, z, any) {
      const q = t.pointAt(t.project(x, 0, z).s);
      return Math.atan2(x - q.x, z - q.z) + (any / Math.PI - 1) * 0.55;
    },
  };
}

function klimt(site: Site): Scene {
  const { k, rnd } = site;
  const tree = (into: number, d: number, h: number) => {
    keep(site, into, d, 4);
    towards(site, into, d, () => T.treeOfLife(k, h, rnd));
  };
  tree(36, 12.5, 27);
  tree(172, -12.5, 25);
  tree(120, 26, 21);
  keep(site, 84, -17, 9);
  beside(site, 84, -17, () => k.scaled(2.9, () => T.kiss(k)), 0.25);
  scatter(site, 46, 1.1, () => T.birch(k, rnd, 13 + rnd() * 8), { near: 5 });
  scatter(site, 34, 0.6, () => T.sunflower(k, rnd), { far: 16 });
  const c = spot(site, 100, 0);
  return {
    movers: [flying(c, 23, 11, 0.32, 'leonardo', true)].flat(),
    guests: [
      visit(site, 'mondrian', (s) => {
        for (const [into, d, h] of [
          [58, -15, 7],
          [104, 14, 10],
          [148, 15, 8],
        ])
          beside(s, into, d, () => T.block(s.k, 5, h, 5, rnd));
      }),
    ],
  };
}

/** Leonardo's flying machine, circling: its body and two beating wings. */
function flying(
  c: { x: number; z: number },
  r: number,
  high: number,
  pace: number,
  manner: RoomId | undefined,
  guest: boolean,
): Mover[] {
  const place = (o: THREE.Object3D, time: number) => {
    const a = time * pace;
    o.position.set(c.x + Math.cos(a) * r, high + Math.sin(time * 1.3) * 1.2, c.z + Math.sin(a) * r);
    return pace > 0 ? -a + Math.PI : -a;
  };
  return [0, 1, -1].map((e) =>
    mover((m) => (e ? m.at(0, 0, 0, 0, () => T.wing(m)) : T.flyer(m)), {
      manner,
      guest,
      pose(o, time) {
        const heading = place(o, time);
        const beat = Math.sin(time * 5) * 0.42 + 0.1;
        o.rotation.set(0, heading, e * beat - 0.25 * Math.sign(pace), 'YXZ');
        o.scale.set(e < 0 ? -1 : 1, 1, 1);
      },
    }),
  );
}

/** Where the figure of The Scream stands, how much bigger than life. */
const FIGURE = 2.3;

function scream(site: Site): Scene {
  const { k, rnd, t, room } = site;
  // Ledges beside the bridge, on which people stand.
  const ledge = (from: number, to: number, e: 1 | -1, wide: number) => {
    for (let s = from; s < to; s += 2) {
      const p = t.pointAt(room.from + s, e * (t.wallOffset + 0.2 + wide / 2));
      k.at(p.x, p.y, p.z, p.yaw, () => {
        k.box(wide, 0.3, 2.05, s % 4 ? 0x9a6548 : 0x84523c, 0, -0.32);
        k.box(0.16, 1.4, 0.16, 0x8a4c34, (e * wide) / 2);
        k.box(0.12, 0.16, 2.05, 0xb0683c, (e * wide) / 2, 1.2);
        k.box(0.12, 0.16, 2.05, 0xb0683c, (e * wide) / 2, 0.7);
      });
    }
  };
  ledge(SCREAM.into - 9, SCREAM.into + 9, 1, 5);
  ledge(136, 164, -1, 3.4);
  ledge(40, 62, 1, 3.4);
  const stand = (into: number, d: number) => {
    const p = t.pointAt(room.from + into, d);
    return { ...p };
  };
  const men = (into: number, d: number, turn: number, fn: () => void) => {
    const p = stand(into, d);
    k.at(p.x, p.y, p.z, p.yaw + turn, () => k.scaled(1.4, fn));
  };
  // The two friends who have walked on.
  men(150, -9.6, 0.1, () => T.gent(k, () => 0.1, 0x1f2036));
  men(152.5, -9.8, 0, () => T.gent(k, () => 0.9, 0x26304a));
  men(50, 9.6, 2.6, () => T.gent(k, () => 0.9, 0x1f2036));
  const f = stand(SCREAM.into, SCREAM.d);
  // Half towards the road, half towards the karts that come.
  const turn = f.yaw + Math.PI * 0.3;
  k.at(f.x, f.y, f.z, turn, () => k.scaled(FIGURE, () => T.screamer(k)));
  // Boats on the fjord, islands, a church on one.
  scatter(
    site,
    5,
    4,
    () => k.at(0, 0.2, 0, 0, () => k.scaled(1.7, () => T.sailboat(k, 0xe8b878))),
    { near: 6 },
  );
  scatter(
    site,
    6,
    6.5,
    () => {
      T.ball(k, 6, 0x2f4a58, [0, -1.6, 0], [1.1, 0.62, 1], 9);
      if (rnd() < 0.5) k.at(0, 1.6, 0, 0, () => k.scaled(0.45, () => T.church(k)));
      else T.cypress(k, 7, rnd);
    },
    { near: 8 },
  );
  return {
    movers: [
      mover((m) => T.ball(m, 0.17, 0x120d18, [0, 0, 0], [0.85, 1.5, 0.55], 9), {
        pose(o, time) {
          const c = time < 0 ? 9 : time % SCREAM.period;
          const open = c < 1.4 ? 1 + 0.75 * Math.sin((c / 1.4) * Math.PI) : 0.8;
          const [y, z] = [3.05 * FIGURE, -0.38 * FIGURE];
          o.position.set(f.x + Math.sin(turn) * z, f.y + y, f.z + Math.cos(turn) * z);
          o.rotation.set(0, turn, 0);
          o.scale.set(FIGURE, FIGURE * open, FIGURE);
        },
      }),
    ],
    guests: [
      visit(site, 'starry', (s) => {
        for (const [into, d] of [
          [30, 13],
          [72, -13],
          [128, 14],
          [178, -14],
        ]) {
          const p = t.pointAt(room.from + into, d);
          s.k.at(p.x, -7, p.z, 0, () => T.cypress(s.k, 22, rnd));
        }
      }),
      visit(site, 'seurat', (s) => {
        for (const [into, d] of [
          [140, -9.6],
          [144, -9.8],
          [158, -9.6],
          [161, -9.8],
          [44, 9.6],
          [56, 9.7],
        ]) {
          const p = stand(into, d);
          s.k.at(p.x, p.y, p.z, p.yaw - Math.sign(d) * 1.2, () =>
            s.k.scaled(1.4, () => T.lady(s.k, rnd)),
          );
        }
      }),
    ],
  };
}

function leonardo(site: Site): Scene {
  const { k, rnd } = site;
  keep(site, 88, 0, 12);
  towards(site, 88, 0, () => T.vitruvian(k, 37, 10.4));
  // Gears that turn each other, upright beside the road.
  const cog = (
    into: number,
    d: number,
    r: number,
    n: number,
    y: number,
    pace: number,
    phase = 0,
  ): Mover => {
    const p = spot(site, into, d);
    keep(site, into, d, r + 0.5);
    return mover((m) => T.gear(m, r, n), {
      pose(o, time) {
        o.position.set(p.x, p.y + y, p.z);
        o.rotation.set(0, p.yaw + Math.PI / 2, time * pace + phase, 'YXZ');
      },
    });
  };
  const c = spot(site, 60, 0);
  const s = spot(site, 128, -17);
  keep(site, 128, -17, 5);
  keep(site, 34, -16, 6);
  beside(site, 34, -16, () => T.tank(k));
  // Solids he drew for Pacioli's book, on sticks.
  scatter(site, 15, 2.6, () => {
    const r = 1.4 + rnd() * 1.1;
    const g = T.pick(
      [
        () => new THREE.DodecahedronGeometry(r),
        () => new THREE.IcosahedronGeometry(r),
        () => new THREE.OctahedronGeometry(r),
        () => new THREE.TetrahedronGeometry(r * 1.2),
      ],
      rnd,
    )();
    k.cyl(0.09, 0.09, 3.2, 5, 0x7a4a24);
    k.add(g.rotateX(0.4).translate(0, 3.2 + r, 0), 0xdcbc84);
  });
  scatter(site, 9, 2.4, () => T.parkTree(k, rnd, 8 + rnd() * 3));
  return {
    outline: 0x4a2812,
    movers: [
      cog(20, 15, 5, 22, 5.2, 0.5),
      cog(29.3, 15.4, 3.2, 14, 3.4, -0.786, 0.12),
      cog(146, -15, 4.4, 20, 4.6, -0.6),
      ...flying(c, 27, 14, 0.36, undefined, false),
      ...flying(spot(site, 140, 0), 20, 17, -0.42, undefined, false),
      mover((m) => T.screw(m), {
        pose(o, time) {
          o.position.set(s.x, s.y + 1.2 + Math.max(0, Math.sin(time * 0.5)) * 6, s.z);
          o.rotation.set(0, time * 4, 0);
        },
      }),
    ],
    guests: [
      visit(site, 'klimt', (q) => {
        towards(q, 118, 14, () => T.treeOfLife(q.k, 23, rnd));
        towards(q, 46, 14, () => T.treeOfLife(q.k, 20, rnd));
      }),
      visit(site, 'starry', (q) => {
        for (const [into, d] of [
          [62, -13],
          [104, -14],
          [160, 13],
        ])
          beside(q, into, d, () => T.cypress(q.k, 15, rnd));
      }),
    ],
  };
}

function mondrian(site: Site): Scene {
  const { k, rnd } = site;
  // A gate of blocks over the road, half way.
  keep(site, 83, 13, 4.6);
  keep(site, 83, -13, 4.6);
  towards(site, 83, 13, () => T.block(k, 7, 17, 6, rnd));
  towards(site, 83, -13, () => T.block(k, 7, 17, 6, rnd));
  towards(site, 83, 0, () => k.at(0, 11.5, 0, 0, () => T.block(k, 19, 5, 5.6, rnd)));
  const beats: Mover[] = [];
  const square = Math.PI / 2;
  // These jump to the beat; the rest of the town stands still.
  scatter(
    site,
    11,
    3,
    (x, z) => {
      const i = beats.length;
      const h = 5 + rnd() * 7;
      beats.push(
        mover((m) => T.block(m, 4, h, 4, rnd), {
          pose(o, time) {
            const b = Math.abs(Math.sin(time * Math.PI * 1.08 + (i % 4) * 0.785));
            o.position.set(x, 0, z);
            o.scale.set(1, 0.8 + 0.35 * b, 1);
          },
        }),
      );
    },
    { near: 0.5, far: 20 },
  );
  const straight: Site = { ...site, turn: (_x, _z, any) => Math.floor(any / square) * square };
  scatter(straight, 20, 5.6, () => T.block(k, 7 + rnd() * 2, 10 + rnd() * 22, 7 + rnd() * 2, rnd), {
    near: 1,
  });
  scatter(straight, 16, 3.2, () => T.block(k, 4, 4 + rnd() * 9, 4, rnd), { near: 0.5 });
  return {
    movers: beats,
    guests: [
      visit(site, 'seurat', (s) => {
        for (let i = 0; i < 14; i++)
          beside(s, 12 + i * 11, (i % 2 ? 1 : -1) * 9.3, () =>
            s.k.scaled(1.5, () => T.lady(s.k, rnd)),
          );
      }),
      visit(site, 'wave', (s) => {
        for (const [into, d, h] of [
          [40, -3, 15],
          [112, 3, 17],
        ])
          towards(s, into, d, () => s.k.at(0, h, 0, 0.5, () => T.barge(s.k, rnd)));
      }),
    ],
  };
}

const WALL = 14.75;

/** A lamp `high` metres over the floor. */
const lamp = (site: Site, into: number, d: number, high: number) => {
  const p = spot(site, into, d);
  return new THREE.Vector3(p.x, high, p.z);
};
/** The lamps over the pictures of a `gallery`. */
function shine(site: Site, from: number, to: number, step: number, sides: number[]) {
  const out: THREE.Vector3[] = [];
  for (let s = from; s <= to; s += step)
    for (const e of sides) out.push(lamp(site, s, e * 13, 6.5));
  return out;
}

/** Portraits along both walls of a hall, and columns between them. */
function gallery(
  site: Site,
  from: number,
  to: number,
  step: number,
  sides: (1 | -1)[] = [1, -1],
  columns = true,
) {
  const { k } = site;
  const eyes: Mover[] = [];
  let n = site.room.index;
  for (let s = from; s <= to; s += step)
    for (const e of sides) {
      const p = T.PORTRAITS[n++ % T.PORTRAITS.length];
      const big = 1.75;
      beside(site, s, e * WALL, () => k.at(0, 4, 0, 0, () => k.scaled(big, () => T.hang(k, p))));
      if (p.eyes) eyes.push(look(site, s, e * WALL, big, p.eyes));
      if (columns && s + step / 2 < to)
        beside(site, s + step / 2, e * 12.6, () => T.column(k, site.room.height));
    }
  return eyes;
}

/** The pupils of a portrait: they follow whoever goes by, and at midnight they roll. */
function look(
  site: Site,
  into: number,
  d: number,
  f: number,
  e: NonNullable<T.Hung['eyes']>,
  high = 4,
): Mover {
  const at = spot(site, into, d);
  const ry = at.yaw + (Math.sign(d) * Math.PI) / 2;
  const [right, front] = [
    new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry)),
    new THREE.Vector3(-Math.sin(ry), 0, -Math.cos(ry)),
  ];
  const mid = new THREE.Vector3(at.x, high + e.y * f, at.z)
    .addScaledVector(right, e.x * f)
    .addScaledVector(front, 0.22 * f);
  const to = new THREE.Vector3();
  return mover(
    (m) => {
      for (const s of [-1, 1]) {
        T.ball(m, e.r * 1.75, 0xf6f0e0, [s * e.gap, 0, 0.03], [1.25, 0.8, 0.3], 8);
        T.ball(m, e.r, 0x14100e, [s * e.gap, 0, -0.01], [1, 1, 0.4], 7);
      }
    },
    {
      pose(o, time, since, eye) {
        to.subVectors(eye, mid).normalize();
        const roll = since > 0 && since < 30 ? 1 : 0;
        const a = roll ? Math.cos(time * 5) : to.dot(right);
        const b = roll ? Math.sin(time * 5) : to.y;
        o.position.copy(mid).addScaledVector(right, a * e.r * f * 0.7);
        o.position.y += b * e.r * f * 0.35;
        o.rotation.set(0, ry, 0);
        o.scale.setScalar(f);
      },
    },
  );
}

/** A marble figure on a plinth, which at midnight begins to dance. */
function dancer(site: Site, into: number, d: number, kind: number, f = 1.6): Mover {
  const p = spot(site, into, d);
  beside(site, into, d, () => T.plinth(site.k, 1.2, 1.7));
  return mover((m) => m.scaled(f, () => T.statue(m, kind)), {
    pose(o, time, since) {
      const on = Math.min(1, Math.max(0, since / 3));
      const beat = time * Math.PI * 2.16;
      o.position.set(p.x, 1.2 + on * Math.abs(Math.sin(beat)) * 0.55, p.z);
      o.rotation.set(
        0,
        p.yaw + (Math.sign(d) * Math.PI) / 2 + on * Math.sin(beat * 0.5 + into) * 0.9,
        on * Math.sin(beat + into) * 0.16,
        'YXZ',
      );
    },
  });
}

function hall(site: Site): Scene {
  const { k, room } = site;
  // The race starts under velvet and gold.
  const line = spot(site, -room.from, 0);
  k.at(line.x, 4.62, line.z, line.yaw, () => T.pelmet(k, 14.6));
  const movers = gallery(site, 10, room.length - 12, 15.2);
  for (const s of [24, 70, 100])
    for (const e of [-1, 1]) beside(site, s, e * 10.6, () => T.bench(k));
  for (const [s, d] of [
    [46, 10.8],
    [92, -10.8],
  ])
    beside(site, s, d, () => k.scaled(1.25, () => T.guard(k)), 0.3);
  return {
    movers,
    guests: [],
    lamps: shine(site, 10, room.length - 12, 15.2, [1, -1]),
  };
}

function court(site: Site): Scene {
  const { k, room } = site;
  const movers = gallery(site, 9, room.length - 9, 13, [-1], false);
  // Stańczyk sits where the gallery bends: the only one here who isn't surprised.
  keep(site, 48, 13, 3);
  beside(site, 48, 13, () => k.scaled(2.7, () => T.stanczyk(k)), -0.35);
  for (const [s, d] of [
    [16, 11],
    [27, 11.5],
    [37, 12],
    [61, 12],
    [72, 11.5],
    [82, 11],
  ])
    beside(site, s, d, () => {
      T.plinth(k, 1);
      k.at(0, 1, 0, 0, () => T.vase(k, 2));
    });
  return {
    movers,
    guests: [],
    lamps: [
      ...shine(site, 9, room.length - 9, 13, [-1]),
      ...[16, 27, 37, 61, 72, 82].map((s) => lamp(site, s, 12, 4)),
      lamp(site, 48, 10, 5),
      lamp(site, 49, 13, 3),
    ],
  };
}

function sculpture(site: Site): Scene {
  const { k, room } = site;
  const movers: Mover[] = [];
  const lamps: THREE.Vector3[] = [];
  let i = 0;
  for (let s = 9; s < room.length - 6; s += 11.5)
    for (const e of [-1, 1]) {
      movers.push(dancer(site, s, e * 11.4, i++ % 5, i % 3 ? 1.7 : 2));
      lamps.push(lamp(site, s, e * 11, 5));
    }
  for (let s = 15; s < room.length - 6; s += 11.5)
    for (const e of [-1, 1]) beside(site, s, e * 12.8, () => k.scaled(1.4, () => T.armour(k)));
  return { movers, guests: [], lamps };
}

function attic(site: Site): Scene {
  const { k, rnd, room } = site;
  const paints = [0xd8352a, 0x2458b0, 0xf0c21c, 0x3f8f4a, 0xe8702a, 0x7a3f9a];
  const movers: Mover[] = [];
  const lamps: THREE.Vector3[] = [];
  for (let s = 8, i = 0; s < room.length - 5; s += 9.4, i++) {
    const e = i % 2 ? 1 : -1;
    // Great portraits, not quite finished, on easels; somebody already looks out of them.
    const p = T.PORTRAITS[(i * 3 + 1) % T.PORTRAITS.length];
    beside(site, s, e * 11.6, () => k.scaled(1.6, () => T.stand(k, p)));
    if (p.eyes) movers.push(look(site, s, e * 11.6, 1.6, p.eyes, 1.75));
    beside(site, s + 4.6, e * 10.6, () => T.paintTube(k, paints[i % 6]), rnd() * 0.8);
    beside(site, s, -e * 11.2, () => T.brushes(k, rnd, 1.5 + rnd() * 0.5));
    beside(site, s + 3.4, -e * 12.6, () => T.stack(k, rnd));
    beside(site, s - 2.6, -e * 10.4, () => T.pot(k, paints[(i + 3) % 6]));
    lamps.push(lamp(site, s, e * 10, 6), lamp(site, s + 1, -e * 10.5, 5));
    // A bare bulb on its cord.
    beside(site, s + 1, e * 9, () => k.at(0, 0, 0, 0, () => T.bulb(k, room.height, 8.4)));
  }
  return { movers, guests: [], lamps };
}

export const SCENES: Record<RoomId, (site: Site) => Scene> = {
  hall,
  starry,
  wave,
  court,
  seurat,
  grunwald,
  sculpture,
  klimt,
  scream,
  attic,
  leonardo,
  mondrian,
};
