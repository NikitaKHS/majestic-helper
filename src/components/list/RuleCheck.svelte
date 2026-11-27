<script>
  // Сверка с правилами проекта: «задержал сотрудника lspd» → предупреждение со ссылкой на ПГО.
  import Icon from '../Icon.svelte';
  import { useApp } from '../../lib/context.js';
  import { rulePenalty } from '../../lib/logic/rulecheck.js';

  let { c, i } = $props();
  const app = useApp();
  const ICON = { warn: 'warn', hint: 'info', ok: 'check' };
  const LABEL = { warn: 'Возможное нарушение', hint: 'Помни правило', ok: 'По правилам' };
  const pen = $derived(rulePenalty(c.item));
</script>

<div class="row rc rc-{c.level}" class:sel={i === app.sel} class:open={app.open === c.item} data-i={i} data-key={c.item.key} style:--d="{Math.min(i, 12) * 14}ms" role="option" aria-selected={i === app.sel} tabindex="-1">
  <div class="rc-ico"><Icon name={ICON[c.level]} /></div>
  <div class="rc-body">
    <div class="rc-top">
      <b>{LABEL[c.level]}</b><span class="tag">{c.item.doc.short} {c.item.num}</span>
      {#if pen && c.level !== 'ok'}<span class="rc-pen">{pen}</span>{/if}
    </div>
    <div class="rc-why">{c.why}</div>
  </div>
</div>
