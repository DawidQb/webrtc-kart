import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 852, height: 345 }, hasTouch: true });

/**
 * An iPhone's browser closes a page that takes too much memory, without a word. Kielce High-Res is
 * the largest track, and it grows: in full it did not start there. How much is too much isn't
 * published, so the lighter one that phones get had better stay as small as it is (MB).
 */
test('Kielce High-Res starts on a phone, and is light enough for one', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'firefox', 'every browser on an iPhone is a WebKit');
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    // How large each texture is, with its smaller copies.
    const sizes = new Map<unknown, number>();
    const w = window as unknown as { __textures: () => number };
    w.__textures = () => [...sizes.values()].reduce((sum, n) => sum + n, 0);
    const gl = WebGL2RenderingContext.prototype;
    const bound = new Map<number, unknown>();
    let unit = 0;
    const watch = (name: string, see: (a: number[]) => void) => {
      const all = gl as unknown as Record<string, (...a: number[]) => unknown>;
      const real = all[name];
      all[name] = function (this: unknown, ...a: number[]) {
        see(a);
        return real.apply(this, a);
      };
    };
    watch('activeTexture', ([u]) => (unit = u));
    watch('bindTexture', ([target, texture]) => bound.set(unit * 1e5 + target, texture));
    watch('deleteTexture', ([texture]) => sizes.delete(texture));
    for (const name of ['texStorage2D', 'texStorage3D'])
      watch(name, ([target, levels, , width, height, depth = 1]) =>
        sizes.set(
          bound.get(unit * 1e5 + target),
          width * height * depth * 4 * (levels > 1 ? 4 / 3 : 1),
        ),
      );
  });
  await page.goto('./?race=1&debug=1&touch=1&track=kielce-hd');
  const seen = () =>
    page.evaluate(() => {
      type Numbers = { count: number; itemSize: number; normalized: boolean };
      type Thing = {
        geometry?: { attributes: Record<string, Numbers>; index: Numbers | null };
        traverse(f: (o: Thing) => void): void;
      };
      const w = window as unknown as {
        __textures(): number;
        __session(): { rc: { scene: Thing } } | null;
      };
      const session = w.__session();
      // (The loading screen goes once the first frame has been drawn.)
      if (!session || document.querySelector('.loading-screen')) return null;
      const all = new Set<Numbers>();
      session.rc.scene.traverse(({ geometry: g }) => {
        for (const a of [...Object.values(g?.attributes ?? {}), g?.index]) if (a) all.add(a);
      });
      let geometry = 0;
      for (const a of all) geometry += a.count * a.itemSize * (a.normalized ? 1 : 4);
      return { textures: w.__textures() / 2 ** 20, geometry: geometry / 2 ** 20 };
    });
  let size: Awaited<ReturnType<typeof seen>> = null;
  await expect
    .poll(async () => (size = await seen()), { timeout: 200_000, intervals: [1000] })
    .not.toBeNull();
  test.info().annotations.push({ type: 'MB', description: JSON.stringify(size) });
  expect(size!.textures).toBeGreaterThan(100);
  expect(size!.textures).toBeLessThan(330);
  expect(size!.geometry).toBeGreaterThan(100);
  expect(size!.geometry).toBeLessThan(290);
  expect(errors).toEqual([]);
});
