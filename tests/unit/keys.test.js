// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { handleKey } from '../../src/lib/keys.js';

const item = (key, extra = {}) => ({ key, kind: 'law', ...extra });
const IT1 = item('uk:1:1'), IT2 = item('uk:2:1');

function fakeApp(o = {}) {
  const searchEl = document.createElement('input');
  document.body.appendChild(searchEl);
  const app = {
    modal: null, searchEl, listEl: null, rows: [{ type: 'item', item: IT1, part: null }, { type: 'item', item: IT2, part: 'ч. 2' }],
    q: 'угон', sel: 0, tab: 'laws', res: { mode: 'text' }, open: null, memo: null, memoBack: null, docF: { laws: null, rules: null },
    hasDetail: false, wide: false, idx: { docs: new Map([['uk', { kind: 'law' }], ['pgo', { kind: 'rule' }]]) },
    closeModal: vi.fn(), procKey: vi.fn(), setTab: vi.fn(), focusSearch: vi.fn(), setSel: vi.fn(), step: vi.fn(), toggleCase: vi.fn(),
    setDocFilter: vi.fn(), activate: vi.fn(), copyFull: vi.fn(), copyRef: vi.fn(), toggleFav: vi.fn(), closeDetail: vi.fn(),
    clearQuery: vi.fn(), hide: vi.fn(), openModal: vi.fn(),
    currentItem() { return this.open || (this.rows[this.sel] && this.rows[this.sel].item) || null; },
    ...o,
  };
  return app;
}
const key = (k, o = {}) => ({ key: k, code: o.code || '', ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, preventDefault: vi.fn(), ...o });
const press = (app, k, o) => {
  const e = key(k, o);
  handleKey(app, e);
  return e;
};

beforeEach(() => {
  document.body.innerHTML = '';
  window.getSelection()?.removeAllRanges();
});

describe('открыто окно', () => {
  it('Esc закрывает окно, остальное игнорируется', () => {
    const app = fakeApp({ modal: 'settings' });
    const e = press(app, 'Escape');
    expect(app.closeModal).toHaveBeenCalled();
    expect(e.preventDefault).toHaveBeenCalled();
    press(app, 'ArrowDown');
    press(app, 'F1');
    expect(app.setSel).not.toHaveBeenCalled();
    expect(app.openModal).not.toHaveBeenCalled();
  });
  it('Esc в поле записи горячей клавиши окно не закрывает', () => {
    const app = fakeApp({ modal: 'settings' });
    const hk = document.createElement('input');
    hk.className = 'hk';
    document.body.appendChild(hk);
    hk.focus();
    press(app, 'Escape');
    expect(app.closeModal).not.toHaveBeenCalled();
  });
});

describe('процесс и вкладки', () => {
  it('Ctrl+1 / Ctrl+2 в браузере — задержание и арест (по коду, не по символу)', () => {
    const app = fakeApp();
    press(app, '!', { code: 'Digit1', ctrlKey: true });
    press(app, '"', { code: 'Digit2', ctrlKey: true });
    expect(app.procKey.mock.calls).toEqual([['detain'], ['arrest']]);
  });
  it('Ctrl+Alt+1 — не процесс', () => {
    const app = fakeApp();
    press(app, '1', { code: 'Digit1', ctrlKey: true, altKey: true });
    expect(app.procKey).not.toHaveBeenCalled();
  });
  it('Alt+1..4 — вкладки', () => {
    const app = fakeApp();
    for (const n of [1, 2, 3, 4]) press(app, String(n), { code: 'Digit' + n, altKey: true });
    expect(app.setTab.mock.calls.map((c) => c[0])).toEqual(['laws', 'rules', 'fav', 'case']);
  });
  it('Ctrl+F / Ctrl+L, в том числе в русской раскладке — фокус на поиск', () => {
    for (const k of ['f', 'l', 'а', 'д']) {
      const app = fakeApp();
      press(app, k, { ctrlKey: true });
      expect(app.focusSearch).toHaveBeenCalled();
    }
  });
  it('F1 — справка', () => {
    const app = fakeApp();
    press(app, 'F1');
    expect(app.openModal).toHaveBeenCalledWith('help');
  });
});

describe('стрелки', () => {
  it('вниз/вверх по списку', () => {
    const app = fakeApp({ sel: 1 });
    press(app, 'ArrowDown');
    press(app, 'ArrowUp');
    expect(app.setSel.mock.calls).toEqual([[2], [0]]);
  });
  it('нет выбора — первая строка', () => {
    const app = fakeApp({ sel: -1 });
    press(app, 'ArrowUp');
    expect(app.setSel).toHaveBeenCalledWith(0);
  });
  it('пустой список — ничего', () => {
    const app = fakeApp({ rows: [] });
    const e = press(app, 'ArrowDown');
    expect(app.setSel).not.toHaveBeenCalled();
    expect(e.preventDefault).toHaveBeenCalled();
  });
  it('сетка кодексов: вниз — на ряд, вправо — на плитку', () => {
    const listEl = document.createElement('div');
    const tops = [0, 0, 0, 40, 40];
    for (const t of tops) {
      const d = document.createElement('div');
      d.className = 'tile';
      Object.defineProperty(d, 'offsetTop', { value: t });
      listEl.appendChild(d);
    }
    const rows = tops.map((_, i) => ({ type: 'doc', docId: 'd' + i }));
    const app = fakeApp({ rows, q: '', sel: 1, listEl });
    press(app, 'ArrowDown');
    expect(app.setSel).toHaveBeenLastCalledWith(4);
    press(app, 'ArrowRight');
    expect(app.setSel).toHaveBeenLastCalledWith(2);
    press(app, 'ArrowLeft');
    expect(app.setSel).toHaveBeenLastCalledWith(0);
  });
  it('влево/вправо в поиске на сетке — обычное движение курсора', () => {
    const app = fakeApp({ rows: [{ type: 'doc', docId: 'uk' }], q: '' });
    app.searchEl.focus();
    const e = press(app, 'ArrowRight');
    expect(app.setSel).not.toHaveBeenCalled();
    expect(e.preventDefault).not.toHaveBeenCalled();
  });
  it('Alt+← / Alt+→ — соседние статьи', () => {
    const app = fakeApp();
    press(app, 'ArrowLeft', { altKey: true });
    press(app, 'ArrowRight', { altKey: true });
    expect(app.step.mock.calls).toEqual([[-1], [1]]);
  });
});

describe('Enter', () => {
  it('открывает выбранную строку, без выбора — первую', () => {
    const app = fakeApp({ sel: 1 });
    press(app, 'Enter');
    expect(app.activate).toHaveBeenLastCalledWith(1);
    app.sel = -1;
    press(app, 'Enter');
    expect(app.activate).toHaveBeenLastCalledWith(0);
  });
  it('Ctrl+Enter — в «Дело»', () => {
    const app = fakeApp({ sel: 1 });
    press(app, 'Enter', { ctrlKey: true });
    expect(app.toggleCase).toHaveBeenCalledWith(IT2);
    expect(app.activate).not.toHaveBeenCalled();
  });
  it('запрос-название кодекса — выбрать фильтр', () => {
    const app = fakeApp({ q: 'ук', res: { mode: 'doc', doc: 'uk' } });
    press(app, 'Enter');
    expect(app.setDocFilter).toHaveBeenCalledWith('uk');
    expect(app.activate).not.toHaveBeenCalled();
  });
  it('кодекс другой вкладки — не фильтр', () => {
    const app = fakeApp({ q: 'пго', res: { mode: 'doc', doc: 'pgo' } });
    press(app, 'Enter');
    expect(app.setDocFilter).not.toHaveBeenCalled();
    expect(app.activate).toHaveBeenCalled();
  });
});

describe('копирование и избранное', () => {
  it('Ctrl+C — ссылка на выбранную строку с её частью', () => {
    const app = fakeApp({ sel: 1 });
    const e = press(app, 'c', { ctrlKey: true });
    expect(app.copyRef).toHaveBeenCalledWith(IT2, 'ч. 2');
    expect(e.preventDefault).toHaveBeenCalled();
  });
  it('Ctrl+C в русской раскладке (с/С) и с Shift — полный текст', () => {
    const app = fakeApp();
    press(app, 'с', { ctrlKey: true });
    expect(app.copyRef).toHaveBeenCalledWith(IT1, null);
    press(app, 'С', { ctrlKey: true, shiftKey: true });
    expect(app.copyFull).toHaveBeenCalledWith(IT1);
  });
  it('открытая статья — ссылка без части', () => {
    const app = fakeApp({ open: IT2, sel: 1 });
    press(app, 'c', { ctrlKey: true });
    expect(app.copyRef).toHaveBeenCalledWith(IT2, null);
  });
  it('есть выделенный текст — обычное копирование', () => {
    const app = fakeApp();
    const p = document.createElement('p');
    p.textContent = 'выделено';
    document.body.appendChild(p);
    const r = document.createRange();
    r.selectNodeContents(p);
    window.getSelection().addRange(r);
    const e = press(app, 'c', { ctrlKey: true });
    expect(app.copyRef).not.toHaveBeenCalled();
    expect(e.preventDefault).not.toHaveBeenCalled();
  });
  it('выделение в поле поиска — обычное копирование', () => {
    const app = fakeApp();
    app.searchEl.value = 'угон';
    app.searchEl.focus();
    app.searchEl.setSelectionRange(0, 2);
    press(app, 'c', { ctrlKey: true });
    expect(app.copyRef).not.toHaveBeenCalled();
  });
  it('в памятке Ctrl+C копирует цитату', async () => {
    let text = '';
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => void (text = t) } });
    const app = fakeApp({ memo: { blocks: [{ kind: 'steps' }, { kind: 'quote', text: 'Вы имеете право хранить молчание', title: 'Миранда' }] } });
    const e = press(app, 'c', { ctrlKey: true });
    await Promise.resolve();
    expect(text).toBe('Вы имеете право хранить молчание');
    expect(e.preventDefault).toHaveBeenCalled();
    expect(app.copyRef).not.toHaveBeenCalled();
  });
  it('памятка без цитаты — ничего', () => {
    const app = fakeApp({ memo: { blocks: [] } });
    const e = press(app, 'c', { ctrlKey: true });
    expect(e.preventDefault).not.toHaveBeenCalled();
  });
  it('нечего копировать — ничего', () => {
    const app = fakeApp({ rows: [{ type: 'doc', docId: 'uk' }], sel: 0, q: 'x' });
    const e = press(app, 'c', { ctrlKey: true });
    expect(app.copyRef).not.toHaveBeenCalled();
    expect(e.preventDefault).not.toHaveBeenCalled();
  });
  it('Ctrl+D / Ctrl+В — избранное', () => {
    const app = fakeApp();
    press(app, 'd', { ctrlKey: true });
    press(app, 'в', { ctrlKey: true });
    expect(app.toggleFav.mock.calls).toEqual([[IT1], [IT1]]);
  });
});

describe('Esc — шаг назад', () => {
  it('узкое окно со статьёй — закрыть статью', () => {
    const app = fakeApp({ hasDetail: true, open: IT1 });
    press(app, 'Escape');
    expect(app.closeDetail).toHaveBeenCalled();
    expect(app.focusSearch).toHaveBeenCalledWith(false);
    expect(app.clearQuery).not.toHaveBeenCalled();
  });
  it('широкое окно, статья из памятки — назад к памятке', () => {
    const app = fakeApp({ hasDetail: true, wide: true, memoBack: { id: 'm' } });
    press(app, 'Escape');
    expect(app.closeDetail).toHaveBeenCalled();
  });
  it('есть запрос — очистить (в широком окне и статью)', () => {
    const app = fakeApp({ hasDetail: true, wide: true });
    press(app, 'Escape');
    expect(app.clearQuery).toHaveBeenCalled();
    expect(app.closeDetail).toHaveBeenCalled();
    expect(app.focusSearch).toHaveBeenCalledWith();
  });
  it('нет запроса, есть фильтр — снять фильтр', () => {
    const app = fakeApp({ q: '', docF: { laws: 'uk', rules: null } });
    press(app, 'Escape');
    expect(app.setDocFilter).toHaveBeenCalledWith(null);
  });
  it('широкое окно без запроса — закрыть статью', () => {
    const app = fakeApp({ q: '', hasDetail: true, wide: true });
    press(app, 'Escape');
    expect(app.closeDetail).toHaveBeenCalled();
    expect(app.hide).not.toHaveBeenCalled();
  });
  it('ничего не открыто — спрятать окно', () => {
    const app = fakeApp({ q: '' });
    press(app, 'Escape');
    expect(app.hide).toHaveBeenCalled();
  });
});

describe('печатные символы', () => {
  it('ведут в поиск', () => {
    const app = fakeApp();
    document.body.focus();
    press(app, 'у');
    expect(document.activeElement).toBe(app.searchEl);
  });
  it('в узком окне закрывают статью', () => {
    const app = fakeApp({ hasDetail: true, memoBack: { id: 'x' } });
    press(app, 'a');
    expect(app.closeDetail).toHaveBeenCalled();
    expect(app.memoBack).toBeNull();
  });
  it('уже в поиске или с Ctrl — ничего', () => {
    const app = fakeApp({ hasDetail: true });
    press(app, 'a', { ctrlKey: true });
    app.searchEl.focus();
    press(app, 'b');
    expect(app.closeDetail).not.toHaveBeenCalled();
  });
});
