import { LawIndex, highlight, snippet, esc, norm, DOC_PRIORITY } from './search.js';
import { MEMOS, buildMemo, matchMemos, FACTIONS, factionOf, memosFor } from './memos.js';
import { checkRules, rulePenalty, RULE_CATS, ruleCat } from './rulecheck.js';
import { createProc, procSpec, loadJournal } from './proc.js';
import { createTools } from './tools.js';
import { matchCases, jurisdiction, grounds, govNote, notesOf, penaltyRange, mainOf, sanctionOf } from './analysis.js';
import { snapshot, diffSnapshots, markOf, oldTextOf, itemText, wordDiff, CHANGES_DAYS } from './changes.js';

// ================= окружение (Tauri или обычный браузер для превью) =================
const T = window.__TAURI__;
const invoke = (cmd, args) => (T ? T.core.invoke(cmd, args) : Promise.resolve(null));
const listen = (ev, cb) => (T ? T.event.listen(ev, cb) : Promise.resolve());
const win = T ? T.window.getCurrentWindow() : null;

const REMOTE = 'https://raw.githubusercontent.com/Fox-Cod/Protocol-Data/main/';
const BUNDLED_UPDATED = '2026-11-14T13:16:03Z';
const SERVERS = {
  orlando: 'Orlando', atlanta: 'Atlanta', boston: 'Boston', chicago: 'Chicago', dallas: 'Dallas', denver: 'Denver',
  detroit: 'Detroit', houston: 'Houston', lasvegas: 'Las Vegas', losangeles: 'Los Angeles', memphis: 'Memphis',
  miami: 'Miami', newyork: 'New York', phoenix: 'Phoenix', portland: 'Portland', sandiego: 'San Diego',
  sanfrancisco: 'San Francisco', seattle: 'Seattle', washington: 'Washington',
};

// ================= хранилище настроек =================
const store = {
  get(k, def) { try { const v = localStorage.getItem('ogh.' + k); return v === null ? def : JSON.parse(v); } catch { return def; } },
  set(k, v) { try { localStorage.setItem('ogh.' + k, JSON.stringify(v)); } catch { /* приватный режим */ } },
};
const S = Object.assign({
  server: 'orlando', opacity: 0.93, ghostOpacity: 0.72, font: 14, hkToggle: 'Alt+Q', hkGhost: 'Alt+W',
  hkDetain: 'Ctrl+1', hkArrest: 'Ctrl+2',
  procPractice: true, procDetain: '', procArrest: '',
  faction: null, // профиль фракции: null — ещё не выбран (покажем выбор), '' — без профиля // чек-лист: шаги практики + свои пункты отдела
  ref: 'num-doc', auto: true, pinned: true, lastCheck: 0,
  autoApp: true, skipVer: '',
  memoView: 'auto', // памятки: 'auto' — значками в узком окне, 'full' — с подписями, 'icons' — всегда значками // автообновление программы; skipVer — версия, которую попросили «позже»
}, store.get('settings', {}));
const saveS = () => store.set('settings', S);

const st = {
  tab: 'laws',
  doc: { laws: null, rules: null }, // фильтр кодекса на вкладке
  q: '',
  res: null,
  rows: [], // элементы, по которым ходят стрелки: {type:'item'|'doc', item|docId}
  sel: -1,
  open: null, // открытая статья
  openPart: null,
  favs: new Set(store.get('favs', [])),
  recent: [], // недавние — свои для каждого сервера (номера статей у серверов разные)
  case: store.get('case', []), // [{key, part, stage?: 'attempt'|'prep', role?: 'org'|'inst'|'acc'}]
  caseMods: store.get('casemods', {}), // {recid, group} — отягчающие по делу
  idx: null,
  meta: store.get('dbmeta', {}),
  custom: store.get('dbcustom', {}), // server -> true: база импортирована с форума
  changes: null, // «Что изменилось»: запись последнего обновления базы (ui/changes.js)
  ghost: false,
};

const $ = (s) => document.querySelector(s);
const app = $('#app'), qEl = $('#q'), listEl = $('#list'), detailEl = $('#detail'), chipsEl = $('#chips');

// процесс задержания / ареста: чек-лист + таймеры (ui/proc.js)
// Шаги и сроки считаются здесь (тут загружена база) и кладутся в localStorage 'ogh.procspec' —
// оттуда их берёт отдельное окно чек-листа (proc.html), которому база не нужна.
let procSpecCache = null;
function curProcSpec() {
  if (!st.idx) return null;
  if (!procSpecCache) {
    procSpecCache = procSpec(st.idx, { practice: S.procPractice, detain: S.procDetain, arrest: S.procArrest });
    store.set('procspec', procSpecCache);
  }
  return procSpecCache;
}
const homeRefresh = () => { if (st.idx && !st.q.trim() && st.tab === 'laws' && !st.doc.laws) renderList(); };
// В приложении чек-лист живёт в своём окне справа (Rust: proc_send) — основной помощник его не рисует.
// В браузерном превью окон нет — панель встраивается сверху, как раньше.
const proc = T ? {
  active: () => !!store.get('proc', null),
  start: (stage) => invoke('proc_cmd', { kind: 'show-' + stage }),
  toArrest: () => invoke('proc_cmd', { kind: 'show-arrest' }),
  detainKey: () => invoke('proc_cmd', { kind: 'detain' }),
  arrestKey: () => invoke('proc_cmd', { kind: 'arrest' }),
  refresh: () => {},
} : createProc({
  el: $('#proc'),
  spec: curProcSpec,
  toast: (t, k, ms) => toast(t, k, ms),
  onChange: (on) => { app.classList.toggle('has-proc', on); homeRefresh(); },
  keys: () => ({ detain: S.hkDetain, arrest: S.hkArrest }),
});
// ---------- окно инструментов: журнал / отыгровки / тренажёр ----------
let toolKey = null;
function openTool(title, render, click, key, input) {
  const body = $('#toolBody');
  $('#toolTitle').textContent = title;
  const draw = () => { const y = body.scrollTop; body.innerHTML = render(); body.scrollTop = y; };
  body.innerHTML = render();
  body.onclick = (e) => { if (click(e)) draw(); };
  body.oninput = input || null;
  toolKey = key ? (e) => { if (key(e)) { e.preventDefault(); draw(); return true; } return false; } : null;
  openModal('#tool');
  body.scrollTop = 0;
  return draw; // инструмент может перерисоваться сам (таймер экзамена)
}
const tools = createTools({
  openTool, copy: (t, w) => copy(t, w), toast: (t, k) => toast(t, k),
  idx: () => st.idx, spec: () => curProcSpec(), faction: () => factionOf(S.faction),
  S, saveS: () => saveS(), refText: (it, p) => refText(it, p),
  openItem: (it) => { closeModals(); if (st.tab !== 'laws' && st.tab !== 'rules') setTab(it.kind === 'rule' ? 'rules' : 'laws'); openItem(it, null); },
});
const openJournal = () => tools.openJournal(), openRp = () => tools.openRp(), openQuiz = () => tools.openQuiz();
function procSpecChanged() { procSpecCache = null; curProcSpec(); proc.refresh(); }
// окно чек-листа запустило / завершило процесс — кнопка «Начать задержание» на главной
if (T) {
  let procOn = proc.active();
  // перезапуск посреди задержания — окно чек-листа возвращается с таймерами
  if (procOn) invoke('proc_cmd', { kind: 'show-detain' });
  window.addEventListener('storage', (e) => {
    if (e.key !== 'ogh.proc' || !!e.newValue === procOn) return;
    procOn = !!e.newValue; homeRefresh();
  });
}

// ================= загрузка базы =================
async function readCacheJson(name) {
  try {
    const s = await invoke('read_cache', { name });
    return s ? JSON.parse(s) : null;
  } catch { return null; }
}
async function fetchJson(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
function validDb(d) {
  return d && typeof d === 'object' && Object.values(d).some((doc) => Array.isArray(doc?.parts));
}

const recentKey = () => (S.server === 'orlando' ? 'recent' : 'recent.' + S.server);
async function loadDb() {
  const server = S.server;
  st.recent = store.get(recentKey(), []);
  let [laws, rules] = await Promise.all([readCacheJson(server + '.json'), readCacheJson('rules.json')]);
  // после обновления приложения встроенная база может оказаться новее кэша на диске
  const staleLaws = validDb(laws) && server === 'orlando' && !st.custom[server] && (st.meta[server] || '') < BUNDLED_UPDATED;
  const rulesDate = st.meta._rules || Object.values(st.meta).sort().pop() || '';
  const staleRules = validDb(rules) && rulesDate < BUNDLED_UPDATED;
  if (staleLaws) laws = null;
  if (staleRules) rules = null;
  if (!validDb(laws)) {
    laws = null;
    if (server === 'orlando') {
      laws = await fetchJson('data/orlando.json');
      // устаревший файл на диске заменяем, иначе при следующем запуске он снова подхватится
      if (staleLaws) await invoke('write_cache', { name: 'orlando.json', data: JSON.stringify(laws) }).catch(() => {});
      st.meta[server] = st.meta[server] && st.meta[server] > BUNDLED_UPDATED ? st.meta[server] : BUNDLED_UPDATED;
    } else {
      setStatus(`Скачиваю базу ${SERVERS[server]}…`);
      try {
        const m = await fetchJson(REMOTE + 'manifest.json');
        laws = await fetchJson(REMOTE + `data/${server}.json`);
        if (!validDb(laws)) throw new Error('пустая база');
        await invoke('write_cache', { name: server + '.json', data: JSON.stringify(laws) });
        st.meta[server] = m.updated;
        delete st.custom[server]; store.set('dbcustom', st.custom);
      } catch (e) {
        toast(`Не удалось скачать ${SERVERS[server]}: ${e.message}. Открываю Orlando.`, 'err');
        S.server = 'orlando'; saveS();
        return loadDb();
      }
    }
  }
  if (!validDb(rules)) {
    rules = await fetchJson('data/rules.json');
    if (staleRules) {
      await invoke('write_cache', { name: 'rules.json', data: JSON.stringify(rules) }).catch(() => {});
      st.meta._rules = BUNDLED_UPDATED;
    }
  }
  store.set('dbmeta', st.meta);
  st.idx = new LawIndex().build([{ kind: 'law', data: laws }, { kind: 'rule', data: rules }]); st.idx.server = S.server;
  st.byKey = new Map(st.idx.items.map((it) => [it.key, it]));
  await trackChanges(staleLaws || staleRules ? 'новая версия программы' : '');
  renderBrand();
  updateStatus();
}

// ---------- «Что изменилось»: снимок текстов прошлой базы и сравнение с новой ----------
// Снимок (~2 МБ) — в кэше программы на диске; в браузерном превью — в localStorage.
async function readSnap(name) {
  if (T) return readCacheJson(name);
  try { return JSON.parse(localStorage.getItem('ogh.' + name)); } catch { return null; }
}
async function writeSnap(name, data) {
  const str = JSON.stringify(data);
  if (T) return invoke('write_cache', { name, data: str }).catch(() => {});
  try { localStorage.setItem('ogh.' + name, str); } catch { /* не влезло — без истории изменений */ }
}
async function trackChanges(source) {
  const server = S.server;
  st.changes = store.get('dbchanges.' + server, null);
  try {
    const name = 'snap-' + server + '.json';
    const cur = snapshot(st.idx.items);
    const old = await readSnap(name);
    if (!old) { await writeSnap(name, cur); return; } // первый запуск — сравнивать пока не с чем
    const rec = diffSnapshots(old, cur, { dbDate: st.meta[server] || BUNDLED_UPDATED, source }, st.changes);
    if (!rec) return;
    await writeSnap(name, cur);
    st.changes = rec;
    store.set('dbchanges.' + server, rec);
  } catch (e) { console.warn('changes', e); }
}
const changesRec = () => (st.changes && Date.now() - st.changes.at < CHANGES_DAYS * 864e5 ? st.changes : null);
const chgCount = (r) => r.changed.length + r.added.length + r.removed.length;
function changesBanner() {
  const r = changesRec();
  if (!r || r.seen) return '';
  const parts = [r.changed.length && 'изменено ' + r.changed.length, r.added.length && 'новых ' + r.added.length, r.removed.length && 'удалено ' + r.removed.length].filter(Boolean).join(' · ');
  return `<div class="chg-banner"><div><b>База обновилась${r.source ? ' · ' + esc(r.source) : ''}</b><span>${parts}. Изменённые статьи помечены, внутри видно, что именно поменяли.</span></div>
    <div class="chg-btns"><button class="btn small primary" data-act="changes">Что изменилось</button><button class="btn small ghost" data-act="changes-hide">Скрыть</button></div></div>`;
}
function changesHtml() {
  const r = changesRec();
  if (!r) return `<div class="empty"><b>Изменений нет</b>За последние ${CHANGES_DAYS} дней база не менялась.</div>`;
  const when = new Date(r.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  let html = `<p class="hint">Обнаружено ${when}${r.source ? ' (' + esc(r.source) + ')' : ''}, база от ${fmtDate(r.dbDate)}. Клик — открыть статью: новое подсвечено зелёным, удалённое зачёркнуто.</p>`;
  const group = (keys, mark) => {
    const byDoc = new Map();
    for (const it of keys.map((k) => st.byKey.get(k)).filter(Boolean)) {
      if (!byDoc.has(it.doc)) byDoc.set(it.doc, []);
      byDoc.get(it.doc).push(it);
    }
    let h = '';
    for (const [d, list] of byDoc) {
      h += `<div class="chg-doc"><span class="tag" style="--c:${d.color}">${esc(d.short)}</span>${esc(d.title)}</div>`;
      h += list.map((it) => `<button class="chg-item" data-chg="${esc(it.key)}" style="--c:${d.color}"><b>${esc(it.num)}</b><span>${esc(titleOf(it).slice(0, 110))}</span><i class="chg ${mark}">${mark === 'added' ? 'новое' : 'изменено'}</i></button>`).join('');
    }
    return h;
  };
  if (r.changed.length) html += `<h4 class="chg-h">Изменено · ${r.changed.length}</h4>` + group(r.changed.map((c) => c.key), 'changed');
  if (r.added.length) html += `<h4 class="chg-h">Новое · ${r.added.length}</h4>` + group(r.added, 'added');
  if (r.removed.length) {
    html += `<h4 class="chg-h">Удалено · ${r.removed.length}</h4>` + r.removed.map((x) =>
      `<div class="chg-rm"><b>${esc(x.key.split(':').slice(0, 2).join(' '))}</b> ${esc(x.text.split('\n')[0].slice(0, 140))}</div>`).join('');
  }
  return html;
}
// ---------- автообновление программы (Rust: update_check / update_install) ----------
const upd = { info: null, busy: false, pct: 0, version: '' };
async function checkAppUpdate(manual) {
  if (!T) { if (manual) toast('Обновление программы работает только в установленном Majestic Helper'); return; }
  try {
    const r = await invoke('update_check');
    upd.info = r ? { version: r[0], current: r[1], notes: r[2] || '' } : null;
    if (manual) toast(upd.info ? `Есть версия ${upd.info.version}` : 'У тебя последняя версия', upd.info ? '' : 'ok');
    if (manual && upd.info) S.skipVer = '';
    saveS(); homeRefresh(); renderAppVer();
  } catch (e) {
    if (manual) toast('Не удалось проверить обновление: ' + e, 'err');
  }
}
async function installAppUpdate() {
  if (upd.busy || !upd.info) return;
  upd.busy = true; upd.pct = 0; homeRefresh();
  try {
    await invoke('update_install'); // при успехе программа перезапустится сама
  } catch (e) {
    upd.busy = false; homeRefresh();
    toast('Обновление не установилось: ' + e, 'err', 5000);
  }
}
function appUpdateBanner() {
  const u = upd.info;
  if (!u || (S.skipVer === u.version && !upd.busy)) return '';
  const notes = u.notes ? `<span>${esc(u.notes.slice(0, 220))}</span>` : '<span>Установится поверх, настройки и журнал сохранятся.</span>';
  const btns = upd.busy
    ? `<div class="upd-bar"><i style="width:${upd.pct}%"></i></div><small>${upd.pct < 100 ? 'Скачиваю… ' + upd.pct + '%' : 'Устанавливаю, программа перезапустится'}</small>`
    : `<div class="chg-btns"><button class="btn small primary" data-act="app-update">Обновить</button><button class="btn small ghost" data-act="app-skip">Позже</button></div>`;
  return `<div class="chg-banner upd"><div><b>Доступна версия ${esc(u.version)}</b>${notes}</div>${btns}</div>`;
}
function renderAppVer() {
  const el = $('#appVer');
  if (!el) return;
  el.textContent = upd.version ? `Версия ${upd.version}${upd.info ? ' · доступна ' + upd.info.version : ''}` : 'Версия —';
}
if (T) {
  T.app.getVersion().then((v) => { upd.version = v; renderAppVer(); }).catch(() => {});
  listen('update-progress', (e) => {
    const [got, total] = e.payload || [];
    upd.pct = total ? Math.min(100, Math.round((got / total) * 100)) : upd.pct;
    homeRefresh();
  });
}

function markChangesSeen() {
  if (!st.changes || st.changes.seen) return;
  st.changes.seen = true;
  store.set('dbchanges.' + S.server, st.changes);
}
function openChanges() {
  markChangesSeen();
  setTimeout(renderList, 0); // после клика: иначе кнопка пропадёт из DOM и клик сочтётся «мимо окна»
  openTool('Что изменилось', changesHtml, (e) => {
    const b = e.target.closest('[data-chg]');
    const it = b && st.byKey.get(b.dataset.chg);
    if (it) {
      closeModals();
      const tab = it.kind === 'rule' ? 'rules' : 'laws';
      if (st.tab !== tab) setTab(tab);
      openItem(it, null);
    }
    return false;
  });
}

let replaceAsked = null; // дата манифеста, о замене импорта которой уже спросили
async function checkUpdates(manual) {
  const btn = $('#btnUpdate');
  btn.classList.add('spin');
  try {
    const m = await fetchJson(REMOTE + 'manifest.json');
    S.lastCheck = Date.now(); saveS();
    const cur = st.meta[S.server] || BUNDLED_UPDATED;
    if (!m.updated || m.updated <= cur) {
      if (manual) toast('База актуальна', 'ok');
      return;
    }
    // база импортирована с форума — молча не заменяем, только по повторному нажатию «Проверить»
    if (st.custom[S.server] && !(manual && replaceAsked === m.updated)) {
      replaceAsked = manual ? m.updated : null;
      statusExtra = ' · есть обновление Protocol-Data';
      updateStatus();
      if (manual) toast(`Есть база Protocol-Data от ${fmtDate(m.updated)}. Нажми «Проверить» ещё раз — она заменит импорт с форума`, '', 6000);
      return;
    }
    replaceAsked = null;
    const [laws, rules] = await Promise.all([
      fetchJson(REMOTE + `data/${S.server}.json`),
      fetchJson(REMOTE + 'data/rules.json'),
    ]);
    if (!validDb(laws) || !validDb(rules)) throw new Error('файл повреждён');
    await invoke('write_cache', { name: S.server + '.json', data: JSON.stringify(laws) });
    await invoke('write_cache', { name: 'rules.json', data: JSON.stringify(rules) });
    st.meta[S.server] = st.meta._rules = m.updated; store.set('dbmeta', st.meta);
    delete st.custom[S.server]; store.set('dbcustom', st.custom);
    statusExtra = '';
    st.idx = new LawIndex().build([{ kind: 'law', data: laws }, { kind: 'rule', data: rules }]); st.idx.server = S.server;
    st.byKey = new Map(st.idx.items.map((it) => [it.key, it]));
    await trackChanges('Protocol-Data');
    if (st.open) st.open = st.byKey.get(st.open.key) || null;
    updateStatus(); render();
    toast(`База обновлена до ${fmtDate(m.updated)}`, 'ok');
  } catch (e) {
    if (manual) toast('Обновление не удалось: ' + e.message, 'err');
  } finally {
    btn.classList.remove('spin');
    renderDbInfo();
  }
}

// ================= утилиты =================
const fmtDate = (iso) => { try { return new Date(iso).toLocaleDateString('ru-RU'); } catch { return iso; } };
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? b : c; };
const kindOfTab = () => (st.tab === 'rules' ? 'rule' : 'law');
let statusExtra = '';
function setStatus(t) { $('#status').textContent = t; }
function updateStatus() {
  if (!st.idx) return;
  procSpecChanged(); // база (пере)загружена — сроки и шаги процесса берём из неё
  const n = st.idx.items.filter((i) => i.kind === 'law').length;
  setStatus(`${n.toLocaleString('ru-RU')} ${plural(n, 'статья', 'статьи', 'статей')} · база от ${fmtDate(st.meta[S.server] || BUNDLED_UPDATED)}${statusExtra}`);
}

let toastTimer;
function toast(text, kind = '', ms = 1800) {
  const t = $('#toast');
  t.className = 'toast show ' + kind;
  t.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = 'toast ' + kind), ms);
}

async function copy(text, what) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
  }
  toast(what ? `Скопировано: ${what}` : 'Скопировано', 'ok');
}

function refText(it, part) {
  const d = it.doc.short;
  // «ч. 2» → ч. 2, «Раздел 3» → разд. 3; «Наказание», «Примечание» в ссылку не попадают
  let mm, pp = null;
  if (part && (mm = /^ч\.?\s*(\S+)/i.exec(part))) pp = 'ч. ' + mm[1];
  else if (part && (mm = /^раздел\s*(\S+)/i.exec(part))) pp = 'разд. ' + mm[1];
  if (it.kind === 'rule') return `${d} п. ${it.num}${pp ? ' ' + pp : ''}`;
  switch (S.ref) {
    case 'doc-num': return `${d} ст. ${it.num}${pp ? ' ' + pp : ''}`;
    case 'short': return `${it.num}${pp ? ' ' + pp.replace('. ', '.') : ''} ${d}`;
    default: return `${pp ? pp + ' ' : ''}ст. ${it.num} ${d}`;
  }
}
function fullText(it) {
  const head = `${refText(it)}${it.title ? ' — ' + it.title : ''}`;
  return [head, ...it.parts.map((p) => (p.n ? `${p.n}: ${p.t}` : p.t))].join('\n');
}
function titleOf(it) {
  return it.title || (it.parts[0] ? it.parts[0].t : `Статья ${it.num}`);
}
function docFlat(docId) {
  const d = st.idx.docs.get(docId);
  if (!d._flat) d._flat = d.chapters.flatMap((c) => c.items);
  return d._flat;
}
function sortedDocs(kind) {
  const docs = [...st.idx.docs.values()].filter((d) => d.kind === kind);
  const catOrder = (d) => (kind === 'rule' ? RULE_CATS.findIndex((c) => c.id === ruleCat(d.id)) : 0);
  // внутри категории — в порядке списка RULE_CATS (ПГО первым), законы — по DOC_PRIORITY
  const prio = (d) => {
    if (kind === 'rule') { const c = RULE_CATS.find((x) => x.id === ruleCat(d.id)); const k = c.docs.indexOf(d.id); return k < 0 ? 99 : k; }
    const f = factionOf(S.faction);
    const fp = f ? f.docs.indexOf(d.id) : -1;
    if (fp >= 0) return fp - 50;
    const p = DOC_PRIORITY.indexOf(d.id);
    return p < 0 ? 99 : p;
  };
  return docs.sort((a, b) => catOrder(a) - catOrder(b) || prio(a) - prio(b));
}
/** Фильтр вкладки: id документа или категория правил «cat:gov». */
function docFilterFn(docF) {
  if (!docF) return () => true;
  if (docF.startsWith('cat:')) { const c = docF.slice(4); return (it) => ruleCat(it.docId) === c; }
  return (it) => it.docId === docF;
}
function docFilterName(docF) {
  if (docF.startsWith('cat:')) { const c = RULE_CATS.find((x) => x.id === docF.slice(4)); return c ? c.full : docF; }
  const d = st.idx.docs.get(docF);
  return d ? d.short : docF;
}

/** Метки: против гос (полицейская звезда), совершает госслужащий, дорожное (машинка). */
function govBadges(it, full) {
  let h = '';
  if (it.gov === 'target') h += `<span class="gb gb-t" title="Посягательство на госсотрудника, госимущество или охраняемый объект"><svg><use href="#i-badge"/></svg>${full ? 'против гос' : ''}</span>`;
  if (it.gov === 'subj') h += `<span class="gb gb-s" title="Совершает госслужащий: должностное лицо, сотрудник, военнослужащий"><svg><use href="#i-gov"/></svg>${full ? 'для госслужащих' : 'ГОС'}</span>`;
  if (it.docId === 'dk') h += `<span class="gb gb-car" title="Дорожный кодекс"><svg><use href="#i-car"/></svg>${full ? 'дорожное' : ''}</span>`;
  return h;
}

/** Сколько лет лишения свободы в наказании («3 года…», «от 2 до 3 лет» → верхняя граница). */
function penaltyYears(it) {
  const p = it.penalty || '';
  const r = /от\s*(\d+)\s*до\s*(\d+)\s*(?:год|лет)/i.exec(p);
  if (r) return +r[2];
  const m = /(\d+)\s*(?:год|лет)/i.exec(p);
  return m ? +m[1] : 0;
}
/**
 * Штраф статьи из текста наказания: {min, max} в $ или null.
 * Варианты в базе: «штраф до $5.000», «штраф в размере от 20.000$ до 50.000$», «штраф в размере 7.500$».
 * Штрафы организациям и работодателям в «Дело» гражданина не идут.
 */
function penaltyFine(it) {
  const p = (it.penalty || '').replace(/\s+/g, ' ');
  const m = /штраф\S*\s(.{0,90})/i.exec(p);
  if (!m) return null;
  let cl = m[1].split(/ или | ★|, а также| \/ |, юридическ|, обязател/)[0];
  if (/^(на организацию|работодателю|ответственн)/i.test(cl)) return null;
  cl = cl.replace(/^(в размере\s*)+/i, '');
  const nums = [...cl.matchAll(/(\d{1,3}(?:[.,]\d{3})+|\d+(?=\s?\$)|(?<=\$\s?)\d+)/g)].map((x) => +x[1].replace(/[.,]/g, '')).slice(0, 2);
  if (!nums.length) return null;
  if (/^от/i.test(cl)) return { min: nums[0], max: nums[1] || nums[0] };
  if (/^до/i.test(cl)) return { min: 0, max: nums[0] };
  return { min: nums[0], max: nums[0] };
}
const fmtMoney = (n) => '$' + n.toLocaleString('ru-RU');
/** Предел сложения сроков из УК 5.2 («не более 10 лет лишения свободы»). */
function sumCap() {
  const a = st.idx.items.find((i) => i.docId === 'uk' && i.num === '5.2');
  const p = a && a.parts.find((x) => /не более\s*\d+\s*лет/i.test(x.t));
  return p ? { years: +/не более\s*(\d+)\s*лет/i.exec(p.t)[1], part: p.n } : null;
}

/** Экран загрузки базы: логотип с кольцом и «скелет» списка (то же самое стоит в index.html до запуска скрипта). */
function bootHtml() {
  const srv = SERVERS[S.server] ? `<small>Server ${esc(String(SERVERS[S.server]).toUpperCase())}</small>` : '';
  return `<div class="boot" role="status" aria-live="polite"><div class="boot-logo"><i></i><img src="logo.png" alt=""></div><b>Загружаю базу законов</b>${srv}<div class="boot-sk" aria-hidden="true"><span></span><span></span><span></span><span></span></div></div>`;
}

// ================= рендер =================
function renderChips() {
  if (!st.idx || (st.tab !== 'laws' && st.tab !== 'rules')) { chipsEl.style.display = 'none'; return; }
  chipsEl.style.display = '';
  const cur = st.doc[st.tab];
  const docs = sortedDocs(kindOfTab());
  const cats = st.tab === 'rules' ? RULE_CATS.map((c) =>
    `<button class="chip cat ${cur === 'cat:' + c.id ? 'active' : ''}" data-doc="cat:${c.id}" title="${esc(c.full)}">${esc(c.title)}</button>`).join('') + '<span class="chip-sep"></span>' : '';
  chipsEl.innerHTML = `<button class="chip ${cur ? '' : 'active'}" data-doc="">Все</button>` + cats + docs.map((d) =>
    `<button class="chip ${cur === d.id ? 'active' : ''}" data-doc="${esc(d.id)}" style="--c:${d.color}" title="${esc(d.title)}"><i></i>${esc(d.short)}</button>`).join('');
  const a = chipsEl.querySelector('.chip.active');
  if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  chipsFade();
}
function chipsFade() {
  const el = chipsEl;
  el.classList.toggle('fl', el.scrollLeft > 4);
  el.classList.toggle('fr', el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
}
chipsEl.addEventListener('scroll', chipsFade, { passive: true });
chipsEl.addEventListener('wheel', (e) => {
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
  chipsEl.scrollBy({ left: e.deltaY, behavior: 'auto' });
  e.preventDefault();
}, { passive: false });
window.addEventListener('resize', chipsFade);

function rowHtml(it, i, terms, opts = {}) {
  const sn = opts.noSnip ? null : snippet(it, terms);
  const title = it.title ? highlight(it.title, terms) : `<span style="color:var(--text2)">${highlight(titleOf(it).slice(0, 140), terms)}</span>`;
  const showSnip = sn && sn.html && (it.title || opts.forceSnip);
  return `<div class="row${i === st.sel ? ' sel' : ''}${st.open && st.open.key === it.key ? ' open' : ''}" data-i="${i}" style="--c:${it.doc.color}">
    <div class="r-head">
      ${opts.noTag ? '' : `<span class="tag">${esc(it.doc.short)}</span>`}
      <span class="num">${esc(it.num)}</span>
      ${it.stars ? `<span class="stars">${'★'.repeat(it.stars)}</span>` : ''}
      ${it.flags ? `<span class="flag">${esc(it.flags)}</span>` : ''}
      ${govBadges(it)}
      ${chgBadge(it)}
    </div>
    <div class="r-title">${title}</div>
    ${opts.why && opts.why.length ? `<div class="r-why">${opts.why.map((w) => `<span>${esc(w)}</span>`).join('')}</div>` : ''}
    ${showSnip ? `<div class="r-snip">${sn.label ? `<span class="lbl">${esc(sn.label)}</span>` : ''}${sn.html}</div>` : ''}
    ${it.penalty && !opts.noPen && !(showSnip && /^(наказ|санкц)/i.test(sn.label)) ? `<div class="r-pen">${esc(it.penalty.slice(0, 110))}</div>` : ''}
    ${opts.rm ? `<button class="ib small rm" data-rm="${i}" title="Убрать"><svg><use href="#i-x"/></svg></button>` : ''}
  </div>`;
}

function chgBadge(it) {
  const m = markOf(st.changes, it.key);
  return m ? `<span class="chg ${m}" title="Изменилось при обновлении базы">${m === 'added' ? 'новое' : 'изменено'}</span>` : '';
}

function memoRowHtml(m, i, ctx) {
  return `<div class="row memo-row${i === st.sel ? ' sel' : ''}${st.memo && st.memo.id === m.id ? ' open' : ''}" data-i="${i}" style="--c:#ff8a3d">
    <div class="r-head"><span class="tag">ПАМЯТКА</span><span class="m-emoji">${m.icon}</span></div>
    <div class="r-title">${esc(m.title)}</div>
    <div class="r-snip">${ctx && ctx.length ? `<b>${ctx.map((it) => esc(it.doc.short + ' ' + it.num)).join(', ')}</b> · ` : ''}${esc(m.sub)}</div>
  </div>`;
}

function renderHome(cat) {
  const isRules = st.tab === 'rules';
  let docs = sortedDocs(kindOfTab());
  if (cat) docs = docs.filter((d) => ruleCat(d.id) === cat);
  let html = cat ? '' : appUpdateBanner() + changesBanner();
  if (st.tab === 'laws') {
    const fac = factionOf(S.faction);
    if (S.faction == null) {
      html += `<div class="fac-pick"><b>Настроим под тебя</b><span>Покажу памятки, чек-листы и отыгровки твоей фракции и законы твоего сервера. Сменить потом — клик по подписи под названием или в настройках.</span>
        <label class="fac-server">Сервер <select id="facServer">${Object.entries(SERVERS).map(([id, n]) => `<option value="${id}" ${id === S.server ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <span class="fac-q">Где служишь?</span>
        <div class="fac-list">${FACTIONS.map((f) => `<button class="memo-chip" data-fac="${f.id}">${esc(f.name)}</button>`).join('')}<button class="memo-chip ghost" data-fac="">Без профиля</button></div></div>`;
    }
    const withProc = !fac || fac.proc;
    const mv = S.memoView || 'auto';
    const mvNext = { auto: 'icons', icons: 'full', full: 'auto' }[mv];
    const mvLabel = { auto: 'авто', icons: 'значки', full: 'подписи' }[mv];
    html += `<div class="sect sect-row">Памятки${fac ? ` · ${esc(fac.short)}` : ''}<button class="link mv-toggle" data-act="memo-view" data-v="${mvNext}" title="Как показывать памятки: авто — значками только в узком окне">вид: ${mvLabel}</button></div><div class="memo-strip mv-${mv}">` +
      (withProc && !proc.active() ? `<button class="memo-chip proc-chip" data-act="proc-detain" title="Чек-лист задержания + процессуальный час. Из игры — ${esc(S.hkDetain)}"><span>⏱</span><i class="lbl">Начать задержание</i><kbd>${esc(S.hkDetain)}</kbd></button>` : '') +
      memosFor(S.faction).map((m) => `<button class="memo-chip" data-memo="${m.id}" title="${esc(m.title)}"><span>${m.icon}</span><i class="lbl">${esc(m.title)}</i></button>`).join('') + `</div>`;
    const jn = loadJournal().length;
    html += `<div class="sect">Инструменты</div><div class="memo-strip tools">` +
      (withProc ? `<button class="memo-chip" data-act="journal" title="Хронология задержаний с точным временем — для ответа на жалобу"><span>🗒</span>Журнал задержаний${jn ? ` <em>${jn}</em>` : ''}</button>` : '') +
      `<button class="memo-chip" data-act="rp" title="Шаблоны /me и /do — клик копирует строку"><span>🎭</span>Отыгровки</button>` +
      `<button class="memo-chip" data-act="quiz" title="Вопросы по УК, ПК и правилам — подготовка к экзаменам"><span>🎓</span>Тренажёр</button>` +
      (changesRec() ? `<button class="memo-chip" data-act="changes" title="Статьи, изменённые при последнем обновлении базы"><span>🆕</span>Изменения <em>${chgCount(st.changes)}</em></button>` : '') + `</div>`;
  }
  // недавние — сверху: это то, что нужно чаще всего (раньше были под тридцатью карточками)
  const recent = cat ? [] : st.recent.map((k) => st.byKey.get(k)).filter((it) => it && it.kind === kindOfTab()).slice(0, 4);
  if (recent.length) {
    html += `<div class="sect">Недавние</div>`;
    for (const it of recent) {
      const i = st.rows.length;
      st.rows.push({ type: 'item', item: it });
      html += rowHtml(it, i, null, { noSnip: true, noPen: true });
    }
  }
  const tile = (d) => {
    const i = st.rows.length;
    st.rows.push({ type: 'doc', docId: d.id });
    return `<div class="tile${i === st.sel ? ' sel' : ''}" data-i="${i}" style="--c:${d.color}">
      <div class="t-top"><span class="t-ico">${esc(d.icon)}</span><span class="t-short">${esc(d.short)}</span></div>
      <div class="t-name">${esc(d.title)}</div>
      <div class="t-count">${d.count} ${plural(d.count, isRules ? 'пункт' : 'статья', isRules ? 'пункта' : 'статьи', isRules ? 'пунктов' : 'статей')}</div></div>`;
  };
  if (isRules) {
    for (const c of RULE_CATS) {
      const list = docs.filter((d) => ruleCat(d.id) === c.id);
      if (list.length) html += `<div class="sect">${esc(c.full)}</div><div class="grid">${list.map(tile).join('')}</div>`;
    }
  } else {
    html += `<div class="sect">Кодексы и законы</div><div class="grid">${docs.map(tile).join('')}</div>`;
  }
  return html;
}

function renderToc(docId, hint) {
  const d = st.idx.docs.get(docId);
  const back = hint ? '' : `<button class="ib toc-back" data-act="clear-doc" title="Все документы (Esc)"><svg><use href="#i-left"/></svg></button>`;
  let html = `<div class="toc-head">${back}<span class="tag" style="--c:${d.color}">${esc(d.short)}</span>
    <h2>${esc(d.title)}</h2><small>${d.count} ${plural(d.count, 'статья', 'статьи', 'статей')}${hint ? ' · ' + hint : ''}</small></div>`;
  // маленький документ — главы сразу раскрыты, чтобы не кликать по каждой
  const single = d.chapters.length === 1 || d.count <= 30;
  for (const ch of d.chapters) {
    if (!ch.items.length) continue;
    const openAttr = single || ch.items.some((it, k) => st.rows.length + k === st.sel) || st.open && ch.items.includes(st.open) ? ' open' : '';
    html += `<details class="ch"${openAttr}><summary>${esc(ch.title || 'Без главы')}<span class="cnt">${ch.items.length}</span></summary>`;
    for (const it of ch.items) {
      const i = st.rows.length;
      st.rows.push({ type: 'item', item: it });
      html += rowHtml(it, i, null, { noSnip: true, noTag: true, noPen: false });
    }
    html += `</details>`;
  }
  return html;
}

function renderList() {
  st.rows = [];
  let html = '';
  const t0 = performance.now();
  $('#sMeta').innerHTML = '';
  if (!st.idx) { listEl.innerHTML = bootHtml(); return; }

  if (st.tab === 'fav') {
    const items = [...st.favs].map((k) => st.byKey.get(k)).filter(Boolean);
    const f = st.q ? filterByQuery(items) : items;
    if (!f.length) html = `<div class="empty"><b>Пока пусто</b>Открой статью и нажми ★ или <kbd>Ctrl+D</kbd></div>`;
    f.forEach((it) => { const i = st.rows.length; st.rows.push({ type: 'item', item: it }); html += rowHtml(it, i, null, { noSnip: true, rm: true }); });
  } else if (st.tab === 'case') {
    html = renderCase();
  } else {
    const kind = kindOfTab();
    const docF = st.doc[st.tab];
    const inDoc = docFilterFn(docF);
    const filter = (it) => it.kind === kind && inDoc(it);
    if (!st.q.trim()) {
      html = !docF ? renderHome() : docF.startsWith('cat:') ? renderHome(docF.slice(4)) : renderToc(docF);
    } else {
      let r = st.idx.search(st.q, filter);
      // в выбранном документе пусто (например, «ук 10.5» при открытом ЗСОШ) — ищем по всем
      let widened = false;
      if (docF && !r.items.length && r.mode !== 'doc') {
        const r2 = st.idx.search(st.q, (it) => it.kind === kind);
        if (r2.items.length || r2.mode === 'doc') { r = r2; widened = true; }
      }
      st.res = r;
      if (widened) html += `<div class="note">В «${esc(docFilterName(docF))}» не найдено — показано по всем документам. <button class="link" data-act="clear-doc">Снять фильтр</button></div>`;
      if (r.layoutFixed) html += `<div class="note">Раскладка исправлена: <b>${esc(r.layoutFixed)}</b></div>`;
      // сверка с правилами проекта: «задержал сотрудника lspd», «посадил на 60 минут за 3 звезды»
      const ctxStars = Math.max(0, ...(r.mode === 'context' ? r.refItems : r.mode === 'ref' ? r.items.slice(0, 1) : []).map((it) => it.stars || 0));
      for (const c of checkRules(st.q, st.idx, ctxStars)) {
        const i = st.rows.length;
        st.rows.push({ type: 'item', item: c.item, aux: true });
        html += ruleCheckHtml(c, i);
      }
      const memos = st.tab === 'laws' ? matchMemos(r.layoutFixed || st.q) : [];
      const ctx = r.mode === 'context' ? r.refItems : null;
      for (const m of memos) { const i = st.rows.length; st.rows.push({ type: 'memo', memo: m, ctx }); html += memoRowHtml(m, i, ctx); }
      if (st.tab === 'laws' && r.mode !== 'doc' && r.mode !== 'ref') html += analysisHtml(r);
      if (r.mode === 'doc') {
        const d = st.idx.docs.get(r.doc);
        if (d && d.kind === kind) html += renderToc(r.doc, 'Enter — выбрать фильтр');
        else html += `<div class="empty"><b>${esc(d ? d.title : '')}</b>Этот документ во вкладке «${d && d.kind === 'rule' ? 'Правила' : 'Законы'}»</div>`;
      } else if (!r.items.length && !memos.length) {
        html += `<div class="empty"><b>Ничего не нашлось</b>Попробуй другое слово, номер статьи<br>или сними фильтр кодекса</div>`;
      } else {
        const ms = performance.now() - t0;
        $('#sMeta').innerHTML = `<b>${r.items.length}</b> · ${ms < 1 ? '<1' : ms.toFixed(0)} мс`;
        const max = Math.min(r.items.length, 80);
        if (r.mode === 'ref') html += `<div class="sect">Статья ${esc(r.ref.num)}${r.ref.doc ? ' · ' + esc(st.idx.docs.get(r.ref.doc).short) : ''}</div>`;
        if (r.mode === 'context') html += `<div class="sect">Из запроса</div>`;
        if (r.mode === 'situation') html += sitNote(r.concepts);
        const nRef = r.mode === 'context' ? r.refItems.length : 0;
        // правила проекта по той же ситуации — после первых статей, чтобы не теряться внизу
        const related = st.tab === 'laws' && (r.mode === 'situation' || (r.mode === 'context' && r.rest)) ? relatedRules(r.mode === 'context' ? r.rest : st.q) : [];
        const relAt = Math.min(max, nRef + 5);
        const relHtml = () => {
          let h = `<div class="sect">Правила по теме</div>`;
          for (const it of related) {
            const i = st.rows.length;
            st.rows.push({ type: 'item', item: it });
            h += rowHtml(it, i, null, { noSnip: true });
          }
          return h;
        };
        for (let k = 0; k < max; k++) {
          const it = r.items[k];
          if (related.length && k === relAt) html += relHtml();
          if (nRef && k === nRef) html += `<div class="sect">Похожее</div>` + sitNote(r.concepts);
          const i = st.rows.length;
          st.rows.push({ type: 'item', item: it });
          html += rowHtml(it, i, r.terms, { forceSnip: k >= nRef, why: r.why ? r.why.get(it.idx) : null });
        }
        if (related.length && relAt >= max) html += relHtml();
        if (r.items.length > max) html += `<div class="empty" style="padding:14px">…и ещё ${r.items.length - max}. Уточни запрос или выбери кодекс.</div>`;
      }
    }
  }
  listEl.innerHTML = html;
  if (st.sel >= st.rows.length) st.sel = st.rows.length - 1;
}

/** Разбор ситуации: готовые разборы (маска, больница…) и разбор главной статьи —
 *  что нарушено, наказание и оформление, кто ведёт дело и можешь ли ты, основания задержания, примечания. */
const clip = (t, n) => (t.length > n ? t.slice(0, t.lastIndexOf(' ', n) > n * 0.6 ? t.lastIndexOf(' ', n) : n).replace(/[\s,.;:]+$/, '') + '…' : t);
function analysisHtml(r) {
  const fac = factionOf(S.faction);
  const cases = matchCases(r.layoutFixed || st.q, st.idx, fac ? fac.id : '');
  const main = mainOf(r);
  if (!cases.length && !main) return '';
  const strip = (x) => String(x).replace(/<[^>]+>/g, '');
  const copyLines = [];
  const refBtn = (x) => `<button class="cs-ref" data-act="an-open" data-key="${esc(x.it.key)}" data-part="${esc(x.part)}" title="Открыть">${esc(x.label)}</button>`;
  let h = `<div class="an"><div class="an-h">Разбор ситуации${fac ? ' · ' + esc(fac.short) : ''}</div>`;
  for (const c of cases) {
    // наказание за пункт: правило — санкция сотруднику, статья — срок/штраф (один раз на норму)
    const seen = new Set();
    const pen = (pt) => {
      if (seen.has(pt.r.label)) return '';
      seen.add(pt.r.label);
      const sn = sanctionOf(pt.r);
      return sn ? ` <span class="an-pen ${sn.kind}">${sn.kind === 'rule' ? 'за нарушение — ' : 'по статье — '}${esc(sn.text)}</span>` : '';
    };
    const pts = c.points.map((pt) => `<li${pt.tone === 'bad' ? ' class="bad"' : ''}>${esc(pt.text)} ${refBtn(pt.r)}${pen(pt)}</li>`).join('');
    const todo = c.todo && c.todo.length ? `<div class="an-todo"><span class="an-l">Что делать</span><ol>${c.todo.map((t) => `<li>${esc(t)}</li>`).join('')}</ol></div>` : '';
    h += `<div class="an-case"><b class="an-verdict">${esc(c.verdict)}</b><ul>${pts}</ul>${todo}</div>`;
    copyLines.push(`${c.title}: ${c.verdict} (${[...new Set(c.points.map((pt) => pt.r.label))].join(', ')})`);
    if (c.todo) copyLines.push(...c.todo.map((t, k) => `${k + 1}. ${t}`));
  }
  if (main) {
    const rows = [];
    const pen = main.penalty ? penaltyRange(main.penalty) || clip(main.penalty, 160) : '';
    if (pen) rows.push(['Наказание', `<span title="${esc(main.penalty)}">${esc(pen)}</span>`]);
    const pb = procBits(main);
    if (pb.length) rows.push(['Оформление', pb.join(' · ')]);
    const j = jurisdiction(main, fac, st.idx);
    if (j) {
      const v = j.you ? `<span class="an-${j.you.ok ? 'ok' : 'no'}">${j.you.ok ? '✓' : '✕'} ${esc(j.you.text)}</span>` : esc(j.who);
      rows.push([j.you && fac ? 'Ты — ' + fac.short : 'Кто ведёт', v + ' ' + j.refs.map(refBtn).join(' ')]);
    }
    const g = fac && fac.proc && main.docId === 'uk' && !(j && j.you && !j.you.ok) ? grounds(st.idx) : null;
    if (g) rows.push(['Основание', esc(g.text) + ' ' + refBtn(g.r)]);
    const gn = govNote(main, st.idx);
    if (gn) rows.push(['Госслужащий', esc(gn.text) + ' ' + refBtn(gn.r)]);
    for (const n of notesOf(main)) rows.push([n.n, esc(n.t.length > 240 ? n.t.slice(0, 240) + '…' : n.t)]);
    const stars = main.stars ? ` <span class="an-stars">${'★'.repeat(Math.min(main.stars, 5))}</span>` : '';
    // несколько эпизодов: «угнал, убегал от полиции и стрелял» → статья на каждый и общий итог
    const eps = [];
    for (const e of r.episodes || []) if (e.it.kind === 'law' && (e.it.penalty || e.it.stars) && !eps.some((x) => x.it === e.it)) eps.push(e);
    const tot = eps.length >= 2 ? caseTotals(eps.map((e) => ({ item: e.it })), { mods: false }) : null;
    if (tot) {
      h += `<div class="an-eps"><span class="an-l">По эпизодам</span>${eps.map((e) => `<div class="an-ep"><span class="an-ep-l">${esc(e.label)}</span><button class="cs-ref" data-act="an-open" data-key="${esc(e.it.key)}" data-part="">${esc(e.it.doc.short)} ${esc(e.it.num)}${e.it.stars ? ' ' + '★'.repeat(Math.min(e.it.stars, 5)) : ''} · ${esc(clip(titleOf(e.it), 56))}</button></div>`).join('')}${tot.html ? `<div class="an-ep-tot">${tot.html}</div>` : ''}</div>`;
      copyLines.push('Эпизоды: ' + eps.map((e) => `${e.label} — ${e.it.doc.short} ${e.it.num}`).join('; '));
      if (tot.text) copyLines.push(tot.text);
    } else {
      copyLines.push(`${main.doc.short} ${main.num} — ${clip(titleOf(main), 90)}`);
      if (pen) copyLines.push('Наказание: ' + pen);
      if (pb.length) copyLines.push(strip(pb.join(' · ')));
    }
    if (g) copyLines.push('Основание: ' + g.r.label);
    h += `<button class="an-main" data-act="an-open" data-key="${esc(main.key)}" data-part=""><span class="an-l">Похоже на</span><span><b>${esc(main.doc.short)} ${esc(main.num)}</b>${stars} ${esc(clip(titleOf(main), 110))}</span></button>`;
    h += `<div class="an-rows">${rows.map(([l, v]) => `<div class="an-row"><span class="an-l">${esc(l)}</span><div>${v}</div></div>`).join('')}</div>`;
    // альтернативы — только по тем же признакам ситуации, что и главная статья
    const mainWhy = new Set((r.why && r.why.get(main.idx)) || []);
    const alts = r.items.slice(0, 6).filter((it) => it !== main && it.kind === 'law' && (it.penalty || it.stars) &&
      ((r.why && r.why.get(it.idx)) || []).some((w) => mainWhy.has(w))).slice(0, 2);
    if (alts.length) h += `<div class="an-alt"><span class="an-l">Ещё подходит</span>${alts.map((it) => `<button class="cs-ref" data-act="an-open" data-key="${esc(it.key)}" data-part="">${esc(it.doc.short)} ${esc(it.num)} · ${esc(clip(titleOf(it), 48))}</button>`).join('')}</div>`;
    const canDetain = fac && fac.proc && !(j && j.you && !j.you.ok);
    const caseBtn = tot
      ? `<button class="btn small" data-act="an-case-all" data-keys="${esc(eps.map((e) => e.it.key).join('|'))}">${eps.every((e) => st.case.some((c) => c.key === e.it.key)) ? 'Все в деле' : 'Все в дело'}</button>`
      : `<button class="btn small" data-act="an-case" data-key="${esc(main.key)}">${st.case.some((c) => c.key === main.key) ? 'Уже в деле' : 'В дело'}</button>`;
    h += `<div class="an-act">${canDetain ? `<button class="btn small primary" data-act="proc-detain">Начать задержание <kbd>${esc(S.hkDetain)}</kbd></button>` : ''}${caseBtn}<button class="btn small ghost" data-act="an-copy" title="Коротко: статьи, наказание, КПЗ, основание — для рапорта или чата">Скопировать</button></div>`;
  } else {
    h += `<div class="an-act"><button class="btn small ghost" data-act="an-copy">Скопировать</button></div>`;
  }
  st.anText = copyLines.join('\n');
  return h + `<small class="an-note">Подсказка по тексту законов — решение принимаешь ты. Сомневаешься — открой статью.</small></div>`;
}

/** Правила проекта, которые относятся к описанной ситуации (сначала ПГО и прочие «гос»). */
function relatedRules(text) {
  if (!text || text.trim().length < 4) return [];
  const rr = st.idx.search(text, (it) => it.kind === 'rule');
  if (!rr.items.length || (rr.mode !== 'situation' && rr.mode !== 'text')) return [];
  const strong = rr.items.slice(0, 12).filter((it) => !rr.why || (rr.why.get(it.idx) || []).length);
  const rank = (it) => (ruleCat(it.docId) === 'gov' ? 0 : 1);
  return strong.map((it, k) => ({ it, k })).sort((a, b) => rank(a.it) - rank(b.it) || a.k - b.k).slice(0, 3).map((x) => x.it);
}

const RC_ICON = { warn: 'i-warn', hint: 'i-info', ok: 'i-check' };
const RC_LABEL = { warn: 'Возможное нарушение', hint: 'Помни правило', ok: 'По правилам' };
function ruleCheckHtml(c, i) {
  const it = c.item;
  const pen = rulePenalty(it);
  return `<div class="row rc rc-${c.level}${i === st.sel ? ' sel' : ''}${st.open && st.open.key === it.key ? ' open' : ''}" data-i="${i}">
    <div class="rc-ico"><svg><use href="#${RC_ICON[c.level]}"/></svg></div>
    <div class="rc-body">
      <div class="rc-top"><b>${RC_LABEL[c.level]}</b><span class="tag">${esc(it.doc.short)} ${esc(it.num)}</span>${pen && c.level !== 'ok' ? `<span class="rc-pen">${esc(pen)}</span>` : ''}</div>
      <div class="rc-why">${esc(c.why)}</div>
    </div>
  </div>`;
}

function sitNote(concepts) {
  if (!concepts || !concepts.length) return '';
  return `<div class="note sit"><span>Поиск по ситуации:</span>${concepts.map((c) => `<i class="cpt${c.mod ? ' mod' : ''}">${esc(c.label)}</i>`).join('')}</div>`;
}

function filterByQuery(items) {
  const n = norm(st.q.trim());
  return items.filter((it) => (it.doc.short + ' ' + it.num + ' ' + it.normTitle + ' ' + it.normBody).toLowerCase().includes(n));
}

function caseItems() {
  return st.case.map((c, k) => ({ ...c, k, item: st.byKey.get(c.key) })).filter((c) => c.item);
}
function caseLine() {
  return caseItems().map(caseRef).join(', ');
}

// ---------- модификаторы дела (УК, общая часть) ----------
// Стадия: приготовление / покушение — доля максимального срока из УК 5.2.1 (читаем из текста статьи).
// Роль соучастника: ссылка на УК 3.4 (УК 3.5 ч.3), срок не меняет. Рецидив и группа лиц — отягчающие УК 5.4.
const CASE_STAGES = {
  attempt: { label: 'покушение', def: 3 / 4, def3: /^Покушением/i, pen: /покушение/i },
  prep: { label: 'приготовление', def: 1 / 2, def3: /^Приготовлением/i, pen: /приготовлени/i },
};
const CASE_ROLES = {
  org: { label: 'организатор', re: /^Организатором/i },
  inst: { label: 'подстрекатель', re: /^Подстрекателем/i },
  acc: { label: 'пособник', re: /^Пособником/i },
};
const CASE_AGGR = {
  recid: { label: 'Рецидив', re: /рецидив/i },
  group: { label: 'Группа лиц', re: /в составе группы лиц/i },
};
const FRACTIONS = [[/трех четвертей|трёх четвертей/i, 3 / 4], [/двух третей/i, 2 / 3], [/половин/i, 1 / 2], [/одной трети|трети/i, 1 / 3], [/четверти/i, 1 / 4]];
const ukItem = (num) => st.idx.items.find((i) => i.docId === 'uk' && i.num === num) || null;
/** Ссылка на часть статьи УК, найденную по началу текста: «ч. 2 ст. 3.1 УК». */
function ukPartRef(num, re) {
  const it = ukItem(num);
  const p = it && it.parts.find((x) => re.test(x.t));
  return p ? refText(it, p.n) : '';
}
/** Доля срока за неоконченное преступление из УК 5.2.1; нет статьи — значение по умолчанию. */
function stageFactor(stage) {
  const s = CASE_STAGES[stage];
  if (!s) return { f: 1, ref: '' };
  const it = ukItem('5.2.1');
  const p = it && it.parts.find((x) => s.pen.test(x.t) && /не может превышать/i.test(x.t));
  const fr = p && FRACTIONS.find(([re]) => re.test(p.t));
  return { f: fr ? fr[1] : s.def, ref: p ? refText(it, p.n) : '' };
}
/** Отягчающее из УК 5.4: «п. «и» ч. 1 ст. 5.4 УК». */
function aggrRef(id) {
  const it = ukItem('5.4');
  const p = it && it.parts.find((x) => CASE_AGGR[id].re.test(x.t));
  if (!p) return '';
  const m = new RegExp('([а-яё])\\)\\s*[^;]*?' + CASE_AGGR[id].re.source, 'i').exec(p.t);
  return (m ? `п. «${m[1]}» ` : '') + refText(it, p.n);
}
/** Ссылка на статью с учётом стадии и роли: «ч. 1 ст. 10.5 УК (покушение, ч. 2 ст. 3.1 УК; пособник, ч. 5 ст. 3.4 УК)». */
function caseRef(c) {
  const base = refText(c.item, c.part);
  const ex = [];
  const sg = CASE_STAGES[c.stage];
  if (sg) { const r = ukPartRef('3.1', sg.def3); ex.push(r ? `${sg.label}, ${r}` : sg.label); }
  const rl = CASE_ROLES[c.role];
  if (rl) { const r = ukPartRef('3.4', rl.re); ex.push(r ? `${rl.label}, ${r}` : rl.label); }
  return ex.length ? `${base} (${ex.join('; ')})` : base;
}
/** Срок в годах (может быть дробным) → «2 года 3 мес.» */
function fmtTerm(y) {
  const t = Math.round(y * 12), yy = Math.floor(t / 12), mm = t % 12;
  if (!yy) return `${mm} мес.`;
  return `${yy} ${plural(yy, 'год', 'года', 'лет')}${mm ? ` ${mm} мес.` : ''}`;
}
function setCaseMod(spec) {
  const [f, v, k] = spec.split(':');
  if (f === 'aggr') {
    st.caseMods[v] = !st.caseMods[v];
    store.set('casemods', st.caseMods);
  } else {
    const c = st.case[+k];
    if (!c) return;
    c[f] = c[f] === v || v === 'done' || v === 'exec' ? undefined : v;
    store.set('case', st.case);
  }
  renderList();
}
function caseModsHtml(c) {
  if (c.item.docId !== 'uk' || !isCrime(c.item)) return '';
  const chip = (f, v, label, on, title) => `<button class="cm${on ? ' on' : ''}" data-cm="${f}:${v}:${c.k}"${title ? ` title="${esc(title)}"` : ''}>${label}</button>`;
  const st1 = Object.entries(CASE_STAGES).map(([id, s]) => { const fr = stageFactor(id); return chip('stage', id, s.label, c.stage === id, `Не более ${Math.round(fr.f * 100)}% максимального срока${fr.ref ? ' — ' + fr.ref : ''}`); }).join('');
  const rl = Object.entries(CASE_ROLES).map(([id, r]) => chip('role', id, r.label, c.role === id, ukPartRef('3.4', r.re))).join('');
  return `<div class="cmods">${chip('stage', 'done', 'оконченное', !c.stage)}${st1}<i></i>${chip('role', 'exec', 'исполнитель', !c.role)}${rl}</div>`;
}
function renderCase() {
  const items = caseItems();
  if (!items.length) {
    return `<div class="empty"><b>Дело пустое</b>Собирай сюда статьи для протокола или отчёта:<br>кнопка «В дело» или <kbd>Ctrl+Enter</kbd> на статье</div>`;
  }
  const maxStars = Math.max(0, ...items.map((c) => c.item.stars));
  const tot = caseTotals(items);
  let html = `<div class="case-sum">
    <div class="line">${esc(caseLine())}</div>
    <div class="meta">${items.length} ${plural(items.length, 'статья', 'статьи', 'статей')}${maxStars ? ` · макс. розыск <span class="stars">${'★'.repeat(maxStars)}</span>` : ''}</div>
    <div class="cmods aggr"><span>Отягчающие:</span>${Object.entries(CASE_AGGR).map(([id, a]) => `<button class="cm${st.caseMods[id] ? ' on' : ''}" data-cm="aggr:${id}:" title="${esc(aggrRef(id) || 'УК 5.4')}">${a.label}</button>`).join('')}</div>
    ${tot.html ? `<div class="case-tot">${tot.html}</div>` : ''}
    <div class="btns">
      <button class="btn primary" data-act="case-copy"><svg><use href="#i-copy"/></svg>Копировать строку</button>
      <button class="btn" data-act="case-full"><svg><use href="#i-text"/></svg>С наказаниями</button>
      <button class="btn ghost" data-act="case-clear"><svg><use href="#i-trash"/></svg>Очистить</button>
    </div></div>`;
  items.forEach((c) => {
    const i = st.rows.length;
    st.rows.push({ type: 'item', item: c.item, part: c.part });
    html += rowHtml(c.item, i, null, { noSnip: true, rm: true }) + caseModsHtml(c);
  });
  return html;
}

/**
 * Итог по делу: срок поглощением (УК 5.2 ч.4) и полным сложением с пределом (УК 5.2 ч.6),
 * КПЗ по максимальной звезде (ПГО 1.21) и уровень боло (ПК 27: 1 год = 1 уровень).
 */
function caseTotals(items, opts = {}) {
  // неоконченное преступление — не более доли максимума (УК 5.2.1)
  const yrs = items.map((c) => penaltyYears(c.item) * stageFactor(c.stage).f).filter(Boolean);
  const reduced = items.filter((c) => CASE_STAGES[c.stage] && penaltyYears(c.item));
  const maxStars = Math.max(0, ...items.map((c) => c.item.stars || 0));
  const per = kpzPerStar();
  const parts = [], plain = [];
  if (yrs.length) {
    const absorb = Math.max(...yrs);
    // максимум дала неоконченная статья — это верхняя граница, не точный срок
    const fullMax = Math.max(0, ...items.filter((c) => !CASE_STAGES[c.stage]).map((c) => penaltyYears(c.item)));
    const upTo = reduced.length && absorb > fullMax ? 'до ' : '';
    if (yrs.length > 1) {
      const cap = sumCap();
      const sum = Math.min(yrs.reduce((a, b) => a + b, 0), cap ? cap.years : Infinity);
      parts.push(`Срок: <b>${upTo}${fmtTerm(absorb)}</b> поглощением <small>(УК 5.2)</small>${sum > absorb ? ` · сложением до <b>${fmtTerm(sum)}</b>${cap ? ` <small>(не более ${cap.years}, УК 5.2 ${esc(cap.part)})</small>` : ''}` : ''}`);
      plain.push(`Срок: ${upTo}${fmtTerm(absorb)} поглощением${sum > absorb ? `, сложением до ${fmtTerm(sum)}` : ''}`);
    } else {
      parts.push(`Срок: <b>${upTo}${fmtTerm(absorb)}</b>`);
      plain.push(`Срок: ${upTo}${fmtTerm(absorb)}`);
    }
    if (reduced.length) {
      const refs = [...new Set(reduced.map((c) => stageFactor(c.stage).ref).filter(Boolean))].join(', ');
      parts.push(`<small>неоконченное: срок снижен${refs ? ` (${esc(refs)})` : ''}</small>`);
    }
    // ПК 27: 1 год = 1 уровень; неполный год уровень не добавляет, но не меньше 1
    const bolo = Math.max(1, Math.floor(absorb + 1e-9));
    parts.push(`боло <b>${bolo} ур.</b>`);
    plain.push(`боло ${bolo} ур.`);
  }
  // штрафы — только по статьям без лишения свободы (в УК штраф обычно альтернатива сроку, не добавка)
  const fines = items.filter((c) => !penaltyYears(c.item)).map((c) => penaltyFine(c.item)).filter(Boolean);
  if (fines.length) {
    const lo = fines.reduce((a, f) => a + f.min, 0), hi = fines.reduce((a, f) => a + f.max, 0);
    const v = lo === hi ? fmtMoney(hi) : lo ? `${fmtMoney(lo)} – ${fmtMoney(hi)}` : `до ${fmtMoney(hi)}`;
    parts.push(`штрафы: <b>${v}</b>${fines.length > 1 ? ` <small>(сумма по ${fines.length} ст.)</small>` : ''}`);
    plain.push(`Штрафы: ${v}`);
  }
  const aggr = opts.mods === false ? [] : Object.keys(CASE_AGGR).filter((id) => st.caseMods[id]);
  if (aggr.length) {
    const list = aggr.map((id) => { const r = aggrRef(id); return `${CASE_AGGR[id].label.toLowerCase()}${r ? ` (${r})` : ''}`; }).join(', ');
    parts.push(`отягчающие: <b>${esc(list)}</b> <small>— срок ближе к верхней границе статьи</small>`);
    plain.push(`Отягчающие: ${list}`);
  }
  if (per && maxStars) {
    const m = per.min * Math.min(maxStars, 5);
    parts.push(`КПЗ до <b>${m} мин</b> <small>(${esc(per.it.doc.short)} ${esc(per.it.num)})</small>`);
    plain.push(`КПЗ до ${m} мин`);
  }
  return { html: parts.join(' · '), text: plain.join(' · ') };
}

/** «Для оформления»: КПЗ по звёздам статьи и уровень боло по сроку — в карточке статьи. */
function procBits(it) {
  if (it.kind !== 'law' || !isCrime(it)) return [];
  const per = kpzPerStar();
  const yrs = penaltyYears(it);
  const bits = [];
  if (per && it.stars) bits.push(`КПЗ до <b>${per.min * Math.min(it.stars, 5)} мин</b> <small>(${esc(per.it.doc.short)} ${esc(per.it.num)})</small>`);
  if (yrs) bits.push(`боло <b>${yrs} ур.</b> <small>(ПК 27)</small>`);
  return bits;
}
function procHtml(it) {
  const bits = procBits(it);
  if (!bits.length) return '';
  return `<div class="d-proc"><span class="d-proc-l">Оформление</span>${bits.join('<i>·</i>')}</div>`;
}
const isCrime = (it) => !!(it.stars || /лишени[ея] свободы/i.test(it.penalty || ''));

/** Минут КПЗ за звезду — берём из правил (ПГО 1.21: «за 1 звезду - до 10 минут»), а не вшиваем. */
let kpzCache = { idx: null, v: null };
function kpzPerStar() {
  if (kpzCache.idx === st.idx) return kpzCache.v;
  let v = null;
  for (const it of st.idx.items) {
    if (it.kind !== 'rule' || !/кпз/i.test(it.title)) continue;
    const m = /за\s*1\s*звезд\S*\s*[-–—]?\s*до\s*(\d+)\s*мин/i.exec(it.title);
    if (m) { v = { min: +m[1], it }; break; }
  }
  kpzCache = { idx: st.idx, v };
  return v;
}

function memoCtxHtml(items) {
  const per = kpzPerStar();
  return `<div class="m-block ctx"><div class="m-label">По запросу</div>${items.map((it) => {
    const inCase = st.case.some((c) => c.key === it.key);
    let kpz = per && it.stars ? `КПЗ до <b>${per.min * it.stars} мин</b> <small>(${esc(per.it.doc.short)} ${esc(per.it.num)})</small>` : '';
    // ПК 27: боло-розыск «1 год к 1 уровню» — берём срок из наказания
    const yrs = /(\d+)\s*(?:год|лет)/i.exec(it.penalty || '');
    if (yrs) kpz += `${kpz ? ' · ' : ''}боло <b>${yrs[1]} ур.</b>`;
    return `<div class="m-ctx" style="--c:${it.doc.color}">
      <button class="m-ref" data-act="open-ref" data-key="${esc(it.key)}"><b>${esc(it.doc.short)} ${esc(it.num)}</b><span>${esc(titleOf(it).slice(0, 90))}</span></button>
      <div class="m-ctx-meta">${it.stars ? `<span class="stars">${'★'.repeat(it.stars)}</span>` : ''}${kpz ? `<span>${kpz}</span>` : ''}
        <button class="btn small${inCase ? ' on' : ''}" data-act="ctx-case" data-key="${esc(it.key)}"><svg><use href="#i-plus"/></svg>${inCase ? 'В деле' : 'В дело'}</button></div>
      ${it.penalty ? `<div class="m-text">${esc(it.penalty)}</div>` : ''}
    </div>`;
  }).join('')}</div>`;
}

function renderMemo() {
  const m = st.memo;
  let html = `<div class="d-wrap memo" style="--c:#ff8a3d">
    <div class="d-nav">
      <button class="ib" data-act="back" title="Назад (Esc)"><svg><use href="#i-left"/></svg></button>
      <span class="crumb">Памятка</span>
    </div>
    <div class="memo-head"><span class="m-ico">${m.icon}</span><div><div class="d-title" style="margin:0">${esc(m.title)}</div><small>${esc(m.sub)}</small></div></div>
    <div class="d-actions">
      <button class="btn primary" data-act="pin" title="Окно останется полупрозрачным поверх игры, клики пойдут в игру (${esc(S.hkGhost)})"><svg><use href="#i-pin"/></svg>Закрепить поверх игры</button>
      ${m.id === 'arrest' ? `<button class="btn" data-act="proc-detain" title="Чек-лист задержания и процессуальный час"><svg><use href="#i-clock"/></svg>Начать задержание <kbd>${esc(S.hkDetain)}</kbd></button>` : ''}
      ${m.id === 'jail' ? `<button class="btn" data-act="proc-arrest" title="Чек-лист ареста и таймер КПЗ"><svg><use href="#i-clock"/></svg>Начать арест <kbd>${esc(S.hkArrest)}</kbd></button>` : ''}
      ${m.blocks.some((b) => b.kind === 'quote') ? `<button class="btn" data-act="copy-quote" data-b="${m.blocks.findIndex((b) => b.kind === 'quote')}"><svg><use href="#i-copy"/></svg>Копировать Миранду</button>` : ''}
    </div>`;
  if (m.ctx) html += memoCtxHtml(m.ctx);
  m.blocks.forEach((b, bi) => {
    const src = b.item ? `<button class="m-src" data-act="open-ref" data-key="${esc(b.item.key)}" data-part="${esc(b.partN || '')}" title="Открыть статью">${esc(refText(b.item, b.partN))}</button>` : '';
    if (b.kind === 'quote') {
      html += `<div class="m-quote"><div class="m-label">${esc(b.title)}${src}</div><blockquote>${esc(b.text)}</blockquote>
        <button class="ib small p-copy" data-act="copy-quote" data-b="${bi}" title="Скопировать"><svg><use href="#i-copy"/></svg></button></div>`;
    } else if (b.kind === 'steps') {
      const body = `${b.intro ? `<div class="m-intro">${esc(b.intro)}</div>` : ''}<ol class="m-steps">${b.steps.map((s) =>
        `<li><b>${esc(s.mark)}</b><span>${esc(s.text)}</span></li>`).join('')}</ol>`;
      html += b.collapsed
        ? `<details class="m-block"><summary class="m-label">${esc(b.title)}${src}</summary>${body}</details>`
        : `<div class="m-block"><div class="m-label">${esc(b.title)}${src}</div>${body}</div>`;
    } else if (b.kind === 'note') {
      html += b.collapsed
        ? `<details class="m-block note"><summary class="m-label">${esc(b.title)}${src}</summary><div class="m-text">${esc(b.text)}</div></details>`
        : `<div class="m-block note"><div class="m-label">${esc(b.title)}${src}</div><div class="m-text">${esc(b.text)}</div></div>`;
    } else if (b.kind === 'refs') {
      html += `<div class="m-block refs"><div class="m-label">${esc(b.title)}</div><div class="m-refs">${b.items.map((it) =>
        `<button class="m-ref" data-act="open-ref" data-key="${esc(it.key)}" style="--c:${it.doc.color}"><b>${esc(it.doc.short)} ${esc(it.num)}</b><span>${esc(titleOf(it).slice(0, 60))}</span></button>`).join('')}</div></div>`;
    }
  });
  if (!m.blocks.length) html += `<div class="empty">Нужных статей нет в текущей базе</div>`;
  html += `</div>`;
  detailEl.innerHTML = html;
  detailEl.scrollTop = 0;
}

function renderDetail() {
  if (st.idx && st.memo) { app.classList.add('has-detail'); renderMemo(); return; }
  const it = st.idx ? st.open : null;
  app.classList.toggle('has-detail', !!it);
  if (!it) {
    detailEl.innerHTML = st.idx ? cheatSheet() : `<div class="d-empty"><div><svg><use href="#i-book"/></svg><div>Выбери статью слева<br><small>или введи номер: <code>ук 12.8</code></small></div></div></div>`;
    return;
  }
  const flat = docFlat(it.docId);
  const pos = flat.indexOf(it);
  const fav = st.favs.has(it.key);
  const inCase = st.case.some((c) => c.key === it.key);
  const terms = st.res && st.res.terms;
  let html = `<div class="d-wrap" style="--c:${it.doc.color}">
    <div class="d-nav">
      <button class="ib" data-act="back" title="${st.memoBack ? 'К памятке' : 'Назад'} (Esc)"><svg><use href="#i-left"/></svg></button>
      <span class="crumb">${st.memoBack ? `${st.memoBack.icon} ${esc(st.memoBack.title)} › ` : ''}${esc(it.doc.title)}${it.chapter ? ' › ' + esc(it.chapter) : ''}</span>
      <button class="ib" data-act="prev" title="Предыдущая (Alt+←)" ${pos <= 0 ? 'disabled style="opacity:.3"' : ''}><svg><use href="#i-left"/></svg></button>
      <span style="color:var(--muted);font-size:.78em">${pos + 1}/${flat.length}</span>
      <button class="ib" data-act="next" title="Следующая (Alt+→)" ${pos >= flat.length - 1 ? 'disabled style="opacity:.3"' : ''}><svg><use href="#i-right"/></svg></button>
    </div>
    <div class="d-head">
      <span class="tag" style="--c:${it.doc.color}">${esc(it.doc.short)}</span>
      <span class="d-num">${it.kind === 'rule' ? 'П.' : 'Ст.'} ${esc(it.num)}</span>
      ${it.stars ? `<span class="stars" style="font-size:1em">${'★'.repeat(it.stars)}</span>` : ''}
      ${it.flags ? `<span class="flag">${esc(it.flags)}</span>` : ''}
    </div>
    ${it.gov || it.docId === 'dk' ? `<div class="d-badges">${govBadges(it, true)}</div>` : ''}
    ${it.title ? `<div class="d-title">${highlight(it.title, terms)}</div>` : '<div style="height:10px"></div>'}
    ${procHtml(it)}
    ${chgDetail(it)}
    <div class="d-actions">
      <button class="btn primary" data-act="copy-ref" title="Ctrl+C"><svg><use href="#i-copy"/></svg>${esc(refText(it))}</button>
      <button class="btn" data-act="copy-full" title="Ctrl+Shift+C"><svg><use href="#i-text"/></svg>Текст</button>
      <button class="btn ${fav ? 'on' : ''}" data-act="fav" title="Ctrl+D"><svg><use href="#i-star"/></svg>${fav ? 'В избранном' : 'Избранное'}</button>
      <button class="btn ${inCase ? 'on' : ''}" data-act="case" title="Ctrl+Enter"><svg><use href="#i-plus"/></svg>${inCase ? 'В деле' : 'В дело'}</button>
      <button class="btn" data-act="pin" title="Закрепить полупрозрачно поверх игры (${esc(S.hkGhost)})"><svg><use href="#i-pin"/></svg></button>
    </div>`;
  it.parts.forEach((p, k) => {
    const cls = /наказ|санкц/i.test(p.n) ? ' pen' : /примеч|исключ|поясн/i.test(p.n) ? ' notep' : '';
    const hl = st.openPart && p.n.replace(/\s/g, '') === ('ч.' + st.openPart) ? ' hl' : '';
    html += `<div class="part${cls}${hl}" data-part="${k}">
      ${p.n ? `<div class="p-n" data-act="copy-part" title="Скопировать ссылку на ${esc(p.n)}">${esc(p.n)}</div>` : ''}
      <div class="p-t">${highlight(p.t, terms)}</div>
      <button class="ib small p-copy" data-act="copy-part-text" title="Скопировать текст части"><svg><use href="#i-copy"/></svg></button>
    </div>`;
  });
  if (!it.parts.length) html += `<div class="empty">У статьи нет текста в базе</div>`;
  html += `</div>`;
  detailEl.innerHTML = html;
  detailEl.scrollTop = 0;
  const hlEl = detailEl.querySelector('.part.hl');
  if (hlEl) hlEl.scrollIntoView({ block: 'center' });
}

function chgDetail(it) {
  const m = markOf(st.changes, it.key);
  if (!m) return '';
  const when = fmtDate(st.changes.at);
  if (m === 'added') return `<div class="chg-box"><b>Новая статья</b> — появилась при обновлении базы ${when}</div>`;
  const old = oldTextOf(st.changes, it.key);
  if (old == null) return `<div class="chg-box"><b>Изменена</b> при обновлении базы ${when}</div>`;
  return `<details class="chg-box"><summary><b>Изменена ${when}</b> — показать, что поменяли</summary><div class="chg-legend"><del>было</del> <ins>стало</ins></div><div class="chg-diff">${wordDiff(old, itemText(it))}</div></details>`;
}

// ---------- шпаргалка: сроки и порядок — всё из базы через procSpec ----------
function refItem(ref) { // «ПК 17 ч.4» → статья + часть
  const m = /^([А-ЯЁA-Z]+)\s+([\d.]+)(?:\s*ч\.?\s*([\d.]+))?/.exec(ref || '');
  const it = m && st.idx.items.find((i) => i.doc.short === m[1] && i.num === m[2]);
  return it ? { it, part: m[3] || '' } : null;
}
const csRef = (ref) => String(ref || '').split(' · ').map((r) => {
  const x = refItem(r);
  return x ? `<button class="cs-ref" data-act="cs-open" data-key="${esc(x.it.key)}" data-part="${esc(x.part)}" title="Открыть">${esc(r)}</button>` : `<span class="cs-ref">${esc(r)}</span>`;
}).join('');
function cheatSheet() {
  const fac = factionOf(S.faction);
  const s = curProcSpec();
  let h = `<div class="cs">`;
  if (s && !s.ok && (!fac || fac.proc)) {
    // другой сервер: нумерация ПК не как в Orlando — сроки и шаги не подставляем, даём статьи по заголовкам
    const pick = (re) => st.idx.items.filter((i) => i.docId === 'pk' && i.kind === 'law' && re.test(i.title)).slice(0, 4);
    const arts = [...pick(/порядок задержан|процесс задержан|процедурS* задержан/i), ...pick(/порядок арест|процедурS* арест/i), ...pick(/^права задерж/i)];
    h += `<div class="cs-top"><h3>Шпаргалка${fac ? ' · ' + esc(fac.short) : ''}</h3>
      <button class="btn small primary" data-act="proc-detain">Начать задержание <kbd>${esc(S.hkDetain)}</kbd></button></div>`;
    h += `<div class="cs-note">Сроки и порядок здесь выверены по законам Orlando. На сервере ${esc(SERVERS[S.server])} кодекс устроен иначе — чек-лист покажет только шаги из практики и твои пункты, а порядок смотри в статьях:</div>`;
    h += arts.length ? `<div class="cs-arts">${arts.map((i) => `<button class="cs-art" data-act="cs-open" data-key="${esc(i.key)}" data-part=""><b>ПК ${esc(i.num)}</b><span>${esc(i.title.slice(0, 90))}</span></button>`).join('')}</div>` : '';
    h += `<div class="cs-h">КПЗ по звёздам розыска ${csRef(s.kpzPer.ref)}</div>
      <div class="cs-stars">${[1, 2, 3, 4, 5].map((n) => `<div><span>${'★'.repeat(n)}</span><b>${n * s.kpzPer.min}</b><small>мин</small></div>`).join('')}</div>`;
  } else if (s && (!fac || fac.proc)) {
    const t = (o, label, sub) => `<div class="cs-t"><b>${o.min}<small> мин</small></b><span>${esc(label)}</span>${sub ? `<em>${esc(sub)}</em>` : ''}<div>${csRef(o.ref)}</div></div>`;
    h += `<div class="cs-top"><h3>Шпаргалка${fac ? ' · ' + esc(fac.short) : ''}</h3>
      <button class="btn small primary" data-act="proc-detain">Начать задержание <kbd>${esc(S.hkDetain)}</kbd></button></div>`;
    h += `<div class="cs-grid">${t(s.hour, 'процессуальный час')}${t(s.lawyer, 'ждать гос. адвоката', 'час замораживается')}${t(s.call, 'телефонный звонок')}${t(s.prosecutor, 'ждать прокурора', 'если задержан госслужащий')}</div>`;
    h += `<div class="cs-h">КПЗ по звёздам розыска ${csRef(s.kpzPer.ref)}</div>
      <div class="cs-stars">${[1, 2, 3, 4, 5].map((n) => `<div><span>${'★'.repeat(n)}</span><b>${n * s.kpzPer.min}</b><small>мин</small></div>`).join('')}</div>`;
    const list = (title, steps) => {
      const law = steps.filter((x) => !x.kind);
      const refs = [...new Set(law.map((x) => x.ref))];
      return `<div class="cs-h">${title} ${refs.map(csRef).join(' ')}</div><ol class="cs-steps">${law.map((x) => `<li>${esc(x.text)}</li>`).join('')}</ol>`;
    };
    h += list('Порядок задержания', s.detain) + list('Порядок ареста', s.arrest);
  } else {
    h += `<div class="cs-top"><h3>Шпаргалка${fac ? ' · ' + esc(fac.short) : ''}</h3></div>`;
    h += `<div class="cs-memos">${memosFor(S.faction).map((m) => `<button class="memo-chip" data-act="cs-memo" data-id="${m.id}"><span>${m.icon}</span>${esc(m.title)}</button>`).join('')}</div>`;
  }
  h += `<div class="cs-h">Быстрый поиск</div><div class="cs-tips">
    <span><code>ук 12.8</code> — статья по номеру</span><span><code>дк 16</code> — любой кодекс</span>
    <span><code>угон</code>, <code>взятка</code> — по смыслу</span><span><kbd>Ctrl+C</kbd> — ссылка на открытую статью</span></div>`;
  return h + '</div>';
}

function renderCounts() {
  $('#favCount').textContent = st.favs.size || '';
  $('#caseCount').textContent = st.case.length || '';
}

function render() {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === st.tab));
  renderChips();
  renderList();
  renderDetail();
  renderCounts();
}

let raf = 0;
function scheduleList(after) {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => { renderList(); syncOpenMark(); if (after) after(); });
}
function syncOpenMark() {
  listEl.querySelectorAll('.row.open').forEach((r) => r.classList.remove('open'));
  if (!st.open && !st.memo) return;
  st.rows.forEach((r, i) => {
    if ((r.type === 'item' && r.item === st.open) || (r.type === 'memo' && st.memo && r.memo.id === st.memo.id)) listEl.querySelector(`[data-i="${i}"]`)?.classList.add('open');
  });
}

// ================= действия =================
function openMemo(memo, ctx) {
  st.memo = buildMemo(st.idx, memo);
  st.memo.ctx = ctx && ctx.length ? ctx : null;
  st.open = null; st.openPart = null; st.memoBack = null;
  renderDetail(); syncOpenMark();
}
/** preview — статью показали сама собой (набор запроса, стрелки в широком окне): в «Недавние» не пишем. */
function openItem(it, part, fromMemo, preview) {
  st.memoBack = fromMemo ? (st.memo || st.memoBack) : null;
  st.memo = null;
  st.open = it;
  st.openPart = part || (st.res && st.res.mode === 'ref' && st.res.ref.part && st.res.items[0] === it ? st.res.ref.part : null);
  if (!preview && st.recent[0] !== it.key) {
    st.recent = [it.key, ...st.recent.filter((k) => k !== it.key)].slice(0, 30);
    store.set(recentKey(), st.recent);
  }
  renderDetail();
  syncOpenMark();
}
function closeDetail() {
  if (st.open && st.memoBack) { // из памятки открыли статью — возвращаемся к памятке
    st.memo = st.memoBack; st.memoBack = null; st.open = null; st.openPart = null;
    renderDetail(); syncOpenMark();
    return;
  }
  st.open = null; st.openPart = null; st.memo = null; st.memoBack = null;
  renderDetail(); syncOpenMark();
}
const hasDetail = () => !!(st.open || st.memo);
function setSel(i, scroll = true) {
  if (!st.rows.length) return;
  i = Math.max(0, Math.min(st.rows.length - 1, i));
  listEl.querySelector('.sel')?.classList.remove('sel');
  st.sel = i;
  const el = listEl.querySelector(`[data-i="${i}"]`);
  if (el) {
    el.classList.add('sel');
    const det = el.closest('details');
    if (det && !det.open) det.open = true;
    if (scroll) el.scrollIntoView({ block: 'nearest' });
  }
  // в широком режиме сразу показываем выбранную статью
  const r = st.rows[i];
  if (isWide() && r && r.type === 'item') openItem(r.item, r.part, false, true);
  if (isWide() && r && r.type === 'memo') openMemo(r.memo, r.ctx);
}
function activate(i) {
  const r = st.rows[i];
  if (!r) return;
  if (r.type === 'doc') { setDocFilter(r.docId); return; }
  if (r.type === 'memo') { st.sel = i; openMemo(r.memo, r.ctx); return; }
  st.sel = i;
  openItem(r.item, r.part);
}
function setDocFilter(docId) {
  st.doc[st.tab] = docId || null;
  if (st.res && st.res.mode === 'doc') st.q = qEl.value = '';
  st.sel = st.q.trim() ? 0 : -1;
  renderChips(); renderList(); syncOpenMark();
  if (st.q.trim()) autoOpenFirst();
  listEl.scrollTop = 0;
}
const PLACEHOLDERS = {
  laws: '«ук 12.8», «угон», «арестовал 10.5 в кпз», «задержал сотрудника lspd»…',
  rules: '«пго 1.21», «кпз», «взятка», «обыск авто», «допрос»…',
  fav: 'Поиск по избранному…',
  case: 'Начни вводить — поиск откроется во вкладке «Законы»…',
};
function setTab(tab) {
  if (st.tab === tab) return;
  st.tab = tab; st.sel = st.q.trim() ? 0 : -1;
  qEl.placeholder = PLACEHOLDERS[tab] || PLACEHOLDERS.laws;
  render();
  if (st.q.trim() && (tab === 'laws' || tab === 'rules')) autoOpenFirst();
  listEl.scrollTop = 0;
}
function toggleFav(it) {
  if (!it) return;
  if (st.favs.has(it.key)) { st.favs.delete(it.key); toast('Убрано из избранного'); }
  else { st.favs.add(it.key); toast('Добавлено в избранное', 'ok'); }
  store.set('favs', [...st.favs]);
  renderCounts(); renderDetail();
  if (st.tab === 'fav') renderList();
}
function toggleCase(it, part) {
  if (!it) return;
  const k = st.case.findIndex((c) => c.key === it.key);
  if (k >= 0) { st.case.splice(k, 1); toast('Убрано из дела'); }
  else { st.case.push({ key: it.key, part: part || null }); toast(`В деле: ${refText(it, part)}`, 'ok'); }
  store.set('case', st.case);
  renderCounts(); renderDetail();
  if (st.tab === 'case') renderList();
}
function currentItem() {
  if (st.open) return st.open;
  const r = st.rows[st.sel];
  return r && r.type === 'item' ? r.item : null;
}
function step(delta) {
  const it = st.open; if (!it) return;
  const flat = docFlat(it.docId);
  const n = flat[flat.indexOf(it) + delta];
  if (n) { st.openPart = null; openItem(n); }
}
const isWide = () => app.classList.contains('wide');
function focusSearch(selectAll = true) { qEl.focus(); if (selectAll) qEl.select(); }

// ================= события =================
qEl.addEventListener('input', () => {
  st.q = qEl.value;
  st.sel = st.q.trim() ? 0 : -1;
  // в «Деле» поиска нет — ввод сразу ведёт в «Законы», а не в пустоту
  if (st.tab === 'case' && st.q.trim()) setTab('laws');
  // узкое окно: статья закрывает список — при новом запросе возвращаемся к результатам
  if (!isWide() && hasDetail()) { st.open = null; st.openPart = null; st.memo = null; st.memoBack = null; renderDetail(); }
  // первую строку открываем в том же кадре сразу после перерисовки списка — иначе при вставке
  // целой фразы мог открыться результат прошлого запроса
  // новый запрос — список с начала (раньше оставалась прокрутка от прошлых результатов)
  scheduleList(() => { listEl.scrollTop = 0; if (st.q.trim()) autoOpenFirst(); });
});
function autoOpenFirst() {
  // предупреждения о правилах идут первыми, но открывать сразу нужно саму статью / памятку
  const r0 = st.rows.find((r) => !r.aux) || st.rows[0];
  if (!isWide() || !r0) return;
  if (r0.type === 'item') openItem(r0.item, null, false, true);
  else if (r0.type === 'memo') {
    const key = (x) => (x || []).map((it) => it.key).join();
    if (!st.memo || st.memo.id !== r0.memo.id || key(st.memo.ctx) !== key(r0.ctx)) openMemo(r0.memo, r0.ctx);
  }
}
$('#btnClear').onclick = () => { qEl.value = st.q = ''; st.sel = -1; renderList(); focusSearch(); };

$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setTab(b.dataset.tab); });
chipsEl.addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (c) setDocFilter(c.dataset.doc); });
chipsEl.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { chipsEl.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });

listEl.addEventListener('click', (e) => {
  const cm = e.target.closest('[data-cm]');
  if (cm) { setCaseMod(cm.dataset.cm); return; }
  const fc = e.target.closest('[data-fac]');
  if (fc) { setFaction(fc.dataset.fac); return; }
  const rm = e.target.closest('[data-rm]');
  if (rm) {
    const r = st.rows[+rm.dataset.rm];
    if (st.tab === 'fav') toggleFav(r.item); else toggleCase(r.item);
    return;
  }
  const act = e.target.closest('[data-act]');
  if (act) {
    const a = act.dataset.act;
    if (a === 'case-copy') copy(caseLine(), 'строка дела');
    if (a === 'case-full') {
      const items = caseItems();
      const tot = caseTotals(items).text;
      copy(items.map((c) => `${caseRef(c)} — ${titleOf(c.item).slice(0, 90)}${c.item.penalty ? ' | ' + c.item.penalty : ''}`).join('\n') + (tot ? '\nИтого: ' + tot : ''), 'дело с наказаниями');
    }
    if (a === 'clear-doc') setDocFilter(null);
    if (a === 'journal') openJournal();
    if (a === 'rp') openRp();
    if (a === 'quiz') openQuiz();
    if (a === 'changes') openChanges();
    if (a === 'memo-view') { S.memoView = act.dataset.v; saveS(); renderList(); }
    if (a === 'app-update') installAppUpdate();
    if (a === 'app-skip') { S.skipVer = upd.info ? upd.info.version : ''; saveS(); renderList(); }
    if (a === 'changes-hide') { markChangesSeen(); renderList(); }
    if (a === 'proc-detain') { proc.start('detain'); renderList(); }
    if (a === 'an-open') { const x = st.byKey.get(act.dataset.key); if (x) openItem(x, act.dataset.part || null); }
    if (a === 'an-case') { const x = st.byKey.get(act.dataset.key); if (x) { toggleCase(x); renderList(); } }
    if (a === 'an-case-all') {
      const xs = act.dataset.keys.split('|').map((k) => st.byKey.get(k)).filter(Boolean);
      const add = xs.filter((x) => !st.case.some((c) => c.key === x.key));
      if (add.length) { for (const x of add) st.case.push({ key: x.key, part: null }); store.set('case', st.case); renderCounts(); renderDetail(); toast(`В деле: +${add.length}`, 'ok'); }
      else toast('Уже в деле');
      renderList();
    }
    if (a === 'an-copy' && st.anText) copy(st.anText, 'разбор');
    if (a === 'case-clear') { st.case = []; st.caseMods = {}; store.set('case', st.case); store.set('casemods', st.caseMods); renderCounts(); renderList(); renderDetail(); }
    return;
  }
  const mc = e.target.closest('[data-memo]');
  if (mc) { const m = MEMOS.find((x) => x.id === mc.dataset.memo); if (m) openMemo(m); return; }
  const row = e.target.closest('[data-i]');
  if (row && !e.target.closest('summary')) activate(+row.dataset.i);
});
listEl.addEventListener('contextmenu', (e) => {
  const row = e.target.closest('.row[data-i]');
  e.preventDefault();
  if (!row) return;
  const r = st.rows[+row.dataset.i];
  if (r && r.item) copy(refText(r.item, r.part), refText(r.item, r.part));
});

detailEl.addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]');
  if (!act) return;
  const a = act.dataset.act;
  if (a === 'pin') { invoke('overlay_ghost'); if (!T) document.body.classList.toggle('ghost'); return; }
  if (a === 'back') { closeDetail(); focusSearch(false); return; }
  if (a === 'proc-detain') { if (proc.active()) { if (T) proc.start('detain'); else toast('Процесс уже идёт — панель сверху'); } else proc.start('detain'); return; }
  if (a === 'proc-arrest') { proc.toArrest(); return; }
  if (a === 'cs-open') { const x = st.byKey.get(act.dataset.key); if (x) openItem(x, act.dataset.part || null); return; }
  if (a === 'cs-memo') { const m = MEMOS.find((x) => x.id === act.dataset.id); if (m) openMemo(m); return; }
  if (st.memo) {
    if (a === 'copy-quote') { const b = st.memo.blocks[+act.dataset.b]; if (b) copy(b.text, b.title); }
    if (a === 'ctx-case') { const it = st.byKey.get(act.dataset.key); if (it) toggleCase(it); }
    if (a === 'open-ref') { e.preventDefault(); const it = st.byKey.get(act.dataset.key); if (it) openItem(it, (act.dataset.part || '').replace(/^ч\.\s*/, '') || null, true); }
    return;
  }
  if (!st.open) return;
  const it = st.open;
  const partEl = act.closest('[data-part]');
  const part = partEl ? it.parts[+partEl.dataset.part] : null;
  switch (act.dataset.act) {
    case 'back': closeDetail(); focusSearch(false); break;
    case 'prev': step(-1); break;
    case 'next': step(1); break;
    case 'copy-ref': copy(refText(it), refText(it)); break;
    case 'copy-full': copy(fullText(it), 'полный текст'); break;
    case 'fav': toggleFav(it); break;
    case 'case': toggleCase(it); break;
    case 'copy-part': copy(refText(it, part.n), refText(it, part.n)); break;
    case 'copy-part-text': copy(`${refText(it, part.n)}: ${part.t}`, 'текст части'); break;
  }
});
detailEl.addEventListener('contextmenu', (e) => {
  if (!st.open) return;
  if (String(window.getSelection())) return; // даём скопировать выделение стандартно
  e.preventDefault();
  const partEl = e.target.closest('[data-part]');
  const part = partEl ? st.open.parts[+partEl.dataset.part] : null;
  const ref = refText(st.open, part && part.n);
  copy(ref, ref);
});

document.addEventListener('keydown', (e) => {
  const modal = document.querySelector('.modal:not([hidden])');
  if (modal) {
    if (modal.id === 'tool' && toolKey && document.activeElement.tagName !== 'TEXTAREA' && toolKey(e)) return;
    if (e.key === 'Escape' && !document.activeElement.classList.contains('hk')) closeModals();
    return;
  }
  const inSearch = document.activeElement === qEl;
  const k = e.key;
  const ctrl = e.ctrlKey || e.metaKey;

  // в приложении Ctrl+1/2 ловит глобальная клавиша Rust; здесь — для превью в браузере
  if (!T && ctrl && !e.altKey && (e.code === 'Digit1' || e.code === 'Digit2')) { e.preventDefault(); if (e.code === 'Digit1') proc.detainKey(); else proc.arrestKey(); return; }
  if (e.altKey && !ctrl && /^Digit[1-4]$/.test(e.code)) { e.preventDefault(); setTab(['laws', 'rules', 'fav', 'case'][+e.code.slice(5) - 1]); return; }
  if (ctrl && (k === 'f' || k === 'l' || k === 'а' || k === 'д')) { e.preventDefault(); focusSearch(); return; }
  if (k === 'ArrowDown' || k === 'ArrowUp') {
    e.preventDefault();
    if (!st.rows.length) return;
    const tileCols = st.rows[0].type === 'doc' && !st.q ? colsOfGrid() : 1;
    let i = st.sel < 0 ? 0 : st.sel + (k === 'ArrowDown' ? tileCols : -tileCols);
    setSel(i);
    return;
  }
  if ((k === 'ArrowLeft' || k === 'ArrowRight') && e.altKey) { e.preventDefault(); step(k === 'ArrowLeft' ? -1 : 1); return; }
  if ((k === 'ArrowLeft' || k === 'ArrowRight') && !inSearch && st.rows[0]?.type === 'doc' && !st.q) {
    e.preventDefault(); setSel((st.sel < 0 ? 0 : st.sel) + (k === 'ArrowLeft' ? -1 : 1)); return;
  }
  if (k === 'Enter') {
    e.preventDefault();
    if (ctrl) { toggleCase(currentItem()); return; }
    if (st.res && st.res.mode === 'doc' && st.q.trim() && st.idx.docs.get(st.res.doc)?.kind === kindOfTab()) { setDocFilter(st.res.doc); return; }
    if (st.sel < 0 && st.rows.length) st.sel = 0;
    activate(st.sel);
    return;
  }
  if (ctrl && (k === 'c' || k === 'C' || k === 'с' || k === 'С')) {
    if (String(window.getSelection()) || (inSearch && qEl.selectionStart !== qEl.selectionEnd)) return;
    if (st.memo) { // в памятке Ctrl+C копирует цитату (Миранду)
      const q = st.memo.blocks.find((b) => b.kind === 'quote');
      if (q) { e.preventDefault(); copy(q.text, q.title); }
      return;
    }
    const it = currentItem();
    if (!it) return;
    e.preventDefault();
    if (e.shiftKey) copy(fullText(it), 'полный текст');
    else { const ref = refText(it, st.open === it ? null : st.rows[st.sel]?.part); copy(ref, ref); }
    return;
  }
  if (ctrl && (k === 'd' || k === 'в')) { e.preventDefault(); toggleFav(currentItem()); return; }
  if (k === 'Escape') {
    e.preventDefault();
    if (hasDetail() && (!isWide() || st.memoBack)) { closeDetail(); focusSearch(false); return; }
    if (st.q) { qEl.value = st.q = ''; st.sel = -1; renderList(); if (isWide()) closeDetail(); focusSearch(); return; }
    if (st.doc[st.tab]) { setDocFilter(null); return; }
    if (hasDetail()) { closeDetail(); return; }
    invoke('overlay_hide');
    return;
  }
  if (k === 'F1') { e.preventDefault(); openModal('#help'); return; }
  // любой печатный символ — сразу в поиск
  if (!inSearch && k.length === 1 && !ctrl && !e.altKey) {
    if (hasDetail() && !isWide()) { st.memoBack = null; closeDetail(); }
    qEl.focus();
  }
});

function colsOfGrid() {
  const tiles = listEl.querySelectorAll('.tile');
  if (tiles.length < 2) return 1;
  const top = tiles[0].offsetTop;
  let n = 0;
  for (const t of tiles) { if (t.offsetTop !== top) break; n++; }
  return n || 1;
}

// ================= оверлей / окно =================
$('#btnHide').onclick = () => invoke('overlay_hide');
$('#btnGhost').onclick = () => invoke('overlay_ghost');
$('#btnPin').onclick = async () => {
  S.pinned = !S.pinned; saveS();
  $('#btnPin').classList.toggle('on', S.pinned);
  await invoke('set_pinned', { on: S.pinned });
  toast(S.pinned ? 'Поверх всех окон' : 'Обычное окно');
};
$('#grip').addEventListener('mousedown', (e) => { e.preventDefault(); win && win.startResizeDragging('SouthEast'); });

listen('overlay-shown', () => { if (!document.querySelector('.modal:not([hidden])')) focusSearch(); });
// Ctrl+1 / Ctrl+2 из игры (глобальные клавиши Rust): задержание / арест, повторно — следующий шаг
listen('ghost', (e) => {
  st.ghost = !!e.payload;
  document.body.classList.toggle('ghost', st.ghost);
});

const ro = new ResizeObserver(() => {
  const wide = app.clientWidth >= 820;
  if (wide !== app.classList.contains('wide')) {
    app.classList.toggle('wide', wide);
    renderDetail();
  }
});
ro.observe(app);

// ================= настройки =================
function renderBrand() {
  const fac = factionOf(S.faction);
  $('#brandSub').textContent = `${fac ? fac.short + ' · ' : ''}Server ${SERVERS[S.server].toUpperCase()} · Majestic RP`;
  document.title = `Majestic Helper — ${fac ? fac.short + ' · ' : ''}Server ${SERVERS[S.server].toUpperCase()}`;
}
/** Подпись под названием открывает профиль (фракция и сервер) в настройках. */
function openProfile() {
  openModal('#settings');
  const g = $('#sgProfile');
  $('#settings .sheet-body').scrollTop = 0;
  g.classList.remove('flash'); void g.offsetWidth; g.classList.add('flash');
  $('#setFaction').focus({ preventScroll: true });
}
$('#brandSub').onclick = openProfile;
/** Смена сервера: своя база законов, открытая статья и поиск сбрасываются. */
async function setServer(id) {
  if (!SERVERS[id] || id === S.server) return;
  S.server = id; saveS(); renderBrand();
  st.open = null; st.q = qEl.value = ''; st.doc = { laws: null, rules: null };
  setStatus('Загрузка базы…');
  statusExtra = ''; replaceAsked = null;
  await loadDb();
  render(); renderDbInfo();
  if ($('#setServer')) $('#setServer').value = S.server;
  toast(`Сервер: ${SERVERS[S.server]}`, 'ok');
}
/** Профиль фракции: памятки на главной, порядок кодексов, отыгровки и тренажёр. */
function setFaction(id) {
  S.faction = id || '';
  saveS(); renderBrand();
  const f = factionOf(S.faction);
  toast(f ? `Профиль: ${f.name}` : 'Без профиля — все памятки', 'ok');
  if ($('#setFaction')) $('#setFaction').value = S.faction;
  renderChips(); renderList();
}
function applyLook() {
  const r = document.documentElement.style;
  r.setProperty('--alpha', S.opacity);
  r.setProperty('--ghost-alpha', S.ghostOpacity);
  r.setProperty('--fs', S.font + 'px');
  $('#vOpacity').textContent = Math.round(S.opacity * 100) + '%';
  $('#vGhost').textContent = Math.round(S.ghostOpacity * 100) + '%';
  $('#vFont').textContent = S.font + 'px';
  $('#ghostKey').textContent = S.hkGhost;
  $('#helpToggle').textContent = S.hkToggle;
  $('#helpGhost').textContent = S.hkGhost;
  $('#helpDetain').textContent = S.hkDetain;
  $('#helpArrest').textContent = S.hkArrest;
  $('#btnGhost').title = `Режим призрака — окно остаётся, клики идут в игру (${S.hkGhost})`;
  $('#btnHide').title = `Скрыть (Esc / ${S.hkToggle})`;
  $('#btnPin').classList.toggle('on', S.pinned);
}
function renderDbInfo() {
  $('#dbInfo').textContent = `${SERVERS[S.server]} · ${st.custom[S.server] ? 'импорт с форума' : 'Protocol-Data'} от ${fmtDate(st.meta[S.server] || BUNDLED_UPDATED)}` +
    (S.lastCheck ? ` · проверено ${new Date(S.lastCheck).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}` : '');
}
function openModal(sel) {
  if (sel === '#settings') {
    $('#setServer').innerHTML = Object.entries(SERVERS).map(([id, n]) => `<option value="${id}" ${id === S.server ? 'selected' : ''}>${n}</option>`).join('');
    $('#setOpacity').value = S.opacity; $('#setGhostOpacity').value = S.ghostOpacity; $('#setFont').value = S.font;
    $('#setRef').value = S.ref; $('#setAuto').checked = S.auto; $('#setAutoApp').checked = S.autoApp !== false; renderAppVer();
    $('#setHkToggle').value = S.hkToggle; $('#setHkGhost').value = S.hkGhost; $('#setHkDetain').value = S.hkDetain; $('#setHkArrest').value = S.hkArrest;
    $('#setFaction').innerHTML = `<option value="">Без профиля</option>` + FACTIONS.map((f) => `<option value="${f.id}" ${f.id === S.faction ? 'selected' : ''}>${esc(f.name)}</option>`).join('');
    $('#setFaction').value = S.faction || '';
    $('#setProcPractice').checked = S.procPractice !== false; $('#setProcDetain').value = S.procDetain || ''; $('#setProcArrest').value = S.procArrest || '';
    renderDbInfo();
  }
  $(sel).hidden = false;
}
function closeModals() {
  document.querySelectorAll('.modal').forEach((m) => (m.hidden = true));
  focusSearch(false);
}
$('#btnSettings').onclick = () => openModal('#settings');
$('#btnHelp').onclick = () => openModal('#help');
document.querySelectorAll('.modal').forEach((m) => m.addEventListener('mousedown', (e) => {
  if (e.target === m || e.target.closest('[data-close]')) closeModals();
}));
$('#setOpacity').oninput = (e) => { S.opacity = +e.target.value; applyLook(); saveS(); };
$('#setGhostOpacity').oninput = (e) => { S.ghostOpacity = +e.target.value; applyLook(); saveS(); };
$('#setFont').oninput = (e) => { S.font = +e.target.value; applyLook(); saveS(); };
$('#setRef').onchange = (e) => { S.ref = e.target.value; saveS(); renderDetail(); if (st.tab === 'case') renderList(); };
$('#setAuto').onchange = (e) => { S.auto = e.target.checked; saveS(); };
$('#setAutoApp').onchange = (e) => { S.autoApp = e.target.checked; saveS(); };
$('#btnAppUpdate').onclick = () => checkAppUpdate(true);
$('#setFaction').onchange = (e) => setFaction(e.target.value);
$('#setProcPractice').onchange = (e) => { S.procPractice = e.target.checked; saveS(); procSpecChanged(); };
$('#setProcDetain').oninput = (e) => { S.procDetain = e.target.value; saveS(); procSpecChanged(); };
$('#setProcArrest').oninput = (e) => { S.procArrest = e.target.value; saveS(); procSpecChanged(); };
$('#btnUpdate').onclick = () => checkUpdates(true);

// импорт базы, собранной парсером форума (parser/helper-forum-parser.user.js)
$('#importFile').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!validDb(data)) throw new Error('в файле нет документов');
    // сохраняем привычные id/цвета кодексов, чтобы избранное и «Дело» не потерялись
    const byTitle = new Map([...st.idx.docs.values()].filter((d) => d.kind === 'law').map((d) => [norm(d.title).replace(/[^а-яa-z0-9]/g, ''), d]));
    const merged = {};
    for (const doc of Object.values(data)) {
      const old = byTitle.get(norm(doc.title || '').replace(/[^а-яa-z0-9]/g, ''));
      const id = old && !merged[old.id] ? old.id : doc.id;
      merged[id] = old ? { ...doc, id, short: old.short, icon: old.icon, color: old.color } : doc;
    }
    let n = 0;
    for (const d of Object.values(merged)) for (const p of d.parts || []) for (const c of p.chapters || []) n += (c.articles || []).length;
    await invoke('write_cache', { name: S.server + '.json', data: JSON.stringify(merged) });
    st.meta[S.server] = new Date().toISOString();
    store.set('dbmeta', st.meta);
    st.custom[S.server] = true; store.set('dbcustom', st.custom);
    statusExtra = ''; replaceAsked = null;
    const rules = await readCacheJson('rules.json') || await fetchJson('data/rules.json');
    st.idx = new LawIndex().build([{ kind: 'law', data: merged }, { kind: 'rule', data: rules }]); st.idx.server = S.server;
    st.byKey = new Map(st.idx.items.map((it) => [it.key, it]));
    await trackChanges('импорт с форума');
    st.open = null;
    updateStatus(); render(); renderDbInfo();
    toast(`Импортировано: ${Object.keys(merged).length} документов, ${n} статей`, 'ok');
  } catch (err) {
    toast('Импорт не удался: ' + err.message, 'err');
  }
};
$('#btnQuit').onclick = () => invoke('app_quit');

// ---------- перенос на другой ПК: настройки, избранное, «Дело», журнал задержаний, тренажёр ----------
const EXPORT_KEYS = ['settings', 'favs', 'recent', 'case', 'casemods', 'proclog', 'quiz', 'exams'];
async function exportData() {
  const data = {};
  for (const k of EXPORT_KEYS) { const v = store.get(k, null); if (v != null) data[k] = v; }
  const d = new Date();
  const name = `helper-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
  const text = JSON.stringify({ app: 'helper', v: 1, at: d.toISOString(), data }, null, 1);
  if (T) {
    try { const p = await invoke('export_file', { name, data: text }); toast('Сохранено: ' + p, 'ok', 6000); }
    catch (e) { toast('Не удалось сохранить: ' + e, 'err'); }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Файл сохранён в «Загрузки»', 'ok');
}
/** Импорт сливает данные, а не затирает: журнал и экзамены объединяются, у тренажёра берётся статистика с большим числом ответов. */
function mergeImport(data) {
  const n = { journal: 0 };
  if (data.settings) Object.assign(S, data.settings, { lastCheck: S.lastCheck }), saveS();
  if (data.favs) store.set('favs', [...new Set([...store.get('favs', []), ...data.favs])]);
  if (data.recent && !store.get('recent', []).length) store.set('recent', data.recent);
  if (data.case && !store.get('case', []).length) { store.set('case', data.case); store.set('casemods', data.casemods || {}); }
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
$('#btnExport').onclick = exportData;
$('#backupFile').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const j = JSON.parse(await file.text());
    if (!j || j.app !== 'helper' || !j.data) throw new Error('это не файл переноса Majestic Helper');
    const n = mergeImport(j.data);
    toast(`Перенесено${n.journal ? `: записей журнала — ${n.journal}` : ''}. Перезапускаю…`, 'ok', 2500);
    setTimeout(() => location.reload(), 1200); // применить настройки и горячие клавиши
  } catch (err) {
    toast('Импорт не удался: ' + err.message, 'err');
  }
};
$('#setServer').onchange = (e) => setServer(e.target.value);
$('#list').addEventListener('change', (e) => { if (e.target.id === 'facServer') setServer(e.target.value); });

// запись горячих клавиш
const CODE_NAMES = { Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/' };
function accelFromEvent(e) {
  const c = e.code;
  if (/^(Control|Alt|Shift|Meta|OS)/.test(c)) return null;
  let key;
  if (/^Key[A-Z]$/.test(c)) key = c.slice(3);
  else if (/^Digit\d$/.test(c)) key = c.slice(5);
  else if (/^F\d{1,2}$/.test(c) || /^Numpad/.test(c) || ['Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown', 'Pause', 'ScrollLock', 'Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c)) key = c;
  else if (CODE_NAMES[c]) key = c;
  else return null;
  const mods = [];
  if (e.ctrlKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push('Super');
  if (!mods.length && !/^(F\d{1,2}|Insert|Pause|ScrollLock|Home|End|PageUp|PageDown|Delete|Numpad.*)$/.test(key)) return 'NEEDMOD';
  return [...mods, key].join('+');
}
for (const [id, prop] of [['#setHkToggle', 'hkToggle'], ['#setHkGhost', 'hkGhost'], ['#setHkDetain', 'hkDetain'], ['#setHkArrest', 'hkArrest']]) {
  const el = $(id);
  el.addEventListener('focus', () => { el.classList.add('rec'); el.value = 'Нажми клавиши…'; invoke('pause_hotkeys'); });
  let applied = false; // новая комбинация уже зарегистрирована — на blur повторять не нужно
  el.addEventListener('blur', () => {
    el.classList.remove('rec'); el.value = S[prop];
    if (!applied) registerHotkeys(true); // запись отменена или не удалась — возвращаем прежние клавиши
    applied = false;
  });
  el.addEventListener('keydown', async (e) => {
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { el.blur(); return; }
    const acc = accelFromEvent(e);
    if (!acc) return;
    if (acc === 'NEEDMOD') { el.value = 'Добавь Ctrl/Alt/Shift'; return; }
    const prev = S[prop];
    S[prop] = acc;
    applied = await registerHotkeys(false);
    if (!applied) S[prop] = prev; // вторая клавиша остаётся как была
    else { saveS(); applyLook(); toast(`Назначено: ${acc}`, 'ok'); }
    el.blur();
  });
}
/**
 * Регистрирует клавиши из настроек. При неудаче Rust сам включает Alt+Q / Alt+W;
 * fallback=true — принять это и в настройках (сохранённые клавиши заняты другой программой).
 */
async function registerHotkeys(fallback) {
  if (!T) return true;
  try {
    await invoke('set_hotkeys', { toggle: S.hkToggle, ghost: S.hkGhost, detain: S.hkDetain, arrest: S.hkArrest });
    return true;
  } catch (err) {
    toast(String(err), 'err', 3500);
    if (fallback) { S.hkToggle = 'Alt+Q'; S.hkGhost = 'Alt+W'; S.hkDetain = 'Ctrl+1'; S.hkArrest = 'Ctrl+2'; saveS(); applyLook(); }
    return false;
  }
}

// ================= старт =================
(async function init() {
  applyLook();
  if (!S.pinned) invoke('set_pinned', { on: false });
  render();
  try {
    await loadDb();
  } catch (e) {
    listEl.innerHTML = `<div class="empty"><b>Не удалось загрузить базу</b>${esc(e.message)}</div>`;
    return;
  }
  render();
  focusSearch();
  if (S.hkToggle !== 'Alt+Q' || S.hkGhost !== 'Alt+W' || S.hkDetain !== 'Ctrl+1' || S.hkArrest !== 'Ctrl+2') registerHotkeys(true);
  if (S.auto && Date.now() - (S.lastCheck || 0) > 3 * 3600e3) setTimeout(() => checkUpdates(false), 4000);
  if (T && S.autoApp !== false) setTimeout(() => checkAppUpdate(false), 8000);
  if (!store.get('welcomed', false)) {
    store.set('welcomed', true);
    setTimeout(() => toast(`${S.hkToggle} — показать/скрыть, ${S.hkGhost} — режим призрака`), 600);
  }
})();

// не даём WebView открывать своё контекстное меню и перетаскивать файлы
document.addEventListener('contextmenu', (e) => { if (!e.target.closest('input, .p-t, .d-title, .line')) e.preventDefault(); });
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => e.preventDefault());
