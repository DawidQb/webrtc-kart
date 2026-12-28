import { DEFAULT_DRIVER, isDriverId, type DriverId } from './game/drivers';
import { KART_COLORS } from './game/kart-view';
import { isTrackId, type TrackId } from './tracks/types';

export type Difficulty = 'easy' | 'normal' | 'hard';
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
/** `auto`: as much as the GPU can draw in time. `full`: everything, always. `light`: the least. */
export type Graphics = 'auto' | 'full' | 'light';
export const GRAPHICS: readonly Graphics[] = ['auto', 'full', 'light'];
export const NAME_MAX = 12;
export const SETTINGS_KEY = 'wk.settings';

/** Everything remembered between visits (besides language and the site key). */
export interface Settings {
  name: string;
  driver: DriverId;
  /** The kart's paint: index into KART_COLORS. */
  color: number;
  powerUps: boolean;
  difficulty: Difficulty;
  track: TrackId;
  graphics: Graphics;
  /** Has the player put away the note that the browser draws without the GPU? */
  gpuNoteSeen: boolean;
  /** 0..1 */
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  name: '',
  driver: DEFAULT_DRIVER,
  color: 0,
  powerUps: true,
  difficulty: 'normal',
  track: 'coastal',
  graphics: 'auto',
  gpuNoteSeen: false,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  muted: false,
};

const clamp01 = (v: unknown, d: number) =>
  typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(1, v)) : d;

/** Normalise untrusted stored data into valid settings. */
export function sanitize(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Settings, unknown>>;
  const d = DEFAULT_SETTINGS;
  return {
    name: cleanName(typeof r.name === 'string' ? r.name : d.name),
    driver: isDriverId(r.driver) ? r.driver : d.driver,
    color:
      Number.isInteger(r.color) &&
      (r.color as number) >= 0 &&
      (r.color as number) < KART_COLORS.length
        ? (r.color as number)
        : d.color,
    powerUps: typeof r.powerUps === 'boolean' ? r.powerUps : d.powerUps,
    difficulty: DIFFICULTIES.includes(r.difficulty as Difficulty)
      ? (r.difficulty as Difficulty)
      : d.difficulty,
    track: isTrackId(r.track) ? r.track : d.track,
    graphics: GRAPHICS.includes(r.graphics as Graphics) ? (r.graphics as Graphics) : d.graphics,
    gpuNoteSeen: typeof r.gpuNoteSeen === 'boolean' ? r.gpuNoteSeen : d.gpuNoteSeen,
    musicVolume: clamp01(r.musicVolume, d.musicVolume),
    sfxVolume: clamp01(r.sfxVolume, d.sfxVolume),
    muted: typeof r.muted === 'boolean' ? r.muted : d.muted,
  };
}

/** Trim, collapse whitespace, strip control characters, cap at NAME_MAX characters. */
export function cleanName(name: string): string {
  const s = name
    .replace(/\p{Cc}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return [...s].slice(0, NAME_MAX).join('');
}

type Listener = (s: Settings) => void;
const listeners = new Set<Listener>();
let current: Settings = load();

function load(): Settings {
  try {
    const raw = globalThis.localStorage?.getItem(SETTINGS_KEY);
    return sanitize(raw ? JSON.parse(raw) : {});
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function getSettings(): Settings {
  return current;
}

export function updateSettings(patch: Partial<Settings>): Settings {
  current = sanitize({ ...current, ...patch });
  try {
    globalThis.localStorage?.setItem(SETTINGS_KEY, JSON.stringify(current));
  } catch {
    /* storage unavailable */
  }
  for (const l of listeners) l(current);
  return current;
}

export function onSettingsChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Re-read storage (tests). */
export function reloadSettings(): void {
  current = load();
}
