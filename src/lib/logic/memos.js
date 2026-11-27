// Памятки — быстрые сценарии для госслужащего. Текст НЕ вшит: каждый блок ссылается на статью базы
// и вытаскивает актуальную формулировку из неё. После обновления/импорта базы памятки обновятся сами.
// Если какой-то статьи в базе нет (другой сервер, изменилась нумерация) — блок просто не показывается.
//
// Блоки:
//   quote — цитата (например, Миранда): берётся из части статьи, regex extract вытаскивает текст в кавычках
//   steps — пошаговый порядок: часть статьи с подпунктами «а) … б) …» разбивается на шаги
//   note  — короткая справка: часть статьи (по n или по совпадению текста);
//           useTitle — взять заголовок (правила), withParts — дописать пояснения/исключения
//   refs  — связанные статьи (кнопки)

import { norm } from './search.js';
import { ANCHORS } from './anchors.js';

export const MEMOS = [
  {
    id: 'arrest',
    icon: '🚔',
    title: 'Задержание и арест',
    sub: 'Миранда · порядок действий · первичный обыск · опрос · адвокат · звонок',
    triggers: ['арест', 'арестовать', 'арестовывать', 'задержание', 'задержать', 'задерживать', 'задержал', 'задержали', 'миранда', 'миранды', 'миранду', 'наручники', 'права задержанного', 'процессуальный час', 'опрос', 'опросить', 'первичный опрос', 'пмп'],
    blocks: [
      { kind: 'quote', title: 'Правило Миранды', doc: 'pk', num: '17', part: /^ч\. ?3$/, extract: /["“«]([^"”»]{40,})["”»]/ },
      // первичный опрос — только после прав: иначе сказанное не доказательство
      { kind: 'note', title: 'Опрос — только после зачитки прав', doc: 'pk', num: '12', part: /^ч\. ?2$/, extract: /а\)\s*(.+?)\s*(?:б\)|$)/s },
      { kind: 'steps', title: 'Порядок задержания (при ведении следствия)', doc: 'pk', num: '17', part: /^ч\. ?1$/ },
      { kind: 'steps', title: 'Задержание по ордеру', doc: 'pk', num: '17', part: /^ч\. ?2$/, collapsed: true },
      { kind: 'note', title: 'Первичный обыск', doc: 'pk', num: '17', match: /первичный обыск производится/i },
      { kind: 'note', title: 'Подтверждение понимания прав', doc: 'pk', num: '17', match: /удостовериться в их понимании/i },
      { kind: 'note', title: 'Адвокат (государственный)', doc: 'pk', num: '17', part: /^ч\. ?4$/ },
      { kind: 'note', title: 'Адвокат (частный)', doc: 'pk', num: '17', part: /^ч\. ?4\.1$/ },
      { kind: 'note', title: 'Телефонный звонок', doc: 'pk', num: '17', part: /^ч\. ?5$/ },
      { kind: 'steps', title: 'Обязанности при задержании', doc: 'pk', num: '23', part: /^ч\. ?1$/, collapsed: true },
      { kind: 'note', title: 'Озвучивать в голосовой чат', doc: 'pgo', num: '1.8', useTitle: true },
      { kind: 'refs', title: 'Связанные статьи', refs: [['pk', '16'], ['pk', '17'], ['pk', '18'], ['pk', '23'], ['pk', '26'], ['pk', '29'], ['pgo', '1.8']] },
    ],
  },
  {
    id: 'jail',
    icon: '🔒',
    title: 'Арест и КПЗ',
    sub: 'что делать после задержания: вторичный обыск · боло · КПЗ · срок · освобождение',
    // «арестовал 10.5 в кпз» → эта памятка + сама статья со сроком
    triggers: ['арестовал', 'арестовала', 'арестовали', 'арестован', 'арестовываю', 'посадил', 'посадила', 'посадить', 'сажаю', 'кпз', 'камера', 'камеру', 'оформить', 'оформил', 'оформление', 'срок', 'тюрьма', 'тюрьму', 'после задержания', 'арест', 'освобождение', 'освободить', 'выпустить'],
    blocks: [
      { kind: 'steps', title: 'Порядок ареста', doc: 'pk', num: '27', part: /^ч\. ?1$/ },
      { kind: 'note', title: 'Срок в КПЗ', doc: 'pgo', num: '1.21', useTitle: true, withParts: true },
      { kind: 'note', title: 'Вторичный обыск', doc: 'pk', num: '29', part: /^ч\. ?6$/ },
      { kind: 'note', title: 'Несколько преступлений', doc: 'pk', num: '26', part: /^ч\. ?2$/ },
      { kind: 'note', title: 'Если задержан госслужащий / Weazel News / адвокат', doc: 'pk', num: '19', part: /^ч\. ?1$/, collapsed: true },
      { kind: 'note', title: 'Госслужащего — только через прокурора', doc: 'pgo', num: '1.14', useTitle: true, withParts: true, collapsed: true },
      { kind: 'steps', title: 'Когда подозреваемого нужно отпустить (1 час)', doc: 'pk', num: '20', part: /^ч\. ?1$/, collapsed: true },
      { kind: 'steps', title: 'Когда процессуальный час останавливается', doc: 'pk', num: '20', match: /^Течение срока/, collapsed: true },
      { kind: 'note', title: 'Не затягивать задержание', doc: 'pgo', num: '1.4', useTitle: true, withParts: true, collapsed: true },
      { kind: 'refs', title: 'Связанные статьи', refs: [['pk', '26'], ['pk', '27'], ['pk', '20'], ['pk', '22'], ['pk', '19'], ['pk', '29'], ['uk', '5.2'], ['pgo', '1.21']] },
    ],
  },
  {
    id: 'search',
    icon: '🔍',
    title: 'Обыск и досмотр',
    sub: 'первичный и вторичный обыск · когда досмотр законен',
    triggers: ['обыск', 'обыскать', 'обыскивать', 'досмотр', 'досмотреть', 'первичный', 'вторичный', 'изъятие', 'изъять'],
    blocks: [
      { kind: 'note', title: 'Первичный обыск (при задержании)', doc: 'pk', num: '17', match: /первичный обыск производится/i },
      { kind: 'note', title: 'Когда можно обыскать', doc: 'pk', num: '29', part: /^ч\. ?1$/ },
      { kind: 'note', title: 'Боло-розыск', doc: 'pk', num: '29', part: /^ч\. ?4$/ },
      { kind: 'note', title: 'Вторичный обыск (при аресте)', doc: 'pk', num: '29', part: /^ч\. ?6$/ },
      { kind: 'note', title: 'Служебная собака', doc: 'pk', num: '29', part: /^ч\. ?7$/ },
      { kind: 'note', title: 'Незаконный досмотр', doc: 'pk', num: '29', part: /^ч\. ?5$/ },
      { kind: 'refs', title: 'Связанные статьи', refs: [['pk', '29'], ['pk', '54'], ['pk', '17'], ['dk', '71']] },
    ],
  },
  {
    id: 'identity',
    icon: '🪪',
    title: 'Установление личности',
    sub: 'маска, капюшон, отказ показать документы',
    triggers: ['маска', 'маске', 'маску', 'капюшон', 'шлем', 'личность', 'личности', 'документы', 'паспорт', 'удостоверение личности', 'установление'],
    blocks: [
      { kind: 'steps', title: 'Порядок установления личности', doc: 'pk', num: '16', part: /^ч\. ?3$/ },
      { kind: 'steps', title: 'Основания для задержания', doc: 'pk', num: '16', part: /^ч\. ?2$/, collapsed: true },
      { kind: 'refs', title: 'Связанные статьи', refs: [['pk', '16'], ['pk', '17'], ['ek', '16']] },
    ],
  },

  // ---------- памятки фракций (видны в профиле фракции, в поиске — всем) ----------
  {
    id: 'fib',
    icon: '🕵️',
    title: 'ФРБ: полномочия',
    sub: 'подследственность · права · ДК · оцепление · оружие · гарантии',
    factions: ['fib'],
    triggers: ['фрб', 'fib', 'фбр', 'бюро', 'подследственность', 'федеральное', 'федеральные', 'оцепление', 'оцепить'],
    blocks: [
      { kind: 'steps', title: 'Что расследует ФРБ', doc: 'federa_rassle_byuro', num: '12', part: /^ч\. ?1$/ },
      { kind: 'note', title: 'Коррупционные дела', doc: 'federa_rassle_byuro', num: '12', part: /^ч\. ?2$/ },
      { kind: 'note', title: 'Внутренняя проверка в госструктурах', doc: 'federa_rassle_byuro', num: '12', part: /^ч\. ?3$/, collapsed: true },
      { kind: 'note', title: 'Принять дело у полиции / шерифа', doc: 'region_pravoo_organa', num: '15', useTitle: true },
      { kind: 'steps', title: 'Права ФРБ', doc: 'federa_rassle_byuro', num: '9', part: /^ч\. ?1$/, collapsed: true },
      { kind: 'note', title: 'Дорожный кодекс — только отдельные статьи', doc: 'federa_rassle_byuro', num: '13', part: /^ч\. ?1$/ },
      { kind: 'note', title: 'Оцепление', doc: 'federa_rassle_byuro', num: '14', part: /^ч\. ?1$/, collapsed: true },
      { kind: 'steps', title: 'Когда можно стрелять', doc: 'federa_rassle_byuro', num: '15', part: /^ч\. ?1$/, collapsed: true },
      { kind: 'note', title: 'Гарантии: не привлекать к адм. ответственности при исполнении', doc: 'federa_rassle_byuro', num: '23', part: /^ч\. ?6$/, collapsed: true },
      { kind: 'refs', title: 'Связанные статьи', refs: [['federa_rassle_byuro', '12'], ['federa_rassle_byuro', '9'], ['federa_rassle_byuro', '13'], ['federa_rassle_byuro', '21.1'], ['federa_rassle_byuro', '24'], ['pk', '18']] },
    ],
  },
  {
    id: 'jurisdiction',
    icon: '🗺️',
    title: 'Юрисдикция',
    sub: 'город и округ · когда можно выйти за пределы',
    factions: ['lspd', 'lssd'],
    triggers: ['юрисдикция', 'юрисдикции', 'округ', 'блейн', 'палето', 'сэнди', 'город', 'чужая территория'],
    blocks: [
      { kind: 'note', title: 'Полиция (LSPD)', doc: 'region_pravoo_organa', num: '4', part: /^ч\. ?1$/ },
      { kind: 'note', title: 'Шериф (LSSD)', doc: 'region_pravoo_organa', num: '4', part: /^ч\. ?2$/ },
      { kind: 'steps', title: 'Когда можно действовать вне юрисдикции', doc: 'region_pravoo_organa', num: '5', part: /^ч\. ?1$/ },
      { kind: 'steps', title: 'Полиция вне юрисдикции', doc: 'region_pravoo_organa', num: '5', part: /^ч\. ?2$/, collapsed: true },
      { kind: 'steps', title: 'Шериф вне юрисдикции', doc: 'region_pravoo_organa', num: '5', part: /^ч\. ?3$/, collapsed: true },
      { kind: 'refs', title: 'Связанные статьи', refs: [['region_pravoo_organa', '4'], ['region_pravoo_organa', '5'], ['region_pravoo_organa', '18'], ['region_pravoo_organa', '19']] },
    ],
  },
  {
    id: 'prosecutor',
    icon: '⚖️',
    title: 'Прокурор: надзор',
    sub: 'законные требования · освобождение · обращения',
    factions: ['gov'],
    triggers: ['прокурор', 'прокурора', 'огп', 'надзор', 'предписание', 'обращение', 'жалоба', 'жалобу'],
    blocks: [
      { kind: 'note', title: 'Требовать устранения нарушений', doc: 'ofisa_genera_prokur', num: '30', part: /^ч\. ?1$/ },
      { kind: 'note', title: 'Устные распоряжения при задержании', doc: 'ofisa_genera_prokur', num: '30', part: /^ч\. ?2$/ },
      { kind: 'note', title: 'Запрос документов', doc: 'ofisa_genera_prokur', num: '30', part: /^ч\. ?3$/, collapsed: true },
      { kind: 'note', title: 'Освобождение незаконно задержанных', doc: 'ofisa_genera_prokur', num: '20', part: /^ч\. ?7$/ },
      { kind: 'steps', title: 'Что должно быть в обращении', doc: 'ofisa_genera_prokur', num: '8', part: /^ч\. ?4$/, collapsed: true },
      { kind: 'note', title: 'Обращение против госслужащего', doc: 'ofisa_genera_prokur', num: '8', part: /^ч\. ?10$/, collapsed: true },
      { kind: 'note', title: 'Госслужащего задерживают только через прокурора', doc: 'pk', num: '19', part: /^ч\. ?1$/, collapsed: true },
      { kind: 'refs', title: 'Связанные статьи', refs: [['ofisa_genera_prokur', '30'], ['ofisa_genera_prokur', '20'], ['ofisa_genera_prokur', '8'], ['ofisa_genera_prokur', '39'], ['pk', '19'], ['pk', '18']] },
    ],
  },
  {
    id: 'ems',
    icon: '🚑',
    title: 'EMS: на вызове',
    sub: 'вызов и прибытие · охраняемые территории · врачебная тайна · освидетельствование',
    factions: ['ems'],
    triggers: ['ems', 'емс', 'медик', 'медики', 'вызов', 'освидетельствование', 'врачебная тайна', 'больница', 'пациент'],
    blocks: [
      { kind: 'note', title: 'Реагирование на вызов', doc: 'ekstre_medici_sluzhb', num: '15', part: /^ч\. ?2$/ },
      { kind: 'note', title: 'На месте вызова', doc: 'ekstre_medici_sluzhb', num: '15', part: /^ч\. ?3$/ },
      { kind: 'note', title: 'Вызов на охраняемую территорию', doc: 'ekstre_medici_sluzhb', num: '3', part: /^ч\. ?3$/ },
      { kind: 'note', title: 'Врачебная тайна', doc: 'ekstre_medici_sluzhb', num: '14', part: /^ч\. ?2$/ },
      { kind: 'note', title: 'Когда сведения можно передать полиции', doc: 'ekstre_medici_sluzhb', num: '14', part: /^ч\. ?6$/, collapsed: true },
      { kind: 'steps', title: 'Освидетельствование в госучреждении: основания', doc: 'ekstre_medici_sluzhb', num: '22', part: /^ч\. ?2$/, collapsed: true },
      { kind: 'note', title: 'Устное заключение', doc: 'ekstre_medici_sluzhb', num: '22', part: /^ч\. ?7$/, collapsed: true },
      { kind: 'note', title: 'Право войти на охраняемую территорию', doc: 'ekstre_medici_sluzhb', num: '30', part: /^ч\. ?3$/, collapsed: true },
      { kind: 'refs', title: 'Связанные статьи', refs: [['ekstre_medici_sluzhb', '15'], ['ekstre_medici_sluzhb', '3'], ['ekstre_medici_sluzhb', '14'], ['ekstre_medici_sluzhb', '22'], ['ekstre_medici_sluzhb', '29'], ['ekstre_medici_sluzhb', '31']] },
    ],
  },
];

// ---------------- профили фракций ----------------
// Профиль меняет: какие памятки на главной, какие кодексы первыми, нужен ли чек-лист задержания,
// какие отыгровки и вопросы тренажёра. Поиск работает по всей базе в любом профиле.
const POLICE_MEMOS = ['arrest', 'jail', 'search', 'identity'];
export const FACTIONS = [
  { id: 'fib', short: 'FIB', name: 'ФРБ (FIB)', docs: ['federa_rassle_byuro', 'uk', 'pk', 'operat_rozysk', 'protiv_terror', 'gosuda_tayne', 'sistem_ordero'], proc: true, memos: ['fib', ...POLICE_MEMOS] },
  { id: 'lspd', short: 'LSPD', name: 'Полиция (LSPD)', docs: ['region_pravoo_organa', 'uk', 'ak', 'dk', 'pk'], proc: true, memos: [...POLICE_MEMOS, 'jurisdiction'] },
  { id: 'lssd', short: 'LSSD', name: 'Шериф (LSSD)', docs: ['region_pravoo_organa', 'uk', 'ak', 'dk', 'pk'], proc: true, memos: [...POLICE_MEMOS, 'jurisdiction'] },
  { id: 'ng', short: 'NG', name: 'Нацгвардия', docs: ['nacion_gvardi', 'chrezv_voenno_polozh', 'uk', 'pk'], proc: true, memos: POLICE_MEMOS },
  { id: 'gov', short: 'ОГП', name: 'Прокуратура (ОГП)', docs: ['ofisa_genera_prokur', 'pk', 'uk', 'sudebn_sistem_sudopr', 'advoka_advoka'], proc: false, memos: ['prosecutor', 'arrest', 'jail'] },
  { id: 'ems', short: 'EMS', name: 'EMS', docs: ['ekstre_medici_sluzhb', 'uk', 'ak'], proc: false, memos: ['ems'] },
];
export const factionOf = (id) => FACTIONS.find((f) => f.id === id) || null;
/** Памятки на главной для профиля; без профиля — все, кроме фракционных. */
export function memosFor(fid) {
  const f = factionOf(fid);
  if (!f) return MEMOS.filter((m) => !m.factions);
  return f.memos.map((id) => MEMOS.find((m) => m.id === id)).filter(Boolean);
}

// ---------------- сборка памятки из базы ----------------

const stem5 = (t) => String(t).toLowerCase().replace(/ё/g, 'е').split(/[^a-zа-я-]+/).filter((w) => w.length >= 4).map((w) => w.slice(0, 5));
/** Та ли это статья, что в Orlando: памятки и чек-лист собраны под нумерацию Orlando,
 *  на других серверах под тем же номером бывает совсем другая статья. На Orlando не проверяем —
 *  переименование статьи на форуме не должно прятать блоки. */
export function fitsAnchor(idx, it) {
  if (!it || !idx.server || idx.server === 'orlando') return !!it;
  const a = ANCHORS[it.docId + ':' + it.num];
  if (!a) return true;
  const have = new Set(stem5(it.title));
  return a.filter((w) => have.has(w)).length >= Math.ceil(a.length / 2);
}
export function findArticle(idx, docId, num) {
  for (const it of idx.items) if (it.docId === docId && it.num === num) return fitsAnchor(idx, it) ? it : null;
  return null;
}

/** «… последовательности: а) Надеть…; б) Предъявить…» → { intro, steps: [{mark, text}] } */
export function splitSteps(text) {
  const chunks = text.split(/\s(?=[а-яё]\)\s)/i);
  let intro = '';
  if (chunks.length && !/^[а-яё]\)\s/i.test(chunks[0])) intro = chunks.shift().trim();
  const steps = chunks.map((c) => {
    const m = /^([а-яё])\)\s*(.*)$/is.exec(c.trim());
    return m ? { mark: m[1], text: m[2].replace(/[;,.]\s*$/, '') } : { mark: '•', text: c.trim() };
  });
  return { intro, steps };
}

export function buildMemo(idx, memo) {
  const blocks = [];
  for (const b of memo.blocks) {
    if (b.kind === 'refs') {
      const items = b.refs.map(([d, n]) => findArticle(idx, d, n)).filter(Boolean);
      if (items.length) blocks.push({ ...b, items });
      continue;
    }
    const it = findArticle(idx, b.doc, b.num);
    if (!it) continue;
    let part = null;
    if (b.part) part = it.parts.find((p) => b.part.test(p.n));
    else if (b.match) part = it.parts.find((p) => b.match.test(p.t));
    let text = b.useTitle ? it.title : part ? part.t : null;
    if (!text) continue;
    if (b.withParts) text += it.parts.map((p) => '\n' + (p.n ? p.n + ': ' : '') + p.t).join('');
    if (b.extract) {
      const m = b.extract.exec(text);
      if (m) text = m[1].trim();
    }
    const out = { ...b, item: it, partN: part ? part.n : null, text };
    if (b.kind === 'steps') Object.assign(out, splitSteps(text));
    blocks.push(out);
  }
  return { ...memo, blocks };
}

/** Какие памятки показать для запроса. «арестовал 10.5 в кпз» → номера и кодексы отбрасываются. */
export function matchMemos(query) {
  const words = norm(query)
    .replace(/[^a-zа-я0-9.\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !/\d/.test(w) && !/^(ук|ак|дк|пк|гк|тк|эк|ст|статья|ч|в|и|на|за|по)$/.test(w));
  const q = words.join(' ');
  if (!q || q.length < 3 || words.length > 6) return [];
  const score = (m) => {
    let best = 0;
    for (const t of m.triggers) {
      if (words.includes(t) || (t.includes(' ') && q.includes(t))) best = Math.max(best, 3); // точное слово
      else if (q.startsWith(t)) best = Math.max(best, 2);
      else if (words.some((w) => w.length >= 4 && (t.startsWith(w) || (w.length >= 5 && w.startsWith(t.slice(0, Math.max(4, t.length - 2))))))) best = Math.max(best, 1);
    }
    return best;
  };
  return MEMOS.map((m, i) => ({ m, s: score(m), i })).filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s || x.i - y.i).map((x) => x.m);
}
