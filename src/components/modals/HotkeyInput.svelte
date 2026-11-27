<script>
  // Поле записи горячей клавиши: фокус → «Нажми клавиши…», глобальные клавиши на паузе, пока идёт запись.
  import { useApp } from '../../lib/context.js';
  import { accelFromEvent } from '../../lib/hotkeys.js';
  import { invoke } from '../../lib/env.js';
  import { toast } from '../../lib/toast.svelte.js';

  /** @type {{ prop: 'hkToggle'|'hkGhost'|'hkDetain'|'hkArrest', id: string }} */
  let { prop, id } = $props();
  const app = useApp();
  let rec = $state(false);
  let msg = $state('');
  let applied = false; // новая комбинация уже зарегистрирована — на blur повторять не нужно

  function onfocus() {
    rec = true;
    msg = 'Нажми клавиши…';
    invoke('pause_hotkeys');
  }
  function onblur() {
    rec = false;
    msg = '';
    if (!applied) app.registerHotkeys(true); // запись отменена или не удалась — возвращаем прежние клавиши
    applied = false;
  }
  async function onkeydown(e) {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    if (e.key === 'Escape') return el.blur();
    const acc = accelFromEvent(e);
    if (!acc) return;
    if (acc === 'NEEDMOD') {
      msg = 'Добавь Ctrl/Alt/Shift';
      return;
    }
    const prev = app.settings[prop];
    app.settings[prop] = acc;
    applied = await app.registerHotkeys(false);
    if (!applied) app.settings[prop] = prev;
    else toast(`Назначено: ${acc}`, 'ok');
    el.blur();
  }
</script>

<input class="hk" class:rec {id} readonly value={rec ? msg : app.settings[prop]} {onfocus} {onblur} {onkeydown} />
