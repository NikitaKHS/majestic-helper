import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireEvent, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { flushSync } from 'svelte';
import Settings from '../../src/components/modals/Settings.svelte';
import { toastState } from '../../src/lib/toast.svelte.js';
import { store } from '../../src/lib/storage.js';
import { makeApp, renderWithApp } from '../helpers/app.js';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function open() {
  const app = makeApp();
  app.openModal('settings');
  const r = renderWithApp(Settings, app);
  const $ = (sel) => r.container.querySelector(sel);
  return { app, s: app.settings, $, ...r };
}

describe('Settings', () => {
  it('окно с заголовком и текущими значениями', () => {
    const { $, s } = open();
    expect(within(document.body).getByRole('dialog', { name: 'Настройки' })).toBeInTheDocument();
    expect($('#setServer')).toHaveValue('orlando');
    expect($('#setFaction')).toHaveValue('');
    expect($('#setOpacity')).toHaveValue(String(s.opacity));
    expect($('#setRef')).toHaveValue('num-doc');
    expect($('#setMotion')).toBeChecked();
    expect($('#setHkToggle')).toHaveValue('Alt+Q');
    expect($('#dbInfo')).toHaveTextContent(/^Orlando · Protocol-Data от /);
  });

  it('ползунки меняют настройки и подписи', async () => {
    const { $, s, container } = open();
    await fireEvent.input($('#setOpacity'), { target: { value: '0.5' } });
    expect(s.opacity).toBe(0.5);
    expect(container.textContent).toContain('Непрозрачность фона 50%');
    await fireEvent.input($('#setFont'), { target: { value: '17' } });
    expect(s.font).toBe(17);
    expect(container.textContent).toContain('Размер текста 17px');
    await fireEvent.input($('#setGhostOpacity'), { target: { value: '0.3' } });
    expect(s.ghostOpacity).toBe(0.3);
  });

  it('переключатель анимаций и прочие флажки', async () => {
    const { $, s } = open();
    await userEvent.click($('#setMotion'));
    expect(s.motion).toBe(false);
    await userEvent.click($('#setMotion'));
    expect(s.motion).toBe(true);
    await userEvent.click($('#setAuto'));
    expect(s.auto).toBe(false);
    await userEvent.click($('#setProcPractice'));
    expect(s.procPractice).toBe(false);
    await userEvent.click($('#setAutoApp'));
    expect(s.autoApp).toBe(false);
  });

  it('формат ссылки', async () => {
    const { $, s } = open();
    await userEvent.selectOptions($('#setRef'), 'short');
    expect(s.ref).toBe('short');
  });

  it('фракция и сервер вызывают действия приложения', async () => {
    const { $, app } = open();
    const setServer = vi.spyOn(app, 'setServer').mockResolvedValue();
    await userEvent.selectOptions($('#setFaction'), 'lspd');
    expect(app.settings.faction).toBe('lspd');
    expect(toastState.text).toBe('Профиль: Полиция (LSPD)');
    await userEvent.selectOptions($('#setServer'), 'miami');
    expect(setServer).toHaveBeenCalledWith('miami');
  });

  it('свои пункты чек-листа попадают в шаги процесса', async () => {
    const { $, app } = open();
    await userEvent.type($('#setProcDetain'), 'Доложить в рацию');
    expect(app.settings.procDetain).toBe('Доложить в рацию');
    expect(app.spec.detain.at(-1)).toMatchObject({ text: 'Доложить в рацию', kind: 'own' });
  });

  it('закрытие: крестик и клик мимо окна', async () => {
    const { app, container } = open();
    await userEvent.click(container.querySelector('[data-close]'));
    expect(app.modal).toBeNull();
    app.openModal('settings');
    await fireEvent.mouseDown(container.querySelector('.sheet'));
    expect(app.modal).toBe('settings'); // внутри окна — не закрывает
    await fireEvent.mouseDown(container.querySelector('.modal'));
    expect(app.modal).toBeNull();
  });

  it('«Проверить» базу и версию программы', async () => {
    const { $, app } = open();
    const chk = vi.spyOn(app, 'checkUpdates').mockResolvedValue();
    await userEvent.click($('#btnUpdate'));
    expect(chk).toHaveBeenCalledWith(true);
    await userEvent.click($('#btnAppUpdate'));
    expect(toastState.text).toMatch(/только в установленном/);
    expect($('#appVer')).toHaveTextContent('Версия —');
  });

  it('идёт проверка — кнопка крутится', () => {
    const { $, app } = open();
    app.checking = true;
    flushSync();
    expect($('#btnUpdate')).toHaveClass('spin');
  });

  it('сохранить в файл (браузер): скачивание через ссылку', async () => {
    store.set('favs', ['uk:12.8:1']);
    let blob;
    URL.createObjectURL = vi.fn((b) => ((blob = b), 'blob:x'));
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const { $ } = open();
    await userEvent.click($('#btnExport'));
    expect(click).toHaveBeenCalled();
    expect(toastState.text).toBe('Файл сохранён в «Загрузки»');
    const j = JSON.parse(await blob.text());
    expect(j.app).toBe('helper');
    expect(j.data.favs).toEqual(['uk:12.8:1']);
  });

  it('загрузить из файла: чужой файл — ошибка, свой — данные дополняются', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); // перезагрузку страницы не запускаем
    const { $ } = open();
    const input = $('#backupFile');
    await fireEvent.change(input, { target: { files: [new File(['{"app":"x"}'], 'b.json')] } });
    await vi.waitFor(() => expect(toastState.text).toBe('Импорт не удался: это не файл переноса Majestic Helper'));

    store.set('favs', ['a']);
    const data = { app: 'helper', v: 1, data: { favs: ['b'], proclog: [{ start: 5, log: [] }] } };
    await fireEvent.change(input, { target: { files: [new File([JSON.stringify(data)], 'b.json')] } });
    await vi.waitFor(() => expect(toastState.text).toBe('Перенесено: записей журнала — 1. Перезапускаю…'));
    expect(store.get('favs')).toEqual(['a', 'b']);
  });

  it('импорт с форума передаётся приложению', async () => {
    const { $, app } = open();
    const imp = vi.spyOn(app, 'importForum').mockResolvedValue();
    await fireEvent.change($('#importFile'), { target: { files: [new File(['{"x":1}'], 'f.json')] } });
    await vi.waitFor(() => expect(imp).toHaveBeenCalledWith('{"x":1}'));
  });
});

describe('HotkeyInput', () => {
  it('запись комбинации: подсказки, назначение, Esc отменяет', async () => {
    const { $, s } = open();
    const input = $('#setHkToggle');
    input.focus();
    flushSync();
    expect(input).toHaveValue('Нажми клавиши…');
    expect(input).toHaveClass('rec');
    await fireEvent.keyDown(input, { key: 'a', code: 'KeyA' });
    expect(input).toHaveValue('Добавь Ctrl/Alt/Shift');
    await fireEvent.keyDown(input, { key: 'k', code: 'KeyK', ctrlKey: true, shiftKey: true });
    await vi.waitFor(() => expect(s.hkToggle).toBe('Ctrl+Shift+K'));
    expect(toastState.text).toBe('Назначено: Ctrl+Shift+K');
    expect(document.activeElement).not.toBe(input);
    expect(input).toHaveValue('Ctrl+Shift+K');

    $('#setHkGhost').focus();
    await fireEvent.keyDown($('#setHkGhost'), { key: 'Escape', code: 'Escape' });
    expect(s.hkGhost).toBe('Alt+W');
    expect($('#setHkGhost')).toHaveValue('Alt+W');
  });
});
