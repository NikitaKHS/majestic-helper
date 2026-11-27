<script>
  // «Что изменилось» в последнем обновлении базы: изменённые, новые и удалённые статьи по документам.
  import { useApp } from '../../lib/context.js';
  import { CHANGES_DAYS } from '../../lib/logic/changes.js';
  import { fmtDate, titleOf } from '../../lib/format.js';

  const app = useApp();
  const r = $derived(app.changesRec);
  const when = $derived(r ? new Date(r.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
  /** Статьи по документам: [{doc, items}] */
  function group(keys) {
    const byDoc = new Map();
    for (const it of keys.map((k) => app.idx.byKey.get(k)).filter(Boolean)) {
      if (!byDoc.has(it.doc)) byDoc.set(it.doc, []);
      byDoc.get(it.doc).push(it);
    }
    return [...byDoc].map(([doc, items]) => ({ doc, items }));
  }
</script>

{#snippet groupList(keys, mark)}
  {#each group(keys) as g (g.doc.id)}
    <div class="chg-doc"><span class="tag" style:--c={g.doc.color}>{g.doc.short}</span>{g.doc.title}</div>
    {#each g.items as it (it.key)}
      <button class="chg-item" style:--c={g.doc.color} onclick={() => app.reveal(it)}>
        <b>{it.num}</b><span>{titleOf(it).slice(0, 110)}</span><i class="chg {mark}">{mark === 'added' ? 'новое' : 'изменено'}</i>
      </button>
    {/each}
  {/each}
{/snippet}

{#if !r}
  <div class="empty"><b>Изменений нет</b>За последние {CHANGES_DAYS} дней база не менялась.</div>
{:else}
  <p class="hint">Обнаружено {when}{r.source ? ` (${r.source})` : ''}, база от {fmtDate(r.dbDate)}. Клик — открыть статью: новое подсвечено зелёным, удалённое зачёркнуто.</p>
  {#if r.changed.length}
    <h4 class="chg-h">Изменено · {r.changed.length}</h4>
    {@render groupList(r.changed.map((c) => c.key), 'changed')}
  {/if}
  {#if r.added.length}
    <h4 class="chg-h">Новое · {r.added.length}</h4>
    {@render groupList(r.added, 'added')}
  {/if}
  {#if r.removed.length}
    <h4 class="chg-h">Удалено · {r.removed.length}</h4>
    {#each r.removed as x, k (k)}
      <div class="chg-rm"><b>{x.key.split(':').slice(0, 2).join(' ')}</b> {x.text.split('\n')[0].slice(0, 140)}</div>
    {/each}
  {/if}
{/if}
