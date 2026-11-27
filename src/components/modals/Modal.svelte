<script>
  // Окно поверх помощника: затемнение + лист. Закрывается кликом мимо, крестиком и Esc (keys.js).
  import Icon from '../Icon.svelte';
  import { fadeIn, pop } from '../../lib/motion.js';

  /** @type {{ id: string, title: string, wide?: boolean, bodyClass?: string, onclose: () => void, children: import('svelte').Snippet, bodyEl?: HTMLElement }} */
  let { id, title, wide = false, bodyClass = '', onclose, children, bodyEl = $bindable() } = $props();
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="modal" {id} onmousedown={(e) => e.target === e.currentTarget && onclose()} transition:fadeIn={{ duration: 140 }}>
  <div class="sheet" class:wide role="dialog" aria-modal="true" aria-label={title} transition:pop>
    <div class="sheet-head"><b>{title}</b><button class="ib" data-close title="Закрыть (Esc)" onclick={onclose}><Icon name="x" /></button></div>
    <div class="sheet-body {bodyClass}" bind:this={bodyEl}>
      {@render children()}
    </div>
  </div>
</div>
