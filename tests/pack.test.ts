import { afterEach, describe, expect, it, vi } from 'vitest';
import { makePack, packNames } from '../scripts/packs';
import { fetchPack, readBody } from '../src/tracks/pack-loader';
import { TRACK_DEFS } from '../src/tracks';
import { decryptBytes, deriveKey, encryptBytes } from '../src/unlock/crypto';
import { offerPacks } from '../src/unlock/packs';
import { readPack, writePack } from '../src/util/pack';

const bytes = (...b: number[]) => new Uint8Array(b);
const files = { 'a.jpg': bytes(1, 2, 3), 'ż.bin': bytes(), 'b.webp': bytes(4, 5) };

afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.__wkPack = undefined;
});

describe('packs', () => {
  it('keep every file', () => {
    const got = readPack(writePack(files));
    expect(Object.fromEntries([...got].map(([k, v]) => [k, [...v]]))).toEqual({
      'a.jpg': [1, 2, 3],
      'ż.bin': [],
      'b.webp': [4, 5],
    });
  });

  it('are refused when damaged', () => {
    const pack = writePack(files);
    expect(() => readPack(pack.slice(0, pack.length - 1))).toThrow('Damaged pack');
    expect(() => readPack(pack.slice(0, 10))).toThrow('Damaged pack');
    expect(() => readPack(bytes(1))).toThrow('Damaged pack');
  });

  it('exist for every track that asks for one', () => {
    const wanted = Object.values(TRACK_DEFS).flatMap((d) => d.pack ?? []);
    expect(wanted).toEqual(['kielce-hd']);
    for (const name of wanted) expect(packNames()).toContain(name);
  });

  it('hold pictures and fonts, not notes, and stay a reasonable download', () => {
    const pack = makePack('kielce-hd');
    const names = [...readPack(pack).keys()];
    expect(names).toContain('leaves.webp');
    expect(names).toContain('sky_env.bin');
    // (The fonts' licence has to go wherever they go.)
    expect(names.filter((n) => !/\.(jpg|webp|bin|woff2)$/.test(n))).toEqual(['fonts.txt']);
    expect(pack.length).toBeLessThan(80e6);
  });

  it('are loaded with progress', async () => {
    const pack = writePack(files);
    const fetched = vi.fn(async (_url: string) => new Response(pack));
    vi.stubGlobal('fetch', fetched);
    const seen: number[] = [];
    const got = await fetchPack('some', (n) => seen.push(n));
    expect(fetched.mock.calls[0][0]).toMatch(/packs\/some\.pack$/);
    expect([...got.keys()]).toEqual(Object.keys(files));
    expect(seen.at(-1)).toBe(pack.length);
  });

  it('report a failed download', async () => {
    const gone = new Response('', { status: 404 });
    await expect(readBody(gone, () => {})).rejects.toThrow('HTTP 404');
  });
});

describe('packs on the protected site', () => {
  /** The browser's cache, as far as it is needed. */
  function fakeCache() {
    const kept = new Map<string, Uint8Array<ArrayBuffer>>();
    const cache = {
      match: async (url: string) => (kept.has(url) ? new Response(kept.get(url)!) : undefined),
      put: async (url: string, r: Response) =>
        void kept.set(url, new Uint8Array(await r.arrayBuffer())),
      delete: async (r: string | { url: string }) => kept.delete(typeof r === 'string' ? r : r.url),
      keys: async () => [...kept.keys()].map((url) => ({ url })),
    };
    vi.stubGlobal('caches', { open: async () => cache });
    return kept;
  }
  const setUp = async (password = 'pw') => {
    const key = await deriveKey(password, 1000);
    const secret = await encryptBytes(key, writePack(files));
    const fetched = vi.fn(async () => new Response(secret.slice()));
    vi.stubGlobal('fetch', fetched);
    vi.stubGlobal('location', { href: 'https://example.test/kart/' });
    return { key, secret, fetched };
  };

  it('are decrypted, and downloaded only once', async () => {
    const kept = fakeCache();
    kept.set('https://example.test/kart/pack-old.bin', bytes(1));
    const { key, secret, fetched } = await setUp();
    offerPacks(key, { some: 'pack-1.bin' });
    for (let i = 0; i < 2; i++)
      expect([...(await fetchPack('some')).get('a.jpg')!]).toEqual([1, 2, 3]);
    expect(fetched).toHaveBeenCalledTimes(1);
    // Kept encrypted, and the outdated one is gone.
    expect([...kept.keys()]).toEqual(['https://example.test/kart/pack-1.bin']);
    expect([...kept.values()][0]).toEqual(new Uint8Array(secret));
  });

  it('are fetched anew if the kept one can not be read', async () => {
    const kept = fakeCache();
    kept.set('https://example.test/kart/pack-1.bin', bytes(9, 9, 9));
    const { key, fetched } = await setUp();
    offerPacks(key, { some: 'pack-1.bin' });
    expect((await fetchPack('some')).size).toBe(3);
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it('work without a cache, too', async () => {
    vi.stubGlobal('caches', { open: () => Promise.reject(new Error('private window')) });
    const { key } = await setUp();
    offerPacks(key, { some: 'pack-1.bin' });
    expect((await fetchPack('some')).size).toBe(3);
    await expect(fetchPack('other')).rejects.toThrow('No pack other');
  });

  it('do not open with another password', async () => {
    const { secret } = await setUp();
    await expect(decryptBytes(await deriveKey('nope', 1000), secret)).rejects.toThrow();
  });
});
