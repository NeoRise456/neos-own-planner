// Tauri core process: the desktop shell (the window, the tray) and the
// PowerSync plugin, which owns the local SQLite file. Queries and rules stay in
// TypeScript (packages/data, packages/core) — see PLAN.md §4–7. The account's session and the
// connection to our server also live here, so the session token never reaches the webview; so do
// reminders, which arrive with the window hidden.
use tauri::Manager;

mod account;
mod background;
mod reminders;
mod sync;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // Opening it again brings back the window of the one in the tray. First among the plugins, as
    // it asks to be. Not in development, which would never open next to the installed app.
    #[cfg(not(debug_assertions))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _| background::launched(app, args)));
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_powersync::init())
        .manage(account::Account::new())
        .manage(sync::Watcher::default())
        .manage(background::Background::default())
        .manage(reminders::Clicked::default())
        .invoke_handler(tauri::generate_handler![
            account::account_open,
            account::account_sign_in,
            account::account_sign_out,
            sync::sync_watch,
            sync::sync_connect,
            background::background,
            reminders::reminder_clicked,
        ])
        .on_window_event(background::on_window_event)
        .setup(|app| {
            // The plugin opens the database inside the app data folder but doesn't create it.
            std::fs::create_dir_all(app.path().app_data_dir()?)?;
            // Settings → Startup: "Open when the computer starts" (off until you turn it on;
            // Windows keeps the on/off itself). "--autostart" starts it in the tray.
            #[cfg(desktop)]
            app.handle().plugin(tauri_plugin_autostart::init(
                tauri_plugin_autostart::MacosLauncher::LaunchAgent,
                Some(vec![background::AUTOSTART]),
            ))?;
            if let Err(error) = reminders::register(app.handle()) {
                eprintln!("Windows wasn't told about our notifications: {error}");
            }
            background::start(app.handle());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
