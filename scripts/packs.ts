/**
 * Vite plugin: every folder in packs/ becomes one file, packs/<name>.pack, which the game
 * downloads only when a track needs it (see src/util/pack.ts and src/tracks/pack-loader.ts).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { writePack } from '../src/util/pack.ts';

const DIR = 'packs';

export function packNames(dir = DIR): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
}

export function makePack(name: string, dir = DIR): Uint8Array<ArrayBuffer> {
  const folder = join(dir, name);
  const files: Record<string, Uint8Array> = {};
  for (const f of readdirSync(folder).sort())
    if (!f.endsWith('.md')) files[f] = new Uint8Array(readFileSync(join(folder, f)));
  return writePack(files);
}

export function packs(): Plugin {
  return {
    name: 'packs',
    generateBundle() {
      for (const name of packNames())
        this.emitFile({ type: 'asset', fileName: `packs/${name}.pack`, source: makePack(name) });
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.match(/\/packs\/([\w-]+)\.pack(?:\?|$)/)?.[1];
        if (!name || !packNames().includes(name)) return next();
        const data = makePack(name);
        res.writeHead(200, {
          'content-type': 'application/octet-stream',
          'content-length': data.length,
        });
        res.end(data);
      });
    },
  };
}
