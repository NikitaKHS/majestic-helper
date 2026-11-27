<script>
  // Основное окно помощника.
  import { onMount, untrack } from 'svelte';
  import Sprite from './components/Sprite.svelte';
  import Icon from './components/Icon.svelte';
  import Titlebar from './components/Titlebar.svelte';
  import Tabs from './components/Tabs.svelte';
  import SearchBar from './components/SearchBar.svelte';
  import Chips from './components/Chips.svelte';
  import List from './components/list/List.svelte';
  import Detail from './components/detail/Detail.svelte';
  import ProcPanel from './components/proc/ProcPanel.svelte';
  import Settings from './components/modals/Settings.svelte';
  import Help from './components/modals/Help.svelte';
  import ToolModal from './components/tools/ToolModal.svelte';
  import Toast from './components/Toast.svelte';
  import { provideApp } from './lib/context.js';
  import { handleKey } from './lib/keys.js';
  import { store } from './lib/storage.js';
  import { invoke, isTauri, listen, currentWindow } from './lib/env.js';
  import { toast } from './lib/toast.svelte.js';
  import { isDefaultHotkeys } from './lib/hotkeys.js';
  import { SERVERS } from './lib/format.js';
  import { PROC_KEY } from './lib/proc/engine.svelte.js';

  /** @type {{ app: import('./lib/app.svelte.js').AppState, autostart?: boolean }} */
  let { app, autostart = true } = $props();
  // app — один экземпляр на всё время жизни окна, поэтому снимок ссылки корректен
  // svelte-ignore state_referenced_locally
  provideApp(app);
  // svelte-ignore state_referenced_locally
  const s = app.settings;

  let root = $state();

  // ---------- сохранение и внешний вид ----------
  $effect(() => store.set('settings', $state.snapshot(app.settings)));
  $effect(() => {
    const r = document.documentElement;
    r.style.setProperty('--alpha', String(s.opacity));
    r.style.setProperty('--ghost-alpha', String(s.ghostOpacity));
    r.style.setProperty('--fs', s.font + 'px');
    r.classList.toggle('no-motion', s.motion === false);
  });
  $effect(() => {
    const fac = app.faction;
    document.title = `Majestic Helper — ${fac ? fac.short + ' · ' : ''}Server ${SERVERS[s.server].toUpperCase()}`;
  });
  $effect(() => document.body.classList.toggle('ghost', app.ghost));
  // шаги и сроки процесса — для окна чек-листа (оно базу не грузит)
  $effect(() => {
    const spec = app.spec;
    if (!spec) return;
    store.set('procspec', spec);
    untrack(() => app.engine?.refresh());
  });

  // ---------- ширина: две колонки от 820px ----------
  $effect(() => {
    if (!root || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => (app.wide = root.clientWidth >= 820));
    ro.observe(root);
    return () => ro.disconnect();
  });

  function grip(e) {
    e.preventDefault();
    currentWindow()?.startResizeDragging('SouthEast');
  }

  // не даём WebView открывать своё контекстное меню и перетаскивать файлы
  function oncontextmenu(e) {
    if (!e.target.closest('input, textarea, .p-t, .d-title, .line')) e.preventDefault();
  }
  const prevent = (e) => e.preventDefault();

  onMount(() => {
    const offs = [];
    if (app.engine) offs.push(app.engine.attach());
    if (isTauri()) {
      // перезапуск посреди задержания — окно чек-листа возвращается с таймерами
      if (app.procOn) invoke('proc_cmd', { kind: 'show-detain' });
      const onStorage = (e) => e.key === PROC_KEY && app.syncProc(!!e.newValue);
      window.addEventListener('storage', onStorage);
      offs.push(() => window.removeEventListener('storage', onStorage));
      listen('overlay-shown', () => !app.modal && app.focusSearch()).then((f) => offs.push(f));
      listen('ghost', (e) => (app.ghost = !!e.payload)).then((f) => offs.push(f));
      app.initAppUpdates();
    }
    if (autostart) start();
    return () => offs.forEach((f) => f());
  });

  async function start() {
    if (!s.pinned) invoke('set_pinned', { on: false });
    try {
      await app.load();
    } catch {
      return; // ошибка показана в списке
    }
    app.focusSearch();
    if (!isDefaultHotkeys(s)) app.registerHotkeys(true);
    if (s.auto && Date.now() - (s.lastCheck || 0) > 3 * 3600e3) setTimeout(() => app.checkUpdates(false), 4000);
    if (isTauri() && s.autoApp !== false) setTimeout(() => app.checkAppUpdate(false), 8000);
    if (!store.get('welcomed', false)) {
      store.set('welcomed', true);
      setTimeout(() => toast(`${s.hkToggle} — показать/скрыть, ${s.hkGhost} — режим призрака`), 600);
    }
  }
</script>

<svelte:window onkeydown={(e) => handleKey(app, e)} />
<svelte:document {oncontextmenu} ondragover={prevent} ondrop={prevent} />

<Sprite />

<div id="app" class="app" class:wide={app.wide} class:has-detail={app.hasDetail && !!app.idx} class:has-proc={app.procOn && !!app.engine} bind:this={root}>
  <Titlebar />
  <Tabs />
  <SearchBar />
  <Chips />
  {#if app.engine && app.engine.active && app.spec}
    <div class="procbox" id="proc"><ProcPanel engine={app.engine} keys={{ detain: s.hkDetain, arrest: s.hkArrest }} /></div>
  {/if}
  <main class="body" id="body">
    <List />
    <Detail />
  </main>
  <footer class="statusbar">
    <span id="status">{app.status}</span>
    <span class="keys" id="keysHint">
      <span class="kh"><kbd>↑↓</kbd> выбор</span><span class="kh"><kbd>Enter</kbd> открыть</span><span class="kh"><kbd>Ctrl+C</kbd> ссылка</span><span class="kh"><kbd>ПКМ</kbd> копия</span>
      <button class="link" id="btnHelp" onclick={() => app.openModal('help')}>все клавиши</button>
    </span>
  </footer>
  <div class="ghost-hint" id="ghostHint"><Icon name="ghost" /><span>Режим призрака · <b id="ghostKey">{s.hkGhost}</b> — вернуть управление</span></div>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="grip" id="grip" title="Изменить размер" onmousedown={grip}><Icon name="grip" /></div>
  <Toast />

  {#if app.modal === 'settings'}<Settings />{/if}
  {#if app.modal === 'help'}<Help />{/if}
  {#if app.modal === 'tool' && app.tool}<ToolModal />{/if}
</div>
