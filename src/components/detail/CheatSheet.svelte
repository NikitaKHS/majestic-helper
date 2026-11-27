<script>
  // Шпаргалка в правой панели: сроки и порядок задержания/ареста из базы (procSpec), КПЗ по звёздам.
  import { useApp } from '../../lib/context.js';
  import { memosFor } from '../../lib/logic/memos.js';
  import { splitRefs } from '../../lib/law.js';
  import { SERVERS } from '../../lib/format.js';

  const app = useApp();
  const fac = $derived(app.faction);
  const s = $derived(app.spec);
  const police = $derived(!fac || fac.proc);
  const mode = $derived(!s || !police ? 'memos' : s.ok ? 'full' : 'other');
  const pick = (re) => app.idx.items.filter((i) => i.docId === 'pk' && i.kind === 'law' && re.test(i.title)).slice(0, 4);
  const arts = $derived(mode === 'other' ? [...pick(/порядок задержан|процесс задержан|процедур\S* задержан/i), ...pick(/порядок арест|процедур\S* арест/i), ...pick(/^права задерж/i)] : []);
  const lawSteps = (steps) => steps.filter((x) => !x.kind);
  const stepRefs = (steps) => [...new Set(lawSteps(steps).map((x) => x.ref))];
</script>

{#snippet refs(list)}
  {#each splitRefs(app.idx, list) as r, k (k)}
    {#if r.it}
      <button class="cs-ref" data-act="cs-open" title="Открыть" onclick={() => app.openItem(r.it, r.part || null)}>{r.label}</button>
    {:else}
      <span class="cs-ref">{r.label}</span>
    {/if}
  {/each}
{/snippet}

{#snippet kpz()}
  <div class="cs-h">КПЗ по звёздам розыска {@render refs(s.kpzPer.ref)}</div>
  <div class="cs-stars">
    {#each [1, 2, 3, 4, 5] as n (n)}<div><span>{'★'.repeat(n)}</span><b>{n * s.kpzPer.min}</b><small>мин</small></div>{/each}
  </div>
{/snippet}

{#snippet top(withProc)}
  <div class="cs-top">
    <h3>Шпаргалка{fac ? ' · ' + fac.short : ''}</h3>
    {#if withProc}<button class="btn small primary" data-act="proc-detain" onclick={() => app.procStart('detain')}>Начать задержание <kbd>{app.settings.hkDetain}</kbd></button>{/if}
  </div>
{/snippet}

<div class="cs">
  {#if mode === 'other'}
    {@render top(true)}
    <div class="cs-note">Сроки и порядок здесь выверены по законам Orlando. На сервере {SERVERS[app.settings.server]} кодекс устроен иначе — чек-лист покажет только шаги из практики и твои пункты, а порядок смотри в статьях:</div>
    {#if arts.length}
      <div class="cs-arts">
        {#each arts as i (i.key)}<button class="cs-art" data-act="cs-open" onclick={() => app.openItem(i)}><b>ПК {i.num}</b><span>{i.title.slice(0, 90)}</span></button>{/each}
      </div>
    {/if}
    {@render kpz()}
  {:else if mode === 'full'}
    {@render top(true)}
    <div class="cs-grid">
      {#each [[s.hour, 'процессуальный час', ''], [s.lawyer, 'ждать гос. адвоката', 'час замораживается'], [s.call, 'телефонный звонок', ''], [s.prosecutor, 'ждать прокурора', 'если задержан госслужащий']] as [o, label, sub] (label)}
        <div class="cs-t"><b>{o.min}<small>{' мин'}</small></b><span>{label}</span>{#if sub}<em>{sub}</em>{/if}<div>{@render refs(o.ref)}</div></div>
      {/each}
    </div>
    {@render kpz()}
    {#each [['Порядок задержания', s.detain], ['Порядок ареста', s.arrest]] as [title, steps] (title)}
      <div class="cs-h">{title} {#each stepRefs(steps) as r (r)}{@render refs(r)}{' '}{/each}</div>
      <ol class="cs-steps">{#each lawSteps(steps) as x (x.key)}<li>{x.text}</li>{/each}</ol>
    {/each}
  {:else}
    {@render top(false)}
    <div class="cs-memos">
      {#each memosFor(app.settings.faction) as m (m.id)}
        <button class="memo-chip" data-act="cs-memo" onclick={() => app.openMemo(m)}><span>{m.icon}</span>{m.title}</button>
      {/each}
    </div>
  {/if}
  <div class="cs-h">Быстрый поиск</div>
  <div class="cs-tips">
    <span><code>ук 12.8</code> — статья по номеру</span><span><code>дк 16</code> — любой кодекс</span>
    <span><code>угон</code>, <code>взятка</code> — по смыслу</span><span><kbd>Ctrl+C</kbd> — ссылка на открытую статью</span>
  </div>
</div>
