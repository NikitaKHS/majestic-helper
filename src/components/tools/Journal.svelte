<script>
  // Журнал задержаний: хронология каждого процесса — для ответа на жалобу в прокуратуру.
  import { useApp } from '../../lib/context.js';
  import { loadJournal, saveJournal, journalText, complaintText, hhmmss, ddmm } from '../../lib/proc/spec.js';
  import { PROC_KEY } from '../../lib/proc/engine.svelte.js';
  import { copy } from '../../lib/clipboard.js';
  import { toast } from '../../lib/toast.svelte.js';
  import { rise } from '../../lib/motion.js';

  const app = useApp();
  const readLive = () => {
    try {
      return JSON.parse(localStorage.getItem(PROC_KEY));
    } catch {
      return null;
    }
  };
  let list = $state.raw(loadJournal());
  let cur = $state.raw(readLive());
  let confirm = $state(null); // 'clear' | 'del:i' — второе нажатие подтверждает
  const live = $derived(cur && cur.log ? { title: 'Задержание (идёт)', start: cur.began || (cur.log[0] && cur.log[0].t) || Date.now(), log: cur.log } : null);

  function onstorage(e) {
    if (e.key === PROC_KEY) cur = readLive();
    if (e.key === 'ogh.proclog') list = loadJournal();
  }
  const dur = (e) => Math.max(0, Math.round(((e.end || Date.now()) - e.start) / 60000));
  const doCopy = (e) => copy(journalText(e), 'хронология');
  const doReply = (e) => copy(complaintText(e, app.spec), 'черновик ответа — допиши поля в [скобках]');
  function del(i) {
    if (confirm !== 'del:' + i) return (confirm = 'del:' + i);
    const next = list.slice();
    next.splice(i, 1);
    saveJournal(next);
    list = next;
    confirm = null;
    toast('Запись удалена');
  }
  function clear() {
    if (confirm !== 'clear') return (confirm = 'clear');
    saveJournal([]);
    list = [];
    confirm = null;
    toast('Журнал очищен');
  }
</script>

<svelte:window {onstorage} />

{#snippet entry(e, i, isLive)}
  <div class="jr" class:live={isLive} in:rise={{ y: 6, delay: Math.min(i + 1, 6) * 30 }}>
    <div class="jr-head">
      <b>{isLive ? '● Идёт сейчас' : e.title || 'Задержание'}</b>
      <span>{ddmm(e.start)} · {hhmmss(e.start)}–{e.end ? hhmmss(e.end) : 'сейчас'} · {dur(e)} мин</span>
    </div>
    <div class="jr-btns">
      <button class="btn small" onclick={() => doCopy(e)}>Копировать хронологию</button>
      <button class="btn small" title="Черновик ответа в прокуратуру: нормы ПК по событиям из хронологии + сама хронология" onclick={() => doReply(e)}>Ответ на жалобу</button>
      {#if !isLive}<button class="btn small ghost" onclick={() => del(i)}>{confirm === 'del:' + i ? 'Точно удалить?' : 'Удалить'}</button>{/if}
    </div>
    <details open={isLive || i === 0}>
      <summary>Хронология · {(e.log || []).length} {(e.log || []).length === 1 ? 'запись' : 'записей'}</summary>
      <ol class="jr-log">{#each e.log || [] as x, k (k)}<li><time>{hhmmss(x.t)}</time><span>{x.text}</span></li>{/each}</ol>
    </details>
  </div>
{/snippet}

<p class="hint">Пишется само: время каждого шага, запрос и прибытие адвоката, заморозка процессуального часа, КПЗ. Если на задержание подадут жалобу в прокуратуру — скопируй хронологию и приложи к ответу. Хранится только на этом ПК (последние 50).</p>
{#if live}{@render entry(live, -1, true)}{/if}
{#if !list.length && !live}
  <div class="empty"><b>Журнал пуст</b>Начни задержание (<kbd>{app.settings.hkDetain}</kbd>) и заверши его кнопкой ✕ на панели — запись появится здесь.</div>
{/if}
{#each list as e, i (e.start)}{@render entry(e, i, false)}{/each}
{#if list.length}<button class="btn ghost" onclick={clear}>{confirm === 'clear' ? 'Точно очистить весь журнал?' : 'Очистить журнал'}</button>{/if}
