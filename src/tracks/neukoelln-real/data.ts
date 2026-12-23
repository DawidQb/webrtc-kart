import { TownMap, type RawMap } from '../real-town/map';
import raw from './data.json';

export type PlaceName =
  | 'weser'
  | 'reuterplatz'
  | 'reuterstr'
  | 'kreuzung'
  | 'sonnenallee'
  | 'pannier'
  | 'fulda'
  | 'erk'
  | 'innstr'
  | 'hertzberg'
  | 'richardplatz'
  | 'schmiede'
  | 'kmPlatz'
  | 'kms'
  | 'werbellin'
  | 'altePost'
  | 'rathaus'
  | 'arcaden'
  | 'flughafen'
  | 'hermannstr'
  | 'boddin'
  | 'herrfurth'
  | 'platzFrom'
  | 'platzTo'
  | 'feldFrom'
  | 'runway'
  | 'runwayTo'
  | 'feldTo'
  | 'columbia'
  | 'moschee'
  | 'parkFrom'
  | 'parkTo'
  | 'hasenheide'
  | 'neueWelt';

/** The real Neukölln; the origin is on Hermannplatz, at 30 m a.s.l. */
export const MAP = new TownMap<PlaceName>(raw as unknown as RawMap);
/** Where things are along the lap (fractions, in driving order). */
export const PLACES = MAP.places;
/** Landmarks: centre x, z, turn of the long side, length, width of the real footprint. */
export const LANDMARK_SITES = MAP.landmarks;
