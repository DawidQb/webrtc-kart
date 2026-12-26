import * as THREE from 'three';
import type { Track } from '../track';
import { sea, type Water } from './water';
import { Whale, wildWhale } from './whale';
import { zone } from './zones';

/** The whale one drives on, and the others of its family: they swim past in the blue. */
export function whales(t: Track, w: Water) {
  const group = new THREE.Group();
  const skin = sea(w, 'whale');
  const great = new Whale(t, skin);
  group.add(great.group);
  const { from, length } = zone(t, 'whale');
  const mid = t.pointAt(from + length * 0.5);
  /** How long, how far to the left of the road, how high, how fast. */
  const others = (
    [
      [44, 52, 4, 3.4, 0],
      [92, 118, -9, 4.2, 0.45],
    ] as const
  ).map(([long, d, h, speed, start]) => {
    const g = wildWhale(long, skin);
    group.add(g);
    return { g, d, h, speed, start };
  });
  const update = (time: number, race: number, eye: THREE.Vector3) => {
    great.update(race);
    const far = Math.hypot(mid.x - eye.x, mid.z - eye.z);
    group.visible = far < 330;
    if (!group.visible) return;
    for (const { g, d, h, speed, start } of others) {
      // Along the road, from well before the great one to well past it, over and over.
      const u = ((time * speed) / 340 + start) % 1;
      const [s, c] = [Math.sin(mid.yaw), Math.cos(mid.yaw)];
      const along = (u - 0.5) * 340;
      g.position.set(
        mid.x + s * along + c * d,
        mid.y + h + 3 * Math.sin(time * 0.24 + d),
        mid.z + c * along - s * d,
      );
      g.rotation.set(0.07 * Math.cos(time * 0.24 + d), mid.yaw, 0.08 * Math.sin(time * 0.2), 'YXZ');
      g.scale.setScalar(Math.min(1, Math.min(u, 1 - u) * 12));
    }
  };
  update(0, 0, new THREE.Vector3(mid.x, mid.y, mid.z));
  return { group, update };
}
