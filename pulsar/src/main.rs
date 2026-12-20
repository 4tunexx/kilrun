//! Kilrun Pulsar — the anti-cheat client players run before Ranked.
//!
//! 1. First run: asks for the link code from the Kilrun hub, exchanges it for a
//!    device token and stores it in the user's config folder.
//! 2. Then every `intervalMs` it scans running processes against the blocklist
//!    served by the hub and sends a heartbeat. Ranked rooms only accept players
//!    whose newest heartbeat is fresh and clean.
//!
//! It does NOT read game memory, take screenshots or send anything except the
//! process names that matched the blocklist. See docs/PULSAR_ANTICHEAT.md.

mod scan;

use scan::{find_blocked, Finding};
use serde::{Deserialize, Serialize};
use std::io::{self, Write};
use std::path::PathBuf;
use std::thread::sleep;
use std::time::Duration;
use sysinfo::System;

const VERSION: &str = env!("CARGO_PKG_VERSION");
const DEFAULT_HUB: &str = "https://kilrun.vercel.app";

#[derive(Serialize, Deserialize)]
struct Saved {
    hub: String,
    token: String,
    username: String,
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

#[derive(Serialize)]
struct Heartbeat<'a> {
    version: &'a str,
    os: &'a str,
    scanning: bool,
    findings: &'a [Finding],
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
        .map(|s| s.trim().trim_end_matches('/').to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| DEFAULT_HUB.to_string())
}

fn load() -> Option<Saved> {
    serde_json::from_str(&std::fs::read_to_string(config_path()).ok()?).ok()
}

fn save(s: &Saved) -> io::Result<()> {
    std::fs::write(config_path(), serde_json::to_string(s).unwrap_or_default())
}

fn prompt(label: &str) -> String {
    print!("{label}");
    let _ = io::stdout().flush();
    let mut line = String::new();
    let _ = io::stdin().read_line(&mut line);
    line.trim().to_string()
}

fn link(hub: &str) -> Option<Saved> {
    println!("Open Kilrun → Pulsar → \"Link this PC\" and type the 8-character code below.");
    loop {
        let code = prompt("Link code: ");
        if code.is_empty() {
            return None;
        }
        let host = std::env::var("COMPUTERNAME").unwrap_or_default();
        let res = ureq::post(&format!("{hub}/api/pulsar/register")).send_json(serde_json::json!({
            "code": code,
            "label": host,
            "os": std::env::consts::OS,
            "version": VERSION,
        }));
        match res {
            Ok(r) => {
                let v: serde_json::Value = r.into_json().ok()?;
                if v["ok"] == true {
                    return Some(Saved {
                        hub: hub.to_string(),
                        token: v["token"].as_str()?.to_string(),
                        username: v["username"].as_str().unwrap_or("player").to_string(),
                    });
                }
                println!("{}", v["error"].as_str().unwrap_or("Link failed"));
            }
            Err(ureq::Error::Status(_, r)) => {
                let v: serde_json::Value = r.into_json().unwrap_or_default();
                println!("{}", v["error"].as_str().unwrap_or("Link failed"));
            }
            Err(e) => println!("Cannot reach Kilrun: {e}"),
        }
    }
}

fn fetch_config(hub: &str) -> Config {
    ureq::get(&format!("{hub}/api/pulsar/config"))
        .call()
        .ok()
        .and_then(|r| r.into_json::<Config>().ok())
        .unwrap_or(Config { interval_ms: default_interval(), blocklist: Vec::new() })
}

fn main() {
    println!("Kilrun Pulsar {VERSION}");
    let saved = match load() {
        Some(s) => s,
        None => {
            let Some(s) = link(&hub_url()) else { return };
            let _ = save(&s);
            println!("Linked to {}.", s.username);
            s
        }
    };
    println!("Pulsar is ON for {}. Keep this window open while you play Ranked. Close it to stop.", saved.username);

    let mut sys = System::new();
    let mut config = fetch_config(&saved.hub);
    let mut beats: u32 = 0;
    loop {
        sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
        let names: Vec<String> = sys.processes().values().map(|p| p.name().to_string_lossy().to_string()).collect();
        let findings = find_blocked(names.iter().map(|s| s.as_str()), &config.blocklist);

        let res = ureq::post(&format!("{}/api/pulsar/heartbeat", saved.hub))
            .set("Authorization", &format!("Bearer {}", saved.token))
            .send_json(serde_json::to_value(Heartbeat {
                version: VERSION,
                os: std::env::consts::OS,
                scanning: true,
                findings: &findings,
            }).unwrap_or_default());
        match res {
            Ok(r) => {
                let v: serde_json::Value = r.into_json().unwrap_or_default();
                let verdict = v["verdict"].as_str().unwrap_or("?");
                if verdict == "clean" {
                    println!("[ok] clean");
                } else {
                    println!("[!] {verdict}: {}", findings.iter().map(|f| f.detail.clone()).collect::<Vec<_>>().join(", "));
                    if verdict == "flagged" {
                        println!("    Close those programs. Ranked unlocks again after a clean scan.");
                    }
                }
            }
            Err(ureq::Error::Status(401, _)) => {
                println!("This PC was unlinked. Delete {} and run Pulsar again.", config_path().display());
                return;
            }
            Err(e) => println!("[offline] {e}"),
        }
        beats += 1;
        // Rules refresh about every 5 minutes without reinstalling.
        if beats % 20 == 0 {
            config = fetch_config(&saved.hub);
        }
        sleep(Duration::from_millis(config.interval_ms.clamp(5_000, 60_000)));
    }
}
