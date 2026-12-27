/**
 * Site encryption shared by the build script (Node) and the unlock page (browser).
 *
 * key     = PBKDF2-SHA256(password, SALT, ITERATIONS) -> AES-GCM-256
 * payload = MAGIC (4 bytes) | IV (12 bytes) | AES-GCM(gzip(JSON bundle))
 *
 * The salt is a fixed, app-specific constant (not per build) so a key remembered
 * in the browser keeps working across redeploys until the password changes.
 */
export const ITERATIONS = 600_000;
const SALT = new TextEncoder().encode('webrtc-kart/site-key/v1');
const MAGIC = new Uint8Array([0x57, 0x4b, 0x45, 0x31]); // "WKE1"
const IV_LEN = 12;

export interface Bundle {
  /** File name of the ES module to run. */
  entry: string;
  /** File name -> file text. */
  files: Record<string, string>;
  /** Encrypted packs that the game loads later: name -> file on the site. */
  packs?: Record<string, string>;
}

export async function deriveKey(password: string, iterations = ITERATIONS): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: SALT, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
}

export async function exportKey(key: CryptoKey): Promise<string> {
  return toBase64(new Uint8Array(await crypto.subtle.exportKey('raw', key)));
}

export async function importKey(b64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', fromBase64(b64), 'AES-GCM', true, ['encrypt', 'decrypt']);
}

export async function encryptBundle(key: CryptoKey, bundle: Bundle): Promise<Uint8Array> {
  return encryptBytes(key, await gzip(new TextEncoder().encode(JSON.stringify(bundle))));
}

/** Throws if the key is wrong or the payload is damaged. */
export async function decryptBundle(key: CryptoKey, payload: Uint8Array): Promise<Bundle> {
  const json = new TextDecoder().decode(await gunzip(await decryptBytes(key, payload)));
  return JSON.parse(json) as Bundle;
}

/** MAGIC | IV | AES-GCM(data) */
export async function encryptBytes(key: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data as BufferSource),
  );
  const out = new Uint8Array(MAGIC.length + IV_LEN + ct.length);
  out.set(MAGIC, 0);
  out.set(iv, MAGIC.length);
  out.set(ct, MAGIC.length + IV_LEN);
  return out;
}

/** Throws if the key is wrong or the data are damaged. */
export async function decryptBytes(
  key: CryptoKey,
  payload: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  if (payload.length < MAGIC.length + IV_LEN || !MAGIC.every((b, i) => payload[i] === b)) {
    throw new Error('Invalid payload');
  }
  const iv = payload.slice(MAGIC.length, MAGIC.length + IV_LEN);
  const ct = payload.subarray(MAGIC.length + IV_LEN) as Uint8Array<ArrayBuffer>;
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct));
}

async function gzip(data: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  return pipe(data, new CompressionStream('gzip'));
}

async function gunzip(data: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  return pipe(data, new DecompressionStream('gzip'));
}

async function pipe(
  data: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const res = new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
