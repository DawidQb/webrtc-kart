import { Sea } from './baltic/sea';
import { Day } from './malta/day';
import { Night } from './paintings/night';
import { Tide } from './reef/tide';
import type { Track, World } from './track';

/** What takes part in a race on this track besides the karts (nothing, on most of them). */
export function worldOf(track: Track, laps = track.def.laps ?? 1): World | null {
  switch (track.def.world) {
    case 'sea':
      return new Sea(track);
    case 'malta':
      return new Day(track, laps);
    case 'museum':
      return new Night(track, laps);
    case 'reef':
      return new Tide(track, laps);
    default:
      return null;
  }
}
