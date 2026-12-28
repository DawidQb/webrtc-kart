import { t } from '../i18n';
import { ordinal } from '../i18n/format';
import { formatTime, LAPS } from '../game/race';
import { h } from './dom';
import { Minimap, type MinimapDot } from './minimap';
import type { Track } from '../tracks/track';
import type { ItemKind, Threat } from '../game/items';
import { ITEMS, ITEM_KINDS } from '../game/items';
import { ITEM_ICONS } from './item-icons';
import type { MessageKey } from '../i18n';

export interface HudState {
  /** Race position; null hides it (Time Trial). */
  position: number | null;
  racers: number;
  /** Saved best lap for this track (Time Trial). */
  record?: number | null;
  lap: number;
  laps: number;
  raceTime: number;
  lapTimes: readonly number[];
  currentLap: number;
  bestLap: number | null;
  wrongWay: boolean;
  finished: boolean;
  dots: readonly MinimapDot[];
  /** Held item, or null; `rolling` = seconds of roulette left. Undefined hides the slot. */
  item?: { kind: ItemKind; rolling: number } | null;
  /** Something is after the player. */
  threat?: Threat | null;
}

/** In-race heads-up display (DOM overlay). */
export class Hud {
  readonly el: HTMLElement;
  private readonly pos = h('div', { class: 'hud-pos' });
  private readonly lap = h('div', { class: 'hud-lap' });
  private readonly time = h('div', { class: 'hud-time' });
  private readonly splits = h('div', { class: 'hud-splits' });
  private readonly item = h('div', { class: 'hud-item', 'data-empty': 'true' });
  private readonly itemText = h('div', { class: 'hud-item-text' });
  private readonly alert = h('div', { class: 'hud-alert', role: 'status' });
  private alertShown = '';
  private readonly center = h('div', { class: 'hud-center' });
  private readonly banner = h('div', { class: 'hud-banner' });
  private readonly minimap: Minimap;
  private readonly top: HTMLElement;
  private bannerUntil = 0;
  private countdownShown = '';
  private itemShown = '';

  constructor(track: Track) {
    this.minimap = new Minimap(track);
    this.top = h('div', { class: 'hud-tc' }, this.item, this.itemText);
    this.el = h(
      'div',
      { class: 'hud' },
      h('div', { class: 'hud-tl' }, this.pos, this.lap),
      this.top,
      h('div', { class: 'hud-tr' }, this.time, this.splits),
      this.center,
      this.banner,
      this.alert,
      h('div', { class: 'hud-br' }, this.minimap.el),
    );
  }

  /** Show the power-up in hand on this button (null: in its usual place at the top). */
  placeItem(host: HTMLElement | null): void {
    if (host) host.append(this.item);
    else this.top.prepend(this.item);
  }

  private updateItem(s: HudState): void {
    this.item.style.display = s.item === undefined ? 'none' : '';
    let kind: ItemKind | null = s.item?.kind ?? null;
    let rolling = false;
    if (s.item && s.item.rolling > 0) {
      // Roulette: cycle through icons while the item is being drawn.
      const step = Math.floor((ITEMS.rollTime - s.item.rolling) * 14);
      kind = ITEM_KINDS[step % ITEM_KINDS.length];
      rolling = true;
    }
    const key = `${kind}:${rolling}`;
    if (key === this.itemShown) return;
    this.itemShown = key;
    this.item.dataset.empty = String(!kind);
    this.item.classList.toggle('rolling', rolling);
    this.item.innerHTML = kind ? ITEM_ICONS[kind] : '';
    const name = kind && !rolling ? t(`item.${kind}` as MessageKey) : '';
    this.item.title = name;
    this.itemText.replaceChildren(
      ...(name ? [h('b', {}, name), h('span', {}, t(`item.${kind}.hint` as MessageKey))] : []),
    );
  }

  /** The warning over the kart: what is coming, the faster it blinks the nearer it is. */
  private updateAlert(threat: Threat | null): void {
    const kind = threat?.kind ?? '';
    if (kind !== this.alertShown) {
      this.alertShown = kind;
      this.alert.classList.toggle('show', !!kind);
      this.alert.innerHTML = '';
      if (threat) {
        const icon = h('span', { class: 'hud-alert-icon' });
        icon.innerHTML = ITEM_ICONS[threat.kind];
        const arrow = threat.kind === 'puck' ? '▼' : '';
        this.alert.append(
          icon,
          h('span', {}, t(`alert.${threat.kind}` as MessageKey)),
          h('span', { class: 'hud-alert-arrow' }, arrow),
        );
      }
    }
    if (!threat) return;
    // Quantised, so that the blinking isn't restarted all the time.
    const step = Math.min(4, Math.floor(threat.near * 5));
    this.alert.style.setProperty('--blink', `${[0.9, 0.7, 0.5, 0.32, 0.18][step]}s`);
    // The puck comes from this side (+ = left).
    const aside = Math.max(-1, Math.min(1, -threat.side / 5));
    this.alert.style.setProperty('--aside', `${Math.round(aside * 4) * 24}px`);
  }

  /** Big centre text for the countdown ("3", "2", "1", "GO!"). */
  countdown(remaining: number, sinceGo: number): void {
    let text = '';
    if (remaining > 0) text = String(Math.ceil(remaining));
    else if (sinceGo < 1) text = t('hud.go');
    if (text !== this.countdownShown) {
      this.countdownShown = text;
      this.center.textContent = text;
      this.center.classList.remove('pop');
      void this.center.offsetWidth;
      if (text) this.center.classList.add('pop');
    }
  }

  /** Short centre banner, e.g. "Final lap!". */
  flash(text: string, now: number, seconds = 2): void {
    this.banner.textContent = text;
    this.banner.classList.add('show');
    this.bannerUntil = now + seconds;
  }

  update(s: HudState, now: number): void {
    this.pos.innerHTML = '';
    if (s.position !== null) {
      this.pos.append(
        h('span', { class: 'hud-pos-n' }, ordinal(s.position)),
        h('span', { class: 'hud-pos-of' }, `/${s.racers}`),
      );
    }
    this.lap.textContent = t('hud.lap', {
      n: Math.max(1, Math.min(s.lap, s.laps)),
      total: s.laps ?? LAPS,
    });
    this.time.textContent = formatTime(s.raceTime);
    const rows = s.lapTimes.map((lt, i) => `${i + 1}: ${formatTime(lt)}`);
    if (!s.finished && s.lap >= 1) rows.push(`${s.lap}: ${formatTime(s.currentLap)}`);
    if (s.bestLap !== null) rows.push(`${t('hud.best')}: ${formatTime(s.bestLap)}`);
    if (s.record !== undefined) rows.push(`${t('tt.record')}: ${formatTime(s.record)}`);
    this.splits.textContent = rows.join('\n');
    if (s.wrongWay && !s.finished) {
      this.banner.textContent = t('hud.wrongWay');
      this.banner.classList.add('show', 'warn');
    } else {
      this.banner.classList.remove('warn');
      if (now > this.bannerUntil) this.banner.classList.remove('show');
    }
    this.updateItem(s);
    this.updateAlert(s.threat ?? null);
    this.minimap.draw(s.dots);
  }
}
