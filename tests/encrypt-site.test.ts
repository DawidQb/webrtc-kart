import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { deriveKey } from '../src/unlock/crypto';
import { findLeaks, listPacks, packFile, readGameBundle } from '../scripts/encrypt-site';

function fakeDist(extra = false): string {
  const dir = mkdtempSync(join(tmpdir(), 'wk-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(
    join(dir, 'index.html'),
    '<script type="module" crossorigin src="/webrtc-kart/assets/index-abc.js"></script>',
  );
  writeFileSync(join(dir, 'assets/index-abc.js'), 'GAME_CODE');
  if (extra) writeFileSync(join(dir, 'assets/style.css'), 'body{}');
  return dir;
}

describe('encrypt-site helpers', () => {
  it('reads the single game chunk', () => {
    expect(readGameBundle(fakeDist())).toEqual({
      entry: 'index.js',
      files: { 'index.js': 'GAME_CODE' },
    });
  });

  it('refuses unexpected extra files', () => {
    expect(() => readGameBundle(fakeDist(true))).toThrow(/style\.css/);
  });

  it('leaves the packs out of the bundle', () => {
    const dir = fakeDist();
    mkdirSync(join(dir, 'packs'));
    writeFileSync(join(dir, 'packs/some-town.pack'), 'PICTURES');
    expect(listPacks(dir)).toEqual({ 'some-town': 'packs/some-town.pack' });
    expect(Object.keys(readGameBundle(dir).files)).toEqual(['index.js']);
    expect(listPacks(fakeDist())).toEqual({});
  });

  it('names a pack after its contents and the key', async () => {
    const [a, b] = await Promise.all(['pw', 'other'].map((p) => deriveKey(p, 1000)));
    const data = new Uint8Array([1, 2, 3]);
    const name = await packFile(a, data);
    expect(name).toMatch(/^pack-[0-9a-f]{12}\.bin$/);
    expect(await packFile(await deriveKey('pw', 1000), data)).toBe(name);
    expect(await packFile(b, data)).not.toBe(name);
    expect(await packFile(a, new Uint8Array([1, 2, 4]))).not.toBe(name);
  });

  it('finds plaintext leaks and ignores empty/short needles', () => {
    const dir = fakeDist();
    expect(findLeaks(dir, ['GAME_CODE']).length).toBe(1);
    expect(findLeaks(dir, ['', 'abc'])).toEqual([]);
  });
});
