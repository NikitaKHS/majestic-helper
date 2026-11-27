<script>
  import { useApp } from '../../lib/context.js';
  import { plural } from '../../lib/format.js';

  let { title, tiles, isRules } = $props();
  const app = useApp();
  const unit = (n) => plural(n, isRules ? 'пункт' : 'статья', isRules ? 'пункта' : 'статьи', isRules ? 'пунктов' : 'статей');
</script>

<div class="sect">{title}</div>
<div class="grid">
  {#each tiles as { i, doc: d } (d.id)}
    <div class="tile" class:sel={i === app.sel} data-i={i} data-doc-tile={d.id} style:--c={d.color} style:--d="{Math.min(i, 16) * 12}ms" role="option" aria-selected={i === app.sel} tabindex="-1">
      <div class="t-top"><span class="t-ico">{d.icon}</span><span class="t-short">{d.short}</span></div>
      <div class="t-name">{d.title}</div>
      <div class="t-count">{d.count} {unit(d.count)}</div>
    </div>
  {/each}
</div>
