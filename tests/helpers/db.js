// Общие помощники тестов: реальная база Orlando + правила (один раз на файл) и localStorage в памяти.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIndex } from '../../src/lib/db.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const readJson = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));

let cache = null;
/** Сырые JSON базы: { laws, rules } */
export function rawDb() {
  if (!cache) cache = { laws: readJson('public/data/orlando.json'), rules: readJson('public/data/rules.json') };
  return cache;
}

let idxCache = null;
/** Индекс Orlando (общий на файл — не мутировать). */
export function loadIdx() {
  if (!idxCache) {
    const { laws, rules } = rawDb();
    idxCache = buildIndex(laws, rules, 'orlando');
  }
  return idxCache;
}

/** Свежий индекс (для тестов, которые его меняют). */
export function freshIdx(server = 'orlando') {
  const { laws, rules } = rawDb();
  return buildIndex(laws, rules, server);
}

/** Статья по документу и номеру. */
export const art = (idx, docId, num) => idx.items.find((i) => i.docId === docId && i.num === num);

/** localStorage в памяти (Storage API). */
export function memStorage() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    _map: m,
  };
}

/** Ответ fetch с JSON-телом. */
export const jsonResponse = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => structuredClone(data) });

/** Заглушка fetch по таблице url → данные (функция или значение); неизвестный url → 404. */
export function fakeFetch(routes) {
  const calls = [];
  const fn = async (url) => {
    calls.push(String(url));
    for (const [k, v] of Object.entries(routes)) {
      if (String(url) === k || String(url).endsWith(k)) {
        const d = typeof v === 'function' ? v(url) : v;
        if (d instanceof Error) throw d;
        if (d && d.__status) return jsonResponse(null, d.__status);
        return jsonResponse(d);
      }
    }
    return jsonResponse(null, 404);
  };
  fn.calls = calls;
  return fn;
}
