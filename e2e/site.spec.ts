import { expect, test } from '@playwright/test';
import { E2E_PASSWORD } from '../playwright.config';

test.describe('password-protected site', () => {
  test('shows only the unlock page, rejects a wrong password, unlocks with the right one', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('./');
    await expect(page.locator('h1')).toHaveText('WebRTC Kart');
    await expect(page.locator('#submit')).toHaveText('Odblokuj');
    await expect(page.locator('canvas')).toHaveCount(0);

    await page.fill('#password', 'nope');
    await page.click('#submit');
    await expect(page.locator('#error')).toHaveText('Złe hasło');
    await expect(page.locator('canvas')).toHaveCount(0);

    await page.fill('#password', E2E_PASSWORD);
    await page.click('#submit');
    await expect(page.locator('#app[data-ready="true"]')).toBeAttached({ timeout: 20_000 });
    await expect(page.locator('#gate')).toHaveCount(0);

    // Remembered: a reload goes straight into the game.
    await page.reload();
    await expect(page.locator('#app[data-ready="true"]')).toBeAttached({ timeout: 20_000 });
    expect(errors).toEqual([]);
  });

  test('a stale remembered key falls back to the password form', async ({ page }) => {
    await page.goto('./');
    await page.evaluate(() => localStorage.setItem('wk.siteKey', btoa('x'.repeat(32))));
    await page.reload();
    await expect(page.locator('#password')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('wk.siteKey'))).toBeNull();
  });

  test('uses the previously chosen language', async ({ page }) => {
    await page.goto('./');
    await page.evaluate(() => localStorage.setItem('wk.lang', 'sw'));
    await page.reload();
    await expect(page.locator('#submit')).toHaveText('Fungua');
  });
});
