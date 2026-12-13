import { defineConfig } from 'vite';

/** Builds only the tiny unlock page (no game code) into dist-unlock/. */
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist-unlock',
    emptyOutDir: true,
    modulePreload: false,
    rolldownOptions: { input: 'unlock.html', output: { codeSplitting: false } },
  },
});
