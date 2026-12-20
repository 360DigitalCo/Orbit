# Orbit features

What each part of Orbit does and how to use it. Orbit draws pages with the web engine your system provides (see [Web platform](#web-platform)); everything else on this page is Orbit's own. Shortcuts use Ctrl; on macOS use Cmd. For who wrote the parts Orbit is built from, see [CREDITS.md](../CREDITS.md). Settings, file locations and build notes are in the [README](../README.md).

## Contents

1. [Tabs and windows](#tabs-and-windows)
2. [Address bar and search](#address-bar-and-search)
3. [Pages and reading](#pages-and-reading)
4. [Right-click menu](#right-click-menu)
5. [Blocking and filters](#blocking-and-filters)
6. [Permissions and your data](#permissions-and-your-data)
7. [Passwords and autofill](#passwords-and-autofill)
8. [360 account](#360-account)
9. [Developer tools](#developer-tools)
10. [Built-in pages and apps](#built-in-pages-and-apps)
11. [Appearance and language](#appearance-and-language)
12. [Keyboard shortcuts](#keyboard-shortcuts)
13. [orbit:// pages](#orbit-pages)
14. [Web platform](#web-platform)
15. [Orbit for Android](#orbit-for-android)

# Browsing

## Tabs and windows

### New tab page

Opens `orbit://newtab`: search box, shortcuts, a clock, a calculator and a to-do list. Searches go through the search engine you picked.

**Customize** (button at the bottom right): pick a background (solid colour, gradient or your own image, which stays on this computer), a colour scheme for this page (Auto, Light, Dark), an accent colour, and which widgets show and where they sit (move up/down or between three columns). Reset restores the defaults.

Shortcut: `Ctrl+T`

### Open links in the background

Ctrl-click (Cmd-click on a Mac) or middle-click a link, or choose Open link in new tab from the right-click menu, to open it in a new tab beside the current one without leaving the page you are reading. Links with `target="_blank"` and `window.open()` still open in front, as in Chrome.

### Tab look, icons and closing

Tabs are drawn like the sides of folders along the top: the open tab is taller and curves into the toolbar. Each tab shows the site's icon (taken from the page's own `<link rel="icon">`, or `/favicon.ico`), and a tab shrinks away when you close it.

### Pinned tabs and groups

Pin a tab from its menu to keep it small at the start of the strip. Put tabs in a group, name it and give it one of eight colours; groups collapse.

### Tab hover card

Hold the pointer over a tab to see its title, address, the site icon, the page's own preview image when it has one, and about how much memory the page uses. The memory figure is the script heap the engine reports for the page, so it is a lower bound for the whole tab. A sleeping tab shows that it uses none. Orbit cannot take a screenshot of a tab with the web view it is built on, so the preview is the page's own image rather than a picture of its current state.

### Drag to reorder

Drag a tab to move it, or out of the group it is in.

### Workspaces

A workspace is a named set of tabs. Only the tabs of the current workspace show in the tab strip, so work, school and play do not mix. The workspace button appears at the left of the strip once you have made a second workspace; before that, use the command palette ("Workspaces: new workspace"). The button's menu switches workspaces, makes a new one, renames the current one or deletes it (its tabs move to Main; Main cannot be deleted). Right-click a tab, then "Move to workspace", to move it. Ctrl+Tab, Ctrl+1 to 8 and Ctrl+9 only walk through the current workspace. Workspaces and which tab belongs to which are kept with the session. At most 12 workspaces.

### Vertical tabs

Moves the tab strip to a side rail. Turn it on in Settings, or from the command palette.

### Preload pages

Orbit prepares the page you are likely to open next, as Chrome does. Pointing at a link for a moment fetches that page ahead of time (the engine's speculation rules, same site only, never logout, delete, cart or download links, and not when the system asks to save data), and the connection to another site's server is opened as your pointer reaches its link. Turn it off in Settings, Performance. Orbit does not pre-render pages, because that would run a page's scripts before you chose it.

### Keep Orbit ready

Off by default. In Settings, Performance, "Keep Orbit ready after closing" makes the close button hide the window and leave Orbit running, so starting it again shows the window straight away (a second launch hands its link to the running one). Exit in the menu really quits. Start Orbit with `--background` to have it ready and hidden from the moment you sign in, for example from a shortcut in the Startup folder.

### Tab sleeping

Background tabs are dropped from memory after the number of minutes you choose (Settings, Performance) and reload from their address when you select them. Pinned and audible tabs stay awake.

### Split view

Shows two pages side by side.

Shortcut: `Ctrl+Shift+S`

### Reopen, duplicate, close others

Reopen the last closed tab, duplicate a tab, or close every tab but one, from the tab menu.

Shortcut: `Ctrl+Shift+T`

### Private windows

A private window is a second Orbit process that keeps nothing on disk: no history, cookies or site data.

Shortcut: `Ctrl+Shift+N`

### Profiles and guest

Each person has their own bookmarks, history, passwords and settings. Click your picture at the right of the toolbar for a menu with your name, the other profiles (click one to open it in its own window), Manage profiles, Add profile and Browse as Guest. When more than one is set up, Orbit asks who is browsing at start. Guest sessions keep nothing.

```
orbit://profile
orbit://profiles
```

### Session restore

Settings, On startup: continue where you left off, or start fresh with the page you choose.

### Install a site as an app

Opens a site in its own window without the tab strip. Installed apps are listed at `orbit://apps`.

```
orbit --app https://example.com
```

## Address bar and search

### Search or address

Type an address or search words in the address bar. Suggestions from your history, bookmarks and open tabs appear as you type; matching runs on your computer.

Shortcut: `Ctrl+L`

### Search engines

The default is 360 Search, made by the team behind Orbit. Every place that offers a choice of search engine (Settings and the welcome tour) reads the list from [`src/search-engines.json`](../src/search-engines.json) and shows each engine with its site icon. Pick one, or type your own address with `%s` where the words go. To add an engine to Orbit, add one line to that file and open a pull request; see [SEARCH-ENGINES.md](SEARCH-ENGINES.md). To add one for yourself only, put a file with the same format called `search-engines.json` in Orbit's settings folder.

```
https://example.com/search?q=%s
```

### Command palette

Type a command or the name of an open tab: new window, reader mode, developer tools, clear data, and every Orbit page.

Shortcut: `Ctrl+Shift+A`

### Site information

The icon at the left of the address bar shows whether the page uses HTTPS: a lock, a warning or a globe.

Clicking it opens a panel like Chrome's: whether the connection is secure, a **Certificate** row (opens the viewer below), **Cookies and site data** with the number of cookies the site has set, a button that deletes that site's cookies, local storage and session storage, one drop-down per permission (camera, microphone, location, notifications, clipboard, pop-ups) set to Ask, Allow or Block for just this site, and a link to all site settings.

### Certificates

`orbit://certificates` is both the certificate viewer and the certificate manager. It shows the whole chain a site presents (issued to, issued by, validity, serial number, signature, key, SHA-256 fingerprint, alternative names), can save any certificate in the chain as a PEM file to the Downloads folder, and can look up any site by name. The list of certificates you have looked at lives in memory only and is gone when Orbit closes. For trusted authorities it opens the operating system's own manager (Windows certificate manager or Keychain Access): Orbit uses the system's trust store, so adding or removing an authority there is the way to change what Orbit trusts.

Certificates are read by a separate handshake that sends nothing, so this is a second opinion that uses the Mozilla root list built into Orbit. It only runs for a page that has already failed to load, and when you ask for a site's certificate.

### Error pages

When a page cannot load, Orbit shows its own page and works out why: offline, name not found, connection refused, timed out, reset, secure connection failed, or one of six certificate problems (expired, not yet valid, wrong site name, self-signed, untrusted authority, revoked). A certificate error shows "Your connection isn't private" with an Advanced panel (who the certificate was issued to and by, the dates, a link to the viewer). Orbit does not offer to continue to a site whose certificate is invalid, and keeps no exceptions list.

### View source

Opens the page's source in a new tab with a black background and white text. Orbit asks for the source itself; a page cannot open a source tab on its own.

```
view-source:https://example.com
```

Shortcut: `Ctrl+U`

### Orbit pages

Addresses starting `orbit://` open Orbit's own pages. They cannot be opened by a web page.

Address: `orbit://settings`

## Pages and reading

### Reader mode

Strips a page down to its article text with a size and theme you can change.

Shortcut: `Ctrl+Alt+R`

### Find in page

Highlights every match, shows the count and jumps between them.

Shortcut: `Ctrl+F`

### Zoom

Per-site zoom from 25% to 500%. Pages on one site share a level, and it is still there the next time you visit.

Shortcut: `Ctrl+ +`, `Ctrl+ −`, `Ctrl+0`

### Dark pages

Darkens light pages. A switch in Settings, or the shortcut.

Shortcut: `Ctrl+Alt+D`

### Page translator

Translate a whole page or a selection. When a page is in another language than yours, a bar offers to translate it. Translation uses the 360 translator; Orbit sends the text to be translated, nothing else.

### Picture in picture

Floats a video above other windows. Right-click a video, or use the command palette.

### Save page as…

Saves the page to a file you choose.

Shortcut: `Ctrl+S`

### Screenshot and markup

Menu, then Screenshot (`Ctrl+Shift+X`), or "Screenshot of the whole page" (also in the command palette). Orbit opens `orbit://screenshot` with the picture. Tools: crop, pen, highlighter, arrow, line, rectangle, ellipse, text, and blur/hide (blocky, not reversible). Colours, size, undo and redo. Copy puts the picture on the clipboard; Save PNG writes it to the Downloads folder. The picture is drawn again from the page's own text and styles (html-to-image, MIT), so it is an approximation: images from other sites that forbid copying, some web fonts, video and fixed headers on a scrolled page can differ from what you saw. Only web pages (not `orbit://` pages) can be captured. The picture is not kept after you close the tab.

### Print

Prints through Orbit's own preview. Choose Save as PDF as the printer for a PDF.

Shortcut: `Ctrl+P`

### PDF viewer

PDF addresses open in Orbit's own viewer instead of the engine's. A Pages button opens a strip of page pictures on the left (click one to jump there), the arrows and the page box move between pages, Alt+PageUp and Alt+PageDown do the same from the keyboard, and the viewer follows light and dark.

### Full screen

Hides the toolbar. Press the key again, or Esc, to leave.

Shortcut: `F11`

### Read aloud

Right-click selected text and choose Read aloud. The same entry stops it.

## Right-click menu

### Links

Open in new tab, save link as…, copy link address, QR code for this link, save to reading list and copy link text.

### Images

Open or save the image, copy the image or its address, and search the image with Google Lens.

### Video and audio

Open or save the media, copy its address, and picture in picture.

### Selected text

Copy, search 360 for the selection, translate the selection, open a selected link, and copy a link that highlights the text.

### Text boxes

Undo, redo, cut, copy, paste, paste as plain text and select all.

# Privacy and security

## Blocking and filters

### Ads and trackers

Requests to hosts on the bundled block lists (EasyList, EasyPrivacy and others) are cancelled before they load. One switch in Settings, Privacy and security.

### Ad blocker engine

Reads uBlock Origin's filter syntax: network rules, element hiding, scriptlets and procedural filters. Turn lists on and off, add your own filters, and see rule counts.

Address: `orbit://ublock`

### Cookie banners

Hides cookie-consent pop-ups on sites the filter lists know.

### Tracking parameters

Removes `utm_*`, `fbclid`, `gclid` and many others from addresses you open, copy or share, using the ClearURLs rules.

### Secure DNS (DNS over HTTPS)

Settings, then Privacy, then Secure DNS. Cloudflare (`cloudflare-dns.com`) is the default; Quad9, Mullvad, AdGuard, your own `https://` server, or the system's DNS can be chosen instead. **Windows only**: the setting is passed to the Edge web engine at start-up (`DnsOverHttps` feature with fallback on, so a network that blocks DoH still loads pages through the normal DNS rather than failing). It takes effect the next time Orbit starts. macOS and Linux web engines have no such switch and use the system's DNS; the setting says so there. Not verified on a real Windows machine: if the engine ignores the setting, pages still load normally.

### Always use HTTPS

Tries the secure version of an `http://` address first. If it does not answer, Orbit leaves the page as it was.

### Fingerprint protection

Adds noise to canvas, audio and font measurements that sites use to recognise your browser, and trims details like the hardware report.

## Permissions and your data

### Site permissions

A site can ask, but only you can say yes: Orbit words the question itself and records your answer; see [SECURITY.md](../SECURITY.md).

Camera, microphone, location, notifications and clipboard reading are asked about by Orbit before the engine is involved. Answers are kept per site and can be changed any time.

Address: `orbit://permissions`

### Clear browsing data

Remove history, downloads, cookies and cache for the last hour, day, week or all time.

Address: `orbit://privacy`

Shortcut: `Ctrl+Shift+Del`

### Clear data when Orbit closes

Optional. Removes history and site data each time Orbit exits.

### Orbit's own dialogs

Alerts, confirms, prompts, file pickers and menus are drawn by Orbit, not by the system or web engine.

### Passkeys and security keys

Handled by the system. Orbit never sees them. Whether they work depends on the web engine and your device.

## Passwords and autofill

### Password vault

Logins are encrypted on your computer with a key made from your master password (Argon2id, then ChaCha20-Poly1305). The vault locks itself after 30 idle minutes.

Address: `orbit://passwords`

### Password checkup

Finds passwords that appear in data breaches, are reused or are weak. Only the first five characters of each password's SHA-1 hash leave your computer (Pwned Passwords range search).

### Autofill

Saved logins are offered only to the page they belong to, and only while the vault is open. Addresses and payment cards are filled in only after you say yes on a site.

Address: `orbit://autofill`

### Payment cards

Card numbers are encrypted in the vault and never shown in full.

# Account and sync

## 360 account

### Sign in

Sign in with your 360 account from Settings or the profile page. Your profile picture and name come from the account.

Address: `orbit://profile`

### Sync

Bookmarks, the sealed password copy and open tabs sync between devices. Browsing history syncs only if you turn it on. Orbit writes as little as it can.

### Send page to your devices

Sends the current page to your other signed-in devices. They check for new pages every 40 seconds.

### Sealed password copy

The server only ever holds an encrypted copy. It cannot be read without your master password.

# Tools

## Developer tools

### Orbit DevTools

Panels for Elements, Console, Network, Sources, Storage and Performance, written for Orbit. Turn them on in Settings, Privacy and security.

Shortcut: `F12`

### Task manager

Lists open tabs with their memory and lets you end one.

Address: `orbit://performance`

Shortcut: `Shift+Esc`

### TraceGlyph (experimental)

Lists the technologies a site uses: frameworks, servers and analytics. Page scripts can fake these reports, so treat the list as a hint.

Address: `orbit://traceglyph`

### Writing assistant (experimental)

Spelling and grammar hints in text boxes. It runs on the page; nothing you type is sent anywhere.

## Built-in pages and apps

### Bookmarks

Save with the star. Organise in folders, search and import. The bookmarks bar shows your favourites.

Address: `orbit://bookmarks`

Shortcut: `Ctrl+D`

### History

Search by title or address, grouped by day. Bookmarked pages show a star and come first in search results. Switch it off in Settings.

Address: `orbit://history`

Shortcut: `Ctrl+H`

### Downloads

Shows progress, opens files and their folder, and can be searched. A button in the toolbar shows active downloads.

Address: `orbit://downloads`

Shortcut: `Ctrl+J`

### Reading list

Pages saved for later.

Address: `orbit://reading`

### Notes

Plain text notes kept with your profile.

Address: `orbit://notes`

### Games

45 browser games bundled so they work offline.

Address: `orbit://games`

### Music

Plays tracks from Audius and radio stations from the Radio Browser directory. Orbit only streams them and stores nothing.

Address: `orbit://music`

### Import

Brings in bookmarks and history from other browsers during setup or later from Settings.

### Welcome tour

Setup for region, import, look, layout, privacy, search and start-up behaviour.

Address: `orbit://welcome`

# Customize

## Appearance and language

### Colour mode

Same as system, light or dark. Orbit's own pages follow it.

### Accent colour

Blue, teal, violet, rose, amber or graphite.

### Backgrounds

Choose a preset, a two-colour gradient, or your own picture or GIF for the new tab page.

Example value: `grad:#aabbcc,#112233`

### Animations

Springy tab opening, drag and hover effects. Switch them off in Settings, or with your system's reduce motion setting.

### Language and region

Your language sets translation targets. Your region sets spelling (colour or color) in Orbit's own pages.

### Default browser

Make Orbit the program that opens web links.

# Reference

## Keyboard shortcuts

| Action | Shortcut |
|---|---|
| New tab | `Ctrl+T` |
| New window | `Ctrl+N` |
| New private window | `Ctrl+Shift+N` |
| Close tab | `Ctrl+W` |
| Reopen closed tab | `Ctrl+Shift+T` |
| Next tab | `Ctrl+Tab` |
| Previous tab | `Ctrl+Shift+Tab` |
| Go to tab 1 to 8 | `Ctrl+1 … 8` |
| Last tab | `Ctrl+9` |
| Move tab left or right | `Ctrl+Shift+PgUp / PgDn` |
| Focus the address bar | `Ctrl+L`, `Ctrl+E`, `Ctrl+K`, `Alt+D`, `F6` |
| Back, forward | `Alt+← / Alt+→` |
| Home | `Alt+Home` |
| Reload | `Ctrl+R`, `F5` |
| Reload ignoring cache | `Ctrl+Shift+R`, `Shift+F5` |
| Bookmark this page | `Ctrl+D` |
| Bookmark all tabs | `Ctrl+Shift+D` |
| Bookmarks bar on or off | `Ctrl+Shift+B` |
| Bookmarks | `Ctrl+Shift+O` |
| History | `Ctrl+H` |
| Downloads | `Ctrl+J` |
| Find in page | `Ctrl+F` |
| View source | `Ctrl+U` |
| Print | `Ctrl+P` |
| Save page as | `Ctrl+S` |
| Settings | `Ctrl+,` |
| Zoom in, out, reset | `Ctrl++ / Ctrl+− / Ctrl+0` |
| Full screen | `F11` |
| Developer tools | `F12` |
| Task manager | `Shift+Esc` |
| Clear browsing data | `Ctrl+Shift+Del` |
| Split view | `Ctrl+Shift+S` |
| Screenshot | `Ctrl+Shift+X` |
| Reader mode | `Ctrl+Alt+R` |
| Dark pages on or off | `Ctrl+Alt+D` |
| Command palette | `Ctrl+Shift+A`, `Ctrl+Alt+K` |

On macOS, Cmd takes the place of Ctrl.

## orbit:// pages

| Address | Page |
|---|---|
| `orbit://newtab` | New tab page |
| `orbit://bookmarks` | Bookmarks |
| `orbit://history` | History |
| `orbit://downloads` | Downloads |
| `orbit://settings` | Settings |
| `orbit://passwords` | Password vault |
| `orbit://autofill` | Addresses and cards |
| `orbit://permissions` | Site permissions |
| `orbit://privacy` | Clear browsing data |
| `orbit://ublock` | Ad blocker |
| `orbit://extensions` | Extensions and your scripts |
| `orbit://traceglyph` | TraceGlyph |
| `orbit://reading` | Reading list |
| `orbit://notes` | Notes |
| `orbit://apps` | Installed apps |
| `orbit://performance` | Task manager |
| `orbit://music` | Music |
| `orbit://games` | Games |
| `orbit://profile` | Your profile |
| `orbit://profiles` | Who is browsing |
| `orbit://welcome` | Welcome tour |
| `orbit://version` | About Orbit |
| `orbit://credits` | Credits and licences |

## Web platform

Orbit draws pages with the web engine your system already has. This says what Orbit adds and what comes from the engine.

### Web Install API _(Orbit)_

Orbit adds `navigator.install()` and the `<install>` element when the engine does not have them. Both need a click or tap, ask you first, and then add the site to Orbit's Apps. Installing an app from another site shows that site's name in the question.

```html
<!-- declarative -->
<install installurl="https://example.com" manifestid="my-app-id"></install>

// imperative, inside a click handler
button.addEventListener('click', async () => {
  if ('install' in navigator) await navigator.install('https://example.com', 'my-app-id');
});
```

### CSS, SVG and JavaScript APIs _(Engine)_

Orbit does not bring its own engine. New CSS selectors, layout keywords, SVG attributes and APIs arrive with the engine your system provides, and work as soon as that engine does.

### Windows _(Engine)_

Microsoft Edge WebView2 (Chromium). It updates itself with the WebView2 runtime, so Chrome features appear there after Microsoft ships them.

### Linux _(Engine)_

WebKitGTK, updated through your distribution.

### macOS _(Engine)_

The system WebKit, updated with macOS.

### Android _(Engine)_

Android System WebView, updated through Google Play. Chrome-only APIs such as WebHID depend on what the installed WebView offers.

### Permissions Policy _(Engine)_

Orbit does not change `Permissions-Policy` headers. Features such as `focus-without-user-activation` follow the engine.

```http
Permissions-Policy: focus-without-user-activation=(self)
```

Chrome 158 entered beta on 28 October 2026. Of its new web-platform features (the Web Install API, `::highlight(*)`, media-playback pseudo-classes, `flow-start`/`flow-end`, SVG `object-fit`, WebTransport and others), only the Web Install API needed code in Orbit. The rest arrive with the engine. Source: developer.chrome.com, Chrome 158 beta notes.

### Menu (three dots)

Laid out like Chrome's 2026 menu: New tab, New window and Private as three tiles on top, a "Your Orbit" card (Passwords, History, Downloads, Bookmarks, Reading list, Notes, Apps, Extensions, Delete browsing data), a "Tools and actions" group (Zoom with full screen, Print, Find, Reader, Dark pages, Screenshot, and a More tools list that opens in place), and Exit, Settings and Help pinned along the bottom. While the menu is open the three dots turn, shrink away and become the Orbit mark; closing reverses it. The animation is Orbit's own design (no public description of Chrome's exists to copy) and is off when Orbit's motion setting is off or the system asks for reduced motion.

## Orbit for Android

### Native screens

Settings, History, Bookmarks, Downloads, Passwords, Autofill, Site permissions, Reading list, Notes, About and TraceGlyph are built from Android views, so they follow the phone's font size, display size and light or dark theme.

### Address bar position

Put the address bar at the top or the bottom. It can hide while you scroll.

### Tab switcher

A card grid of tabs with groups and a close-all action. A Tabs / Private switch at the top (like Chrome's Tabs / Incognito toggle) shows either normal or private tabs, and the button turns into New private tab in the private view. Swipe down on the address bar to open it, or swipe sideways on the bar to change tab.

### Menu

Laid out like Chrome's: New tab, New private tab, Bookmarks, History, Recently closed (last 10 tabs), Downloads, Delete browsing data, then page actions (Translate, Find in page, Desktop site, Add to home screen). Everything else (reader, listen, QR, send to devices, print, screenshot, view source, dev tools, split view, notes, music, passwords and so on) is under More tools.

### New tab page

A thick search box with a mic button, and up to eight shortcuts in a rounded card. Press and hold a shortcut to edit or remove it; the dashed tile adds one. Until you change them, shortcuts are your bookmarks plus a few defaults.

### Loading bar

A thin rounded bar under the address bar, in the accent colour.

### Screenshot and markup

Menu, then Screenshot and markup. Opens the part of the page on screen in an editor: pen, highlighter, arrow, line, rectangle, ellipse, text, blur/hide and crop, with colours, size, undo and redo. Save to Pictures/Orbit (Android 10 or newer). Unlike desktop it cannot capture the whole page, only what is on screen, and there is no copy button.

### Translate, Lens and share

Translate a page or selection, search an image with Lens, share a link or image.

### Workspaces

The tab switcher has a row of workspace chips (Main and your own). Each workspace is a separate set of tabs: the tab count, swiping the address bar between tabs, Close all and Close other tabs only touch the current one. Long-press a tab, then Move to workspace. Long-press a workspace chip to rename or delete it (its tabs move to Main). Up to 12. Saved with the session.

### Secure DNS

Settings, then Privacy and security, then Secure DNS shows what Android's Private DNS is set to and helps you set it to Cloudflare (`one.one.one.one`). Android web views cannot choose their own DNS, so this is the phone's setting, not something Orbit can switch on for you.

### Fingerprint protection

The same script as desktop (canvas, audio and device readings vary a little per site), on by default. Without an extra library Android offers no run-before-the-page hook, so it runs as the page starts: a script that reads these values first, and frames inside the page, are not covered.

### Tabs sleep

Settings, then Speed and memory. Pages unused for ten minutes are let go once more than four are open, and load again when you open them. Private tabs and Orbit's own pages are never put to sleep. A page playing sound in the background stops.

### Same privacy features

Ad and tracker blocking, HTTPS-only, link cleaning, per-site permissions, the password vault and password checkup, as on desktop.


## Bundled Chrome extensions (Windows)

Orbit carries two Chrome (Manifest V3) extensions inside `orbit.exe` and loads them through WebView2's extension support:

- **WeBlock** (MIT, 360Digital, Co.): ad, tracker and annoyance blocking from public filter lists, tracking-parameter stripping, YouTube and Google vignette handling.
- **ManyTweaks** (MIT, 360Digital, Co.): per-site fonts, dark or light mode, hidden elements and saved preferences. Press Alt+Shift+T on a page to open its panel.

Both are on by default. Switch them on or off under `orbit://extensions`; the change applies at the next start. How it works:

- Each `extensions/<name>.zip` in the source tree is embedded by `build.rs`. At start, Orbit unpacks the switched-on ones into the profile's `extensions` folder and gives that folder to WebView2. To add another bundled extension, drop its zip (manifest at the zip's top level) into `extensions/` and rebuild.
- WebView2 remembers installed extensions, so a switched-off extension is replaced by an empty stub rather than deleted.
- If a start does not reach the toolbar, the next start turns the extensions off (`extensions.off` in the profile folder) until a switch on the Extensions page is flipped.
- Not available in private windows, and not on macOS or Linux: their web engines have no Chrome extension support.
- WebView2 shows no toolbar button or popup for extensions, so extensions are used through what they do to the page (WeBlock) or an in-page panel (ManyTweaks).

## Chrome Web Store extensions (Windows)

`orbit://extensions` can install extensions from the Chrome Web Store (`src/webstore.rs`). Paste a Web Store address or a 32 letter extension ID. Nothing is contacted until you press Install, Check for updates or Update.

- **Version.** Orbit asks `versionhistory.googleapis.com` for the current stable Chrome and uses it as `prodversion`, because Google's update server answers "204 No Content" to a version it thinks is too old. If that service is unreachable it uses a built-in fallback number.
- **Download.** The CRX3 file comes from `clients2.google.com/service/update2/crx` over HTTPS (size capped at 256 MB).
- **Checks before unpacking.** Cr24 version 3 header, protobuf `CrxFileHeader`, the signed header's 16 byte `crx_id`, one signer key (RSA or ECDSA P-256) whose SHA-256 starts with that `crx_id`, that key's signature over the archive, and the resulting ID (nibbles written as a to p) equal to the ID asked for. This proves the package belongs to the developer key that owns the ID and was not changed. It does not prove Google served it: Chrome also checks a Google signature with a key built into Chrome, which Orbit does not carry.
- **Unpacking.** Zip Slip safe (no `..`, absolute paths, drive letters, `:`, backslashes or links), at most 20,000 files and 768 MB, Manifest V2 or V3. `__MSG_` names are read from `_locales`. The signer's public key is written into `manifest.json` as `key` so the extension keeps its real store ID.
- **Layout.** Versions are kept in `<profile>/extensions-store/<id>/<version>/` and listed in `<profile>/webstore.json`. They are not kept inside `extensions/`, because wry gives every entry of that folder to WebView2 as an extension root. At start `webstore::materialize` copies the active version of each switched-on extension into `extensions/<id>/` and leaves an empty stub for switched-off or removed ones (WebView2 remembers extensions). The crash-recovery switch `extensions.off` covers these too.
- **Updates.** Check for updates asks the same update server for each installed extension and lists newer versions; Update downloads and installs them. Changes apply at the next start.
- WebView2 supports only part of Chrome's extension API, so some extensions will not fully work.
- Orbit's own tracker blocker stays separate and can be switched off on the same page if you only want WeBlock's lists.

## Firefox Add-ons (experimental, Windows)

The same box on `orbit://extensions` also takes an addons.mozilla.org address (`.../addon/<name>/`) or `amo:<name>` (`src/amo.rs`). The add-on is stored as `amo-<name>`.

- **Download and checks.** Orbit asks `addons.mozilla.org/api/v5` for the current version, downloads the `.xpi` (only from Mozilla's own hosts over HTTPS), and compares its SHA-256 with the hash in Mozilla's answer. It also requires Mozilla's signature files (`META-INF/mozilla.rsa`, `cose.sig` or `mozilla.sf`) in the file. Orbit does not check the PKCS#7 or COSE signature itself, so the protection is Mozilla's checksum over HTTPS. Only extensions are accepted (no themes, dictionaries or language packs).
- **Adapting.** Orbit's engine is Chromium, so the unpacked add-on is converted: Manifest V2 becomes V3 (`browser_action` to `action`, host patterns to `host_permissions`, `web_accessible_resources` to objects), `menus` becomes `contextMenus`, Firefox-only keys and permissions are dropped, background scripts run as a generated service worker (`orbit-bg.js`), and a tiny `orbit-shim.js` makes `browser` an alias of `chrome` for content scripts and the add-on's own pages. Versions Chromium would refuse (such as `1.0beta1`) are reduced to numbers, with Mozilla's string kept as `version_name`.
- **Honesty.** Everything Orbit changed or dropped is shown under the add-on's name. Request-blocking add-ons that need `webRequestBlocking`, and anything that needs a background page or other Firefox-only features, will not work fully.
- **Updates.** Check for updates compares Mozilla's current version string with the installed one; layout, switch and removal behave as for Chrome Web Store extensions.

## WeBlock rules and YouTube handling (all platforms)
The uBlock-style engine also loads WeBlock's own rules (`src/filters/weblock.txt`) and, on youtube.com in the top frame, WeBlock's YouTube script
(`src/weblock/youtube.js`). It removes ad data from YouTube's responses before the player reads it, skips an ad that still plays, takes down the
"ad blockers are not allowed" wall and nudges a stalled player a few times. YouTube changes its pages often, so this needs upkeep: when ads
come back, the key lists at the top of that file are where to look. Switch it off with the ad blocker switch on `orbit://ublock`.

## Glide (all platforms, off by default)
Extensions page, "Glide": a smooth text caret, a custom mouse pointer with shake-to-find, a trail and a focus ring that glides between controls.
Settings: `orbit://glide` (paused sites are listed there). Turning Glide on applies to tabs opened afterwards; turning settings
down or off updates open tabs at once. Frames inside a page are updated on their next load. Not available on Orbit's own pages.

## ManyTweaks (all platforms, off by default)
Extensions page, "ManyTweaks": per-site dark or light mode, fonts, page options, hidden parts of a page (with an element picker), ready-made
QuickTweaks (cookie banners, Shorts, promoted posts and more), allow right-click, and saving any picture as a clean PNG. Open its panel with
Alt+Shift+M or the small tab at the edge of a page. The saved-sites list, export and import are at `orbit://manytweaks`. Turning it on applies
to tabs opened afterwards; settings changes reach open tabs at once. Settings are shared by all tabs and kept in `tweaks.json` in the profile
folder. Two items are added to the right-click menu of pictures ("Save as clean PNG", "Save as PNG without flat background").
Pictures from other sites are downloaded by Orbit, not by the page: only http and https, never addresses on this computer or its network
(localhost, private ranges, link-local, mapped IPv6), redirects are checked one by one, 40 MB at most. The address is checked before the
download starts, so a site that changes its DNS answer in between could still get through (a known limit). ManyTweaks runs only in the top frame
of http and https pages. A page whose security policy blocks Orbit's settings request uses the settings it was opened with.
