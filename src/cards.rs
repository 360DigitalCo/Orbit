//! Saved payment cards for autofill. Kept on this computer only, in `cards.json` inside the
//! person's profile folder, sealed with ChaCha20-Poly1305 under a key that is itself kept in the
//! password vault, so cards can only be read while the vault is unlocked. The security code
//! (CVC) is never stored. A page only receives a card after the person says yes in Orbit's own
//! question (see `hooks.rs`).

use std::fs;

use base64::{engine::general_purpose::STANDARD_NO_PAD as B64, Engine};
use chacha20poly1305::{
    aead::{Aead, KeyInit, Payload},
    ChaCha20Poly1305, Key, Nonce,
};
use serde::{Deserialize, Serialize};

const MAX: usize = 10;
const AAD: &[u8] = b"orbit-cards";

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
pub struct Card {
    pub nick: String,
    pub name: String,
    pub number: String,
    pub month: String,
    pub year: String,
}

#[derive(Serialize, Deserialize)]
struct File {
    nonce: String,
    data: String,
}

/// What the cards page may show: never the full number.
#[derive(Serialize)]
pub struct Masked {
    pub nick: String,
    pub brand: String,
    pub last4: String,
    pub exp: String,
    pub name: String,
}

fn path() -> Option<std::path::PathBuf> {
    if crate::vault::status() == "off" {
        return None;
    }
    crate::store::profile_dir().map(|d| d.join("cards.json"))
}

/// The saved cards, or None while the vault is locked or the file cannot be opened.
fn load(key: &[u8; 32]) -> Option<Vec<Card>> {
    let p = path()?;
    let Ok(text) = fs::read_to_string(p) else {
        return Some(Vec::new());
    };
    let f: File = serde_json::from_str(&text).ok()?;
    let nonce = B64.decode(&f.nonce).ok()?;
    let data = B64.decode(&f.data).ok()?;
    if nonce.len() != 12 {
        return None;
    }
    let plain = ChaCha20Poly1305::new(Key::from_slice(key))
        .decrypt(
            Nonce::from_slice(&nonce),
            Payload {
                msg: &data,
                aad: AAD,
            },
        )
        .ok()?;
    serde_json::from_slice(&plain).ok()
}

fn store(key: &[u8; 32], cards: &[Card]) -> bool {
    let Some(p) = path() else { return false };
    let mut nonce = [0u8; 12];
    if getrandom::getrandom(&mut nonce).is_err() {
        return false;
    }
    let Ok(plain) = serde_json::to_vec(cards) else {
        return false;
    };
    let Ok(data) = ChaCha20Poly1305::new(Key::from_slice(key)).encrypt(
        Nonce::from_slice(&nonce),
        Payload {
            msg: &plain,
            aad: AAD,
        },
    ) else {
        return false;
    };
    let Ok(text) = serde_json::to_string(&File {
        nonce: B64.encode(nonce),
        data: B64.encode(data),
    }) else {
        return false;
    };
    if let Some(d) = p.parent() {
        let _ = fs::create_dir_all(d);
    }
    let tmp = p.with_extension("tmp");
    if fs::write(&tmp, text).is_err() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600));
    }
    fs::rename(&tmp, &p).is_ok()
}

fn luhn(d: &str) -> bool {
    let mut sum = 0;
    for (i, c) in d.chars().rev().enumerate() {
        let Some(mut n) = c.to_digit(10) else {
            return false;
        };
        if i % 2 == 1 {
            n *= 2;
            if n > 9 {
                n -= 9;
            }
        }
        sum += n;
    }
    sum % 10 == 0
}

pub fn brand(n: &str) -> &'static str {
    let p2: u32 = n.get(..2).and_then(|s| s.parse().ok()).unwrap_or(0);
    let p4: u32 = n.get(..4).and_then(|s| s.parse().ok()).unwrap_or(0);
    if n.starts_with('4') {
        "Visa"
    } else if (51..=55).contains(&p2) || (2221..=2720).contains(&p4) {
        "Mastercard"
    } else if p2 == 34 || p2 == 37 {
        "American Express"
    } else if p4 == 6011 || p2 == 65 {
        "Discover"
    } else {
        "Card"
    }
}

fn clip(s: &str, n: usize) -> String {
    s.chars().take(n).collect()
}

fn mask(c: &Card) -> Masked {
    let last4: String = c
        .number
        .chars()
        .rev()
        .take(4)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();
    Masked {
        nick: c.nick.clone(),
        brand: brand(&c.number).into(),
        last4,
        exp: format!(
            "{:0>2}/{}",
            c.month,
            &c.year[c.year.len().saturating_sub(2)..]
        ),
        name: c.name.clone(),
    }
}

/// Cards for the page, masked. Empty while the vault is locked.
pub fn list() -> Vec<Masked> {
    let Some(key) = crate::vault::card_key() else {
        return Vec::new();
    };
    load(&key)
        .map(|v| v.iter().map(mask).collect())
        .unwrap_or_default()
}

/// What a page may learn before the person agrees: a label for each card.
pub fn labels() -> Vec<String> {
    list()
        .into_iter()
        .map(|m| format!("{} ending {}", m.brand, m.last4))
        .collect()
}

/// Adds a card, or replaces the one with the same label. The error is shown to the person.
pub fn put(c: Card) -> Result<(), &'static str> {
    let number: String = c.number.chars().filter(|x| x.is_ascii_digit()).collect();
    let month = c.month.trim().trim_start_matches('0').to_string();
    let year = c.year.trim().to_string();
    let m: u32 = month.parse().unwrap_or(0);
    if !(12..=19).contains(&number.len()) || !luhn(&number) {
        return Err("That card number does not look right.");
    }
    if !(1..=12).contains(&m)
        || !(year.len() == 2 || year.len() == 4)
        || year.parse::<u32>().is_err()
    {
        return Err("Check the expiry date (month and year).");
    }
    let nick = if c.nick.trim().is_empty() {
        format!("{} {}", brand(&number), &number[number.len() - 4..])
    } else {
        clip(c.nick.trim(), 40)
    };
    let card = Card {
        nick,
        name: clip(c.name.trim(), 100),
        number,
        month: m.to_string(),
        year,
    };
    let Some(key) = crate::vault::card_key() else {
        return Err("Unlock the password vault first.");
    };
    let Some(mut v) = load(&key) else {
        return Err("The saved cards could not be opened.");
    };
    if let Some(e) = v.iter_mut().find(|e| e.nick == card.nick) {
        *e = card;
    } else if v.len() < MAX {
        v.push(card);
    } else {
        return Err("You can keep up to 10 cards.");
    }
    if store(&key, &v) {
        Ok(())
    } else {
        Err("The card could not be saved.")
    }
}

pub fn remove(nick: &str) {
    if let Some(key) = crate::vault::card_key() {
        if let Some(mut v) = load(&key) {
            v.retain(|e| e.nick != nick);
            let _ = store(&key, &v);
        }
    }
}

/// One whole card, for the hook that fills a page after the person agreed.
pub fn get(i: usize) -> Option<Card> {
    let key = crate::vault::card_key()?;
    load(&key)?.get(i).cloned()
}
