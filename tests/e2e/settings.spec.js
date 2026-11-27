import fs from 'node:fs';
import { test, expect, clip, ls } from './fixtures.js';

test.describe('настройки', () => {
  test('внешний вид: шрифт, прозрачность, анимации — сразу и после перезапуска', async ({ page, boot }) => {
    await boot();
    await page.locator('#btnSettings').click();
    const st = page.locator('#settings');
    await expect(st).toBeVisible();
    await st.locator('#setFont').fill('17');
    await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--fs'))).toBe('17px');
    await st.locator('#setOpacity').fill('0.6');
    await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--alpha'))).toBe('0.6');
    await st.locator('#setMotion').uncheck();
    await expect(page.locator('html')).toHaveClass(/no-motion/);
    await page.keyboard.press('Escape');
    await expect(st).toHaveCount(0);
    const s = await ls(page, 'settings');
    expect(s).toMatchObject({ font: 17, opacity: 0.6, motion: false });
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/no-motion/);
    await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--fs'))).toBe('17px');
  });

  test('профиль: клик по подписи открывает настройки, смена фракции меняет памятки', async ({ page, boot }) => {
    await boot();
    await page.locator('#brandSub').click();
    await expect(page.locator('#settings')).toBeVisible();
    await expect(page.locator('#setFaction')).toBeFocused();
    await page.locator('#setFaction').selectOption('ems');
    await expect(page.locator('#toast')).toContainText('EMS');
    await page.locator('#settings [data-close]').first().click();
    await expect(page.locator('#brandSub')).toContainText('EMS');
    await expect(page.locator('[data-memo="ems"]')).toBeVisible();
    await expect(page.locator('#list [data-act="proc-detain"]')).toHaveCount(0);
    await expect(page.locator('[data-act="journal"]')).toHaveCount(0);
  });

  test('формат ссылки при копировании', async ({ page, boot }) => {
    await boot();
    await page.locator('#btnSettings').click();
    await page.locator('#setRef').selectOption('doc-num');
    await page.keyboard.press('Escape');
    await page.locator('#q').fill('ук 12.8');
    await page.keyboard.press('Control+c');
    expect(await clip(page)).toBe('УК ст. 12.8');
    await page.locator('#btnSettings').click();
    await page.locator('#setRef').selectOption('short');
    await page.keyboard.press('Escape');
    await page.locator('#q').fill('ук 12.8');
    await page.keyboard.press('Control+c');
    expect(await clip(page)).toBe('12.8 УК');
  });

  test('проверка обновлений вручную: сеть недоступна — понятная ошибка', async ({ page, boot }) => {
    await boot();
    await page.locator('#btnSettings').click();
    await expect(page.locator('#dbInfo')).toContainText(/14\.11\.2026|база/i);
    await page.locator('#btnUpdate').click();
    await expect(page.locator('#toast')).toContainText('Обновление не удалось');
    await page.locator('#btnAppUpdate').click();
    await expect(page.locator('#toast')).toContainText('только в установленном');
  });

  test('обновление базы с GitHub: новая версия скачивается и подменяется', async ({ page, boot }) => {
    const laws = JSON.parse(fs.readFileSync('public/data/orlando.json', 'utf8'));
    const rules = JSON.parse(fs.readFileSync('public/data/rules.json', 'utf8'));
    // в «новой» базе меняем текст одной статьи УК
    const uk = laws.uk || Object.values(laws).find((d) => d && d.short === 'УК');
    const json = JSON.stringify(laws).replace('Незаконный оборот оружия', 'Незаконный оборот оружия (НОВАЯ РЕДАКЦИЯ)');
    void uk;
    await page.route('https://raw.githubusercontent.com/**', (r) => {
      const u = r.request().url();
      if (u.endsWith('manifest.json')) return r.fulfill({ json: { updated: '2027-01-01T00:00:00Z' } });
      if (u.endsWith('rules.json')) return r.fulfill({ json: rules });
      if (u.endsWith('orlando.json')) return r.fulfill({ body: json, contentType: 'application/json' });
      return r.fulfill({ status: 404 });
    });
    await boot();
    await page.locator('#btnSettings').click();
    await page.locator('#btnUpdate').click();
    await expect(page.locator('#toast')).toContainText('База обновлена до 01.01.2027');
    expect((await ls(page, 'dbmeta')).orlando).toBe('2027-01-01T00:00:00Z');
    await page.keyboard.press('Escape');
    await page.locator('#q').fill('ук 12.8');
    await page.keyboard.press('Enter');
    await expect(page.locator('#detail .d-title')).toContainText('НОВАЯ РЕДАКЦИЯ');
  });

  test('перенос на другой ПК: сохранить в файл и загрузить обратно', async ({ page, boot }) => {
    await boot({ storage: { favs: ['uk:12.8:1'], proclog: [{ title: 'Задержание', start: 1, end: 2, log: [] }] } });
    await page.locator('#btnSettings').click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#btnExport').click()]);
    expect(dl.suggestedFilename()).toMatch(/^helper-backup-\d{4}-\d\d-\d\d\.json$/);
    const text = fs.readFileSync(await dl.path(), 'utf8');
    const data = JSON.parse(text);
    expect(JSON.stringify(data)).toContain('uk:12.8:1');

    // «другой ПК»: пустой профиль, загрузка файла
    await page.evaluate(() => {
      localStorage.removeItem('ogh.favs');
      localStorage.removeItem('ogh.proclog');
    });
    await page.reload();
    await expect(page.locator('#favCount')).toHaveCount(0);
    await page.locator('#btnSettings').click();
    await page.locator('#backupFile').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await expect(page.locator('#toast')).toContainText('Перенесено');
    await expect(page.locator('#favCount')).toHaveText('1', { timeout: 8000 });
    expect(await ls(page, 'proclog')).toHaveLength(1);
  });

  test('битый файл переноса и импорта с форума — ошибка без падения', async ({ page, boot }) => {
    await boot();
    await page.locator('#btnSettings').click();
    await page.locator('#backupFile').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{not json') });
    await expect(page.locator('#toast')).toContainText('Импорт не удался');
    await page.locator('#importFile').setInputFiles({ name: 'forum.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await expect(page.locator('#toast')).toContainText('Импорт не удался: в файле нет документов');
  });
});
