// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AppState, TABS, PLACEHOLDERS, kindOf } from '../../src/lib/app.svelte.js';
import { toastState } from '../../src/lib/toast.svelte.js';
import { REMOTE, BUNDLED_UPDATED } from '../../src/lib/db.js';
import { store, SETTINGS_DEFAULTS } from '../../src/lib/storage.js';
import { PROC_KEY } from '../../src/lib/proc/engine.svelte.js';
import { loadIdx, rawDb, fakeFetch, art } from '../helpers/db.js';

const idx = loadIdx();
let clipText;

beforeEach(() => {
  localStorage.clear();
  clipText = '';
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => void (clipText = t) } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** AppState с уже загруженной базой (без сети). */
function ready(setup) {
  setup?.();
  const app = new AppState();
  app.idx = idx;
  return app;
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('константы', () => {
  it('вкладки и подсказки', () => {
    expect(TABS).toEqual(['laws', 'rules', 'fav', 'case']);
    for (const t of TABS) expect(PLACEHOLDERS[t]).toBeTruthy();
    expect(kindOf('rules')).toBe('rule');
  });
});

describe('начальное состояние', () => {
  it('настройки по умолчанию, пустые избранное и дело, экран загрузки', () => {
    const app = new AppState();
    expect(app.settings).toEqual(SETTINGS_DEFAULTS);
    expect(app.tab).toBe('laws');
    expect(app.sel).toBe(-1);
    expect(app.favs).toEqual([]);
    expect(app.caseList).toEqual([]);
    expect(app.list.blocks).toEqual([{ t: 'boot' }]);
    expect(app.status).toBe('Загрузка базы…');
    expect(app.spec).toBeNull();
    expect(app.engine).toBeTruthy(); // в браузере панель процесса встроена
    expect(app.hasDetail).toBe(false);
  });
  it('читает сохранённое: настройки, избранное, дело, журнал', () => {
    store.set('settings', { faction: 'fib', ref: 'short', lastCheck: 123 });
    store.set('favs', ['uk:12.8:1']);
    store.set('case', [{ key: 'uk:10.5:1', part: null }]);
    store.set('casemods', { recid: true });
    store.set('proclog', [{ start: 1 }, { start: 2 }]);
    const app = new AppState();
    expect(app.faction.id).toBe('fib');
    expect(app.favSet.has('uk:12.8:1')).toBe(true);
    expect(app.caseKeys.has('uk:10.5:1')).toBe(true);
    expect(app.caseMods).toEqual({ recid: true });
    expect(app.lastCheck).toBe(123);
    expect(app.journalCount).toBe(2);
  });
  it('с базой: главная, статус с числом статей, spec процесса', () => {
    const app = ready();
    expect(app.list.blocks.map((b) => b.t)).toContain('grid');
    expect(app.status).toMatch(/^1\s238 статей · база от \d\d\.\d\d\.\d{4}$/);
    expect(app.spec.ok).toBe(true);
    expect(app.dbInfo).toMatch(/^Orlando · Protocol-Data от /);
  });
  it('ошибка загрузки в статусе', () => {
    const app = ready();
    app.loadError = 'HTTP 500';
    expect(app.status).toBe('База не загружена');
  });
});

describe('вкладки и поиск', () => {
  it('setTab переключает и сбрасывает выбор; та же вкладка — ничего', () => {
    const app = ready();
    app.sel = 3;
    app.setTab('laws');
    expect(app.sel).toBe(3);
    app.setTab('rules');
    expect(app.tab).toBe('rules');
    expect(app.sel).toBe(-1);
    expect(app.list.blocks.filter((b) => b.t === 'grid')).toHaveLength(3);
  });
  it('setQuery: строки результата и выбор первой', () => {
    const app = ready();
    app.setQuery('ук 12.8');
    expect(app.q).toBe('ук 12.8');
    expect(app.sel).toBe(0);
    expect(app.res.mode).toBe('ref');
    expect(app.rows[0].item.key).toBe('uk:12.8:1');
    expect(app.currentItem().key).toBe('uk:12.8:1');
    app.setQuery('   ');
    expect(app.sel).toBe(-1);
  });
  it('в «Деле» ввод ведёт во вкладку «Законы»', () => {
    const app = ready();
    app.setTab('case');
    app.setQuery('угон');
    expect(app.tab).toBe('laws');
  });
  it('узкое окно: новый запрос закрывает статью', () => {
    const app = ready();
    app.openItem(art(idx, 'uk', '10.5'));
    app.setQuery('оружие');
    expect(app.open).toBeNull();
    expect(app.hasDetail).toBe(false);
  });
  it('широкое окно: первая статья открывается сразу, без записи в недавние', () => {
    const app = ready();
    app.wide = true;
    app.setQuery('ук 12.8');
    expect(app.open.key).toBe('uk:12.8:1');
    expect(app.recent).toEqual([]);
  });
  it('широкое окно: первым идёт памятка — открывается памятка, предупреждение правил пропускается', () => {
    const app = ready();
    app.wide = true;
    app.setQuery('арестовал 10.5 в кпз');
    expect(app.rows[0].aux).toBe(true);
    expect(app.memo).toBeTruthy();
    expect(app.memo.ctx.map((x) => x.key)).toEqual(['uk:10.5:1']);
  });
  it('clearQuery', () => {
    const app = ready();
    app.setQuery('угон');
    app.clearQuery();
    expect(app.q).toBe('');
    expect(app.sel).toBe(-1);
  });
  it('setDocFilter: фильтр по вкладке; запрос-название кодекса очищается', () => {
    const app = ready();
    app.setQuery('ук');
    expect(app.res.mode).toBe('doc');
    app.setDocFilter('uk');
    expect(app.docF).toEqual({ laws: 'uk', rules: null });
    expect(app.q).toBe('');
    expect(app.sel).toBe(-1);
    expect(app.list.blocks[0].t).toBe('toc');
    app.setDocFilter(null);
    expect(app.docF.laws).toBeNull();
  });
  it('фильтр с запросом — выбор первой строки', () => {
    const app = ready();
    app.setQuery('оружие');
    app.setDocFilter('uk');
    expect(app.sel).toBe(0);
    expect(app.rows[0].item.docId).toBe('uk');
  });
  it('searchEl: focusSearch фокусирует и выделяет', () => {
    const app = ready();
    const el = document.createElement('input');
    document.body.appendChild(el);
    el.value = 'abc';
    app.searchEl = el;
    app.focusSearch();
    expect(document.activeElement).toBe(el);
    expect(el.selectionStart).toBe(0);
    expect(el.selectionEnd).toBe(3);
    el.remove();
  });
});

describe('выбор и открытие', () => {
  it('setSel ограничивает индекс; без строк — ничего', async () => {
    const app = ready();
    app.setQuery('ук 12.8');
    await app.setSel(99);
    expect(app.sel).toBe(app.rows.length - 1);
    await app.setSel(-5);
    expect(app.sel).toBe(0);
    app.setQuery('zzzzqqq');
    await app.setSel(3);
    expect(app.sel).toBe(0);
  });
  it('setSel в широком окне показывает статью', async () => {
    const app = ready();
    app.wide = true;
    app.setQuery('оружие');
    const i = app.rows.findIndex((r, k) => k > 0 && r.type === 'item');
    await app.setSel(i);
    expect(app.open).toBe(app.rows[i].item);
  });
  it('setSel прокручивает к строке и раскрывает главу', async () => {
    const app = ready();
    app.setDocFilter('uk');
    const list = document.createElement('div');
    list.innerHTML = '<details><div data-i="5"></div></details>';
    const row = list.querySelector('[data-i="5"]');
    row.scrollIntoView = vi.fn();
    app.listEl = list;
    await app.setSel(5);
    expect(list.querySelector('details').open).toBe(true);
    expect(row.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
  });
  it('activate: плитка кодекса ставит фильтр, статья открывается и попадает в недавние', () => {
    const app = ready();
    const docRow = app.rows.findIndex((r) => r.type === 'doc' && r.docId === 'pk');
    app.activate(docRow);
    expect(app.docF.laws).toBe('pk');
    app.activate(0);
    expect(app.open.docId).toBe('pk');
    expect(app.sel).toBe(0);
    expect(app.recent[0]).toBe(app.open.key);
    expect(store.get('recent')).toEqual([app.open.key]);
    app.activate(9999); // нет строки — ничего
  });
  it('activate памятки открывает памятку', () => {
    const app = ready();
    app.setQuery('миранда');
    const i = app.rows.findIndex((r) => r.type === 'memo');
    app.activate(i);
    expect(app.memo.id).toBe(app.rows[i].memo.id);
    expect(app.open).toBeNull();
  });
  it('недавние: без повторов, не больше 30, отдельно по серверам', () => {
    const app = ready();
    const items = idx.items.filter((i) => i.docId === 'uk').slice(0, 35);
    for (const it of items) app.openItem(it);
    app.openItem(items[3]);
    expect(app.recent).toHaveLength(30);
    expect(app.recent[0]).toBe(items[3].key);
    expect(new Set(app.recent).size).toBe(30);
    app.settings.server = 'miami';
    expect(app.recentKey()).toBe('recent.miami');
    app.openItem(items[0]);
    expect(store.get('recent.miami')[0]).toBe(items[0].key);
  });
  it('часть из запроса «ук 12.8 ч.2» подсвечивается', () => {
    const app = ready();
    app.setQuery('ук 12.8 ч.2');
    app.activate(0);
    expect(app.openPart).toBe('2');
  });
  it('openKey / step / closeDetail', () => {
    const app = ready();
    app.openKey('uk:10.5:1', 'ч. 1');
    expect(app.open.key).toBe('uk:10.5:1');
    expect(app.openPart).toBe('ч. 1');
    const flat = idx.docs.get('uk').chapters.flatMap((c) => c.items);
    const k = flat.indexOf(app.open);
    app.step(1);
    expect(app.open).toBe(flat[k + 1]);
    expect(app.openPart).toBeNull();
    app.step(-1);
    expect(app.open).toBe(flat[k]);
    app.openItem(flat[0]);
    app.step(-1); // начало кодекса — остаёмся
    expect(app.open).toBe(flat[0]);
    app.openKey('nope:1:1');
    expect(app.open).toBe(flat[0]);
    app.closeDetail();
    expect(app.open).toBeNull();
    app.step(1); // ничего не открыто — ничего
    expect(app.open).toBeNull();
  });
  it('из памятки в статью и назад к памятке', () => {
    const app = ready();
    app.openMemoId('arrest');
    expect(app.memo.id).toBe('arrest');
    const memo = app.memo;
    app.openKey('pk:27:1', null, true);
    expect(app.open.key).toBe('pk:27:1');
    expect(app.memoBack).toBe(memo);
    app.closeDetail();
    expect(app.memo).toBe(memo);
    expect(app.open).toBeNull();
    app.closeDetail();
    expect(app.memo).toBeNull();
    app.openMemoId('nope');
    expect(app.memo).toBeNull();
  });
  it('reveal: правило открывается во вкладке «Правила», окно закрывается', () => {
    const app = ready();
    app.openTool('quiz');
    app.reveal(art(idx, 'pgo', '1.21'));
    expect(app.modal).toBeNull();
    expect(app.tab).toBe('rules');
    expect(app.open.key).toBe('pgo:1.21:1');
  });
  it('currentItem: открытая статья важнее выбранной строки; плитка — null', () => {
    const app = ready();
    app.sel = 0;
    expect(app.currentItem()).toBeNull();
    app.openItem(art(idx, 'uk', '10.5'));
    expect(app.currentItem().key).toBe('uk:10.5:1');
  });
});

describe('избранное и «Дело»', () => {
  it('toggleFav: добавляет и убирает, сохраняет, уведомляет', () => {
    const app = ready();
    const it = art(idx, 'uk', '12.8');
    app.toggleFav(it);
    expect(app.favs).toEqual(['uk:12.8:1']);
    expect(app.favSet.has(it.key)).toBe(true);
    expect(store.get('favs')).toEqual(['uk:12.8:1']);
    expect(toastState.text).toBe('Добавлено в избранное');
    app.toggleFav(it);
    expect(app.favs).toEqual([]);
    expect(store.get('favs')).toEqual([]);
    expect(toastState.text).toBe('Убрано из избранного');
    app.toggleFav(null);
    expect(app.favs).toEqual([]);
  });
  it('избранное во вкладке', () => {
    const app = ready();
    app.toggleFav(art(idx, 'uk', '12.8'));
    app.setTab('fav');
    expect(app.rows.map((r) => r.item.key)).toEqual(['uk:12.8:1']);
  });
  it('toggleCase: с частью, ссылка в уведомлении', () => {
    const app = ready();
    const it = art(idx, 'uk', '12.8');
    app.toggleCase(it, 'ч. 3');
    expect(app.caseList).toEqual([{ key: 'uk:12.8:1', part: 'ч. 3' }]);
    expect(store.get('case')).toEqual(app.caseList);
    expect(toastState.text).toBe('В деле: ч. 3 ст. 12.8 УК');
    app.toggleCase(it);
    expect(app.caseList).toEqual([]);
    expect(toastState.text).toBe('Убрано из дела');
    app.toggleCase(null);
  });
  it('addAllToCase: только новые и существующие', () => {
    const app = ready();
    app.toggleCase(art(idx, 'uk', '10.5'));
    app.addAllToCase(['uk:10.5:1', 'uk:12.8:1', 'gone:1:1']);
    expect(app.caseList.map((c) => c.key)).toEqual(['uk:10.5:1', 'uk:12.8:1']);
    expect(toastState.text).toBe('В деле: +1');
    app.addAllToCase(['uk:12.8:1']);
    expect(toastState.text).toBe('Уже в деле');
    expect(store.get('case')).toHaveLength(2);
  });
  it('модификаторы дела, строка и полный текст, очистка', () => {
    const app = ready();
    app.toggleCase(art(idx, 'uk', '10.5'));
    app.toggleCase(art(idx, 'uk', '12.8'), 'ч. 3');
    app.setCaseMod('stage:attempt:0');
    app.setCaseMod('aggr:recid:');
    expect(store.get('case')[0].stage).toBe('attempt');
    expect(store.get('casemods')).toEqual({ recid: true });
    expect(app.caseLine()).toBe('ст. 10.5 УК (покушение, ч. 2 ст. 3.1 УК), ч. 3 ст. 12.8 УК');
    const full = app.caseFullText().split('\n');
    expect(full[0]).toMatch(/^ст\. 10\.5 УК \(покушение, ч\. 2 ст\. 3\.1 УК\) — Неправомерное завладение .+ \| 3 года лишения свободы/);
    expect(full.at(-1)).toMatch(/^Итого: Срок: 4 года поглощением.*Отягчающие: рецидив/);
    app.clearCase();
    expect(app.caseList).toEqual([]);
    expect(app.caseMods).toEqual({});
    expect(store.get('case')).toEqual([]);
    expect(store.get('casemods')).toEqual({});
  });
  it('формат ссылки из настроек', () => {
    const app = ready();
    app.settings.ref = 'doc-num';
    expect(app.ref(art(idx, 'uk', '12.8'), 'ч. 2')).toBe('УК ст. 12.8 ч. 2');
  });
});

describe('копирование', () => {
  it('copyRef и copyFull — в буфер, с уведомлением', async () => {
    const app = ready();
    const it = art(idx, 'uk', '12.8');
    app.copyRef(it, 'ч. 1');
    await flush();
    expect(clipText).toBe('ч. 1 ст. 12.8 УК');
    expect(toastState.text).toBe('Скопировано: ч. 1 ст. 12.8 УК');
    app.copyFull(it);
    await flush();
    expect(clipText.split('\n')[0]).toBe('ст. 12.8 УК — Незаконный оборот оружия или спец. средств.');
    expect(toastState.text).toBe('Скопировано: полный текст');
  });
  it('без доступа к буферу — запасной путь через execCommand', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('denied'); } } });
    document.execCommand = vi.fn(() => true);
    const app = ready();
    app.copyRef(art(idx, 'uk', '12.8'));
    await flush();
    expect(document.execCommand).toHaveBeenCalledWith('copy');
    expect(toastState.text).toBe('Скопировано: ст. 12.8 УК');
    expect(document.querySelector('textarea')).toBeNull();
  });
});

describe('окна', () => {
  it('openModal / openTool / closeModal / openProfile', () => {
    const app = ready();
    app.openModal('help');
    expect(app.modal).toBe('help');
    app.openTool('rp');
    expect(app.tool).toEqual({ kind: 'rp', title: 'Отыгровки' });
    expect(app.modal).toBe('tool');
    app.closeModal();
    expect(app.modal).toBeNull();
    app.openProfile();
    expect(app.modal).toBe('settings');
    expect(app.flashProfile).toBe(1);
  });
  it('журнал: счётчик обновляется при открытии и закрытии', () => {
    const app = ready();
    store.set('proclog', [{ start: 1 }]);
    app.openTool('journal');
    expect(app.journalCount).toBe(1);
    store.set('proclog', []);
    app.closeModal();
    expect(app.journalCount).toBe(0);
  });
  it('«Что изменилось» отмечает изменения просмотренными', () => {
    const app = ready();
    app.changes = { at: Date.now(), changed: [{ key: 'uk:12.8:1' }], added: [], removed: [], seen: false };
    expect(app.changesRec).toBe(app.changes);
    app.openTool('changes');
    expect(app.changes.seen).toBe(true);
    expect(store.get('dbchanges.orlando').seen).toBe(true);
    const prev = app.changes;
    app.markChangesSeen(); // повторно — без изменений
    expect(app.changes).toBe(prev);
  });
  it('старая запись изменений не показывается', () => {
    const app = ready();
    app.changes = { at: Date.now() - 30 * 864e5, changed: [], added: [], removed: [] };
    expect(app.changesRec).toBeNull();
  });
  it('призрак и закрепление в браузере', async () => {
    const app = ready();
    app.toggleGhost();
    expect(app.ghost).toBe(true);
    await app.togglePinned();
    expect(app.settings.pinned).toBe(false);
    expect(toastState.text).toBe('Обычное окно');
    expect(await app.registerHotkeys(true)).toBe(true);
    await app.checkAppUpdate(true);
    expect(toastState.text).toMatch(/только в установленном/);
  });
  it('setFaction', () => {
    const app = ready();
    app.setFaction('lspd');
    expect(app.settings.faction).toBe('lspd');
    expect(app.faction.short).toBe('LSPD');
    expect(toastState.text).toBe('Профиль: Полиция (LSPD)');
    app.setFaction(null);
    expect(app.settings.faction).toBe('');
    expect(app.faction).toBeNull();
    expect(toastState.text).toBe('Без профиля — все памятки');
  });
});

describe('процесс задержания (браузер)', () => {
  it('procStart / procKey ведут встроенный движок; завершение обновляет счётчик журнала', () => {
    vi.useFakeTimers();
    const app = ready();
    app.procStart('detain');
    expect(app.engine.active).toBe(true);
    expect(app.procOn).toBe(true);
    app.procStart('detain');
    expect(toastState.text).toBe('Процесс уже идёт — панель сверху');
    app.procKey('detain');
    expect(app.engine.view.doneN).toBe(1);
    app.procStart('arrest');
    expect(app.engine.view.stage).toBe('arrest');
    app.procKey('arrest');
    expect(app.engine.view.doneN).toBe(1);
    expect(localStorage.getItem(PROC_KEY)).not.toBeNull();
    app.engine.stop();
    expect(app.procOn).toBe(false);
    expect(app.journalCount).toBe(1);
  });
});

describe('загрузка и сервер', { timeout: 30_000 }, () => {
  const { laws, rules } = rawDb();
  const fetchOrlando = (extra = {}) => fakeFetch({ 'data/orlando.json': laws, 'data/rules.json': rules, ...extra });

  it('load: база, недавние из хранилища, дата встроенной базы', async () => {
    vi.stubGlobal('fetch', fetchOrlando());
    store.set('recent', ['uk:12.8:1']);
    const app = new AppState();
    await app.load();
    expect(app.idx.items.length).toBe(idx.items.length);
    expect(app.recent).toEqual(['uk:12.8:1']);
    expect(app.meta.orlando).toBe(BUNDLED_UPDATED);
    expect(app.loadError).toBe('');
  });

  it('load: ошибка Orlando — сообщение и исключение', async () => {
    vi.stubGlobal('fetch', fakeFetch({}));
    const app = new AppState();
    await expect(app.load()).rejects.toThrow('HTTP 404');
    expect(app.loadError).toBe('HTTP 404');
    expect(app.status).toBe('База не загружена');
  });

  it('setServer: неизвестный или тот же — ничего', async () => {
    const app = ready();
    await app.setServer('zzz');
    await app.setServer('orlando');
    expect(app.idx).toBe(idx);
  });

  it('setServer: скачивает базу другого сервера и сбрасывает экран', async () => {
    vi.stubGlobal('fetch', fetchOrlando({ [REMOTE + 'manifest.json']: { updated: '2026-12-01T00:00:00Z' }, [REMOTE + 'data/miami.json']: laws }));
    const app = ready();
    app.setQuery('угон');
    app.setDocFilter('uk');
    app.openItem(art(idx, 'uk', '10.5'));
    await app.setServer('miami');
    expect(app.settings.server).toBe('miami');
    expect(app.idx.server).toBe('miami');
    expect(app.q).toBe('');
    expect(app.open).toBeNull();
    expect(app.docF).toEqual({ laws: null, rules: null });
    expect(app.meta.miami).toBe('2026-12-01T00:00:00Z');
    expect(toastState.text).toBe('Сервер: Miami');
    expect(app.dbInfo).toMatch(/^Miami · Protocol-Data/);
  });

  it('setServer: не скачалось — возврат на Orlando', async () => {
    vi.stubGlobal('fetch', fetchOrlando());
    const app = ready();
    await app.setServer('miami');
    expect(app.settings.server).toBe('orlando');
    expect(app.idx.server).toBe('orlando');
    expect(toastState.text).toBe('Сервер: Orlando');
  });
});

describe('обновление базы', { timeout: 30_000 }, () => {
  const { laws, rules } = rawDb();
  const remote = (updated) => fakeFetch({ [REMOTE + 'manifest.json']: { updated }, [REMOTE + 'data/orlando.json']: laws, [REMOTE + 'data/rules.json']: rules });

  it('актуальна — сообщает только при ручной проверке, время проверки сохраняется', async () => {
    vi.stubGlobal('fetch', remote('2000-01-01'));
    const app = ready();
    toastState.text = '';
    await app.checkUpdates(false);
    expect(toastState.text).toBe('');
    expect(app.lastCheck).toBeGreaterThan(0);
    expect(app.settings.lastCheck).toBe(app.lastCheck);
    await app.checkUpdates(true);
    expect(toastState.text).toBe('База актуальна');
    expect(app.checking).toBe(false);
  });

  it('новее — меняет индекс, открытая статья переводится на новый объект', async () => {
    vi.stubGlobal('fetch', remote('2099-01-01T00:00:00Z'));
    const app = ready();
    app.openItem(art(idx, 'uk', '12.8'));
    await app.checkUpdates(false);
    expect(app.idx).not.toBe(idx);
    expect(app.open).toBe(app.idx.byKey.get('uk:12.8:1'));
    expect(app.meta.orlando).toBe('2099-01-01T00:00:00Z');
    expect(store.get('dbmeta').orlando).toBe('2099-01-01T00:00:00Z');
    expect(toastState.text).toMatch(/^База обновлена до /);
  });

  it('импорт с форума заменяется только после второго нажатия «Проверить»', async () => {
    vi.stubGlobal('fetch', remote('2099-01-01T00:00:00Z'));
    const app = ready();
    app.custom.orlando = true;
    await app.checkUpdates(false);
    expect(app.idx).toBe(idx);
    expect(app.statusExtra).toBe(' · есть обновление Protocol-Data');
    await app.checkUpdates(true);
    expect(app.idx).toBe(idx);
    expect(toastState.text).toMatch(/Нажми «Проверить» ещё раз/);
    await app.checkUpdates(true);
    expect(app.idx).not.toBe(idx);
    expect(app.custom.orlando).toBeUndefined();
    expect(app.statusExtra).toBe('');
  });

  it('ошибка сети — сообщение только при ручной проверке', async () => {
    vi.stubGlobal('fetch', fakeFetch({}));
    const app = ready();
    await app.checkUpdates(true);
    expect(toastState.text).toBe('Обновление не удалось: HTTP 404');
    expect(app.checking).toBe(false);
  });

  it('importForum: плохой файл — ошибка; хороший — база с пометкой импорта', async () => {
    vi.stubGlobal('fetch', fakeFetch({ 'data/rules.json': rules }));
    const app = ready();
    await app.importForum('не json');
    expect(toastState.text).toMatch(/^Импорт не удался: /);
    await app.importForum('{"a":{}}');
    expect(toastState.text).toBe('Импорт не удался: в файле нет документов');

    const forum = { uk: laws.uk, pk: laws.pk };
    await app.importForum(JSON.stringify(forum));
    expect(toastState.text).toMatch(/^Импортировано: 2 документов, \d+ статей$/);
    expect(app.custom.orlando).toBe(true);
    expect(store.get('dbcustom')).toEqual({ orlando: true });
    expect([...app.idx.docs.values()].filter((d) => d.kind === 'law').map((d) => d.id)).toEqual(['uk', 'pk']);
    expect(app.dbInfo).toMatch(/импорт с форума/);
  });
});

