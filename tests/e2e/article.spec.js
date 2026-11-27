import { test, expect, clip, ls } from './fixtures.js';

async function openUk128(page) {
  await page.locator('#q').fill('ук 12.8');
  await page.keyboard.press('Enter');
  await expect(page.locator('#detail .d-num')).toHaveText('Ст. 12.8');
}

test.describe('карточка статьи', () => {
  test('копирование ссылки, части и полного текста', async ({ page, boot }) => {
    await boot();
    await openUk128(page);
    await page.locator('[data-act="copy-ref"]').click();
    expect(await clip(page)).toBe('ст. 12.8 УК');
    await page.locator('#detail [data-act="copy-part"]').first().click();
    expect(await clip(page)).toMatch(/^ч\. ?1 ст\. 12\.8 УК/);
    await page.locator('[data-act="copy-full"]').click();
    const full = await clip(page);
    expect(full.length).toBeGreaterThan(40);
    expect(full).toContain('12.8');
  });

  test('избранное: кнопка, Ctrl+D, счётчик и вкладка; переживает перезапуск', async ({ page, boot }) => {
    await boot();
    await openUk128(page);
    await page.locator('[data-act="fav"]').click();
    await expect(page.locator('#favCount')).toHaveText('1');
    await expect(page.locator('[data-act="fav"]')).toHaveText(/В избранном/);
    expect(await ls(page, 'favs')).toEqual(['uk:12.8:1']);
    await page.reload();
    await expect(page.locator('#favCount')).toHaveText('1');
    await page.locator('[data-tab="fav"]').click();
    await expect(page.locator('#list .row')).toHaveCount(1);
    await expect(page.locator('#list .row')).toContainText('12.8');
    // удалить крестиком в строке
    await page.locator('#list .row .rm').click();
    await expect(page.locator('#favCount')).toHaveCount(0);
    await expect(page.locator('#list .empty')).toBeVisible();
    // Ctrl+D на выбранной строке
    await page.locator('[data-tab="laws"]').click();
    await page.locator('#q').fill('ук 7.1');
    await page.keyboard.press('Control+d');
    await expect(page.locator('#favCount')).toHaveText('1');
  });

  test('соседние статьи: стрелки в шапке и Alt+←/→', async ({ page, boot }) => {
    await boot();
    await openUk128(page);
    await page.locator('[data-act="next"]').click();
    await expect(page.locator('#detail .d-num')).not.toHaveText('Ст. 12.8');
    await page.keyboard.press('Alt+ArrowLeft');
    await expect(page.locator('#detail .d-num')).toHaveText('Ст. 12.8');
    await page.locator('[data-act="back"]').click();
    await expect(page.locator('#detail')).toContainText('Шпаргалка');
  });

  test('ПКМ по строке копирует ссылку', async ({ page, boot }) => {
    await boot();
    await page.locator('#q').fill('ук 12.8');
    await page.locator('#list .row').first().click({ button: 'right' });
    expect(await clip(page)).toBe('ст. 12.8 УК');
  });

  test('F1 — справка по клавишам, Esc закрывает', async ({ page, boot }) => {
    await boot();
    await page.keyboard.press('F1');
    await expect(page.locator('#help')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#help')).toHaveCount(0);
    await page.locator('#btnHelp').click();
    await expect(page.locator('#help')).toBeVisible();
  });
});
