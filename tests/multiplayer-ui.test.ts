// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Connection } from '../src/net/connection';
import { reloadLang, setLang } from '../src/i18n';
import { reloadSettings } from '../src/settings';
import { Menu } from '../src/ui/menu';
import { createFakePeer, FakePeer, memoryBus } from './helpers/fake-net';

const button = (root: HTMLElement, text: string) =>
  [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    b.textContent?.startsWith(text),
  )!;

describe('Multiplayer page', () => {
  let bus: ReturnType<typeof memoryBus>;
  const menus: Menu[] = [];
  const make = (local = false) => {
    const opts = { transport: bus.factory, iceServers: [], createPeer: createFakePeer };
    const m = new Menu({
      startRace: vi.fn(),
      net: {
        local,
        me: () => ({ name: local ? 'Lokal' : 'Zosia', color: 2 }),
        create: () => Connection.host(opts),
        join: (code) => Connection.join(code, { ...opts, joinTimeout: 3000 }),
      },
    });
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
    expect(host.el.querySelector('.mp-status.connected')).toBeTruthy();
    // Each side greets with its name (protocol hello).
    expect(guest.el.querySelector('.mp-status.connected')!.textContent).toBe('Połączono z: Zosia');
    // The test message (ping) round-trips.
    await vi.advanceTimersByTimeAsync(10);
    expect(guest.el.querySelector('.mp-ping')!.textContent).toMatch(/^Ping: \d+ ms$/);

    // The host disconnects: the guest sees the connection was lost.
    button(host.el, 'Rozłącz').click();
    expect(guest.el.querySelector('.mp-status.error')!.textContent).toBe(
      'Połączenie zostało przerwane.',
    );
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
      me: () => ({ name: 'A', color: 0 }),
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
    other.sendEvent({ v: 99, t: 'hello', protocol: 99, name: 'B', color: 1 });
    await vi.advanceTimersByTimeAsync(5);
    expect(m.el.querySelector('.mp-status.error')!.textContent).toBe(
      'Znajomy ma inną wersję gry. Odświeżcie oboje stronę.',
    );
    m.dispose();
    vi.useRealTimers();
  });
});
