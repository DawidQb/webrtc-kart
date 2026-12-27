import * as THREE from 'three';

/** How much nearer than where it became simple a thing has to be to be shown in full again. */
const EASE = 0.04;

/**
 * Cells of the map, each with a form for close by and a simple one for further off, that are drawn
 * as one from where all of them are simple: hundreds of small meshes would keep the CPU busy.
 */
export class Square extends THREE.LOD {
  /** From the middle to the furthest cell (m). */
  private readonly reach: number;

  constructor(
    private readonly cells: THREE.LOD[],
    /** All of them together, in their simple form and in the coordinates of the map. */
    far: THREE.Object3D,
    until: number,
  ) {
    super();
    const box = new THREE.Box3().setFromPoints(cells.map((c) => c.position));
    box.getCenter(this.position);
    this.reach = Math.max(...cells.map((c) => c.position.distanceTo(this.position)));
    const each = new THREE.Group().add(...cells);
    for (const o of [each, far]) o.position.copy(this.position).negate();
    this.addLevel(each, 0);
    this.addLevel(far, 0, EASE);
    this.until(until);
  }

  /** The cells are shown in full as far as this (m). */
  until(distance: number): void {
    for (const { levels } of this.cells) if (levels[1]) levels[1].distance = distance;
    this.levels[1].distance = (distance + this.reach) / (1 - EASE);
  }
}
