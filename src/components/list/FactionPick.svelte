<script>
  // Первый запуск: выбор сервера и фракции.
  import { useApp } from '../../lib/context.js';
  import { FACTIONS } from '../../lib/logic/memos.js';
  import { SERVERS } from '../../lib/format.js';
  import { rise } from '../../lib/motion.js';

  const app = useApp();
</script>

<div class="fac-pick" out:rise={{ y: -6, duration: 180 }}>
  <b>Настроим под тебя</b>
  <span>Покажу памятки, чек-листы и отыгровки твоей фракции и законы твоего сервера. Сменить потом — клик по подписи под названием или в настройках.</span>
  <label class="fac-server">Сервер
    <select id="facServer" value={app.settings.server} onchange={(e) => app.setServer(e.currentTarget.value)}>
      {#each Object.entries(SERVERS) as [id, n] (id)}<option value={id}>{n}</option>{/each}
    </select>
  </label>
  <span class="fac-q">Где служишь?</span>
  <div class="fac-list">
    {#each FACTIONS as f (f.id)}<button class="memo-chip" data-fac={f.id} onclick={() => app.setFaction(f.id)}>{f.name}</button>{/each}
    <button class="memo-chip ghost" data-fac="" onclick={() => app.setFaction('')}>Без профиля</button>
  </div>
</div>
