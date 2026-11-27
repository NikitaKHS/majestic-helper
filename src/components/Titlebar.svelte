<script>
  import Icon from './Icon.svelte';
  import { useApp } from '../lib/context.js';
  import { SERVERS } from '../lib/format.js';

  const app = useApp();
  const sub = $derived(`${app.faction ? app.faction.short + ' · ' : ''}Server ${SERVERS[app.settings.server].toUpperCase()} · Majestic RP`);
</script>

<header class="titlebar" data-tauri-drag-region>
  <div class="brand" data-tauri-drag-region>
    <div class="logo" data-tauri-drag-region>
      <img src="logo.png" alt="" draggable="false" data-tauri-drag-region />
    </div>
    <div class="brand-text" data-tauri-drag-region>
      <b data-tauri-drag-region><span class="grad">MAJESTIC</span> HELPER</b>
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <small id="brandSub" title="Сменить фракцию или сервер" onclick={() => app.openProfile()}>{sub}</small>
    </div>
  </div>
  <div class="spacer" data-tauri-drag-region></div>
  <div class="tb-actions">
    <button class="ib" id="btnGhost" title="Режим призрака — окно остаётся, клики идут в игру ({app.settings.hkGhost})" onclick={() => app.toggleGhost()}><Icon name="ghost" /></button>
    <button class="ib" class:on={app.settings.pinned} id="btnPin" title="Поверх всех окон" onclick={() => app.togglePinned()}><Icon name="pin" /></button>
    <button class="ib" id="btnSettings" title="Настройки" onclick={() => app.openModal('settings')}><Icon name="gear" /></button>
    <button class="ib" id="btnHide" title="Скрыть (Esc / {app.settings.hkToggle})" onclick={() => app.hide()}><Icon name="min" /></button>
  </div>
</header>
