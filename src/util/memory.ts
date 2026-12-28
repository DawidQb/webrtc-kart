import type * as THREE from 'three';

type Buffer = ArrayBuffer & { transfer?(bytes?: number): ArrayBuffer };

/**
 * The same numbers in more or less room. The room they had is free at once, where the browser can
 * do that (Safari from 17.4 on), and not whenever it next tidies up: until then a phone may have
 * run out of memory.
 */
export function moved(from: ArrayBuffer, bytes: number): ArrayBuffer {
  const b = from as Buffer;
  if (b.transfer) return b.transfer(bytes);
  const to = new ArrayBuffer(bytes);
  new Uint8Array(to).set(new Uint8Array(from, 0, Math.min(bytes, from.byteLength)));
  return to;
}

/** Frees a buffer that nobody wants any more. */
export function drop(b: ArrayBufferLike): void {
  (b as Buffer).transfer?.(0);
}

/** Empties a canvas: Safari keeps them for long after their last use, unless nothing is in them. */
export function empty(canvas: { width?: number; height?: number }): void {
  canvas.width = canvas.height = 0;
}

/**
 * Lets go of a picture once the GPU has it, for want of memory on a phone. (Should the browser take
 * the GPU away for a while it can't be sent again: see app.ts.)
 */
export function sendPictureOnce(t: THREE.Texture): void {
  t.onUpdate = () => {
    t.onUpdate = null;
    const image = t.source.data as Partial<ImageBitmap & HTMLCanvasElement> | null;
    t.source.data = null;
    image?.close?.();
    if (image?.getContext) empty(image);
  };
}

/**
 * Lets go of a mesh's numbers once the GPU has them, for want of memory on a phone. Should the
 * browser ever take the GPU away for a while, they can't be sent again: `spent` tells (see app.ts).
 */
export function sendOnce(m: THREE.Mesh): void {
  const g = m.geometry;
  g.computeBoundingSphere();
  for (const a of [...Object.values(g.attributes), g.index] as (THREE.BufferAttribute | null)[])
    a?.onUpload(function (this: THREE.BufferAttribute) {
      // (An empty one: it still tells which kind of numbers they are.)
      this.array = new (this.array.constructor as new (n: number) => THREE.TypedArray)(0);
      m.userData.spent = true;
    });
}
