//! Kilrun Pulsar - the anti-cheat app players run before Ranked.
//!
//! A small window (profile, status, shield) plus a tray icon. Minimising or
//! closing the window hides it to the tray; Pulsar keeps scanning in the
//! background. Quit from the tray menu or the app's power button.
//!
//! Every `intervalMs` it looks at the running process names, compares them with
//! the blocklist served by the Kilrun hub, and sends a heartbeat. Ranked rooms
//! only accept players whose newest heartbeat is fresh and clean.
//! It does NOT read game memory, take screenshots or send anything except the
//! names of blocklisted programs it found. See docs/PULSAR_ANTICHEAT.md.

mod scan;

use scan::{find_blocked, Finding};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use sysinfo::System;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};

const VERSION: &str = env!("CARGO_PKG_VERSION");
const DEFAULT_HUB: &str = "https://kilrun.vercel.app";
const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_NAME: &str = "KilrunPulsar";

#[derive(Serialize, Deserialize, Clone)]
struct Saved {
    hub: String,
    token: String,
    username: String,
}

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
struct Profile {
    username: String,
    avatar_url: String,
    kp: i64,
    rank: String,
    rank_color: String,
}

/// What the window shows. `status`: starting | unlinked | protected | flagged | outdated | offline
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct View {
    version: &'static str,
    status: String,
    findings: Vec<String>,
    profile: Option<Profile>,
    last_scan_ms: u64,
    scans: u32,
    interval_ms: u64,
    autostart: bool,
    error: String,
    hub: String,
}

struct AppState {
    view: Arc<Mutex<View>>,
    wake: Sender<()>,
}

#[derive(Deserialize)]
struct Config {
    #[serde(rename = "intervalMs", default = "default_interval")]
    interval_ms: u64,
    #[serde(default)]
    blocklist: Vec<String>,
}

fn default_interval() -> u64 {
    15_000
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn config_path() -> PathBuf {
    let mut p = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    p.push("KilrunPulsar");
    let _ = std::fs::create_dir_all(&p);
    p.push("device.json");
    p
}

fn hub_url() -> String {
    std::env::var("KILRUN_HUB_URL")
        .ok()
        .or_else(|| option_env!("KILRUN_HUB_URL").map(str::to_string))
        .map(|s| s.trim().trim_end_matches('/').to_string())
        .filter(|s| s.starts_with("http"))
        .unwrap_or_else(|| DEFAULT_HUB.to_string())
}

fn load_saved() -> Option<Saved> {
    serde_json::from_str(&std::fs::read_to_string(config_path()).ok()?).ok()
}

fn save_saved(s: &Saved) {
    let _ = std::fs::write(config_path(), serde_json::to_string(s).unwrap_or_default());
}

fn error_text(e: ureq::Error) -> String {
    match e {
        ureq::Error::Status(_, r) => r
            .into_json::<serde_json::Value>()
            .ok()
            .and_then(|v| v["error"].as_str().map(str::to_string))
            .unwrap_or_else(|| "Request failed".to_string()),
        _ => "Cannot reach Kilrun. Check your internet.".to_string(),
    }
}

// ---- Windows autostart (HKCU Run key; no admin needed) ----

fn reg(args: &[&str]) -> Option<std::process::Output> {
    let mut cmd = std::process::Command::new("reg");
    cmd.args(args);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // no console flash
    }
    cmd.output().ok()
}

fn autostart_enabled() -> bool {
    reg(&["query", RUN_KEY, "/v", RUN_NAME]).map(|o| o.status.success()).unwrap_or(false)
}

fn set_autostart(on: bool) {
    if on {
        if let Ok(exe) = std::env::current_exe() {
            let value = format!("\"{}\" --hidden", exe.display());
            reg(&["add", RUN_KEY, "/v", RUN_NAME, "/t", "REG_SZ", "/d", &value, "/f"]);
        }
    } else {
        reg(&["delete", RUN_KEY, "/v", RUN_NAME, "/f"]);
    }
}

// ---- Shared view + events ----

fn publish(app: &AppHandle, view: &Arc<Mutex<View>>) {
    let snapshot = view.lock().map(|v| v.clone()).ok();
    if let Some(v) = snapshot {
        let tip = match v.status.as_str() {
            "protected" => "Kilrun Pulsar - protected",
            "flagged" => "Kilrun Pulsar - blocked program found",
            "unlinked" => "Kilrun Pulsar - link this PC",
            _ => "Kilrun Pulsar",
        };
        if let Some(tray) = app.tray_by_id("main") {
            let _ = tray.set_tooltip(Some(tip));
        }
        let _ = app.emit("pulsar-state", v);
    }
}

fn fetch_profile(saved: &Saved) -> Option<Profile> {
    let v: serde_json::Value = ureq::get(&format!("{}/api/pulsar/me", saved.hub))
        .set("Authorization", &format!("Bearer {}", saved.token))
        .timeout(Duration::from_secs(10))
        .call()
        .ok()?
        .into_json()
        .ok()?;
    if v["ok"] != true {
        return None;
    }
    Some(Profile {
        username: v["username"].as_str().unwrap_or("Player").to_string(),
        avatar_url: v["avatarUrl"].as_str().unwrap_or("").to_string(),
        kp: v["kp"].as_i64().unwrap_or(0),
        rank: v["rank"].as_str().unwrap_or("Unranked").to_string(),
        rank_color: v["rankColor"].as_str().unwrap_or("#94a3b8").to_string(),
    })
}

fn fetch_config(hub: &str) -> Config {
    ureq::get(&format!("{hub}/api/pulsar/config"))
        .timeout(Duration::from_secs(10))
        .call()
        .ok()
        .and_then(|r| r.into_json::<Config>().ok())
        .unwrap_or(Config { interval_ms: default_interval(), blocklist: Vec::new() })
}

#[derive(Serialize)]
struct Heartbeat<'a> {
    version: &'a str,
    os: &'a str,
    scanning: bool,
    findings: &'a [Finding],
}

/// The scanning loop. Runs for the whole life of the app.
fn worker(app: AppHandle, view: Arc<Mutex<View>>, wake: Receiver<()>) {
    let mut sys = System::new();
    let mut config: Option<(String, Config)> = None;
    let mut beats: u32 = 0;
    loop {
        let Some(saved) = load_saved() else {
            if let Ok(mut v) = view.lock() {
                v.status = "unlinked".into();
                v.profile = None;
                v.findings.clear();
                v.error.clear();
            }
            publish(&app, &view);
            let _ = wake.recv_timeout(Duration::from_secs(3));
            continue;
        };

        // Rules refresh about every 5 minutes without reinstalling.
        if config.as_ref().map(|(h, _)| h != &saved.hub).unwrap_or(true) || beats % 20 == 0 {
            config = Some((saved.hub.clone(), fetch_config(&saved.hub)));
        }
        let cfg = &config.as_ref().unwrap().1;
        if beats % 10 == 0 || view.lock().map(|v| v.profile.is_none()).unwrap_or(false) {
            if let Some(p) = fetch_profile(&saved) {
                if let Ok(mut v) = view.lock() {
                    v.profile = Some(p);
                }
            }
        }

        sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
        let names: Vec<String> = sys.processes().values().map(|p| p.name().to_string_lossy().to_string()).collect();
        let findings = find_blocked(names.iter().map(|s| s.as_str()), &cfg.blocklist);

        let res = ureq::post(&format!("{}/api/pulsar/heartbeat", saved.hub))
            .set("Authorization", &format!("Bearer {}", saved.token))
            .timeout(Duration::from_secs(10))
            .send_json(serde_json::to_value(Heartbeat { version: VERSION, os: std::env::consts::OS, scanning: true, findings: &findings }).unwrap_or_default());

        let interval = cfg.interval_ms.clamp(5_000, 60_000);
        if let Ok(mut v) = view.lock() {
            v.interval_ms = interval;
            v.hub = saved.hub.clone();
            v.findings = findings.iter().map(|f| f.detail.clone()).collect();
            match res {
                Ok(r) => {
                    let body: serde_json::Value = r.into_json().unwrap_or_default();
                    v.status = match body["verdict"].as_str().unwrap_or("") {
                        "clean" => "protected",
                        "flagged" => "flagged",
                        "outdated" => "outdated",
                        _ => "offline",
                    }
                    .into();
                    v.error.clear();
                    v.last_scan_ms = now_ms();
                    v.scans += 1;
                }
                Err(ureq::Error::Status(401, _)) => {
                    // Unlinked from the website: forget this install.
                    let _ = std::fs::remove_file(config_path());
                    v.status = "unlinked".into();
                    v.profile = None;
                    v.error = "This PC was unlinked on the website. Link it again to play Ranked.".into();
                }
                Err(e) => {
                    v.status = "offline".into();
                    v.error = error_text(e);
                }
            }
        }
        publish(&app, &view);
        beats = beats.wrapping_add(1);
        let _ = wake.recv_timeout(Duration::from_millis(interval));
    }
}

// ---- Commands ----

#[tauri::command]
fn get_state(state: State<'_, AppState>) -> View {
    let mut v = state.view.lock().map(|v| v.clone()).unwrap();
    v.autostart = autostart_enabled();
    v
}

#[tauri::command]
async fn link(code: String, state: State<'_, AppState>, app: AppHandle) -> Result<(), String> {
    let view = state.view.clone();
    let wake = state.wake.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let hub = hub_url();
        let host = std::env::var("COMPUTERNAME").unwrap_or_default();
        let r = ureq::post(&format!("{hub}/api/pulsar/register"))
            .timeout(Duration::from_secs(15))
            .send_json(serde_json::json!({
                "code": code.trim(),
                "label": host,
                "os": std::env::consts::OS,
                "version": VERSION,
            }))
            .map_err(error_text)?;
        let v: serde_json::Value = r.into_json().map_err(|_| "Unexpected reply".to_string())?;
        if v["ok"] != true {
            return Err(v["error"].as_str().unwrap_or("Link failed").to_string());
        }
        save_saved(&Saved {
            hub,
            token: v["token"].as_str().ok_or("Unexpected reply")?.to_string(),
            username: v["username"].as_str().unwrap_or("player").to_string(),
        });
        if let Ok(mut s) = view.lock() {
            s.status = "starting".into();
            s.error.clear();
            s.profile = None;
        }
        publish(&app, &view);
        let _ = wake.send(());
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn unlink(state: State<'_, AppState>) {
    let _ = std::fs::remove_file(config_path());
    let _ = state.wake.send(());
}

#[tauri::command]
fn rescan(state: State<'_, AppState>) {
    let _ = state.wake.send(());
}

#[tauri::command]
fn set_start_with_windows(on: bool) -> bool {
    set_autostart(on);
    autostart_enabled()
}

#[tauri::command]
fn open_hub(state: State<'_, AppState>) {
    let hub = state.view.lock().map(|v| v.hub.clone()).unwrap_or_default();
    let url = if hub.is_empty() { hub_url() } else { hub };
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("cmd").args(["/C", "start", "", &url]).creation_flags(0x0800_0000).spawn();
    }
    #[cfg(not(windows))]
    {
        let _ = std::process::Command::new("xdg-open").arg(&url).spawn();
    }
}

#[tauri::command]
fn hide_window(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.hide();
    }
}

/// Tell the hub we are leaving so the website shows Pulsar offline immediately.
fn send_goodbye() {
    if let Some(saved) = load_saved() {
        let _ = ureq::post(&format!("{}/api/pulsar/heartbeat", saved.hub))
            .set("Authorization", &format!("Bearer {}", saved.token))
            .timeout(Duration::from_secs(3))
            .send_json(serde_json::json!({ "goodbye": true }));
    }
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    send_goodbye();
    app.exit(0);
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

pub fn run() {
    let (wake_tx, wake_rx) = channel::<()>();
    let view = Arc::new(Mutex::new(View {
        version: VERSION,
        status: "starting".into(),
        findings: Vec::new(),
        profile: None,
        last_scan_ms: 0,
        scans: 0,
        interval_ms: default_interval(),
        autostart: false,
        error: String::new(),
        hub: hub_url(),
    }));
    let worker_view = view.clone();
    let rx = Mutex::new(Some(wake_rx));

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .manage(AppState { view, wake: wake_tx })
        .invoke_handler(tauri::generate_handler![get_state, link, unlink, rescan, set_start_with_windows, open_hub, hide_window, quit_app])
        .on_window_event(|window, event| match event {
            // Close and minimise both tuck the app into the tray; it keeps scanning.
            WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                let _ = window.hide();
            }
            WindowEvent::Resized(_) => {
                if window.is_minimized().unwrap_or(false) {
                    let _ = window.hide();
                }
            }
            _ => {}
        })
        .setup(move |app| {
            let open = MenuItem::with_id(app, "open", "Open Pulsar", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Pulsar (Ranked locks)", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &quit])?;
            let mut tray = TrayIconBuilder::with_id("main")
                .tooltip("Kilrun Pulsar")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_main(app),
                    "quit" => {
                        send_goodbye();
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                        show_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            let handle = app.handle().clone();
            if let Some(rx) = rx.lock().ok().and_then(|mut r| r.take()) {
                thread::spawn(move || worker(handle, worker_view, rx));
            }
            // Started by Windows with --hidden: live in the tray until opened.
            if !std::env::args().any(|a| a == "--hidden") {
                show_main(app.handle());
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Kilrun Pulsar");
}
