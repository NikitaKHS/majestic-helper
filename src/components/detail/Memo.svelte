<script>
  // Памятка: блоки собраны из текущей базы (memos.js buildMemo) — цитата, шаги, примечание, ссылки.
  import Icon from '../Icon.svelte';
  import { useApp } from '../../lib/context.js';
  import { kpzPerStar } from '../../lib/law.js';
  import { titleOf, stars } from '../../lib/format.js';
  import { copy } from '../../lib/clipboard.js';

  let { memo: m } = $props();
  const app = useApp();
  const quoteIdx = $derived(m.blocks.findIndex((b) => b.kind === 'quote'));
  const per = $derived(kpzPerStar(app.idx));
  const ctxYears = (it) => /(\d+)\s*(?:год|лет)/i.exec(it.penalty || '');
  const openRef = (it, part) => app.openItem(it, (part || '').replace(/^ч\.\s*/, '') || null, true);
</script>

{#snippet src(b)}
  {#if b.item}<button class="m-src" data-act="open-ref" title="Открыть статью" onclick={(e) => { e.preventDefault(); openRef(b.item, b.partN); }}>{app.ref(b.item, b.partN)}</button>{/if}
{/snippet}

<div class="d-wrap memo" style:--c="#ff8a3d">
  <div class="d-nav">
    <button class="ib" data-act="back" title="Назад (Esc)" onclick={() => { app.closeDetail(); app.focusSearch(false); }}><Icon name="left" /></button>
    <span class="crumb">Памятка</span>
  </div>
  <div class="memo-head">
    <span class="m-ico">{m.icon}</span>
    <div><div class="d-title" style="margin:0">{m.title}</div><small>{m.sub}</small></div>
  </div>
  <div class="d-actions">
    <button class="btn primary" data-act="pin" title="Окно останется полупрозрачным поверх игры, клики пойдут в игру ({app.settings.hkGhost})" onclick={() => app.toggleGhost()}><Icon name="pin" />Закрепить поверх игры</button>
    {#if m.id === 'arrest'}
      <button class="btn" data-act="proc-detain" title="Чек-лист задержания и процессуальный час" onclick={() => app.procStart('detain')}><Icon name="clock" />Начать задержание <kbd>{app.settings.hkDetain}</kbd></button>
    {/if}
    {#if m.id === 'jail'}
      <button class="btn" data-act="proc-arrest" title="Чек-лист ареста и таймер КПЗ" onclick={() => app.procStart('arrest')}><Icon name="clock" />Начать арест <kbd>{app.settings.hkArrest}</kbd></button>
    {/if}
    {#if quoteIdx >= 0}
      <button class="btn" data-act="copy-quote" onclick={() => copy(m.blocks[quoteIdx].text, m.blocks[quoteIdx].title)}><Icon name="copy" />Копировать Миранду</button>
    {/if}
  </div>

  {#if m.ctx}
    <div class="m-block ctx">
      <div class="m-label">По запросу</div>
      {#each m.ctx as it (it.key)}
        {@const yrs = ctxYears(it)}
        {@const inCase = app.caseKeys.has(it.key)}
        <div class="m-ctx" style:--c={it.doc.color}>
          <button class="m-ref" data-act="open-ref" onclick={() => openRef(it)}><b>{it.doc.short} {it.num}</b><span>{titleOf(it).slice(0, 90)}</span></button>
          <div class="m-ctx-meta">
            {#if it.stars}<span class="stars">{stars(it.stars)}</span>{/if}
            {#if (per && it.stars) || yrs}
              <span>
                {#if per && it.stars}КПЗ до <b>{per.min * it.stars} мин</b> <small>({per.it.doc.short} {per.it.num})</small>{/if}{#if per && it.stars && yrs}{' · '}{/if}{#if yrs}боло <b>{yrs[1]} ур.</b>{/if}
              </span>
            {/if}
            <button class="btn small" class:on={inCase} data-act="ctx-case" onclick={() => app.toggleCase(it)}><Icon name="plus" />{inCase ? 'В деле' : 'В дело'}</button>
          </div>
          {#if it.penalty}<div class="m-text">{it.penalty}</div>{/if}
        </div>
      {/each}
    </div>
  {/if}

  {#each m.blocks as b, bi (bi)}
    {#if b.kind === 'quote'}
      <div class="m-quote">
        <div class="m-label">{b.title}{@render src(b)}</div>
        <blockquote>{b.text}</blockquote>
        <button class="ib small p-copy" data-act="copy-quote" title="Скопировать" onclick={() => copy(b.text, b.title)}><Icon name="copy" /></button>
      </div>
    {:else if b.kind === 'steps'}
      {#snippet stepsBody()}
        {#if b.intro}<div class="m-intro">{b.intro}</div>{/if}
        <ol class="m-steps">{#each b.steps as s, k (k)}<li><b>{s.mark}</b><span>{s.text}</span></li>{/each}</ol>
      {/snippet}
      {#if b.collapsed}
        <details class="m-block"><summary class="m-label">{b.title}{@render src(b)}</summary>{@render stepsBody()}</details>
      {:else}
        <div class="m-block"><div class="m-label">{b.title}{@render src(b)}</div>{@render stepsBody()}</div>
      {/if}
    {:else if b.kind === 'note'}
      {#if b.collapsed}
        <details class="m-block note"><summary class="m-label">{b.title}{@render src(b)}</summary><div class="m-text">{b.text}</div></details>
      {:else}
        <div class="m-block note"><div class="m-label">{b.title}{@render src(b)}</div><div class="m-text">{b.text}</div></div>
      {/if}
    {:else if b.kind === 'refs'}
      <div class="m-block refs">
        <div class="m-label">{b.title}</div>
        <div class="m-refs">
          {#each b.items as it (it.key)}
            <button class="m-ref" data-act="open-ref" style:--c={it.doc.color} onclick={() => openRef(it)}><b>{it.doc.short} {it.num}</b><span>{titleOf(it).slice(0, 60)}</span></button>
          {/each}
        </div>
      </div>
    {/if}
  {/each}
  {#if !m.blocks.length}<div class="empty">Нужных статей нет в текущей базе</div>{/if}
</div>
