// Проверка поиска на реальной базе Orlando:  node tools/search-test.mjs [-v]
//  1) переходы по номеру; 2) поиск по смыслу/сленгу/опечаткам/раскладке;
//  3) описания ситуаций: все «какая статья» из тренажёра + живые фразы игроков.
// Для каждой проверки — место нужной статьи в выдаче. Код возврата 1, если что-то не на своём месте.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(path.join(root, p)).href);
const { LawIndex } = await imp('src/lib/logic/search.js');
const { SITUATIONS, resolveSituation } = await imp('src/lib/logic/situations.js');
const { CONTEXT } = await imp('tools/phrases.mjs');
const verbose = process.argv.includes('-v');

const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const t0 = performance.now();
const idx = new LawIndex().build([{ kind: 'law', data: read('public/data/orlando.json') }, { kind: 'rule', data: read('public/data/rules.json') }]);
const buildMs = performance.now() - t0;

// ожидание: {doc, num} или {doc, title: /…/} (doc можно опустить)
const clean = (t) => t.replace(/^(\s*(\([^)]*\)|\[[^\]]*\]|★+|от ★ до ★+|\/)\.?\s*)+/, ''); // «★★★ (F/R)», «[Финансовая].» перед названием
// num — строка или список допустимых статей; «ak:5.1» — статья другого документа
const match = (it, e) => {
  if (!e.num) return (!e.doc || it.docId === e.doc) && e.title.test(clean(it.title));
  return [].concat(e.num).some((n) => {
    const [d, x] = n.includes(':') ? n.split(':') : [e.doc, n];
    return (!d || it.docId === d) && it.num === x;
  });
};
const times = [];
function rankOf(q, exp) {
  const t = performance.now();
  const r = idx.search(q);
  times.push(performance.now() - t);
  const list = r.mode === 'doc' ? [] : r.items;
  const i = list.findIndex((it) => match(it, exp));
  return { pos: i < 0 ? Infinity : i + 1, r, list };
}

const REFS = [
  ['ук 12.8', { doc: 'uk', num: '12.8' }], ['12.8', { doc: 'uk', num: '12.8' }], ['ст. 12.8 ч. 2 ук', { doc: 'uk', num: '12.8' }],
  ['ч.2 ст.12.8 УК', { doc: 'uk', num: '12.8' }], ['12.8 ук', { doc: 'uk', num: '12.8' }], ['УК12.8', { doc: 'uk', num: '12.8' }],
  ['дк16', { doc: 'dk', num: '16' }], ['дк 16', { doc: 'dk', num: '16' }], ['пдд 16', { doc: 'dk', num: '16' }],
  ['коап 5.9', { doc: 'ak', num: '5.9' }], ['ак 5.9', { doc: 'ak', num: '5.9' }], ['пк 17', { doc: 'pk', num: '17' }],
  ['упк 17', { doc: 'pk', num: '17' }], ['er 12.8', { doc: 'uk', num: '12.8' }], ['ук 10.5.1', { doc: 'uk', num: '10.5.1' }],
  ['статья 7.1', { doc: 'uk', num: '7.1' }], ['ст 15.1', { doc: 'uk', num: '15.1' }], ['пго 1.21', { doc: 'pgo', num: '1.21' }],
  ['арестовал 10.5 в кпз', { doc: 'uk', num: '10.5' }], ['ук 12.8 и 17.6 при задержании', { doc: 'uk', num: '12.8' }],
];
const TEXT = [
  ['превышение полномочий', { doc: 'uk', title: /^Превышение должностных полномочий/ }],
  ['превышение полномачий', { doc: 'uk', title: /^Превышение должностных полномочий/ }],
  ['ношение оружия', { title: /оружи/ }],
  ['угон', { doc: 'uk', title: /^Неправомерное завладение/ }],
  ['бодикамера', { title: /видео|фиксац|боди/i }],
  ['теракт', { doc: 'uk', title: /^Терроризм/ }],
  ['неподчинение', { doc: 'uk', title: /^Неповиновение/ }],
  ['ghtdsitybt crjhjcnb', { doc: 'dk', title: /скорост/i }],
  ['превышение скорости', { doc: 'dk', title: /скорост/i }],
  ['дача взятки', { doc: 'uk', title: /^Дача взятки/ }],
  ['взятка', { doc: 'uk', title: /взятк/ }],
  ['похищение', { doc: 'uk', title: /^Похищение человека/ }],
  ['хулиганство', { title: /хулиганств/ }],
  ['хулиганстов', { title: /хулиганств/ }],
  ['оскорбление сотрудника', { doc: 'uk', title: /^Оскорбление представителя власти/ }],
  ['вымогательство', { doc: 'uk', title: /^Вымогательство/ }],
  ['ложный вызов', { doc: 'uk', title: /^Ложный вызов/ }],
  ['маска', { title: /маск|личност/i }],
  ['миранда', { doc: 'pk', num: '17' }],
  ['процессуальный час', { doc: 'pk', title: /задержан/i }],
  ['наркотики', { doc: 'uk', title: /наркот/i }],
  ['безрассудное вождение', { doc: 'dk', title: /безрассудн/i }],
  ['эвакуация', { doc: 'dk', title: /эвакуац|задержание транспорт/i }],
  ['сокрытие улик', { doc: 'uk', title: /^Сокрытие улик/ }],
  ['массовые беспорядки', { doc: 'uk', title: /^Массовые беспорядки/ }],
];
// живые описания — как пишут игроки (без знаков, с ошибками, сленгом)
const LIVE = [
  ['чел угнал тачку', { doc: 'uk', title: /^Неправомерное завладение/ }],
  ['угнал полицейскую машину', { doc: 'uk', title: /^Неправомерное завладение государственным/ }],
  ['угнал крузак у шерифа', { doc: 'uk', title: /^Неправомерное завладение государственным/ }],
  ['убегал от копов на машине', { doc: 'uk', title: /^Уклонение от расследования|^Неповиновение/ }],
  ['не остановился по требованию полиции и уехал', { title: /^Уклонение от расследования|^Неповиновение|требовани\S* об остановке/ }],
  ['отказался показать документы', { doc: 'uk', title: /^Неповиновение/ }],
  ['не снимает маску по требованию', { doc: 'uk', title: /^Неповиновение/ }],
  ['стрелял в копа', { doc: 'uk', title: /^Посягательство на жизнь сотрудника/ }],
  ['выстрелил в офицера lspd', { doc: 'uk', title: /^Посягательство на жизнь сотрудника/ }],
  // помощником пользуются сотрудники: «по мне / в меня» — посягательство на сотрудника
  ['открыл огонь по мне', { doc: 'uk', title: /^Посягательство на жизнь сотрудника/ }],
  ['по мне открыли огонь', { doc: 'uk', title: /^Посягательство на жизнь сотрудника/ }],
  ['стрелял в меня', { doc: 'uk', title: /^Посягательство на жизнь сотрудника/ }],
  ['открыли по нам огонь из машины', { doc: 'uk', title: /^Посягательство на жизнь сотрудника/ }],
  ['открыл по сотрудникам LSPD огонь', { doc: 'uk', title: /^Посягательство на жизнь сотрудника/ }],
  ['открыл огонь', { title: /(использование|обнажение|применение)[^;]{0,60}оружи/i }],
  ['ударил полицейского', { doc: 'uk', title: /^Применение насилия/ }],
  ['избил человека битой', { doc: 'uk', title: /телесных повреждений|^Хулиганство|^Побои/ }],
  ['убил человека', { doc: 'uk', title: /^Убийство|причинение смерти/i }],
  ['ограбил магазин с пистолетом', { doc: 'uk', title: /^Разбой|^Вооруж|ограблен/i }],
  ['вырвал сумку и убежал', { doc: 'uk', title: /^Грабеж/ }],
  ['украл машину с парковки', { doc: 'uk', title: /^Неправомерное завладение|^Кража/ }],
  ['залез в чужой дом и украл деньги', { doc: 'uk', title: /^Кража со взломом|^Незаконное проникновение/ }],
  ['обматерил офицера', { doc: 'uk', title: /^Оскорбление представителя власти/ }],
  ['оскорбил копа', { doc: 'uk', title: /^Оскорбление представителя власти/ }],
  ['предложил деньги чтобы отпустили', { doc: 'uk', title: /^Дача взятки/ }],
  ['сунул копу бабки', { doc: 'uk', title: /^Дача взятки/ }],
  ['коп взял взятку', { doc: 'uk', title: /^Получение взятки/ }],
  ['нашли автомат без лицензии', { doc: 'uk', title: /^Незаконный оборот оружия|оружи/ }],
  ['у него нашли наркотики', { doc: 'uk', title: /наркот/i }],
  ['пьяный за рулем', { doc: 'dk', title: /опьянени/i }],
  ['ехал пьяный', { doc: 'dk', title: /опьянени/i }],
  ['гнал по встречке', { doc: 'dk', title: /встречн|безрассудн/i }],
  ['превысил скорость в городе', { doc: 'dk', title: /скорост/i }],
  ['сбил пешехода и уехал', { doc: 'dk', title: /авари|места ДТП|пострадавш/i }],
  ['залез на территорию форта занкудо', { doc: 'uk', title: /^Незаконное проникновение/ }],
  ['перелез через забор военной базы', { doc: 'uk', title: /^Незаконное проникновение/ }],
  ['похитил человека и требует выкуп', { doc: 'uk', title: /^Похищение человека/ }],
  ['взял заложника', { doc: 'uk', title: /^Захват заложника|^Похищение/ }],
  ['угрожал убить', { doc: 'uk', title: /^Угроза убийством|угроз/i }],
  ['требует деньги за крышу', { doc: 'uk', title: /^Вымогательство/ }],
  ['позвонил в 911 и наврал про бомбу', { doc: 'uk', title: /^Ложный вызов|^Заведомо ложное сообщение/ }],
  ['выкинул ствол в воду', { doc: 'uk', title: /^Сокрытие улик/ }],
  ['поджег машину', { doc: 'uk', title: /уничтожение или повреждение/i }],
  ['разбил окна в мэрии', { doc: 'uk', title: /уничтожение или повреждение государственного/i }],
  ['ходит в полицейской форме и проверяет документы', { doc: 'uk', title: /^Присвоение полномочий/ }],
  ['мешает задержанию', { doc: 'uk', title: /воспрепятствовани|вмешательств/i }],
  ['снимал на камеру задержание', { title: /журналист|видеофиксац|съемк|фото/i }],
  ['голый на улице', { title: /неприемлемом виде|нецензур|непристойн/i }],
  ['курил в здании', { title: /курени/i }],
  ['не платит штраф', { doc: 'uk', title: /^Отказ от оплаты штрафа/ }],
  ['нарушил порядок на митинге', { title: /собрани|митинг|беспорядк/i }],
];

function report(name, cases, limit) {
  let ok = 0; const bad = [];
  for (const [q, exp] of cases) {
    const { pos, r, list } = rankOf(q, exp);
    if (pos <= limit) ok++;
    else bad.push({ q, pos, mode: r.mode, top: list.slice(0, 3).map((it) => `${it.doc.short} ${it.num} ${it.title.slice(0, 45)}`) });
  }
  console.log(`\n${name}: ${ok}/${cases.length} (нужная статья в топ-${limit})`);
  for (const b of bad) console.log(`  ✗ «${b.q}» → место ${b.pos === Infinity ? 'нет' : b.pos} [${b.mode}]\n      ${b.top.join('\n      ')}`);
  return bad.length;
}

let fails = 0;
fails += report('Номер статьи', REFS, 1);
fails += report('Поиск по смыслу и сленгу', TEXT, 3);

// ситуации тренажёра: текст задачи → правильный ответ
const sitCases = [];
let unresolved = 0;
for (const s of SITUATIONS) {
  if (!s.find) continue;
  const res = resolveSituation(idx.items, s);
  if (!res) { unresolved++; console.log('  ! не найдена статья для ситуации:', s.s); continue; }
  sitCases.push([s.s, { doc: res.item.docId, num: res.item.num }]);
}
const sitBad1 = sitCases.filter(([q, e]) => rankOf(q, e).pos > 1).length;
fails += report('Ситуации тренажёра', sitCases, 5);
console.log(`  на 1-м месте: ${sitCases.length - sitBad1}/${sitCases.length}`);
if (verbose) for (const [q, e] of sitCases) { const r = rankOf(q, e); if (r.pos > 1) console.log(`    ${r.pos}: ${q}`); }
fails += report('Живые фразы игроков', LIVE, 5);
fails += report('Контекст: жертва-сотрудник, сленг, порядок слов (tools/phrases.mjs)', CONTEXT, 3);

// «что делать»: все ссылки резолвятся и фраза-проверка на месте
let refOk = 0, refAll = 0;
for (const s of SITUATIONS) {
  if (!s.opts) continue;
  refAll++;
  if (resolveSituation(idx.items, s)) refOk++; else console.log('  ! устарела ситуация «что делать»:', s.s);
}
console.log(`\nСитуации «что делать»: ${refOk}/${refAll} ссылаются на действующую норму`);
if (unresolved) console.log(`Ситуации «какая статья» без ответа в базе: ${unresolved}`);

// разбор ситуации: готовые разборы, главная статья и «можно ли тебе» по профилю
const AN = await imp('src/lib/logic/analysis.js');
const { factionOf } = await imp('src/lib/logic/memos.js');
idx.server = 'orlando';
let anMiss = 0;
for (const c of AN.CASES) for (const pt of c.points) if (!AN.resolveRef(idx, pt.ref, pt.check)) { anMiss++; console.log(`  ! разбор «${c.id}»: норма не найдена — ${pt.ref.join(' ')}`); }
// [запрос, ожидаемые разборы, главная статья ('-' — не должно быть), {фракция: true/false — можно ли вести}]
const ANALYSIS = [
  ['увидел человека в маске в больнице', ['mask'], null, {}],
  ['вижу угонку', [], 'uk 10.5', { fib: true, lspd: true, lssd: true, ng: false, ems: false }],
  ['коп взял взятку', [], 'uk 15.4', { fib: true, lspd: false }],
  ['задержал сотрудника lspd за взятку', ['gov'], null, {}],
  ['превысил скорость в городе', [], 'dk 29', { fib: false, lspd: true }],
  ['чел на районе банды стрелял в копа', ['crimterr'], 'uk 17.1', { fib: true }],
  ['можно ли обыскать машину', ['search'], null, {}],
  ['обыск дома без ордера', ['search', 'warrant'], null, {}],
  ['задержанный просит адвоката', ['lawyer'], null, {}],
  ['позвонил в 911 и наврал что стреляют', [], null, {}],
  ['можно ли стрелять по колесам', ['force'], null, {}],
  ['погоня таран', ['chase'], null, {}],
  ['задержание в зеленой зоне', ['greenzone'], null, {}],
  ['что можно в военное положение', ['martial'], null, {}],
  ['чп обыск', ['search', 'martial'], null, {}],
  ['нужен ли ордер на арест', ['warrant'], null, {}],
  ['в больнице лежит чел в розыске', ['hospital'], null, {}],
  ['вижу военного в форме что гуляет в казино', ['casino'], '-', {}],
  ['застрелил человека из пистолета', [], 'uk 6.2', {}],
  ['дал копу 5000 чтобы отпустил', [], 'uk 15.5', {}],
];
let anOk = 0;
for (const [q, cases, main, jur] of ANALYSIS) {
  const errs = [];
  const r = idx.search(q);
  const got = AN.matchCases(q, idx, 'fib').map((c) => c.id);
  if (got.join() !== cases.join()) errs.push(`разборы ${got.join(',') || '—'} вместо ${cases.join(',') || '—'}`);
  const m = AN.mainOf(r);
  if (main === '-' ? m : main && (!m || `${m.docId} ${m.num}` !== main)) errs.push(`главная ${m ? m.docId + ' ' + m.num : '—'} вместо ${main === '-' ? 'никакой' : main}`);
  for (const [fid, ok] of Object.entries(jur)) {
    const j = m && AN.jurisdiction(m, factionOf(fid), idx);
    const v = j && j.you ? j.you.ok : null;
    if (v !== ok) errs.push(`${fid}: ${v === null ? 'нет ответа' : v ? 'можно' : 'нельзя'} вместо ${ok ? 'можно' : 'нельзя'}`);
  }
  if (errs.length) console.log(`  ✗ «${q}» → ${errs.join('; ')}`); else anOk++;
}
console.log(`\nРазбор ситуации: ${anOk}/${ANALYSIS.length}${anMiss ? ` · норм не найдено: ${anMiss}` : ''}`);
fails += ANALYSIS.length - anOk + anMiss;

times.sort((a, b) => a - b);
const p = (x) => times[Math.min(times.length - 1, Math.floor(times.length * x))].toFixed(2);
console.log(`\nИндекс: ${idx.items.length} статей за ${buildMs.toFixed(0)} мс · запрос: медиана ${p(0.5)} мс, 95% ${p(0.95)} мс, макс ${times[times.length - 1].toFixed(1)} мс`);
if (verbose) console.log('проверок:', times.length);
process.exit(fails || unresolved || refOk < refAll ? 1 : 0);
