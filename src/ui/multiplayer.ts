import { t, type MessageKey } from '../i18n';
import type { Connection } from '../net/connection';
import { parseRoomCode, roomLink } from '../net/signaling';
import { h } from './dom';

export interface NetApi {
  create(): Connection;
  join(code: string): Connection;
  /** Same-browser signaling (dev mode). */
  local: boolean;
}

const PING_EVERY = 1000;

/**
 * Multiplayer page: create a room (code + link) or join one, with live connection status.
 * Keeps its Connection across re-renders (e.g. a language change).
 */
export class MultiplayerPanel {
  conn: Connection | null = null;
  private rtt: number | null = null;
  private copied = false;
  private codeError = false;
  private ping: ReturnType<typeof setInterval> | null = null;
  private offStatus: (() => void) | null = null;

  constructor(
    private readonly net: NetApi,
    private readonly rerender: () => void,
    private readonly back: () => void,
  ) {}

  create(): void {
    this.attach(this.net.create());
  }

  join(code: string): void {
    this.attach(this.net.join(code));
  }

  private attach(c: Connection): void {
    this.leave(false);
    this.conn = c;
    this.rtt = null;
    this.copied = false;
    c.onEvent((m) => {
      const msg = m as { t?: string; at?: number };
      if (msg.t === 'ping') c.sendEvent({ t: 'pong', at: msg.at });
      else if (msg.t === 'pong' && typeof msg.at === 'number') {
        this.rtt = Math.round(performance.now() - msg.at);
        this.rerender();
      }
    });
    this.offStatus = c.onStatus(() => {
      if (c.status === 'connected' && !this.ping) {
        const send = () => c.sendEvent({ t: 'ping', at: performance.now() });
        send();
        this.ping = setInterval(send, PING_EVERY);
      }
      if (c.status === 'closed') this.stopPing();
      this.rerender();
    });
    this.rerender();
  }

  private stopPing(): void {
    if (this.ping) clearInterval(this.ping);
    this.ping = null;
  }

  leave(rerender = true): void {
    this.stopPing();
    this.offStatus?.();
    this.offStatus = null;
    this.conn?.close();
    this.conn = null;
    if (rerender) this.rerender();
  }

  render(
    button: (label: string, onClick: () => void, primary?: boolean) => HTMLElement,
  ): HTMLElement {
    const c = this.conn;
    const body: (HTMLElement | string)[] = [h('h2', {}, t('menu.multiplayer'))];
    if (this.net.local) body.push(h('p', { class: 'mp-note' }, t('mp.localMode')));

    if (!c) {
      body.push(...this.startView(button));
    } else if (c.status === 'closed') {
      const key: MessageKey = c.error ? (`mp.err.${errKey(c.error)}` as MessageKey) : 'mp.err.lost';
      body.push(
        h('p', { class: 'mp-status error', role: 'alert' }, t(key)),
        h(
          'div',
          { class: 'row' },
          button(t('common.back'), () => this.leave()),
          button(
            t('mp.retry'),
            () => (c.role === 'host' ? this.create() : this.join(c.code)),
            true,
          ),
        ),
      );
    } else {
      if (c.role === 'host' && c.code && c.status !== 'connected') {
        const copy = button(t(this.copied ? 'mp.copied' : 'mp.copyLink'), () => {
          void navigator.clipboard?.writeText(roomLink(c.code, location)).catch(() => {});
          this.copied = true;
          this.rerender();
        });
        body.push(
          h('p', {}, t('mp.shareHint')),
          h('div', { class: 'mp-code', 'aria-label': t('mp.code') }, c.code),
          h('div', { class: 'mp-link' }, roomLink(c.code, location)),
          copy,
        );
      }
      const status =
        c.status === 'connected'
          ? t('mp.connected')
          : c.status === 'connecting'
            ? t('mp.connecting')
            : c.role === 'host'
              ? t('mp.waitingFriend')
              : t('mp.searching');
      body.push(h('p', { class: `mp-status ${c.status}`, role: 'status' }, status));
      if (c.status === 'connected' && this.rtt !== null) {
        body.push(h('p', { class: 'mp-ping' }, t('mp.ping', { ms: this.rtt })));
      }
      body.push(
        h(
          'div',
          { class: 'row' },
          button(t('mp.leave'), () => this.leave()),
        ),
      );
    }
    return h(
      'div',
      { class: 'menu-page multiplayer' },
      h('div', { class: 'panel menu-panel' }, ...body),
    );
  }

  private startView(
    button: (label: string, onClick: () => void, primary?: boolean) => HTMLElement,
  ) {
    const input = h('input', {
      class: 'code-input',
      maxlength: '6',
      autocomplete: 'off',
      spellcheck: 'false',
      placeholder: t('mp.code'),
      'aria-label': t('mp.code'),
    }) as HTMLInputElement;
    const tryJoin = () => {
      const code = parseRoomCode(input.value);
      if (!code) {
        this.codeError = true;
        this.rerender();
        return;
      }
      this.codeError = false;
      this.join(code);
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') tryJoin();
    });
    const out: HTMLElement[] = [
      h(
        'div',
        { class: 'menu-buttons' },
        button(t('mp.create'), () => this.create(), true),
      ),
      h('div', { class: 'join-row' }, input, button(t('mp.join'), tryJoin)),
    ];
    if (this.codeError)
      out.push(h('p', { class: 'mp-status error', role: 'alert' }, t('mp.invalidCode')));
    out.push(h('div', { class: 'row' }, button(t('common.back'), this.back)));
    return out;
  }

  dispose(): void {
    this.leave(false);
  }
}

function errKey(e: NonNullable<Connection['error']>): string {
  return e === 'not-found' ? 'notFound' : e;
}
