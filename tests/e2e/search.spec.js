import { test, expect, clip } from './fixtures.js';

test.describe('поиск', () => {
  test('по номеру: «ук 12.8» — первая строка, Enter открывает статью', async ({ page, boot }) => {
    await boot();
    await page.locator('#q').fill('ук 12.8');
    const first = page.locator('#list .row').first();
    await expect(first).toContainText('12.8');
    await expect(first).toHaveClass(/sel/);
    await page.keyboard.press('Enter');
    await expect(page.locator('#detail .d-num')).toHaveText('Ст. 12.8');
    await expect(page.locator('#detail .d-head .tag')).toHaveText('УК');
  });

  test('опечатки и раскладка: «ghtdsitybt crjhjcnb»', async ({ page, boot }) => {
    await boot();
    await page.locator('#q').fill('ghtdsitybt crjhjcnb');
    await expect(page.locator('#list .note', { hasText: 'Раскладка исправлена' })).toBeVisible();
    await expect(page.locator('#list .row').first()).toContainText(/скорост/i);
  });

  test('стрелки двигают выбор, Ctrl+C копирует ссылку, Esc очищает', async ({ page, boot }) => {
    await boot();
    await page.locator('#q').fill('угон');
    const rows = page.locator('#list .row');
    await expect(rows.first()).toHaveClass(/sel/);
    await page.keyboard.press('ArrowDown');
    await expect(rows.nth(1)).toHaveClass(/sel/);
    await page.keyboard.press('ArrowUp');
    await expect(rows.first()).toHaveClass(/sel/);
    await page.keyboard.press('Control+c');
    await expect(page.locator('#toast')).toContainText('Скопировано');
    expect(await clip(page)).toMatch(/^ст\. [\d.]+ УК$/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#q')).toHaveValue('');
    await expect(page.locator('#list .tile').first()).toBeVisible();
  });

  test('любая буква вне поля ввода уходит в поиск', async ({ page, boot }) => {
    await boot();
    await page.locator('#status').click();
    await page.keyboard.type('взятка');
    await expect(page.locator('#q')).toBeFocused();
    await expect(page.locator('#q')).toHaveValue('взятка');
  });

  test('ситуация: разбор с квалификацией и кнопками «в дело»', async ({ page, boot }) => {
    await boot();
    await page.locator('#q').fill('избил сотрудника lspd и угнал его машину');
    await expect(page.locator('#list .an').first()).toBeVisible();
    await page.locator('[data-act="an-case-all"]').first().click();
    await expect(page.locator('#caseCount')).toHaveText(/\d+/);
  });

  test('сообщение «ничего не найдено»', async ({ page, boot }) => {
    await boot();
    await page.locator('#q').fill('ъъъъъъъъъъ');
    await expect(page.locator('#list .empty')).toBeVisible();
    await page.locator('#btnClear').click();
    await expect(page.locator('#q')).toHaveValue('');
  });

  test('Alt+цифра переключает вкладки, Ctrl+F фокусирует поиск', async ({ page, boot }) => {
    await boot();
    await page.keyboard.press('Alt+2');
    await expect(page.locator('[data-tab="rules"]')).toHaveClass(/active/);
    await page.keyboard.press('Alt+3');
    await expect(page.locator('[data-tab="fav"]')).toHaveClass(/active/);
    await page.keyboard.press('Alt+1');
    await expect(page.locator('[data-tab="laws"]')).toHaveClass(/active/);
    await page.locator('#status').click();
    await page.keyboard.press('Control+f');
    await expect(page.locator('#q')).toBeFocused();
  });
});
