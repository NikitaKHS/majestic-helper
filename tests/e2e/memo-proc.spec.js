import { test, expect, clip, ls } from './fixtures.js';

test.describe('памятки', () => {
  test('открыть памятку, перейти к статье и вернуться к памятке', async ({ page, boot }) => {
    await boot();
    await page.locator('[data-memo="arrest"]').click();
    const d = page.locator('#detail');
    await expect(d.locator('.memo-head .d-title')).toContainText(/арест/i);
    const ref = d.locator('[data-act="open-ref"]').first();
    await ref.click();
    await expect(d.locator('.d-num')).toBeVisible();
    await expect(d.locator('.crumb')).toContainText(/арест › Процессуальный кодекс/i);
    await page.keyboard.press('Escape');
    await expect(d.locator('.d-num')).toHaveCount(0);
    await expect(d.locator('.memo-head .d-title')).toContainText(/арест/i);
    await d.locator('[data-act="back"]').first().click();
    await expect(d).toContainText('Шпаргалка');
  });

  test('цитата из памятки копируется', async ({ page, boot }) => {
    await boot();
    await page.locator('[data-memo="arrest"]').click();
    const q = page.locator('#detail [data-act="copy-quote"]').first();
    await q.click();
    expect((await clip(page)).length).toBeGreaterThan(10);
    await expect(page.locator('#toast')).toContainText('Скопировано');
  });

  test('поиск открывает подходящую памятку справа', async ({ page, boot }) => {
    await boot();
    await page.locator('#q').fill('арестовал 10.5 в кпз');
    await expect(page.locator('#list [data-memo], #list .memo-row').first()).toBeVisible();
    await expect(page.locator('#detail')).toContainText('Арест и КПЗ');
    await expect(page.locator('#detail')).toContainText('По запросу');
  });
});

test.describe('чек-лист задержания (браузер — встроенная панель)', () => {
  // часы на паузе: время двигает только тест (runFor)
  const T0 = new Date('2026-11-20T18:00:00');
  test.beforeEach(async ({ page }) => {
    await page.clock.install({ time: new Date(+T0 - 60_000) });
    await page.clock.pauseAt(T0);
  });

  test('полный цикл: задержание → таймеры → арест → КПЗ → журнал', async ({ page, boot }) => {
    await boot();
    await page.locator('[data-act="proc-detain"]').first().click();
    const pr = page.locator('#proc');
    await expect(pr).toBeVisible();
    await expect(pr.locator('.pr-hour')).toContainText('Процессуальный час');
    await expect(pr.locator('.pr-hour b')).toHaveText('60:00');
    expect(await ls(page, 'proc')).toMatchObject({ stage: 'detain' });

    // время идёт
    await page.clock.runFor(61_000);
    await expect(pr.locator('.pr-hour b')).toHaveText('58:59');

    // шаги: клик и горячая клавиша (в браузере Ctrl+1 отмечает следующий)
    const steps = pr.locator('.pr-step');
    const n = await steps.count();
    expect(n).toBeGreaterThan(5);
    await expect(steps.first()).toHaveClass(/next/);
    await steps.first().click();
    await expect(steps.first()).toHaveClass(/done/);
    await expect(steps.nth(1)).toHaveClass(/next/);
    await page.keyboard.press('Control+1');
    await expect(steps.nth(1)).toHaveClass(/done/);
    await steps.first().click();
    await expect(steps.first()).not.toHaveClass(/done/);

    // адвокат: час замораживается, таймер виден
    await pr.locator('[data-pr="t:lawyer"]').click();
    await expect(pr.locator('.pr-t')).toContainText('Адвокат');
    await expect(pr.locator('.pr-hour')).toHaveClass(/paused/);
    const frozen = await pr.locator('.pr-hour b').textContent();
    await page.clock.runFor(30_000);
    await expect(pr.locator('.pr-hour b')).toHaveText(frozen);
    await pr.locator('[data-pr="arrived:lawyer"]').click();
    await expect(pr.locator('.pr-t')).toHaveClass(/ok/);
    await pr.locator('[data-pr="remove:lawyer"]').click();
    await expect(pr.locator('.pr-t')).toHaveCount(0);

    // свернуть / развернуть
    await pr.locator('[data-pr="fold"]').click();
    await expect(pr.locator('.pr-body')).toHaveCount(0);
    await pr.locator('[data-pr="fold"]').click();
    await expect(pr.locator('.pr-body')).toBeVisible();

    // арест и КПЗ
    await pr.locator('[data-pr="arrest"]').click();
    await expect(pr.locator('.pr-hour')).toContainText('Арест');
    await pr.locator('[data-pr="kpz:2"]').click();
    await expect(pr.locator('.pr-t')).toContainText(/КПЗ/);
    await page.keyboard.press('Control+2');
    await expect(pr.locator('.pr-step.done')).toHaveCount(1);

    // завершить — запись в журнале
    await pr.locator('[data-pr="stop"]').click();
    await expect(pr).toHaveCount(0);
    expect(await ls(page, 'proc')).toBeNull();
    const log = await ls(page, 'proclog');
    expect(log).toHaveLength(1);
    await expect(page.locator('[data-act="journal"] em')).toHaveText('1');
    await page.locator('[data-act="journal"]').click();
    await expect(page.locator('#tool')).toContainText('18:00');
  });

  test('процессуальный час истекает', async ({ page, boot }) => {
    await boot();
    await page.locator('[data-act="proc-detain"]').first().click();
    await page.clock.runFor(50 * 60_000);
    await expect(page.locator('#proc .pr-hour')).toHaveClass(/low/);
    await page.clock.runFor(11 * 60_000);
    await expect(page.locator('#proc .pr-hour b')).toHaveText('истёк');
    await expect(page.locator('#proc .pr-hour')).toHaveClass(/over/);
  });

  test('процесс переживает перезапуск окна', async ({ page, boot }) => {
    await boot();
    await page.keyboard.press('Control+1'); // из браузера — начать задержание
    await expect(page.locator('#proc')).toBeVisible();
    await page.locator('#proc .pr-step').first().click();
    await page.reload();
    await expect(page.locator('#proc .pr-step').first()).toHaveClass(/done/);
    await expect(page.locator('#list [data-act="proc-detain"]')).toHaveCount(0);
  });

  test('свои пункты из настроек попадают в чек-лист', async ({ page, boot }) => {
    await boot({ settings: { procDetain: 'Доложить в рацию', procPractice: false } });
    await page.locator('[data-act="proc-detain"]').first().click();
    const own = page.locator('#proc .pr-step', { hasText: 'Доложить в рацию' });
    await expect(own).toBeVisible();
    await expect(own.locator('.pr-tag.own')).toBeVisible();
    await expect(page.locator('#proc .pr-tag:not(.own)')).toHaveCount(0);
  });
});
