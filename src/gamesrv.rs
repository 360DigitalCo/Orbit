//! The games library, served from inside the browser.
//!
//! The 360 games are compiled into the program (see build.rs). A tiny HTTP
//! server on 127.0.0.1 hands them to the web view, so the games get a normal
//! web origin (local storage, ES modules and audio all work the same on every
//! platform) and never need the internet. It listens on the loopback address
//! only and answers GET and HEAD. It returns the bundled files, plus one more thing: the PDF
//! viewer's `/pdfproxy?u=ADDRESS`, which downloads a PDF for the viewer page (a page cannot read
//! another site's file itself). The browser marks requests made by the viewer page as
//! `Sec-Fetch-Site: same-origin`; anything else, such as a web page poking at this port, is refused.
//!
//! Games are shown to the user as `orbit://games/...`.

use std::{
    io::{Read, Write},
    net::{IpAddr, SocketAddr, TcpListener, TcpStream, ToSocketAddrs},
    sync::{
        atomic::{AtomicUsize, Ordering},
        OnceLock,
    },
    thread,
    time::Duration,
};

include!(concat!(env!("OUT_DIR"), "/games_table.rs"));

static ORIGIN: OnceLock<String> = OnceLock::new();
static OPEN: AtomicUsize = AtomicUsize::new(0);
const MAX_CONNECTIONS: usize = 64;

/// Starts the server on a free port. Without it, games simply do not open.
pub fn start() {
    let Ok(listener) = TcpListener::bind(("127.0.0.1", 0)) else {
        return;
    };
    let Ok(addr) = listener.local_addr() else {
        return;
    };
    let _ = ORIGIN.set(format!("http://127.0.0.1:{}", addr.port()));
    thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            if OPEN.fetch_add(1, Ordering::SeqCst) >= MAX_CONNECTIONS {
                OPEN.fetch_sub(1, Ordering::SeqCst);
                continue;
            }
            thread::spawn(move || {
                handle(stream);
                OPEN.fetch_sub(1, Ordering::SeqCst);
            });
        }
    });
}

fn at_boundary(rest: &str) -> bool {
    rest.is_empty() || rest.starts_with(['/', '?', '#'])
}

/// `orbit://games/x.html` to the address the web view really loads.
pub fn to_real(url: &str) -> Option<String> {
    let origin = ORIGIN.get()?;
    let head = url.get(.."orbit://games".len())?;
    if !head.eq_ignore_ascii_case("orbit://games") {
        return None;
    }
    let rest = &url["orbit://games".len()..];
    if !at_boundary(rest) {
        return None;
    }
    let rest = if rest.is_empty() || rest.starts_with(['?', '#']) {
        format!("/{rest}")
    } else {
        rest.to_string()
    };
    Some(format!("{origin}/games{rest}"))
}

/// The address the web view reports, back to `orbit://games/...`. Other addresses pass through.
pub fn to_display(url: &str) -> String {
    if let Some(origin) = ORIGIN.get() {
        if let Some(rest) = url.strip_prefix(origin.as_str()) {
            if let Some(rest) = rest.strip_prefix("/games") {
                if at_boundary(rest) {
                    let rest = rest.strip_prefix('/').map(|r| {
                        if r.is_empty() || r.starts_with(['?', '#']) {
                            r.to_string()
                        } else {
                            format!("/{r}")
                        }
                    });
                    return format!("orbit://games{}", rest.unwrap_or_default());
                }
            }
        }
    }
    url.to_string()
}

/// True when the PDF viewer's library was bundled (the build workflow fetches it).
pub fn has_pdf_viewer() -> bool {
    FILES
        .binary_search_by(|(k, _)| (*k).cmp("_pdfjs/pdf.min.js"))
        .is_ok()
        && FILES
            .binary_search_by(|(k, _)| (*k).cmp("_pdf/viewer.html"))
            .is_ok()
}

/// True for addresses on the public internet. The viewer's downloader never connects to this
/// computer itself, to the local network or to link-local addresses, so a link inside a page
/// cannot make Orbit probe or read anything private.
fn public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(a) => {
            let o = a.octets();
            !(a.is_loopback()
                || a.is_private()
                || a.is_link_local()
                || a.is_unspecified()
                || a.is_broadcast()
                || a.is_multicast()
                || a.is_documentation()
                || (o[0] == 100 && (o[1] & 0xc0) == 64)
                || o[0] == 0)
        }
        IpAddr::V6(a) => {
            if let Some(v4) = a.to_ipv4_mapped() {
                return public_ip(IpAddr::V4(v4));
            }
            let s = a.segments();
            !(a.is_loopback()
                || a.is_unspecified()
                || a.is_multicast()
                || (s[0] & 0xfe00) == 0xfc00
                || (s[0] & 0xffc0) == 0xfe80)
        }
    }
}

/// Looks names up itself and keeps only public answers, so the check and the connection use
/// the same addresses (a name that changes its answer in between gains nothing). Redirects
/// are resolved the same way.
struct PublicOnly;

impl ureq::Resolver for PublicOnly {
    fn resolve(&self, netloc: &str) -> std::io::Result<Vec<SocketAddr>> {
        let all: Vec<SocketAddr> = netloc.to_socket_addrs()?.filter(|a| public_ip(a.ip())).collect();
        if all.is_empty() {
            Err(std::io::Error::new(
                std::io::ErrorKind::PermissionDenied,
                "Orbit's PDF viewer only opens files from the public internet.",
            ))
        } else {
            Ok(all)
        }
    }
}

/// Downloads a PDF for the viewer. Web addresses only, at most 60 MB, 25 seconds.
fn fetch_pdf(url: &str) -> Result<Vec<u8>, String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) || url.len() > 4000 {
        return Err("Not a web address.".into());
    }
    let agent = ureq::AgentBuilder::new()
        .resolver(PublicOnly)
        .redirects(5)
        .build();
    let resp = agent
        .get(url)
        .timeout(Duration::from_secs(25))
        .set("Accept", "application/pdf,*/*")
        .call()
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    resp.into_reader()
        .take(60 * 1024 * 1024 + 1)
        .read_to_end(&mut out)
        .map_err(|e| e.to_string())?;
    if out.len() > 60 * 1024 * 1024 {
        return Err("The file is larger than 60 MB.".into());
    }
    Ok(out)
}

pub fn is_games_url(url: &str) -> bool {
    url.get(.."orbit://games".len())
        .map(|h| {
            h.eq_ignore_ascii_case("orbit://games") && at_boundary(&url["orbit://games".len()..])
        })
        .unwrap_or(false)
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            let hex = std::str::from_utf8(&b[i + 1..i + 3]).ok();
            if let Some(v) = hex.and_then(|h| u8::from_str_radix(h, 16).ok()) {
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

fn content_type(key: &str) -> &'static str {
    let ext = key.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    match ext.as_str() {
        "html" | "htm" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json",
        "txt" => "text/plain; charset=utf-8",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "ogg" => "audio/ogg",
        "wasm" => "application/wasm",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        _ => "application/octet-stream",
    }
}

/// Finds a bundled file for a request path.
fn find(path: &str) -> Option<(&'static [u8], &'static str)> {
    let p = path.trim_start_matches('/');
    let p = p.strip_prefix("games/").unwrap_or(p);
    let key = if p.is_empty() || p == "games" {
        "index.html"
    } else {
        p
    };
    if key.contains("..") {
        return None;
    }
    if let Ok(i) = FILES.binary_search_by(|(k, _)| (*k).cmp(key)) {
        return Some((FILES[i].1, content_type(key)));
    }
    // The 360 site's own scripts and styles (navigation bars, cursors, rewards, cookie notices)
    // are not part of the offline games. Answer with empty files so the pages still load.
    if key.starts_with("assets/js/") && key.ends_with(".js") {
        return Some((
            b"/* not needed offline */",
            "text/javascript; charset=utf-8",
        ));
    }
    if key.starts_with("assets/css/") && key.ends_with(".css") {
        return Some((b"", "text/css; charset=utf-8"));
    }
    None
}

fn send(s: &mut TcpStream, status: &str, ctype: &str, body: &[u8], extra: &str, head_only: bool) {
    let head = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nAccept-Ranges: bytes\r\nCache-Control: max-age=300\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n{extra}\r\n",
        body.len()
    );
    if s.write_all(head.as_bytes()).is_err() {
        return;
    }
    if !head_only {
        let _ = s.write_all(body);
    }
    let _ = s.flush();
}

/// "bytes=a-b", "bytes=a-" or "bytes=-n" against a file of `len` bytes. Returns inclusive bounds.
fn parse_range(v: &str, len: usize) -> Option<(usize, usize)> {
    let spec = v.trim().strip_prefix("bytes=")?;
    let spec = spec.split(',').next()?.trim();
    let (a, b) = spec.split_once('-')?;
    if len == 0 {
        return None;
    }
    if a.is_empty() {
        let n: usize = b.parse().ok()?;
        if n == 0 {
            return None;
        }
        return Some((len.saturating_sub(n), len - 1));
    }
    let start: usize = a.parse().ok()?;
    let end: usize = if b.is_empty() {
        len - 1
    } else {
        b.parse::<usize>().ok()?.min(len - 1)
    };
    if start > end || start >= len {
        return None;
    }
    Some((start, end))
}

fn handle(mut s: TcpStream) {
    let _ = s.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = s.set_write_timeout(Some(Duration::from_secs(30)));
    let mut buf = Vec::with_capacity(2048);
    let mut tmp = [0u8; 1024];
    loop {
        match s.read(&mut tmp) {
            Ok(0) | Err(_) => return,
            Ok(n) => {
                buf.extend_from_slice(&tmp[..n]);
                if buf.windows(4).any(|w| w == b"\r\n\r\n") || buf.len() > 16 * 1024 {
                    break;
                }
            }
        }
    }
    let text = String::from_utf8_lossy(&buf).into_owned();
    let mut lines = text.split("\r\n");
    let first = lines.next().unwrap_or("");
    let mut parts = first.split(' ');
    let method = parts.next().unwrap_or("");
    let target = parts.next().unwrap_or("/");
    let range = lines.find_map(|l| {
        let (k, v) = l.split_once(':')?;
        k.eq_ignore_ascii_case("range")
            .then(|| v.trim().to_string())
    });
    let site = text.split("\r\n").skip(1).find_map(|l| {
        let (k, v) = l.split_once(':')?;
        k.eq_ignore_ascii_case("sec-fetch-site")
            .then(|| v.trim().to_ascii_lowercase())
    });
    // Only requests addressed to 127.0.0.1 are answered. A web site that points its own name at
    // this computer (DNS rebinding) arrives with its own name in the Host header and is refused.
    let host = text.split("\r\n").skip(1).find_map(|l| {
        let (k, v) = l.split_once(':')?;
        k.eq_ignore_ascii_case("host").then(|| v.trim().to_ascii_lowercase())
    });
    let expected = ORIGIN.get().and_then(|o| o.strip_prefix("http://")).map(str::to_string);
    if host.is_none() || host != expected {
        send(&mut s, "403 Forbidden", "text/plain", b"Forbidden", "", method == "HEAD");
        return;
    }
    let head_only = method == "HEAD";
    if method != "GET" && !head_only {
        send(
            &mut s,
            "405 Method Not Allowed",
            "text/plain",
            b"",
            "Allow: GET, HEAD\r\n",
            head_only,
        );
        return;
    }
    let path = percent_decode(target.split(['?', '#']).next().unwrap_or("/"));
    if path == "/pdfproxy" {
        if site.as_deref() != Some("same-origin") {
            send(&mut s, "403 Forbidden", "text/plain", b"Forbidden", "", head_only);
            return;
        }
        let query = target.split_once('?').map(|x| x.1).unwrap_or("");
        let query = query.split('#').next().unwrap_or("");
        let u = query
            .split('&')
            .find_map(|kv| kv.strip_prefix("u="))
            .map(percent_decode)
            .unwrap_or_default();
        match fetch_pdf(&u) {
            Ok(bytes) => send(&mut s, "200 OK", "application/pdf", &bytes, "Cache-Control: no-store\r\n", head_only),
            Err(e) => send(&mut s, "502 Bad Gateway", "text/plain", e.as_bytes(), "", head_only),
        }
        return;
    }
    let Some((body, ctype)) = find(&path) else {
        send(
            &mut s,
            "404 Not Found",
            "text/plain",
            b"Not found",
            "",
            head_only,
        );
        return;
    };
    match range {
        Some(r) => match parse_range(&r, body.len()) {
            Some((a, b)) => {
                let extra = format!("Content-Range: bytes {a}-{b}/{}\r\n", body.len());
                send(
                    &mut s,
                    "206 Partial Content",
                    ctype,
                    &body[a..=b],
                    &extra,
                    head_only,
                );
            }
            None => {
                let extra = format!("Content-Range: bytes */{}\r\n", body.len());
                send(
                    &mut s,
                    "416 Range Not Satisfiable",
                    "text/plain",
                    b"",
                    &extra,
                    head_only,
                );
            }
        },
        None => send(&mut s, "200 OK", ctype, body, "", head_only),
    }
}
