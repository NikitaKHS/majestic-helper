<script>
  import Icon from './Icon.svelte';
  import { useApp } from '../lib/context.js';
  import { PLACEHOLDERS } from '../lib/app.svelte.js';

  const app = useApp();
  let el = $state();
  $effect(() => {
    app.searchEl = el;
  });
  const meta = $derived(app.list.meta);
</script>

<div class="searchbar">
  <Icon name="search" class="s-ico" />
  <input
    id="q"
    bind:this={el}
    type="text"
    autocomplete="off"
    spellcheck="false"
    aria-label="Поиск по законам и правилам"
    placeholder={PLACEHOLDERS[app.tab] || PLACEHOLDERS.laws}
    value={app.q}
    oninput={(e) => app.setQuery(e.currentTarget.value)}
  />
  <span class="s-meta" id="sMeta">{#if meta}<b>{meta.count}</b> · {meta.ms < 1 ? '<1' : meta.ms.toFixed(0)} мс{/if}</span>
  <button class="ib small" id="btnClear" title="Очистить (Esc)" onclick={() => { app.clearQuery(); app.focusSearch(); }}><Icon name="x" /></button>
</div>
