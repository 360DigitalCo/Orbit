use super::*;
use rsa::pkcs8::EncodePublicKey as _;

const P256_SPKI_PREFIX: [u8; 26] = [0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00];

fn varint_enc(mut v: u64) -> Vec<u8> {
    let mut o = Vec::new();
    loop {
        let b = (v & 0x7f) as u8;
        v >>= 7;
        if v == 0 {
            o.push(b);
            return o;
        }
        o.push(b | 0x80);
    }
}

fn field(num: u64, body: &[u8]) -> Vec<u8> {
    let mut o = varint_enc((num << 3) | 2);
    o.extend(varint_enc(body.len() as u64));
    o.extend_from_slice(body);
    o
}

fn zip_of(files: &[(&str, &[u8])]) -> Vec<u8> {
    let mut w = zip::ZipWriter::new(Cursor::new(Vec::new()));
    let opt = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
    for (n, b) in files {
        w.start_file(*n, opt).unwrap();
        w.write_all(b).unwrap();
    }
    w.finish().unwrap().into_inner()
}

fn good_zip(version: &str) -> Vec<u8> {
    let m = format!(r#"{{"manifest_version":3,"name":"__MSG_appName__","description":"A test","version":"{version}","default_locale":"en","permissions":["storage"],"host_permissions":["https://*/*"]}}"#);
    zip_of(&[
        ("manifest.json", m.as_bytes()),
        ("_locales/en/messages.json", br#"{"appName":{"message":"Test Extension"}}"#),
        ("background.js", b"//"),
    ])
}

enum Kind {
    Ecdsa,
    Rsa,
}

struct Signer {
    spki: Vec<u8>,
    kind: Kind,
    ec: Option<p256::ecdsa::SigningKey>,
    rsa: Option<rsa::RsaPrivateKey>,
}

fn ec_signer(seed: u8) -> Signer {
    let sk = p256::ecdsa::SigningKey::from_slice(&[seed; 32]).unwrap();
    let mut spki = P256_SPKI_PREFIX.to_vec();
    spki.extend_from_slice(sk.verifying_key().to_encoded_point(false).as_bytes());
    Signer { spki, kind: Kind::Ecdsa, ec: Some(sk), rsa: None }
}

fn rsa_signer() -> Signer {
    let sk = rsa::RsaPrivateKey::new(&mut rand::thread_rng(), 2048).unwrap();
    let spki = sk.to_public_key().to_public_key_der().unwrap().as_bytes().to_vec();
    Signer { spki, kind: Kind::Rsa, ec: None, rsa: Some(sk) }
}

fn sign(s: &Signer, msg: &[u8]) -> Vec<u8> {
    match s.kind {
        Kind::Ecdsa => {
            use p256::ecdsa::signature::Signer as _;
            let sig: p256::ecdsa::Signature = s.ec.as_ref().unwrap().sign(msg);
            sig.to_der().as_bytes().to_vec()
        }
        Kind::Rsa => {
            use rsa::signature::{SignatureEncoding, Signer as _};
            let k = rsa::pkcs1v15::SigningKey::<rsa::sha2::Sha256>::new(s.rsa.clone().unwrap());
            k.sign(msg).to_vec()
        }
    }
}

/// Builds a CRX3 file. `id_key` is the key whose hash is the crx_id; `signer` signs.
fn crx(signer: &Signer, id_key: &[u8], archive: &[u8]) -> Vec<u8> {
    let crx_id = Sha256::digest(id_key)[..16].to_vec();
    let signed_header = field(1, &crx_id);
    let mut msg = b"CRX3 SignedData\0".to_vec();
    msg.extend_from_slice(&(signed_header.len() as u32).to_le_bytes());
    msg.extend_from_slice(&signed_header);
    msg.extend_from_slice(archive);
    let sig = sign(signer, &msg);
    let mut proof = field(1, &signer.spki);
    proof.extend(field(2, &sig));
    let mut header = field(if matches!(signer.kind, Kind::Rsa) { 2 } else { 3 }, &proof);
    header.extend(field(10000, &signed_header));
    let mut out = b"Cr24".to_vec();
    out.extend_from_slice(&3u32.to_le_bytes());
    out.extend_from_slice(&(header.len() as u32).to_le_bytes());
    out.extend(header);
    out.extend_from_slice(archive);
    out
}

fn id_of(spki: &[u8]) -> String {
    id_from_hash16(&Sha256::digest(spki)[..16])
}

fn tmpdir(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("orbit-ws-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(&d).unwrap();
    d
}

#[test]
fn id_is_letters_a_to_p() {
    assert_eq!(id_from_hash16(&[0x00, 0xff, 0x1a]), "aappbk");
    assert!(valid_id("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
    assert!(!valid_id("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaz"));
    assert!(!valid_id("short"));
    assert!(!valid_id("qaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"));
}

#[test]
fn ids_from_addresses() {
    let id = "cjpalhdlnbpafiamejdnhcphjbkeiagm";
    assert_eq!(parse_id(id).unwrap(), id);
    assert_eq!(parse_id(&format!("https://chromewebstore.google.com/detail/ublock-origin/{id}?hl=en")).unwrap(), id);
    assert_eq!(parse_id(&format!("https://chrome.google.com/webstore/detail/{id}")).unwrap(), id);
    assert!(parse_id("https://evil.example/detail/x/cjpalhdlnbpafiamejdnhcphjbkeiagm").is_err());
    assert!(parse_id("http://chromewebstore.google.com/detail/x/cjpalhdlnbpafiamejdnhcphjbkeiagm").is_err());
    assert!(parse_id("hello").is_err());
}

#[test]
fn ecdsa_package_verifies() {
    let s = ec_signer(7);
    let file = crx(&s, &s.spki, &good_zip("1.0.0"));
    let c = verify_crx3(&file, &id_of(&s.spki)).unwrap();
    assert_eq!(c.id, id_of(&s.spki));
    assert_eq!(c.public_key, s.spki);
}

#[test]
fn rsa_package_verifies() {
    let s = rsa_signer();
    let file = crx(&s, &s.spki, &good_zip("1.0.0"));
    assert!(verify_crx3(&file, &id_of(&s.spki)).is_ok());
}

#[test]
fn wrong_id_is_refused() {
    let s = ec_signer(7);
    let file = crx(&s, &s.spki, &good_zip("1.0.0"));
    let other = id_of(&ec_signer(9).spki);
    assert!(verify_crx3(&file, &other).unwrap_err().contains("different extension"));
}

#[test]
fn changed_archive_is_refused() {
    let s = ec_signer(7);
    let mut file = crx(&s, &s.spki, &good_zip("1.0.0"));
    let n = file.len();
    file[n - 30] ^= 1;
    assert!(verify_crx3(&file, &id_of(&s.spki)).unwrap_err().contains("not signed"));
}

#[test]
fn copied_public_key_without_its_signature_is_refused() {
    // Someone copies the victim's public key (so its hash matches the ID) but signs with their own key.
    let victim = ec_signer(7);
    let attacker = ec_signer(8);
    let archive = good_zip("1.0.0");
    let crx_id = Sha256::digest(&victim.spki)[..16].to_vec();
    let signed_header = field(1, &crx_id);
    let mut msg = b"CRX3 SignedData\0".to_vec();
    msg.extend_from_slice(&(signed_header.len() as u32).to_le_bytes());
    msg.extend_from_slice(&signed_header);
    msg.extend_from_slice(&archive);
    let sig = sign(&attacker, &msg);
    let mut proof = field(1, &victim.spki);
    proof.extend(field(2, &sig));
    let mut header = field(3, &proof);
    header.extend(field(10000, &signed_header));
    let mut file = b"Cr24".to_vec();
    file.extend_from_slice(&3u32.to_le_bytes());
    file.extend_from_slice(&(header.len() as u32).to_le_bytes());
    file.extend(header);
    file.extend_from_slice(&archive);
    assert!(verify_crx3(&file, &id_of(&victim.spki)).is_err());
}

#[test]
fn signer_key_must_match_crx_id() {
    let a = ec_signer(7);
    let b = ec_signer(8);
    // Signed by b, but the signed header names a's ID.
    let file = crx(&b, &a.spki, &good_zip("1.0.0"));
    assert!(verify_crx3(&file, &id_of(&a.spki)).is_err());
}

#[test]
fn damaged_headers_are_refused() {
    assert!(verify_crx3(b"", "x").is_err());
    assert!(verify_crx3(b"PK\x03\x04aaaaaaaaaaaaaaaa", "x").is_err());
    let mut v2 = b"Cr24".to_vec();
    v2.extend_from_slice(&2u32.to_le_bytes());
    v2.extend_from_slice(&[0; 16]);
    assert!(verify_crx3(&v2, "x").unwrap_err().contains("CRX3"));
    let mut huge = b"Cr24".to_vec();
    huge.extend_from_slice(&3u32.to_le_bytes());
    huge.extend_from_slice(&u32::MAX.to_le_bytes());
    huge.extend_from_slice(&[0; 8]);
    assert!(verify_crx3(&huge, "x").is_err());
    let s = ec_signer(7);
    let file = crx(&s, &s.spki, &good_zip("1.0.0"));
    for cut in [13, 20, 60, 100] {
        assert!(verify_crx3(&file[..cut.min(file.len() - 1)], &id_of(&s.spki)).is_err());
    }
}

#[test]
fn zip_slip_is_refused() {
    for bad in ["../evil.txt", "a/../../evil.txt", "/abs.txt", "C:evil.txt", "a\\..\\evil.txt"] {
        let d = tmpdir("slip");
        let z = zip_of(&[("manifest.json", b"{}"), (bad, b"x")]);
        let out = d.join("out");
        assert!(extract(&z, &out).is_err(), "{bad} should be refused");
        assert!(!d.join("evil.txt").exists());
        let _ = fs::remove_dir_all(&d);
    }
}

#[test]
fn extract_writes_files() {
    let d = tmpdir("ok");
    extract(&good_zip("2.0"), &d.join("out")).unwrap();
    assert!(d.join("out/manifest.json").exists());
    assert!(d.join("out/_locales/en/messages.json").exists());
    let _ = fs::remove_dir_all(&d);
}

#[test]
fn manifest_v3_and_locale() {
    let d = tmpdir("m3");
    extract(&good_zip("3.1.4"), &d.join("x")).unwrap();
    let r = read_manifest(&d.join("x"), "id").unwrap();
    assert_eq!((r.name.as_str(), r.version.as_str(), r.manifest_version), ("Test Extension", "3.1.4", 3));
    assert_eq!(r.permissions, vec!["storage"]);
    assert_eq!(r.host_permissions, vec!["https://*/*"]);
    let _ = fs::remove_dir_all(&d);
}

#[test]
fn manifest_v2_splits_hosts_and_objects() {
    let d = tmpdir("m2");
    fs::write(
        d.join("manifest.json"),
        "\u{feff}{\"manifest_version\":2,\"name\":\"Old\",\"version\":\"0.9\",\"permissions\":[\"tabs\",\"https://a.example/*\",\"<all_urls>\",{\"fileSystem\":[\"write\"]}]}",
    )
    .unwrap();
    let r = read_manifest(&d, "id").unwrap();
    assert_eq!(r.manifest_version, 2);
    assert_eq!(r.host_permissions, vec!["https://a.example/*", "<all_urls>"]);
    assert_eq!(r.permissions.len(), 2);
    assert_eq!(r.permissions[0], "tabs");
    let _ = fs::remove_dir_all(&d);
}

#[test]
fn bad_manifests_are_refused() {
    let d = tmpdir("bad");
    fs::write(d.join("manifest.json"), r#"{"manifest_version":1,"name":"x","version":"1"}"#).unwrap();
    assert!(read_manifest(&d, "id").is_err());
    fs::write(d.join("manifest.json"), r#"{"manifest_version":3,"name":"x","version":"../1"}"#).unwrap();
    assert!(read_manifest(&d, "id").is_err());
    fs::write(d.join("manifest.json"), "not json").unwrap();
    assert!(read_manifest(&d, "id").is_err());
    let _ = fs::remove_dir_all(&d);
}

#[test]
fn versions_compare_numerically() {
    assert!(newer("1.10", "1.9"));
    assert!(newer("2.0.0.1", "2.0"));
    assert!(!newer("1.0", "1.0.0"));
    assert!(!newer("1.0", "1.1"));
}

#[test]
fn update_answers() {
    let ok = r#"<?xml version="1.0"?><gupdate xmlns="http://www.google.com/update2/response" protocol="2.0"><app appid="abc"><updatecheck codebase="https://x/y.crx" fp="1" hash_sha256="z" size="5" status="ok" version="1.2.3"/></app></gupdate>"#;
    assert_eq!(parse_update_response(ok, "1.2.2"), Some("1.2.3".into()));
    assert_eq!(parse_update_response(ok, "1.2.3"), None);
    assert_eq!(parse_update_response(ok, "2.0"), None);
    let none = r#"<gupdate><app appid="abc"><updatecheck status="noupdate"/></app></gupdate>"#;
    assert_eq!(parse_update_response(none, "1.0"), None);
    assert_eq!(parse_update_response("", "1.0"), None);
    let evil = r#"<updatecheck status="ok" version="1.0;rm"/>"#;
    assert_eq!(parse_update_response(evil, "0.1"), None);
}

#[test]
fn chrome_version_answer() {
    let body = r#"{"versions":[{"name":"chrome/platforms/win64/channels/stable/versions/143.0.7499.40","version":"143.0.7499.40"}],"nextPageToken":""}"#;
    assert_eq!(parse_chrome_version(body), Some("143.0.7499.40".into()));
    assert_eq!(parse_chrome_version(r#"{"versions":[]}"#), None);
    assert_eq!(parse_chrome_version(r#"{"versions":[{"version":"evil&x=1"}]}"#), None);
    assert!(plausible_version(FALLBACK_CHROME));
}

#[test]
fn install_materialize_update_remove() {
    let base = tmpdir("flow");
    let s = ec_signer(11);
    let id = id_of(&s.spki);

    let rec = install_package(&base, &id, &crx(&s, &s.spki, &good_zip("1.0.0"))).unwrap();
    assert_eq!((rec.name.as_str(), rec.version.as_str()), ("Test Extension", "1.0.0"));
    // The store ID is pinned into the manifest as a key.
    let m: serde_json::Value = serde_json::from_str(&fs::read_to_string(base.join("extensions-store").join(&id).join("1.0.0/manifest.json")).unwrap()).unwrap();
    assert!(m.get("key").and_then(|k| k.as_str()).map(|k| k.len() > 40).unwrap_or(false));

    let root = base.join("extensions");
    fs::create_dir_all(&root).unwrap();
    let keep = materialize(&base, &root, false);
    assert!(keep.contains(&id));
    assert!(root.join(&id).join("manifest.json").exists());
    assert!(root.join(&id).join("background.js").exists());

    // Switched off: replaced by a stub.
    let mut st = load(&base);
    st.extensions[0].enabled = false;
    save(&base, &st).unwrap();
    materialize(&base, &root, false);
    assert!(!root.join(&id).join("background.js").exists());
    assert!(fs::read_to_string(root.join(&id).join("manifest.json")).unwrap().contains("Switched off in Orbit."));

    // Switch on again, then update: the switch is kept and only the new version stays.
    st.extensions[0].enabled = true;
    save(&base, &st).unwrap();
    install_package(&base, &id, &crx(&s, &s.spki, &good_zip("1.1.0"))).unwrap();
    assert!(!base.join("extensions-store").join(&id).join("1.0.0").exists());
    materialize(&base, &root, false);
    assert!(root.join(&id).join("background.js").exists());
    assert_eq!(load(&base).extensions.len(), 1);

    // Crash recovery switch turns everything off.
    materialize(&base, &root, true);
    assert!(!root.join(&id).join("background.js").exists());

    let _ = fs::remove_dir_all(&base);
}

#[test]
fn a_package_for_another_id_changes_nothing() {
    let base = tmpdir("wrongid");
    let s = ec_signer(11);
    let other = id_of(&ec_signer(12).spki);
    let file = crx(&s, &s.spki, &good_zip("1.0.0"));
    assert!(install_package(&base, &other, &file).is_err());
    assert!(load(&base).extensions.is_empty());
    assert!(!base.join("extensions-store").join(&other).join("1.0.0").exists());
    let _ = fs::remove_dir_all(&base);
}

#[test]
fn toolbar_paths_are_confined() {
    assert_eq!(safe_ext_path("/popup.html?x=1#y").as_deref(), Some("popup.html"));
    assert_eq!(safe_ext_path("ui/popup.html").as_deref(), Some("ui/popup.html"));
    for bad in ["../x.html", "a/../../b", "javascript:alert(1)", "https://evil.example/", "a\\b", ""] {
        assert!(safe_ext_path(bad).is_none(), "{bad}");
    }
}

#[test]
fn toolbar_item_reads_popup_and_icon() {
    let d = tmpdir("toolbar_item");
    fs::write(
        d.join("manifest.json"),
        r#"{"manifest_version":3,"name":"T","version":"1.0","action":{"default_popup":"p/pop.html","default_icon":{"16":"i16.png","48":"i48.png"}}}"#,
    )
    .unwrap();
    fs::write(d.join("i48.png"), [137, 80, 78, 71]).unwrap();
    let it = toolbar_item(&d, "abcdefghijklmnopabcdefghijklmnop", "T").unwrap();
    assert_eq!(it.page, "p/pop.html");
    assert!(it.icon.starts_with("data:image/png;base64,"));
    fs::write(d.join("manifest.json"), r#"{"manifest_version":3,"name":"T","version":"1.0","action":{}}"#).unwrap();
    assert!(toolbar_item(&d, "abcdefghijklmnopabcdefghijklmnop", "T").is_none());
}
