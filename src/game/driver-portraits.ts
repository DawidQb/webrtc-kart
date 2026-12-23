import * as THREE from 'three';
import { buildDriver } from './driver-model';
import type { DriverId } from './drivers';

const SIZE = 192;

/** Head-and-shoulders picture of a driver (transparent PNG, as a data URL). */
export function renderPortrait(renderer: THREE.WebGLRenderer, id: DriverId): string {
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight(0xfff3e0, 2.6);
  sun.position.set(3, 5, 6);
  scene.add(new THREE.HemisphereLight(0xe6f0ff, 0x6b6480, 1.9), sun);
  const { object, disposables } = buildDriver(id);
  scene.add(object);
  const camera = new THREE.PerspectiveCamera(27, 1, 0.1, 20);
  camera.position.set(1.2, 1.95, 3.7);
  camera.lookAt(0, 1.6, -0.15);

  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { samples: 4 });
  const before = {
    target: renderer.getRenderTarget(),
    color: renderer.getClearColor(new THREE.Color()),
    alpha: renderer.getClearAlpha(),
  };
  const px = new Uint8Array(SIZE * SIZE * 4);
  try {
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, px);
  } finally {
    renderer.setRenderTarget(before.target);
    renderer.setClearColor(before.color, before.alpha);
    target.dispose();
    sun.dispose();
    for (const d of disposables) d.dispose();
  }

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const from = ((SIZE - 1 - y) * SIZE + x) * 4; // WebGL rows go bottom-up
      const to = (y * SIZE + x) * 4;
      const a = px[from + 3];
      // Render targets hold linear, alpha-weighted colours; an image wants plain sRGB.
      for (let k = 0; k < 3; k++) img.data[to + k] = a ? toSrgb(px[from + k] / a) : 0;
      img.data[to + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

function toSrgb(linear: number): number {
  const v = Math.min(1, linear);
  return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
}
