//! Certificates: reads the chain a site presents (for the lock-icon panel, the certificate viewer and
//! the certificate manager) and works out why a secure connection failed (for the error pages).
//!
//! The handshake is only ever used to read the certificates: nothing is sent over it, and it is
//! closed straight away. The check uses the Mozilla root list built into the program, so it is a
//! second opinion for a page that already failed to load, not a replacement for the engine's own
//! decision about a page that did load.

use std::io::Write;
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::client::WebPkiServerVerifier;
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{CertificateError, ClientConfig, ClientConnection, DigitallySignedStruct, Error as TlsError, RootCertStore, SignatureScheme};
use sha2::{Digest, Sha256};
use x509_parser::prelude::*;

/// What a handshake gave back.
pub struct Fetched {
    pub chain: Vec<Vec<u8>>,
    pub protocol: String,
    pub cipher: String,
}

/// Accepts any certificate. Only used to read the chain; the verdict is worked out separately.
#[derive(Debug)]
struct ReadOnly {
    schemes: Vec<SignatureScheme>,
}

impl ServerCertVerifier for ReadOnly {
    fn verify_server_cert(
        &self,
        _end_entity: &CertificateDer<'_>,
        _intermediates: &[CertificateDer<'_>],
        _server_name: &ServerName<'_>,
        _ocsp_response: &[u8],
        _now: UnixTime,
    ) -> Result<ServerCertVerified, TlsError> {
        Ok(ServerCertVerified::assertion())
    }
    fn verify_tls12_signature(&self, _m: &[u8], _c: &CertificateDer<'_>, _d: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, TlsError> {
        Ok(HandshakeSignatureValid::assertion())
    }
    fn verify_tls13_signature(&self, _m: &[u8], _c: &CertificateDer<'_>, _d: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, TlsError> {
        Ok(HandshakeSignatureValid::assertion())
    }
    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.schemes.clone()
    }
}

/// Connects, finishes the TLS handshake and returns the certificates the server presented.
#[allow(deprecated)]
pub fn fetch(host: &str, port: u16, timeout: Duration) -> Result<Fetched, String> {
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let schemes = provider.signature_verification_algorithms.supported_schemes();
    let cfg = ClientConfig::builder_with_provider(provider)
        .with_safe_default_protocol_versions()
        .map_err(|e| e.to_string())?
        .dangerous()
        .with_custom_certificate_verifier(Arc::new(ReadOnly { schemes }))
        .with_no_client_auth();
    let name = ServerName::try_from(host.to_string()).map_err(|_| "bad host name".to_string())?;
    let mut conn = ClientConnection::new(Arc::new(cfg), name).map_err(|e| e.to_string())?;
    let addr: SocketAddr = (host, port)
        .to_socket_addrs()
        .map_err(|e| e.to_string())?
        .next()
        .ok_or_else(|| "no address".to_string())?;
    let mut sock = TcpStream::connect_timeout(&addr, timeout).map_err(|e| e.to_string())?;
    let _ = sock.set_read_timeout(Some(timeout));
    let _ = sock.set_write_timeout(Some(timeout));
    while conn.is_handshaking() {
        conn.complete_io(&mut sock).map_err(|e| e.to_string())?;
    }
    let chain: Vec<Vec<u8>> = conn
        .peer_certificates()
        .map(|c| c.iter().map(|d| d.as_ref().to_vec()).collect())
        .unwrap_or_default();
    if chain.is_empty() {
        return Err("the server sent no certificate".into());
    }
    let protocol = conn.protocol_version().map(|v| format!("{v:?}")).unwrap_or_default();
    let cipher = conn
        .negotiated_cipher_suite()
        .map(|s| format!("{:?}", s.suite()))
        .unwrap_or_default();
    conn.send_close_notify();
    let _ = conn.write_tls(&mut sock);
    let _ = sock.flush();
    Ok(Fetched { chain, protocol: pretty_protocol(&protocol), cipher: pretty_cipher(&cipher) })
}

fn pretty_protocol(p: &str) -> String {
    match p {
        "TLSv1_3" => "TLS 1.3".into(),
        "TLSv1_2" => "TLS 1.2".into(),
        other => other.replace('_', ".").replace("TLSv", "TLS "),
    }
}

fn pretty_cipher(c: &str) -> String {
    c.trim_start_matches("TLS13_").trim_start_matches("TLS_").replace('_', " ")
}

/// Why the chain would not be trusted. None if it would be.
/// The code is the last part of the error page's kind (`cert_<code>`).
#[allow(deprecated)]
pub fn problem(host: &str, chain: &[Vec<u8>]) -> Option<(&'static str, String)> {
    let first = chain.first()?;
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let roots = RootCertStore { roots: webpki_roots::TLS_SERVER_ROOTS.to_vec() };
    let verifier = match WebPkiServerVerifier::builder_with_provider(Arc::new(roots), provider).build() {
        Ok(v) => v,
        Err(_) => return None,
    };
    let name = ServerName::try_from(host.to_string()).ok()?;
    let end = CertificateDer::from(first.clone());
    let rest: Vec<CertificateDer<'static>> = chain.iter().skip(1).map(|c| CertificateDer::from(c.clone())).collect();
    match verifier.verify_server_cert(&end, &rest, &name, &[], UnixTime::now()) {
        Ok(_) => None,
        Err(TlsError::InvalidCertificate(e)) => Some(match e {
            CertificateError::Expired | CertificateError::ExpiredContext { .. } => ("expired", "The certificate has expired.".to_string()),
            CertificateError::NotValidYet | CertificateError::NotValidYetContext { .. } => {
                ("notyet", "The certificate is not valid yet. Check that your computer's date and time are right.".to_string())
            }
            CertificateError::NotValidForName | CertificateError::NotValidForNameContext { .. } => {
                ("name", "The certificate was issued for a different site name.".to_string())
            }
            CertificateError::UnknownIssuer => {
                if is_self_signed(chain) {
                    ("selfsigned", "The certificate is self-signed: nobody else vouches for it.".to_string())
                } else {
                    ("untrusted", "The certificate was issued by an authority Orbit does not recognise.".to_string())
                }
            }
            CertificateError::Revoked => ("revoked", "The certificate was revoked by its issuer.".to_string()),
            // A self-signed certificate that also claims to be a CA is refused for a different reason.
            _ if is_self_signed(chain) => ("selfsigned", "The certificate is self-signed: nobody else vouches for it.".to_string()),
            other => ("invalid", format!("The certificate is not valid ({other:?}).")),
        }),
        Err(other) => Some(("invalid", format!("The secure connection could not be verified ({other})."))),
    }
}

fn is_self_signed(chain: &[Vec<u8>]) -> bool {
    chain.len() == 1
        && parse_x509_certificate(&chain[0])
            .map(|(_, c)| c.subject().as_raw() == c.issuer().as_raw())
            .unwrap_or(false)
}

/// What the error-page check found.
#[allow(dead_code)] // the explanations are kept for callers that want to show them
pub enum Check {
    Fine,
    /// The certificate has a problem: code, explanation.
    Bad(&'static str, String),
    /// The handshake itself failed (old protocol, closed connection and so on).
    Broken(String),
}

/// Reads the certificate of an https address, remembers it for the viewer, and says what is wrong with it.
pub fn check(host: &str, port: u16) -> Check {
    match fetch(host, port, Duration::from_secs(5)) {
        Ok(f) => {
            let bad = problem(host, &f.chain);
            remember(host, port, &f, bad.as_ref().map(|b| (b.0, b.1.as_str())));
            match bad {
                Some((code, msg)) => Check::Bad(code, msg),
                None => Check::Fine,
            }
        }
        Err(e) => Check::Broken(e),
    }
}

fn hex(bytes: &[u8], sep: &str) -> String {
    bytes.iter().map(|b| format!("{b:02X}")).collect::<Vec<_>>().join(sep)
}

fn sig_name(oid: &str) -> String {
    match oid {
        "1.2.840.113549.1.1.5" => "SHA-1 with RSA".into(),
        "1.2.840.113549.1.1.11" => "SHA-256 with RSA".into(),
        "1.2.840.113549.1.1.12" => "SHA-384 with RSA".into(),
        "1.2.840.113549.1.1.13" => "SHA-512 with RSA".into(),
        "1.2.840.113549.1.1.10" => "RSA-PSS".into(),
        "1.2.840.10045.4.3.2" => "ECDSA with SHA-256".into(),
        "1.2.840.10045.4.3.3" => "ECDSA with SHA-384".into(),
        "1.2.840.10045.4.3.4" => "ECDSA with SHA-512".into(),
        "1.3.101.112" => "Ed25519".into(),
        other => other.to_string(),
    }
}

/// One certificate as the viewer shows it.
pub fn describe(der: &[u8]) -> serde_json::Value {
    let sha = Sha256::digest(der);
    let mut v = serde_json::json!({ "sha256": hex(&sha, ":"), "size": der.len() });
    let Ok((_, c)) = parse_x509_certificate(der) else {
        v["error"] = serde_json::json!("This certificate could not be read.");
        return v;
    };
    let cn = |n: &X509Name| n.iter_common_name().next().and_then(|a| a.as_str().ok()).unwrap_or("").to_string();
    let org = |n: &X509Name| n.iter_organization().next().and_then(|a| a.as_str().ok()).unwrap_or("").to_string();
    let mut sans: Vec<String> = Vec::new();
    if let Ok(Some(ext)) = c.subject_alternative_name() {
        for g in &ext.value.general_names {
            match g {
                GeneralName::DNSName(s) => sans.push((*s).to_string()),
                GeneralName::IPAddress(b) if b.len() == 4 => sans.push(format!("{}.{}.{}.{}", b[0], b[1], b[2], b[3])),
                _ => {}
            }
        }
    }
    let key = match c.public_key().parsed() {
        Ok(x509_parser::public_key::PublicKey::RSA(r)) => format!("RSA, {} bits", r.key_size()),
        Ok(x509_parser::public_key::PublicKey::EC(e)) => format!("Elliptic curve, {} bits", e.key_size()),
        _ => c.public_key().algorithm.algorithm.to_string(),
    };
    v["subject"] = serde_json::json!(c.subject().to_string());
    v["subject_cn"] = serde_json::json!(cn(c.subject()));
    v["subject_org"] = serde_json::json!(org(c.subject()));
    v["issuer"] = serde_json::json!(c.issuer().to_string());
    v["issuer_cn"] = serde_json::json!(cn(c.issuer()));
    v["issuer_org"] = serde_json::json!(org(c.issuer()));
    v["not_before"] = serde_json::json!(c.validity().not_before.timestamp());
    v["not_after"] = serde_json::json!(c.validity().not_after.timestamp());
    v["serial"] = serde_json::json!(c.raw_serial_as_string());
    v["version"] = serde_json::json!(c.version().0 + 1);
    v["sig"] = serde_json::json!(sig_name(&c.signature_algorithm.algorithm.to_id_string()));
    v["key"] = serde_json::json!(key);
    v["sans"] = serde_json::json!(sans);
    v["ca"] = serde_json::json!(c.is_ca());
    v["self_signed"] = serde_json::json!(c.subject().as_raw() == c.issuer().as_raw());
    v
}

/// The certificate as a PEM file.
pub fn pem(der: &[u8]) -> String {
    use base64::Engine;
    let b = base64::engine::general_purpose::STANDARD.encode(der);
    let mut out = String::from("-----BEGIN CERTIFICATE-----\n");
    for line in b.as_bytes().chunks(64) {
        out.push_str(std::str::from_utf8(line).unwrap_or(""));
        out.push('\n');
    }
    out.push_str("-----END CERTIFICATE-----\n");
    out
}

struct Seen {
    host: String,
    port: u16,
    at: i64,
    protocol: String,
    cipher: String,
    chain: Vec<Vec<u8>>,
    code: String,
    message: String,
}

fn seen() -> &'static Mutex<Vec<Seen>> {
    static S: OnceLock<Mutex<Vec<Seen>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(Vec::new()))
}

fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

/// Keeps the newest certificate per site for this run only: nothing is written to disk, so the
/// list can't reveal where you have been after Orbit closes.
pub fn remember(host: &str, port: u16, f: &Fetched, bad: Option<(&str, &str)>) {
    let Ok(mut s) = seen().lock() else { return };
    s.retain(|e| !(e.host == host && e.port == port));
    s.insert(
        0,
        Seen {
            host: host.to_string(),
            port,
            at: now(),
            protocol: f.protocol.clone(),
            cipher: f.cipher.clone(),
            chain: f.chain.clone(),
            code: bad.map(|b| b.0.to_string()).unwrap_or_else(|| "ok".into()),
            message: bad.map(|b| b.1.to_string()).unwrap_or_default(),
        },
    );
    s.truncate(80);
}

pub fn forget_all() {
    if let Ok(mut s) = seen().lock() {
        s.clear();
    }
}

fn entry_json(e: &Seen, full: bool) -> serde_json::Value {
    let chain: Vec<serde_json::Value> = e.chain.iter().map(|c| describe(c)).collect();
    let first = chain.first().cloned().unwrap_or(serde_json::Value::Null);
    let mut v = serde_json::json!({
        "host": e.host, "port": e.port, "seen": e.at, "protocol": e.protocol, "cipher": e.cipher,
        "status": e.code, "message": e.message,
        "subject_cn": first["subject_cn"], "issuer_cn": first["issuer_cn"], "issuer_org": first["issuer_org"],
        "not_before": first["not_before"], "not_after": first["not_after"], "sha256": first["sha256"],
    });
    if full {
        v["chain"] = serde_json::json!(chain);
    }
    v
}

/// Everything remembered, newest first, without the full chains.
pub fn list_json() -> serde_json::Value {
    let s = match seen().lock() {
        Ok(s) => s,
        Err(_) => return serde_json::json!([]),
    };
    serde_json::Value::Array(s.iter().map(|e| entry_json(e, false)).collect())
}

/// One site's certificate with its whole chain.
pub fn detail_json(host: &str) -> serde_json::Value {
    let s = match seen().lock() {
        Ok(s) => s,
        Err(_) => return serde_json::Value::Null,
    };
    s.iter().find(|e| e.host == host).map(|e| entry_json(e, true)).unwrap_or(serde_json::Value::Null)
}

/// The PEM of one certificate in a site's chain.
pub fn pem_of(host: &str, index: usize) -> Option<String> {
    let s = seen().lock().ok()?;
    let e = s.iter().find(|e| e.host == host)?;
    e.chain.get(index).map(|c| pem(c))
}

#[cfg(test)]
mod tests {
    use super::*;

    // A self-signed certificate for "test.orbit.invalid", made with openssl for these tests.
    const TEST_PEM: &str = include_str!("testdata/selfsigned.pem");

    fn der() -> Vec<u8> {
        use base64::Engine;
        let body: String = TEST_PEM.lines().filter(|l| !l.starts_with("-----")).collect();
        base64::engine::general_purpose::STANDARD.decode(body).unwrap()
    }

    #[test]
    fn describes_a_certificate() {
        let v = describe(&der());
        assert_eq!(v["subject_cn"], "test.orbit.invalid");
        assert_eq!(v["issuer_cn"], "test.orbit.invalid");
        assert_eq!(v["self_signed"], true);
        assert!(v["sans"].as_array().unwrap().iter().any(|s| s == "test.orbit.invalid"));
        assert!(v["sha256"].as_str().unwrap().len() == 95);
        assert!(v["not_after"].as_i64().unwrap() > v["not_before"].as_i64().unwrap());
        assert!(v["key"].as_str().unwrap().contains("bits"));
    }

    #[test]
    fn self_signed_is_named() {
        let p = problem("test.orbit.invalid", &[der()]);
        assert_eq!(p.map(|p| p.0), Some("selfsigned"));
    }

    #[test]
    fn pem_round_trips() {
        let d = der();
        let p = pem(&d);
        assert!(p.starts_with("-----BEGIN CERTIFICATE-----\n"));
        assert!(p.trim_end().ends_with("-----END CERTIFICATE-----"));
        let body: String = p.lines().filter(|l| !l.starts_with("-----")).collect();
        use base64::Engine;
        assert_eq!(base64::engine::general_purpose::STANDARD.decode(body).unwrap(), d);
    }

    #[test]
    fn remembers_per_site_and_forgets() {
        forget_all();
        let f = Fetched { chain: vec![der()], protocol: "TLS 1.3".into(), cipher: "AES 128 GCM SHA256".into() };
        remember("a.example", 443, &f, None);
        remember("b.example", 443, &f, Some(("expired", "x")));
        remember("a.example", 443, &f, None);
        assert_eq!(list_json().as_array().unwrap().len(), 2);
        assert_eq!(detail_json("b.example")["status"], "expired");
        assert!(pem_of("a.example", 0).is_some() && pem_of("a.example", 3).is_none());
        forget_all();
        assert!(list_json().as_array().unwrap().is_empty());
    }

    #[test]
    fn a_whole_handshake_against_a_local_server_is_not_needed_for_bad_input() {
        assert!(fetch("not a host", 1, Duration::from_millis(200)).is_err());
    }

    /// A real handshake against `openssl s_server` on this machine (skipped where openssl is missing).
    #[test]
    fn reads_the_chain_from_a_live_server() {
        use std::process::{Command, Stdio};
        let dir = std::env::temp_dir().join(format!("orbit-certs-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let (crt, key) = (dir.join("c.pem"), dir.join("k.pem"));
        let made = Command::new("openssl")
            .args(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "30", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"])
            .arg("-keyout").arg(&key).arg("-out").arg(&crt)
            .stdout(Stdio::null()).stderr(Stdio::null()).status();
        if !matches!(made, Ok(s) if s.success()) {
            return;
        }
        let port = {
            let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            l.local_addr().unwrap().port()
        };
        let mut srv = Command::new("openssl")
            .args(["s_server", "-quiet", "-www", "-accept", &port.to_string()])
            .arg("-cert").arg(&crt).arg("-key").arg(&key)
            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null())
            .spawn().unwrap();
        std::thread::sleep(Duration::from_millis(700));
        let got = fetch("localhost", port, Duration::from_secs(3));
        let verdict = check("localhost", port);
        let _ = srv.kill();
        let _ = std::fs::remove_dir_all(&dir);
        let f = got.expect("handshake");
        assert_eq!(f.chain.len(), 1);
        assert!(f.protocol.starts_with("TLS 1."));
        assert_eq!(describe(&f.chain[0])["subject_cn"], "localhost");
        assert!(matches!(verdict, Check::Bad("selfsigned", _)));
        assert_eq!(detail_json("localhost")["status"], "selfsigned");
    }
}
