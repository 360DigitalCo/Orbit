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
    if let Err(e) = res.compile() {
        println!("cargo:warning=could not embed Windows resources: {e}");
    }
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
}
