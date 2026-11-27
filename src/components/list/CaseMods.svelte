<script>
  // Стадия преступления и роль соучастника для статьи УК в «Деле».
  import { useApp } from '../../lib/context.js';
  import { CASE_STAGES, CASE_ROLES, stageFactor, ukPartRef } from '../../lib/case.js';
  import { isCrime } from '../../lib/format.js';

  let { c } = $props();
  const app = useApp();
  const show = $derived(c.item.docId === 'uk' && isCrime(c.item));
  const stageTitle = (id) => {
    const fr = stageFactor(app.idx, id, app.settings.ref);
    return `Не более ${Math.round(fr.f * 100)}% максимального срока${fr.ref ? ' — ' + fr.ref : ''}`;
  };
  const set = (f, v) => app.setCaseMod(`${f}:${v}:${c.k}`);
</script>

{#if show}
  <div class="cmods">
    <button class="cm" class:on={!c.stage} onclick={() => set('stage', 'done')}>оконченное</button>
    {#each Object.entries(CASE_STAGES) as [id, s] (id)}
      <button class="cm" class:on={c.stage === id} title={stageTitle(id)} onclick={() => set('stage', id)}>{s.label}</button>
    {/each}
    <i></i>
    <button class="cm" class:on={!c.role} onclick={() => set('role', 'exec')}>исполнитель</button>
    {#each Object.entries(CASE_ROLES) as [id, r] (id)}
      <button class="cm" class:on={c.role === id} title={ukPartRef(app.idx, '3.4', r.re, app.settings.ref)} onclick={() => set('role', id)}>{r.label}</button>
    {/each}
  </div>
{/if}
