<script>
  // Карточка статьи: навигация по кодексу, метки, оформление (КПЗ/боло), что изменилось, действия, части с подсветкой.
  import Icon from '../Icon.svelte';
  import Rich from '../Rich.svelte';
  import ChangeBox from './ChangeBox.svelte';
  import { useApp } from '../../lib/context.js';
  import { highlight } from '../../lib/logic/search.js';
  import { docFlat, govMarks, procBits } from '../../lib/law.js';
  import { stars, partKind } from '../../lib/format.js';
  import { copy } from '../../lib/clipboard.js';

  let { item: it } = $props();
  const app = useApp();
  const flat = $derived(docFlat(app.idx, it.docId));
  const pos = $derived(flat.indexOf(it));
  const fav = $derived(app.favSet.has(it.key));
  const inCase = $derived(app.caseKeys.has(it.key));
  const terms = $derived(app.res && app.res.terms);
  const bits = $derived(procBits(app.idx, it));
  const marks = $derived(govMarks(it));
  const hl = (p) => !!app.openPart && p.n.replace(/\s/g, '') === 'ч.' + app.openPart;
</script>

<div class="d-wrap" style:--c={it.doc.color}>
  <div class="d-nav">
    <button class="ib" data-act="back" title="{app.memoBack ? 'К памятке' : 'Назад'} (Esc)" onclick={() => { app.closeDetail(); app.focusSearch(false); }}><Icon name="left" /></button>
    <span class="crumb">{#if app.memoBack}{app.memoBack.icon} {app.memoBack.title}{' › '}{/if}{it.doc.title}{it.chapter ? ' › ' + it.chapter : ''}</span>
    <button class="ib" data-act="prev" title="Предыдущая (Alt+←)" disabled={pos <= 0} style:opacity={pos <= 0 ? 0.3 : null} onclick={() => app.step(-1)}><Icon name="left" /></button>
    <span style="color:var(--muted);font-size:.78em">{pos + 1}/{flat.length}</span>
    <button class="ib" data-act="next" title="Следующая (Alt+→)" disabled={pos >= flat.length - 1} style:opacity={pos >= flat.length - 1 ? 0.3 : null} onclick={() => app.step(1)}><Icon name="right" /></button>
  </div>
  <div class="d-head">
    <span class="tag" style:--c={it.doc.color}>{it.doc.short}</span>
    <span class="d-num">{it.kind === 'rule' ? 'П.' : 'Ст.'} {it.num}</span>
    {#if it.stars}<span class="stars" style="font-size:1em">{stars(it.stars)}</span>{/if}
    {#if it.flags}<span class="flag">{it.flags}</span>{/if}
  </div>
  {#if marks.length}
    <div class="d-badges">{#each marks as g (g.cls)}<span class="gb {g.cls}" title={g.title}><Icon name={g.icon} />{g.full}</span>{/each}</div>
  {/if}
  {#if it.title}<div class="d-title">{@html highlight(it.title, terms)}</div>{:else}<div style="height:10px"></div>{/if}
  {#if bits.length}
    <div class="d-proc"><span class="d-proc-l">Оформление</span>{#each bits as b, k (k)}{#if k}<i>·</i>{/if}<span><Rich parts={b} /></span>{/each}</div>
  {/if}
  <ChangeBox item={it} />
  <div class="d-actions">
    <button class="btn primary" data-act="copy-ref" title="Ctrl+C" onclick={() => app.copyRef(it)}><Icon name="copy" />{app.ref(it)}</button>
    <button class="btn" data-act="copy-full" title="Ctrl+Shift+C" onclick={() => app.copyFull(it)}><Icon name="text" />Текст</button>
    <button class="btn" class:on={fav} data-act="fav" title="Ctrl+D" onclick={() => app.toggleFav(it)}>{#key fav}<Icon name="star" class={fav ? 'pop' : ''} />{/key}{fav ? 'В избранном' : 'Избранное'}</button>
    <button class="btn" class:on={inCase} data-act="case" title="Ctrl+Enter" onclick={() => app.toggleCase(it)}><Icon name="plus" />{inCase ? 'В деле' : 'В дело'}</button>
    <button class="btn" data-act="pin" title="Закрепить полупрозрачно поверх игры ({app.settings.hkGhost})" onclick={() => app.toggleGhost()}><Icon name="pin" /></button>
  </div>
  {#each it.parts as p, k (k)}
    <div class="part {partKind(p.n)}" class:hl={hl(p)} data-part={k} style:--d="{Math.min(k, 8) * 24}ms">
      {#if p.n}
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div class="p-n" data-act="copy-part" title="Скопировать ссылку на {p.n}" onclick={() => app.copyRef(it, p.n)}>{p.n}</div>
      {/if}
      <div class="p-t">{@html highlight(p.t, terms)}</div>
      <button class="ib small p-copy" data-act="copy-part-text" title="Скопировать текст части" onclick={() => copy(`${app.ref(it, p.n)}: ${p.t}`, 'текст части')}><Icon name="copy" /></button>
    </div>
  {/each}
  {#if !it.parts.length}<div class="empty">У статьи нет текста в базе</div>{/if}
</div>
