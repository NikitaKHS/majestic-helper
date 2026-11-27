import { describe, it, expect } from 'vitest';
import {
  CASE_STAGES, CASE_ROLES, CASE_AGGR, ukPartRef, stageFactor, aggrRef, caseRef, caseItems, applyCaseMod, caseTotals,
} from '../../src/lib/case.js';
import { richText } from '../../src/lib/law.js';
import { buildIndex } from '../../src/lib/db.js';
import { loadIdx, art } from '../helpers/db.js';

const idx = loadIdx();
const sp = (s) => s.replace(/\s/g, ' '); // toLocaleString ставит неразрывные пробелы
// база без УК 3.1 / 3.4 / 5.2 / 5.2.1 / 5.4 и без ПГО 1.21: значения по умолчанию
const bare = buildIndex(
  { uk: { title: 'УК', short: 'УК', parts: [{ chapters: [{ title: '', articles: [
    { num: '9.9', title: 'Кража ★★', parts: [{ n: 'Наказание', t: '4 года лишения свободы' }] },
    { num: '9.8', title: 'Мелочь', parts: [{ n: 'Наказание', t: '1 год лишения свободы' }] },
  ] }] }] } },
  {},
  'orlando',
);

describe('справочники', () => {
  it('стадии, роли и отягчающие', () => {
    expect(Object.keys(CASE_STAGES)).toEqual(['attempt', 'prep']);
    expect(Object.keys(CASE_ROLES)).toEqual(['org', 'inst', 'acc']);
    expect(Object.keys(CASE_AGGR)).toEqual(['recid', 'group']);
  });
});

describe('ukPartRef', () => {
  it('находит часть по началу текста', () => {
    expect(ukPartRef(idx, '3.1', CASE_STAGES.attempt.def3)).toBe('ч. 2 ст. 3.1 УК');
    expect(ukPartRef(idx, '3.1', CASE_STAGES.prep.def3)).toBe('ч. 1 ст. 3.1 УК');
    expect(ukPartRef(idx, '3.4', CASE_ROLES.acc.re, 'short')).toBe('3.4 ч.5 УК');
    expect(ukPartRef(idx, '3.4', CASE_ROLES.org.re)).toBe('ч. 3 ст. 3.4 УК');
  });
  it('нет статьи или части — пустая строка', () => {
    expect(ukPartRef(bare, '3.1', CASE_STAGES.attempt.def3)).toBe('');
    expect(ukPartRef(idx, '3.1', /^НетТакого/)).toBe('');
  });
});

describe('stageFactor', () => {
  it('доли из текста УК 5.2.1', () => {
    expect(stageFactor(idx, 'attempt')).toEqual({ f: 0.75, ref: 'ч. 3 ст. 5.2.1 УК' });
    expect(stageFactor(idx, 'prep', 'doc-num')).toEqual({ f: 0.5, ref: 'УК ст. 5.2.1 ч. 2' });
  });
  it('оконченное — 1', () => {
    expect(stageFactor(idx, undefined)).toEqual({ f: 1, ref: '' });
    expect(stageFactor(idx, 'zzz')).toEqual({ f: 1, ref: '' });
  });
  it('нет статьи — значения по умолчанию', () => {
    expect(stageFactor(bare, 'attempt')).toEqual({ f: 0.75, ref: '' });
    expect(stageFactor(bare, 'prep')).toEqual({ f: 0.5, ref: '' });
  });
});

describe('aggrRef', () => {
  it('пункт с буквой', () => {
    expect(aggrRef(idx, 'recid')).toBe('п. «и» ч. 1 ст. 5.4 УК');
    expect(aggrRef(idx, 'group')).toBe('п. «а» ч. 1 ст. 5.4 УК');
  });
  it('нет УК 5.4 — пусто', () => expect(aggrRef(bare, 'recid')).toBe(''));
});

describe('caseRef', () => {
  const item = art(idx, 'uk', '10.5');
  it('без стадии и роли — обычная ссылка', () => {
    expect(caseRef(idx, { item, part: null })).toBe('ст. 10.5 УК');
    expect(caseRef(idx, { item: art(idx, 'uk', '12.8'), part: 'ч. 3' })).toBe('ч. 3 ст. 12.8 УК');
  });
  it('стадия и роль со ссылками', () => {
    expect(caseRef(idx, { item, part: null, stage: 'attempt', role: 'acc' })).toBe('ст. 10.5 УК (покушение, ч. 2 ст. 3.1 УК; пособник, ч. 5 ст. 3.4 УК)');
    expect(caseRef(idx, { item, part: null, role: 'org' })).toBe('ст. 10.5 УК (организатор, ч. 3 ст. 3.4 УК)');
  });
  it('без статей УК — только название стадии/роли', () => {
    expect(caseRef(bare, { item: bare.items[0], part: null, stage: 'prep', role: 'inst' })).toBe('ст. 9.9 УК (приготовление; подстрекатель)');
  });
});

describe('caseItems', () => {
  it('находит статьи по ключу, ненайденные отбрасывает, k — индекс в исходном списке', () => {
    const r = caseItems(idx, [{ key: 'gone:1:1' }, { key: 'uk:10.5:1' }, { key: 'uk:12.8:1', part: 'ч. 3', stage: 'prep' }]);
    expect(r.map((c) => [c.k, c.item.key, c.part, c.stage])).toEqual([
      [1, 'uk:10.5:1', undefined, undefined],
      [2, 'uk:12.8:1', 'ч. 3', 'prep'],
    ]);
  });
});

describe('applyCaseMod', () => {
  const list = [{ key: 'a' }, { key: 'b', stage: 'attempt', role: 'org' }];
  it('отягчающее переключается', () => {
    const r1 = applyCaseMod(list, {}, 'aggr:recid:');
    expect(r1.mods).toEqual({ recid: true });
    expect(r1.list).toBe(list);
    expect(applyCaseMod(list, r1.mods, 'aggr:recid:').mods).toEqual({ recid: false });
  });
  it('стадия ставится и снимается повторным нажатием', () => {
    const r = applyCaseMod(list, {}, 'stage:prep:0');
    expect(r.list[0]).toEqual({ key: 'a', stage: 'prep' });
    expect(list[0]).toEqual({ key: 'a' }); // исходный не мутируется
    expect(applyCaseMod(r.list, {}, 'stage:prep:0').list[0].stage).toBeUndefined();
  });
  it('«оконченное» и «исполнитель» сбрасывают', () => {
    expect(applyCaseMod(list, {}, 'stage:done:1').list[1].stage).toBeUndefined();
    expect(applyCaseMod(list, {}, 'role:exec:1').list[1].role).toBeUndefined();
    expect(applyCaseMod(list, {}, 'role:acc:1').list[1].role).toBe('acc');
  });
  it('несуществующий индекс — без изменений', () => {
    const mods = { group: true };
    const r = applyCaseMod(list, mods, 'stage:prep:9');
    expect(r.list).toBe(list);
    expect(r.mods).toBe(mods);
  });
});

describe('caseTotals', () => {
  const items = (...keys) => keys.map((k) => ({ item: idx.byKey.get(k) }));

  it('пусто — пусто', () => expect(caseTotals(idx, [])).toEqual({ parts: [], text: '' }));

  it('одна статья: срок, боло, КПЗ', () => {
    const r = caseTotals(idx, items('uk:10.5:1'));
    expect(r.text).toBe('Срок: 3 года · боло 3 ур. · КПЗ до 30 мин');
    expect(r.parts.map(richText)).toEqual(['Срок: 3 года', 'боло 3 ур.', 'КПЗ до 30 мин (ПГО 1.21)']);
  });

  it('несколько: поглощение и сложение, отягчающие', () => {
    const r = caseTotals(idx, items('uk:10.5:1', 'uk:12.8:1'), { mods: { recid: true } });
    expect(r.text).toBe('Срок: 4 года поглощением, сложением до 7 лет · боло 4 ур. · Отягчающие: рецидив (п. «и» ч. 1 ст. 5.4 УК) · КПЗ до 40 мин');
    expect(richText(r.parts[0])).toBe('Срок: 4 года поглощением (УК 5.2) · сложением до 7 лет (не более 10, УК 5.2 ч. 6)');
  });

  it('сложение ограничено пределом УК 5.2 (10 лет)', () => {
    const big = idx.items.filter((i) => i.docId === 'uk' && /^\s*5 лет лишения/.test(i.penalty)).slice(0, 3);
    expect(big.length).toBe(3);
    const r = caseTotals(idx, big.map((item) => ({ item })));
    expect(r.text).toContain('сложением до 10 лет');
  });

  it('без предела в базе — сумма без ограничения', () => {
    const r = caseTotals(bare, bare.items.map((item) => ({ item })));
    expect(r.text).toBe('Срок: 4 года поглощением, сложением до 5 лет · боло 4 ур.');
    expect(r.parts.map(richText)[0]).not.toContain('не более');
  });

  it('одинаковые сроки — сложение не показывается, если сумма не больше', () => {
    const r = caseTotals(bare, [{ item: bare.items[1] }, { item: { ...bare.items[1], penalty: '' } }]);
    expect(r.text).toBe('Срок: 1 год · боло 1 ур.');
  });

  it('неоконченное: «до» и ссылка на 5.2.1', () => {
    const r = caseTotals(idx, [{ item: art(idx, 'uk', '10.5'), stage: 'attempt' }]);
    expect(r.text).toBe('Срок: до 2 года 3 мес. · боло 2 ур. · КПЗ до 30 мин');
    expect(r.parts.map(richText)).toContain('неоконченное: срок снижен (ч. 3 ст. 5.2.1 УК)');
  });

  it('неоконченное, но максимум даёт оконченная статья — без «до»', () => {
    const r = caseTotals(idx, [{ item: art(idx, 'uk', '10.5'), stage: 'prep' }, { item: art(idx, 'uk', '12.8') }]);
    expect(r.text.startsWith('Срок: 4 года поглощением')).toBe(true);
  });

  it('боло не меньше 1 при сроке меньше года', () => {
    const r = caseTotals(bare, [{ item: bare.items[1], stage: 'prep' }]);
    expect(r.text).toBe('Срок: до 6 мес. · боло 1 ур.');
  });

  it('штрафы — только по статьям без лишения свободы, суммируются', () => {
    const r = caseTotals(idx, items('dk:16:1', 'ak:5.9:1'));
    expect(sp(r.text)).toBe('Штрафы: $15 000 – $107 000');
    expect(sp(richText(r.parts[0]))).toBe('штрафы: $15 000 – $107 000 (сумма по 2 ст.)');
  });

  it('один штраф «до»', () => {
    expect(sp(caseTotals(idx, items('dk:16:1')).text)).toBe('Штрафы: до $7 000');
  });

  it('штраф с фиксированной суммой', () => {
    const it2 = { ...art(idx, 'dk', '16'), penalty: 'штраф в размере 7.500$' };
    expect(sp(caseTotals(idx, [{ item: it2 }]).text)).toBe('Штрафы: $7 500');
  });

  it('УК 12.8: штраф — альтернатива сроку, в итог не идёт', () => {
    expect(caseTotals(idx, items('uk:12.8:1')).text).not.toMatch(/Штраф/);
  });

  it('оба отягчающих, режим ссылки short', () => {
    const r = caseTotals(idx, items('uk:10.5:1'), { mods: { recid: true, group: true }, mode: 'short' });
    expect(r.text).toContain('Отягчающие: рецидив (п. «и» 5.4 ч.1 УК), группа лиц (п. «а» 5.4 ч.1 УК)');
  });
});
