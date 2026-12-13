import * as THREE from 'three';
import { mulberry32 } from '../util/rng';
import type { Track } from './track';

type Disposable = { dispose(): void };

const NEON = [0xff2bd6, 0x00e5ff, 0xb388ff, 0xffea00, 0x76ff03];

/** Facade texture: dark wall with a grid of windows, some lit. Built from bytes (no canvas). */
function windowTexture(rnd: () => number): THREE.DataTexture {
  const w = 32;
  const h = 64;
  const data = new Uint8Array(w * h * 4);
  const lit = [
    [255, 214, 140],
    [140, 230, 255],
    [255, 150, 230],
  ];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      data.set([22, 24, 40, 255], o);
    }
  }
  // 4x4-pixel cells with a 2x2 window.
  for (let cy = 0; cy < h / 4; cy++) {
    for (let cx = 0; cx < w / 4; cx++) {
      const on = rnd() < 0.38;
      const c = on ? lit[Math.floor(rnd() * lit.length)] : [38, 42, 66];
      for (let y = 1; y < 3; y++) {
        for (let x = 1; x < 3; x++) {
          data.set([c[0], c[1], c[2], 255], ((cy * 4 + y) * w + cx * 4 + x) * 4);
        }
      }
    }
  }
  const tex = new THREE.DataTexture(data, w, h);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Horizontal distance from (x, z) to the nearest centre-line sample. */
function distToTrack(t: Track, x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < t.n; i += 2) {
    const d = (t.px[i] - x) ** 2 + (t.pz[i] - z) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** Night city around Neon City: towers with lit windows, street lamps, billboards, stars. */
export function buildNeonScenery(
  t: Track,
  group: THREE.Group,
  disposables: Disposable[],
): { update(time: number): void } {
  const rnd = mulberry32(t.def.seed);
  const track = (o: THREE.Object3D, ...ds: Disposable[]) => {
    group.add(o);
    disposables.push(...ds);
  };

  // Ground: dark asphalt plaza.
  const groundGeo = new THREE.PlaneGeometry(1600, 1600);
  const groundMat = new THREE.MeshStandardMaterial({ color: t.def.theme.ground, roughness: 0.9 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.32;
  ground.receiveShadow = true;
  track(ground, groundGeo, groundMat);

  // Towers: three size classes, each one instanced mesh with UVs scaled to its size so
  // the windows keep their proportions.
  const tex = windowTexture(rnd);
  const towerMat = new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: 0xffffff,
    emissiveIntensity: 0.9,
    roughness: 0.8,
  });
  disposables.push(tex, towerMat);
  const classes = [
    { w: 14, h: 28, d: 14 },
    { w: 20, h: 16, d: 16 },
    { w: 11, h: 48, d: 11 },
    { w: 16, h: 36, d: 18 },
  ];
  const spots: { x: number; z: number; c: number; rot: number }[] = [];
  for (let gx = -320; gx <= 320; gx += 30) {
    for (let gz = -240; gz <= 240; gz += 30) {
      const x = gx + (rnd() - 0.5) * 12;
      const z = gz + (rnd() - 0.5) * 12;
      const c = Math.floor(rnd() * classes.length);
      const r = Math.hypot(classes[c].w, classes[c].d) / 2;
      if (distToTrack(t, x, z) < t.wallOffset + r + 6) continue;
      if (rnd() < 0.15) continue; // a few gaps (plazas)
      spots.push({ x, z, c, rot: Math.floor(rnd() * 4) * (Math.PI / 2) });
    }
  }
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  classes.forEach((cl, ci) => {
    const mine = spots.filter((s) => s.c === ci);
    if (!mine.length) return;
    const geo = new THREE.BoxGeometry(cl.w, cl.h, cl.d).translate(0, cl.h / 2, 0);
    // Scale UVs: one texture repeat per 8 m wide / 16 m tall.
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
    const n = geo.getAttribute('normal') as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) {
      const side = Math.abs(n.getX(k)) > 0.5 ? cl.d : cl.w;
      const isTop = Math.abs(n.getY(k)) > 0.5;
      uv.setXY(k, isTop ? 0 : (uv.getX(k) * side) / 8, isTop ? 0 : (uv.getY(k) * cl.h) / 16);
    }
    const im = new THREE.InstancedMesh(geo, towerMat, mine.length);
    mine.forEach((s, k) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.rot);
      m4.compose(new THREE.Vector3(s.x, -0.3, s.z), q, new THREE.Vector3(1, 0.8 + rnd() * 0.5, 1));
      im.setMatrixAt(k, m4);
    });
    track(im, geo);
  });

  // Rooftop neon strips on some towers.
  const signs: THREE.Mesh[] = [];
  const signMats = NEON.map((c) => new THREE.MeshBasicMaterial({ color: c }));
  disposables.push(...signMats);
  for (const s of spots) {
    if (rnd() > 0.35) continue;
    const cl = classes[s.c];
    const geo = new THREE.BoxGeometry(cl.w * 0.8, 1.2, 0.4);
    const m = new THREE.Mesh(geo, signMats[Math.floor(rnd() * signMats.length)]);
    m.position.set(s.x, -0.3 + cl.h * 0.55 + rnd() * cl.h * 0.3, s.z);
    m.rotation.y = s.rot;
    m.translateZ(cl.d / 2 + 0.25);
    signs.push(m);
    track(m, geo);
  }

  // Street lamps along the barriers, alternating neon colours.
  const poleGeo = new THREE.CylinderGeometry(0.12, 0.15, 6, 6).translate(0, 3, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x30344d });
  const lampGeo = new THREE.SphereGeometry(0.45, 8, 6);
  disposables.push(poleGeo, poleMat, lampGeo);
  const lampsBy: THREE.Vector3[][] = [[], []];
  const poles: THREE.Vector3[] = [];
  for (let i = 0; i < t.n; i += 24) {
    for (const side of [1, -1]) {
      const d = side * (t.wallOffset + 1.2);
      const x = t.px[i] + t.tz[i] * d;
      const z = t.pz[i] - t.tx[i] * d;
      if (t.py[i] < 1 && distToTrack(t, x, z) < t.wallOffset + 0.5) continue; // near the crossing
      const base = t.py[i] > 0.15 ? t.py[i] - 0.4 : -0.3;
      if (t.py[i] > 0.15 && t.overOtherRoad(i, x, z)) continue;
      poles.push(new THREE.Vector3(x, base, z));
      lampsBy[(i / 24 + (side > 0 ? 0 : 1)) % 2].push(new THREE.Vector3(x, base + 6.2, z));
    }
  }
  const poleIm = new THREE.InstancedMesh(poleGeo, poleMat, poles.length);
  poles.forEach((p, k) => poleIm.setMatrixAt(k, m4.makeTranslation(p.x, p.y, p.z)));
  group.add(poleIm);
  lampsBy.forEach((list, ci) => {
    const mat = new THREE.MeshBasicMaterial({ color: ci ? 0x00e5ff : 0xff2bd6 });
    disposables.push(mat);
    const im = new THREE.InstancedMesh(lampGeo, mat, list.length);
    list.forEach((p, k) => im.setMatrixAt(k, m4.makeTranslation(p.x, p.y, p.z)));
    group.add(im);
  });

  // Big billboards facing the track at a few corners.
  const boardMats: THREE.MeshBasicMaterial[] = [];
  for (let k = 0; k < 6; k++) {
    const i = Math.floor(((k + 0.5) / 6) * t.n);
    const side = k % 2 ? 1 : -1;
    const d = side * (t.wallOffset + 9);
    const x = t.px[i] + t.tz[i] * d;
    const z = t.pz[i] - t.tx[i] * d;
    if (distToTrack(t, x, z) < t.wallOffset + 4) continue;
    const mat = new THREE.MeshBasicMaterial({ color: NEON[k % NEON.length] });
    const geo = new THREE.PlaneGeometry(14, 5);
    const board = new THREE.Mesh(geo, mat);
    board.position.set(x, Math.max(0, t.py[i]) + 9, z);
    board.lookAt(t.px[i], board.position.y, t.pz[i]);
    const frameGeo = new THREE.BoxGeometry(14.6, 5.6, 0.3);
    const frame = new THREE.Mesh(frameGeo, poleMat);
    frame.position.copy(board.position);
    frame.quaternion.copy(board.quaternion);
    frame.translateZ(-0.2);
    const legGeo = new THREE.BoxGeometry(0.6, board.position.y, 0.6).translate(
      0,
      -board.position.y / 2,
      0,
    );
    const leg = new THREE.Mesh(legGeo, poleMat);
    leg.position.copy(frame.position);
    boardMats.push(mat);
    track(board, geo, mat);
    track(frame, frameGeo);
    track(leg, legGeo);
  }

  // Stars.
  const starPos: number[] = [];
  for (let k = 0; k < 600; k++) {
    const a = rnd() * Math.PI * 2;
    const e = 0.15 + rnd() * 1.2;
    const r = 700;
    starPos.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, fog: false });
  track(new THREE.Points(starGeo, starMat), starGeo, starMat);

  const base = boardMats.map((m) => m.color.clone());
  return {
    update(time) {
      // Billboards gently pulse; one flickers like a faulty sign.
      boardMats.forEach((m, k) => {
        const f = k === 2 && Math.sin(time * 13) > 0.85 ? 0.3 : 0.8 + 0.2 * Math.sin(time * 2 + k);
        m.color.copy(base[k]).multiplyScalar(f);
      });
    },
  };
}
