import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getTrack } from '../src/tracks';
import { kielceAssets, unpackKielce } from '../src/tracks/kielce-hd/assets';
import { HdMasonry, sendOnce } from '../src/tracks/kielce-hd/masonry';
import { CODE } from '../src/tracks/kielce-hd/materials';

const t = getTrack('kielce-hd');
const corners = (n: THREE.Object3D, name: RegExp) => {
  let count = 0;
  n.traverse((o) => {
    if (o instanceof THREE.Mesh && name.test(o.name))
      count += o.geometry.getAttribute('position').count;
  });
  return count;
};

describe('Kielce High-Res on a phone', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Opens a pack without any real pictures in it, on some device. */
  const open = async (device: { touch: boolean; deviceMemory?: number }) => {
    let [now, most] = [0, 0];
    vi.stubGlobal('location', { search: '' });
    vi.stubGlobal('navigator', { deviceMemory: device.deviceMemory });
    vi.stubGlobal('matchMedia', () => ({ matches: device.touch }));
    vi.stubGlobal('document', { fonts: { add() {} } });
    vi.stubGlobal(
      'FontFace',
      class {
        load = async () => this;
      },
    );
    vi.stubGlobal('createImageBitmap', async () => {
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r));
      now--;
      return { width: 1024, height: 1024, close() {} };
    });
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor(readonly width: number) {}
        getContext = () => ({
          clearRect() {},
          drawImage() {},
          getImageData: (_x: number, _y: number, w: number, h: number) => ({
            data: new Uint8ClampedArray(w * h * 4),
          }),
        });
      },
    );
    const pack = new Uint8Array(1000);
    const files = new Map<string, Uint8Array<ArrayBuffer>>();
    files.get = () => pack.subarray(100, 200);
    await unpackKielce(files);
    return { ...kielceAssets()!, most, pack };
  };

  it('has smaller pictures, though Safari does not say how little memory there is', async () => {
    const phone = await open({ touch: true });
    expect(phone.light).toBe(true);
    expect([phone.colours, phone.normals, phone.fronts].map((l) => l.width)).toEqual([
      512, 512, 512,
    ]);
    // (Neither does it on a Mac, which has enough.)
    const mac = await open({ touch: false });
    expect(mac.light).toBe(false);
    expect(mac.colours.width).toBe(1024);
    const laptop = await open({ touch: false, deviceMemory: 4 });
    expect(laptop.light).toBe(false);
    expect(laptop.colours.width).toBe(512);
  });

  it('decodes a few pictures at a time, and lets go of the pack', async () => {
    const { most, glow, pack } = await open({ touch: true });
    expect(most).toBeLessThan(35);
    expect(glow.buffer).not.toBe(pack.buffer);
    expect(glow).toHaveLength(100);
  });

  it('shows relief less far, and the simple form of what is on the roofs', () => {
    const build = (light: boolean) => {
      const m = new HdMasonry(t, () => 0, light);
      const p = t.pointAt(100, 0);
      const square = [0, 1, 2, 3].map((i) => [p.x + (i % 3 ? 1 : 0), i > 1 ? 1 : 0, p.z]);
      const uv = [0, 1, 2, 3].map(() => [0, 0]);
      const { near, far } = m.aloft(p.x, p.z);
      for (let i = 0; i < 10; i++) near(square, uv, CODE.paint, 0xffffff);
      far(square, uv, CODE.paint, 0xffffff);
      const { lods } = m.buildNear(new THREE.MeshBasicMaterial());
      const cell = lods[0].children[0].children[0] as THREE.LOD;
      return {
        near: corners(cell, /^relief/),
        far: corners(cell, /^walls/),
        until: cell.levels[1].distance,
      };
    };
    expect(build(false)).toEqual({ near: 40, far: 4, until: 120 });
    expect(build(true)).toEqual({ near: 4, far: 4, until: 70 });
  });

  it('lets go of the numbers once the GPU has them, and says so', () => {
    const m = new THREE.Mesh(new THREE.BoxGeometry());
    sendOnce(m);
    const { attributes, index, boundingSphere } = m.geometry;
    const all = [...Object.values(attributes), index!] as THREE.BufferAttribute[];
    expect(boundingSphere!.radius).toBeGreaterThan(0.8);
    expect(all.every((a) => a.array.length > 0)).toBe(true);
    expect(m.userData.spent).toBeUndefined();
    for (const a of all) a.onUploadCallback();
    expect(all.every((a) => a.array === null && a.count > 0)).toBe(true);
    expect(m.userData.spent).toBe(true);
  });
});
