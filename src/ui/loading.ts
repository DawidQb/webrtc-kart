import { t, type MessageKey } from '../i18n';
import type { TrackId } from '../tracks/types';
import { h } from './dom';

const mb = (bytes: number) => Math.round(bytes / 1e6);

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
      h('span', { class: 'loading-text' }, t('common.loading')),
    ),
  );
}

/** Tell on the loading screen how much of the track has been downloaded. */
export function showProgress(screen: HTMLElement, loaded: number, total: number): void {
  const text = screen.querySelector('.loading-text');
  if (text)
    text.textContent =
      loaded < total
        ? t('common.downloading', { mb: mb(loaded), total: mb(total) })
        : t('common.loading');
}

/** The download failed: say so, and let the player try again or go back. */
export function showFailure(screen: HTMLElement, retry: () => void, back: () => void): void {
  const button = (key: MessageKey, onClick: () => void, cls = '') => {
    const b = h('button', { type: 'button', class: `btn ${cls}`.trim() }, t(key));
    b.addEventListener('click', onClick);
    return b;
  };
  screen
    .querySelector('.loading-row')
    ?.replaceWith(
      h('p', { class: 'loading-failed', role: 'alert' }, t('common.downloadFailed')),
      h('div', { class: 'row' }, button('common.back', back), button('mp.retry', retry, 'primary')),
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
