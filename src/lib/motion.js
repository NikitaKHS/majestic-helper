// Анимации: только transform и opacity (их считает GPU, вёрстка не пересчитывается), короткие, с мягким
// замедлением. Выключаются системной настройкой «уменьшить движение» и переключателем в настройках
// (класс html.no-motion). Оверлей работает поверх игры — FPS игры важнее красоты.

import { cubicOut, backOut } from 'svelte/easing';

const reduced = () =>
  typeof document !== 'undefined' &&
  (document.documentElement.classList.contains('no-motion') ||
    (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches));

/** Появление снизу с затуханием. */
export function rise(node, { y = 8, duration = 220, delay = 0, easing = cubicOut } = {}) {
  if (reduced()) return { duration: 0 };
  return {
    delay,
    duration,
    easing,
    css: (t, u) => `opacity:${t};transform:translate3d(0,${u * y}px,0)`,
  };
}

/** Окно: лёгкое увеличение с затуханием. */
export function pop(node, { duration = 200, start = 0.96, easing = backOut } = {}) {
  if (reduced()) return { duration: 0 };
  return {
    duration,
    easing,
    css: (t, u) => `opacity:${Math.min(1, t * 1.6)};transform:scale(${start + (1 - start) * t}) translate3d(0,${u * 6}px,0)`,
  };
}

/** Затухание. */
export function fadeIn(node, { duration = 160, delay = 0 } = {}) {
  if (reduced()) return { duration: 0 };
  return { delay, duration, css: (t) => `opacity:${t}` };
}

/** Выезд сбоку (карточка статьи, панель). */
export function slideX(node, { x = 14, duration = 220, easing = cubicOut } = {}) {
  if (reduced()) return { duration: 0 };
  return { duration, easing, css: (t, u) => `opacity:${t};transform:translate3d(${u * x}px,0,0)` };
}

export { reduced as motionReduced };
