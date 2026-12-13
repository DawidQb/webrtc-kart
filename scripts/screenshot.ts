/**
 * Dev helper: screenshot a page in real Chrome (WebGL via SwiftShader).
 * Usage: node scripts/screenshot.ts <url> <out.png> [waitMs] [css] [keys]
 *   keys: comma-separated "key:ms" presses held for ms, e.g. "w:2000,a:500"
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
  const [key, ms] = k.split(':');
  await page.keyboard.down(key);
  await page.waitForTimeout(Number(ms));
  await page.keyboard.up(key);
}
await page.screenshot({ path: out });
await browser.close();
