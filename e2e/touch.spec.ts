import { expect, test, type Page } from '@playwright/test';

// About an iPhone on its side, less Safari's bar. (No `isMobile`: Firefox doesn't know it.)
test.use({ viewport: { width: 852, height: 345 }, hasTouch: true });

type W = {
  __session: () => {
    phase: string;
    paused: boolean;
    player: {
      kart: { x: number; z: number; yaw: number; vx: number; vz: number; drifting: boolean };
    };
  } | null;
};

const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as unknown as W).__session()!;
    const { vx, vz, yaw, drifting } = s.player.kart;
    return { phase: s.phase, paused: s.paused, speed: Math.hypot(vx, vz), yaw, drifting };
  });

/**
 * Fingers on the screen: real ones in Chrome, so that the browser decides what they touch; in the
 * other engines, which can't be driven that way, the events they would cause.
 */
async function fingers(page: Page, browserName: string) {
  const at = new Map<number, { x: number; y: number }>();
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', ids: number[]) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: ids.map((id) => ({ id, ...at.get(id)! })),
      });
    return {
      async down(id: number, x: number, y: number) {
        at.set(id, { x, y });
        await send('touchStart', [...at.keys()]);
      },
      async move(id: number, x: number, y: number) {
        at.set(id, { x, y });
        await send('touchMove', [...at.keys()]);
      },
      async up(id: number) {
        await send('touchEnd', [id]);
        at.delete(id);
      },
    };
  }
  const send = (type: string, id: number, on: { x: number; y: number }) =>
    page.evaluate(
      ([type, pointerId, on, x, y]) =>
        document.elementFromPoint(on.x, on.y)!.dispatchEvent(
          new PointerEvent(type, {
            pointerId,
            clientX: x,
            clientY: y,
            pointerType: 'touch',
            bubbles: true,
          }),
        ),
      [type, id, at.get(id)!, on.x, on.y] as const,
    );
  return {
    async down(id: number, x: number, y: number) {
      at.set(id, { x, y });
      await send('pointerdown', id, { x, y });
    },
    move: (id: number, x: number, y: number) => send('pointermove', id, { x, y }),
    async up(id: number) {
      await send('pointerup', id, at.get(id)!);
      at.delete(id);
    },
  };
}

const middle = async (page: Page, selector: string): Promise<[number, number]> => {
  const b = (await page.locator(selector).boundingBox())!;
  return [b.x + b.width / 2, b.y + b.height / 2];
};

test('two thumbs drive: gas by itself, steering, a drift, the brake, a pause', async ({
  page,
  browserName,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?race=1&debug=1&touch=1');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as W).__session()?.phase), {
      timeout: 30_000,
    })
    .toBe('racing');
  // Nothing is touched, and off it goes.
  await expect.poll(async () => (await state(page)).speed, { timeout: 20_000 }).toBeGreaterThan(12);

  const hand = await fingers(page, browserName);
  const before = (await state(page)).yaw;
  await hand.down(1, 220, 250);
  await hand.move(1, 160, 250);
  await expect.poll(async () => (await state(page)).yaw - before).toBeGreaterThan(0.1); // left
  // The right thumb joins in while the left one goes on steering.
  // (After a second and a half that way the kart meets the wall, and then is too slow for a drift:
  // a computer that took so long presses once more.)
  const drift = await middle(page, '.touch-drift');
  await expect(async () => {
    await hand.down(2, ...drift);
    try {
      await expect.poll(async () => (await state(page)).drifting, { timeout: 1000 }).toBe(true);
    } catch (e) {
      await hand.up(2);
      throw e;
    }
  }).toPass({ timeout: 20_000 });
  await hand.up(2);
  await expect.poll(async () => (await state(page)).drifting).toBe(false);
  await expect(page.locator('.touch-steer')).toHaveClass(/down/);
  await hand.up(1);
  await expect(page.locator('.touch-steer')).not.toHaveClass(/down/);

  await hand.down(3, ...(await middle(page, '.touch-pause')));
  await hand.up(3);
  await expect(page.locator('.screen.pause')).toBeVisible();
  expect((await state(page)).paused).toBe(true);
  await page.locator('.screen.pause .btn.primary').tap();
  await expect(page.locator('.screen.pause')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a phone held upright is asked to be turned, and the race waits', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 660 });
  await page.goto('./?race=1&debug=1&touch=1');
  await expect(page.locator('.turn-hint')).toBeVisible();
  expect((await state(page)).phase).toBe('countdown');
  await page.setViewportSize({ width: 852, height: 345 });
  await expect(page.locator('.turn-hint')).toBeHidden();
  await expect.poll(async () => (await state(page)).phase, { timeout: 30_000 }).toBe('racing');
});

for (const [name, width, height] of [
  ['upright', 393, 660],
  ['sideways', 852, 345],
] as const) {
  test(`every track can be reached with a finger on a phone held ${name}`, async ({
    page,
    browserName,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('./?nobackdrop=1&touch=1');
    // Safari on iOS doesn't scroll what has `pointer-events: none`, even over children that have
    // not; no engine here is like that, so look for it.
    const deaf = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.menu, .menu *')]
          .filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY))
          .filter((e) => getComputedStyle(e).pointerEvents === 'none')
          .map((e) => e.className),
      );
    expect(await deaf()).toEqual([]);
    await page.locator('.menu-buttons .btn').first().tap();
    expect(await deaf()).toEqual([]);
    const list = page.locator('.track-cards');
    const last = page.locator('.track-card').last();
    await expect(last).not.toBeInViewport();
    const top = () => list.evaluate((e) => e.scrollTop);
    if (browserName === 'chromium') {
      const b = (await list.boundingBox())!;
      const hand = await fingers(page, browserName);
      const [x, y] = [b.x + b.width / 4, b.y + b.height * 0.9];
      await hand.down(1, x, y);
      for (let i = 1; i <= 8; i++) await hand.move(1, x, y - i * 20);
      await hand.up(1);
      await expect.poll(top).toBeGreaterThan(80);
    }
    // The button at the end of the list goes on, until there is no more.
    const down = page.locator('.track-more.down');
    await expect(async () => {
      if (await down.isVisible()) await down.tap();
      await expect(last).toBeInViewport({ ratio: 0.99, timeout: 1000 });
    }).toPass();
    await expect(down).toBeHidden();
    await last.tap();
    await expect(last).toHaveClass(/active/);
    await expect(last).toBeInViewport({ ratio: 0.99 });
    // It is where one finds it the next time.
    await page.getByRole('button', { name: 'Wstecz' }).tap();
    await page.locator('.menu-buttons .btn').first().tap();
    await expect(last).toBeInViewport({ ratio: 0.99 });
  });

  test(`the menu fits a phone held ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('./?nobackdrop=1&touch=1');
    const fits = () =>
      page.evaluate(() => {
        const menu = document.querySelector('.menu')!;
        const out = [...menu.querySelectorAll('button, input, table')].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.left < 0 || r.right > innerWidth;
        });
        return menu.scrollWidth <= menu.clientWidth && out.length === 0;
      });
    expect(await fits()).toBe(true);
    // Start stays in reach however long the list of tracks is.
    await page.locator('.menu-buttons .btn').first().tap();
    await page.locator('.track-card').nth(1).tap();
    await expect(page.getByRole('button', { name: 'Start!' })).toBeInViewport({ ratio: 1 });
    expect(await fits()).toBe(true);
    await page.getByRole('button', { name: 'Wstecz' }).tap();
    for (const open of ['.driver-current', '.menu-buttons .btn:nth-child(4)']) {
      await page.locator(open).tap();
      expect(await fits()).toBe(true);
      await page.locator('.btn.primary').tap();
    }
  });
}
