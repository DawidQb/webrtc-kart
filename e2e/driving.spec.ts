import { expect, test, type Page } from '@playwright/test';

type DebugWindow = {
  __session: () => {
    phase: string;
    player: { kart: { vx: number; vz: number; yaw: number } };
  };
};

/** Forward speed of the player's kart (needs ?debug=1). */
const forwardSpeed = (page: Page) =>
  page.evaluate(() => {
    const k = (window as unknown as DebugWindow).__session().player.kart;
    return k.vx * Math.sin(k.yaw) + k.vz * Math.cos(k.yaw);
  });

// Uses polling rather than fixed waits: on slow CI machines simulated time runs behind real time.
test('after reversing with ↓, pressing ↑ drives forward again', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('./?race=1&debug=1');
  await page.waitForFunction(
    () => (window as unknown as DebugWindow).__session()?.phase === 'racing',
    undefined,
    { timeout: 30_000 },
  );
  await page.keyboard.down('ArrowDown');
  await expect.poll(() => forwardSpeed(page), { timeout: 20_000 }).toBeLessThan(-3);
  await page.keyboard.up('ArrowDown');
  await page.keyboard.down('ArrowUp');
  await expect.poll(() => forwardSpeed(page), { timeout: 20_000 }).toBeGreaterThan(8);
  await page.keyboard.up('ArrowUp');
});
