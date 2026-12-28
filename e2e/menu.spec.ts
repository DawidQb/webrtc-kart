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

test('a loading screen covers the page from Start until the race is drawn', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Wyścig z AI' }).click();
  await page.getByRole('button', { name: 'Neonowe Miasto' }).click();
  // The page is blocked while the race is built, so let it take its own notes.
  await page.evaluate(() => {
    const seen: string[] = ((window as unknown as { __seen: string[] }).__seen = []);
    new MutationObserver(() => {
      const loading = document.querySelector('.loading-screen');
      const hud = !!document.querySelector('.hud');
      const now = `${loading?.textContent ?? '-'} ${hud ? 'race' : 'no race'}`;
      if (seen.at(-1) !== now) seen.push(now);
    }).observe(document.getElementById('app')!, { childList: true });
  });
  await page.getByRole('button', { name: 'Start!' }).click();
  await expect(page.locator('.hud')).toBeVisible();
  await expect(page.locator('.loading-screen')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen)).toEqual([
    'Neonowe MiastoŁadowanie… no race',
    'Neonowe MiastoŁadowanie… race',
    '- race',
  ]);
});

test('profile and language survive a reload', async ({ page }) => {
  await page.goto('./');
  await page.fill('.name-input', 'Zosia');
  await page.press('.name-input', 'Tab');
  await page.locator('.driver-current').click();
  await page.locator('.driver-card[data-driver="dragon"]').click();
  // Portraits are drawn from the 3D models.
  await expect(page.locator('.driver-card img[src^="data:image/png"]')).toHaveCount(12);
  await page.getByRole('button', { name: 'OK' }).click();
  await page.locator('.lang-flag[data-lang="eo"]').click();
  await page.reload();
  await expect(page.locator('.name-input')).toHaveValue('Zosia');
  await expect(page.locator('.driver-current')).toContainText('Vavela Drako');
  await expect(page.getByRole('button', { name: 'Vetkuro kontraŭ AI' })).toBeVisible();
});

test('time trial: solo, no position, records saved and shown in the menu', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?laps=1&autoplay=1&simspeed=4');
  await page.getByRole('button', { name: 'Jazda na czas' }).click();
  await expect(page.locator('.tt-records dd').first()).toHaveText('brak');
  await page.getByRole('button', { name: 'Start!' }).click();
  await expect(page.locator('.hud')).toBeVisible();
  await expect(page.locator('.hud-pos')).toBeEmpty();
  await expect(page.locator('.hud-item')).toBeHidden();
  await expect(page.locator('.results-screen')).toBeVisible({ timeout: 200_000 });
  await expect(page.locator('.result-notes')).toContainText('Nowy rekord!');
  await expect(page.locator('table.results tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Jazda na czas' }).click();
  await expect(page.locator('.tt-records dd').first()).toHaveText(/^\d:\d\d\.\d{3}$/);
  expect(errors).toEqual([]);
});

test('menu music starts on the first interaction and switches to the track song', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  type W = { __audio: { log: string[] } };
  const log = () => page.evaluate(() => (window as unknown as W).__audio.log.join(','));
  await page.goto('./?debug=1');
  await page.locator('h1.logo').click(); // first interaction unlocks audio
  await expect.poll(log).toContain('music-menu');
  await page.getByRole('button', { name: 'Wyścig z AI' }).click();
  await page.locator('.track-card.neon').click();
  await page.getByRole('button', { name: 'Start!' }).click();
  await expect.poll(log).toContain('music-neon');
  expect(errors).toEqual([]);
});

test('the track list scrolls by itself: its title and Start stay on a low screen', async ({
  page,
}) => {
  await page.goto('./?nobackdrop=1');
  await page.getByRole('button', { name: 'Wyścig z AI' }).click();
  const title = page.getByRole('heading', { name: 'Wyścig z AI' });
  const start = page.getByRole('button', { name: 'Start!' });
  const last = page.locator('.track-card').last();
  await expect(last).not.toBeInViewport();
  await page.locator('.track-card').first().hover();
  await page.mouse.wheel(0, 5000);
  await expect(last).toBeInViewport({ ratio: 0.99 });
  await expect(title).toBeInViewport({ ratio: 1 });
  await expect(start).toBeInViewport({ ratio: 1 });
});

test('light graphics: chosen in the settings, they draw less from the first frame on', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?debug=1');
  await page.getByRole('button', { name: 'Ustawienia' }).click();
  await page.getByRole('radio', { name: 'Lekka' }).click();
  await expect(page.getByRole('radio', { name: 'Lekka' })).toBeChecked();
  await page.getByRole('button', { name: 'Wstecz' }).click();
  await page.getByRole('button', { name: 'Wyścig z AI' }).click();
  await page.getByRole('button', { name: 'Start!' }).click();
  await expect(page.locator('.hud')).toBeVisible();
  await expect(page.locator('.loading-screen')).toHaveCount(0);
  type Session = {
    rc: { scene: { userData: { strain: number } } };
    lights: { sun: { shadow: { mapSize: { x: number } } } };
    trackView: { group: { traverse(f: (o: { castShadow: boolean }) => void): void } };
  };
  const drawn = await page.evaluate(() => {
    const s = (window as unknown as { __session: () => Session }).__session();
    let casting = 0;
    s.trackView.group.traverse((o) => (casting += Number(o.castShadow)));
    return [s.rc.scene.userData.strain, s.lights.sun.shadow.mapSize.x, casting];
  });
  expect(drawn).toEqual([3, 1024, 0]);
  expect(errors).toEqual([]);
});

test('without a GPU the menu says what to do, until told not to', async ({ page }) => {
  // (Whatever draws this test may well be one: so the browser is made to say it has none.)
  await page.addInitScript(() => {
    const G = WebGL2RenderingContext.prototype;
    const { getParameter } = G;
    G.getParameter = function (p: number) {
      return p === 0x1f01 || p === 0x9246 ? 'llvmpipe' : (getParameter.call(this, p) as unknown);
    };
  });
  await page.goto('./');
  await expect(page.locator('.gpu-note')).toContainText('bez karty graficznej');
  await page.getByRole('button', { name: 'Nie pokazuj więcej' }).click();
  await expect(page.locator('.gpu-note')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('h1.logo')).toBeVisible();
  await expect(page.locator('.gpu-note')).toHaveCount(0);
});

test('where the browser cannot draw at all, it says so', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('./');
  await expect(page.locator('.no-drawing')).toContainText('nie może narysować gry');
});
