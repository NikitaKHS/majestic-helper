// «Что изменилось» после обновления базы.
// После каждой загрузки базы текст каждой статьи сравнивается со снимком прошлой версии
// (неважно, откуда пришла новая: Protocol-Data, импорт с форума или новая версия программы).
// Отличия сохраняются вместе со старым текстом — в статье видно, что именно поменяли.

import { esc } from './search.js';

export const CHANGES_DAYS = 14; // сколько дней помечать изменённые статьи
const OLD_TEXT_LIMIT = 400;     // старый текст храним для стольких изменённых статей

// мелочи вёрстки (кавычки, тире, ё, пробелы) изменением не считаем — иначе импорт с форума «изменит» всё
const clean = (s) => String(s || '').replace(/[«»“”„"]/g, '"').replace(/[–—−]/g, '-').replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();

export function itemText(it) {
  return [it.title, ...it.parts.map((p) => (p.n ? p.n + ': ' : '') + p.t)].filter(Boolean).join('\n');
}

export function snapshot(items) {
  const o = {};
  for (const it of items) o[it.key] = itemText(it);
  return o;
}

/**
 * Сравнить снимки. prev — прошлая запись изменений (если её ещё не убрали — сливаем, чтобы два
 * обновления подряд не стёрли первое). Возвращает запись или null, если ничего не поменялось.
 */
export function diffSnapshots(old, cur, meta, prev) {
  const changed = [], added = [], removed = [];
  for (const k in cur) {
    if (!(k in old)) added.push(k);
    else if (clean(old[k]) !== clean(cur[k])) changed.push(k);
  }
  for (const k in old) if (!(k in cur)) removed.push({ key: k, text: old[k].slice(0, 400) });
  if (!changed.length && !added.length && !removed.length) return null;

  const rec = { at: Date.now(), dbDate: meta.dbDate, source: meta.source, changed: [], added, removed, seen: false };
  const keep = prev && Date.now() - prev.at < CHANGES_DAYS * 864e5 ? prev : null;
  const prevOld = new Map(keep ? keep.changed.map((c) => [c.key, c.old]) : []);
  changed.forEach((key, i) => {
    // самый ранний известный текст — чтобы видеть всё, что поменялось с последнего просмотра
    const o = prevOld.has(key) ? prevOld.get(key) : old[key];
    rec.changed.push(i < OLD_TEXT_LIMIT ? { key, old: o } : { key });
  });
  if (keep) {
    const has = new Set(rec.changed.map((c) => c.key));
    // ранее изменённые и до сих пор отличающиеся от того старого текста
    for (const c of keep.changed) if (!has.has(c.key) && c.key in cur && (c.old == null || clean(c.old) !== clean(cur[c.key]))) rec.changed.push(c);
    for (const k of keep.added) if (k in cur && !rec.added.includes(k)) rec.added.push(k);
    for (const r of keep.removed) if (!(r.key in cur) && !rec.removed.some((x) => x.key === r.key)) rec.removed.push(r);
  }
  return rec;
}

/** Пометка статьи: 'changed' | 'added' | null. */
const markCache = new WeakMap(); // не в самой записи: она сохраняется в localStorage, Set там не выживет
export function markOf(rec, key) {
  if (!rec || Date.now() - rec.at > CHANGES_DAYS * 864e5) return null;
  let c = markCache.get(rec);
  if (!c) { c = { ch: new Set(rec.changed.map((x) => x.key)), ad: new Set(rec.added) }; markCache.set(rec, c); }
  return c.ch.has(key) ? 'changed' : c.ad.has(key) ? 'added' : null;
}
export const oldTextOf = (rec, key) => (rec && rec.changed.find((c) => c.key === key) || {}).old;

/** Разница по словам: <del>было</del><ins>стало</ins>. */
export function wordDiff(a, b) {
  const A = String(a).split(/(\s+)/).filter(Boolean), B = String(b).split(/(\s+)/).filter(Boolean);
  // общее начало и конец — отрезаем, DP только по середине
  let s = 0;
  while (s < A.length && s < B.length && A[s] === B[s]) s++;
  let e = 0;
  while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
  const a2 = A.slice(s, A.length - e), b2 = B.slice(s, B.length - e);
  const out = [];
  const push = (t, x) => { if (out.length && out[out.length - 1][0] === t) out[out.length - 1][1] += x; else out.push([t, x]); };
  if (s) push('=', A.slice(0, s).join(''));
  const n = a2.length, m = b2.length;
  if (n * m > 4e6) { push('-', a2.join('')); push('+', b2.join('')); }
  else {
    const W = m + 1, L = new Uint32Array((n + 1) * W);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
      L[i * W + j] = a2[i] === b2[j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (a2[i] === b2[j]) { push('=', a2[i]); i++; j++; }
      else if (L[(i + 1) * W + j] >= L[i * W + j + 1]) push('-', a2[i++]);
      else push('+', b2[j++]);
    }
    while (i < n) push('-', a2[i++]);
    while (j < m) push('+', b2[j++]);
  }
  if (e) push('=', A.slice(A.length - e).join(''));
  // длинные неизменённые куски сворачиваем: вокруг каждой правки — по CTX слов контекста
  const CTX = 14;
  const fold = (x, k) => {
    const w = x.split(/(\s+)/);
    const words = w.filter((t) => /\S/.test(t)).length;
    if (words <= CTX * 2 + 4) return esc(x);
    const take = (arr, n) => { const r = []; let c = 0; for (const t of arr) { r.push(t); if (/\S/.test(t) && ++c >= n) break; } return r; };
    const head = take(w, CTX).join(''), tail = take(w.slice().reverse(), CTX).reverse().join('');
    const gap = '<span class="gap"> … </span>';
    if (k === 0) return gap + esc(tail.trimStart());
    if (k === out.length - 1) return esc(head.trimEnd()) + gap;
    return esc(head.trimEnd()) + gap + esc(tail.trimStart());
  };
  return out.map(([t, x], k) => (t === '=' ? fold(x, k) : t === '-' ? `<del>${esc(x)}</del>` : `<ins>${esc(x)}</ins>`)).join('');
}
