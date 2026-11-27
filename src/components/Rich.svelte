<script>
  // Текст с выделением без {@html}: кусочки — строка | { b } | { small } (см. src/lib/law.js)
  /** @type {{ parts: Array<string | { b?: string, small?: string }> }} */
  let { parts } = $props();
</script>

{#each parts as p, i (i)}{#if typeof p === 'string'}{p}{:else if p.b != null}<b>{p.b}</b>{:else}<small>{p.small}</small>{/if}{/each}
