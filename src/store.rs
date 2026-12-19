//! Orbit's small on-disk store: bookmarks, history, downloads, theme, the
//! new tab page's notes, and the on/off switches for built-in features.
//!
//! Everything lives in one `data.json` next to `settings.json`. A private
//! window opens the store without a path, so nothing is read or written.

use std::{
    collections::HashMap,
    fs,
    path::PathBuf,
    sync::{Mutex, OnceLock},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};

const MAX_HISTORY: usize = 3000;
const MAX_DOWNLOADS: usize = 200;
const MAX_KV_BYTES: usize = 64 * 1024;

#[derive(Serialize, Deserialize, Clone)]
pub struct Bookmark {
    pub title: String,
    pub url: String,
    /// Name of the bookmark group, or empty when it is not in one.
    #[serde(default)]
    pub group: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct HistoryEntry {
    pub title: String,
    pub url: String,
    pub time: u64,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Download {
    pub id: u32,
    pub url: String,
    pub name: String,
    pub path: String,
    /// "active", "done" or "failed"
    pub state: String,
    pub time: u64,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Data {
    pub theme: String,
    pub bookmarks: Vec<Bookmark>,
    pub history: Vec<HistoryEntry>,
    pub downloads: Vec<Download>,
    /// Small named values saved by Orbit's own pages (the new tab to-do list).
    pub kv: HashMap<String, String>,
    /// Built-in feature switches changed from the Extensions page. They win over settings.json.
    pub overrides: HashMap<String, bool>,
    /// Values typed on the Settings page (search address, homepage, sleep time).
    pub prefs: HashMap<String, String>,
    /// File names of user scripts that are switched off.
    pub scripts_off: Vec<String>,
    pub next_download: u32,
    /// Sites installed as apps.
    pub apps: Vec<AppEntry>,
    /// Bookmark groups, including ones with nothing in them yet.
    pub bookmark_groups: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct AppEntry {
    pub name: String,
    pub url: String,
}

pub struct Store {
    pub data: Data,
    path: Option<PathBuf>,
}

pub fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn config_dir() -> Option<PathBuf> {
    directories::ProjectDirs::from("app", "orbit", "Orbit").map(|d| d.config_dir().to_path_buf())
}

// people (profiles)
//
// Each person has their own data.json (bookmarks, history, downloads, preferences). The first
// person keeps the original location; others live under `profiles/<id>/`. A person is chosen
// when Orbit starts, so one process serves one person.

static PROFILE: OnceLock<String> = OnceLock::new();
static GUEST: OnceLock<bool> = OnceLock::new();

/// Id of the person this process serves; empty for the first person.
pub fn set_profile(id: &str) {
    let clean: String = id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .take(24)
        .collect();
    let _ = PROFILE.set(clean);
}

pub fn profile_id() -> &'static str {
    PROFILE.get().map(String::as_str).unwrap_or("")
}

pub fn set_guest() {
    let _ = GUEST.set(true);
}

pub fn is_guest() -> bool {
    GUEST.get().copied().unwrap_or(false)
}

// session

fn session_path() -> Option<PathBuf> {
    if is_guest() {
        return None;
    }
    profile_dir().map(|d| d.join("session.json"))
}

/// Remembers the open tabs so the next start can bring them back. Writes only when they changed.
pub fn session_save(urls: &[String], active: usize, extra: serde_json::Value) {
    static LAST: Mutex<String> = Mutex::new(String::new());
    let Some(p) = session_path() else { return };
    let mut v = serde_json::json!({ "tabs": urls, "active": active });
    if let (Some(o), Some(e)) = (v.as_object_mut(), extra.as_object()) {
        for (k, x) in e {
            o.insert(k.clone(), x.clone());
        }
    }
    let text = v.to_string();
    let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner());
    if *last == text {
        return;
    }
    if let Some(d) = p.parent() {
        let _ = fs::create_dir_all(d);
    }
    if fs::write(p, &text).is_ok() {
        *last = text;
    }
}

/// The workspaces saved with the last session, and the workspace of each saved tab, in order.
pub fn session_workspaces() -> (Vec<(u32, String)>, Vec<u32>) {
    let Some(v) = session_path().and_then(|p| fs::read_to_string(p).ok()).and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok()) else {
        return (Vec::new(), Vec::new());
    };
    let ws = v["workspaces"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|w| Some((w["id"].as_u64()? as u32, w["name"].as_str()?.chars().take(24).collect::<String>())))
                .take(12)
                .collect()
        })
        .unwrap_or_default();
    let per = v["ws"].as_array().map(|a| a.iter().map(|x| x.as_u64().unwrap_or(0) as u32).collect()).unwrap_or_default();
    (ws, per)
}

pub fn session_load() -> Option<(Vec<String>, usize)> {
    let v: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(session_path()?).ok()?).ok()?;
    let tabs: Vec<String> = v["tabs"]
        .as_array()?
        .iter()
        .filter_map(|u| u.as_str().map(str::to_string))
        .take(60)
        .collect();
    let active = v["active"].as_u64().unwrap_or(0) as usize;
    (!tabs.is_empty()).then_some((tabs, active.min(60)))
}

// 360 account

fn account_path() -> Option<PathBuf> {
    if is_guest() {
        return None;
    }
    profile_dir().map(|d| d.join("account.json"))
}

/// A small file kept next to the profile's other data (none for guests).
pub fn data_file(name: &str) -> Option<PathBuf> {
    if is_guest() {
        return None;
    }
    profile_dir().map(|d| d.join(name))
}

/// The saved 360 sign-in (a small JSON text), or empty when signed out.
pub fn account_load() -> String {
    account_path()
        .and_then(|p| fs::read_to_string(p).ok())
        .unwrap_or_default()
}

pub fn account_save(json: &str) {
    if json.len() > 16 * 1024 {
        return;
    }
    if let Some(p) = account_path() {
        if let Some(d) = p.parent() {
            let _ = fs::create_dir_all(d);
        }
        if fs::write(&p, json).is_ok() {
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = fs::set_permissions(&p, fs::Permissions::from_mode(0o600));
            }
        }
    }
}

/// The picture from a person's 360 profile (an https address), or empty.
pub fn account_avatar(id: &str) -> String {
    if is_guest() {
        return String::new();
    }
    let Some(base) = config_dir() else {
        return String::new();
    };
    let dir = if id.is_empty() || id == "default" {
        base
    } else {
        base.join("profiles").join(id)
    };
    fs::read_to_string(dir.join("account.json"))
        .ok()
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .and_then(|v| v["avatar"].as_str().map(str::to_string))
        .filter(|u| u.starts_with("https://") && u.len() < 1000)
        .unwrap_or_default()
}

/// {signed, email, synced, err} for the sync dot next to the profile picture.
pub fn account_status() -> serde_json::Value {
    let v = serde_json::from_str::<serde_json::Value>(&account_load()).unwrap_or_default();
    serde_json::json!({
        "signed": v["uid"].is_string(),
        "synced": v["synced"].as_u64().unwrap_or(0),
        "err": v["err"].as_str().unwrap_or(""),
    })
}

pub fn account_clear() {
    if let Some(p) = account_path() {
        let _ = fs::remove_file(p);
    }
}

/// Where this person's files live.
pub fn profile_dir() -> Option<PathBuf> {
    let base = config_dir()?;
    Some(if profile_id().is_empty() {
        base
    } else {
        base.join("profiles").join(profile_id())
    })
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Profile {
    /// Empty for the first person.
    pub id: String,
    pub name: String,
    pub color: String,
}

fn profiles_path() -> Option<PathBuf> {
    config_dir().map(|d| d.join("profiles.json"))
}

pub fn profiles() -> Vec<Profile> {
    let mut list: Vec<Profile> = profiles_path()
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    if !list.iter().any(|p| p.id.is_empty()) {
        list.insert(
            0,
            Profile {
                id: String::new(),
                name: "Person 1".into(),
                color: "#1a62e6".into(),
            },
        );
    }
    list
}

fn save_profiles(list: &[Profile]) {
    if let Some(p) = profiles_path() {
        if let Some(d) = p.parent() {
            let _ = fs::create_dir_all(d);
        }
        if let Ok(t) = serde_json::to_string_pretty(list) {
            let _ = fs::write(p, t);
        }
    }
}

fn clean_name(n: &str) -> String {
    n.trim().chars().take(24).collect()
}

fn clean_color(c: &str) -> String {
    let ok = c.len() == 7 && c.starts_with('#') && c[1..].chars().all(|ch| ch.is_ascii_hexdigit());
    if ok {
        c.to_string()
    } else {
        "#1a62e6".into()
    }
}

/// Adds a person and returns their id.
pub fn add_profile(name: &str, color: &str) -> Option<String> {
    let mut list = profiles();
    if list.len() >= 12 {
        return None;
    }
    let id = format!(
        "p{:x}",
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0)
    );
    let name = clean_name(name);
    list.push(Profile {
        id: id.clone(),
        name: if name.is_empty() {
            "New person".into()
        } else {
            name
        },
        color: clean_color(color),
    });
    save_profiles(&list);
    Some(id)
}

pub fn update_profile(id: &str, name: &str, color: &str) {
    let mut list = profiles();
    if let Some(p) = list.iter_mut().find(|p| p.id == id) {
        let n = clean_name(name);
        if !n.is_empty() {
            p.name = n;
        }
        p.color = clean_color(color);
    }
    save_profiles(&list);
}

/// Removes a person and their files. The first person cannot be removed.
pub fn remove_profile(id: &str) {
    if id.is_empty() || id.chars().any(|c| !(c.is_ascii_alphanumeric() || c == '-')) {
        return;
    }
    let mut list = profiles();
    list.retain(|p| p.id != id);
    save_profiles(&list);
    if let Some(d) = config_dir() {
        let _ = fs::remove_dir_all(d.join("profiles").join(id));
    }
}

/// Whether Orbit shows the "Who's using Orbit?" window when it starts. On unless switched off.
pub fn ask_on_startup() -> bool {
    config_dir()
        .map(|d| !d.join("no_picker").exists())
        .unwrap_or(true)
}

pub fn set_ask_on_startup(on: bool) {
    if let Some(d) = config_dir() {
        let flag = d.join("no_picker");
        if on {
            let _ = fs::remove_file(flag);
        } else {
            let _ = fs::create_dir_all(&d);
            let _ = fs::write(flag, "");
        }
    }
}

pub fn current_profile() -> Profile {
    if is_guest() {
        return Profile {
            id: "guest".into(),
            name: "Guest".into(),
            color: "#6b7a99".into(),
        };
    }
    profiles()
        .into_iter()
        .find(|p| p.id == profile_id())
        .unwrap_or(Profile {
            id: String::new(),
            name: "Person 1".into(),
            color: "#1a62e6".into(),
        })
}

pub fn scripts_dir() -> Option<PathBuf> {
    config_dir().map(|d| d.join("scripts"))
}

impl Store {
    /// A private window gets an empty store that is never saved.
    pub fn open(private: bool) -> Store {
        if private {
            return Store {
                data: Data::default(),
                path: None,
            };
        }
        let path = profile_dir().map(|d| d.join("data.json"));
        let data = path
            .as_ref()
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|t| serde_json::from_str::<Data>(&t).ok())
            .unwrap_or_default();
        Store { data, path }
    }

    pub fn save(&self) {
        let Some(path) = &self.path else { return };
        if let Some(dir) = path.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let Ok(text) = serde_json::to_string(&self.data) else {
            return;
        };
        let tmp = path.with_extension("json.tmp");
        if fs::write(&tmp, text).is_ok() {
            let _ = fs::rename(&tmp, path);
        }
    }

    // bookmarks

    /// Adds imported bookmarks (title, url, group) not already saved. Returns the count added.
    pub fn import_bookmarks(&mut self, items: Vec<(String, String, String)>) -> usize {
        let mut added = 0;
        for (title, url, group) in items {
            if !(url.starts_with("http://") || url.starts_with("https://"))
                || self.data.bookmarks.len() >= 5000
                || self.data.bookmarks.iter().any(|b| b.url == url)
            {
                continue;
            }
            let group = Self::clean_group(&group);
            if !group.is_empty()
                && !self.data.bookmark_groups.contains(&group)
                && self.data.bookmark_groups.len() < 40
            {
                self.data.bookmark_groups.push(group.clone());
            }
            let group = if self.data.bookmark_groups.contains(&group) {
                group
            } else {
                String::new()
            };
            self.data.bookmarks.push(Bookmark {
                title: if title.trim().is_empty() {
                    url.clone()
                } else {
                    title.chars().take(200).collect()
                },
                url,
                group,
            });
            added += 1;
        }
        if added > 0 {
            self.save();
        }
        added
    }

    pub fn is_bookmarked(&self, url: &str) -> bool {
        self.data.bookmarks.iter().any(|b| b.url == url)
    }

    /// Adds the bookmark, or removes it when it already exists. Returns true when it is now saved.
    pub fn toggle_bookmark(&mut self, url: &str, title: &str) -> bool {
        if let Some(i) = self.data.bookmarks.iter().position(|b| b.url == url) {
            self.data.bookmarks.remove(i);
            self.save();
            return false;
        }
        let title = if title.trim().is_empty() { url } else { title };
        self.data.bookmarks.push(Bookmark {
            title: title.chars().take(200).collect(),
            url: url.to_string(),
            group: String::new(),
        });
        self.save();
        true
    }

    fn clean_group(name: &str) -> String {
        name.trim().chars().take(30).collect()
    }

    pub fn add_bookmark_group(&mut self, name: &str) {
        let name = Self::clean_group(name);
        if name.is_empty()
            || self.data.bookmark_groups.contains(&name)
            || self.data.bookmark_groups.len() >= 40
        {
            return;
        }
        self.data.bookmark_groups.push(name);
        self.save();
    }

    pub fn set_bookmark_group(&mut self, url: &str, group: &str) {
        let group = Self::clean_group(group);
        if !group.is_empty() && !self.data.bookmark_groups.contains(&group) {
            self.add_bookmark_group(&group);
        }
        if let Some(b) = self.data.bookmarks.iter_mut().find(|b| b.url == url) {
            b.group = group;
            self.save();
        }
    }

    pub fn rename_bookmark_group(&mut self, old: &str, new: &str) {
        let new = Self::clean_group(new);
        if new.is_empty() || old == new || self.data.bookmark_groups.contains(&new) {
            return;
        }
        for g in self
            .data
            .bookmark_groups
            .iter_mut()
            .filter(|g| g.as_str() == old)
        {
            *g = new.clone();
        }
        for b in self.data.bookmarks.iter_mut().filter(|b| b.group == old) {
            b.group = new.clone();
        }
        self.save();
    }

    /// Removes the group. Its bookmarks stay, outside any group.
    pub fn delete_bookmark_group(&mut self, name: &str) {
        self.data.bookmark_groups.retain(|g| g != name);
        for b in self.data.bookmarks.iter_mut().filter(|b| b.group == name) {
            b.group.clear();
        }
        self.save();
    }

    pub fn remove_bookmark(&mut self, url: &str) {
        self.data.bookmarks.retain(|b| b.url != url);
        self.save();
    }

    // history

    pub fn add_history(&mut self, title: &str, url: &str) {
        if self.path.is_none() {
            return;
        }
        if self.data.history.last().map(|h| h.url.as_str()) == Some(url) {
            return;
        }
        self.data.history.push(HistoryEntry {
            title: title.chars().take(200).collect(),
            url: url.to_string(),
            time: now(),
        });
        if self.data.history.len() > MAX_HISTORY {
            let extra = self.data.history.len() - MAX_HISTORY;
            self.data.history.drain(..extra);
        }
        self.save();
    }

    /// Pages report their title after they load; fill it into the newest entry for that address.
    pub fn set_history_title(&mut self, url: &str, title: &str) {
        if let Some(h) = self.data.history.iter_mut().rev().find(|h| h.url == url) {
            if h.title != title {
                h.title = title.chars().take(200).collect();
                self.save();
            }
        }
    }

    pub fn remove_history(&mut self, url: &str, time: u64) {
        self.data
            .history
            .retain(|h| !(h.url == url && h.time == time));
        self.save();
    }

    /// Removes several visits at once (url, time) and saves a single time.
    pub fn remove_history_many(&mut self, items: &[(String, u64)]) {
        let gone: std::collections::HashSet<(&str, u64)> = items.iter().map(|(u, t)| (u.as_str(), *t)).collect();
        self.data.history.retain(|h| !gone.contains(&(h.url.as_str(), h.time)));
        self.save();
    }

    /// Forgets the visits of the last `hours` hours; 0 means everything.
    pub fn clear_history_since(&mut self, hours: u64) {
        if hours == 0 {
            self.data.history.clear();
        } else {
            let cut = now().saturating_sub(hours * 3600);
            self.data.history.retain(|h| h.time < cut);
        }
        self.save();
    }

    pub fn clear_history(&mut self) {
        self.data.history.clear();
        self.save();
    }

    // downloads

    pub fn start_download(&mut self, url: &str, path: &str) {
        self.data.next_download += 1;
        let name = std::path::Path::new(path)
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| "download".into());
        self.data.downloads.insert(
            0,
            Download {
                id: self.data.next_download,
                url: url.chars().take(2000).collect(),
                name,
                path: path.to_string(),
                state: "active".into(),
                time: now(),
            },
        );
        self.data.downloads.truncate(MAX_DOWNLOADS);
        self.save();
    }

    pub fn finish_download(&mut self, url: &str, path: Option<&str>, ok: bool) {
        let found = self.data.downloads.iter_mut().find(|d| {
            d.state == "active" && (path.map(|p| p == d.path).unwrap_or(false) || d.url == url)
        });
        if let Some(d) = found {
            d.state = if ok { "done".into() } else { "failed".into() };
            if let Some(p) = path {
                d.path = p.to_string();
            }
        }
        self.save();
    }

    pub fn download_path(&self, id: u32) -> Option<String> {
        self.data
            .downloads
            .iter()
            .find(|d| d.id == id)
            .map(|d| d.path.clone())
    }

    pub fn remove_download(&mut self, id: u32) {
        self.data.downloads.retain(|d| d.id != id);
        self.save();
    }

    pub fn clear_downloads(&mut self) {
        self.data.downloads.retain(|d| d.state == "active");
        self.save();
    }

    // small values, theme, switches

    pub fn kv_set(&mut self, key: &str, value: &str) {
        if !matches!(key, "todos" | "notes" | "reading" | "ntcfg") || value.len() > MAX_KV_BYTES {
            return;
        }
        if self.path.is_none() {
            return;
        }
        self.data.kv.insert(key.to_string(), value.to_string());
        self.save();
    }

    pub fn set_theme(&mut self, theme: &str) {
        self.data.theme = theme.to_string();
        self.save();
    }

    pub fn set_override(&mut self, key: &str, on: bool) {
        self.data.overrides.insert(key.to_string(), on);
        self.save();
    }

    pub fn set_pref(&mut self, key: &str, value: &str) {
        self.data.prefs.insert(key.to_string(), value.to_string());
        self.save();
    }

    /// Back to settings.json and the defaults: switches, typed values and theme are cleared.
    pub fn reset_settings(&mut self) {
        self.data.overrides.clear();
        self.data.prefs.clear();
        self.data.theme.clear();
        self.save();
    }

    pub fn add_app(&mut self, name: &str, url: &str) {
        if self.data.apps.iter().any(|a| a.url == url) {
            return;
        }
        let name = if name.trim().is_empty() {
            url
        } else {
            name.trim()
        };
        self.data.apps.push(AppEntry {
            name: name.chars().take(80).collect(),
            url: url.to_string(),
        });
        self.save();
    }

    pub fn remove_app(&mut self, url: &str) {
        self.data.apps.retain(|a| a.url != url);
        self.save();
    }

    pub fn set_script_enabled(&mut self, name: &str, on: bool) {
        self.data.scripts_off.retain(|n| n != name);
        if !on {
            self.data.scripts_off.push(name.to_string());
        }
        self.save();
    }
}
