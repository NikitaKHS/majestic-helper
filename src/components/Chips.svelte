<script>
  // Фильтр кодекса / категории правил. Колесо мыши листает ленту вбок, края затухают, когда есть что листать.
  import { useApp } from '../lib/context.js';
  import { sortedDocs } from '../lib/law.js';
  import { RULE_CATS } from '../lib/logic/rulecheck.js';
  import { kindOfTab } from '../lib/list-model.js';

  const app = useApp();
  const visible = $derived(!!app.idx && (app.tab === 'laws' || app.tab === 'rules'));
  const docs = $derived(visible ? sortedDocs(app.idx, kindOfTab(app.tab), app.settings.faction) : []);
  const cur = $derived(app.docF[app.tab]);

  let el = $state();
  let fl = $state(false), fr = $state(false);
  function fade() {
    if (!el) return;
    fl = el.scrollLeft > 4;
    fr = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
  }
  function wheel(e) {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    el.scrollBy({ left: e.deltaY, behavior: 'auto' });
    e.preventDefault();
  }
  $effect(() => {
    const node = el; // к моменту очистки bind:this уже обнулён
    if (!node) return;
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  });
  // активный фильтр — в видимую часть ленты
  $effect(() => {
    void cur;
    void docs;
    queueMicrotask(() => {
      el?.querySelector('.chip.active')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      fade();
    });
  });
</script>

<svelte:window onresize={fade} />

{#if visible}
  <div class="chips" class:fl class:fr id="chips" bind:this={el} onscroll={fade}>
    <button class="chip" class:active={!cur} onclick={() => app.setDocFilter(null)}>Все</button>
    {#if app.tab === 'rules'}
      {#each RULE_CATS as c (c.id)}
        <button class="chip cat" class:active={cur === 'cat:' + c.id} title={c.full} onclick={() => app.setDocFilter('cat:' + c.id)}>{c.title}</button>
      {/each}
      <span class="chip-sep"></span>
    {/if}
    {#each docs as d (d.id)}
      <button class="chip" class:active={cur === d.id} style:--c={d.color} title={d.title} data-doc={d.id} onclick={() => app.setDocFilter(d.id)}><i></i>{d.short}</button>
    {/each}
  </div>
{/if}
