import { describe, expect, it } from 'vitest';
import {
  decryptBundle,
  deriveKey,
  encryptBundle,
  exportKey,
  importKey,
  ITERATIONS,
} from '../src/unlock/crypto';

const bundle = { entry: 'index.js', files: { 'index.js': 'console.log("zażółć gęślą jaźń")' } };
const FAST = 1000; // fewer iterations to keep unit tests fast

describe('site crypto', () => {
  it('uses a strong iteration count in production', () => {
    expect(ITERATIONS).toBeGreaterThanOrEqual(600_000);
  });

  it('round-trips a bundle with the right password', async () => {
    const key = await deriveKey('secret-pw', FAST);
    const payload = await encryptBundle(key, bundle);
    expect(await decryptBundle(await deriveKey('secret-pw', FAST), payload)).toEqual(bundle);
  });

  it('does not contain the plaintext', async () => {
    const payload = await encryptBundle(await deriveKey('pw', FAST), bundle);
    expect(Buffer.from(payload).toString('latin1')).not.toContain('console.log');
  });

  it('fails with a wrong password', async () => {
    const payload = await encryptBundle(await deriveKey('right', FAST), bundle);
    await expect(decryptBundle(await deriveKey('wrong', FAST), payload)).rejects.toThrow();
  });

  it('fails on a tampered or foreign payload', async () => {
    const key = await deriveKey('pw', FAST);
    const payload = await encryptBundle(key, bundle);
    payload[payload.length - 1] ^= 1;
    await expect(decryptBundle(key, payload)).rejects.toThrow();
    await expect(decryptBundle(key, new Uint8Array([1, 2, 3]))).rejects.toThrow('Invalid payload');
  });

  it('remembered (exported) keys still decrypt', async () => {
    const key = await deriveKey('pw', FAST);
    const payload = await encryptBundle(key, bundle);
    const restored = await importKey(await exportKey(key));
    expect(await decryptBundle(restored, payload)).toEqual(bundle);
  });

  it('same password derives the same key (survives redeploys)', async () => {
    const a = await exportKey(await deriveKey('pw', FAST));
    const b = await exportKey(await deriveKey('pw', FAST));
    expect(a).toBe(b);
  });
});
