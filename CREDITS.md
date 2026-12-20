# Credits

Orbit is made by 360Digital, Co. It also bundles the work of other people. Each project keeps its own authors and its own licence. None of them endorse Orbit. The same information is shown inside Orbit at `orbit://credits` (menu, then Credits).

## Interface

| Work | Author | Licence | Where it is used |
|---|---|---|---|
| UI templates: ripple button, loading, dropdown, confirmation, docs. [github.com/360DigitalCo/360](https://github.com/360DigitalCo/360), commit `ef186e8` | 360Digital, Co. | GNU AGPL v3.0 | Windows builds only: toolbar ripple buttons, page loading bar, menu, Clear browsing data dialog, the credits page. Copied files are in `src/skins/windows/` with a header naming the source. |
| New tab page template (`new-tab.html`), same repository and commit | 360Digital, Co. | GNU AGPL v3.0 | All platforms: `orbit://newtab`. Layout, cards, clock, calculator and to-do ideas, reworked with SVG icons and no network requests (`src/pages/newtab.html`). |
| 45 browser games, `src/games/`. Same repository and commit. Patched for offline use by `tools/vendor_games.py` (CDN addresses changed to local copies, web fonts and the analytics beacon removed; nothing else is changed) | 360Digital, Co. | GNU AGPL v3.0 | All platforms: Games library at `orbit://games`, served from inside the browser. The 360 games that need the Rapier physics engine from a CDN (`dr.html`) are not included. |
| Didact Gothic font | Daniel Johnson and The Didact Gothic Project Authors, Copyright 2016 | SIL Open Font License 1.1 (`src/skins/windows/OFL.txt`) | Windows builds only: the interface font. Bundled unmodified. |

The names "360", "360Digital" and "360Digital, Co.", and the 360 logos, icons and branding, belong to 360Digital, Co. and are not licensed under the AGPL. The source does not include any 360 logo.

## Blocking, hiding and link cleaning

| List | Authors | Licence | Used for |
|---|---|---|---|
| EasyList and EasyPrivacy. [easylist.to](https://easylist.to/), commit `5329a5d` | The EasyList authors | Your choice of GNU GPL v3 or later, or CC BY-SA 3.0 or later ([licence page](https://easylist.to/pages/licence.html)) | Ad and tracker hosts, element hiding |
| EasyList Cookie List (same repository) | The EasyList authors | As above | Cookie and consent banner hiding |
| uBlock filters, from [uAssets](https://github.com/uBlockOrigin/uAssets), commit `6375a4e` | Raymond Hill (gorhill) and the uBlock Origin contributors | GNU GPL v3.0 | Ad, tracker, badware and cookie-notice rules, plus exceptions that prevent breakage |
| [ClearURLs rules](https://github.com/ClearURLs/Rules), commit `c080ff4` | Kevin Röbert and the ClearURLs contributors | GNU LGPL v3.0 | Removing tracking parameters from links and addresses (`src/filters/clearurls.json`, unmodified) |

Orbit reads host rules and plain element-hiding rules from these lists at build time. Separately, `orbit://ublock` lets you subscribe to uBlock Origin–syntax lists and write your own filters; Orbit's own engine (`src/ublock.rs`, `src/ublock.js`) parses that syntax and enforces it inside pages. That engine is written for Orbit and contains no code from uBlock Origin; the syntax, the scriptlet names and the idea of procedural cosmetic filters are Raymond Hill's and the uBlock Origin contributors'. Scriptlets in lists run only if their name is one of the small set Orbit implements itself.

Commit hashes are the versions used for the data currently in `src/filters/`. They are regenerated, along with `src/filters/sources.json`, by `tools/build_filters.py`.

## Built-in tweaks by Zakii360

| Work | Author | Licence | Where it is used |
|---|---|---|---|
| [WeBlock](https://github.com/Zakii360/WeBlock): `src/filters/weblock.txt` (its own rules for the Google vignette, YouTube page elements and trackers) and `src/weblock/youtube.js` (strips ad data from YouTube's responses, skips ads that get through, removes the "ad blockers are not allowed" wall). Both copied unmodified | Zakii360 and WeBlock contributors | MIT (`src/weblock/LICENSE-WeBlock`) | Part of the uBlock-style engine (`orbit://ublock`); the YouTube script runs on youtube.com when that engine is on |
| [Glide](https://github.com/Zakii360/Glide): `src/glide/*.js` (smooth caret, custom pointer, focus ring) and its settings popup, rebuilt as `orbit://glide` by `tools/build_glide.py` | Zakii360 / 360Digital, Co. | MIT (`src/glide/LICENSE-Glide`) | Optional feature on the Extensions page, off by default. Runs as a built-in script on every platform; settings are in `tweaks.json` in the profile folder |
| [ManyTweaks](https://github.com/Zakii360/ManyTweaks): `src/manytweaks/*.js` (settings and CSS engine, QuickTweaks, element picker, picture saving, the in-page panel) and its saved-sites page, rebuilt as `orbit://manytweaks` by `tools/build_manytweaks.py`. Copied unmodified except that the heart emoji in two credit lines reads "love" | Zakii360 | MIT (`src/manytweaks/LICENSE-ManyTweaks`) | Optional feature on the Extensions page, off by default. Runs as a built-in script on every platform; settings are in `tweaks.json`; the picture items are added to the right-click menu when it is on |

## Libraries

- [three.js](https://github.com/mrdoob/three.js) r128, r160 and r180, copied unmodified into `src/games/_vendor/` for the games. The three.js authors. MIT (`src/games/_vendor/three-LICENSE`).
- [wry](https://github.com/tauri-apps/wry), the web view layer. Tauri Programme within The Commons Conservancy and contributors. Apache-2.0 or MIT.
- [winit](https://github.com/rust-windowing/winit), windowing. The winit contributors. Apache-2.0.
- [gtk-rs](https://gtk-rs.org/), GTK bindings on Linux. The gtk-rs contributors. MIT.
- [pdf.js](https://github.com/mozilla/pdf.js) 3.11.174, draws pages in Orbit's PDF viewer (`src/games/_pdf/viewer.html`). Mozilla and the pdf.js contributors. Apache-2.0. The build workflow fetches it into `src/games/_pdfjs/`.
- serde, serde_json, url, directories, base64, rfd, ureq (fetches PDFs for the viewer), getrandom, and the RustCrypto crates argon2 and chacha20poly1305 (used by the password vault), and sha2, rsa and p256 (check the signature of Chrome Web Store packages and the checksum of Firefox add-ons), by their authors. MIT or Apache-2.0.
- rustls and x509-parser (read and check the certificates in the certificate viewer and on error pages), by their authors. MIT, Apache-2.0 or ISC. webpki-roots (the Mozilla list of certificate authorities, as data) by the rustls project and Mozilla, MPL-2.0 / CDLA-Permissive-2.0.

Pages are drawn by the web engine that ships with the operating system: WebView2 on Windows, WebKit on macOS and Linux.

## Licence of Orbit

Orbit is licensed under the GNU Affero General Public License v3.0 only (see `LICENSE`). This is required because Orbit includes AGPL-licensed templates from the 360 project, and it is compatible with the GPL-3.0 and LGPL-3.0 material above. If you distribute a build, or run a modified version for others over a network, you must offer the corresponding source code.


## TraceGlyph (experimental)

`src/ext/traceglyph/tech-detect.js` is from [TraceGlyph](https://github.com/mthcht/traceglyph) by mthcht, copied unmodified (`tools/vendor_traceglyph.py`). Its README states the MIT licence; the repository has no LICENSE file, so `src/ext/traceglyph/NOTICE.txt` carries the credit. Only the technology detection runs, behind an off-by-default switch.

## Screenshots

`src/vendor/html-to-image.js` is [html-to-image](https://github.com/bubkoo/html-to-image) 1.11.13 by W.Y. (bubkoo), MIT licence, unmodified. Its licence text is `src/vendor/html-to-image.LICENSE`. It draws a page into a picture for the screenshot tool.

## Music

- **Audius** (https://audius.co/) public API: track search, trending and streams on `orbit://music`. Artists own their music.
- **Radio Browser** (https://www.radio-browser.info/): community directory of internet radio stations (open API).
Orbit only streams from these services; it does not store or redistribute audio.
- The Orbit app icon (assets/orbit.svg) was drawn for Orbit by 360Digital, Co. The Windows installer is built with Inno Setup by Jordan Russell and Martijn Laan (Inno Setup licence, free for this use).
