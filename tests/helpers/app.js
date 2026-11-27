// Помощники компонентных тестов: AppState с реальной базой и рендер в контексте приложения.
import { render } from '@testing-library/svelte';
import { AppState } from '../../src/lib/app.svelte.js';
import { APP_KEY } from '../../src/lib/context.js';
import { loadIdx } from './db.js';

/** AppState с загруженной базой Orlando (без сети). setup — перед созданием (например, заполнить localStorage). */
export function makeApp(setup) {
  setup?.();
  const app = new AppState();
  app.idx = loadIdx();
  return app;
}

/** Отрендерить компонент с app в контексте (как его даёт App.svelte через provideApp). */
export function renderWithApp(Comp, app, props = {}) {
  return render(Comp, { props, context: new Map([[APP_KEY, app]]) });
}
