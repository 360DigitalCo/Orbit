//! Per-site permissions: what each website may do (camera, microphone, location,
//! notifications, clipboard, pop-ups). Stored on this computer only, in `sites.json`
//! inside the person's profile folder. Nothing here goes to the 360 account.

use std::{
    collections::BTreeMap,
    fs,
    sync::{Mutex, OnceLock},
};

pub const KEYS: [&str; 6] = [
    "camera",
    "microphone",
    "location",
    "notifications",
    "clipboard",
    "popups",
];

type Map = BTreeMap<String, BTreeMap<String, String>>;

static OFF: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Private windows keep no logins and no site choices.
pub fn disable() {
    OFF.store(true, std::sync::atomic::Ordering::Relaxed);
}

fn state() -> &'static Mutex<Option<Map>> {
    static S: OnceLock<Mutex<Option<Map>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(None))
}

fn path() -> Option<std::path::PathBuf> {
    if OFF.load(std::sync::atomic::Ordering::Relaxed) || crate::store::is_guest() {
        return None;
    }
    crate::store::profile_dir().map(|d| d.join("sites.json"))
}

fn load() -> Map {
    path()
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

fn with<R>(f: impl FnOnce(&mut Map) -> R) -> R {
    let mut g = state().lock().unwrap_or_else(|e| e.into_inner());
    let m = g.get_or_insert_with(load);
    f(m)
}

fn default_for(key: &str) -> &'static str {
    if key == "popups" {
        "allow"
    } else {
        "ask"
    }
}

/// "allow", "block" or "ask" for this site and permission.
pub fn get(host: &str, key: &str) -> String {
    if !KEYS.contains(&key) {
        return "block".into();
    }
    with(|m| m.get(host).and_then(|s| s.get(key)).cloned())
        .unwrap_or_else(|| default_for(key).to_string())
}

pub fn set(host: &str, key: &str, val: &str) {
    if host.is_empty()
        || host.len() > 200
        || !KEYS.contains(&key)
        || !["allow", "block", "ask"].contains(&val)
    {
        return;
    }
    with(|m| {
        if val == default_for(key) {
            if let Some(s) = m.get_mut(host) {
                s.remove(key);
                if s.is_empty() {
                    m.remove(host);
                }
            }
        } else {
            m.entry(host.to_string())
                .or_default()
                .insert(key.to_string(), val.to_string());
        }
        if let Some(p) = path() {
            if let Some(d) = p.parent() {
                let _ = fs::create_dir_all(d);
            }
            if let Ok(t) = serde_json::to_string(&*m) {
                let _ = fs::write(p, t);
            }
        }
    });
}

pub fn forget(host: &str) {
    with(|m| {
        m.remove(host);
        if let Some(p) = path() {
            if let Ok(t) = serde_json::to_string(&*m) {
                let _ = fs::write(p, t);
            }
        }
    });
}

pub fn all() -> serde_json::Value {
    with(|m| serde_json::json!(m))
}
