//! Built-in page tweaks: Glide (a smooth caret, a custom pointer, a gliding focus ring) and ManyTweaks (per-site fonts, dark mode,
//! hidden elements, clean picture saving).
//!
//! Glide is Zakii360's browser extension (github.com/Zakii360/Glide, MIT, copied unmodified into `src/glide/`).
//! Orbit does not load it as an extension, because Chrome extensions only work in WebView2 on Windows. It runs the same
//! content scripts as a built-in feature on every platform, with a small stand-in for the three extension calls it uses
//! (`storage.local.get`, `storage.onChanged`, `runtime`-free), and keeps the settings in `tweaks.json` in the profile folder.
//!
//! The settings page is `orbit://glide`, built from Glide's own popup by `tools/build_glide.py`.
//!
//! ManyTweaks (github.com/Zakii360/ManyTweaks, MIT, `src/manytweaks/`) runs the same way: its own scripts, a stand-in for the extension
//! calls (`shim.js`), settings in `tweaks.json` (`mt`, `mt_detect`), and `orbit://manytweaks` for the saved-sites list. A page's own
//! panel writes settings through Orbit's page channel (`mtset:`); pictures from other sites are fetched here by `fetch_image`.

use std::{fs, path::PathBuf};

use serde_json::{json, Value};

const GLIDE_FILES: [&str; 4] = [
    include_str!("glide/common.js"),
    include_str!("glide/caret.js"),
    include_str!("glide/pointer.js"),
    include_str!("glide/focus.js"),
];
const MT_FILES: [&str; 6] = [
    include_str!("manytweaks/engine.js"),
    include_str!("manytweaks/quicktweaks.js"),
    include_str!("manytweaks/core.js"),
    include_str!("manytweaks/picker.js"),
    include_str!("manytweaks/images.js"),
    include_str!("manytweaks/panel.js"),
];
const MT_SHIM: &str = include_str!("manytweaks/shim.js");
/// Settings blocks this file may hold, and the most each may take.
const KEYS: [(&str, usize); 3] = [("glide", 64 * 1024), ("mt", 1024 * 1024), ("mt_detect", 128 * 1024)];
const MAX_PICTURE: u64 = 40 * 1024 * 1024;

fn path() -> Option<PathBuf> {
    crate::store::config_dir().map(|d| d.join("tweaks.json"))
}

fn read_all() -> Value {
    path()
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .filter(|v| v.is_object())
        .unwrap_or_else(|| json!({}))
}

/// Everything the settings pages need.
pub fn all() -> Value {
    let a = read_all();
    let one = |k: &str| a.get(k).cloned().unwrap_or_else(|| json!({}));
    json!({ "glide": one("glide"), "mt": one("mt"), "mt_detect": one("mt_detect") })
}

/// Saves one block. Returns the saved value, or None if the key or the size is not acceptable.
pub fn set(key: &str, raw: &str) -> Option<Value> {
    let limit = KEYS.iter().find(|(k, _)| *k == key)?.1;
    if raw.len() > limit {
        return None;
    }
    let v: Value = serde_json::from_str(raw).ok()?;
    if !v.is_object() {
        return None;
    }
    let mut a = read_all();
    a[key] = v.clone();
    let p = path()?;
    if let Some(d) = p.parent() {
        let _ = fs::create_dir_all(d);
    }
    let tmp = p.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(&a).ok()?).ok()?;
    fs::rename(&tmp, &p).ok()?;
    Some(v)
}

/// Name of the function Orbit calls inside a page to hand it new settings. See `hooks::slot`.
fn glide_fn() -> String {
    format!("__{}g", crate::hooks::slot())
}

/// The script run at the start of every page when Glide is on.
pub fn glide_script(on: bool) -> String {
    if !on {
        return String::new();
    }
    let settings = read_all().get("glide").cloned().unwrap_or_else(|| json!({}));
    build_glide(&settings, &glide_fn())
}

fn build_glide(settings: &Value, func: &str) -> String {
    let mut code = String::new();
    for f in GLIDE_FILES {
        code.push_str(
            &f.replace("globalThis.browser || globalThis.chrome", "__glideApi")
                .replace("globalThis.Glide", "__ns.v"),
        );
        code.push('\n');
    }
    format!(
        "(function(){{try{{if(window.__glideOnce)return;Object.defineProperty(window,'__glideOnce',{{value:1}});\n\
var __ns={{v:null}},__ls=[],__cur={s};\n\
var __glideApi={{storage:{{local:{{get:function(){{return Promise.resolve({{glide:__cur}})}},set:function(){{return Promise.resolve()}}}},onChanged:{{addListener:function(f){{__ls.push(f)}}}}}}}};\n\
Object.defineProperty(window,{f},{{value:function(v){{__cur=v;__ls.forEach(function(f){{try{{f({{glide:{{newValue:v}}}},'local')}}catch(e){{}}}})}}}});\n\
function __go(){{{code}\n}}\n\
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',__go,{{once:true}});else __go();\n\
}}catch(e){{}}}})();",
        s = settings,
        f = crate::js_string(func),
        code = code
    )
}

/// Run in open tabs after the settings changed.
pub fn glide_update_script(settings: &Value) -> String {
    format!(
        "try{{window[{}]&&window[{}]({})}}catch(e){{}}",
        crate::js_string(&glide_fn()),
        crate::js_string(&glide_fn()),
        settings
    )
}

/// Name of the function Orbit calls inside a page to hand ManyTweaks settings that changed elsewhere.
fn mt_fn() -> String {
    format!("{}m", crate::hooks::slot())
}

/// The script run at the start of every page when ManyTweaks is on.
pub fn manytweaks_script(on: bool) -> String {
    if !on {
        return String::new();
    }
    let a = read_all();
    let cache = json!({ "mt": a.get("mt").cloned().unwrap_or(Value::Null), "mt_detect": a.get("mt_detect").cloned().unwrap_or(Value::Null) });
    build_mt(&cache, crate::hooks::ORIGIN, crate::hooks::token(), crate::hooks::msg_key(), crate::hooks::slot())
}

fn build_mt(cache: &Value, hook: &str, token: &str, msgkey: &str, slot: &str) -> String {
    let mut code = String::new();
    for f in MT_FILES {
        code.push_str(
            &f.replace("root.ManyTweaksQuick = api", "__ns.q = api")
                .replace("root.ManyTweaks = api", "__ns.e = api")
                .replace("globalThis.ManyTweaksQuick", "__ns.q")
                .replace("globalThis.ManyTweaks", "__ns.e")
                .replace("globalThis.__manyTweaksLoaded", "__ns.loaded"),
        );
        code.push('\n');
    }
    MT_SHIM
        .replace("__HOOK__", &crate::js_string(hook))
        .replace("__TOKEN__", &crate::js_string(token))
        .replace("__MSGKEY__", &crate::js_string(msgkey))
        .replace("__SLOT__", &crate::js_string(slot))
        .replace("__CACHE__", &cache.to_string())
        .replace("__CODE__", &code)
}

/// Run in open tabs after a setting changed: `key` is "glide", "mt" or "mt_detect".
pub fn update_script(key: &str, val: &Value) -> String {
    if key == "glide" {
        return glide_update_script(val);
    }
    let f = crate::js_string(&mt_fn());
    format!(
        "try{{window[{f}]&&window[{f}]({},{val})}}catch(e){{}}",
        crate::js_string(key)
    )
}

fn private_ip(ip: std::net::IpAddr) -> bool {
    use std::net::IpAddr::*;
    match ip {
        V4(a) => {
            let o = a.octets();
            a.is_loopback() || a.is_private() || a.is_link_local() || a.is_unspecified() || a.is_broadcast() || a.is_multicast()
                || (o[0] == 100 && (o[1] & 0xc0) == 64) // 100.64.0.0/10, shared address space
                || o[0] == 0
        }
        V6(a) => {
            let s = a.segments();
            a.is_loopback() || a.is_unspecified() || a.is_multicast()
                || (s[0] & 0xfe00) == 0xfc00 // unique local
                || (s[0] & 0xffc0) == 0xfe80 // link local
                || a.to_ipv4_mapped().map(|v| private_ip(V4(v))).unwrap_or(false)
        }
    }
}

/// True if a picture may be fetched from this address on a page's behalf: http or https, and nowhere on the computer or its network.
pub fn public_http_url(u: &str) -> Option<url::Url> {
    use std::net::ToSocketAddrs;
    let url = url::Url::parse(u).ok()?;
    if !matches!(url.scheme(), "http" | "https") || !url.username().is_empty() || url.password().is_some() {
        return None;
    }
    let host = url.host()?;
    let port = url.port_or_known_default()?;
    match host {
        url::Host::Ipv4(a) => (!private_ip(std::net::IpAddr::V4(a))).then_some(url),
        url::Host::Ipv6(a) => (!private_ip(std::net::IpAddr::V6(a))).then_some(url),
        url::Host::Domain(d) => {
            let d = d.to_ascii_lowercase();
            if d == "localhost" || d.ends_with(".localhost") || d.ends_with(".local") || d.ends_with(".internal") || !d.contains('.') {
                return None;
            }
            let addrs: Vec<_> = (d.as_str(), port).to_socket_addrs().ok()?.collect();
            (!addrs.is_empty() && addrs.iter().all(|a| !private_ip(a.ip()))).then_some(url)
        }
    }
}

/// Downloads a picture for a page that cannot read it itself (another site, no CORS). Returns the content type and the bytes.
/// Redirects are followed by hand so that every step is checked. Runs on a worker thread.
pub fn fetch_image(url: &str, referer: &str) -> Result<(String, Vec<u8>), String> {
    use std::io::Read;
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(60))
        .redirects(0)
        .build();
    let mut cur = public_http_url(url).ok_or("that address cannot be fetched")?;
    for _ in 0..4 {
        let mut req = agent.get(cur.as_str()).set("Accept", "image/*,*/*;q=0.5");
        if let Some(r) = public_http_url(referer).filter(|r| r.scheme() == "https" || cur.scheme() == "http") {
            req = req.set("Referer", r.as_str());
        }
        match req.call() {
            Ok(resp) if resp.status() / 100 == 3 => {
                let loc = resp.header("location").ok_or("bad redirect")?;
                cur = public_http_url(cur.join(loc).map_err(|_| "bad redirect")?.as_str()).ok_or("redirected somewhere not allowed")?;
            }
            Ok(resp) => {
                let mime = resp.header("content-type").unwrap_or("image/png").split(';').next().unwrap_or("").trim().to_ascii_lowercase();
                if !(mime.starts_with("image/") || mime == "application/octet-stream") {
                    return Err("that address is not a picture".into());
                }
                let mut buf = Vec::new();
                resp.into_reader().take(MAX_PICTURE + 1).read_to_end(&mut buf).map_err(|e| e.to_string())?;
                if buf.len() as u64 > MAX_PICTURE {
                    return Err("the picture is too large".into());
                }
                return Ok((mime, buf));
            }
            Err(ureq::Error::Status(c, _)) => return Err(format!("the site answered {c}")),
            Err(e) => return Err(e.to_string().chars().take(120).collect()),
        }
    }
    Err("too many redirects".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn script_embeds_settings_and_stands_in_for_the_extension_api() {
        let js = build_glide(&json!({"theme":"neon"}), "__abcg");
        assert!(js.contains("\"theme\":\"neon\""));
        assert!(js.contains("var __glideApi="));
        // onChanged must sit inside `storage`, next to `local`, or Glide never hears about new settings
        assert!(js.contains("}},onChanged:{addListener:function(f){__ls.push(f)}}}};"), "onChanged placement");
        assert!(!js.contains("globalThis.chrome"), "extension api must not be used");
        assert!(!js.contains("globalThis.Glide"), "namespace must stay private");
        assert!(js.contains("__abcg"));
        if let Ok(p) = std::env::var("ORBIT_DUMP_GLIDE") {
            fs::write(p, &js).unwrap();
        }
    }

    #[test]
    fn set_rejects_unknown_keys_and_junk() {
        assert!(set("evil", "{}").is_none());
        assert!(set("glide", "[1]").is_none());
        assert!(set("glide", "not json").is_none());
        assert!(set("glide", &format!("{{\"a\":\"{}\"}}", "x".repeat(64 * 1024))).is_none());
        assert!(set("mt", "[]").is_none());
    }

    #[test]
    fn update_script_calls_the_slot_function() {
        let s = glide_update_script(&json!({"enabled":false}));
        assert!(s.contains("\"enabled\":false"));
    }

    #[test]
    fn manytweaks_script_has_no_global_leaks_and_runs_nothing_else() {
        let js = build_mt(&json!({"mt":{"version":1}}), "http://h", "tok", "key", "slot");
        assert!(!js.contains("globalThis.ManyTweaks"), "namespace must stay private");
        assert!(!js.contains("root.ManyTweaks"));
        assert!(!js.contains("__CODE__") && !js.contains("__CACHE__") && !js.contains("__SLOT__"));
        assert!(js.contains("var chrome = {"));
        assert!(js.contains("\"slot\"") && js.contains("\"tok\""));
        if let Ok(p) = std::env::var("ORBIT_DUMP_MT") {
            fs::write(p, &js).unwrap();
        }
    }

    #[test]
    fn picture_fetch_refuses_local_and_private_addresses() {
        for u in [
            "http://127.0.0.1/a.png", "http://localhost/a.png", "http://10.0.0.5/a.png", "http://192.168.1.1/a.png", "http://169.254.169.254/",
            "http://[::1]/a.png", "http://[fd00::1]/a.png", "http://[::ffff:127.0.0.1]/", "http://100.64.0.1/", "http://printer.local/a.png",
            "http://intranet/a.png", "ftp://example.com/a.png", "file:///etc/passwd", "https://user:pw@example.com/a.png", "javascript:alert(1)",
        ] {
            assert!(public_http_url(u).is_none(), "must refuse {u}");
        }
        assert!(public_http_url("https://93.184.216.34/a.png").is_some());
    }

    #[test]
    fn update_script_names_the_key() {
        let s = update_script("mt", &json!({"version":1}));
        assert!(s.contains("\"mt\"") && s.contains("{\"version\":1}"));
    }
}
