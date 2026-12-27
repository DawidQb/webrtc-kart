import { LAP, moved } from './kielce-hd/lap';
import { kielceReal } from './kielce-real';
import type { TrackDef } from './types';

/**
 * The true-scale Kielce once more, as close to photographs as the game gets: the same lap, but for
 * a turn round Plac Artystów to meet Kiełek the boar, with photographed materials and sky, house
 * fronts after pictures of the real ones, windows and mouldings in relief, and long shadows. How
 * it looks is in ./kielce-hd/; its pictures come as a pack of their own.
 */
export const kielceHd: TrackDef = {
  ...kielceReal,
  id: 'kielce-hd',
  pack: 'kielce-hd',
  points: LAP,
  paved: kielceReal.paved!.map(([from, to]) => [moved(from), moved(to)]),
  boostPads: kielceReal.boostPads.map((b) => ({ ...b, at: moved(b.at) })),
  itemRows: kielceReal.itemRows.map((r) => ({ ...r, at: moved(r.at) })),
  credits: `${kielceReal.credits} · Photos, adapted: Zala (CC BY-SA 4.0), Justynaw14 (CC BY-SA 3.0 pl), Radosław Drożdżewski (CC BY-SA 4.0), Robert Niedźwiedzki (CC BY 4.0), Wikimedia Commons · Built after photos by ceresina, Jakub Hałun (CC BY-SA 3.0), Jarosław Kruk, Jakub T. Jankiewicz (CC BY-SA 4.0), Awoobis (CC BY 4.0), Kieleckie Inwestycje (inwestycje.kielce.pl) · Poly Haven (CC0) · Fonts (SIL OFL 1.1): Abril Fatface, Bree Serif, Cinzel, Kaushan Script, Lobster, Oswald, Pacifico, Playfair Display, Poppins, Righteous`,
  theme: {
    ...kielceReal.theme,
    // The sun of the photographed sky.
    light: {
      ...kielceReal.theme.light!,
      dir: [-64.4, 62.7, 48.2],
      sun: 0xffedd2,
      intensity: 6,
      // (Light from the sky comes from its picture.)
      fill: 0.12,
      shadows: 230,
    },
    film: 0.8,
  },
};
