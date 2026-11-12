//! Reads bookmarks from other browsers.
//!
//! Chromium-family browsers (Chrome, Edge, Brave, Vivaldi, Opera, Chromium) keep bookmarks in a
//! plain JSON file called `Bookmarks`. Every browser can export a bookmarks HTML file. Both are
//! read here. History and saved passwords are not imported: they live in SQLite databases and
//! encrypted stores that Orbit has no reader for, and Orbit never copies another browser's
//! password store.

use std::path::{Path, PathBuf};

pub type Item = (String, String, String); // title, address, group

pub struct Found {
    pub browser: &'static str,
    pub path: PathBuf,
    pub count: usize,
}

fn candidates() -> Vec<(&'static str, PathBuf)> {
    let mut v: Vec<(&'static str, PathBuf)> = Vec::new();
    let Some(base) = directories::BaseDirs::new() else {
        return v;
    };
    let local = base.data_local_dir().to_path_buf(); // %LOCALAPPDATA%, ~/.local/share, ~/Library/Application Support
    let roaming = base.data_dir().to_path_buf();
    let config = base.config_dir().to_path_buf(); // ~/.config on Linux
    let mut add = |name: &'static str, dir: PathBuf| {
        v.push((name, dir.join("Default").join("Bookmarks")));
    };
    if cfg!(windows) {
        add(
            "Chrome",
            local.join("Google").join("Chrome").join("User Data"),
        );
        add(
            "Edge",
            local.join("Microsoft").join("Edge").join("User Data"),
        );
        add(
            "Brave",
            local
                .join("BraveSoftware")
                .join("Brave-Browser")
                .join("User Data"),
        );
        add("Vivaldi", local.join("Vivaldi").join("User Data"));
        add("Chromium", local.join("Chromium").join("User Data"));
        v.push((
            "Opera",
            roaming
                .join("Opera Software")
                .join("Opera Stable")
                .join("Bookmarks"),
        ));
    } else if cfg!(target_os = "macos") {
        add("Chrome", local.join("Google").join("Chrome"));
        add("Edge", local.join("Microsoft Edge"));
        add("Brave", local.join("BraveSoftware").join("Brave-Browser"));
        add("Vivaldi", local.join("Vivaldi"));
        add("Chromium", local.join("Chromium"));
        v.push((
            "Opera",
            local.join("com.operasoftware.Opera").join("Bookmarks"),
        ));
    } else {
        add("Chrome", config.join("google-chrome"));
        add("Edge", config.join("microsoft-edge"));
        add("Brave", config.join("BraveSoftware").join("Brave-Browser"));
        add("Vivaldi", config.join("vivaldi"));
        add("Chromium", config.join("chromium"));
        v.push(("Opera", config.join("opera").join("Bookmarks")));
    }
    v
}

/// Browsers on this computer whose bookmarks Orbit can read.
pub fn detect() -> Vec<Found> {
    candidates()
        .into_iter()
        .filter(|(_, p)| p.is_file())
        .filter_map(|(browser, path)| {
            let count = read(&path).map(|i| i.len()).unwrap_or(0);
            (count > 0).then_some(Found {
                browser,
                path,
                count,
            })
        })
        .collect()
}

/// Reads a bookmarks file: Chromium JSON or an exported HTML file.
pub fn read(path: &Path) -> Option<Vec<Item>> {
    let meta = std::fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() > 32 * 1024 * 1024 {
        return None;
    }
    let text = std::fs::read_to_string(path).ok()?;
    let t = text.trim_start();
    if t.starts_with('{') {
        from_chromium(&text)
    } else {
        Some(from_html(&text))
    }
}

fn from_chromium(text: &str) -> Option<Vec<Item>> {
    let v: serde_json::Value = serde_json::from_str(text).ok()?;
    let roots = v.get("roots")?.as_object()?;
    let mut out = Vec::new();
    for key in ["bookmark_bar", "other", "synced"] {
        if let Some(node) = roots.get(key) {
            walk(node, "", true, &mut out);
        }
    }
    Some(out)
}

fn walk(node: &serde_json::Value, group: &str, top: bool, out: &mut Vec<Item>) {
    let Some(children) = node.get("children").and_then(|c| c.as_array()) else {
        return;
    };
    for c in children {
        match c.get("type").and_then(|t| t.as_str()) {
            Some("url") => {
                let url = c.get("url").and_then(|u| u.as_str()).unwrap_or("");
                let name = c.get("name").and_then(|u| u.as_str()).unwrap_or("");
                out.push((name.to_string(), url.to_string(), group.to_string()));
            }
            Some("folder") => {
                let name = c.get("name").and_then(|u| u.as_str()).unwrap_or("");
                // A folder directly under the bar or "other" becomes a group; deeper folders
                // stay in the group of the folder they sit in.
                let g = if top { name } else { group };
                walk(c, g, false, out);
            }
            _ => {}
        }
    }
}

fn unescape(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
}

/// The Netscape bookmarks format every browser can export.
fn from_html(text: &str) -> Vec<Item> {
    let lower = text.to_ascii_lowercase();
    let bytes = lower.as_bytes();
    let mut out = Vec::new();
    // Stack of folder names, pushed at <DL> that follows an <H3>.
    let mut stack: Vec<String> = Vec::new();
    let mut pending: Option<String> = None;
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] != b'<' {
            i += 1;
            continue;
        }
        let rest = &lower[i..];
        if rest.starts_with("<h3") {
            let Some(open_end) = rest.find('>') else {
                break;
            };
            let Some(close) = rest.find("</h3>") else {
                break;
            };
            if close > open_end {
                pending = Some(unescape(text[i + open_end + 1..i + close].trim()));
            }
            i += close + 5;
        } else if rest.starts_with("<dl") {
            stack.push(pending.take().unwrap_or_default());
            i += 3;
        } else if rest.starts_with("</dl") {
            stack.pop();
            i += 4;
        } else if rest.starts_with("<a ") || rest.starts_with("<a\n") {
            let Some(open_end) = rest.find('>') else {
                break;
            };
            let tag = &rest[..open_end];
            let href = tag.find("href=\"").map(|p| {
                let s = p + 6;
                let e = tag[s..].find('"').map(|e| s + e).unwrap_or(tag.len());
                // Slice the original text so the address keeps its case.
                unescape(&text[i + s..i + e])
            });
            let end = rest.find("</a>").unwrap_or(rest.len());
            let title = if end > open_end {
                unescape(text[i + open_end + 1..i + end].trim())
            } else {
                String::new()
            };
            // Stack: root list, then the browser's own folder (bar, menu), then the person's
            // folders. The third level and deeper becomes the group.
            let group = if stack.len() >= 3 {
                stack[2].clone()
            } else {
                String::new()
            };
            if let Some(h) = href {
                out.push((title, h, group));
            }
            i += end.max(open_end) + 1;
        } else {
            i += 1;
        }
    }
    out
}
