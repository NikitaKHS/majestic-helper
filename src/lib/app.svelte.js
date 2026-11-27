// Состояние основного окна и все действия пользователя. Компоненты читают состояние и вызывают методы —
// логики в разметке нет. Ключи localStorage совпадают с прежними версиями.

import { tick } from 'svelte';
import { buildMemo, factionOf, MEMOS } from './logic/memos.js';
import { norm } from './logic/search.js';
import { CHANGES_DAYS } from './logic/changes.js';
import { buildList, kindOfTab } from './list-model.js';
import { docFlat } from './law.js';
import { applyCaseMod, caseItems, caseRef, caseTotals } from './case.js';
import { refText, fullText, titleOf, fmtDate, plural, SERVERS } from './format.js';
import { procSpec } from './proc/spec.js';
import { ProcEngine } from './proc/engine.svelte.js';
import { store, loadSettings } from './storage.js';
import { invoke, isTauri, listen, appVersion } from './env.js';
import { toast } from './toast.svelte.js';
import { copy } from './clipboard.js';
import { loadDb, fetchRemoteUpdate, buildIndex, trackChanges, validDb, mergeForumDb, readCacheJson, fetchJson, writeCache, BUNDLED_UPDATED } from './db.js';
import { DEFAULT_HOTKEYS } from './hotkeys.js';
import { QuizSession } from './quiz.svelte.js';

export const PLACEHOLDERS = {
  laws: '«ук 12.8», «угон», «арестовал 10.5 в кпз», «задержал сотрудника lspd»…',
  rules: '«пго 1.21», «кпз», «взятка», «обыск авто», «допрос»…',
  fav: 'Поиск по избранному…',
  case: 'Начни вводить — поиск откроется во вкладке «Законы»…',
};
export const TABS = ['laws', 'rules', 'fav', 'case'];

export class AppState {
  // ---------- настройки и данные пользователя ----------
  settings = $state(loadSettings());
  favs = $state(store.get('favs', []));
  caseList = $state(store.get('case', []));
  caseMods = $state(store.get('casemods', {}));
  recent = $state([]);

  // ---------- база ----------
  idx = $state.raw(null);
  meta = store.get('dbmeta', {});
  custom = store.get('dbcustom', {}); // server → true: база импортирована с форума
  changes = $state.raw(null);
  loadError = $state('');
  statusExtra = $state('');
  checking = $state(false); // идёт проверка обновления базы
  lastCheck = $state(0);
  #replaceAsked = null;

  // ---------- экран ----------
  tab = $state('laws');
  docF = $state({ laws: null, rules: null });
  q = $state('');
  sel = $state(-1);
  open = $state.raw(null);
  openPart = $state(null);
  memo = $state.raw(null);
  memoBack = $state.raw(null);
  wide = $state(false);
  ghost = $state(false);
  /** 'settings' | 'help' | 'tool' | null */
  modal = $state(null);
  /** { kind: 'journal'|'rp'|'quiz'|'changes', title } */
  tool = $state(null);
  journalCount = $state(0);
  upd = $state({ info: null, busy: false, pct: 0, version: '' });
  /** Где фокусировать профиль при открытии настроек */
  flashProfile = $state(0);

  // ссылки на DOM (ставят компоненты)
  searchEl = null;
  listEl = null;

  // ---------- производные ----------
  faction = $derived(factionOf(this.settings.faction));
  favSet = $derived(new Set(this.favs));
  caseKeys = $derived(new Set(this.caseList.map((c) => c.key)));
  list = $derived(buildList({
    idx: this.idx, tab: this.tab, q: this.q, docF: this.docF[this.tab], faction: this.settings.faction,
    recent: this.recent, favs: this.favs, caseList: this.caseList, refMode: this.settings.ref,
  }));
  rows = $derived(this.list.rows);
  res = $derived(this.list.res);
  spec = $derived(this.idx ? procSpec(this.idx, { practice: this.settings.procPractice, detain: this.settings.procDetain, arrest: this.settings.procArrest }) : null);
  changesRec = $derived(this.changes && Date.now() - this.changes.at < CHANGES_DAYS * 864e5 ? this.changes : null);
  hasDetail = $derived(!!(this.open || this.memo));
  status = $derived.by(() => {
    if (this.loadError) return 'База не загружена';
    if (!this.idx) return 'Загрузка базы…';
    const n = this.idx.items.filter((i) => i.kind === 'law').length;
    return `${n.toLocaleString('ru-RU')} ${plural(n, 'статья', 'статьи', 'статей')} · база от ${fmtDate(this.meta[this.settings.server] || BUNDLED_UPDATED)}${this.statusExtra}`;
  });
  dbInfo = $derived.by(() => {
    const s = this.settings.server;
    void this.idx; // пересчитать после загрузки/обновления
    return `${SERVERS[s]} · ${this.custom[s] ? 'импорт с форума' : 'Protocol-Data'} от ${fmtDate(this.meta[s] || BUNDLED_UPDATED)}` +
      (this.lastCheck ? ` · проверено ${new Date(this.lastCheck).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}` : '');
  });

  // ---------- процесс задержания ----------
  // В приложении чек-лист живёт в своём окне справа (Rust: proc_cmd) — основное окно его не рисует.
  // В браузере окон нет — панель встраивается сверху.
  procOn = $state(!!store.get('proc', null));
  engine = isTauri() ? null : new ProcEngine({
    spec: () => this.spec,
    toast,
    onChange: (on) => this.syncProc(on),
  });

  /** Тренажёр живёт всё время работы окна: идущий экзамен переживает закрытие окна инструмента. */
  quiz = new QuizSession({ idx: () => this.idx, spec: () => this.spec, faction: () => this.faction });

  constructor() {
    this.lastCheck = this.settings.lastCheck || 0;
    this.journalCount = store.get('proclog', []).length;
  }

  // =============== процесс ===============
  procStart(stage = 'detain') {
    if (this.engine) {
      if (this.engine.active) {
        if (stage === 'arrest') this.engine.toArrest();
        else toast('Процесс уже идёт — панель сверху');
      } else this.engine.start(stage);
    } else invoke('proc_cmd', { kind: 'show-' + stage });
  }
  /** Процесс начался или завершился (здесь или в окне чек-листа): завершённый уже лежит в журнале. */
  syncProc(on) {
    this.procOn = on;
    if (!on) this.journalCount = store.get('proclog', []).length;
  }
  procKey(kind) {
    if (this.engine) kind === 'detain' ? this.engine.detainKey() : this.engine.arrestKey();
    else invoke('proc_cmd', { kind });
  }

  // =============== база ===============
  recentKey() { return this.settings.server === 'orlando' ? 'recent' : 'recent.' + this.settings.server; }

  async load() {
    const server = this.settings.server;
    this.recent = store.get(this.recentKey(), []);
    this.loadError = '';
    try {
      const { idx, stale } = await loadDb({
        server, meta: this.meta, custom: this.custom,
        onStatus: () => (this.statusExtra = ` · скачиваю базу ${SERVERS[server]}…`),
      });
      this.statusExtra = '';
      this.changes = await trackChanges(idx, server, this.meta[server] || BUNDLED_UPDATED, stale ? 'новая версия программы' : '');
      this.idx = idx;
    } catch (e) {
      this.statusExtra = '';
      if (server !== 'orlando') {
        toast(`Не удалось скачать ${SERVERS[server]}: ${e.message}. Открываю Orlando.`, 'err');
        this.settings.server = 'orlando';
        return this.load();
      }
      this.loadError = e.message;
      throw e;
    }
  }

  async setServer(id) {
    if (!SERVERS[id] || id === this.settings.server) return;
    this.settings.server = id;
    this.open = null;
    this.memo = null;
    this.q = '';
    this.docF = { laws: null, rules: null };
    this.idx = null;
    this.statusExtra = '';
    this.#replaceAsked = null;
    await this.load().catch(() => {});
    toast(`Сервер: ${SERVERS[this.settings.server]}`, 'ok');
  }

  setFaction(id) {
    this.settings.faction = id || '';
    const f = factionOf(this.settings.faction);
    toast(f ? `Профиль: ${f.name}` : 'Без профиля — все памятки', 'ok');
  }

  /** Проверить обновление базы на Protocol-Data. manual — нажали «Проверить». */
  async checkUpdates(manual) {
    if (this.checking) return;
    this.checking = true;
    const server = this.settings.server;
    try {
      const cur = this.meta[server] || BUNDLED_UPDATED;
      // база импортирована с форума — молча не заменяем, только по повторному нажатию «Проверить»
      const custom = !!this.custom[server];
      let r = await fetchRemoteUpdate({ server, current: cur, force: !custom });
      this.settings.lastCheck = this.lastCheck = Date.now();
      if (!r) {
        if (manual) toast('База актуальна', 'ok');
        return;
      }
      if (custom && !(manual && this.#replaceAsked === r.updated)) {
        this.#replaceAsked = manual ? r.updated : null;
        this.statusExtra = ' · есть обновление Protocol-Data';
        if (manual) toast(`Есть база Protocol-Data от ${fmtDate(r.updated)}. Нажми «Проверить» ещё раз — она заменит импорт с форума`, '', 6000);
        return;
      }
      if (custom) r = await fetchRemoteUpdate({ server, current: cur, force: true });
      this.#replaceAsked = null;
      this.meta[server] = this.meta._rules = r.updated;
      store.set('dbmeta', this.meta);
      delete this.custom[server];
      store.set('dbcustom', this.custom);
      this.statusExtra = '';
      const idx = buildIndex(r.laws, r.rules, server);
      this.changes = await trackChanges(idx, server, r.updated, 'Protocol-Data');
      this.#swapIndex(idx);
      toast(`База обновлена до ${fmtDate(r.updated)}`, 'ok');
    } catch (e) {
      if (manual) toast('Обновление не удалось: ' + e.message, 'err');
    } finally {
      this.checking = false;
    }
  }

  /** Новая база: открытая статья и «назад к памятке» переводятся на новые объекты. */
  #swapIndex(idx) {
    const openKey = this.open && this.open.key;
    this.idx = idx;
    this.open = openKey ? idx.byKey.get(openKey) || null : null;
    if (this.memo) this.memo = { ...buildMemo(idx, MEMOS.find((m) => m.id === this.memo.id)), ctx: null };
  }

  /** Импорт базы, собранной парсером форума (parser/helper-forum-parser.user.js). */
  async importForum(text) {
    try {
      const data = JSON.parse(text);
      if (!validDb(data)) throw new Error('в файле нет документов');
      const server = this.settings.server;
      const { merged, docs, articles } = mergeForumDb(data, this.idx, norm);
      await writeCache(server + '.json', merged);
      this.meta[server] = new Date().toISOString();
      store.set('dbmeta', this.meta);
      this.custom[server] = true;
      store.set('dbcustom', this.custom);
      this.statusExtra = '';
      this.#replaceAsked = null;
      const rules = (await readCacheJson('rules.json')) || (await fetchJson('data/rules.json'));
      const idx = buildIndex(merged, rules, server);
      this.changes = await trackChanges(idx, server, this.meta[server], 'импорт с форума');
      this.open = null;
      this.#swapIndex(idx);
      toast(`Импортировано: ${docs} документов, ${articles} статей`, 'ok');
    } catch (err) {
      toast('Импорт не удался: ' + err.message, 'err');
    }
  }

  markChangesSeen() {
    if (!this.changes || this.changes.seen) return;
    this.changes = { ...this.changes, seen: true };
    store.set('dbchanges.' + this.settings.server, this.changes);
  }

  // =============== обновление программы (Rust: update_check / update_install) ===============
  async initAppUpdates() {
    if (!isTauri()) return;
    appVersion().then((v) => (this.upd.version = v)).catch(() => {});
    listen('update-progress', (e) => {
      const [got, total] = e.payload || [];
      this.upd.pct = total ? Math.min(100, Math.round((got / total) * 100)) : this.upd.pct;
    });
  }
  async checkAppUpdate(manual) {
    if (!isTauri()) {
      if (manual) toast('Обновление программы работает только в установленном Majestic Helper');
      return;
    }
    try {
      const r = await invoke('update_check');
      this.upd.info = r ? { version: r[0], current: r[1], notes: r[2] || '' } : null;
      if (manual) toast(this.upd.info ? `Есть версия ${this.upd.info.version}` : 'У тебя последняя версия', this.upd.info ? '' : 'ok');
      if (manual && this.upd.info) this.settings.skipVer = '';
    } catch (e) {
      if (manual) toast('Не удалось проверить обновление: ' + e, 'err');
    }
  }
  async installAppUpdate() {
    if (this.upd.busy || !this.upd.info) return;
    this.upd.busy = true;
    this.upd.pct = 0;
    try {
      await invoke('update_install'); // при успехе программа перезапустится сама
    } catch (e) {
      this.upd.busy = false;
      toast('Обновление не установилось: ' + e, 'err', 5000);
    }
  }
  skipAppUpdate() { this.settings.skipVer = this.upd.info ? this.upd.info.version : ''; }

  // =============== статьи и памятки ===============
  /** preview — статью показали сама собой (набор запроса, стрелки в широком окне): в «Недавние» не пишем. */
  openItem(it, part = null, fromMemo = false, preview = false) {
    this.memoBack = fromMemo ? this.memo || this.memoBack : null;
    this.memo = null;
    this.open = it;
    const r = this.res;
    this.openPart = part || (r && r.mode === 'ref' && r.ref.part && r.items[0] === it ? r.ref.part : null);
    if (!preview && this.recent[0] !== it.key) {
      this.recent = [it.key, ...this.recent.filter((k) => k !== it.key)].slice(0, 30);
      store.set(this.recentKey(), this.recent);
    }
  }
  openKey(key, part, fromMemo) {
    const it = this.idx && this.idx.byKey.get(key);
    if (it) this.openItem(it, part || null, fromMemo);
  }
  openMemo(memo, ctx) {
    this.memo = { ...buildMemo(this.idx, memo), ctx: ctx && ctx.length ? ctx : null };
    this.open = null;
    this.openPart = null;
    this.memoBack = null;
  }
  openMemoId(id) {
    const m = MEMOS.find((x) => x.id === id);
    if (m) this.openMemo(m);
  }
  closeDetail() {
    if (this.open && this.memoBack) {
      // из памятки открыли статью — возвращаемся к памятке
      this.memo = this.memoBack;
      this.memoBack = null;
      this.open = null;
      this.openPart = null;
      return;
    }
    this.open = null;
    this.openPart = null;
    this.memo = null;
    this.memoBack = null;
  }
  /** Открыть статью из другого места (инструменты, «Что изменилось»): переключить вкладку при необходимости. */
  reveal(it) {
    this.closeModal(false);
    const tab = it.kind === 'rule' ? 'rules' : 'laws';
    if (this.tab !== tab) this.setTab(tab);
    this.openItem(it);
  }
  step(delta) {
    const it = this.open;
    if (!it) return;
    const flat = docFlat(this.idx, it.docId);
    const n = flat[flat.indexOf(it) + delta];
    if (n) {
      this.openPart = null;
      this.openItem(n);
    }
  }
  currentItem() {
    if (this.open) return this.open;
    const r = this.rows[this.sel];
    return r && r.type === 'item' ? r.item : null;
  }

  // =============== список ===============
  async setSel(i, scroll = true) {
    if (!this.rows.length) return;
    i = Math.max(0, Math.min(this.rows.length - 1, i));
    this.sel = i;
    const r = this.rows[i];
    // в широком режиме сразу показываем выбранную статью
    if (this.wide && r && r.type === 'item') this.openItem(r.item, r.part, false, true);
    if (this.wide && r && r.type === 'memo') this.openMemo(r.memo, r.ctx);
    await tick();
    const el = this.listEl && this.listEl.querySelector(`[data-i="${i}"]`);
    if (el) {
      const det = el.closest('details');
      if (det && !det.open) det.open = true;
      if (scroll) el.scrollIntoView?.({ block: 'nearest' });
    }
  }
  activate(i) {
    const r = this.rows[i];
    if (!r) return;
    if (r.type === 'doc') return this.setDocFilter(r.docId);
    this.sel = i;
    if (r.type === 'memo') return this.openMemo(r.memo, r.ctx);
    this.openItem(r.item, r.part);
  }
  setDocFilter(docId) {
    this.docF[this.tab] = docId || null;
    if (this.res && this.res.mode === 'doc') this.q = '';
    this.sel = this.q.trim() ? 0 : -1;
    if (this.q.trim()) this.autoOpenFirst();
    this.scrollTop();
  }
  setTab(tab) {
    if (this.tab === tab) return;
    this.tab = tab;
    this.sel = this.q.trim() ? 0 : -1;
    if (this.q.trim() && (tab === 'laws' || tab === 'rules')) this.autoOpenFirst();
    this.scrollTop();
  }
  /** Новый текст поиска. */
  setQuery(v) {
    this.q = v;
    this.sel = v.trim() ? 0 : -1;
    // в «Деле» поиска нет — ввод сразу ведёт в «Законы»
    if (this.tab === 'case' && v.trim()) this.setTab('laws');
    // узкое окно: статья закрывает список — при новом запросе возвращаемся к результатам
    if (!this.wide && this.hasDetail) {
      this.open = null;
      this.openPart = null;
      this.memo = null;
      this.memoBack = null;
    }
    this.scrollTop();
    if (v.trim()) this.autoOpenFirst();
  }
  clearQuery() {
    this.q = '';
    this.sel = -1;
  }
  autoOpenFirst() {
    // предупреждения о правилах идут первыми, но открывать сразу нужно саму статью / памятку
    if (!this.wide) return;
    const r0 = this.rows.find((r) => !r.aux) || this.rows[0];
    if (!r0) return;
    if (r0.type === 'item') this.openItem(r0.item, null, false, true);
    else if (r0.type === 'memo') {
      const key = (x) => (x || []).map((it) => it.key).join();
      if (!this.memo || this.memo.id !== r0.memo.id || key(this.memo.ctx) !== key(r0.ctx)) this.openMemo(r0.memo, r0.ctx);
    }
  }
  scrollTop() {
    tick().then(() => this.listEl && (this.listEl.scrollTop = 0));
  }
  focusSearch(selectAll = true) {
    const el = this.searchEl;
    if (!el) return;
    el.focus();
    if (selectAll) el.select();
  }

  // =============== избранное и «Дело» ===============
  toggleFav(it) {
    if (!it) return;
    if (this.favSet.has(it.key)) {
      this.favs = this.favs.filter((k) => k !== it.key);
      toast('Убрано из избранного');
    } else {
      this.favs = [...this.favs, it.key];
      toast('Добавлено в избранное', 'ok');
    }
    store.set('favs', this.favs);
  }
  toggleCase(it, part = null) {
    if (!it) return;
    if (this.caseKeys.has(it.key)) {
      this.caseList = this.caseList.filter((c) => c.key !== it.key);
      toast('Убрано из дела');
    } else {
      this.caseList = [...this.caseList, { key: it.key, part: part || null }];
      toast(`В деле: ${refText(it, part, this.settings.ref)}`, 'ok');
    }
    store.set('case', this.caseList);
  }
  addAllToCase(keys) {
    const add = keys.filter((k) => !this.caseKeys.has(k) && this.idx.byKey.has(k));
    if (!add.length) return toast('Уже в деле');
    this.caseList = [...this.caseList, ...add.map((key) => ({ key, part: null }))];
    store.set('case', this.caseList);
    toast(`В деле: +${add.length}`, 'ok');
  }
  setCaseMod(spec) {
    const r = applyCaseMod(this.caseList, this.caseMods, spec);
    this.caseList = r.list;
    this.caseMods = r.mods;
    store.set('case', this.caseList);
    store.set('casemods', this.caseMods);
  }
  clearCase() {
    this.caseList = [];
    this.caseMods = {};
    store.set('case', []);
    store.set('casemods', {});
  }
  caseLine() {
    return caseItems(this.idx, this.caseList).map((c) => caseRef(this.idx, c, this.settings.ref)).join(', ');
  }
  caseFullText() {
    const items = caseItems(this.idx, this.caseList);
    const tot = caseTotals(this.idx, items, { mods: this.caseMods, mode: this.settings.ref }).text;
    return items.map((c) => `${caseRef(this.idx, c, this.settings.ref)} — ${titleOf(c.item).slice(0, 90)}${c.item.penalty ? ' | ' + c.item.penalty : ''}`).join('\n') + (tot ? '\nИтого: ' + tot : '');
  }

  // =============== копирование ===============
  ref(it, part) { return refText(it, part, this.settings.ref); }
  copyRef(it, part) {
    const r = this.ref(it, part);
    copy(r, r);
  }
  copyFull(it) { copy(fullText(it, this.settings.ref), 'полный текст'); }

  // =============== окна ===============
  openModal(name) { this.modal = name; }
  openTool(kind) {
    const titles = { journal: 'Журнал задержаний', rp: 'Отыгровки', quiz: 'Тренажёр', changes: 'Что изменилось' };
    if (kind === 'changes') this.markChangesSeen();
    if (kind === 'journal') this.journalCount = store.get('proclog', []).length;
    this.tool = { kind, title: titles[kind] };
    this.modal = 'tool';
  }
  closeModal(focus = true) {
    this.modal = null;
    if (this.tool && this.tool.kind === 'journal') this.journalCount = store.get('proclog', []).length;
    if (focus) this.focusSearch(false);
  }
  openProfile() {
    this.modal = 'settings';
    this.flashProfile++;
  }

  hide() { invoke('overlay_hide'); }
  toggleGhost() {
    invoke('overlay_ghost');
    if (!isTauri()) this.ghost = !this.ghost;
  }
  async togglePinned() {
    this.settings.pinned = !this.settings.pinned;
    await invoke('set_pinned', { on: this.settings.pinned });
    toast(this.settings.pinned ? 'Поверх всех окон' : 'Обычное окно');
  }

  /**
   * Регистрирует клавиши из настроек. При неудаче Rust сам включает Alt+Q / Alt+W;
   * fallback=true — принять это и в настройках (сохранённые клавиши заняты другой программой).
   */
  async registerHotkeys(fallback) {
    if (!isTauri()) return true;
    const s = this.settings;
    try {
      await invoke('set_hotkeys', { toggle: s.hkToggle, ghost: s.hkGhost, detain: s.hkDetain, arrest: s.hkArrest });
      return true;
    } catch (err) {
      toast(String(err), 'err', 3500);
      if (fallback) Object.assign(this.settings, DEFAULT_HOTKEYS);
      return false;
    }
  }
}

export const kindOf = kindOfTab;
