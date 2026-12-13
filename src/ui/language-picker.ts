import { getLang, LANGS, onLangChange, setLang, t } from '../i18n';
import { flagSvg } from './flags';

/** A row of flag buttons; the active language is highlighted. */
export function createLanguagePicker(): { el: HTMLElement; dispose(): void } {
  const el = document.createElement('div');
  el.className = 'lang-picker';
  el.setAttribute('role', 'group');

  const buttons = LANGS.map(({ code, name }) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'lang-flag';
    b.dataset.lang = code;
    b.title = name;
    b.setAttribute('aria-label', name);
    b.innerHTML = flagSvg(code);
    b.addEventListener('click', () => setLang(code));
    el.appendChild(b);
    return b;
  });

  const sync = () => {
    el.setAttribute('aria-label', t('lang.choose'));
    for (const b of buttons) {
      const active = b.dataset.lang === getLang();
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    }
  };
  sync();
  const off = onLangChange(sync);
  return { el, dispose: off };
}
