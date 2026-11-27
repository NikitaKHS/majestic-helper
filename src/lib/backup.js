// Перенос на другой ПК: настройки, избранное, «Дело», журнал задержаний, тренажёр — одним файлом.
// При загрузке данные дополняются, а не стираются.

import { store } from './storage.js';
import { loadJournal } from './proc/spec.js';

export const EXPORT_KEYS = ['settings', 'favs', 'recent', 'case', 'casemods', 'proclog', 'quiz', 'exams'];

export function backupName(d = new Date()) {
  const p2 = (n) => String(n).padStart(2, '0');
  return `helper-backup-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.json`;
}

export function exportBackup(d = new Date()) {
  const data = {};
  for (const k of EXPORT_KEYS) {
    const v = store.get(k, null);
    if (v != null) data[k] = v;
  }
  return { name: backupName(d), text: JSON.stringify({ app: 'helper', v: 1, at: d.toISOString(), data }, null, 1) };
}

/** Проверить файл переноса. Бросает понятную ошибку. */
export function parseBackup(text) {
  const j = JSON.parse(text);
  if (!j || j.app !== 'helper' || !j.data) throw new Error('это не файл переноса Majestic Helper');
  return j.data;
}

/**
 * Слить данные из файла: журнал и экзамены объединяются, у тренажёра берётся статистика с большим числом ответов,
 * избранное — объединение, «Дело» и недавние — только если у себя пусто.
 * @param {object} data
 * @param {object} settings текущие настройки (lastCheck сохраняется свой)
 * @returns {{ journal: number, settings: object }}
 */
export function mergeImport(data, settings) {
  const n = { journal: 0, settings };
  if (data.settings) {
    n.settings = { ...settings, ...data.settings, lastCheck: settings.lastCheck };
    store.set('settings', n.settings);
  }
  if (data.favs) store.set('favs', [...new Set([...store.get('favs', []), ...data.favs])]);
  if (data.recent && !store.get('recent', []).length) store.set('recent', data.recent);
  if (data.case && !store.get('case', []).length) {
    store.set('case', data.case);
    store.set('casemods', data.casemods || {});
  }
  if (data.proclog) {
    const cur = loadJournal();
    const have = new Set(cur.map((e) => e.start));
    const add = data.proclog.filter((e) => e && e.start && !have.has(e.start));
    n.journal = add.length;
    store.set('proclog', [...cur, ...add].sort((a, b) => b.start - a.start).slice(0, 50));
  }
  if (data.quiz && (data.quiz.total || 0) > (store.get('quiz', {}).total || 0)) store.set('quiz', data.quiz);
  if (data.exams) {
    const cur = store.get('exams', []);
    const have = new Set(cur.map((e) => e.at));
    store.set('exams', [...cur, ...data.exams.filter((e) => !have.has(e.at))].sort((a, b) => b.at - a.at).slice(0, 20));
  }
  return n;
}
