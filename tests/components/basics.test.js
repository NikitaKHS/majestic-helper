import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { flushSync } from 'svelte';
import Tabs from '../../src/components/Tabs.svelte';
import SearchBar from '../../src/components/SearchBar.svelte';
import Toast from '../../src/components/Toast.svelte';
import Rich from '../../src/components/Rich.svelte';
import Chips from '../../src/components/Chips.svelte';
import Titlebar from '../../src/components/Titlebar.svelte';
import { toast, toastState } from '../../src/lib/toast.svelte.js';
import { PLACEHOLDERS } from '../../src/lib/app.svelte.js';
import { makeApp, renderWithApp } from '../helpers/app.js';
import { art } from '../helpers/db.js';

afterEach(() => vi.useRealTimers());

describe('Tabs', () => {
  it('четыре вкладки, активная — «Законы», без счётчиков', () => {
    const app = makeApp();
    const { container } = renderWithApp(Tabs, app);
    const btns = container.querySelectorAll('button[data-tab]');
    expect([...btns].map((b) => b.textContent.trim())).toEqual(['Законы', 'Правила', 'Избранное', 'Дело']);
    expect(container.querySelector('[data-tab="laws"]')).toHaveClass('active');
    expect(container.querySelector('#favCount')).toBeNull();
    expect(container.querySelector('#caseCount')).toBeNull();
  });

  it('клик переключает вкладку', async () => {
    const app = makeApp();
    const { container } = renderWithApp(Tabs, app);
    await userEvent.click(within(container).getByText('Правила'));
    expect(app.tab).toBe('rules');
    expect(container.querySelector('[data-tab="rules"]')).toHaveClass('active');
    expect(container.querySelector('[data-tab="laws"]')).not.toHaveClass('active');
  });

  it('счётчики избранного и «Дела» следуют за состоянием', async () => {
    const app = makeApp();
    const { container } = renderWithApp(Tabs, app);
    app.toggleFav(art(app.idx, 'uk', '12.8'));
    app.toggleFav(art(app.idx, 'uk', '10.5'));
    app.toggleCase(art(app.idx, 'uk', '10.5'));
    flushSync();
    expect(container.querySelector('#favCount')).toHaveTextContent('2');
    expect(container.querySelector('#caseCount')).toHaveTextContent('1');
    app.clearCase();
    flushSync();
    expect(container.querySelector('#caseCount')).toBeNull();
  });
});

describe('SearchBar', () => {
  it('ввод вызывает setQuery и показывает число результатов', async () => {
    const app = makeApp();
    const spy = vi.spyOn(app, 'setQuery');
    const { container } = renderWithApp(SearchBar, app);
    const input = screen.getByRole('textbox', { name: 'Поиск по законам и правилам' });
    expect(app.searchEl).toBe(input);
    await userEvent.type(input, 'ук 12.8');
    expect(spy).toHaveBeenLastCalledWith('ук 12.8');
    expect(app.q).toBe('ук 12.8');
    expect(container.querySelector('#sMeta b')).toHaveTextContent(String(app.list.meta.count));
    expect(container.querySelector('#sMeta').textContent).toMatch(/мс$/);
  });

  it('подсказка зависит от вкладки', () => {
    const app = makeApp();
    renderWithApp(SearchBar, app);
    const input = screen.getByRole('textbox');
    expect(input).toHaveAttribute('placeholder', PLACEHOLDERS.laws);
    app.setTab('fav');
    flushSync();
    expect(input).toHaveAttribute('placeholder', PLACEHOLDERS.fav);
  });

  it('кнопка очистки сбрасывает запрос и ставит фокус в поиск', async () => {
    const app = makeApp();
    renderWithApp(SearchBar, app);
    const input = screen.getByRole('textbox');
    await userEvent.type(input, 'угон');
    await userEvent.click(screen.getByTitle('Очистить (Esc)'));
    expect(app.q).toBe('');
    expect(input).toHaveValue('');
    expect(document.activeElement).toBe(input);
  });

  it('значение поля следует за app.q', () => {
    const app = makeApp();
    renderWithApp(SearchBar, app);
    app.setQuery('кпз');
    flushSync();
    expect(screen.getByRole('textbox')).toHaveValue('кпз');
  });
});

describe('Toast', () => {
  it('показывает текст и вид, затем скрывается', () => {
    vi.useFakeTimers();
    const { container } = render(Toast);
    const el = container.querySelector('.toast');
    expect(el).toHaveAttribute('role', 'status');
    toast('Скопировано', 'ok', 1000);
    flushSync();
    expect(el).toHaveTextContent('Скопировано');
    expect(el).toHaveClass('show', 'ok');
    vi.advanceTimersByTime(999);
    flushSync();
    expect(el).toHaveClass('show');
    vi.advanceTimersByTime(2);
    flushSync();
    expect(el).not.toHaveClass('show');
  });

  it('новое уведомление заменяет прежнее и продлевает показ', () => {
    vi.useFakeTimers();
    const { container } = render(Toast);
    const el = container.querySelector('.toast');
    const id = toastState.id;
    toast('Первое', 'err', 1000);
    vi.advanceTimersByTime(800);
    toast('Второе');
    flushSync();
    expect(toastState.id).toBe(id + 2);
    expect(el).toHaveTextContent('Второе');
    expect(el).not.toHaveClass('err');
    vi.advanceTimersByTime(1000);
    flushSync();
    expect(el).toHaveClass('show'); // у второго своё время (1800 мс)
    vi.advanceTimersByTime(900);
    flushSync();
    expect(el).not.toHaveClass('show');
  });
});

describe('Rich', () => {
  it('строки, жирное и мелкое без HTML-инъекций', () => {
    const { container } = render(Rich, { props: { parts: ['КПЗ до ', { b: '30 мин' }, ' ', { small: '<i>ПГО</i>' }] } });
    expect(container.querySelector('b')).toHaveTextContent('30 мин');
    expect(container.querySelector('small').textContent).toBe('<i>ПГО</i>');
    expect(container.querySelector('i')).toBeNull();
    expect(container.textContent).toBe('КПЗ до 30 мин <i>ПГО</i>');
  });
});

describe('Chips', () => {
  it('кодексы вкладки; клик ставит фильтр, «Все» снимает', async () => {
    const app = makeApp();
    const { container } = renderWithApp(Chips, app);
    const chips = container.querySelectorAll('.chip[data-doc]');
    expect(chips[0]).toHaveAttribute('data-doc', 'uk');
    await userEvent.click(container.querySelector('[data-doc="pk"]'));
    expect(app.docF.laws).toBe('pk');
    expect(container.querySelector('[data-doc="pk"]')).toHaveClass('active');
    await userEvent.click(within(container).getByText('Все'));
    expect(app.docF.laws).toBeNull();
  });
  it('правила: категории; в избранном лента скрыта', async () => {
    const app = makeApp();
    const { container } = renderWithApp(Chips, app);
    app.setTab('rules');
    flushSync();
    expect([...container.querySelectorAll('.chip.cat')].map((c) => c.textContent)).toEqual(['Гос', 'Крайм', 'Общие']);
    await userEvent.click(within(container).getByText('Крайм'));
    expect(app.docF.rules).toBe('cat:crime');
    app.setTab('fav');
    flushSync();
    expect(container.querySelector('#chips')).toBeNull();
  });
});

describe('Titlebar', () => {
  it('подпись: фракция и сервер; клик открывает профиль', async () => {
    const app = makeApp(() => localStorage.setItem('ogh.settings', JSON.stringify({ faction: 'fib' })));
    const { container } = renderWithApp(Titlebar, app);
    const sub = container.querySelector('#brandSub');
    expect(sub).toHaveTextContent('FIB · Server ORLANDO · Majestic RP');
    await userEvent.click(sub);
    expect(app.modal).toBe('settings');
    await userEvent.click(container.querySelector('#btnGhost'));
    expect(app.ghost).toBe(true);
    await userEvent.click(container.querySelector('#btnSettings'));
    expect(app.modal).toBe('settings');
  });
});
