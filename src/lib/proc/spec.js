// Процесс задержания / ареста: шаги и сроки из базы, журнал задержаний и черновик ответа на жалобу.
// Сам процесс (таймеры, отметки) — в engine.svelte.js.
// Шаги и сроки берутся из базы (ПК 17, 27, 15/20, 19, ПГО 1.21) — если пункт изменят на форуме,
// после обновления базы изменится и панель. Значения по умолчанию — только если пункта нет.

import { splitSteps, findArticle } from '../logic/memos.js';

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
