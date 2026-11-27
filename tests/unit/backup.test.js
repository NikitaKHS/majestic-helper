import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EXPORT_KEYS, backupName, exportBackup, parseBackup, mergeImport } from '../../src/lib/backup.js';
import { store, loadSettings } from '../../src/lib/storage.js';
import { loadJournal } from '../../src/lib/proc/spec.js';
import { memStorage } from '../helpers/db.js';

let ls;
beforeEach(() => {
  ls = memStorage();
  vi.stubGlobal('localStorage', ls);
});
afterEach(() => vi.unstubAllGlobals());

const D = new Date(2026, 0, 5, 12, 0, 0);

describe('backupName', () => {
  it('дата с ведущими нулями', () => expect(backupName(D)).toBe('helper-backup-2026-01-05.json'));
  it('по умолчанию — сегодня', () => expect(backupName()).toMatch(/^helper-backup-\d{4}-\d{2}-\d{2}\.json$/));
});

describe('exportBackup', () => {
  it('выгружает только сохранённые ключи из списка', () => {
    store.set('settings', { font: 16 });
    store.set('favs', ['uk:12.8:1']);
    store.set('proclog', [{ start: 1 }]);
    store.set('dbmeta', { orlando: 'x' }); // не переносится
    const { name, text } = exportBackup(D);
    expect(name).toBe('helper-backup-2026-01-05.json');
    const j = JSON.parse(text);
    expect(j).toMatchObject({ app: 'helper', v: 1, at: D.toISOString() });
    expect(Object.keys(j.data).sort()).toEqual(['favs', 'proclog', 'settings']);
    expect(j.data.favs).toEqual(['uk:12.8:1']);
    expect(EXPORT_KEYS).not.toContain('dbmeta');
  });
  it('пустое хранилище — пустые данные', () => {
    expect(JSON.parse(exportBackup(D).text).data).toEqual({});
  });
});

describe('parseBackup', () => {
  it('возвращает data', () => {
    expect(parseBackup(JSON.stringify({ app: 'helper', v: 1, data: { favs: [] } }))).toEqual({ favs: [] });
  });
  it('чужой файл — понятная ошибка', () => {
    expect(() => parseBackup('{"app":"other","data":{}}')).toThrow('это не файл переноса Majestic Helper');
    expect(() => parseBackup('{"app":"helper"}')).toThrow('не файл переноса');
    expect(() => parseBackup('null')).toThrow('не файл переноса');
  });
  it('не JSON — SyntaxError', () => expect(() => parseBackup('мусор')).toThrow(SyntaxError));
});

describe('mergeImport', () => {
  const S = { ...loadSettings(), lastCheck: 777, font: 14 };

  it('настройки: файл поверх текущих, lastCheck — свой, сохраняются', () => {
    const n = mergeImport({ settings: { font: 18, lastCheck: 1, faction: 'fib' } }, S);
    expect(n.settings.font).toBe(18);
    expect(n.settings.faction).toBe('fib');
    expect(n.settings.lastCheck).toBe(777);
    expect(store.get('settings').font).toBe(18);
  });
  it('без настроек в файле — прежние', () => {
    const n = mergeImport({}, S);
    expect(n.settings).toBe(S);
    expect(n.journal).toBe(0);
    expect(store.get('settings', null)).toBeNull();
  });
  it('избранное объединяется без повторов', () => {
    store.set('favs', ['a', 'b']);
    mergeImport({ favs: ['b', 'c'] }, S);
    expect(store.get('favs')).toEqual(['a', 'b', 'c']);
  });
  it('недавние и «Дело» — только если у себя пусто', () => {
    mergeImport({ recent: ['r1'], case: [{ key: 'k1' }], casemods: { recid: true } }, S);
    expect(store.get('recent')).toEqual(['r1']);
    expect(store.get('case')).toEqual([{ key: 'k1' }]);
    expect(store.get('casemods')).toEqual({ recid: true });

    mergeImport({ recent: ['r2'], case: [{ key: 'k2' }], casemods: {} }, S);
    expect(store.get('recent')).toEqual(['r1']);
    expect(store.get('case')).toEqual([{ key: 'k1' }]);
    expect(store.get('casemods')).toEqual({ recid: true });
  });
  it('«Дело» без отягчающих в файле — пустые отягчающие', () => {
    mergeImport({ case: [{ key: 'k' }] }, S);
    expect(store.get('casemods')).toEqual({});
  });
  it('журнал: новые записи по времени начала, сортировка, предел 50, мусор отбрасывается', () => {
    store.set('proclog', [{ start: 10, title: 'мой' }, { start: 30 }]);
    const n = mergeImport({ proclog: [{ start: 30, title: 'дубль' }, { start: 20 }, null, { title: 'без start' }, { start: 40 }] }, S);
    expect(n.journal).toBe(2);
    expect(loadJournal().map((e) => e.start)).toEqual([40, 30, 20, 10]);
    expect(loadJournal().find((e) => e.start === 30).title).toBeUndefined(); // своя запись не заменяется

    const many = Array.from({ length: 60 }, (_, i) => ({ start: 1000 + i }));
    mergeImport({ proclog: many }, S);
    const j = loadJournal();
    expect(j).toHaveLength(50);
    expect(j[0].start).toBe(1059);
  });
  it('тренажёр: берётся статистика с большим числом ответов', () => {
    store.set('quiz', { right: 5, total: 10, wrong: [] });
    mergeImport({ quiz: { right: 1, total: 3, wrong: [] } }, S);
    expect(store.get('quiz').total).toBe(10);
    mergeImport({ quiz: { right: 50, total: 60, wrong: ['x'] } }, S);
    expect(store.get('quiz')).toEqual({ right: 50, total: 60, wrong: ['x'] });
  });
  it('тренажёр без своей статистики', () => {
    mergeImport({ quiz: { right: 1, total: 1, wrong: [] } }, S);
    expect(store.get('quiz').total).toBe(1);
    mergeImport({ quiz: { right: 0, total: 0 } }, S);
    expect(store.get('quiz').total).toBe(1);
  });
  it('экзамены объединяются по времени, новые сверху, не больше 20', () => {
    store.set('exams', [{ at: 5, right: 1 }, { at: 1, right: 2 }]);
    mergeImport({ exams: [{ at: 5, right: 9 }, { at: 3 }] }, S);
    expect(store.get('exams').map((e) => e.at)).toEqual([5, 3, 1]);
    expect(store.get('exams')[0].right).toBe(1);
    mergeImport({ exams: Array.from({ length: 30 }, (_, i) => ({ at: 100 + i })) }, S);
    expect(store.get('exams')).toHaveLength(20);
    expect(store.get('exams')[0].at).toBe(129);
  });
  it('круговой путь: экспорт → разбор → импорт в пустой профиль', () => {
    store.set('settings', { font: 16, faction: 'lspd' });
    store.set('favs', ['uk:12.8:1']);
    store.set('case', [{ key: 'uk:10.5:1', part: null }]);
    store.set('casemods', { group: true });
    store.set('proclog', [{ start: 5, log: [] }]);
    store.set('quiz', { right: 3, total: 4, wrong: [] });
    store.set('exams', [{ at: 9, right: 18, total: 20 }]);
    const { text } = exportBackup(D);

    vi.stubGlobal('localStorage', memStorage());
    const n = mergeImport(parseBackup(text), loadSettings());
    expect(n.journal).toBe(1);
    expect(n.settings.faction).toBe('lspd');
    for (const k of ['favs', 'case', 'casemods', 'quiz', 'exams']) expect(store.get(k)).toEqual(JSON.parse(text).data[k]);
  });
});
