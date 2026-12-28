//! With an account, closing the window doesn't close the app: it stays in the tray, in step and
//! waiting for reminders (PLAN.md §7a). Without one there's nothing to wait for: no tray, and the
//! ✕ closes it. The webview says which of the three it is (`lib/account-live.ts`).
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::Deserialize;
use tauri::async_runtime::JoinHandle;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, State, WebviewWindow, Window, WindowEvent};

use crate::reminders;

/// What Windows starts the app with (Settings → Startup): in the tray, without its window.
pub const AUTOSTART: &str = "--autostart";
const TRAY: &str = "tray";
/// Started without its window, the app shows it anyway if nobody says by then that there's an
/// account: it must never run with nothing on screen.
const UNKNOWN_FOR: Duration = Duration::from_secs(30);

#[derive(Default)]
pub struct Background {
    stays: AtomicBool,
    listening: Mutex<Option<JoinHandle<()>>>,
}

#[derive(Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    /// No account.
    Off,
    /// The session ended: nothing arrives until signing in again.
    Expired,
    /// Signed in.
    On,
}

#[tauri::command]
pub fn background(app: AppHandle, state: State<'_, Background>, mode: Mode) -> Result<(), String> {
    let stays = mode != Mode::Off;
    let listening = (mode == Mode::On).then(|| tauri::async_runtime::spawn(reminders::listen(app.clone())));
    let old = std::mem::replace(&mut *state.listening.lock().unwrap_or_else(|poisoned| poisoned.into_inner()), listening);
    if let Some(old) = old {
        old.abort();
    }

    if mode == Mode::Off {
        reminders::forget_shown(&app);
    }

    // The tray first: the window only hides (or stays hidden) when there's a way back to it.
    let tray = if stays { show_tray(&app) } else { Ok(drop(app.remove_tray_by_id(TRAY))) };
    state.stays.store(stays && tray.is_ok(), Ordering::Relaxed);

    let hidden = window(&app).is_some_and(|w| !w.is_visible().unwrap_or(true));
    if hidden && !state.stays.load(Ordering::Relaxed) {
        open(&app);
    } else if hidden && mode == Mode::Expired {
        reminders::say_expired(&app);
    }
    tray.map_err(|e| format!("The tray icon didn't appear: {e}"))
}

fn show_tray(app: &AppHandle) -> tauri::Result<()> {
    if app.tray_by_id(TRAY).is_some() {
        return Ok(());
    }
    let menu = Menu::with_items(
        app,
        &[
            &MenuItem::with_id(app, "open", "Open NeoPlanner", true, None::<&str>)?,
            &MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?,
        ],
    )?;
    let mut tray = TrayIconBuilder::with_id(TRAY)
        .tooltip(&app.package_info().name)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => open(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                open(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app).map(drop)
}

fn window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

/// Brings the window back, wherever it was.
pub fn open(app: &AppHandle) {
    if let Some(window) = window(app) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Launched again while it runs: by hand, by a notification's link, or by Windows (nothing to do).
pub fn launched(app: &AppHandle, args: Vec<String>) {
    if !args.iter().any(|arg| arg == AUTOSTART) {
        open(app);
        reminders::opened_by(app, args.into_iter());
    }
}

/// The window starts hidden (tauri.conf.json): shown here, unless Windows started the app.
pub fn start(app: &AppHandle) {
    if !std::env::args().any(|arg| arg == AUTOSTART) {
        return launched(app, std::env::args().collect());
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(UNKNOWN_FOR).await;
        if !app.state::<Background>().stays.load(Ordering::Relaxed) {
            open(&app);
        }
    });
}

pub fn on_window_event(window: &Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event
        && window.state::<Background>().stays.load(Ordering::Relaxed)
    {
        api.prevent_close();
        let _ = window.hide();
    }
}
