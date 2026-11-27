<script>
  // «Дело»: строка для протокола, итог (срок, штрафы, КПЗ, боло) и отягчающие.
  import Icon from '../Icon.svelte';
  import Rich from '../Rich.svelte';
  import { useApp } from '../../lib/context.js';
  import { CASE_AGGR, aggrRef, caseTotals } from '../../lib/case.js';
  import { plural, stars } from '../../lib/format.js';
  import { copy } from '../../lib/clipboard.js';

  let { items } = $props();
  const app = useApp();
  const maxStars = $derived(Math.max(0, ...items.map((c) => c.item.stars || 0)));
  const tot = $derived(caseTotals(app.idx, items, { mods: app.caseMods, mode: app.settings.ref }));
  const line = $derived(app.caseLine());
</script>

<div class="case-sum">
  <div class="line">{line}</div>
  <div class="meta">
    {items.length} {plural(items.length, 'статья', 'статьи', 'статей')}{#if maxStars}{' · макс. розыск '}<span class="stars">{stars(maxStars)}</span>{/if}
  </div>
  <div class="cmods aggr">
    <span>Отягчающие:</span>
    {#each Object.entries(CASE_AGGR) as [id, a] (id)}
      <button class="cm" class:on={app.caseMods[id]} title={aggrRef(app.idx, id, app.settings.ref) || 'УК 5.4'} onclick={() => app.setCaseMod(`aggr:${id}:`)}>{a.label}</button>
    {/each}
  </div>
  {#if tot.parts.length}
    <div class="case-tot">{#each tot.parts as part, k (k)}{#if k}{' · '}{/if}<Rich parts={part} />{/each}</div>
  {/if}
  <div class="btns">
    <button class="btn primary" data-act="case-copy" onclick={() => copy(line, 'строка дела')}><Icon name="copy" />Копировать строку</button>
    <button class="btn" data-act="case-full" onclick={() => copy(app.caseFullText(), 'дело с наказаниями')}><Icon name="text" />С наказаниями</button>
    <button class="btn ghost" data-act="case-clear" onclick={() => app.clearCase()}><Icon name="trash" />Очистить</button>
  </div>
</div>
