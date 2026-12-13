import { t } from '../i18n';
import { ordinal } from '../i18n/format';
import { formatTime, LAPS } from '../game/race';
import { h } from './dom';
import { Minimap, type MinimapDot } from './minimap';
import type { Track } from '../tracks/track';

export interface HudState {
  position: number;
  racers: number;
  lap: number;
  laps: number;
  raceTime: number;
  lapTimes: readonly number[];
  currentLap: number;
  bestLap: number | null;
  wrongWay: boolean;
  finished: boolean;
  dots: readonly MinimapDot[];
}

/** In-race heads-up display (DOM overlay). */
export class Hud {
  readonly el: HTMLElement;
  private readonly pos = h('div', { class: 'hud-pos' });
  private readonly lap = h('div', { class: 'hud-lap' });
  private readonly time = h('div', { class: 'hud-time' });
  private readonly splits = h('div', { class: 'hud-splits' });
  private readonly item = h('div', { class: 'hud-item', 'data-empty': 'true' });
  private readonly center = h('div', { class: 'hud-center' });
  private readonly banner = h('div', { class: 'hud-banner' });
  private readonly minimap: Minimap;
  private bannerUntil = 0;
  private countdownShown = '';

  constructor(track: Track) {
    this.minimap = new Minimap(track);
    this.el = h(
      'div',
      { class: 'hud' },
      h('div', { class: 'hud-tl' }, this.pos, this.lap),
      h('div', { class: 'hud-tc' }, this.item),
      h('div', { class: 'hud-tr' }, this.time, this.splits),
      this.center,
      this.banner,
      h('div', { class: 'hud-br' }, this.minimap.el),
    );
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
    this.pos.append(
      h('span', { class: 'hud-pos-n' }, ordinal(s.position)),
      h('span', { class: 'hud-pos-of' }, `/${s.racers}`),
    );
    this.lap.textContent = t('hud.lap', {
      n: Math.max(1, Math.min(s.lap, s.laps)),
      total: s.laps ?? LAPS,
    });
    this.time.textContent = formatTime(s.raceTime);
    const rows = s.lapTimes.map((lt, i) => `${i + 1}: ${formatTime(lt)}`);
    if (!s.finished && s.lap >= 1) rows.push(`${s.lap}: ${formatTime(s.currentLap)}`);
    if (s.bestLap !== null) rows.push(`${t('hud.best')}: ${formatTime(s.bestLap)}`);
    this.splits.textContent = rows.join('\n');
    if (s.wrongWay && !s.finished) {
      this.banner.textContent = t('hud.wrongWay');
      this.banner.classList.add('show', 'warn');
    } else {
      this.banner.classList.remove('warn');
      if (now > this.bannerUntil) this.banner.classList.remove('show');
    }
    this.minimap.draw(s.dots);
  }
}
