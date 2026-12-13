use super::*;
use std::io::Write as _;
use std::path::PathBuf;

fn zip_of(files: &[(&str, &[u8])]) -> Vec<u8> {
    let mut w = zip::ZipWriter::new(Cursor::new(Vec::new()));
    let opt = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
    for (n, b) in files {
        w.start_file(*n, opt).unwrap();
        w.write_all(b).unwrap();
    }
    w.finish().unwrap().into_inner()
}

fn tmpdir(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("orbit-amo-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(&d).unwrap();
    d
}

fn sha(b: &[u8]) -> String {
    Sha256::digest(b).iter().map(|x| format!("{x:02x}")).collect()
}

fn meta_for(bytes: &[u8], version: &str) -> Meta {
    Meta { slug: "demo".into(), name: "Demo Add-on".into(), version: version.into(), url: "https://addons.mozilla.org/x.xpi".into(), sha256: sha(bytes), size: bytes.len() as u64 }
}

const MV2: &str = r#"{
  "manifest_version": 2, "name": "Demo", "version": "1.2.3beta4", "description": "d",
  "browser_specific_settings": {"gecko": {"id": "demo@example.org"}},
  "permissions": ["storage", "menus", "webRequestBlocking", "https://*.example.org/*", "<all_urls>"],
  "browser_action": {"default_popup": "popup/p.html"},
  "background": {"scripts": ["a.js", "lib/b.js"]},
  "content_scripts": [{"matches": ["https://*/*"], "js": ["c.js"]}],
  "web_accessible_resources": ["img/x.png"],
  "content_security_policy": "script-src 'self'",
  "sidebar_action": {"default_panel": "s.html"}
}"#;

fn files_mv2() -> Vec<(&'static str, Vec<u8>)> {
    vec![
        ("manifest.json", MV2.as_bytes().to_vec()),
        ("popup/p.html", b"<html><head></head><body><script src=\"p.js\"></script></body></html>".to_vec()),
        ("a.js", b"//".to_vec()),
        ("META-INF/mozilla.rsa", b"sig".to_vec()),
    ]
}

fn xpi(files: &[(&str, Vec<u8>)]) -> Vec<u8> {
    let r: Vec<(&str, &[u8])> = files.iter().map(|(n, b)| (*n, b.as_slice())).collect();
    zip_of(&r)
}

#[test]
fn targets_are_parsed() {
    assert_eq!(parse_target("https://addons.mozilla.org/en-US/firefox/addon/ublock-origin/").unwrap(), Some("ublock-origin".into()));
    assert_eq!(parse_target("https://addons.mozilla.org/firefox/addon/Dark-Reader/?x=1").unwrap(), Some("dark-reader".into()));
    assert_eq!(parse_target("amo:Foo_bar").unwrap(), Some("foo_bar".into()));
    // Not an AMO address: left to the Chrome parser.
    assert_eq!(parse_target("abcdefghijklmnopabcdefghijklmnop").unwrap(), None);
    assert_eq!(parse_target("https://chromewebstore.google.com/detail/x/abc").unwrap(), None);
    // Looks like AMO but is unusable.
    assert!(parse_target("http://addons.mozilla.org/firefox/addon/x/").is_err());
    assert!(parse_target("https://addons.mozilla.org/firefox/").is_err());
    assert!(parse_target("amo:../x").is_err());
    assert!(parse_target("https://addons.mozilla.org.evil.com/firefox/addon/x/").unwrap().is_none());
    assert!(valid_id("amo-ublock-origin") && !valid_id("amo-") && !valid_id("amo-a/b") && !valid_id("ublock"));
}

#[test]
fn api_answer_is_read() {
    let body = r#"{"type":"extension","slug":"demo","name":{"en-US":"Demo"},"current_version":{"version":"2.0","file":{"url":"https://addons.mozilla.org/firefox/downloads/file/1/demo.xpi","hash":"sha256:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA","size":10}}}"#;
    let m = parse_meta(body).unwrap();
    assert_eq!((m.slug.as_str(), m.name.as_str(), m.version.as_str(), m.size), ("demo", "Demo", "2.0", 10));
    assert_eq!(m.sha256.len(), 64);
    assert!(parse_meta(&body.replace("\"extension\"", "\"statictheme\"")).is_err());
    assert!(parse_meta(&body.replace("addons.mozilla.org/firefox", "evil.example/firefox")).is_err());
    assert!(parse_meta(&body.replace("https://addons", "http://addons")).is_err());
    assert!(parse_meta(&body.replace("sha256:", "md5:")).is_err());
    assert!(parse_meta("nope").is_err());
}

#[test]
fn download_must_match_hash_and_be_signed() {
    let good = xpi(&files_mv2());
    let m = meta_for(&good, "1.2.3beta4");
    verify_download(&good, &m).unwrap();
    let mut bad = good.clone();
    let n = bad.len();
    bad[n / 2] ^= 1;
    assert!(verify_download(&bad, &m).is_err());
    let unsigned = xpi(&files_mv2().into_iter().filter(|(n, _)| !n.starts_with("META-INF")).collect::<Vec<_>>());
    assert!(verify_download(&unsigned, &meta_for(&unsigned, "1")).unwrap_err().contains("not signed"));
    assert!(verify_download(b"not a zip", &meta_for(b"not a zip", "1")).is_err());
}

#[test]
fn mv2_is_converted() {
    let d = tmpdir("mv2");
    for (n, b) in files_mv2() {
        let p = d.join(n);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, b).unwrap();
    }
    let w = adapt(&d).unwrap();
    let m: Value = serde_json::from_str(&fs::read_to_string(d.join("manifest.json")).unwrap()).unwrap();
    assert_eq!(m["manifest_version"], 3);
    assert_eq!(m["version"], "1.2.3");
    assert_eq!(m["version_name"], "1.2.3beta4");
    assert!(m.get("browser_specific_settings").is_none() && m.get("sidebar_action").is_none() && m.get("browser_action").is_none());
    assert!(m.get("content_security_policy").is_none());
    assert_eq!(m["action"]["default_popup"], "popup/p.html");
    assert_eq!(m["permissions"], json!(["storage", "contextMenus"]));
    assert_eq!(m["host_permissions"], json!(["https://*.example.org/*", "<all_urls>"]));
    assert_eq!(m["web_accessible_resources"][0]["resources"], json!(["img/x.png"]));
    assert_eq!(m["background"]["service_worker"], "orbit-bg.js");
    assert_eq!(m["content_scripts"][0]["js"], json!([SHIM, "c.js"]));
    let bg = fs::read_to_string(d.join("orbit-bg.js")).unwrap();
    assert!(bg.contains("importScripts(") && bg.contains("\"a.js\"") && bg.contains("\"lib/b.js\""));
    assert!(fs::read_to_string(d.join(SHIM)).unwrap().contains("globalThis.browser"));
    let popup = fs::read_to_string(d.join("popup/p.html")).unwrap();
    assert!(popup.find("../orbit-shim.js").unwrap() < popup.find("p.js").unwrap());
    let all = w.join("\n");
    assert!(all.contains("Manifest V2") && all.contains("webRequestBlocking") && all.contains("sidebar_action") && all.contains("service worker"));
}

#[test]
fn mv3_with_worker_and_module_background() {
    let d = tmpdir("mv3");
    fs::write(d.join("manifest.json"), r#"{"manifest_version":3,"name":"x","version":"1.0","background":{"scripts":["m.js"],"type":"module"},"permissions":["tabs"]}"#).unwrap();
    adapt(&d).unwrap();
    let m: Value = serde_json::from_str(&fs::read_to_string(d.join("manifest.json")).unwrap()).unwrap();
    assert_eq!(m["background"], json!({"service_worker":"orbit-bg.js","type":"module"}));
    assert!(fs::read_to_string(d.join("orbit-bg.js")).unwrap().contains("import \"./m.js\""));
    // A background page cannot run; it is dropped with a warning.
    let d = tmpdir("mv2page");
    fs::write(d.join("manifest.json"), r#"{"manifest_version":2,"name":"x","version":"1","background":{"page":"bg.html"}}"#).unwrap();
    let w = adapt(&d).unwrap();
    assert!(w.iter().any(|x| x.contains("background page")));
    let m: Value = serde_json::from_str(&fs::read_to_string(d.join("manifest.json")).unwrap()).unwrap();
    assert!(m.get("background").is_none());
    // Unsupported manifest version.
    fs::write(d.join("manifest.json"), r#"{"manifest_version":1,"name":"x","version":"1"}"#).unwrap();
    assert!(adapt(&d).is_err());
}

#[test]
fn shim_does_not_escape_the_folder() {
    let d = tmpdir("shim");
    fs::write(d.join("manifest.json"), r#"{"manifest_version":2,"name":"x","version":"1","browser_action":{"default_popup":"../outside.html"}}"#).unwrap();
    fs::write(d.parent().unwrap().join("outside.html"), "<html><script></script></html>").unwrap();
    adapt(&d).unwrap();
    assert!(!fs::read_to_string(d.parent().unwrap().join("outside.html")).unwrap().contains(SHIM));
}

#[test]
fn install_flow_and_update() {
    let base = tmpdir("flow");
    let bytes = xpi(&files_mv2());
    let rec = install_bytes(&base, "demo", &bytes, &meta_for(&bytes, "1.2.3beta4")).unwrap();
    assert_eq!((rec.id.as_str(), rec.source.as_str(), rec.version.as_str(), rec.manifest_version), ("amo-demo", "firefox", "1.2.3beta4", 3));
    assert!(!rec.warnings.is_empty());
    assert!(base.join("extensions-store/amo-demo/1.2.3beta4/manifest.json").exists());
    let root = base.join("extensions");
    fs::create_dir_all(&root).unwrap();
    let keep = webstore::materialize(&base, &root, false);
    assert!(keep.contains("amo-demo") && root.join("amo-demo/manifest.json").exists());

    // A second version replaces the first; the switch stays where the person left it.
    let mut st: Value = serde_json::from_str(&fs::read_to_string(base.join("webstore.json")).unwrap()).unwrap();
    st["extensions"][0]["enabled"] = json!(false);
    fs::write(base.join("webstore.json"), st.to_string()).unwrap();
    let b2 = xpi(&files_mv2());
    let rec2 = install_bytes(&base, "demo", &b2, &meta_for(&b2, "1.3")).unwrap();
    assert_eq!(rec2.version, "1.3");
    assert!(!rec2.enabled);
    assert!(!base.join("extensions-store/amo-demo/1.2.3beta4").exists());
}

#[test]
fn bad_package_changes_nothing() {
    let base = tmpdir("bad");
    let bytes = xpi(&[("manifest.json", b"{\"manifest_version\":2,\"name\":\"x\",\"version\":\"../../x\"}".to_vec())]);
    let mut m = meta_for(&bytes, "1");
    m.version = "../../x".into();
    // The manifest version gets reduced to numbers, and Mozilla's string is rejected as a folder name.
    let r = install_bytes(&base, "demo", &bytes, &m);
    assert!(r.is_ok());
    assert!(!base.join("extensions-store").join("x").exists());
    assert!(base.join("extensions-store/amo-demo/0").exists());
}
