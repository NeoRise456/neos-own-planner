//! The window that installs NeoPlanner. It only shows what's happening: the installing itself
//! (files, shortcuts, the uninstaller, closing an open copy) is the ordinary installer's, which
//! this program carries inside and runs silently. Your data is never touched.
#![windows_subsystem = "windows"]

use std::cmp::Ordering::{Equal, Greater, Less};
use std::ffi::c_void;
use std::fs::{self, OpenOptions};
use std::os::windows::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::ptr::null_mut;
use std::sync::atomic::{AtomicBool, Ordering};

use semver::Version;
use serde::Serialize;
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use windows_sys::Win32::Storage::FileSystem::{
    GetFileVersionInfoSizeW, GetFileVersionInfoW, VS_FIXEDFILEINFO, VerQueryValueW,
};
use winreg::RegKey;
use winreg::enums::HKEY_CURRENT_USER;

const PRODUCT: &str = env!("SETUP_PRODUCT");
const VERSION: &str = env!("SETUP_VERSION");
static INSTALLER: &[u8] = include_bytes!(env!("SETUP_PAYLOAD"));

/// While it installs, the window can't be closed.
#[derive(Default)]
struct Busy(AtomicBool);

/// What Windows knows about the copy that's already here.
struct Installed {
    version: String,
    exe: PathBuf,
}

fn installed() -> Option<Installed> {
    let key = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(format!(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{PRODUCT}"))
        .ok()?;
    let text = |name: &str| key.get_value::<String, _>(name).ok();
    let folder = PathBuf::from(text("InstallLocation")?.trim_matches('"'));
    let exe = folder.join(text("MainBinaryName")?);
    Some(Installed { version: version_of(&exe)?, exe })
}

/// The version written in the program itself. The one Windows lists isn't enough: when the
/// ordinary installer isn't allowed to replace the program, it lists the new version anyway and
/// says it went well.
fn version_of(exe: &Path) -> Option<String> {
    let path: Vec<u16> = exe.as_os_str().encode_wide().chain([0]).collect();
    // SAFETY: `path` ends in a zero, `info` has the size Windows asked for, and what
    // `VerQueryValueW` points at lives inside `info`, which outlives its use.
    unsafe {
        let size = GetFileVersionInfoSizeW(path.as_ptr(), null_mut());
        if size == 0 {
            return None;
        }
        let mut info = vec![0u32; (size as usize).div_ceil(4)];
        if GetFileVersionInfoW(path.as_ptr(), 0, size, info.as_mut_ptr().cast()) == 0 {
            return None;
        }
        let (mut fixed, mut len) = (null_mut::<c_void>(), 0);
        if VerQueryValueW(info.as_ptr().cast(), windows_sys::w!("\\"), &mut fixed, &mut len) == 0
            || (len as usize) < size_of::<VS_FIXEDFILEINFO>()
        {
            return None;
        }
        let v = fixed.cast::<VS_FIXEDFILEINFO>().read_unaligned();
        let (major, minor) = (v.dwFileVersionMS >> 16, v.dwFileVersionMS & 0xffff);
        Some(format!("{major}.{minor}.{}", v.dwFileVersionLS >> 16))
    }
}

/// Windows doesn't let anyone write to a program that's open (only add to its end, so `append`
/// wouldn't tell). Nothing is written here.
fn is_open(exe: &Path) -> bool {
    OpenOptions::new().write(true).open(exe).is_err_and(|e| e.raw_os_error() == Some(32))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Situation {
    version: &'static str,
    installed: Option<String>,
    /// `new`, `update`, `same` or `newer` (the one installed is newer than this one).
    kind: &'static str,
    open: bool,
}

#[tauri::command]
fn situation() -> Situation {
    let here = installed();
    Situation {
        version: VERSION,
        kind: here.as_ref().map_or("new", |i| compare(&i.version)),
        open: here.as_ref().is_some_and(|i| is_open(&i.exe)),
        installed: here.map(|i| i.version),
    }
}

fn compare(installed: &str) -> &'static str {
    match (Version::parse(installed), Version::parse(VERSION)) {
        (Ok(here), Ok(this)) => match here.cmp(&this) {
            Less => "update",
            Equal => "same",
            Greater => "newer",
        },
        _ => "update",
    }
}

#[tauri::command]
async fn install(busy: State<'_, Busy>) -> Result<(), String> {
    if busy.0.swap(true, Ordering::SeqCst) {
        return Err("It's already installing.".into());
    }
    let result = tauri::async_runtime::spawn_blocking(run_silently).await;
    busy.0.store(false, Ordering::SeqCst);
    result.map_err(|e| e.to_string())?
}

fn run_silently() -> Result<(), String> {
    let setup = unpack().map_err(|e| format!("The installer couldn't be unpacked: {e}"))?;
    let mut command = Command::new(&setup);
    command.arg("/S");
    // An update leaves the shortcuts as they are: one you deleted doesn't come back.
    if installed().is_some() {
        command.arg("/UPDATE");
    }
    let status = command.status();
    let _ = fs::remove_file(&setup);

    let status = status.map_err(|e| format!("Windows didn't let the installer run: {e}"))?;
    if !status.success() {
        return Err(format!("The installer stopped before it finished (code {}).", status.code().unwrap_or(-1)));
    }
    match installed() {
        Some(here) if here.version == VERSION => Ok(()),
        Some(_) => Err("Windows didn't let it replace the old version.".into()),
        None => Err("The installer finished, but NeoPlanner isn't there.".into()),
    }
}

fn folder() -> PathBuf {
    std::env::temp_dir().join(format!("{PRODUCT} Setup"))
}

fn unpack() -> std::io::Result<PathBuf> {
    fs::create_dir_all(folder())?;
    let path = folder().join(format!("installer-{}.exe", std::process::id()));
    fs::write(&path, INSTALLER)?;
    Ok(path)
}

/// Opens the installed app and leaves.
#[tauri::command]
fn open_app(app: AppHandle) -> Result<(), String> {
    let here = installed().ok_or("It isn't installed.")?;
    Command::new(&here.exe).spawn().map_err(|e| format!("It didn't open: {e}"))?;
    app.exit(0);
    Ok(())
}

/// The ordinary installer, with its own windows, and leaves.
#[tauri::command]
fn use_standard(app: AppHandle) -> Result<(), String> {
    run_standard()?;
    app.exit(0);
    Ok(())
}

fn run_standard() -> Result<(), String> {
    let setup = unpack().map_err(|e| e.to_string())?;
    Command::new(setup).spawn().map(drop).map_err(|e| e.to_string())
}

fn main() {
    // This window needs WebView2, which Windows 10 and 11 nearly always have. Without it, the
    // ordinary installer does everything, that included.
    if tauri::webview_version().is_err() {
        let _ = run_standard();
        return;
    }
    tauri::Builder::default()
        .manage(Busy::default())
        .invoke_handler(tauri::generate_handler![situation, install, open_app, use_standard])
        .setup(|app| {
            // Shown by the page once it's drawn, so there's never a blank window.
            WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title(format!("{PRODUCT} Setup"))
                .inner_size(720.0, 450.0)
                .resizable(false)
                .maximizable(false)
                .decorations(false)
                .visible(false)
                .center()
                .background_color(tauri::window::Color(0, 0, 0, 255))
                .data_directory(folder().join("webview"))
                .build()?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event
                && window.state::<Busy>().0.load(Ordering::SeqCst)
            {
                api.prevent_close();
            }
        })
        .run(tauri::generate_context!())
        .expect("the setup window should open");
}
