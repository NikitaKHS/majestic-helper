import { test, expect, clip, ls } from './fixtures.js';

const T = Date.parse('2026-11-20T18:00:00');
const LOG = [{ title: 'Задержание', start: T, end: T + 40 * 60_000, log: [{ t: T, text: 'Начато задержание' }, { t: T + 5 * 60_000, text: 'Вызван адвокат' }] }];

test.describe('инструменты', () => {
  test('отыгровки: клик копирует строку и отмечает её', async ({ page, boot }) => {
    await boot();
    await page.locator('[data-act="rp"]').click();
    const tool = page.locator('#tool');
    await expect(tool).toBeVisible();
    const line = tool.locator('.rp-line').first();
    const text = (await line.textContent()).trim();
    await line.click();
    expect(await clip(page)).toBe(text);
    await expect(line).toHaveClass(/done/);
    await page.keyboard.press('Escape');
    await expect(tool).toHaveCount(0);
    await expect(page.locator('#q')).toBeFocused();
  });

  test('тренажёр: ответ, объяснение, счёт сохраняется', async ({ page, boot }) => {
    await boot();
    await page.locator('[data-act="quiz"]').click();
    const tool = page.locator('#tool');
    await expect(tool.locator('.qz-q')).toBeVisible();
    const opts = tool.locator('.qz-opt');
    expect(await opts.count()).toBeGreaterThanOrEqual(3);
    await page.keyboard.press('1');
    await expect(tool.locator('.qz-exp')).toBeVisible();
    await expect(tool.locator('.qz-opt.ok')).toHaveCount(1);
    await expect(tool.locator('.qz-score')).toContainText('из 1');
    await page.keyboard.press('Enter');
    // новый вопрос: ещё без ответа (текст «Какая статья УК?» у соседних вопросов может совпасть)
    await expect(tool.locator('.qz-exp')).toHaveCount(0);
    await expect(tool.locator('.qz-opt.ok')).toHaveCount(0);
    await expect(tool.locator('.qz-score')).toContainText('из 1');
    expect((await ls(page, 'quiz')).total ?? Object.values(await ls(page, 'quiz'))[0]).toBeTruthy();
    // смена темы
    await tool.locator('.qz-scope .cm').nth(1).click();
    await expect(tool.locator('.qz-scope .cm').nth(1)).toHaveClass(/on/);
    await expect(tool.locator('.qz-q')).toBeVisible();
  });

  test('тренажёр: экзамен по таймеру заканчивается результатом', async ({ page, boot }) => {
    await page.clock.install();
    await boot();
    await page.locator('[data-act="quiz"]').click();
    const tool = page.locator('#tool');
    await tool.locator('.qz-exam-row .btn').click();
    await expect(tool.locator('.qz-prog')).toContainText('Вопрос 1 из 20');
    await page.keyboard.press('2');
    await expect(tool.locator('.qz-prog')).toContainText('Вопрос 2 из 20');
    await page.clock.runFor(20 * 45_000 + 1000);
    await expect(tool.locator('.qz-result')).toBeVisible();
    await expect(tool.locator('.qz-result')).toHaveClass(/bad/);
    expect(await ls(page, 'exams')).toHaveLength(1);
    await tool.locator('.qz-btns .btn', { hasText: 'Обычный режим' }).click();
    await expect(tool.locator('.qz-exam-row')).toContainText('последний');
  });

  test('журнал задержаний: записи и копирование для жалобы', async ({ page, boot }) => {
    await boot({ storage: { proclog: LOG } });
    await expect(page.locator('[data-act="journal"] em')).toHaveText('1');
    await page.locator('[data-act="journal"]').click();
    const tool = page.locator('#tool');
    await expect(tool.locator('.jr').first()).toContainText('18:00');
    await tool.locator('.jr-btns .btn').first().click();
    expect(await clip(page)).toMatch(/18:00:00 — Начато задержание\r?\n18:05:00 — Вызван адвокат/);
  });

  test('что изменилось: баннер, метки строк, список и разница в статье', async ({ page, boot }) => {
    const rec = { at: Date.now(), dbDate: '2026-11-14T13:16:03Z', source: 'Protocol-Data', changed: [{ key: 'uk:12.8:1', old: 'Незаконный оборот оружия.\n1: старый текст статьи' }], added: ['uk:7.1:1'], removed: [{ key: 'uk:99.9:1', text: 'Удалённая статья' }], seen: false };
    await boot({ storage: { 'dbchanges.orlando': rec } });
    await expect(page.locator('.chg-banner')).toContainText('База обновилась');
    await page.locator('[data-act="changes"]').first().click();
    const tool = page.locator('#tool');
    await expect(tool.locator('.chg-h')).toHaveCount(3);
    await expect(tool.locator('.chg-rm')).toContainText('Удалённая статья');
    await tool.locator('.chg-item', { hasText: '12.8' }).click();
    await expect(page.locator('#tool')).toHaveCount(0);
    await expect(page.locator('#detail .d-num')).toHaveText('Ст. 12.8');
    const box = page.locator('#detail details.chg-box');
    await box.locator('summary').click();
    await expect(box.locator('del').first()).toBeVisible();
    // просмотрено — баннер больше не показывается
    expect((await ls(page, 'dbchanges.orlando')).seen).toBe(true);
    await page.reload();
    await expect(page.locator('.chg-banner')).toHaveCount(0);
  });
});
