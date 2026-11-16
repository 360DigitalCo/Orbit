//! Calls to the 360 Supabase project made from Orbit itself (not from a web page, so a page's
//! security policy cannot block them): AI translation, and sending pages between a person's devices.
use serde_json::{json, Value};
use std::time::Duration;

const SB: &str = "https://wiswfpfsjiowtrdyqpxy.supabase.co";
// The public (anon) key. It is meant to ship in apps; row-level security does the protecting.
const KEY: &str = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indpc3dmcGZzamlvd3RyZHlxcHh5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjgzMzg4OTcsImV4cCI6MjA4MzkxNDg5N30.z_4FtM2c8UwgrRlafPYjolQuod4IoHQats95XHio1zM";

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// One request. Returns the parsed JSON body (Null when empty) or a readable error.
fn call(method: &str, path: &str, body: Option<&Value>, token: Option<&str>, extra: &[(&str, &str)]) -> Result<Value, String> {
    let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(25)).build();
    let mut req = agent
        .request(method, &format!("{SB}{path}"))
        .set("apikey", KEY)
        .set("Authorization", &format!("Bearer {}", token.unwrap_or(KEY)))
        .set("Content-Type", "application/json");
    if path.starts_with("/rest/v1/") {
        req = req.set(if method == "GET" { "Accept-Profile" } else { "Content-Profile" }, "public");
    }
    for (k, v) in extra {
        req = req.set(k, v);
    }
    let res = match body {
        Some(b) => req.send_string(&b.to_string()),
        None => req.call(),
    };
    let (code, text) = match res {
        Ok(r) => (r.status(), r.into_string().unwrap_or_default()),
        Err(ureq::Error::Status(c, r)) => (c, r.into_string().unwrap_or_default()),
        Err(e) => return Err(format!("Could not reach 360 ({e})")),
    };
    let j: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    if !(200..300).contains(&code) {
        let m = ["error", "msg", "message", "error_description"]
            .iter()
            .find_map(|k| j[*k].as_str())
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("Error {code}"));
        return Err(m);
    }
    Ok(j)
}

/// Translates text with 360's AI Translator (the dynamic-endpoint function).
pub fn translate(text: &str, from: &str, to: &str) -> Result<String, String> {
    let v = call(
        "POST",
        "/functions/v1/dynamic-endpoint",
        Some(&json!({ "text": text, "from": from, "to": to })),
        None,
        &[],
    )?;
    match v["translated"].as_str() {
        Some(t) if !t.is_empty() => Ok(t.to_string()),
        _ => Err(v["error"].as_str().unwrap_or("No translation came back").to_string()),
    }
}

// ---- sending pages between devices -------------------------------------------------------------

/// This install's id and name, plus the newest sent page it has already handled.
fn device_path() -> Option<std::path::PathBuf> {
    crate::store::data_file("devsync.json")
}

fn device() -> (String, String, u64) {
    let read = device_path()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|t| serde_json::from_str::<Value>(&t).ok());
    if let Some(v) = &read {
        if let Some(id) = v["id"].as_str() {
            return (id.to_string(), v["name"].as_str().unwrap_or("Orbit").to_string(), v["seen"].as_u64().unwrap_or(0));
        }
    }
    let name = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .or_else(|_| std::env::var("HOST"))
        .unwrap_or_else(|_| "Orbit on a computer".to_string());
    let seed = format!("{:?}{}{}", std::time::Instant::now(), now(), std::process::id());
    let mut h: u64 = 1469598103934665603;
    for b in seed.bytes() {
        h = (h ^ b as u64).wrapping_mul(1099511628211);
    }
    let id = format!("d{h:016x}");
    let seen = now();
    save_device(&id, &name, seen);
    (id, name, seen)
}

fn save_device(id: &str, name: &str, seen: u64) {
    if let Some(p) = device_path() {
        let _ = std::fs::write(p, json!({ "id": id, "name": name, "seen": seen }).to_string());
    }
}

/// A usable sign-in: refreshes the access token when it is about to expire and saves the new one.
fn session() -> Result<Value, String> {
    let text = crate::store::account_load();
    let mut a: Value = serde_json::from_str(&text).map_err(|_| "Sign in to your 360 account first.".to_string())?;
    if a["uid"].as_str().is_none() {
        return Err("Sign in to your 360 account first.".into());
    }
    if a["exp"].as_u64().unwrap_or(0) > now() + 60 {
        return Ok(a);
    }
    let j = call(
        "POST",
        "/auth/v1/token?grant_type=refresh_token",
        Some(&json!({ "refresh_token": a["refresh"].as_str().unwrap_or("") })),
        None,
        &[],
    )?;
    a["access"] = j["access_token"].clone();
    a["refresh"] = j["refresh_token"].clone();
    a["exp"] = json!(now() + j["expires_in"].as_u64().unwrap_or(3600));
    crate::store::account_save(&a.to_string());
    Ok(a)
}

fn settings_row(a: &Value) -> Result<Option<Value>, String> {
    let uid = a["uid"].as_str().unwrap_or("");
    let rows = call(
        "GET",
        &format!("/rest/v1/user_settings?select=settings&user_id=eq.{uid}"),
        None,
        a["access"].as_str(),
        &[],
    )?;
    Ok(rows.get(0).map(|r| r["settings"].clone()))
}

fn clip(s: &str, n: usize) -> String {
    s.chars().take(n).collect()
}

/// Puts a page in the inbox that every other signed-in Orbit device checks.
pub fn send_tab(url: &str, title: &str) -> Result<(), String> {
    if !(url.starts_with("http://") || url.starts_with("https://")) || url.len() > 1500 {
        return Err("Only web pages can be sent.".into());
    }
    let a = session()?;
    let (id, name, _) = device();
    let existing = settings_row(&a)?;
    let had = existing.is_some();
    let mut settings = existing.filter(|s| s.is_object()).unwrap_or_else(|| json!({}));
    let mut inbox: Vec<Value> = settings["orbit_inbox"].as_array().cloned().unwrap_or_default();
    let t = now();
    // Keep it tiny: one day, ten items.
    inbox.retain(|x| x["a"].as_u64().unwrap_or(0) + 86400 > t && x["u"].as_str() != Some(url));
    inbox.push(json!({ "u": url, "t": clip(title, 100), "f": id, "n": clip(&name, 40), "a": t }));
    while inbox.len() > 10 {
        inbox.remove(0);
    }
    settings["orbit_inbox"] = Value::Array(inbox);
    let uid = a["uid"].as_str().unwrap_or("").to_string();
    if had {
        call(
            "PATCH",
            &format!("/rest/v1/user_settings?user_id=eq.{uid}"),
            Some(&json!({ "settings": settings, "updated_at": format!("{}", chrono_free_iso(t)) })),
            a["access"].as_str(),
            &[("Prefer", "return=minimal")],
        )?;
    } else {
        call(
            "POST",
            "/rest/v1/user_settings",
            Some(&json!({ "user_id": uid, "settings": settings })),
            a["access"].as_str(),
            &[("Prefer", "return=minimal")],
        )?;
    }
    Ok(())
}

/// Seconds since 1970 as an ISO time (UTC), without pulling in a date library.
fn chrono_free_iso(t: u64) -> String {
    let days = (t / 86400) as i64;
    let rem = t % 86400;
    // Civil-from-days (Howard Hinnant's algorithm).
    let z = days + 719468;
    let era = z.div_euclid(146097);
    let doe = z.rem_euclid(146097);
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z", rem / 3600, rem % 3600 / 60, rem % 60)
}

/// Pages other devices sent since this one last looked: (url, title, from-device name).
pub fn new_tabs() -> Result<Vec<(String, String, String)>, String> {
    let a = session()?;
    let (id, name, seen) = device();
    let Some(settings) = settings_row(&a)? else {
        return Ok(vec![]);
    };
    let mut newest = seen;
    let mut out = vec![];
    for x in settings["orbit_inbox"].as_array().cloned().unwrap_or_default() {
        let t = x["a"].as_u64().unwrap_or(0);
        if t <= seen {
            continue;
        }
        newest = newest.max(t);
        let u = x["u"].as_str().unwrap_or("");
        if x["f"].as_str() == Some(id.as_str()) || !(u.starts_with("http://") || u.starts_with("https://")) {
            continue;
        }
        out.push((u.to_string(), clip(x["t"].as_str().unwrap_or(""), 100), clip(x["n"].as_str().unwrap_or(""), 40)));
    }
    if newest != seen {
        save_device(&id, &name, newest);
    }
    Ok(out)
}
