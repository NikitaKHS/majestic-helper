import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { QuizSession, SCOPES, EXAM_N, EXAM_SEC_PER_Q, PASS, cleanTitle, loadStats, loadExams, fmtSec, cut } from '../../src/lib/quiz.svelte.js';
import { procSpec } from '../../src/lib/proc/spec.js';
import { factionOf } from '../../src/lib/logic/memos.js';
import { SITUATIONS } from '../../src/lib/logic/situations.js';
import { buildIndex } from '../../src/lib/db.js';
import { store } from '../../src/lib/storage.js';
import { loadIdx, memStorage } from '../helpers/db.js';

const idx = loadIdx();
const SPEC = procSpec(idx);

/** mulberry32 — детерминированный генератор */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let now;
const make = (o = {}) => new QuizSession({ idx: () => idx, spec: () => SPEC, faction: () => factionOf('fib'), random: seeded(42), clock: () => now, ...o });

/** Вопрос корректен: ≥2 вариантов, ровно один верный, тексты различны. */
function checkQ(q) {
  expect(q).toBeTruthy();
  expect(typeof q.text).toBe('string');
  expect(q.opts.length).toBeGreaterThanOrEqual(2);
  expect(q.opts.filter((o) => o.ok)).toHaveLength(1);
  expect(new Set(q.opts.map((o) => o.t)).size).toBe(q.opts.length);
  expect(q.opts.every((o) => typeof o.t === 'string' && o.t.length > 0)).toBe(true);
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memStorage());
  now = 1_000_000;
});
afterEach(() => vi.unstubAllGlobals());

describe('помощники', () => {
  it('cleanTitle убирает звёзды, пометки и наказание правила', () => {
    expect(cleanTitle({ title: '★★ (F/R) Кража | Demorgan 30 минут' })).toBe('Кража');
    expect(cleanTitle({ title: 'Просто' })).toBe('Просто');
  });
  it('cut', () => {
    expect(cut('короткий', 20)).toBe('короткий');
    expect(cut('очень длинная строка текста', 10)).toBe('очень дли…');
    expect(cut('очень длинная строка текста', 10)).toHaveLength(10);
  });
  it('fmtSec', () => {
    expect(fmtSec(0)).toBe('0:00');
    expect(fmtSec(65)).toBe('1:05');
    expect(fmtSec(900)).toBe('15:00');
  });
  it('константы экзамена', () => {
    expect(EXAM_N).toBe(20);
    expect(EXAM_SEC_PER_Q).toBe(45);
    expect(PASS).toBe(0.8);
    expect(SCOPES.map((s) => s.id)).toEqual(['mix', 'sit', 'uk', 'pk', 'rules', 'fac']);
  });
  it('статистика по умолчанию', () => {
    expect(loadStats()).toEqual({ right: 0, total: 0, wrong: [] });
    expect(loadExams()).toEqual([]);
  });
});

describe('темы', () => {
  it('«Закон фракции» — только у фракции со своим законом', () => {
    expect(make().scopes.map((s) => s.id)).toContain('fac');
    expect(make({ faction: () => null }).scopes.map((s) => s.id)).not.toContain('fac');
    expect(make({ faction: () => ({ id: 'x', docs: ['uk'] }) }).scopes.map((s) => s.id)).not.toContain('fac');
  });
});

describe('генераторы вопросов', () => {
  for (const scope of ['mix', 'sit', 'uk', 'pk', 'rules', 'fac']) {
    it(`${scope}: 30 корректных вопросов подряд`, () => {
      const qz = make({ random: seeded(scope.length * 7 + 1) });
      qz.setScope(scope);
      expect(qz.scope).toBe(scope);
      for (let i = 0; i < 30; i++) {
        checkQ(qz.q);
        qz.next();
      }
    });
  }

  it('ситуации: текст ситуации, ссылка на статью; не повторяются подряд', () => {
    const qz = make();
    const seen = [];
    for (let i = 0; i < 15; i++) {
      const q = qz.gen.sit();
      checkQ(q);
      expect(q.sit).toBeTruthy();
      expect(q.key).toMatch(/^sit:\d+$/);
      expect(q.item).toBeTruthy();
      seen.push(q.key);
    }
    expect(new Set(seen).size).toBe(seen.length);
  });

  it('ситуации «какая статья»: верный вариант — статья из базы', () => {
    const qz = make({ random: seeded(3) });
    let found = 0;
    for (let i = 0; i < 40 && found < 5; i++) {
      const q = qz.gen.sit();
      if (!/^Какая статья/.test(q.text)) continue;
      found++;
      const right = q.opts.find((o) => o.ok).t;
      expect(right.startsWith(`ст. ${q.item.num} — `)).toBe(true);
    }
    expect(found).toBeGreaterThan(0);
  });

  it('ситуации фильтруются по фракции', () => {
    const only = SITUATIONS.map((x, i) => ({ x, i })).filter(({ x }) => x.f && !x.f.includes('ems'));
    if (!only.length) return;
    const qz = make({ faction: () => factionOf('ems'), random: seeded(9) });
    const bad = new Set(only.map(({ i }) => 'sit:' + i));
    for (let i = 0; i < 30; i++) {
      const q = qz.gen.sit();
      if (q) expect(bad.has(q.key)).toBe(false);
    }
  });

  it('УК: вопросы о наказании, звёздах или номере', () => {
    const qz = make({ random: seeded(5) });
    const kinds = new Set();
    for (let i = 0; i < 40; i++) {
      const q = qz.gen.uk();
      if (!q) continue;
      checkQ(q);
      expect(q.item.docId).toBe('uk');
      if (q.text.startsWith('Сколько звёзд')) {
        kinds.add('stars');
        expect(q.opts.find((o) => o.ok).t).toBe('★'.repeat(q.item.stars));
        expect(q.opts.every((o) => /^★+$/.test(o.t))).toBe(true);
      } else if (q.text.startsWith('Наказание')) kinds.add('pen');
      else {
        kinds.add('num');
        expect(q.opts.find((o) => o.ok).t).toBe('ст. ' + q.item.num);
      }
    }
    expect(kinds).toEqual(new Set(['stars', 'pen', 'num']));
  });

  it('ПК: сроки из spec, порядок задержания, «о чём статья»', () => {
    const qz = make({ random: seeded(11) });
    const kinds = new Set();
    for (let i = 0; i < 40; i++) {
      const q = qz.gen.pk();
      if (!q) continue;
      checkQ(q);
      if (q.why && /мин$/.test(q.why)) {
        kinds.add('num');
        const right = +q.opts.find((o) => o.ok).t;
        expect(q.why).toBe(`${q.sub}: ${right} мин`);
        expect(q.opts.every((o) => +o.t > 0)).toBe(true);
      } else if (q.text.startsWith('Порядок задержания')) {
        kinds.add('order');
        expect(q.why).toMatch(/^ПК 17 ч\.1: шаг \d+ из \d+$/);
      } else {
        kinds.add('about');
        expect(q.item.docId).toBe('pk');
      }
    }
    expect(kinds).toEqual(new Set(['num', 'order', 'about']));
  });

  it('ПК без spec — только «о чём статья»', () => {
    const qz = make({ spec: () => null, random: seeded(2) });
    for (let i = 0; i < 10; i++) {
      const q = qz.gen.pk();
      if (q) expect(q.text).toMatch(/^О чём ст\. .+ ПК\?$/);
    }
  });

  it('правила: наказание за нарушение', () => {
    const qz = make({ random: seeded(8) });
    const q = qz.gen.rules();
    checkQ(q);
    expect(q.item.kind).toBe('rule');
    expect(q.text).toBe('Какое наказание за нарушение?');
  });

  it('закон фракции: статья из первого документа фракции; без фракции — null', () => {
    const q = make().gen.fac();
    checkQ(q);
    expect(q.item.docId).toBe('federa_rassle_byuro');
    expect(make({ faction: () => null }).gen.fac()).toBeNull();
    expect(make({ faction: () => ({ id: 'x', docs: ['uk'] }) }).gen.fac()).toBeNull();
  });

  it('пустая база — вопросов нет', () => {
    const empty = buildIndex({}, {}, 'orlando');
    const qz = make({ idx: () => empty, spec: () => null, faction: () => null });
    qz.next();
    expect(qz.q).toBeNull();
    for (const g of ['sit', 'uk', 'pk', 'rules', 'fac']) expect(qz.gen[g]()).toBeFalsy();
  });

  it('ошибки повторяются: с вероятностью 35% вопрос по статье, где ошибся', () => {
    store.set('quiz', { right: 0, total: 1, wrong: ['uk:12.8:1'] });
    const qz = make({ random: () => 0.1 });
    const q = qz.gen.uk();
    expect(q.item.key).toBe('uk:12.8:1');
  });
});

describe('ответы и статистика', () => {
  const fixed = (qz, q) => (qz.q = q);
  const Q = (key, okAt = 0) => ({ text: 'Вопрос', opts: [0, 1, 2, 3].map((i) => ({ t: 'в' + i, ok: i === okAt })), item: { key } });

  it('верный ответ: счёт, отметка, сохранение', () => {
    const qz = make();
    fixed(qz, Q('uk:1:1'));
    qz.answer(0);
    expect(qz.stats).toEqual({ right: 1, total: 1, wrong: [] });
    expect(qz.q).toMatchObject({ answered: true, pickIdx: 0 });
    expect(store.get('quiz')).toEqual({ right: 1, total: 1, wrong: [] });
  });

  it('неверный — ключ в начало «ошибок», верный позже — убирает', () => {
    const qz = make();
    fixed(qz, Q('a'));
    qz.answer(1);
    fixed(qz, Q('b'));
    qz.answer(2);
    expect(qz.stats.wrong).toEqual(['b', 'a']);
    fixed(qz, Q('a'));
    qz.answer(0);
    expect(qz.stats).toEqual({ right: 1, total: 3, wrong: ['b'] });
  });

  it('ключ ситуации важнее статьи', () => {
    const qz = make();
    fixed(qz, { ...Q('uk:1:1'), key: 'sit:3' });
    qz.answer(1);
    expect(qz.stats.wrong).toEqual(['sit:3']);
  });

  it('вопрос без статьи и ключа — только счёт', () => {
    const qz = make();
    fixed(qz, { text: 'x', opts: [{ t: 'a', ok: false }, { t: 'b', ok: true }] });
    qz.answer(0);
    expect(qz.stats).toEqual({ right: 0, total: 1, wrong: [] });
  });

  it('«ошибок» не больше 100', () => {
    const qz = make();
    for (let i = 0; i < 105; i++) {
      fixed(qz, Q('k' + i));
      qz.answer(1);
    }
    expect(qz.stats.wrong).toHaveLength(100);
    expect(qz.stats.wrong[0]).toBe('k104');
  });

  it('повторный ответ, неверный индекс и без вопроса — ничего', () => {
    const qz = make();
    qz.q = null;
    qz.answer(0);
    fixed(qz, Q('a'));
    qz.answer(9);
    expect(qz.stats.total).toBe(0);
    qz.answer(0);
    qz.answer(1);
    expect(qz.stats.total).toBe(1);
    expect(qz.q.pickIdx).toBe(0);
  });

  it('статистика читается из хранилища при создании', () => {
    store.set('quiz', { right: 7, total: 9, wrong: ['x'] });
    expect(make().stats).toEqual({ right: 7, total: 9, wrong: ['x'] });
  });
});

describe('экзамен', () => {
  it('старт: 20 разных вопросов, лимит времени, первый вопрос', () => {
    const qz = make();
    expect(qz.startExam()).toBe(true);
    const ex = qz.exam;
    expect(ex.qs).toHaveLength(EXAM_N);
    const ids = ex.qs.map((q) => (q.sit || '') + '|' + q.text + '|' + (q.sub || ''));
    expect(new Set(ids).size).toBe(EXAM_N);
    expect(ex).toMatchObject({ i: 0, start: now, limit: EXAM_N * EXAM_SEC_PER_Q * 1000, done: false });
    expect(qz.q).toBe(ex.qs[0]);
    ex.qs.forEach(checkQ);
    expect(qz.result).toBeNull();
  });

  it('оставшееся время', () => {
    const qz = make();
    expect(qz.examLeft()).toBe(0);
    qz.startExam();
    expect(qz.examLeft()).toBe(900);
    now += 100_500;
    expect(qz.examLeft()).toBe(800);
    expect(qz.examLeft(now + 10_000_000)).toBe(0);
  });

  it('все ответы верные: зачёт, запись в историю, лучший результат', () => {
    const qz = make();
    qz.startExam();
    for (let i = 0; i < EXAM_N; i++) {
      expect(qz.exam.i).toBe(i);
      now += 10_000;
      qz.examAnswer(qz.q.opts.findIndex((o) => o.ok));
    }
    expect(qz.exam.done).toBe(true);
    expect(qz.result).toMatchObject({ right: 20, total: 20, pct: 100, pass: true, sec: 200, wrong: [] });
    expect(qz.exams[0]).toEqual({ at: 1_000_000, right: 20, total: 20, sec: 200 });
    expect(store.get('exams')).toEqual(qz.exams);
    expect(qz.best.right).toBe(20);
    expect(qz.stats.total).toBe(20);
    // после завершения ответы не принимаются
    qz.examAnswer(0);
    expect(qz.stats.total).toBe(20);
  });

  it('незачёт ниже 80% и разбор ошибок с номерами вопросов', () => {
    const qz = make();
    qz.startExam();
    for (let i = 0; i < EXAM_N; i++) {
      const ok = qz.q.opts.findIndex((o) => o.ok);
      qz.examAnswer(i < 5 ? (ok + 1) % qz.q.opts.length : ok);
    }
    const r = qz.result;
    expect(r).toMatchObject({ right: 15, total: 20, pct: 75, pass: false });
    expect(r.wrong.map((x) => x.n)).toEqual([0, 1, 2, 3, 4]);
  });

  it('ровно 80% — зачёт', () => {
    const qz = make();
    qz.startExam();
    for (let i = 0; i < EXAM_N; i++) {
      const ok = qz.q.opts.findIndex((o) => o.ok);
      qz.examAnswer(i < 4 ? (ok + 1) % qz.q.opts.length : ok);
    }
    expect(qz.result.pass).toBe(true);
  });

  it('время вышло: неотвеченные — ошибки', () => {
    const qz = make();
    qz.startExam();
    qz.examAnswer(qz.q.opts.findIndex((o) => o.ok));
    now += 900_000;
    qz.finishExam();
    const r = qz.result;
    expect(r.right).toBe(1);
    expect(r.wrong).toHaveLength(19);
    expect(r.wrong.every((x) => !x.answered)).toBe(true);
    expect(r.sec).toBe(900);
    qz.finishExam(); // повторно — без второй записи
    expect(qz.exams).toHaveLength(1);
  });

  it('лучший результат — по доле верных; история не больше 20', () => {
    store.set('exams', [{ at: 1, right: 10, total: 20 }, { at: 2, right: 9, total: 10 }, { at: 3, right: 19, total: 20 }]);
    const qz = make();
    expect(qz.best).toEqual({ at: 3, right: 19, total: 20 });
    for (let k = 0; k < 20; k++) {
      qz.startExam();
      qz.finishExam();
    }
    expect(qz.exams).toHaveLength(20);
    expect(make().exams).toHaveLength(20); // сохранено, старые вытеснены
    expect(make().best.right).toBe(0);
  });

  it('без истории — лучшего нет', () => expect(make().best).toBeNull());

  it('выход из экзамена — обычный режим с новым вопросом', () => {
    const qz = make();
    qz.startExam();
    qz.exitExam();
    expect(qz.exam).toBeNull();
    checkQ(qz.q);
  });

  it('не из чего составить экзамен — false', () => {
    const empty = buildIndex({}, {}, 'orlando');
    const qz = make({ idx: () => empty, spec: () => null, faction: () => null });
    expect(qz.startExam()).toBe(false);
    expect(qz.exam).toBeNull();
  });

  it('ответ без экзамена — игнорируется', () => {
    const qz = make();
    qz.next();
    qz.examAnswer(0);
    expect(qz.stats.total).toBe(0);
  });
});
