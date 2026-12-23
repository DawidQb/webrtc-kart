import { t, type MessageKey } from '../i18n';
import type { TrackId } from '../tracks/types';
import { h } from './dom';

/** Covers the page while a race is being built: the track's picture and name, and a spinner. */
export function loadingScreen(track: TrackId): HTMLElement {
  return h(
    'div',
    { class: 'loading-screen', role: 'status' },
    h(
      'div',
      { class: `track-card ${track}` },
      h('span', { class: 'track-name' }, t(`track.${track}` as MessageKey)),
    ),
    h(
      'div',
      { class: 'loading-row' },
      h('span', { class: 'spinner', 'aria-hidden': 'true' }),
      t('common.loading'),
    ),
  );
}

/** Run `next` once the page as it is now has been painted (it may then block for a while). */
export function afterPaint(
  next: () => void,
  raf: (cb: (t: number) => void) => number = requestAnimationFrame,
): void {
  // The first callback comes just before the paint, the second one after it.
  raf(() => raf(() => next()));
}
