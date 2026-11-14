//! Saved addresses for autofill. Kept on this computer only, in `addresses.json` inside the
//! person's profile folder. They are not sent to the 360 account, and a page only receives one
//! after the person says yes in Orbit's own question (see `hooks.rs`).

use std::{
    fs,
    sync::{Mutex, OnceLock},
};

use serde::{Deserialize, Serialize};

const MAX: usize = 10;

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
pub struct Address {
    pub nick: String,
    pub name: String,
    pub org: String,
    pub street: String,
    pub street2: String,
    pub city: String,
    pub state: String,
    pub zip: String,
    pub country: String,
    pub phone: String,
    pub email: String,
}

fn state() -> &'static Mutex<Option<Vec<Address>>> {
    static S: OnceLock<Mutex<Option<Vec<Address>>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(None))
}

fn path() -> Option<std::path::PathBuf> {
    if crate::store::is_guest() {
        return None;
    }
    crate::store::profile_dir().map(|d| d.join("addresses.json"))
}

fn with<R>(f: impl FnOnce(&mut Vec<Address>) -> R) -> R {
    let mut g = state().lock().unwrap_or_else(|e| e.into_inner());
    let v = g.get_or_insert_with(|| {
        path()
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default()
    });
    f(v)
}

fn save(v: &[Address]) {
    if let Some(p) = path() {
        if let Some(d) = p.parent() {
            let _ = fs::create_dir_all(d);
        }
        if let Ok(t) = serde_json::to_string(v) {
            let _ = fs::write(p, t);
        }
    }
}

pub fn list() -> Vec<Address> {
    with(|v| v.clone())
}

fn clip(s: &str, n: usize) -> String {
    s.chars().take(n).collect()
}

/// Adds an address, or replaces the one with the same nickname.
pub fn put(a: Address) {
    let a = Address {
        nick: clip(a.nick.trim(), 40),
        name: clip(a.name.trim(), 100),
        org: clip(a.org.trim(), 100),
        street: clip(a.street.trim(), 120),
        street2: clip(a.street2.trim(), 120),
        city: clip(a.city.trim(), 80),
        state: clip(a.state.trim(), 80),
        zip: clip(a.zip.trim(), 20),
        country: clip(a.country.trim(), 60),
        phone: clip(a.phone.trim(), 30),
        email: clip(a.email.trim(), 120),
    };
    if a.nick.is_empty() {
        return;
    }
    with(|v| {
        if let Some(e) = v.iter_mut().find(|e| e.nick == a.nick) {
            *e = a;
        } else if v.len() < MAX {
            v.push(a);
        }
        save(v);
    });
}

pub fn remove(nick: &str) {
    with(|v| {
        v.retain(|e| e.nick != nick);
        save(v);
    });
}

/// Only the nicknames: what a page may learn before the person agrees.
pub fn nicks() -> Vec<String> {
    with(|v| v.iter().map(|a| a.nick.clone()).collect())
}

pub fn get(i: usize) -> Option<Address> {
    with(|v| v.get(i).cloned())
}
