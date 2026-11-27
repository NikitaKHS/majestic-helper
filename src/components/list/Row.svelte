<script>
  // Строка статьи в списке. Подсветка совпадений приходит из search.js уже экранированной (highlight/snippet).
  import Icon from '../Icon.svelte';
  import { useApp } from '../../lib/context.js';
  import { highlight, snippet } from '../../lib/logic/search.js';
  import { markOf } from '../../lib/logic/changes.js';
  import { titleOf, stars } from '../../lib/format.js';
  import { govMarks } from '../../lib/law.js';

  /** @type {{ item: any, i: number, opts?: any, onremove?: () => void }} */
  let { item: it, i, opts = {}, onremove } = $props();
  const app = useApp();

  const terms = $derived(opts.terms || null);
  const sn = $derived(opts.noSnip ? null : snippet(it, terms));
  const showSnip = $derived(!!(sn && sn.html && (it.title || opts.forceSnip)));
  const showPen = $derived(!!it.penalty && !opts.noPen && !(showSnip && /^(наказ|санкц)/i.test(sn.label)));
  const chg = $derived(markOf(app.changes, it.key));
</script>

<div
  class="row"
  class:sel={i === app.sel}
  class:open={app.open === it}
  data-i={i}
  data-key={it.key}
  style:--c={it.doc.color}
  style:--d="{Math.min(i, 12) * 14}ms"
  role="option"
  aria-selected={i === app.sel}
  tabindex="-1"
>
  <div class="r-head">
    {#if !opts.noTag}<span class="tag">{it.doc.short}</span>{/if}
    <span class="num">{it.num}</span>
    {#if it.stars}<span class="stars">{stars(it.stars)}</span>{/if}
    {#if it.flags}<span class="flag">{it.flags}</span>{/if}
    {#each govMarks(it) as g (g.cls)}<span class="gb {g.cls}" title={g.title}><Icon name={g.icon} />{g.short}</span>{/each}
    {#if chg}<span class="chg {chg}" title="Изменилось при обновлении базы">{chg === 'added' ? 'новое' : 'изменено'}</span>{/if}
  </div>
  {#if it.title}
    <div class="r-title">{@html highlight(it.title, terms)}</div>
  {:else}
    <div class="r-title"><span style="color:var(--text2)">{@html highlight(titleOf(it).slice(0, 140), terms)}</span></div>
  {/if}
  {#if opts.why && opts.why.length}<div class="r-why">{#each opts.why as w (w)}<span>{w}</span>{/each}</div>{/if}
  {#if showSnip}<div class="r-snip">{#if sn.label}<span class="lbl">{sn.label}</span>{/if}{@html sn.html}</div>{/if}
  {#if showPen}<div class="r-pen">{it.penalty.slice(0, 110)}</div>{/if}
  {#if opts.rm}
    <button class="ib small rm" title="Убрать" data-rm={i} onclick={(e) => { e.stopPropagation(); onremove?.(); }}><Icon name="x" /></button>
  {/if}
</div>
