//! Chrome extensions that ship inside orbit.exe (WebView2 on Windows only).
//!
//! Each `extensions/<name>.zip` in the source tree is embedded by build.rs. At startup
//! `prepare` unpacks the ones that are switched on into this profile's `extensions` folder,
//! and wry hands that folder to WebView2, which installs every folder in it.
//!
//! Things worth knowing:
//! - wry passes *every* entry of the folder to WebView2 and fails the web view if one call
//!   fails, so the folder must hold nothing but extension folders. Bookkeeping lives beside it.
//! - WebView2 remembers installed extensions in the profile, so deleting a folder does not
//!   switch the extension off. A switched-off extension is replaced by an empty stub with the
//!   same folder name instead.
//! - If a start did not get as far as showing the toolbar, the next start turns all
//!   extensions off (`extensions.off`) until the person flips a switch on the Extensions page.

use std::{
    collections::HashMap,
    fs,
    io::{Cursor, Write},
    path::{Path, PathBuf},
    sync::OnceLock,
};

use crate::webstore;

include!(concat!(env!("OUT_DIR"), "/extensions_table.rs"));

static ACTIVE: OnceLock<PathBuf> = OnceLock::new();
static AUTO_OFF: OnceLock<bool> = OnceLock::new();

pub const SUPPORTED: bool = cfg!(windows);

/// Folder given to WebView2, if extensions are in use for this run.
pub fn path() -> Option<PathBuf> {
    ACTIVE.get().cloned()
}

/// True when the last start failed and extensions were turned off automatically.
pub fn auto_off() -> bool {
    AUTO_OFF.get().copied().unwrap_or(false)
}

pub struct Entry {
    pub key: &'static str,
    pub name: &'static str,
    pub about: &'static str,
}

fn describe(key: &str) -> (&'static str, &'static str) {
    match key {
        "weblock" => (
            "WeBlock",
            "Blocks ads, trackers and annoyances with filter lists, strips tracking links, and handles YouTube ads and Google's full-screen ads. MIT licence, by 360Digital, Co.",
        ),
        "manytweaks" => (
            "ManyTweaks",
            "Changes how a website looks, per site: fonts, dark or light mode, hidden elements and more. Open its panel with Alt+Shift+M. MIT licence, by 360Digital, Co.",
        ),
        _ => ("Extension", ""),
    }
}

/// The bundled extensions, for the Extensions page.
pub fn bundled() -> Vec<Entry> {
    BUNDLED
        .iter()
        .map(|(key, _)| {
            let (name, about) = describe(key);
            Entry { key: *key, name, about }
        })
        .collect()
}

fn fnv(bytes: &[u8]) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in bytes {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

fn unpack(bytes: &[u8], dest: &Path) -> Result<(), String> {
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).map_err(|e| e.to_string())?;
    for i in 0..zip.len() {
        let mut file = zip.by_index(i).map_err(|e| e.to_string())?;
        // enclosed_name() refuses absolute paths and "..", so nothing lands outside `dest`.
        let Some(rel) = file.enclosed_name() else { continue };
        let out = dest.join(rel);
        if file.is_dir() {
            fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            continue;
        }
        if let Some(parent) = out.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let mut f = fs::File::create(&out).map_err(|e| e.to_string())?;
        std::io::copy(&mut file, &mut f).map_err(|e| e.to_string())?;
        f.flush().map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn write_stub(dest: &Path, name: &str) -> Result<(), String> {
    fs::create_dir_all(dest).map_err(|e| e.to_string())?;
    let manifest = serde_json::json!({
        "manifest_version": 3,
        "name": format!("{name} (off)"),
        "version": "0.0.0",
        "description": "Switched off in Orbit."
    });
    fs::write(dest.join("manifest.json"), manifest.to_string()).map_err(|e| e.to_string())
}

fn base_dir() -> Option<PathBuf> {
    crate::store::profile_dir()
}

/// Call once at startup, after the profile is chosen and before any web view exists.
/// `on(key)` says whether the person has this extension switched on.
pub fn prepare(private: bool, on: impl Fn(&str) -> bool) {
    if !SUPPORTED || private {
        return;
    }
    let Some(base) = base_dir() else { return };
    if fs::create_dir_all(&base).is_err() {
        return;
    }
    let guard = base.join("extensions.starting");
    let off_flag = base.join("extensions.off");

    // The last start never reached the toolbar: assume an extension broke it.
    if guard.exists() {
        let _ = fs::write(&off_flag, b"1");
        let _ = fs::remove_file(&guard);
    }
    let all_off = off_flag.exists();
    let _ = AUTO_OFF.set(all_off);

    let root = base.join("extensions");
    if fs::create_dir_all(&root).is_err() {
        return;
    }
    let state_path = base.join("extensions.json");
    let mut state: HashMap<String, String> = fs::read_to_string(&state_path)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();

    for (key, bytes) in BUNDLED {
        let enabled = !all_off && on(key);
        let want = format!("{:016x}:{}", fnv(bytes), if enabled { "on" } else { "off" });
        let dest = root.join(key);
        if state.get(*key) == Some(&want) && dest.join("manifest.json").exists() {
            continue;
        }
        let _ = fs::remove_dir_all(&dest);
        let done = if enabled {
            unpack(bytes, &dest)
        } else {
            write_stub(&dest, describe(key).0)
        };
        match done {
            Ok(()) => {
                state.insert(key.to_string(), want);
            }
            Err(e) => {
                eprintln!("orbit: could not set up the {key} extension: {e}");
                // A half-written folder would break the web view; leave nothing behind.
                let _ = fs::remove_dir_all(&dest);
                state.remove(*key);
            }
        }
    }
    if let Ok(text) = serde_json::to_string(&state) {
        let _ = fs::write(&state_path, text);
    }

    // Extensions installed from the Chrome Web Store (see webstore.rs) go into the same folder.
    let store_ids = webstore::materialize(&base, &root, all_off);

    // Folders for extensions that are no longer bundled would still be installed; drop them.
    if let Ok(rd) = fs::read_dir(&root) {
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            let keep = e.path().is_dir() && (BUNDLED.iter().any(|(k, _)| name == *k) || store_ids.contains(&name));
            if !keep {
                let _ = fs::remove_dir_all(e.path());
                let _ = fs::remove_file(e.path());
            }
        }
    }

    let _ = fs::write(&guard, b"1");
    let _ = ACTIVE.set(root);
}

/// The toolbar came up, so this start is a good one.
pub fn started_ok() {
    if let Some(base) = base_dir() {
        let _ = fs::remove_file(base.join("extensions.starting"));
    }
}

/// The person flipped a switch: try extensions again on the next start.
pub fn forget_failure() {
    if let Some(base) = base_dir() {
        let _ = fs::remove_file(base.join("extensions.off"));
    }
}
