import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Lighting } from '../src/game/lights';
import { getTrack } from '../src/tracks';
import { buildTrackView } from '../src/tracks/track-mesh';

const at = new THREE.Vector3();

describe('where the GPU cannot keep up', () => {
  it('the shadows get coarser, on every track, and those that reach far get shorter', () => {
    const scene = new THREE.Scene();
    const plain = new Lighting(scene);
    const far = new Lighting(scene, getTrack('kielce-hd').def.theme);
    const width = () => [plain, far].map((l) => l.sun.shadow.mapSize.x);
    const reach = () => far.sun.shadow.camera.far;
    const under = (strain: number) => {
      scene.userData.strain = strain;
      for (const l of [plain, far]) l.focus(at);
    };
    under(0);
    expect([...width(), reach()]).toEqual([2048, 2048, 230]);
    const { far: box } = plain.sun.shadow.camera;
    under(1);
    expect([...width(), reach()]).toEqual([2048, 2048, 120]);
    under(3);
    expect([...width(), reach()]).toEqual([1024, 1024, 50]);
    expect(plain.sun.shadow.camera.far).toBe(box);
  });

  it('at worst only the karts throw shadows, not the track', () => {
    const scene = new THREE.Scene();
    const kart = new THREE.Mesh();
    kart.castShadow = true;
    scene.add(kart);
    const view = buildTrackView(getTrack('coastal'), scene);
    const casting = () => {
      let n = 0;
      view.group.traverse((o) => (n += Number(o.castShadow)));
      return n;
    };
    scene.userData.strain = 2;
    view.update(0);
    expect(casting()).toBeGreaterThan(0);
    scene.userData.strain = 3;
    view.update(0);
    expect(casting()).toBe(0);
    expect(kart.castShadow).toBe(true);
    view.dispose();
  });
});
