import { TRACK_DEFS } from '../tracks';
import type { TrackId } from '../tracks/types';
import { h } from './dom';

/** Who made the map data of a track, shown under the track cards (nothing for most tracks). */
export function trackCredits(id: TrackId): HTMLElement | string {
  const credits = TRACK_DEFS[id]?.credits;
  return credits ? h('p', { class: 'track-credits' }, credits) : '';
}
