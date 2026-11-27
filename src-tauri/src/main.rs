// Majestic Helper (Server ORLANDO) — неофициальная оверлей-памятка для госструктур Majestic RP Orlando.
// Rust-часть отвечает только за окно-оверлей: глобальные горячие клавиши,
// «режим призрака» (окно пропускает клики в игру), трей и кэш базы на диске.
// Весь поиск работает во фронтенде в памяти — так быстрее, чем гонять IPC.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, LogicalSize, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use tauri_plugin_window_state::StateFlags;

const DEFAULT_TOGGLE: &str = "Alt+Q";
const DEFAULT_GHOST: &str = "Alt+W";
const DEFAULT_DETAIN: &str = "Ctrl+1";
const DEFAULT_ARREST: &str = "Ctrl+2";

/// Клавиши по умолчанию; если Ctrl+1/2 заняты другой программой — хотя бы показ и призрак.
fn register_defaults(app: &AppHandle) {
    if let Err(e) = register_hotkeys(app, DEFAULT_TOGGLE, DEFAULT_GHOST, DEFAULT_DETAIN, DEFAULT_ARREST) {
        eprintln!("hotkeys: {e}");
        let _ = register_hotkeys(app, DEFAULT_TOGGLE, DEFAULT_GHOST, "", "");
    }
}

struct Overlay {
    ghost: bool,
    /// Настройка «поверх всех окон» (кнопка-булавка). Призрак всегда поверх, но после него возвращаем её.
    pinned: bool,
    /// Окно, которое было активно до показа оверлея (обычно GTA) — ему возвращаем фокус.
    prev_fg: usize,
    /// Команда для окна чек-листа, ждущая, пока окно загрузится (proc_take).
    proc_pending: Option<String>,
}

impl Default for Overlay {
    fn default() -> Self {
        Self { ghost: false, pinned: true, prev_fg: 0, proc_pending: None }
    }
}

struct AppState(Mutex<Overlay>);

/// Пока оверлей спрятан, просим WebView2 держать поменьше памяти — она нужнее игре.
/// На старых версиях WebView2 (без ICoreWebView2_19) просто ничего не происходит.
#[cfg(windows)]
fn set_memory_low(w: &WebviewWindow, low: bool) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows_core::Interface;
    let _ = w.with_webview(move |wv| unsafe {
        let Ok(core) = wv.controller().CoreWebView2() else { return };
        let Ok(core19) = core.cast::<ICoreWebView2_19>() else { return };
        let _ = core19.SetMemoryUsageTargetLevel(if low {
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
        } else {
            COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
        });
    });
}

#[cfg(not(windows))]
fn set_memory_low(_: &WebviewWindow, _: bool) {}

#[cfg(windows)]
mod fg {
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, SetForegroundWindow};
    pub fn get() -> usize {
        unsafe { GetForegroundWindow() as usize }
    }
    pub fn set(h: usize) {
        if h != 0 {
            unsafe {
                SetForegroundWindow(h as _);
            }
        }
    }
}

#[cfg(not(windows))]
mod fg {
    pub fn get() -> usize {
        0
    }
    pub fn set(_: usize) {}
}

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

fn own_hwnd(w: &WebviewWindow) -> usize {
    #[cfg(windows)]
    {
        w.hwnd().map(|h| h.0 as usize).unwrap_or(0)
    }
    #[cfg(not(windows))]
    {
        let _ = w;
        0
    }
}

fn remember_foreground(app: &AppHandle, w: &WebviewWindow) {
    let cur = fg::get();
    if cur != 0 && cur != own_hwnd(w) {
        app.state::<AppState>().0.lock().unwrap().prev_fg = cur;
    }
}

fn restore_foreground(app: &AppHandle) {
    let prev = app.state::<AppState>().0.lock().unwrap().prev_fg;
    fg::set(prev);
}

fn set_ghost(app: &AppHandle, w: &WebviewWindow, on: bool) {
    let pinned = {
        let state = app.state::<AppState>();
        let mut s = state.0.lock().unwrap();
        s.ghost = on;
        s.pinned
    };
    // закреплённая памятка должна быть видна поверх любого активного окна;
    // после призрака возвращаем то, что выбрано булавкой
    let _ = w.set_always_on_top(on || pinned);
    let _ = w.set_ignore_cursor_events(on);
    let _ = w.emit("ghost", on);
}

fn show_overlay(app: &AppHandle) {
    let Some(w) = main_window(app) else { return };
    remember_foreground(app, &w);
    if app.state::<AppState>().0.lock().unwrap().ghost {
        set_ghost(app, &w, false);
    }
    set_memory_low(&w, false);
    let _ = w.show();
    let _ = w.unminimize();
    let _ = w.set_focus();
    let _ = w.emit("overlay-shown", ());
}

fn hide_overlay(app: &AppHandle) {
    let Some(w) = main_window(app) else { return };
    let _ = w.hide();
    set_memory_low(&w, true);
    restore_foreground(app);
}

/// Alt+Q: оверлей в фокусе → спрятать; спрятан / не в фокусе / призрак → показать и дать фокус.
fn toggle_overlay(app: &AppHandle) {
    let Some(w) = main_window(app) else { return };
    let visible = w.is_visible().unwrap_or(false);
    let focused = w.is_focused().unwrap_or(false);
    let ghost = app.state::<AppState>().0.lock().unwrap().ghost;
    if visible && focused && !ghost {
        hide_overlay(app);
    } else {
        show_overlay(app);
    }
}

/// Alt+W: «призрак» — окно остаётся на экране полупрозрачным, но клики и клавиши идут в игру.
fn toggle_ghost(app: &AppHandle) {
    let Some(w) = main_window(app) else { return };
    let ghost = app.state::<AppState>().0.lock().unwrap().ghost;
    if ghost {
        show_overlay(app);
    } else {
        if !w.is_focused().unwrap_or(false) {
            remember_foreground(app, &w);
        }
        set_memory_low(&w, false);
        let _ = w.show();
        set_ghost(app, &w, true);
        restore_foreground(app);
    }
}

// ---------- окно чек-листа (задержание / арест) ----------
// Отдельное маленькое окно у правого края экрана: не трогает основной помощник и не забирает
// фокус у игры (focusable=false → WS_EX_NOACTIVATE, показ без активации). Двигается мышью
// за полосу часа, позицию запоминает window-state. Высоту подгоняет страница (proc_resize).
const PROC_W: f64 = 360.0;

fn proc_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("proc")
}

/// Окно игры (или что было активно) — запоминаем, только если это не наше окно.
fn remember_outside(app: &AppHandle) {
    let cur = fg::get();
    let ours = [main_window(app), proc_window(app)].into_iter().flatten().any(|w| own_hwnd(&w) == cur);
    if cur != 0 && !ours {
        app.state::<AppState>().0.lock().unwrap().prev_fg = cur;
    }
}

/// Правый край монитора, где сейчас основной оверлей (обычно — монитор с игрой).
fn proc_default_pos(app: &AppHandle) -> (f64, f64) {
    let mon = main_window(app)
        .and_then(|w| w.current_monitor().ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten());
    match mon {
        Some(m) => {
            let s = m.scale_factor();
            let (p, z) = (m.position(), m.size());
            ((p.x as f64 + z.width as f64) / s - PROC_W - 14.0, p.y as f64 / s + 96.0)
        }
        None => (100.0, 100.0),
    }
}

fn ensure_proc_window(app: &AppHandle) -> Option<WebviewWindow> {
    if let Some(w) = proc_window(app) {
        return Some(w);
    }
    let (x, y) = proc_default_pos(app);
    let built = WebviewWindowBuilder::new(app, "proc", WebviewUrl::App("proc.html".into()))
        .title("Majestic Helper — чек-лист")
        .inner_size(PROC_W, 320.0)
        .position(x, y)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .focused(false)
        .focusable(false)
        .visible(false)
        .build();
    match built {
        Ok(w) => Some(w),
        Err(e) => {
            eprintln!("proc window: {e}");
            None
        }
    }
}

/// Ctrl+1 / Ctrl+2 из игры и кнопки «Начать задержание / арест» в помощнике.
/// kind: detain | arrest (клавиши) · show-detain | show-arrest (кнопки)
fn proc_send(app: &AppHandle, kind: &str) {
    remember_outside(app);
    let before = fg::get();
    let Some(w) = ensure_proc_window(app) else { return };
    app.state::<AppState>().0.lock().unwrap().proc_pending = Some(kind.to_string());
    if !w.is_visible().unwrap_or(false) {
        set_memory_low(&w, false);
        let _ = w.show();
        let _ = w.set_always_on_top(true);
        // на всякий случай: если система всё же активировала окно — вернуть фокус, кому был
        if fg::get() != before {
            fg::set(before);
        }
    }
    let _ = w.emit_to("proc", "proc-key", ());
}

fn proc_hotkey(app: &AppHandle, kind: &'static str) {
    proc_send(app, kind);
}

fn parse_key(s: &str) -> Result<Shortcut, String> {
    s.parse().map_err(|e| format!("Не удалось разобрать «{s}»: {e}"))
}

fn register_hotkeys(app: &AppHandle, toggle: &str, ghost: &str, detain: &str, arrest: &str) -> Result<(), String> {
    let t = parse_key(toggle)?;
    let g = parse_key(ghost)?;
    // клавиши процесса необязательны: пустая строка — не назначена
    let d = if detain.is_empty() { None } else { Some(parse_key(detain)?) };
    let a = if arrest.is_empty() { None } else { Some(parse_key(arrest)?) };
    let all: Vec<Shortcut> = [Some(t), Some(g), d, a].into_iter().flatten().collect();
    for i in 0..all.len() {
        for j in i + 1..all.len() {
            if all[i] == all[j] {
                return Err("Две функции на одной комбинации клавиш".into());
            }
        }
    }
    let gs = app.global_shortcut();
    gs.unregister_all().map_err(|e| e.to_string())?;
    gs.on_shortcut(t, |app, _, ev| {
        if ev.state() == ShortcutState::Pressed {
            toggle_overlay(app);
        }
    })
    .map_err(|e| format!("«{toggle}» занята другой программой: {e}"))?;
    gs.on_shortcut(g, |app, _, ev| {
        if ev.state() == ShortcutState::Pressed {
            toggle_ghost(app);
        }
    })
    .map_err(|e| format!("«{ghost}» занята другой программой: {e}"))?;
    if let Some(d) = d {
        gs.on_shortcut(d, |app, _, ev| {
            if ev.state() == ShortcutState::Pressed {
                proc_hotkey(app, "detain");
            }
        })
        .map_err(|e| format!("«{detain}» занята другой программой: {e}"))?;
    }
    if let Some(a) = a {
        gs.on_shortcut(a, |app, _, ev| {
            if ev.state() == ShortcutState::Pressed {
                proc_hotkey(app, "arrest");
            }
        })
        .map_err(|e| format!("«{arrest}» занята другой программой: {e}"))?;
    }
    Ok(())
}

fn cache_path(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let ok = !name.is_empty()
        && name.len() < 64
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.')
        && !name.contains("..");
    if !ok {
        return Err("bad cache name".into());
    }
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("cache");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(name))
}

// ---------- команды для фронтенда ----------

#[tauri::command]
fn set_hotkeys(
    app: AppHandle,
    toggle: String,
    ghost: String,
    detain: Option<String>,
    arrest: Option<String>,
) -> Result<(), String> {
    let detain = detain.unwrap_or_else(|| DEFAULT_DETAIN.into());
    let arrest = arrest.unwrap_or_else(|| DEFAULT_ARREST.into());
    let res = register_hotkeys(&app, &toggle, &ghost, &detain, &arrest);
    if res.is_err() {
        // не оставляем пользователя совсем без горячих клавиш
        register_defaults(&app);
    }
    res
}

/// Временно снимает горячие клавиши, пока пользователь записывает новую комбинацию.
#[tauri::command]
fn pause_hotkeys(app: AppHandle) {
    let _ = app.global_shortcut().unregister_all();
}

/// Кнопка-булавка: «поверх всех окон». В режиме призрака окно остаётся поверх в любом случае.
#[tauri::command]
fn set_pinned(app: AppHandle, on: bool) {
    let ghost = {
        let state = app.state::<AppState>();
        let mut s = state.0.lock().unwrap();
        s.pinned = on;
        s.ghost
    };
    if let Some(w) = main_window(&app) {
        let _ = w.set_always_on_top(on || ghost);
    }
}

#[tauri::command]
fn overlay_hide(app: AppHandle) {
    hide_overlay(&app);
}

#[tauri::command]
fn overlay_ghost(app: AppHandle) {
    toggle_ghost(&app);
}

// async: команда может создать окно чек-листа, а создание окна из синхронной команды
// на Windows взаимно блокирует главный поток (окно остаётся about:blank, invoke не возвращается).
#[tauri::command]
async fn proc_cmd(app: AppHandle, kind: String) {
    if matches!(kind.as_str(), "detain" | "arrest" | "show-detain" | "show-arrest") {
        proc_send(&app, &kind);
    }
}

/// Окно чек-листа забирает команду, которая пришла, пока оно грузилось.
#[tauri::command]
fn proc_take(app: AppHandle) -> Option<String> {
    app.state::<AppState>().0.lock().unwrap().proc_pending.take()
}

#[tauri::command]
fn proc_resize(app: AppHandle, h: f64) {
    if let Some(w) = proc_window(&app) {
        let _ = w.set_size(LogicalSize::new(PROC_W, h.clamp(48.0, 1000.0)));
    }
}

/// Процесс завершён — окно прячем (не уничтожаем: позиция и быстрый повторный показ).
#[tauri::command]
fn proc_close(app: AppHandle) {
    if let Some(w) = proc_window(&app) {
        let was_fg = fg::get() == own_hwnd(&w);
        let _ = w.hide();
        set_memory_low(&w, true);
        if was_fg {
            restore_foreground(&app);
        }
    }
}

/// После клика по чек-листу фокус — обратно игре (если окно его всё-таки получило).
#[tauri::command]
fn proc_release(app: AppHandle) {
    if let Some(w) = proc_window(&app) {
        if fg::get() == own_hwnd(&w) {
            restore_foreground(&app);
        }
    }
}

#[tauri::command]
fn app_quit(app: AppHandle) {
    app.exit(0);
}

// чтение/запись базы (≈2 МБ) — в пуле потоков, а не в главном потоке окна
#[tauri::command(async)]
fn read_cache(app: AppHandle, name: String) -> Result<Option<String>, String> {
    let p = cache_path(&app, &name)?;
    match fs::read_to_string(p) {
        Ok(s) => Ok(Some(s)),
        Err(_) => Ok(None),
    }
}

#[tauri::command(async)]
fn write_cache(app: AppHandle, name: String, data: String) -> Result<(), String> {
    let p = cache_path(&app, &name)?;
    let tmp = p.with_extension("tmp");
    fs::write(&tmp, data).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &p).map_err(|e| e.to_string())
}

/// Экспорт для переноса на другой ПК: файл в папку «Загрузки» (или «Документы»). Возвращает путь.
#[tauri::command(async)]
fn export_file(app: AppHandle, name: String, data: String) -> Result<String, String> {
    let ok = !name.is_empty()
        && name.len() < 80
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.')
        && !name.contains("..");
    if !ok {
        return Err("bad file name".into());
    }
    let dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().document_dir())
        .map_err(|e| e.to_string())?;
    let p = dir.join(name);
    fs::write(&p, data).map_err(|e| e.to_string())?;
    Ok(p.to_string_lossy().into_owned())
}

// ---------- автообновление программы ----------
// Источник — latest.json в релизах GitHub (tauri.conf.json → plugins.updater.endpoints).
// Установщик проверяется по подписи (pubkey в конфиге): подменить обновление без закрытого ключа нельзя.

/// (новая версия, текущая версия, описание) — или None, если обновлений нет.
#[tauri::command(async)]
async fn update_check(app: AppHandle) -> Result<Option<(String, String, Option<String>)>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let updater = app.updater().map_err(|e| e.to_string())?;
    Ok(updater
        .check()
        .await
        .map_err(|e| e.to_string())?
        .map(|u| (u.version.clone(), u.current_version.clone(), u.body.clone())))
}

/// Скачать, проверить подпись и установить. Прогресс — событие "update-progress" [скачано, всего].
/// На Windows установщик сам закрывает программу и запускает новую версию.
#[tauri::command(async)]
async fn update_install(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_updater::UpdaterExt;
    let updater = app.updater().map_err(|e| e.to_string())?;
    let update = updater
        .check()
        .await
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "обновлений нет".to_string())?;
    let h = app.clone();
    let mut got: u64 = 0;
    update
        .download_and_install(
            move |chunk, total| {
                got += chunk as u64;
                let _ = h.emit_to("main", "update-progress", (got, total));
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;
    app.restart();
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_overlay(app);
        }))
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION)
                .build(),
        )
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(AppState(Mutex::new(Overlay::default())))
        .invoke_handler(tauri::generate_handler![
            set_hotkeys,
            pause_hotkeys,
            set_pinned,
            overlay_hide,
            overlay_ghost,
            app_quit,
            proc_cmd,
            proc_take,
            proc_resize,
            proc_close,
            proc_release,
            read_cache,
            write_cache,
            update_check,
            update_install,
            export_file
        ])
        .setup(|app| {
            let handle = app.handle().clone();

            register_defaults(&handle);

            let toggle_i = MenuItem::with_id(app, "toggle", "Показать / скрыть", true, None::<&str>)?;
            let ghost_i = MenuItem::with_id(app, "ghost", "Режим призрака", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Выход", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&toggle_i, &ghost_i, &quit_i])?;

            let mut tray = TrayIconBuilder::with_id("main")
                .tooltip("Majestic Helper — Server ORLANDO")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, ev| match ev.id.as_ref() {
                    "toggle" => toggle_overlay(app),
                    "ghost" => toggle_ghost(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, ev| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = ev
                    {
                        toggle_overlay(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            // окно создаётся скрытым (без мигания), показываем после восстановления позиции
            if let Some(w) = main_window(&handle) {
                let _ = w.show();
                let _ = w.set_focus();
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("ошибка запуска Majestic Helper");
}
