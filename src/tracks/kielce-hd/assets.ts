import { isLight } from '../../game/touch';
import { drop } from '../../util/memory';
import { FRONT_PICTURES } from './front-list';
import { FONTS, MATERIALS, PICTURES, ROADS, type FontName, type RoadSurface } from './names';

/** Pictures of one size, one after the other, as a texture array wants them. */
export interface Layers {
  data: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
  depth: number;
}

/** What the pack of Kielce High-Res holds, decoded (made by scripts/kielce-hd). */
export interface KielceAssets {
  /**
   * For a phone or a tablet. Their browsers close a page that takes more than some 1–2 GB, pictures
   * on the GPU included, and in full this track does: they get a lighter one.
   */
  light: boolean;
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
  glow: Uint8Array;
}

let assets: KielceAssets | null = null;
/** The pictures, or null where there are none (tests without a browser). */
export const kielceAssets = () => assets;

let spent = false;
/**
 * Have the pictures been let go of, or are they too large or too small for the graphics chosen
 * since? Then the track needs unpacking again before it is built.
 */
export const kielceSpent = () => spent || (!!assets && assets.light !== isLight());
/** On a phone they are, as soon as a track has been built of them. */
export function spendKielce(): void {
  assets = null;
  spent = true;
}

type Files = Map<string, Uint8Array<ArrayBuffer>>;

function file(files: Files, name: string) {
  const f = files.get(name);
  if (!f) throw new Error(`The pack lacks ${name}`);
  return f;
}

const bitmap = (files: Files, name: string, width?: number, height = width) =>
  createImageBitmap(new Blob([file(files, name)]), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
    ...(width && { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' as const }),
  });

/** So many pictures of a kind are decoded at a time: all at once they would fill the memory. */
const AT_A_TIME = 4;

/** Decode pictures (each `per` layers high) into one array. */
async function layers(files: Files, names: string[], size: number, per = 1): Promise<Layers> {
  const bytes = size * size * 4;
  const data = new Uint8Array(bytes * per * names.length);
  const cv = new OffscreenCanvas(size, size);
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  let next = 0;
  const work = async () => {
    while (next < names.length) {
      const i = next++;
      const p = await bitmap(files, names[i]);
      const w = p.width;
      for (let k = 0; k < per; k++) {
        c.clearRect(0, 0, size, size);
        c.drawImage(p, 0, k * w, w, w, 0, 0, size, size);
        const pixels = c.getImageData(0, 0, size, size).data;
        data.set(pixels, (i * per + k) * bytes);
        drop(pixels.buffer);
      }
      p.close();
    }
  };
  await Promise.all(Array.from({ length: AT_A_TIME }, work));
  return { data, width: size, height: size, depth: per * names.length };
}

/** Which letters are in a font's first file, and which in its second. */
const LETTERS = {
  '': 'U+0000-00FF, U+0152-0153, U+2013-2014, U+2018-201E, U+2022, U+2026, U+20AC',
  '-ext': 'U+0100-0151, U+0154-024F, U+1E00-1EFF',
};

/** Makes a font of the shop signs known to the page. */
async function font(files: Files, name: FontName): Promise<void> {
  await Promise.all(
    Object.entries(LETTERS).map(async ([end, unicodeRange]) => {
      const data = file(files, `font-${name}${end}.woff2`);
      const face = new FontFace(`kielce-${name}`, data, { unicodeRange });
      // (A browser that can't read it paints the signs in a font of its own.)
      await face.load().then(
        (f) => document.fonts.add(f),
        () => {},
      );
    }),
  );
}

/** Decode everything, so that building the track needs no waiting. */
export async function unpackKielce(files: Files): Promise<void> {
  // Phones and small laptops get by with a quarter of the pixels. (Safari doesn't tell how much
  // memory there is.)
  const light = isLight();
  const small = light || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) < 8;
  const px = small ? 512 : 1024;
  const jpg = (names: readonly string[], end = '') => names.map((n) => `${n}${end}.jpg`);
  const road = async (name: RoadSurface) => {
    // (Tarmac's picture is as wide as a lane, the others half of that.)
    const size = light && !/asphalt|old/.test(name) ? 512 : small ? 1024 : undefined;
    const [colour, normal] = await Promise.all([
      bitmap(files, `${name}.jpg`, size),
      bitmap(files, `${name}_n.jpg`, small ? 512 : 1024),
    ]);
    return [name, { colour, normal }] as const;
  };
  const [colours, normals, pictures, fronts, roads, leaves, sky] = await Promise.all([
    layers(files, jpg(MATERIALS), px),
    layers(files, jpg(MATERIALS, '_n'), light ? px / 2 : px),
    layers(files, ['pictures.webp'], light ? 256 : 512, PICTURES.length),
    layers(files, jpg(FRONT_PICTURES), px),
    Promise.all(ROADS.map(road)),
    light ? bitmap(files, 'leaves.webp', 1024, 512) : bitmap(files, 'leaves.webp'),
    light ? bitmap(files, 'sky.jpg', 2048, 512) : bitmap(files, 'sky.jpg'),
    ...FONTS.map((f) => font(files, f)),
  ]);
  spent = false;
  assets = {
    light,
    colours,
    normals,
    pictures,
    fronts,
    roads: Object.fromEntries(roads) as KielceAssets['roads'],
    leaves,
    sky,
    // (A copy: a view would keep the whole pack.)
    glow: file(files, 'sky_env.bin').slice(),
  };
}
