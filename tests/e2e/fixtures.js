import { test as base, expect } from '@playwright/test';

/** Настройки «как у вернувшегося игрока»: приветствие видел, базу недавно проверял (без сетевых запросов). */
export const SETTINGS = { faction: 'fib', lastCheck: Date.now(), autoApp: false };

/**
 * page.boot({ storage, tauri, settings, url }) — открыть помощник с заданным localStorage.
 *  storage: { key: value } без префикса ogh.; tauri: true — подменить window.__TAURI__ (вызовы пишутся в window.__calls);
 *  invoke: { cmd: ответ | { __throw: 'ошибка' } | { __queue: [ответ1, ответ2] } }.
 * После каждого теста проверяется, что на странице не было необработанных ошибок.
 */
export const test = base.extend({
  errors: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()));
    await use(errors);
    expect(errors, 'ошибки в консоли').toEqual([]);
  },
  boot: async ({ page, errors }, use) => {
    void errors;
    // сеть наружу закрыта: обновления базы и программы в тестах не скачиваются
    await page.route('https://raw.githubusercontent.com/**', (r) => r.fulfill({ status: 404, body: 'offline' }));
    await use(async ({ storage = {}, tauri = false, settings = {}, url = '/', invoke = {} } = {}) => {
      const all = { welcomed: true, ...storage, settings: { ...SETTINGS, ...settings, ...(storage.settings || {}) } };
      await page.addInitScript(
        ({ all }) => {
          if (sessionStorage.getItem('e2e-seeded')) return; // reload сохраняет то, что записало приложение
          sessionStorage.setItem('e2e-seeded', '1');
          localStorage.clear();
          for (const [k, v] of Object.entries(all)) localStorage.setItem('ogh.' + k, JSON.stringify(v));
        },
        { all },
      );
      if (tauri) {
        await page.addInitScript((answers) => {
          const calls = (window.__calls = []);
          const listeners = (window.__listeners = {});
          window.__emit = (ev, payload) => (listeners[ev] || []).forEach((cb) => cb({ event: ev, payload }));
          window.__TAURI__ = {
            core: {
              invoke: async (cmd, args) => {
                calls.push([cmd, args ?? null]);
                if (cmd in answers) {
                  const a = answers[cmd];
                  if (a && a.__throw) throw a.__throw;
                  if (a && a.__queue) return a.__queue.length ? a.__queue.shift() : null; // ответы по очереди
                  return a;
                }
                return null;
              },
            },
            event: { listen: async (ev, cb) => ((listeners[ev] ||= []).push(cb), () => {}) },
            window: { getCurrentWindow: () => ({ startResizeDragging: async () => calls.push(['startResizeDragging', null]) }) },
            app: { getVersion: async () => '9.9.9' },
          };
        }, invoke);
      }
      await page.goto(url);
      if (url === '/') await expect(page.locator('#status')).toContainText('статей', { timeout: 15_000 });
    });
  },
});

export { expect };

/** Последние вызовы команд Rust из заглушки. */
export const calls = (page, cmd) => page.evaluate((cmd) => window.__calls.filter((c) => !cmd || c[0] === cmd), cmd);
export const ls = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem('ogh.' + k) || 'null'), key);
export const clip = (page) => page.evaluate(() => navigator.clipboard.readText());
export const toast = (page) => page.locator('#toast');
