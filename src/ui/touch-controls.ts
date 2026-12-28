import { t, type MessageKey } from '../i18n';
import { followAnchor, type TouchButton, type TouchInput } from '../game/touch';
import { h } from './dom';

/** Full lock is this far (CSS px, about 9 mm on a phone) from where the thumb came down. */
const REACH = 54;

const svg = (body: string) =>
  `<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const TOUCH_ICONS = {
  // Two skid marks round a bend.
  drift: svg('<path d="M9 42 C9 24 18 13 40 11"/><path d="M23 42 C23 32 28 26 40 25"/>'),
  // Back it goes.
  brake: svg('<path d="M12 10 L24 22 L36 10"/><path d="M12 26 L24 38 L36 26"/>'),
  // An item box (on the button itself, the HUD shows the power-up in hand).
  item: svg(
    '<rect x="7" y="7" width="34" height="34" rx="7"/><path d="M18.5 19.5 C18.5 12.5 29.5 12.5 29.5 19.5 C29.5 24 24 24 24 28.5"/><path d="M24 34.5 V34.6"/>',
  ),
  pause: svg('<path d="M17 12 V36"/><path d="M31 12 V36"/>'),
  arrows: `<svg viewBox="0 0 160 40" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 9 L11 20 L22 31"/><path d="M138 9 L149 20 L138 31"/></svg>`,
  turn: svg(
    '<rect x="6" y="6" width="17" height="30" rx="3.5"/><path d="M30 9 C38 11 41 17 40 24"/><path d="M34.5 20 L40 26 L45 19.5"/><path d="M31 42 H15"/>',
  ),
};

export interface TouchCallbacks {
  pause(): void;
  /** Leave the race (from "turn your phone", which covers everything else). */
  quit(): void;
  /** The page went out of sight: another app, a call, a locked screen. */
  hidden(): void;
}

/**
 * On-screen controls. Left thumb: a slider that appears wherever it comes down. Right thumb: drift,
 * power-up and brake buttons. The kart accelerates by itself (game/input).
 */
export class TouchControls {
  /** The controls, and "turn your phone" (shown by the stylesheet) over them. */
  readonly els: readonly HTMLElement[];
  /** The HUD shows the power-up in hand on this button. */
  readonly itemButton: HTMLButtonElement;
  private readonly el: HTMLElement;
  private readonly zone = h('div', { class: 'touch-steer' });
  private readonly slider = h('div', { class: 'touch-slider' });
  private readonly knob = h('div', { class: 'touch-knob' });
  private thumb: { id: number; anchor: number } | null = null;
  private readonly buttons: HTMLElement[] = [];
  private shown = '';
  private readonly portrait =
    globalThis.matchMedia?.('(orientation: portrait) and (max-width: 600px)') ?? null;
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly input: TouchInput,
    private readonly cb: TouchCallbacks,
  ) {
    this.slider.innerHTML = TOUCH_ICONS.arrows;
    this.slider.append(this.knob);
    this.zone.append(this.slider);
    this.steering();
    this.itemButton = this.button('item', 'controls.item');
    const drift = this.button('drift', 'controls.drift', TOUCH_ICONS.drift);
    drift.append(h('span', { class: 'touch-label' }, t('controls.drift')));
    const pause = this.icon('pause', 'controls.pause', TOUCH_ICONS.pause);
    pause.addEventListener('pointerdown', () => this.cb.pause());
    this.el = h(
      'div',
      { class: 'touch-controls' },
      this.zone,
      this.button('brake', 'controls.brake', TOUCH_ICONS.brake),
      this.itemButton,
      drift,
      pause,
    );
    // No magnifying glass, no zoom on a double tap, no swipe back to the last page.
    this.el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.els = [this.el, this.turnHint()];

    const away = () => {
      this.release();
      if (document.hidden) this.cb.hidden();
    };
    document.addEventListener('visibilitychange', away);
    window.addEventListener('blur', this.release);
    this.offs.push(
      () => document.removeEventListener('visibilitychange', away),
      () => window.removeEventListener('blur', this.release),
    );
  }

  /** A phone held upright (a tablet has room enough either way). */
  get upright(): boolean {
    return this.portrait?.matches ?? false;
  }

  /** `thumbs`: false while a gamepad is used. Returns whether anything has changed. */
  show(thumbs: boolean, items: boolean): boolean {
    const key = `${thumbs}:${items}`;
    if (key === this.shown) return false;
    this.shown = key;
    this.el.classList.toggle('pad', !thumbs);
    this.el.classList.toggle('no-items', !items);
    this.release();
    return true;
  }

  dispose(): void {
    this.release();
    for (const off of this.offs) off();
    for (const el of this.els) el.remove();
  }

  /** Let go of everything. */
  private readonly release = () => {
    this.input.clear();
    this.letGo();
    for (const b of this.buttons) b.classList.remove('down');
  };

  /** The steering thumb is up: the slider goes back to where the stylesheet has it, as a hint. */
  private letGo(): void {
    this.thumb = null;
    this.input.steer(0);
    this.zone.classList.remove('down');
    this.slider.removeAttribute('style');
    this.knob.removeAttribute('style');
  }

  private steering(): void {
    const { zone, slider, knob } = this;
    const move = (e: PointerEvent) => {
      if (this.thumb?.id !== e.pointerId) return;
      const x = e.clientX - zone.getBoundingClientRect().left;
      const anchor = followAnchor(this.thumb.anchor, x, REACH);
      this.thumb.anchor = anchor;
      this.input.steer((x - anchor) / REACH);
      slider.style.left = `${anchor}px`;
      knob.style.transform = `translateX(${x - anchor}px)`;
    };
    zone.addEventListener('pointerdown', (e) => {
      if (this.thumb) return;
      capture(e, zone);
      const box = zone.getBoundingClientRect();
      this.thumb = { id: e.pointerId, anchor: e.clientX - box.left };
      slider.style.top = `${e.clientY - box.top}px`;
      zone.classList.add('down');
      move(e);
    });
    zone.addEventListener('pointermove', move);
    const up = (e: PointerEvent) => {
      if (this.thumb?.id === e.pointerId) this.letGo();
    };
    zone.addEventListener('pointerup', up);
    zone.addEventListener('pointercancel', up);
  }

  private icon(name: string, label: MessageKey, html: string): HTMLButtonElement {
    const b = h('button', {
      type: 'button',
      class: `touch-btn touch-${name}`,
      'aria-label': t(label),
      tabindex: '-1',
    });
    b.innerHTML = html;
    return b;
  }

  private button(name: TouchButton, label: MessageKey, html = ''): HTMLButtonElement {
    const b = this.icon(name, label, html);
    this.buttons.push(b);
    let id: number | null = null;
    b.addEventListener('pointerdown', (e) => {
      capture(e, b);
      id = e.pointerId;
      this.input.press(name);
      b.classList.add('down');
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      this.input.release(name);
      b.classList.remove('down');
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    return b;
  }

  private turnHint(): HTMLElement {
    const quit = h('button', { type: 'button', class: 'btn' }, t('pause.quit'));
    quit.addEventListener('click', () => this.cb.quit());
    const icon = h('div', { class: 'turn-icon' });
    icon.innerHTML = TOUCH_ICONS.turn;
    return h(
      'div',
      { class: 'turn-hint', role: 'status' },
      icon,
      h('h2', {}, t('touch.turn')),
      h('p', {}, t('touch.turnLock')),
      quit,
    );
  }
}

/** A finger stays with the element it came down on by itself; a mouse (?touch=1) has to be told. */
function capture(e: PointerEvent, el: HTMLElement): void {
  if (e.pointerType === 'mouse') el.setPointerCapture(e.pointerId);
}
