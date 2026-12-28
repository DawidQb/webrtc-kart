import { t, type MessageKey } from '../i18n';
import { TRACK_DEFS } from '../tracks';
import { TRACK_IDS, type TrackId } from '../tracks/types';
import { h } from './dom';

/** Closer to an end than this (px) is at the end. */
const END = 4;
/** Between a card that has been scrolled to and the edge of the list (px). */
const MARGIN = 8;

const chevron = (d: string) =>
  `<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

/**
 * All the tracks, one of them picked. The list scrolls by itself, however long it gets, so that what
 * is around it stays in reach; buttons at its ends show that there is more, and go there. Under it
 * stands who made the picked track's map data (nothing for most tracks).
 */
export function trackPicker(
  picked: TrackId,
  onPick: (id: TrackId) => void,
  /** False: only shown (to the guest, online). */
  canPick = true,
): HTMLElement {
  const list = h(
    'div',
    { class: 'track-cards' },
    ...TRACK_IDS.map((id) => {
      const available = !!TRACK_DEFS[id];
      const active = picked === id && available;
      const b = h(
        'button',
        {
          type: 'button',
          class: `track-card ${id}${active ? ' active' : ''}`,
          'aria-pressed': String(active),
          'data-track': id,
        },
        h('span', { class: 'track-name' }, t(`track.${id}` as MessageKey)),
      );
      if (!available) b.append(h('span', { class: 'badge' }, t('menu.soon')));
      b.disabled = !available || !canPick;
      b.addEventListener('click', () => onPick(id));
      return b;
    }),
  );

  const more = (name: 'up' | 'down', label: MessageKey, icon: string) => {
    const b = h('button', {
      type: 'button',
      class: `track-more ${name}`,
      'aria-label': t(label),
      hidden: '',
    });
    b.innerHTML = chevron(icon);
    b.addEventListener('click', () =>
      list.scrollBy({
        top: (name === 'up' ? -0.8 : 0.8) * list.clientHeight,
        behavior: 'smooth',
      }),
    );
    return b;
  };
  const up = more('up', 'setup.tracksUp', 'M10 31 L24 17 L38 31');
  const down = more('down', 'setup.tracksDown', 'M10 17 L24 31 L38 17');
  const update = () => {
    up.hidden = list.scrollTop <= END;
    down.hidden = list.scrollTop + list.clientHeight >= list.scrollHeight - END;
  };
  list.addEventListener('scroll', update, { passive: true });
  // (Also called once the list is on the page and has its size.)
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(update).observe(list);

  const credits = TRACK_DEFS[picked]?.credits;
  return h(
    'section',
    { class: 'track-picker', 'aria-label': t('setup.track') },
    h('h3', {}, t('setup.track')),
    h('div', { class: 'track-scroll' }, list, up, down),
    credits ? h('p', { class: 'track-credits' }, credits) : '',
  );
}

/** Where a list of tracks was scrolled to, and what was picked in it. */
export interface Place {
  top: number;
  track: string | undefined;
}

const parts = (root: ParentNode) => ({
  list: root.querySelector<HTMLElement>('.track-cards'),
  card: root.querySelector<HTMLElement>('.track-card.active'),
});

export function placeOf(root: ParentNode): Place | null {
  const { list, card } = parts(root);
  return list && { top: list.scrollTop, track: card?.dataset.track };
}

/** The page has been drawn anew: scroll its list to where it was, and to a newly picked track. */
export function backToPlace(root: ParentNode, was: Place | null): void {
  const { list, card } = parts(root);
  if (!list) return;
  if (was) list.scrollTop = was.top;
  if (!card || card.dataset.track === was?.track) return;
  const top = card.offsetTop - MARGIN;
  const bottom = card.offsetTop + card.offsetHeight + MARGIN;
  if (top < list.scrollTop) list.scrollTop = top;
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
}
