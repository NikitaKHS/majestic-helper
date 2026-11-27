// База законов: встроенная (public/data), кэш на диске (Rust: read_cache / write_cache) и Protocol-Data на GitHub.
// Плюс «Что изменилось»: снимок текстов прошлой базы и сравнение с новой.

import { LawIndex } from './logic/search.js';
import { snapshot, diffSnapshots } from './logic/changes.js';
import { invoke, isTauri } from './env.js';
import { store } from './storage.js';

export const REMOTE = 'https://raw.githubusercontent.com/Fox-Cod/Protocol-Data/main/';
export const BUNDLED_UPDATED = '2026-11-14T13:16:03Z';

export async function readCacheJson(name) {
  try {
    const s = await invoke('read_cache', { name });
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}

export async function writeCache(name, data) {
  return invoke('write_cache', { name, data: JSON.stringify(data) });
}

export async function fetchJson(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

export function validDb(d) {
  return !!d && typeof d === 'object' && Object.values(d).some((doc) => Array.isArray(doc?.parts));
}

/** Индекс по законам и правилам; byKey — быстрый доступ к статье по ключу «uk:12.8:1». */
export function buildIndex(laws, rules, server) {
  const idx = new LawIndex().build([{ kind: 'law', data: laws }, { kind: 'rule', data: rules }]);
  idx.server = server;
  idx.byKey = new Map(idx.items.map((it) => [it.key, it]));
  return idx;
}

/**
 * Загрузить базу сервера: кэш → встроенная (Orlando) → Protocol-Data (другие серверы).
 * meta/custom меняются на месте (даты баз и пометка «импорт с форума») и сохраняются.
 * @returns {Promise<{ idx, stale: boolean }>} бросает исключение, если базу сервера скачать не удалось
 */
export async function loadDb({ server, meta, custom, onStatus = () => {} }) {
  let [laws, rules] = await Promise.all([readCacheJson(server + '.json'), readCacheJson('rules.json')]);
  // после обновления приложения встроенная база может оказаться новее кэша на диске
  const staleLaws = validDb(laws) && server === 'orlando' && !custom[server] && (meta[server] || '') < BUNDLED_UPDATED;
  const rulesDate = meta._rules || Object.values(meta).sort().pop() || '';
  const staleRules = validDb(rules) && rulesDate < BUNDLED_UPDATED;
  if (staleLaws) laws = null;
  if (staleRules) rules = null;
  if (!validDb(laws)) {
    laws = null;
    if (server === 'orlando') {
      laws = await fetchJson('data/orlando.json');
      // устаревший файл на диске заменяем, иначе при следующем запуске он снова подхватится
      if (staleLaws) await writeCache('orlando.json', laws).catch(() => {});
      meta[server] = meta[server] && meta[server] > BUNDLED_UPDATED ? meta[server] : BUNDLED_UPDATED;
    } else {
      onStatus('download');
      const m = await fetchJson(REMOTE + 'manifest.json');
      laws = await fetchJson(REMOTE + `data/${server}.json`);
      if (!validDb(laws)) throw new Error('пустая база');
      await writeCache(server + '.json', laws);
      meta[server] = m.updated;
      delete custom[server];
      store.set('dbcustom', custom);
    }
  }
  if (!validDb(rules)) {
    rules = await fetchJson('data/rules.json');
    if (staleRules) {
      await writeCache('rules.json', rules).catch(() => {});
      meta._rules = BUNDLED_UPDATED;
    }
  }
  store.set('dbmeta', meta);
  return { idx: buildIndex(laws, rules, server), stale: staleLaws || staleRules };
}

/**
 * Есть ли на GitHub база новее. Возвращает null (база актуальна) или { updated, laws, rules }.
 * Если base импортирована с форума, без force только сообщаем дату.
 */
export async function fetchRemoteUpdate({ server, current, force }) {
  const m = await fetchJson(REMOTE + 'manifest.json');
  if (!m.updated || m.updated <= current) return null;
  if (!force) return { updated: m.updated };
  const [laws, rules] = await Promise.all([fetchJson(REMOTE + `data/${server}.json`), fetchJson(REMOTE + 'data/rules.json')]);
  if (!validDb(laws) || !validDb(rules)) throw new Error('файл повреждён');
  await writeCache(server + '.json', laws);
  await writeCache('rules.json', rules);
  return { updated: m.updated, laws, rules };
}

/** Импорт базы, собранной парсером форума: сохраняем привычные id/цвета кодексов, чтобы избранное и «Дело» не потерялись. */
export function mergeForumDb(data, currentIdx, normFn) {
  const key = (t) => normFn(t || '').replace(/[^а-яa-z0-9]/g, '');
  const byTitle = new Map([...currentIdx.docs.values()].filter((d) => d.kind === 'law').map((d) => [key(d.title), d]));
  const merged = {};
  for (const doc of Object.values(data)) {
    const old = byTitle.get(key(doc.title));
    const id = old && !merged[old.id] ? old.id : doc.id;
    merged[id] = old ? { ...doc, id, short: old.short, icon: old.icon, color: old.color } : doc;
  }
  let articles = 0;
  for (const d of Object.values(merged)) for (const p of d.parts || []) for (const c of p.chapters || []) articles += (c.articles || []).length;
  return { merged, docs: Object.keys(merged).length, articles };
}

// ---------- «Что изменилось» ----------
// Снимок (~2 МБ) — в кэше программы на диске; в браузерном превью — в localStorage.
async function readSnap(name) {
  if (isTauri()) return readCacheJson(name);
  try {
    return JSON.parse(store.raw(name));
  } catch {
    return null;
  }
}
async function writeSnap(name, data) {
  if (isTauri()) return writeCache(name, data).catch(() => {});
  try {
    localStorage.setItem('ogh.' + name, JSON.stringify(data));
  } catch {
    /* не влезло — без истории изменений */
  }
}

/** Сравнить загруженную базу со снимком прошлой. Возвращает актуальную запись изменений (или прежнюю). */
export async function trackChanges(idx, server, dbDate, source) {
  let rec = store.get('dbchanges.' + server, null);
  try {
    const name = 'snap-' + server + '.json';
    const cur = snapshot(idx.items);
    const old = await readSnap(name);
    if (!old) {
      await writeSnap(name, cur); // первый запуск — сравнивать пока не с чем
      return rec;
    }
    const next = diffSnapshots(old, cur, { dbDate, source }, rec);
    if (!next) return rec;
    await writeSnap(name, cur);
    rec = next;
    store.set('dbchanges.' + server, rec);
  } catch (e) {
    console.warn('changes', e);
  }
  return rec;
}
