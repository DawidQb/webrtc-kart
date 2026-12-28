import * as THREE from 'three';
import { MOST_STRAIN, strainOf } from '../game/renderer';
import { mulberry32 } from '../util/rng';
import { buildBalticScenery } from './baltic/scenery';
import { buildMaltaScenery } from './malta/scenery';
import { buildKielceScenery } from './kielce-scenery';
import { KIELCE } from './kielce-real/town';
import { buildNeonScenery } from './neon-scenery';
import { buildPaintingsScenery } from './paintings/scenery';
import { buildPigeonScenery } from './pigeons/scenery';
import { buildReefScenery } from './reef/scenery';
import { NEUKOELLN } from './neukoelln-real/town';
import { BOOST_PAD_HALF_WIDTH, BOOST_PAD_LENGTH, type Track, type World } from './track';
import type { TrackId } from './types';
import { buildTownScenery } from './real-town/scenery';
import { ZYWIEC } from './zywiec-real/town';
import { buildKielceHd } from './kielce-hd/scenery';
import { buildZywiecScenery } from './zywiec-scenery';

interface Living {
  /**
   * `passers`: the karts, for scenery that reacts to them. `world`: what takes part in the
   * race besides them, drawn as it is at race time `at`.
   */
  update(time: number, passers?: readonly Passer[], world?: World | null, at?: number): void;
  /** Sky, fog and light now, where they change during the race. */
  mood?(): Mood;
  /** Where birds have taken off since the last call (for their sound). */
  startled?(): Passer[];
  /** A picture of everything round about, to light and mirror from. */
  environment?: { map: THREE.Texture; intensity: number } | null;
}

type SceneryBuilder = (t: Track, group: THREE.Group, disposables: { dispose(): void }[]) => Living;

/**
 * Each track's surroundings. `ownGround`: the scenery shapes the ground next to the road;
 * `ownRoad`: it also draws the road itself, with its edges and barriers.
 */
const SCENERY: Record<TrackId, { build: SceneryBuilder; ownGround?: boolean; ownRoad?: boolean }> =
  {
    coastal: { build: (t, g, d) => buildCoastalScenery(t, g, d) },
    neon: { build: buildNeonScenery },
    zywiec: { build: buildZywiecScenery, ownGround: true },
    kielce: { build: buildKielceScenery, ownGround: true },
    'zywiec-real': {
      build: (t, g, d) => buildTownScenery(ZYWIEC, t, g, d),
      ownGround: true,
      ownRoad: true,
    },
    'kielce-real': {
      build: (t, g, d) => buildTownScenery(KIELCE, t, g, d),
      ownGround: true,
      ownRoad: true,
    },
    'neukoelln-real': {
      build: (t, g, d) => buildTownScenery(NEUKOELLN, t, g, d),
      ownGround: true,
      ownRoad: true,
    },
    pigeons: { build: buildPigeonScenery, ownGround: true },
    baltic: { build: buildBalticScenery, ownGround: true, ownRoad: true },
    malta: { build: buildMaltaScenery, ownGround: true, ownRoad: true },
    paintings: { build: buildPaintingsScenery, ownGround: true, ownRoad: true },
    reef: { build: buildReefScenery, ownGround: true, ownRoad: true },
    'kielce-hd': { build: buildKielceHd, ownGround: true, ownRoad: true },
  };

/** Sky, fog and light at one moment (colours, distances in metres, light intensities). */
export interface Mood {
  sky: number;
  skyTop: number;
  fog: number;
  fogNear: number;
  fogFar: number;
  sun: number;
  sunlight: number;
  skylight: number;
  /** Where the sun stands (towards it), if it moves. */
  dir?: [number, number, number];
}

/** Somebody on the track (x, z), whom living scenery may notice. */
export interface Passer {
  x: number;
  z: number;
  /** Its height, where it is known. */
  y?: number;
}

/** Procedural low-poly scenery for a track. Visual only: gameplay uses Track queries. */
export interface TrackView {
  group: THREE.Group;
  update(time: number, passers?: readonly Passer[], world?: World | null, at?: number): void;
  startled(): Passer[];
  /** Light that changes during the race (null: it stays as the theme has it). */
  mood(): Mood | null;
  dispose(): void;
}

export type Edge = (i: number) => [number, number, number];

export function color(hex: number): THREE.Color {
  return new THREE.Color(hex);
}

/**
 * Builds a closed strip between two edges sampled along the track (every `step` samples).
 * `colorAt` gives a per-segment colour (flat), for stripes.
 */
export function ribbon(
  t: Track,
  a: Edge,
  b: Edge,
  colorAt: (seg: number) => THREE.Color,
  step = 1,
  from = 0,
  to = t.n,
  closed = true,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  let v = 0;
  const last = closed ? to : to - step;
  for (let i = from; i < last; i += step) {
    const j = closed ? (i + step) % t.n : i + step;
    const c = colorAt(i);
    const quad = [a(i), b(i), a(j), b(j)];
    for (const p of quad) {
      pos.push(p[0], p[1], p[2]);
      col.push(c.r, c.g, c.b);
    }
    // Wind each quad so its face points up (horizontal strips are seen from above).
    const [p0, p1, p2] = quad;
    const ny = (p2[2] - p0[2]) * (p1[0] - p0[0]) - (p2[0] - p0[0]) * (p1[2] - p0[2]);
    if (ny >= 0) idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
    else idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    v += 4;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Point at sample i, lateral offset d, height offset h. */
export function edgeAt(t: Track, d: number, h = 0): Edge {
  return (i) => [t.px[i] + t.tz[i] * d, t.py[i] + h, t.pz[i] - t.tx[i] * d];
}

export const flat = (opts: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, ...opts });

/** The road as most tracks have it: flat colour, shoulders, curbs, centre dashes, barriers. */
function buildPlainRoad(t: Track, add: (mesh: THREE.Mesh) => THREE.Mesh): void {
  const th = t.def.theme;
  const hw = t.halfWidth;
  const wall = t.wallOffset;
  const roadColor = color(th.road);
  const offColor = color(th.offroad);

  // Road surface; cobblestone setts where the lap is paved (visual only).
  const paved = (i: number) => {
    const f = t.sAt(i) / t.length;
    return (t.def.paved ?? []).some(([a, b]) => f >= a && f < b);
  };
  const setts = th.setts
    ? th.setts.map(color)
    : [color(th.road).offsetHSL(0, 0, 0.03), color(th.road).offsetHSL(0.02, 0.04, -0.015)];
  add(
    new THREE.Mesh(
      ribbon(t, edgeAt(t, hw, 0.02), edgeAt(t, -hw, 0.02), (i) =>
        paved(i) ? setts[i % 2] : roadColor,
      ),
      flat(),
    ),
  );

  // Off-road shoulders.
  for (const side of [1, -1]) {
    add(
      new THREE.Mesh(
        ribbon(t, edgeAt(t, side * wall, 0.01), edgeAt(t, side * hw, 0.01), () => offColor),
        flat(),
      ),
    );
  }

  // Curbs on corners: alternating stripes every 2 samples.
  const curbA = color(th.curbA);
  const curbB = color(th.curbB);
  const tight = (i: number) => t.curvatureRadius(i, 6) < 70;
  for (const side of [1, -1]) {
    const runs = runsWhere(t.n, tight, 2);
    for (const [from, to] of runs) {
      const geo = ribbon(
        t,
        edgeAt(t, side * (hw + 0.9), 0.05),
        edgeAt(t, side * (hw - 0.1), 0.05),
        (i) => (Math.floor(i / 2) % 2 ? curbA : curbB),
        1,
        from,
        to,
        false,
      );
      add(new THREE.Mesh(geo, flat()));
    }
  }

  // Centre dashes.
  const dash = color(th.roadLine);
  const dashes = ribbon(t, edgeAt(t, 0.15, 0.03), edgeAt(t, -0.15, 0.03), () => dash, 1);
  // Keep only every other 3 m: rebuild index to skip segments.
  const di = dashes.getIndex()!;
  const keep: number[] = [];
  for (let q = 0; q < di.count / 6; q++)
    if (Math.floor(q / 3) % 2 === 0 && !paved(q)) {
      for (let k = 0; k < 6; k++) keep.push(di.getX(q * 6 + k));
    }
  dashes.setIndex(keep);
  add(new THREE.Mesh(dashes, flat()));

  // Barriers: low walls with alternating colours, double-sided.
  const barA = color(th.barrierA);
  const barB = color(th.barrierB);
  for (const side of [1, -1]) {
    const geo = ribbon(t, edgeAt(t, side * wall, 1.0), edgeAt(t, side * wall, -0.4), (i) =>
      Math.floor(i / 4) % 2 ? barA : barB,
    );
    const m = add(new THREE.Mesh(geo, flat({ side: THREE.DoubleSide })));
    m.castShadow = true;
  }
}

export function buildTrackView(t: Track, scene: THREE.Scene): TrackView {
  const th = t.def.theme;
  const group = new THREE.Group();
  group.name = `track-${t.def.id}`;
  const disposables: { dispose(): void }[] = [];
  const add = (mesh: THREE.Mesh, shadows = true) => {
    mesh.receiveShadow = shadows;
    group.add(mesh);
    disposables.push(mesh.geometry, mesh.material as THREE.Material);
    return mesh;
  };

  scene.background = th.skyTop ? skyGradient(th.sky, th.skyTop) : color(th.sky);
  if (scene.background instanceof THREE.Texture) disposables.push(scene.background);
  scene.fog = new THREE.Fog(th.fog, th.fogNear, th.fogFar);

  const hw = t.halfWidth;
  const wall = t.wallOffset;

  const scenery = SCENERY[t.def.id];

  const groundY = -0.3;
  if (scenery.ownGround) {
    // The scenery's ground meets the road itself.
  } else if (!t.hasBridge) {
    // Embankments from the barrier down to the ground (visible where the road is raised).
    const groundColor = color(th.ground);
    for (const side of [1, -1]) {
      const outer: Edge = (i) => {
        const spread = wall + 1.5 + Math.max(0, t.py[i] - groundY) * 2.2;
        const [x, , z] = edgeAt(t, side * spread)(i);
        return [x, groundY, z];
      };
      const geo =
        side > 0
          ? ribbon(t, outer, edgeAt(t, wall, 0.01), () => groundColor)
          : ribbon(t, edgeAt(t, -wall, 0.01), outer, () => groundColor);
      add(new THREE.Mesh(geo, flat()));
    }
  } else {
    buildViaduct(t, add, groundY);
  }

  if (!scenery.ownRoad) buildPlainRoad(t, add);

  // Start / finish line: checkered strip.
  {
    const cols = 14;
    const rows = 2;
    const size = (2 * hw) / cols;
    const geo = new THREE.PlaneGeometry(2 * hw, size * rows, cols, rows).toNonIndexed();
    const c = geo.getAttribute('position').count;
    const colors = new Float32Array(c * 3);
    for (let q = 0; q < c / 6; q++) {
      const black = (q % cols) % 2 === Math.floor(q / cols) % 2;
      for (let k = 0; k < 6; k++)
        colors.set(black ? [0.05, 0.05, 0.05] : [1, 1, 1], (q * 6 + k) * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const m = add(new THREE.Mesh(geo, flat()));
    const p = t.pointAt(0, 0);
    m.rotation.set(-Math.PI / 2, p.yaw, 0, 'YXZ');
    m.position.set(p.x, p.y + 0.04, p.z);
    // Start gantry.
    const postMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, flatShading: true });
    const bannerMat = new THREE.MeshStandardMaterial({ color: th.curbA, flatShading: true });
    disposables.push(postMat, bannerMat);
    for (const side of [1, -1]) {
      const q = t.pointAt(0, side * (hw + 1.2));
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6, 0.5), postMat);
      post.position.set(q.x, q.y + 3, q.z);
      post.castShadow = true;
      group.add(post);
      disposables.push(post.geometry);
    }
    const banner = new THREE.Mesh(new THREE.BoxGeometry(2 * hw + 3, 1.2, 0.3), bannerMat);
    banner.position.set(p.x, p.y + 6, p.z);
    banner.rotation.y = p.yaw;
    banner.castShadow = true;
    group.add(banner);
    disposables.push(banner.geometry);
  }

  // Ramps: wedges.
  const rampMat = new THREE.MeshStandardMaterial({ color: 0xffb300, flatShading: true });
  disposables.push(rampMat);
  for (const r of t.def.ramps) {
    const s0 = r.at * t.length;
    const p0 = t.pointAt(s0, r.offset);
    const p1 = t.pointAt(s0 + r.length, r.offset);
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(r.length, 0);
    shape.lineTo(r.length, r.height);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: r.halfWidth * 2, bevelEnabled: false });
    geo.translate(0, 0, -r.halfWidth);
    const m = new THREE.Mesh(geo, rampMat);
    // Local +x runs along the track.
    m.position.set(p0.x, p0.y + 0.02, p0.z);
    m.rotation.y = Math.atan2(-(p1.z - p0.z), p1.x - p0.x);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    disposables.push(geo);
  }

  // Boost pads: glowing plates with chevrons.
  const padMat = new THREE.MeshStandardMaterial({
    color: 0xff9800,
    emissive: 0xff6d00,
    emissiveIntensity: 0.6,
    flatShading: true,
  });
  const chevMat = new THREE.MeshStandardMaterial({
    color: 0xffff8d,
    emissive: 0xffff00,
    emissiveIntensity: 0.8,
  });
  disposables.push(padMat, chevMat);
  for (const b of t.def.boostPads) {
    const p = t.pointAt(b.at * t.length + BOOST_PAD_LENGTH / 2, b.offset);
    const pad = new THREE.Group();
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(BOOST_PAD_HALF_WIDTH * 2, 0.06, BOOST_PAD_LENGTH),
      padMat,
    );
    pad.add(plate);
    disposables.push(plate.geometry);
    for (let k = 0; k < 3; k++) {
      const chev = new THREE.Shape();
      chev.moveTo(-1.2, 0);
      chev.lineTo(0, 1);
      chev.lineTo(1.2, 0);
      chev.lineTo(1.2, -0.4);
      chev.lineTo(0, 0.6);
      chev.lineTo(-1.2, -0.4);
      chev.closePath();
      const g = new THREE.ShapeGeometry(chev);
      const m = new THREE.Mesh(g, chevMat);
      m.rotation.set(-Math.PI / 2, 0, Math.PI); // chevrons point along +z (forward)
      m.position.set(0, 0.04, (k - 1) * 1.5);
      pad.add(m);
      disposables.push(g);
    }
    pad.position.set(p.x, p.y + 0.03, p.z);
    pad.rotation.y = p.yaw;
    group.add(pad);
  }

  if (th.night) {
    // Glowing road edges and barrier top rails.
    const edgeMat = new THREE.MeshBasicMaterial({ color: th.curbA });
    const railMat = new THREE.MeshBasicMaterial({ color: th.barrierA, side: THREE.DoubleSide });
    disposables.push(edgeMat, railMat);
    const white = () => color(0xffffff);
    for (const side of [1, -1]) {
      const edge = new THREE.Mesh(
        ribbon(t, edgeAt(t, side * (hw + 0.1), 0.06), edgeAt(t, side * (hw - 0.3), 0.06), white),
        edgeMat,
      );
      const rail = new THREE.Mesh(
        ribbon(t, edgeAt(t, side * wall, 1.18), edgeAt(t, side * wall, 0.98), white),
        railMat,
      );
      group.add(edge, rail);
      disposables.push(edge.geometry, rail.geometry);
    }
  }

  const view = scenery.build(t, group, disposables);
  if (view.environment) {
    scene.environment = view.environment.map;
    scene.environmentIntensity = view.environment.intensity;
  }
  group.userData.pictures = disposables.filter((d) => d instanceof THREE.Texture);
  let shown: Mood | null = null;
  // Where the GPU can't keep up at all, only the karts and what they drop throw shadows: those of a
  // whole town take up to half of the time of a frame.
  let bare = false;
  const spare = () => {
    if (bare || strainOf(scene) < MOST_STRAIN) return;
    bare = true;
    group.traverse((o) => (o.castShadow = false));
  };

  scene.add(group);
  return {
    group,
    update(time, passers, world, at) {
      spare();
      view.update(time, passers, world, at);
      const mood = view.mood?.() ?? null;
      if (!mood || mood === shown) return;
      shown = mood;
      if (scene.background instanceof THREE.DataTexture) {
        paintSky(scene.background, mood.sky, mood.skyTop);
        scene.background.needsUpdate = true;
      }
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.setHex(mood.fog);
        scene.fog.near = mood.fogNear;
        scene.fog.far = mood.fogFar;
      }
    },
    mood: () => shown,
    startled: () => view.startled?.() ?? [],
    dispose() {
      scene.remove(group);
      if (view.environment) scene.environment = null;
      for (const d of disposables) d.dispose();
    },
  };
}

/** A vertical sky gradient: `horizon` up to the middle of the screen, then towards `top`. */
function skyGradient(horizon: number, top: number): THREE.DataTexture {
  const h = 64;
  const tex = new THREE.DataTexture(new Uint8Array(h * 4), 1, h);
  paintSky(tex, horizon, top);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function paintSky(tex: THREE.DataTexture, horizon: number, top: number): void {
  const data = tex.image.data as Uint8Array;
  const h = tex.image.height;
  const a = color(horizon);
  const b = color(top);
  const c = new THREE.Color();
  for (let y = 0; y < h; y++) {
    const t = Math.min(1, Math.max(0, (y / (h - 1) - 0.45) / 0.55));
    c.lerpColors(a, b, t * t * (3 - 2 * t));
    const { r, g, b: bl } = c.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
    data.set([r * 255, g * 255, bl * 255, 255], y * 4);
  }
}

/** Contiguous [from, to) index runs where `pred` holds, padded by `pad` samples. */
export function runsWhere(
  n: number,
  pred: (i: number) => boolean,
  pad: number,
): [number, number][] {
  const runs: [number, number][] = [];
  let start = -1;
  for (let i = 0; i <= n; i++) {
    const on = i < n && pred(i);
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      runs.push([Math.max(0, start - pad), Math.min(n - 1, i + pad)]);
      start = -1;
    }
  }
  return runs;
}

function buildCoastalScenery(
  t: Track,
  group: THREE.Group,
  disposables: { dispose(): void }[],
): { update(time: number): void } {
  const th = t.def.theme;
  const rnd = mulberry32(t.def.seed);

  // Ground (grass), beach and sea to the south of the start straight.
  const shoreZ = 45;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 800 + shoreZ),
    new THREE.MeshStandardMaterial({ color: th.ground, flatShading: true }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.32, (shoreZ - 800) / 2); // ends at the shore
  ground.receiveShadow = true;
  group.add(ground);

  const beach = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 60),
    new THREE.MeshStandardMaterial({ color: 0xf3dfa2, flatShading: true }),
  );
  beach.rotation.x = -Math.PI / 2;
  beach.position.set(0, -0.28, shoreZ + 10);
  beach.receiveShadow = true;
  group.add(beach);

  const seaGeo = new THREE.PlaneGeometry(1400, 700, 70, 35);
  const sea = new THREE.Mesh(
    seaGeo,
    new THREE.MeshStandardMaterial({
      color: 0x1e88e5,
      flatShading: true,
      roughness: 0.35,
      metalness: 0.1,
    }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -0.5, shoreZ + 30 + 350);
  group.add(sea);
  disposables.push(ground.geometry, beach.geometry, seaGeo);
  disposables.push(
    ground.material as THREE.Material,
    beach.material as THREE.Material,
    sea.material as THREE.Material,
  );
  const seaPos = seaGeo.getAttribute('position') as THREE.BufferAttribute;
  const seaBase = Float32Array.from(seaPos.array);

  // Trees: palms near the beach, round trees inland. Never inside the track corridor.
  const clear = (x: number, z: number) => {
    const c = t.pointAt(t.project(x, 0, z).s, 0);
    return Math.hypot(x - c.x, z - c.z) > t.wallOffset + 4;
  };
  const palms: THREE.Vector3[] = [];
  const trees: THREE.Vector3[] = [];
  let guard = 0;
  while ((palms.length < 45 || trees.length < 140) && guard++ < 20000) {
    const x = (rnd() * 2 - 1) * 380;
    const z = -360 + rnd() * (shoreZ + 25 + 360);
    if (!clear(x, z)) continue;
    if (z > shoreZ - 25) {
      if (palms.length < 45) palms.push(new THREE.Vector3(x, 0, z));
    } else if (trees.length < 140) {
      trees.push(new THREE.Vector3(x, 0, z));
    }
  }

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const instanced = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    places: THREE.Vector3[],
    place: (p: THREE.Vector3, k: number) => { y: number; scale: number; tilt?: number },
  ) => {
    const im = new THREE.InstancedMesh(geo, mat, places.length);
    places.forEach((p, k) => {
      const r = place(p, k);
      q.setFromEuler(new THREE.Euler(r.tilt ?? 0, rnd() * Math.PI * 2, 0));
      s.setScalar(r.scale);
      m4.compose(new THREE.Vector3(p.x, r.y, p.z), q, s);
      im.setMatrixAt(k, m4);
    });
    im.castShadow = true;
    group.add(im);
    disposables.push(geo, mat);
  };

  const scales = palms.map(() => 0.8 + rnd() * 0.5);
  instanced(
    new THREE.CylinderGeometry(0.18, 0.3, 6, 6).translate(0, 3, 0),
    new THREE.MeshStandardMaterial({ color: 0x8d6e63, flatShading: true }),
    palms,
    (_, k) => ({ y: -0.3, scale: scales[k], tilt: (rnd() - 0.5) * 0.25 }),
  );
  instanced(
    palmLeaves(),
    new THREE.MeshStandardMaterial({ color: 0x2e7d32, flatShading: true, side: THREE.DoubleSide }),
    palms,
    (_, k) => ({ y: -0.3 + 6 * scales[k], scale: scales[k] }),
  );

  const treeScales = trees.map(() => 0.8 + rnd() * 0.8);
  instanced(
    new THREE.CylinderGeometry(0.25, 0.35, 2.2, 6).translate(0, 1.1, 0),
    new THREE.MeshStandardMaterial({ color: 0x795548, flatShading: true }),
    trees,
    (_, k) => ({ y: -0.3, scale: treeScales[k] }),
  );
  instanced(
    new THREE.IcosahedronGeometry(1.8, 0).translate(0, 3.4, 0),
    new THREE.MeshStandardMaterial({ color: 0x388e3c, flatShading: true }),
    trees,
    (_, k) => ({ y: -0.3, scale: treeScales[k] }),
  );

  // Distant hills to the north.
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x558b2f, flatShading: true });
  disposables.push(hillMat);
  for (let k = 0; k < 9; k++) {
    const h = 40 + rnd() * 60;
    const geo = new THREE.ConeGeometry(60 + rnd() * 60, h, 7);
    const m = new THREE.Mesh(geo, hillMat);
    m.position.set(-450 + k * 110 + rnd() * 40, h / 2 - 1, -420 - rnd() * 80);
    group.add(m);
    disposables.push(geo);
  }

  return {
    update(time) {
      for (let k = 0; k < seaPos.count; k++) {
        const x = seaBase[k * 3];
        const y = seaBase[k * 3 + 1];
        seaPos.setZ(k, Math.sin(x * 0.05 + time * 1.2) * 0.25 + Math.cos(y * 0.07 + time) * 0.2);
      }
      seaPos.needsUpdate = true;
      sea.geometry.computeVertexNormals();
    },
  };
}

function palmLeaves(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 6; k++) {
    const leaf = new THREE.ConeGeometry(0.6, 4, 3);
    leaf.rotateZ(Math.PI / 2 + 0.5);
    leaf.translate(1.8, -0.6, 0);
    leaf.rotateY((k / 6) * Math.PI * 2);
    parts.push(leaf);
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/** Minimal merge for non-indexed geometries with position/normal only. */
function mergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const p of parts) {
    const g = p.index ? p.toNonIndexed() : p;
    pos.push(...(g.getAttribute('position').array as Float32Array));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}

/**
 * Raised road on a bridge track: vertical side walls down to the ground, except where the
 * road passes over another part of the track (there only a deck, so the underpass stays
 * open), a deck underside and pillars clear of the road below.
 */
function buildViaduct(t: Track, add: (m: THREE.Mesh) => THREE.Mesh, groundY: number): void {
  const wall = t.wallOffset;
  const deck = 1.6;
  const raised = (i: number) => t.py[i] > 0.15;
  const skirt = color(t.def.theme.barrierB);
  const mat = () => flat({ side: THREE.DoubleSide });
  for (const side of [1, -1]) {
    const top = edgeAt(t, side * wall, -0.4);
    const bottom: Edge = (i) => {
      const [x, , z] = top(i);
      return [x, t.overOtherRoad(i, x, z) ? t.py[i] - deck : groundY, z];
    };
    for (const [from, to] of runsWhere(t.n, raised, 1)) {
      add(
        new THREE.Mesh(
          ribbon(t, top, bottom, () => skirt, 1, from, to, false),
          mat(),
        ),
      );
    }
  }
  // Deck underside where the road is over the other road.
  const over = (i: number) => t.py[i] > 4 && t.overOtherRoad(i, t.px[i], t.pz[i], wall);
  for (const [from, to] of runsWhere(t.n, over, 2)) {
    add(
      new THREE.Mesh(
        ribbon(t, edgeAt(t, wall, -deck), edgeAt(t, -wall, -deck), () => skirt, 1, from, to, false),
        mat(),
      ),
    );
  }
  // Pillars every 9 m under the raised road, never inside the corridor below.
  const pillarGeo = new THREE.BoxGeometry(1.4, 1, 1.4);
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x3a3f5c, flatShading: true });
  const pillars: THREE.Matrix4[] = [];
  for (let i = 0; i < t.n; i += 9) {
    if (t.py[i] < 2) continue;
    for (const side of [1, -1]) {
      const [x, y, z] = edgeAt(t, side * (wall - 0.8), -deck)(i);
      if (t.overOtherRoad(i, x, z, 1.5)) continue;
      const h = y - groundY;
      pillars.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(x, groundY + h / 2, z),
          new THREE.Quaternion(),
          new THREE.Vector3(1, h, 1),
        ),
      );
    }
  }
  const im = new THREE.InstancedMesh(pillarGeo, pillarMat, pillars.length);
  pillars.forEach((m, k) => im.setMatrixAt(k, m));
  im.castShadow = true;
  add(im);
}
