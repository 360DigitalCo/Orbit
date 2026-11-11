//! Orbit's small on-disk store: bookmarks, history, downloads, theme, the
//! new tab page's notes, and the on/off switches for built-in features.
//!
//! Everything lives in one `data.json` next to `settings.json`. A private
//! window opens the store without a path, so nothing is read or written.

use std::{
    collections::HashMap,
    fs,
    path::PathBuf,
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
        let path = config_dir().map(|d| d.join("data.json"));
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

    // ----- bookmarks -------------------------------------------------------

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

    // ----- history ---------------------------------------------------------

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

    pub fn clear_history(&mut self) {
        self.data.history.clear();
        self.save();
    }

    // ----- downloads -------------------------------------------------------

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

    // ----- small values, theme, switches ----------------------------------

    pub fn kv_set(&mut self, key: &str, value: &str) {
        if !matches!(key, "todos" | "notes") || value.len() > MAX_KV_BYTES {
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
