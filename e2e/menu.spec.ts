import { expect, test } from '@playwright/test';

test('menu → race setup → race → pause → quit back to the menu', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await expect(page.locator('h1.logo')).toHaveText('WebRTC Kart');
  await page.getByRole('button', { name: 'Wyścig z AI' }).click();
  await page.getByRole('button', { name: 'Start!' }).click();
  await expect(page.locator('.hud')).toBeVisible();
  await expect(page.locator('.menu')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Wyjdź do menu' }).click();
  await expect(page.locator('h1.logo')).toBeVisible();
  await expect(page.locator('.hud')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('profile and language survive a reload', async ({ page }) => {
  await page.goto('./');
  await page.fill('.name-input', 'Zosia');
  await page.press('.name-input', 'Tab');
  await page.locator('.lang-flag[data-lang="eo"]').click();
  await page.reload();
  await expect(page.locator('.name-input')).toHaveValue('Zosia');
  await expect(page.getByRole('button', { name: 'Vetkuro kontraŭ AI' })).toBeVisible();
});
