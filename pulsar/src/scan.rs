//! Process scan. Pure logic so it can be unit tested without a running system.

use serde::Serialize;

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct Finding {
    pub kind: String,
    pub detail: String,
}

/// Lowercase and drop a trailing ".exe" so "CheatEngine.EXE" matches "cheatengine".
pub fn normalize(name: &str) -> String {
    let lower = name.trim().to_lowercase();
    lower.strip_suffix(".exe").unwrap_or(&lower).to_string()
}

/// Match running process names against the blocklist (exact name match after
/// normalizing). Each distinct name is reported once.
pub fn find_blocked<'a>(running: impl IntoIterator<Item = &'a str>, blocklist: &[String]) -> Vec<Finding> {
    let blocked: Vec<String> = blocklist.iter().map(|b| normalize(b)).collect();
    let mut out: Vec<Finding> = Vec::new();
    for name in running {
        let n = normalize(name);
        if blocked.iter().any(|b| *b == n) && !out.iter().any(|f| f.detail == n) {
            out.push(Finding { kind: "process".into(), detail: n });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn list() -> Vec<String> {
        vec!["cheatengine".into(), "x64dbg".into(), "Wireshark".into()]
    }

    #[test]
    fn matches_ignoring_case_and_exe() {
        let f = find_blocked(["CheatEngine.EXE", "chrome.exe", "X64DBG"], &list());
        assert_eq!(f.len(), 2);
        assert_eq!(f[0].detail, "cheatengine");
    }

    #[test]
    fn clean_machine_has_no_findings() {
        assert!(find_blocked(["explorer.exe", "kilrun.exe"], &list()).is_empty());
    }

    #[test]
    fn duplicates_are_reported_once() {
        assert_eq!(find_blocked(["x64dbg.exe", "x64dbg.exe"], &list()).len(), 1);
    }

    #[test]
    fn substring_does_not_match() {
        assert!(find_blocked(["mycheatengineblog.exe"], &list()).is_empty());
    }
}
