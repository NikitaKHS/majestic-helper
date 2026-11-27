// Процесс задержания / ареста: чек-лист обязательных шагов и таймеры.
// Шаги и сроки берутся из базы (ПК 17, 27, 15/20, 19, ПГО 1.21) — если пункт изменят на форуме,
// после обновления базы изменится и панель. Значения по умолчанию — только если пункта нет.
//
// Клавиши (глобальные, работают из игры):
//   Ctrl+1 — нет процесса: начать задержание; идёт процесс: отметить следующий шаг
//   Ctrl+2 — перейти к аресту; уже арест: отметить следующий шаг
// Состояние хранится в localStorage — перезапуск оверлея таймеры не сбрасывает.
// Таймер тикает раз в секунду и только пока есть процесс: в простое ничего не работает.

import { splitSteps, findArticle } from './memos.js';
import { esc } from './search.js';

const MIN = 60e3;
const KEY = 'ogh.proc';

// ---------- данные из базы ----------
const find = findArticle;
function partOf(it, re) { return it ? it.parts.find((p) => re.test(p.n)) : null; }
function minutesIn(text, re, def) {
  const m = text ? re.exec(text) : null;
  return m ? +m[1] : def;
}

// Шаги из практики — в законах их нет, но без них задержание неполное. Встают после шага закона,
// найденного по смыслу (after), а не по номеру — переживут перенумерацию. Нет якоря — в конец.
const PRACTICE = {
  detain: [
    { after: /наручник/i, text: 'Если задержанный ранен — оказать ПМП, при тяжёлом ранении вызвать EMS' },
    { after: /миранд/i, text: 'Первичный опрос: имя, оружие и запрещённое при себе, нужен ли адвокат и звонок',
      law: { num: '12', part: /^ч\. ?2$/, test: /до того, как ему были зачитаны/i, ref: 'ПК 12 ч.2 а)', why: 'только после зачитки прав — иначе сказанное недопустимо как доказательство' } },
  ],
  arrest: [],
};

/** Свои пункты из настроек: по одному в строке, нумерация и маркеры в начале срезаются. */
function ownSteps(text) {
  return String(text || '').split(/\r?\n/).map((l) => l.replace(/^\s*(\d+[.)]|[-•*–—])\s*/, '').trim()).filter(Boolean).slice(0, 15)
    .map((t) => ({ text: t.slice(0, 200), ref: '', kind: 'own' }));
}

function withExtra(list, stage, idx, extra) {
  const out = list.slice();
  if (extra.practice !== false) {
    for (const pr of PRACTICE[stage]) {
      const step = { text: pr.text, ref: '', kind: 'practice' };
      if (pr.law) {
        const part = partOf(find(idx, 'pk', pr.law.num), pr.law.part);
        if (part && pr.law.test.test(part.t)) { step.ref = pr.law.ref; step.why = pr.law.why; }
      }
      const at = out.findIndex((s) => !s.kind && pr.after.test(s.text));
      if (at >= 0) out.splice(at + 1, 0, step); else out.push(step);
    }
  }
  out.push(...ownSteps(extra[stage]));
  for (const s of out) s.key = (s.kind || 'law') + ':' + s.text.slice(0, 80);
  return out;
}

/** Сроки и шаги из текущей базы. extra — настройки: {practice, detain, arrest} */
export function procSpec(idx, extra = {}) {
  const pk15 = find(idx, 'pk', '15'), pk17 = find(idx, 'pk', '17'), pk19 = find(idx, 'pk', '19'), pk27 = find(idx, 'pk', '27');
  const p15 = partOf(pk15, /^ч\. ?1$/), p17_1 = partOf(pk17, /^ч\. ?1$/), p17_4 = partOf(pk17, /^ч\. ?4$/), p17_5 = partOf(pk17, /^ч\. ?5$/);
  const p19 = partOf(pk19, /^ч\. ?1$/), p27 = partOf(pk27, /^ч\. ?1$/);
  const kpz = idx.items.find((it) => it.kind === 'rule' && /кпз/i.test(it.title) && /за\s*1\s*звезд/i.test(it.title));
  const pgo18 = find(idx, 'pgo', '1.8');
  const hourMin = minutesIn(p15 && p15.t, /до\s*(\d+)\s*час/i, 1) * 60;
  const steps = (p, ref) => (p ? splitSteps(p.t).steps.map((s) => ({ text: s.text.replace(/\s*\(?согласно[^)]*\)?\s*$/i, ''), ref })) : []);
  const detain = steps(p17_1, 'ПК 17 ч.1');
  if (pgo18) detain.push({ text: 'Озвучить требования, права и статьи в голосовой чат', ref: 'ПГО 1.8' });
  const arrest = steps(p27, 'ПК 27 ч.1');
  // ok — порядок задержания и ареста нашёлся (Orlando); иначе сроки по умолчанию и без ссылок
  const ok = !!(p17_1 && p27);
  const r = (ref) => (ok ? ref : '');
  return {
    ok,
    hour: { min: hourMin, ref: r('ПК 15 ч.1 · ПК 20') },
    lawyer: { min: minutesIn(p17_4 && p17_4.t, /в течение\s*(\d+)\s*мин/i, 10), ref: r('ПК 17 ч.4') },
    call: { min: minutesIn(p17_5 && p17_5.t, /не более\s*(\d+)/i, 3), ref: r('ПК 17 ч.5') },
    prosecutor: { min: minutesIn(p19 && p19.t, /не более,?\s*чем на\s*(\d+)\s*мин/i, 15), ref: r('ПК 19 ч.1') },
    kpzPer: { min: kpz ? minutesIn(kpz.title, /до\s*(\d+)\s*мин/i, 10) : 10, ref: kpz ? `${kpz.doc.short} ${kpz.num}` : 'ПГО 1.21' },
    detain: withExtra(detain, 'detain', idx, extra), arrest: withExtra(arrest, 'arrest', idx, extra),
  };
}

// ---------- состояние ----------
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } }
function save(p) { try { if (p) localStorage.setItem(KEY, JSON.stringify(p)); else localStorage.removeItem(KEY); } catch {} }

// ---------- журнал задержаний ----------
// Каждое действие пишется с точным временем; завершённый процесс уходит в архив (последние 50).
// Пригодится, когда на задержание подают жалобу в прокуратуру: что и когда было сделано.
export const JOURNAL_KEY = 'ogh.proclog';
export function loadJournal() { try { return JSON.parse(localStorage.getItem(JOURNAL_KEY)) || []; } catch { return []; } }
export function saveJournal(list) { try { localStorage.setItem(JOURNAL_KEY, JSON.stringify(list.slice(0, 50))); } catch {} }
const hhmmss = (t) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const ddmm = (t) => new Date(t).toLocaleDateString('ru-RU');
/** Текст для копирования: дата, длительность и хронология. */
export function journalText(e) {
  const dur = Math.max(0, Math.round(((e.end || Date.now()) - e.start) / 60000));
  return [`${e.title || 'Задержание'} — ${ddmm(e.start)}, ${hhmmss(e.start)}–${e.end ? hhmmss(e.end) : 'идёт'} (${dur} мин)`]
    .concat((e.log || []).map((x) => `${hhmmss(x.t)} — ${x.text}`)).join('\n');
}
export { hhmmss, ddmm };

/**
 * Черновик ответа на жалобу в прокуратуру по записи журнала.
 * Пункты добавляются только если событие есть в хронологии; ссылки — из записей журнала
 * и из spec (собран по базе), не вшиты. [В скобках] — сотрудник дописывает сам.
 */
export function complaintText(e, spec) {
  if (spec && !spec.ok) spec = null; // не Orlando — ссылки на статьи не подставляем
  const log = e.log || [];
  const find = (re) => log.find((x) => re.test(x.text));
  const at = (x) => (x ? hhmmss(x.t) : '');
  const refIn = (x) => { const m = x && /\(((?:ПК|ПГО|УК)[^)]*)\)/.exec(x.text); return m ? m[1] : ''; };
  const dur = Math.max(0, Math.round(((e.end || Date.now()) - e.start) / 60000));
  const date = ddmm(e.start);
  const steps = log.filter((x) => x.text.startsWith('✓ '));
  const items = [];

  if (spec && steps.length) items.push(`порядок задержания соблюдён (${spec.detain[0].ref}): отмечено шагов — ${steps.length}, время каждого — в хронологии ниже`);
  const rights = steps.find((x) => /миранд|прав[аы]? задерж|зачита/i.test(x.text));
  if (rights) items.push(`права задержанному зачитаны в ${at(rights)}${spec ? ` (${(spec.detain.find((x) => /миранд|зачита/i.test(x.text)) || spec.detain[0]).ref})` : ''}`);
  const lawReq = find(/^Адвокат: запрошен/), lawArr = find(/^Адвокат на месте/), lawOver = find(/^Адвокат не приехал/);
  if (lawReq) items.push(`по требованию задержанного вызван адвокат в ${at(lawReq)}${lawArr ? `, прибыл в ${at(lawArr)}` : lawOver ? `, в отведённое время не прибыл (${at(lawOver)}) — право на защиту считается реализованным` : ''}; на время ожидания процессуальный час был заморожен (${refIn(lawReq) || 'ПК 17'})`);
  const call = find(/^Звонок: запрошен/);
  if (call) items.push(`предоставлен телефонный звонок в ${at(call)} (${refIn(call) || 'ПК 17'})`);
  const pr = find(/^Прокурор: запрошен/), prArr = find(/^Прокурор на месте/);
  if (pr) items.push(`задержанный — госслужащий: вызваны руководство и прокурор в ${at(pr)}${prArr ? `, прокурор прибыл в ${at(prArr)}` : ''} (${refIn(pr) || 'ПК 19'})`);
  const arrest = find(/^Переход к аресту/);
  if (arrest) items.push(`в ${at(arrest)} принято решение об аресте — до истечения процессуального часа${spec ? ` (${spec.hour.ref})` : ''}`);
  const kpz = find(/^Помещён в КПЗ/);
  if (kpz) items.push(`задержанный помещён в КПЗ в ${at(kpz)}: ${kpz.text.replace(/^Помещён в КПЗ:\s*/, '')}`);
  if (!find(/Процессуальный час истёк/) && !arrest && spec) items.push(`процессуальный час не превышен (${spec.hour.ref}): общая длительность — ${dur} мин`);

  return [
    `Ответ на жалобу по задержанию от ${date}`,
    '',
    `Я, [имя и фамилия, должность, номер жетона], провёл ${e.title ? e.title.toLowerCase() : 'задержание'} ${date} в ${hhmmss(e.start)}–${e.end ? hhmmss(e.end) : '…'} (${dur} мин) в отношении [имя задержанного] по [статьи].`,
    '',
    'Соблюдение процессуальных требований:',
    ...(items.length ? items.map((x) => '— ' + x + ';') : ['— [опиши действия и укажи нормы]']),
    '',
    'Хронология (журнал Majestic Helper, время по ПК сотрудника):',
    ...log.map((x) => `${hhmmss(x.t)} — ${x.text}`),
    '',
    'Видеофиксация: [ссылка на запись бодикамеры]',
    'Считаю жалобу необоснованной. [Дополнительные пояснения]',
  ].join('\n');
}

const fmt = (ms) => {
  const neg = ms < 0; ms = Math.abs(ms);
  const s = Math.floor(ms / 1000), m = Math.floor(s / 60);
  return (neg ? '−' : '') + String(m).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};

/**
 * @param {object} o
 * @param {HTMLElement} o.el     контейнер панели
 * @param {() => object|null} o.spec  procSpec(...) — сроки и шаги; null, пока база не загружена
 * @param {(t:string,k?:string,ms?:number)=>void} o.toast
 * @param {(on:boolean)=>void} o.onChange  панель появилась / исчезла
 */
export function createProc(o) {
  let p = load();
  let timer = 0;
  const getSpec = () => o.spec();
  // отметки хранятся ключами шагов: добавили/убрали свой пункт — галочки не съезжают
  const doneKeys = (stage) => {
    const list = getSpec()[stage];
    const d = p.done[stage];
    if (d.some((x) => typeof x === 'number')) p.done[stage] = d.map((x) => (typeof x === 'number' ? list[x] && list[x].key : x)).filter(Boolean);
    return p.done[stage];
  };

  const now = () => Date.now();
  function log(text) { if (!p) return; (p.log ||= []).push({ t: now(), text }); }
  const frozen = () => p && p.timers.some((t) => t.freeze && !t.over);
  function hourLeft() {
    const s = getSpec();
    const pausedNow = p.pauseSince ? now() - p.pauseSince : 0;
    return s.hour.min * MIN - (now() - p.start - p.paused - pausedNow) ;
  }
  function syncPause() {
    if (!p || p.stage !== 'detain') return;
    const f = frozen();
    if (f && !p.pauseSince) p.pauseSince = now();
    if (!f && p.pauseSince) { p.paused += now() - p.pauseSince; p.pauseSince = 0; }
  }

  function beep(times = 2) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      for (let i = 0; i < times; i++) {
        const osc = ctx.createOscillator(), g = ctx.createGain();
        osc.frequency.value = 880; osc.connect(g); g.connect(ctx.destination);
        const t0 = ctx.currentTime + i * 0.28;
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
        osc.start(t0); osc.stop(t0 + 0.22);
      }
      setTimeout(() => ctx.close(), 1200);
    } catch {}
  }

  function start(stage) {
    p = { stage, start: now(), paused: 0, pauseSince: 0, done: { detain: [], arrest: [] }, timers: [], open: true, hourWarned: false, began: now(), log: [] };
    if (stage === 'arrest') p.start = 0;
    log(stage === 'detain' ? `Начато задержание — процессуальный час ${getSpec() ? getSpec().hour.min : 60} мин` : 'Начат арест');
    save(p); tick(); o.onChange(true);
    o.toast(stage === 'detain' ? 'Задержание начато — процессуальный час пошёл' : 'Арест: чек-лист открыт', 'ok');
  }
  function toArrest() {
    if (!p) return start('arrest');
    if (p.stage === 'arrest') return;
    syncPause();
    p.stage = 'arrest';
    log('Переход к аресту');
    // процессуальный час больше не идёт, но адвокат/звонок, которые ещё в пути, остаются
    p.timers = p.timers.filter((t) => t.id === 'kpz' || !t.over);
    save(p); render();
    o.toast('Переход к аресту', 'ok');
  }
  function stop() {
    if (p) {
      log('Процесс завершён');
      const done = (p.done.detain || []).length + (p.done.arrest || []).length;
      const entry = { start: p.began || (p.log[0] && p.log[0].t) || now(), end: now(), stage: p.stage, steps: done, log: p.log,
        title: p.stage === 'arrest' ? 'Задержание и арест' : 'Задержание' };
      saveJournal([entry, ...loadJournal()]);
      o.toast('Сохранено в журнал задержаний', 'ok');
    }
    p = null; save(null);
    clearInterval(timer); timer = 0;
    o.el.innerHTML = ''; o.el.hidden = true;
    o.onChange(false);
  }
  function nextStep() {
    if (!p) return;
    const list = getSpec()[p.stage];
    const done = doneKeys(p.stage);
    const k = list.findIndex((s) => !done.includes(s.key));
    if (k < 0) { o.toast('Все шаги отмечены'); return; }
    toggleStep(k);
  }
  function toggleStep(k) {
    const step = getSpec()[p.stage][k];
    if (!step) return;
    const done = doneKeys(p.stage);
    const at = done.indexOf(step.key);
    if (at >= 0) done.splice(at, 1); else done.push(step.key);
    log(at >= 0 ? `Снята отметка: ${step.text}` : `✓ ${step.text}`);
    save(p); render();
  }
  function addTimer(id) {
    const s = getSpec();
    const def = {
      lawyer: { label: 'Адвокат', min: s.lawyer.min, ref: s.lawyer.ref, freeze: true, over: 'Адвокат не приехал — задержание продолжается, право реализовано' },
      call: { label: 'Звонок', min: s.call.min, ref: s.call.ref, freeze: false, over: 'Время звонка вышло' },
      prosecutor: { label: 'Прокурор', min: s.prosecutor.min, ref: s.prosecutor.ref, freeze: true, over: 'Прокурор не ответил — госслужащего отпустить, обратиться в ОГП в течение часа (ПК 19)' },
    }[id];
    if (!def) return;
    p.timers = p.timers.filter((t) => t.id !== id);
    p.timers.push({ id, label: def.label, ref: def.ref, end: now() + def.min * MIN, freeze: def.freeze, overText: def.over });
    log(`${def.label}: запрошен, ожидание ${def.min} мин${def.ref ? ` (${def.ref})` : ''}${def.freeze && p.stage === 'detain' ? ' — процессуальный час заморожен' : ''}`);
    syncPause(); save(p); render();
  }
  function kpz(stars) {
    const s = getSpec();
    const min = s.kpzPer.min * Math.min(5, stars);
    p.timers = p.timers.filter((t) => t.id !== 'kpz');
    p.timers.push({ id: 'kpz', label: `КПЗ ${'★'.repeat(stars)}`, ref: s.kpzPer.ref, end: now() + min * MIN, freeze: false, overText: 'Срок КПЗ истёк' });
    log(`Помещён в КПЗ: ${stars}★ — ${min} мин (${s.kpzPer.ref})`);
    save(p); render();
  }
  function timerAct(id, act) {
    const t = p.timers.find((x) => x.id === id);
    if (!t) return;
    if (act === 'arrived') { t.arrived = true; t.label = id === 'lawyer' ? 'Адвокат на месте' : 'Прокурор на месте'; log(t.label); }
    if (act === 'remove') { p.timers = p.timers.filter((x) => x.id !== id); if (!t.over) log(`Таймер «${t.label}» снят`); }
    syncPause(); save(p); render();
  }

  function tick() {
    if (!p || !getSpec()) return; // база ещё грузится — первый тик после refresh
    if (!timer) timer = setInterval(tick, 1000);
    for (const t of p.timers) {
      if (!t.over && !t.arrived && now() >= t.end) {
        t.over = true; t.overAt = now();
        log(t.overText);
        o.toast(t.overText, 'err', 6000); beep(3);
      }
      // истёкший короткий таймер сам уходит через минуту
      if (t.over && t.id !== 'kpz' && now() - t.overAt > 60e3) t.gone = true;
    }
    p.timers = p.timers.filter((t) => !t.gone);
    syncPause();
    if (p.stage === 'detain' && !p.hourWarned && hourLeft() <= 5 * MIN) { p.hourWarned = true; log('До конца процессуального часа 5 минут'); o.toast('До конца процессуального часа 5 минут', 'err', 5000); beep(2); }
    if (p.stage === 'detain' && !p.hourOver && hourLeft() <= 0) {
      p.hourOver = true;
      log('Процессуальный час истёк — отпустить задержанного или перейти к аресту (ПК 20)');
      o.toast('Процессуальный час истёк', 'err', 6000); beep(3);
    }
    save(p);
    render();
  }

  function render() {
    if (!p || !getSpec()) return;
    const s = getSpec();
    const list = s[p.stage];
    const doneK = doneKeys(p.stage);
    const done = list.map((x, i) => (doneK.includes(x.key) ? i : -1)).filter((i) => i >= 0);
    o.el.hidden = false;
    let head = '';
    if (p.stage === 'detain') {
      const left = hourLeft();
      const total = s.hour.min * MIN;
      const pct = Math.max(0, Math.min(100, (left / total) * 100));
      const cls = left <= 0 ? ' over' : left <= 10 * MIN ? ' low' : '';
      head = `<div class="pr-hour${cls}${p.pauseSince ? ' paused' : ''}" data-tauri-drag-region title="${esc(s.hour.ref)}">
        <span class="pr-l" data-tauri-drag-region>Процессуальный час${p.pauseSince ? ' · заморожен' : ''}</span>
        <b data-tauri-drag-region>${left <= 0 ? 'истёк' : fmt(left)}</b>
        <i style="--w:${pct}%"></i></div>`;
    } else {
      head = `<div class="pr-hour arrest" data-tauri-drag-region><span class="pr-l" data-tauri-drag-region>Арест</span><b data-tauri-drag-region>${done.length}/${list.length}</b><i style="--w:${list.length ? (done.length / list.length) * 100 : 0}%"></i></div>`;
    }
    const timers = p.timers.map((t) => {
      const left = t.end - now();
      const cls = t.over ? ' over' : t.arrived ? ' ok' : left < MIN ? ' low' : '';
      return `<div class="pr-t${cls}" title="${esc(t.ref)}">
        <span>${esc(t.label)}</span><b>${t.arrived ? '—' : t.over ? 'время' : fmt(left)}</b>
        ${(t.id === 'lawyer' || t.id === 'prosecutor') && !t.arrived && !t.over ? `<button data-pr="arrived:${t.id}" title="Приехал">✓</button>` : ''}
        <button data-pr="remove:${t.id}" title="Убрать">✕</button></div>`;
    }).join('');
    const steps = list.map((st, i) => `<label class="pr-step${done.includes(i) ? ' done' : ''}" data-pr="step:${i}">
      <span class="pr-box"></span><span class="pr-txt">${esc(st.text)}${st.kind ? ` <em class="pr-tag${st.kind === 'own' ? ' own' : ''}" title="${st.kind === 'own' ? 'Свой пункт из настроек' : 'Практика: в законе пункта нет'}">${st.kind === 'own' ? 'свой' : 'практика'}</em>` : ''}${st.why ? `<small class="pr-why">${esc(st.ref)}: ${esc(st.why)}</small>` : ''}</span></label>`).join('');
    const refs = [...new Set(list.filter((x) => !x.kind).map((x) => x.ref))].join(' · ');
    const acts = p.stage === 'detain'
      ? `<button data-pr="t:lawyer">Адвокат · ${s.lawyer.min} мин</button><button data-pr="t:call">Звонок · ${s.call.min} мин</button><button data-pr="t:prosecutor" title="Задержан госслужащий / Weazel / частный адвокат">Прокурор · ${s.prosecutor.min} мин</button><button class="pr-main" data-pr="arrest">Арест ▸</button>`
      : `<span class="pr-kpz">КПЗ:</span>${[1, 2, 3, 4, 5].map((n) => `<button data-pr="kpz:${n}" title="${n * s.kpzPer.min} мин">${n}★</button>`).join('')}`;
    o.el.innerHTML = `<div class="pr${p.open ? ' open' : ''}">
      <div class="pr-top" data-tauri-drag-region>${head}${timers}
        <div class="pr-ctl"><button data-pr="fold" title="Свернуть / развернуть">${p.open ? '▾' : '▸'}</button><button data-pr="stop" title="Завершить процесс">✕</button></div>
      </div>
      ${p.open ? `<div class="pr-body">
        <div class="pr-steps">${steps}</div>
        <div class="pr-acts">${acts}</div>
        <div class="pr-hint">${esc(refs)} · <kbd>${esc(o.keys().detain)}</kbd> отметить шаг · <kbd>${esc(o.keys().arrest)}</kbd> арест</div>
      </div>` : ''}
    </div>`;
  }

  o.el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pr]');
    if (!b || !p) return;
    e.preventDefault();
    const [a, v] = b.dataset.pr.split(':');
    if (a === 'step') toggleStep(+v);
    else if (a === 't') addTimer(v);
    else if (a === 'arrived' || a === 'remove') timerAct(v, a);
    else if (a === 'kpz') kpz(+v);
    else if (a === 'arrest') toArrest();
    else if (a === 'fold') { p.open = !p.open; save(p); render(); }
    else if (a === 'stop') stop();
  });

  // восстановление после перезапуска
  if (p) { setTimeout(() => { tick(); o.onChange(true); }, 0); }

  // процесс поменяли в другом окне (вторая вкладка превью) — подхватываем
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    const was = !!p;
    p = load();
    if (p) { tick(); if (!was) o.onChange(true); return; }
    clearInterval(timer); timer = 0;
    o.el.innerHTML = ''; o.el.hidden = true;
    if (was) o.onChange(false);
  });

  return {
    active: () => !!p,
    /** Ctrl+1 */
    detainKey() { if (!p) start('detain'); else nextStep(); },
    /** Ctrl+2 */
    arrestKey() { if (!p || p.stage !== 'arrest') toArrest(); else nextStep(); },
    start, stop, toArrest, refresh: () => { if (p) { tick(); o.onChange(true); } },
  };
}
