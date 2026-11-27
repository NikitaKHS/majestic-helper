// Окружение jsdom для компонентных тестов: матчеры jest-dom и заглушки API, которых в jsdom нет.
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach } from 'vitest';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub;

if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = function () {};
if (!Element.prototype.scrollTo) Element.prototype.scrollTo = function () {};
if (!Element.prototype.scrollBy) Element.prototype.scrollBy = function () {};
window.scrollTo = () => {};

if (!window.matchMedia) {
  window.matchMedia = (query) => ({
    matches: false, media: query, onchange: null,
    addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
  });
}
globalThis.matchMedia = window.matchMedia;

// буфер обмена: запоминаем последнее скопированное
const clip = { text: '' };
Object.defineProperty(navigator, 'clipboard', {
  configurable: true,
  value: { writeText: async (t) => void (clip.text = String(t)), readText: async () => clip.text },
});
globalThis.__clipboard = clip;
document.execCommand ??= () => true;

// Web Animations API — Svelte-переходы используют element.animate
if (!Element.prototype.animate) {
  Element.prototype.animate = function () {
    const a = { onfinish: null, cancel() {}, finish() {}, play() {}, pause() {}, reverse() {}, currentTime: 0, playState: 'finished', finished: Promise.resolve() };
    queueMicrotask(() => a.onfinish && a.onfinish());
    return a;
  };
}
if (!Element.prototype.getAnimations) Element.prototype.getAnimations = () => [];

// анимации выключены (как при «уменьшить движение»): переходы мгновенные и детерминированные
beforeEach(() => document.documentElement.classList.add('no-motion'));

afterEach(() => {
  localStorage.clear();
  clip.text = '';
  document.documentElement.className = '';
});
