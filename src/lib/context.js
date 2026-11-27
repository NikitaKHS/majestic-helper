// Состояние приложения передаётся компонентам через контекст — в тестах можно подставить своё.
import { getContext, setContext } from 'svelte';

export const APP_KEY = Symbol('app');
export const provideApp = (app) => setContext(APP_KEY, app);
/** @returns {import('./app.svelte.js').AppState} */
export const useApp = () => getContext(APP_KEY);
