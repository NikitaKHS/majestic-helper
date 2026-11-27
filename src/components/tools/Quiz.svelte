<script>
  // Тренажёр и экзамен (логика — src/lib/quiz.svelte.js). Клавиши: 1–4 — ответ, Enter — дальше.
  import { useApp } from '../../lib/context.js';
  import { EXAM_N, EXAM_SEC_PER_Q, PASS, SCOPES, cleanTitle, cut, fmtSec } from '../../lib/quiz.svelte.js';
  import { toast } from '../../lib/toast.svelte.js';
  import { rise } from '../../lib/motion.js';

  const app = useApp();
  const qz = app.quiz;
  // экзамен идёт — продолжаем с того же вопроса (время не останавливается)
  if (!qz.exam) qz.next();

  let now = $state(Date.now());
  $effect(() => {
    if (!qz.exam || qz.exam.done) return;
    const t = setInterval(() => {
      now = Date.now();
      if (qz.examLeft(now) <= 0) qz.finishExam();
    }, 1000);
    return () => clearInterval(t);
  });
  const left = $derived(qz.examLeft(now));
  const q = $derived(qz.q);
  const s = $derived(qz.stats);
  const res = $derived(qz.result);
  const scopeLabel = $derived((SCOPES.find((x) => x.id === qz.scope) || {}).label || '');

  function startExam() {
    if (!qz.startExam()) toast('Не из чего составить экзамен — выбери другую тему');
    now = Date.now();
  }
  function choose(i) {
    if (qz.exam && !qz.exam.done) qz.examAnswer(i);
    else qz.answer(i);
  }
  function onkeydown(e) {
    if (app.modal !== 'tool' || document.activeElement?.tagName === 'TEXTAREA') return;
    const digit = /^Digit[1-4]$/.test(e.code) ? +e.code.slice(5) - 1 : -1;
    if (qz.exam && !qz.exam.done) {
      if (digit >= 0 && q && digit < q.opts.length) (e.preventDefault(), qz.examAnswer(digit));
      return;
    }
    if (qz.exam && qz.exam.done) {
      if (e.key === 'Enter') (e.preventDefault(), startExam());
      return;
    }
    if (!q) return;
    if (!q.answered && digit >= 0 && digit < q.opts.length) (e.preventDefault(), qz.answer(digit));
    else if (q.answered && e.key === 'Enter') (e.preventDefault(), qz.next());
  }
  const optCls = (o, i) => (q.answered ? (o.ok ? 'ok' : i === q.pickIdx ? 'bad' : 'dim') : '');
</script>

<svelte:window {onkeydown} />

{#snippet question(exam)}
  {#key q}
    <div class="qz-card" in:rise={{ y: 6, duration: 200 }}>
      {#if q.sit}<div class="qz-sit">{q.sit}</div>{/if}
      <div class="qz-q">{q.text}</div>
      {#if q.sub}<div class="qz-sub">{q.sub}</div>{/if}
      <div class="qz-opts">
        {#each q.opts as o, i (i)}
          <button class="qz-opt {exam ? '' : optCls(o, i)}" disabled={!exam && q.answered} onclick={() => choose(i)}><kbd>{i + 1}</kbd><span>{o.t}</span></button>
        {/each}
      </div>
    </div>
  {/key}
{/snippet}

{#if qz.exam && !qz.exam.done}
  <div class="qz-top">
    <span class="qz-prog">Вопрос <b>{qz.exam.i + 1}</b> из {qz.exam.qs.length}</span>
    <span class="qz-timer" class:low={left <= 60} title="Осталось времени">{fmtSec(left)}</span>
    <button class="btn small ghost" onclick={() => qz.finishExam()}>Завершить</button>
  </div>
  <div class="qz-bar"><i style:transform="scaleX({qz.exam.i / qz.exam.qs.length})"></i></div>
  {@render question(true)}
  <small class="hint">Ответ сразу засчитывается, правильные варианты — в разборе после экзамена.</small>
{:else if res}
  <div class="qz-result {res.pass ? 'ok' : 'bad'}" in:rise>
    <b>{res.right} из {res.total}</b><span>{res.pct}% · {fmtSec(res.sec)}</span>
    <em>{res.pass ? 'Зачёт' : 'Незачёт'} <small>(порог {Math.round(PASS * 100)}%)</small></em>
  </div>
  {#if res.wrong.length}
    <h4 class="chg-h">Разбор ошибок · {res.wrong.length}</h4>
    {#each res.wrong as x (x.n)}
      <div class="qz-rev">
        {#if x.sit}<div class="qz-rev-s">{x.sit}</div>{/if}
        <div class="qz-rev-q">{x.text}{#if x.sub} <span>{cut(x.sub, 120)}</span>{/if}</div>
        <div class="qz-rev-a bad">✕ {x.answered ? x.opts[x.pickIdx].t : 'нет ответа — время вышло'}</div>
        <div class="qz-rev-a ok">✓ {x.opts.find((o) => o.ok).t}</div>
        {#if x.item}<button class="cs-ref" onclick={() => app.reveal(x.item)}>{app.ref(x.item, x.refPart || undefined)}</button>{/if}
      </div>
    {/each}
  {:else}
    <div class="empty"><b>Без ошибок</b>Все ответы верные.</div>
  {/if}
  <div class="qz-btns">
    <button class="btn small primary" onclick={startExam}>Ещё экзамен <kbd>Enter</kbd></button>
    <button class="btn small" onclick={() => qz.exitExam()}>Обычный режим</button>
  </div>
{:else}
  <div class="qz-top">
    <div class="qz-scope">
      {#each qz.scopes as x (x.id)}
        <button class="cm" class:on={qz.scope === x.id} onclick={() => qz.setScope(x.id)}>{x.id === 'fac' && app.faction ? app.faction.short : x.label}</button>
      {/each}
    </div>
    <span class="qz-score" title="Правильных ответов за всё время">✓ {s.right} из {s.total}{s.total ? ` · ${Math.round((s.right / s.total) * 100)}%` : ''}</span>
  </div>
  <div class="qz-exam-row">
    <button class="btn small primary" onclick={startExam}>Экзамен: {EXAM_N} вопросов за {Math.round((EXAM_N * EXAM_SEC_PER_Q) / 60)} мин</button>
    <small>по теме «{scopeLabel}»{qz.best ? ` · лучший ${qz.best.right}/${qz.best.total}` : ''}{qz.exams.length ? ` · последний ${qz.exams[0].right}/${qz.exams[0].total}` : ''}</small>
  </div>
  {#if !q}
    <div class="empty"><b>Нет вопросов</b>В этой теме не из чего составить вопрос — выбери другую.</div>
  {:else}
    {@render question(false)}
    {#if q.answered}
      {@const ok = q.opts[q.pickIdx].ok}
      {@const it = q.item}
      {@const body = q.refBody ? cut(q.refBody, 420) : it ? cut(it.parts.map((p) => p.t).join(' '), 260) : ''}
      <div class="qz-exp {ok ? 'ok' : 'bad'}" in:rise={{ y: 6, duration: 200 }}>
        <b>{ok ? 'Верно' : 'Неверно'}</b>
        {#if it}
          <div><b>{app.ref(it, q.refPart || undefined)}</b> — {cut(cleanTitle(it), 140)}</div>
          {#if body}<small>{body}</small>{/if}
        {/if}
        {#if q.why}<div>{q.why}</div>{/if}
        <div class="qz-btns">
          {#if it}<button class="btn small" onclick={() => app.reveal(it)}>Открыть статью</button>{/if}
          <button class="btn small primary" onclick={() => qz.next()}>Дальше <kbd>Enter</kbd></button>
        </div>
      </div>
    {/if}
  {/if}
{/if}
