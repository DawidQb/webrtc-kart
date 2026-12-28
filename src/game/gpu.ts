/** What GPUs call themselves that are none: the browser draws with the processor. */
const NONE = /swiftshader|llvmpipe|softpipe|basic render|software/i;

/** Does the browser draw without a GPU? (Then every track is slow, however fast the computer.) */
export function drawsWithoutGpu(gl: Pick<WebGLRenderingContext, 'getParameter' | 'getExtension'>) {
  const RENDERER = 0x1f01;
  const name = String(gl.getParameter(RENDERER) ?? '');
  if (!/webkit/i.test(name)) return NONE.test(name); // (Firefox tells without being asked twice.)
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return !!info && NONE.test(String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? ''));
}
