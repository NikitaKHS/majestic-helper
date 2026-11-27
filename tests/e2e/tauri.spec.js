// Приложение (Tauri): команды Rust подменены заглушкой — проверяем, что интерфейс вызывает их правильно.
import { test, expect, calls, ls } from './fixtures.js';

test.describe('приложение: команды Rust', () => {
  test('кнопки заголовка: скрыть, призрак, поверх окон', async ({ page, boot }) => {
    await boot({ tauri: true });
    await page.locator('#btnHide').click();
    expect(await calls(page, 'overlay_hide')).toHaveLength(1);
    await page.locator('#btnGhost').click();
    expect(await calls(page, 'overlay_ghost')).toHaveLength(1);
    await page.locator('#btnPin').click();
    expect(await calls(page, 'set_pinned')).toEqual([['set_pinned', { on: false }]]);
    await expect(page.locator('#toast')).toContainText('Обычное окно');
    expect((await ls(page, 'settings')).pinned).toBe(false);
  });

  test('события из Rust: призрак и показ окна', async ({ page, boot }) => {
    await boot({ tauri: true });
    await page.evaluate(() => window.__emit('ghost', true));
    await expect(page.locator('body')).toHaveClass(/ghost/);
    await expect(page.locator('#ghostHint')).toBeVisible();
    await page.evaluate(() => window.__emit('ghost', false));
    await expect(page.locator('body')).not.toHaveClass(/ghost/);
    await page.locator('#status').click();
    await page.evaluate(() => window.__emit('overlay-shown'));
    await expect(page.locator('#q')).toBeFocused();
  });

  test('база пишется в кэш на диске, снимок для «что изменилось» сохраняется', async ({ page, boot }) => {
    await boot({ tauri: true });
    const reads = (await calls(page, 'read_cache')).map((c) => c[1].name);
    expect(reads).toEqual(expect.arrayContaining(['orlando.json', 'rules.json']));
    const writes = (await calls(page, 'write_cache')).map((c) => c[1].name);
    expect(writes).toContain('snap-orlando.json');
  });

  test('задержание открывает отдельное окно чек-листа, встроенной панели нет', async ({ page, boot }) => {
    await boot({ tauri: true });
    await page.locator('#list [data-act="proc-detain"]').click();
    expect(await calls(page, 'proc_cmd')).toEqual([['proc_cmd', { kind: 'show-detain' }]]);
    await expect(page.locator('#proc')).toHaveCount(0);
    // шаги и сроки для окна чек-листа лежат в localStorage
    expect((await ls(page, 'procspec')).detain.length).toBeGreaterThan(5);
  });

  test('горячие клавиши: запись новой комбинации и откат при занятой', async ({ page, boot }) => {
    await boot({ tauri: true });
    await page.locator('#btnSettings').click();
    const hk = page.locator('#setHkToggle');
    await hk.click();
    await expect(hk).toHaveValue('Нажми клавиши…');
    expect(await calls(page, 'pause_hotkeys')).toHaveLength(1);
    await page.keyboard.press('KeyK');
    await expect(hk).toHaveValue('Добавь Ctrl/Alt/Shift');
    await page.keyboard.press('Control+Shift+KeyK');
    await expect(page.locator('#toast')).toContainText('Назначено: Ctrl+Shift+K');
    await expect(hk).toHaveValue('Ctrl+Shift+K');
    const reg = await calls(page, 'set_hotkeys');
    expect(reg.at(-1)[1]).toEqual({ toggle: 'Ctrl+Shift+K', ghost: 'Alt+W', detain: 'Ctrl+1', arrest: 'Ctrl+2' });
    expect((await ls(page, 'settings')).hkToggle).toBe('Ctrl+Shift+K');
    await expect(page.locator('#ghostKey')).toHaveText('Alt+W');
  });

  test('занятая комбинация — ошибка и прежние клавиши', async ({ page, boot }) => {
    await boot({ tauri: true, invoke: { set_hotkeys: { __throw: 'Клавиша Alt+X занята другой программой' } } });
    await page.locator('#btnSettings').click();
    const hk = page.locator('#setHkGhost');
    await hk.click();
    await page.keyboard.press('Alt+KeyX');
    await expect(page.locator('#toast')).toContainText('занята');
    await expect(hk).toHaveValue('Alt+W');
  });

  test('сохранённые свои клавиши регистрируются при запуске', async ({ page, boot }) => {
    await boot({ tauri: true, settings: { hkToggle: 'F8' } });
    await expect.poll(async () => (await calls(page, 'set_hotkeys')).length).toBe(1);
  });

  test('обновление программы: найти, скачать с прогрессом, «позже»', async ({ page, boot }) => {
    await boot({ tauri: true, invoke: { update_check: ['2.0.0', '1.3.0', 'Новые анимации'] } });
    await page.locator('#btnSettings').click();
    await expect(page.locator('#appVer')).toHaveText('Версия 9.9.9');
    await page.locator('#btnAppUpdate').click();
    await expect(page.locator('#toast')).toContainText('Есть версия 2.0.0');
    await expect(page.locator('#appVer')).toContainText('доступна 2.0.0');
    await page.keyboard.press('Escape');
    const banner = page.locator('.chg-banner.upd');
    await expect(banner).toContainText('Доступна версия 2.0.0');
    await expect(banner).toContainText('Новые анимации');
    await banner.locator('.btn', { hasText: 'Обновить' }).click();
    expect(await calls(page, 'update_install')).toHaveLength(1);
    await page.evaluate(() => window.__emit('update-progress', [40, 100]));
    await expect(banner).toContainText('Скачиваю… 40%');
  });

  test('«позже» прячет баннер этой версии', async ({ page, boot }) => {
    await boot({ tauri: true, invoke: { update_check: ['2.0.0', '1.3.0', ''] } });
    await page.locator('#btnSettings').click();
    await page.locator('#btnAppUpdate').click();
    await page.keyboard.press('Escape');
    await page.locator('.chg-banner.upd .btn', { hasText: 'Позже' }).click();
    await expect(page.locator('.chg-banner.upd')).toHaveCount(0);
    expect((await ls(page, 'settings')).skipVer).toBe('2.0.0');
  });

  test('сохранение переноса через диалог Rust и выход', async ({ page, boot }) => {
    await boot({ tauri: true, invoke: { export_file: 'C:\\Users\\me\\Downloads\\helper-backup.json' } });
    await page.locator('#btnSettings').click();
    await page.locator('#btnExport').click();
    await expect(page.locator('#toast')).toContainText('Сохранено: C:\\Users\\me\\Downloads\\helper-backup.json');
    const [[, args]] = await calls(page, 'export_file');
    expect(args.name).toMatch(/^helper-backup-/);
    expect(JSON.parse(args.data)).toBeTruthy();
    await page.locator('#btnQuit').click();
    expect(await calls(page, 'app_quit')).toHaveLength(1);
  });

  test('уголок меняет размер окна', async ({ page, boot }) => {
    await boot({ tauri: true });
    await page.locator('#grip').dispatchEvent('mousedown');
    expect(await calls(page, 'startResizeDragging')).toHaveLength(1);
  });
});

test.describe('окно чек-листа (proc.html)', () => {
  test('команда из Rust запускает задержание, высота окна подгоняется', async ({ page, boot }) => {
    // spec готовит основное окно
    await boot();
    const spec = await ls(page, 'procspec');
    await boot({ tauri: true, url: '/proc.html', storage: { procspec: spec }, invoke: { proc_take: { __queue: ['show-detain'] } } });
    const pr = page.locator('#proc');
    await expect(pr.locator('.pr-hour')).toContainText('Процессуальный час');
    await expect.poll(async () => (await calls(page, 'proc_resize')).length).toBeGreaterThan(0);
    // Ctrl+1 из игры: Rust шлёт proc-key, окно забирает команду
    await page.evaluate(() => {
      window.__TAURI__.core.invoke = ((orig) => async (cmd, a) => (cmd === 'proc_take' ? (window.__calls.push([cmd, null]), 'detain') : orig(cmd, a)))(window.__TAURI__.core.invoke);
      window.__emit('proc-key');
    });
    await expect(pr.locator('.pr-step').first()).toHaveClass(/done/);
    // клик по окну возвращает фокус игре
    await pr.locator('.pr-step').nth(1).click();
    expect((await calls(page, 'proc_release')).length).toBeGreaterThan(0);
    await pr.locator('[data-pr="stop"]').click();
    expect(await calls(page, 'proc_close')).not.toHaveLength(0);
    expect(await ls(page, 'proclog')).toHaveLength(1);
  });

  test('окно показали без процесса — прячется само', async ({ page, boot }) => {
    await page.clock.install();
    await boot({ tauri: true, url: '/proc.html' });
    await page.clock.runFor(2000);
    expect(await calls(page, 'proc_close')).toHaveLength(1);
  });
});
