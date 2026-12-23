/**
 * The drivers to choose from: figures of Polish history, art and folklore. Their looks are in
 * driver-model.ts, their names and one-line introductions in src/i18n (`driver.<id>`,
 * `driver.<id>.about`). All drive exactly the same.
 */
export const DRIVER_IDS = [
  'hussar',
  'copernicus',
  'curie',
  'chopin',
  'dragon',
  'mermaid',
  'neptune',
  'goat',
  'jukac',
  'archduke',
  'witch',
  'sienkiewicz',
] as const;

export type DriverId = (typeof DRIVER_IDS)[number];

export const DEFAULT_DRIVER: DriverId = 'hussar';

export function isDriverId(v: unknown): v is DriverId {
  return DRIVER_IDS.includes(v as DriverId);
}

/** `count` different drivers for the bots, none of them `taken` by a human. */
export function pickDrivers(
  count: number,
  taken: readonly DriverId[],
  random: () => number,
): DriverId[] {
  const free = DRIVER_IDS.filter((d) => !taken.includes(d));
  return Array.from({ length: count }, () => free.splice(Math.floor(random() * free.length), 1)[0]);
}
