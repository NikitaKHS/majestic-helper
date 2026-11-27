import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ProcEngine, MIN, PROC_KEY, beep } from '../../src/lib/proc/engine.svelte.js';
import { procSpec, loadJournal } from '../../src/lib/proc/spec.js';
import { loadIdx, memStorage } from '../helpers/db.js';

const SPEC = procSpec(loadIdx());
const T0 = new Date(2026, 4, 10, 14, 0, 0).getTime();

let ls, toast, beepFn, onChange, spec;
function make(o = {}) {
  return new ProcEngine({ spec: () => spec, toast, beep: beepFn, onChange, clock: () => Date.now(), ...o });
}
const advance = (ms) => vi.advanceTimersByTime(ms);
const saved = () => JSON.parse(ls.getItem(PROC_KEY));
const logTexts = (e) => e.p.log.map((x) => x.text);

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  ls = memStorage();
  vi.stubGlobal('localStorage', ls);
  toast = vi.fn();
  beepFn = vi.fn();
  onChange = vi.fn();
  spec = SPEC;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('старт и вид', () => {
  it('без процесса: неактивен, вида нет', () => {
    const e = make();
    expect(e.active).toBe(false);
    expect(e.view).toBeNull();
    expect(e.now).toBe(T0);
  });

  it('start(detain): процессуальный час, запись в журнал процесса, сохранение, уведомления', () => {
    const e = make();
    e.start('detain');
    expect(e.active).toBe(true);
    expect(onChange).toHaveBeenCalledWith(true);
    expect(toast).toHaveBeenCalledWith('Задержание начато — процессуальный час пошёл', 'ok');
    expect(logTexts(e)).toEqual(['Начато задержание — процессуальный час 60 мин']);
    const v = e.view;
    expect(v).toMatchObject({ stage: 'detain', open: true, paused: false, hourLeft: 60 * MIN, hourTotal: 60 * MIN, hourRef: 'ПК 15 ч.1 · ПК 20', doneN: 0, timers: [] });
    expect(v.steps).toHaveLength(SPEC.detain.length);
    expect(v.refs).toBe('ПК 17 ч.1 · ПГО 1.8');
    expect(saved()).toMatchObject({ stage: 'detain', start: T0, began: T0, paused: 0 });
  });

  it('start(arrest) — без часа', () => {
    const e = make();
    e.start('arrest');
    expect(toast).toHaveBeenCalledWith('Арест: чек-лист открыт', 'ok');
    expect(logTexts(e)).toEqual(['Начат арест']);
    expect(e.view.stage).toBe('arrest');
    expect(e.view.hourLeft).toBe(0);
    expect(e.view.refs).toBe('ПК 27 ч.1');
  });

  it('без базы: вид null, тик ничего не делает, в журнале час по умолчанию', () => {
    spec = null;
    const e = make();
    e.start('detain');
    expect(logTexts(e)).toEqual(['Начато задержание — процессуальный час 60 мин']);
    expect(e.view).toBeNull();
    advance(5000);
    expect(e.now).toBe(T0); // интервал не запущен
  });

  it('тикает раз в секунду, now обновляется', () => {
    const e = make();
    e.start('detain');
    advance(3000);
    expect(e.now).toBe(T0 + 3000);
    expect(e.view.hourLeft).toBe(60 * MIN - 3000);
  });
});

describe('шаги', () => {
  it('nextStep отмечает первый неотмеченный, toggleStep снимает', () => {
    const e = make();
    e.start('detain');
    e.nextStep();
    e.nextStep();
    expect(e.view.doneN).toBe(2);
    expect(e.view.steps.slice(0, 3).map((x) => x.done)).toEqual([true, true, false]);
    e.toggleStep(0);
    expect(e.view.steps[0].done).toBe(false);
    e.nextStep();
    expect(e.view.steps[0].done).toBe(true);
    const log = logTexts(e);
    expect(log[1]).toBe('✓ ' + SPEC.detain[0].text);
    expect(log).toContain('Снята отметка: ' + SPEC.detain[0].text);
    expect(saved().done.detain).toContain(SPEC.detain[0].key);
  });

  it('все шаги отмечены — уведомление', () => {
    const e = make();
    e.start('arrest');
    for (let i = 0; i < SPEC.arrest.length; i++) e.nextStep();
    toast.mockClear();
    e.nextStep();
    expect(toast).toHaveBeenCalledWith('Все шаги отмечены');
  });

  it('несуществующий шаг и без процесса — ничего', () => {
    const e = make();
    e.toggleStep(0);
    e.nextStep();
    e.start('detain');
    e.toggleStep(999);
    expect(e.view.doneN).toBe(0);
  });

  it('старые записи с индексами шагов переводятся на ключи', () => {
    ls.setItem(PROC_KEY, JSON.stringify({ stage: 'detain', start: T0, paused: 0, pauseSince: 0, done: { detain: [0, 2], arrest: [] }, timers: [], open: true, log: [] }));
    const e = make();
    expect(e.view.steps.filter((x) => x.done).map((x) => x.key)).toEqual([SPEC.detain[0].key, SPEC.detain[2].key]);
    e.nextStep();
    expect(e.p.done.detain).toEqual([SPEC.detain[0].key, SPEC.detain[2].key, SPEC.detain[1].key]);
  });

  it('свои пункты из настроек — после изменения spec шаги пересчитываются, отметки по ключу сохраняются', () => {
    const e = make();
    e.start('detain');
    e.nextStep();
    spec = procSpec(loadIdx(), { practice: false, detain: 'Свой пункт' });
    e.refresh();
    expect(e.view.steps[0].done).toBe(true);
    expect(e.view.steps.at(-1)).toMatchObject({ text: 'Свой пункт', kind: 'own', done: false });
    expect(onChange).toHaveBeenLastCalledWith(true);
  });
});

describe('таймеры и заморозка часа', () => {
  it('адвокат замораживает час до снятия таймера', () => {
    const e = make();
    e.start('detain');
    advance(10 * MIN);
    e.addTimer('lawyer');
    expect(e.view.paused).toBe(true);
    expect(e.view.timers[0]).toMatchObject({ id: 'lawyer', label: 'Адвокат', ref: 'ПК 17 ч.4', freeze: true, left: 10 * MIN });
    expect(logTexts(e).at(-1)).toBe('Адвокат: запрошен, ожидание 10 мин (ПК 17 ч.4) — процессуальный час заморожен');
    advance(5 * MIN);
    expect(e.view.hourLeft).toBe(50 * MIN); // час стоит
    e.timerAct('lawyer', 'arrived');
    expect(e.view.timers[0]).toMatchObject({ arrived: true, label: 'Адвокат на месте' });
    expect(logTexts(e).at(-1)).toBe('Адвокат на месте');
    advance(2 * MIN);
    expect(e.view.hourLeft).toBe(50 * MIN); // разбирательство с адвокатом — час всё ещё стоит (ПК 20)
    e.timerAct('lawyer', 'remove');
    expect(e.view.paused).toBe(false);
    expect(logTexts(e).at(-1)).toBe('Таймер «Адвокат на месте» снят');
    advance(MIN);
    expect(e.view.hourLeft).toBe(49 * MIN);
    expect(e.p.paused).toBe(7 * MIN);
  });

  it('звонок час не замораживает', () => {
    const e = make();
    e.start('detain');
    e.addTimer('call');
    expect(e.view.paused).toBe(false);
    expect(logTexts(e).at(-1)).toBe('Звонок: запрошен, ожидание 3 мин (ПК 17 ч.5)');
    advance(MIN);
    expect(e.view.hourLeft).toBe(59 * MIN);
  });

  it('истёкший таймер: сигнал, уведомление, разморозка; через минуту исчезает', () => {
    const e = make();
    e.start('detain');
    e.addTimer('lawyer');
    advance(10 * MIN);
    const t = e.view.timers[0];
    expect(t.over).toBe(true);
    expect(beepFn).toHaveBeenCalledWith(3);
    expect(toast).toHaveBeenCalledWith('Адвокат не приехал — задержание продолжается, право реализовано', 'err', 6000);
    expect(e.view.paused).toBe(false);
    expect(e.view.hourLeft).toBe(60 * MIN); // всё время ожидания час стоял
    advance(61e3);
    expect(e.view.timers).toEqual([]);
  });

  it('повторный запрос того же таймера заменяет его', () => {
    const e = make();
    e.start('detain');
    e.addTimer('call');
    advance(MIN);
    e.addTimer('call');
    expect(e.view.timers).toHaveLength(1);
    expect(e.view.timers[0].left).toBe(3 * MIN);
  });

  it('прокурор: замораживает; неизвестный таймер игнорируется', () => {
    const e = make();
    e.start('detain');
    e.addTimer('prosecutor');
    expect(e.view.timers[0]).toMatchObject({ label: 'Прокурор', left: 15 * MIN });
    expect(e.view.paused).toBe(true);
    e.timerAct('prosecutor', 'arrived');
    expect(e.view.timers[0].label).toBe('Прокурор на месте');
    e.addTimer('zzz');
    e.timerAct('zzz', 'remove');
    expect(e.view.timers).toHaveLength(1);
  });

  it('без процесса таймеры не ставятся', () => {
    const e = make();
    e.addTimer('lawyer');
    e.kpz(2);
    e.timerAct('lawyer', 'remove');
    e.toggleOpen();
    expect(e.p).toBeNull();
  });
});

describe('процессуальный час', () => {
  it('за 5 минут — предупреждение, по истечении — «истёк» (один раз)', () => {
    const e = make();
    e.start('detain');
    advance(55 * MIN);
    expect(toast).toHaveBeenCalledWith('До конца процессуального часа 5 минут', 'err', 5000);
    expect(beepFn).toHaveBeenCalledWith(2);
    advance(5 * MIN);
    expect(toast).toHaveBeenCalledWith('Процессуальный час истёк', 'err', 6000);
    expect(e.view.hourLeft).toBeLessThanOrEqual(0);
    advance(5 * MIN);
    expect(logTexts(e).filter((x) => x.startsWith('Процессуальный час истёк'))).toHaveLength(1);
    expect(logTexts(e).filter((x) => x.startsWith('До конца'))).toHaveLength(1);
  });

  it('пауза сдвигает предупреждение', () => {
    const e = make();
    e.start('detain');
    e.addTimer('prosecutor');
    advance(15 * MIN); // прокурор не ответил — всё это время час стоял
    advance(54 * MIN);
    expect(toast).not.toHaveBeenCalledWith('До конца процессуального часа 5 минут', 'err', 5000);
    advance(MIN);
    expect(toast).toHaveBeenCalledWith('До конца процессуального часа 5 минут', 'err', 5000);
  });
});

describe('арест и КПЗ', () => {
  it('toArrest: час больше не идёт, истёкшие таймеры убираются, идущие остаются', () => {
    const e = make();
    e.start('detain');
    e.addTimer('call');
    e.addTimer('lawyer');
    advance(4 * MIN); // звонок истёк, адвокат в пути
    e.toArrest();
    expect(e.view.stage).toBe('arrest');
    expect(e.view.timers.map((t) => t.id)).toEqual(['lawyer']);
    expect(logTexts(e)).toContain('Переход к аресту');
    expect(toast).toHaveBeenCalledWith('Переход к аресту', 'ok');
    e.toArrest(); // повторно — ничего
    expect(logTexts(e).filter((x) => x === 'Переход к аресту')).toHaveLength(1);
  });

  it('toArrest без процесса — начинает арест', () => {
    const e = make();
    e.toArrest();
    expect(e.view.stage).toBe('arrest');
  });

  it('kpz: минуты по звёздам (не больше 5), заменяет прошлый, не исчезает после истечения', () => {
    const e = make();
    e.start('arrest');
    e.kpz(3);
    expect(e.view.timers[0]).toMatchObject({ id: 'kpz', label: 'КПЗ ★★★', ref: 'ПГО 1.21', left: 30 * MIN });
    expect(logTexts(e).at(-1)).toBe('Помещён в КПЗ: 3★ — 30 мин (ПГО 1.21)');
    e.kpz(7);
    expect(e.view.timers).toHaveLength(1);
    expect(e.view.timers[0].left).toBe(50 * MIN);
    advance(52 * MIN);
    expect(e.view.timers[0].over).toBe(true);
    expect(toast).toHaveBeenCalledWith('Срок КПЗ истёк', 'err', 6000);
  });
});

describe('горячие клавиши', () => {
  it('Ctrl+1: начать задержание, затем отмечать шаги', () => {
    const e = make();
    e.detainKey();
    expect(e.view.stage).toBe('detain');
    e.detainKey();
    expect(e.view.doneN).toBe(1);
  });
  it('Ctrl+2: перейти к аресту, затем отмечать шаги ареста', () => {
    const e = make();
    e.detainKey();
    e.arrestKey();
    expect(e.view.stage).toBe('arrest');
    expect(e.view.doneN).toBe(0);
    e.arrestKey();
    expect(e.view.doneN).toBe(1);
  });
});

describe('завершение и журнал', () => {
  it('stop сохраняет запись в журнал задержаний и останавливает таймер', () => {
    const e = make();
    e.start('detain');
    e.nextStep();
    advance(10 * MIN);
    e.toArrest();
    e.nextStep();
    e.nextStep();
    advance(5 * MIN);
    e.stop();
    expect(e.active).toBe(false);
    expect(ls.getItem(PROC_KEY)).toBeNull();
    expect(onChange).toHaveBeenLastCalledWith(false);
    expect(toast).toHaveBeenLastCalledWith('Сохранено в журнал задержаний', 'ok');
    const [j] = loadJournal();
    expect(j).toMatchObject({ start: T0, end: T0 + 15 * MIN, stage: 'arrest', steps: 3, title: 'Задержание и арест' });
    expect(j.log.at(-1).text).toBe('Процесс завершён');
    const nowBefore = e.now;
    advance(5000);
    expect(e.now).toBe(nowBefore); // интервал остановлен
  });

  it('журнал: новые записи сверху', () => {
    const e = make();
    e.start('detain');
    e.stop();
    advance(MIN);
    e.start('arrest');
    e.stop();
    const j = loadJournal();
    expect(j.map((x) => x.title)).toEqual(['Задержание и арест', 'Задержание']);
    expect(j[0].start).toBe(T0 + MIN);
  });

  it('stop без процесса — не пишет в журнал', () => {
    const e = make();
    e.stop();
    expect(loadJournal()).toEqual([]);
    expect(onChange).toHaveBeenCalledWith(false);
  });
});

describe('сохранение и синхронизация', () => {
  it('процесс переживает перезапуск', () => {
    const e = make();
    e.start('detain');
    e.addTimer('lawyer');
    const e2 = make();
    expect(e2.active).toBe(true);
    expect(e2.view.timers[0].id).toBe('lawyer');
    expect(e2.view.paused).toBe(true);
  });

  it('битая запись — без процесса', () => {
    ls.setItem(PROC_KEY, '{oops');
    expect(make().active).toBe(false);
  });

  it('toggleOpen сворачивает и сохраняет', () => {
    const e = make();
    e.start('detain');
    e.toggleOpen();
    expect(e.view.open).toBe(false);
    expect(saved().open).toBe(false);
  });

  it('attach: после перезапуска продолжает тикать, другое окно запускает и останавливает процесс', async () => {
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    const other = make();
    other.start('detain');
    onChange.mockClear();

    const e = make();
    const off = e.attach();
    await Promise.resolve();
    expect(onChange).toHaveBeenCalledWith(true); // refresh после восстановления
    advance(2000);
    expect(e.now).toBe(T0 + 2000);

    const fire = (key) => win.dispatchEvent(Object.assign(new Event('storage'), { key }));
    other.stop();
    onChange.mockClear();
    fire(PROC_KEY);
    expect(e.active).toBe(false);
    expect(onChange).toHaveBeenCalledWith(false);

    other.start('arrest');
    onChange.mockClear();
    fire('ogh.other');
    expect(e.active).toBe(false); // чужой ключ — не реагирует
    fire(PROC_KEY);
    expect(e.active).toBe(true);
    expect(e.view.stage).toBe('arrest');
    expect(onChange).toHaveBeenCalledWith(true);

    off();
    other.stop();
    fire(PROC_KEY);
    expect(e.active).toBe(true); // отписан
  });
});

describe('beep', () => {
  it('без WebAudio не бросает', () => {
    vi.stubGlobal('window', {});
    expect(() => beep(2)).not.toThrow();
  });
  it('создаёт осцилляторы по числу сигналов', () => {
    const osc = { frequency: {}, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
    const gain = { connect: vi.fn(), gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() } };
    const ctx = { currentTime: 0, destination: {}, createOscillator: vi.fn(() => osc), createGain: vi.fn(() => gain), close: vi.fn() };
    vi.stubGlobal('window', { AudioContext: function () { return ctx; } });
    beep(3);
    expect(ctx.createOscillator).toHaveBeenCalledTimes(3);
    expect(osc.frequency.value).toBe(880);
    advance(1300);
    expect(ctx.close).toHaveBeenCalled();
  });
});
