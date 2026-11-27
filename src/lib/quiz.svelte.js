// Тренажёр: вопросы по ситуациям, УК, ПК (сроки и порядок задержания), правилам и закону своей фракции.
// Всё строится из текущей базы, статистика и «повторять ошибки» — в localStorage (ogh.quiz, ogh.exams).

import { rulePenalty } from './logic/rulecheck.js';
import { SITUATIONS, resolveSituation, situationTitle } from './logic/situations.js';
import { store } from './storage.js';

export const SCOPES = [
  { id: 'mix', label: 'Всё' },
  { id: 'sit', label: 'Ситуации' },
  { id: 'uk', label: 'УК' },
  { id: 'pk', label: 'ПК и сроки' },
  { id: 'rules', label: 'Правила' },
  { id: 'fac', label: 'Закон фракции' },
];
export const EXAM_N = 20, EXAM_SEC_PER_Q = 45, PASS = 0.8;

const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
export const cleanTitle = (it) => it.title.replace(/^[★\s/()FR]+/, '').replace(/\s*\|.*$/, '').trim();
const isOffense = (it) => it.kind === 'law' && (it.stars || /лишени|штраф/i.test(it.penalty || ''));

export const loadStats = () => store.get('quiz', { right: 0, total: 0, wrong: [] });
export const loadExams = () => store.get('exams', []);

/**
 * @param {object} c
 * @param {() => any} c.idx
 * @param {() => any} c.spec
 * @param {() => any} c.faction
 * @param {() => number} [c.random]
 * @param {() => number} [c.clock]
 */
export class QuizSession {
  /** Текущий вопрос: {sit?, text, sub?, opts:[{t, ok}], item?, refPart?, refBody?, why?, key?, answered?, pickIdx?} */
  q = $state.raw(null);
  scope = $state('mix');
  /** Экзамен: {qs, i, start, limit, done, end?} */
  exam = $state.raw(null);
  stats = $state.raw(loadStats());
  exams = $state.raw(loadExams());
  #c;
  #recentSit = [];

  constructor(c) {
    this.#c = { random: Math.random, clock: Date.now, ...c };
  }

  // ---------- случайность ----------
  #rnd(n) { return Math.floor(this.#c.random() * n); }
  #shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.#rnd(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  #pick(a) { return a[this.#rnd(a.length)]; }

  #docItems(docId, f = () => true) {
    // служебные подпункты вида «Обязанность …;» — не статьи
    return this.#c.idx().items.filter((i) => i.docId === docId && i.kind === 'law' && !/;\s*$/.test(i.title) && f(i));
  }
  /** 4 варианта: правильный + 3 других значения того же поля из похожих статей. */
  #options(right, pool, val) {
    const seen = new Set([val(right)]);
    const wrong = [];
    for (const it of this.#shuffle(pool.slice())) {
      const v = val(it);
      if (!v || seen.has(v)) continue;
      seen.add(v);
      wrong.push(v);
      if (wrong.length === 3) break;
    }
    if (wrong.length < 3) return null;
    return this.#shuffle([{ t: val(right), ok: true }, ...wrong.map((t) => ({ t, ok: false }))]);
  }
  #numOpts(right, near) {
    const set = new Set([right]);
    for (const n of this.#shuffle(near.slice())) if (n > 0 && set.size < 4) set.add(n);
    return this.#shuffle([...set].map((n) => ({ t: String(n), ok: n === right })));
  }
  /** С вероятностью 35% повторяем вопрос по статье, где раньше ошибся. */
  #pickWeighted(pool) {
    if (!pool.length) return null;
    const wrong = this.stats.wrong;
    if (wrong.length && this.#c.random() < 0.35) {
      const w = pool.filter((i) => wrong.includes(i.key));
      if (w.length) return this.#pick(w);
    }
    return this.#pick(pool);
  }

  // ---------- генераторы ----------
  gen = {
    // ситуации: «какая статья» и «что делать / законно ли»; норма и фраза сверяются с базой
    sit: () => {
      const f = this.#c.faction();
      const items = this.#c.idx().items;
      const all = SITUATIONS.map((x, i) => ({ x, key: 'sit:' + i })).filter((o) => !o.x.f || !f || o.x.f.includes(f.id));
      let cand = this.#shuffle(all.filter((o) => !this.#recentSit.includes(o.key)));
      const wrong = this.stats.wrong;
      if (wrong.length && this.#c.random() < 0.35) cand = [...cand.filter((o) => wrong.includes(o.key)), ...cand];
      for (const { x, key } of cand) {
        const r = resolveSituation(items, x);
        if (!r) continue;
        let q;
        if (x.find) {
          const opts = this.#options(r.item, r.pool, (it) => `ст. ${it.num} — ${cut(situationTitle(it), 90)}`);
          if (!opts) continue;
          q = { sit: x.s, text: `Какая статья ${r.item.doc.short}?`, opts, item: r.item, key };
        } else {
          q = { sit: x.s, text: x.q, opts: this.#shuffle(x.opts.map((t, i) => ({ t, ok: i === 0 }))), item: r.item, refPart: r.part, refBody: r.text, key };
        }
        this.#recentSit.push(key);
        if (this.#recentSit.length > Math.min(20, all.length - 1)) this.#recentSit.shift();
        return q;
      }
      return null;
    },
    // УК: наказание, название, звёзды
    uk: () => {
      const pool = this.#docItems('uk', isOffense);
      const it = this.#pickWeighted(pool);
      if (!it) return null;
      const kind = this.#rnd(3);
      if (kind === 0 && it.penalty) {
        const opts = this.#options(it, pool, (x) => cut(x.penalty || '', 120));
        if (opts) return { text: `Наказание по ст. ${it.num} УК?`, sub: cleanTitle(it), opts, item: it };
      }
      if (kind === 1 && it.stars) {
        return { text: `Сколько звёзд розыска по ст. ${it.num} УК?`, sub: cleanTitle(it), opts: this.#numOpts(it.stars, [1, 2, 3, 4, 5]).map((o) => ({ ...o, t: '★'.repeat(+o.t) })), item: it };
      }
      const opts = this.#options(it, pool, (x) => 'ст. ' + x.num);
      return opts && { text: 'Какая это статья УК?', sub: cleanTitle(it), opts, item: it };
    },
    // ПК: о чём статья + сроки процесса + порядок задержания
    pk: () => {
      const s = this.#c.spec();
      const kind = this.#rnd(3);
      if (kind === 0 && s) {
        const t = this.#pick([
          ['Сколько минут ждут государственного адвоката?', s.lawyer],
          ['Сколько длится телефонный звонок задержанного (максимум, мин)?', s.call],
          ['Сколько ждут прокурора, если задержан госслужащий (мин)?', s.prosecutor],
          ['Процессуальный час — сколько минут?', s.hour],
          ['КПЗ: сколько минут за одну звезду?', s.kpzPer],
        ]);
        const v = t[1].min;
        return { text: t[0], sub: t[1].ref, opts: this.#numOpts(v, [v - 5, v + 5, v * 2, Math.round(v / 2), v + 10, v - 2, v + 3]), why: `${t[1].ref}: ${v} мин` };
      }
      // только порядок из ПК 17 ч.1 — без шагов практики, своих и ПГО
      const law = s ? s.detain.filter((x) => !x.kind && x.ref === s.detain[0].ref) : [];
      if (kind === 1 && law.length > 4) {
        const k = this.#rnd(law.length - 1);
        const right = law[k + 1];
        const pool = law.filter((_, i) => i !== k + 1 && i !== k);
        const opts = this.#shuffle([{ t: cut(right.text, 110), ok: true }, ...this.#shuffle(pool).slice(0, 3).map((x) => ({ t: cut(x.text, 110), ok: false }))]);
        return { text: 'Порядок задержания: какой шаг идёт следующим?', sub: `После: «${cut(law[k].text, 120)}»`, opts, why: `${right.ref}: шаг ${k + 2} из ${law.length}` };
      }
      const pool = this.#docItems('pk');
      const it = this.#pickWeighted(pool);
      const opts = it && this.#options(it, pool, (x) => cut(cleanTitle(x), 100));
      return opts && { text: `О чём ст. ${it.num} ПК?`, opts, item: it };
    },
    // правила проекта: наказание за нарушение
    rules: () => {
      const pool = this.#c.idx().items.filter((i) => i.kind === 'rule' && rulePenalty(i));
      const it = this.#pickWeighted(pool);
      if (!it) return null;
      const same = pool.filter((x) => x.docId === it.docId);
      const opts = this.#options(it, same.length > 6 ? same : pool, (x) => cut(rulePenalty(x), 80));
      return opts && { text: 'Какое наказание за нарушение?', sub: cut(it.title.split('|')[0].trim(), 260), opts, item: it };
    },
    // закон своей фракции
    fac: () => {
      const f = this.#c.faction();
      const docId = f && f.docs[0];
      if (!docId || docId === 'uk') return null;
      const pool = this.#docItems(docId, (x) => x.parts.length);
      const it = this.#pickWeighted(pool);
      const opts = it && this.#options(it, pool, (x) => cut(cleanTitle(x), 100));
      return opts && { text: `О чём ст. ${it.num} ${it.doc.short}?`, opts, item: it };
    },
  };

  /** Темы, доступные профилю: «Закон фракции» — только если у фракции свой закон. */
  get scopes() {
    const f = this.#c.faction();
    return SCOPES.filter((x) => x.id !== 'fac' || (f && f.docs[0] !== 'uk'));
  }

  #make() {
    const order = this.scope === 'mix' ? this.#shuffle(['sit', 'sit', 'sit', 'uk', 'uk', 'pk', 'pk', 'rules', 'fac']) : [this.scope];
    for (let tries = 0; tries < 12; tries++) {
      const g = this.gen[order[tries % order.length]];
      const r = g && g();
      if (r && r.opts && r.opts.length >= 2) return r;
    }
    return null;
  }
  next() { this.q = this.#make(); }
  setScope(id) {
    this.scope = id;
    this.next();
  }

  /** Ответ: статистика и «повторять ошибки». */
  answer(i) {
    const q = this.q;
    if (!q || q.answered || !q.opts[i]) return;
    const ok = q.opts[i].ok;
    const s = { ...this.stats, wrong: this.stats.wrong.slice() };
    s.total++;
    if (ok) s.right++;
    const key = q.key || (q.item && q.item.key);
    if (key) {
      s.wrong = s.wrong.filter((k) => k !== key);
      if (!ok) s.wrong.unshift(key);
      s.wrong = s.wrong.slice(0, 100);
    }
    this.stats = s;
    store.set('quiz', s);
    this.q = { ...q, answered: true, pickIdx: i };
  }

  // ---------- экзамен: 20 вопросов на время, ответы без подсказок, в конце итог и разбор ----------
  startExam() {
    const qs = [], seen = new Set();
    for (let tries = 0; qs.length < EXAM_N && tries < EXAM_N * 6; tries++) {
      const q = this.#make();
      if (!q) break;
      const id = (q.sit || '') + '|' + q.text + '|' + (q.sub || '');
      if (seen.has(id)) continue;
      seen.add(id);
      qs.push(q);
    }
    if (!qs.length) return false;
    this.exam = { qs, i: 0, start: this.#c.clock(), limit: qs.length * EXAM_SEC_PER_Q * 1000, done: false };
    this.q = qs[0];
    return true;
  }
  examLeft(now = this.#c.clock()) {
    return this.exam ? Math.max(0, Math.ceil((this.exam.start + this.exam.limit - now) / 1000)) : 0;
  }
  examAnswer(i) {
    const ex = this.exam;
    if (!ex || ex.done || !this.q || !this.q.opts[i]) return;
    this.answer(i);
    const qs = ex.qs.slice();
    qs[ex.i] = this.q;
    if (ex.i < qs.length - 1) {
      this.exam = { ...ex, qs, i: ex.i + 1 };
      this.q = qs[ex.i + 1];
    } else {
      this.exam = { ...ex, qs };
      this.finishExam();
    }
  }
  finishExam() {
    const ex = this.exam;
    if (!ex || ex.done) return;
    const end = this.#c.clock();
    this.exam = { ...ex, done: true, end };
    const right = ex.qs.filter((x) => x.answered && x.opts[x.pickIdx].ok).length;
    this.exams = [{ at: ex.start, right, total: ex.qs.length, sec: Math.round((end - ex.start) / 1000) }, ...this.exams].slice(0, 20);
    store.set('exams', this.exams);
  }
  exitExam() {
    this.exam = null;
    this.next();
  }
  /** Итог экзамена: верных, процент, зачёт, ошибки. */
  get result() {
    const ex = this.exam;
    if (!ex || !ex.done) return null;
    const right = ex.qs.filter((x) => x.answered && x.opts[x.pickIdx].ok).length;
    const total = ex.qs.length;
    return {
      right, total, pct: Math.round((right / total) * 100), sec: Math.round((ex.end - ex.start) / 1000),
      pass: right / total >= PASS, wrong: ex.qs.map((x, i) => ({ ...x, n: i })).filter((x) => !x.answered || !x.opts[x.pickIdx].ok),
    };
  }
  get best() {
    return this.exams.length ? this.exams.reduce((a, b) => (b.right / b.total > a.right / a.total ? b : a)) : null;
  }
}

export const fmtSec = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
export { cut };
