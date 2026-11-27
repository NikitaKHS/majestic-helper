<script>
  // Памятки профиля и кнопка «Начать задержание».
  import { useApp } from '../../lib/context.js';
  import { memosFor } from '../../lib/logic/memos.js';

  const app = useApp();
  const fac = $derived(app.faction);
  const withProc = $derived(!fac || fac.proc);
  const mv = $derived(app.settings.memoView || 'auto');
  const NEXT = { auto: 'icons', icons: 'full', full: 'auto' };
  const LABEL = { auto: 'авто', icons: 'значки', full: 'подписи' };
  const memos = $derived(memosFor(app.settings.faction));
</script>

<div class="sect sect-row">
  Памятки{fac ? ` · ${fac.short}` : ''}
  <button class="link mv-toggle" title="Как показывать памятки: авто — значками только в узком окне" onclick={() => (app.settings.memoView = NEXT[mv])}>вид: {LABEL[mv]}</button>
</div>
<div class="memo-strip mv-{mv}">
  {#if withProc && !app.procOn}
    <button class="memo-chip proc-chip" data-act="proc-detain" title="Чек-лист задержания + процессуальный час. Из игры — {app.settings.hkDetain}" onclick={() => app.procStart('detain')}>
      <span>⏱</span><i class="lbl">Начать задержание</i><kbd>{app.settings.hkDetain}</kbd>
    </button>
  {/if}
  {#each memos as m (m.id)}
    <button class="memo-chip" data-memo={m.id} title={m.title} onclick={() => app.openMemo(m)}><span>{m.icon}</span><i class="lbl">{m.title}</i></button>
  {/each}
</div>
