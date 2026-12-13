import { expect, test, type Page } from '@playwright/test';

/** Forward speed of the player's kart (needs ?debug=1). */
const forwardSpeed = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as {
      __session: () => { player: { kart: { vx: number; vz: number; yaw: number } } };
    };
    const k = w.__session().player.kart;
    return k.vx * Math.sin(k.yaw) + k.vz * Math.cos(k.yaw);
  });

test('after reversing with ↓, pressing ↑ drives forward again', async ({ page }) => {
  await page.goto('./?race=1&debug=1');
  await page.waitForTimeout(3600); // countdown
  await page.keyboard.down('ArrowDown');
  await page.waitForTimeout(2000);
  await page.keyboard.up('ArrowDown');
  expect(await forwardSpeed(page)).toBeLessThan(-3);
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(2000);
  await page.keyboard.up('ArrowUp');
  expect(await forwardSpeed(page)).toBeGreaterThan(8);
});
