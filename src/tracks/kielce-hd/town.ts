import { buildLandmarks } from '../kielce-real/landmarks';
import { KIELCE } from '../kielce-real/town';
import type { Building } from '../real-town/map';
import type { Section, Town } from '../real-town/spec';
import { buildCampus, campus, campusFacades, campusLetters, isCampus } from './campus';
import { hedwigChurch, isNave } from './church';
import { hostel, middle, storeysOf } from './flats';
import { estateGround, estateTrees } from './estate';
import { gateGround, isGate, politechnikaGate, SQUARE } from './gate';
import { koronaGround, koronaLetters, koronaPlaza, withoutPlaza } from './korona';
import type { HdMasonry } from './masonry';
import { BEND, buildSchools, isCollege, schoolFacades, schoolParts } from './school';
import { hdTownHall } from './town-hall';

/**
 * Houses seen on photographs, by a point inside each: their height in the town's storeys of
 * 3.6 m (real ones here have fewer and taller ones), and the colour of their walls.
 */
const HOUSES: {
  at: [x: number, z: number];
  floors: number;
  hex: number;
  photo?: true;
  roof?: 'hip';
}[] = [
  { at: [16, -48], floors: 2.45, hex: 0xe6dfd2, photo: true }, // Rynek 3
  { at: [50, -45], floors: 2.7, hex: 0xeadfb4, photo: true }, // Rynek 5
  { at: [66, 35], floors: 2.3, hex: 0xb9c9b4, photo: true }, // Rynek 10 and 11
  { at: [53, 49], floors: 2.3, hex: 0xdcb3a5 }, // Rynek 12
  { at: [55, 60], floors: 2.3, hex: 0xdcb3a5 },
  { at: [8, 48], floors: 2.4, hex: 0xece7dc, photo: true }, // Rynek 14
  { at: [0, 44], floors: 2.2, hex: 0xefdccb, photo: true }, // Rynek 15
  { at: [-6, 32], floors: 3.7, hex: 0xe9c98a, photo: true }, // Rynek 16
  { at: [-15, 24], floors: 2, hex: 0xd9b5a6 }, // Rynek 17
  { at: [-28, 18], floors: 2.4, hex: 0xb4b3b0, photo: true, roof: 'hip' }, // Rynek 18
  { at: [-160, 98], floors: 3.8, hex: 0xe8d3bd, photo: true }, // Sienkiewicza 21, Hotel Bristol
  { at: [-355, -33], floors: 3.7, hex: 0xd8c0a4, photo: true }, // Sienkiewicza 44
  { at: [-131, 110], floors: 4, hex: 0xecdcbb }, // Sienkiewicza 19
];

const inside = ({ ring }: Building, [x, z]: [number, number]) => {
  let odd = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2)
    if (
      ring[i + 1] > z !== ring[j + 1] > z &&
      x < ((ring[j] - ring[i]) * (z - ring[i + 1])) / (ring[j + 1] - ring[i + 1]) + ring[i]
    )
      odd = !odd;
  return odd;
};

const buildings = () => [
  ...KIELCE.map
    .buildings()
    .filter((b) => ![isNave, isGate, isCampus, isCollege].some((own) => own(b)))
    .flatMap((b): Building | Building[] => {
      const known = b.dist < 40 && HOUSES.find((h) => inside(b, h.at));
      if (known) return { ...b, floors: known.floors, roof: known.roof ?? b.roof };
      if (b.type === 'block') return storeysOf(b);
      if (b.type === 'public' && hostel(middle(b.ring)))
        return { ...b, type: 'block', roof: 'flat' };
      return schoolParts(b) ?? b;
    }),
  ...campus(),
];

/** The lap's sections, with an own railing round the bend by the school. */
const sections = KIELCE.sections.flatMap((s): Section[] => {
  const [a, b] = BEND;
  if (a < s.from || a >= s.to) return [s];
  return [
    { ...s, to: a },
    { ...s, from: a, to: b, left: 'own', right: 'own' },
    { ...s, from: b },
  ];
});

/** Kielce, corrected where photographs show better. */
export const KIELCE_HD: Town = {
  ...KIELCE,
  // More people have come to see this one.
  people: KIELCE.people!.map(([from, to, every]) => [from, to, every * 0.62]),
  sections,
  map: Object.create(KIELCE.map, {
    buildings: { value: buildings },
    ground: { value: () => [...koronaGround(), ...gateGround(), ...estateGround()] },
    trees: { value: () => withoutPlaza(KIELCE.map, SQUARE) },
  }) as Town['map'],
  get trees() {
    return [...KIELCE.trees, ...estateTrees()];
  },
  // (The lamps of the Rynek have the same cast feet as those in Sienkiewicza.)
  lamps: KIELCE.lamps.map((l) => (l.from < 0.01 ? { ...l, kind: 'crook' } : l)),
  landmarks: (m, t, terrain) => {
    buildLandmarks(m, t, terrain, {
      hall: (y) => hdTownHall(m as HdMasonry, y),
      plaza: () => koronaPlaza(m as HdMasonry, terrain),
    });
    hedwigChurch(m as HdMasonry, terrain);
    politechnikaGate(m as HdMasonry, terrain);
    buildCampus(m as HdMasonry, terrain);
    buildSchools(m as HdMasonry, t, terrain);
  },
  letters: [...koronaLetters(KIELCE.letters ?? []), ...campusLetters()],
  facades: [
    ...HOUSES.map(({ at, hex, photo }) => ({ at, hex, ...(photo && { shops: false as const }) })),
    ...campusFacades(),
    ...schoolFacades,
  ],
};
