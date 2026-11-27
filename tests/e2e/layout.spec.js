// Раскладка окна: узкое (одна колонка) и широкое, без горизонтальной прокрутки; анимации.
import { test, expect } from './fixtures.js';

const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('узкое окно: одна колонка, статья поверх списка, Esc возвращает', async ({ page, boot }) => {
  await page.setViewportSize({ width: 520, height: 760 });
  await boot();
  await expect(page.locator('#app')).not.toHaveClass(/wide/);
  expect(await noHScroll(page)).toBe(true);
  await page.locator('#q').fill('ук 12.8');
  await page.keyboard.press('Enter');
  await expect(page.locator('#app')).toHaveClass(/has-detail/);
  await expect(page.locator('#detail .d-num')).toBeVisible();
  // статья выезжает поверх списка
  const covered = () =>
    page.evaluate(() => {
      const r = document.getElementById('list').getBoundingClientRect();
      return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('#detail');
    });
  await expect.poll(covered).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(covered).toBe(false);
  await expect(page.locator('#list .row.sel')).toContainText('12.8');
  // значки памяток в узком окне
  await page.locator('#q').fill('');
  await expect(page.locator('.memo-strip.mv-auto .memo-chip .lbl').first()).toBeHidden();
});

test('широкое окно: две колонки, стрелки сразу показывают статью справа', async ({ page, boot }) => {
  await boot();
  await expect(page.locator('#app')).toHaveClass(/wide/);
  await page.locator('#q').fill('угон');
  await page.keyboard.press('ArrowDown');
  const key = await page.locator('#list .row.sel').getAttribute('data-key');
  await expect(page.locator('#detail .d-num')).toHaveText('Ст. ' + key.split(':')[1]);
  expect(await noHScroll(page)).toBe(true);
  // смена ширины на лету
  await page.setViewportSize({ width: 600, height: 760 });
  await expect(page.locator('#app')).not.toHaveClass(/wide/);
});

test.describe('анимации', () => {
  test('вкладки: подложка переезжает к активной', async ({ page, boot }) => {
    await boot();
    const ind = page.locator('.tab-ind');
    await expect(ind).toHaveClass(/ready/);
    const box = async (sel) => page.locator(sel).boundingBox();
    await page.locator('[data-tab="fav"]').click();
    await expect.poll(async () => Math.round((await ind.boundingBox()).x)).toBe(Math.round((await box('[data-tab="fav"]')).x));
    await expect.poll(async () => Math.round((await ind.boundingBox()).width)).toBe(Math.round((await box('[data-tab="fav"]')).width));
  });

  test('геометрия не анимируется: никаких width/height/top/margin — вёрстка не пересчитывается', async ({ page, boot }) => {
    await boot();
    await page.locator('#q').fill('угон');
    const anims = await page.evaluate(() =>
      document.getAnimations().flatMap((a) => (a.effect && a.effect.getKeyframes ? a.effect.getKeyframes().flatMap((k) => Object.keys(k)) : [])),
    );
    const props = new Set(anims.filter((p) => !['offset', 'computedOffset', 'easing', 'composite'].includes(p)));
    const LAYOUT = /^(width|height|top|left|right|bottom|margin|padding|inset|font|lineHeight|flex|grid|gap|max|min)/i;
    expect([...props].filter((p) => LAYOUT.test(p))).toEqual([]);
    expect(props.has('opacity') && props.has('transform')).toBe(true);
  });

  test('системное «уменьшить движение» выключает анимации', async ({ page, boot }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await boot();
    await page.locator('#q').fill('угон');
    const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 0).length);
    expect(running).toBe(0);
  });

  test('выключатель в настройках действует сразу', async ({ page, boot }) => {
    await boot({ settings: { motion: false } });
    await expect(page.locator('html')).toHaveClass(/no-motion/);
    await page.locator('#btnSettings').click();
    // окно открылось мгновенно — без анимации появления
    const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 0).length);
    expect(running).toBe(0);
  });
});
