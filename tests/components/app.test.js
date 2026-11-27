import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { flushSync } from 'svelte';
import App from '../../src/App.svelte';
import { AppState } from '../../src/lib/app.svelte.js';
import { store } from '../../src/lib/storage.js';
import { loadIdx, rawDb, fakeFetch } from '../helpers/db.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function mountApp({ settings, autostart = false, withIdx = true } = {}) {
  if (settings) store.set('settings', settings);
  const app = new AppState();
  if (withIdx) app.idx = loadIdx();
  const r = render(App, { props: { app, autostart } });
  const $ = (sel) => r.container.querySelector(sel);
  return { app, $, ...r };
}

describe('App', () => {
  it('главный экран: вкладки, поиск, плитки, статус, заголовок окна', () => {
    const { $, container } = mountApp();
    expect($('#tabs')).not.toBeNull();
    expect($('#q')).not.toBeNull();
    expect(container.querySelectorAll('.tile').length).toBe(34);
    expect($('.fac-pick')).not.toBeNull(); // фракция ещё не выбрана
    expect($('#status')).toHaveTextContent(/^1\s238 статей · база от /);
    expect(document.title).toBe('Majestic Helper — Server ORLANDO');
    expect($('#detail')).not.toBeNull();
  });

  it('поиск фильтрует список, Enter открывает статью', async () => {
    const { $, app, container } = mountApp({ settings: { faction: 'fib' } });
    const input = $('#q');
    await userEvent.click(input);
    await userEvent.type(input, 'ук 12.8');
    expect(container.querySelectorAll('.tile')).toHaveLength(0);
    const rows = container.querySelectorAll('#list .row');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]).toHaveAttribute('data-key', 'uk:12.8:1');
    await userEvent.keyboard('{Enter}');
    expect(app.open.key).toBe('uk:12.8:1');
    expect($('#app')).toHaveClass('has-detail');
    expect($('.d-num')).toHaveTextContent('Ст. 12.8');
    // Esc — назад к результатам, ещё раз — очистить запрос
    await userEvent.keyboard('{Escape}');
    expect(app.open).toBeNull();
    expect(app.q).toBe('ук 12.8');
    await userEvent.keyboard('{Escape}');
    expect(app.q).toBe('');
    expect(container.querySelectorAll('.tile').length).toBeGreaterThan(0);
  });

  it('стрелки двигают выбор, Ctrl+D добавляет в избранное, Alt+3 — вкладка избранного', async () => {
    const { $, app, container } = mountApp({ settings: { faction: '' } });
    await userEvent.click($('#q'));
    await userEvent.type($('#q'), 'оружие');
    await userEvent.keyboard('{ArrowDown}');
    expect(app.sel).toBe(1);
    const key = app.rows[1].item.key;
    await userEvent.keyboard('{Control>}d{/Control}');
    expect(app.favs).toEqual([key]);
    expect($('#favCount')).toHaveTextContent('1');
    await fireEvent.keyDown(window, { key: '3', code: 'Digit3', altKey: true });
    expect(app.tab).toBe('fav');
    expect(container.querySelector('#list .row')).toHaveAttribute('data-key', key);
  });

  it('печатный символ из списка переводит ввод в поиск', async () => {
    const { $ } = mountApp({ settings: { faction: '' } });
    document.body.focus();
    await fireEvent.keyDown(window, { key: 'у', code: 'KeyE' });
    expect(document.activeElement).toBe($('#q'));
  });

  it('настройки: открываются кнопкой, Esc закрывает, ползунок меняет CSS-переменную и сохраняется', async () => {
    const { $, app } = mountApp({ settings: { faction: '' } });
    await userEvent.click($('#btnSettings'));
    expect(app.modal).toBe('settings');
    expect(document.querySelector('#settings')).not.toBeNull();
    await fireEvent.input(document.querySelector('#setFont'), { target: { value: '16' } });
    flushSync();
    expect(document.documentElement.style.getPropertyValue('--fs')).toBe('16px');
    expect(store.get('settings').font).toBe(16);
    await userEvent.click(document.querySelector('#setMotion'));
    flushSync();
    expect(document.documentElement).toHaveClass('no-motion');
    await userEvent.click(document.querySelector('#setMotion'));
    flushSync();
    expect(document.documentElement).not.toHaveClass('no-motion');
    await fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    expect(app.modal).toBeNull();
    expect(document.querySelector('#settings')).toBeNull();
  });

  it('F1 — справка', async () => {
    const { app } = mountApp({ settings: { faction: '' } });
    await fireEvent.keyDown(window, { key: 'F1', code: 'F1' });
    expect(app.modal).toBe('help');
    expect(within(document.body).getByRole('dialog')).toBeInTheDocument();
  });

  it('выбор фракции на главной убирает плашку и меняет заголовок', async () => {
    const { $, app } = mountApp();
    await userEvent.click($('.fac-pick [data-fac="fib"]'));
    expect(app.settings.faction).toBe('fib');
    expect($('.fac-pick')).toBeNull();
    expect(document.title).toBe('Majestic Helper — FIB · Server ORLANDO');
    expect($('#brandSub')).toHaveTextContent('FIB · Server ORLANDO');
  });

  it('задержание из браузера: Ctrl+1 — панель сверху, шаги, Ctrl+2 — арест', async () => {
    const { $, app } = mountApp({ settings: { faction: 'fib' } });
    await fireEvent.keyDown(window, { key: '1', code: 'Digit1', ctrlKey: true });
    expect(app.engine.active).toBe(true);
    expect($('#proc .pr')).not.toBeNull();
    expect($('#app')).toHaveClass('has-proc');
    await fireEvent.keyDown(window, { key: '1', code: 'Digit1', ctrlKey: true });
    expect($('#proc .pr-step.done')).not.toBeNull();
    await fireEvent.keyDown(window, { key: '2', code: 'Digit2', ctrlKey: true });
    expect(app.engine.view.stage).toBe('arrest');
    await fireEvent.click($('[data-pr="stop"]'));
    expect($('#proc')).toBeNull();
    expect(app.journalCount).toBe(1);
  });

  it('автозапуск: загрузка базы через fetch, экран загрузки → главная, фокус в поиске', async () => {
    const { laws, rules } = rawDb();
    vi.stubGlobal('fetch', fakeFetch({ 'data/orlando.json': laws, 'data/rules.json': rules }));
    const { $, app } = mountApp({ settings: { faction: 'fib', auto: false }, autostart: true, withIdx: false });
    expect($('.boot')).not.toBeNull();
    expect($('#status')).toHaveTextContent('Загрузка базы…');
    await vi.waitFor(() => expect(app.idx).not.toBeNull(), { timeout: 20_000 });
    flushSync();
    expect($('.boot')).toBeNull();
    expect($('#status')).toHaveTextContent(/статей/);
    expect(document.activeElement).toBe($('#q'));
    expect(store.get('welcomed')).toBe(true);
  }, 30_000);

  it('автозапуск: база не загрузилась — сообщение в списке', async () => {
    vi.stubGlobal('fetch', fakeFetch({}));
    const { $, app } = mountApp({ settings: { auto: false }, autostart: true, withIdx: false });
    await vi.waitFor(() => expect(app.loadError).toBe('HTTP 404'));
    flushSync();
    expect($('#list .empty')).toHaveTextContent('Не удалось загрузить базу');
    expect($('#status')).toHaveTextContent('База не загружена');
  });
});
