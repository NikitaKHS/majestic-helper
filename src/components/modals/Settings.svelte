<script>
  import Modal from './Modal.svelte';
  import Icon from '../Icon.svelte';
  import HotkeyInput from './HotkeyInput.svelte';
  import { useApp } from '../../lib/context.js';
  import { FACTIONS } from '../../lib/logic/memos.js';
  import { SERVERS } from '../../lib/format.js';
  import { exportBackup, parseBackup, mergeImport } from '../../lib/backup.js';
  import { invoke, isTauri } from '../../lib/env.js';
  import { toast } from '../../lib/toast.svelte.js';
  import { tick } from 'svelte';

  const app = useApp();
  const s = app.settings;
  let body = $state();
  let profile = $state();
  let facSel = $state();

  // клик по подписи под названием — подсветить «Профиль» и поставить фокус на фракцию
  $effect(() => {
    if (!app.flashProfile) return;
    tick().then(() => {
      if (body) body.scrollTop = 0;
      profile?.classList.remove('flash');
      void profile?.offsetWidth;
      profile?.classList.add('flash');
      facSel?.focus({ preventScroll: true });
    });
  });

  const pct = (v) => Math.round(v * 100) + '%';
  const appVer = $derived(app.upd.version ? `Версия ${app.upd.version}${app.upd.info ? ' · доступна ' + app.upd.info.version : ''}` : 'Версия —');

  async function readFile(e) {
    const file = e.currentTarget.files[0];
    e.currentTarget.value = '';
    return file ? file.text() : null;
  }
  async function importForum(e) {
    const text = await readFile(e);
    if (text != null) app.importForum(text);
  }
  async function exportData() {
    const { name, text } = exportBackup();
    if (isTauri()) {
      try {
        const p = await invoke('export_file', { name, data: text });
        toast('Сохранено: ' + p, 'ok', 6000);
      } catch (err) {
        toast('Не удалось сохранить: ' + err, 'err');
      }
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Файл сохранён в «Загрузки»', 'ok');
  }
  async function importBackup(e) {
    const text = await readFile(e);
    if (text == null) return;
    try {
      const n = mergeImport(parseBackup(text), $state.snapshot(app.settings));
      toast(`Перенесено${n.journal ? `: записей журнала — ${n.journal}` : ''}. Перезапускаю…`, 'ok', 2500);
      setTimeout(() => location.reload(), 1200); // применить настройки и горячие клавиши
    } catch (err) {
      toast('Импорт не удался: ' + err.message, 'err');
    }
  }
</script>

<Modal id="settings" title="Настройки" bodyClass="sets" onclose={() => app.closeModal()} bind:bodyEl={body}>
  <section class="sg" id="sgProfile" bind:this={profile}>
    <h4>Профиль</h4>
    <div class="sg-grid">
      <label class="field"><span>Сервер</span>
        <select id="setServer" value={s.server} onchange={(e) => app.setServer(e.currentTarget.value)}>
          {#each Object.entries(SERVERS) as [id, n] (id)}<option value={id}>{n}</option>{/each}
        </select>
      </label>
      <label class="field"><span>Фракция</span>
        <select id="setFaction" bind:this={facSel} value={s.faction || ''} onchange={(e) => app.setFaction(e.currentTarget.value)}>
          <option value="">Без профиля</option>
          {#each FACTIONS as f (f.id)}<option value={f.id}>{f.name}</option>{/each}
        </select>
      </label>
    </div>
    <small class="hint">От фракции зависят памятки и чек-листы на главной, порядок кодексов, отыгровки и вопросы тренажёра. Поиск всегда идёт по всей базе. От сервера — какая база законов скачивается.</small>
  </section>

  <section class="sg">
    <h4>Окно</h4>
    <label class="field"><span>Непрозрачность фона <b>{pct(s.opacity)}</b></span><input type="range" id="setOpacity" min="0.35" max="1" step="0.01" bind:value={s.opacity} /></label>
    <label class="field"><span>Прозрачность в режиме призрака <b>{pct(s.ghostOpacity)}</b></span><input type="range" id="setGhostOpacity" min="0.25" max="1" step="0.01" bind:value={s.ghostOpacity} /></label>
    <label class="field"><span>Размер текста <b>{s.font}px</b></span><input type="range" id="setFont" min="12" max="19" step="1" bind:value={s.font} /></label>
    <label class="check"><input type="checkbox" id="setMotion" bind:checked={s.motion} /><span>Анимации интерфейса <small class="hint">(системное «уменьшить движение» выключает их всегда)</small></span></label>
  </section>

  <section class="sg">
    <h4>Горячие клавиши</h4>
    <div class="hk-row"><em>Показать / скрыть</em><HotkeyInput prop="hkToggle" id="setHkToggle" /></div>
    <div class="hk-row"><em>Режим призрака</em><HotkeyInput prop="hkGhost" id="setHkGhost" /></div>
    <div class="hk-row"><em>Задержание: начать / следующий шаг</em><HotkeyInput prop="hkDetain" id="setHkDetain" /></div>
    <div class="hk-row"><em>Арест: начать / следующий шаг</em><HotkeyInput prop="hkArrest" id="setHkArrest" /></div>
    <small class="hint">Кликни по полю и нажми комбинацию. Игра должна быть в режиме «Оконный без рамки», иначе оверлей не виден поверх неё.</small>
  </section>

  <section class="sg">
    <h4>Чек-лист задержания и ареста</h4>
    <label class="check"><input type="checkbox" id="setProcPractice" bind:checked={s.procPractice} /><span>Шаги из практики: ПМП раненому, первичный опрос (после зачитки прав)</span></label>
    <textarea class="ta" id="setProcDetain" rows="3" spellcheck="false" bind:value={s.procDetain} placeholder={'Свои пункты задержания — по одному в строке, например:\nДоложить в рацию о задержании\nЭвакуировать транспорт задержанного'}></textarea>
    <textarea class="ta" id="setProcArrest" rows="2" spellcheck="false" bind:value={s.procArrest} placeholder="Свои пункты ареста — по одному в строке"></textarea>
    <small class="hint">Пункты закона (ПК 17, ПК 27) берутся из базы сами. Свои пункты встают в конец списка и помечаются «свой».</small>
  </section>

  <section class="sg">
    <h4>Копирование ссылки на статью</h4>
    <select id="setRef" bind:value={s.ref}>
      <option value="num-doc">ч. 1 ст. 12.8 УК</option>
      <option value="doc-num">УК ст. 12.8 ч. 1</option>
      <option value="short">12.8 ч.1 УК</option>
    </select>
  </section>

  <section class="sg">
    <h4>Обновления</h4>
    <label class="check"><input type="checkbox" id="setAuto" bind:checked={s.auto} /><span>Автоматически обновлять базу законов</span></label>
    <div class="db-row"><small id="dbInfo">{app.dbInfo}</small><button class="btn" class:spin={app.checking} id="btnUpdate" onclick={() => app.checkUpdates(true)}><Icon name="refresh" />Проверить</button></div>
    <div class="db-row">
      <small>Свежая база прямо с форума: файл из скрипта <b>parser/helper-forum-parser.user.js</b></small>
      <label class="btn" for="importFile"><Icon name="folder" />Импорт с форума</label>
    </div>
    <input type="file" id="importFile" accept=".json,application/json" hidden onchange={importForum} />
    <div class="sg-sep"></div>
    <label class="check"><input type="checkbox" id="setAutoApp" bind:checked={s.autoApp} /><span>Сообщать о новых версиях Majestic Helper</span></label>
    <div class="db-row"><small id="appVer">{appVer}</small><button class="btn" id="btnAppUpdate" onclick={() => app.checkAppUpdate(true)}><Icon name="refresh" />Проверить</button></div>
  </section>

  <section class="sg">
    <h4>Перенос на другой ПК</h4>
    <small class="hint">Настройки, избранное, «Дело», журнал задержаний и статистика тренажёра — одним файлом. При загрузке данные дополняются, а не стираются.</small>
    <div class="db-row">
      <button class="btn" id="btnExport" onclick={exportData}><Icon name="copy" />Сохранить в файл</button>
      <label class="btn" for="backupFile"><Icon name="folder" />Загрузить из файла</label>
    </div>
    <input type="file" id="backupFile" accept=".json,application/json" hidden onchange={importBackup} />
  </section>

  <div class="sets-foot">
    <small class="hint">Majestic Helper — неофициальный помощник, не связан с администрацией Majestic RP. Тексты законов — копия официального форума (база Protocol-Data). Если сомневаешься — сверяйся с форумом.</small>
    <button class="btn ghost danger" id="btnQuit" onclick={() => invoke('app_quit')}>Закрыть приложение</button>
  </div>
</Modal>
