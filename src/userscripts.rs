//! The user's own JavaScript files. Orbit cannot load browser extensions, but it
//! runs scripts the user puts in the `scripts` folder next to settings.json.
//! A script runs only on sites named by its `// @match` lines, only in the top
//! frame, and each script is injected separately so one broken file cannot
//! stop the others (or the built-in blocker).

use std::fs;

use crate::store::scripts_dir;

const MAX_SCRIPT_BYTES: u64 = 256 * 1024;
const MAX_SCRIPTS: usize = 200;

#[derive(Clone)]
pub struct UserScript {
    pub file: String,
    pub name: String,
    /// The @match lines as written, for display.
    pub matches: Vec<String>,
    /// The same lines reduced to host patterns: "*", "host", or ".suffix".
    hosts: Vec<String>,
    code: String,
}

fn match_host(p: &str) -> Option<String> {
    let p = p.trim();
    if p == "*" || p == "<all_urls>" {
        return Some("*".into());
    }
    let rest = p.split_once("://").map(|(_, r)| r).unwrap_or(p);
    let host = rest.split('/').next()?.to_ascii_lowercase();
    if host.is_empty() || host.contains(char::is_whitespace) {
        return None;
    }
    if host == "*" {
        return Some("*".into());
    }
    if let Some(r) = host.strip_prefix("*.") {
        if r.contains('*') {
            return None;
        }
        return Some(format!(".{r}"));
    }
    if host.contains('*') {
        return None;
    }
    Some(host)
}

pub fn scan() -> Vec<UserScript> {
    let Some(dir) = scripts_dir() else {
        return Vec::new();
    };
    let Ok(entries) = fs::read_dir(&dir) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for e in entries.flatten().take(MAX_SCRIPTS) {
        let path = e.path();
        let is_js = path
            .extension()
            .and_then(|x| x.to_str())
            .map(|x| x.eq_ignore_ascii_case("js"))
            .unwrap_or(false);
        if !is_js {
            continue;
        }
        match e.metadata() {
            Ok(m) if m.is_file() && m.len() <= MAX_SCRIPT_BYTES => {}
            _ => continue,
        }
        let Ok(code) = fs::read_to_string(&path) else {
            continue;
        };
        let file = e.file_name().to_string_lossy().into_owned();
        let mut name = file.clone();
        let mut matches = Vec::new();
        for line in code.lines().take(60) {
            let Some(rest) = line.trim().strip_prefix("//") else {
                continue;
            };
            let mut parts = rest.trim().splitn(2, char::is_whitespace);
            let key = parts.next().unwrap_or("");
            let val = parts.next().unwrap_or("").trim();
            if key == "@name" && !val.is_empty() {
                name = val.chars().take(80).collect();
            } else if key == "@match" && !val.is_empty() {
                matches.push(val.to_string());
            }
        }
        let hosts = matches.iter().filter_map(|m| match_host(m)).collect();
        out.push(UserScript {
            file,
            name,
            matches,
            hosts,
            code,
        });
    }
    out.sort_by(|a, b| a.file.cmp(&b.file));
    out
}

impl UserScript {
    /// The script text to hand to the web view, or None when it names no site.
    pub fn wrapped(&self) -> Option<String> {
        if self.hosts.is_empty() {
            return None;
        }
        let hosts = serde_json::to_string(&self.hosts).ok()?;
        Some(format!(
            "(function(){{if(window.top!==window)return;if(location.protocol!=='http:'&&location.protocol!=='https:')return;var h=location.hostname.toLowerCase();var ok={hosts}.some(function(p){{return p==='*'||h===p||(p.charAt(0)==='.'&&(h===p.slice(1)||h.slice(-p.length)===p));}});if(!ok)return;\n{}\n}})();",
            self.code
        ))
    }
}
