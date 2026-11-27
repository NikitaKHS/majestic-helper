import { describe, it, expect } from 'vitest';
import { accelFromEvent, DEFAULT_HOTKEYS, isDefaultHotkeys } from '../../src/lib/hotkeys.js';
import { SETTINGS_DEFAULTS } from '../../src/lib/storage.js';

const ev = (code, mods = {}) => ({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods });

describe('accelFromEvent', () => {
  it('буквы и цифры по коду клавиши (не зависит от раскладки)', () => {
    expect(accelFromEvent(ev('KeyQ', { altKey: true }))).toBe('Alt+Q');
    expect(accelFromEvent(ev('Digit1', { ctrlKey: true }))).toBe('Ctrl+1');
  });
  it('порядок модификаторов: Ctrl, Alt, Shift, Super', () => {
    expect(accelFromEvent(ev('KeyF', { shiftKey: true, ctrlKey: true, altKey: true, metaKey: true }))).toBe('Ctrl+Alt+Shift+Super+F');
  });
  it('только модификатор — null', () => {
    for (const c of ['ControlLeft', 'AltRight', 'ShiftLeft', 'MetaLeft', 'OSLeft']) expect(accelFromEvent(ev(c, { ctrlKey: true }))).toBeNull();
  });
  it('неизвестная клавиша — null', () => {
    expect(accelFromEvent(ev('IntlBackslash', { ctrlKey: true }))).toBeNull();
    expect(accelFromEvent(ev('Fn'))).toBeNull();
  });
  it('обычная клавиша без модификатора — NEEDMOD', () => {
    expect(accelFromEvent(ev('KeyA'))).toBe('NEEDMOD');
    expect(accelFromEvent(ev('Digit5'))).toBe('NEEDMOD');
    expect(accelFromEvent(ev('Space'))).toBe('NEEDMOD');
    expect(accelFromEvent(ev('ArrowUp'))).toBe('NEEDMOD');
    expect(accelFromEvent(ev('Comma'))).toBe('NEEDMOD');
  });
  it('F-клавиши, Insert, Home, цифровой блок — можно без модификатора', () => {
    for (const c of ['F1', 'F12', 'Insert', 'Pause', 'ScrollLock', 'Home', 'End', 'PageUp', 'PageDown', 'Delete', 'Numpad5', 'NumpadAdd']) {
      expect(accelFromEvent(ev(c))).toBe(c);
    }
  });
  it('знаки — по имени кода', () => {
    expect(accelFromEvent(ev('Backquote', { altKey: true }))).toBe('Alt+Backquote');
    expect(accelFromEvent(ev('Slash', { ctrlKey: true }))).toBe('Ctrl+Slash');
  });
  it('спецклавиши с модификатором', () => {
    expect(accelFromEvent(ev('Space', { ctrlKey: true }))).toBe('Ctrl+Space');
    expect(accelFromEvent(ev('ArrowLeft', { shiftKey: true }))).toBe('Shift+ArrowLeft');
  });
});

describe('isDefaultHotkeys', () => {
  it('совпадает с настройками по умолчанию', () => {
    expect(isDefaultHotkeys(SETTINGS_DEFAULTS)).toBe(true);
    expect(isDefaultHotkeys({ ...DEFAULT_HOTKEYS })).toBe(true);
  });
  it('любое отличие — false', () => {
    expect(isDefaultHotkeys({ ...DEFAULT_HOTKEYS, hkGhost: 'Alt+E' })).toBe(false);
    expect(isDefaultHotkeys({})).toBe(false);
  });
});
