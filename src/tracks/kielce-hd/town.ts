import { buildLandmarks } from '../kielce-real/landmarks';
import { KIELCE } from '../kielce-real/town';
import type { Building } from '../real-town/map';
import type { Lettering, Section, Town } from '../real-town/spec';
import { artistsSquare, civitas } from './artists';
import { ARTISTS_BLOCK, OFF_WHITE, STOREYS } from './artists-block';
import { buildCampus, campus, campusFacades, campusLetters, isCampus } from './campus';
import { hedwigChurch, isNave } from './church';
import { ZEBRAS } from './crossings';
import { hostel, middle, storeysOf } from './flats';
import { estateGround, estateTrees } from './estate';
import { groundUnder } from './footing';
import { gateGround, isGate, politechnikaGate, SQUARE } from './gate';
import { alongLap, LAP, nearer, PLACES } from './lap';
import { koronaGround, koronaLetters, koronaPlaza, withoutPlaza } from './korona';
import type { HdMasonry } from './masonry';
import { BEND, buildSchools, isCollege, schoolFacades, schoolParts } from './school';
import { squareSigns, throughSquare } from './square';
import { buildStatues } from './statues';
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
  { at: [-35.3, 160.4], floors: 2.5, hex: 0xdcc598, photo: true }, // Sienkiewicza 15
  { at: [-127, 85.7], floors: 3.45, hex: 0xe0bd98, photo: true }, // Sienkiewicza 30
  { at: [-165.8, 64.4], floors: 3.6, hex: 0xe4e0d4, photo: true }, // the theatre
  { at: [-249.7, 18.6], floors: 3.55, hex: 0xdcbfa8, photo: true }, // Sienkiewicza 36
  { at: [-242, 10], floors: 3.55, hex: 0xdcbfa8, photo: true }, // and its wing in Leśna
  { at: [-245.5, -11.6], floors: 3.55, hex: 0xdcbfa8 },
  { at: [-268.5, 12.2], floors: 3.6, hex: 0xe6e0cc, photo: true }, // Sienkiewicza 38
  { at: [-285.6, 3.3], floors: 3.8, hex: 0xc9a288, photo: true }, // Sienkiewicza 40
  { at: [-305.2, 29.2], floors: 3.65, hex: 0xe8e6e0, photo: true }, // Hotel Versal
  { at: [-495, -62.1], floors: 3.1, hex: 0xe8c3a8, photo: true }, // the bank at Sienkiewicza 47
  { at: ARTISTS_BLOCK, floors: STOREYS, hex: OFF_WHITE }, // the west side of Plac Artystów
  { at: [-250, 124], floors: 2.2, hex: 0xcdc5b8, photo: true, roof: 'hip' }, // Kapitulna 2, the gallery
  { at: [-240, 111], floors: 2.2, hex: 0xcdc5b8, photo: true, roof: 'hip' }, // and its wing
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

/** A row of stalls that the map has right before the shops of Sienkiewicza 58. */
const isStall = (b: Building) => b.type === 'shed' && inside(b, [-555, -126]);

const buildings = () => [
  ...KIELCE.map
    .buildings()
    .filter((b) => ![isNave, isGate, isCampus, isCollege, isStall].some((own) => own(b)))
    .flatMap((b): Building | Building[] => {
      const known = b.dist < 60 && HOUSES.find((h) => inside(b, h.at));
      if (known) return { ...b, floors: known.floors, roof: known.roof ?? b.roof };
      if (b.type === 'block') return storeysOf(b);
      if (b.type === 'public' && hostel(middle(b.ring)))
        return { ...b, type: 'block', roof: 'flat' };
      return schoolParts(b) ?? b;
    })
    .map(nearer),
  ...campus(),
];

/** Letters that hang in front of their wall, clear of its eaves, and stand out from it. */
const hung = (l: Lettering): Lettering => {
  if (l.text === 'KIELCE') return { ...l, up: 13.2 };
  if (l.text !== 'GALERIA ECHO' || l.bend) return l;
  // (The map's wall is a step further out than the plain town's letters.)
  const [nx, nz] = [0.753, 0.658];
  return { ...l, x: l.x + nx * 1.1, z: l.z + nz * 1.1, face: [nx, nz], fg: '#a3222b' };
};

const PLAIN = alongLap(KIELCE);

/** The lap's sections, with an own railing round the bend by the school. */
const sections = PLAIN.sections.flatMap((s): Section[] => {
  const [a, b] = BEND;
  if (a < s.from || a >= s.to) return [s];
  return [
    { ...s, to: a },
    { ...s, from: a, to: b, left: 'own', right: 'own' },
    { ...s, from: b },
  ];
});

/** Kielce, corrected where photographs show better. */
/** On the beam over the start (its middle is at x, z), for those before it and behind it. */
const GANTRY = [1, -1].map((side): Lettering => {
  const face: [number, number] = [0.981 * side, 0.193 * side];
  return {
    x: 60.03 + face[0] * 0.17,
    z: -27.14 + face[1] * 0.17,
    ground: [60.03, -27.14],
    up: 5.93,
    face,
    w: 7.4,
    h: 0.86,
    fg: '#ffffff',
    text: 'START  ·  META',
  };
});

export const KIELCE_HD: Town = {
  ...PLAIN,
  wholeBanners: true,
  zebras: ZEBRAS,
  // More people have come to see this one.
  people: PLAIN.people!.map(([from, to, every]) => [from, to, every * 0.62]),
  sections,
  map: Object.create(KIELCE.map, {
    lap: { value: LAP },
    places: { value: PLACES },
    buildings: { value: buildings },
    ground: { value: () => [...koronaGround(), ...gateGround(), ...estateGround()] },
    trees: { value: () => withoutPlaza(KIELCE.map, SQUARE) },
  }) as Town['map'],
  get trees() {
    return [...KIELCE.trees, ...estateTrees()];
  },
  // (The lamps round the Rynek have the same cast feet as those in Sienkiewicza.)
  lamps: PLAIN.lamps.map((l) => (l.kind === 'lantern' ? { ...l, kind: 'crook' } : l)),
  landmarks: (m, t, terrain) => {
    buildLandmarks(m, t, terrain, {
      hall: (y) => hdTownHall(m as HdMasonry, y),
      plaza: () => koronaPlaza(m as HdMasonry, terrain),
      statues: () => {
        buildStatues(m as HdMasonry, terrain);
        throughSquare(m as HdMasonry, t);
        artistsSquare(m as HdMasonry, t, groundUnder(t, KIELCE_HD, terrain));
      },
      places: PLACES,
      tucked: true,
    });
    hedwigChurch(m as HdMasonry, terrain);
    politechnikaGate(m as HdMasonry, terrain);
    buildCampus(m as HdMasonry, terrain);
    buildSchools(m as HdMasonry, t, terrain);
  },
  signs: squareSigns(PLAIN.signs),
  letters: [
    ...koronaLetters(KIELCE.letters ?? []).map(hung),
    ...campusLetters(),
    ...GANTRY,
    civitas(0.86),
  ],
  facades: [
    ...HOUSES.map(({ at, hex, photo }) => ({ at, hex, ...(photo && { shops: false as const }) })),
    ...campusFacades(),
    ...schoolFacades,
  ],
};
