/** Unlock-page strings. Kept tiny and separate from the game's i18n bundle. */
export const UNLOCK_TEXTS: Record<string, { password: string; unlock: string; wrong: string }> = {
  pl: { password: 'Hasło', unlock: 'Odblokuj', wrong: 'Złe hasło' },
  en: { password: 'Password', unlock: 'Unlock', wrong: 'Wrong password' },
  eo: { password: 'Pasvorto', unlock: 'Malŝlosi', wrong: 'Malĝusta pasvorto' },
  io: { password: 'Pasvorto', unlock: 'Deklefar', wrong: 'Ne-justa pasvorto' },
  sw: { password: 'Nenosiri', unlock: 'Fungua', wrong: 'Nenosiri si sahihi' },
};

export function unlockTexts(lang: string | null) {
  return UNLOCK_TEXTS[lang ?? 'pl'] ?? UNLOCK_TEXTS.pl;
}
