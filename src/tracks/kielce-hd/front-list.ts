import type { PictureName } from './pictures';

/** One photographed house front. */
interface Part {
  /** The picture in the pack, `<name>.jpg`, and what is carved out of it (see ./pictures). */
  picture: PictureName;
  /** Where on the whole front it ends (0..1); it starts where the one before it ends. */
  to: number;
  /** The other way round, as in a mirror. */
  mirror?: true;
}

/** The front of a building, from photographs of the real one. */
export interface Front {
  /** The corners of the building along it (x, z), from its left end to its right one. */
  line: [x: number, z: number][];
  parts: Part[];
}

/** The houses round the Rynek by their numbers, then those on Sienkiewicza. */
export const FRONTS: Front[] = [
  {
    line: [
      [-3.4, -46],
      [16.6, -39.9],
      [25.9, -41.3],
      [33, -41.2],
    ],
    parts: [
      { picture: 'rynek3a', to: 0.44 },
      { picture: 'rynek3b', to: 1 },
    ],
  },
  {
    line: [
      [33, -41.2],
      [63.5, -34.8],
    ],
    parts: [{ picture: 'rynek5', to: 1 }],
  },
  {
    line: [
      [71.7, 19.1],
      [50.7, 42.4],
    ],
    parts: [
      { picture: 'rynek10', to: 0.4 },
      { picture: 'rynek11', to: 1 },
    ],
  },
  {
    line: [
      [15.2, 50.4],
      [14.4, 47.4],
      [10, 40.7],
    ],
    parts: [{ picture: 'rynek14', to: 1 }],
  },
  {
    line: [
      [10, 40.7],
      [4.9, 34.7],
    ],
    parts: [{ picture: 'rynek15', to: 1 }],
  },
  {
    line: [
      [4.9, 34.7],
      [0.5, 28.9],
      [-6, 23.5],
    ],
    parts: [{ picture: 'rynek16', to: 1 }],
  },
  {
    line: [
      [-16.2, 11.6],
      [-25.9, 4.8],
    ],
    parts: [{ picture: 'rynek18', to: 1 }],
  },
  {
    line: [
      [-150.1, 97.1],
      [-167.9, 88.2],
    ],
    parts: [{ picture: 'bristol', to: 1 }],
  },
  {
    line: [
      [-370.1, -34.3],
      [-350, -24.7],
      [-346.6, -22.5],
    ],
    parts: [{ picture: 'sienkiewicza44', to: 1 }],
  },
  {
    line: [
      [-22.3, 158.6],
      [-45.9, 146.4],
    ],
    parts: [{ picture: 'sienkiewicza15', to: 1 }],
  },
  {
    line: [
      [-45.9, 146.4],
      [-48.4, 147.1],
      [-54.4, 153.4],
    ],
    parts: [{ picture: 'sienkiewicza15b', to: 1 }],
  },
  {
    line: [
      [-139.2, 84.2],
      [-113.9, 96.7],
    ],
    parts: [{ picture: 'sienkiewicza30', to: 1 }],
  },
  {
    line: [
      [-174.2, 66.8],
      [-143.6, 82],
    ],
    parts: [
      { picture: 'teatrb', to: 1 / 3 },
      { picture: 'teatr', to: 2 / 3 },
      { picture: 'teatrb', to: 1, mirror: true },
    ],
  },
  {
    line: [
      [-262, 20.3],
      [-244.5, 29.1],
    ],
    parts: [{ picture: 'sienkiewicza36', to: 1 }],
  },
  {
    line: [
      [-241.6, 28.1],
      [-237.9, 15],
      [-236.1, 8.3],
    ],
    parts: [{ picture: 'lesna18', to: 1 }],
  },
  {
    line: [
      [-279.6, 11.4],
      [-262, 20.3],
    ],
    parts: [{ picture: 'sienkiewicza38', to: 1 }],
  },
  {
    line: [
      [-300.2, 1.1],
      [-279.6, 11.4],
    ],
    parts: [{ picture: 'sienkiewicza40', to: 1 }],
  },
  {
    line: [
      [-290, 30.1],
      [-312.7, 18.6],
    ],
    parts: [{ picture: 'versal', to: 1 }],
  },
  {
    line: [
      [-482.8, -65],
      [-506.3, -76.3],
    ],
    parts: [{ picture: 'bank', to: 1 }],
  },
];

export const FRONT_PICTURES = [...new Set(FRONTS.flatMap((f) => f.parts.map((p) => p.picture)))];
