import { expect, test } from '@playwright/test';

test('a 1-lap race on autopilot reaches the results screen', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?race=1&laps=1&autoplay=1&simspeed=4');
  await expect(page.locator('.hud-lap')).toHaveText('Okrążenie 1/1');
  await expect(page.locator('.results-screen')).toBeVisible({ timeout: 100_000 });
  await expect(page.locator('table.results tbody tr')).toHaveCount(4);
  await expect(page.locator('table.results tr.me')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('Esc pauses and the pause menu can resume', async ({ page }) => {
  await page.goto('./?race=1');
  await expect(page.locator('.hud')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.screen.pause')).toBeVisible();
  await page.getByRole('button', { name: 'Wznów' }).click();
  await expect(page.locator('.screen.pause')).toHaveCount(0);
});

test('a 1-lap race on Neon City (figure-8 with a bridge) reaches the results', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?race=1&track=neon&laps=1&autoplay=1&simspeed=4');
  await expect(page.locator('.results-screen')).toBeVisible({ timeout: 100_000 });
  await expect(page.locator('table.results tbody tr')).toHaveCount(4);
  expect(errors).toEqual([]);
});

test('a 1-lap race on Żywiec (over the dam) reaches the results', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./?race=1&track=zywiec&laps=1&autoplay=1&simspeed=4');
  await expect(page.locator('.results-screen')).toBeVisible({ timeout: 100_000 });
  await expect(page.locator('table.results tbody tr')).toHaveCount(4);
  expect(errors).toEqual([]);
});

test('a 1-lap race on Kielce (down Sienkiewicza and through the quarry) reaches the results', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./?race=1&track=kielce&laps=1&autoplay=1&simspeed=4');
  await expect(page.locator('.results-screen')).toBeVisible({ timeout: 100_000 });
  await expect(page.locator('table.results tbody tr')).toHaveCount(4);
  expect(errors).toEqual([]);
});

test('audio unlocks on the first key press and plays race sounds without errors', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?race=1&debug=1');
  await page.keyboard.press('ArrowUp'); // first interaction: unlocks audio
  type W = { __audio: { ctx: AudioContext | null; log: string[] } };
  await expect
    .poll(() => page.evaluate(() => (window as unknown as W).__audio.ctx?.state))
    .toBe('running');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as W).__audio.log.includes('go')), {
      timeout: 30_000,
    })
    .toBe(true);
  // Engines are running: some oscillators exist and nothing threw.
  expect(errors).toEqual([]);
});

test('a 1-lap race in Pigeon World reaches the results', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./?race=1&track=pigeons&laps=1&autoplay=1&simspeed=4');
  await expect(page.locator('.results-screen')).toBeVisible({ timeout: 100_000 });
  await expect(page.locator('table.results tbody tr')).toHaveCount(4);
  expect(errors).toEqual([]);
});

test('the Baltic: a whole race from fine weather to the storm', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./?race=1&track=baltic&laps=1&autoplay=1&simspeed=4');
  await expect(page.locator('.results-screen')).toBeVisible({ timeout: 100_000 });
  await expect(page.locator('table.results tbody tr')).toHaveCount(4);
  expect(errors).toEqual([]);
});

test('Malta: one lap from the morning in Valletta to the fireworks', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // A long lap: the simulation runs at its fastest.
  await page.goto('./?race=1&track=malta&laps=1&autoplay=1&simspeed=8');
  await expect(page.locator('.results-screen')).toBeVisible({ timeout: 100_000 });
  await expect(page.locator('table.results tbody tr')).toHaveCount(4);
  expect(errors).toEqual([]);
});

test('Living Paintings: one lap of the museum, through midnight', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./?race=1&track=paintings&laps=1&autoplay=1&simspeed=8');
  await expect(page.locator('.results-screen')).toBeVisible({ timeout: 100_000 });
  await expect(page.locator('table.results tbody tr')).toHaveCount(4);
  expect(errors).toEqual([]);
});

test('Reef and Deep: one lap down to the trench and up, into the night', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('./?race=1&track=reef&laps=1&autoplay=1&simspeed=8');
  await expect(page.locator('.results-screen')).toBeVisible({ timeout: 100_000 });
  await expect(page.locator('table.results tbody tr')).toHaveCount(4);
  expect(errors).toEqual([]);
});
