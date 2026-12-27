/**
 * What the pack's pictures are, in the order in which scripts/kielce-hd/build.py puts them.
 */

/** Materials, the metres one picture shows, and its mean brightness (linear), to be tinted from. */
const TABLE = {
  plaster: [1.8, 0.627],
  worn: [2, 0.623],
  tiles: [2.6, 0.425],
  slate: [1.5, 0.348],
  sheet: [2, 0.546],
  bitumen: [6, 0.52],
  concrete: [2.7, 0.623],
  brick: [1, 0.355],
  stone: [2, 0.59],
  wood: [2, 0.443],
  bark: [1, 0.075],
  gravel: [2, 0.06],
  grass: [2, 0.19],
} as const;

export type MaterialName = keyof typeof TABLE;
export const MATERIALS = Object.keys(TABLE) as MaterialName[];
export const MATERIAL_SIZES = MATERIALS.map((m) => TABLE[m][0]);
export const MATERIAL_MEANS = MATERIALS.map((m) => TABLE[m][1]);

/** The ground's own pictures, twice as sharp. */
export const ROADS = ['setts', 'fans', 'paving', 'asphalt', 'old'] as const;
export type RoadSurface = (typeof ROADS)[number];

/** Windows and doors cut out of photographs of Sienkiewicza, then thirteen rooms. */
export const WINDOWS = [
  'lace',
  'plants',
  'blind',
  'brown',
  'bars',
  'dark',
  'dark2',
  'archBrown',
  'archWhite',
  'balcony',
  'glassDoor',
  'shopCurtain',
  'shopSport',
] as const;
export type WindowName = (typeof WINDOWS)[number];
export const ROOMS = 13;
export const PICTURES = [
  ...WINDOWS,
  ...Array.from({ length: ROOMS }, (_, i) => `room${i}` as const),
];

/** The fonts of the shop signs (each in two files: Polish letters are in the second). */
export const FONTS = [
  'abril-fatface',
  'bree-serif',
  'cinzel',
  'kaushan-script',
  'lobster',
  'oswald',
  'pacifico',
  'playfair-display',
  'poppins',
  'righteous',
] as const;
export type FontName = (typeof FONTS)[number];
/** What CSS calls a font once the pack is open; without it, something similar. */
export const fontFamily = (f: FontName): string => {
  const like = ['cinzel', 'playfair-display', 'bree-serif', 'abril-fatface'].includes(f)
    ? 'Georgia, serif'
    : ['lobster', 'pacifico', 'kaushan-script'].includes(f)
      ? 'cursive'
      : 'system-ui, sans-serif';
  return `"kielce-${f}", ${like}`;
};
