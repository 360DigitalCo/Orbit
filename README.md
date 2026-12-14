# Orbit

A fast, private web browser from 360Digital, Co., written in Rust. It uses the web engine your operating system already ships (WebView2 on Windows, WebKit on macOS and Linux) through [wry](https://github.com/tauri-apps/wry), so the binary stays small.

Every feature and how it works is written up in [docs/FEATURES.md](docs/FEATURES.md). To add a search engine, see [docs/SEARCH-ENGINES.md](docs/SEARCH-ENGINES.md).

Orbit is licensed under the **GNU AGPL v3.0**. It bundles work by 360Digital, Co., Daniel Johnson, the EasyList authors, Raymond Hill and the uBlock Origin contributors, and Kevin Röbert and the ClearURLs contributors. See [CREDITS.md](CREDITS.md), or `orbit://credits` inside the browser.

## 360

- Search engine: `https://360-search.com/search?q=%s`
- Homepage and new tab: Orbit's own new tab page (`orbit://newtab`, SVG icons). Whatever you type in its search box, or in the address bar, is searched with `https://360-search.com/search?q=%s`.
- The menu (the three dots) links to the 360 apps listed in the 360 README: Search, News, Weather, Stocks, Translator, URL shortener, Games, Chat, AI and All apps.
- On Windows, the interface uses the UI templates from [360DigitalCo/360](https://github.com/360DigitalCo/360) and the Didact Gothic font (see below).

## Browser features

| Feature | How |
|---|---|
| Bookmarks | Star in the address bar, Ctrl/Cmd + D. Page: `orbit://bookmarks`. Saved bookmarks also show on the new tab page. |
| History | Saved locally, `orbit://history` (Ctrl/Cmd + H). Search it, remove entries, clear it. `save_history: false` turns it off. |
| Downloads | Files go to your Downloads folder and never overwrite an existing file. Manager at `orbit://downloads` (Ctrl/Cmd + J) with Show in folder. |
| Extensions | `orbit://extensions`. Switch the built-in blocker, cookie banner hiding and link cleaner on or off, and run your own scripts (below). Orbit ships two Chrome extensions of its own, WeBlock and ManyTweaks (Windows only, on by default). It has no extension store. |
| Private window | Menu, or Ctrl/Cmd + Shift + N. A separate Orbit window (its own process) that starts without your bookmarks and history, saves nothing of its own to disk, and uses the web engine's private mode for cookies and cache. |
| Themes | Menu, then Theme: Blue (default), Teal, Violet, Rose, Amber, Graphite. Each follows your system light or dark setting. |
| Tab groups | Right-click a tab, then Add to new group. Click a group's chip to collapse it; right-click it to rename, recolor, ungroup or close. |
| Games, offline | `orbit://games` opens 45 of the 360 games, built into Orbit, no internet needed. Leaderboards, accounts and cloud saves need the online site. |
| New tab page | SVG icons, search box, 360 apps, bookmarks, clock, calculator and a to-do list (saved on your computer). |
| Error pages | If a site cannot be loaded (no Wi-Fi, unknown address, server down), Orbit shows its own "You are offline" / "This site can't be found" / "This site can't be reached" page instead of the web engine's (Edge, on Windows), and retries on its own when the network comes back. It works by noticing that no Orbit script ran on a finished load and then checking the network, so it cannot see HTTP errors such as 404. |
| Pop-ups | `alert()`, `confirm()` and `prompt()` are Orbit's own dialogs and block the page like the real ones. File inputs open Orbit's own file picker. The right-click menu is Orbit's (links, images, selected text, Back/Forward/Reload). Camera, microphone, location, notification, clipboard-read and screen-capture requests are denied without any prompt. Downloads never ask where to save. If a page's security policy blocks Orbit's dialog channel, `alert()` falls back to a small in-page box and `confirm()` and `prompt()` answer "cancel". On Windows the Edge right-click menu, its keyboard shortcuts (print, find, F12) and autofill bubbles are switched off. Still drawn by the engine or OS because wry 0.57 has no hook for them: HTTP sign-in prompts, the "Leave site?" prompt, date, colour and drop-down pickers, and the right-click menu inside cross-origin frames. |
| Settings | `orbit://settings` (menu, then Settings): theme, privacy switches, search engine, startup page, tab sleep, downloads folder, reset. Values are saved in `data.json` and win over `settings.json`. |
| Tab drag and hover | Drag a tab sideways (up and down in the side rail) to reorder it. Hovering a tab shows a card with its title and site. Tabs playing sound show a speaker you can click to mute. |
| Vertical tabs | Menu, then Vertical tabs, or Settings, then Appearance. Tabs move into a column on the left. |
| Split view | Menu, then Split view (Ctrl/Cmd + Shift + S). Two tabs side by side; click a tab in the other half to swap it in. Press again to leave. |
| Look | Settings, then Appearance: accent colour, a background (presets or your own two-colour gradient) and an animations switch. Backgrounds show on Orbit's own pages. |
| Media and downloads | A media button on the toolbar controls whatever plays in any tab (play, pause, skip, mute, back/forward 10 s). A download button shows progress and opens finished files in their folder. Orbit controls media from inside the page; it does not add the Windows media overlay. |
| Notes | `orbit://notes`. Plain-text notes saved on your computer, with search. |
| Apps | Menu, then Install this site as an app. The site opens in its own window with no tabs or toolbar and is listed at `orbit://apps`. Orbit does not create Start menu or desktop shortcuts. |
| Pages | `orbit://version` (also `orbit://about`), `orbit://performance` (also `orbit://memory`; see and sleep tabs), `orbit://apps`, `orbit://notes`. |
| Bookmarks bar and groups | A bar under the toolbar shows your bookmarks. Put bookmarks into groups on `orbit://bookmarks` (or right-click one on the bar); a group shows as a folder with a menu. Ctrl/Cmd + Shift + B shows or hides the bar. |
| Music | `orbit://music`. Free tracks from the Audius public API and internet radio from the Radio Browser community directory. Needs a connection; nothing is stored. Plays while that tab is open. |
| Right-click menus | Links, images, video and audio, selected text, text fields and plain pages each get the usual choices (open, save, copy, search, play/pause, picture in picture, undo/paste, reader, source, inspect). Tabs and the address bar have menus too. Paste depends on what the web engine allows. |
| Smooth loading | Pages fade in instead of flashing white, and pages cannot be dragged past their edges. The address bar hides `https://` until you click it. |
| Welcome tour | First launch opens `orbit://welcome`: look, tab layout, privacy, search engine, shortcuts. Run it again from Settings, About. |
| Command palette | Ctrl/Cmd + Shift + A (or Ctrl/Cmd + Alt + K). Type to run any command, jump to an open tab, open an address or search. |
| Reader mode | Menu, or Ctrl/Cmd + Alt + R. Shows the article as clean text (light, sepia, dark; size and width). Orbit's own simple article finder, so it will not work on every page. |
| Dark pages | Menu, or Ctrl/Cmd + Alt + D. Inverts light websites; images and video stay normal. Switch in Settings. |
| Site chip | The lock, warning or globe at the left of the address bar shows whether the page uses HTTPS. |
| Developer tools | F12, Ctrl/Cmd + Shift + I / J / C. Console, network, elements (edit text and attributes, pick an element), sources, storage and more, written for Orbit. Switch off in Settings. |
| Fingerprint protection | On by default. Adds small random noise to canvas, audio and similar readings and trims identifying details. Switch in Settings. |
| Writing assistant (experimental) | Extensions page, then Experimental. Marks spelling, repeated words, capitals and spacing in text boxes. Built-in rules only, nothing is sent anywhere. |
| TraceGlyph (experimental) | Off by default. Extensions page, then Experimental. Runs the technology detector from mthcht's TraceGlyph and lists results at `orbit://traceglyph`. |

### Your own scripts

Put `.js` files in `scripts/` next to `settings.json` (the Extensions page has an Open scripts folder button). A script runs only on sites named in its `// @match` lines and only in the top frame:

```js
// @name   Example
// @match  https://example.com/*
// @match  *://*.example.org/*
document.title = "Hello from Orbit";
```

Scripts apply to tabs opened or woken after you add or switch them.

Bookmarks, history, downloads, the theme and your to-dos are stored in `data.json` next to `settings.json`.

### How the games work

The games are compiled into the program (`src/games/`, about 26 MB, built by `tools/vendor_games.py`). Orbit runs a small web server on `127.0.0.1` (this computer only, a random free port, GET and HEAD only, bundled files only) and shows the games as `orbit://games/...`. Nothing is written to disk. To refresh them from 360, run `tools/vendor_games.py` (usage is at the top of the file). `dr.html` is left out because it needs the Rapier physics engine from a CDN. Offline, Google Fonts fall back to your system fonts and the games' online sound effects (a few load from mixkit.co) stay silent.

## Windows-only look

Windows builds, and only Windows builds, use:

- **Didact Gothic** for the interface and the credits page.
- **360's ripple buttons** on the toolbar (`buttonTemplate`).
- **360's loading bar** under the toolbar while a page loads (`loadingTemplate`).
- **360's dropdown** for the menu (`dropdownTemplate`) and **confirmation** dialog for Clear browsing data (`confirmationTemplate`).
- **360's docs template** for the credits page (`docsTemplate`).

macOS and Linux get the same features with Orbit's plain styling. The 360 files are copied unmodified into `src/skins/windows/`, each with a header naming the source file and commit.

## Built in, with credit

| Feature | Comes from |
|---|---|
| Ad and tracker blocking (about 53,000 hosts) | EasyList, EasyPrivacy, uBlock filters |
| Element hiding for ads and trackers | EasyList, uBlock filters |
| Cookie and consent banner hiding | EasyList Cookie List, uBlock filters |
| Tracking parameter removal from links and addresses | ClearURLs rules |

`src/filters/` holds the generated data. To refresh it, run `tools/build_filters.py` (usage is at the top of the file), or use the **Update filter lists** workflow, which opens a pull request weekly.

## Other defaults

| Complaint about other browsers | What Orbit does |
|---|---|
| Memory use from piles of tabs | Background tabs sleep after 15 idle minutes and reload when selected (`sleep_after_minutes`, `0` turns it off). Sleeping tabs show in italics. |
| Search engine quietly reverting | Orbit writes `settings.json` once and never touches it again. |
| Telemetry | None. No account, sync service, crash reporter or usage ping. |
| Sponsored tiles, shopping tools, crypto wallets | None exist. The new tab page is your homepage. |
| Pages opening external apps | `mailto:`, `tel:` and custom-scheme links are ignored. |
| Data lingering | `clear_data_on_exit`, or menu, then Clear browsing data. |

## Settings

`settings.json` lives in your user config folder:

- Windows: `%APPDATA%\orbit\Orbit\config\settings.json`
- macOS: `~/Library/Application Support/app.orbit.Orbit/settings.json`
- Linux: `~/.config/orbit/settings.json` (or `$XDG_CONFIG_HOME/orbit/`)

```json
{
  "search_url": "https://360-search.com/search?q=%s",
  "homepage": "orbit://newtab",
  "sleep_after_minutes": 15,
  "block_trackers": true,
  "hide_cookie_banners": true,
  "strip_tracking_params": true,
  "clear_data_on_exit": false,
  "save_history": true
}
```

`search_url` must contain `%s`, which is replaced by the search terms.

## Keys

| Keys | Action |
|---|---|
| Ctrl/Cmd + T | New tab |
| Ctrl/Cmd + W | Close tab |
| Ctrl/Cmd + E | Focus the address bar |
| Ctrl/Cmd + D | Bookmark this page |
| Ctrl/Cmd + H | History |
| Ctrl/Cmd + J | Downloads |
| Ctrl/Cmd + Shift + N | New private window |
| Ctrl/Cmd + R | Reload |
| Alt + Left / Right | Back / Forward |
| Esc | Close the menu or a dialog |

## Building

You need a recent stable Rust toolchain.

- **Windows:** `cargo build --release`. Needs the WebView2 runtime (already part of Windows 11).
- **macOS:** `cargo build --release`.
  - **Orbit.dmg:** `tools/make-macos-dmg.sh <version> <out-dir> <orbit-arm64> <orbit-x86_64>` turns the compiled program file(s) into `Orbit.app` and a drag-to-Applications `Orbit.dmg`; the workflow runs it and publishes one universal `Orbit.dmg`. The disk image is not notarized, so the first time, right-click Orbit and choose Open.
  - **Oldest macOS:** 10.12 (Sierra) on Intel and 11.0 (Big Sur) on Apple silicon, the lowest the Rust toolchain supports. Older systems (such as El Capitan, 10.11) are not supported: Rust's standard library needs 10.12, and their system web engine is too old for Orbit's pages.
- **Linux:** install `libgtk-3-dev libwebkit2gtk-4.1-dev libx11-dev pkg-config`, then `cargo build --release`. Orbit runs through X11 on Linux (XWayland on Wayland desktops).

The binary is `target/release/orbit`.

## Linux & WSL Steps:
- If you're unsure what libraries you have and don't have and do not wanna waste time, here's a single command to run in WSL or your BASH terminal to build:
```bash
sudo apt update && sudo apt install -y build-essential curl git pkg-config clang lld llvm && rustup update stable && rustup target add x86_64-pc-windows-msvc && cargo install --locked cargo-xwin && cargo xwin build --release --target x86_64-pc-windows-msvc
```
### GitHub Actions

`.github/workflows/build.yml` builds Linux, Windows and macOS on every push and uploads each binary as a workflow artifact. Pushing a tag like `v0.1.0` also attaches zipped builds to a GitHub release. Because Orbit is AGPL-3.0, publish the source alongside any binaries you distribute (a GitHub release does this automatically).

## What the blocker is, and is not

Orbit does not run the uBlock Origin extension (it needs Chromium's or Firefox's `webRequest`, which WebView2 and WebKit do not offer). Instead `orbit://ublock` has an engine that reads uBlock Origin's filter syntax, with list subscriptions (uBlock filters, EasyList, EasyPrivacy, any https list), a My filters editor, element hiding, procedural filters (`:has-text`, `:upward`, `:xpath`) and a set of scriptlets (`set-constant`, `abort-on-property-read/write`, `json-prune`, `nowoif`, `no-setTimeout-if`, `prevent-addEventListener`, `remove-attr`, `remove-class`). Enforcement happens inside the page.

- It cannot see every network request the way a native filter engine can, and static tags in a page's initial HTML can fire before they are removed.
- Host rules limited to one kind of request (for example images only) or to specific sites are left out so they cannot break other sites. `redirect`, `csp`, `removeparam` and `replace` rules need a network layer and are skipped by the ad blocker page's engine.
- Element hiding is global for a given rule, so a site-specific exception to a generic rule is not applied.
- On 360's own pages, element hiding is switched off. Network blocking still applies, so Orbit blocks the Google Tag Manager and Cloudflare analytics scripts that 360's pages load.

Treat it as a solid baseline, not a replacement for uBlock Origin.

## Other limits

- A sleeping tab also stops background audio. Keep a tab you are listening to selected, or set `sleep_after_minutes` to `0`.
- `settings.json` is written once and never overwritten, so an older file keeps its old `homepage`; set it to `orbit://newtab` to get the new tab page.
- Switches on the Extensions page override `settings.json` for the three built-in features.
- No bookmark folders or import from other browsers yet. Tab groups last for the session.
- Third-party iframes can call the browser's tab shortcuts (new tab, close tab, reload). Only the visible tab is honoured.


## People, guests and importing

- `orbit://profile` is your user page: name, colour, other people, a Guest window, and bookmark import.
- With more than one person set up, Orbit opens a "Who's using Orbit?" picker (`orbit://profiles`). `--profile <id>`, `--guest` and `--setup` do the same from the command line.
- Each person has their own bookmarks, history, downloads and settings. On Windows (WebView2) and Linux (WebKitGTK) cookies and site logins are separate too; on macOS they are shared. A Guest window keeps nothing.
- Import reads bookmarks from Chrome, Edge, Brave, Vivaldi, Opera and Chromium, or from any exported bookmarks HTML file. History and saved passwords are not imported.
- Settings has Colour mode (system, light, dark) and a custom new tab background (PNG, JPG, GIF or WebP, up to 6 MB).
