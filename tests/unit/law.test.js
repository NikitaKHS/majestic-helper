import { describe, it, expect } from 'vitest';
import {
  kpzPerStar, sumCap, procBits, richText, docFlat, sortedDocs, docFilterFn, docFilterName, relatedRules,
  refItem, splitRefs, filterByQuery, govMarks,
} from '../../src/lib/law.js';
import { buildIndex } from '../../src/lib/db.js';
import { loadIdx, art } from '../helpers/db.js';

const idx = loadIdx();

// маленькая база для крайних случаев
const tiny = (extraRules = {}) =>
  buildIndex(
    {
      uk: { title: 'Уголовный кодекс', short: 'УК', parts: [{ chapters: [{ title: 'Гл. 1', articles: [
        { num: '1.1', title: 'Первая ★★', parts: [{ n: 'Наказание', t: '2 года лишения свободы' }] },
        { num: '1.2', title: 'Вторая', parts: [{ n: 'ч. 1', t: 'Текст' }] },
      ] }] }] },
    },
    extraRules,
    'orlando',
  );

describe('kpzPerStar / sumCap', () => {
  it('берёт минуты КПЗ из ПГО 1.21', () => {
    const k = kpzPerStar(idx);
    expect(k.min).toBe(10);
    expect(k.it.key).toBe('pgo:1.21:1');
  });
  it('кэширует результат на индекс', () => {
    expect(kpzPerStar(idx)).toBe(kpzPerStar(idx));
  });
  it('предел сложения сроков из УК 5.2', () => {
    expect(sumCap(idx)).toEqual({ years: 10, part: 'ч. 6' });
  });
  it('нет нужных пунктов — null', () => {
    const t = tiny();
    expect(kpzPerStar(t)).toBeNull();
    expect(sumCap(t)).toBeNull();
  });
});

describe('procBits / richText', () => {
  it('УК 10.5 (3★, 3 года): КПЗ 30 мин и боло 3', () => {
    const b = procBits(idx, art(idx, 'uk', '10.5'));
    expect(b.map(richText)).toEqual(['КПЗ до 30 мин (ПГО 1.21)', 'боло 3 ур. (ПК 27)']);
  });
  it('звёзды больше 5 ограничиваются 5', () => {
    const it2 = { ...art(idx, 'uk', '10.5'), stars: 7 };
    expect(richText(procBits(idx, it2)[0])).toBe('КПЗ до 50 мин (ПГО 1.21)');
  });
  it('не преступление и правило — пусто', () => {
    expect(procBits(idx, art(idx, 'dk', '16'))).toEqual([]);
    expect(procBits(idx, art(idx, 'pgo', '1.21'))).toEqual([]);
  });
  it('без правила КПЗ — только боло', () => {
    const t = tiny();
    const b = procBits(t, t.items[0]);
    expect(b.map(richText)).toEqual(['боло 2 ур. (ПК 27)']);
  });
  it('richText склеивает кусочки', () => {
    expect(richText(['a ', { b: 'b' }, ' ', { small: 'c' }, {}])).toBe('a b c');
  });
});

describe('docFlat', () => {
  it('статьи документа подряд, в порядке глав', () => {
    const flat = docFlat(idx, 'uk');
    expect(flat.length).toBe(idx.docs.get('uk').count);
    expect(flat.every((i) => i.docId === 'uk')).toBe(true);
    expect(docFlat(idx, 'uk')).toBe(flat);
  });
  it('неизвестный документ — пусто', () => expect(docFlat(idx, 'nope')).toEqual([]));
});

describe('sortedDocs', () => {
  it('без фракции — порядок DOC_PRIORITY', () => {
    expect(sortedDocs(idx, 'law', null).slice(0, 8).map((d) => d.id)).toEqual(['uk', 'ak', 'dk', 'pk', 'konst', 'gk', 'tk', 'ek']);
  });
  it('FIB — сначала кодексы фракции', () => {
    expect(sortedDocs(idx, 'law', 'fib').slice(0, 7).map((d) => d.id)).toEqual(
      ['federa_rassle_byuro', 'uk', 'pk', 'operat_rozysk', 'protiv_terror', 'gosuda_tayne', 'sistem_ordero'],
    );
  });
  it('только документы своего вида', () => {
    expect(sortedDocs(idx, 'law', null).every((d) => d.kind === 'law')).toBe(true);
    expect(sortedDocs(idx, 'rule', null).every((d) => d.kind === 'rule')).toBe(true);
  });
  it('правила — по категориям: гос, крайм, общие', () => {
    const ids = sortedDocs(idx, 'rule', null).map((d) => d.id);
    expect(ids.slice(0, 2)).toEqual(['pgo', 'voenno_polozh']);
    expect(ids.indexOf('krimin_organi')).toBeLessThan(ids.indexOf('osnovn_proekt'));
    expect(ids).toHaveLength(idx.docs.size - sortedDocs(idx, 'law', null).length);
  });
});

describe('docFilterFn / docFilterName', () => {
  const uk = art(idx, 'uk', '12.8'), pgo = art(idx, 'pgo', '1.21'), ko = idx.items.find((i) => i.docId === 'krimin_organi');
  it('пустой фильтр пропускает всё', () => {
    expect(docFilterFn(null)(uk)).toBe(true);
    expect(docFilterFn('')(pgo)).toBe(true);
  });
  it('id документа', () => {
    const f = docFilterFn('uk');
    expect(f(uk)).toBe(true);
    expect(f(pgo)).toBe(false);
  });
  it('категория правил', () => {
    const f = docFilterFn('cat:gov');
    expect(f(pgo)).toBe(true);
    expect(f(ko)).toBe(false);
    expect(docFilterFn('cat:crime')(ko)).toBe(true);
  });
  it('имена фильтров', () => {
    expect(docFilterName(idx, 'uk')).toBe('УК');
    expect(docFilterName(idx, 'cat:gov')).toBe('Для госструктур');
    expect(docFilterName(idx, 'cat:zzz')).toBe('cat:zzz');
    expect(docFilterName(idx, 'zzz')).toBe('zzz');
  });
});

describe('relatedRules', () => {
  it('короткий или пустой запрос — пусто', () => {
    expect(relatedRules(idx, '')).toEqual([]);
    expect(relatedRules(idx, ' кп ')).toEqual([]);
  });
  it('по ситуации находит правила ПГО, не больше трёх, гос — первыми', () => {
    const r = relatedRules(idx, 'задержал сотрудника и посадил в кпз');
    expect(r.length).toBeGreaterThan(0);
    expect(r.length).toBeLessThanOrEqual(3);
    expect(r.every((it) => it.kind === 'rule')).toBe(true);
    expect(r[0].docId).toBe('pgo');
    expect(r.map((i) => i.key)).toContain('pgo:1.21:1');
  });
  it('ссылка на статью — не ситуация', () => {
    expect(relatedRules(idx, 'пго 1.21')).toEqual([]);
  });
});

describe('refItem / splitRefs', () => {
  it('«ПК 17 ч.4» → статья и часть', () => {
    const r = refItem(idx, 'ПК 17 ч.4');
    expect(r.it.key).toBe('pk:17:1');
    expect(r.part).toBe('4');
  });
  it('без части', () => {
    expect(refItem(idx, 'ПГО 1.21')).toMatchObject({ part: '' });
    expect(refItem(idx, 'ПГО 1.21').it.key).toBe('pgo:1.21:1');
  });
  it('неизвестная или пустая ссылка — null', () => {
    expect(refItem(idx, 'ЖЖ 1')).toBeNull();
    expect(refItem(idx, '')).toBeNull();
    expect(refItem(idx, undefined)).toBeNull();
  });
  it('splitRefs разбивает по « · » и оставляет метку для ненайденных', () => {
    const r = splitRefs(idx, 'ПК 15 ч.1 · ПК 20 · ЖЖ 1');
    expect(r.map((x) => x.label)).toEqual(['ПК 15 ч.1', 'ПК 20', 'ЖЖ 1']);
    expect(r[0].it.key).toBe('pk:15:1');
    expect(r[0].part).toBe('1');
    expect(r[1].it.key).toBe('pk:20:1');
    expect(r[2].it).toBeUndefined();
    expect(splitRefs(idx, '')).toEqual([]);
    expect(splitRefs(idx, null)).toEqual([]);
  });
});

describe('filterByQuery', () => {
  const list = [art(idx, 'uk', '12.8'), art(idx, 'uk', '10.5'), art(idx, 'pgo', '1.21')];
  it('по тексту', () => expect(filterByQuery(list, 'оружия').map((i) => i.key)).toEqual(['uk:12.8:1']));
  it('по номеру и документу', () => {
    expect(filterByQuery(list, '10.5').map((i) => i.key)).toEqual(['uk:10.5:1']);
    expect(filterByQuery(list, 'пго').map((i) => i.key)).toEqual(['pgo:1.21:1']);
  });
  it('регистр и пробелы не важны', () => expect(filterByQuery(list, '  ОРУЖИЯ ')).toHaveLength(1));
  it('пустой запрос — всё', () => expect(filterByQuery(list, '')).toHaveLength(3));
});

describe('govMarks', () => {
  it('против гос / госслужащий / дорожное', () => {
    expect(govMarks({ gov: 'target' }).map((m) => m.cls)).toEqual(['gb-t']);
    expect(govMarks({ gov: 'subj' })[0]).toMatchObject({ cls: 'gb-s', short: 'ГОС' });
    expect(govMarks({ docId: 'dk' }).map((m) => m.icon)).toEqual(['car']);
    expect(govMarks({ gov: null, docId: 'uk' })).toEqual([]);
  });
  it('на реальной базе есть статьи обоих видов', () => {
    expect(idx.items.some((i) => govMarks(i).some((m) => m.cls === 'gb-t'))).toBe(true);
    expect(idx.items.some((i) => govMarks(i).some((m) => m.cls === 'gb-s'))).toBe(true);
    expect(govMarks(art(idx, 'ak', '5.9'))[0].full).toBe('против гос');
  });
});
