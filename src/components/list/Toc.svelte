<script>
  // Оглавление кодекса: главы раскрываются, маленький документ — сразу целиком.
  import Icon from '../Icon.svelte';
  import Row from './Row.svelte';
  import { useApp } from '../../lib/context.js';
  import { plural } from '../../lib/format.js';

  let { doc: d, hint = '', single, chapters } = $props();
  const app = useApp();
  const isOpen = (ch) => single || ch.rows.some((r) => r.i === app.sel || r.item === app.open);
  // глава только раскрывается сама (выбор стрелками, открытая статья), но не схлопывается — это решает пользователь
  function opener(node, on) {
    if (on) node.open = true;
    return { update: (v) => v && (node.open = true) };
  }
</script>

<div class="toc-head">
  {#if !hint}<button class="ib toc-back" title="Все документы (Esc)" onclick={() => app.setDocFilter(null)}><Icon name="left" /></button>{/if}
  <span class="tag" style:--c={d.color}>{d.short}</span>
  <h2>{d.title}</h2>
  <small>{d.count} {plural(d.count, 'статья', 'статьи', 'статей')}{hint ? ' · ' + hint : ''}</small>
</div>
{#each chapters as ch, k (k)}
  <details class="ch" use:opener={isOpen(ch)}>
    <summary>{ch.title}<span class="cnt">{ch.rows.length}</span></summary>
    {#each ch.rows as r (r.item.key)}
      <Row item={r.item} i={r.i} opts={{ noSnip: true, noTag: true }} />
    {/each}
  </details>
{/each}
