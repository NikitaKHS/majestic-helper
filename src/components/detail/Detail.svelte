<script>
  // Правая панель (в узком окне — выезжает поверх списка): статья, памятка или шпаргалка.
  import Icon from '../Icon.svelte';
  import Article from './Article.svelte';
  import Memo from './Memo.svelte';
  import CheatSheet from './CheatSheet.svelte';
  import { useApp } from '../../lib/context.js';
  import { slideX } from '../../lib/motion.js';
  import { tick } from 'svelte';

  const app = useApp();
  let el = $state();
  const viewKey = $derived(app.memo ? 'm:' + app.memo.id + ':' + (app.memo.ctx || []).map((x) => x.key).join() : app.open ? 'a:' + app.open.key : '');

  // новая статья — с начала; часть из запроса («ук 12.8 ч.2») — по центру
  $effect(() => {
    void viewKey;
    void app.openPart;
    tick().then(() => {
      if (!el) return;
      el.scrollTop = 0;
      el.querySelector('.part.hl')?.scrollIntoView?.({ block: 'center' });
    });
  });

  function oncontextmenu(e) {
    if (!app.open) return;
    if (String(window.getSelection())) return; // даём скопировать выделение стандартно
    e.preventDefault();
    const partEl = e.target.closest('[data-part]');
    const part = partEl ? app.open.parts[+partEl.dataset.part] : null;
    app.copyRef(app.open, part && part.n);
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -- правый клик копирует ссылку, дублируется Ctrl+C -->
<section class="detail" id="detail" bind:this={el} {oncontextmenu} aria-live="polite">
  {#if !app.idx}
    <div class="d-empty"><div><Icon name="book" /><div>Выбери статью слева<br /><small>или введи номер: <code>ук 12.8</code></small></div></div></div>
  {:else}
    {#key viewKey}
      <div class="d-view" in:slideX={{ x: app.wide ? 10 : 0, duration: app.wide ? 200 : 0 }}>
        {#if app.memo}
          <Memo memo={app.memo} />
        {:else if app.open}
          <Article item={app.open} />
        {:else}
          <CheatSheet />
        {/if}
      </div>
    {/key}
  {/if}
</section>
