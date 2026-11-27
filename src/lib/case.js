// «Дело»: ссылки со стадией и ролью соучастника, отягчающие и итог — срок, штрафы, КПЗ, боло.
// Все доли и ссылки читаются из текста УК (5.2, 5.2.1, 3.1, 3.4, 5.4), а не вшиты.

import { refText, penaltyYears, penaltyFine, fmtMoney, fmtTerm } from './format.js';
import { kpzPerStar, sumCap } from './law.js';

export const CASE_STAGES = {
  attempt: { label: 'покушение', def: 3 / 4, def3: /^Покушением/i, pen: /покушение/i },
  prep: { label: 'приготовление', def: 1 / 2, def3: /^Приготовлением/i, pen: /приготовлени/i },
};
export const CASE_ROLES = {
  org: { label: 'организатор', re: /^Организатором/i },
  inst: { label: 'подстрекатель', re: /^Подстрекателем/i },
  acc: { label: 'пособник', re: /^Пособником/i },
};
export const CASE_AGGR = {
  recid: { label: 'Рецидив', re: /рецидив/i },
  group: { label: 'Группа лиц', re: /в составе группы лиц/i },
};
const FRACTIONS = [[/трех четвертей|трёх четвертей/i, 3 / 4], [/двух третей/i, 2 / 3], [/половин/i, 1 / 2], [/одной трети|трети/i, 1 / 3], [/четверти/i, 1 / 4]];

const ukItem = (idx, num) => idx.items.find((i) => i.docId === 'uk' && i.num === num) || null;

/** Ссылка на часть статьи УК, найденную по началу текста: «ч. 2 ст. 3.1 УК». */
export function ukPartRef(idx, num, re, mode) {
  const it = ukItem(idx, num);
  const p = it && it.parts.find((x) => re.test(x.t));
  return p ? refText(it, p.n, mode) : '';
}

/** Доля срока за неоконченное преступление из УК 5.2.1; нет статьи — значение по умолчанию. */
export function stageFactor(idx, stage, mode) {
  const s = CASE_STAGES[stage];
  if (!s) return { f: 1, ref: '' };
  const it = ukItem(idx, '5.2.1');
  const p = it && it.parts.find((x) => s.pen.test(x.t) && /не может превышать/i.test(x.t));
  const fr = p && FRACTIONS.find(([re]) => re.test(p.t));
  return { f: fr ? fr[1] : s.def, ref: p ? refText(it, p.n, mode) : '' };
}

/** Отягчающее из УК 5.4: «п. «и» ч. 1 ст. 5.4 УК». */
export function aggrRef(idx, id, mode) {
  const it = ukItem(idx, '5.4');
  const p = it && it.parts.find((x) => CASE_AGGR[id].re.test(x.t));
  if (!p) return '';
  const m = new RegExp('([а-яё])\\)\\s*[^;]*?' + CASE_AGGR[id].re.source, 'i').exec(p.t);
  return (m ? `п. «${m[1]}» ` : '') + refText(it, p.n, mode);
}

/** Ссылка с учётом стадии и роли: «ч. 1 ст. 10.5 УК (покушение, ч. 2 ст. 3.1 УК; пособник, ч. 5 ст. 3.4 УК)». */
export function caseRef(idx, c, mode) {
  const base = refText(c.item, c.part, mode);
  const ex = [];
  const sg = CASE_STAGES[c.stage];
  if (sg) {
    const r = ukPartRef(idx, '3.1', sg.def3, mode);
    ex.push(r ? `${sg.label}, ${r}` : sg.label);
  }
  const rl = CASE_ROLES[c.role];
  if (rl) {
    const r = ukPartRef(idx, '3.4', rl.re, mode);
    ex.push(r ? `${rl.label}, ${r}` : rl.label);
  }
  return ex.length ? `${base} (${ex.join('; ')})` : base;
}

/** Записи дела с найденными статьями: [{key, part, stage?, role?, k, item}] */
export function caseItems(idx, list) {
  const byKey = idx.byKey;
  return list.map((c, k) => ({ ...c, k, item: byKey.get(c.key) })).filter((c) => c.item);
}

/** Новое значение модификатора: повторное нажатие снимает, «оконченное»/«исполнитель» — сброс. */
export function applyCaseMod(caseList, mods, spec) {
  const [f, v, k] = spec.split(':');
  if (f === 'aggr') return { list: caseList, mods: { ...mods, [v]: !mods[v] } };
  const c = caseList[+k];
  if (!c) return { list: caseList, mods };
  const next = caseList.slice();
  next[+k] = { ...c, [f]: c[f] === v || v === 'done' || v === 'exec' ? undefined : v };
  return { list: next, mods };
}

/**
 * Итог по делу: срок поглощением (УК 5.2 ч.4) и полным сложением с пределом (УК 5.2 ч.6),
 * КПЗ по максимальной звезде (ПГО 1.21) и уровень боло (ПК 27: 1 год = 1 уровень).
 * @returns {{ parts: Array<Array<string|{b?:string, small?:string}>>, text: string }}
 */
export function caseTotals(idx, items, { mods = {}, mode } = {}) {
  const yrs = items.map((c) => penaltyYears(c.item) * stageFactor(idx, c.stage, mode).f).filter(Boolean);
  const reduced = items.filter((c) => CASE_STAGES[c.stage] && penaltyYears(c.item));
  const maxStars = Math.max(0, ...items.map((c) => c.item.stars || 0));
  const per = kpzPerStar(idx);
  const parts = [], plain = [];
  if (yrs.length) {
    const absorb = Math.max(...yrs);
    // максимум дала неоконченная статья — это верхняя граница, не точный срок
    const fullMax = Math.max(0, ...items.filter((c) => !CASE_STAGES[c.stage]).map((c) => penaltyYears(c.item)));
    const upTo = reduced.length && absorb > fullMax ? 'до ' : '';
    if (yrs.length > 1) {
      const cap = sumCap(idx);
      const sum = Math.min(yrs.reduce((a, b) => a + b, 0), cap ? cap.years : Infinity);
      const p = ['Срок: ', { b: upTo + fmtTerm(absorb) }, ' поглощением ', { small: '(УК 5.2)' }];
      if (sum > absorb) {
        p.push(' · сложением до ', { b: fmtTerm(sum) });
        if (cap) p.push(' ', { small: `(не более ${cap.years}, УК 5.2 ${cap.part})` });
      }
      parts.push(p);
      plain.push(`Срок: ${upTo}${fmtTerm(absorb)} поглощением${sum > absorb ? `, сложением до ${fmtTerm(sum)}` : ''}`);
    } else {
      parts.push(['Срок: ', { b: upTo + fmtTerm(absorb) }]);
      plain.push(`Срок: ${upTo}${fmtTerm(absorb)}`);
    }
    if (reduced.length) {
      const refs = [...new Set(reduced.map((c) => stageFactor(idx, c.stage, mode).ref).filter(Boolean))].join(', ');
      parts.push([{ small: `неоконченное: срок снижен${refs ? ` (${refs})` : ''}` }]);
    }
    // ПК 27: 1 год = 1 уровень; неполный год уровень не добавляет, но не меньше 1
    const bolo = Math.max(1, Math.floor(absorb + 1e-9));
    parts.push(['боло ', { b: `${bolo} ур.` }]);
    plain.push(`боло ${bolo} ур.`);
  }
  // штрафы — только по статьям без лишения свободы (в УК штраф обычно альтернатива сроку)
  const fines = items.filter((c) => !penaltyYears(c.item)).map((c) => penaltyFine(c.item)).filter(Boolean);
  if (fines.length) {
    const lo = fines.reduce((a, f) => a + f.min, 0), hi = fines.reduce((a, f) => a + f.max, 0);
    const v = lo === hi ? fmtMoney(hi) : lo ? `${fmtMoney(lo)} – ${fmtMoney(hi)}` : `до ${fmtMoney(hi)}`;
    const p = ['штрафы: ', { b: v }];
    if (fines.length > 1) p.push(' ', { small: `(сумма по ${fines.length} ст.)` });
    parts.push(p);
    plain.push(`Штрафы: ${v}`);
  }
  const aggr = Object.keys(CASE_AGGR).filter((id) => mods[id]);
  if (aggr.length) {
    const list = aggr.map((id) => {
      const r = aggrRef(idx, id, mode);
      return `${CASE_AGGR[id].label.toLowerCase()}${r ? ` (${r})` : ''}`;
    }).join(', ');
    parts.push(['отягчающие: ', { b: list }, ' ', { small: '— срок ближе к верхней границе статьи' }]);
    plain.push(`Отягчающие: ${list}`);
  }
  if (per && maxStars) {
    const m = per.min * Math.min(maxStars, 5);
    parts.push(['КПЗ до ', { b: `${m} мин` }, ' ', { small: `(${per.it.doc.short} ${per.it.num})` }]);
    plain.push(`КПЗ до ${m} мин`);
  }
  return { parts, text: plain.join(' · ') };
}
