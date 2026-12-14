//! uBlock-style filtering for Orbit.
//!
//! Credits: the filter syntax, the scriptlet names and the idea of procedural cosmetic
//! filters come from uBlock Origin by Raymond Hill (gorhill) and contributors, GPL-3.0.
//! This is NOT uBlock Origin's code: that is a Chromium/Firefox extension that depends on
//! `webRequest`, which neither WebView2 nor WebKit has. Orbit parses the same list syntax
//! and enforces it inside the page (see ublock.js). See CREDITS.md for what that means.
//!
//! Lists live in the config directory under `ublock/`:
//!   mine.txt          "My filters"
//!   lists/<id>.txt    a subscribed list (downloaded by the dashboard page)
//!   index.json        names, addresses and on/off state of the subscribed lists

use std::{
    collections::HashMap,
    fs,
    path::PathBuf,
    sync::{OnceLock, RwLock},
};

use crate::ubomatch;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const SEED: &str = include_str!("filters/ublock_seed.txt");
/// uBlock filters, EasyList and EasyPrivacy, put together at build time by tools/build_ublock.py.
const BUNDLED: &str = include_str!("filters/ublock_bundled.txt");
const RUNTIME: &str = include_str!("ublock.js");
/// WeBlock's own rules (Zakii360/WeBlock, MIT): Google vignette, YouTube page elements, trackers. Same syntax as the lists above.
const WEBLOCK_RULES: &str = include_str!("filters/weblock.txt");
/// WeBlock's YouTube script: strips ad data from the player's responses, skips ads that get through and removes the
/// "ad blockers are not allowed" wall. Runs in the page itself, so it needs no extension API.
const WEBLOCK_YT: &str = include_str!("weblock/youtube.js");
/// Generic element-hiding rules beyond this many are ignored: every page gets them as CSS.
const MAX_GENERIC_COSMETIC: usize = 8_000;
const MAX_LIST_BYTES: usize = 8 * 1024 * 1024;

#[derive(Serialize, Deserialize, Clone, Default)]
pub struct ListMeta {
    pub name: String,
    pub url: String,
    pub enabled: bool,
    pub rules: usize,
    pub updated: u64,
}

#[derive(Default)]
struct Compiled {
    block: ubomatch::Index,
    allow: ubomatch::Index,
    /// domain ("" = everywhere) -> selectors
    hide: HashMap<String, Vec<String>>,
    unhide: HashMap<String, Vec<String>>,
    proc_: HashMap<String, Vec<String>>,
    scriptlets: HashMap<String, Vec<Value>>,
    net_count: usize,
    cosmetic_count: usize,
    scriptlet_count: usize,
    skipped: usize,
}

fn engine() -> &'static RwLock<Compiled> {
    static E: OnceLock<RwLock<Compiled>> = OnceLock::new();
    E.get_or_init(|| RwLock::new(compile_all()))
}

/// Compiles the filter lists on a spare thread so the first page doesn't wait for it.
pub fn warm() {
    std::thread::spawn(|| {
        let _ = engine();
    });
}

fn dir() -> Option<PathBuf> {
    crate::store::config_dir().map(|d| d.join("ublock"))
}

fn read_index() -> HashMap<String, ListMeta> {
    dir()
        .and_then(|d| fs::read_to_string(d.join("index.json")).ok())
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

fn write_index(i: &HashMap<String, ListMeta>) {
    if let Some(d) = dir() {
        let _ = fs::create_dir_all(&d);
        if let Ok(t) = serde_json::to_string_pretty(i) {
            let _ = fs::write(d.join("index.json"), t);
        }
    }
}

pub fn read_mine() -> String {
    dir()
        .and_then(|d| fs::read_to_string(d.join("mine.txt")).ok())
        .unwrap_or_default()
}

fn clean_id(s: &str) -> String {
    let id: String = s
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() {
                c.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect();
    id.trim_matches('-').chars().take(40).collect()
}

fn compile_all() -> Compiled {
    let mut c = Compiled::default();
    parse_into(&mut c, SEED);
    parse_into(&mut c, WEBLOCK_RULES);
    parse_into(&mut c, BUNDLED);
    parse_into(&mut c, &read_mine());
    if let Some(d) = dir() {
        for (id, meta) in read_index() {
            if !meta.enabled {
                continue;
            }
            if let Ok(t) = fs::read_to_string(d.join("lists").join(format!("{id}.txt"))) {
                parse_into(&mut c, &t);
            }
        }
    }
    c
}

/// Rebuilds the rule set after a list or "My filters" changed.
pub fn reload() {
    let fresh = compile_all();
    if let Ok(mut e) = engine().write() {
        *e = fresh;
    }
}

pub fn save_mine(text: &str) {
    if text.len() > MAX_LIST_BYTES {
        return;
    }
    if let Some(d) = dir() {
        let _ = fs::create_dir_all(&d);
        let _ = fs::write(d.join("mine.txt"), text);
    }
    reload();
}

pub fn set_list(name: &str, url: &str, text: &str) {
    let id = clean_id(if name.is_empty() { url } else { name });
    if id.is_empty() || text.len() > MAX_LIST_BYTES {
        return;
    }
    let Some(d) = dir() else { return };
    let _ = fs::create_dir_all(d.join("lists"));
    if fs::write(d.join("lists").join(format!("{id}.txt")), text).is_err() {
        return;
    }
    let mut probe = Compiled::default();
    parse_into(&mut probe, text);
    let mut idx = read_index();
    let enabled = idx.get(&id).map(|m| m.enabled).unwrap_or(true);
    idx.insert(
        id,
        ListMeta {
            name: if name.is_empty() {
                url.to_string()
            } else {
                name.to_string()
            },
            url: url.to_string(),
            enabled,
            rules: probe.net_count + probe.cosmetic_count + probe.scriptlet_count,
            updated: std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|t| t.as_secs())
                .unwrap_or(0),
        },
    );
    write_index(&idx);
    reload();
}

pub fn remove_list(id: &str) {
    let mut idx = read_index();
    idx.remove(id);
    write_index(&idx);
    if let Some(d) = dir() {
        let _ = fs::remove_file(d.join("lists").join(format!("{}.txt", clean_id(id))));
    }
    reload();
}

pub fn toggle_list(id: &str, on: bool) {
    let mut idx = read_index();
    if let Some(m) = idx.get_mut(id) {
        m.enabled = on;
    }
    write_index(&idx);
    reload();
}

pub fn summary() -> Value {
    let mut lists: Vec<Value> = read_index()
        .into_iter()
        .map(|(id, m)| {
            json!({ "id": id, "name": m.name, "url": m.url, "enabled": m.enabled,
                    "rules": m.rules, "updated": m.updated })
        })
        .collect();
    lists.sort_by(|a, b| a["name"].as_str().cmp(&b["name"].as_str()));
    let e = engine().read().ok();
    let (n, c, s, k) = e
        .map(|e| (e.net_count, e.cosmetic_count, e.scriptlet_count, e.skipped))
        .unwrap_or_default();
    json!({ "mine": read_mine(), "lists": lists, "network": n, "cosmetic": c,
            "scriptlets": s, "skipped": k, "bundled": BUNDLED.lines().filter(|l| !l.starts_with('!')).count() })
}

// Parsing

fn parse_into(c: &mut Compiled, text: &str) {
    for raw in text.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('!') || line.starts_with("[Adblock") {
            continue;
        }
        if line.starts_with('#')
            && !line.starts_with("##")
            && !line.starts_with("#@#")
            && !line.starts_with("#?#")
        {
            continue;
        }
        if !parse_cosmetic(c, line) {
            parse_network(c, line);
        }
    }
}

/// Returns true when the line is a cosmetic or scriptlet filter (handled or skipped).
fn parse_cosmetic(c: &mut Compiled, line: &str) -> bool {
    let (idx, kind) = ["#@#", "#?#", "##"]
        .iter()
        .filter_map(|m| line.find(m).map(|i| (i, *m)))
        .min_by_key(|(i, _)| *i)
        .map(|(i, m)| (Some(i), m))
        .unwrap_or((None, ""));
    let Some(i) = idx else {
        // #$# and #%# (style injection / JS) are not supported.
        if line.contains("#$#") || line.contains("#%#") || line.contains("#$?#") {
            c.skipped += 1;
            return true;
        }
        return false;
    };
    let domains: Vec<&str> = line[..i].split(',').filter(|d| !d.is_empty()).collect();
    let sel = line[i + kind.len()..].trim();
    if sel.is_empty() {
        return true;
    }
    // Only the positive domains are keyed; negated ones are sent to the page as "~domain".
    let positives: Vec<String> = domains
        .iter()
        .filter(|d| !d.starts_with('~'))
        .map(|d| d.to_ascii_lowercase())
        .collect();
    let keys: Vec<String> = if positives.is_empty() {
        vec![String::new()]
    } else {
        positives
    };
    let negated: Vec<String> = domains
        .iter()
        .filter_map(|d| d.strip_prefix('~'))
        .map(|d| d.to_ascii_lowercase())
        .collect();

    if let Some(rest) = sel.strip_prefix("+js(") {
        if kind == "#@#" {
            return true;
        }
        let inner = rest.strip_suffix(')').unwrap_or(rest);
        let mut parts = inner.split(',').map(|p| p.trim().to_string());
        let Some(name) = parts.next() else {
            return true;
        };
        let args: Vec<String> = parts.collect();
        for k in keys {
            c.scriptlets
                .entry(k)
                .or_default()
                .push(json!({ "n": name, "a": args, "x": negated }));
        }
        c.scriptlet_count += 1;
        return true;
    }
    if sel.contains(":style(")
        || sel.contains(":remove-attr(")
        || sel.contains(":remove-class(")
        || sel.contains(":remove(")
    {
        c.skipped += 1;
        return true;
    }
    let procedural = kind == "#?#"
        || [
            ":has-text(",
            ":-abp-contains(",
            ":contains(",
            ":upward(",
            ":xpath(",
            ":min-text-length(",
            ":matches-css",
            ":-abp-has(",
            ":nth-ancestor(",
        ]
        .iter()
        .any(|p| sel.contains(p));
    if keys.len() == 1
        && keys[0].is_empty()
        && !procedural
        && kind != "#@#"
        && c.hide.get("").map_or(0, |v| v.len()) >= MAX_GENERIC_COSMETIC
    {
        c.skipped += 1;
        return true;
    }
    for k in keys {
        let entry = if negated.is_empty() {
            sel.to_string()
        } else {
            // A "~domain" prefix the page checks before using the rule.
            format!("\u{1}{}\u{1}{}", negated.join(","), sel)
        };
        if kind == "#@#" {
            c.unhide.entry(k).or_default().push(sel.to_string());
        } else if procedural {
            c.proc_.entry(k).or_default().push(entry);
        } else {
            c.hide.entry(k).or_default().push(entry);
        }
    }
    c.cosmetic_count += 1;
    true
}

fn parse_network(c: &mut Compiled, line: &str) {
    let mut s = line;
    let exception = s.starts_with("@@");
    if exception {
        s = &s[2..];
    }
    let (pattern, opts) = match s.rfind('$') {
        Some(i) if !s[i + 1..].contains('/') || s[i + 1..].contains('=') => (&s[..i], &s[i + 1..]),
        _ => (s, ""),
    };
    if pattern.is_empty() && opts.is_empty() {
        return;
    }

    let mut types = 0u32;
    let mut neg_types = 0u32;
    let mut party = 0u8; // 0 any, 1 third-party only, 2 first-party only
    let mut domains: Vec<String> = Vec::new();
    for o in opts.split(',').filter(|o| !o.is_empty()) {
        let (neg, name) = match o.strip_prefix('~') {
            Some(n) => (true, n),
            None => (false, o),
        };
        let bit = match name {
            "script" => ubomatch::T_SCRIPT,
            "image" => ubomatch::T_IMAGE,
            "xhr" | "xmlhttprequest" => ubomatch::T_XHR,
            "subdocument" | "frame" => ubomatch::T_SUB,
            "other" | "ping" | "media" | "font" | "stylesheet" | "css" | "object" | "websocket" => {
                ubomatch::T_OTHER
            }
            _ => 0,
        };
        match name {
            "third-party" | "3p" => party = if neg { 2 } else { 1 },
            "first-party" | "1p" => party = if neg { 1 } else { 2 },
            "important" | "match-case" | "all" => {}
            "badfilter" | "popup" | "document" | "doc" => {
                c.skipped += 1;
                return;
            }
            _ if name.starts_with("domain=") => {
                domains = name[7..]
                    .split('|')
                    .map(|d| d.to_ascii_lowercase())
                    .collect();
            }
            _ if bit != 0 => {
                if neg {
                    neg_types |= bit;
                } else {
                    types |= bit;
                }
            }
            _ => {
                // csp=, redirect=, removeparam=, header=, replace= need the network layer.
                c.skipped += 1;
                return;
            }
        }
    }
    if types == 0 && neg_types != 0 {
        types = (ubomatch::T_SCRIPT
            | ubomatch::T_IMAGE
            | ubomatch::T_XHR
            | ubomatch::T_SUB
            | ubomatch::T_OTHER)
            & !neg_types;
    }
    let o = ubomatch::Options {
        types,
        party,
        domains,
    };
    let ok = if exception {
        c.allow.add(pattern, o)
    } else {
        c.block.add(pattern, o)
    };
    if ok {
        c.net_count += 1;
    } else {
        c.skipped += 1;
    }
}

// Scripts handed to pages

fn suffixes(host: &str) -> Vec<String> {
    let h = host.to_ascii_lowercase();
    let mut out = vec![h.clone()];
    let mut cur = h.as_str();
    while let Some(i) = cur.find('.') {
        cur = &cur[i + 1..];
        if cur.contains('.') {
            out.push(cur.to_string());
        }
    }
    out
}

fn collect<'a>(map: &'a HashMap<String, Vec<String>>, host: &str) -> Vec<&'a String> {
    let mut v: Vec<&String> = map.get("").into_iter().flatten().collect();
    for s in suffixes(host) {
        v.extend(map.get(&s).into_iter().flatten());
    }
    v
}

/// True when a request is cancelled: a block rule matches and no exception rule does.
pub fn is_blocked(url: &str, page_host: &str, rtype: u32) -> bool {
    let Ok(e) = engine().read() else { return false };
    let page = page_host.to_ascii_lowercase();
    e.block.matches(url, &page, rtype) && !e.allow.matches(url, &page, rtype)
}

/// What a page needs at document start: the scriptlets for its own host.
pub fn start_json(host: &str) -> String {
    let Ok(e) = engine().read() else {
        return "{\"scr\":[]}".into();
    };
    let mut scr: Vec<&Value> = Vec::new();
    for k in std::iter::once(String::new()).chain(suffixes(host)) {
        if let Some(v) = e.scriptlets.get(&k) {
            scr.extend(v.iter());
        }
    }
    json!({ "scr": scr }).to_string()
}

/// Document-start script for every frame. Asks Orbit over the hook what to cancel and run.
pub fn early_script(on: bool) -> String {
    if !on {
        return String::new();
    }
    format!(
        "({RUNTIME})('early',{{hook:{},token:{}}});",
        crate::js_string(crate::hooks::ORIGIN),
        crate::js_string(crate::hooks::token())
    )
}

/// WeBlock's YouTube handling, gated to youtube.com (and its subdomains) in the top frame.
pub fn youtube_script(on: bool) -> String {
    if !on {
        return String::new();
    }
    format!(
        "try{{if(window.top===window&&/(^|\\.)youtube\\.com$/.test(location.hostname)){{{WEBLOCK_YT}\n}}}}catch(e){{}}"
    )
}

/// Sent after the page starts loading: element hiding and procedural filters for this site.
pub fn page_script(host: &str) -> Option<String> {
    let e = engine().read().ok()?;
    let hide: Vec<&String> = collect(&e.hide, host);
    let unhide: Vec<&String> = collect(&e.unhide, host);
    let procs: Vec<&String> = collect(&e.proc_, host);
    if hide.is_empty() && procs.is_empty() {
        return None;
    }
    let data = json!({ "hide": hide, "unhide": unhide, "proc": procs });
    Some(format!("({RUNTIME})('late',{});", data))
}

#[cfg(test)]
mod weblock_tests {
    use super::*;

    #[test]
    fn weblock_rules_parse_and_apply() {
        let mut c = Compiled::default();
        parse_into(&mut c, WEBLOCK_RULES);
        assert!(c.net_count >= 30, "network rules parsed: {}", c.net_count);
        assert!(c.cosmetic_count >= 40, "cosmetic rules parsed: {}", c.cosmetic_count);
        let yt = collect(&c.hide, "www.youtube.com");
        assert!(yt.iter().any(|s| s.contains("ytd-ad-slot-renderer")), "youtube hide rules missing");
        assert!(collect(&c.hide, "example.org").iter().any(|s| s.contains("google_vignette")));
        assert!(!collect(&c.hide, "example.org").iter().any(|s| s.contains("ytd-ad-slot-renderer")));
    }

    #[test]
    fn youtube_script_is_gated() {
        assert_eq!(youtube_script(false), "");
        let js = youtube_script(true);
        assert!(js.contains("location.hostname") && js.contains("window.top===window"));
        assert!(js.contains("__weblockYT"));
    }
}
