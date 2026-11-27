# Security

Report problems privately to the 360Digital team (security advisories on this repository, or the
contact on https://360-search.com). Please do not open a public issue for a vulnerability.

## How Orbit protects you from web pages

- **Site permissions** (camera, microphone, location, notifications, clipboard reading): a page
  cannot grant itself these. The question is worded by Orbit, shows the address the engine says
  the request came from, and a "yes" is recorded only when you click OK. The web engine itself
  refuses these requests unless Orbit has just checked that site's saved choice.
- **Secrets:** the keys Orbit's own scripts use to talk to the browser are random (128 bits or
  more), captured before any page script runs, and sent in a header rather than in addresses.
  A page that only calls `window.ipc.postMessage` cannot open tabs, press shortcuts or open the
  file chooser.
- **Picked files** are handed out under random 128-bit ids, one request each from the page that
  asked.
- **Dialogs** (alert, confirm, prompt) show the real site, not the one the page claims.
- **PDF viewer** downloads only from public internet addresses (never this computer or your
  local network) and only answers requests addressed to 127.0.0.1.
- **Updates** install only when the program file carries a valid project signature
  ([docs/UPDATE-SIGNING.md](docs/UPDATE-SIGNING.md)).
- **Second launches** must present a secret kept in your own settings folder.
- **Saved passwords and cards** are sealed with Argon2id-derived keys and ChaCha20-Poly1305.

## Known limits

- Orbit uses the system's web engine (WebView2 on Windows, WebKit on macOS and Linux), so engine
  vulnerabilities are fixed by Microsoft/Apple/your distribution, not by Orbit.
- While one of Orbit's own popups is mirrored into a page, a hostile page that hooked
  `window.ipc.postMessage` earlier could read that popup's message key. This is being tracked.
