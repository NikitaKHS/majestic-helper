import { describe, it, expect, vi } from 'vitest';
import { fireEvent, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { flushSync } from 'svelte';
import List from '../../src/components/list/List.svelte';
import Detail from '../../src/components/detail/Detail.svelte';
import Article from '../../src/components/detail/Article.svelte';
import { toastState } from '../../src/lib/toast.svelte.js';
import { makeApp, renderWithApp } from '../helpers/app.js';
import { art } from '../helpers/db.js';

const clip = () => globalThis.__clipboard.text;
const tick0 = () => new Promise((r) => setTimeout(r, 0));

describe('List', () => {
  it('без базы — экран загрузки с сервером', () => {
    const app = makeApp();
    app.idx = null;
    const { container } = renderWithApp(List, app);
    expect(container.querySelector('.boot')).toHaveTextContent('Server ORLANDO');
  });

  it('ошибка загрузки — сообщение вместо заставки', () => {
    const app = makeApp();
    app.idx = null;
    app.loadError = 'HTTP 404';
    const { container } = renderWithApp(List, app);
    expect(container.querySelector('.empty')).toHaveTextContent('Не удалось загрузить базу');
    expect(container.querySelector('.boot')).toBeNull();
  });

  it('главная: плитки кодексов, клик по плитке ставит фильтр', async () => {
    const app = makeApp();
    const { container } = renderWithApp(List, app);
    expect(app.listEl).toBe(container.querySelector('#list'));
    const tiles = container.querySelectorAll('.tile');
    expect(tiles.length).toBe(34);
    expect(tiles[0]).toHaveAttribute('data-doc-tile', 'uk');
    expect(tiles[0].querySelector('.t-count')).toHaveTextContent('157 статей');
    await userEvent.click(container.querySelector('[data-doc-tile="pk"]'));
    expect(app.docF.laws).toBe('pk');
    flushSync();
    expect(container.querySelectorAll('.row').length).toBe(app.idx.docs.get('pk').count);
  });

  it('результаты поиска: строки с номером, выбор и открытие кликом', async () => {
    const app = makeApp();
    app.setQuery('ук 12.8');
    const { container } = renderWithApp(List, app);
    const rows = container.querySelectorAll('.row');
    expect(rows.length).toBe(app.rows.length);
    expect(rows[0]).toHaveAttribute('data-key', 'uk:12.8:1');
    expect(rows[0].querySelector('.num')).toHaveTextContent('12.8');
    expect(rows[0].querySelector('.stars')).toHaveTextContent('★★★★');
    expect(rows[0]).toHaveClass('sel');
    expect(container.querySelector('.sect')).toHaveTextContent('Статья 12.8 · УК');
    await userEvent.click(rows[1]);
    expect(app.sel).toBe(1);
    expect(app.open.key).toBe(rows[1].dataset.key);
    flushSync();
    expect(rows[1]).toHaveClass('sel', 'open');
  });

  it('подсветка совпадений экранирована и выделена', () => {
    const app = makeApp();
    app.setQuery('оружие');
    const { container } = renderWithApp(List, app);
    expect(container.querySelector('.row mark')).not.toBeNull();
    expect(container.querySelector('.row script')).toBeNull();
  });

  it('ничего не найдено', () => {
    const app = makeApp();
    app.setQuery('zzzzqqq');
    const { container } = renderWithApp(List, app);
    expect(container.querySelector('.empty')).toHaveTextContent('Ничего не нашлось');
  });

  it('ПКМ по строке копирует ссылку', async () => {
    const app = makeApp();
    app.setQuery('ук 12.8');
    const { container } = renderWithApp(List, app);
    await fireEvent.contextMenu(container.querySelector('.row'));
    await tick0();
    expect(clip()).toBe('ст. 12.8 УК');
  });

  it('избранное: пусто, затем строка с кнопкой «Убрать»', async () => {
    const app = makeApp();
    app.setTab('fav');
    const { container } = renderWithApp(List, app);
    expect(container.querySelector('.empty')).toHaveTextContent('Пока пусто');
    app.toggleFav(art(app.idx, 'uk', '12.8'));
    flushSync();
    const rm = container.querySelector('.row .rm');
    expect(rm).not.toBeNull();
    await userEvent.click(rm);
    expect(app.favs).toEqual([]);
    expect(app.open).toBeNull(); // кнопка не открывает статью
  });

  it('«Дело»: итог, модификаторы, удаление и очистка', async () => {
    const app = makeApp();
    app.toggleCase(art(app.idx, 'uk', '10.5'));
    app.toggleCase(art(app.idx, 'uk', '12.8'), 'ч. 3');
    app.setTab('case');
    const { container } = renderWithApp(List, app);
    const sum = container.querySelector('.case-sum');
    expect(sum.querySelector('.line')).toHaveTextContent('ст. 10.5 УК, ч. 3 ст. 12.8 УК');
    expect(sum.querySelector('.meta')).toHaveTextContent('2 статьи');
    expect(sum.querySelector('.case-tot')).toHaveTextContent('Срок: 4 года поглощением');

    // стадия «покушение» у первой статьи
    const mods = container.querySelectorAll('.cmods:not(.aggr)');
    await userEvent.click(within(mods[0]).getByText('покушение'));
    expect(app.caseList[0].stage).toBe('attempt');
    expect(sum.querySelector('.line')).toHaveTextContent('ст. 10.5 УК (покушение, ч. 2 ст. 3.1 УК)');
    // отягчающее
    await userEvent.click(within(sum).getByText('Рецидив'));
    expect(app.caseMods.recid).toBe(true);
    expect(sum.querySelector('.case-tot')).toHaveTextContent('отягчающие: рецидив');
    // копировать строку
    await userEvent.click(container.querySelector('[data-act="case-copy"]'));
    expect(clip()).toBe('ст. 10.5 УК (покушение, ч. 2 ст. 3.1 УК), ч. 3 ст. 12.8 УК');
    // убрать статью из дела
    await userEvent.click(container.querySelectorAll('.row .rm')[1]);
    expect(app.caseList.map((c) => c.key)).toEqual(['uk:10.5:1']);
    // очистить
    await userEvent.click(container.querySelector('[data-act="case-clear"]'));
    expect(app.caseList).toEqual([]);
    expect(container.querySelector('.empty')).toHaveTextContent('Дело пустое');
  });

  it('памятка в выдаче открывается кликом', async () => {
    const app = makeApp();
    app.setQuery('миранда');
    const { container } = renderWithApp(List, app);
    const i = app.rows.findIndex((r) => r.type === 'memo');
    await userEvent.click(container.querySelector(`[data-i="${i}"]`));
    expect(app.memo.id).toBe(app.rows[i].memo.id);
  });

  it('расширенный поиск: «снять фильтр»', async () => {
    const app = makeApp();
    app.setDocFilter('sistem_ordero');
    app.setQuery('ук 12.8');
    const { container } = renderWithApp(List, app);
    expect(container.querySelector('.note')).toHaveTextContent('В «ЗСОШ» не найдено');
    await userEvent.click(within(container).getByText('Снять фильтр'));
    expect(app.docF.laws).toBeNull();
  });
});

describe('Article', () => {
  const setup = (key = 'uk:12.8:1') => {
    const app = makeApp();
    const it = app.idx.byKey.get(key);
    app.openItem(it);
    const r = renderWithApp(Article, app, { item: it });
    return { app, it, ...r };
  };

  it('шапка, метки, оформление и части', () => {
    const { container, it } = setup('uk:10.5:1');
    expect(container.querySelector('.d-num')).toHaveTextContent('Ст. 10.5');
    expect(container.querySelector('.tag')).toHaveTextContent('УК');
    expect(container.querySelector('.stars')).toHaveTextContent('★★★');
    expect(container.querySelector('.flag')).toHaveTextContent('F/R');
    expect(container.querySelector('.d-title')).toHaveTextContent(it.title);
    expect(container.querySelector('.d-proc')).toHaveTextContent('КПЗ до 30 мин (ПГО 1.21)·боло 3 ур. (ПК 27)');
    expect(container.querySelectorAll('.part')).toHaveLength(it.parts.length);
    expect(container.querySelector('.part')).toHaveClass('pen');
    expect(container.querySelector('.crumb')).toHaveTextContent(it.doc.title);
  });

  it('кнопки копирования: ссылка, полный текст, часть, текст части', async () => {
    const { container } = setup();
    await userEvent.click(container.querySelector('[data-act="copy-ref"]'));
    expect(clip()).toBe('ст. 12.8 УК');
    expect(toastState.text).toBe('Скопировано: ст. 12.8 УК');
    await userEvent.click(container.querySelector('[data-act="copy-full"]'));
    expect(clip().split('\n')[0]).toBe('ст. 12.8 УК — Незаконный оборот оружия или спец. средств.');
    const parts = container.querySelectorAll('[data-act="copy-part"]');
    await userEvent.click(parts[2]); // «ч. 2»
    expect(clip()).toBe('ч. 2 ст. 12.8 УК');
    await userEvent.click(container.querySelectorAll('[data-act="copy-part-text"]')[0]);
    expect(clip()).toMatch(/^ч\. 1 ст\. 12\.8 УК: Незаконное приобретение/);
    expect(toastState.text).toBe('Скопировано: текст части');
  });

  it('кнопка ссылки следует формату из настроек', () => {
    const { container, app } = setup();
    app.settings.ref = 'short';
    flushSync();
    expect(container.querySelector('[data-act="copy-ref"]')).toHaveTextContent('12.8 УК');
  });

  it('избранное и «Дело» переключаются и подписываются', async () => {
    const { container, app } = setup();
    const fav = container.querySelector('[data-act="fav"]');
    const cs = container.querySelector('[data-act="case"]');
    expect(fav).toHaveTextContent('Избранное');
    await userEvent.click(fav);
    expect(app.favs).toEqual(['uk:12.8:1']);
    expect(fav).toHaveTextContent('В избранном');
    expect(fav).toHaveClass('on');
    await userEvent.click(cs);
    expect(app.caseList).toEqual([{ key: 'uk:12.8:1', part: null }]);
    expect(cs).toHaveTextContent('В деле');
    await userEvent.click(cs);
    expect(app.caseList).toEqual([]);
  });

  it('навигация: позиция, предыдущая / следующая, назад', async () => {
    const { container, app, it } = setup();
    const flat = app.idx.docs.get('uk').chapters.flatMap((c) => c.items);
    const pos = flat.indexOf(it);
    expect(container.querySelector('.d-nav').textContent).toContain(`${pos + 1}/${flat.length}`);
    await userEvent.click(container.querySelector('[data-act="next"]'));
    expect(app.open).toBe(flat[pos + 1]);
    await userEvent.click(container.querySelector('[data-act="back"]'));
    expect(app.open).toBeNull();
  });

  it('первая статья кодекса — «предыдущая» недоступна', () => {
    const app = makeApp();
    const first = app.idx.docs.get('uk').chapters.flatMap((c) => c.items)[0];
    const { container } = renderWithApp(Article, app, { item: first });
    expect(container.querySelector('[data-act="prev"]')).toBeDisabled();
    expect(container.querySelector('[data-act="next"]')).not.toBeDisabled();
  });

  it('часть из запроса подсвечена', () => {
    const app = makeApp();
    app.setQuery('ук 12.8 ч.2');
    app.activate(0);
    const { container } = renderWithApp(Article, app, { item: app.open });
    const hl = container.querySelectorAll('.part.hl');
    expect(hl).toHaveLength(1);
    expect(hl[0].querySelector('.p-n')).toHaveTextContent('ч. 2');
  });

  it('правило: «П.» и метки нет', () => {
    const { container } = setup('pgo:1.21:1');
    expect(container.querySelector('.d-num')).toHaveTextContent('П. 1.21');
    expect(container.querySelector('.d-proc')).toBeNull();
  });
});

describe('Detail', () => {
  it('без базы — подсказка; без выбора — шпаргалка; статья; памятка', () => {
    const app = makeApp();
    app.idx = null;
    const { container } = renderWithApp(Detail, app);
    expect(container.querySelector('.d-empty')).toHaveTextContent('Выбери статью слева');
    app.idx = makeApp().idx;
    flushSync();
    expect(container.querySelector('.d-empty')).toBeNull();
    expect(container.querySelector('.d-wrap')).toBeNull();
    app.openKey('uk:12.8:1');
    flushSync();
    expect(container.querySelector('.d-num')).toHaveTextContent('Ст. 12.8');
    app.openMemoId('arrest');
    flushSync();
    expect(container.querySelector('.d-num')).toBeNull();
    expect(container.textContent).toContain(app.memo.title);
  });

  it('ПКМ по части копирует ссылку на часть', async () => {
    const app = makeApp();
    app.openKey('uk:12.8:1');
    const { container } = renderWithApp(Detail, app);
    await fireEvent.contextMenu(container.querySelectorAll('.part')[4]); // «ч. 3»
    await tick0();
    expect(clip()).toBe('ч. 3 ст. 12.8 УК');
  });
});
