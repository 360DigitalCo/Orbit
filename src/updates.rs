//! Updating Orbit from its own GitHub releases.
//!
//! The About page asks GitHub for the newest release, and when it is newer than this build it
//! lets the person download the matching zip. Orbit then swaps its own program file for the one
//! in the zip and offers a restart. Only files from this project's own release address are
//! accepted. Nothing is checked or sent unless the About page is open.
//!
//! The program file in the zip must also carry a signature (`<name>.sig`, Ed25519) that matches
//! the public key built into this copy of Orbit (`ORBIT_UPDATE_PUBKEY`, set by the build
//! workflow; see docs/UPDATE-SIGNING.md). Without a key in the build, or without a valid
//! signature, nothing is installed. So a hijacked release page or download cannot hand out code.

use std::{
    fs,
    io::{self, Read},
    path::{Path, PathBuf},
    sync::OnceLock,
};

/// "owner/name" of the repository that built this copy of Orbit (set by the build workflow).
pub fn repo() -> &'static str {
    option_env!("ORBIT_REPO").unwrap_or("")
}

/// The public key (64 hex digits) that update signatures are checked against.
fn pubkey() -> Option<[u8; 32]> {
    let h = option_env!("ORBIT_UPDATE_PUBKEY")?.trim();
    if h.len() != 64 {
        return None;
    }
    let mut out = [0u8; 32];
    for (i, o) in out.iter_mut().enumerate() {
        *o = u8::from_str_radix(h.get(i * 2..i * 2 + 2)?, 16).ok()?;
    }
    Some(out)
}

/// True when `sig` is a valid signature of `bytes` by the build's update key.
fn signed(bytes: &[u8], sig: &[u8]) -> bool {
    use ed25519_dalek::{Signature, VerifyingKey};
    let Some(k) = pubkey() else { return false };
    let Ok(vk) = VerifyingKey::from_bytes(&k) else { return false };
    let Ok(sig) = <[u8; 64]>::try_from(sig) else { return false };
    vk.verify_strict(bytes, &Signature::from_bytes(&sig)).is_ok()
}

/// The release file made for this computer, as the build workflow names it.
pub fn asset_name() -> String {
    let os = match std::env::consts::OS {
        "windows" => "windows",
        "macos" => "macos",
        _ => "linux",
    };
    let arch = match std::env::consts::ARCH {
        "aarch64" => "arm64",
        a => a,
    };
    format!("orbit-{os}-{arch}.zip")
}

/// A download address Orbit accepts for an update: this repository's release files only.
pub fn allowed(url: &str) -> bool {
    let r = repo();
    let lower = url.to_ascii_lowercase();
    !r.is_empty()
        && url.starts_with(&format!("https://github.com/{r}/releases/download/"))
        && url.ends_with(&asset_name())
        // Reject dot segments, encoding tricks, query, fragment and whitespace.
        && !lower.contains("..")
        && !lower.contains("%2e")
        && !lower.contains("%2f")
        && !lower.contains('\\')
        && !url.contains(['?', '#', '@', ' '])
}

/// The program file's path, taken before any swap (after one, the running copy is renamed).
pub fn exe_path() -> Option<PathBuf> {
    static EXE: OnceLock<Option<PathBuf>> = OnceLock::new();
    EXE.get_or_init(|| std::env::current_exe().ok()).clone()
}

fn old_path(exe: &Path) -> PathBuf {
    let mut n = exe.as_os_str().to_owned();
    n.push(".old");
    PathBuf::from(n)
}

/// Removes the leftover from an earlier update. Called on start.
pub fn cleanup() {
    if let Some(exe) = exe_path() {
        let _ = fs::remove_file(old_path(&exe));
    }
}

/// Replaces this program with the one inside the downloaded zip.
pub fn install(zip_path: &str) -> Result<(), String> {
    let exe = exe_path().ok_or("Could not find Orbit's own file.")?;
    let want = exe
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or("Could not read Orbit's file name.")?
        .to_string();
    let file = fs::File::open(zip_path).map_err(|e| format!("Could not open the download: {e}"))?;
    let mut zip =
        zip::ZipArchive::new(file).map_err(|_| "The download is not a valid zip.".to_string())?;
    let mut found: Option<Vec<u8>> = None;
    let mut sig: Option<Vec<u8>> = None;
    let want_sig = format!("{want}.sig");
    for i in 0..zip.len() {
        let mut f = zip.by_index(i).map_err(|e| e.to_string())?;
        let name = f.name().rsplit('/').next().unwrap_or("").to_string();
        if f.is_file() && name == want_sig && f.size() <= 1024 {
            let mut b = Vec::new();
            f.read_to_end(&mut b).map_err(|e| e.to_string())?;
            sig = Some(b);
            continue;
        }
        if f.is_file() && name == want && found.is_none() {
            if f.size() > 400 * 1024 * 1024 {
                return Err("The download is larger than expected.".into());
            }
            let mut buf = Vec::with_capacity(f.size() as usize);
            f.read_to_end(&mut buf).map_err(|e| e.to_string())?;
            found = Some(buf);
        }
    }
    let bytes = found.ok_or_else(|| format!("{want} was not in the download."))?;
    if pubkey().is_none() {
        return Err("This copy of Orbit has no update key, so it will not install updates by itself. Download the new version from the project's releases page instead.".into());
    }
    if !sig.as_deref().map(|s| signed(&bytes, s)).unwrap_or(false) {
        return Err("The update is not signed by the Orbit project, so it was not installed.".into());
    }
    // A real program file is far larger than this; refuse anything that is obviously wrong.
    if bytes.len() < 1_000_000 {
        return Err("The program file in the download looks incomplete.".into());
    }
    // It must at least be a program for this system, not some other kind of file.
    let magic_ok = if cfg!(windows) {
        bytes.starts_with(b"MZ")
    } else if cfg!(target_os = "macos") {
        bytes.starts_with(&[0xcf, 0xfa, 0xed, 0xfe]) || bytes.starts_with(&[0xca, 0xfe, 0xba, 0xbe])
    } else {
        bytes.starts_with(&[0x7f, b'E', b'L', b'F'])
    };
    if !magic_ok {
        return Err("The program file in the download is not a program for this computer.".into());
    }
    let mut new_name = exe.as_os_str().to_owned();
    new_name.push(".new");
    let new_path = PathBuf::from(new_name);
    fs::write(&new_path, &bytes).map_err(|e| format!("Could not write the update: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&new_path, fs::Permissions::from_mode(0o755));
    }
    let old = old_path(&exe);
    let _ = fs::remove_file(&old);
    fs::rename(&exe, &old).map_err(|e| {
        let _ = fs::remove_file(&new_path);
        format!("Could not replace Orbit (is it installed in a protected folder?): {e}")
    })?;
    if let Err(e) = fs::rename(&new_path, &exe) {
        let _ = fs::rename(&old, &exe);
        return Err(format!("Could not finish the update: {e}"));
    }
    let _ = io::sink();
    Ok(())
}

/// Starts the (now updated) program in a new process.
pub fn launch() {
    if let Some(exe) = exe_path() {
        let _ = std::process::Command::new(exe).arg("--new-instance").spawn();
    }
}
