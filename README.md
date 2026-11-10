# Orbit

A fast, private web browser from 360Digital, Co., written in Rust. It uses the web engine your operating system already ships (WebView2 on Windows, WebKit on macOS and Linux) through [wry](https://github.com/tauri-apps/wry), so the binary stays small.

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
| Extensions | `orbit://extensions`. Switch the built-in blocker, cookie banner hiding and link cleaner on or off, and run your own scripts (below). Orbit cannot load Chrome extensions. |
| Private window | Menu, or Ctrl/Cmd + Shift + N. A separate Orbit window (its own process) that starts without your bookmarks and history, saves nothing of its own to disk, and uses the web engine's private mode for cookies and cache. |
| Themes | Menu, then Theme: Blue (default), Teal, Violet, Rose, Amber, Graphite. Each follows your system light or dark setting. |
| Tab groups | Right-click a tab, then Add to new group. Click a group's chip to collapse it; right-click it to rename, recolor, ungroup or close. |
| Games, offline | `orbit://games` opens 45 of the 360 games, built into Orbit, no internet needed. Leaderboards, accounts and cloud saves need the online site. |
| New tab page | SVG icons, search box, 360 apps, bookmarks, clock, calculator and a to-do list (saved on your computer). |
| Error pages | If a site cannot be loaded (no Wi-Fi, unknown address, server down), Orbit shows its own "You are offline" / "This site can't be found" / "This site can't be reached" page instead of the web engine's (Edge, on Windows), and retries on its own when the network comes back. It works by noticing that no Orbit script ran on a finished load and then checking the network, so it cannot see HTTP errors such as 404. |
| Pop-ups | `alert()` is drawn by Orbit. `confirm()`, `prompt()`, permission prompts, file pickers, sign-in prompts and right-click menus still come from the web engine or the OS: the web view library gives Orbit no hook for them. |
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
- **Linux:** install `libgtk-3-dev libwebkit2gtk-4.1-dev libx11-dev pkg-config`, then `cargo build --release`. Orbit runs through X11 on Linux (XWayland on Wayland desktops).

The binary is `target/release/orbit`.

### GitHub Actions

`.github/workflows/build.yml` builds Linux, Windows and macOS on every push and uploads each binary as a workflow artifact. Pushing a tag like `v0.1.0` also attaches zipped builds to a GitHub release. Because Orbit is AGPL-3.0, publish the source alongside any binaries you distribute (a GitHub release does this automatically).

## What the blocker is, and is not

Orbit does not run uBlock Origin. It reads plain host rules and plain element-hiding rules from the same lists and applies them from inside the page and by refusing navigations.

- It cannot see every network request the way a native filter engine can, and static tags in a page's initial HTML can fire before they are removed.
- Host rules limited to one kind of request (for example images only) or to specific sites are left out so they cannot break other sites. Scriptlets, procedural cosmetic filters and `redirect` rules are not supported.
- Element hiding is global for a given rule, so a site-specific exception to a generic rule is not applied.
- On 360's own pages, element hiding is switched off. Network blocking still applies, so Orbit blocks the Google Tag Manager and Cloudflare analytics scripts that 360's pages load.

Treat it as a solid baseline, not a replacement for uBlock Origin.

## Other limits

- A sleeping tab also stops background audio. Keep a tab you are listening to selected, or set `sleep_after_minutes` to `0`.
- Settings are still edited in `settings.json`, there is no settings page yet. `settings.json` is written once and never overwritten, so an older file keeps its old `homepage`; set it to `orbit://newtab` to get the new tab page.
- Switches on the Extensions page override `settings.json` for the three built-in features.
- No bookmark folders or import from other browsers yet. Tab groups last for the session.
- Third-party iframes can call the browser's tab shortcuts (new tab, close tab, reload). Only the visible tab is honoured.
