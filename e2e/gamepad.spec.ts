import { expect, test } from '@playwright/test';

/** A fake standard-mapping gamepad the test can press buttons on. */
const fakePad = () => {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false }));
  const pad = {
    id: 'Test pad',
    index: 0,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons,
    timestamp: 0,
  };
  Object.defineProperty(navigator, 'getGamepads', { value: () => [pad, null, null, null] });
  (window as unknown as { __pad: typeof pad }).__pad = pad;
};

type W = {
  __pad: { axes: number[]; buttons: { pressed: boolean; value: number }[] };
  __session: () => {
    phase: string;
    paused: boolean;
    player: { kart: { x: number; z: number; yaw: number; vx: number; vz: number } };
  } | null;
};

test('a gamepad drives the kart and Start pauses', async ({ page }) => {
  await page.addInitScript(fakePad);
  await page.goto('./?race=1&debug=1');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as W).__session()?.phase), {
      timeout: 30_000,
    })
    .toBe('racing');
  const kart = () =>
    page.evaluate(() => ({ ...(window as unknown as W).__session()!.player.kart }));
  const start = await kart();
  // Hold A (throttle) and push the stick left for a while.
  await page.evaluate(() => {
    const p = (window as unknown as W).__pad;
    p.buttons[0] = { pressed: true, value: 1 };
    p.axes[0] = -1;
  });
  await expect
    .poll(
      async () => {
        const k = await kart();
        return Math.hypot(k.x - start.x, k.z - start.z);
      },
      { timeout: 20_000 },
    )
    .toBeGreaterThan(5);
  const k = await kart();
  expect(k.yaw).not.toBeCloseTo(start.yaw, 2); // steered
  // Start pauses (and the pause menu shows).
  await page.evaluate(
    () => ((window as unknown as W).__pad.buttons[9] = { pressed: true, value: 1 }),
  );
  await expect(page.locator('.screen.pause')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as W).__session()!.paused)).toBe(true);
});
