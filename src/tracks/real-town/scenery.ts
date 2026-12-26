import * as THREE from 'three';
import type { Track } from '../track';
import { buildGrass, buildTrees } from './trees';
import { buildWater, groundMaterial, groundMesh } from './ground';
import { Masonry, masonryMaterial } from './masonry';
import { freeGround } from './place';
import { buildProps } from './props';
import { buildRoad, roadMaterials } from './road';
import { buildHorizon, buildSky } from './sky';
import { buildTerrain } from './terrain';
import { buildTown } from './town';
import type { Town } from './spec';
import { parkCars } from './vehicles';

/** A whole real town round the lap: land, water, streets, houses, landmarks, trees, sky. */
export function buildTownScenery(
  town: Town,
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
  const terrain = buildTerrain(t, town);
  const sky = buildSky(sun);
  add(sky.mesh, buildHorizon(town, sun));

  const ground = groundMaterial(t, town);
  add(groundMesh(terrain, ground.material));
  const water = buildWater(t, town, terrain);
  add(water.mesh);

  const { materials, textures } = roadMaterials(ground.material, town.banners);
  const road = buildRoad(t, town, materials);
  add(...road.meshes);
  disposables.push(...Object.values(materials), ...textures, ...ground.textures);

  const walls = masonryMaterial();
  const masonry = new Masonry();
  const free = freeGround(town.map);
  const fronts = buildTown(masonry, t, town, terrain);
  town.landmarks(masonry, t, terrain);
  const props = buildProps(masonry, t, town, terrain, road.extras, fronts, free);
  if (town.parked) parkCars(masonry, t, town, free);
  add(...masonry.build(walls.material), ...props.meshes);
  disposables.push(walls.atlas, ...props.textures);

  for (const v of [buildTrees(t, town, terrain, free), buildGrass(t, town, terrain)]) {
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
