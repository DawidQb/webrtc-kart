import { t, type MessageKey } from '../i18n';
import { KART_COLORS } from '../game/kart-view';
import type { Connection } from '../net/connection';
import { GameLink, type PlayerInfo } from '../net/link';
import { Lobby, type LobbyStart } from '../net/lobby';
import type { RaceSettings } from '../net/protocol';
import { DIFFICULTIES, updateSettings } from '../settings';
import { TRACK_DEFS } from '../tracks';
import { prepareTrack, trackProgress, trackReady } from '../tracks/assets';
import { TRACK_IDS, type TrackId } from '../tracks/types';
import { parseRoomCode, roomLink } from '../net/signaling';
import { h } from './dom';
import { driverPortrait } from './driver-portrait';
import { trackCredits } from './track-credits';

export interface NetApi {
  create(): Connection;
  join(code: string): Connection;
  /** Same-browser signaling (dev mode). */
  local: boolean;
  /** This player's name, driver and colour (sent in `hello`). */
  me(): PlayerInfo;
  /** Initial race settings when hosting. */
  settings(): RaceSettings;
  /** The host started the race (called on both sides). */
  onStart(start: LobbyStart, lobby: Lobby, rtt: number | null): void;
}

const TRACKS = TRACK_IDS;
const hex = (c: number) => `#${KART_COLORS[c].toString(16).padStart(6, '0')}`;

type ButtonFn = (label: string, onClick: () => void, primary?: boolean) => HTMLElement;

const PING_EVERY = 1000;

/**
 * Multiplayer page: create a room (code + link) or join one, with live connection status.
 * Keeps its Connection across re-renders (e.g. a language change).
 */
export class MultiplayerPanel {
  conn: Connection | null = null;
  link: GameLink | null = null;
  lobby: Lobby | null = null;
  private rtt: number | null = null;
  /** The ping line in the latest render (null if it has none). */
  private pingEl: HTMLElement | null = null;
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
    const link = new GameLink(c, this.net.me);
    this.link = link;
    const lobby = new Lobby(link, c.role, this.net.me(), this.net.settings());
    this.lobby = lobby;
    lobby.onChange(() => this.rerender());
    lobby.onStart((start) => this.net.onStart(start, lobby, this.rtt));
    link.on('ping', (e) => link.send({ t: 'pong', at: e.at }));
    link.on('pong', (e) => {
      this.rtt = Math.round(performance.now() - e.at);
      // Update the shown ping in place. Re-rendering every second would swallow clicks that
      // span a re-render (pressed on the old button, released on its replacement).
      if (this.pingEl) this.pingEl.textContent = t('mp.ping', { ms: this.rtt });
      else this.rerender();
    });
    this.offStatus = link.onChange(() => {
      if (link.ready && !this.ping) {
        const send = () => link.send({ t: 'ping', at: performance.now() });
        send();
        this.ping = setInterval(send, PING_EVERY);
      }
      if (c.status === 'closed') this.stopPing();
      this.rerender();
    });
    this.rerender();
  }

  private pingLine(rtt: number): HTMLElement {
    this.pingEl = h('p', { class: 'mp-ping' }, t('mp.ping', { ms: rtt }));
    return this.pingEl;
  }

  /** The track whose pictures failed to download (until another is picked). */
  private failed: TrackId | null = null;

  /**
   * Both must have the track's pictures before the race can start: get them here, in the lobby.
   * Returns what to tell the player meanwhile, or null when the track is ready.
   */
  private download(track: TrackId, button: ButtonFn): HTMLElement | null {
    if (trackReady(track)) return null;
    if (this.failed === track) {
      const again = () => {
        this.failed = null;
        this.rerender();
      };
      return h(
        'div',
        { class: 'mp-failed' },
        h('p', { class: 'mp-hint', role: 'alert' }, t('common.downloadFailed')),
        button(t('mp.retry'), again),
      );
    }
    const line = h('p', { class: 'mp-hint', role: 'status' });
    const show = () => {
      const percent = Math.floor(trackProgress(track) * 100);
      line.textContent = t('mp.downloading', { percent });
    };
    show();
    // (Shown in place, like the ping: rendering anew would swallow clicks.)
    prepareTrack(track, show).then(
      () => this.lobby?.settings.track === track && this.rerender(),
      () => {
        this.failed = track;
        this.rerender();
      },
    );
    return line;
  }

  private stopPing(): void {
    if (this.ping) clearInterval(this.ping);
    this.ping = null;
  }

  leave(rerender = true): void {
    this.stopPing();
    this.offStatus?.();
    this.offStatus = null;
    this.lobby?.dispose();
    this.lobby = null;
    this.conn?.close();
    this.conn = null;
    this.link = null;
    if (rerender) this.rerender();
  }

  render(button: ButtonFn): HTMLElement {
    this.pingEl = null;
    const c = this.conn;
    if (c && c.status === 'connected' && this.link?.ready && this.lobby) {
      return this.lobbyView(this.lobby, button);
    }
    const body: (HTMLElement | string)[] = [h('h2', {}, t('menu.multiplayer'))];
    if (this.net.local) body.push(h('p', { class: 'mp-note' }, t('mp.localMode')));

    if (!c) {
      body.push(...this.startView(button));
    } else if (c.status === 'closed') {
      const key: MessageKey = this.link?.versionMismatch
        ? 'mp.err.version'
        : c.error
          ? (`mp.err.${errKey(c.error)}` as MessageKey)
          : 'mp.err.lost';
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
      const remote = this.link?.ready ? this.link.remote : null;
      const status =
        c.status === 'connected' && remote
          ? t('mp.connectedWith', { name: remote.name })
          : c.status === 'connected'
            ? t('mp.connecting')
            : c.status === 'connecting'
              ? t('mp.connecting')
              : c.role === 'host'
                ? t('mp.waitingFriend')
                : t('mp.searching');
      body.push(
        h('p', { class: `mp-status ${remote ? 'connected' : c.status}`, role: 'status' }, status),
      );
      if (remote && this.rtt !== null) body.push(this.pingLine(this.rtt));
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

  private lobbyView(lobby: Lobby, button: ButtonFn): HTMLElement {
    const host = lobby.role === 'host';
    const friend = lobby.friend!;
    const player = (p: PlayerInfo, isMe: boolean, isHost: boolean) => {
      const readyText =
        !isMe && !lobby.friendHere
          ? t('mp.atResults')
          : isHost
            ? ''
            : lobby.guestReady
              ? t('mp.ready')
              : t('mp.notReady');
      return h(
        'li',
        { class: `lobby-player${isMe ? ' me' : ''}` },
        h('span', { class: 'swatch', style: `background:${hex(p.color)}` }),
        driverPortrait(p.driver),
        h('span', { class: 'name' }, p.name, isMe ? ` ${t('mp.you')}` : ''),
        isHost ? h('span', { class: 'badge host' }, t('mp.host')) : '',
        readyText
          ? h(
              'span',
              { class: `ready ${lobby.guestReady && (isMe || lobby.friendHere) ? 'yes' : 'no'}` },
              readyText,
            )
          : '',
      );
    };
    const players = h(
      'ul',
      { class: 'lobby-players' },
      host ? player(lobby.me, true, true) : player(friend, false, true),
      host ? player(friend, false, false) : player(lobby.me, true, false),
    );

    const st = lobby.settings;
    const tracks = h(
      'div',
      { class: 'track-cards' },
      ...TRACKS.map((id) => {
        const b = h(
          'button',
          {
            type: 'button',
            class: `track-card ${id}${st.track === id ? ' active' : ''}`,
            'aria-pressed': String(st.track === id),
          },
          h('span', { class: 'track-name' }, t(`track.${id}` as MessageKey)),
        ) as HTMLButtonElement;
        b.disabled = !host || !TRACK_DEFS[id];
        b.addEventListener('click', () => {
          this.failed = null;
          updateSettings({ track: id });
          // (Each track has its own number of laps.)
          lobby.setSettings({ track: id, laps: this.net.settings().laps });
        });
        return b;
      }),
      trackCredits(st.track),
    );
    const diff = h(
      'div',
      { class: 'segmented', role: 'radiogroup', 'aria-label': t('setup.difficulty') },
      ...DIFFICULTIES.map((d) => {
        const b = h(
          'button',
          {
            type: 'button',
            role: 'radio',
            class: st.difficulty === d ? 'active' : '',
            'aria-checked': String(st.difficulty === d),
          },
          t(`difficulty.${d}` as MessageKey),
        ) as HTMLButtonElement;
        b.disabled = !host;
        b.addEventListener('click', () => {
          lobby.setSettings({ difficulty: d });
          updateSettings({ difficulty: d });
        });
        return b;
      }),
    );
    const power = h(
      'button',
      {
        type: 'button',
        class: 'toggle',
        role: 'switch',
        'aria-checked': String(st.powerUps),
      },
      h('span', { class: 'toggle-label' }, t('menu.powerUps')),
      h('span', { class: 'toggle-state' }, t(st.powerUps ? 'menu.on' : 'menu.off')),
    ) as HTMLButtonElement;
    power.disabled = !host;
    power.addEventListener('click', () => {
      lobby.setSettings({ powerUps: !st.powerUps });
      updateSettings({ powerUps: !st.powerUps });
    });

    const actions: HTMLElement[] = [];
    const download = this.download(st.track, button);
    let hint = '';
    if (host) {
      const start = button(t('setup.start'), () => lobby.start(), true) as HTMLButtonElement;
      start.disabled = !lobby.canStart || download !== null;
      actions.push(start);
      if (!lobby.friendHere) hint = t('mp.waitBack');
      else if (!lobby.guestReady) hint = t('mp.waitReady');
    } else {
      const ready = button(
        lobby.guestReady ? t('mp.notYet') : t('mp.imReady'),
        () => lobby.setReady(!lobby.guestReady),
        true,
      ) as HTMLButtonElement;
      ready.disabled = download !== null;
      actions.push(ready);
      hint = !lobby.friendHere
        ? t('mp.waitBack')
        : lobby.guestReady
          ? t('mp.waitStart')
          : t('mp.hostPicks');
    }
    return h(
      'div',
      { class: 'menu-page multiplayer lobby' },
      h(
        'div',
        { class: 'panel menu-panel wide' },
        h('h2', {}, t('mp.lobby')),
        players,
        h('h3', {}, t('setup.track')),
        tracks,
        h('h3', {}, t('setup.difficulty')),
        diff,
        power,
        download ?? (hint ? h('p', { class: 'mp-hint', role: 'status' }, hint) : ''),
        this.rtt !== null ? this.pingLine(this.rtt) : '',
        h(
          'div',
          { class: 'row' },
          button(t('mp.leave'), () => this.leave()),
          ...actions,
        ),
      ),
    );
  }

  private startView(button: ButtonFn) {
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
