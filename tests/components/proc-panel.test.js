import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import ProcPanel from '../../src/components/proc/ProcPanel.svelte';
import { ProcEngine, MIN } from '../../src/lib/proc/engine.svelte.js';
import { procSpec, loadJournal } from '../../src/lib/proc/spec.js';
import { loadIdx } from '../helpers/db.js';

const SPEC = procSpec(loadIdx(), { detain: 'Свой пункт' });
const T0 = new Date(2026, 4, 10, 14, 0, 0).getTime();
let toast, beep;

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  toast = vi.fn();
  beep = vi.fn();
});
afterEach(() => vi.useRealTimers());

function setup(stage = 'detain') {
  const engine = new ProcEngine({ spec: () => SPEC, toast, beep, clock: () => Date.now() });
  if (stage) engine.start(stage);
  const r = render(ProcPanel, { props: { engine, keys: { detain: 'Ctrl+1', arrest: 'Ctrl+2' } } });
  const $ = (sel) => r.container.querySelector(sel);
  const $$ = (sel) => [...r.container.querySelectorAll(sel)];
  const advance = (ms) => {
    vi.advanceTimersByTime(ms);
    flushSync();
  };
  return { engine, $, $$, advance, ...r };
}

describe('ProcPanel', () => {
  it('без процесса ничего не рисует', () => {
    const { container } = setup(null);
    expect(container.querySelector('.pr')).toBeNull();
  });

  it('задержание: процессуальный час, шаги, подсказка клавиш', () => {
    const { $, $$ } = setup();
    expect($('.pr-hour')).toHaveTextContent('Процессуальный час');
    expect($('.pr-hour b')).toHaveTextContent('60:00');
    expect($('.pr-hour')).toHaveAttribute('title', 'ПК 15 ч.1 · ПК 20');
    const steps = $$('.pr-step');
    expect(steps).toHaveLength(SPEC.detain.length);
    expect(steps[0]).toHaveClass('next');
    expect(steps[0]).toHaveAttribute('aria-checked', 'false');
    expect($$('.pr-tag').map((x) => x.textContent)).toEqual(['практика', 'практика', 'свой']);
    expect($('.pr-why')).toHaveTextContent(/^ПК 12 ч\.2 а\): только после зачитки прав/);
    expect($('.pr-hint')).toHaveTextContent('ПК 17 ч.1 · ПГО 1.8 · Ctrl+1 отметить шаг · Ctrl+2 арест');
    expect($('[data-pr="t:lawyer"]')).toHaveTextContent('Адвокат · 10 мин');
    expect($('[data-pr="t:call"]')).toHaveTextContent('Звонок · 3 мин');
    expect($('[data-pr="t:prosecutor"]')).toHaveTextContent('Прокурор · 15 мин');
  });

  it('время идёт, мало времени — подсветка, истёк — «истёк»', () => {
    const { $, advance } = setup();
    advance(65_000);
    expect($('.pr-hour b')).toHaveTextContent('58:55');
    expect($('.pr-hour')).not.toHaveClass('low');
    advance(49 * MIN);
    expect($('.pr-hour')).toHaveClass('low');
    advance(10 * MIN);
    expect($('.pr-hour b')).toHaveTextContent('истёк');
    expect($('.pr-hour')).toHaveClass('over');
  });

  it('клик по шагу отмечает его, следующий шаг сдвигается; пробел тоже', async () => {
    const { $$, engine } = setup();
    await fireEvent.click($$('.pr-step')[0]);
    expect($$('.pr-step')[0]).toHaveClass('done');
    expect($$('.pr-step')[0]).toHaveAttribute('aria-checked', 'true');
    expect($$('.pr-step')[1]).toHaveClass('next');
    await fireEvent.keyDown($$('.pr-step')[1], { key: ' ' });
    expect(engine.view.doneN).toBe(2);
    await fireEvent.click($$('.pr-step')[0]);
    expect($$('.pr-step')[0]).not.toHaveClass('done');
    expect($$('.pr-step')[0]).toHaveClass('next');
  });

  it('адвокат: таймер, заморозка часа, «приехал», убрать', async () => {
    const { $, advance } = setup();
    await fireEvent.click($('[data-pr="t:lawyer"]'));
    expect($('.pr-t')).toHaveTextContent('Адвокат10:00');
    expect($('.pr-hour')).toHaveClass('paused');
    expect($('.pr-hour')).toHaveTextContent('заморожен');
    advance(2 * MIN);
    expect($('.pr-t b')).toHaveTextContent('08:00');
    expect($('.pr-hour b')).toHaveTextContent('60:00');
    await fireEvent.click($('[data-pr="arrived:lawyer"]'));
    expect($('.pr-t')).toHaveClass('ok');
    expect($('.pr-t')).toHaveTextContent('Адвокат на месте—');
    expect($('[data-pr="arrived:lawyer"]')).toBeNull();
    await fireEvent.click($('[data-pr="remove:lawyer"]'));
    expect($('.pr-t')).toBeNull();
    expect($('.pr-hour')).not.toHaveClass('paused');
  });

  it('звонок: меньше минуты — подсветка, истёк — «время»', async () => {
    const { $, advance } = setup();
    await fireEvent.click($('[data-pr="t:call"]'));
    expect($('[data-pr="arrived:call"]')).toBeNull(); // у звонка нет «приехал»
    advance(2.5 * MIN);
    expect($('.pr-t')).toHaveClass('low');
    advance(MIN);
    expect($('.pr-t')).toHaveClass('over');
    expect($('.pr-t b')).toHaveTextContent('время');
    expect(beep).toHaveBeenCalledWith(3);
  });

  it('арест: прогресс шагов, кнопки КПЗ, таймер КПЗ', async () => {
    const { $, $$, engine } = setup();
    await fireEvent.click($('[data-pr="arrest"]'));
    expect(engine.view.stage).toBe('arrest');
    expect($('.pr-hour')).toHaveClass('arrest');
    expect($('.pr-hour b')).toHaveTextContent(`0/${SPEC.arrest.length}`);
    expect($('[data-pr="t:lawyer"]')).toBeNull();
    expect($$('[data-pr^="kpz:"]').map((b) => b.textContent)).toEqual(['1★', '2★', '3★', '4★', '5★']);
    expect($('[data-pr="kpz:3"]')).toHaveAttribute('title', '30 мин');
    await fireEvent.click($$('.pr-step')[0]);
    expect($('.pr-hour b')).toHaveTextContent(`1/${SPEC.arrest.length}`);
    await fireEvent.click($('[data-pr="kpz:2"]'));
    expect($('.pr-t')).toHaveTextContent('КПЗ ★★20:00');
    expect($('.pr-t')).toHaveAttribute('title', 'ПГО 1.21');
  });

  it('свернуть и развернуть', async () => {
    const { $ } = setup();
    await fireEvent.click($('[data-pr="fold"]'));
    expect($('.pr-body')).toBeNull();
    expect($('[data-pr="fold"]')).toHaveTextContent('▸');
    await fireEvent.click($('[data-pr="fold"]'));
    expect($('.pr-body')).not.toBeNull();
  });

  it('завершить — панель исчезает, запись в журнале', async () => {
    const { $, container } = setup();
    await fireEvent.click($('[data-pr="stop"]'));
    expect(container.querySelector('.pr')).toBeNull();
    expect(loadJournal()[0]).toMatchObject({ title: 'Задержание', start: T0 });
  });
});
