import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { svelteTesting } from '@testing-library/svelte/vite';

// Два окна: основной помощник (index.html) и окно чек-листа задержания (proc.html).
// Сборка кладётся в dist/ — её забирает Tauri (frontendDist). В браузере: npm run preview → http://localhost:5179
export default defineConfig({
  plugins: [svelte()],
  clearScreen: false,
  server: { port: 5179, strictPort: true },
  preview: { port: 5179, strictPort: true },
  build: {
    target: 'chrome120', // WebView2 на Windows 10/11
    outDir: 'dist',
    emptyOutDir: true,
    modulePreload: { polyfill: false }, // без встроенного скрипта — CSP script-src 'self'
    rollupOptions: { input: { main: 'index.html', proc: 'proc.html' } },
  },
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'unit', environment: 'node', include: ['tests/unit/**/*.test.js'] },
      },
      {
        extends: true,
        plugins: [svelteTesting()],
        test: {
          name: 'components',
          environment: 'jsdom',
          include: ['tests/components/**/*.test.js'],
          setupFiles: ['tests/setup-dom.js'],
        },
      },
    ],
  },
});
