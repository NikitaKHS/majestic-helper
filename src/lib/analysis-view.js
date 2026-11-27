// Карточка «Разбор ситуации»: готовые разборы (маска, больница, казино…) и разбор главной статьи —
// наказание, оформление, кто ведёт дело и можешь ли ты, основания, эпизоды и итог. Чистая функция → данные для <Analysis>.

import { matchCases, jurisdiction, grounds, govNote, notesOf, penaltyRange, mainOf, sanctionOf } from './logic/analysis.js';
import { clip, titleOf } from './format.js';
import { procBits, richText } from './law.js';
import { caseTotals } from './case.js';

const ref = (x) => ({ key: x.it.key, part: x.part || '', label: x.label });

/**
 * @param {object} r      результат idx.search
 * @param {object} ctx    { idx, q, fac, mode }
 * @returns {null | { facShort, cases, main, copyText }}
 */
export function buildAnalysis(r, { idx, q, fac, mode }) {
  const cases = matchCases(r.layoutFixed || q, idx, fac ? fac.id : '');
  const main = mainOf(r);
  if (!cases.length && !main) return null;
  const copy = [];
  const out = { facShort: fac ? fac.short : '', cases: [], main: null, copyText: '' };

  for (const c of cases) {
    // наказание за пункт: правило — санкция сотруднику, статья — срок/штраф (один раз на норму)
    const seen = new Set();
    const points = c.points.map((pt) => {
      let pen = null;
      if (!seen.has(pt.r.label)) {
        seen.add(pt.r.label);
        const sn = sanctionOf(pt.r);
        if (sn) pen = { kind: sn.kind, text: (sn.kind === 'rule' ? 'за нарушение — ' : 'по статье — ') + sn.text };
      }
      return { text: pt.text, bad: pt.tone === 'bad', ref: ref(pt.r), pen };
    });
    out.cases.push({ id: c.id, verdict: c.verdict, points, todo: c.todo || [] });
    copy.push(`${c.title}: ${c.verdict} (${[...new Set(c.points.map((pt) => pt.r.label))].join(', ')})`);
    if (c.todo) copy.push(...c.todo.map((t, k) => `${k + 1}. ${t}`));
  }

  if (main) {
    const rows = [];
    const pen = main.penalty ? penaltyRange(main.penalty) || clip(main.penalty, 160) : '';
    if (pen) rows.push({ label: 'Наказание', text: pen, title: main.penalty });
    const pb = procBits(idx, main);
    if (pb.length) rows.push({ label: 'Оформление', rich: pb });
    const j = jurisdiction(main, fac, idx);
    if (j) {
      rows.push({
        label: j.you && fac ? 'Ты — ' + fac.short : 'Кто ведёт',
        verdict: j.you ? { ok: j.you.ok, text: j.you.text } : null,
        text: j.you ? '' : j.who,
        refs: j.refs.map(ref),
      });
    }
    const denied = !!(j && j.you && !j.you.ok);
    const g = fac && fac.proc && main.docId === 'uk' && !denied ? grounds(idx) : null;
    if (g) rows.push({ label: 'Основание', text: g.text, refs: [ref(g.r)] });
    const gn = govNote(main, idx);
    if (gn) rows.push({ label: 'Госслужащий', text: gn.text, refs: [ref(gn.r)] });
    for (const n of notesOf(main)) rows.push({ label: n.n, text: n.t.length > 240 ? n.t.slice(0, 240) + '…' : n.t });

    // несколько эпизодов: «угнал, убегал от полиции и стрелял» → статья на каждый и общий итог
    const eps = [];
    for (const e of r.episodes || []) if (e.it.kind === 'law' && (e.it.penalty || e.it.stars) && !eps.some((x) => x.it === e.it)) eps.push(e);
    const tot = eps.length >= 2 ? caseTotals(idx, eps.map((e) => ({ item: e.it })), { mode }) : null;
    if (tot) {
      copy.push('Эпизоды: ' + eps.map((e) => `${e.label} — ${e.it.doc.short} ${e.it.num}`).join('; '));
      if (tot.text) copy.push(tot.text);
    } else {
      copy.push(`${main.doc.short} ${main.num} — ${clip(titleOf(main), 90)}`);
      if (pen) copy.push('Наказание: ' + pen);
      if (pb.length) copy.push(pb.map(richText).join(' · '));
    }
    if (g) copy.push('Основание: ' + g.r.label);

    // альтернативы — только по тем же признакам ситуации, что и главная статья
    const mainWhy = new Set((r.why && r.why.get(main.idx)) || []);
    const alts = r.items.slice(0, 6).filter((it) => it !== main && it.kind === 'law' && (it.penalty || it.stars) &&
      ((r.why && r.why.get(it.idx)) || []).some((w) => mainWhy.has(w))).slice(0, 2);

    out.main = {
      item: main,
      title: clip(titleOf(main), 110),
      rows,
      eps: tot ? eps.map((e) => ({ label: e.label, item: e.it, title: clip(titleOf(e.it), 56) })) : [],
      total: tot ? tot.parts : [],
      alts: alts.map((it) => ({ item: it, title: clip(titleOf(it), 48) })),
      canDetain: !!(fac && fac.proc && !denied),
      caseKeys: tot ? eps.map((e) => e.it.key) : [main.key],
    };
  }
  out.copyText = copy.join('\n');
  return out;
}
