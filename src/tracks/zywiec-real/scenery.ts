import * as THREE from 'three';
import type { Track } from '../track';
import { buildGrass, buildTrees } from './trees';
import { buildWater, groundMaterial, groundMesh } from './ground';
import { buildLandmarks } from './landmarks';
import { Masonry, masonryMaterial } from './masonry';
import { buildProps } from './props';
import { buildRoad, roadMaterials } from './road';
import { buildHorizon, buildSky } from './sky';
import { buildTerrain } from './terrain';
import { buildTown } from './town';

/** The whole of Żywiec round the lap: land, water, streets, houses, landmarks, trees, sky. */
export function buildZywiecRealScenery(
  t: Track,
  group: THREE.Group,
  disposables: { dispose(): void }[],
): { update(time: number): void } {
  const add = (...os: THREE.Mesh[]) => {
    for (const o of os) {
      group.add(o);
      disposables.push(o.geometry);
      if (!Array.isArray(o.material)) disposables.push(o.material);
      if (o instanceof THREE.InstancedMesh) disposables.push(o);
    }
  };
  const sun = t.def.theme.light!.dir;
  const terrain = buildTerrain(t);
  const sky = buildSky(sun);
  add(sky.mesh, buildHorizon(sun));

  const ground = groundMaterial(t);
  add(groundMesh(terrain, ground.material));
  const water = buildWater();
  add(water.mesh);

  const { materials, textures } = roadMaterials(ground.material);
  const road = buildRoad(t, materials);
  add(...road.meshes);
  disposables.push(...Object.values(materials), ...textures, ...ground.textures);

  const town = masonryMaterial();
  const masonry = new Masonry();
  buildTown(masonry, t, terrain);
  buildLandmarks(masonry, t, terrain);
  const props = buildProps(masonry, t, terrain, road.extras);
  add(...masonry.build(town.material), ...props.meshes);
  disposables.push(town.atlas, ...props.textures);

  for (const v of [buildTrees(t, terrain), buildGrass(t, terrain)]) {
    add(...v.meshes);
    disposables.push(...v.textures);
  }
  return {
    update(time) {
      sky.update(time);
      water.update(time);
      props.update(time);
    },
  };
}
