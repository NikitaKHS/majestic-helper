// Инструменты в общем окне (#tool): журнал задержаний, отыгровки /me /do, тренажёр.
// Всё работает от базы и localStorage — ничего не отправляется в игру и в сеть.

import { esc } from './search.js';
import { rulePenalty } from './rulecheck.js';
import { loadJournal, saveJournal, journalText, complaintText, hhmmss, ddmm } from './proc.js';
import { rpFor, rpForm } from './rp.js';
import { SITUATIONS, resolveSituation, situationTitle } from './situations.js';

const rnd = (n) => Math.floor(Math.random() * n);
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a) => a[rnd(a.length)];
const readJSON = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

/**
 * @param {object} c
 * @param {(title:string, render:()=>string, click:(e:Event)=>boolean|void, key?:Function, input?:Function)=>void} c.openTool
 * @param {(text:string, what?:string)=>void} c.copy
 * @param {(t:string,k?:string)=>void} c.toast
 * @param {() => object} c.idx         LawIndex
 * @param {() => object|null} c.spec   procSpec — сроки и шаги задержания
 * @param {() => object|null} c.faction профиль (FACTIONS)
 * @param {object} c.S                 настройки; c.saveS()
 * @param {(it:object)=>void} c.openItem открыть статью в помощнике
 * @param {(it:object, part?:string)=>string} c.refText
 */
export function createTools(c) {
  // ================= журнал задержаний =================
  let confirm = null; // 'clear' | 'del:i' — второе нажатие подтверждает
  function journalHtml() {
    const list = loadJournal();
    const cur = readJSON('ogh.proc', null);
    const entry = (e, i, live) => {
      const dur = Math.max(0, Math.round(((e.end || Date.now()) - e.start) / 60000));
      const log = e.log || [];
      return `<div class="jr${live ? ' live' : ''}">
        <div class="jr-head"><b>${live ? '● Идёт сейчас' : esc(e.title || 'Задержание')}</b>
          <span>${ddmm(e.start)} · ${hhmmss(e.start)}–${e.end ? hhmmss(e.end) : 'сейчас'} · ${dur} мин</span></div>
        <div class="jr-btns">
          <button class="btn small" data-j="copy:${live ? 'live' : i}">Копировать хронологию</button>
          <button class="btn small" data-j="reply:${live ? 'live' : i}" title="Черновик ответа в прокуратуру: нормы ПК по событиям из хронологии + сама хронология">Ответ на жалобу</button>
          ${live ? '' : `<button class="btn small ghost" data-j="del:${i}">${confirm === 'del:' + i ? 'Точно удалить?' : 'Удалить'}</button>`}
        </div>
        <details${live || i === 0 ? ' open' : ''}><summary>Хронология · ${log.length} ${log.length === 1 ? 'запись' : 'записей'}</summary>
          <ol class="jr-log">${log.map((x) => `<li><time>${hhmmss(x.t)}</time><span>${esc(x.text)}</span></li>`).join('')}</ol></details>
      </div>`;
    };
    let html = `<p class="hint">Пишется само: время каждого шага, запрос и прибытие адвоката, заморозка процессуального часа, КПЗ.
      Если на задержание подадут жалобу в прокуратуру — скопируй хронологию и приложи к ответу. Хранится только на этом ПК (последние 50).</p>`;
    if (cur && cur.log) html += entry({ start: cur.began || (cur.log[0] && cur.log[0].t) || Date.now(), log: cur.log }, -1, true);
    if (!list.length && !(cur && cur.log)) html += `<div class="empty"><b>Журнал пуст</b>Начни задержание (<kbd>${esc(c.S.hkDetain)}</kbd>) и заверши его кнопкой ✕ на панели — запись появится здесь.</div>`;
    list.forEach((e, i) => { html += entry(e, i, false); });
    if (list.length) html += `<button class="btn ghost" data-j="clear">${confirm === 'clear' ? 'Точно очистить весь журнал?' : 'Очистить журнал'}</button>`;
    return html;
  }
  function journalClick(e) {
    const b = e.target.closest('[data-j]');
    if (!b) return false;
    const [a, v] = b.dataset.j.split(':');
    const list = loadJournal();
    if (a === 'copy' || a === 'reply') {
      const cur = readJSON('ogh.proc', null);
      const en = v === 'live' ? { title: 'Задержание (идёт)', start: cur.began || cur.log[0].t, log: cur.log } : list[+v];
      if (en) {
        if (a === 'copy') c.copy(journalText(en), 'хронология');
        else c.copy(complaintText(en, c.spec()), 'черновик ответа — допиши поля в [скобках]');
      }
      return false;
    }
    if (a === 'del') {
      if (confirm !== 'del:' + v) { confirm = 'del:' + v; return true; }
      list.splice(+v, 1); saveJournal(list); confirm = null; c.toast('Запись удалена'); return true;
    }
    if (a === 'clear') {
      if (confirm !== 'clear') { confirm = 'clear'; return true; }
      saveJournal([]); confirm = null; c.toast('Журнал очищен'); return true;
    }
    return false;
  }
  function openJournal() { confirm = null; c.openTool('Журнал задержаний', journalHtml, journalClick); }

  // ================= отыгровки =================
  function mirandaLine() {
    const pk17 = c.idx().items.find((i) => i.docId === 'pk' && i.num === '17');
    const p = pk17 && pk17.parts.find((x) => /^ч\. ?3$/.test(x.n));
    const m = p && /["“«]([^"”»]{40,})["”»]/.exec(p.t);
    return m ? m[1].trim() : '';
  }
  function rpHtml() {
    const fem = !!c.S.rpFemale;
    const f = c.faction();
    const line = (t) => `<button class="rp-line" data-rp="${esc(t)}" title="Клик — скопировать">${esc(t)}</button>`;
    let html = `<div class="rp-top"><span class="hint">Клик по строке — скопировано, вставь в чат игры (<kbd>Ctrl+V</kbd>). [В скобках] — допиши своё.</span>
      <label class="check"><input type="checkbox" data-rpf ${fem ? 'checked' : ''}><span>Женский персонаж</span></label></div>`;
    const mir = mirandaLine();
    if (mir && (!f || f.proc)) html += `<div class="rp-g"><h4>Права задержанного (ПК 17 ч.3) — говорить голосом</h4>${line(mir)}</div>`;
    for (const g of rpFor(f && f.id)) html += `<div class="rp-g"><h4>${esc(g.title)}</h4>${g.lines.map((l) => line(rpForm(l, fem))).join('')}</div>`;
    const own = String(c.S.rpOwn || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    html += `<div class="rp-g"><h4>Свои отыгровки</h4>${own.map(line).join('')}
      <textarea class="ta" data-rpown rows="3" spellcheck="false" placeholder="По одной в строке, например:&#10;/me поправил кобуру на поясе">${esc(c.S.rpOwn || '')}</textarea></div>`;
    return html;
  }
  function rpClick(e) {
    const l = e.target.closest('[data-rp]');
    if (l) { c.copy(l.dataset.rp, 'отыгровка'); l.classList.add('done'); return false; }
    const fem = e.target.closest('[data-rpf]');
    if (fem) { c.S.rpFemale = fem.checked; c.saveS(); return true; }
    return false;
  }
  // свои отыгровки: сохраняем по вводу, строки-кнопки обновятся при следующем открытии
  function rpInput(e) { if (e.target.matches('[data-rpown]')) { c.S.rpOwn = e.target.value; c.saveS(); } }
  function openRp() { c.openTool('Отыгровки', rpHtml, rpClick, null, rpInput); }

  // ================= тренажёр =================
  const SCOPES = [
    { id: 'mix', label: 'Всё' },
    { id: 'sit', label: 'Ситуации' },
    { id: 'uk', label: 'УК' },
    { id: 'pk', label: 'ПК и сроки' },
    { id: 'rules', label: 'Правила' },
    { id: 'fac', label: 'Закон фракции' },
  ];
  let q = null; // текущий вопрос {text, sub, opts:[{t, ok}], item, why, answered, pickIdx}
  let scope = 'mix';
  const stats = () => readJSON('ogh.quiz', { right: 0, total: 0, wrong: [] });
  const setStats = (s) => { try { localStorage.setItem('ogh.quiz', JSON.stringify(s)); } catch {} };

  const isOffense = (it) => it.kind === 'law' && (it.stars || /лишени|штраф/i.test(it.penalty || ''));
  // служебные подпункты вида «Обязанность …;» — не статьи, вопросы по ним бессмысленны
  const docItems = (docId, f = () => true) => c.idx().items.filter((i) => i.docId === docId && i.kind === 'law' && !/;\s*$/.test(i.title) && f(i));
  const cleanTitle = (it) => it.title.replace(/^[★\s/()FR]+/, '').replace(/\s*\|.*$/, '').trim();

  /** 4 варианта: правильный + 3 других значения того же поля из похожих статей. */
  function options(right, pool, val) {
    const seen = new Set([val(right)]);
    const wrong = [];
    for (const it of shuffle(pool.slice())) {
      const v = val(it);
      if (!v || seen.has(v)) continue;
      seen.add(v); wrong.push(v);
      if (wrong.length === 3) break;
    }
    if (wrong.length < 3) return null;
    return shuffle([{ t: val(right), ok: true }, ...wrong.map((t) => ({ t, ok: false }))]);
  }
  const numOpts = (right, near) => {
    const set = new Set([right]);
    for (const n of shuffle(near.slice())) { if (n > 0 && set.size < 4) set.add(n); }
    return shuffle([...set].map((n) => ({ t: String(n), ok: n === right })));
  };

  const recentSit = []; // не повторять одну ситуацию подряд

  const GEN = {
    // ситуации: «какая статья» и «что делать / законно ли»; норма и фраза сверяются с базой при показе
    sit() {
      const f = c.faction();
      const items = c.idx().items;
      const all = SITUATIONS.map((x, i) => ({ x, key: 'sit:' + i })).filter((o) => !o.x.f || !f || o.x.f.includes(f.id));
      let cand = shuffle(all.filter((o) => !recentSit.includes(o.key)));
      const wrong = stats().wrong;
      if (wrong.length && Math.random() < 0.35) cand = [...cand.filter((o) => wrong.includes(o.key)), ...cand];
      for (const { x, key } of cand) {
        const r = resolveSituation(items, x);
        if (!r) continue;
        let q;
        if (x.find) {
          const opts = options(r.item, r.pool, (it) => `ст. ${it.num} — ${cut(situationTitle(it), 90)}`);
          if (!opts) continue;
          q = { sit: x.s, text: `Какая статья ${r.item.doc.short}?`, opts, item: r.item, key };
        } else {
          q = { sit: x.s, text: x.q, opts: shuffle(x.opts.map((t, i) => ({ t, ok: i === 0 }))), item: r.item, refPart: r.part, refBody: r.text, key };
        }
        recentSit.push(key);
        if (recentSit.length > Math.min(20, all.length - 1)) recentSit.shift();
        return q;
      }
      return null;
    },
    // УК: наказание, название, звёзды
    uk() {
      const pool = docItems('uk', isOffense);
      const it = pickWeighted(pool);
      if (!it) return null;
      const kind = rnd(3);
      if (kind === 0 && it.penalty) {
        const opts = options(it, pool, (x) => cut(x.penalty || '', 120));
        if (opts) return { text: `Наказание по ст. ${it.num} УК?`, sub: cleanTitle(it), opts, item: it };
      }
      if (kind === 1 && it.stars) {
        return { text: `Сколько звёзд розыска по ст. ${it.num} УК?`, sub: cleanTitle(it), opts: numOpts(it.stars, [1, 2, 3, 4, 5]).map((o) => ({ ...o, t: '★'.repeat(+o.t) })), item: it };
      }
      const opts = options(it, pool, (x) => 'ст. ' + x.num);
      return opts && { text: 'Какая это статья УК?', sub: cleanTitle(it), opts, item: it };
    },
    // ПК: о чём статья + сроки процесса + порядок задержания
    pk() {
      const s = c.spec();
      const kind = rnd(3);
      if (kind === 0 && s) {
        const t = pick([
          ['Сколько минут ждут государственного адвоката?', s.lawyer],
          ['Сколько длится телефонный звонок задержанного (максимум, мин)?', s.call],
          ['Сколько ждут прокурора, если задержан госслужащий (мин)?', s.prosecutor],
          ['Процессуальный час — сколько минут?', s.hour],
          ['КПЗ: сколько минут за одну звезду?', s.kpzPer],
        ]);
        const v = t[1].min;
        return { text: t[0], sub: t[1].ref, opts: numOpts(v, [v - 5, v + 5, v * 2, Math.round(v / 2), v + 10, v - 2, v + 3]), why: `${t[1].ref}: ${v} мин` };
      }
      // только порядок из ПК 17 ч.1 — без шагов практики, своих и ПГО
      const law = s ? s.detain.filter((x) => !x.kind && x.ref === s.detain[0].ref) : [];
      if (kind === 1 && law.length > 4) {
        const k = rnd(law.length - 1);
        const right = law[k + 1];
        const pool = law.filter((_, i) => i !== k + 1 && i !== k);
        const opts = shuffle([{ t: cut(right.text, 110), ok: true }, ...shuffle(pool).slice(0, 3).map((x) => ({ t: cut(x.text, 110), ok: false }))]);
        return { text: 'Порядок задержания: какой шаг идёт следующим?', sub: `После: «${cut(law[k].text, 120)}»`, opts, why: `${right.ref}: шаг ${k + 2} из ${law.length}` };
      }
      const pool = docItems('pk');
      const it = pickWeighted(pool);
      const opts = it && options(it, pool, (x) => cut(cleanTitle(x), 100));
      return opts && { text: `О чём ст. ${it.num} ПК?`, opts, item: it };
    },
    // правила проекта: наказание за нарушение
    rules() {
      const pool = c.idx().items.filter((i) => i.kind === 'rule' && rulePenalty(i));
      const it = pickWeighted(pool);
      if (!it) return null;
      const same = pool.filter((x) => x.docId === it.docId);
      const opts = options(it, same.length > 6 ? same : pool, (x) => cut(rulePenalty(x), 80));
      return opts && { text: 'Какое наказание за нарушение?', sub: cut(it.title.split('|')[0].trim(), 260), opts, item: it };
    },
    // закон своей фракции
    fac() {
      const f = c.faction();
      const docId = f && f.docs[0];
      if (!docId || docId === 'uk') return null;
      const pool = docItems(docId, (x) => x.parts.length);
      const it = pickWeighted(pool);
      const opts = it && options(it, pool, (x) => cut(cleanTitle(x), 100));
      return opts && { text: `О чём ст. ${it.num} ${it.doc.short}?`, opts, item: it };
    },
  };
  /** С вероятностью 35% повторяем вопрос по статье, где раньше ошибся. */
  function pickWeighted(pool) {
    if (!pool.length) return null;
    const wrong = stats().wrong;
    if (wrong.length && Math.random() < 0.35) {
      const w = pool.filter((i) => wrong.includes(i.key));
      if (w.length) return pick(w);
    }
    return pick(pool);
  }
  function nextQuestion() {
    const order = scope === 'mix' ? shuffle(['sit', 'sit', 'sit', 'uk', 'uk', 'pk', 'pk', 'rules', 'fac']) : [scope];
    for (let tries = 0; tries < 12; tries++) {
      const g = GEN[order[tries % order.length]];
      const r = g && g();
      if (r && r.opts && r.opts.length >= 2) { q = r; return; }
    }
    q = null;
  }
  // ---------- экзамен: 20 вопросов на время, ответы без подсказок, в конце итог и разбор ----------
  const EXAM_N = 20, EXAM_SEC_PER_Q = 45, PASS = 0.8;
  let exam = null; // {qs, i, start, limit, done, end}
  let redraw = () => {};
  let tick = null;
  const exams = () => readJSON('ogh.exams', []);
  const fmtSec = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  function startExam() {
    const qs = [], seen = new Set();
    for (let tries = 0; qs.length < EXAM_N && tries < EXAM_N * 6; tries++) {
      nextQuestion();
      if (!q) break;
      const id = (q.sit || '') + '|' + q.text + '|' + (q.sub || '');
      if (seen.has(id)) continue;
      seen.add(id); qs.push(q);
    }
    if (!qs.length) { c.toast('Не из чего составить экзамен — выбери другую тему'); return; }
    exam = { qs, i: 0, start: Date.now(), limit: qs.length * EXAM_SEC_PER_Q * 1000, done: false };
    q = qs[0];
    clearInterval(tick);
    tick = setInterval(() => {
      if (!exam || exam.done) { clearInterval(tick); return; }
      const left = Math.max(0, Math.ceil((exam.start + exam.limit - Date.now()) / 1000));
      const el = document.getElementById('qzTimer');
      if (el) { el.textContent = fmtSec(left); el.classList.toggle('low', left <= 60); }
      if (left <= 0) { finishExam(); redraw(); }
    }, 1000);
  }
  function finishExam() {
    if (!exam || exam.done) return;
    exam.done = true; exam.end = Date.now();
    clearInterval(tick);
    const right = exam.qs.filter((x) => x.answered && x.opts[x.pickIdx].ok).length;
    const list = exams();
    list.unshift({ at: exam.start, right, total: exam.qs.length, sec: Math.round((exam.end - exam.start) / 1000) });
    try { localStorage.setItem('ogh.exams', JSON.stringify(list.slice(0, 20))); } catch {}
  }
  function examAnswer(i) {
    answer(i); // статистика и «повторять ошибки» — как в обычном режиме
    if (exam.i < exam.qs.length - 1) { exam.i++; q = exam.qs[exam.i]; } else finishExam();
  }
  function examHtml() {
    if (!exam.done) {
      const left = Math.max(0, Math.ceil((exam.start + exam.limit - Date.now()) / 1000));
      let html = `<div class="qz-top"><span class="qz-prog">Вопрос <b>${exam.i + 1}</b> из ${exam.qs.length}</span>
        <span class="qz-timer${left <= 60 ? ' low' : ''}" id="qzTimer" title="Осталось времени">${fmtSec(left)}</span>
        <button class="btn small ghost" data-q="exam-stop">Завершить</button></div>
        <div class="qz-bar"><i style="width:${(exam.i / exam.qs.length) * 100}%"></i></div>`;
      html += `${q.sit ? `<div class="qz-sit">${esc(q.sit)}</div>` : ''}<div class="qz-q">${esc(q.text)}</div>${q.sub ? `<div class="qz-sub">${esc(q.sub)}</div>` : ''}<div class="qz-opts">`;
      q.opts.forEach((o, i) => { html += `<button class="qz-opt" data-q="ans:${i}"><kbd>${i + 1}</kbd><span>${esc(o.t)}</span></button>`; });
      return html + `</div><small class="hint">Ответ сразу засчитывается, правильные варианты — в разборе после экзамена.</small>`;
    }
    const total = exam.qs.length;
    const right = exam.qs.filter((x) => x.answered && x.opts[x.pickIdx].ok).length;
    const pct = Math.round((right / total) * 100);
    const sec = Math.round((exam.end - exam.start) / 1000);
    const pass = right / total >= PASS;
    const wrong = exam.qs.filter((x) => !x.answered || !x.opts[x.pickIdx].ok);
    let html = `<div class="qz-result ${pass ? 'ok' : 'bad'}"><b>${right} из ${total}</b><span>${pct}% · ${fmtSec(sec)}</span>
      <em>${pass ? 'Зачёт' : 'Незачёт'} <small>(порог ${Math.round(PASS * 100)}%)</small></em></div>`;
    if (wrong.length) {
      html += `<h4 class="chg-h">Разбор ошибок · ${wrong.length}</h4>`;
      html += wrong.map((x) => {
        const mine = x.answered ? x.opts[x.pickIdx].t : 'нет ответа — время вышло';
        const good = x.opts.find((o) => o.ok).t;
        const ref = x.item ? c.refText(x.item, x.refPart || undefined) : '';
        return `<div class="qz-rev">${x.sit ? `<div class="qz-rev-s">${esc(x.sit)}</div>` : ''}<div class="qz-rev-q">${esc(x.text)}${x.sub ? ` <span>${esc(cut(x.sub, 120))}</span>` : ''}</div>
          <div class="qz-rev-a bad">✕ ${esc(mine)}</div><div class="qz-rev-a ok">✓ ${esc(good)}</div>
          ${ref ? `<button class="cs-ref" data-q="rev-open:${exam.qs.indexOf(x)}">${esc(ref)}</button>` : ''}</div>`;
      }).join('');
    } else html += `<div class="empty"><b>Без ошибок</b>Все ответы верные.</div>`;
    return html + `<div class="qz-btns"><button class="btn small primary" data-q="exam">Ещё экзамен <kbd>Enter</kbd></button><button class="btn small" data-q="exam-exit">Обычный режим</button></div>`;
  }

  function quizHtml() {
    if (exam) return examHtml();
    const s = stats();
    const f = c.faction();
    const scopes = SCOPES.filter((x) => x.id !== 'fac' || (f && f.docs[0] !== 'uk'));
    const ex = exams();
    const best = ex.length ? ex.reduce((a, b) => (b.right / b.total > a.right / a.total ? b : a)) : null;
    let html = `<div class="qz-top"><div class="qz-scope">${scopes.map((x) => `<button class="cm${scope === x.id ? ' on' : ''}" data-q="scope:${x.id}">${x.id === 'fac' && f ? esc(f.short) : x.label}</button>`).join('')}</div>
      <span class="qz-score" title="Правильных ответов за всё время">✓ ${s.right} из ${s.total}${s.total ? ` · ${Math.round((s.right / s.total) * 100)}%` : ''}</span></div>
      <div class="qz-exam-row"><button class="btn small primary" data-q="exam">Экзамен: ${EXAM_N} вопросов за ${Math.round((EXAM_N * EXAM_SEC_PER_Q) / 60)} мин</button>
      <small>по теме «${esc((SCOPES.find((x) => x.id === scope) || {}).label || '')}»${best ? ` · лучший ${best.right}/${best.total}` : ''}${ex.length ? ` · последний ${ex[0].right}/${ex[0].total}` : ''}</small></div>`;
    if (!q) return html + `<div class="empty"><b>Нет вопросов</b>В этой теме не из чего составить вопрос — выбери другую.</div>`;
    html += `${q.sit ? `<div class="qz-sit">${esc(q.sit)}</div>` : ''}<div class="qz-q">${esc(q.text)}</div>${q.sub ? `<div class="qz-sub">${esc(q.sub)}</div>` : ''}<div class="qz-opts">`;
    q.opts.forEach((o, i) => {
      const cls = q.answered ? (o.ok ? ' ok' : i === q.pickIdx ? ' bad' : ' dim') : '';
      html += `<button class="qz-opt${cls}" data-q="ans:${i}"${q.answered ? ' disabled' : ''}><kbd>${i + 1}</kbd><span>${esc(o.t)}</span></button>`;
    });
    html += `</div>`;
    if (q.answered) {
      const ok = q.opts[q.pickIdx].ok;
      const it = q.item;
      const body = q.refBody ? cut(q.refBody, 420) : it ? cut(it.parts.map((p) => p.t).join(' '), 260) : '';
      html += `<div class="qz-exp ${ok ? 'ok' : 'bad'}"><b>${ok ? 'Верно' : 'Неверно'}</b>
        ${it ? `<div><b>${esc(c.refText(it, q.refPart || undefined))}</b> — ${esc(cut(cleanTitle(it), 140))}</div>${body ? `<small>${esc(body)}</small>` : ''}` : ''}
        ${q.why ? `<div>${esc(q.why)}</div>` : ''}
        <div class="qz-btns">${it ? '<button class="btn small" data-q="open">Открыть статью</button>' : ''}<button class="btn small primary" data-q="next">Дальше <kbd>Enter</kbd></button></div></div>`;
    }
    return html;
  }
  function answer(i) {
    if (!q || q.answered) return;
    q.answered = true; q.pickIdx = i;
    const s = stats();
    const ok = q.opts[i].ok;
    s.total++; if (ok) s.right++;
    const key = q.key || (q.item && q.item.key);
    if (key) {
      s.wrong = s.wrong.filter((k) => k !== key);
      if (!ok) s.wrong.unshift(key);
      s.wrong = s.wrong.slice(0, 100);
    }
    setStats(s);
  }
  function quizClick(e) {
    const b = e.target.closest('[data-q]');
    if (!b) return false;
    const [a, v] = b.dataset.q.split(':');
    if (a === 'exam') { startExam(); return true; }
    if (a === 'exam-stop') { finishExam(); return true; }
    if (a === 'exam-exit') { exam = null; clearInterval(tick); nextQuestion(); return true; }
    if (a === 'rev-open') { const x = exam && exam.qs[+v]; if (x && x.item) c.openItem(x.item); return false; }
    if (a === 'ans' && exam && !exam.done) { examAnswer(+v); return true; }
    if (a === 'scope') { scope = v; nextQuestion(); return true; }
    if (a === 'ans') { answer(+v); return true; }
    if (a === 'next') { nextQuestion(); return true; }
    if (a === 'open' && q && q.item) { c.openItem(q.item); return false; }
    return false;
  }
  /** Клавиши в тренажёре: 1–4 — ответ, Enter — дальше. */
  function quizKey(e) {
    if (exam && !exam.done) {
      if (/^Digit[1-4]$/.test(e.code)) { const i = +e.code.slice(5) - 1; if (i < q.opts.length) { examAnswer(i); return true; } }
      return false;
    }
    if (exam && exam.done) { if (e.key === 'Enter') { startExam(); return true; } return false; }
    if (!q) return false;
    if (!q.answered && /^Digit[1-4]$/.test(e.code)) { const i = +e.code.slice(5) - 1; if (i < q.opts.length) { answer(i); return true; } }
    if (q.answered && e.key === 'Enter') { nextQuestion(); return true; }
    return false;
  }
  function openQuiz() {
    if (!exam) nextQuestion(); // экзамен идёт — продолжаем с того же вопроса (время не останавливается)
    redraw = c.openTool('Тренажёр', quizHtml, quizClick, quizKey) || (() => {});
  }

  return { openJournal, openRp, openQuiz };
}
