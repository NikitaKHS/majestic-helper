// Клавиатура основного окна. Глобальные клавиши (показать/скрыть, призрак, задержание из игры) ловит Rust;
// здесь — всё, что работает, пока окно в фокусе.

import { isTauri } from './env.js';
import { TABS } from './app.svelte.js';
import { copy } from './clipboard.js';

/** Сколько плиток кодексов в одной строке сетки — для стрелок вверх/вниз. */
function gridCols(listEl) {
  const tiles = listEl ? listEl.querySelectorAll('.tile') : [];
  if (tiles.length < 2) return 1;
  const top = tiles[0].offsetTop;
  let n = 0;
  for (const t of tiles) {
    if (t.offsetTop !== top) break;
    n++;
  }
  return n || 1;
}

const isCopy = (k) => k === 'c' || k === 'C' || k === 'с' || k === 'С';

/**
 * @param {import('./app.svelte.js').AppState} app
 * @param {KeyboardEvent} e
 */
export function handleKey(app, e) {
  if (app.modal) {
    // в окнах — только Esc (тренажёр ловит свои клавиши сам)
    if (e.key === 'Escape' && !document.activeElement?.classList.contains('hk')) {
      e.preventDefault();
      app.closeModal();
    }
    return;
  }
  const inSearch = document.activeElement === app.searchEl;
  const k = e.key;
  const ctrl = e.ctrlKey || e.metaKey;
  const homeGrid = app.rows[0]?.type === 'doc' && !app.q;

  // в приложении Ctrl+1/2 ловит глобальная клавиша Rust; здесь — для браузера
  if (!isTauri() && ctrl && !e.altKey && (e.code === 'Digit1' || e.code === 'Digit2')) {
    e.preventDefault();
    app.procKey(e.code === 'Digit1' ? 'detain' : 'arrest');
    return;
  }
  if (e.altKey && !ctrl && /^Digit[1-4]$/.test(e.code)) {
    e.preventDefault();
    app.setTab(TABS[+e.code.slice(5) - 1]);
    return;
  }
  if (ctrl && (k === 'f' || k === 'l' || k === 'а' || k === 'д')) {
    e.preventDefault();
    app.focusSearch();
    return;
  }
  if (k === 'ArrowDown' || k === 'ArrowUp') {
    e.preventDefault();
    if (!app.rows.length) return;
    const cols = homeGrid ? gridCols(app.listEl) : 1;
    app.setSel(app.sel < 0 ? 0 : app.sel + (k === 'ArrowDown' ? cols : -cols));
    return;
  }
  if ((k === 'ArrowLeft' || k === 'ArrowRight') && e.altKey) {
    e.preventDefault();
    app.step(k === 'ArrowLeft' ? -1 : 1);
    return;
  }
  if ((k === 'ArrowLeft' || k === 'ArrowRight') && !inSearch && homeGrid) {
    e.preventDefault();
    app.setSel((app.sel < 0 ? 0 : app.sel) + (k === 'ArrowLeft' ? -1 : 1));
    return;
  }
  if (k === 'Enter') {
    e.preventDefault();
    if (ctrl) return app.toggleCase(app.currentItem());
    const r = app.res;
    if (r && r.mode === 'doc' && app.q.trim() && app.idx.docs.get(r.doc)?.kind === (app.tab === 'rules' ? 'rule' : 'law')) return app.setDocFilter(r.doc);
    app.activate(app.sel < 0 && app.rows.length ? 0 : app.sel);
    return;
  }
  if (ctrl && isCopy(k)) {
    const sel = String(window.getSelection());
    if (sel || (inSearch && app.searchEl.selectionStart !== app.searchEl.selectionEnd)) return; // обычное копирование выделенного
    if (app.memo) {
      // в памятке Ctrl+C копирует цитату (Миранду)
      const q = app.memo.blocks.find((b) => b.kind === 'quote');
      if (q) {
        e.preventDefault();
        copy(q.text, q.title);
      }
      return;
    }
    const it = app.currentItem();
    if (!it) return;
    e.preventDefault();
    if (e.shiftKey) app.copyFull(it);
    else app.copyRef(it, app.open === it ? null : app.rows[app.sel]?.part);
    return;
  }
  if (ctrl && (k === 'd' || k === 'в')) {
    e.preventDefault();
    app.toggleFav(app.currentItem());
    return;
  }
  if (k === 'Escape') {
    e.preventDefault();
    if (app.hasDetail && (!app.wide || app.memoBack)) {
      app.closeDetail();
      app.focusSearch(false);
    } else if (app.q) {
      app.clearQuery();
      if (app.wide) app.closeDetail();
      app.focusSearch();
    } else if (app.docF[app.tab]) app.setDocFilter(null);
    else if (app.hasDetail) app.closeDetail();
    else app.hide();
    return;
  }
  if (k === 'F1') {
    e.preventDefault();
    app.openModal('help');
    return;
  }
  // любой печатный символ — сразу в поиск
  if (!inSearch && k.length === 1 && !ctrl && !e.altKey) {
    if (app.hasDetail && !app.wide) {
      app.memoBack = null;
      app.closeDetail();
    }
    app.searchEl?.focus();
  }
}
