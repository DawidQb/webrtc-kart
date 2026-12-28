import * as THREE from 'three';
import { Kit } from '../kit';
import type { Track, World } from '../track';
import type { Mood, Passer } from '../track-mesh';
import { horizon, paint, palette, SUN, type Palette } from './brush';
import { buildShell, lifted, LOW, nearRoad } from './build';
import { Night, SCREAM } from './night';
import { GATE, inside, roomsOf, type Room, type RoomId } from './rooms';
import { SCENES, type Mover } from './scenes';
import { clockFace, frame } from './things';

type Disposable = { dispose(): void };

/** The light the karts are seen in, room by room: sun, its strength, the sky's strength. */
const LIGHT: Record<RoomId, [number, number, number]> = {
  hall: [0xffdcb0, 1.5, 0.95],
  court: [0xffdcb0, 1.5, 0.95],
  sculpture: [0xd4dcff, 1.6, 1],
  attic: [0xffdcae, 1.6, 1],
  starry: [0xaecbff, 1.7, 1.2],
  wave: [0xfff0d4, 2.4, 1.5],
  seurat: [0xfff2d0, 2.9, 1.6],
  grunwald: [0xffdca4, 2.1, 1],
  klimt: [0xffd984, 2.6, 1.35],
  scream: [0xffa860, 2.3, 1.1],
  leonardo: [0xffe6b8, 2.3, 1.5],
  mondrian: [0xffffff, 2.6, 1.7],
};

/** The canvas in a frame: hardly there, until a kart breaks through and it ripples. */
function canvas(share: Palette): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...share, uHit: { value: new THREE.Vector3(0, 0, -99) } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`,
    fragmentShader: /* glsl */ `
uniform float uTime;
uniform vec3 uHit;
varying vec2 vAt;
void main() {
  float t = uTime - uHit.z;
  float r = length(vAt - uHit.xy);
  float a = 0.;
  if (t > 0. && t < 1.6) {
    float w = r - t * 11.;
    a = exp(-w * w * .7) * (1. - t / 1.6) * .75;
    a += exp(-(w + 2.6) * (w + 2.6) * 1.6) * (1. - t / 1.6) * .4;
  }
  // A sheen that wanders over the varnish.
  float s = vAt.x * .35 + vAt.y * .5 - uTime * .9;
  a += .1 * smoothstep(.965, 1., sin(s));
  vec2 edge = abs(vAt / vec2(${GATE.half.toFixed(2)}, ${(GATE.height / 2).toFixed(2)}) - vec2(0., 1.));
  a += .22 * smoothstep(.93, 1., max(edge.x, edge.y));
  gl_FragColor = vec4(1., .95, .8, min(a, .85));
}`,
  });
}

interface Shown {
  room: Room;
  group: THREE.Group;
  guests: THREE.Object3D[];
  movers: { mover: Mover; mesh: THREE.Mesh }[];
}

export function buildPaintingsScenery(t: Track, group: THREE.Group, disposables: Disposable[]) {
  const own = new Night(t);
  const rooms = roomsOf(t);
  const share = palette();
  const near = nearRoad(t);
  const shown: Shown[] = rooms.map((room) => {
    const g = new THREE.Group();
    g.name = room.id;
    const shell = buildShell(t, room, near);
    const { site } = shell;
    const scene = SCENES[room.id](site);
    const at = t.pointAt(room.from + SCREAM.into, SCREAM.d);
    const own = paint(share, room, {
      low: LOW[room.id] ?? 0,
      lamps: scene.lamps,
      figure: [at.x, at.z],
    });
    const others = new Map<RoomId, THREE.ShaderMaterial>();
    const by = (manner?: RoomId) => {
      if (!manner || manner === room.id) return own;
      const known = others.get(manner);
      if (known) return known;
      const m = paint(share, room, { manner });
      others.set(manner, m);
      return m;
    };
    const swell = room.id === 'wave';
    const add = (name: string, geo: THREE.BufferGeometry) => {
      if (swell && name !== 'walls') lifted(t, room, geo);
      const m = new THREE.Mesh(geo, own);
      m.name = name;
      g.add(m);
      return m;
    };
    add('ground', shell.ground);
    add('walls', shell.walls).frustumCulled = false;
    add('road', shell.road);
    const lines = (geo: THREE.BufferGeometry, hex: number) => {
      const edges = new THREE.EdgesGeometry(geo, 32);
      const l = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: hex }));
      l.name = 'ink';
      return l;
    };
    const guests: THREE.Object3D[] = [];
    const things = site.k.empty ? null : site.k.build(own);
    if (things) {
      things.name = 'things';
      g.add(things);
      if (swell) things.traverse((o) => lifted(t, room, (o as THREE.Mesh).geometry));
      // Ink does not go with the swell: only what stands still gets it.
      if (scene.outline !== undefined && !swell) g.add(lines(things.geometry, scene.outline));
    }
    for (const v of scene.guests) {
      if (v.k.empty) continue;
      const m = v.k.build(by(v.manner));
      m.name = `guests-${v.manner}`;
      if (swell) m.traverse((o) => lifted(t, room, (o as THREE.Mesh).geometry));
      guests.push(m);
      g.add(m);
    }
    const movers = scene.movers.map((mover) => {
      const mesh = mover.k.build(by(mover.manner));
      mesh.name = mover.guest ? 'guest' : 'mover';
      if (scene.outline !== undefined && !mover.manner)
        mesh.add(lines(mesh.geometry, scene.outline));
      if (mover.guest) guests.push(mesh);
      g.add(mesh);
      return { mover, mesh };
    });
    group.add(g);
    return { room, group: g, guests, movers };
  });

  // The frames, each between two rooms; and the canvas in them.
  const open: Room = {
    ...rooms[0],
    gates: [
      [0, 0, 1],
      [0, 0, 1],
    ],
  };
  const gilt = paint(share, open);
  const gates = rooms.map((room) => {
    const k = new Kit(true);
    const p = t.pointAt(room.from);
    k.at(p.x, p.y, p.z, p.yaw, () => frame(k, GATE.half * 2, GATE.height));
    const m = k.build(gilt);
    m.name = 'frame';
    const c = new THREE.Mesh(
      new THREE.PlaneGeometry(GATE.half * 2, GATE.height).translate(0, GATE.height / 2, 0),
      canvas(share),
    );
    c.position.set(p.x, p.y, p.z);
    c.rotation.y = p.yaw;
    c.name = 'canvas';
    group.add(m, c);
    return { m, c, p, plane: room.gates[0] };
  });

  // The great clock over the first frame, seen all the way from the start line.
  const clock = new THREE.Group();
  {
    const k = new Kit(true);
    clockFace(k, 1.75);
    const face = k.build(gilt);
    const p = t.pointAt(rooms[0].to - 0.8);
    clock.position.set(p.x, 14.6, p.z);
    clock.rotation.y = p.yaw;
    clock.add(face);
    for (const [w, l] of [
      [0.16, 0.95],
      [0.1, 1.45],
    ]) {
      k.box(w, l, 0.08, 0x1c1814, 0, -0.15, -0.42);
      clock.add(k.build(gilt));
    }
    clock.name = 'clock';
    group.add(clock);
  }
  const [, hours, minutes] = clock.children;

  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.geometry) return;
    m.castShadow = m.isMesh && !['walls', 'ground', 'canvas', 'road'].includes(m.name);
    m.receiveShadow = m.isMesh;
    disposables.push(m.geometry, ...[m.material].flat());
  });

  // Where the camera is: known from the last frame it was drawn in.
  const eye = new THREE.Vector3(NaN, 0, 0);
  for (const s of shown)
    s.group.getObjectByName('walls')!.onBeforeRender = (_r, _s, camera) => {
      eye.setFromMatrixPosition(camera.matrixWorld);
    };
  let here = 0;
  const find = (x: number, z: number) => {
    const n = rooms.length;
    // Most often it is where it was, or next door.
    for (let i = 0; i < n; i++) {
      const j = (here + (i % 2 ? (i + 1) / 2 : n - i / 2)) % n;
      if (inside(rooms[j], x, z, -0.01)) return j;
    }
    return here;
  };

  // By day and at midnight. The sky is painted on the walls: the colour behind them only shows in
  // a hairline between two of them, so it is that of the picture's horizon.
  const moods = [false, true].map((midnight) =>
    rooms.map((r): Mood => {
      const [sun, sunlight, skylight] = LIGHT[r.id];
      const { fog, fogNear, fogFar } = t.def.theme;
      const sky = horizon(r.id, midnight);
      return { sky, skyTop: sky, fog, fogNear, fogFar, sun, sunlight, skylight, dir: SUN[r.id] };
    }),
  );
  const sides: number[][] = [];

  const update = (
    time: number,
    passers?: readonly Passer[],
    world?: World | null,
    when?: number,
  ): void => {
    const night = world instanceof Night ? world : own;
    const now = night === own ? time : (when ?? night.time);
    const since = night.since(now);
    share.uTime.value = now;
    share.uMid.value = night.mixed(now);
    share.uSwell.value = night.swellHeight(now);
    if (Number.isNaN(eye.x)) {
      const p = passers?.[0] ?? t.pointAt(0);
      here = find(p.x, p.z);
    } else here = find(eye.x, eye.z);

    const n = rooms.length;
    shown.forEach((s, i) => {
      const away = Math.min((i - here + n) % n, (here - i + n) % n);
      s.group.visible = away <= 2;
      if (!s.group.visible) return;
      for (const g of s.guests) g.visible = since > 0;
      for (const { mover, mesh } of s.movers) if (mesh.visible) mover.pose(mesh, now, since, eye);
    });
    gates.forEach(({ m, c, p, plane }, i) => {
      const away = Math.min((i - here + n) % n, (here - i + n) % n);
      m.visible = c.visible = away <= 2;
      // Has somebody just broken through?
      passers?.forEach((q, j) => {
        const side = plane[0] * q.x + plane[1] * q.z + plane[2];
        const row = (sides[j] ??= []);
        const before = row[i];
        row[i] = side;
        if (before === undefined || before > 0 === side > 0 || Math.abs(side - before) > 4) return;
        const u = (q.x - p.x) * Math.cos(p.yaw) - (q.z - p.z) * Math.sin(p.yaw);
        if (Math.abs(u) < GATE.half)
          ((c.material as THREE.ShaderMaterial).uniforms.uHit.value as THREE.Vector3).set(
            u,
            1,
            now,
          );
      });
    });
    clock.visible = here <= 1 || here >= n - 1;
    const min = night.minutes(now);
    // It is seen from the front: clockwise is to the left in its own frame.
    minutes.rotation.z = (min / 60) * Math.PI * 2;
    hours.rotation.z = (min / 720) * Math.PI * 2;
  };
  update(0);
  return { update, mood: () => moods[share.uMid.value > 0.5 ? 1 : 0][here] };
}
