import { onLangChange, t, type MessageKey } from '../i18n';
import { DRIVER_IDS } from '../game/drivers';
import { KART_COLORS } from '../game/kart-view';
import { TRACK_DEFS } from '../tracks';
import type { TrackId } from '../tracks/types';
import {
  cleanName,
  DIFFICULTIES,
  getSettings,
  GRAPHICS,
  NAME_MAX,
  updateSettings,
  type Difficulty,
} from '../settings';
import { h } from './dom';
import { gpuAdvice } from './gpu-advice';
import { driverPortrait } from './driver-portrait';
import { formatTime } from '../game/race';
import { recordFor } from '../game/time-trial';
import { createLanguagePicker } from './language-picker';
import { MultiplayerPanel, type NetApi } from './multiplayer';
import { TOUCH_ICONS } from './touch-controls';
import { backToPlace, placeOf, trackPicker } from './track-picker';

export type MenuPage = 'main' | 'driver' | 'setup' | 'timeTrial' | 'settings' | 'multiplayer';

export interface RaceChoice {
  /** Defaults to a race against the AI. */
  mode?: 'race' | 'timeTrial';
  track: TrackId;
  difficulty: Difficulty;
  powerUps: boolean;
}

export interface MenuCallbacks {
  startRace(choice: RaceChoice): void;
  /** Online play; the Multiplayer button is disabled without it. */
  net?: NetApi;
  /** Played with the fingers. */
  touch?: boolean;
  /** The browser draws without the GPU: tell the player how to change that. */
  noGpu?: boolean;
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** Main menu, driver choice, race setup and settings, rendered into one overlay. Re-renders on language change. */
export class Menu {
  readonly el = h('div', { class: 'overlay menu' });
  private page: MenuPage = 'main';
  private rendered: MenuPage | null = null;
  private cleanup: (() => void)[] = [];
  private readonly offLang: () => void;

  constructor(private readonly cb: MenuCallbacks) {
    this.offLang = onLangChange(() => this.render());
    this.render();
  }

  show(page: MenuPage): void {
    if (page !== 'multiplayer' && this.mp) {
      this.mp.dispose();
      this.mp = null;
    }
    this.page = page;
    this.render();
  }

  private render(): void {
    for (const c of this.cleanup) c();
    this.cleanup = [];
    // Picking something draws the page anew: stay where it was scrolled to.
    const same = this.page === this.rendered;
    const scrolled = same ? this.el.scrollTop : 0;
    const place = same ? placeOf(this.el) : null;
    this.rendered = this.page;
    this.el.innerHTML = '';
    const page =
      this.page === 'main'
        ? this.mainPage()
        : this.page === 'setup'
          ? this.setupPage()
          : this.page === 'timeTrial'
            ? this.timeTrialPage()
            : this.page === 'multiplayer'
              ? this.multiplayerPage()
              : this.page === 'driver'
                ? this.driverPage()
                : this.settingsPage();
    this.el.appendChild(page);
    page
      .querySelector<HTMLElement>('[data-autofocus]')
      ?.focus({ preventScroll: same || this.cb.touch });
    if (same || this.cb.touch) this.el.scrollTop = scrolled;
    backToPlace(this.el, place);
  }

  private picker(): HTMLElement {
    const p = createLanguagePicker();
    this.cleanup.push(p.dispose);
    return p.el;
  }

  private button(
    label: string,
    onClick: () => void,
    opts: { primary?: boolean; soon?: boolean } = {},
  ) {
    const b = h('button', { type: 'button', class: `btn${opts.primary ? ' primary' : ''}` }, label);
    if (opts.soon) {
      b.disabled = true;
      b.append(h('span', { class: 'badge' }, t('menu.soon')));
    } else b.addEventListener('click', onClick);
    if (opts.primary) b.dataset.autofocus = '';
    return b;
  }

  private toggle(label: string, value: boolean, onChange: (v: boolean) => void): HTMLElement {
    const b = h(
      'button',
      { type: 'button', class: 'toggle', role: 'switch', 'aria-checked': String(value) },
      h('span', { class: 'toggle-label' }, label),
      h('span', { class: 'toggle-state' }, t(value ? 'menu.on' : 'menu.off')),
    );
    b.addEventListener('click', () => onChange(!value));
    return b;
  }

  /** One of a few, side by side. */
  private segmented<T extends string>(
    label: string,
    options: readonly T[],
    value: T,
    text: (o: T) => string,
    onPick: (o: T) => void,
  ): HTMLElement {
    return h(
      'div',
      { class: 'segmented', role: 'radiogroup', 'aria-label': label },
      ...options.map((o) => {
        const on = o === value;
        const b = h(
          'button',
          { type: 'button', role: 'radio', class: on ? 'active' : '', 'aria-checked': String(on) },
          text(o),
        );
        b.addEventListener('click', () => {
          onPick(o);
          this.render();
        });
        return b;
      }),
    );
  }

  /** The browser draws without the GPU: what to do about it. */
  private gpuNote(): HTMLElement[] {
    if (!this.cb.noGpu || getSettings().gpuNoteSeen) return [];
    const hide = this.button(t('gpu.hide'), () => {
      updateSettings({ gpuNoteSeen: true });
      this.render();
    });
    return [h('div', { class: 'gpu-note', role: 'note' }, ...gpuAdvice('gpu.slow'), hide)];
  }

  private mainPage(): HTMLElement {
    const s = getSettings();
    const name = h('input', {
      type: 'text',
      class: 'name-input',
      maxlength: String(NAME_MAX),
      placeholder: t('player.defaultName'),
      'aria-label': t('profile.name'),
    });
    name.value = s.name;
    name.addEventListener('change', () => {
      updateSettings({ name: cleanName(name.value) });
      name.value = getSettings().name;
    });
    const driver = h(
      'button',
      { type: 'button', class: 'driver-current' },
      driverPortrait(s.driver),
      h('span', { class: 'driver-name' }, t(`driver.${s.driver}` as MessageKey)),
      h('span', { class: 'driver-change' }, t('profile.change')),
    );
    driver.addEventListener('click', () => this.show('driver'));
    return h(
      'div',
      { class: 'menu-page main' },
      h('h1', { class: 'logo' }, t('app.title')),
      this.picker(),
      ...this.gpuNote(),
      h(
        'div',
        { class: 'panel menu-panel' },
        h(
          'div',
          { class: 'menu-buttons' },
          this.button(t('menu.raceAi'), () => this.show('setup'), { primary: true }),
          this.button(t('menu.multiplayer'), () => this.show('multiplayer'), {
            soon: !this.cb.net,
          }),
          this.button(t('menu.timeTrial'), () => this.show('timeTrial')),
          this.button(t('menu.settings'), () => this.show('settings')),
        ),
        this.toggle(t('menu.powerUps'), s.powerUps, (v) => {
          updateSettings({ powerUps: v });
          this.render();
        }),
        h(
          'div',
          { class: 'profile' },
          h('h3', {}, t('profile.title')),
          h('label', {}, h('span', {}, t('profile.name')), name),
          driver,
        ),
      ),
    );
  }

  private driverPage(): HTMLElement {
    const s = getSettings();
    const drivers = h(
      'div',
      { class: 'driver-cards', role: 'radiogroup', 'aria-label': t('profile.title') },
      ...DRIVER_IDS.map((id) => {
        const b = h(
          'button',
          {
            type: 'button',
            class: `driver-card${id === s.driver ? ' active' : ''}`,
            role: 'radio',
            'aria-checked': String(id === s.driver),
            'data-driver': id,
          },
          driverPortrait(id),
          h('span', { class: 'driver-name' }, t(`driver.${id}` as MessageKey)),
        );
        b.addEventListener('click', () => {
          updateSettings({ driver: id });
          this.render();
        });
        return b;
      }),
    );
    const colors = h(
      'div',
      { class: 'colors', role: 'radiogroup', 'aria-label': t('profile.color') },
      ...KART_COLORS.map((c, i) => {
        const b = h('button', {
          type: 'button',
          class: `color${i === s.color ? ' active' : ''}`,
          role: 'radio',
          'aria-checked': String(i === s.color),
          'aria-label': `${t('profile.color')} ${i + 1}`,
          style: `background:${hex(c)}`,
        });
        b.addEventListener('click', () => {
          updateSettings({ color: i });
          this.render();
        });
        return b;
      }),
    );
    return h(
      'div',
      { class: 'menu-page driver' },
      h(
        'div',
        { class: 'panel menu-panel wide' },
        h('h2', {}, t('profile.title')),
        drivers,
        h(
          'p',
          { class: 'driver-about', role: 'status' },
          t(`driver.${s.driver}.about` as MessageKey),
        ),
        h('h3', {}, t('profile.color')),
        h(
          'div',
          { class: 'driver-paint' },
          colors,
          this.button(t('common.ok'), () => this.show('main'), { primary: true }),
        ),
      ),
    );
  }

  private trackPicker(): HTMLElement {
    return trackPicker(getSettings().track, (track) => {
      updateSettings({ track });
      this.render();
    });
  }

  /** The multiplayer panel (kept while on that page, so the connection survives re-renders). */
  mp: MultiplayerPanel | null = null;

  private multiplayerPage(): HTMLElement {
    this.mp ??= new MultiplayerPanel(
      this.cb.net!,
      () => this.page === 'multiplayer' && this.render(),
      () => this.show('main'),
    );
    return this.mp.render((label, onClick, primary) => this.button(label, onClick, { primary }));
  }

  /** Open the multiplayer page and join a room (from a `#room=CODE` link). */
  joinRoom(code: string): void {
    this.show('multiplayer');
    this.mp?.join(code);
  }

  private timeTrialPage(): HTMLElement {
    const s = getSettings();
    const track = TRACK_DEFS[s.track] ? s.track : 'coastal';
    const rec = recordFor(track);
    return h(
      'div',
      { class: 'menu-page picker time-trial' },
      h(
        'div',
        { class: 'panel menu-panel wide' },
        h('h2', {}, t('menu.timeTrial')),
        this.trackPicker(),
        h(
          'div',
          { class: 'picker-side' },
          h(
            'dl',
            { class: 'tt-records' },
            h('dt', {}, t('tt.bestLap')),
            h('dd', {}, rec.bestLap === null ? t('tt.none') : formatTime(rec.bestLap)),
            h('dt', {}, t('tt.bestRace')),
            h('dd', {}, rec.bestRace === null ? t('tt.none') : formatTime(rec.bestRace)),
          ),
          h(
            'div',
            { class: 'row' },
            this.button(t('common.back'), () => this.show('main')),
            this.button(
              t('setup.start'),
              () =>
                this.cb.startRace({
                  mode: 'timeTrial',
                  track,
                  difficulty: s.difficulty,
                  powerUps: false,
                }),
              { primary: true },
            ),
          ),
        ),
      ),
    );
  }

  private setupPage(): HTMLElement {
    const s = getSettings();
    const diff = this.segmented(
      t('setup.difficulty'),
      DIFFICULTIES,
      s.difficulty,
      (d) => t(`difficulty.${d}` as MessageKey),
      (difficulty) => updateSettings({ difficulty }),
    );
    const track = TRACK_DEFS[s.track] ? s.track : 'coastal';
    return h(
      'div',
      { class: 'menu-page picker setup' },
      h(
        'div',
        { class: 'panel menu-panel wide' },
        h('h2', {}, t('menu.raceAi')),
        this.trackPicker(),
        h(
          'div',
          { class: 'picker-side' },
          h('h3', {}, t('setup.difficulty')),
          diff,
          this.toggle(t('menu.powerUps'), s.powerUps, (v) => {
            updateSettings({ powerUps: v });
            this.render();
          }),
          h(
            'div',
            { class: 'row' },
            this.button(t('common.back'), () => this.show('main')),
            this.button(
              t('setup.start'),
              () => this.cb.startRace({ track, difficulty: s.difficulty, powerUps: s.powerUps }),
              { primary: true },
            ),
          ),
        ),
      ),
    );
  }

  private settingsPage(): HTMLElement {
    const s = getSettings();
    const slider = (label: string, value: number, onInput: (v: number) => void) => {
      const input = h('input', {
        type: 'range',
        min: '0',
        max: '100',
        step: '5',
        'aria-label': label,
      });
      input.value = String(Math.round(value * 100));
      input.addEventListener('input', () => onInput(Number(input.value) / 100));
      return h('label', { class: 'slider' }, h('span', {}, label), input);
    };
    // How each is done with the keys (or, on a phone, with the thumbs) and with a gamepad.
    const icon = (name: keyof typeof TOUCH_ICONS) => {
      const el = h('span', { class: 'touch-icon' });
      el.innerHTML = TOUCH_ICONS[name];
      return el;
    };
    const kbd = (keys: string) => h('kbd', {}, keys);
    const { touch } = this.cb;
    const rows: [MessageKey, Node | string, string][] = [
      ['controls.accelerate', touch ? t('touch.auto') : kbd('W / ↑'), 'A / RT'],
      ['controls.brake', touch ? icon('brake') : kbd('S / ↓'), 'B / LT'],
      ['controls.steer', touch ? t('touch.steer') : kbd('A D / ← →'), 'L-stick / D-pad'],
      ['controls.drift', touch ? icon('drift') : kbd('Space'), 'RB'],
      ['controls.item', touch ? icon('item') : kbd('Shift / E'), 'X / LB'],
      ['controls.pause', touch ? icon('pause') : kbd('Esc'), 'Start'],
    ];
    return h(
      'div',
      { class: 'menu-page settings' },
      h(
        'div',
        { class: 'panel menu-panel wide' },
        h('h2', {}, t('menu.settings')),
        h('h3', {}, t('settings.language')),
        this.picker(),
        slider(t('settings.music'), s.musicVolume, (v) => updateSettings({ musicVolume: v })),
        slider(t('settings.sfx'), s.sfxVolume, (v) => updateSettings({ sfxVolume: v })),
        this.toggle(t('settings.mute'), s.muted, (v) => {
          updateSettings({ muted: v });
          this.render();
        }),
        h('h3', {}, t('settings.graphics')),
        this.segmented(
          t('settings.graphics'),
          GRAPHICS,
          s.graphics,
          (g) => t(`graphics.${g}`),
          (graphics) => updateSettings({ graphics }),
        ),
        h('p', { class: 'graphics-hint' }, t(`graphics.${s.graphics}.hint`)),
        h('h3', {}, t('settings.controls')),
        h(
          'table',
          { class: 'controls' },
          h(
            'thead',
            {},
            h(
              'tr',
              {},
              h('th', {}, ''),
              h('th', {}, t(touch ? 'controls.touch' : 'controls.keyboard')),
              h('th', {}, t('controls.gamepad')),
            ),
          ),
          h(
            'tbody',
            {},
            ...rows.map(([k, own, pad]) =>
              h('tr', {}, h('td', {}, t(k)), h('td', {}, own), h('td', {}, kbd(pad))),
            ),
          ),
        ),
        this.button(t('common.back'), () => this.show('main'), { primary: true }),
      ),
    );
  }

  dispose(): void {
    this.mp?.dispose();
    for (const c of this.cleanup) c();
    this.offLang();
    this.el.remove();
  }
}
