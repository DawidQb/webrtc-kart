import * as THREE from 'three';
import { ItemModels } from './item-models';
import { ITEMS, type ItemEvent, type ItemSystem, type OilSlick } from './items';

/** A kart as it is drawn in this frame. */
export interface KartSpot {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

interface Bubble {
  mesh: ReturnType<ItemModels['bubble']>;
  /** Seconds since it burst; null while whole. */
  burst: number | null;
}

/** Renders item boxes and all that power-ups put on the road and round the karts. */
export class ItemsView {
  private readonly group = new THREE.Group();
  private readonly models = new ItemModels();
  private readonly boxes: THREE.Group[] = [];
  private readonly shown = {
    slicks: new Map<number, THREE.Object3D>(),
    decoys: new Map<number, THREE.Object3D>(),
    pucks: new Map<number, THREE.Object3D>(),
    boomerangs: new Map<number, THREE.Object3D>(),
    ramps: new Map<number, THREE.Object3D>(),
    hooks: new Map<number, THREE.Object3D>(),
    swaps: new Map<string, THREE.Object3D>(),
    magnets: new Map<string, THREE.Object3D>(),
    springs: new Map<string, THREE.Object3D>(),
  };
  private readonly bubbles = new Map<string, Bubble>();
  private last = 0;

  /** One of each thing that appears only mid-race, for compiling shaders early. */
  samples(): THREE.Object3D[] {
    return this.models.samples();
  }

  constructor(
    private readonly scene: THREE.Scene,
    private readonly items: ItemSystem,
  ) {
    for (const b of items.boxes) {
      const g = this.models.box();
      g.position.set(b.x, b.y + 1.1, b.z);
      this.group.add(g);
      this.boxes.push(g);
    }
    scene.add(this.group);
  }

  /** Things that are over in a moment. */
  events(events: readonly ItemEvent[]): void {
    for (const e of events) {
      if (e.type !== 'block') continue;
      const b = this.bubbles.get(e.racer);
      if (b) b.burst ??= 0;
    }
  }

  /** `lift`: how far the road at (x, y, z) has risen since something was left there. */
  update(
    now: number,
    time: number,
    lift?: (x: number, y: number, z: number) => number,
    karts: readonly KartSpot[] = [],
  ): void {
    const dt = Math.max(0, Math.min(0.1, time - this.last));
    this.last = time;
    const rise = (o: { x: number; y: number; z: number }) => lift?.(o.x, o.y, o.z) ?? 0;
    const { items, models, shown, group } = this;
    const pullers = karts.filter((k) => items.effects(k.id).magnet > now && !items.holding(k.id));

    items.boxes.forEach((b, i) => {
      const g = this.boxes[i];
      const active = b.respawnAt <= now;
      // Pop back in with a quick grow.
      const grow = active
        ? Math.min(1, (now - b.respawnAt) / 0.3 + (b.respawnAt === 0 ? 1 : 0))
        : 0;
      g.visible = grow > 0;
      g.scale.setScalar(Math.max(0.01, grow));
      g.rotation.set(time * 0.8 + i, time * 1.3 + i, 0);
      g.position.set(b.x, b.y + 1.1 + Math.sin(time * 2 + i) * 0.15, b.z);
      // Drawn towards a kart with a magnet.
      for (const k of pullers) {
        const far = Math.hypot(k.x - b.x, k.z - b.z);
        if (far > 22 || Math.abs(k.y - b.y) > 3) continue;
        const f = 0.55 * Math.min(1, (22 - far) / 11);
        g.position.x += (k.x - b.x) * f;
        g.position.z += (k.z - b.z) * f;
      }
    });

    sync(
      shown.slicks,
      items.slicks,
      (o) => o.id,
      () => models.slick(),
      group,
      (m, o) => {
        const [flat, blob] = m.children;
        const f = flight(o, now);
        flat.visible = f >= 1;
        blob.visible = f < 1;
        toss(m, o, f, 0.05 + rise(o));
        // It spreads where it lands.
        flat.scale.setScalar(o.from ? Math.min(1, 0.4 + (now - o.droppedAt - 0.5) * 5) : 1);
      },
    );
    sync(
      shown.decoys,
      items.decoys,
      (o) => o.id,
      () => models.box(),
      group,
      (m, o) => {
        m.position.set(o.x, o.y + 1.1 + rise(o) + Math.sin(time * 2 + o.id) * 0.15, o.z);
        // What gives it away: it turns the other way round.
        m.rotation.set(-time * 0.8 + o.id, -time * 1.3 + o.id, 0);
        m.scale.setScalar(Math.min(1, 0.2 + (now - o.droppedAt) * 4));
      },
    );
    sync(
      shown.pucks,
      items.pucks,
      (p) => p.id,
      () => models.puck(),
      group,
      (m, p) => {
        m.position.set(p.x, p.y + Math.sin(time * 20) * 0.05, p.z);
        m.rotation.y = time * 12;
      },
    );
    sync(
      shown.boomerangs,
      items.boomerangs,
      (b) => b.id,
      () => models.boomerang(),
      group,
      (m, b) => {
        m.position.set(b.x, b.y, b.z);
        m.rotation.set(0.55, time * 18, 0.15);
        m.scale.setScalar(1.25);
      },
    );
    sync(
      shown.ramps,
      items.ramps,
      (r) => r.id,
      () => models.ramp(),
      group,
      (m, r) => {
        m.position.set(r.x, r.y + rise(r), r.z);
        m.rotation.y = r.yaw;
        const age = now - r.placedAt;
        const h = Math.min(1, age / 0.2, (ITEMS.rampLifetime - age) / 0.4);
        m.scale.y = Math.max(0.02, h);
      },
    );

    const at = (id: string) => karts.find((k) => k.id === id);
    sync(
      shown.hooks,
      items.hooks.filter((h) => at(h.owner) && at(h.target)),
      (h) => h.id,
      () => models.hook(),
      group,
      (m, h) => {
        const [a, b] = [at(h.owner)!, at(h.target)!];
        // It flies out first.
        const out = Math.min(1, (ITEMS.hookTime - (h.until - now)) / 0.2);
        const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
        const far = Math.max(0.1, Math.hypot(dx, dy, dz) * out);
        m.position.set(a.x, a.y + 0.75, a.z);
        m.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0, 'YXZ');
        m.children[0].scale.z = far;
        m.children[1].position.z = far;
      },
    );
    // Both who are about to change places have rings close round them.
    const swirling = items.swaps.flatMap((w) =>
      [w.owner, w.target].map((id) => ({ id, key: `${w.id}:${id}`, at: w.at })),
    );
    sync(
      shown.swaps,
      swirling.filter((w) => at(w.id)),
      (w) => w.key,
      () => models.swirls(),
      group,
      (m, w) => {
        const k = at(w.id)!;
        const f = 1 - Math.max(0, w.at - now) / ITEMS.swapDelay;
        m.position.set(k.x, k.y, k.z);
        m.children.forEach((ring, i) => {
          ring.position.y = 0.2 + ((time * 1.6 + i / 3) % 1) * 1.8;
          ring.scale.setScalar(2.6 - 1.1 * f);
        });
      },
    );
    sync(
      shown.magnets,
      karts.filter((k) => items.effects(k.id).magnet > now),
      (k) => k.id,
      () => models.magnet(),
      group,
      (m, k) => {
        m.scale.setScalar(1.5);
        m.position.set(k.x, k.y + 2.6 + Math.sin(time * 5) * 0.06, k.z);
        m.rotation.y = k.yaw;
        m.children.slice(3).forEach((ring, i) => {
          const f = (time * 1.4 + i / 3) % 1;
          ring.position.z = 0.4 + (1 - f) * 2.2;
          ring.scale.setScalar(0.25 + (1 - f) * 0.6);
        });
      },
    );
    sync(
      shown.springs,
      karts.filter((k) => items.effects(k.id).aloft > now),
      (k) => k.id,
      () => models.spring(),
      group,
      (m, k) => {
        const age = ITEMS.springTime - (items.effects(k.id).aloft - now);
        const h = ITEMS.springSpeed * age - 12 * age * age;
        m.position.set(k.x, k.y + 0.15, k.z);
        m.scale.y = Math.max(0.15, Math.min(1.5, h));
        m.rotation.y = k.yaw;
      },
    );
    this.updateBubbles(now, time, dt, karts);
  }

  private updateBubbles(now: number, time: number, dt: number, karts: readonly KartSpot[]): void {
    for (const k of karts) {
      const until = this.items.effects(k.id).bubble;
      let b = this.bubbles.get(k.id);
      if (until > now && (!b || b.burst !== null)) {
        if (!b) {
          b = { mesh: this.models.bubble(), burst: null };
          this.bubbles.set(k.id, b);
          this.group.add(b.mesh);
        }
        b.burst = null;
      }
      if (!b) continue;
      // Whichever way it ended.
      if (until <= now) b.burst ??= 0;
      if (b.burst !== null) b.burst += dt;
      const f = b.burst === null ? 0 : b.burst / 0.25;
      b.mesh.visible = f < 1;
      const { uTime, uFade } = b.mesh.material.uniforms;
      uTime.value = time * 2;
      // It trembles and thins out before its time is up.
      const late = Math.max(0, 1 - (until - now)) * (b.burst === null ? 1 : 0);
      uFade.value = (1 - Math.min(1, f)) * (1 - 0.6 * late * (0.5 + 0.5 * Math.sin(time * 30)));
      const wob = 0.03 + 0.05 * late;
      b.mesh.scale.set(
        1 + wob * Math.sin(time * 5) + f * 0.6,
        1 - wob * Math.sin(time * 5 + 0.4) + f * 0.6,
        1 + wob * Math.sin(time * 5 + 2) + f * 0.6,
      );
      b.mesh.position.set(k.x, k.y + 0.95, k.z);
    }
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.models.dispose();
  }
}

/** How far on its way a thrown slick is (1 = lying there). */
function flight(o: OilSlick, now: number): number {
  return o.from ? Math.min(1, (now - o.droppedAt) / ITEMS.throwFlight) : 1;
}

function toss(m: THREE.Object3D, o: OilSlick, f: number, up: number): void {
  const a = o.from ?? o;
  m.position.set(
    a.x + (o.x - a.x) * f,
    a.y + (o.y - a.y) * f + up * f + 12 * f * (1 - f),
    a.z + (o.z - a.z) * f,
  );
}

/** One object in the scene for each of these things: made when it comes, gone when it goes. */
function sync<T, K>(
  shown: Map<K, THREE.Object3D>,
  items: readonly T[],
  key: (item: T) => K,
  make: () => THREE.Object3D,
  parent: THREE.Object3D,
  place: (m: THREE.Object3D, item: T) => void,
): void {
  const live = new Set<K>();
  for (const it of items) {
    const id = key(it);
    live.add(id);
    let m = shown.get(id);
    if (!m) {
      m = make();
      shown.set(id, m);
      parent.add(m);
    }
    place(m, it);
  }
  for (const [id, m] of shown) {
    if (!live.has(id)) {
      parent.remove(m);
      shown.delete(id);
    }
  }
}
