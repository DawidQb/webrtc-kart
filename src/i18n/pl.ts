/** Polish: the source language. Every other language must have exactly these keys. */
export const pl = {
  'app.title': 'WebRTC Kart',
  'lang.choose': 'Wybierz język',
  'common.back': 'Wstecz',
  'common.ok': 'OK',
  'common.cancel': 'Anuluj',
  'common.loading': 'Ładowanie…',
};

export type MessageKey = keyof typeof pl;
export type Messages = Record<MessageKey, string>;
