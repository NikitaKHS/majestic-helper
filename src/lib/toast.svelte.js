// Всплывающее уведомление внизу окна. Одно на окно: новое заменяет прежнее.

export const toastState = $state({ text: '', kind: '', show: false, id: 0 });
let timer = 0;

/** @param {''|'ok'|'err'} kind */
export function toast(text, kind = '', ms = 1800) {
  Object.assign(toastState, { text, kind, show: true, id: toastState.id + 1 });
  clearTimeout(timer);
  timer = setTimeout(() => (toastState.show = false), ms);
}
