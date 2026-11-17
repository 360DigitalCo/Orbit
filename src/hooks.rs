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
    collections::{hash_map::RandomState, HashMap},
    hash::{BuildHasher, Hasher},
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
static FILES: OnceLock<Mutex<HashMap<u64, PathBuf>>> = OnceLock::new();

thread_local! {
    static PARKED: RefCell<HashMap<u64, RequestAsyncResponder>> = RefCell::new(HashMap::new());
    /// Questions about filling in a saved address that are waiting for an answer: id and site.
    static ADDR_ASK: RefCell<HashMap<u64, (String, bool)>> = RefCell::new(HashMap::new());
    /// The site the person last said yes to, and when. One use only.
    static ADDR_GRANT: RefCell<Option<(String, std::time::Instant)>> = const { RefCell::new(None) };
    /// The same, for a saved payment card.
    static CARD_GRANT: RefCell<Option<(String, std::time::Instant)>> = const { RefCell::new(None) };
}

/// A second secret that never appears in any web address (unlike `token`, which does, so a page
/// can read it from its own network log). Messages from a page that cause an action carry this.
pub fn msg_key() -> &'static str {
    MSGKEY.get_or_init(|| {
        let a = RandomState::new().build_hasher().finish();
        let mut h = RandomState::new().build_hasher();
        h.write_u64(a);
        h.write_u128(
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0),
        );
        format!("{:016x}{:016x}", a, h.finish())
    })
}

/// A secret only Orbit's own injected script knows, so a page cannot ask for picked files.
pub fn token() -> &'static str {
    TOKEN.get_or_init(|| format!("{:016x}", RandomState::new().build_hasher().finish()))
}

fn files() -> &'static Mutex<HashMap<u64, PathBuf>> {
    FILES.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Remembers a file the person picked, so the page that asked can fetch it.
pub fn register_file(path: PathBuf) -> u64 {
    let id = NEXT.fetch_add(1, Ordering::SeqCst);
    if let Ok(mut f) = files().lock() {
        f.insert(id, path);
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
    notify: impl FnOnce(Dialog),
) {
    let uri = req.uri();
    let q = query(uri.query().unwrap_or(""));
    if req.method() == "OPTIONS" {
        return reply(responder, 204, "text/plain", Vec::new());
    }
    if q.get("k").map(String::as_str) != Some(token()) {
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
            let id = NEXT.fetch_add(1, Ordering::SeqCst);
            PARKED.with(|p| p.borrow_mut().insert(id, responder));
            let get = |k: &str| q.get(k).cloned().unwrap_or_default();
            let mut kind = get("kind");
            if kind == "addr" || kind == "card" {
                // Shown as an ordinary yes/no question; a yes lets this site fetch one address
                // (or one card), once.
                let card = kind == "card";
                kind = "confirm".into();
                if let Some(h) = origin_host(&req) {
                    ADDR_ASK.with(|a| a.borrow_mut().insert(id, (h, card)));
                }
            }
            notify(Dialog {
                id,
                kind,
                host: get("host"),
                message: get("msg"),
                value: get("def"),
            });
        }
        "/file" => {
            let path = q
                .get("id")
                .and_then(|i| i.parse::<u64>().ok())
                .and_then(|i| files().lock().ok().and_then(|f| f.get(&i).cloned()));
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
        "/perm" | "/perm/set" => {
            let Some(host) = origin_host(&req) else {
                return reply(
                    responder,
                    200,
                    "application/json",
                    br#"{"v":"ask"}"#.to_vec(),
                );
            };
            let key = q.get("p").cloned().unwrap_or_default();
            if uri.path() == "/perm/set" {
                crate::sites::set(&host, &key, q.get("v").map(String::as_str).unwrap_or(""));
            }
            let v = crate::sites::get(&host, &key);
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
