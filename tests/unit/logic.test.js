// Существующая чистая логика (src/lib/logic): ключевые функции на реальной базе.
// Качество поиска целиком проверяет search-quality.test.js — здесь контракты и крайние случаи.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { norm, fixLayout, stem, tokens, cmpNum, esc, highlight, snippet, LawIndex, DOC_PRIORITY } from '../../src/lib/logic/search.js';
import { CHANGES_DAYS, itemText, snapshot, diffSnapshots, markOf, oldTextOf, wordDiff } from '../../src/lib/logic/changes.js';
import { MEMOS, FACTIONS, factionOf, memosFor, splitSteps, buildMemo, matchMemos, findArticle, fitsAnchor } from '../../src/lib/logic/memos.js';
import { RULE_CATS, ruleCat, rulePenalty, checkRules } from '../../src/lib/logic/rulecheck.js';
import { RP_GROUPS, rpForm, rpFor } from '../../src/lib/logic/rp.js';
import { CASES, penaltyRange, resolveRef, sanctionOf, matchCases } from '../../src/lib/logic/analysis.js';
import { SITUATIONS, resolveSituation, situationTitle } from '../../src/lib/logic/situations.js';
import { buildIndex } from '../../src/lib/db.js';
import { loadIdx, art, rawDb } from '../helpers/db.js';

const idx = loadIdx();
afterEach(() => vi.useRealTimers());

describe('search: нормализация и утилиты', () => {
  it('norm: нижний регистр и ё → е', () => expect(norm('ЁЛКА Ёж')).toBe('елка еж'));
  it('fixLayout: английская раскладка → русская; нечего исправлять — null', () => {
    expect(fixLayout('ghtdsitybt')).toBe('превышение');
    expect(fixLayout('ук 12.8')).toBeNull();
    expect(fixLayout('er 12.8')).toBe('ук 12.8');
  });
  it('stem: общая основа у словоформ', () => {
    expect(stem('задержание')).toBe(stem('задержания'));
    expect(stem('оружие')).toBe(stem('оружием'));
  });
  it('tokens: слова запроса', () => {
    const t = tokens('Незаконный оборот оружия');
    expect(Array.isArray(t)).toBe(true);
    expect(t.length).toBeGreaterThan(0);
  });
  it('cmpNum: сравнение номеров статей по частям', () => {
    expect(cmpNum('12.8', '12.10')).toBeLessThan(0);
    expect(cmpNum('10.5.1', '10.5')).toBeGreaterThan(0);
    expect(cmpNum('3', '3')).toBe(0);
    expect(['12.10', '2', '12.8', '12.8.1'].sort(cmpNum)).toEqual(['2', '12.8', '12.8.1', '12.10']);
  });
  it('esc экранирует HTML', () => expect(esc('<a href="x">&</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;'));
  it('highlight: экранирует и подсвечивает по основе', () => {
    const terms = new Set([stem('оружие')]);
    expect(highlight('Оборот <оружия>', terms)).toBe('Оборот &lt;<mark>оружия</mark>&gt;');
    expect(highlight('<b>', null)).toBe('&lt;b&gt;');
    expect(highlight('x', new Set())).toBe('x');
  });
  it('snippet: фрагмент вокруг совпадения с меткой части', () => {
    const a = art(idx, 'uk', '12.8');
    const s = snippet(a, new Set([stem('хранение')]));
    expect(s.label).toBe('ч. 2 ');
    expect(s.html).toContain('<mark>');
    expect(snippet({ parts: [] }, null)).toBe('');
    const long = snippet({ parts: [{ n: 'Примечание', t: 'слово '.repeat(100) }] }, null, 50);
    expect(long.label).toBe('Примечание: ');
    expect(long.html.endsWith('…')).toBe(true);
  });
});

describe('LawIndex', () => {
  it('ключи, документы, наказание из частей', () => {
    expect(DOC_PRIORITY[0]).toBe('uk');
    const a = art(idx, 'uk', '10.5');
    expect(a.key).toBe('uk:10.5:1');
    expect(a.stars).toBe(3);
    expect(a.flags).toBe('F/R');
    expect(a.penalty).toMatch(/^3 года/);
    expect(idx.docs.get('uk').short).toBe('УК');
  });
  it('повторяющийся номер в документе — отдельный ключ', () => {
    const i2 = new LawIndex().build([{ kind: 'law', data: { d: { title: 'Д', parts: [{ chapters: [{ articles: [{ num: '1', title: 'a' }, { num: '1', title: 'b' }] }] }] } } }]);
    expect(i2.items.map((i) => i.key)).toEqual(['d:1:1', 'd:1:2']);
  });
  it('цвет и иконка из сети проходят проверку', () => {
    const i2 = new LawIndex().build([{ kind: 'law', data: { d: { title: 'Д', icon: '<script>', color: 'red;}', parts: [] } } }]);
    const d = i2.docs.get('d');
    expect(d.color).toBe('#a78bfa');
    expect(d.icon).not.toMatch(/[<>]/);
  });
  it('режимы поиска', () => {
    expect(idx.search('ук 12.8').mode).toBe('ref');
    expect(idx.search('ук').mode).toBe('doc');
    expect(idx.search('угнал машину и стрелял').mode).toBe('situation');
    expect(idx.search('арестовал 10.5 в кпз').mode).toBe('context');
    expect(idx.search('ук 12.8 ч.2').ref.part).toBe('2');
    expect(idx.search('ghtdsitybt').layoutFixed).toBe('превышение');
  });
  it('фильтр поиска', () => {
    const r = idx.search('кпз', (it) => it.kind === 'rule');
    expect(r.items.length).toBeGreaterThan(0);
    expect(r.items.every((it) => it.kind === 'rule')).toBe(true);
  });
});

describe('changes', () => {
  const it1 = { key: 'a', title: 'T', parts: [{ n: 'ч. 1', t: 'x' }, { n: '', t: 'y' }] };
  it('itemText / snapshot', () => {
    expect(itemText(it1)).toBe('T\nч. 1: x\ny');
    expect(snapshot([it1])).toEqual({ a: 'T\nч. 1: x\ny' });
  });
  it('diffSnapshots: без изменений — null; кавычки, тире и пробелы не считаются', () => {
    expect(diffSnapshots({ a: '«x» — y' }, { a: '"x"  - y' }, {}, null)).toBeNull();
  });
  it('diffSnapshots: изменено, добавлено, удалено', () => {
    vi.useFakeTimers({ now: 5000 });
    const r = diffSnapshots({ a: 'old', b: 'gone' }, { a: 'new', c: 'add' }, { dbDate: 'd', source: 's' }, null);
    expect(r).toEqual({ at: 5000, dbDate: 'd', source: 's', changed: [{ key: 'a', old: 'old' }], added: ['c'], removed: [{ key: 'b', text: 'gone' }], seen: false });
  });
  it('diffSnapshots: прошлая свежая запись сливается, старейший текст сохраняется', () => {
    vi.useFakeTimers({ now: 10_000 });
    const prev = { at: 9000, changed: [{ key: 'a', old: 'v0' }, { key: 'z', old: 'z0' }], added: ['n'], removed: [{ key: 'r', text: 'r' }] };
    const r = diffSnapshots({ a: 'v1', z: 'z1', n: 'n' }, { a: 'v2', z: 'z1', n: 'n', q: 'q' }, {}, prev);
    expect(r.changed).toEqual([{ key: 'a', old: 'v0' }, { key: 'z', old: 'z0' }]);
    expect(r.added).toEqual(['q', 'n']);
    expect(r.removed).toEqual([{ key: 'r', text: 'r' }]);
  });
  it('markOf / oldTextOf и срок пометки', () => {
    vi.useFakeTimers({ now: 1e12 });
    const rec = { at: 1e12, changed: [{ key: 'a', old: 'o' }], added: ['b'], removed: [] };
    expect(markOf(rec, 'a')).toBe('changed');
    expect(markOf(rec, 'b')).toBe('added');
    expect(markOf(rec, 'c')).toBeNull();
    expect(markOf(null, 'a')).toBeNull();
    expect(oldTextOf(rec, 'a')).toBe('o');
    expect(oldTextOf(rec, 'x')).toBeUndefined();
    vi.setSystemTime(1e12 + (CHANGES_DAYS + 1) * 864e5);
    expect(markOf(rec, 'a')).toBeNull();
  });
  it('wordDiff: del/ins и экранирование', () => {
    expect(wordDiff('штраф до $5 <a>', 'штраф до $7 <a>')).toBe('штраф до <del>$5</del><ins>$7</ins> &lt;a&gt;');
    expect(wordDiff('a b', 'a b')).toBe('a b');
    expect(wordDiff('', 'новое')).toBe('<ins>новое</ins>');
  });
  it('wordDiff: длинный общий текст сворачивается', () => {
    const same = Array.from({ length: 60 }, (_, i) => 'w' + i).join(' ');
    const d = wordDiff(same + ' старое', same + ' новое');
    expect(d).toContain('<span class="gap"> … </span>');
    expect(d).toContain('<del>старое</del><ins>новое</ins>');
  });
});

describe('memos', () => {
  it('фракции и профиль', () => {
    expect(FACTIONS.map((f) => f.id)).toEqual(['fib', 'lspd', 'lssd', 'ng', 'gov', 'ems']);
    expect(factionOf('fib').short).toBe('FIB');
    expect(factionOf('zzz')).toBeNull();
    expect(factionOf(null)).toBeNull();
  });
  it('memosFor: профиль — свои памятки, без профиля — без фракционных', () => {
    expect(memosFor('fib').map((m) => m.id)[0]).toBe('fib');
    expect(memosFor(null).every((m) => !m.factions)).toBe(true);
    expect(memosFor(null).length).toBeGreaterThan(0);
  });
  it('splitSteps: вступление и пункты а) б)', () => {
    expect(splitSteps('Порядок: а) Надеть наручники; б) Предъявить документ.')).toEqual({
      intro: 'Порядок:', steps: [{ mark: 'а', text: 'Надеть наручники' }, { mark: 'б', text: 'Предъявить документ' }],
    });
    expect(splitSteps('а) Только пункт')).toEqual({ intro: '', steps: [{ mark: 'а', text: 'Только пункт' }] });
  });
  it('matchMemos: по словам, номера и кодексы отбрасываются', () => {
    expect(matchMemos('миранда').length).toBeGreaterThan(0);
    expect(matchMemos('арестовал 10.5 в кпз').map((m) => m.id)).toContain('jail');
    expect(matchMemos('ук 12.8')).toEqual([]);
    expect(matchMemos('a b c d e f g h')).toEqual([]);
  });
  it('buildMemo: блоки берутся из базы; нет статьи — блока нет', () => {
    for (const m of MEMOS) {
      const b = buildMemo(idx, m);
      expect(b.id).toBe(m.id);
      for (const x of b.blocks) if (x.kind !== 'refs') expect(x.item).toBeTruthy();
    }
    const empty = buildIndex({}, {}, 'orlando');
    expect(buildMemo(empty, MEMOS[0]).blocks).toEqual([]);
  });
  it('findArticle / fitsAnchor: на Orlando без проверки, на другом сервере — по ключевым словам', () => {
    expect(findArticle(idx, 'uk', '12.8').key).toBe('uk:12.8:1');
    expect(findArticle(idx, 'uk', '999')).toBeNull();
    expect(fitsAnchor(idx, null)).toBe(false);
    const { laws, rules } = rawDb();
    const other = buildIndex(laws, rules, 'miami');
    expect(fitsAnchor(other, art(other, 'pk', '17'))).toBe(true);
    const fake = { ...art(other, 'pk', '17'), title: 'Совсем другое про рыбалку' };
    expect(typeof fitsAnchor(other, fake)).toBe('boolean');
  });
});

describe('rulecheck', () => {
  it('категории правил', () => {
    expect(RULE_CATS.map((c) => c.id)).toEqual(['gov', 'crime', 'common']);
    expect(ruleCat('pgo')).toBe('gov');
    expect(ruleCat('krimin_organi')).toBe('crime');
    expect(ruleCat('osnovn_proekt')).toBe('common');
  });
  it('rulePenalty — после «|» в заголовке', () => {
    expect(rulePenalty(art(idx, 'pgo', '1.21'))).toBe('WARN');
    expect(rulePenalty({ title: 'без наказания' })).toBe('');
    expect(rulePenalty({})).toBe('');
  });
  it('checkRules: КПЗ сверх нормы — предупреждение по ПГО 1.21', () => {
    const r = checkRules('посадил на 60 минут за 3 звезды', idx, 0);
    expect(r.length).toBeGreaterThan(0);
    expect(r[0].item.key).toBe('pgo:1.21:1');
    expect(r[0].level).toBe('warn');
  });
  it('checkRules: короткий запрос — пусто, не больше 4', () => {
    expect(checkRules('кпз', idx)).toEqual([]);
    expect(checkRules('задержал сотрудника lspd в маске и посадил в кпз на 90 минут', idx).length).toBeLessThanOrEqual(4);
  });
});

describe('rp', () => {
  it('rpForm подставляет род', () => {
    expect(rpForm('/me {достал|достала} жетон', false)).toBe('/me достал жетон');
    expect(rpForm('/me {достал|достала} жетон', true)).toBe('/me достала жетон');
    expect(rpForm('без форм', true)).toBe('без форм');
  });
  it('rpFor: группы профиля, без профиля — все', () => {
    expect(rpFor(null)).toEqual(RP_GROUPS);
    expect(rpFor('ems').every((g) => g.factions.includes('ems'))).toBe(true);
    expect(rpFor('ems').length).toBeLessThan(RP_GROUPS.length);
  });
});

describe('analysis', () => {
  it.each([
    ['3 года лишения свободы', '3 года'],
    ['3 года лишения свободы, либо штраф от 20.000$ до 50.000$. 5 лет', '3–5 лет или штраф $20 тыс. – $50 тыс.'],
    ['штраф до $7.000.', 'штраф до $7 тыс.'],
    ['штраф 500$', 'штраф $500'],
    ['от 2 до 4 лет лишения свободы', '2–4 года'],
  ])('penaltyRange(%s) = %s', (t, exp) => expect(penaltyRange(t)).toBe(exp));
  it('penaltyRange: не разобрать — null', () => {
    expect(penaltyRange('предупреждение')).toBeNull();
    expect(penaltyRange(null)).toBeNull();
  });
  it('resolveRef: норма с проверкой текста', () => {
    const r = resolveRef(idx, ['pk', '17', 'ч. 4'], /адвокат/i);
    expect(r).toMatchObject({ part: '4', label: 'ПК 17 ч.4' });
    expect(resolveRef(idx, ['pk', '17', 'ч. 4'], /не может быть такого/)).toBeNull();
    expect(resolveRef(idx, ['pk', '17', 'ч. 99'])).toBeNull();
    expect(resolveRef(idx, ['pgo', '1.21']).label).toBe('ПГО 1.21');
  });
  it('sanctionOf: правило, статья с частью, прочие кодексы', () => {
    expect(sanctionOf({ it: art(idx, 'pgo', '1.21') })).toEqual({ kind: 'rule', text: 'WARN' });
    expect(sanctionOf({ it: art(idx, 'uk', '12.8'), part: '3' })).toEqual({ kind: 'law', text: '4 года или штраф $20 тыс. – $40 тыс.' });
    expect(sanctionOf({ it: art(idx, 'pk', '17') })).toBeNull();
  });
  it('все готовые разборы срабатывают на базе Orlando', () => {
    const probes = { mask: 'человек в маске', hospital: 'задержал в больнице', casino: 'казино', warrant: 'ордер на обыск', greenzone: 'стрельба в зеленой зоне' };
    for (const [id, q] of Object.entries(probes)) expect(matchCases(q, idx).map((c) => c.id)).toContain(id);
    expect(CASES.length).toBeGreaterThanOrEqual(10);
    expect(matchCases('', idx)).toEqual([]);
  });
});

describe('situations', () => {
  it('все ситуации тренажёра находят норму в базе Orlando', () => {
    const missing = SITUATIONS.filter((s) => !resolveSituation(idx.items, s)).map((s) => s.s);
    expect(missing).toEqual([]);
  });
  it('«какая статья» — пул вариантов без самой статьи', () => {
    const s = SITUATIONS.find((x) => x.find);
    const r = resolveSituation(idx.items, s);
    expect(r.pool).not.toContain(r.item);
    expect(r.pool.length).toBeGreaterThanOrEqual(3);
  });
  it('situationTitle чистит пометки', () => expect(situationTitle({ title: '★★ Кража | x' })).toBe('Кража'));
  it('нет нормы — null', () => {
    expect(resolveSituation([], SITUATIONS[0])).toBeNull();
    expect(resolveSituation(idx.items, { ref: ['pk', '17', 'ч. 99'] })).toBeNull();
    expect(resolveSituation(idx.items, { ref: ['pk', '17'], check: /никогда такого нет/ })).toBeNull();
  });
});
