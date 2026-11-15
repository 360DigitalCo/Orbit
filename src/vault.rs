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
use base64::{engine::general_purpose::STANDARD_NO_PAD as B64, Engine};
use chacha20poly1305::{
    aead::{Aead, KeyInit, Payload},
    ChaCha20Poly1305, Key, Nonce,
};
use serde::{Deserialize, Serialize};

const MAX_ENTRIES: usize = 2000;
/// The sealed copy kept in the 360 account may not be larger than this many characters.
const MAX_BLOB: usize = 60_000;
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
    B64.encode(b)
}

fn unhex(s: &str) -> Option<Vec<u8>> {
    B64.decode(s).ok()
}

fn derive(pw: &str, salt: &[u8]) -> Option<[u8; 32]> {
    let mut key = [0u8; 32];
    Argon2::default()
        .hash_password_into(pw.as_bytes(), salt, &mut key)
        .ok()?;
    Some(key)
}

/// Compact form of the entries: rows without field names, then DEFLATE-compressed. The version
/// byte (2) tells it apart from the older plain-JSON form. Compression has to happen before
/// sealing: sealed data looks random and no longer shrinks.
fn pack(entries: &[Entry]) -> Vec<u8> {
    let rows: Vec<(&str, &str, &str, u64)> = entries
        .iter()
        .map(|e| (e.host.as_str(), e.user.as_str(), e.pass.as_str(), e.time))
        .collect();
    let json = serde_json::to_vec(&rows).unwrap_or_default();
    let mut out = vec![2u8];
    out.extend(miniz_oxide::deflate::compress_to_vec(&json, 9));
    out
}

fn unpack(plain: &[u8]) -> Option<Vec<Entry>> {
    if plain.first() == Some(&2) {
        let json = miniz_oxide::inflate::decompress_to_vec_with_limit(&plain[1..], 8 << 20).ok()?;
        let rows: Vec<(String, String, String, u64)> = serde_json::from_slice(&json).ok()?;
        Some(
            rows.into_iter()
                .map(|(host, user, pass, time)| Entry {
                    host,
                    user,
                    pass,
                    time,
                })
                .collect(),
        )
    } else {
        serde_json::from_slice::<Vec<Entry>>(plain).ok()
    }
}

/// `aad` ties the sealed data to a person: a copy cannot be opened under another account.
fn seal_aad(key: &[u8; 32], salt: &[u8], entries: &[Entry], aad: &[u8]) -> Option<String> {
    let mut nonce = [0u8; 12];
    getrandom::getrandom(&mut nonce).ok()?;
    let plain = pack(entries);
    let cipher = ChaCha20Poly1305::new(Key::from_slice(key));
    let data = cipher
        .encrypt(Nonce::from_slice(&nonce), Payload { msg: &plain, aad })
        .ok()?;
    serde_json::to_string(&File {
        salt: hex(salt),
        nonce: hex(&nonce),
        data: hex(&data),
    })
    .ok()
}

fn open_aad(key: &[u8; 32], f: &File, aad: &[u8]) -> Option<Vec<Entry>> {
    let nonce = unhex(&f.nonce)?;
    let data = unhex(&f.data)?;
    if nonce.len() != 12 {
        return None;
    }
    let cipher = ChaCha20Poly1305::new(Key::from_slice(key));
    let plain = cipher
        .decrypt(Nonce::from_slice(&nonce), Payload { msg: &data, aad })
        .ok()?;
    unpack(&plain)
}

fn write_out(o: &Open, salt: &[u8]) {
    if let (Some(p), Some(text)) = (path(), seal_aad(&o.key, salt, &o.entries, b"local")) {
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
    let Some(salt) = unhex(&f.salt) else {
        return false;
    };
    let Some(key) = derive(pw, &salt) else {
        return false;
    };
    let Some(entries) = open_aad(&key, &f, b"local") else {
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

/// The hidden login that holds the key for saved payment cards (see cards.rs). It lives in the
/// vault so it follows the master password and the account copy; the passwords page never lists it.
pub const CARD_HOST: &str = "orbit://cards";

/// The key sealing saved cards. None while the vault is locked. Made on first use.
pub fn card_key() -> Option<[u8; 32]> {
    let salt = salt_now()?;
    with(|o| {
        if let Some(e) = o.entries.iter().find(|e| e.host == CARD_HOST) {
            let b = B64.decode(&e.pass).ok()?;
            let k: [u8; 32] = b.try_into().ok()?;
            return Some(k);
        }
        let mut k = [0u8; 32];
        getrandom::getrandom(&mut k).ok()?;
        o.entries.push(Entry {
            host: CARD_HOST.into(),
            user: "key".into(),
            pass: B64.encode(k),
            time: crate::store::now(),
        });
        write_out(o, &salt);
        Some(k)
    })
    .flatten()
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

/// The sealed copy for the person's 360 account: compressed, sealed with their key and tied to
/// their account id. The server only ever sees this text; it cannot be read without the master
/// password. None while locked, or when the copy would be too large to keep there.
pub fn export_blob(uid: &str) -> Option<String> {
    let salt = salt_now()?;
    let blob = with(|o| seal_aad(&o.key, &salt, &o.entries, uid.as_bytes()))??;
    (blob.len() <= MAX_BLOB).then_some(blob)
}

pub struct Merged {
    /// True when the account's copy lacks something this computer has.
    pub upload: bool,
    pub added: usize,
}

/// Folds the account's sealed copy into the open vault. The newer of two versions of a login wins.
/// Deletions are not carried across computers. After a merge this computer uses the account
/// copy's salt, so every computer ends up with the same key for the same master password.
pub fn merge_remote(blob: &str, pw: &str, uid: &str) -> Result<Merged, &'static str> {
    let remote: Option<(File, Vec<u8>)> = if blob.is_empty() {
        None
    } else {
        let f: File =
            serde_json::from_str(blob).map_err(|_| "The saved copy could not be read.")?;
        let salt = unhex(&f.salt).ok_or("The saved copy could not be read.")?;
        Some((f, salt))
    };
    let local_salt = salt_now().ok_or("Unlock the vault first.")?;
    let local_key = derive(pw, &local_salt).ok_or("Could not check the master password.")?;
    let mut result = Err("Unlock the vault first.");
    with(|o| {
        if o.key != local_key {
            result = Err("That is not this computer's master password.");
            return;
        }
        let Some((f, salt)) = &remote else {
            result = Ok(Merged {
                upload: true,
                added: 0,
            });
            return;
        };
        let Some(rkey) = derive(pw, salt) else {
            result = Err("Could not check the master password.");
            return;
        };
        let Some(theirs) = open_aad(&rkey, f, uid.as_bytes()) else {
            result = Err("The saved copy was made with a different master password.");
            return;
        };
        let mut added = 0;
        for r in &theirs {
            if let Some(i) = o
                .entries
                .iter()
                .position(|e| e.host == r.host && e.user == r.user)
            {
                if r.time > o.entries[i].time {
                    o.entries[i].pass = r.pass.clone();
                    o.entries[i].time = r.time;
                }
            } else if o.entries.len() < MAX_ENTRIES {
                o.entries.push(r.clone());
                added += 1;
            }
        }
        let upload = o.entries.iter().any(|e| {
            !theirs
                .iter()
                .any(|r| r.host == e.host && r.user == e.user && r.pass == e.pass)
        });
        o.key = rkey;
        write_out(o, salt);
        result = Ok(Merged { upload, added });
    });
    result
}
