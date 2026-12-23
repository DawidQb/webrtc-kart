import * as THREE from 'three';
import type { ItemSystem } from './items';

/** Renders item boxes, oil slicks and homing pucks from an ItemSystem. */
export class ItemsView {
  private readonly group = new THREE.Group();
  private readonly boxes: THREE.Group[] = [];
  private readonly slickMeshes = new Map<number, THREE.Mesh>();
  private readonly puckMeshes = new Map<number, THREE.Mesh>();
  private readonly boxGeo = new THREE.BoxGeometry(1.3, 1.3, 1.3);
  private readonly coreGeo = new THREE.OctahedronGeometry(0.42, 0);
  private readonly boxMat = new THREE.MeshStandardMaterial({
    color: 0x7c4dff,
    emissive: 0x3d1aff,
    emissiveIntensity: 0.5,
    transparent: true,
    opacity: 0.55,
    flatShading: true,
  });
  private readonly coreMat = new THREE.MeshStandardMaterial({
    color: 0xffeb3b,
    emissive: 0xffc107,
    emissiveIntensity: 0.9,
    flatShading: true,
  });
  private readonly slickGeo = new THREE.CircleGeometry(1.5, 12);
  private readonly slickMat = new THREE.MeshStandardMaterial({
    color: 0x111111,
    roughness: 0.1,
    metalness: 0.8,
    transparent: true,
    opacity: 0.85,
  });
  private readonly puckGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.25, 12);
  private readonly puckMat = new THREE.MeshStandardMaterial({
    color: 0xff1744,
    emissive: 0xff1744,
    emissiveIntensity: 1,
  });

  /** One of each mesh that appears only mid-race (slick, puck), for compiling shaders early. */
  samples(): THREE.Mesh[] {
    return [
      new THREE.Mesh(this.slickGeo, this.slickMat),
      new THREE.Mesh(this.puckGeo, this.puckMat),
    ];
  }

  constructor(
    private readonly scene: THREE.Scene,
    private readonly items: ItemSystem,
  ) {
    for (const b of items.boxes) {
      const g = new THREE.Group();
      const cube = new THREE.Mesh(this.boxGeo, this.boxMat);
      cube.castShadow = true;
      g.add(cube, new THREE.Mesh(this.coreGeo, this.coreMat));
      g.position.set(b.x, b.y + 1.1, b.z);
      this.group.add(g);
      this.boxes.push(g);
    }
    scene.add(this.group);
  }

  /** `lift`: how far the road at (x, y, z) has risen since something was left there. */
  update(now: number, time: number, lift?: (x: number, y: number, z: number) => number): void {
    this.items.boxes.forEach((b, i) => {
      const g = this.boxes[i];
      const active = b.respawnAt <= now;
      // Pop back in with a quick grow.
      const grow = active
        ? Math.min(1, (now - b.respawnAt) / 0.3 + (b.respawnAt === 0 ? 1 : 0))
        : 0;
      g.visible = grow > 0;
      g.scale.setScalar(Math.max(0.01, grow));
      g.rotation.set(time * 0.8 + i, time * 1.3 + i, 0);
      g.position.y = b.y + 1.1 + Math.sin(time * 2 + i) * 0.15;
    });
    sync(
      this.slickMeshes,
      this.items.slicks,
      () => {
        const m = new THREE.Mesh(this.slickGeo, this.slickMat);
        m.rotation.x = -Math.PI / 2;
        m.receiveShadow = true;
        return m;
      },
      this.group,
      (m, o) => m.position.set(o.x, o.y + 0.05 + (lift?.(o.x, o.y, o.z) ?? 0), o.z),
    );
    sync(
      this.puckMeshes,
      this.items.pucks,
      () => new THREE.Mesh(this.puckGeo, this.puckMat),
      this.group,
      (m, p) => {
        m.position.set(p.x, p.y + Math.sin(time * 20) * 0.05, p.z);
        m.rotation.y = time * 12;
      },
    );
  }

  dispose(): void {
    this.scene.remove(this.group);
    for (const d of [
      this.boxGeo,
      this.coreGeo,
      this.boxMat,
      this.coreMat,
      this.slickGeo,
      this.slickMat,
      this.puckGeo,
      this.puckMat,
    ])
      d.dispose();
  }
}

function sync<T extends { id: number }>(
  meshes: Map<number, THREE.Mesh>,
  items: readonly T[],
  make: () => THREE.Mesh,
  parent: THREE.Object3D,
  place: (m: THREE.Mesh, item: T) => void,
): void {
  const live = new Set<number>();
  for (const it of items) {
    live.add(it.id);
    let m = meshes.get(it.id);
    if (!m) {
      m = make();
      meshes.set(it.id, m);
      parent.add(m);
    }
    place(m, it);
  }
  for (const [id, m] of meshes) {
    if (!live.has(id)) {
      parent.remove(m);
      meshes.delete(id);
    }
  }
}
