//! Lists the files in src/games/ so the browser can serve them from memory.

use std::{
    env, fs,
    path::{Path, PathBuf},
};

fn walk(dir: &Path, base: &Path, out: &mut Vec<(String, PathBuf)>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            walk(&path, base, out);
        } else if let Ok(rel) = path.strip_prefix(base) {
            out.push((rel.to_string_lossy().replace('\\', "/"), path.clone()));
        }
    }
}

/// Gives orbit.exe the version information and manifest every normal Windows program has.
/// An executable without them is far more likely to be flagged by Windows security.
#[cfg(windows)]
fn embed_windows_resources() {
    let ico = Path::new(&env::var("CARGO_MANIFEST_DIR").unwrap_or_default()).join("assets/orbit.ico");
    println!("cargo:rerun-if-changed=assets/orbit.ico");
    // If the icon cannot be embedded for any reason, still embed the version information.
    if ico.exists() && embed_with(Some(ico.to_str().unwrap_or(""))).is_ok() {
        return;
    }
    if let Err(e) = embed_with(None) {
        println!("cargo:warning=could not embed Windows resources: {e}");
    }
}

#[cfg(windows)]
fn embed_with(icon: Option<&str>) -> std::io::Result<()> {
    let mut res = winresource::WindowsResource::new();
    res.set("ProductName", "Orbit")
        .set("FileDescription", "Orbit web browser")
        .set("CompanyName", "360Digital, Co.")
        .set(
            "LegalCopyright",
            "Copyright 360Digital, Co. Licensed under AGPL-3.0-only",
        )
        .set("OriginalFilename", "orbit.exe")
        .set("InternalName", "orbit");
    res.set_manifest(
        r#"<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3">
    <security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security>
  </trustInfo>
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1">
    <application>
      <supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/>
    </application>
  </compatibility>
  <application xmlns="urn:schemas-microsoft-com:asm.v3">
    <windowsSettings><dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true/pm</dpiAware></windowsSettings>
  </application>
</assembly>"#,
    );
    if let Some(i) = icon {
        res.set_icon(i);
    }
    res.compile()
}

#[cfg(not(windows))]
fn embed_windows_resources() {}

fn main() {
    embed_windows_resources();
    let root = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap()).join("src/games");
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=src/games");

    let mut files = Vec::new();
    walk(&root, &root, &mut files);
    files.sort();

    let mut code = String::from("pub static FILES: &[(&str, &[u8])] = &[\n");
    for (rel, path) in &files {
        code.push_str(&format!(
            "    ({:?}, include_bytes!({:?})),\n",
            rel,
            path.to_string_lossy()
        ));
    }
    code.push_str("];\n");
    let out = PathBuf::from(env::var("OUT_DIR").unwrap()).join("games_table.rs");
    fs::write(out, code).unwrap();

    // Chrome extensions shipped inside orbit.exe: every extensions/<name>.zip.
    let ext_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap()).join("extensions");
    println!("cargo:rerun-if-changed=extensions");
    let mut zips: Vec<(String, PathBuf)> = fs::read_dir(&ext_dir)
        .map(|rd| {
            rd.flatten()
                .map(|e| e.path())
                .filter(|p| p.extension().is_some_and(|x| x == "zip"))
                .filter_map(|p| {
                    let name = p.file_stem()?.to_string_lossy().to_lowercase();
                    Some((name, p))
                })
                .collect()
        })
        .unwrap_or_default();
    zips.sort();
    let mut table = String::from("pub static BUNDLED: &[(&str, &[u8])] = &[\n");
    for (name, path) in &zips {
        table.push_str(&format!("    ({:?}, include_bytes!({:?})),\n", name, path.to_string_lossy()));
    }
    table.push_str("];\n");
    fs::write(PathBuf::from(env::var("OUT_DIR").unwrap()).join("extensions_table.rs"), table).unwrap();
}
