import * as THREE from 'three';

type Words = { at: Int32Array; size: number };

/** An attribute the way the GPU gets it: directions in bytes, colours in two bytes each. */
function written(name: string, a: THREE.BufferAttribute): THREE.BufferAttribute {
  const to =
    name === 'normal'
      ? { array: new Int8Array(a.count * 4), one: 127 }
      : name === 'color'
        ? { array: new Uint16Array(a.count * 4).fill(65535), one: 65535 }
        : null;
  if (!to) return a;
  // (Four of them, though the last says nothing: the GPU wants each point to start at a word.)
  for (let i = 0; i < a.count; i++)
    for (let k = 0; k < a.itemSize; k++)
      to.array[i * 4 + k] = Math.round(a.array[i * a.itemSize + k] * to.one);
  return new THREE.BufferAttribute(to.array, 4, true);
}

/**
 * The same triangles in far less room, for want of memory on a phone: a point that several of them
 * have in common is kept once. `g`, whose every triangle has points of its own, is used up.
 */
export function compact(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.getAttribute('position')?.count ?? 0;
  if (g.index || !n) return g;
  const attributes = Object.entries(g.attributes).map(
    ([name, a]) => [name, written(name, a as THREE.BufferAttribute)] as const,
  );
  const words: Words[] = attributes.map(([, { array }]) => ({
    at: new Int32Array(array.buffer as ArrayBuffer, array.byteOffset, array.byteLength / 4),
    size: array.byteLength / 4 / n,
  }));
  const same = (a: number, b: number) => {
    for (const { at, size } of words)
      for (let k = 0; k < size; k++) if (at[a * size + k] !== at[b * size + k]) return false;
    return true;
  };
  // Each point there was, in the place its numbers lead to, or the next that is free.
  const places = new Int32Array(2 ** Math.ceil(Math.log2(n * 2))).fill(-1);
  const index = new Uint32Array(n);
  let kept = 0;
  for (let i = 0; i < n; i++) {
    let h = 17;
    for (const { at, size } of words)
      for (let k = 0; k < size; k++) {
        h = Math.imul(h ^ at[i * size + k], 0x9e3779b1);
        h ^= h >>> 15;
      }
    h &= places.length - 1;
    while (places[h] >= 0 && !same(places[h], i)) h = (h + 1) & (places.length - 1);
    if (places[h] < 0) {
      places[h] = kept;
      for (const { at, size } of words)
        for (let k = 0; k < size; k++) at[kept * size + k] = at[i * size + k];
      kept++;
    }
    index[i] = places[h];
  }
  const small = new THREE.BufferGeometry();
  for (const [name, { array, itemSize, normalized }] of attributes)
    small.setAttribute(
      name,
      new THREE.BufferAttribute(array.slice(0, kept * itemSize), itemSize, normalized),
    );
  // (65535 has a meaning of its own.)
  small.setIndex(new THREE.BufferAttribute(kept < 65536 ? new Uint16Array(index) : index, 1));
  return small;
}

/** Larger than this (m), and a sixteenth-bit step would show: see `squeeze`. */
const LARGE = 130;

/**
 * Writes down where a mesh's points are in two bytes each instead of four, as shares of how large
 * it is; the mesh itself is made so much larger instead. Steps of 2 mm at most.
 */
export function squeeze(m: THREE.Mesh): void {
  const g = m.geometry;
  const p = g.getAttribute('position');
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const half = Math.max(max.x - min.x, max.y - min.y, max.z - min.z) / 2;
  if (!(half > 0) || half * 2 > LARGE) return;
  const c = min.clone().add(max).multiplyScalar(0.5);
  const to = new Int16Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    to[i * 4] = Math.round(((p.getX(i) - c.x) / half) * 32767);
    to[i * 4 + 1] = Math.round(((p.getY(i) - c.y) / half) * 32767);
    to[i * 4 + 2] = Math.round(((p.getZ(i) - c.z) / half) * 32767);
  }
  g.setAttribute('position', new THREE.BufferAttribute(to, 4, true));
  g.boundingBox = g.boundingSphere = null;
  // (It is only ever moved, never turned; what hangs on it stays where it was.)
  m.position.add(c);
  m.scale.setScalar(half);
  for (const o of m.children) {
    o.position.sub(c).divideScalar(half);
    o.scale.divideScalar(half);
  }
}
