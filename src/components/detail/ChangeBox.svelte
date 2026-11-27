<script>
  // «Что поменяли» в статье после обновления базы: пословное сравнение со старым текстом.
  import { useApp } from '../../lib/context.js';
  import { markOf, oldTextOf, itemText, wordDiff } from '../../lib/logic/changes.js';
  import { fmtDate } from '../../lib/format.js';

  let { item: it } = $props();
  const app = useApp();
  const m = $derived(markOf(app.changes, it.key));
  const old = $derived(m === 'changed' ? oldTextOf(app.changes, it.key) : null);
  const when = $derived(app.changes ? fmtDate(app.changes.at) : '');
</script>

{#if m === 'added'}
  <div class="chg-box"><b>Новая статья</b> — появилась при обновлении базы {when}</div>
{:else if m && old == null}
  <div class="chg-box"><b>Изменена</b> при обновлении базы {when}</div>
{:else if m}
  <details class="chg-box">
    <summary><b>Изменена {when}</b> — показать, что поменяли</summary>
    <div class="chg-legend"><del>было</del> <ins>стало</ins></div>
    <!-- wordDiff экранирует оба текста сам -->
    <div class="chg-diff">{@html wordDiff(old, itemText(it))}</div>
  </details>
{/if}
