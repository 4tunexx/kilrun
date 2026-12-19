//! Kilrun desktop game client.
//!
//! A thin native shell around the live Kilrun platform: it opens straight into
//! the game (sign-in, lobby, shop, live matches) on a tuned WebView2 with the
//! GPU flags a real-time 3D game wants, remembers fullscreen, keeps a single
//! instance, and falls back to a local "can't reach Kilrun" screen with retry.
//! Matches run on the same platform and game servers as the website, so
//! accounts, progression and inventory are shared with it.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, WebviewWindow};

const GAME_VERSION: &str = env!("CARGO_PKG_VERSION");

fn platform_origin() -> String {
    std::env::var("KILRUN_PLATFORM_URL")
        .ok()
        .filter(|v| v.starts_with("http"))
        .or_else(|| option_env!("KILRUN_PLATFORM_URL").map(str::to_string))
        .unwrap_or_else(|| "https://kilrun.vercel.app".to_string())
        .trim_end_matches('/')
        .to_string()
}

#[derive(Serialize, Deserialize, Default)]
struct Settings {
    fullscreen: bool,
}

fn settings_path() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("Kilrun")
        .join("game-settings.json")
}

fn read_settings() -> Settings {
    fs::read_to_string(settings_path())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn write_settings(s: &Settings) {
    let path = settings_path();
    if let Some(dir) = path.parent() {
        let _ = fs::create_dir_all(dir);
    }
    if let Ok(json) = serde_json::to_string(s) {
        let _ = fs::write(path, json);
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LaunchInfo {
    version: &'static str,
    platform_url: String,
    fullscreen: bool,
}

#[tauri::command]
fn launch_info(window: WebviewWindow) -> LaunchInfo {
    LaunchInfo {
        version: GAME_VERSION,
        platform_url: platform_origin(),
        fullscreen: window.is_fullscreen().unwrap_or(false),
    }
}

#[tauri::command]
fn toggle_fullscreen(window: WebviewWindow) -> bool {
    let next = !window.is_fullscreen().unwrap_or(false);
    let _ = window.set_fullscreen(next);
    write_settings(&Settings { fullscreen: next });
    next
}

#[tauri::command]
fn quit_game(app: AppHandle) {
    app.exit(0);
}

/// Back to the local launcher (used by the offline screen's retry and by "Exit to launcher").
#[tauri::command]
fn open_launcher(window: WebviewWindow) -> Result<(), String> {
    window
        .eval("location.href = 'tauri://localhost/index.html'")
        .map_err(|e| e.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .invoke_handler(tauri::generate_handler![
            launch_info,
            toggle_fullscreen,
            quit_game,
            open_launcher
        ])
        .setup(|app| {
            if let Some(w) = app.get_webview_window("main") {
                if read_settings().fullscreen {
                    let _ = w.set_fullscreen(true);
                }
            }
            Ok(())
        })
        .on_page_load(|window, _payload| {
            // F11 / Alt+Enter toggle fullscreen on the launcher and on the live site.
            let _ = window.eval(format!(
                "window.__KILRUN_GAME__=true;window.__KILRUN_GAME_VERSION__='{GAME_VERSION}';\
                 if(!window.__kilrunKeys){{window.__kilrunKeys=true;\
                 window.addEventListener('keydown',function(e){{\
                 if(e.key==='F11'||(e.altKey&&e.key==='Enter')){{e.preventDefault();\
                 var i=window.__TAURI_INTERNALS__;if(i&&i.invoke)i.invoke('toggle_fullscreen');}}\
                 }},true);\
                 window.addEventListener('contextmenu',function(e){{if(!e.shiftKey)e.preventDefault();}});}}"
            ));
        })
        .run(tauri::generate_context!())
        .expect("error while running Kilrun");
}
