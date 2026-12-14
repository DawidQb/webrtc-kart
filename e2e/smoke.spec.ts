import { expect, test } from '@playwright/test';

test('app boots and renders a WebGL canvas without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./');
  // On failure, say what the page reported (e.g. no WebGL in this browser).
  await expect(page.locator('#app[data-ready="true"]'))
    .toBeAttached()
    .catch((e: Error) => {
      throw new Error(`${e.message}\nPage errors:\n${errors.join('\n')}`);
    });
  await expect(page.locator('canvas.game-canvas')).toBeVisible();
  expect(errors).toEqual([]);
});
