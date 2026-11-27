<script>
  import Icon from './Icon.svelte';
  import { useApp } from '../lib/context.js';

  const app = useApp();
  const TABS = [
    { id: 'laws', icon: 'book', label: 'Законы' },
    { id: 'rules', icon: 'shield', label: 'Правила' },
    { id: 'fav', icon: 'star', label: 'Избранное' },
    { id: 'case', icon: 'folder', label: 'Дело' },
  ];
  const counts = $derived({ fav: app.favs.length, case: app.caseList.length });

  // подложка активной вкладки переезжает (transform), а не появляется заново
  let nav = $state();
  let ind = $state({ x: 0, y: 0, w: 0, h: 0, ready: false });
  function measure() {
    const b = nav && nav.querySelector(`[data-tab="${app.tab}"]`);
    if (b) ind = { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight, ready: true };
  }
  $effect(() => {
    void app.tab;
    void counts.fav;
    void counts.case;
    measure();
  });
  $effect(() => {
    if (typeof ResizeObserver === 'undefined' || !nav) return;
    const ro = new ResizeObserver(measure);
    ro.observe(nav);
    return () => ro.disconnect();
  });
</script>

<nav class="tabs" id="tabs" bind:this={nav}>
  <i class="tab-ind" class:ready={ind.ready} style:transform="translate3d({ind.x}px,{ind.y}px,0)" style:width="{ind.w}px" style:height="{ind.h}px" aria-hidden="true"></i>
  {#each TABS as t (t.id)}
    <button data-tab={t.id} class:active={app.tab === t.id} onclick={() => app.setTab(t.id)}>
      <Icon name={t.icon} /><span class="tl">{t.label}</span>
      {#if t.id === 'fav' && counts.fav}{#key counts.fav}<span class="badge" id="favCount">{counts.fav}</span>{/key}{/if}
      {#if t.id === 'case' && counts.case}{#key counts.case}<span class="badge accent" id="caseCount">{counts.case}</span>{/key}{/if}
    </button>
  {/each}
</nav>
