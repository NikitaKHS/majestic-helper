import { defineConfig, devices } from '@playwright/test';

// E2E: настоящий интерфейс в Chromium (как WebView2) поверх dev-сервера Vite.
// Команды Rust подменяются заглушкой window.__TAURI__ (tests/e2e/fixtures.js), когда тест проверяет приложение.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5179',
    viewport: { width: 1100, height: 820 },
    locale: 'ru-RU',
    permissions: ['clipboard-read', 'clipboard-write'],
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 1100, height: 820 } } }],
  webServer: { command: 'npm run preview', url: 'http://localhost:5179', reuseExistingServer: true, timeout: 60_000 },
});
