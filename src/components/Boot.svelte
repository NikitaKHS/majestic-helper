<script>
  // Экран загрузки базы: логотип с кольцом и «скелет» списка.
  let { server = '' } = $props();
</script>

<div class="boot" role="status" aria-live="polite">
  <div class="boot-logo"><i></i><img src="logo.png" alt="" /></div>
  <b>Загружаю базу законов</b>
  {#if server}<small>Server {server.toUpperCase()}</small>{/if}
  <div class="boot-sk" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
</div>
