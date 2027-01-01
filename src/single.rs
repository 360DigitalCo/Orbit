//! One Orbit per person: a second launch hands its link to the running window and exits.
//! The two talk over a loopback socket that only this computer can reach.

use std::io::{Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::time::Duration;

const PORT: u16 = 47361;
const EMBEDDED_PORT: u16 = 47362;
const HELLO: &str = "ORBIT1 ";

/// A random secret kept in this person's own settings folder. A second launch reads it and
/// sends it along, so another user of the same computer (or any program that cannot read
/// this folder) cannot make the running Orbit open addresses.
fn secret(create: bool) -> Option<String> {
    let dir = directories::ProjectDirs::from("app", "orbit", "Orbit")?
        .config_dir()
        .to_path_buf();
    let path = dir.join("instance.key");
    if let Ok(s) = std::fs::read_to_string(&path) {
        let s = s.trim().to_string();
        if s.len() == 32 {
            return Some(s);
        }
    }
    if !create {
        return None;
    }
    let mut b = [0u8; 16];
    getrandom::getrandom(&mut b).ok()?;
    let s: String = b.iter().map(|x| format!("{x:02x}")).collect();
    std::fs::create_dir_all(&dir).ok()?;
    std::fs::write(&path, &s).ok()?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    Some(s)
}

fn addr(embedded: bool) -> SocketAddr {
    let port = if embedded { EMBEDDED_PORT } else { PORT };
    SocketAddr::from((Ipv4Addr::LOCALHOST, port))
}

/// Tries to hand `url` (may be empty) to an Orbit that is already running.
/// Returns true when it answered, so the caller can exit.
pub fn forward(url: &str, embedded: bool) -> bool {
    let Ok(mut s) = TcpStream::connect_timeout(&addr(embedded), Duration::from_millis(300)) else {
        return false;
    };
    let _ = s.set_read_timeout(Some(Duration::from_millis(1500)));
    let _ = s.set_write_timeout(Some(Duration::from_millis(1500)));
    let Some(key) = secret(false) else {
        return false;
    };
    if s.write_all(format!("{HELLO}{key} {url}\n").as_bytes()).is_err() {
        return false;
    }
    let mut buf = [0u8; 8];
    matches!(s.read(&mut buf), Ok(n) if n >= 2 && &buf[..2] == b"ok")
}

/// Listens for later launches. `on_url` gets the link (empty when there was none).
/// If the port is taken the browser simply runs without this feature.
pub fn listen<F: Fn(String) + Send + 'static>(embedded: bool, on_url: F) {
    std::thread::spawn(move || {
        // A replaced Orbit may still hold the port for a moment, so try for a few seconds.
        let mut l = None;
        for _ in 0..20 {
            if let Ok(x) = TcpListener::bind(addr(embedded)) {
                l = Some(x);
                break;
            }
            std::thread::sleep(Duration::from_millis(250));
        }
        let Some(l) = l else { return };
        let Some(key) = secret(true) else { return };
        for s in l.incoming().flatten() {
            let mut s = s;
            let _ = s.set_read_timeout(Some(Duration::from_millis(1000)));
            let mut buf = [0u8; 2100];
            let mut n = 0;
            while n < buf.len() {
                match s.read(&mut buf[n..]) {
                    Ok(0) | Err(_) => break,
                    Ok(k) => {
                        n += k;
                        if buf[..n].contains(&b'\n') {
                            break;
                        }
                    }
                }
            }
            let line = String::from_utf8_lossy(&buf[..n]);
            let Some(rest) = line.trim_end().strip_prefix(HELLO) else { continue };
            let (sent, url) = rest.split_once(' ').unwrap_or((rest, ""));
            if sent != key {
                continue;
            }
            let url = url.trim();
            let ok = url.is_empty() || url.starts_with("https://") || url.starts_with("http://") || url.starts_with("file:///");
            if ok {
                on_url(url.to_string());
                let _ = s.write_all(b"ok\n");
            }
        }
    });
}
