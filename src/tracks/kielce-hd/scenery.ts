import * as THREE from 'three';
import { strainOf } from '../../game/renderer';
import { buildWater, groundMesh } from '../real-town/ground';
import { fillCarParks, markPitches, sideRoads, standPeople } from '../real-town/life';
import { freeGround } from '../real-town/place';
import type { Town } from '../real-town/spec';
import { buildProps } from '../real-town/props';
import { buildRoad } from '../real-town/road';
import { nearOnly } from '../real-town/scenery';
import { buildHorizon } from '../real-town/sky';
import { buildTerrain } from '../real-town/terrain';
import { buildTown } from '../real-town/town';
import { buildGrass, buildTrees } from '../real-town/trees';
import { parkCars } from '../real-town/vehicles';
import type { Track } from '../track';
import { kielceAssets } from './assets';
import { buildBoards } from './boards';
import { buildEstate, buildShrubs } from './estate';
import { HOLE, koronaFloor } from './korona';
import { streetLamps } from './lamps';
import { HdMasonry, RELIEF_TO } from './masonry';
import { townMaterial } from './materials';
import { supporter } from './people';
import { hdLight, hdSky, SKYLIGHT } from './sky';
import { hdGround, hdRoadMaterials, streetTextures } from './street';
import { KIELCE_HD } from './town';
import { hdFoliage } from './trees';
import { buildCars } from './cars';

/** The real Kielce with photographed materials, sky and leaves, its near walls in relief. */
export function buildKielceHd(
  t: Track,
  group: THREE.Group,
  disposables: { dispose(): void }[],
): {
  update(time: number): void;
  environment: { map: THREE.Texture; intensity: number } | null;
} {
  const add = (...os: THREE.Mesh[]) => {
    for (const o of os) {
      if (!o.parent) group.add(o); // (else it is in a LOD)
      disposables.push(o.geometry);
      if (!Array.isArray(o.material)) disposables.push(o.material);
      if (o instanceof THREE.InstancedMesh || o instanceof THREE.BatchedMesh) disposables.push(o);
    }
  };
  const town = KIELCE_HD;
  // (This track has its own lamps with a crook, and its own boards over the shops.)
  const lamps = town.lamps.filter((l) => l.kind !== 'crook');
  const plain = Object.create(town, {
    lamps: { value: lamps },
    shops: { value: undefined },
  }) as Town;
  const assets = kielceAssets();
  const { light, fog } = t.def.theme;
  const terrain = buildTerrain(t, town);
  const sky = hdSky(assets, new THREE.Color(fog));
  add(sky.mesh, buildHorizon(town, light!.dir));

  const walls = townMaterial(assets);
  const [, colours, normals] = walls.textures;
  const street = streetTextures(assets);
  const ground = hdGround(t, town, street.pairs, { colours, normals }, HOLE);
  add(groundMesh(terrain, ground.material), koronaFloor(terrain, ground.floor));
  const water = buildWater(t, town, terrain);
  add(water.mesh);

  const { materials, textures } = hdRoadMaterials(ground.material, town, t, street.pairs);
  const streets = sideRoads(town, t);
  const road = buildRoad(t, town, materials, streets);
  add(...road.meshes);
  disposables.push(...Object.values(materials), ...textures, ...ground.textures);

  const masonry = new HdMasonry(t, (x, z) => terrain.heightAt(x, z));
  const free = freeGround(town.map);
  const fronts = buildTown(masonry, t, town, terrain);
  town.landmarks(masonry, t, terrain);
  walls.kiteTop.value = masonry.kiteTop;
  const props = buildProps(masonry, t, plain, terrain, road.extras, fronts, free);
  const boards = buildBoards(masonry, t, town, fronts, free);
  add(boards.mesh);
  disposables.push(...boards.textures);
  if (town.parked) parkCars(masonry, t, town, free);
  fillCarParks(masonry, t, town, terrain, free);
  markPitches(masonry, t, town, terrain);
  standPeople(masonry, t, town, terrain, free, streets, (_, ...a) => supporter(masonry, ...a));
  const shrubs = [...masonry.shrubs, ...buildEstate(masonry, t, town, terrain)];
  const built = masonry.build(walls.material);
  add(...built, ...props.meshes);
  // (Added again within a LOD, which takes them out of the group itself.)
  group.add(...built.filter((o) => !o.castShadow).map(nearOnly));
  streetLamps(masonry, t, town, free);
  const near = masonry.buildNear(walls.material);
  group.add(...near.lods);
  disposables.push(...near.meshes.map((m) => m.geometry), ...props.textures);
  disposables.push(sky.texture, ...walls.textures, ...street.textures);

  const foliage = hdFoliage(assets, colours);
  const trees = buildTrees(t, town, terrain, free, foliage);
  // (Not the pictures: their cards would throw streaks of shade on each other.)
  for (const m of trees.meshes) m.receiveShadow = m.material !== foliage.far;
  const cars = buildCars(masonry.cars);
  const beds = buildShrubs(shrubs, foliage.leaves);
  add(...beds.meshes);
  group.add(...beds.lods);
  const grass = buildGrass(t, town, terrain);
  for (const v of [trees, grass, cars]) {
    add(...v.meshes);
    disposables.push(...v.textures);
  }
  group.add(...trees.lods);
  // Where the GPU can't keep up, less is seen in full.
  let strain = 0;
  const spare = () => {
    const now = strainOf(group.parent);
    if (now === strain) return;
    strain = now;
    const share = [1, 0.8, 0.5, 0.25][strain];
    for (const lod of near.lods) if (lod.levels[1]) lod.levels[1].distance = RELIEF_TO * share;
    for (const lod of trees.lods) lod.levels[1].distance = foliage.until! * share;
    for (const m of grass.meshes) m.visible = strain < 2;
  };
  const map = hdLight(assets);
  if (map) disposables.push(map);
  return {
    environment: map && { map, intensity: SKYLIGHT },
    update(time) {
      spare();
      water.update(time);
      props.update(time);
    },
  };
}
