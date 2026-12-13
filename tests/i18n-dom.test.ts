// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { getLang, LANGS, onLangChange, reloadLang, setLang } from '../src/i18n';
import { LANG_STORAGE_KEY } from '../src/i18n/storage-keys';
import { flagSvg } from '../src/ui/flags';
import { createLanguagePicker } from '../src/ui/language-picker';

beforeEach(() => {
  localStorage.clear();
  reloadLang();
});

describe('language state', () => {
  it('defaults to Polish even if the browser language differs', () => {
    expect(getLang()).toBe('pl');
  });

  it('persists the choice under the key the unlock page reads', () => {
    setLang('eo');
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe('eo');
    expect(document.documentElement.lang).toBe('eo');
    reloadLang();
    expect(getLang()).toBe('eo');
  });

  it('ignores garbage in storage', () => {
    localStorage.setItem(LANG_STORAGE_KEY, 'xx');
    reloadLang();
    expect(getLang()).toBe('pl');
  });

  it('notifies listeners and supports unsubscribe', () => {
    const seen: string[] = [];
    const off = onLangChange((l) => seen.push(l));
    setLang('sw');
    off();
    setLang('en');
    expect(seen).toEqual(['sw']);
  });
});

describe('flags', () => {
  for (const { code } of LANGS) {
    it(`${code} flag is valid SVG with unique ids`, () => {
      const a = flagSvg(code);
      const b = flagSvg(code);
      const doc = new DOMParser().parseFromString(a, 'image/svg+xml');
      expect(doc.querySelector('parsererror')).toBeNull();
      expect(doc.documentElement.getAttribute('viewBox')).toBe('0 0 30 20');
      const ids = (s: string) => [...s.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
      for (const id of ids(a)) expect(ids(b)).not.toContain(id);
    });
  }
});

describe('language picker', () => {
  it('renders 5 flags with native names and switches language on click', () => {
    const { el, dispose } = createLanguagePicker();
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('button')];
    expect(buttons.map((b) => b.title)).toEqual([
      'Polski',
      'English',
      'Esperanto',
      'Ido',
      'Kiswahili',
    ]);
    expect(buttons[0].classList.contains('active')).toBe(true);
    buttons[4].click();
    expect(getLang()).toBe('sw');
    expect(buttons[4].getAttribute('aria-pressed')).toBe('true');
    expect(buttons[0].classList.contains('active')).toBe(false);
    expect(el.getAttribute('aria-label')).toBe('Chagua lugha');
    dispose();
  });
});
