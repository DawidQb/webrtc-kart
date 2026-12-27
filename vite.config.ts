import { defineConfig } from 'vitest/config';
import { packs } from './scripts/packs.ts';

export default defineConfig({
  base: '/webrtc-kart/',
  plugins: [packs()],
  build: {
    target: 'es2022',
    sourcemap: false,
    // One self-contained JS file: simplest to encrypt and load from memory.
    chunkSizeWarningLimit: 2000,
    rolldownOptions: { output: { codeSplitting: false } },
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
