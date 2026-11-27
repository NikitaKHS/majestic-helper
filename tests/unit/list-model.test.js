import { describe, it, expect } from 'vitest';
import { buildList, kindOfTab, MAX_ROWS } from '../../src/lib/list-model.js';
import { loadIdx } from '../helpers/db.js';

const idx = loadIdx();
const base = { idx, tab: 'laws', q: '', docF: null, faction: null, recent: [], favs: [], caseList: [], refMode: 'num-doc' };
const build = (o = {}) => buildList({ ...base, ...o });
const types = (r) => r.blocks.map((b) => b.t);
const keysOf = (r) => r.blocks.filter((b) => b.t === 'row').map((b) => b.item.key);

/** Каждая строка блока ссылается на строку rows с тем же объектом. */
function checkRowLinks(r) {
  const seen = new Set();
  const visit = (i, item) => {
    expect(r.rows[i]).toBeDefined();
    if (item) expect(r.rows[i].item).toBe(item);
    seen.add(i);
  };
  for (const b of r.blocks) {
    if (b.t === 'row' || b.t === 'caseRow' || b.t === 'rc') visit(b.i, b.t === 'rc' ? b.c.item : b.item);
    if (b.t === 'memo') visit(b.i);
    if (b.t === 'grid') for (const t of b.tiles) { visit(t.i); expect(r.rows[t.i]).toEqual({ type: 'doc', docId: t.doc.id }); }
    if (b.t === 'toc') for (const ch of b.chapters) for (const row of ch.rows) visit(row.i, row.item);
  }
  expect(seen.size).toBe(r.rows.length);
}

describe('kindOfTab', () => {
  it('правила → rule, остальное → law', () => {
    expect(kindOfTab('rules')).toBe('rule');
    expect(kindOfTab('laws')).toBe('law');
    expect(kindOfTab('fav')).toBe('law');
  });
});

describe('без базы', () => {
  it('блок загрузки', () => {
    const r = build({ idx: null });
    expect(r.blocks).toEqual([{ t: 'boot' }]);
    expect(r.rows).toEqual([]);
    expect(r.res).toBeNull();
  });
});

describe('главная', () => {
  it('законы без профиля: баннеры, выбор фракции, памятки, инструменты, сетка кодексов', () => {
    const r = build();
    expect(types(r)).toEqual(['banners', 'facPick', 'memoStrip', 'toolsStrip', 'grid']);
    const grid = r.blocks.at(-1);
    expect(grid.title).toBe('Кодексы и законы');
    expect(grid.isRules).toBe(false);
    expect(grid.tiles[0].doc.id).toBe('uk');
    expect(r.rows.every((x) => x.type === 'doc')).toBe(true);
    expect(r.meta).toBeNull();
    checkRowLinks(r);
  });
  it('с профилем — без выбора фракции, кодексы фракции первыми', () => {
    const r = build({ faction: 'fib' });
    expect(types(r)).not.toContain('facPick');
    expect(r.blocks.at(-1).tiles[0].doc.id).toBe('federa_rassle_byuro');
  });
  it('«без профиля» (пустая строка) тоже не спрашивает фракцию', () => {
    expect(types(build({ faction: '' }))).not.toContain('facPick');
  });
  it('недавние — только своего вида, не больше 4, ненайденные пропускаются', () => {
    const r = build({ recent: ['uk:12.8:1', 'pgo:1.21:1', 'x:1:1', 'uk:10.5:1', 'uk:5.2:1', 'pk:17:1', 'dk:16:1'] });
    expect(r.blocks.find((b) => b.t === 'sect').text).toBe('Недавние');
    expect(keysOf(r)).toEqual(['uk:12.8:1', 'uk:10.5:1', 'uk:5.2:1', 'pk:17:1']);
    expect(r.blocks.find((b) => b.t === 'row').opts).toEqual({ noSnip: true, noPen: true });
    checkRowLinks(r);
  });
  it('правила: три категории, без памяток', () => {
    const r = build({ tab: 'rules', recent: ['pgo:1.21:1', 'uk:12.8:1'] });
    expect(types(r)).toEqual(['banners', 'sect', 'row', 'grid', 'grid', 'grid']);
    expect(keysOf(r)).toEqual(['pgo:1.21:1']);
    expect(r.blocks.filter((b) => b.t === 'grid').map((b) => b.title)).toEqual(['Для госструктур', 'Криминал и мероприятия', 'Общие правила проекта']);
    expect(r.blocks.find((b) => b.t === 'grid').isRules).toBe(true);
    checkRowLinks(r);
  });
  it('категория правил: одна сетка, без баннеров и недавних', () => {
    const r = build({ tab: 'rules', docF: 'cat:gov', recent: ['pgo:1.21:1'] });
    expect(types(r)).toEqual(['grid']);
    expect(r.blocks[0].tiles.map((t) => t.doc.id)).toEqual(['pgo', 'voenno_polozh']);
  });
});

describe('оглавление документа', () => {
  it('УК: все статьи по главам', () => {
    const r = build({ docF: 'uk' });
    expect(types(r)).toEqual(['toc']);
    const toc = r.blocks[0];
    expect(toc.doc.id).toBe('uk');
    expect(toc.hint).toBe('');
    expect(toc.single).toBe(false);
    expect(r.rows).toHaveLength(idx.docs.get('uk').count);
    checkRowLinks(r);
  });
  it('маленький документ раскрыт сразу', () => {
    const r = build({ docF: 'sistem_ordero' });
    expect(r.blocks[0].single).toBe(true);
    expect(r.rows).toHaveLength(8);
  });
  it('запрос-название кодекса показывает оглавление с подсказкой', () => {
    const r = build({ q: 'ук' });
    expect(r.res.mode).toBe('doc');
    expect(types(r)).toEqual(['toc']);
    expect(r.blocks[0].hint).toBe('Enter — выбрать фильтр');
  });
  it('документ другой вкладки', () => {
    const r = build({ q: 'пго' });
    expect(r.blocks).toEqual([{ t: 'empty', kind: 'otherTab', title: idx.docs.get('pgo').title, tab: 'Правила' }]);
    const r2 = build({ q: 'ук', tab: 'rules' });
    expect(r2.blocks[0]).toMatchObject({ t: 'empty', kind: 'otherTab', tab: 'Законы' });
  });
});

describe('поиск', () => {
  it('ссылка на статью: заголовок «Статья …», meta', () => {
    const r = build({ q: 'ук 12.8' });
    expect(r.res.mode).toBe('ref');
    expect(r.blocks[0]).toEqual({ t: 'sect', text: 'Статья 12.8 · УК' });
    expect(keysOf(r)[0]).toBe('uk:12.8:1');
    expect(types(r)).not.toContain('analysis');
    expect(r.meta.count).toBe(r.res.items.length);
    expect(r.meta.ms).toBeGreaterThanOrEqual(0);
    checkRowLinks(r);
  });
  it('в выбранном документе пусто — расширяет до всех и пишет об этом', () => {
    const r = build({ q: 'ук 12.8', docF: 'sistem_ordero' });
    expect(r.blocks[0]).toEqual({ t: 'note', kind: 'widened', text: 'ЗСОШ' });
    expect(keysOf(r)[0]).toBe('uk:12.8:1');
  });
  it('фильтр по документу ограничивает выдачу', () => {
    const r = build({ q: 'оружие', docF: 'uk' });
    expect(keysOf(r).every((k) => k.startsWith('uk:'))).toBe(true);
    expect(keysOf(r).length).toBeGreaterThan(0);
  });
  it('ничего не найдено', () => {
    const r = build({ q: 'zzzzqqq' });
    expect(r.blocks).toEqual([{ t: 'empty', kind: 'nothing' }]);
    expect(r.rows).toEqual([]);
  });
  it('исправление раскладки', () => {
    const r = build({ q: 'ghtdsitybt' });
    expect(r.blocks[0]).toEqual({ t: 'note', kind: 'layout', text: 'превышение' });
  });
  it('больше MAX_ROWS — блок «ещё»', () => {
    const r = build({ q: 'угон' });
    expect(r.res.items.length).toBeGreaterThan(MAX_ROWS);
    expect(keysOf(r)).toHaveLength(MAX_ROWS);
    expect(r.blocks.at(-1)).toEqual({ t: 'more', n: r.res.items.length - MAX_ROWS });
    checkRowLinks(r);
  });
  it('ситуация: разбор, понятия, правила по теме после первых статей', () => {
    const r = build({ q: 'угнал машину и стрелял' });
    expect(r.res.mode).toBe('situation');
    const t = types(r);
    expect(t[0]).toBe('analysis');
    expect(t).toContain('sit');
    const sect = r.blocks.findIndex((b) => b.t === 'sect' && b.text === 'Правила по теме');
    expect(sect).toBeGreaterThan(0);
    // правила вставлены после 5 статей
    expect(r.blocks.slice(0, sect).filter((b) => b.t === 'row')).toHaveLength(5);
    expect(r.blocks[sect + 1].item.kind).toBe('rule');
    expect(r.blocks[sect + 1].opts).toEqual({ noSnip: true });
    checkRowLinks(r);
  });
  it('контекст: «Из запроса», сверка с правилами и памятки', () => {
    const r = build({ q: 'арестовал 10.5 в кпз' });
    expect(r.res.mode).toBe('context');
    const t = types(r);
    expect(t[0]).toBe('rc');
    expect(t).toContain('memo');
    expect(r.blocks.find((b) => b.t === 'sect').text).toBe('Из запроса');
    const rc = r.blocks[0];
    expect(r.rows[rc.i]).toMatchObject({ type: 'item', aux: true });
    expect(rc.c.item.docId).toBe('pgo');
    const memo = r.blocks.find((b) => b.t === 'memo');
    expect(r.rows[memo.i].type).toBe('memo');
    expect(memo.ctx.map((x) => x.key)).toEqual(['uk:10.5:1']);
    checkRowLinks(r);
  });
  it('памятки и разбор — только во вкладке «Законы»', () => {
    const laws = build({ q: 'миранда' });
    expect(types(laws)).toEqual(expect.arrayContaining(['memo', 'analysis']));
    const rules = build({ q: 'миранда', tab: 'rules' });
    expect(types(rules)).not.toContain('memo');
    expect(types(rules)).not.toContain('analysis');
  });
  it('во вкладке «Правила» — только правила', () => {
    const r = build({ q: 'кпз', tab: 'rules' });
    expect(r.blocks.filter((b) => b.t === 'row').every((b) => b.item.kind === 'rule')).toBe(true);
  });
  it('пробелы вокруг запроса не считаются запросом', () => {
    expect(types(build({ q: '   ' }))).toEqual(types(build()));
  });
  it('строки поиска несут термы и «почему»', () => {
    const r = build({ q: 'оружие' });
    const row = r.blocks.find((b) => b.t === 'row');
    expect(row.opts.terms).toBe(r.res.terms);
    expect(row.opts).toHaveProperty('forceSnip', true);
  });
});

describe('избранное', () => {
  it('пусто', () => expect(build({ tab: 'fav' }).blocks).toEqual([{ t: 'empty', kind: 'fav' }]));
  it('статьи в порядке добавления, удалённые из базы пропускаются, есть кнопка «убрать»', () => {
    const r = build({ tab: 'fav', favs: ['uk:12.8:1', 'gone:1:1', 'uk:10.5:1'] });
    expect(keysOf(r)).toEqual(['uk:12.8:1', 'uk:10.5:1']);
    expect(r.blocks[0].opts).toEqual({ noSnip: true, rm: true });
    checkRowLinks(r);
  });
  it('фильтр по строке поиска', () => {
    expect(keysOf(build({ tab: 'fav', favs: ['uk:12.8:1', 'uk:10.5:1'], q: 'оруж' }))).toEqual(['uk:12.8:1']);
    expect(build({ tab: 'fav', favs: ['uk:12.8:1'], q: 'zzz' }).blocks).toEqual([{ t: 'empty', kind: 'fav' }]);
  });
});

describe('«Дело»', () => {
  it('пусто', () => expect(build({ tab: 'case' }).blocks).toEqual([{ t: 'empty', kind: 'case' }]));
  it('итог и строки дела с частью', () => {
    const r = build({ tab: 'case', caseList: [{ key: 'uk:10.5:1' }, { key: 'gone' }, { key: 'uk:12.8:1', part: 'ч. 3' }] });
    expect(types(r)).toEqual(['caseSum', 'caseRow', 'caseRow']);
    expect(r.blocks[0].items).toHaveLength(2);
    expect(r.blocks[2].c.k).toBe(2);
    expect(r.rows[r.blocks[2].i].part).toBe('ч. 3');
    checkRowLinks(r);
  });
  it('только удалённые статьи — пусто', () => {
    expect(build({ tab: 'case', caseList: [{ key: 'gone' }] }).blocks).toEqual([{ t: 'empty', kind: 'case' }]);
  });
});
