// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES, reloadLang, setLang } from '../src/i18n';
import { getSettings, reloadSettings } from '../src/settings';
import { Menu } from '../src/ui/menu';
import { backToPlace, placeOf } from '../src/ui/track-picker';
import { raceLineup } from '../src/app';
import { DRIVER_IDS } from '../src/game/drivers';
import { KART_COLORS } from '../src/game/kart-view';

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
  reloadLang();
});

const button = (root: HTMLElement, text: string) =>
  [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    b.textContent?.startsWith(text),
  )!;

describe('Menu', () => {
  it('shows the main menu in Polish with multiplayer still disabled', () => {
    const m = new Menu({ startRace: vi.fn() });
    expect(m.el.querySelector('h1')?.textContent).toBe('WebRTC Kart');
    expect(button(m.el, 'Wyścig z AI').disabled).toBe(false);
    expect(button(m.el, 'Gra wieloosobowa').disabled).toBe(true);
    expect(button(m.el, 'Jazda na czas').disabled).toBe(false);
    m.dispose();
  });

  it('Time Trial page shows per-track records and starts a time trial', () => {
    localStorage.setItem(
      'wk.records',
      JSON.stringify({ coastal: { bestLap: 41.5, bestRace: 130.25, ghost: null } }),
    );
    const startRace = vi.fn();
    const m = new Menu({ startRace });
    button(m.el, 'Jazda na czas').click();
    expect(m.el.querySelector('h2')?.textContent).toBe('Jazda na czas');
    const dd = [...m.el.querySelectorAll('.tt-records dd')].map((e) => e.textContent);
    expect(dd).toEqual(['0:41.500', '2:10.250']);
    expect(m.el.querySelector('.segmented')).toBeNull(); // no difficulty in Time Trial
    button(m.el, 'Start').click();
    expect(startRace).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'timeTrial', track: 'coastal', powerUps: false }),
    );
    m.dispose();
  });

  it('Time Trial page says "none" without records', () => {
    const m = new Menu({ startRace: vi.fn() });
    button(m.el, 'Jazda na czas').click();
    const dd = [...m.el.querySelectorAll('.tt-records dd')].map((e) => e.textContent);
    expect(dd).toEqual(['brak', 'brak']);
    m.dispose();
  });

  it('re-renders when the language changes', () => {
    const m = new Menu({ startRace: vi.fn() });
    setLang('sw');
    expect(button(m.el, 'Mbio dhidi ya AI')).toBeTruthy();
    m.dispose();
  });

  it('edits the profile name, driver and kart colour', () => {
    const m = new Menu({ startRace: vi.fn() });
    const input = m.el.querySelector<HTMLInputElement>('.name-input')!;
    input.value = '   Super Kierowca 3000  ';
    input.dispatchEvent(new Event('change'));
    expect(getSettings().name).toBe('Super Kierow');
    m.el.querySelector<HTMLButtonElement>('.driver-current')!.click();
    expect(m.el.querySelectorAll('.driver-card')).toHaveLength(DRIVER_IDS.length);
    const jukac = () => m.el.querySelector<HTMLButtonElement>('[data-driver=jukac]')!;
    jukac().click();
    expect(getSettings().driver).toBe('jukac');
    expect(jukac().getAttribute('aria-checked')).toBe('true');
    expect(m.el.querySelector('.driver-about')!.textContent).toContain('Żywiec');
    m.el.querySelectorAll<HTMLButtonElement>('.color')[5].click();
    expect(getSettings().color).toBe(5);
    expect(m.el.querySelectorAll('.color')[5].classList.contains('active')).toBe(true);
    button(m.el, 'OK').click();
    expect(m.el.querySelector('.driver-current .driver-name')!.textContent).toBe('Jukac');
    m.dispose();
  });

  it('toggles power-ups from the main screen', () => {
    const m = new Menu({ startRace: vi.fn() });
    const toggle = m.el.querySelector<HTMLButtonElement>('.toggle')!;
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    toggle.click();
    expect(getSettings().powerUps).toBe(false);
    expect(m.el.querySelector('.toggle')!.getAttribute('aria-checked')).toBe('false');
    m.dispose();
  });

  it('race setup: picks a track and difficulty, then starts the race', () => {
    const startRace = vi.fn();
    const m = new Menu({ startRace });
    button(m.el, 'Wyścig z AI').click();
    const cards = () => m.el.querySelectorAll<HTMLButtonElement>('.track-card');
    expect([...cards()].map((c) => c.textContent)).toEqual([
      'Nadmorski tor',
      'Neonowe Miasto',
      'Żywiec',
      'Kielce',
      'Żywiec Opus 5.6',
      'Kielce Opus 5.6',
      'Neukölln Opus 5.6',
      'Świat Gołębi Opus 5.6',
      'Bałtyk Opus 5.6',
      'Malta Opus 5.6',
      'Ożywione Obrazy Opus 5.6',
      'Rafa i Głębina Opus 5.6',
      'Kielce High-Res Opus 5.6',
    ]);
    // Map credits come with the track that is built from open map data.
    expect(m.el.querySelector('.track-credits')).toBeNull();
    cards()[4].click();
    expect(m.el.querySelector('.track-credits')!.textContent).toContain('OpenStreetMap');
    cards()[0].click();
    expect([...cards()].map((c) => c.disabled)).toEqual(Array(13).fill(false));
    expect(m.el.querySelector('.track-card .badge')).toBeNull();
    cards()[1].click();
    expect(cards()[1].getAttribute('aria-pressed')).toBe('true');
    button(m.el, 'Trudny').click();
    button(m.el, 'Start!').click();
    expect(startRace).toHaveBeenCalledWith({
      track: 'neon',
      difficulty: 'hard',
      powerUps: true,
    });
    m.dispose();
  });

  it('time trial can be run on Neon City too', () => {
    const startRace = vi.fn();
    const m = new Menu({ startRace });
    button(m.el, 'Jazda na czas').click();
    m.el.querySelectorAll<HTMLButtonElement>('.track-card')[1].click();
    button(m.el, 'Start!').click();
    expect(startRace).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'timeTrial', track: 'neon' }),
    );
    m.dispose();
  });

  it('settings: the graphics can be chosen, and are remembered', () => {
    const m = new Menu({ startRace: vi.fn() });
    button(m.el, 'Ustawienia').click();
    const on = () => m.el.querySelector('.segmented [aria-checked="true"]')?.textContent;
    const hint = () => m.el.querySelector('.graphics-hint')?.textContent;
    expect(on()).toBe('Automatyczna');
    button(m.el, 'Lekka').click();
    expect(getSettings().graphics).toBe('light');
    expect([on(), hint()]).toEqual(['Lekka', MESSAGES.pl['graphics.light.hint']]);
    reloadSettings();
    expect(getSettings().graphics).toBe('light');
    m.dispose();
  });

  it('says what to do where the browser draws without the GPU, until told not to', () => {
    const fast = new Menu({ startRace: vi.fn() });
    expect(fast.el.querySelector('.gpu-note')).toBeNull();
    fast.dispose();
    const m = new Menu({ startRace: vi.fn(), noGpu: true });
    expect(m.el.querySelector('.gpu-note')?.textContent).toContain('akcelerację graficzną');
    button(m.el, 'Nie pokazuj').click();
    expect(m.el.querySelector('.gpu-note')).toBeNull();
    m.dispose();
    reloadSettings();
    const later = new Menu({ startRace: vi.fn(), noGpu: true });
    expect(later.el.querySelector('.gpu-note')).toBeNull();
    later.dispose();
  });

  it('settings: volume sliders and mute persist; back returns to main', () => {
    const m = new Menu({ startRace: vi.fn() });
    button(m.el, 'Ustawienia').click();
    const sliders = m.el.querySelectorAll<HTMLInputElement>('input[type=range]');
    sliders[0].value = '25';
    sliders[0].dispatchEvent(new Event('input'));
    expect(getSettings().musicVolume).toBe(0.25);
    m.el.querySelector<HTMLButtonElement>('.toggle')!.click();
    expect(getSettings().muted).toBe(true);
    expect(m.el.querySelectorAll('table.controls tbody tr')).toHaveLength(6);
    button(m.el, 'Wstecz').click();
    expect(m.el.querySelector('h1')).not.toBeNull();
    m.dispose();
  });
});

describe('the menu on a phone', () => {
  it('explains the thumbs instead of the keys', () => {
    const m = new Menu({ startRace: vi.fn(), touch: true });
    button(m.el, 'Ustawienia').click();
    const table = m.el.querySelector('table.controls')!;
    expect(table.textContent).toContain('Dotyk');
    expect(table.textContent).toContain('Lewy kciuk');
    expect(table.textContent).not.toContain('Shift');
    expect(table.querySelectorAll('.touch-icon svg')).toHaveLength(4);
    m.dispose();
  });

  it('stays where it was scrolled to when something is picked', () => {
    const m = new Menu({ startRace: vi.fn(), touch: true });
    m.show('setup');
    m.el.scrollTop = 200;
    const list = () => m.el.querySelector<HTMLElement>('.track-cards')!;
    list().scrollTop = 120;
    button(m.el, 'Trudny').click();
    expect(m.el.scrollTop).toBe(200);
    expect(list().scrollTop).toBe(120);
    m.show('main');
    expect(m.el.scrollTop).toBe(0);
    m.dispose();
  });

  it('scrolls the list of tracks no further than it takes to show the picked one', () => {
    // A list 100 px high; the picked card is 40 px high, 300 px down.
    const size = (e: HTMLElement, props: Record<string, number>) => {
      for (const [k, value] of Object.entries(props)) Object.defineProperty(e, k, { value });
    };
    const page = (track: string) => {
      const root = document.createElement('div');
      root.innerHTML = `<div class="track-cards"><button class="track-card active" data-track="${track}"></button></div>`;
      const list = root.querySelector<HTMLElement>('.track-cards')!;
      size(list, { clientHeight: 100 });
      size(list.querySelector('button')!, { offsetTop: 300, offsetHeight: 40 });
      return { root, list };
    };
    const top = (was: Parameters<typeof backToPlace>[1]) => {
      const { root, list } = page('reef');
      backToPlace(root, was);
      expect(placeOf(root)).toEqual({ top: list.scrollTop, track: 'reef' });
      return list.scrollTop;
    };
    expect(top(null)).toBe(248); // just below: up to its lower edge
    expect(top({ top: 260, track: 'neon' })).toBe(260); // in sight already
    expect(top({ top: 320, track: 'neon' })).toBe(292); // just above: down to its upper edge
    expect(top({ top: 0, track: 'reef' })).toBe(0); // not newly picked: left alone
  });
});

describe('raceLineup', () => {
  it('player first with profile name, bots are other drivers in other colours', () => {
    localStorage.setItem('wk.settings', JSON.stringify({ name: 'Ola', driver: 'witch', color: 1 }));
    reloadSettings();
    const l = raceLineup(3);
    expect(l[0]).toMatchObject({
      name: 'Ola',
      driver: 'witch',
      color: KART_COLORS[1],
      control: 'player',
    });
    expect(new Set(l.map((r) => r.driver)).size).toBe(4);
    for (const r of l.slice(1)) expect(r.name).toBe(MESSAGES.pl[`driver.${r.driver!}`]);
    expect(new Set(l.map((r) => r.color)).size).toBe(4);
  });

  it('uses the localized default name when none is set', () => {
    expect(raceLineup(0)[0].name).toBe('Gracz');
  });
});
