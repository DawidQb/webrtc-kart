import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findLeaks, readGameBundle } from '../scripts/encrypt-site';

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

  it('finds plaintext leaks and ignores empty/short needles', () => {
    const dir = fakeDist();
    expect(findLeaks(dir, ['GAME_CODE']).length).toBe(1);
    expect(findLeaks(dir, ['', 'abc'])).toEqual([]);
  });
});
