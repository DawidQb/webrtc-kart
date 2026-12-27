import { FRONT_PICTURES } from './front-list';
import { MATERIALS, PICTURES, ROADS, type RoadSurface } from './names';

/** Pictures of one size, one after the other, as a texture array wants them. */
export interface Layers {
  data: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
  depth: number;
}

/** What the pack of Kielce High-Res holds, decoded (made by scripts/kielce-hd). */
export interface KielceAssets {
  /** Colours of the materials; their normals (x, y) and roughness. */
  colours: Layers;
  normals: Layers;
  /** Windows and doors (their glass half transparent), and rooms behind shop windows. */
  pictures: Layers;
  /** Whole house fronts. */
  fronts: Layers;
  roads: Record<RoadSurface, { colour: ImageBitmap; normal: ImageBitmap }>;
  leaves: ImageBitmap;
  sky: ImageBitmap;
  /** 256 × 128 RGBE: the light from all round. */
  light: Uint8Array;
}

let assets: KielceAssets | null = null;
/** The pictures, or null where there are none (tests without a browser). */
export const kielceAssets = () => assets;

type Files = Map<string, Uint8Array<ArrayBuffer>>;

function file(files: Files, name: string) {
  const f = files.get(name);
  if (!f) throw new Error(`The pack lacks ${name}`);
  return f;
}

const bitmap = (files: Files, name: string, size?: number) =>
  createImageBitmap(new Blob([file(files, name)]), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
    ...(size && { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' as const }),
  });

/** Decode pictures (each `per` layers high) into one array. */
async function layers(files: Files, names: string[], size: number, per = 1): Promise<Layers> {
  const bytes = size * size * 4;
  const data = new Uint8Array(bytes * per * names.length);
  const cv = new OffscreenCanvas(size, size);
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  const pictures = await Promise.all(names.map((n) => bitmap(files, n)));
  pictures.forEach((p, i) => {
    const w = p.width;
    for (let k = 0; k < per; k++) {
      c.clearRect(0, 0, size, size);
      c.drawImage(p, 0, k * w, w, w, 0, 0, size, size);
      data.set(c.getImageData(0, 0, size, size).data, (i * per + k) * bytes);
    }
    p.close();
  });
  return { data, width: size, height: size, depth: per * names.length };
}

/** Decode everything, so that building the track needs no waiting. */
export async function unpackKielce(files: Files): Promise<void> {
  // Phones and small laptops get by with a quarter of the pixels.
  const small = ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) < 8;
  const px = small ? 512 : 1024;
  const jpg = (names: readonly string[], end = '') => names.map((n) => `${n}${end}.jpg`);
  const road = async (name: RoadSurface) => {
    const size = small ? 1024 : undefined;
    const [colour, normal] = await Promise.all([
      bitmap(files, `${name}.jpg`, size),
      bitmap(files, `${name}_n.jpg`, small ? 512 : 1024),
    ]);
    return [name, { colour, normal }] as const;
  };
  const [colours, normals, pictures, fronts, roads, leaves, sky] = await Promise.all([
    layers(files, jpg(MATERIALS), px),
    layers(files, jpg(MATERIALS, '_n'), px),
    layers(files, ['pictures.webp'], 512, PICTURES.length),
    layers(files, jpg(FRONT_PICTURES), px),
    Promise.all(ROADS.map(road)),
    bitmap(files, 'leaves.webp'),
    bitmap(files, 'sky.jpg'),
  ]);
  assets = {
    colours,
    normals,
    pictures,
    fronts,
    roads: Object.fromEntries(roads) as KielceAssets['roads'],
    leaves,
    sky,
    light: file(files, 'sky_env.bin'),
  };
}
