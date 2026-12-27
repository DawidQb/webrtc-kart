import { decryptBundle, deriveKey, exportKey, importKey, type Bundle } from './crypto';
import { offerPacks } from './packs';
import { unlockTexts } from './texts';
import { LANG_STORAGE_KEY, SITE_KEY_STORAGE_KEY } from '../i18n/storage-keys';

const form = document.getElementById('unlock') as HTMLFormElement;
const input = document.getElementById('password') as HTMLInputElement;
const button = document.getElementById('submit') as HTMLButtonElement;
const error = document.getElementById('error') as HTMLParagraphElement;

const t = unlockTexts(safeGet(LANG_STORAGE_KEY));
document.documentElement.lang = safeGet(LANG_STORAGE_KEY) ?? 'pl';
input.placeholder = t.password;
input.setAttribute('aria-label', t.password);
button.textContent = t.unlock;

const payloadUrl = document.querySelector<HTMLMetaElement>('meta[name="payload"]')!.content;
let payload: Promise<Uint8Array> | null = null;
const getPayload = () =>
  (payload ??= fetch(payloadUrl).then(async (r) => {
    if (!r.ok) throw new Error(`payload ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  }));

async function run(bundle: Bundle, key: CryptoKey): Promise<void> {
  offerPacks(key, bundle.packs ?? {});
  document.getElementById('gate')?.remove();
  const code = bundle.files[bundle.entry];
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  await import(/* @vite-ignore */ url);
}

async function tryStoredKey(): Promise<boolean> {
  const stored = safeGet(SITE_KEY_STORAGE_KEY);
  if (!stored) return false;
  try {
    const key = await importKey(stored);
    await run(await decryptBundle(key, await getPayload()), key);
    return true;
  } catch {
    localStorage.removeItem(SITE_KEY_STORAGE_KEY);
    return false;
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!input.value) return;
  button.disabled = true;
  error.textContent = '';
  try {
    const key = await deriveKey(input.value);
    const bundle = await decryptBundle(key, await getPayload());
    try {
      localStorage.setItem(SITE_KEY_STORAGE_KEY, await exportKey(key));
    } catch {
      /* storage unavailable: just don't remember */
    }
    await run(bundle, key);
  } catch {
    error.textContent = t.wrong;
    form.classList.remove('shake');
    void form.offsetWidth; // restart the animation
    form.classList.add('shake');
    input.select();
    button.disabled = false;
  }
});

function safeGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

void tryStoredKey().then((ok) => {
  if (!ok) {
    document.body.classList.add('ready');
    input.focus();
  }
});
