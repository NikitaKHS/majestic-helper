<script>
  // Плашки на главной: новая версия программы и «База обновилась».
  import { useApp } from '../../lib/context.js';
  import { rise } from '../../lib/motion.js';

  const app = useApp();
  const u = $derived(app.upd.info);
  const showUpd = $derived(!!u && (app.settings.skipVer !== u.version || app.upd.busy));
  const r = $derived(app.changesRec);
  const showChg = $derived(!!r && !r.seen);
  const chgParts = $derived(r ? [r.changed.length && 'изменено ' + r.changed.length, r.added.length && 'новых ' + r.added.length, r.removed.length && 'удалено ' + r.removed.length].filter(Boolean).join(' · ') : '');
</script>

{#if showUpd}
  <div class="chg-banner upd" transition:rise>
    <div>
      <b>Доступна версия {u.version}</b>
      <span>{u.notes ? u.notes.slice(0, 220) : 'Установится поверх, настройки и журнал сохранятся.'}</span>
    </div>
    {#if app.upd.busy}
      <div class="upd-bar"><i style:transform="scaleX({app.upd.pct / 100})"></i></div>
      <small>{app.upd.pct < 100 ? 'Скачиваю… ' + app.upd.pct + '%' : 'Устанавливаю, программа перезапустится'}</small>
    {:else}
      <div class="chg-btns">
        <button class="btn small primary" onclick={() => app.installAppUpdate()}>Обновить</button>
        <button class="btn small ghost" onclick={() => app.skipAppUpdate()}>Позже</button>
      </div>
    {/if}
  </div>
{/if}

{#if showChg}
  <div class="chg-banner" transition:rise>
    <div>
      <b>База обновилась{r.source ? ' · ' + r.source : ''}</b>
      <span>{chgParts}. Изменённые статьи помечены, внутри видно, что именно поменяли.</span>
    </div>
    <div class="chg-btns">
      <button class="btn small primary" data-act="changes" onclick={() => app.openTool('changes')}>Что изменилось</button>
      <button class="btn small ghost" onclick={() => app.markChangesSeen()}>Скрыть</button>
    </div>
  </div>
{/if}
