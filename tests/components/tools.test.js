import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireEvent, within } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import ToolModal from '../../src/components/tools/ToolModal.svelte';
import Quiz from '../../src/components/tools/Quiz.svelte';
import { QuizSession, EXAM_N } from '../../src/lib/quiz.svelte.js';
import { toastState } from '../../src/lib/toast.svelte.js';
import { store } from '../../src/lib/storage.js';
import { makeApp, renderWithApp } from '../helpers/app.js';

afterEach(() => vi.useRealTimers());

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

function openQuiz(setup) {
  const app = makeApp(setup);
  app.quiz = new QuizSession({ idx: () => app.idx, spec: () => app.spec, faction: () => app.faction, random: seeded(7), clock: () => Date.now() });
  app.openTool('quiz');
  const r = renderWithApp(Quiz, app);
  const $ = (sel) => r.container.querySelector(sel);
  const $$ = (sel) => [...r.container.querySelectorAll(sel)];
  return { app, qz: app.quiz, $, $$, ...r };
}
const okIdx = (q) => q.opts.findIndex((o) => o.ok);

describe('Тренажёр', () => {
  it('вопрос с вариантами, счёт 0 из 0', () => {
    const { $, $$, qz } = openQuiz();
    expect(qz.q).toBeTruthy();
    expect($('.qz-q')).toHaveTextContent(qz.q.text);
    const opts = $$('.qz-opt');
    expect(opts).toHaveLength(qz.q.opts.length);
    expect(opts.map((o) => o.querySelector('kbd').textContent)).toEqual(opts.map((_, i) => String(i + 1)));
    expect($('.qz-score')).toHaveTextContent('✓ 0 из 0');
  });

  it('верный ответ: «Верно», подсветка, счёт; «Дальше» — новый вопрос', async () => {
    const { $, $$, qz } = openQuiz();
    const first = qz.q;
    const k = okIdx(first);
    await fireEvent.click($$('.qz-opt')[k]);
    expect($('.qz-exp')).toHaveClass('ok');
    expect($('.qz-exp > b')).toHaveTextContent('Верно');
    expect($$('.qz-opt')[k]).toHaveClass('ok');
    expect($$('.qz-opt').every((b) => b.disabled)).toBe(true);
    expect($('.qz-score')).toHaveTextContent('✓ 1 из 1 · 100%');
    await fireEvent.click(within($('.qz-exp')).getByText('Дальше'));
    expect(qz.q).not.toBe(first);
    expect($('.qz-exp')).toBeNull();
  });

  it('неверный ответ: «Неверно», выбранный — bad, верный — ok, ошибка запомнена', async () => {
    const { $, $$, qz } = openQuiz();
    const k = okIdx(qz.q);
    const wrong = (k + 1) % qz.q.opts.length;
    await fireEvent.click($$('.qz-opt')[wrong]);
    expect($('.qz-exp')).toHaveClass('bad');
    expect($$('.qz-opt')[wrong]).toHaveClass('bad');
    expect($$('.qz-opt')[k]).toHaveClass('ok');
    expect($('.qz-score')).toHaveTextContent('✓ 0 из 1 · 0%');
    expect(store.get('quiz').total).toBe(1);
  });

  it('клавиши: 1–4 — ответ, Enter — дальше', async () => {
    const { qz } = openQuiz();
    const first = qz.q;
    await fireEvent.keyDown(window, { key: '1', code: 'Digit1' });
    expect(qz.q.answered).toBe(true);
    expect(qz.q.pickIdx).toBe(0);
    await fireEvent.keyDown(window, { key: 'Enter', code: 'Enter' });
    expect(qz.q).not.toBe(first);
    expect(qz.q.answered).toBeFalsy();
  });

  it('клавиши не работают, когда окно тренажёра закрыто', async () => {
    const { qz, app } = openQuiz();
    app.modal = null;
    await fireEvent.keyDown(window, { key: '1', code: 'Digit1' });
    expect(qz.q.answered).toBeFalsy();
  });

  it('темы: переключение и «Закон фракции» с названием фракции', async () => {
    const { $$, qz, container } = openQuiz(() => localStorage.setItem('ogh.settings', JSON.stringify({ faction: 'fib' })));
    const labels = $$('.qz-scope .cm').map((b) => b.textContent);
    expect(labels).toEqual(['Всё', 'Ситуации', 'УК', 'ПК и сроки', 'Правила', 'FIB']);
    await fireEvent.click(within(container).getByText('УК'));
    expect(qz.scope).toBe('uk');
    expect(within(container).getByText('УК')).toHaveClass('on');
    expect(qz.q.item.docId).toBe('uk');
    expect(container.textContent).toContain('по теме «УК»');
  });

  it('«Открыть статью» после ответа — статья в основном окне', async () => {
    const { $, $$, qz, app } = openQuiz();
    await fireEvent.click(within(document.body).getByText('УК'));
    await fireEvent.click($$('.qz-opt')[0]);
    await fireEvent.click(within($('.qz-exp')).getByText('Открыть статью'));
    expect(app.modal).toBeNull();
    expect(app.open).toBe(qz.q.item);
  });

  it('экзамен: 20 вопросов, прогресс, итог «Зачёт», лучший результат', async () => {
    const { $, $$, qz, container } = openQuiz();
    await fireEvent.click(within(container).getByText(/^Экзамен: 20 вопросов за 15 мин/));
    expect($('.qz-prog')).toHaveTextContent('Вопрос 1 из 20');
    expect($('.qz-timer')).toHaveTextContent('15:00');
    for (let i = 0; i < EXAM_N; i++) {
      // в экзамене подсказки не показываются
      expect($('.qz-exp')).toBeNull();
      await fireEvent.click($$('.qz-opt')[okIdx(qz.q)]);
    }
    expect($('.qz-result')).toHaveClass('ok');
    expect($('.qz-result')).toHaveTextContent('20 из 20');
    expect($('.qz-result em')).toHaveTextContent('Зачёт');
    expect(container.textContent).toContain('Без ошибок');
    await fireEvent.click(within(container).getByText('Обычный режим'));
    expect(qz.exam).toBeNull();
    expect(container.textContent).toContain('лучший 20/20');
    expect(container.textContent).toContain('последний 20/20');
  });

  it('экзамен: ошибки в разборе, «Незачёт», клавиши 1–4', async () => {
    const { $, $$, qz, container } = openQuiz();
    await fireEvent.click(within(container).getByText(/^Экзамен/));
    for (let i = 0; i < EXAM_N; i++) {
      const k = okIdx(qz.q);
      const pick = i < 10 ? (k + 1) % qz.q.opts.length : k;
      await fireEvent.keyDown(window, { key: String(pick + 1), code: 'Digit' + (pick + 1) });
    }
    expect($('.qz-result')).toHaveClass('bad');
    expect($('.qz-result em')).toHaveTextContent('Незачёт');
    expect(container.textContent).toContain('Разбор ошибок · 10');
    expect($$('.qz-rev')).toHaveLength(10);
    // Enter — ещё экзамен
    await fireEvent.keyDown(window, { key: 'Enter', code: 'Enter' });
    expect($('.qz-prog')).toHaveTextContent('Вопрос 1 из 20');
  });

  it('экзамен по времени: неотвеченные — «время вышло»', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const { $, container } = openQuiz();
    await fireEvent.click(within(container).getByText(/^Экзамен/));
    vi.advanceTimersByTime(60_000);
    flushSync();
    expect($('.qz-timer')).toHaveTextContent('14:00');
    vi.advanceTimersByTime(14 * 60_000);
    flushSync();
    expect(container.textContent).toContain('0 из 20');
    expect(container.textContent).toContain('нет ответа — время вышло');
  });

  it('завершить экзамен досрочно', async () => {
    const { qz, container } = openQuiz();
    await fireEvent.click(within(container).getByText(/^Экзамен/));
    await fireEvent.click(within(container).getByText('Завершить'));
    expect(qz.exam.done).toBe(true);
    expect(container.querySelector('.qz-result')).not.toBeNull();
  });

  it('пустая база — «Нет вопросов» и экзамен не начинается', async () => {
    const app = makeApp();
    app.quiz = new QuizSession({ idx: () => ({ items: [] }), spec: () => null, faction: () => null, random: seeded(1) });
    app.openTool('quiz');
    const { container } = renderWithApp(Quiz, app);
    expect(container.textContent).toContain('Нет вопросов');
    await fireEvent.click(within(container).getByText(/^Экзамен/));
    expect(toastState.text).toBe('Не из чего составить экзамен — выбери другую тему');
  });

  it('идущий экзамен переживает закрытие окна', async () => {
    const { qz, container, unmount, app } = openQuiz();
    await fireEvent.click(within(container).getByText(/^Экзамен/));
    await fireEvent.click(container.querySelectorAll('.qz-opt')[0]);
    unmount();
    const r2 = renderWithApp(Quiz, app);
    expect(qz.exam.i).toBe(1);
    expect(r2.container.querySelector('.qz-prog')).toHaveTextContent('Вопрос 2 из 20');
  });
});

describe('ToolModal', () => {
  it('журнал задержаний: пусто, затем записи, копирование, удаление с подтверждением', async () => {
    const t = new Date(2026, 4, 10, 14, 0).getTime();
    store.set('proclog', [{ start: t, end: t + 20 * 60e3, title: 'Задержание', log: [{ t, text: 'Начато задержание' }] }]);
    const app = makeApp();
    app.openTool('journal');
    const { container } = renderWithApp(ToolModal, app);
    expect(within(document.body).getByRole('dialog', { name: 'Журнал задержаний' })).toBeInTheDocument();
    expect(container.querySelector('.jr-head')).toHaveTextContent('20 мин');
    await fireEvent.click(within(container).getByText('Копировать хронологию'));
    await vi.waitFor(() => expect(globalThis.__clipboard.text).toMatch(/^Задержание — .+ \(20 мин\)\n.+ — Начато задержание$/));
    await fireEvent.click(within(container).getByText('Ответ на жалобу'));
    await vi.waitFor(() => expect(globalThis.__clipboard.text).toMatch(/^Ответ на жалобу по задержанию/));
    await fireEvent.click(within(container).getByText('Удалить'));
    expect(within(container).getByText('Точно удалить?')).toBeInTheDocument();
    await fireEvent.click(within(container).getByText('Точно удалить?'));
    expect(store.get('proclog')).toEqual([]);
    expect(container.textContent).toContain('Журнал пуст');
  });

  it('отыгровки: клик копирует строку с нужным родом', async () => {
    const app = makeApp(() => localStorage.setItem('ogh.settings', JSON.stringify({ faction: 'lspd' })));
    app.openTool('rp');
    const { container } = renderWithApp(ToolModal, app);
    // права задержанного из ПК 17 ч.3
    expect(container.textContent).toContain('Права задержанного (ПК 17 ч.3)');
    const line = [...container.querySelectorAll('.rp-line')].find((b) => b.textContent.startsWith('/me'));
    await fireEvent.click(line);
    await vi.waitFor(() => expect(globalThis.__clipboard.text).toBe(line.textContent));
    expect(line).toHaveClass('done');
    await fireEvent.click(container.querySelector('.rp-top input[type="checkbox"]'));
    expect(app.settings.rpFemale).toBe(true);
  });

  it('«Что изменилось»: список по документам, клик открывает статью', async () => {
    const app = makeApp();
    app.changes = { at: Date.now(), dbDate: '2026-11-14T00:00:00Z', source: 'Protocol-Data', changed: [{ key: 'uk:12.8:1', old: 'x' }], added: ['pk:17:1'], removed: [{ key: 'uk:99:1', text: 'Удалённая статья' }], seen: false };
    app.openTool('changes');
    const { container } = renderWithApp(ToolModal, app);
    expect(container.textContent).toContain('Изменено · 1');
    expect(container.textContent).toContain('Новое · 1');
    expect(container.textContent).toContain('Удалено · 1');
    expect(container.querySelector('.chg-rm')).toHaveTextContent('uk 99 Удалённая статья');
    await fireEvent.click(container.querySelector('.chg-item'));
    expect(app.open.key).toBe('uk:12.8:1');
    expect(app.modal).toBeNull();
  });

  it('«Что изменилось» без изменений', () => {
    const app = makeApp();
    app.openTool('changes');
    const { container } = renderWithApp(ToolModal, app);
    expect(container.textContent).toContain('Изменений нет');
  });
});
