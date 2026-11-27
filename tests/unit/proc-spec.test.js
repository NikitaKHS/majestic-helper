import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { procSpec, JOURNAL_KEY, loadJournal, saveJournal, journalText, complaintText, hhmmss, ddmm } from '../../src/lib/proc/spec.js';
import { buildIndex } from '../../src/lib/db.js';
import { loadIdx, memStorage } from '../helpers/db.js';

const idx = loadIdx();
// база без ПК и ПГО — сроки по умолчанию
const bare = buildIndex({ uk: { title: 'УК', parts: [{ chapters: [{ articles: [{ num: '1', title: 'x', parts: [] }] }] }] } }, {}, 'miami');

let ls;
beforeEach(() => {
  ls = memStorage();
  vi.stubGlobal('localStorage', ls);
});
afterEach(() => vi.unstubAllGlobals());

describe('procSpec', () => {
  const s = procSpec(idx);

  it('сроки и ссылки из базы Orlando', () => {
    expect(s.ok).toBe(true);
    expect(s.hour).toEqual({ min: 60, ref: 'ПК 15 ч.1 · ПК 20' });
    expect(s.lawyer).toEqual({ min: 10, ref: 'ПК 17 ч.4' });
    expect(s.call).toEqual({ min: 3, ref: 'ПК 17 ч.5' });
    expect(s.prosecutor).toEqual({ min: 15, ref: 'ПК 19 ч.1' });
    expect(s.kpzPer).toEqual({ min: 10, ref: 'ПГО 1.21' });
  });

  it('шаги задержания: ПК 17 ч.1 по порядку + ПГО 1.8 + практика', () => {
    const law = s.detain.filter((x) => !x.kind);
    expect(law[0].text).toBe('Надеть наручники на подозреваемого');
    expect(law.filter((x) => x.ref === 'ПК 17 ч.1').length).toBeGreaterThanOrEqual(8);
    expect(law.at(-1)).toMatchObject({ ref: 'ПГО 1.8', text: 'Озвучить требования, права и статьи в голосовой чат' });
    // «согласно …» в конце шага срезано
    expect(s.detain.some((x) => /согласно[^)]*\)?\s*$/i.test(x.text))).toBe(false);
  });

  it('шаги практики встают после якорного шага закона', () => {
    const i = s.detain.findIndex((x) => x.kind === 'practice' && /ПМП/.test(x.text));
    expect(s.detain[i - 1].text).toMatch(/наручник/i);
    const j = s.detain.findIndex((x) => x.kind === 'practice' && /Первичный опрос/.test(x.text));
    expect(s.detain[j - 1].text).toMatch(/миранд/i);
    expect(s.detain[j]).toMatchObject({ ref: 'ПК 12 ч.2 а)' });
    expect(s.detain[j].why).toMatch(/зачитки прав/);
  });

  it('у каждого шага уникальный ключ вида kind:текст', () => {
    const keys = s.detain.map((x) => x.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(s.detain[0].key).toBe('law:Надеть наручники на подозреваемого');
    expect(s.detain.every((x) => x.key.length <= 'practice:'.length + 80)).toBe(true);
  });

  it('арест: ПК 27 ч.1', () => {
    expect(s.arrest.map((x) => x.text)[0]).toBe('Совершить вторичный обыск');
    expect(s.arrest.every((x) => x.ref === 'ПК 27 ч.1')).toBe(true);
    expect(s.arrest).toHaveLength(5);
  });

  it('без практики и со своими пунктами: маркеры и нумерация срезаются, пустые строки пропускаются', () => {
    const s2 = procSpec(idx, { practice: false, detain: '1. Доложить в рацию\n- Эвакуировать\r\n\n   \n2) Третий', arrest: '• Отчёт' });
    expect(s2.detain.some((x) => x.kind === 'practice')).toBe(false);
    expect(s2.detain.filter((x) => x.kind === 'own').map((x) => x.text)).toEqual(['Доложить в рацию', 'Эвакуировать', 'Третий']);
    expect(s2.detain.at(-1)).toEqual({ text: 'Третий', ref: '', kind: 'own', key: 'own:Третий' });
    expect(s2.arrest.at(-1).text).toBe('Отчёт');
  });

  it('свои пункты: не больше 15, каждый до 200 символов', () => {
    const many = Array.from({ length: 20 }, (_, i) => `Пункт ${i} ` + 'я'.repeat(300)).join('\n');
    const own = procSpec(idx, { arrest: many }).arrest.filter((x) => x.kind === 'own');
    expect(own).toHaveLength(15);
    expect(own.every((x) => x.text.length === 200)).toBe(true);
  });

  it('другой сервер без нужных статей: значения по умолчанию без ссылок, практика в конце', () => {
    const b = procSpec(bare);
    expect(b.ok).toBe(false);
    expect(b.hour).toEqual({ min: 60, ref: '' });
    expect(b.lawyer).toEqual({ min: 10, ref: '' });
    expect(b.call.min).toBe(3);
    expect(b.prosecutor.min).toBe(15);
    expect(b.kpzPer).toEqual({ min: 10, ref: 'ПГО 1.21' });
    expect(b.detain.map((x) => x.kind)).toEqual(['practice', 'practice']);
    expect(b.detain[1].ref).toBe(''); // ПК 12 не найден — без ссылки
    expect(b.arrest).toEqual([]);
  });
});

describe('журнал', () => {
  it('ключ хранилища совместим с прежними версиями', () => expect(JOURNAL_KEY).toBe('ogh.proclog'));
  it('пусто / битый JSON — пустой список', () => {
    expect(loadJournal()).toEqual([]);
    ls.setItem(JOURNAL_KEY, 'oops');
    expect(loadJournal()).toEqual([]);
  });
  it('круговой путь и предел 50', () => {
    saveJournal([{ start: 1 }, { start: 2 }]);
    expect(loadJournal()).toEqual([{ start: 1 }, { start: 2 }]);
    saveJournal(Array.from({ length: 70 }, (_, i) => ({ start: i })));
    expect(loadJournal()).toHaveLength(50);
    expect(loadJournal()[0].start).toBe(0);
  });
  it('ошибка записи не бросается', () => {
    vi.stubGlobal('localStorage', { setItem() { throw new Error('quota'); }, getItem: () => null });
    expect(() => saveJournal([{ start: 1 }])).not.toThrow();
  });
});

const T0 = new Date(2026, 4, 10, 14, 0, 0).getTime();
const at = (min) => T0 + min * 60e3;

describe('journalText', () => {
  it('заголовок с датой, интервалом и длительностью, затем хронология', () => {
    const e = { start: T0, end: at(25), title: 'Задержание и арест', log: [{ t: at(1), text: '✓ Надеть наручники' }, { t: at(25), text: 'Процесс завершён' }] };
    const lines = journalText(e).split('\n');
    expect(lines[0]).toBe(`Задержание и арест — ${ddmm(T0)}, ${hhmmss(T0)}–${hhmmss(at(25))} (25 мин)`);
    expect(lines[1]).toBe(`${hhmmss(at(1))} — ✓ Надеть наручники`);
    expect(lines).toHaveLength(3);
  });
  it('идущий процесс и запись без заголовка и лога', () => {
    vi.useFakeTimers({ now: at(7) });
    expect(journalText({ start: T0 })).toBe(`Задержание — ${ddmm(T0)}, ${hhmmss(T0)}–идёт (7 мин)`);
    vi.useRealTimers();
  });
  it('время в формате ЧЧ:ММ:СС', () => expect(hhmmss(T0)).toMatch(/^14:00:00$/));
});

describe('complaintText', () => {
  const spec = procSpec(idx);
  const full = {
    start: T0, end: at(40), title: 'Задержание и арест',
    log: [
      { t: at(0), text: 'Начато задержание — процессуальный час 60 мин' },
      { t: at(1), text: '✓ Надеть наручники на подозреваемого' },
      { t: at(3), text: '✓ Разъяснить квалификацию правонарушения и зачитать права (миранда)' },
      { t: at(4), text: 'Адвокат: запрошен, ожидание 10 мин (ПК 17 ч.4) — процессуальный час заморожен' },
      { t: at(9), text: 'Адвокат на месте' },
      { t: at(10), text: 'Звонок: запрошен, ожидание 3 мин (ПК 17 ч.5)' },
      { t: at(12), text: 'Прокурор: запрошен, ожидание 15 мин (ПК 19 ч.1) — процессуальный час заморожен' },
      { t: at(20), text: 'Прокурор на месте' },
      { t: at(30), text: 'Переход к аресту' },
      { t: at(35), text: 'Помещён в КПЗ: 3★ — 30 мин (ПГО 1.21)' },
      { t: at(40), text: 'Процесс завершён' },
    ],
  };

  it('полный процесс: все пункты со ссылками и временем', () => {
    const t = complaintText(full, spec);
    expect(t.split('\n')[0]).toBe(`Ответ на жалобу по задержанию от ${ddmm(T0)}`);
    expect(t).toContain(`провёл задержание и арест ${ddmm(T0)} в ${hhmmss(T0)}–${hhmmss(at(40))} (40 мин)`);
    expect(t).toContain('— порядок задержания соблюдён (ПК 17 ч.1): отмечено шагов — 2');
    expect(t).toContain(`права задержанному зачитаны в ${hhmmss(at(3))} (ПК 17 ч.1)`);
    expect(t).toContain(`вызван адвокат в ${hhmmss(at(4))}, прибыл в ${hhmmss(at(9))}; на время ожидания процессуальный час был заморожен (ПК 17 ч.4)`);
    expect(t).toContain(`предоставлен телефонный звонок в ${hhmmss(at(10))} (ПК 17 ч.5)`);
    expect(t).toContain(`вызваны руководство и прокурор в ${hhmmss(at(12))}, прокурор прибыл в ${hhmmss(at(20))} (ПК 19 ч.1)`);
    expect(t).toContain(`в ${hhmmss(at(30))} принято решение об аресте — до истечения процессуального часа (ПК 15 ч.1 · ПК 20)`);
    expect(t).toContain(`помещён в КПЗ в ${hhmmss(at(35))}: 3★ — 30 мин (ПГО 1.21)`);
    expect(t).not.toContain('процессуальный час не превышен'); // был арест
    // хронология целиком
    for (const x of full.log) expect(t).toContain(`${hhmmss(x.t)} — ${x.text}`);
    expect(t.trim().endsWith('Считаю жалобу необоснованной. [Дополнительные пояснения]')).toBe(true);
  });

  it('адвокат не приехал', () => {
    const e = { start: T0, end: at(20), log: [
      { t: at(1), text: 'Адвокат: запрошен, ожидание 10 мин (ПК 17 ч.4)' },
      { t: at(11), text: 'Адвокат не приехал — задержание продолжается, право реализовано' },
    ] };
    expect(complaintText(e, spec)).toContain(`в отведённое время не прибыл (${hhmmss(at(11))}) — право на защиту считается реализованным`);
  });

  it('без ареста и без истечения часа — «час не превышен» с длительностью', () => {
    const e = { start: T0, end: at(15), log: [{ t: at(1), text: '✓ Надеть наручники на подозреваемого' }] };
    expect(complaintText(e, spec)).toContain('процессуальный час не превышен (ПК 15 ч.1 · ПК 20): общая длительность — 15 мин');
  });

  it('час истёк — пункт «не превышен» не пишется', () => {
    const e = { start: T0, end: at(65), log: [{ t: at(60), text: 'Процессуальный час истёк — отпустить задержанного или перейти к аресту (ПК 20)' }] };
    expect(complaintText(e, spec)).not.toContain('не превышен');
  });

  it('без spec (не Orlando): без ссылок, ссылки из записей журнала остаются', () => {
    const t = complaintText(full, procSpec(bare));
    expect(t).not.toContain('порядок задержания соблюдён');
    expect(t).toContain(`права задержанному зачитаны в ${hhmmss(at(3))};`);
    expect(t).toContain('(ПК 17 ч.4)'); // из текста записи
    expect(t).not.toContain('процессуальный час не превышен');
    expect(t).toContain(`в ${hhmmss(at(30))} принято решение об аресте — до истечения процессуального часа;`);
  });

  it('запрос без ссылки в тексте — ссылка по умолчанию', () => {
    const e = { start: T0, end: at(5), log: [{ t: at(1), text: 'Звонок: запрошен, ожидание 3 мин' }, { t: at(2), text: 'Прокурор: запрошен' }, { t: at(3), text: 'Адвокат: запрошен' }] };
    const t = complaintText(e, null);
    expect(t).toContain(`звонок в ${hhmmss(at(1))} (ПК 17)`);
    expect(t).toContain('(ПК 19)');
    expect(t).toMatch(/заморожен \(ПК 17\)/);
  });

  it('пустой журнал — заготовка для ручного заполнения', () => {
    const t = complaintText({ start: T0, end: at(1) }, null);
    expect(t).toContain('— [опиши действия и укажи нормы]');
    expect(t).toContain('провёл задержание');
  });
});
