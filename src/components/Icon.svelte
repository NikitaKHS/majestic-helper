<script>
  /** @type {{ name: string, class?: string }} */
  let { name, class: cls = '' } = $props();
</script>

<svg class={cls} aria-hidden="true"><use href="#i-{name}" /></svg>
