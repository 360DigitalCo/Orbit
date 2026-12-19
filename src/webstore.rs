//! Installing extensions from the Chrome Web Store.
//!
//! Orbit asks Google's update server for the extension's CRX3 package, checks it, unpacks it
//! and hands it to WebView2 through the same extensions folder the bundled extensions use
//! (see extensions.rs). Nothing is contacted until the person asks to install, check or
//! update something on the Extensions page.
//!
//! What is checked before anything is unpacked:
//! - the header is a Cr24 version 3 file and its protobuf header is well formed;
//! - the signed header names a 16 byte crx_id, and one of the signer keys in the file hashes
//!   (SHA-256, first 16 bytes) to exactly that crx_id;
//! - that key's signature over the archive is valid (RSA PKCS#1 v1.5 or ECDSA P-256, both with
//!   SHA-256, exactly as Chrome defines it). Without this the ID check would prove nothing,
//!   because anybody can copy a public key into their own file;
//! - the ID that key maps to (each nibble written as a letter from a to p) is the ID that was
//!   asked for.
//! This proves the package belongs to the developer key that owns that ID, and that it was not
//! changed afterwards. It does not prove that Google served it: Chrome also checks a Google
//! signature with a key built into Chrome, and Orbit does not carry that key. The download is
//! over HTTPS from Google's own servers.
//!
//! Layout. The version tree lives in `<profile>/extensions-store/<id>/<version>/`. It cannot
//! live inside `<profile>/extensions/`, because wry hands *every* entry of that folder to
//! WebView2 as an extension root and fails the web view if one has no manifest. At start,
//! `materialize` copies the active version of every switched-on extension into
//! `extensions/<id>/` (and leaves an empty stub for switched-off or removed ones, because
//! WebView2 remembers extensions and a deleted folder does not switch one off).
//! The list of installed extensions is `<profile>/webstore.json`.

use std::{
    collections::HashSet,
    fs,
    io::{Cursor, Read, Write},
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
    time::Duration,
};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// Used only when Google's version service cannot be reached. The update server only needs a
/// believable, recent number here.
const FALLBACK_CHROME: &str = "140.0.7339.208";
pub(crate) const MAX_CRX: u64 = 256 * 1024 * 1024;
const MAX_UNPACKED: u64 = 768 * 1024 * 1024;
const MAX_FILES: usize = 20_000;
const MAX_HEADER: usize = 1024 * 1024;

pub(crate) static LOCK: Mutex<()> = Mutex::new(());
static CHROME: OnceLock<String> = OnceLock::new();

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct Installed {
    pub id: String,
    pub name: String,
    pub description: String,
    pub version: String,
    pub manifest_version: u32,
    pub enabled: bool,
    pub permissions: Vec<String>,
    pub host_permissions: Vec<String>,
    pub installed_at: u64,
    pub updated_at: u64,
    /// Removed by the person. Kept so the next start can leave an empty stub in its folder.
    pub removed: bool,
    /// "chrome" (Chrome Web Store) or "firefox" (Firefox Add-ons). Empty in older records means chrome.
    pub source: String,
    /// What Orbit changed or dropped to make a Firefox add-on run in Chromium.
    pub warnings: Vec<String>,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct State {
    extensions: Vec<Installed>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct UpdateInfo {
    pub id: String,
    pub name: String,
    pub current: String,
    pub latest: String,
}

/* ───────────────────────── Chrome version and addresses ───────────────────────── */

pub(crate) fn agent(ua_version: &str) -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(10))
        .timeout(Duration::from_secs(120))
        .redirects(5)
        .https_only(true)
        .user_agent(&format!(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{ua_version} Safari/537.36"
        ))
        .build()
}

fn history_platform() -> &'static str {
    match (std::env::consts::OS, std::env::consts::ARCH) {
        ("windows", "aarch64") => "win_arm64",
        ("windows", "x86") => "win",
        ("windows", _) => "win64",
        ("macos", "aarch64") => "mac_arm64",
        ("macos", _) => "mac",
        _ => "linux",
    }
}

/// (os, arch, os_arch, nacl_arch) the way Chrome writes them in update requests.
fn update_platform() -> (&'static str, &'static str, &'static str, &'static str) {
    let os = match std::env::consts::OS {
        "windows" => "win",
        "macos" => "mac",
        _ => "linux",
    };
    match std::env::consts::ARCH {
        "aarch64" => (os, "arm64", "arm64", "arm"),
        "x86" => (os, "x86", "x86", "x86-32"),
        _ => (os, "x64", "x86_64", "x86-64"),
    }
}

fn plausible_version(v: &str) -> bool {
    let parts: Vec<&str> = v.split('.').collect();
    parts.len() == 4 && parts.iter().all(|p| !p.is_empty() && p.len() <= 6 && p.bytes().all(|b| b.is_ascii_digit()))
}

/// Pulls `versions[0].version` out of the version history answer.
fn parse_chrome_version(body: &str) -> Option<String> {
    let v: serde_json::Value = serde_json::from_str(body).ok()?;
    let s = v.get("versions")?.get(0)?.get("version")?.as_str()?.to_string();
    plausible_version(&s).then_some(s)
}

/// The newest stable Chrome for this platform, asked of Google once per run. Google's update
/// server answers "204 No Content" to a Chrome version it considers too old, so a live number
/// matters; the fallback is only for when the version service cannot be reached.
pub fn chrome_version() -> String {
    CHROME
        .get_or_init(|| {
            let url = format!(
                "https://versionhistory.googleapis.com/v1/chrome/platforms/{}/channels/stable/versions?pageSize=1&orderBy=version%20desc",
                history_platform()
            );
            agent(FALLBACK_CHROME)
                .get(&url)
                .call()
                .ok()
                .and_then(|r| r.into_string().ok())
                .and_then(|b| parse_chrome_version(&b))
                .unwrap_or_else(|| FALLBACK_CHROME.to_string())
        })
        .clone()
}

/// An ID is 32 letters from a to p.
pub fn valid_id(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|b| (b'a'..=b'p').contains(&b))
}

/// Accepts a bare ID or a Chrome Web Store address (old or new style) and returns the ID.
pub fn parse_id(input: &str) -> Result<String, String> {
    let t = input.trim();
    if valid_id(t) {
        return Ok(t.to_string());
    }
    let u = url::Url::parse(t).map_err(|_| "That is not an extension ID or a Chrome Web Store address.".to_string())?;
    let host = u.host_str().unwrap_or("");
    let store = host == "chromewebstore.google.com" || host == "chrome.google.com" || host == "microsoftedge.microsoft.com";
    if !store || u.scheme() != "https" {
        return Err("Only Chrome Web Store addresses are accepted.".into());
    }
    u.path_segments()
        .into_iter()
        .flatten()
        .find(|s| valid_id(s))
        .map(|s| s.to_string())
        .ok_or_else(|| "There is no extension ID in that address.".to_string())
}

fn crx_url(id: &str, chrome: &str) -> String {
    let (os, arch, os_arch, nacl) = update_platform();
    format!(
        "https://clients2.google.com/service/update2/crx?response=redirect&os={os}&arch={arch}&os_arch={os_arch}&nacl_arch={nacl}&prod=chromecrx&prodchannel=&prodversion={chrome}&lang=en-US&acceptformat=crx2,crx3&x=id%3D{id}%26installsource%3Dondemand%26uc"
    )
}

fn update_check_url(id: &str, have: &str, chrome: &str) -> String {
    let (os, arch, os_arch, nacl) = update_platform();
    format!(
        "https://clients2.google.com/service/update2/crx?os={os}&arch={arch}&os_arch={os_arch}&nacl_arch={nacl}&prod=chromecrx&prodchannel=&prodversion={chrome}&lang=en-US&acceptformat=crx2,crx3&x=id%3D{id}%26v%3D{have}%26installsource%3Dscheduled%26uc"
    )
}

fn fetch_crx(id: &str) -> Result<Vec<u8>, String> {
    let chrome = chrome_version();
    let resp = match agent(&chrome).get(&crx_url(id, &chrome)).call() {
        Ok(r) => r,
        Err(ureq::Error::Status(c, _)) => return Err(format!("The Chrome Web Store answered with error {c}.")),
        Err(e) => return Err(format!("Could not reach the Chrome Web Store: {e}")),
    };
    if resp.status() == 204 {
        return Err("The Chrome Web Store has no download for that ID. It may not exist, may have been removed, or may not be offered for this system.".into());
    }
    let mut out = Vec::new();
    resp.into_reader().take(MAX_CRX + 1).read_to_end(&mut out).map_err(|e| format!("The download was interrupted: {e}"))?;
    if out.len() as u64 > MAX_CRX {
        return Err("The extension is larger than Orbit allows.".into());
    }
    Ok(out)
}

/* ───────────────────────── CRX3 header ───────────────────────── */

fn varint(b: &[u8], i: &mut usize) -> Option<u64> {
    let mut v = 0u64;
    for shift in (0..64).step_by(7) {
        let byte = *b.get(*i)?;
        *i += 1;
        v |= ((byte & 0x7f) as u64) << shift;
        if byte & 0x80 == 0 {
            return Some(v);
        }
    }
    None
}

/// Walks a protobuf message and returns (field number, bytes) for every length-delimited field.
/// Other wire types are skipped; malformed input gives None.
fn fields(b: &[u8]) -> Option<Vec<(u64, &[u8])>> {
    let mut i = 0;
    let mut out = Vec::new();
    while i < b.len() {
        let key = varint(b, &mut i)?;
        let (num, wire) = (key >> 3, key & 7);
        match wire {
            0 => {
                varint(b, &mut i)?;
            }
            1 => i = i.checked_add(8).filter(|&e| e <= b.len())?,
            5 => i = i.checked_add(4).filter(|&e| e <= b.len())?,
            2 => {
                let n = usize::try_from(varint(b, &mut i)?).ok()?;
                let end = i.checked_add(n).filter(|&e| e <= b.len())?;
                out.push((num, &b[i..end]));
                i = end;
            }
            _ => return None,
        }
    }
    Some(out)
}

fn proof(b: &[u8]) -> Option<(&[u8], &[u8])> {
    let mut key = None;
    let mut sig = None;
    for (n, v) in fields(b)? {
        match n {
            1 if key.is_none() => key = Some(v),
            2 if sig.is_none() => sig = Some(v),
            _ => {}
        }
    }
    Some((key?, sig?))
}

/// Sixteen bytes become 32 letters: every nibble is written as 'a' plus its value.
pub fn id_from_hash16(h: &[u8]) -> String {
    let mut s = String::with_capacity(h.len() * 2);
    for b in h {
        s.push((b'a' + (b >> 4)) as char);
        s.push((b'a' + (b & 15)) as char);
    }
    s
}

#[derive(Debug)]
pub struct Crx3<'a> {
    #[allow(dead_code)]
    pub id: String,
    /// The signer's public key (DER, SubjectPublicKeyInfo) that owns the ID.
    pub public_key: Vec<u8>,
    pub archive: &'a [u8],
}

fn verify_signature(kind: u64, public_key: &[u8], sig: &[u8], signed: &[u8]) -> bool {
    if kind == 2 {
        use rsa::{
            pkcs1v15::{Signature, VerifyingKey},
            pkcs8::DecodePublicKey,
            sha2::Sha256 as RsaSha256,
            signature::Verifier,
            RsaPublicKey,
        };
        let Ok(key) = RsaPublicKey::from_public_key_der(public_key) else { return false };
        let Ok(sig) = Signature::try_from(sig) else { return false };
        VerifyingKey::<RsaSha256>::new(key).verify(signed, &sig).is_ok()
    } else {
        use p256::{
            ecdsa::{signature::Verifier, Signature, VerifyingKey},
            pkcs8::DecodePublicKey,
        };
        let Ok(key) = VerifyingKey::from_public_key_der(public_key) else { return false };
        let Ok(sig) = Signature::from_der(sig) else { return false };
        key.verify(signed, &sig).is_ok()
    }
}

/// Checks a CRX3 file against the ID that was asked for. See the module notes for what that proves.
pub fn verify_crx3<'a>(bytes: &'a [u8], expected_id: &str) -> Result<Crx3<'a>, String> {
    if bytes.len() < 16 || &bytes[0..4] != b"Cr24" {
        return Err("The download is not a Chrome extension package.".into());
    }
    let version = u32::from_le_bytes(bytes[4..8].try_into().unwrap());
    if version != 3 {
        return Err(format!("The package uses format {version}; only CRX3 is supported."));
    }
    let hlen = u32::from_le_bytes(bytes[8..12].try_into().unwrap()) as usize;
    if hlen == 0 || hlen > MAX_HEADER || 12 + hlen > bytes.len() {
        return Err("The package header is damaged.".into());
    }
    let header = &bytes[12..12 + hlen];
    let archive = &bytes[12 + hlen..];
    let bad = || "The package header is damaged.".to_string();
    let top = fields(header).ok_or_else(bad)?;

    // CrxFileHeader: 2 = sha256_with_rsa, 3 = sha256_with_ecdsa, 10000 = signed_header_data.
    let signed_header = top.iter().find(|(n, _)| *n == 10000).map(|(_, v)| *v).ok_or("The package has no signed header.")?;
    let crx_id = fields(signed_header)
        .ok_or_else(bad)?
        .into_iter()
        .find(|(n, _)| *n == 1)
        .map(|(_, v)| v)
        .filter(|v| v.len() == 16)
        .ok_or("The package does not name its extension ID.")?;

    // What the signatures cover: a fixed label, the header length, the header, then the archive.
    let mut signed = Vec::with_capacity(archive.len() + signed_header.len() + 24);
    signed.extend_from_slice(b"CRX3 SignedData\0");
    signed.extend_from_slice(&(signed_header.len() as u32).to_le_bytes());
    signed.extend_from_slice(signed_header);
    signed.extend_from_slice(archive);

    let mut found = None;
    for (kind, body) in top.iter().filter(|(n, _)| *n == 2 || *n == 3) {
        let Some((key, sig)) = proof(body) else { continue };
        if Sha256::digest(key)[..16] != *crx_id {
            continue;
        }
        if verify_signature(*kind, key, sig, &signed) {
            found = Some(key.to_vec());
            break;
        }
    }
    let public_key = found.ok_or("The package is not signed by the key that owns its ID, so it was not installed.")?;
    let id = id_from_hash16(crx_id);
    if id != expected_id {
        return Err("The package belongs to a different extension than the one requested.".into());
    }
    Ok(Crx3 { id, public_key, archive })
}

/* ───────────────────────── Unpacking ───────────────────────── */

/// Unpacks the zip into `dest`. Paths that climb out of it (Zip Slip), absolute paths, drive
/// letters, alternate data streams, backslashes and links are refused, and the amount of data
/// is capped so a zip bomb cannot fill the disk.
pub fn extract(archive: &[u8], dest: &Path) -> Result<(), String> {
    let mut zip = zip::ZipArchive::new(Cursor::new(archive)).map_err(|_| "The package does not contain a valid zip.".to_string())?;
    if zip.len() > MAX_FILES {
        return Err("The package holds too many files.".into());
    }
    fs::create_dir_all(dest).map_err(|e| e.to_string())?;
    let root = dest.to_path_buf();
    let mut budget = MAX_UNPACKED;
    for i in 0..zip.len() {
        let mut f = zip.by_index(i).map_err(|e| e.to_string())?;
        let raw = f.name().to_string();
        if raw.contains('\\') || raw.contains(':') || raw.starts_with('/') {
            return Err(format!("The package has an unsafe file name: {raw}"));
        }
        let Some(rel) = f.enclosed_name() else {
            return Err(format!("The package has an unsafe file name: {raw}"));
        };
        if let Some(mode) = f.unix_mode() {
            if mode & 0o170000 == 0o120000 {
                return Err("The package contains a link, which is not allowed.".into());
            }
        }
        let out = root.join(&rel);
        if !out.starts_with(&root) {
            return Err(format!("The package has an unsafe file name: {raw}"));
        }
        if f.is_dir() {
            fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            continue;
        }
        if f.size() > budget {
            return Err("The package unpacks to more than Orbit allows.".into());
        }
        if let Some(p) = out.parent() {
            fs::create_dir_all(p).map_err(|e| e.to_string())?;
        }
        let mut file = fs::File::create(&out).map_err(|e| e.to_string())?;
        // Count what is really written, not what the zip claims.
        let written = std::io::copy(&mut (&mut f).take(budget + 1), &mut file).map_err(|e| e.to_string())?;
        if written > budget {
            return Err("The package unpacks to more than Orbit allows.".into());
        }
        budget -= written;
        file.flush().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/* ───────────────────────── Manifest ───────────────────────── */

pub(crate) fn read_json(path: &Path) -> Result<serde_json::Value, String> {
    let text = fs::read_to_string(path).map_err(|_| "The extension has no readable manifest.json.".to_string())?;
    serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|_| "The extension's manifest.json is not valid.".to_string())
}

fn strings(v: Option<&serde_json::Value>) -> Vec<String> {
    v.and_then(|x| x.as_array())
        .map(|a| {
            a.iter()
                .map(|e| match e {
                    serde_json::Value::String(s) => s.clone(),
                    // MV2 allows objects such as {"fileSystem": ["write"]}.
                    other => other.to_string(),
                })
                .collect()
        })
        .unwrap_or_default()
}

/// `__MSG_name__` is looked up in `_locales`: the default locale first, then English, then any.
fn localize(dir: &Path, manifest: &serde_json::Value, text: &str) -> String {
    let Some(key) = text.strip_prefix("__MSG_").and_then(|t| t.strip_suffix("__")) else {
        return text.to_string();
    };
    let mut locales: Vec<String> = Vec::new();
    if let Some(d) = manifest.get("default_locale").and_then(|v| v.as_str()) {
        locales.push(d.to_string());
    }
    locales.push("en".into());
    locales.push("en_US".into());
    if let Ok(rd) = fs::read_dir(dir.join("_locales")) {
        for e in rd.flatten().take(80) {
            locales.push(e.file_name().to_string_lossy().to_string());
        }
    }
    for l in locales {
        if l.contains(['/', '\\', ':']) || l.contains("..") {
            continue;
        }
        let Ok(m) = read_json(&dir.join("_locales").join(&l).join("messages.json")) else { continue };
        let found = m.as_object().and_then(|o| o.iter().find(|(k, _)| k.eq_ignore_ascii_case(key)));
        if let Some(msg) = found.and_then(|(_, v)| v.get("message")).and_then(|v| v.as_str()) {
            return msg.to_string();
        }
    }
    key.to_string()
}

/// A version that is safe to use as a folder name: letters, digits and . _ + -, starting with a
/// letter or digit, and never containing "..".
pub(crate) fn safe_version(v: &str) -> bool {
    !v.is_empty()
        && v.len() <= 64
        && v.as_bytes()[0].is_ascii_alphanumeric()
        && !v.contains("..")
        && v.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'+' | b'-'))
}

/// An ID Orbit stores: a Chrome Web Store ID or a Firefox Add-ons name (`amo-<slug>`).
pub fn valid_key(id: &str) -> bool {
    valid_id(id) || crate::amo::valid_id(id)
}

/// Reads manifest.json (Manifest V2 or V3) into the record Orbit keeps.
pub fn read_manifest(dir: &Path, id: &str) -> Result<Installed, String> {
    let m = read_json(&dir.join("manifest.json"))?;
    let mv = m.get("manifest_version").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
    if mv != 2 && mv != 3 {
        return Err("The extension uses a manifest version Orbit does not support.".into());
    }
    let version = m.get("version").and_then(|v| v.as_str()).unwrap_or("").to_string();
    if !safe_version(&version) {
        return Err("The extension has no valid version number.".into());
    }
    let name = localize(dir, &m, m.get("name").and_then(|v| v.as_str()).unwrap_or(""));
    let description = localize(dir, &m, m.get("description").and_then(|v| v.as_str()).unwrap_or(""));
    // MV2 mixes host patterns into "permissions"; MV3 keeps them in "host_permissions".
    let mut permissions = strings(m.get("permissions"));
    let mut hosts = strings(m.get("host_permissions"));
    if mv == 2 {
        let (h, p): (Vec<String>, Vec<String>) = permissions.into_iter().partition(|p| p.contains("://") || p == "<all_urls>");
        permissions = p;
        hosts.extend(h);
    }
    let now = crate::store::now();
    Ok(Installed {
        id: id.to_string(),
        name: if name.trim().is_empty() { id.to_string() } else { name },
        description,
        version,
        manifest_version: mv,
        enabled: true,
        permissions,
        host_permissions: hosts,
        installed_at: now,
        updated_at: now,
        removed: false,
        source: "chrome".into(),
        warnings: Vec::new(),
    })
}

/// Chrome gives an unpacked extension the ID of its path unless the manifest carries its public
/// key. Writing the signer's key into the manifest keeps the extension's real store ID.
fn pin_key(dir: &Path, public_key: &[u8]) -> Result<(), String> {
    use base64::Engine;
    let path = dir.join("manifest.json");
    let mut m = read_json(&path)?;
    if m.get("key").is_none() {
        m["key"] = serde_json::Value::String(base64::engine::general_purpose::STANDARD.encode(public_key));
        fs::write(&path, serde_json::to_vec_pretty(&m).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/* ───────────────────────── State on disk ───────────────────────── */

fn state_path(base: &Path) -> PathBuf {
    base.join("webstore.json")
}

pub(crate) fn store_root(base: &Path) -> PathBuf {
    base.join("extensions-store")
}

fn load(base: &Path) -> State {
    fs::read_to_string(state_path(base)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn save(base: &Path, s: &State) -> Result<(), String> {
    fs::create_dir_all(base).map_err(|e| e.to_string())?;
    let tmp = base.join("webstore.json.tmp");
    fs::write(&tmp, serde_json::to_vec_pretty(s).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    fs::rename(&tmp, state_path(base)).map_err(|e| e.to_string())
}

pub(crate) fn profile() -> Result<PathBuf, String> {
    crate::store::profile_dir().ok_or_else(|| "Orbit has no profile folder to keep extensions in.".to_string())
}

/// Dotted numbers compared piece by piece: "1.10" is newer than "1.9".
pub fn newer(a: &str, b: &str) -> bool {
    let p = |s: &str| {
        s.split('.')
            .map(|x| x.chars().take_while(|c| c.is_ascii_digit()).collect::<String>().parse::<u64>().unwrap_or(0))
            .collect::<Vec<_>>()
    };
    let (x, y) = (p(a), p(b));
    for i in 0..x.len().max(y.len()) {
        let (l, r) = (x.get(i).copied().unwrap_or(0), y.get(i).copied().unwrap_or(0));
        if l != r {
            return l > r;
        }
    }
    false
}

/* ───────────────────────── Install, update, remove ───────────────────────── */

/// Puts a verified package on disk and records it. Returns the new record.
fn install_package(base: &Path, id: &str, crx_bytes: &[u8]) -> Result<Installed, String> {
    let crx = verify_crx3(crx_bytes, id)?;
    let tmp = store_root(base).join(id).join(format!(".unpack-{}", std::process::id()));
    let _ = fs::remove_dir_all(&tmp);
    let built = (|| {
        extract(crx.archive, &tmp)?;
        let rec = read_manifest(&tmp, id)?;
        pin_key(&tmp, &crx.public_key)?;
        Ok::<Installed, String>(rec)
    })();
    match built {
        Ok(rec) => commit(base, id, &tmp, rec),
        Err(e) => {
            let _ = fs::remove_dir_all(&tmp);
            Err(e)
        }
    }
}

/// Moves an unpacked, checked extension into `extensions-store/<id>/<version>/`, drops older
/// versions and records it. Shared by the Chrome and Firefox installers. Cleans up `tmp` on failure.
pub(crate) fn commit(base: &Path, id: &str, tmp: &Path, mut rec: Installed) -> Result<Installed, String> {
    let root = store_root(base).join(id);
    let result = (|| {
        if !safe_version(&rec.version) || !valid_key(id) {
            return Err("The extension has no valid version number.".to_string());
        }
        let dest = root.join(&rec.version);
        let _ = fs::remove_dir_all(&dest);
        fs::rename(tmp, &dest).map_err(|e| format!("Could not save the extension: {e}"))?;
        // Only the newest version is kept.
        if let Ok(rd) = fs::read_dir(&root) {
            for e in rd.flatten() {
                if e.file_name().to_string_lossy() != rec.version && e.path().is_dir() {
                    let _ = fs::remove_dir_all(e.path());
                }
            }
        }
        Ok(())
    })();
    if let Err(e) = result {
        let _ = fs::remove_dir_all(tmp);
        return Err(e);
    }
    rec.id = id.to_string();
    let mut st = load(base);
    if let Some(old) = st.extensions.iter_mut().find(|e| e.id == id) {
        rec.installed_at = if old.removed { rec.installed_at } else { old.installed_at };
        rec.enabled = if old.removed { true } else { old.enabled };
        *old = rec.clone();
    } else {
        st.extensions.push(rec.clone());
    }
    save(base, &st)?;
    Ok(rec)
}

/// Downloads, checks and installs an extension from a Web Store address or ID.
/// It takes effect the next time Orbit starts (WebView2 reads its extensions at start).
pub fn install(input: &str) -> Result<Installed, String> {
    if let Some(slug) = crate::amo::parse_target(input)? {
        return crate::amo::install_slug(&slug);
    }
    let base = profile()?;
    let id = parse_id(input)?;
    let bytes = fetch_crx(&id)?;
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    install_package(&base, &id, &bytes)
}

/// Everything that is installed (removed ones are hidden).
pub fn list() -> Vec<Installed> {
    let Ok(base) = profile() else { return Vec::new() };
    load(&base).extensions.into_iter().filter(|e| !e.removed).collect()
}

pub fn set_enabled(id: &str, on: bool) -> Result<(), String> {
    let base = profile()?;
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut st = load(&base);
    let e = st.extensions.iter_mut().find(|e| e.id == id && !e.removed).ok_or("That extension is not installed.")?;
    e.enabled = on;
    save(&base, &st)
}

/// Removes an extension. A tombstone stays in the list so the next start can leave an empty stub
/// in its folder, which is what switches it off in WebView2.
pub fn remove(id: &str) -> Result<(), String> {
    let base = profile()?;
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut st = load(&base);
    let e = st.extensions.iter_mut().find(|e| e.id == id && !e.removed).ok_or("That extension is not installed.")?;
    e.removed = true;
    e.enabled = false;
    let _ = fs::remove_dir_all(store_root(&base).join(id));
    save(&base, &st)
}

/// Asks the update server whether `id` has a version newer than `have`.
pub fn check_update(id: &str, have: &str) -> Result<Option<String>, String> {
    if crate::amo::valid_id(id) {
        if !safe_version(have) {
            return Err("Bad extension ID or version.".into());
        }
        let latest = crate::amo::latest(id)?;
        return Ok((latest != have && safe_version(&latest)).then_some(latest));
    }
    if !valid_id(id) || !have.bytes().all(|b| b.is_ascii_digit() || b == b'.') {
        return Err("Bad extension ID or version.".into());
    }
    let chrome = chrome_version();
    let body = match agent(&chrome).get(&update_check_url(id, have, &chrome)).call() {
        Ok(r) => r.into_string().map_err(|e| e.to_string())?,
        Err(ureq::Error::Status(c, _)) => return Err(format!("The Chrome Web Store answered with error {c}.")),
        Err(e) => return Err(format!("Could not reach the Chrome Web Store: {e}")),
    };
    Ok(parse_update_response(&body, have))
}

fn attr<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    let pat = format!("{name}=\"");
    let start = tag.find(&pat)? + pat.len();
    let end = tag[start..].find('"')? + start;
    Some(&tag[start..end])
}

/// The update server answers with a small XML file: `<updatecheck status="ok" version="1.2.3" .../>`
/// when there is something to get, `status="noupdate"` when there is not.
pub fn parse_update_response(xml: &str, have: &str) -> Option<String> {
    let start = xml.find("<updatecheck")?;
    let tag = &xml[start..xml[start..].find('>').map(|e| start + e)?];
    if attr(tag, "status") != Some("ok") {
        return None;
    }
    let v = attr(tag, "version")?;
    (v.bytes().all(|b| b.is_ascii_digit() || b == b'.') && newer(v, have)).then(|| v.to_string())
}

/// Checks every installed extension. Failures for single extensions are skipped.
pub fn check_updates() -> Vec<UpdateInfo> {
    list()
        .into_iter()
        .filter_map(|e| match check_update(&e.id, &e.version) {
            Ok(Some(latest)) => Some(UpdateInfo { id: e.id, name: e.name, current: e.version, latest }),
            _ => None,
        })
        .collect()
}

/// Downloads and installs the newest version of one extension (same as installing it again; the
/// switch stays as the person left it).
pub fn update(id: &str) -> Result<Installed, String> {
    if !list().iter().any(|e| e.id == id) {
        return Err("That extension is not installed.".into());
    }
    if let Some(slug) = id.strip_prefix(crate::amo::PREFIX).filter(|_| crate::amo::valid_id(id)) {
        return crate::amo::install_slug(slug);
    }
    install(id)
}

/* ───────────────────────── Hand-off to WebView2 ───────────────────────── */

fn copy_dir(from: &Path, to: &Path) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for e in fs::read_dir(from)? {
        let e = e?;
        let t = e.file_type()?;
        let dst = to.join(e.file_name());
        if t.is_dir() {
            copy_dir(&e.path(), &dst)?;
        } else if t.is_file() {
            fs::copy(e.path(), &dst)?;
        }
    }
    Ok(())
}

fn write_stub(dest: &Path, name: &str) -> std::io::Result<()> {
    fs::create_dir_all(dest)?;
    let manifest = serde_json::json!({
        "manifest_version": 3,
        "name": format!("{name} (off)"),
        "version": "0.0.0",
        "description": "Switched off in Orbit."
    });
    fs::write(dest.join("manifest.json"), manifest.to_string())
}

/// Called from `extensions::prepare` with the folder given to WebView2. Makes `root/<id>` hold
/// the active version of every switched-on Web Store extension and an empty stub for the others.
/// Returns the folder names to keep; `all_off` is the crash-recovery switch from extensions.rs.
pub fn materialize(base: &Path, root: &Path, all_off: bool) -> HashSet<String> {
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let st = load(base);
    let mut keep = HashSet::new();
    for e in &st.extensions {
        if !valid_key(&e.id) {
            continue;
        }
        let dest = root.join(&e.id);
        let src = store_root(base).join(&e.id).join(&e.version);
        let marker = dest.join(".orbit-version");
        let want = format!("{}:{}", e.version, e.manifest_version);
        keep.insert(e.id.clone());
        if e.enabled && !all_off && !e.removed && src.join("manifest.json").exists() {
            if fs::read_to_string(&marker).ok().as_deref() == Some(want.as_str()) && dest.join("manifest.json").exists() {
                continue;
            }
            let _ = fs::remove_dir_all(&dest);
            if copy_dir(&src, &dest).and_then(|_| fs::write(&marker, &want)).is_err() {
                // A half-copied folder would break the web view; leave nothing behind.
                let _ = fs::remove_dir_all(&dest);
                keep.remove(&e.id);
            }
        } else {
            if dest.join("manifest.json").exists() && fs::read_to_string(dest.join("manifest.json")).map(|t| t.contains("Switched off in Orbit.")).unwrap_or(false) {
                continue;
            }
            let _ = fs::remove_dir_all(&dest);
            if write_stub(&dest, &e.name).is_err() {
                let _ = fs::remove_dir_all(&dest);
                keep.remove(&e.id);
            }
        }
    }
    keep
}

/// One extension button for the toolbar: what to draw and what it opens.
#[derive(Clone, Debug, PartialEq)]
pub struct ToolbarItem {
    pub id: String,
    pub name: String,
    pub icon: String,
    /// Path inside the extension that the button opens (its popup, else its options page).
    pub page: String,
}

/// A path inside an extension that is safe to put after `chrome-extension://<id>/`.
pub(crate) fn safe_ext_path(p: &str) -> Option<String> {
    let p = p.trim().trim_start_matches('/');
    let p = p.split(['?', '#']).next().unwrap_or("");
    if p.is_empty() || p.len() > 200 || p.contains("..") || p.contains('\\') || p.contains(':') {
        return None;
    }
    Some(p.to_string())
}

fn pick_icon(v: Option<&serde_json::Value>) -> Option<String> {
    match v? {
        serde_json::Value::String(s) => Some(s.clone()),
        serde_json::Value::Object(o) => o
            .iter()
            .filter_map(|(k, v)| Some((k.parse::<u32>().ok()?, v.as_str()?.to_string())))
            .min_by_key(|(k, _)| if *k >= 32 { *k - 32 } else { (32 - *k) + 1000 })
            .map(|(_, v)| v),
        _ => None,
    }
}

/// What the toolbar button of an installed extension shows and opens, read from its manifest.
pub(crate) fn toolbar_item(dir: &Path, id: &str, name: &str) -> Option<ToolbarItem> {
    use base64::Engine;
    let m = read_json(&dir.join("manifest.json")).ok()?;
    let action = m.get("action").or_else(|| m.get("browser_action")).or_else(|| m.get("page_action"));
    let page = action
        .and_then(|a| a.get("default_popup"))
        .and_then(|v| v.as_str())
        .and_then(safe_ext_path)
        .or_else(|| {
            m.get("options_ui")
                .and_then(|o| o.get("page"))
                .or_else(|| m.get("options_page"))
                .and_then(|v| v.as_str())
                .and_then(safe_ext_path)
        })?;
    let icon_rel = pick_icon(action.and_then(|a| a.get("default_icon"))).or_else(|| pick_icon(m.get("icons")));
    let mut icon = String::new();
    if let Some(rel) = icon_rel.as_deref().and_then(safe_ext_path) {
        let path = dir.join(&rel);
        let mime = match path.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref() {
            Some("png") => "image/png",
            Some("svg") => "image/svg+xml",
            Some("jpg") | Some("jpeg") => "image/jpeg",
            Some("webp") => "image/webp",
            Some("gif") => "image/gif",
            _ => "",
        };
        if !mime.is_empty() && path.metadata().map(|m| m.len() <= 120 * 1024).unwrap_or(false) {
            if let Ok(bytes) = fs::read(&path) {
                icon = format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes));
            }
        }
    }
    Some(ToolbarItem { id: id.to_string(), name: name.to_string(), icon, page })
}

static TOOLBAR_CACHE: Mutex<Vec<(String, Option<ToolbarItem>)>> = Mutex::new(Vec::new());

/// Buttons for the installed, switched-on extensions that have a popup or options page.
pub fn toolbar_items() -> Vec<ToolbarItem> {
    let Ok(base) = profile() else { return Vec::new() };
    let mut cache = TOOLBAR_CACHE.lock().unwrap_or_else(|e| e.into_inner());
    let mut out = Vec::new();
    let mut seen = Vec::new();
    for e in list() {
        if !e.enabled || e.removed || !valid_key(&e.id) {
            continue;
        }
        let key = format!("{}:{}:{}", e.id, e.version, e.manifest_version);
        let item = match cache.iter().find(|(k, _)| *k == key) {
            Some((_, v)) => v.clone(),
            None => {
                let dir = store_root(&base).join(&e.id).join(&e.version);
                let v = toolbar_item(&dir, &e.id, &e.name);
                cache.push((key.clone(), v.clone()));
                v
            }
        };
        seen.push(key);
        out.extend(item);
    }
    cache.retain(|(k, _)| seen.contains(k));
    out
}

#[cfg(test)]
mod tests;
