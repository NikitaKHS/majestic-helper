import { test, expect, clip, ls } from './fixtures.js';

test.describe('дело', () => {
  test('собрать дело, увидеть итог, скопировать, очистить', async ({ page, boot }) => {
    await boot();
    for (const q of ['ук 12.8', 'ук 7.1']) {
      await page.locator('#q').fill(q);
      await expect(page.locator('#list .row').first()).toContainText(q.slice(3));
      await page.keyboard.press('Control+Enter');
    }
    await expect(page.locator('#caseCount')).toHaveText('2');
    expect((await ls(page, 'case')).map((c) => c.key)).toEqual(['uk:12.8:1', 'uk:7.1:1']);
    await page.locator('[data-tab="case"]').click();
    await expect(page.locator('#list .row')).toHaveCount(2);
    await expect(page.locator('#list .case-sum')).toBeVisible();
    await page.locator('[data-act="case-copy"]').click();
    expect(await clip(page)).toBe('ст. 12.8 УК, ст. 7.1 УК');
    await page.locator('[data-act="case-full"]').click();
    expect(await clip(page)).toMatch(/^ст\. 12\.8 УК — [\s\S]+\nст\. 7\.1 УК — /);
    await page.locator('[data-act="case-clear"]').click();
    await expect(page.locator('#caseCount')).toHaveCount(0);
    expect(await ls(page, 'case')).toEqual([]);
  });

  test('модификаторы дела сохраняются', async ({ page, boot }) => {
    await boot({ storage: { case: [{ key: 'uk:7.1:1', part: null }] } });
    await page.locator('[data-tab="case"]').click();
    const mods = page.locator('#list .cmods:not(.aggr)').first();
    await expect(mods).toBeVisible();
    const stage = mods.locator('.cm').nth(1);
    const label = await stage.textContent();
    const totBefore = await page.locator('.case-tot').textContent();
    await stage.click();
    await expect(stage).toHaveClass(/on/);
    await expect(page.locator('.case-tot')).not.toHaveText(totBefore);
    // отягчающее — на всё дело
    const aggr = page.locator('#list .cmods.aggr .cm').first();
    await aggr.click();
    await expect(aggr).toHaveClass(/on/);
    await page.reload();
    await page.locator('[data-tab="case"]').click();
    await expect(page.locator('#list .cmods:not(.aggr) .cm.on', { hasText: label })).toBeVisible();
    await expect(page.locator('#list .cmods.aggr .cm').first()).toHaveClass(/on/);
  });
});
