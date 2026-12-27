import { readPack } from '../util/pack';

/** Bytes loaded so far, and in all (0 while unknown). */
export type Progress = (loaded: number, total: number) => void;

type Fetcher = (name: string, progress: Progress) => Promise<Uint8Array<ArrayBuffer>>;

/**
 * On the password-protected site the packs are encrypted, and only the unlock page has the key:
 * it leaves this function for the game (see src/unlock/packs.ts).
 */
declare global {
  var __wkPack: Fetcher | undefined;
}

/** Reads a response's body, telling how far it has got. */
export async function readBody(
  res: Response,
  progress: Progress,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    progress(loaded, Math.max(total, loaded));
  }
  const out = new Uint8Array(loaded);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const plain: Fetcher = async (name, progress) =>
  readBody(await fetch(`${import.meta.env.BASE_URL}packs/${name}.pack`), progress);

/** Download (and on the protected site decrypt) a pack. */
export async function fetchPack(name: string, progress: Progress = () => {}) {
  return readPack(await (globalThis.__wkPack ?? plain)(name, progress));
}
