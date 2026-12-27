/**
 * A pack: many small files (textures, a sky) in one, so that a track's pictures are a single
 * download. Layout: length of the index (4 bytes, little endian) | index (JSON) | the files.
 * Shared by the build (Node) and the game (browser).
 */
type Index = Record<string, [offset: number, length: number]>;

export function writePack(files: Record<string, Uint8Array>): Uint8Array<ArrayBuffer> {
  const index: Index = {};
  let at = 0;
  for (const [name, data] of Object.entries(files)) {
    index[name] = [at, data.length];
    at += data.length;
  }
  const head = new TextEncoder().encode(JSON.stringify(index));
  const out = new Uint8Array(4 + head.length + at);
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  for (const [name, data] of Object.entries(files)) out.set(data, 4 + head.length + index[name][0]);
  return out;
}

/** The files in a pack (views into it, not copies). */
export function readPack(pack: Uint8Array<ArrayBuffer>): Map<string, Uint8Array<ArrayBuffer>> {
  if (pack.length < 4) throw new Error('Damaged pack');
  const size = new DataView(pack.buffer, pack.byteOffset).getUint32(0, true);
  const start = 4 + size;
  if (start > pack.length) throw new Error('Damaged pack');
  const index = JSON.parse(new TextDecoder().decode(pack.subarray(4, start))) as Index;
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const [name, [at, length]] of Object.entries(index)) {
    if (start + at + length > pack.length) throw new Error('Damaged pack');
    files.set(name, pack.subarray(start + at, start + at + length));
  }
  return files;
}
