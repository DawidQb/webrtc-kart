import * as THREE from 'three';
import { strainOf } from '../../game/renderer';
import { buildWater, groundMesh } from '../real-town/ground';
import { fillCarParks, markPitches, sideRoads, standPeople } from '../real-town/life';
import { freeGround } from '../real-town/place';
import type { Town } from '../real-town/spec';
import { buildProps } from '../real-town/props';
import { buildRoad } from '../real-town/road';
import { lighter, nearOnly } from '../real-town/scenery';
import { buildHorizon } from '../real-town/sky';
import { buildTerrain } from '../real-town/terrain';
import { buildTown } from '../real-town/town';
import { buildGrass, buildTrees } from '../real-town/trees';
import { parkCars } from '../real-town/vehicles';
import { squeeze } from '../../util/compact';
import { sendOnce, sendPictureOnce } from '../../util/memory';
import type { Track } from '../track';
import { kielceAssets, spendKielce } from './assets';
import { buildBoards } from './boards';
import { buildCafes } from './cafe';
import { Decals } from './decals';
import { buildEstate, buildShrubs } from './estate';
import { groundUnder } from './footing';
import { HOLES, koronaFloor } from './korona';
import { streetLamps } from './lamps';
import { HdMasonry } from './masonry';
import { townMaterial } from './materials';
import { buildPavement } from './pavement';
import { supporter } from './people';
import { buildDomes } from './domes';
import { buildRoofs, mallRoofs } from './roofs';
import { Nooks } from './shade';
import { hdLight, hdSky, SKYLIGHT } from './sky';
import { hdGround, hdRoadMaterials, streetTextures } from './street';
import { tiles } from './tiles';
import { KIELCE_HD } from './town';
import { buildTraffic } from './traffic';
import { hdFoliage } from './trees';
import { buildCars } from './cars';
import { pasteAndSpray } from './wear';

/** Panes that one can see through, with the sky in them: those of the bus shelters. */
function glassPanes(panes: HdMasonry['panes']): THREE.Mesh[] {
  if (!panes.length) return [];
  const glass = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    new THREE.MeshStandardMaterial({
      color: 0xa9c3cb,
      roughness: 0.08,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
    panes.length,
  );
  const [m, size] = [new THREE.Matrix4(), new THREE.Vector3()];
  panes.forEach(({ at: [x, y, z], size: s, a }, i) =>
    glass.setMatrixAt(i, m.makeRotationY(-a).scale(size.fromArray(s)).setPosition(x, y, z)),
  );
  glass.name = 'glass';
  return [glass];
}

/**
 * Supporters on the ground, but nobody beyond the railing of a bridge. (Not written below: what is
 * there remembers all that any of it uses, and the masonry holds a lot when the town stands.)
 */
const onFoot =
  (
    m: HdMasonry,
    ground: (x: number, z: number) => number,
  ): NonNullable<Parameters<typeof standPeople>[6]> =>
  (_, [x, y, z], ...a) => {
    const foot = ground(x, z);
    if (y - foot < 0.6) supporter(m, [x, foot, z], ...a);
  };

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
  const assets = kielceAssets();
  const light = assets?.light ?? false;
  const town = light ? lighter(KIELCE_HD) : KIELCE_HD;
  // (This track has its own lamps with a crook, its own boards over the shops, and bus stops.)
  const lamps = town.lamps.filter((l) => l.kind !== 'crook');
  const plain = Object.create(town, {
    lamps: { value: lamps },
    shops: { value: undefined },
    busStops: { value: [] },
  }) as Town;
  const { light: sun, fog } = t.def.theme;
  const terrain = buildTerrain(t, town);
  const sky = hdSky(assets, new THREE.Color(fog));
  add(sky.mesh, buildHorizon(town, sun!.dir));

  const walls = townMaterial(assets);
  const [, colours, normals] = walls.textures;
  const street = streetTextures(assets);
  const land = hdGround(t, town, street.pairs, { colours, normals }, HOLES);
  add(...tiles(groundMesh(terrain, land.material), 1000), koronaFloor(terrain, land.floor));
  const water = buildWater(t, town, terrain);
  add(water.mesh);

  const { materials, textures } = hdRoadMaterials(land.material, town, t, street.pairs, colours);
  const streets = sideRoads(town, t);
  const road = buildRoad(t, town, materials, streets);
  add(...road.meshes);
  disposables.push(...Object.values(materials), ...textures, ...land.textures);

  const masonry = new HdMasonry(t, (x, z) => terrain.heightAt(x, z), light);
  const free = freeGround(town.map);
  masonry.common = true;
  const fronts = buildTown(masonry, t, town, terrain);
  masonry.common = false;
  town.landmarks(masonry, t, terrain);
  walls.kiteTop.value = masonry.kiteTop;
  buildRoofs(masonry);
  buildDomes(masonry);
  mallRoofs(masonry, terrain);
  const props = buildProps(masonry, t, plain, terrain, road.extras, fronts, free, light ? 0.5 : 1);
  // (A pavilion's signs hang higher up than those of the town houses.)
  const rows = masonry.parades.map(({ a, b, y }) => ({
    a,
    b,
    y: y + 0.42,
    s: t.project((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2).s,
  }));
  const boards = buildBoards(masonry, t, town, fronts, rows, free, light ? 0.5 : 1);
  add(boards.mesh);
  disposables.push(...boards.textures);
  const ground = groundUnder(t, town, terrain);
  const traffic = buildTraffic(masonry, t, town, free, ground, streets);
  const decals = new Decals();
  const cabinets = buildPavement(masonry, t, town, free, ground, streets, decals);
  pasteAndSpray(masonry, t, town, free, ground, decals, cabinets);
  buildCafes(masonry, decals);
  if (town.parked) parkCars(masonry, t, town, free);
  fillCarParks(masonry, t, town, terrain, free);
  markPitches(masonry, t, town, terrain);
  standPeople(masonry, t, town, terrain, free, streets, onFoot(masonry, ground));
  const shrubs = [...masonry.shrubs, ...buildEstate(masonry, t, town, terrain)];
  const built = masonry.build(walls.material);
  add(...built, ...props.meshes);
  // (Added again within a LOD, which takes them out of the group itself.)
  group.add(...built.filter((o) => !o.castShadow).map(nearOnly));
  streetLamps(masonry, t, town, free);
  const pictures = decals.build(light ? 0.5 : 1);
  add(pictures.mesh);
  disposables.push(pictures.texture);
  add(...glassPanes(masonry.panes));
  const near = masonry.buildNear(walls.material);
  const { reliefTo } = masonry;
  group.add(...near.lods);
  if (light)
    for (const m of [...built, ...near.meshes]) {
      squeeze(m);
      sendOnce(m);
    }
  disposables.push(...near.meshes.map((m) => m.geometry), ...props.textures);
  disposables.push(sky.texture, ...walls.textures, ...street.textures);

  const foliage = { ...hdFoliage(assets, colours), clear: traffic.clear };
  const trees = buildTrees(t, town, terrain, free, foliage);
  const treesTo = foliage.until!;
  // (Not the pictures: their cards would throw streaks of shade on each other.)
  for (const m of trees.meshes) m.receiveShadow = m.material !== foliage.far;
  const cars = buildCars(masonry.cars, ground, light ? 0.5 : 1);
  const beds = buildShrubs(shrubs, foliage.leaves);
  add(...beds.meshes);
  group.add(...beds.lods);
  const grass = buildGrass(t, town, terrain);
  for (const v of [trees, grass, cars, traffic]) {
    add(...v.meshes);
    disposables.push(...v.textures);
  }
  group.add(...traffic.meshes.map(nearOnly));
  group.add(...trees.lods);
  // Where the GPU can't keep up, less is seen in full.
  let strain = 0;
  const spare = () => {
    const now = strainOf(group.parent);
    if (now === strain) return;
    strain = now;
    const share = [1, 0.8, 0.5, 0.25][strain];
    for (const lod of near.lods) lod.until(reliefTo * share);
    for (const lod of trees.lods) lod.until(treesTo * share);
    for (const m of grass.meshes) m.visible = strain < 2;
  };
  // Shade in the nooks between all this (but not in the trees: they are nothing but nooks).
  const nooks = new Nooks(group);
  group.traverse((o) => {
    if (
      !(o instanceof THREE.Mesh) ||
      !/^(ground|korona|road|town|relief|walls|cars|traffic|shop)/.test(o.name)
    )
      return;
    const materials = [o.material].flat() as THREE.Material[];
    // (Railings and signs are cut out of whole sheets by their pictures. These would be walls.)
    if (materials.some((m) => m.transparent || m.alphaTest > 0)) return;
    nooks.casts(o);
    for (const m of materials) if (m instanceof THREE.MeshStandardMaterial) nooks.on(m);
  });
  add(nooks.mesh);
  disposables.push(nooks);
  if (light) {
    for (const d of disposables) if (d instanceof THREE.Texture) sendPictureOnce(d);
    spendKielce();
  }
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
