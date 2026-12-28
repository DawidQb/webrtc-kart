import { TRACK_DEFS } from './index';
import { fetchPack, type Progress } from './pack-loader';
import { kielceSpent, unpackKielce } from './kielce-hd/assets';
import type { TrackId } from './types';

/** Makes a pack's files ready to build a track from them (decoded, but not yet on the GPU). */
const UNPACK: Record<string, (files: Map<string, Uint8Array<ArrayBuffer>>) => Promise<void>> = {
  'kielce-hd': unpackKielce,
};

/** Packs whose files have been let go of since: they are fetched again (out of the browser's cache). */
const SPENT: Record<string, () => boolean> = { 'kielce-hd': kielceSpent };

interface Loading {
  done: Promise<void>;
  loaded: number;
  total: number;
  ready: boolean;
  listeners: Set<Progress>;
}
const packs = new Map<string, Loading>();

const packOf = (id: TrackId) => TRACK_DEFS[id]?.pack;

function loading(pack: string): Loading | undefined {
  const p = packs.get(pack);
  if (!p?.ready || !SPENT[pack]?.()) return p;
  packs.delete(pack);
  return undefined;
}

/** Has the track everything it needs (most need nothing)? */
export function trackReady(id: TrackId): boolean {
  const pack = packOf(id);
  return !pack || (loading(pack)?.ready ?? false);
}

/** How much of the track's pack has come, 0..1. */
export function trackProgress(id: TrackId): number {
  const pack = packOf(id);
  const p = pack && loading(pack);
  if (!p) return trackReady(id) ? 1 : 0;
  return p.ready ? 1 : p.total ? p.loaded / p.total : 0;
}

/**
 * Get what the track needs beyond the game itself. Once only: later calls join the first
 * download, and one that failed may be tried again.
 */
export function prepareTrack(id: TrackId, progress?: Progress): Promise<void> {
  const pack = packOf(id);
  if (!pack) return Promise.resolve();
  let p = loading(pack);
  if (!p) {
    const made: Loading = {
      done: Promise.resolve(),
      loaded: 0,
      total: 0,
      ready: false,
      listeners: new Set(),
    };
    made.done = fetchPack(pack, (loaded, total) => {
      Object.assign(made, { loaded, total });
      for (const cb of made.listeners) cb(loaded, total);
    })
      .then(UNPACK[pack])
      .then(
        () => {
          made.ready = true;
          made.listeners.clear();
        },
        (e: unknown) => {
          packs.delete(pack);
          throw e;
        },
      );
    packs.set(pack, (p = made));
  }
  if (progress && !p.ready) p.listeners.add(progress);
  return p.done;
}
