// Процесс задержания / ареста: чек-лист, процессуальный час и таймеры (адвокат, звонок, прокурор, КПЗ).
//
// Клавиши (глобальные, работают из игры):
//   Ctrl+1 — нет процесса: начать задержание; идёт процесс: отметить следующий шаг
//   Ctrl+2 — перейти к аресту; уже арест: отметить следующий шаг
// Состояние хранится в localStorage ('ogh.proc') — перезапуск оверлея таймеры не сбрасывает.
// Таймер тикает раз в секунду и только пока идёт процесс: в простое ничего не работает.
// Отрисовка — в ProcPanel.svelte; здесь только состояние и правила.

import { loadJournal, saveJournal } from './spec.js';

export const MIN = 60e3;
export const PROC_KEY = 'ogh.proc';

const readProc = () => {
  try {
    return JSON.parse(localStorage.getItem(PROC_KEY)) || null;
  } catch {
    return null;
  }
};
const writeProc = (p) => {
  try {
    if (p) localStorage.setItem(PROC_KEY, JSON.stringify(p));
    else localStorage.removeItem(PROC_KEY);
  } catch {
    /* нет доступа к хранилищу */
  }
};

/** Короткий сигнал через WebAudio: таймер истёк. */
export function beep(times = 2) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < times; i++) {
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.frequency.value = 880;
      osc.connect(g);
      g.connect(ctx.destination);
      const t0 = ctx.currentTime + i * 0.28;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
      osc.start(t0);
      osc.stop(t0 + 0.22);
    }
    setTimeout(() => ctx.close(), 1200);
  } catch {
    /* нет звука — не страшно */
  }
}

/** Отмеченные шаги стадии ключами (старые записи хранили индексы). */
function doneKeysOf(p, list, stage) {
  return (p.done[stage] || []).map((x) => (typeof x === 'number' ? list[x] && list[x].key : x)).filter(Boolean);
}

export class ProcEngine {
  /** @type {any} */
  p = $state(null);
  now = $state(Date.now());
  #timer = 0;
  #o;

  /**
   * @param {object} o
   * @param {() => any} o.spec            procSpec(...) — сроки и шаги; null, пока база не загружена
   * @param {(t:string,k?:string,ms?:number)=>void} o.toast
   * @param {(on:boolean)=>void} [o.onChange]  процесс начался / закончился
   * @param {() => number} [o.clock]
   * @param {(n:number)=>void} [o.beep]
   */
  constructor(o) {
    this.#o = { clock: Date.now, beep, onChange: () => {}, ...o };
    this.p = readProc();
    this.now = this.#o.clock();
  }

  get spec() { return this.#o.spec(); }
  get active() { return !!this.p; }

  /** Вид для панели: оставшееся время, шаги с отметками, таймеры. */
  get view() {
    const p = this.p, s = this.spec;
    const now = this.now; // зависимость: вид пересчитывается каждый тик
    if (!p || !s) return null;
    const list = s[p.stage];
    const doneK = doneKeysOf(p, list, p.stage);
    const steps = list.map((x) => ({ ...x, done: doneK.includes(x.key) }));
    const doneN = steps.filter((x) => x.done).length;
    const hourLeft = p.stage === 'detain' ? this.hourLeft(now) : 0;
    return {
      stage: p.stage,
      open: p.open,
      paused: !!p.pauseSince,
      hourLeft,
      hourTotal: s.hour.min * MIN,
      hourRef: s.hour.ref,
      steps,
      doneN,
      timers: p.timers.map((t) => ({ ...t, left: t.end - now })),
      refs: [...new Set(list.filter((x) => !x.kind).map((x) => x.ref))].join(' · '),
      spec: s,
    };
  }

  // ---------- внутреннее ----------
  #log(text) {
    if (this.p) (this.p.log ||= []).push({ t: this.#o.clock(), text });
  }
  #save() { writeProc(this.p ? $state.snapshot(this.p) : null); }
  #frozen() { return this.p && this.p.timers.some((t) => t.freeze && !t.over); }
  hourLeft(t = this.#o.clock()) {
    const p = this.p, s = this.spec;
    const pausedNow = p.pauseSince ? t - p.pauseSince : 0;
    return s.hour.min * MIN - (t - p.start - p.paused - pausedNow);
  }
  #syncPause() {
    const p = this.p;
    if (!p || p.stage !== 'detain') return;
    const f = this.#frozen();
    const t = this.#o.clock();
    if (f && !p.pauseSince) p.pauseSince = t;
    if (!f && p.pauseSince) {
      p.paused += t - p.pauseSince;
      p.pauseSince = 0;
    }
  }
  #doneKeys(stage) {
    const list = this.spec[stage];
    const d = this.p.done[stage];
    if (d.some((x) => typeof x === 'number')) this.p.done[stage] = doneKeysOf(this.p, list, stage);
    return this.p.done[stage];
  }
  #run() {
    if (!this.#timer) this.#timer = setInterval(() => this.tick(), 1000);
  }
  #halt() {
    clearInterval(this.#timer);
    this.#timer = 0;
  }

  // ---------- действия ----------
  start(stage) {
    const t = this.#o.clock();
    this.p = { stage, start: stage === 'arrest' ? 0 : t, paused: 0, pauseSince: 0, done: { detain: [], arrest: [] }, timers: [], open: true, hourWarned: false, began: t, log: [] };
    const s = this.spec;
    this.#log(stage === 'detain' ? `Начато задержание — процессуальный час ${s ? s.hour.min : 60} мин` : 'Начат арест');
    this.#save();
    this.tick();
    this.#o.onChange(true);
    this.#o.toast(stage === 'detain' ? 'Задержание начато — процессуальный час пошёл' : 'Арест: чек-лист открыт', 'ok');
  }

  toArrest() {
    if (!this.p) return this.start('arrest');
    if (this.p.stage === 'arrest') return;
    this.#syncPause();
    this.p.stage = 'arrest';
    this.#log('Переход к аресту');
    // процессуальный час больше не идёт, но адвокат/звонок, которые ещё в пути, остаются
    this.p.timers = this.p.timers.filter((t) => t.id === 'kpz' || !t.over);
    this.#save();
    this.#o.toast('Переход к аресту', 'ok');
  }

  stop() {
    const p = this.p;
    if (p) {
      this.#log('Процесс завершён');
      const done = (p.done.detain || []).length + (p.done.arrest || []).length;
      const entry = {
        start: p.began || (p.log[0] && p.log[0].t) || this.#o.clock(), end: this.#o.clock(), stage: p.stage, steps: done,
        log: $state.snapshot(p.log), title: p.stage === 'arrest' ? 'Задержание и арест' : 'Задержание',
      };
      saveJournal([entry, ...loadJournal()]);
      this.#o.toast('Сохранено в журнал задержаний', 'ok');
    }
    this.p = null;
    this.#save();
    this.#halt();
    this.#o.onChange(false);
  }

  nextStep() {
    if (!this.p || !this.spec) return;
    const list = this.spec[this.p.stage];
    const done = this.#doneKeys(this.p.stage);
    const k = list.findIndex((s) => !done.includes(s.key));
    if (k < 0) {
      this.#o.toast('Все шаги отмечены');
      return;
    }
    this.toggleStep(k);
  }

  toggleStep(k) {
    if (!this.p || !this.spec) return;
    const step = this.spec[this.p.stage][k];
    if (!step) return;
    const done = this.#doneKeys(this.p.stage);
    const at = done.indexOf(step.key);
    if (at >= 0) done.splice(at, 1);
    else done.push(step.key);
    this.#log(at >= 0 ? `Снята отметка: ${step.text}` : `✓ ${step.text}`);
    this.#save();
  }

  addTimer(id) {
    const s = this.spec;
    if (!this.p || !s) return;
    const def = {
      lawyer: { label: 'Адвокат', min: s.lawyer.min, ref: s.lawyer.ref, freeze: true, over: 'Адвокат не приехал — задержание продолжается, право реализовано' },
      call: { label: 'Звонок', min: s.call.min, ref: s.call.ref, freeze: false, over: 'Время звонка вышло' },
      prosecutor: { label: 'Прокурор', min: s.prosecutor.min, ref: s.prosecutor.ref, freeze: true, over: 'Прокурор не ответил — госслужащего отпустить, обратиться в ОГП в течение часа (ПК 19)' },
    }[id];
    if (!def) return;
    this.p.timers = this.p.timers.filter((t) => t.id !== id);
    this.p.timers.push({ id, label: def.label, ref: def.ref, end: this.#o.clock() + def.min * MIN, freeze: def.freeze, overText: def.over });
    this.#log(`${def.label}: запрошен, ожидание ${def.min} мин${def.ref ? ` (${def.ref})` : ''}${def.freeze && this.p.stage === 'detain' ? ' — процессуальный час заморожен' : ''}`);
    this.#syncPause();
    this.#save();
  }

  kpz(stars) {
    const s = this.spec;
    if (!this.p || !s) return;
    const min = s.kpzPer.min * Math.min(5, stars);
    this.p.timers = this.p.timers.filter((t) => t.id !== 'kpz');
    this.p.timers.push({ id: 'kpz', label: `КПЗ ${'★'.repeat(stars)}`, ref: s.kpzPer.ref, end: this.#o.clock() + min * MIN, freeze: false, overText: 'Срок КПЗ истёк' });
    this.#log(`Помещён в КПЗ: ${stars}★ — ${min} мин (${s.kpzPer.ref})`);
    this.#save();
  }

  /** act: 'arrived' (адвокат/прокурор приехал) | 'remove' */
  timerAct(id, act) {
    if (!this.p) return;
    const t = this.p.timers.find((x) => x.id === id);
    if (!t) return;
    if (act === 'arrived') {
      t.arrived = true;
      t.label = id === 'lawyer' ? 'Адвокат на месте' : 'Прокурор на месте';
      this.#log(t.label);
    }
    if (act === 'remove') {
      this.p.timers = this.p.timers.filter((x) => x.id !== id);
      if (!t.over) this.#log(`Таймер «${t.label}» снят`);
    }
    this.#syncPause();
    this.#save();
  }

  toggleOpen() {
    if (!this.p) return;
    this.p.open = !this.p.open;
    this.#save();
  }

  tick() {
    const p = this.p;
    if (!p || !this.spec) return; // база ещё грузится — первый тик после refresh
    this.#run();
    const t = this.#o.clock();
    this.now = t;
    for (const tm of p.timers) {
      if (!tm.over && !tm.arrived && t >= tm.end) {
        tm.over = true;
        tm.overAt = t;
        this.#log(tm.overText);
        this.#o.toast(tm.overText, 'err', 6000);
        this.#o.beep(3);
      }
      // истёкший короткий таймер сам уходит через минуту
      if (tm.over && tm.id !== 'kpz' && t - tm.overAt > 60e3) tm.gone = true;
    }
    if (p.timers.some((x) => x.gone)) p.timers = p.timers.filter((x) => !x.gone);
    this.#syncPause();
    if (p.stage === 'detain' && !p.hourWarned && this.hourLeft() <= 5 * MIN) {
      p.hourWarned = true;
      this.#log('До конца процессуального часа 5 минут');
      this.#o.toast('До конца процессуального часа 5 минут', 'err', 5000);
      this.#o.beep(2);
    }
    if (p.stage === 'detain' && !p.hourOver && this.hourLeft() <= 0) {
      p.hourOver = true;
      this.#log('Процессуальный час истёк — отпустить задержанного или перейти к аресту (ПК 20)');
      this.#o.toast('Процессуальный час истёк', 'err', 6000);
      this.#o.beep(3);
    }
    this.#save();
  }

  /** Ctrl+1 */
  detainKey() {
    if (!this.p) this.start('detain');
    else this.nextStep();
  }
  /** Ctrl+2 */
  arrestKey() {
    if (!this.p || this.p.stage !== 'arrest') this.toArrest();
    else this.nextStep();
  }

  /** База или свои пункты изменились — перерисовать и продолжить тикать. */
  refresh() {
    if (this.p) {
      this.tick();
      this.#o.onChange(true);
    }
  }

  /**
   * Восстановление после перезапуска и синхронизация с другим окном (storage).
   * @returns {() => void} отписка
   */
  attach() {
    if (this.p) queueMicrotask(() => this.refresh());
    const onStorage = (e) => {
      if (e.key !== PROC_KEY) return;
      const was = !!this.p;
      this.p = readProc();
      if (this.p) {
        this.tick();
        if (!was) this.#o.onChange(true);
        return;
      }
      this.#halt();
      if (was) this.#o.onChange(false);
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      this.#halt();
    };
  }
}
