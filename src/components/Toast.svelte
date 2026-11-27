<script>
  import { toastState } from '../lib/toast.svelte.js';
</script>

<div class="toast {toastState.kind}" id="toast" class:show={toastState.show} role="status" aria-live="polite">{toastState.text}</div>
