import { describe, it, expect } from 'vitest';
import {
  SERVERS, fmtDate, fmtTime, plural, clip, stars, titleOf, refText, fullText, penaltyYears, penaltyFine,
  fmtMoney, fmtTerm, isCrime, partKind, fmtClock,
} from '../../src/lib/format.js';
import { loadIdx, art } from '../helpers/db.js';

const law = (o = {}) => ({ kind: 'law', num: '12.8', title: 'Оборот оружия', doc: { short: 'УК' }, parts: [], ...o });
const rule = (o = {}) => ({ kind: 'rule', num: '1.21', title: 'КПЗ', doc: { short: 'ПГО' }, parts: [], ...o });

describe('SERVERS', () => {
  it('содержит Orlando и человекочитаемые имена', () => {
    expect(SERVERS.orlando).toBe('Orlando');
    expect(SERVERS.lasvegas).toBe('Las Vegas');
    expect(Object.keys(SERVERS)).toHaveLength(19);
  });
});

describe('fmtDate / fmtTime', () => {
  it('форматирует дату по-русски', () => {
    expect(fmtDate('2026-11-14T13:16:03Z')).toMatch(/^1[45]\.11\.2026$/);
  });
  it('некорректная дата не бросает', () => {
    expect(() => fmtDate('мусор')).not.toThrow();
  });
  it('fmtTime — часы и минуты', () => {
    const t = new Date(2026, 0, 2, 7, 5).getTime();
    expect(fmtTime(t)).toBe('07:05');
  });
});

describe('plural', () => {
  const p = (n) => plural(n, 'статья', 'статьи', 'статей');
  it.each([
    [1, 'статья'], [21, 'статья'], [101, 'статья'],
    [2, 'статьи'], [4, 'статьи'], [22, 'статьи'], [34, 'статьи'],
    [0, 'статей'], [5, 'статей'], [11, 'статей'], [12, 'статей'], [14, 'статей'], [111, 'статей'], [112, 'статей'], [1238, 'статей'],
  ])('%i → %s', (n, w) => expect(p(n)).toBe(w));
});

describe('clip', () => {
  it('короткий текст не трогает', () => expect(clip('коротко', 40)).toBe('коротко'));
  it('режет по слову и ставит многоточие', () => {
    const r = clip('один два три четыре пять шесть', 20);
    expect(r).toBe('один два три четыре…');
  });
  it('без пробела в последних 40% режет жёстко', () => {
    expect(clip('аааааааааааааааааааааааа', 10)).toBe('аааааааааа…');
  });
  it('срезает висячую пунктуацию', () => {
    expect(clip('слово, другое, третье и ещё', 14)).toBe('слово, другое…');
  });
});

describe('stars', () => {
  it('ограничивает 0..5', () => {
    expect(stars(3)).toBe('★★★');
    expect(stars(9)).toBe('★★★★★');
    expect(stars(-1)).toBe('');
    expect(stars(undefined)).toBe('');
  });
});

describe('titleOf', () => {
  it('название, иначе первая часть, иначе номер', () => {
    expect(titleOf(law())).toBe('Оборот оружия');
    expect(titleOf(law({ title: '', parts: [{ n: 'ч. 1', t: 'Текст' }] }))).toBe('Текст');
    expect(titleOf(law({ title: '', parts: [] }))).toBe('Статья 12.8');
  });
});

describe('refText', () => {
  it('num-doc (по умолчанию)', () => {
    expect(refText(law())).toBe('ст. 12.8 УК');
    expect(refText(law(), 'ч. 2')).toBe('ч. 2 ст. 12.8 УК');
    expect(refText(law(), 'ч.3')).toBe('ч. 3 ст. 12.8 УК');
  });
  it('doc-num', () => {
    expect(refText(law(), 'ч. 2', 'doc-num')).toBe('УК ст. 12.8 ч. 2');
    expect(refText(law(), null, 'doc-num')).toBe('УК ст. 12.8');
  });
  it('short', () => {
    expect(refText(law(), 'ч. 2', 'short')).toBe('12.8 ч.2 УК');
    expect(refText(law(), null, 'short')).toBe('12.8 УК');
  });
  it('«Раздел» → разд., «Наказание» и «Примечание» в ссылку не идут', () => {
    expect(refText(law(), 'Раздел 3')).toBe('разд. 3 ст. 12.8 УК');
    expect(refText(law(), 'Наказание')).toBe('ст. 12.8 УК');
    expect(refText(law(), 'Примечание')).toBe('ст. 12.8 УК');
  });
  it('правила — «п.» в любом режиме', () => {
    expect(refText(rule())).toBe('ПГО п. 1.21');
    expect(refText(rule(), 'ч. 1', 'short')).toBe('ПГО п. 1.21 ч. 1');
  });
});

describe('fullText', () => {
  it('заголовок + части', () => {
    const it2 = law({ parts: [{ n: 'ч. 1', t: 'Первое' }, { n: '', t: 'Без номера' }] });
    expect(fullText(it2)).toBe('ст. 12.8 УК — Оборот оружия\nч. 1: Первое\nБез номера');
  });
  it('без названия — без тире', () => {
    expect(fullText(law({ title: '' }), 'doc-num')).toBe('УК ст. 12.8');
  });
});

describe('penaltyYears', () => {
  it.each([
    ['3 года лишения свободы', 3],
    ['от 2 до 5 лет лишения свободы', 5],
    ['1 год лишения свободы', 1],
    ['штраф до $5.000', 0],
    ['', 0],
  ])('%s → %i', (penalty, y) => expect(penaltyYears({ penalty })).toBe(y));
  it('нет поля penalty', () => expect(penaltyYears({})).toBe(0));
});

describe('penaltyFine', () => {
  it.each([
    ['штраф до $5.000', { min: 0, max: 5000 }],
    ['штраф в размере от 20.000$ до 50.000$', { min: 20000, max: 50000 }],
    ['штраф в размере 7.500$', { min: 7500, max: 7500 }],
    ['штраф в размере от $10000 до $30000.', { min: 10000, max: 30000 }],
    ['уголовный штраф в размере от 30.000$ до 60.000$.', { min: 30000, max: 60000 }],
    ['штраф до $7.000.', { min: 0, max: 7000 }],
  ])('%s', (penalty, exp) => expect(penaltyFine({ penalty })).toEqual(exp));
  it('штраф организации не учитывается', () => {
    expect(penaltyFine({ penalty: 'штраф на организацию в размере $50.000' })).toBeNull();
    expect(penaltyFine({ penalty: 'штраф работодателю 10.000$' })).toBeNull();
  });
  it('без штрафа или без суммы — null', () => {
    expect(penaltyFine({ penalty: '3 года лишения свободы' })).toBeNull();
    expect(penaltyFine({ penalty: 'штраф по усмотрению суда' })).toBeNull();
    expect(penaltyFine({})).toBeNull();
  });
  it('альтернатива «или» отрезается', () => {
    expect(penaltyFine({ penalty: 'штраф до $5.000 или 1 год лишения свободы' })).toEqual({ min: 0, max: 5000 });
  });
});

describe('fmtMoney / fmtTerm', () => {
  it('деньги с разделителем', () => {
    expect(fmtMoney(5000).replace(/\s/g, ' ')).toBe('$5 000');
    expect(fmtMoney(0)).toBe('$0');
  });
  it.each([
    [0.25, '3 мес.'], [1, '1 год'], [2, '2 года'], [5, '5 лет'], [2.25, '2 года 3 мес.'], [3, '3 года'], [10, '10 лет'], [1.5, '1 год 6 мес.'],
  ])('fmtTerm(%f) = %s', (y, s) => expect(fmtTerm(y)).toBe(s));
});

describe('isCrime / partKind', () => {
  it('звёзды или лишение свободы — преступление', () => {
    expect(isCrime({ stars: 2 })).toBe(true);
    expect(isCrime({ penalty: '2 года лишения свободы' })).toBe(true);
    expect(isCrime({ penalty: 'штраф до $5.000' })).toBe(false);
    expect(isCrime({})).toBe(false);
  });
  it('классы частей', () => {
    expect(partKind('Наказание')).toBe('pen');
    expect(partKind('Санкция')).toBe('pen');
    expect(partKind('Примечание')).toBe('notep');
    expect(partKind('Исключение')).toBe('notep');
    expect(partKind('Пояснение')).toBe('notep');
    expect(partKind('ч. 1')).toBe('');
  });
});

describe('fmtClock', () => {
  it.each([
    [0, '00:00'], [999, '00:00'], [1000, '00:01'], [187000, '03:07'], [3600e3, '60:00'], [-12000, '−00:12'], [-61000, '−01:01'],
  ])('%i мс → %s', (ms, s) => expect(fmtClock(ms)).toBe(s));
});

describe('на реальной базе', () => {
  const idx = loadIdx();
  it('УК 12.8: ссылка, срок, штраф, звёзды', () => {
    const a = art(idx, 'uk', '12.8');
    expect(refText(a, 'ч. 3')).toBe('ч. 3 ст. 12.8 УК');
    expect(penaltyYears(a)).toBe(4);
    expect(penaltyFine(a)).toEqual({ min: 10000, max: 30000 });
    expect(isCrime(a)).toBe(true);
    expect(fullText(a).split('\n')[0]).toBe('ст. 12.8 УК — Незаконный оборот оружия или спец. средств.');
  });
  it('ПГО 1.21 — правило', () => {
    expect(refText(art(idx, 'pgo', '1.21'), null, 'short')).toBe('ПГО п. 1.21');
  });
});
