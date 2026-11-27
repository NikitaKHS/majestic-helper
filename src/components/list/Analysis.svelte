<script>
  // Карточка «Разбор ситуации» (данные — src/lib/analysis-view.js).
  import Rich from '../Rich.svelte';
  import { useApp } from '../../lib/context.js';
  import { stars } from '../../lib/format.js';
  import { copy } from '../../lib/clipboard.js';
  import { rise } from '../../lib/motion.js';

  /** @type {{ data: ReturnType<typeof import('../../lib/analysis-view.js').buildAnalysis> }} */
  let { data } = $props();
  const app = useApp();
  const m = $derived(data.main);
  const allIn = $derived(m ? m.caseKeys.every((k) => app.caseKeys.has(k)) : false);
  const open = (ref) => app.openKey(ref.key, ref.part);
</script>

{#snippet refBtn(r)}
  <button class="cs-ref" title="Открыть" data-act="an-open" onclick={() => open(r)}>{r.label}</button>
{/snippet}

<div class="an" in:rise={{ y: 6, duration: 240 }}>
  <div class="an-h">Разбор ситуации{data.facShort ? ' · ' + data.facShort : ''}</div>

  {#each data.cases as c (c.id)}
    <div class="an-case">
      <b class="an-verdict">{c.verdict}</b>
      <ul>
        {#each c.points as pt, k (k)}
          <li class:bad={pt.bad}>
            {pt.text} {@render refBtn(pt.ref)}{#if pt.pen}<span class="an-pen {pt.pen.kind}">{pt.pen.text}</span>{/if}
          </li>
        {/each}
      </ul>
      {#if c.todo.length}
        <div class="an-todo"><span class="an-l">Что делать</span><ol>{#each c.todo as t, k (k)}<li>{t}</li>{/each}</ol></div>
      {/if}
    </div>
  {/each}

  {#if m}
    {#if m.eps.length}
      <div class="an-eps">
        <span class="an-l">По эпизодам</span>
        {#each m.eps as e (e.item.key)}
          <div class="an-ep">
            <span class="an-ep-l">{e.label}</span>
            <button class="cs-ref" data-act="an-open" onclick={() => app.openItem(e.item)}>{e.item.doc.short} {e.item.num}{e.item.stars ? ' ' + stars(e.item.stars) : ''} · {e.title}</button>
          </div>
        {/each}
        {#if m.total.length}<div class="an-ep-tot">{#each m.total as part, k (k)}{#if k}{' · '}{/if}<Rich parts={part} />{/each}</div>{/if}
      </div>
    {/if}
    <button class="an-main" data-act="an-open" onclick={() => app.openItem(m.item)}>
      <span class="an-l">Похоже на</span>
      <span><b>{m.item.doc.short} {m.item.num}</b>{#if m.item.stars} <span class="an-stars">{stars(m.item.stars)}</span>{/if} {m.title}</span>
    </button>
    <div class="an-rows">
      {#each m.rows as row, k (k)}
        <div class="an-row">
          <span class="an-l">{row.label}</span>
          <div>
            {#if row.verdict}<span class={row.verdict.ok ? 'an-ok' : 'an-no'}>{row.verdict.ok ? '✓' : '✕'} {row.verdict.text}</span>{' '}{/if}
            {#if row.rich}{#each row.rich as part, j (j)}{#if j}{' · '}{/if}<Rich parts={part} />{/each}{:else if row.title}<span title={row.title}>{row.text}</span>{:else}{row.text}{/if}
            {#each row.refs || [] as r, j (j)}{' '}{@render refBtn(r)}{/each}
          </div>
        </div>
      {/each}
    </div>
    {#if m.alts.length}
      <div class="an-alt">
        <span class="an-l">Ещё подходит</span>
        {#each m.alts as a (a.item.key)}
          <button class="cs-ref" data-act="an-open" onclick={() => app.openItem(a.item)}>{a.item.doc.short} {a.item.num} · {a.title}</button>
        {/each}
      </div>
    {/if}
  {/if}

  <div class="an-act">
    {#if m && m.canDetain}
      <button class="btn small primary" data-act="proc-detain" onclick={() => app.procStart('detain')}>Начать задержание <kbd>{app.settings.hkDetain}</kbd></button>
    {/if}
    {#if m}
      {#if m.caseKeys.length > 1}
        <button class="btn small" data-act="an-case-all" onclick={() => app.addAllToCase(m.caseKeys)}>{allIn ? 'Все в деле' : 'Все в дело'}</button>
      {:else}
        <button class="btn small" data-act="an-case" onclick={() => app.toggleCase(m.item)}>{allIn ? 'Уже в деле' : 'В дело'}</button>
      {/if}
    {/if}
    <button class="btn small ghost" data-act="an-copy" title="Коротко: статьи, наказание, КПЗ, основание — для рапорта или чата" onclick={() => copy(data.copyText, 'разбор')}>Скопировать</button>
  </div>
  <small class="an-note">Подсказка по тексту законов — решение принимаешь ты. Сомневаешься — открой статью.</small>
</div>
