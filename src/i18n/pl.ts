/** Polish: the source language. Every other language must have exactly these keys. */
export const pl = {
  'app.title': 'WebRTC Kart',
  'lang.choose': 'Wybierz język',
  'common.back': 'Wstecz',
  'common.ok': 'OK',
  'common.cancel': 'Anuluj',
  'common.loading': 'Ładowanie…',
  'player.defaultName': 'Gracz',
  'hud.lap': 'Okrążenie {n}/{total}',
  'hud.finalLap': 'Ostatnie okrążenie!',
  'hud.go': 'START!',
  'hud.wrongWay': 'Zły kierunek!',
  'hud.finished': 'Meta!',
  'hud.best': 'Najlepsze',
  'pause.title': 'Pauza',
  'pause.resume': 'Wznów',
  'pause.restart': 'Zacznij od nowa',
  'pause.quit': 'Wyjdź do menu',
  'results.title': 'Wyniki',
  'results.place': 'Miejsce',
  'results.driver': 'Kierowca',
  'results.time': 'Czas',
  'results.bestLap': 'Najlepsze okrążenie',
  'results.again': 'Jeszcze raz',
  'results.menu': 'Menu',
};

export type MessageKey = keyof typeof pl;
export type Messages = Record<MessageKey, string>;
