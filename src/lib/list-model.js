// Модель левой колонки: что показать на вкладке (главная, оглавление кодекса, результаты поиска,
// избранное, «Дело») и плоский список строк, по которым ходят стрелки.
// Чистая функция: на входе состояние, на выходе блоки для <List> — легко проверить тестами без DOM.

import { checkRules, RULE_CATS, ruleCat } from './logic/rulecheck.js';
import { matchMemos, factionOf } from './logic/memos.js';
import { sortedDocs, docFilterFn, docFilterName, relatedRules, filterByQuery } from './law.js';
import { caseItems } from './case.js';
import { buildAnalysis } from './analysis-view.js';

export const MAX_ROWS = 80;
export const kindOfTab = (tab) => (tab === 'rules' ? 'rule' : 'law');

/**
 * @typedef {{type:'item', item:any, part?:string|null, aux?:boolean} | {type:'doc', docId:string} | {type:'memo', memo:any, ctx:any[]|null}} Row
 * @param {object} s  { idx, tab, q, docF, faction, recent, favs, caseList, refMode, now }
 * @returns {{ blocks: any[], rows: Row[], res: any, meta: {count:number, ms:number}|null }}
 */
export function buildList(s) {
  const rows = [];
  const blocks = [];
  const out = { blocks, rows, res: null, meta: null };
  const { idx } = s;
  if (!idx) {
    blocks.push({ t: 'boot' });
    return out;
  }
  const push = (row) => rows.push(row) - 1;
  const itemRow = (item, opts = {}, part = null) => ({ t: 'row', i: push({ type: 'item', item, part }), item, opts });
  const q = s.q.trim();

  if (s.tab === 'fav') {
    const items = [...s.favs].map((k) => idx.byKey.get(k)).filter(Boolean);
    const list = q ? filterByQuery(items, s.q) : items;
    if (!list.length) blocks.push({ t: 'empty', kind: 'fav' });
    for (const it of list) blocks.push(itemRow(it, { noSnip: true, rm: true }));
    return out;
  }

  if (s.tab === 'case') {
    const items = caseItems(idx, s.caseList);
    if (!items.length) {
      blocks.push({ t: 'empty', kind: 'case' });
      return out;
    }
    blocks.push({ t: 'caseSum', items });
    for (const c of items) blocks.push({ ...itemRow(c.item, { noSnip: true, rm: true }, c.part), t: 'caseRow', c });
    return out;
  }

  const kind = kindOfTab(s.tab);
  const docF = s.docF;
  const inDoc = docFilterFn(docF);
  const filter = (it) => it.kind === kind && inDoc(it);

  // ---------- главная / оглавление ----------
  if (!q) {
    if (docF && !docF.startsWith('cat:')) blocks.push(tocBlock(idx, docF, '', s, push));
    else home(s, docF ? docF.slice(4) : null, blocks, push, itemRow);
    return out;
  }

  // ---------- поиск ----------
  const t0 = performance.now();
  let r = idx.search(s.q, filter);
  // в выбранном документе пусто (например, «ук 10.5» при открытом ЗСОШ) — ищем по всем
  let widened = false;
  if (docF && !r.items.length && r.mode !== 'doc') {
    const r2 = idx.search(s.q, (it) => it.kind === kind);
    if (r2.items.length || r2.mode === 'doc') {
      r = r2;
      widened = true;
    }
  }
  out.res = r;
  if (widened) blocks.push({ t: 'note', kind: 'widened', text: docFilterName(idx, docF) });
  if (r.layoutFixed) blocks.push({ t: 'note', kind: 'layout', text: r.layoutFixed });

  // сверка с правилами проекта: «задержал сотрудника lspd», «посадил на 60 минут за 3 звезды»
  const ctxItems = r.mode === 'context' ? r.refItems : r.mode === 'ref' ? r.items.slice(0, 1) : [];
  const ctxStars = Math.max(0, ...ctxItems.map((it) => it.stars || 0));
  for (const c of checkRules(s.q, idx, ctxStars)) blocks.push({ t: 'rc', i: push({ type: 'item', item: c.item, part: null, aux: true }), c });

  const memos = s.tab === 'laws' ? matchMemos(r.layoutFixed || s.q) : [];
  const ctx = r.mode === 'context' ? r.refItems : null;
  for (const m of memos) blocks.push({ t: 'memo', i: push({ type: 'memo', memo: m, ctx }), memo: m, ctx });

  if (s.tab === 'laws' && r.mode !== 'doc' && r.mode !== 'ref') {
    const an = buildAnalysis(r, { idx, q: s.q, fac: factionOf(s.faction), mode: s.refMode });
    if (an) blocks.push({ t: 'analysis', data: an });
  }

  if (r.mode === 'doc') {
    const d = idx.docs.get(r.doc);
    if (d && d.kind === kind) blocks.push(tocBlock(idx, r.doc, 'Enter — выбрать фильтр', s, push));
    else blocks.push({ t: 'empty', kind: 'otherTab', title: d ? d.title : '', tab: d && d.kind === 'rule' ? 'Правила' : 'Законы' });
    return out;
  }
  if (!r.items.length && !memos.length) {
    blocks.push({ t: 'empty', kind: 'nothing' });
    return out;
  }

  const max = Math.min(r.items.length, MAX_ROWS);
  if (r.mode === 'ref') blocks.push({ t: 'sect', text: `Статья ${r.ref.num}${r.ref.doc ? ' · ' + idx.docs.get(r.ref.doc).short : ''}` });
  if (r.mode === 'context') blocks.push({ t: 'sect', text: 'Из запроса' });
  if (r.mode === 'situation' && r.concepts && r.concepts.length) blocks.push({ t: 'sit', concepts: r.concepts });
  const nRef = r.mode === 'context' ? r.refItems.length : 0;
  // правила проекта по той же ситуации — после первых статей, чтобы не теряться внизу
  const related = s.tab === 'laws' && (r.mode === 'situation' || (r.mode === 'context' && r.rest))
    ? relatedRules(idx, r.mode === 'context' ? r.rest : s.q) : [];
  const relAt = Math.min(max, nRef + 5);
  const pushRelated = () => {
    blocks.push({ t: 'sect', text: 'Правила по теме' });
    for (const it of related) blocks.push(itemRow(it, { noSnip: true }));
  };
  for (let k = 0; k < max; k++) {
    const it = r.items[k];
    if (related.length && k === relAt) pushRelated();
    if (nRef && k === nRef) {
      blocks.push({ t: 'sect', text: 'Похожее' });
      if (r.concepts && r.concepts.length) blocks.push({ t: 'sit', concepts: r.concepts });
    }
    blocks.push(itemRow(it, { terms: r.terms, forceSnip: k >= nRef, why: r.why ? r.why.get(it.idx) : null }));
  }
  if (related.length && relAt >= max) pushRelated();
  if (r.items.length > max) blocks.push({ t: 'more', n: r.items.length - max });
  out.meta = { count: r.items.length, ms: performance.now() - t0 };
  return out;
}

function home(s, cat, blocks, push, itemRow) {
  const { idx } = s;
  const isRules = s.tab === 'rules';
  let docs = sortedDocs(idx, kindOfTab(s.tab), s.faction);
  if (cat) docs = docs.filter((d) => ruleCat(d.id) === cat);
  if (!cat) blocks.push({ t: 'banners' });
  if (s.tab === 'laws') {
    if (s.faction == null) blocks.push({ t: 'facPick' });
    blocks.push({ t: 'memoStrip' }, { t: 'toolsStrip' });
  }
  // недавние — сверху: это то, что нужно чаще всего
  const recent = cat ? [] : s.recent.map((k) => idx.byKey.get(k)).filter((it) => it && it.kind === kindOfTab(s.tab)).slice(0, 4);
  if (recent.length) {
    blocks.push({ t: 'sect', text: 'Недавние' });
    for (const it of recent) blocks.push(itemRow(it, { noSnip: true, noPen: true }));
  }
  const grid = (title, list) => blocks.push({ t: 'grid', title, isRules, tiles: list.map((d) => ({ i: push({ type: 'doc', docId: d.id }), doc: d })) });
  if (isRules) {
    for (const c of RULE_CATS) {
      const list = docs.filter((d) => ruleCat(d.id) === c.id);
      if (list.length) grid(c.full, list);
    }
  } else {
    grid('Кодексы и законы', docs);
  }
}

function tocBlock(idx, docId, hint, s, push) {
  const d = idx.docs.get(docId);
  // маленький документ — главы сразу раскрыты, чтобы не кликать по каждой
  const single = d.chapters.length === 1 || d.count <= 30;
  const chapters = d.chapters.filter((ch) => ch.items.length).map((ch) => ({
    title: ch.title || 'Без главы',
    rows: ch.items.map((item) => ({ i: push({ type: 'item', item, part: null }), item })),
  }));
  return { t: 'toc', doc: d, hint, single, chapters };
}
