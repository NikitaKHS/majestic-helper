// Запись глобальных горячих клавиш из нажатия: KeyboardEvent → «Ctrl+Shift+F» (формат tauri global-shortcut).
// По коду клавиши (e.code), а не символу — не зависит от раскладки.

export const DEFAULT_HOTKEYS = { hkToggle: 'Alt+Q', hkGhost: 'Alt+W', hkDetain: 'Ctrl+1', hkArrest: 'Ctrl+2' };

const CODE_NAMES = { Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/' };
const SPECIAL = ['Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown', 'Pause', 'ScrollLock', 'Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

/**
 * @returns {string|null|'NEEDMOD'} null — только модификатор или неизвестная клавиша;
 *   'NEEDMOD' — обычная клавиша без Ctrl/Alt/Shift (заняла бы ввод в игре).
 */
export function accelFromEvent(e) {
  const c = e.code;
  if (/^(Control|Alt|Shift|Meta|OS)/.test(c)) return null;
  let key;
  if (/^Key[A-Z]$/.test(c)) key = c.slice(3);
  else if (/^Digit\d$/.test(c)) key = c.slice(5);
  else if (/^F\d{1,2}$/.test(c) || /^Numpad/.test(c) || SPECIAL.includes(c)) key = c;
  else if (CODE_NAMES[c]) key = c;
  else return null;
  const mods = [];
  if (e.ctrlKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push('Super');
  if (!mods.length && !/^(F\d{1,2}|Insert|Pause|ScrollLock|Home|End|PageUp|PageDown|Delete|Numpad.*)$/.test(key)) return 'NEEDMOD';
  return [...mods, key].join('+');
}

export const isDefaultHotkeys = (s) => Object.entries(DEFAULT_HOTKEYS).every(([k, v]) => s[k] === v);
