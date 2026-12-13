import { getLang, type Lang } from './index';

/** Race position as an ordinal in the given language (1 → "1." / "1st" / "1-a" / "1ma" / "wa 1"). */
export function ordinal(n: number, lang: Lang = getLang()): string {
  switch (lang) {
    case 'pl':
      return `${n}.`;
    case 'en': {
      const t = n % 100;
      if (t >= 11 && t <= 13) return `${n}th`;
      return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
    }
    case 'eo':
      return `${n}-a`;
    case 'io':
      return `${n}ma`;
    case 'sw':
      return `wa ${n}`;
  }
}
