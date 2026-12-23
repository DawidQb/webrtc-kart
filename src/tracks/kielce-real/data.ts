import { TownMap, type RawMap } from '../real-town/map';
import raw from './data.json';

export type PlaceName =
  | 'rynekTo'
  | 'sienkiewicza'
  | 'artystowFrom'
  | 'artystow'
  | 'bridgeFrom'
  | 'bridgeTo'
  | 'paderewskiego'
  | 'stationSquare'
  | 'zelazna'
  | 'busFrom'
  | 'busNorth'
  | 'busTo'
  | 'czarnowska'
  | 'rondoFrom'
  | 'rondoTo'
  | 'silnicaFrom'
  | 'silnicaTo'
  | 'nowySwiat'
  | 'warszawska'
  | 'koronaTo'
  | 'tysiaclecia'
  | 'politechnika'
  | 's74'
  | 'szydlowek'
  | 'zapolskiej'
  | 'orzeszkowej'
  | 'school'
  | 'orzeszkowejTo'
  | 'solidarnosci'
  | 'echoFrom'
  | 'echoTo'
  | 'ixWiekow'
  | 'bodzentynska'
  | 'rynekFrom';

/** The real Kielce; the origin is on the Rynek, at 250 m a.s.l. */
export const MAP = new TownMap<PlaceName>(raw as unknown as RawMap);
/** Where things are along the lap (fractions, in driving order). */
export const PLACES = MAP.places;
/** Landmarks: centre x, z, turn of the long side, length, width of the real footprint. */
export const LANDMARK_SITES = MAP.landmarks;
