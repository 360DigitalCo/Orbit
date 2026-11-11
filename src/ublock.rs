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
    sync::{Mutex, OnceLock},
};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const SEED: &str = include_str!("filters/ublock_seed.txt");
const RUNTIME: &str = include_str!("ublock.js");
/// Rules beyond this many are ignored, because every page gets the rules as script text.
const MAX_NET_RULES: usize = 60_000;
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
    /// host key -> rules ([regex, types, party, domains])
    block: HashMap<String, Vec<Value>>,
    block_generic: Vec<Value>,
    allow: HashMap<String, Vec<Value>>,
    allow_generic: Vec<Value>,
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

fn engine() -> &'static Mutex<Compiled> {
    static E: OnceLock<Mutex<Compiled>> = OnceLock::new();
    E.get_or_init(|| Mutex::new(compile_all()))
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
    if let Ok(mut e) = engine().lock() {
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
    let e = engine().lock().ok();
    let (n, c, s, k) = e
        .map(|e| (e.net_count, e.cosmetic_count, e.scriptlet_count, e.skipped))
        .unwrap_or_default();
    json!({ "mine": read_mine(), "lists": lists, "network": n, "cosmetic": c,
            "scriptlets": s, "skipped": k, "limit": MAX_NET_RULES })
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

const T_SCRIPT: u32 = 1;
const T_IMAGE: u32 = 2;
const T_XHR: u32 = 4;
const T_SUB: u32 = 8;
const T_OTHER: u32 = 16;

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
    if c.net_count >= MAX_NET_RULES {
        c.skipped += 1;
        return;
    }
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
            "script" => T_SCRIPT,
            "image" => T_IMAGE,
            "xhr" | "xmlhttprequest" => T_XHR,
            "subdocument" | "frame" => T_SUB,
            "other" | "ping" | "media" | "font" | "stylesheet" | "css" | "object" | "websocket" => {
                T_OTHER
            }
            _ => 0,
        };
        match name {
            "third-party" | "3p" => party = if neg { 2 } else { 1 },
            "first-party" | "1p" => party = if neg { 1 } else { 2 },
            "important" | "match-case" | "all" | "popup" | "document" | "doc" | "badfilter" => {
                if name == "badfilter" || name == "popup" || name == "document" || name == "doc" {
                    c.skipped += 1;
                    return;
                }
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
                // csp=, redirect=, removeparam=, header=, replace= and the like need the
                // network layer, which a page-level engine does not have.
                c.skipped += 1;
                return;
            }
        }
    }
    if types == 0 && neg_types != 0 {
        types = (T_SCRIPT | T_IMAGE | T_XHR | T_SUB | T_OTHER) & !neg_types;
    }
    let (re, key) = to_regex(pattern);
    let Some(re) = re else {
        c.skipped += 1;
        return;
    };
    let rule = json!([re, types, party, domains]);
    c.net_count += 1;
    let (map, generic) = if exception {
        (&mut c.allow, &mut c.allow_generic)
    } else {
        (&mut c.block, &mut c.block_generic)
    };
    match key {
        Some(k) => map.entry(k).or_default().push(rule),
        None => generic.push(rule),
    }
}

/// Converts an Adblock pattern to a JavaScript regular expression source, and returns the
/// host it is anchored to (`||host`) so the page only tries rules that can match.
fn to_regex(p: &str) -> (Option<String>, Option<String>) {
    if p.len() > 2 && p.starts_with('/') && p.ends_with('/') {
        return (Some(p[1..p.len() - 1].to_string()), None);
    }
    let mut key = None;
    let mut body = p;
    let mut out = String::new();
    if let Some(rest) = body.strip_prefix("||") {
        let end = rest
            .find(|ch: char| !(ch.is_ascii_alphanumeric() || ch == '.' || ch == '-'))
            .unwrap_or(rest.len());
        let host = &rest[..end];
        if !host.is_empty() && host.contains('.') {
            key = Some(host.to_ascii_lowercase());
        }
        out.push_str("^[\\w-]+:\\/\\/(?:[^\\/?#]*\\.)?");
        body = rest;
    } else if let Some(rest) = body.strip_prefix('|') {
        out.push('^');
        body = rest;
    }
    let (body, anchored_end) = match body.strip_suffix('|') {
        Some(b) => (b, true),
        None => (body, false),
    };
    for ch in body.chars() {
        match ch {
            '*' => out.push_str(".*"),
            '^' => out.push_str("(?:[^\\w\\-.%]|$)"),
            '.' | '+' | '?' | '$' | '{' | '}' | '(' | ')' | '[' | ']' | '\\' | '/' | '|' => {
                out.push('\\');
                out.push(ch);
            }
            _ => out.push(ch),
        }
    }
    if anchored_end {
        out.push('$');
    }
    if out.is_empty() || out == ".*" {
        return (None, None);
    }
    (Some(out), key)
}

// ---------------------------------------------------------------------------
// Scripts handed to pages
// ---------------------------------------------------------------------------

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

/// Runs at document start in every page and frame: scriptlets for every host. The page
/// picks the entries for its own host.
pub fn early_script() -> String {
    let Ok(e) = engine().lock() else {
        return String::new();
    };
    if e.scriptlets.is_empty() {
        return String::new();
    }
    let data = json!({ "scr": e.scriptlets });
    format!("({RUNTIME})('early',{});", data)
}

/// Sent after the page starts loading: network rules, element hiding, procedural filters.
pub fn page_script(host: &str) -> Option<String> {
    let e = engine().lock().ok()?;
    let mut net_block = e.block_generic.clone();
    let mut net_allow = e.allow_generic.clone();
    // Host-keyed rules are looked up by the page by request host, so they are all sent.
    let block_keyed = &e.block;
    let allow_keyed = &e.allow;
    let hide: Vec<&String> = collect(&e.hide, host);
    let unhide: Vec<&String> = collect(&e.unhide, host);
    let procs: Vec<&String> = collect(&e.proc_, host);
    if net_block.is_empty()
        && block_keyed.is_empty()
        && hide.is_empty()
        && procs.is_empty()
        && net_allow.is_empty()
    {
        return None;
    }
    net_block.shrink_to_fit();
    net_allow.shrink_to_fit();
    let data = json!({
        "block": block_keyed, "blockGen": net_block,
        "allow": allow_keyed, "allowGen": net_allow,
        "hide": hide, "unhide": unhide, "proc": procs,
    });
    Some(format!("({RUNTIME})('late',{});", data))
}
