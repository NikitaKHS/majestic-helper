import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  REMOTE, BUNDLED_UPDATED, readCacheJson, writeCache, fetchJson, validDb, buildIndex, loadDb, fetchRemoteUpdate,
  mergeForumDb, trackChanges,
} from '../../src/lib/db.js';
import { norm } from '../../src/lib/logic/search.js';
import { store } from '../../src/lib/storage.js';
import { memStorage, fakeFetch, rawDb, loadIdx } from '../helpers/db.js';

const doc = (title, articles, extra = {}) => ({ title, short: extra.short, parts: [{ chapters: [{ title: 'Глава', articles }] }], ...extra });
const mini = (n = 1, text = 'Текст') => ({
  uk: doc('Уголовный кодекс', Array.from({ length: n }, (_, i) => ({ num: String(i + 1), title: `Статья ${i + 1}`, parts: [{ n: 'ч. 1', t: text }] })), { short: 'УК' }),
});
const miniRules = { pgo: doc('Правила гос. организаций', [{ num: '1.1', title: 'Правило', parts: [] }], { short: 'ПГО' }) };

let ls;
beforeEach(() => {
  ls = memStorage();
  vi.stubGlobal('localStorage', ls);
});
afterEach(() => vi.unstubAllGlobals());

/** Окружение Tauri: invoke читает/пишет «кэш на диске» (Map). */
function fakeTauri(files = {}) {
  const disk = new Map(Object.entries(files).map(([k, v]) => [k, JSON.stringify(v)]));
  const calls = [];
  const T = {
    core: {
      invoke: vi.fn(async (cmd, args) => {
        calls.push([cmd, args]);
        if (cmd === 'read_cache') return disk.get(args.name) ?? null;
        if (cmd === 'write_cache') return void disk.set(args.name, args.data);
        return null;
      }),
    },
  };
  vi.stubGlobal('window', { __TAURI__: T });
  return { disk, calls, T };
}

describe('validDb', () => {
  it('объект, у которого хоть один документ с parts-массивом', () => {
    expect(validDb(mini())).toBe(true);
    expect(validDb({ a: { parts: [] } })).toBe(true);
  });
  it.each([[null], [undefined], [''], [5], [{}], [{ a: {} }], [{ a: null }], [{ a: { parts: 'x' } }]])('%j — невалидно', (d) => {
    expect(validDb(d)).toBe(false);
  });
});

describe('buildIndex', () => {
  it('ставит server и byKey', () => {
    const idx = buildIndex(mini(2), miniRules, 'miami');
    expect(idx.server).toBe('miami');
    expect(idx.byKey.get('uk:2:1').title).toBe('Статья 2');
    expect(idx.byKey.size).toBe(idx.items.length);
    expect(idx.items.filter((i) => i.kind === 'rule')).toHaveLength(1);
  });
  it('реальная база: ключи уникальны', () => {
    const idx = loadIdx();
    expect(idx.byKey.size).toBe(idx.items.length);
    expect(idx.items.length).toBeGreaterThan(1500);
  });
});

describe('кэш и fetch в браузере', () => {
  it('без Tauri кэш пуст, запись — no-op', async () => {
    expect(await readCacheJson('orlando.json')).toBeNull();
    await expect(writeCache('x.json', { a: 1 })).resolves.toBeNull();
  });
  it('fetchJson: ok → JSON, иначе ошибка с кодом', async () => {
    vi.stubGlobal('fetch', fakeFetch({ 'a.json': { a: 1 } }));
    expect(await fetchJson('a.json')).toEqual({ a: 1 });
    await expect(fetchJson('b.json')).rejects.toThrow('HTTP 404');
  });
  it('fetchJson без кэша браузера', async () => {
    const f = vi.fn(async () => ({ ok: true, status: 200, json: async () => 1 }));
    vi.stubGlobal('fetch', f);
    await fetchJson('x');
    expect(f).toHaveBeenCalledWith('x', { cache: 'no-store' });
  });
});

describe('кэш в Tauri', () => {
  it('readCacheJson читает и парсит, битый файл — null', async () => {
    const { disk } = fakeTauri({ 'a.json': { a: 1 } });
    expect(await readCacheJson('a.json')).toEqual({ a: 1 });
    disk.set('bad.json', '{oops');
    expect(await readCacheJson('bad.json')).toBeNull();
    expect(await readCacheJson('none.json')).toBeNull();
  });
  it('ошибка invoke — null', async () => {
    const { T } = fakeTauri();
    T.core.invoke.mockRejectedValueOnce(new Error('io'));
    expect(await readCacheJson('a.json')).toBeNull();
  });
  it('writeCache пишет JSON-строку', async () => {
    const { disk } = fakeTauri();
    await writeCache('x.json', { b: 2 });
    expect(disk.get('x.json')).toBe('{"b":2}');
  });
});

describe('loadDb', () => {
  it('Orlando в браузере: встроенная база и правила, дата встроенной', async () => {
    const f = fakeFetch({ 'data/orlando.json': mini(3), 'data/rules.json': miniRules });
    vi.stubGlobal('fetch', f);
    const meta = {}, custom = {};
    const { idx, stale } = await loadDb({ server: 'orlando', meta, custom });
    expect(stale).toBe(false);
    expect(idx.server).toBe('orlando');
    expect(idx.items).toHaveLength(4);
    expect(meta.orlando).toBe(BUNDLED_UPDATED);
    expect(store.get('dbmeta')).toEqual({ orlando: BUNDLED_UPDATED });
    expect(f.calls).toEqual(['data/orlando.json', 'data/rules.json']);
  });
  it('Orlando: более свежая дата в meta сохраняется', async () => {
    vi.stubGlobal('fetch', fakeFetch({ 'data/orlando.json': mini(), 'data/rules.json': miniRules }));
    const meta = { orlando: '2099-01-01T00:00:00Z' };
    await loadDb({ server: 'orlando', meta, custom: {} });
    expect(meta.orlando).toBe('2099-01-01T00:00:00Z');
  });
  it('другой сервер: скачивает Protocol-Data, сохраняет дату и снимает пометку импорта', async () => {
    const f = fakeFetch({ [REMOTE + 'manifest.json']: { updated: '2026-12-01T00:00:00Z' }, [REMOTE + 'data/miami.json']: mini(2), 'data/rules.json': miniRules });
    vi.stubGlobal('fetch', f);
    const onStatus = vi.fn();
    const meta = {}, custom = { miami: true };
    const { idx } = await loadDb({ server: 'miami', meta, custom, onStatus });
    expect(onStatus).toHaveBeenCalledWith('download');
    expect(idx.server).toBe('miami');
    expect(meta.miami).toBe('2026-12-01T00:00:00Z');
    expect(custom).toEqual({});
    expect(store.get('dbcustom')).toEqual({});
  });
  it('другой сервер: пустая база — ошибка', async () => {
    vi.stubGlobal('fetch', fakeFetch({ [REMOTE + 'manifest.json']: { updated: 'x' }, [REMOTE + 'data/miami.json']: {} }));
    await expect(loadDb({ server: 'miami', meta: {}, custom: {} })).rejects.toThrow('пустая база');
  });
  it('другой сервер: сеть недоступна — ошибка', async () => {
    vi.stubGlobal('fetch', fakeFetch({}));
    await expect(loadDb({ server: 'miami', meta: {}, custom: {} })).rejects.toThrow('HTTP 404');
  });
  it('Tauri: свежий кэш используется без сети', async () => {
    fakeTauri({ 'orlando.json': mini(5), 'rules.json': miniRules });
    const f = fakeFetch({});
    vi.stubGlobal('fetch', f);
    const meta = { orlando: '2099-01-01T00:00:00Z', _rules: '2099-01-01T00:00:00Z' };
    const { idx, stale } = await loadDb({ server: 'orlando', meta, custom: {} });
    expect(stale).toBe(false);
    expect(idx.items.filter((i) => i.kind === 'law')).toHaveLength(5);
    expect(f.calls).toEqual([]);
  });
  it('Tauri: кэш старше встроенной базы заменяется на диске', async () => {
    const { disk } = fakeTauri({ 'orlando.json': mini(5), 'rules.json': miniRules });
    vi.stubGlobal('fetch', fakeFetch({ 'data/orlando.json': mini(2), 'data/rules.json': miniRules }));
    const meta = { orlando: '2020-01-01T00:00:00Z' };
    const { idx, stale } = await loadDb({ server: 'orlando', meta, custom: {} });
    expect(stale).toBe(true);
    expect(idx.items.filter((i) => i.kind === 'law')).toHaveLength(2);
    expect(JSON.parse(disk.get('orlando.json')).uk.parts[0].chapters[0].articles).toHaveLength(2);
    expect(meta.orlando).toBe(BUNDLED_UPDATED);
    expect(meta._rules).toBe(BUNDLED_UPDATED);
  });
  it('Tauri: импорт с форума не считается устаревшим', async () => {
    fakeTauri({ 'orlando.json': mini(5), 'rules.json': miniRules });
    vi.stubGlobal('fetch', fakeFetch({ 'data/rules.json': miniRules }));
    const meta = { orlando: '2020-01-01T00:00:00Z', _rules: '2099-01-01T00:00:00Z' };
    const { idx, stale } = await loadDb({ server: 'orlando', meta, custom: { orlando: true } });
    expect(stale).toBe(false);
    expect(idx.items.filter((i) => i.kind === 'law')).toHaveLength(5);
  });
  it('Tauri: битый кэш — встроенная база', async () => {
    const { disk } = fakeTauri();
    disk.set('orlando.json', '{"x":{}}');
    vi.stubGlobal('fetch', fakeFetch({ 'data/orlando.json': mini(1), 'data/rules.json': miniRules }));
    const { idx } = await loadDb({ server: 'orlando', meta: {}, custom: {} });
    expect(idx.items).toHaveLength(2);
  });
});

describe('fetchRemoteUpdate', () => {
  const routes = (m, laws = mini(), rules = miniRules) => ({ [REMOTE + 'manifest.json']: m, [REMOTE + 'data/orlando.json']: laws, [REMOTE + 'data/rules.json']: rules });

  it('база актуальна — null', async () => {
    vi.stubGlobal('fetch', fakeFetch(routes({ updated: '2026-01-01' })));
    expect(await fetchRemoteUpdate({ server: 'orlando', current: '2026-01-01', force: true })).toBeNull();
    expect(await fetchRemoteUpdate({ server: 'orlando', current: '2026-02-01', force: true })).toBeNull();
  });
  it('манифест без даты — null', async () => {
    vi.stubGlobal('fetch', fakeFetch(routes({})));
    expect(await fetchRemoteUpdate({ server: 'orlando', current: '', force: true })).toBeNull();
  });
  it('без force — только дата, без скачивания', async () => {
    const f = fakeFetch(routes({ updated: '2027-01-01' }));
    vi.stubGlobal('fetch', f);
    expect(await fetchRemoteUpdate({ server: 'orlando', current: '2026-01-01', force: false })).toEqual({ updated: '2027-01-01' });
    expect(f.calls).toHaveLength(1);
  });
  it('force — скачивает и кладёт в кэш', async () => {
    const { disk } = fakeTauri();
    vi.stubGlobal('fetch', fakeFetch(routes({ updated: '2027-01-01' })));
    const r = await fetchRemoteUpdate({ server: 'orlando', current: '2026-01-01', force: true });
    expect(r.updated).toBe('2027-01-01');
    expect(validDb(r.laws) && validDb(r.rules)).toBe(true);
    expect(disk.has('orlando.json') && disk.has('rules.json')).toBe(true);
  });
  it('повреждённый файл — ошибка', async () => {
    vi.stubGlobal('fetch', fakeFetch(routes({ updated: '2027-01-01' }, {}, miniRules)));
    await expect(fetchRemoteUpdate({ server: 'orlando', current: '2026', force: true })).rejects.toThrow('файл повреждён');
  });
});

describe('mergeForumDb', () => {
  const cur = buildIndex(
    { uk: doc('Уголовный кодекс штата', [{ num: '1', title: 't', parts: [] }], { short: 'УК', icon: '⚖', color: '#ff0000' }) },
    miniRules,
    'orlando',
  );
  it('сохраняет id, short, иконку и цвет совпавшего по названию кодекса', () => {
    const data = {
      ugolov_new: doc('Уголовный  кодекс, штата!', [{ num: '1' }, { num: '2' }], { id: 'ugolov_new', short: 'UK2', color: '#000' }),
      novy: doc('Новый закон', [{ num: '1' }], { id: 'novy' }),
    };
    const r = mergeForumDb(data, cur, norm);
    expect(Object.keys(r.merged).sort()).toEqual(['novy', 'uk']);
    expect(r.merged.uk).toMatchObject({ id: 'uk', short: 'УК', icon: '⚖', color: '#ff0000', title: 'Уголовный  кодекс, штата!' });
    expect(r.merged.novy.id).toBe('novy');
    expect(r.docs).toBe(2);
    expect(r.articles).toBe(3);
  });
  it('два документа с одним названием — второй сохраняет свой id', () => {
    const data = {
      a: doc('Уголовный кодекс штата', [], { id: 'a' }),
      b: doc('Уголовный кодекс штата', [{ num: '1' }], { id: 'b' }),
    };
    const r = mergeForumDb(data, cur, norm);
    expect(Object.keys(r.merged).sort()).toEqual(['b', 'uk']);
  });
  it('правила не сопоставляются', () => {
    const r = mergeForumDb({ x: doc('Правила гос. организаций', [], { id: 'x' }) }, cur, norm);
    expect(Object.keys(r.merged)).toEqual(['x']);
  });
  it('реальная база форума: id кодексов Orlando сохраняются', () => {
    const { laws } = rawDb();
    const data = Object.fromEntries(Object.entries(laws).map(([k, v]) => ['forum_' + k, { ...v, id: 'forum_' + k }]));
    const r = mergeForumDb(data, loadIdx(), norm);
    expect(r.merged.uk).toBeDefined();
    expect(r.merged.pk).toBeDefined();
    expect(r.docs).toBe(Object.keys(laws).length);
  });
});

describe('trackChanges', () => {
  const idxOf = (n, text) => buildIndex(mini(n, text), miniRules, 'orlando');

  it('первый запуск: снимок в localStorage, изменений нет', async () => {
    const r = await trackChanges(idxOf(2), 'orlando', '2026-01-01', '');
    expect(r).toBeNull();
    const snap = JSON.parse(ls.getItem('ogh.snap-orlando.json'));
    expect(Object.keys(snap)).toContain('uk:1:1');
  });
  it('та же база — прежняя запись', async () => {
    await trackChanges(idxOf(2), 'orlando', 'd', '');
    expect(await trackChanges(idxOf(2), 'orlando', 'd', '')).toBeNull();
  });
  it('изменённые и новые статьи — запись сохраняется', async () => {
    await trackChanges(idxOf(2, 'Старый'), 'orlando', 'd1', '');
    const r = await trackChanges(idxOf(3, 'Новый'), 'orlando', 'd2', 'Protocol-Data');
    expect(r.changed.map((c) => c.key).sort()).toEqual(['uk:1:1', 'uk:2:1']);
    expect(r.changed[0].old).toMatch(/Старый/);
    expect(r.added).toEqual(['uk:3:1']);
    expect(r).toMatchObject({ dbDate: 'd2', source: 'Protocol-Data', seen: false });
    expect(store.get('dbchanges.orlando')).toEqual(r);
    // снимок обновился: повтор той же базы изменений не добавляет и возвращает прежнюю запись
    expect(await trackChanges(idxOf(3, 'Новый'), 'orlando', 'd2', '')).toEqual(r);
  });
  it('серверы раздельно', async () => {
    await trackChanges(idxOf(1), 'miami', 'd', '');
    expect(ls.getItem('ogh.snap-miami.json')).not.toBeNull();
    expect(ls.getItem('ogh.snap-orlando.json')).toBeNull();
  });
  it('в Tauri снимок — в кэше на диске', async () => {
    const { disk } = fakeTauri();
    await trackChanges(idxOf(1), 'orlando', 'd', '');
    expect(disk.has('snap-orlando.json')).toBe(true);
    expect(ls.getItem('ogh.snap-orlando.json')).toBeNull();
  });
  it('ошибка внутри — предупреждение и прежняя запись', async () => {
    store.set('dbchanges.orlando', { at: 1, changed: [], added: [], removed: [] });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await trackChanges({ items: null }, 'orlando', 'd', '');
    expect(r).toEqual({ at: 1, changed: [], added: [], removed: [] });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
