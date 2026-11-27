<script>
  // Левая колонка: рисует блоки из модели (src/lib/list-model.js).
  // Клик по строке и ПКМ обрабатываются одним обработчиком на всю колонку.
  import Boot from '../Boot.svelte';
  import Row from './Row.svelte';
  import RuleCheck from './RuleCheck.svelte';
  import MemoRow from './MemoRow.svelte';
  import Banners from './Banners.svelte';
  import FactionPick from './FactionPick.svelte';
  import MemoStrip from './MemoStrip.svelte';
  import ToolsStrip from './ToolsStrip.svelte';
  import DocGrid from './DocGrid.svelte';
  import Toc from './Toc.svelte';
  import Analysis from './Analysis.svelte';
  import CaseSummary from './CaseSummary.svelte';
  import CaseMods from './CaseMods.svelte';
  import { useApp } from '../../lib/context.js';
  import { SERVERS } from '../../lib/format.js';

  const app = useApp();
  let el = $state();
  $effect(() => {
    app.listEl = el;
  });

  // ключи блоков: строки сохраняют DOM между запросами — новая выдача анимируется, оставшиеся строки нет
  const keyed = $derived.by(() => {
    const seen = new Set();
    return app.list.blocks.map((b, k) => {
      let key = b.t + ':' + (b.item ? b.item.key : b.c ? b.c.item.key : b.memo ? b.memo.id : b.doc ? b.doc.id : b.text || b.kind || b.title || k);
      if (seen.has(key)) key += ':' + k;
      seen.add(key);
      return { b, key };
    });
  });

  function onclick(e) {
    const row = e.target.closest('[data-i]');
    if (!row || e.target.closest('summary, button, a, select, input')) return;
    app.activate(+row.dataset.i);
  }
  function oncontextmenu(e) {
    e.preventDefault();
    const row = e.target.closest('.row[data-i]');
    if (!row) return;
    const r = app.rows[+row.dataset.i];
    if (r && r.item) app.copyRef(r.item, r.part);
  }
  const removeRow = (b) => (app.tab === 'fav' ? app.toggleFav(b.item) : app.toggleCase(b.item));
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_to_interactive_role -- клавиатура обрабатывается глобально (стрелки, Enter) -->
<section class="list" id="list" tabindex="-1" role="listbox" aria-label="Результаты" bind:this={el} {onclick} {oncontextmenu}>
  {#if app.loadError}
    <div class="empty"><b>Не удалось загрузить базу</b>{app.loadError}</div>
  {/if}
  {#each keyed as { b, key } (key)}
    {#if b.t === 'boot'}
      {#if !app.loadError}<Boot server={SERVERS[app.settings.server]} />{/if}
    {:else if b.t === 'row'}
      <Row item={b.item} i={b.i} opts={b.opts} onremove={() => removeRow(b)} />
    {:else if b.t === 'caseRow'}
      <Row item={b.item} i={b.i} opts={b.opts} onremove={() => removeRow(b)} />
      <CaseMods c={b.c} />
    {:else if b.t === 'rc'}
      <RuleCheck c={b.c} i={b.i} />
    {:else if b.t === 'memo'}
      <MemoRow memo={b.memo} ctx={b.ctx} i={b.i} />
    {:else if b.t === 'analysis'}
      <Analysis data={b.data} />
    {:else if b.t === 'sect'}
      <div class="sect">{b.text}</div>
    {:else if b.t === 'sit'}
      <div class="note sit"><span>Поиск по ситуации:</span>{#each b.concepts as c (c.label)}<i class="cpt" class:mod={c.mod}>{c.label}</i>{/each}</div>
    {:else if b.t === 'note'}
      {#if b.kind === 'widened'}
        <div class="note">В «{b.text}» не найдено — показано по всем документам. <button class="link" onclick={() => app.setDocFilter(null)}>Снять фильтр</button></div>
      {:else}
        <div class="note">Раскладка исправлена: <b>{b.text}</b></div>
      {/if}
    {:else if b.t === 'grid'}
      <DocGrid title={b.title} tiles={b.tiles} isRules={b.isRules} />
    {:else if b.t === 'toc'}
      <Toc doc={b.doc} hint={b.hint} single={b.single} chapters={b.chapters} />
    {:else if b.t === 'banners'}
      <Banners />
    {:else if b.t === 'facPick'}
      <FactionPick />
    {:else if b.t === 'memoStrip'}
      <MemoStrip />
    {:else if b.t === 'toolsStrip'}
      <ToolsStrip />
    {:else if b.t === 'caseSum'}
      <CaseSummary items={b.items} />
    {:else if b.t === 'more'}
      <div class="empty" style="padding:14px">…и ещё {b.n}. Уточни запрос или выбери кодекс.</div>
    {:else if b.t === 'empty'}
      {#if b.kind === 'fav'}
        <div class="empty"><b>Пока пусто</b>Открой статью и нажми ★ или <kbd>Ctrl+D</kbd></div>
      {:else if b.kind === 'case'}
        <div class="empty"><b>Дело пустое</b>Собирай сюда статьи для протокола или отчёта:<br />кнопка «В дело» или <kbd>Ctrl+Enter</kbd> на статье</div>
      {:else if b.kind === 'otherTab'}
        <div class="empty"><b>{b.title}</b>Этот документ во вкладке «{b.tab}»</div>
      {:else}
        <div class="empty"><b>Ничего не нашлось</b>Попробуй другое слово, номер статьи<br />или сними фильтр кодекса</div>
      {/if}
    {/if}
  {/each}
</section>
