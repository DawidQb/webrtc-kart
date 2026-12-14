import { t } from '../i18n';
import { ordinal } from '../i18n/format';
import { formatTime } from '../game/race';
import { h } from './dom';
import { createLanguagePicker } from './language-picker';

export interface MenuAction {
  label: string;
  onClick: () => void;
  primary?: boolean;
}

function buttons(actions: MenuAction[]): HTMLElement {
  return h(
    'div',
    { class: 'menu-buttons' },
    ...actions.map((a) => {
      const b = h('button', { type: 'button', class: a.primary ? 'btn primary' : 'btn' }, a.label);
      b.addEventListener('click', a.onClick);
      return b;
    }),
  );
}

/** Pause overlay (solo modes). */
export function pauseOverlay(actions: { resume(): void; restart(): void; quit(): void }) {
  const picker = createLanguagePicker();
  const el = h(
    'div',
    { class: 'screen pause' },
    h(
      'div',
      { class: 'panel' },
      h('h2', {}, t('pause.title')),
      buttons([
        { label: t('pause.resume'), onClick: actions.resume, primary: true },
        { label: t('pause.restart'), onClick: actions.restart },
        { label: t('pause.quit'), onClick: actions.quit },
      ]),
      picker.el,
    ),
  );
  return { el, dispose: picker.dispose };
}

/** Online "Esc": the race goes on behind this. */
export function leaveOverlay(actions: { stay(): void; leave(): void }) {
  const el = h(
    'div',
    { class: 'screen pause leave' },
    h(
      'div',
      { class: 'panel' },
      h('h2', {}, t('mp.leaveTitle')),
      h('p', {}, t('mp.leaveHint')),
      buttons([
        { label: t('mp.keepRacing'), onClick: actions.stay, primary: true },
        { label: t('mp.leaveRace'), onClick: actions.leave },
      ]),
    ),
  );
  return { el };
}

export interface ResultRow {
  name: string;
  color: string;
  time: number | null;
  bestLap: number | null;
  isPlayer: boolean;
}

export function resultsOverlay(
  rows: ResultRow[],
  /** Online there is no `again`, but `rematch` (while the friend is connected). */
  actions: { again?: () => void; rematch?: () => void; menu(): void },
  /** Extra lines under the table (e.g. Time Trial records). */
  notes: { text: string; highlight?: boolean }[] = [],
) {
  const table = h(
    'table',
    { class: 'results' },
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        h('th', {}, t('results.place')),
        h('th', {}, t('results.driver')),
        h('th', {}, t('results.time')),
        h('th', {}, t('results.bestLap')),
      ),
    ),
    h(
      'tbody',
      {},
      ...rows.map((r, i) =>
        h(
          'tr',
          r.isPlayer ? { class: 'me' } : {},
          h('td', {}, ordinal(i + 1)),
          h('td', {}, h('span', { class: 'swatch', style: `background:${r.color}` }), r.name),
          h('td', {}, formatTime(r.time)),
          h('td', {}, formatTime(r.bestLap)),
        ),
      ),
    ),
  );
  return h(
    'div',
    { class: 'screen results-screen' },
    h(
      'div',
      { class: 'panel' },
      h('h2', {}, t('results.title')),
      table,
      ...(notes.length
        ? [
            h(
              'ul',
              { class: 'result-notes' },
              ...notes.map((n) => h('li', n.highlight ? { class: 'highlight' } : {}, n.text)),
            ),
          ]
        : []),
      buttons([
        ...(actions.again
          ? [{ label: t('results.again'), onClick: actions.again, primary: true }]
          : []),
        ...(actions.rematch
          ? [{ label: t('mp.rematch'), onClick: actions.rematch, primary: true }]
          : []),
        {
          label: t('results.menu'),
          onClick: actions.menu,
          primary: !actions.again && !actions.rematch,
        },
      ]),
    ),
  );
}
