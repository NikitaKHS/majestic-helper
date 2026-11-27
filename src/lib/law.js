// Предметные функции поверх индекса законов (LawIndex): порядок кодексов, КПЗ, оформление, связанные правила.
// Чистые: принимают индекс аргументом, ничего не рисуют.
//
// «Rich» — простой формат текста с выделением для компонента <Rich>:
//   массив кусочков: строка | { b: 'жирное' } | { small: 'мелкое' }

import { DOC_PRIORITY, norm } from './logic/search.js';
import { RULE_CATS, ruleCat } from './logic/rulecheck.js';
import { factionOf } from './logic/memos.js';
import { isCrime, penaltyYears } from './format.js';

const memo = new WeakMap();
function cached(idx, key, fn) {
  let m = memo.get(idx);
  if (!m) memo.set(idx, (m = new Map()));
  if (!m.has(key)) m.set(key, fn());
  return m.get(key);
}

/** Минут КПЗ за звезду — из правил (ПГО 1.21: «за 1 звезду - до 10 минут»), а не вшито. */
export function kpzPerStar(idx) {
  return cached(idx, 'kpz', () => {
    for (const it of idx.items) {
      if (it.kind !== 'rule' || !/кпз/i.test(it.title)) continue;
      const m = /за\s*1\s*звезд\S*\s*[-–—]?\s*до\s*(\d+)\s*мин/i.exec(it.title);
      if (m) return { min: +m[1], it };
    }
    return null;
  });
}

/** Предел сложения сроков из УК 5.2 («не более 10 лет лишения свободы»). */
export function sumCap(idx) {
  return cached(idx, 'cap', () => {
    const a = idx.items.find((i) => i.docId === 'uk' && i.num === '5.2');
    const p = a && a.parts.find((x) => /не более\s*\d+\s*лет/i.test(x.t));
    return p ? { years: +/не более\s*(\d+)\s*лет/i.exec(p.t)[1], part: p.n } : null;
  });
}

/** «Оформление» статьи: КПЗ по звёздам и уровень боло по сроку. Массив Rich. */
export function procBits(idx, it) {
  if (it.kind !== 'law' || !isCrime(it)) return [];
  const per = kpzPerStar(idx);
  const yrs = penaltyYears(it);
  const bits = [];
  if (per && it.stars) bits.push(['КПЗ до ', { b: `${per.min * Math.min(it.stars, 5)} мин` }, ' ', { small: `(${per.it.doc.short} ${per.it.num})` }]);
  if (yrs) bits.push(['боло ', { b: `${yrs} ур.` }, ' ', { small: '(ПК 27)' }]);
  return bits;
}

/** Rich → обычный текст (для копирования). */
export const richText = (r) => r.map((x) => (typeof x === 'string' ? x : x.b ?? x.small ?? '')).join('');

/** Статьи документа подряд — для «предыдущая / следующая». */
export function docFlat(idx, docId) {
  return cached(idx, 'flat:' + docId, () => {
    const d = idx.docs.get(docId);
    return d ? d.chapters.flatMap((c) => c.items) : [];
  });
}

/** Документы вкладки в порядке показа: правила — по категориям, законы — сначала кодексы фракции. */
export function sortedDocs(idx, kind, factionId) {
  const docs = [...idx.docs.values()].filter((d) => d.kind === kind);
  const catOrder = (d) => (kind === 'rule' ? RULE_CATS.findIndex((c) => c.id === ruleCat(d.id)) : 0);
  const f = factionOf(factionId);
  const prio = (d) => {
    if (kind === 'rule') {
      const c = RULE_CATS.find((x) => x.id === ruleCat(d.id));
      const k = c.docs.indexOf(d.id);
      return k < 0 ? 99 : k;
    }
    const fp = f ? f.docs.indexOf(d.id) : -1;
    if (fp >= 0) return fp - 50;
    const p = DOC_PRIORITY.indexOf(d.id);
    return p < 0 ? 99 : p;
  };
  return docs.sort((a, b) => catOrder(a) - catOrder(b) || prio(a) - prio(b));
}

/** Фильтр вкладки: id документа или категория правил «cat:gov». */
export function docFilterFn(docF) {
  if (!docF) return () => true;
  if (docF.startsWith('cat:')) {
    const c = docF.slice(4);
    return (it) => ruleCat(it.docId) === c;
  }
  return (it) => it.docId === docF;
}

export function docFilterName(idx, docF) {
  if (docF.startsWith('cat:')) {
    const c = RULE_CATS.find((x) => x.id === docF.slice(4));
    return c ? c.full : docF;
  }
  const d = idx.docs.get(docF);
  return d ? d.short : docF;
}

/** Правила проекта, которые относятся к описанной ситуации (сначала ПГО и прочие «гос»). */
export function relatedRules(idx, text) {
  if (!text || text.trim().length < 4) return [];
  const rr = idx.search(text, (it) => it.kind === 'rule');
  if (!rr.items.length || (rr.mode !== 'situation' && rr.mode !== 'text')) return [];
  const strong = rr.items.slice(0, 12).filter((it) => !rr.why || (rr.why.get(it.idx) || []).length);
  const rank = (it) => (ruleCat(it.docId) === 'gov' ? 0 : 1);
  return strong.map((it, k) => ({ it, k })).sort((a, b) => rank(a.it) - rank(b.it) || a.k - b.k).slice(0, 3).map((x) => x.it);
}

/** «ПК 17 ч.4» → { it, part: '4' } */
export function refItem(idx, ref) {
  const m = /^([А-ЯЁA-Z]+)\s+([\d.]+)(?:\s*ч\.?\s*([\d.]+))?/.exec(ref || '');
  const it = m && idx.items.find((i) => i.doc.short === m[1] && i.num === m[2]);
  return it ? { it, part: m[3] || '' } : null;
}

/** Ссылки вида «ПК 15 ч.1 · ПК 20» → [{label, it?, part}] — для кнопок «открыть». */
export function splitRefs(idx, refs) {
  return String(refs || '').split(' · ').filter(Boolean).map((label) => ({ label, ...(refItem(idx, label) || {}) }));
}

/** Фильтр избранного по строке поиска. */
export function filterByQuery(items, q) {
  const n = norm(q.trim());
  return items.filter((it) => (it.doc.short + ' ' + it.num + ' ' + it.normTitle + ' ' + it.normBody).toLowerCase().includes(n));
}

/** Метки статьи: против гос, совершает госслужащий, дорожное. */
export function govMarks(it) {
  const out = [];
  if (it.gov === 'target') out.push({ cls: 'gb-t', icon: 'badge', full: 'против гос', short: '', title: 'Посягательство на госсотрудника, госимущество или охраняемый объект' });
  if (it.gov === 'subj') out.push({ cls: 'gb-s', icon: 'gov', full: 'для госслужащих', short: 'ГОС', title: 'Совершает госслужащий: должностное лицо, сотрудник, военнослужащий' });
  if (it.docId === 'dk') out.push({ cls: 'gb-car', icon: 'car', full: 'дорожное', short: '', title: 'Дорожный кодекс' });
  return out;
}
