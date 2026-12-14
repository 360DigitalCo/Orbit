//! Hooks that let Orbit draw pop-ups and file pickers itself instead of the system doing it.
//!
//! Pages reach Orbit through a custom web address (`orbit-hook`), which never touches the
//! network. `alert`, `confirm` and `prompt` are replaced by a script that makes a blocking
//! request to it; the answer arrives once the person has used Orbit's own dialog. A file input
//! asks the same way for Orbit's picker, then fetches the chosen files from the same address.
//!
//! Everything here runs on the main thread, next to the window code.

use std::{
    cell::RefCell,
    collections::HashMap,
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex, OnceLock,
    },
};

use wry::{
    http::{header, Request, Response},
    RequestAsyncResponder,
};

/// Where pages find the hook. Windows serves custom schemes from a `.localhost` host.
pub const ORIGIN: &str = if cfg!(windows) {
    "http://orbit-hook.localhost"
} else {
    "orbit-hook://localhost"
};

const MAX_PARKED: usize = 8;
const MAX_FILE: u64 = 256 * 1024 * 1024;

pub struct Dialog {
    pub id: u64,
    pub kind: String,
    pub host: String,
    pub message: String,
    pub value: String,
}

static NEXT: AtomicU64 = AtomicU64::new(1);
static TOKEN: OnceLock<String> = OnceLock::new();
static MSGKEY: OnceLock<String> = OnceLock::new();
static SLOT: OnceLock<String> = OnceLock::new();
static FILES: OnceLock<Mutex<HashMap<String, PathBuf>>> = OnceLock::new();
const MAX_FILES: usize = 256;

/// `n` random bytes from the system's secure generator, as hex. If the system cannot provide
/// any, the program stops rather than carry on with a guessable secret.
fn random_hex(n: usize) -> String {
    let mut b = vec![0u8; n];
    getrandom::getrandom(&mut b).expect("the system has no secure random source");
    b.iter().map(|x| format!("{x:02x}")).collect()
}

thread_local! {
    static PARKED: RefCell<HashMap<u64, RequestAsyncResponder>> = RefCell::new(HashMap::new());
    /// Questions about filling in a saved address that are waiting for an answer: id and site.
    static ADDR_ASK: RefCell<HashMap<u64, (String, bool)>> = RefCell::new(HashMap::new());
    /// The site the person last said yes to, and when. One use only.
    static ADDR_GRANT: RefCell<Option<(String, std::time::Instant)>> = const { RefCell::new(None) };
    /// The same, for a saved payment card.
    static CARD_GRANT: RefCell<Option<(String, std::time::Instant)>> = const { RefCell::new(None) };
    /// Questions about a site permission that are waiting for an answer: id, site and permission.
    static PERM_ASK: RefCell<HashMap<u64, (String, String)>> = RefCell::new(HashMap::new());
}

/// The permissions a page may ask about, and how they read in the question.
const PERM_TEXT: [(&str, &str); 5] = [
    ("camera", "use your camera"),
    ("microphone", "use your microphone"),
    ("location", "know your location"),
    ("notifications", "show notifications"),
    ("clipboard", "read what you copied"),
];

/// A second secret that never appears in any web address (unlike `token`, which does, so a page
/// can read it from its own network log). Messages from a page that cause an action carry this.
pub fn msg_key() -> &'static str {
    MSGKEY.get_or_init(|| random_hex(24))
}

/// A third random value, used only to name the functions Orbit calls inside a page. Unlike
/// `token` it can be seen by a page that lists its own global names, so it opens nothing.
pub fn slot() -> &'static str {
    SLOT.get_or_init(|| random_hex(8))
}

/// A secret only Orbit's own injected script knows, so a page cannot ask for picked files.
pub fn token() -> &'static str {
    TOKEN.get_or_init(|| random_hex(24))
}

fn files() -> &'static Mutex<HashMap<String, PathBuf>> {
    FILES.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Remembers a file the person picked, so the page that asked can fetch it.
pub fn register_file(path: PathBuf) -> String {
    let id = random_hex(16);
    if let Ok(mut f) = files().lock() {
        if f.len() >= MAX_FILES {
            f.clear();
        }
        f.insert(id.clone(), path);
    }
    id
}

fn decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// The site a hook request came from, as the engine reports it (empty or opaque origins give none).
fn origin_host(req: &Request<Vec<u8>>) -> Option<String> {
    let o = req.headers().get(header::ORIGIN)?.to_str().ok()?;
    let h = url::Url::parse(o).ok()?.host_str()?.to_string();
    if h.is_empty() || (h.ends_with(".localhost") && h.starts_with("orbit")) {
        None
    } else {
        Some(h)
    }
}

fn query(q: &str) -> HashMap<String, String> {
    q.split('&')
        .filter_map(|p| p.split_once('='))
        .map(|(k, v)| (decode(k), decode(v)))
        .collect()
}

fn reply(r: RequestAsyncResponder, status: u16, ctype: &str, body: Vec<u8>) {
    let resp = Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, ctype)
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "*")
        .header("Access-Control-Allow-Private-Network", "true")
        .header(header::CACHE_CONTROL, "no-store")
        .body(body);
    if let Ok(resp) = resp {
        r.respond(resp);
    }
}

fn mime(name: &str) -> &'static str {
    let ext = name.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "pdf" => "application/pdf",
        "txt" | "md" => "text/plain",
        "csv" => "text/csv",
        "json" => "application/json",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "zip" => "application/zip",
        _ => "application/octet-stream",
    }
}

/// Answers a request made to the hook address. `notify` is called when a dialog has to be shown.
pub fn handle(
    req: Request<Vec<u8>>,
    responder: RequestAsyncResponder,
    arm: impl Fn(&str),
    notify: impl FnOnce(Dialog),
) {
    let uri = req.uri();
    let q = query(uri.query().unwrap_or(""));
    if req.method() == "OPTIONS" {
        return reply(responder, 204, "text/plain", Vec::new());
    }
    // The secret travels in a header, which a page cannot read back from its own request log.
    // The filter-list scripts (which run before any page script) still pass it in the address.
    let sent = req
        .headers()
        .get("x-orbit-k")
        .and_then(|v| v.to_str().ok())
        .or_else(|| {
            if uri.path().starts_with("/ubo/") {
                q.get("k").map(String::as_str)
            } else {
                None
            }
        });
    if sent != Some(token()) {
        return reply(responder, 403, "text/plain", b"no".to_vec());
    }
    match uri.path() {
        "/dialog" => {
            let busy = PARKED.with(|p| p.borrow().len() >= MAX_PARKED);
            if busy {
                return reply(
                    responder,
                    200,
                    "application/json",
                    br#"{"ok":false,"text":""}"#.to_vec(),
                );
            }
            let get = |k: &str| q.get(k).cloned().unwrap_or_default();
            let mut kind = get("kind");
            // The site named in the box is the one the engine says the request came from, never
            // what the page claims. Internal pages have no such site.
            let host = origin_host(&req).unwrap_or_default();
            let mut message = get("msg");
            let mut perm: Option<(String, String)> = None;
            if kind == "perm" {
                let key = get("def");
                let text = PERM_TEXT.iter().find(|(k, _)| *k == key).map(|(_, t)| *t);
                let Some(text) = text.filter(|_| !host.is_empty()) else {
                    return reply(
                        responder,
                        200,
                        "application/json",
                        br#"{"ok":false,"text":""}"#.to_vec(),
                    );
                };
                // The words come from here, not from the page.
                message = format!(
                    "{host} wants to {text}.\n\nOK allows it and remembers. Cancel says no this time. Change it any time at orbit://permissions."
                );
                kind = "confirm".into();
                perm = Some((host.clone(), key));
            }
            let id = NEXT.fetch_add(1, Ordering::SeqCst);
            PARKED.with(|p| p.borrow_mut().insert(id, responder));
            if let Some(p) = perm {
                PERM_ASK.with(|a| a.borrow_mut().insert(id, p));
            }
            if kind == "addr" || kind == "card" {
                // Shown as an ordinary yes/no question; a yes lets this site fetch one address
                // (or one card), once.
                let card = kind == "card";
                kind = "confirm".into();
                if !host.is_empty() {
                    ADDR_ASK.with(|a| a.borrow_mut().insert(id, (host.clone(), card)));
                }
            }
            notify(Dialog {
                id,
                kind,
                host,
                message,
                value: get("def"),
            });
        }
        // ManyTweaks (see tweaks.rs): the newest settings at the start of a page, and pictures from other sites.
        "/mt/get" => {
            let a = crate::tweaks::all();
            let body = serde_json::json!({ "mt": a["mt"], "mt_detect": a["mt_detect"] }).to_string();
            reply(responder, 200, "application/json", body.into_bytes())
        }
        "/mt/fetch" => {
            let url = q.get("u").cloned().unwrap_or_default();
            let referer = q.get("r").cloned().unwrap_or_default();
            // The download can take a while, so it runs on its own thread and answers when done.
            std::thread::spawn(move || match crate::tweaks::fetch_image(&url, &referer) {
                Ok((mime, bytes)) => reply(responder, 200, &mime, bytes),
                Err(e) => reply(responder, 502, "text/plain", e.into_bytes()),
            });
        }
        "/file" => {
            let path = q
                .get("id")
                .and_then(|i| files().lock().ok().and_then(|f| f.get(i.as_str()).cloned()));
            let Some(path) = path else {
                return reply(responder, 404, "text/plain", b"gone".to_vec());
            };
            let ok = std::fs::metadata(&path)
                .map(|m| m.is_file() && m.len() <= MAX_FILE)
                .unwrap_or(false);
            match ok.then(|| std::fs::read(&path).ok()).flatten() {
                Some(bytes) => {
                    let name = path.file_name().map(|n| n.to_string_lossy().into_owned());
                    reply(responder, 200, mime(&name.unwrap_or_default()), bytes)
                }
                None => reply(responder, 404, "text/plain", b"unreadable".to_vec()),
            }
        }
        // A site can ask what it is allowed to do, never change it: a yes is recorded only when
        // the person clicks OK in Orbit's own question (see `resolve`). When the answer is "allow"
        // for this site, the engine is told to let the request through for the next few seconds.
        "/perm" => {
            let Some(host) = origin_host(&req) else {
                return reply(
                    responder,
                    200,
                    "application/json",
                    br#"{"v":"ask"}"#.to_vec(),
                );
            };
            let key = q.get("p").cloned().unwrap_or_default();
            let v = crate::sites::get(&host, &key);
            if v == "allow" {
                arm(&key);
            }
            reply(
                responder,
                200,
                "application/json",
                format!("{{\"v\":\"{v}\"}}").into_bytes(),
            )
        }
        // Saved logins are only ever offered to the page's own address (taken from the request
        // itself, not from anything the page says), and only while the vault is unlocked.
        "/pw/find" => {
            let host = origin_host(&req).unwrap_or_default();
            let list: Vec<serde_json::Value> = crate::vault::for_host(&host)
                .into_iter()
                .take(5)
                .map(|e| serde_json::json!({ "user": e.user, "pass": e.pass }))
                .collect();
            reply(
                responder,
                200,
                "application/json",
                serde_json::json!(list).to_string().into_bytes(),
            )
        }
        "/pw/can" => {
            let host = origin_host(&req).unwrap_or_default();
            let get = |k: &str| q.get(k).cloned().unwrap_or_default();
            let s = crate::vault::compare(&host, &get("u"), &get("p"))
                .map(i32::from)
                .unwrap_or(-1);
            reply(
                responder,
                200,
                "application/json",
                format!("{{\"s\":{s}}}").into_bytes(),
            )
        }
        "/pw/save" => {
            let host = origin_host(&req).unwrap_or_default();
            let get = |k: &str| q.get(k).cloned().unwrap_or_default();
            let ok = crate::vault::put(&host, &get("u"), &get("p"));
            reply(
                responder,
                200,
                "application/json",
                format!("{{\"ok\":{ok}}}").into_bytes(),
            )
        }
        "/addr/nick" => {
            let n = crate::addr::nicks();
            reply(
                responder,
                200,
                "application/json",
                serde_json::json!(n).to_string().into_bytes(),
            )
        }
        "/addr/get" => {
            let host = origin_host(&req).unwrap_or_default();
            let granted = ADDR_GRANT.with(|g| {
                let mut g = g.borrow_mut();
                let ok = matches!(&*g, Some((h, t)) if *h == host && t.elapsed().as_secs() < 20);
                *g = None;
                ok
            });
            let i = q
                .get("i")
                .and_then(|i| i.parse::<usize>().ok())
                .unwrap_or(0);
            let body = match granted.then(|| crate::addr::get(i)).flatten() {
                Some(a) => serde_json::to_string(&a).unwrap_or_else(|_| "null".into()),
                None => "null".into(),
            };
            reply(responder, 200, "application/json", body.into_bytes())
        }
        "/card/nick" => {
            let n = crate::cards::labels();
            reply(
                responder,
                200,
                "application/json",
                serde_json::json!(n).to_string().into_bytes(),
            )
        }
        "/card/get" => {
            let host = origin_host(&req).unwrap_or_default();
            let granted = CARD_GRANT.with(|g| {
                let mut g = g.borrow_mut();
                let ok = matches!(&*g, Some((h, t)) if *h == host && t.elapsed().as_secs() < 20);
                *g = None;
                ok
            });
            let i = q
                .get("i")
                .and_then(|i| i.parse::<usize>().ok())
                .unwrap_or(0);
            let body = match granted.then(|| crate::cards::get(i)).flatten() {
                Some(c) => serde_json::json!({
                    "name": c.name, "number": c.number, "month": c.month, "year": c.year
                })
                .to_string(),
                None => "null".into(),
            };
            reply(responder, 200, "application/json", body.into_bytes())
        }
        "/ubo/start" => {
            let host = q.get("h").cloned().unwrap_or_default();
            reply(
                responder,
                200,
                "application/json",
                crate::ublock::start_json(&host).into_bytes(),
            )
        }
        "/ubo/check" => {
            let get = |k: &str| q.get(k).cloned().unwrap_or_default();
            let rtype = get("t").parse::<u32>().unwrap_or(0);
            let blocked = crate::ublock::is_blocked(&get("u"), &get("h"), rtype);
            reply(
                responder,
                200,
                "text/plain",
                if blocked {
                    b"1".to_vec()
                } else {
                    b"0".to_vec()
                },
            )
        }
        _ => reply(responder, 404, "text/plain", b"no".to_vec()),
    }
}

/// Sends the person's answer back to the page that is waiting on it.
pub fn resolve(id: u64, ok: bool, text: &str) {
    if let Some((host, key)) = PERM_ASK.with(|a| a.borrow_mut().remove(&id)) {
        if ok {
            crate::sites::set(&host, &key, "allow");
        }
    }
    if let Some((host, card)) = ADDR_ASK.with(|a| a.borrow_mut().remove(&id)) {
        if ok {
            let slot = if card { &CARD_GRANT } else { &ADDR_GRANT };
            slot.with(|g| *g.borrow_mut() = Some((host, std::time::Instant::now())));
        }
    }
    let r = PARKED.with(|p| p.borrow_mut().remove(&id));
    if let Some(r) = r {
        let body = serde_json::json!({ "ok": ok, "text": text }).to_string();
        reply(r, 200, "application/json", body.into_bytes());
    }
}
