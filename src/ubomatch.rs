//! Network filter matching for uBlock-style rules. Uses only the standard library.
//!
//! The rule syntax is the one uBlock Origin and Adblock Plus lists use (`||host^`, `|http://`,
//! `*` wildcards, `^` separators, `$options`). The matcher is written for Orbit; it is not
//! uBlock Origin's code. Rules are indexed by host or by a token from the pattern, so a request
//! is only compared with the few rules that could match it.

use std::collections::HashMap;

pub const T_SCRIPT: u32 = 1;
pub const T_IMAGE: u32 = 2;
pub const T_XHR: u32 = 4;
pub const T_SUB: u32 = 8;
pub const T_OTHER: u32 = 16;

#[derive(Clone, Copy, PartialEq)]
enum Anchor {
    None,
    Start,
    Host,
}

pub struct Rule {
    pat: Vec<u8>,
    left: Anchor,
    end: bool,
    /// 0 means every request type.
    types: u32,
    /// 0 any, 1 third-party only, 2 first-party only
    party: u8,
    domains: Vec<String>,
    not_domains: Vec<String>,
}

#[derive(Default)]
pub struct Index {
    rules: Vec<Rule>,
    by_host: HashMap<String, Vec<u32>>,
    by_token: HashMap<String, Vec<u32>>,
    generic: Vec<u32>,
}

pub struct Options {
    pub types: u32,
    pub party: u8,
    pub domains: Vec<String>,
}

fn is_alnum(b: u8) -> bool {
    b.is_ascii_alphanumeric()
}

fn is_sep(b: u8) -> bool {
    !(is_alnum(b) || b == b'_' || b == b'-' || b == b'.' || b == b'%')
}

/// A token is safe to index by when it cannot be the middle of a longer word in the address.
fn best_token(pat: &[u8], left: Anchor, end: bool) -> Option<String> {
    let mut best: Option<&[u8]> = None;
    let mut i = 0;
    while i < pat.len() {
        if !is_alnum(pat[i]) {
            i += 1;
            continue;
        }
        let s = i;
        while i < pat.len() && is_alnum(pat[i]) {
            i += 1;
        }
        let before_ok = if s == 0 {
            left != Anchor::None
        } else {
            pat[s - 1] != b'*'
        };
        let after_ok = if i == pat.len() { end } else { pat[i] != b'*' };
        if before_ok && after_ok && i - s >= 3 && best.map_or(true, |b| i - s > b.len()) {
            best = Some(&pat[s..i]);
        }
    }
    best.map(|b| String::from_utf8_lossy(b).into_owned())
}

impl Index {
    pub fn len(&self) -> usize {
        self.rules.len()
    }

    pub fn add(&mut self, raw: &str, o: Options) -> bool {
        let mut s = raw.trim();
        if s.is_empty() || (s.len() > 2 && s.starts_with('/') && s.ends_with('/')) {
            return false;
        }
        let mut left = Anchor::None;
        if let Some(r) = s.strip_prefix("||") {
            left = Anchor::Host;
            s = r;
        } else if let Some(r) = s.strip_prefix('|') {
            left = Anchor::Start;
            s = r;
        }
        let mut end = false;
        if let Some(r) = s.strip_suffix('|') {
            end = true;
            s = r;
        }
        let pat = s.to_ascii_lowercase().into_bytes();
        if pat.is_empty() || pat.iter().all(|&b| b == b'*') {
            return false;
        }
        let mut domains = Vec::new();
        let mut not_domains = Vec::new();
        for d in o.domains {
            match d.strip_prefix('~') {
                Some(n) => not_domains.push(n.to_string()),
                None => domains.push(d),
            }
        }
        let id = self.rules.len() as u32;
        // Host-anchored rules are indexed by the host they start with.
        let mut host_key = None;
        if left == Anchor::Host {
            let e = pat
                .iter()
                .position(|&b| !(is_alnum(b) || b == b'.' || b == b'-'))
                .unwrap_or(pat.len());
            let h = &pat[..e];
            let complete = e == pat.len() || matches!(pat[e], b'^' | b'/' | b':' | b'?');
            if complete && h.contains(&b'.') {
                host_key = Some(String::from_utf8_lossy(h).into_owned());
            }
        }
        let token = best_token(&pat, left, end);
        self.rules.push(Rule {
            pat,
            left,
            end,
            types: o.types,
            party: o.party,
            domains,
            not_domains,
        });
        if let Some(h) = host_key {
            self.by_host.entry(h).or_default().push(id);
        } else if let Some(t) = token {
            self.by_token.entry(t).or_default().push(id);
        } else {
            self.generic.push(id);
        }
        true
    }

    /// True when some rule in this index matches the request.
    pub fn matches(&self, url: &str, page_host: &str, rtype: u32) -> bool {
        let lower = url.to_ascii_lowercase();
        let u = lower.as_bytes();
        let Some(auth) = lower.find("://").map(|i| i + 3) else {
            return false;
        };
        let host_end = u[auth..]
            .iter()
            .position(|&b| matches!(b, b'/' | b'?' | b'#' | b':'))
            .map(|i| auth + i)
            .unwrap_or(u.len());
        let host = &lower[auth..host_end];
        let third = registrable(host) != registrable(page_host);
        let mut seen: Vec<u32> = Vec::new();
        let try_ids = |ids: &Vec<u32>, seen: &mut Vec<u32>| -> bool {
            for &id in ids {
                if seen.contains(&id) {
                    continue;
                }
                seen.push(id);
                if self.rule_hits(
                    &self.rules[id as usize],
                    u,
                    auth,
                    host_end,
                    page_host,
                    rtype,
                    third,
                ) {
                    return true;
                }
            }
            false
        };
        // Host-keyed rules: the request host and each parent domain.
        let mut cur = host;
        loop {
            if let Some(ids) = self.by_host.get(cur) {
                if try_ids(ids, &mut seen) {
                    return true;
                }
            }
            match cur.find('.') {
                Some(i) => cur = &cur[i + 1..],
                None => break,
            }
        }
        // Token-keyed rules.
        let mut i = 0;
        while i < u.len() {
            if !is_alnum(u[i]) {
                i += 1;
                continue;
            }
            let s = i;
            while i < u.len() && is_alnum(u[i]) {
                i += 1;
            }
            if i - s >= 3 {
                if let Some(ids) = self.by_token.get(&lower[s..i]) {
                    if try_ids(ids, &mut seen) {
                        return true;
                    }
                }
            }
        }
        try_ids(&self.generic, &mut seen)
    }

    #[allow(clippy::too_many_arguments)]
    fn rule_hits(
        &self,
        r: &Rule,
        u: &[u8],
        auth: usize,
        host_end: usize,
        page_host: &str,
        rtype: u32,
        third: bool,
    ) -> bool {
        if r.types != 0 && r.types & rtype == 0 {
            return false;
        }
        if (r.party == 1 && !third) || (r.party == 2 && third) {
            return false;
        }
        if !r.not_domains.is_empty() && r.not_domains.iter().any(|d| host_in(page_host, d)) {
            return false;
        }
        if !r.domains.is_empty() && !r.domains.iter().any(|d| host_in(page_host, d)) {
            return false;
        }
        match r.left {
            Anchor::Start => match_at(&r.pat, u, 0, r.end),
            Anchor::Host => {
                if match_at(&r.pat, u, auth, r.end) {
                    return true;
                }
                let mut p = auth;
                while p < host_end {
                    if u[p] == b'.' && match_at(&r.pat, u, p + 1, r.end) {
                        return true;
                    }
                    p += 1;
                }
                false
            }
            Anchor::None => (0..=u.len()).any(|p| match_at(&r.pat, u, p, r.end)),
        }
    }
}

fn host_in(page_host: &str, domain: &str) -> bool {
    page_host == domain
        || (page_host.len() > domain.len()
            && page_host.ends_with(domain)
            && page_host.as_bytes()[page_host.len() - domain.len() - 1] == b'.')
}

/// The site part of a host, good enough to tell first-party from third-party.
pub fn registrable(host: &str) -> String {
    let parts: Vec<&str> = host.split('.').collect();
    if parts.len() <= 2 {
        return host.to_string();
    }
    let tld = parts[parts.len() - 1];
    let sld = parts[parts.len() - 2];
    let n = if tld.len() == 2
        && matches!(
            sld,
            "co" | "com" | "org" | "net" | "gov" | "edu" | "ac" | "or" | "ne" | "go"
        ) {
        3
    } else {
        2
    };
    parts[parts.len() - n..].join(".")
}

/// Matches `pat` (with `*` and `^`) against `text` starting exactly at `pos`.
fn match_at(pat: &[u8], text: &[u8], pos: usize, end_anchor: bool) -> bool {
    fn go(p: &[u8], t: &[u8], end_anchor: bool) -> bool {
        let (mut pi, mut ti) = (0usize, 0usize);
        let mut star: Option<(usize, usize)> = None;
        loop {
            if pi == p.len() {
                if !end_anchor || ti == t.len() {
                    return true;
                }
            } else if p[pi] == b'*' {
                star = Some((pi, ti));
                pi += 1;
                continue;
            } else if p[pi] == b'^' {
                if ti == t.len() {
                    // A separator also matches the end of the address.
                    pi += 1;
                    continue;
                }
                if is_sep(t[ti]) {
                    pi += 1;
                    ti += 1;
                    continue;
                }
            } else if ti < t.len() && p[pi] == t[ti] {
                pi += 1;
                ti += 1;
                continue;
            }
            // Mismatch: widen the last wildcard by one character.
            match star {
                Some((sp, st)) if st < t.len() => {
                    star = Some((sp, st + 1));
                    pi = sp + 1;
                    ti = st + 1;
                }
                _ => return false,
            }
        }
    }
    if pos > text.len() {
        return false;
    }
    go(pat, &text[pos..], end_anchor)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn idx(rules: &[(&str, u32, u8, &[&str])]) -> Index {
        let mut i = Index::default();
        for (r, t, p, d) in rules {
            assert!(i.add(
                r,
                Options {
                    types: *t,
                    party: *p,
                    domains: d.iter().map(|s| s.to_string()).collect()
                }
            ));
        }
        i
    }
    #[test]
    fn host_anchor() {
        let i = idx(&[("||doubleclick.net^", 0, 0, &[])]);
        assert!(i.matches("https://ad.doubleclick.net/x.js", "news.example", T_SCRIPT));
        assert!(i.matches("https://doubleclick.net/", "news.example", T_SCRIPT));
        assert!(!i.matches("https://notdoubleclick.net/", "news.example", T_SCRIPT));
        assert!(!i.matches("https://example.com/?u=doubleclick.net", "x.com", T_SCRIPT));
    }
    #[test]
    fn path_and_tokens() {
        let i = idx(&[
            ("/pagead/js/adsbygoogle.js", T_SCRIPT, 0, &[]),
            ("/banner/*/img^", 0, 0, &[]),
        ]);
        assert!(i.matches(
            "https://x.com/pagead/js/adsbygoogle.js?a=1",
            "x.com",
            T_SCRIPT
        ));
        assert!(!i.matches("https://x.com/pagead/js/adsbygoogle.js", "x.com", T_IMAGE));
        assert!(i.matches("https://x.com/banner/300/img?x", "x.com", T_IMAGE));
        assert!(i.matches("https://x.com/banner/300/img", "x.com", T_IMAGE));
        assert!(!i.matches("https://x.com/banner/300/image", "x.com", T_IMAGE));
    }
    #[test]
    fn options() {
        let i = idx(&[
            ("||tracker.com^", 0, 1, &[]),
            ("||cdn.site^", 0, 0, &["~safe.com"]),
        ]);
        assert!(i.matches("https://tracker.com/a", "news.com", T_XHR));
        assert!(!i.matches("https://tracker.com/a", "tracker.com", T_XHR));
        assert!(i.matches("https://cdn.site/a", "news.com", T_XHR));
        assert!(!i.matches("https://cdn.site/a", "www.safe.com", T_XHR));
    }
    #[test]
    fn anchors() {
        let i = idx(&[("|https://ads.", 0, 0, &[]), ("swf|", 0, 0, &[])]);
        assert!(i.matches("https://ads.example.org/a", "x.com", T_IMAGE));
        assert!(!i.matches("http://x.com/ads.", "x.com", T_IMAGE));
        assert!(i.matches("https://x.com/a.swf", "x.com", T_IMAGE));
        assert!(!i.matches("https://x.com/a.swf?x", "x.com", T_IMAGE));
    }
}
