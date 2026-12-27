import { baltic } from './baltic';
import { coastal } from './coastal';
import { kielce } from './kielce';
import { kielceHd } from './kielce-hd';
import { kielceReal } from './kielce-real';
import { malta } from './malta';
import { neon } from './neon';
import { neukoellnReal } from './neukoelln-real';
import { paintings } from './paintings';
import { reef } from './reef';
import { pigeons } from './pigeons';
import { Track } from './track';
import { zywiec } from './zywiec';
import { zywiecReal } from './zywiec-real';
import type { TrackDef, TrackId } from './types';

export const TRACK_DEFS: Partial<Record<TrackId, TrackDef>> = {
  coastal,
  neon,
  zywiec,
  kielce,
  'zywiec-real': zywiecReal,
  'kielce-real': kielceReal,
  'neukoelln-real': neukoellnReal,
  pigeons,
  baltic,
  malta,
  paintings,
  reef,
  'kielce-hd': kielceHd,
};

const cache = new Map<TrackId, Track>();

export function getTrack(id: TrackId): Track {
  let t = cache.get(id);
  if (!t) {
    const def = TRACK_DEFS[id];
    if (!def) throw new Error(`Unknown track ${id}`);
    t = new Track(def);
    cache.set(id, t);
  }
  return t;
}

export { Track } from './track';
export type { TrackDef, TrackId } from './types';
export { TRACK_IDS, isTrackId } from './types';
