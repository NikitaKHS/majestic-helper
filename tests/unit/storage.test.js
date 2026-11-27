import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { store, SETTINGS_DEFAULTS, loadSettings } from '../../src/lib/storage.js';
import { memStorage } from '../helpers/db.js';

let ls;
beforeEach(() => {
  ls = memStorage();
  vi.stubGlobal('localStorage', ls);
});
afterEach(() => vi.unstubAllGlobals());

describe('store', () => {
  it('пишет JSON с префиксом ogh.', () => {
    store.set('favs', ['uk:12.8:1']);
    expect(ls.getItem('ogh.favs')).toBe('["uk:12.8:1"]');
    expect(ls.getItem('favs')).toBeNull();
  });
  it('круговой путь значений разных типов', () => {
    for (const v of [0, 1.5, 'строка', true, false, null, [1, 2], { a: { b: [1] } }]) {
      store.set('k', v);
      expect(store.get('k', 'def')).toEqual(v);
    }
  });
  it('нет ключа — значение по умолчанию', () => {
    expect(store.get('nope', 42)).toBe(42);
    expect(store.get('nope')).toBeUndefined();
  });
  it('битый JSON — значение по умолчанию', () => {
    ls.setItem('ogh.bad', '{oops');
    expect(store.get('bad', [])).toEqual([]);
  });
  it('remove удаляет только свой ключ', () => {
    store.set('a', 1);
    store.set('b', 2);
    store.remove('a');
    expect(store.get('a', null)).toBeNull();
    expect(store.get('b')).toBe(2);
  });
  it('raw — сырая строка или null', () => {
    store.set('snap', { x: 1 });
    expect(store.raw('snap')).toBe('{"x":1}');
    expect(store.raw('none')).toBeNull();
  });
  it('ошибки хранилища не бросаются наружу', () => {
    vi.stubGlobal('localStorage', {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('quota'); },
      removeItem() { throw new Error('denied'); },
    });
    expect(() => store.set('a', 1)).not.toThrow();
    expect(store.get('a', 'def')).toBe('def');
    expect(() => store.remove('a')).not.toThrow();
    expect(store.raw('a')).toBeNull();
  });
  it('без localStorage вообще — тоже без ошибок', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(store.get('a', 5)).toBe(5);
    expect(() => store.set('a', 1)).not.toThrow();
  });
});

describe('настройки', () => {
  it('значения по умолчанию заморожены и разумны', () => {
    expect(Object.isFrozen(SETTINGS_DEFAULTS)).toBe(true);
    expect(SETTINGS_DEFAULTS).toMatchObject({ server: 'orlando', faction: null, ref: 'num-doc', hkToggle: 'Alt+Q', motion: true, lastCheck: 0 });
  });
  it('loadSettings без сохранённых — копия значений по умолчанию', () => {
    const s = loadSettings();
    expect(s).toEqual(SETTINGS_DEFAULTS);
    expect(s).not.toBe(SETTINGS_DEFAULTS);
    s.font = 99; // копию можно менять
    expect(SETTINGS_DEFAULTS.font).toBe(14);
  });
  it('сохранённые поверх значений по умолчанию, новые поля добавляются', () => {
    ls.setItem('ogh.settings', JSON.stringify({ font: 17, faction: 'fib', unknownOld: 1 }));
    const s = loadSettings();
    expect(s.font).toBe(17);
    expect(s.faction).toBe('fib');
    expect(s.opacity).toBe(0.93);
    expect(s.unknownOld).toBe(1);
  });
});
