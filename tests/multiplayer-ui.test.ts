// @vitest-environment jsdom
import type { PlayerInfo } from '../src/net/link';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Connection } from '../src/net/connection';
import { reloadLang, setLang } from '../src/i18n';
import { reloadSettings } from '../src/settings';
import { Menu } from '../src/ui/menu';
import { createFakePeer, FakePeer, memoryBus } from './helpers/fake-net';
import { writePack } from '../src/util/pack';

// (Pictures can't be decoded here.)
vi.mock(import('../src/tracks/kielce-hd/assets'), async (original) => ({
  ...(await original()),
  unpackKielce: async () => {},
}));

const button = (root: HTMLElement, text: string) =>
  [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    b.textContent?.startsWith(text),
  )!;

describe('Multiplayer page', () => {
  let bus: ReturnType<typeof memoryBus>;
  const menus: Menu[] = [];
  const starts = new Map<Menu, ReturnType<typeof vi.fn>>();
  const make = (
    local = false,
    me: PlayerInfo = { name: local ? 'Lokal' : 'Zosia', driver: 'curie', color: 2 },
  ) => {
    const opts = { transport: bus.factory, iceServers: [], createPeer: createFakePeer };
    const onStart = vi.fn();
    const m = new Menu({
      startRace: vi.fn(),
      net: {
        local,
        me: () => me,
        settings: () => ({ track: 'coastal', powerUps: true, difficulty: 'normal', laps: 3 }),
        create: () => Connection.host(opts),
        join: (code) => Connection.join(code, { ...opts, joinTimeout: 3000 }),
        onStart,
      },
    });
    starts.set(m, onStart);
    menus.push(m);
    button(m.el, 'Gra wieloosobowa').click();
    return m;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    reloadSettings();
    reloadLang();
    bus = memoryBus();
    FakePeer.all = [];
  });
  afterEach(() => {
    for (const m of menus.splice(0)) m.dispose();
    vi.useRealTimers();
  });

  it('is disabled ("soon") without networking', () => {
    const m = new Menu({ startRace: vi.fn() });
    expect(button(m.el, 'Gra wieloosobowa').disabled).toBe(true);
    m.dispose();
  });

  it('host shows the code, link and waiting status; guest joins by typed code; both connect', async () => {
    const host = make();
    button(host.el, 'Utwórz wyścig').click();
    await vi.advanceTimersByTimeAsync(700);
    const code = host.el.querySelector('.mp-code')!.textContent!;
    expect(code).toMatch(/^[A-Z2-9]{4}$/);
    expect(host.el.querySelector('.mp-link')!.textContent).toContain(`#room=${code}`);
    expect(host.el.querySelector('.mp-status')!.textContent).toBe('Czekam na znajomego…');

    const guest = make();
    guest.el.querySelector<HTMLInputElement>('.code-input')!.value = code.toLowerCase();
    button(guest.el, 'Dołącz').click();
    expect(guest.el.querySelector('.mp-status')!.textContent).toBe('Szukam pokoju…');
    await vi.advanceTimersByTimeAsync(200);
    // Connected: both see the lobby with both players.
    expect(host.el.querySelector('h2')!.textContent).toBe('Poczekalnia');
    expect(guest.el.querySelector('h2')!.textContent).toBe('Poczekalnia');
    // The test message (ping) round-trips.
    await vi.advanceTimersByTimeAsync(10);
    expect(guest.el.querySelector('.mp-ping')!.textContent).toMatch(/^Ping: \d+ ms$/);

    // The host disconnects: the guest sees the connection was lost.
    button(host.el, 'Rozłącz').click();
    expect(guest.el.querySelector('.mp-status.error')!.textContent).toBe(
      'Połączenie zostało przerwane.',
    );
  });

  async function lobbyPair(
    hostMe: PlayerInfo = { name: 'Ala', driver: 'jukac' as const, color: 2 },
    guestMe: PlayerInfo = { name: 'Olek', driver: 'goat' as const, color: 5 },
  ) {
    const host = make(false, hostMe);
    button(host.el, 'Utwórz wyścig').click();
    await vi.advanceTimersByTimeAsync(700);
    const code = host.el.querySelector('.mp-code')!.textContent!;
    const guest = make(false, guestMe);
    guest.el.querySelector<HTMLInputElement>('.code-input')!.value = code;
    button(guest.el, 'Dołącz').click();
    await vi.advanceTimersByTimeAsync(200);
    return { host, guest };
  }
  const players = (m: Menu) =>
    [...m.el.querySelectorAll('.lobby-player')].map((li) => ({
      name: li.querySelector('.name')!.textContent,
      color: (li.querySelector('.swatch') as HTMLElement).style.background,
      ready: li.querySelector('.ready')?.textContent ?? null,
    }));
  const active = (m: Menu) =>
    [...m.el.querySelectorAll('.lobby .active, .lobby [aria-checked="true"]')].map(
      (b) => b.textContent,
    );

  it('lobby: both see each other, the same settings, and the guest mirrors changes live', async () => {
    const { host, guest } = await lobbyPair();
    expect(players(host).map((p) => p.name)).toEqual(['Ala (ty)', 'Olek']);
    expect(players(guest).map((p) => p.name)).toEqual(['Ala', 'Olek (ty)']);
    expect(players(host).map((p) => p.color)).toEqual(players(guest).map((p) => p.color));
    expect(active(guest)).toEqual(active(host));

    // Only the host can change settings.
    expect(button(guest.el, 'Neonowe Miasto').disabled).toBe(true);
    button(host.el, 'Neonowe Miasto').click();
    button(host.el, 'Trudny').click();
    button(host.el, 'Bonusy').click();
    await vi.advanceTimersByTimeAsync(5);
    expect(active(host)).toEqual(['Neonowe Miasto', 'Trudny']);
    expect(active(guest)).toEqual(active(host));
    expect(guest.el.querySelector('.toggle')!.textContent).toBe('BonusyWył.');
  });

  it('lobby: ready state gates the start; a settings change un-readies; start reaches both', async () => {
    const { host, guest } = await lobbyPair();
    const start = button(host.el, 'Start');
    expect(start.disabled).toBe(true);
    expect(host.el.querySelector('.mp-hint')!.textContent).toBe(
      'Czekam, aż znajomy będzie gotowy…',
    );
    button(guest.el, 'Jestem gotowy!').click();
    await vi.advanceTimersByTimeAsync(5);
    expect(players(host)[1].ready).toBe('Gotowy');
    expect(button(host.el, 'Start').disabled).toBe(false);

    // Host changes the track: the guest must confirm again.
    button(host.el, 'Neonowe Miasto').click();
    await vi.advanceTimersByTimeAsync(5);
    expect(button(host.el, 'Start').disabled).toBe(true);
    expect(players(guest)[1].ready).toBe('Niegotowy');

    button(guest.el, 'Jestem gotowy!').click();
    await vi.advanceTimersByTimeAsync(5);
    button(host.el, 'Start').click();
    await vi.advanceTimersByTimeAsync(5);
    const [hs] = starts.get(host)!.mock.calls[0];
    const [gs] = starts.get(guest)!.mock.calls[0];
    expect(gs).toEqual(hs);
    expect(hs.settings).toEqual({ track: 'neon', powerUps: true, difficulty: 'normal', laps: 3 });
  });

  it('lobby: a track with pictures of its own must be downloaded first, and may be tried again', async () => {
    const { host, guest } = await lobbyPair();
    let end!: { good: (pack: Uint8Array<ArrayBuffer>) => void; bad: (e: Error) => void };
    let tell!: (loaded: number, total: number) => void;
    const fetched = vi.fn((_name: string, progress: typeof tell) => {
      tell = progress;
      return new Promise<Uint8Array<ArrayBuffer>>((good, bad) => (end = { good, bad }));
    });
    globalThis.__wkPack = fetched;
    const hint = (m: Menu) => m.el.querySelector('.mp-hint')!.textContent;
    button(host.el, 'Kielce High-Res').click();
    await vi.advanceTimersByTimeAsync(5);
    tell(3e6, 30e6);
    expect(hint(host)).toBe('Pobieram tor: 10%');
    expect(hint(guest)).toBe('Pobieram tor: 10%');
    expect(button(guest.el, 'Jestem gotowy!').disabled).toBe(true);

    end.bad(new Error('offline'));
    await vi.advanceTimersByTimeAsync(5);
    expect(hint(guest)).toMatch(/^Nie udało się pobrać toru/);
    expect(button(guest.el, 'Jestem gotowy!').disabled).toBe(true);
    button(guest.el, 'Spróbuj ponownie').click();
    expect(hint(guest)).toBe('Pobieram tor: 0%');
    end.good(writePack({}));
    await vi.advanceTimersByTimeAsync(5);
    expect(fetched).toHaveBeenCalledTimes(2);
    button(guest.el, 'Jestem gotowy!').click();
    await vi.advanceTimersByTimeAsync(5);
    expect(button(host.el, 'Start').disabled).toBe(false);
    globalThis.__wkPack = undefined;
  });

  it('lobby: the ping updates in place, so a click is never lost to a re-render', async () => {
    const { guest } = await lobbyPair();
    await vi.advanceTimersByTimeAsync(10);
    const ready = button(guest.el, 'Jestem gotowy!');
    const ping = guest.el.querySelector('.mp-ping')!;
    expect(ping.textContent).toMatch(/^Ping: \d+ ms$/);
    // Several pings later the same button (and ping line) are still on the page.
    await vi.advanceTimersByTimeAsync(5000);
    expect(guest.el.contains(ready)).toBe(true);
    expect(guest.el.contains(ping)).toBe(true);
    expect(guest.el.querySelector('.mp-ping')).toBe(ping);
  });

  it('lobby: on a colour clash the guest gets another colour, seen by both', async () => {
    const { host, guest } = await lobbyPair(
      { name: 'Ala', driver: 'jukac' as const, color: 3 },
      { name: 'Olek', driver: 'goat' as const, color: 3 },
    );
    await vi.advanceTimersByTimeAsync(5);
    const h = players(host).map((p) => p.color);
    expect(h[0]).not.toBe(h[1]);
    expect(players(guest).map((p) => p.color)).toEqual(h);
    expect(guest.mp!.lobby!.me.color).toBe(4);
  });

  it('lobby: each player keeps their own language', async () => {
    const { host } = await lobbyPair();
    setLang('sw');
    // jsdom shares one language; what matters is that only data crosses the wire.
    expect(host.el.querySelector('h2')!.textContent).toBe('Ukumbi');
    expect(button(host.el, 'Anza')).toBeTruthy();
    setLang('pl');
  });

  it('validates the typed code', () => {
    const m = make();
    m.el.querySelector<HTMLInputElement>('.code-input')!.value = 'AB';
    button(m.el, 'Dołącz').click();
    expect(m.el.querySelector('.mp-status.error')!.textContent).toBe('Kod ma 4 znaki.');
  });

  it('shows "room not found" with a retry for a code nobody hosts', async () => {
    const m = make();
    m.el.querySelector<HTMLInputElement>('.code-input')!.value = 'QQQQ';
    button(m.el, 'Dołącz').click();
    await vi.advanceTimersByTimeAsync(3100);
    expect(m.el.querySelector('.mp-status.error')!.textContent).toBe(
      'Nie znaleziono pokoju. Sprawdź kod.',
    );
    expect(button(m.el, 'Spróbuj ponownie')).toBeTruthy();
    button(m.el, 'Wstecz').click();
    expect(m.el.querySelector('.code-input')).toBeTruthy();
  });

  it('keeps the connection across a language change and explains local mode', async () => {
    const m = make(true);
    expect(m.el.querySelector('.mp-note')).toBeTruthy();
    button(m.el, 'Utwórz wyścig').click();
    await vi.advanceTimersByTimeAsync(700);
    const code = m.el.querySelector('.mp-code')!.textContent;
    setLang('en');
    expect(m.el.querySelector('.mp-code')!.textContent).toBe(code);
    expect(m.el.querySelector('.mp-status')!.textContent).toBe('Waiting for your friend…');
    setLang('pl');
  });

  it('leaving the page closes the connection', async () => {
    const m = make();
    button(m.el, 'Utwórz wyścig').click();
    await vi.advanceTimersByTimeAsync(700);
    const conn = m.mp!.conn!;
    m.show('main');
    expect(conn.status).toBe('closed');
    expect(bus.openCount()).toBe(0);
  });
});

describe('Multiplayer page: version mismatch', () => {
  it('explains that both players must reload', async () => {
    vi.useFakeTimers();
    localStorage.clear();
    reloadSettings();
    reloadLang();
    const bus = memoryBus();
    const opts = { transport: bus.factory, iceServers: [], createPeer: createFakePeer };
    const net = {
      local: false,
      me: () => ({ name: 'A', driver: 'jukac' as const, color: 0 }),
      settings: () => ({
        track: 'coastal' as const,
        powerUps: true,
        difficulty: 'normal' as const,
        laps: 3,
      }),
      onStart: vi.fn(),
      create: () => Connection.host(opts),
      join: (code: string) => Connection.join(code, opts),
    };
    const m = new Menu({ startRace: vi.fn(), net });
    button(m.el, 'Gra wieloosobowa').click();
    button(m.el, 'Utwórz wyścig').click();
    await vi.advanceTimersByTimeAsync(700);
    const code = m.el.querySelector('.mp-code')!.textContent!;
    // A "future" client joins and greets with another protocol version.
    const other = Connection.join(code, opts);
    await vi.advanceTimersByTimeAsync(200);
    other.sendEvent({ v: 99, t: 'hello', protocol: 99, name: 'B', driver: 'goat', color: 1 });
    await vi.advanceTimersByTimeAsync(5);
    expect(m.el.querySelector('.mp-status.error')!.textContent).toBe(
      'Znajomy ma inną wersję gry. Odświeżcie oboje stronę.',
    );
    m.dispose();
    vi.useRealTimers();
  });
});
