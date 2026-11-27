<script>
  // Панель процесса задержания / ареста: процессуальный час, таймеры, шаги чек-листа, действия.
  // Используется в окне чек-листа (приложение) и встроенной панелью сверху (браузер).
  import { fmtClock } from '../../lib/format.js';
  import { MIN } from '../../lib/proc/engine.svelte.js';
  import { rise } from '../../lib/motion.js';

  /** @type {{ engine: import('../../lib/proc/engine.svelte.js').ProcEngine, keys: { detain: string, arrest: string } }} */
  let { engine, keys } = $props();
  const v = $derived(engine.view);
  const hourCls = $derived(v && v.stage === 'detain' ? (v.hourLeft <= 0 ? 'over' : v.hourLeft <= 10 * MIN ? 'low' : '') : '');
  const timerCls = (t) => (t.over ? 'over' : t.arrived ? 'ok' : t.left < MIN ? 'low' : '');
  // первый неотмеченный шаг — «следующий»: его отметит горячая клавиша
  const nextIdx = $derived(v ? v.steps.findIndex((x) => !x.done) : -1);
</script>

{#if v}
  <div class="pr" class:open={v.open} in:rise={{ y: -8, duration: 240 }}>
    <div class="pr-top" data-tauri-drag-region>
      {#if v.stage === 'detain'}
        <div class="pr-hour {hourCls}" class:paused={v.paused} data-tauri-drag-region title={v.hourRef}>
          <span class="pr-l" data-tauri-drag-region>Процессуальный час{v.paused ? ' · заморожен' : ''}</span>
          <b data-tauri-drag-region>{v.hourLeft <= 0 ? 'истёк' : fmtClock(v.hourLeft)}</b>
          <i style:transform="scaleX({Math.max(0, Math.min(1, v.hourLeft / v.hourTotal))})"></i>
        </div>
      {:else}
        <div class="pr-hour arrest" data-tauri-drag-region>
          <span class="pr-l" data-tauri-drag-region>Арест</span>
          <b data-tauri-drag-region>{v.doneN}/{v.steps.length}</b>
          <i style:transform="scaleX({v.steps.length ? v.doneN / v.steps.length : 0})"></i>
        </div>
      {/if}
      {#each v.timers as t (t.id)}
        <div class="pr-t {timerCls(t)}" title={t.ref} in:rise={{ y: 4, duration: 180 }}>
          <span>{t.label}</span><b>{t.arrived ? '—' : t.over ? 'время' : fmtClock(t.left)}</b>
          {#if (t.id === 'lawyer' || t.id === 'prosecutor') && !t.arrived && !t.over}
            <button data-pr="arrived:{t.id}" title="Приехал" onclick={() => engine.timerAct(t.id, 'arrived')}>✓</button>
          {/if}
          <button data-pr="remove:{t.id}" title="Убрать" onclick={() => engine.timerAct(t.id, 'remove')}>✕</button>
        </div>
      {/each}
      <div class="pr-ctl">
        <button data-pr="fold" title="Свернуть / развернуть" onclick={() => engine.toggleOpen()}>{v.open ? '▾' : '▸'}</button>
        <button data-pr="stop" title="Завершить процесс" onclick={() => engine.stop()}>✕</button>
      </div>
    </div>
    {#if v.open}
      <div class="pr-body">
        <div class="pr-steps" role="list">
          {#each v.steps as st, i (st.key)}
            <div class="pr-step" class:done={st.done} class:next={i === nextIdx} data-pr="step:{i}" role="checkbox" aria-checked={st.done} tabindex="-1" onclick={() => engine.toggleStep(i)} onkeydown={(e) => e.key === ' ' && engine.toggleStep(i)}>
              <span class="pr-box"></span>
              <span class="pr-txt">
                {st.text}
                {#if st.kind}<em class="pr-tag" class:own={st.kind === 'own'} title={st.kind === 'own' ? 'Свой пункт из настроек' : 'Практика: в законе пункта нет'}>{st.kind === 'own' ? 'свой' : 'практика'}</em>{/if}
                {#if st.why}<small class="pr-why">{st.ref}: {st.why}</small>{/if}
              </span>
            </div>
          {/each}
        </div>
        <div class="pr-acts">
          {#if v.stage === 'detain'}
            <button data-pr="t:lawyer" onclick={() => engine.addTimer('lawyer')}>Адвокат · {v.spec.lawyer.min} мин</button>
            <button data-pr="t:call" onclick={() => engine.addTimer('call')}>Звонок · {v.spec.call.min} мин</button>
            <button data-pr="t:prosecutor" title="Задержан госслужащий / Weazel / частный адвокат" onclick={() => engine.addTimer('prosecutor')}>Прокурор · {v.spec.prosecutor.min} мин</button>
            <button class="pr-main" data-pr="arrest" onclick={() => engine.toArrest()}>Арест ▸</button>
          {:else}
            <span class="pr-kpz">КПЗ:</span>
            {#each [1, 2, 3, 4, 5] as n (n)}
              <button data-pr="kpz:{n}" title="{n * v.spec.kpzPer.min} мин" onclick={() => engine.kpz(n)}>{n}★</button>
            {/each}
          {/if}
        </div>
        <div class="pr-hint">{v.refs} · <kbd>{keys.detain}</kbd> отметить шаг · <kbd>{keys.arrest}</kbd> арест</div>
      </div>
    {/if}
  </div>
{/if}
