// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  cleanName,
  DEFAULT_SETTINGS,
  getSettings,
  onSettingsChange,
  reloadSettings,
  sanitize,
  SETTINGS_KEY,
  updateSettings,
} from '../src/settings';

beforeEach(() => {
  localStorage.clear();
  reloadSettings();
});

describe('settings', () => {
  it('defaults when nothing is stored', () => {
    expect(getSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('persists updates and notifies listeners', () => {
    const seen: string[] = [];
    const off = onSettingsChange((s) => seen.push(s.difficulty));
    updateSettings({ difficulty: 'hard', name: 'Ala' });
    off();
    expect(seen).toEqual(['hard']);
    reloadSettings();
    expect(getSettings().difficulty).toBe('hard');
    expect(getSettings().name).toBe('Ala');
  });

  it('survives corrupt storage', () => {
    localStorage.setItem(SETTINGS_KEY, '{not json');
    reloadSettings();
    expect(getSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('sanitizes every field', () => {
    expect(
      sanitize({
        name: 42,
        driver: 'mario',
        color: 99,
        powerUps: 'yes',
        difficulty: 'insane',
        track: 'moon',
        musicVolume: 7,
        sfxVolume: -1,
        muted: 1,
      }),
    ).toEqual({ ...DEFAULT_SETTINGS, musicVolume: 1, sfxVolume: 0 });
  });
});

describe('cleanName', () => {
  it('trims, collapses spaces, strips control chars and caps at 12 characters', () => {
    expect(cleanName('  Ala   ma  ')).toBe('Ala ma');
    expect(cleanName('a\u0000b\u0007c')).toBe('abc');
    expect(cleanName('Zażółćgęśląjaźń')).toBe('Zażółćgęśląj');
    expect([...cleanName('😀'.repeat(20))]).toHaveLength(12);
  });
});
