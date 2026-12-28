import { t } from '../i18n';
import { h } from './dom';

/** What is wrong (it draws slowly without the GPU, or not at all), and what to do about it. */
export function gpuAdvice(what: 'gpu.slow' | 'gpu.none'): HTMLElement[] {
  return [h('strong', {}, t(what)), h('p', {}, t('gpu.advice'))];
}

/** In place of the game, where the browser can't draw it. */
export const noDrawing = (): HTMLElement =>
  h('div', { class: 'no-drawing' }, h('div', { class: 'gpu-note' }, ...gpuAdvice('gpu.none')));
