// Данные игроков, накопленные старой версией (1.3.x, до Svelte), должны подхватиться без потерь.
import { test, expect, ls } from './fixtures.js';

const OLD = {
  settings: {
    server: 'orlando', opacity: 0.85, ghostOpacity: 0.6, font: 15, hkToggle: 'Alt+Q', hkGhost: 'Alt+W', hkDetain: 'Ctrl+1', hkArrest: 'Ctrl+2',
    procPractice: true, procDetain: '', procArrest: '', faction: 'lspd', ref: 'doc-num', auto: false, pinned: true, lastCheck: Date.now(),
    autoApp: false, skipVer: '', memoView: 'full', rpFemale: true, rpOwn: '/me проверил документы',
    // в старой версии ключа motion не было
  },
  favs: ['uk:12.8:1', 'pk:17:1'],
  case: [{ key: 'uk:7.1:1', part: null, stage: 'attempt' }, { key: 'uk:12.8:1', part: 'ч. 2' }],
  casemods: { recid: true },
  recent: ['pk:17:1', 'uk:10.5:1'],
  quiz: { right: 7, total: 10, wrong: [] },
  exams: [{ at: Date.parse('2026-11-01T12:00:00'), right: 17, total: 20, sec: 600 }],
  proclog: [{ title: 'Задержание', start: Date.parse('2026-11-20T18:00:00'), end: Date.parse('2026-11-20T18:30:00'), log: [] }],
  dbmeta: { orlando: '2026-11-14T13:16:03Z', _rules: '2026-11-14T13:16:03Z' },
};

test('настройки, избранное, дело, недавние, тренажёр и журнал старой версии', async ({ page, boot }) => {
  await boot({ storage: OLD, settings: OLD.settings });
  await expect(page.locator('#brandSub')).toContainText('LSPD');
  await expect(page.locator('html')).not.toHaveClass(/no-motion/); // анимации включены по умолчанию
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--fs'))).toBe('15px');
  await expect(page.locator('#favCount')).toHaveText('2');
  await expect(page.locator('#caseCount')).toHaveText('2');
  await expect(page.locator('#list .memo-strip.mv-full')).toBeVisible();
  // недавние
  await expect(page.locator('#list .row[data-key="pk:17:1"]')).toBeVisible();
  await expect(page.locator('#list .row[data-key="uk:10.5:1"]')).toBeVisible();
  // дело: часть статьи и стадия
  await page.locator('[data-tab="case"]').click();
  await expect(page.locator('#list .case-sum .line')).toHaveText('УК ст. 7.1 (покушение, УК ст. 3.1 ч. 2), УК ст. 12.8 ч. 2');
  await expect(page.locator('#list .cmods .cm.on', { hasText: /покушение/i })).toBeVisible();
  await expect(page.locator('#list .cmods.aggr .cm.on')).toHaveText('Рецидив');
  // журнал и тренажёр
  await page.locator('[data-tab="laws"]').click();
  await expect(page.locator('[data-act="journal"] em')).toHaveText('1');
  await page.locator('[data-act="quiz"]').click();
  await expect(page.locator('#tool .qz-score')).toContainText('✓ 7 из 10 · 70%');
  await expect(page.locator('#tool .qz-exam-row')).toContainText('лучший 17/20');
  await page.keyboard.press('Escape');
  // отыгровки помнят «женский род» и свою строку
  await page.locator('[data-act="rp"]').click();
  await expect(page.locator('#tool')).toContainText('/me проверил документы');
  // после первого сохранения в настройках появляется motion, остальное не тронуто
  const s = await ls(page, 'settings');
  expect(s).toMatchObject({ ...OLD.settings, motion: true });
});

test('повреждённый localStorage не ломает запуск', async ({ page, boot }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('broken')) return;
    sessionStorage.setItem('broken', '1');
    localStorage.setItem('ogh.favs', '{oops');
    localStorage.setItem('ogh.case', 'null');
    localStorage.setItem('ogh.quiz', '"text"');
  });
  await boot();
  await expect(page.locator('#favCount')).toHaveCount(0);
  await page.locator('[data-act="quiz"]').click();
  await expect(page.locator('#tool .qz-q')).toBeVisible();
});
