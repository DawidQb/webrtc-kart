import * as THREE from 'three';
import { isLight } from '../../game/touch';
import { sendOnce, sendPictureOnce } from '../../util/memory';
import type { Track } from '../track';
import { buildGrass, buildTrees, paintedFoliage } from './trees';
import { buildWater, groundMaterial, groundMesh } from './ground';
import { fillCarParks, markPitches, sideRoads, standPeople } from './life';
import { Masonry, masonryMaterial } from './masonry';
import { freeGround } from './place';
import { buildProps } from './props';
import { buildRoad, roadMaterials } from './road';
import { buildHorizon, buildSky } from './sky';
import { buildTerrain } from './terrain';
import { buildTown } from './town';
import type { Town } from './spec';
import { parkCars } from './vehicles';

/** Beyond this (m, to the middle of their map tile) the small things are 2 or 3 pixels high. */
const SMALL_FROM = 560;

/** A mesh of small things (people, cars, balconies, …) that is left out far away. */
export function nearOnly(o: THREE.Mesh): THREE.LOD {
  o.geometry.computeBoundingSphere();
  const { center } = o.geometry.boundingSphere!;
  const lod = new THREE.LOD();
  lod.position.copy(center);
  o.position.copy(center).negate();
  lod.addLevel(o, 0);
  lod.addLevel(new THREE.Object3D(), SMALL_FROM);
  return lod;
}

/** The town for a phone, which gets by with a map of the ground half as wide. */
export const lighter = (town: Town): Town =>
  Object.create(town, { paint: { value: { ...town.paint, px: town.paint.px / 2 } } });

/** A whole real town round the lap: land, water, streets, houses, landmarks, trees, sky. */
export function buildTownScenery(
  whole: Town,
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
  // A phone gets smaller pictures, and nothing is kept that the GPU has.
  const light = isLight();
  const scale = light ? 0.5 : 1;
  const town = light ? lighter(whole) : whole;
  const sun = t.def.theme.light!.dir;
  const terrain = buildTerrain(t, town);
  const sky = buildSky(sun);
  add(sky.mesh, buildHorizon(town, sun));

  const ground = groundMaterial(t, town);
  add(groundMesh(terrain, ground.material));
  const water = buildWater(t, town, terrain);
  add(water.mesh);

  const { materials, textures } = roadMaterials(ground.material, town.banners);
  const streets = sideRoads(town, t);
  const road = buildRoad(t, town, materials, streets);
  add(...road.meshes);
  disposables.push(...Object.values(materials), ...textures, ...ground.textures);

  const walls = masonryMaterial(scale);
  const masonry = new Masonry();
  const free = freeGround(town.map);
  const fronts = buildTown(masonry, t, town, terrain);
  town.landmarks(masonry, t, terrain);
  const props = buildProps(masonry, t, town, terrain, road.extras, fronts, free, scale);
  if (town.parked) parkCars(masonry, t, town, free);
  fillCarParks(masonry, t, town, terrain, free);
  markPitches(masonry, t, town, terrain);
  standPeople(masonry, t, town, terrain, free, streets);
  const built = masonry.build(walls.material);
  add(...built, ...props.meshes);
  // (Added again within a LOD, which takes them out of the group itself.)
  group.add(...built.filter((o) => !o.castShadow).map(nearOnly));
  disposables.push(walls.atlas, ...props.textures);

  const trees = buildTrees(t, town, terrain, free, paintedFoliage(scale));
  for (const v of [trees, buildGrass(t, town, terrain)]) {
    add(...v.meshes);
    disposables.push(...v.textures);
  }
  if (light) {
    for (const m of built) sendOnce(m);
    for (const d of disposables) if (d instanceof THREE.Texture) sendPictureOnce(d);
  }
  return {
    update(time) {
      sky.update(time);
      water.update(time);
      props.update(time);
    },
  };
}
