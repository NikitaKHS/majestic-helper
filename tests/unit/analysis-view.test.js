import { describe, it, expect } from 'vitest';
import { buildAnalysis } from '../../src/lib/analysis-view.js';
import { factionOf } from '../../src/lib/logic/memos.js';
import { loadIdx } from '../helpers/db.js';

const idx = loadIdx();
const analyse = (q, fac = null, mode = 'num-doc') => {
  const r = idx.search(q, (it) => it.kind === 'law');
  return buildAnalysis(r, { idx, q, fac: factionOf(fac), mode });
};

describe('buildAnalysis', () => {
  it('нет готового разбора и главной статьи — null', () => {
    expect(analyse('zzzz')).toBeNull();
    expect(analyse('угон')).toBeNull(); // поиск по тексту — без главной статьи
  });

  it('готовый разбор «маска»: вердикт, пункты со ссылками, что делать', () => {
    const a = analyse('маска');
    expect(a.main).toBeNull();
    expect(a.facShort).toBe('');
    expect(a.cases).toHaveLength(1);
    const c = a.cases[0];
    expect(c.id).toBe('mask');
    expect(c.verdict).toMatch(/Маска сама по себе/);
    expect(c.points.length).toBeGreaterThan(1);
    for (const p of c.points) {
      expect(p.ref.key).toMatch(/^[a-z_]+:[\d.]+:\d+$/);
      expect(typeof p.ref.label).toBe('string');
      expect(typeof p.bad).toBe('boolean');
    }
    // наказание за правило: «за нарушение — …»
    expect(c.points.some((p) => p.pen && p.pen.kind === 'rule' && p.pen.text.startsWith('за нарушение — '))).toBe(true);
    expect(c.todo.length).toBe(3);
    const lines = a.copyText.split('\n');
    expect(lines[0]).toMatch(/^Человек в маске: .+ \(ПГО 1\.20, /);
    expect(lines.slice(1)).toEqual(c.todo.map((t, k) => `${k + 1}. ${t}`));
  });

  it('наказание за одну и ту же норму показывается один раз', () => {
    for (const c of analyse('миранда').cases) {
      const labels = c.points.filter((p) => p.pen).map((p) => p.ref.label);
      expect(new Set(labels).size).toBe(labels.length);
    }
  });

  it('ситуация с несколькими эпизодами: главная статья, эпизоды, итог', () => {
    const a = analyse('угнал машину и стрелял', 'lspd');
    expect(a.facShort).toBe('LSPD');
    const m = a.main;
    expect(m.item.key).toBe('uk:10.5:1');
    expect(m.rows.map((r) => r.label)).toEqual(['Наказание', 'Оформление', 'Ты — LSPD', 'Основание']);
    const you = m.rows[2];
    expect(you.verdict.ok).toBe(true);
    expect(you.refs.every((r) => 'key' in r && 'label' in r)).toBe(true);
    expect(m.rows[1].rich.length).toBe(2);
    expect(m.eps.map((e) => e.item.key)).toEqual(['uk:10.5:1', 'uk:12.8.1:1']);
    expect(m.eps.map((e) => e.label)).toEqual(['угон', 'стрельба']);
    expect(m.total.length).toBeGreaterThan(0);
    expect(m.caseKeys).toEqual(['uk:10.5:1', 'uk:12.8.1:1']);
    expect(m.canDetain).toBe(true);
    expect(m.alts.every((x) => x.item !== m.item && x.item.kind === 'law')).toBe(true);
    expect(m.alts.length).toBeLessThanOrEqual(2);
    expect(a.copyText).toBe(
      'Эпизоды: угон — УК 10.5; стрельба — УК 12.8.1\nСрок: 4 года поглощением, сложением до 7 лет · боло 4 ур. · КПЗ до 40 мин\nОснование: ПК 16 ч.2',
    );
  });

  it('без профиля: «Кто ведёт», нельзя задерживать, нет основания', () => {
    const m = analyse('угнал машину и стрелял').main;
    expect(m.rows.map((r) => r.label)).not.toContain('Основание');
    const who = m.rows.find((r) => r.label === 'Кто ведёт');
    if (who) {
      expect(who.verdict).toBeNull();
      expect(who.text).toBeTruthy();
    }
    expect(m.canDetain).toBe(false);
  });

  it('фракция без права задержания (EMS) — canDetain false и без основания', () => {
    const a = analyse('угнал машину и стрелял', 'ems');
    expect(a.main.canDetain).toBe(false);
    expect(a.main.rows.map((r) => r.label)).not.toContain('Основание');
  });

  it('одна статья: копия «статья — название, наказание, оформление»', () => {
    const a = analyse('избил сотрудника lspd', 'fib');
    expect(a.cases.map((c) => c.id)).toEqual(['gov']);
    expect(a.main.item.key).toBe('uk:17.2:1');
    expect(a.main.eps).toEqual([]);
    expect(a.main.total).toEqual([]);
    expect(a.main.caseKeys).toEqual(['uk:17.2:1']);
    expect(a.main.title.length).toBeLessThanOrEqual(111);
    const lines = a.copyText.split('\n');
    expect(lines).toContain('Основание: ПК 16 ч.2');
    expect(lines.some((l) => l.startsWith('УК 17.2 — '))).toBe(true);
    expect(lines.some((l) => l.startsWith('Наказание: '))).toBe(true);
    expect(lines).toContain('КПЗ до 40 мин (ПГО 1.21) · боло 4 ур. (ПК 27)');
  });

  it('примечания обрезаются до 240 символов', () => {
    const a = analyse('избил сотрудника lspd', 'fib');
    for (const r of a.main.rows) if (r.text && !['Наказание', 'Основание', 'Госслужащий'].includes(r.label)) expect(r.text.length).toBeLessThanOrEqual(241);
  });
});
