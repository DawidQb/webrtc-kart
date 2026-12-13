import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createKart, KART } from '../src/game/kart-physics';
import { KartView } from '../src/game/kart-view';
import { getTrack } from '../src/tracks';

const track = getTrack('coastal');

function setup() {
  const p = track.pointAt(20, 0);
  const k = createKart(track, p.x, p.z, p.yaw);
  const view = new KartView(0xff0000);
  const scene = new THREE.Scene();
  view.addTo(scene);
  const sparks = scene.children.find((c) => c instanceof THREE.Points) as THREE.Points;
  const liveSparks = () => {
    const pos = sparks.geometry.getAttribute('position');
    let n = 0;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) > -100) n++;
    return n;
  };
  return { k, view, liveSparks, pose: { x: k.x, y: k.y, z: k.z, yaw: k.yaw } };
}

describe('KartView effects', () => {
  it('emits sparks only once a drift reaches tier 1', () => {
    const { k, view, liveSparks, pose } = setup();
    k.drifting = true;
    k.driftDir = 1;
    k.driftCharge = KART.tier1 - 0.1;
    view.update(pose, k, 20, 1 / 60, 0);
    expect(liveSparks()).toBe(0);
    k.driftCharge = KART.tier1 + 0.1;
    for (let i = 0; i < 5; i++) view.update(pose, k, 20, 1 / 60, i / 60);
    expect(liveSparks()).toBeGreaterThan(5);
    // Sparks fade after the drift ends.
    k.drifting = false;
    for (let i = 0; i < 60; i++) view.update(pose, k, 20, 1 / 60, i / 60);
    expect(liveSparks()).toBe(0);
  });

  it('shows the boost flame only while boosting', () => {
    const { k, view, pose } = setup();
    const flame = () => {
      let visible = false;
      view.root.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshBasicMaterial)
          visible = o.visible;
      });
      return visible;
    };
    view.update(pose, k, 20, 1 / 60, 0);
    expect(flame()).toBe(false);
    k.boost = 0.5;
    view.update(pose, k, 20, 1 / 60, 0);
    expect(flame()).toBe(true);
  });
});
