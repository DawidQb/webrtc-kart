/**
 * Turns dist/ (the game) + dist-unlock/ (the unlock page) into dist-encrypted/,
 * which contains only the unlock page and an AES-GCM encrypted game payload.
 *
 * Usage: SITE_PASSWORD=... node scripts/encrypt-site.ts
 */
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import {
  deriveKey,
  encryptBundle,
  encryptBytes,
  exportKey,
  type Bundle,
} from '../src/unlock/crypto.ts';

const GAME = 'dist';
const UNLOCK = 'dist-unlock';
const OUT = 'dist-encrypted';

export function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });
}

/** The packs of the built game (see scripts/packs.ts): name -> path below `dir`. */
export function listPacks(dir: string): Record<string, string> {
  const folder = join(dir, 'packs');
  if (!existsSync(folder)) return {};
  return Object.fromEntries(
    readdirSync(folder)
      .filter((f) => f.endsWith('.pack'))
      .map((f) => [f.slice(0, -'.pack'.length), `packs/${f}`]),
  );
}

/** Reads the built game into a bundle. Only a single JS module is supported (by design). */
export function readGameBundle(dir: string): Bundle {
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const m = html.match(/<script[^>]*type="module"[^>]*src="[^"]*\/(assets\/[^"]+\.js)"/);
  if (!m) throw new Error('Could not find the module script in dist/index.html');
  const packs = Object.values(listPacks(dir));
  const others = listFiles(dir)
    .map((f) => relative(dir, f).split('\\').join('/'))
    .filter((f) => f !== 'index.html' && f !== m[1] && !packs.includes(f));
  if (others.length) {
    throw new Error(
      `Unexpected extra build files (only one JS chunk is supported): ${others.join(', ')}`,
    );
  }
  return { entry: 'index.js', files: { 'index.js': readFileSync(join(dir, m[1]), 'utf8') } };
}

/**
 * What a pack is called on the site: after its contents and the key, not after the ever-changing
 * ciphertext, so that browsers keep it. (Nor after the password itself: the name would be a quick
 * way to try passwords.)
 */
export async function packFile(key: CryptoKey, plain: Uint8Array): Promise<string> {
  const mark = createHash('sha256')
    .update(plain)
    .update(await exportKey(key));
  return `pack-${mark.digest('hex').slice(0, 12)}.bin`;
}

/** Returns the names of files in `dir` that contain any of the forbidden strings. */
export function findLeaks(dir: string, forbidden: string[]): string[] {
  const needles = forbidden.filter((s) => s && s.length >= 4);
  return listFiles(dir).filter((f) => {
    const text = readFileSync(f).toString('latin1');
    return needles.some((n) => text.includes(n));
  });
}

async function main() {
  const password = process.env.SITE_PASSWORD;
  if (!password) {
    console.error('SITE_PASSWORD is not set. Refusing to build an unprotected site.');
    process.exit(1);
  }
  for (const d of [GAME, UNLOCK]) {
    if (!existsSync(d)) throw new Error(`${d}/ is missing: run the builds first`);
  }

  const bundle = readGameBundle(GAME);
  const key = await deriveKey(password);
  // Each pack is encrypted on its own: a track's pictures are only downloaded with the track.
  const packs: { file: string; data: Uint8Array }[] = [];
  bundle.packs = {};
  for (const [name, path] of Object.entries(listPacks(GAME))) {
    const plain = readFileSync(join(GAME, path));
    const file = await packFile(key, plain);
    packs.push({ file, data: await encryptBytes(key, plain) });
    bundle.packs[name] = file;
  }
  const payload = await encryptBundle(key, bundle);
  const hash = createHash('sha256').update(payload).digest('hex').slice(0, 12);
  const payloadName = `payload-${hash}.bin`;

  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  cpSync(UNLOCK, OUT, { recursive: true });
  renameSync(join(OUT, 'unlock.html'), join(OUT, 'index.html'));
  const indexPath = join(OUT, 'index.html');
  const html = readFileSync(indexPath, 'utf8');
  if (!html.includes('content="payload.bin"')) throw new Error('payload meta tag not found');
  writeFileSync(indexPath, html.replace('content="payload.bin"', `content="${payloadName}"`));
  writeFileSync(join(OUT, payloadName), payload);
  for (const { file, data } of packs) writeFileSync(join(OUT, file), data);
  writeFileSync(join(OUT, '.nojekyll'), '');

  const leaks = findLeaks(OUT, [
    password,
    process.env.VITE_SUPABASE_URL ?? '',
    process.env.VITE_SUPABASE_ANON_KEY ?? '',
    'WebGLRenderer',
    'supabase',
  ]);
  if (leaks.length) {
    console.error(`Plaintext leak check failed in: ${leaks.join(', ')}`);
    process.exit(1);
  }
  console.log(`Encrypted site written to ${OUT}/ (${payloadName}, ${payload.length} bytes)`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
