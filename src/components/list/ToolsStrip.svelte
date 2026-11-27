<script>
  import { useApp } from '../../lib/context.js';

  const app = useApp();
  const withProc = $derived(!app.faction || app.faction.proc);
  const chg = $derived(app.changesRec);
  const chgN = $derived(chg ? chg.changed.length + chg.added.length + chg.removed.length : 0);
</script>

<div class="sect">Инструменты</div>
<div class="memo-strip tools">
  {#if withProc}
    <button class="memo-chip" data-act="journal" title="Хронология задержаний с точным временем — для ответа на жалобу" onclick={() => app.openTool('journal')}>
      <span>🗒</span>Журнал задержаний{#if app.journalCount}<em>{app.journalCount}</em>{/if}
    </button>
  {/if}
  <button class="memo-chip" data-act="rp" title="Шаблоны /me и /do — клик копирует строку" onclick={() => app.openTool('rp')}><span>🎭</span>Отыгровки</button>
  <button class="memo-chip" data-act="quiz" title="Вопросы по УК, ПК и правилам — подготовка к экзаменам" onclick={() => app.openTool('quiz')}><span>🎓</span>Тренажёр</button>
  {#if chg}
    <button class="memo-chip" data-act="changes" title="Статьи, изменённые при последнем обновлении базы" onclick={() => app.openTool('changes')}><span>🆕</span>Изменения <em>{chgN}</em></button>
  {/if}
</div>
