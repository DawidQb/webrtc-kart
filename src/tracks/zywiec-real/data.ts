import { TownMap, type RawMap } from '../real-town/map';
import raw from './data.json';

export type PlaceName =
  | 'rynekTo'
  | 'komorowskich'
  | 'witosa'
  | 'rondo'
  | 'kopernika'
  | 'railSporysz'
  | 'bridgeFrom'
  | 'bridgeTo'
  | 'sporyskaTo'
  | 'grojec'
  | 'climbFrom'
  | 'climbTo'
  | 'amfiteatr'
  | 'footFrom'
  | 'footTo'
  | 'railPark'
  | 'witosaPark'
  | 'aleja'
  | 'alejaTo'
  | 'pond'
  | 'castleGarden'
  | 'gateFrom'
  | 'gateTo'
  | 'kosciuszki'
  | 'rynekFrom';

/** The real Żywiec; the origin is on the Rynek, at 340 m a.s.l. */
export const MAP = new TownMap<PlaceName>(raw as unknown as RawMap);
/** Where things are along the lap (fractions, in driving order). */
export const PLACES = MAP.places;
/** Landmarks: centre x, z, turn of the long side, length, width of the real footprint. */
export const LANDMARK_SITES = MAP.landmarks;
