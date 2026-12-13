import { en } from './en';
import { eo } from './eo';
import { io } from './io';
import { pl, type MessageKey, type Messages } from './pl';
import { LANG_STORAGE_KEY } from './storage-keys';
import { sw } from './sw';

export type { MessageKey, Messages };
export type Lang = 'pl' | 'en' | 'eo' | 'io' | 'sw';

/** Languages in picker order, with their names in their own language. */
export const LANGS: readonly { code: Lang; name: string }[] = [
  { code: 'pl', name: 'Polski' },
  { code: 'en', name: 'English' },
  { code: 'eo', name: 'Esperanto' },
  { code: 'io', name: 'Ido' },
  { code: 'sw', name: 'Kiswahili' },
];

export const MESSAGES: Record<Lang, Messages> = { pl, en, eo, io, sw };
export const DEFAULT_LANG: Lang = 'pl';

export function isLang(v: unknown): v is Lang {
  return typeof v === 'string' && v in MESSAGES;
}

type Listener = (lang: Lang) => void;
const listeners = new Set<Listener>();
let current: Lang = loadLang();

function loadLang(): Lang {
  try {
    const v = globalThis.localStorage?.getItem(LANG_STORAGE_KEY);
    return isLang(v) ? v : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang): void {
  if (!isLang(lang)) return;
  current = lang;
  try {
    globalThis.localStorage?.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    /* ignore */
  }
  if (globalThis.document) document.documentElement.lang = lang;
  for (const l of listeners) l(lang);
}

/** Subscribe to language changes; returns an unsubscribe function. */
export function onLangChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Translate `key`, replacing `{name}` placeholders with `params`. */
export function t(
  key: MessageKey,
  params?: Record<string, string | number>,
  lang = current,
): string {
  const msg = MESSAGES[lang][key] ?? pl[key] ?? key;
  return params ? msg.replace(/\{(\w+)\}/g, (m, p) => (p in params ? String(params[p]) : m)) : msg;
}

/** Re-read the stored language (used by tests and after external changes). */
export function reloadLang(): void {
  current = loadLang();
}
