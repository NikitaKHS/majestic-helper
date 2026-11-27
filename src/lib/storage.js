// localStorage с префиксом «ogh.» — ключи те же, что в версиях до Svelte: настройки, избранное,
// «Дело» и журнал задержаний у пользователей сохраняются после обновления.

const PREFIX = 'ogh.';

export const store = {
  get(key, def) {
    try {
      const v = localStorage.getItem(PREFIX + key);
      return v === null ? def : JSON.parse(v);
    } catch {
      return def;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      /* приватный режим или нет места — работаем без сохранения */
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(PREFIX + key);
    } catch {
      /* нет доступа */
    }
  },
  /** Сырая строка — для больших снимков базы (их не нужно парсить ради проверки). */
  raw(key) {
    try {
      return localStorage.getItem(PREFIX + key);
    } catch {
      return null;
    }
  },
};

export const SETTINGS_DEFAULTS = Object.freeze({
  server: 'orlando',
  opacity: 0.93,
  ghostOpacity: 0.72,
  font: 14,
  hkToggle: 'Alt+Q',
  hkGhost: 'Alt+W',
  hkDetain: 'Ctrl+1',
  hkArrest: 'Ctrl+2',
  procPractice: true, // шаги из практики в чек-листе
  procDetain: '', // свои пункты задержания
  procArrest: '',
  faction: null, // null — ещё не выбран (покажем выбор), '' — без профиля
  ref: 'num-doc', // формат ссылки: num-doc | doc-num | short
  auto: true, // автообновление базы
  pinned: true,
  lastCheck: 0,
  autoApp: true, // сообщать о новых версиях программы
  skipVer: '', // версия, которую попросили «позже»
  memoView: 'auto', // памятки: auto | icons | full
  rpFemale: false,
  rpOwn: '',
  motion: true, // анимации интерфейса (системное «уменьшить движение» учитывается всегда)
});

export const loadSettings = () => ({ ...SETTINGS_DEFAULTS, ...store.get('settings', {}) });
