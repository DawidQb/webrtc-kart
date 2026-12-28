import * as THREE from 'three';
import { empty } from '../../util/memory';
import { TREE_KINDS, type TreeKind } from '../real-town/map';
import { canvas, paint } from '../real-town/textures';
import { SPECIES, TILE, treePictures, type Foliage } from '../real-town/trees';
import { mulberry32 } from '../../util/rng';
import type { KielceAssets } from './assets';
import { MATERIALS } from './names';

/** Which spray of the photographed ones each tree carries (see build.py: 4 × 2 pictures). */
const SPRAY: Record<TreeKind, number> = {
  lime: 0,
  broadleaf: 1,
  park: 2,
  birch: 3,
  riverside: 4,
  conifer: 5,
};
const [COLS, ROWS] = [4, 2];
const spot = (kind: TreeKind) => [SPRAY[kind] % COLS, Math.floor(SPRAY[kind] / COLS)] as const;

interface Parts {
  pos: number[];
  nor: number[];
  uv: number[];
  col: number[];
  /** The middle of a spray, and where the corner is from it. */
  heart: number[];
  corner: number[];
  /** 1 on bark, 0 on leaves. */
  bark: number[];
  idx: number[];
}

/** A tapering, bending limb; sizes in metres on a tree of the species' usual size. */
function limb(p: Parts, line: THREE.Vector3[], r0: number, r1: number, n: number): void {
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  const base = p.pos.length / 3;
  let run = 0;
  line.forEach((c, i) => {
    const d = line[Math.min(line.length - 1, i + 1)].clone().sub(line[Math.max(0, i - 1)]);
    d.normalize();
    side.set(0, 0, 1).cross(d);
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);
    side.normalize();
    up.copy(d).cross(side);
    if (i) run += c.distanceTo(line[i - 1]);
    const r = r0 + ((r1 - r0) * i) / (line.length - 1);
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * Math.PI * 2;
      const v = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      const q = c.clone().addScaledVector(v, r);
      p.pos.push(q.x, q.y, q.z);
      p.heart.push(q.x, q.y, q.z);
      p.corner.push(0, 0);
      p.nor.push(v.x, v.y, v.z);
      p.uv.push((k / n) * Math.max(1, Math.round(r0 * 6)), run);
      p.col.push(1, 1, 1);
      p.bark.push(1);
    }
  });
  for (let i = 0; i + 1 < line.length; i++)
    for (let k = 0; k < n; k++) {
      const a = base + i * (n + 1) + k;
      p.idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
    }
}

const parts = (): Parts => ({
  pos: [],
  nor: [],
  uv: [],
  col: [],
  heart: [],
  corner: [],
  bark: [],
  idx: [],
});

type Tail = [
  c: THREE.Vector3,
  right: THREE.Vector3,
  up: THREE.Vector3,
  n: THREE.Vector3,
  shade: number,
  /** How it is turned towards the camera; null: it stays as it is. */
  turn: number | null,
];

/** A photographed spray of leaves round c. */
function spray(p: Parts, kind: TreeKind, ...[c, right, up, n, shade, turn]: Tail): void {
  const [tx, ty] = spot(kind);
  const b = p.pos.length / 3;
  const r = right.length();
  for (const [i, j] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    const q = c.clone().addScaledVector(right, i).addScaledVector(up, j);
    p.pos.push(q.x, q.y, q.z);
    p.nor.push(n.x, n.y, n.z);
    p.uv.push((tx + 0.5 + i * 0.49) / COLS, (ty + 0.5 - j * 0.49) / ROWS);
    p.col.push(shade, shade, shade);
    p.bark.push(0);
    if (turn === null) {
      p.heart.push(q.x, q.y, q.z);
      p.corner.push(0, 0);
    } else {
      p.heart.push(c.x, c.y, c.z);
      const [x, y] = [i * r, j * r];
      p.corner.push(
        x * Math.cos(turn) - y * Math.sin(turn),
        x * Math.sin(turn) + y * Math.cos(turn),
      );
    }
  }
  p.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
}

/** A whole tree of unit height and width: trunk, limbs, and hundreds of photographed sprays. */
function hdTree(kind: TreeKind): THREE.BufferGeometry {
  const s = SPECIES[kind];
  const rnd = mulberry32(177 + TREE_KINDS.indexOf(kind));
  const p = parts();
  const [H, W] = [s.height, s.width];
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const card = (...a: Tail) => spray(p, kind, ...a);

  if (s.conifer) {
    limb(p, [v(0, 0, 0), v(0.05, H * 0.5, 0), v(0, H * 0.97, 0)], 0.24, 0.03, 9);
    // Whorls of branches, each a photographed twig drooping a little.
    const tiers = 34;
    for (let k = 0; k < tiers; k++) {
      const h = (k + 0.4) / tiers;
      const y = H * (s.from + h * (1 - s.from));
      const reach = Math.max(0.35, s.crown(h) * 0.5 * W * 1.12);
      const m = k > 26 ? 5 : 8;
      for (let q = 0; q < m; q++) {
        const a = ((q + (k % 2) / 2 + rnd() * 0.35) / m) * Math.PI * 2;
        const out = v(Math.cos(a), 0, Math.sin(a));
        const len = reach * (0.8 + rnd() * 0.35);
        const tilt = 0.55 - h * 0.7 + rnd() * 0.25;
        const along = out.clone().setY(-tilt).normalize();
        const side = v(-Math.sin(a), 0, Math.cos(a))
          .addScaledVector(v(0, 1, 0), (rnd() - 0.5) * 0.5)
          .normalize();
        card(
          v(0, y, 0).addScaledVector(along, len / 2),
          side.multiplyScalar(len * 0.42),
          along.multiplyScalar(len / 2),
          out.clone().setY(0.8).normalize(),
          0.62 + h * 0.5,
          null,
        );
      }
    }
    for (const a of [0, Math.PI / 2])
      card(
        v(0, H * 0.965, 0),
        v(Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35),
        v(0, H * 0.05, 0),
        v(0, 1, 0),
        1.1,
        null,
      );
  } else {
    const bole = H * (s.from + 0.1);
    const thick = 0.012 * H + 0.05;
    limb(p, [v(0, 0, 0), v(0.06, bole * 0.5, 0.03), v(0, bole, 0)], thick, thick * 0.72, 10);
    // A few limbs into the crown.
    const limbs = 7;
    for (let k = 0; k < limbs; k++) {
      const a = (k / limbs) * Math.PI * 2 + rnd() * 0.7;
      const h = 0.3 + (k % 3) * 0.22 + rnd() * 0.12;
      const r = s.crown(h) * 0.5 * W * 0.68;
      const foot = v(0, bole * (0.72 + 0.28 * (k / limbs)), 0);
      const tip = v(Math.cos(a) * r, H * (s.from + h * (1 - s.from)), Math.sin(a) * r);
      const mid = foot.clone().lerp(tip, 0.5);
      mid.x *= 0.75;
      mid.z *= 0.75;
      limb(p, [foot, mid, tip], thick * 0.45, 0.03, 6);
    }
    const mid = H * (s.from + (1 - s.from) * 0.48);
    // As many sprays as cover the crown with a little sky between them.
    const size = kind === 'park' ? 0.82 : kind === 'birch' || kind === 'riverside' ? 0.6 : 0.66;
    const area = Math.PI * W * H * (1 - s.from) * 0.8;
    const N = Math.round((area / (size * size * 4)) * 2.9);
    const clumps = Array.from({ length: 26 }, () => rnd());
    for (let k = 0; k < N; k++) {
      const inner = k < N * 0.2;
      const w = 1 - (2 * (k + 0.5)) / N;
      const a = k * 2.399963 + rnd() * 0.5;
      // Crowns are made of clumps, with dark gaps between them.
      const lump = clumps[(Math.floor((a % 6.283) * 1.2) + Math.floor((w + 1) * 5) * 7) % 26];
      const f = inner ? 0.3 + rnd() * 0.3 : 0.7 + lump * 0.26 + rnd() * 0.08;
      const hy = inner ? rnd() * 1.1 - 0.55 : w;
      const h = 0.5 + hy * 0.47 * (inner ? 1 : 0.86 + lump * 0.14);
      const rad = s.crown(h) * 0.5 * W * f;
      const c = v(Math.cos(a) * rad, H * (s.from + h * (1 - s.from)), Math.sin(a) * rad);
      const n = v(c.x, (c.y - mid) * 0.8, c.z).normalize();
      n.add(v(rnd() - 0.5, rnd() - 0.2, rnd() - 0.5).multiplyScalar(0.35)).normalize();
      const r = size * (0.75 + rnd() * 0.45);
      const shade = inner ? 0.6 : 0.8 + lump * 0.25 + 0.25 * Math.max(0, h);
      card(c, v(r, 0, 0), v(0, r, 0), n, shade, rnd() * 6.283);
    }
  }
  return unitSize(p, W, H);
}

/** A shrub of unit height and width, leaves down to the ground. */
export function shrub(): THREE.BufferGeometry {
  const p = parts();
  const rnd = mulberry32(719);
  const N = 46;
  for (let k = 0; k < N; k++) {
    const h = (k + 0.5) / N;
    const a = k * 2.399963;
    const f = 0.62 + rnd() * 0.38;
    const r = Math.sqrt(1 - (h * 0.95) ** 2) * 0.42 * f;
    const c = new THREE.Vector3(Math.cos(a) * r, 0.08 + h * 0.8 * (0.8 + f * 0.2), Math.sin(a) * r);
    const n = new THREE.Vector3(c.x, c.y * 0.7, c.z).normalize();
    const size = 0.17 + rnd() * 0.08;
    const right = new THREE.Vector3(size, 0, 0);
    const up = new THREE.Vector3(0, size, 0);
    spray(p, 'lime', c, right, up, n, 0.55 + h * 0.55, rnd() * 6.283);
  }
  return unitSize(p, 1, 1);
}

/** To unit size: the town scales each tree to its own. */
function unitSize(p: Parts, W: number, H: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const unit = (a: number[]) => a.map((x, i) => (i % 3 === 1 ? x / H : x / W));
  g.setAttribute('position', new THREE.Float32BufferAttribute(unit(p.pos), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(p.col, 3));
  g.setAttribute('heart', new THREE.Float32BufferAttribute(unit(p.heart), 3));
  g.setAttribute(
    'corner',
    new THREE.Float32BufferAttribute(
      p.corner.map((x) => x / W),
      2,
    ),
  );
  g.setAttribute('bark', new THREE.Float32BufferAttribute(p.bark, 1));
  g.setIndex(p.idx);
  return g;
}

/** Light goes through leaves and from leaf to leaf: even deep in the shade they are never black. */
const GLOW = '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= 1.6;';
/** The shade of one bunch on the next is softer than a wall's. */
const SHADE = THREE.ShaderChunk.lights_fragment_begin.replace(
  /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getSunShadow\(.*?\)) : 1\.0;/,
  'directLight.color *= receiveShadow ? mix(0.4, 1.0, $1) : 1.0;',
);
/** They are lit from behind, too. */
const SOFT = THREE.ShaderChunk.lights_lambert_pars_fragment.replace(
  /float dotNL = saturate\( dot\( geometryNormal, directLight\.direction \) \);/,
  'float dotNL = saturate(dot(geometryNormal, directLight.direction) * 0.75 + 0.25);',
);

/** Trees with photographed leaves and bark. */
export function hdFoliage(assets: KielceAssets | null, colours: THREE.Texture): Foliage {
  const map = assets
    ? new THREE.Texture(assets.leaves)
    : new THREE.DataTexture(new Uint8Array([80, 110, 60, 255]), 1, 1);
  // (Pictures from the pack start at their top.)
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  const leaves = new THREE.MeshLambertMaterial({
    map,
    vertexColors: true,
    alphaTest: assets ? 0.42 : 0,
    side: THREE.DoubleSide,
  });
  leaves.onBeforeCompile = (s) => {
    s.uniforms.matColour = { value: colours };
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec3 heart;
attribute vec2 corner;
attribute float bark;
varying float vBark;
varying vec2 vRound;`,
      )
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvBark = bark;\nvRound = uv;')
      .replace(
        '#include <project_vertex>',
        `transformed = heart;
#include <project_vertex>
mvPosition.xy += corner * length(instanceMatrix[0].xyz);
// Each spray is round, too, and runs over into its neighbours.
vNormal = normalize(normalize(vNormal) + vec3(corner / (length(corner) + 1e-5), 0.0) * 0.5 * (1.0 - bark));
gl_Position = projectionMatrix * mvPosition;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform mediump sampler2DArray matColour;
varying float vBark;
varying vec2 vRound;`,
      )
      .replace(
        '#include <map_fragment>',
        `if (vBark > 0.5) diffuseColor.rgb *= texture(matColour, vec3(vRound.x, -vRound.y, ${MATERIALS.indexOf('bark').toFixed(1)})).rgb * 1.5;
else {
  vec4 leaf = texture2D(map, vMapUv);
  float lod = log2(max(length(dFdx(vMapUv)), length(dFdy(vMapUv))) * 1024.0);
  // (Mipmaps thin the leaves out: keep the crown as full as it is close by.)
  leaf.a *= 1.0 + 0.3 * clamp(lod, 0.0, 4.0);
  // (Filmic tones make greens louder than they are.)
  leaf.rgb = mix(vec3(dot(leaf.rgb, vec3(0.3, 0.6, 0.1))), leaf.rgb, 0.8);
  diffuseColor *= leaf;
}`,
      )
      .replace('#include <lights_lambert_pars_fragment>', SOFT)
      .replace('#include <aomap_fragment>', GLOW)
      .replace('#include <lights_fragment_begin>', SHADE)
      .replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal = normalize(vNormal);',
      );
  };
  // For further off, pictures of the same trees.
  const names = [...TREE_KINDS];
  const wholes = names.map((k) => (assets ? wholeTree(assets.leaves, k) : []));
  const drawn = (turned: boolean) => {
    // (Which way the leaves are turned doesn't take as fine a picture, nor does a phone.)
    const scale = (turned ? 0.5 : 1) * (assets?.light ? 0.5 : 1);
    const t = paint(
      TILE * names.length * scale,
      TILE * 2 * scale,
      (c) => {
        c.scale(scale, scale);
        wholes.forEach((tree, i) => {
          // (Nothing of it may show on the tree beside it.)
          c.save();
          c.beginPath();
          c.rect(i * TILE + 2, 0, TILE - 4, TILE * 2);
          c.clip();
          c.translate(i * TILE, 0);
          for (const draw of tree) draw(c, turned);
          c.restore();
        });
      },
      { repeat: false, fallback: turned ? 0x8080ff : 0x3f6230 },
    );
    if (turned) t.colorSpace = THREE.NoColorSpace;
    return assets ? fillGaps(t, TILE * scale) : t;
  };
  const [atlas, turns] = [false, true].map(drawn);
  const far = treePictures(atlas);
  const patch = far.onBeforeCompile;
  far.onBeforeCompile = (s, r) => {
    patch(s, r);
    s.uniforms.turns = { value: turns };
    // Three pictures cross in each tree, and light shows where. One that turns to the camera does
    // as well; every other tree has it the other way round.
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vFlip;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec3 trunk = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
vec2 toEye = normalize(cameraPosition.xz - trunk.xz);
vec3 aside = vec3(toEye.y, 0.0, -toEye.x) * (abs(position.z) < 0.01 ? position.x * ${FRAME[0].toFixed(2)} : 0.0);
transformed.y *= ${FRAME[1].toFixed(2)};
transformed.xz = (transpose(mat3(instanceMatrix)) * aside).xz / length(instanceMatrix[0].xyz);
vFlip = fract(trunk.x * 0.37 + trunk.z * 0.61) < 0.5 ? 1.0 : -1.0;
if (vFlip < 0.0) vMapUv.x = (2.0 * picture + 1.0) / ${names.length.toFixed(1)} - vMapUv.x;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vFlip;\nuniform sampler2D turns;',
      )
      // Each spray is turned the way it is on the tree.
      .replace(
        'normal = normalize(right * q.x + up * q.y + cross(right, up) * 0.75);',
        `vec3 way = texture2D(turns, vMapUv).xyz * 2.0 - 1.0;
normal = normalize(right * way.x * vFlip + up * way.y + cross(right, up) * way.z);`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.8) * ${BRIGHTEST.toFixed(2)};`,
      )
      .replace('#include <lights_lambert_pars_fragment>', SOFT)
      .replace('#include <aomap_fragment>', GLOW)
      .replace('#include <lights_fragment_begin>', SHADE);
  };
  return {
    tree: hdTree,
    leaves,
    far,
    textures: [map, atlas, turns],
    near: 60,
    cell: 70,
    until: 105,
    apart: true,
  };
}

/** Colour under the see-through parts of a drawn picture: they would be black, and show at edges. */
function fillGaps(t: THREE.Texture, tile: number): THREE.Texture {
  const el = t.image as HTMLCanvasElement;
  const c = el.getContext('2d')!;
  const [w, h] = [el.width, el.height];
  const from = c.getImageData(0, 0, w, h).data;
  empty(el);
  const data = new Uint8Array(from.length);
  const n = w / tile;
  for (let i = 0; i < n; i++) {
    const sum = [0, 0, 0, 1];
    const each = (f: (k: number, to: number) => void) => {
      for (let y = 0; y < h; y++)
        for (let x = i * tile; x < (i + 1) * tile; x++)
          f((y * w + x) * 4, ((h - 1 - y) * w + x) * 4);
    };
    each((k) => {
      if (from[k + 3] < 200) return;
      for (let q = 0; q < 3; q++) sum[q] += from[k + q];
      sum[3]++;
    });
    each((k, to) => {
      const a = from[k + 3];
      for (let q = 0; q < 3; q++) data[to + q] = a < 40 ? sum[q] / sum[3] : from[k + q];
      data[to + 3] = a;
    });
  }
  const o = new THREE.DataTexture(data, w, h);
  o.colorSpace = t.colorSpace;
  o.magFilter = THREE.LinearFilter;
  o.minFilter = THREE.LinearMipmapLinearFilter;
  o.generateMipmaps = true;
  o.anisotropy = t.anisotropy;
  o.needsUpdate = true;
  return o;
}

/** How wide and high a picture is, in widths and heights of its tree (twigs reach out of those). */
const FRAME = [1.34, 1.06];
/** The brightest a spray gets; pictures can't be lighter than their paint. */
const BRIGHTEST = 1.25;

/** Paints one spray or a piece of bark: its colours, or which way it is turned. */
type Stroke = (c: CanvasRenderingContext2D, turned: boolean) => void;

/** What the whole tree is painted of for further off, from the side, back to front. */
function wholeTree(sprays: ImageBitmap, kind: TreeKind): Stroke[] {
  const { width: W, height: H, conifer, trunk } = SPECIES[kind];
  const g = hdTree(kind);
  const [heart, corner, colour, normal, bark] = ['heart', 'corner', 'color', 'normal', 'bark'].map(
    (name) => g.getAttribute(name),
  );
  const at = (i: number) => {
    // (Sprays turn to the camera, so they are as high as they are wide.)
    const [x, y] = [heart.getX(i) + corner.getX(i), heart.getY(i) + (corner.getY(i) * W) / H];
    return [TILE * (0.5 + (0.94 * x) / FRAME[0]), TILE * 2 * (1 - y / FRAME[1])];
  };
  const turn = (i: number) =>
    `rgb(${[normal.getX(i), normal.getY(i), normal.getZ(i)].map((v) => Math.round(v * 127 + 128))})`;
  const [tx, ty] = spot(kind);
  const SIZE = conifer ? 256 : 128;
  /** The spray under a wash of a colour. */
  const wash = (cv: ReturnType<typeof canvas>, colour: string) => {
    if (!cv) return null;
    cv.c.globalCompositeOperation = 'copy';
    const [x, y, size] = [tx * 512 + 5, ty * 512 + 5, 502].map((v) => (v * sprays.width) / 2048);
    cv.c.drawImage(sprays, x, y, size, size, 0, 0, SIZE, SIZE);
    cv.c.globalCompositeOperation = 'source-atop';
    cv.c.fillStyle = colour;
    cv.c.fillRect(0, 0, SIZE, SIZE);
    return cv.el;
  };
  const shades = new Map<number, HTMLCanvasElement | null>();
  const scratch = canvas(SIZE, SIZE);

  const index = g.getIndex()!;
  const wood = new THREE.Color(trunk);
  const cards: { a: number; c: THREE.Vector3; r: number }[] = [];
  const strokes: { z: number; draw: Stroke }[] = [];
  for (let i = 0; i < index.count;) {
    const [a, b, d] = [0, 1, 2].map((k) => index.getX(i + k));
    const mid = [heart.getX, heart.getY, heart.getZ].map(
      (get) => (get.call(heart, a) + get.call(heart, d)) / 2,
    );
    if (!bark.getX(a)) {
      i += 6;
      const [low, , , top] = [a, a + 1, a + 2, a + 3].map(at);
      const r = (Math.hypot(top[0] - low[0], top[1] - low[1]) / TILE) * (W * FRAME[0]) * 0.5;
      cards.push({ a, c: new THREE.Vector3(mid[0] * W, mid[1] * H, mid[2] * W), r });
      continue;
    }
    i += 3;
    if (normal.getZ(a) + normal.getZ(b) + normal.getZ(d) <= 0) continue;
    const style = `#${wood.clone().lerp(new THREE.Color(0x4a4a48), 0.4).multiplyScalar(0.6).getHexString()}`;
    const ring = [a, b, d].map(at);
    strokes.push({
      z: mid[2] * W,
      draw: (c, turned) => {
        c.fillStyle = c.strokeStyle = turned ? turn(a) : style;
        c.beginPath();
        for (const [x, y] of ring) c.lineTo(x, y);
        c.closePath();
        c.fill();
        c.stroke();
      },
    });
  }
  // Where other sprays stand between one and the light from above it is dark.
  const light = new THREE.Vector3(0.2, 0.75, 0.62).normalize();
  const [to, off] = [new THREE.Vector3(), new THREE.Vector3()];
  for (const { a, c: mid, r } of cards) {
    let above = 0;
    for (const o of cards) {
      const t = to.copy(o.c).sub(mid).dot(light);
      if (t < r * 0.4) continue;
      const far = off.copy(light).multiplyScalar(-t).add(to).length() / (o.r * 1.1);
      if (far < 1) above += 1 - far;
    }
    const shade = colour.getX(a) * (0.42 + 0.58 * Math.exp(-above * 0.55));
    // (In a few steps, each painted once.)
    const step = Math.max(1, Math.min(20, Math.round((shade / BRIGHTEST) * 20)));
    if (!shades.has(step))
      shades.set(step, wash(canvas(SIZE, SIZE), `rgba(0,0,0,${1 - (step / 20) ** (1 / 2.2)})`));
    const [low, , right, top] = [a, a + 1, a + 2, a + 3].map(at);
    strokes.push({
      z: mid.z,
      draw: (c, turned) => {
        const picture = turned ? wash(scratch, turn(a)) : shades.get(step);
        if (!picture) return;
        c.save();
        c.transform(
          (right[0] - top[0]) / SIZE,
          (right[1] - top[1]) / SIZE,
          (low[0] - top[0]) / SIZE,
          (low[1] - top[1]) / SIZE,
          top[0],
          top[1],
        );
        c.drawImage(picture, 0, 0);
        c.restore();
      },
    });
  }
  g.dispose();
  return strokes.sort((a, b) => a.z - b.z).map((s) => s.draw);
}
