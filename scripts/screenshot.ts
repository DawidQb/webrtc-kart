/**
 * Dev helper: screenshot a page in real Chrome (WebGL via SwiftShader).
 * Usage: node scripts/screenshot.ts <url> <out.png> [waitMs] [css] [keys]
 *   keys: comma-separated "key[+key...]:ms" chords held for ms, e.g. "KeyW:2000,KeyW+Space+KeyA:800"
 */
import { chromium } from '@playwright/test';

const [url, out, wait = '1500', css = '', keys = ''] = process.argv.slice(2);
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => m.type() === 'error' && console.log('console error:', m.text()));
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.goto(url);
if (css) await page.addStyleTag({ content: css });
await page.waitForTimeout(Number(wait));
for (const k of keys.split(',').filter(Boolean)) {
  const [chord, ms] = k.split(':');
  const ks = chord.split('+');
  for (const key of ks) await page.keyboard.down(key);
  await page.waitForTimeout(Number(ms));
  if (k === keys.split(',').filter(Boolean).at(-1)) break; // keep the last chord held for the shot
  for (const key of ks) await page.keyboard.up(key);
}
await page.screenshot({ path: out });
await browser.close();
