// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLang } from '../src/i18n';
import { TRACK_IDS } from '../src/tracks';
import { afterPaint, loadingScreen, showFailure, showProgress } from '../src/ui/loading';

describe('loading screen', () => {
  afterEach(() => setLang('pl'));

  it('names the track it is loading, with its picture', () => {
    setLang('pl');
    for (const id of TRACK_IDS) {
      const el = loadingScreen(id);
      expect(el.querySelector(`.track-card.${id} .track-name`)!.textContent).not.toBe('');
      expect(el.querySelector('.spinner')).not.toBeNull();
      expect(el.textContent).toContain('Ładowanie…');
    }
  });

  it('speaks the chosen language', () => {
    setLang('en');
    expect(loadingScreen('neon').textContent).toBe('Neon CityLoading…');
  });

  it('tells how much is downloaded, and offers to try again when that fails', () => {
    setLang('pl');
    const el = loadingScreen('kielce-hd');
    showProgress(el, 12_300_000, 30_000_000);
    expect(el.textContent).toContain('Pobieranie: 12 z 30 MB');
    // All here: now it is being built.
    showProgress(el, 30_000_000, 30_000_000);
    expect(el.textContent).toContain('Ładowanie…');
    const [retry, back] = [vi.fn(), vi.fn()];
    showFailure(el, retry, back);
    expect(el.querySelector('[role="alert"]')!.textContent).toContain('Nie udało się');
    expect(el.querySelector('.spinner')).toBeNull();
    const buttons = el.querySelectorAll('button');
    buttons[0].click();
    expect(back).toHaveBeenCalledOnce();
    buttons[1].click();
    expect(retry).toHaveBeenCalledOnce();
  });

  it('lets the browser paint before the slow work starts', () => {
    const frames: ((t: number) => void)[] = [];
    let built = 0;
    afterPaint(
      () => built++,
      (cb) => frames.push(cb),
    );
    frames.shift()!(0); // before the paint
    expect(built).toBe(0);
    frames.shift()!(16); // after it
    expect(built).toBe(1);
    expect(frames).toHaveLength(0);
  });
});
