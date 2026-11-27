// Окружение: установленное приложение (Tauri, window.__TAURI__) или обычный браузер для превью.
// В браузере команды Rust — заглушки, поэтому весь интерфейс можно открыть и протестировать без сборки.

/** @returns {any} */
export const tauri = () => (typeof window !== 'undefined' ? window.__TAURI__ : undefined);
export const isTauri = () => !!tauri();

/** Вызвать команду Rust. В браузере — Promise<null>. */
export function invoke(cmd, args) {
  const T = tauri();
  return T ? T.core.invoke(cmd, args) : Promise.resolve(null);
}

/** Подписка на событие из Rust. Возвращает функцию отписки (в браузере — пустую). */
export function listen(event, cb) {
  const T = tauri();
  if (!T) return Promise.resolve(() => {});
  return T.event.listen(event, cb);
}

export function currentWindow() {
  const T = tauri();
  return T ? T.window.getCurrentWindow() : null;
}

export function appVersion() {
  const T = tauri();
  return T ? T.app.getVersion() : Promise.resolve('');
}
