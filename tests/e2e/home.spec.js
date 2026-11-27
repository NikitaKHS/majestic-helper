import { test, expect, ls } from './fixtures.js';

test.describe('главный экран', () => {
  test('вкладки, документы, памятки профиля и инструменты', async ({ page, boot }) => {
    await boot();
    await expect(page).toHaveTitle('Majestic Helper — FIB · Server ORLANDO');
    await expect(page.locator('#brandSub')).toContainText('FIB');
    await expect(page.locator('[data-tab]')).toHaveCount(4);
    await expect(page.locator('[data-tab="laws"]')).toHaveClass(/active/);
    await expect(page.locator('#chips .chip').first()).toHaveText(/Все/);
    await expect(page.locator('[data-memo="fib"]')).toBeVisible();
    await expect(page.locator('[data-act="proc-detain"]').first()).toBeVisible();
    await expect(page.locator('[data-act="journal"]')).toBeVisible();
    await expect(page.locator('#list .tile').first()).toBeVisible();
    await expect(page.locator('#status')).toContainText(/статей/);
    // справа — шпаргалка профиля
    await expect(page.locator('#detail')).toContainText('Шпаргалка');
  });

  test('первый запуск без профиля: выбор фракции, приветствие', async ({ page, boot }) => {
    await boot({ settings: { faction: null }, storage: { welcomed: false } });
    await expect(page.locator('.fac-pick')).toBeVisible();
    await expect(page.locator('#toast')).toContainText('Alt+Q');
    await page.locator('.fac-pick [data-fac="lspd"]').click();
    await expect(page.locator('#brandSub')).toContainText('LSPD');
    await expect(page.locator('.fac-pick')).toHaveCount(0);
    expect((await ls(page, 'settings')).faction).toBe('lspd');
    expect(await ls(page, 'welcomed')).toBe(true);
  });

  test('вкладка «Правила» и фильтр документа', async ({ page, boot }) => {
    await boot();
    await page.locator('[data-tab="rules"]').click();
    await expect(page.locator('[data-tab="rules"]')).toHaveClass(/active/);
    await expect(page.locator('#q')).toHaveAttribute('placeholder', /.+/);
    await page.locator('[data-tab="laws"]').click();
    const uk = page.locator('#chips .chip', { hasText: /^УК$/ });
    await uk.click();
    await expect(uk).toHaveClass(/on|active/);
    // открыт документ — оглавление и статьи только УК
    await expect(page.locator('#list .row').first()).toBeAttached();
    const keys = await page.locator('#list .row[data-key]').evaluateAll((els) => els.map((e) => e.dataset.key.split(':')[0]));
    expect(keys.length).toBeGreaterThan(5);
    expect(new Set(keys)).toEqual(new Set(['uk']));
    await page.locator('#chips .chip', { hasText: /^Все$/ }).click();
    await expect(page.locator('#list .tile').first()).toBeVisible();
  });

  test('плитка документа открывает его оглавление', async ({ page, boot }) => {
    await boot();
    await page.locator('#list .tile').first().click();
    const chapter = page.locator('#list details').first();
    await expect(chapter).toBeVisible();
    // стрелка вниз выбирает первую статью и раскрывает её главу
    await page.locator('#q').focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#list .row.sel')).toBeVisible();
    await expect(chapter).toHaveAttribute('open', '');
  });
});
