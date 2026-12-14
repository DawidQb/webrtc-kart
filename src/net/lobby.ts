import { KART_COLORS } from '../game/kart-view';
import type { GameLink, PlayerInfo } from './link';
import type { RaceSettings } from './protocol';

export interface LobbyStart {
  settings: RaceSettings;
  seed: number;
  /** Race slots: host and guest (bots take the others). */
  slots: { host: number; guest: number };
  /** Milliseconds until the countdown begins (host-timed). */
  delay: number;
}

/** First colour (after `taken`) that isn't `taken`. */
export function otherColor(taken: number): number {
  return (taken + 1) % KART_COLORS.length;
}

/**
 * Pre-race lobby over a GameLink. The host owns the settings and starts the race; the guest
 * mirrors the settings live and says when they're ready. Names and colours come from the
 * links' hello; on a colour clash the guest switches to another colour automatically.
 */
export class Lobby {
  settings: RaceSettings;
  me: PlayerInfo;
  guestReady = false;
  started: LobbyStart | null = null;
  /** The friend is in the lobby (false while they are still racing / on the results screen). */
  friendHere = true;
  private readonly changeCbs: (() => void)[] = [];
  private readonly startCbs: ((s: LobbyStart) => void)[] = [];
  private readonly offs: (() => void)[] = [];

  constructor(
    readonly link: GameLink,
    readonly role: 'host' | 'guest',
    me: PlayerInfo,
    settings: RaceSettings,
    private readonly random: () => number = Math.random,
  ) {
    this.me = { ...me };
    this.settings = { ...settings };
    this.offs.push(
      link.onChange(() => this.onLinkChange()),
      link.on('settings', (e) => {
        if (this.role !== 'guest') return;
        this.settings = { ...e.settings };
        this.setReady(false); // changed settings: let the guest look again
        this.changed();
      }),
      link.on('ready', (e) => {
        if (this.role !== 'host') return;
        this.guestReady = e.ready;
        this.changed();
      }),
      link.on('rematch', () => {
        this.friendHere = true;
        this.changed();
      }),
      link.on('start', (e) => {
        if (this.role !== 'guest' || this.started) return;
        this.begin({ settings: this.settings, seed: e.seed, slots: e.slots, delay: e.delay });
      }),
    );
    this.onLinkChange();
  }

  get friend(): PlayerInfo | null {
    return this.link.remote;
  }

  /** Can the host start now? */
  get canStart(): boolean {
    return (
      this.role === 'host' && this.link.ready && this.guestReady && this.friendHere && !this.started
    );
  }

  /** Back from a race's results screen to the lobby, ready for another start. */
  rematch(): void {
    if (!this.started) return;
    this.started = null;
    this.link.send({ t: 'rematch' });
    this.changed();
  }

  onChange(cb: () => void): void {
    this.changeCbs.push(cb);
  }

  onStart(cb: (s: LobbyStart) => void): void {
    this.startCbs.push(cb);
  }

  /** Host: change the race settings (sent to the guest immediately). */
  setSettings(patch: Partial<RaceSettings>): void {
    if (this.role !== 'host' || this.started) return;
    this.settings = { ...this.settings, ...patch };
    this.guestReady = false; // the guest re-confirms after a change
    this.link.send({ t: 'settings', settings: this.settings });
    this.changed();
  }

  /** Guest: ready / not ready. */
  setReady(ready: boolean): void {
    if (this.role !== 'guest') return;
    this.guestReady = ready;
    this.link.send({ t: 'ready', ready });
    this.changed();
  }

  /** Host: start the race (only when the guest is ready). */
  start(delay = 1500): boolean {
    if (!this.canStart) return false;
    const s: LobbyStart = {
      settings: this.settings,
      seed: Math.floor(this.random() * 2 ** 32),
      slots: { host: 0, guest: 1 },
      delay,
    };
    this.link.send({ t: 'start', delay: s.delay, seed: s.seed, slots: s.slots });
    this.begin(s);
    return true;
  }

  dispose(): void {
    for (const off of this.offs) off();
  }

  private begin(s: LobbyStart): void {
    this.started = s;
    // After the race both come back via Rematch; the guest confirms again.
    this.guestReady = false;
    this.friendHere = false;
    this.changed();
    for (const cb of this.startCbs) cb(s);
  }

  private greeted = false;

  private onLinkChange(): void {
    if (this.link.ready && !this.greeted) {
      this.greeted = true;
      const f = this.link.remote!;
      // Same colour as the host? The guest takes another one (for this race only).
      if (this.role === 'guest' && f.color === this.me.color) {
        this.me = { ...this.me, color: otherColor(f.color) };
        this.link.send({ t: 'player', ...this.me });
      }
      if (this.role === 'host') this.link.send({ t: 'settings', settings: this.settings });
    }
    this.changed();
  }

  private changed(): void {
    for (const cb of this.changeCbs) cb();
  }
}
