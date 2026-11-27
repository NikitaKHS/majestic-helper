// Окно чек-листа (proc.html): отдельное маленькое окно справа, поверх игры, без фокуса.
// Базу законов не грузит — шаги и сроки готовит основной помощник в localStorage 'ogh.procspec'.
// Команды (Ctrl+1 / Ctrl+2, кнопки «Начать задержание / арест») приходят из Rust: событие
// 'proc-key' → proc_take. Пока окно грузилось, команда ждёт в Rust — не теряется.

import { createProc } from './proc.js';

const T = window.__TAURI__;
const invoke = (cmd, args) => (T ? T.core.invoke(cmd, args) : Promise.resolve(null));
const $ = (s) => document.querySelector(s);

const readJSON = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } };
const settings = () => readJSON('ogh.settings', {});
let spec = readJSON('ogh.procspec', null);

function applyLook() {
  const s = settings();
  document.documentElement.style.setProperty('--fs', (s.font || 14) + 'px');
}
applyLook();

let toastTimer;
function toast(text, kind = '', ms = 2200) {
  const t = $('#toast');
  t.className = 'toast show ' + kind;
  t.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = 'toast ' + kind), ms);
}

const el = $('#proc');
const proc = createProc({
  el,
  spec: () => spec,
  toast,
  onChange: (on) => { if (!on) { lastH = 0; invoke('proc_close'); } else fit(); },
  keys: () => { const s = settings(); return { detain: s.hkDetain || 'Ctrl+1', arrest: s.hkArrest || 'Ctrl+2' }; },
});

// высота окна = высота панели (свернул / развернул / добавился таймер)
let lastH = 0;
function fit() {
  if (el.hidden) return;
  const h = Math.ceil(el.getBoundingClientRect().height);
  if (h > 0 && Math.abs(h - lastH) > 1) { lastH = h; invoke('proc_resize', { h }); }
}
new ResizeObserver(fit).observe(el);

function run(kind) {
  if (kind === 'detain') proc.detainKey();
  else if (kind === 'arrest') proc.arrestKey();
  else if (kind === 'show-detain') { if (!proc.active()) proc.start('detain'); }
  else if (kind === 'show-arrest') proc.toArrest();
  if (!spec) toast('База ещё загружается — шаги появятся через секунду');
}
async function take() { const k = await invoke('proc_take'); if (k) run(k); }

// основной помощник обновил базу / свои пункты / клавиши
window.addEventListener('storage', (e) => {
  if (e.key === 'ogh.procspec') { spec = readJSON('ogh.procspec', null); proc.refresh(); }
  else if (e.key === 'ogh.settings') { applyLook(); proc.refresh(); }
});

// клик по чек-листу не должен уводить фокус из игры
document.addEventListener('pointerup', () => invoke('proc_release'));

if (T) {
  T.event.listen('proc-key', take);
  take();
  // окно показали, а процесса нет (например, завершили в другом месте) — спрятать
  setTimeout(() => { if (!proc.active()) invoke('proc_close'); }, 1500);
} else {
  // превью в браузере: Ctrl+1 / Ctrl+2 прямо на странице
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (e.code === 'Digit1') { e.preventDefault(); proc.detainKey(); }
    if (e.code === 'Digit2') { e.preventDefault(); proc.arrestKey(); }
  });
}
