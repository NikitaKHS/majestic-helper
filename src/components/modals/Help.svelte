<script>
  import Modal from './Modal.svelte';
  import Icon from '../Icon.svelte';
  import { useApp } from '../../lib/context.js';

  const app = useApp();
  const s = $derived(app.settings);
</script>

<Modal id="help" title="Клавиши и приёмы поиска" bodyClass="help" onclose={() => app.closeModal()}>
  <h4>Поиск</h4>
  <p><code>12.8</code> <code>ук 12.8</code> <code>ст. 12.8 ч. 2 ук</code> <code>дк16</code> — сразу к статье</p>
  <p><code>ук</code> <code>пк</code> <code>конст</code> — открыть кодекс целиком</p>
  <p><code>угон</code> <code>бодикамера</code> <code>превышение полномочий</code> — поиск по смыслу, понимает падежи, опечатки и сленг</p>
  <p><code>er 12.8</code> — забыл переключить раскладку? Поймём и так</p>
  <p><code>арестовал 10.5 в кпз</code> <code>задержал сотрудника lspd</code> — опиши ситуацию: покажем статьи, порядок действий и <b>предупредим</b>, если действие нарушает правила (ПГО)</p>
  <h4>Метки статей</h4>
  <div class="kgrid legend">
    <span class="gb gb-t"><Icon name="badge" /></span><span>против госсотрудника, госимущества или охраняемого объекта (госавто, Форт-Занкудо, нападение на полицейского…)</span>
    <span class="gb gb-s"><Icon name="gov" />ГОС</span><span>совершает госслужащий: получение взятки, превышение полномочий, халатность, воинские</span>
    <span class="gb gb-car"><Icon name="car" /></span><span>Дорожный кодекс</span>
    <span class="stars">★★★</span><span>уровень розыска; КПЗ — до 10 мин за звезду (ПГО 1.21)</span>
  </div>
  <h4>Клавиши</h4>
  <div class="kgrid">
    <kbd>{s.hkToggle}</kbd><span>показать / скрыть оверлей</span>
    <kbd>{s.hkGhost}</kbd><span>режим призрака (клики идут в игру)</span>
    <kbd>↑ ↓</kbd><span>выбор в списке</span>
    <kbd>Enter</kbd><span>открыть статью</span>
    <kbd>Ctrl+C</kbd><span>скопировать ссылку «ст. 12.8 УК»</span>
    <kbd>Ctrl+Shift+C</kbd><span>скопировать полный текст</span>
    <kbd>ПКМ</kbd><span>по статье или части — скопировать ссылку</span>
    <kbd>Ctrl+D</kbd><span>в избранное</span>
    <kbd>Ctrl+Enter</kbd><span>добавить в «Дело»</span>
    <kbd>Alt+← →</kbd><span>предыдущая / следующая статья</span>
    <kbd>Alt+1…4</kbd><span>вкладки</span>
    <kbd>{s.hkDetain}</kbd><span>из игры: начать задержание (чек-лист + процессуальный час), повторно — отметить следующий шаг</span>
    <kbd>{s.hkArrest}</kbd><span>из игры: перейти к аресту, повторно — следующий шаг; таймер КПЗ по звёздам</span>
    <kbd>Esc</kbd><span>назад → очистить → скрыть</span>
  </div>
</Modal>
