import { describe, expect, it } from 'vitest';
import { drawsWithoutGpu } from '../src/game/gpu';

/** A browser whose canvas is drawn by `gpu`; Firefox tells at once, the others when asked twice. */
const browser = (gpu: string, own = 'WebKit WebGL') => {
  const UNMASKED_RENDERER_WEBGL = 0x9246;
  return {
    getParameter: (p: number) => (p === UNMASKED_RENDERER_WEBGL ? gpu : own),
    getExtension: () => ({ UNMASKED_RENDERER_WEBGL }),
  } as unknown as WebGLRenderingContext;
};

describe('drawsWithoutGpu', () => {
  it.each([
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
    'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'llvmpipe (LLVM 15.0.7, 256 bits)',
  ])('%s: yes', (gpu) => {
    expect(drawsWithoutGpu(browser(gpu))).toBe(true);
    expect(drawsWithoutGpu(browser('', gpu))).toBe(true);
  });

  it.each([
    'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'Apple GPU',
  ])('%s: no', (gpu) => {
    expect(drawsWithoutGpu(browser(gpu))).toBe(false);
    expect(drawsWithoutGpu(browser('', gpu))).toBe(false);
  });

  it('says nothing where the browser does not tell', () => {
    const quiet = { getParameter: () => 'WebKit WebGL', getExtension: () => null };
    expect(drawsWithoutGpu(quiet as unknown as WebGLRenderingContext)).toBe(false);
  });
});
