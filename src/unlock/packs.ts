import { readBody, type Progress } from '../tracks/pack-loader';
import { decryptBytes } from './crypto';

const CACHE = 'wk-packs';

/**
 * Leaves the game a way to get its encrypted packs. They are big and rarely change (their file
 * names carry a hash), so the browser keeps them, still encrypted, until a newer one comes.
 */
export function offerPacks(key: CryptoKey, urls: Record<string, string>): void {
  globalThis.__wkPack = async (name: string, progress: Progress) => {
    const file = urls[name];
    if (!file) throw new Error(`No pack ${name}`);
    const url = new URL(file, location.href).href;
    const cache = await openCache();
    const kept = await cache?.match(url);
    if (kept) {
      try {
        return await decryptBytes(key, await readBody(kept, progress));
      } catch {
        await cache?.delete(url); // damaged, or from before the password changed
      }
    }
    const data = await readBody(await fetch(url), progress);
    const pack = await decryptBytes(key, data);
    await keep(cache, url, data, Object.values(urls));
    return pack;
  };
}

/** (Not everywhere: private windows may refuse.) */
async function openCache(): Promise<Cache | null> {
  try {
    return await caches.open(CACHE);
  } catch {
    return null;
  }
}

async function keep(
  cache: Cache | null,
  url: string,
  data: Uint8Array<ArrayBuffer>,
  current: string[],
): Promise<void> {
  if (!cache) return;
  try {
    const wanted = new Set(current.map((f) => new URL(f, location.href).href));
    for (const old of await cache.keys()) if (!wanted.has(old.url)) await cache.delete(old);
    await cache.put(url, new Response(data, { headers: { 'content-length': `${data.length}` } }));
  } catch {
    /* no room: it is downloaded again next time */
  }
}
