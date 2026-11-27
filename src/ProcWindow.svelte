<script>
  // Окно чек-листа (proc.html): маленькое окно справа поверх игры, без фокуса.
  // Базу законов не грузит — шаги и сроки готовит основное окно в localStorage 'ogh.procspec'.
  // Команды (Ctrl+1 / Ctrl+2, кнопки «Начать задержание / арест») приходят из Rust: событие
  // 'proc-key' → proc_take. Пока окно грузилось, команда ждёт в Rust — не теряется.
  import { onMount } from 'svelte';
  import ProcPanel from './components/proc/ProcPanel.svelte';
  import Toast from './components/Toast.svelte';
  import { ProcEngine } from './lib/proc/engine.svelte.js';
  import { invoke, isTauri, listen } from './lib/env.js';
  import { toast } from './lib/toast.svelte.js';
  import { store } from './lib/storage.js';

  let spec = $state.raw(store.get('procspec', null));
  let settings = $state.raw(store.get('settings', {}));
  let box = $state();
  let lastH = 0;

  const engine = new ProcEngine({
    spec: () => spec,
    toast: (t, k, ms) => toast(t, k, ms ?? 2200),
    onChange: (on) => {
      if (!on) {
        lastH = 0;
        invoke('proc_close');
      } else fit();
    },
  });
  const keys = $derived({ detain: settings.hkDetain || 'Ctrl+1', arrest: settings.hkArrest || 'Ctrl+2' });

  $effect(() => document.documentElement.style.setProperty('--fs', (settings.font || 14) + 'px'));

  // высота окна = высота панели (свернул / развернул / добавился таймер)
  function fit() {
    if (!box) return;
    const h = Math.ceil(box.getBoundingClientRect().height);
    if (h > 0 && Math.abs(h - lastH) > 1) {
      lastH = h;
      invoke('proc_resize', { h });
    }
  }
  $effect(() => {
    if (!box || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  });

  function run(kind) {
    if (kind === 'detain') engine.detainKey();
    else if (kind === 'arrest') engine.arrestKey();
    else if (kind === 'show-detain') {
      if (!engine.active) engine.start('detain');
    } else if (kind === 'show-arrest') engine.toArrest();
    if (!spec) toast('База ещё загружается — шаги появятся через секунду');
  }
  async function take() {
    const k = await invoke('proc_take');
    if (k) run(k);
  }

  onMount(() => {
    const offs = [engine.attach()];
    // основное окно обновило базу / свои пункты / клавиши
    const onStorage = (e) => {
      if (e.key === 'ogh.procspec') {
        spec = store.get('procspec', null);
        engine.refresh();
      } else if (e.key === 'ogh.settings') {
        settings = store.get('settings', {});
        engine.refresh();
      }
    };
    window.addEventListener('storage', onStorage);
    offs.push(() => window.removeEventListener('storage', onStorage));
    // клик по чек-листу не должен уводить фокус из игры
    const release = () => invoke('proc_release');
    document.addEventListener('pointerup', release);
    offs.push(() => document.removeEventListener('pointerup', release));

    if (isTauri()) {
      listen('proc-key', take).then((f) => offs.push(f));
      take();
      // окно показали, а процесса нет (например, завершили в другом месте) — спрятать
      const t = setTimeout(() => !engine.active && invoke('proc_close'), 1500);
      offs.push(() => clearTimeout(t));
    } else {
      // браузер: Ctrl+1 / Ctrl+2 прямо на странице
      const onKey = (e) => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
        if (e.code === 'Digit1') (e.preventDefault(), engine.detainKey());
        if (e.code === 'Digit2') (e.preventDefault(), engine.arrestKey());
      };
      document.addEventListener('keydown', onKey);
      offs.push(() => document.removeEventListener('keydown', onKey));
    }
    return () => offs.forEach((f) => f());
  });
</script>

<div class="procbox" id="proc" bind:this={box}>
  <ProcPanel {engine} {keys} />
</div>
<Toast />
