//! Orbit's password vault.
//!
//! Saved logins are kept on this computer only, in `vault.json` inside the person's profile
//! folder, sealed with ChaCha20-Poly1305. The key comes from a master password through
//! Argon2id, and it lives in memory only while the vault is unlocked. Nothing here is ever
//! sent to the 360 account.

use std::{
    fs,
    sync::{Mutex, OnceLock},
    time::{Duration, Instant},
};

use argon2::Argon2;
use chacha20poly1305::{
    aead::{Aead, KeyInit},
    ChaCha20Poly1305, Key, Nonce,
};
use serde::{Deserialize, Serialize};

const MAX_ENTRIES: usize = 2000;
const IDLE_LOCK: Duration = Duration::from_secs(30 * 60);

#[derive(Serialize, Deserialize, Clone)]
pub struct Entry {
    pub host: String,
    pub user: String,
    pub pass: String,
    pub time: u64,
}

#[derive(Serialize, Deserialize)]
struct File {
    salt: String,
    nonce: String,
    data: String,
}

struct Open {
    key: [u8; 32],
    entries: Vec<Entry>,
    used: Instant,
}

static OFF: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Private windows keep no logins and no site choices.
pub fn disable() {
    OFF.store(true, std::sync::atomic::Ordering::Relaxed);
}

fn state() -> &'static Mutex<Option<Open>> {
    static S: OnceLock<Mutex<Option<Open>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(None))
}

fn path() -> Option<std::path::PathBuf> {
    if OFF.load(std::sync::atomic::Ordering::Relaxed) || crate::store::is_guest() {
        return None;
    }
    crate::store::profile_dir().map(|d| d.join("vault.json"))
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

fn unhex(s: &str) -> Option<Vec<u8>> {
    if s.len() % 2 != 0 {
        return None;
    }
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(s.get(i..i + 2)?, 16).ok())
        .collect()
}

fn derive(pw: &str, salt: &[u8]) -> Option<[u8; 32]> {
    let mut key = [0u8; 32];
    Argon2::default()
        .hash_password_into(pw.as_bytes(), salt, &mut key)
        .ok()?;
    Some(key)
}

fn seal(key: &[u8; 32], salt: &[u8], entries: &[Entry]) -> Option<String> {
    let mut nonce = [0u8; 12];
    getrandom::getrandom(&mut nonce).ok()?;
    let plain = serde_json::to_vec(entries).ok()?;
    let cipher = ChaCha20Poly1305::new(Key::from_slice(key));
    let data = cipher
        .encrypt(Nonce::from_slice(&nonce), plain.as_ref())
        .ok()?;
    serde_json::to_string(&File {
        salt: hex(salt),
        nonce: hex(&nonce),
        data: hex(&data),
    })
    .ok()
}

fn write_out(o: &Open, salt: &[u8]) {
    if let (Some(p), Some(text)) = (path(), seal(&o.key, salt, &o.entries)) {
        if let Some(d) = p.parent() {
            let _ = fs::create_dir_all(d);
        }
        let tmp = p.with_extension("tmp");
        if fs::write(&tmp, text).is_ok() {
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600));
            }
            let _ = fs::rename(&tmp, &p);
        }
    }
}

fn read_file() -> Option<File> {
    serde_json::from_str(&fs::read_to_string(path()?).ok()?).ok()
}

/// "none" (no vault yet), "locked", "open" or "off" (a Guest window has no vault).
pub fn status() -> &'static str {
    if path().is_none() {
        return "off";
    }
    let mut g = state().lock().unwrap_or_else(|e| e.into_inner());
    if let Some(o) = g.as_ref() {
        if o.used.elapsed() > IDLE_LOCK {
            *g = None;
        } else {
            return "open";
        }
    }
    if read_file().is_some() {
        "locked"
    } else {
        "none"
    }
}

/// Makes a new empty vault with this master password and leaves it open.
pub fn create(pw: &str) -> bool {
    if pw.chars().count() < 8 || path().is_none() || read_file().is_some() {
        return false;
    }
    let mut salt = [0u8; 16];
    if getrandom::getrandom(&mut salt).is_err() {
        return false;
    }
    let Some(key) = derive(pw, &salt) else {
        return false;
    };
    let o = Open {
        key,
        entries: Vec::new(),
        used: Instant::now(),
    };
    write_out(&o, &salt);
    *state().lock().unwrap_or_else(|e| e.into_inner()) = Some(o);
    true
}

pub fn unlock(pw: &str) -> bool {
    let Some(f) = read_file() else { return false };
    let (Some(salt), Some(nonce), Some(data)) = (unhex(&f.salt), unhex(&f.nonce), unhex(&f.data))
    else {
        return false;
    };
    if nonce.len() != 12 {
        return false;
    }
    let Some(key) = derive(pw, &salt) else {
        return false;
    };
    let cipher = ChaCha20Poly1305::new(Key::from_slice(&key));
    let Ok(plain) = cipher.decrypt(Nonce::from_slice(&nonce), data.as_ref()) else {
        return false;
    };
    let Ok(entries) = serde_json::from_slice::<Vec<Entry>>(&plain) else {
        return false;
    };
    *state().lock().unwrap_or_else(|e| e.into_inner()) = Some(Open {
        key,
        entries,
        used: Instant::now(),
    });
    true
}

pub fn lock() {
    *state().lock().unwrap_or_else(|e| e.into_inner()) = None;
}

/// Runs `f` on the entries while the vault is open; None when it is locked.
fn with<R>(f: impl FnOnce(&mut Open) -> R) -> Option<R> {
    let mut g = state().lock().unwrap_or_else(|e| e.into_inner());
    let o = g.as_mut()?;
    if o.used.elapsed() > IDLE_LOCK {
        *g = None;
        return None;
    }
    o.used = Instant::now();
    Some(f(o))
}

fn salt_now() -> Option<Vec<u8>> {
    unhex(&read_file()?.salt)
}

pub fn list() -> Option<Vec<Entry>> {
    with(|o| o.entries.clone())
}

/// Saves or updates one login. Returns false when locked, full, or the inputs are not usable.
pub fn put(host: &str, user: &str, pass: &str) -> bool {
    if host.is_empty()
        || host.len() > 200
        || user.len() > 200
        || pass.is_empty()
        || pass.len() > 500
    {
        return false;
    }
    let Some(salt) = salt_now() else { return false };
    with(|o| {
        if let Some(e) = o
            .entries
            .iter_mut()
            .find(|e| e.host == host && e.user == user)
        {
            e.pass = pass.to_string();
            e.time = crate::store::now();
        } else if o.entries.len() < MAX_ENTRIES {
            o.entries.push(Entry {
                host: host.into(),
                user: user.into(),
                pass: pass.into(),
                time: crate::store::now(),
            });
        } else {
            return false;
        }
        write_out(o, &salt);
        true
    })
    .unwrap_or(false)
}

pub fn remove(host: &str, user: &str) {
    let Some(salt) = salt_now() else { return };
    with(|o| {
        o.entries.retain(|e| !(e.host == host && e.user == user));
        write_out(o, &salt);
    });
}

/// What a page may be offered: the logins saved for exactly this host.
pub fn for_host(host: &str) -> Vec<Entry> {
    with(|o| {
        o.entries
            .iter()
            .filter(|e| e.host == host)
            .cloned()
            .collect()
    })
    .unwrap_or_default()
}

/// 0 = locked or nothing saved, 1 = this exact login is saved, 2 = the host has a different password.
pub fn compare(host: &str, user: &str, pass: &str) -> Option<u8> {
    with(
        |o| match o.entries.iter().find(|e| e.host == host && e.user == user) {
            Some(e) if e.pass == pass => 1,
            Some(_) => 2,
            None => 0,
        },
    )
}
