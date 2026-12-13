import { describe, expect, it } from 'vitest';
import { LANGS, MESSAGES, t, type Lang } from '../src/i18n';
import { pl } from '../src/i18n/pl';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('translations', () => {
  const keys = Object.keys(pl).sort();

  it('has the 5 agreed languages, Polish first', () => {
    expect(LANGS.map((l) => l.code)).toEqual(['pl', 'en', 'eo', 'io', 'sw']);
  });

  for (const { code } of LANGS) {
    it(`${code}: same keys as Polish, no empty strings, same placeholders`, () => {
      const m = MESSAGES[code as Lang];
      expect(Object.keys(m).sort()).toEqual(keys);
      for (const k of keys) {
        const v = m[k as keyof typeof pl];
        expect(v.trim(), `${code}.${k}`).not.toBe('');
        expect(placeholders(v), `${code}.${k}`).toEqual(placeholders(pl[k as keyof typeof pl]));
      }
    });
  }
});

describe('t()', () => {
  it('defaults to Polish and translates per language', () => {
    expect(t('common.back')).toBe('Wstecz');
    expect(t('common.back', undefined, 'en')).toBe('Back');
    expect(t('common.back', undefined, 'sw')).toBe('Rudi');
  });

  it('fills placeholders and leaves unknown ones', () => {
    (MESSAGES.en as Record<string, string>)['test.x'] = 'Lap {n} of {total} {missing}';
    expect(t('test.x' as never, { n: 2, total: 3 }, 'en')).toBe('Lap 2 of 3 {missing}');
    delete (MESSAGES.en as Record<string, string>)['test.x'];
  });
});
