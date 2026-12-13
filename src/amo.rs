//! Installing add-ons from Firefox Add-ons (addons.mozilla.org, "AMO").
//!
//! Same idea as webstore.rs, different store. Firefox add-ons are `.xpi` zip files, not CRX, and
//! they are written for Firefox's WebExtensions engine. Orbit's engine is Chromium (WebView2), so
//! the add-on is *adapted* after it is unpacked: the manifest is converted to what Chrome reads
//! and a tiny shim makes `browser` an alias of `chrome`. Plenty of simple add-ons work after that;
//! anything that depends on Firefox-only features will not, and Orbit says what it had to change
//! or drop so the person is not left guessing.
//!
//! What is checked: the address, the download comes from Mozilla's own hosts over HTTPS, the
//! SHA-256 of the file equals the hash Mozilla's API publishes for that version, and the
//! file carries Mozilla's signature files. The last point only checks that the signature files are
//! there; Orbit does not verify the PKCS#7 or COSE signature itself, so the protection is the
//! hash from Mozilla's API over HTTPS.
//!
//! IDs: an add-on is stored as `amo-<slug>` (the slug in its addons.mozilla.org address).

use std::{
    fs,
    io::{Cursor, Read},
    path::Path,
};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::webstore::{self, Installed};

const API: &str = "https://addons.mozilla.org/api/v5/addons/addon/";
const SHIM: &str = "orbit-shim.js";
const SHIM_SRC: &str = "// Added by Orbit: Firefox add-ons call `browser`, Chromium calls it `chrome`.\nif (typeof globalThis.browser === \"undefined\" && typeof globalThis.chrome !== \"undefined\") { globalThis.browser = globalThis.chrome; }\n";

pub const PREFIX: &str = "amo-";

pub fn valid_id(id: &str) -> bool {
    id.strip_prefix(PREFIX).map(valid_slug).unwrap_or(false)
}

fn valid_slug(s: &str) -> bool {
    !s.is_empty() && s.len() <= 60 && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'_')
}

/// `Some(slug)` if the text names a Firefox add-on (an addons.mozilla.org address or `amo:slug`),
/// `None` if it is something else, an error if it looks like an add-on address but is not usable.
pub fn parse_target(input: &str) -> Result<Option<String>, String> {
    let t = input.trim();
    if let Some(rest) = t.strip_prefix("amo:") {
        let s = rest.trim().to_ascii_lowercase();
        return if valid_slug(&s) { Ok(Some(s)) } else { Err("That is not a valid add-on name.".into()) };
    }
    let Ok(u) = url::Url::parse(t) else { return Ok(None) };
    if u.host_str() != Some("addons.mozilla.org") {
        return Ok(None);
    }
    if u.scheme() != "https" {
        return Err("Only https addons.mozilla.org addresses are accepted.".into());
    }
    let segs: Vec<&str> = u.path_segments().map(|s| s.collect()).unwrap_or_default();
    let slug = segs.iter().position(|s| *s == "addon").and_then(|i| segs.get(i + 1)).map(|s| s.to_ascii_lowercase());
    match slug {
        Some(s) if valid_slug(&s) => Ok(Some(s)),
        _ => Err("There is no add-on name in that address. Use the add-on's page, for example addons.mozilla.org/firefox/addon/ublock-origin/.".into()),
    }
}

#[derive(Debug, PartialEq)]
pub struct Meta {
    pub slug: String,
    pub name: String,
    pub version: String,
    pub url: String,
    pub sha256: String,
    pub size: u64,
}

fn mozilla_host(u: &str) -> bool {
    url::Url::parse(u)
        .ok()
        .map(|u| u.scheme() == "https" && matches!(u.host_str(), Some("addons.mozilla.org") | Some("addons.cdn.mozilla.net")))
        .unwrap_or(false)
}

/// Reads the API's answer for one add-on.
pub fn parse_meta(body: &str) -> Result<Meta, String> {
    let v: Value = serde_json::from_str(body).map_err(|_| "Mozilla's answer could not be read.".to_string())?;
    if v.get("type").and_then(|t| t.as_str()) != Some("extension") {
        return Err("Only extensions are supported. Themes, dictionaries and language packs are not.".into());
    }
    let slug = v.get("slug").and_then(|s| s.as_str()).unwrap_or("").to_ascii_lowercase();
    if !valid_slug(&slug) {
        return Err("Mozilla's answer has no usable add-on name.".into());
    }
    let name = match v.get("name") {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Object(o)) => o.get("en-US").or_else(|| o.values().next()).and_then(|x| x.as_str()).unwrap_or("").to_string(),
        _ => String::new(),
    };
    let cur = v.get("current_version").ok_or("That add-on has no published version.")?;
    let version = cur.get("version").and_then(|s| s.as_str()).unwrap_or("").to_string();
    let file = cur.get("file").ok_or("That add-on has no downloadable file.")?;
    let url = file.get("url").and_then(|s| s.as_str()).unwrap_or("").to_string();
    let sha256 = file.get("hash").and_then(|s| s.as_str()).and_then(|h| h.strip_prefix("sha256:")).unwrap_or("").to_ascii_lowercase();
    let size = file.get("size").and_then(|s| s.as_u64()).unwrap_or(0);
    if version.is_empty() || !mozilla_host(&url) || sha256.len() != 64 || !sha256.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Mozilla's answer is missing the file address or its checksum, so nothing was installed.".into());
    }
    Ok(Meta { slug, name, version, url, sha256, size })
}

fn fetch_meta(slug: &str) -> Result<Meta, String> {
    let url = format!("{API}{slug}/?lang=en-US");
    let resp = match webstore::agent(&webstore::chrome_version()).get(&url).call() {
        Ok(r) => r,
        Err(ureq::Error::Status(404, _)) => return Err("Firefox Add-ons has no add-on with that name.".into()),
        Err(ureq::Error::Status(c, _)) => return Err(format!("Firefox Add-ons answered with error {c}.")),
        Err(e) => return Err(format!("Could not reach Firefox Add-ons: {e}")),
    };
    parse_meta(&resp.into_string().map_err(|e| e.to_string())?)
}

fn download(m: &Meta) -> Result<Vec<u8>, String> {
    let resp = match webstore::agent(&webstore::chrome_version()).get(&m.url).call() {
        Ok(r) => r,
        Err(ureq::Error::Status(c, _)) => return Err(format!("Firefox Add-ons answered with error {c}.")),
        Err(e) => return Err(format!("Could not download the add-on: {e}")),
    };
    let mut out = Vec::new();
    resp.into_reader().take(webstore::MAX_CRX + 1).read_to_end(&mut out).map_err(|e| format!("The download was interrupted: {e}"))?;
    if out.len() as u64 > webstore::MAX_CRX {
        return Err("The add-on is larger than Orbit allows.".into());
    }
    verify_download(&out, m)?;
    Ok(out)
}

/// The file must be the one Mozilla's API described, and must carry Mozilla's signature files.
pub fn verify_download(bytes: &[u8], m: &Meta) -> Result<(), String> {
    let hash: String = Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect();
    if hash != m.sha256 {
        return Err("The downloaded file does not match Mozilla's checksum, so it was not installed.".into());
    }
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).map_err(|_| "The download is not a valid add-on file.".to_string())?;
    let signed = ["META-INF/mozilla.rsa", "META-INF/cose.sig", "META-INF/mozilla.sf"].iter().any(|n| zip.by_name(n).is_ok());
    if !signed {
        return Err("The add-on file is not signed by Mozilla, so it was not installed.".into());
    }
    Ok(())
}

/* ───────────────────────── Adapting a Firefox add-on for Chromium ───────────────────────── */

/// Permission names that mean something else, or nothing, in Chromium.
const RENAMED: &[(&str, &str)] = &[("menus", "contextMenus")];
const DROPPED: &[&str] = &[
    "webRequestBlocking", "webRequestFilterResponse", "webRequestFilterResponse.serviceWorkerScript", "contextualIdentities", "menus.overrideContext",
    "tabHide", "theme", "find", "dns", "geckoProfiler", "captivePortal", "pkcs11", "trialML", "browserSettings", "devtools",
];
/// Manifest keys Chromium does not read and that can make it refuse the extension.
const DROPPED_KEYS: &[&str] = &[
    "browser_specific_settings", "applications", "sidebar_action", "chrome_settings_overrides", "protocol_handlers", "user_scripts", "theme",
    "dictionaries", "langpack_id", "browser_action_legacy", "experiment_apis", "page_action_legacy",
];

/// The leading numeric part of a version, at most four parts: "1.2.3beta4" becomes "1.2.3".
fn chrome_version_of(v: &str) -> String {
    let lead: String = v.chars().take_while(|c| c.is_ascii_digit() || *c == '.').collect();
    let parts: Vec<String> = lead
        .split('.')
        .filter(|p| !p.is_empty())
        .take(4)
        .map(|p| p.parse::<u32>().unwrap_or(0).min(65535).to_string())
        .collect();
    if parts.is_empty() { "0".into() } else { parts.join(".") }
}

fn is_host_pattern(p: &str) -> bool {
    p == "<all_urls>" || p.contains("://")
}

fn script_list(v: &Value) -> Vec<String> {
    v.as_array().map(|a| a.iter().filter_map(|s| s.as_str().map(|s| s.to_string())).collect()).unwrap_or_default()
}

/// Puts `<script src="orbit-shim.js">` ahead of the first script in an extension page.
fn shim_page(dir: &Path, rel: &str) {
    if rel.contains("..") || rel.starts_with('/') || rel.contains(':') {
        return;
    }
    let p = dir.join(rel);
    let Ok(html) = fs::read_to_string(&p) else { return };
    if html.contains(SHIM) {
        return;
    }
    let depth = rel.matches('/').count();
    let tag = format!("<script src=\"{}{}\"></script>", "../".repeat(depth), SHIM);
    let lower = html.to_ascii_lowercase();
    let out = match lower.find("<script") {
        Some(i) => format!("{}{}{}", &html[..i], tag, &html[i..]),
        None => match lower.find("</head>") {
            Some(i) => format!("{}{}{}", &html[..i], tag, &html[i..]),
            None => return,
        },
    };
    let _ = fs::write(p, out);
}

/// Converts an unpacked Firefox add-on in `dir` into something Chromium can load. Returns what was
/// changed or dropped, for the Extensions page.
pub fn adapt(dir: &Path) -> Result<Vec<String>, String> {
    let path = dir.join("manifest.json");
    let mut m = webstore::read_json(&path)?;
    let mut warn: Vec<String> = Vec::new();
    let mv = m.get("manifest_version").and_then(|v| v.as_u64()).unwrap_or(0);
    if mv != 2 && mv != 3 {
        return Err("The add-on uses a manifest version Orbit does not support.".into());
    }
    let obj = m.as_object_mut().ok_or("The add-on's manifest is not valid.")?;

    // Chromium only accepts 1 to 4 dot-separated numbers. Firefox accepts more ("1.0.0beta1").
    if let Some(orig) = obj.get("version").and_then(|v| v.as_str()).map(|s| s.to_string()) {
        let fixed = chrome_version_of(&orig);
        if fixed != orig {
            obj.entry("version_name").or_insert(json!(orig));
            obj.insert("version".into(), json!(fixed));
        }
    }

    if mv == 2 {
        warn.push("Converted from Manifest V2. Behaviour may differ from Firefox.".into());
        obj.insert("manifest_version".into(), json!(3));
        for k in ["browser_action", "page_action"] {
            if let Some(a) = obj.remove(k) {
                obj.entry("action").or_insert(a);
            }
        }
        // Host patterns move out of "permissions".
        if let Some(Value::Array(perms)) = obj.get("permissions").cloned() {
            let (hosts, rest): (Vec<Value>, Vec<Value>) = perms.into_iter().partition(|p| p.as_str().map(is_host_pattern).unwrap_or(false));
            obj.insert("permissions".into(), Value::Array(rest));
            let mut hp = obj.get("host_permissions").and_then(|h| h.as_array().cloned()).unwrap_or_default();
            hp.extend(hosts);
            if !hp.is_empty() {
                obj.insert("host_permissions".into(), Value::Array(hp));
            }
        }
        // Web accessible resources become objects with the sites that may load them.
        if let Some(Value::Array(list)) = obj.get("web_accessible_resources").cloned() {
            if list.iter().all(|x| x.is_string()) && !list.is_empty() {
                obj.insert("web_accessible_resources".into(), json!([{ "resources": list, "matches": ["<all_urls>"] }]));
            }
        }
        if obj.remove("content_security_policy").map(|v| v.is_string()).unwrap_or(false) {
            warn.push("The add-on's own content security policy was dropped (Chromium does not allow the old form).".into());
        }
    }

    for k in DROPPED_KEYS {
        if obj.remove(*k).is_some() {
            warn.push(format!("Dropped \"{k}\": Chromium does not use it."));
        }
    }

    // Permissions.
    if let Some(Value::Array(perms)) = obj.get("permissions").cloned() {
        let mut out: Vec<Value> = Vec::new();
        for p in perms {
            let Some(name) = p.as_str() else { continue };
            if let Some((_, to)) = RENAMED.iter().find(|(from, _)| *from == name) {
                if !out.iter().any(|o| o.as_str() == Some(to)) {
                    out.push(json!(to));
                }
            } else if DROPPED.contains(&name) {
                warn.push(match name {
                    "webRequestBlocking" => "Dropped \"webRequestBlocking\": Chromium extensions cannot block requests this way, so blockers may not work.".to_string(),
                    other => format!("Dropped the \"{other}\" permission: Chromium does not have it."),
                });
            } else if !is_host_pattern(name) || mv == 2 {
                out.push(p);
            } else {
                out.push(p);
            }
        }
        obj.insert("permissions".into(), Value::Array(out));
    }

    // Background scripts become a service worker (Manifest V3 has no background page).
    if let Some(bg) = obj.get("background").cloned() {
        let scripts = script_list(bg.get("scripts").unwrap_or(&Value::Null));
        let module = bg.get("type").and_then(|t| t.as_str()) == Some("module");
        if bg.get("service_worker").is_some() {
            // Already a worker: keep it, and pull the shim in at its top.
            if let Some(sw) = bg.get("service_worker").and_then(|s| s.as_str()) {
                if !module && !sw.contains("..") && !sw.starts_with('/') {
                    if let Ok(orig) = fs::read_to_string(dir.join(sw)) {
                        let _ = fs::write(dir.join(sw), format!("importScripts(\"{}{}\");\n{}", "../".repeat(sw.matches('/').count()), SHIM, orig));
                    }
                }
            }
        } else if !scripts.is_empty() {
            let mut js = String::new();
            if module {
                js.push_str(&format!("import \"./{SHIM}\";\n"));
                for s in &scripts {
                    js.push_str(&format!("import \"./{}\";\n", s.trim_start_matches("./")));
                }
            } else {
                js.push_str(&format!("importScripts(\"{SHIM}\""));
                for s in &scripts {
                    js.push_str(&format!(", {}", serde_json::to_string(s.trim_start_matches("./")).unwrap_or_default()));
                }
                js.push_str(");\n");
            }
            fs::write(dir.join("orbit-bg.js"), js).map_err(|e| e.to_string())?;
            let mut nb = json!({ "service_worker": "orbit-bg.js" });
            if module {
                nb["type"] = json!("module");
            }
            obj.insert("background".into(), nb);
            warn.push("Its background script now runs as a service worker. Code that needs a page (window, document) will not work.".into());
        } else if bg.get("page").is_some() {
            obj.remove("background");
            warn.push("Its background page cannot run in Chromium Manifest V3, so it was dropped. The add-on may not work.".into());
        }
    }

    // The `browser` alias for content scripts and the add-on's own pages.
    if let Some(Value::Array(cs)) = obj.get_mut("content_scripts") {
        for c in cs.iter_mut() {
            if let Some(Value::Array(js)) = c.get_mut("js") {
                if !js.iter().any(|j| j.as_str() == Some(SHIM)) {
                    js.insert(0, json!(SHIM));
                }
            }
        }
    }
    for key in ["action", "options_ui", "options_page", "devtools_page"] {
        let page = match obj.get(key) {
            Some(Value::String(s)) => Some(s.clone()),
            Some(v) => v.get("default_popup").or_else(|| v.get("page")).and_then(|s| s.as_str()).map(|s| s.to_string()),
            None => None,
        };
        if let Some(p) = page {
            shim_page(dir, &p);
        }
    }
    // Chromium wants options pages under options_ui as an object with "page" only.
    if let Some(Value::Object(o)) = obj.get_mut("options_ui") {
        o.remove("browser_style");
    }
    fs::write(dir.join(SHIM), SHIM_SRC).map_err(|e| e.to_string())?;
    fs::write(&path, serde_json::to_vec_pretty(&m).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    Ok(warn)
}

/* ───────────────────────── Install and update ───────────────────────── */

/// Downloads, checks, adapts and installs an add-on by its addons.mozilla.org name.
pub fn install_slug(slug: &str) -> Result<Installed, String> {
    let base = webstore::profile()?;
    let meta = fetch_meta(slug)?;
    let bytes = download(&meta)?;
    let _g = webstore::LOCK.lock().unwrap_or_else(|e| e.into_inner());
    install_bytes(&base, slug, &bytes, &meta)
}

fn install_bytes(base: &Path, slug: &str, xpi: &[u8], meta: &Meta) -> Result<Installed, String> {
    let id = format!("{PREFIX}{slug}");
    let tmp = webstore::store_root(base).join(&id).join(format!(".unpack-{}", std::process::id()));
    let _ = fs::remove_dir_all(&tmp);
    let built = (|| {
        webstore::extract(xpi, &tmp)?;
        let warnings = adapt(&tmp)?;
        let mut rec = webstore::read_manifest(&tmp, &id)?;
        rec.source = "firefox".into();
        // Keep Mozilla's own version string, so update checks compare like with like.
        if webstore::safe_version(&meta.version) {
            rec.version = meta.version.clone();
        }
        rec.warnings = warnings;
        if !meta.name.is_empty() && (rec.name.is_empty() || rec.name == id) {
            rec.name = meta.name.clone();
        }
        Ok::<Installed, String>(rec)
    })();
    match built {
        Ok(rec) => webstore::commit(base, &id, &tmp, rec),
        Err(e) => {
            let _ = fs::remove_dir_all(&tmp);
            Err(e)
        }
    }
}

/// The newest version Mozilla lists for an installed add-on.
pub fn latest(id: &str) -> Result<String, String> {
    let slug = id.strip_prefix(PREFIX).filter(|s| valid_slug(s)).ok_or("Bad add-on ID.")?;
    Ok(fetch_meta(slug)?.version)
}

#[cfg(test)]
mod tests;
