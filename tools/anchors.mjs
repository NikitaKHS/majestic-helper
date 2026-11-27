// Якоря статей: ключевые слова заголовков Orlando для всех статей, на которые ссылаются
// памятки, чек-лист и тренажёр. На других серверах нумерация другая — по якорю видно,
// что под тем же номером лежит статья о другом, и блок не показывается.
// Запуск после правки памяток:  node tools/anchors.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const src = ['src/lib/logic/memos.js', 'src/lib/proc/spec.js', 'src/lib/logic/situations.js'].map(rd).join('\n');
const pairs = new Set();
for (const m of src.matchAll(/doc: '([a-z_]+)', num: '([\d.]+)'/g)) pairs.add(`${m[1]}:${m[2]}`);
for (const m of src.matchAll(/\['([a-z_]+)', '([\d.]+)'/g)) pairs.add(`${m[1]}:${m[2]}`);
for (const m of src.matchAll(/find\(idx, '([a-z_]+)', '([\d.]+)'\)/g)) pairs.add(`${m[1]}:${m[2]}`);
for (const m of src.matchAll(/num: '([\d.]+)'/g)) pairs.add(`pk:${m[1]}`); // PRACTICE.law в proc.js — всегда ПК

const titles = {};
const rules = JSON.parse(rd('public/data/rules.json'));
for (const doc of Object.values(JSON.parse(rd('public/data/orlando.json'))))
  for (const p of doc.parts || []) for (const c of p.chapters || []) for (const a of c.articles || []) titles[`${doc.id}:${a.num}`] ??= a.title;
const ruleDocs = new Set(Object.keys(rules)); // правила общие для всех серверов — якорь не нужен

// слова, которые встречаются в заголовках почти любых статей и ничего не различают
const STOP = /^(поряд|основ|общие|общих|насто|кодек|стать|госуд|сотру|служа|лицом|лица|штата|san-a|андре|други|иных|иные|также|котор|случа|прави|должн|может|являе|соотв|настоя|услов)/;
export const stems = (t) => String(t).toLowerCase().replace(/ё/g, 'е').split(/[^a-zа-я-]+/)
  .filter((w) => w.length >= 4).map((w) => w.slice(0, 5)).filter((w) => !STOP.test(w));

const out = {};
for (const k of [...pairs].sort()) {
  const [doc] = k.split(':');
  if (ruleDocs.has(doc) || !titles[k]) continue;
  const head = titles[k].split(/[.:;]|\s[a-яё]\)/)[0];
  const s = [...new Set(stems(head))].slice(0, 6);
  if (s.length) out[k] = s;
}
const body = `// Сгенерировано tools/anchors.mjs из базы Orlando — не править руками.
export const ANCHORS = ${JSON.stringify(out, null, 0).replace(/\],/g, '],\n  ').replace(/^\{/, '{\n  ').replace(/\}$/, '\n}')};
`;
fs.writeFileSync(path.join(root, 'src/lib/logic/anchors.js'), body);
console.log(`src/lib/logic/anchors.js: ${Object.keys(out).length} статей`);
