<script>
  import { useApp } from '../../lib/context.js';

  let { memo: m, ctx = null, i } = $props();
  const app = useApp();
</script>

<div class="row memo-row" class:sel={i === app.sel} class:open={app.memo && app.memo.id === m.id} data-i={i} data-memo-row={m.id} style:--c="#ff8a3d" style:--d="{Math.min(i, 12) * 14}ms" role="option" aria-selected={i === app.sel} tabindex="-1">
  <div class="r-head"><span class="tag">ПАМЯТКА</span><span class="m-emoji">{m.icon}</span></div>
  <div class="r-title">{m.title}</div>
  <div class="r-snip">{#if ctx && ctx.length}<b>{ctx.map((it) => it.doc.short + ' ' + it.num).join(', ')}</b>{' · '}{/if}{m.sub}</div>
</div>
