# Orbit on Servo

Goal: stop depending on Chromium (WebView2 on Windows, the system WebView on Android) by drawing
pages with [Servo](https://servo.org), an independent engine written in Rust. This file is the
plan and the list of things we know and do not know. The experiment lives in `servo-spike/`; the
shipping browser in `src/` is untouched until Servo can replace it.

## What we know (checked November 2026)

- Servo publishes an embedding crate (`servo` on crates.io; first release 0.1.0 in April 2026, 0.8.0
  by November). It is **not 1.0**: expect breaking API changes in the monthly releases. Servo also
  offers an LTS line for embedders who want upgrades twice a year.
- One `Servo` instance per process (a second `build()` panics). Every tab is a `WebView` made from
  the same instance. Servo is `!Send`/`!Sync`: everything runs on the window's main thread.
- The embedding API has what a browser needs: `WebView::{load, reload, go_back, go_forward,
  set_page_zoom, evaluate_javascript, take_screenshot, resize, show, hide, focus, paint}`, a
  `WebViewDelegate` (URL, title, favicon, load status, history, permission requests,
  authentication, new-window requests, crashes, notifications, console messages), a
  `UserContentManager` (user scripts and styles) and `load_web_resource` (see every request).
- It renders into a `RenderingContext`. The software one gives pixels we can blit anywhere.

## What we do not know yet

- How well real sites work (login flows, video, WebRTC, big web apps). This decides whether
  Servo is usable as someone's only browser. **Measure before committing:** run the sites you
  use every day in the spike and write down what breaks.
- Whether the monthly API changes are cheap to follow.
- Which platforms and features each release supports (DRM video, printing, PDF, downloads,
  autofill hooks, accessibility, find-in-page, devtools).

## How Orbit's parts map

| Orbit today | On Servo |
|---|---|
| wry/WebView2 page view per tab | `servo::WebView` per tab (one shared `Servo`) |
| Toolbar and tab strip (`ui.html`, an HTML page in its own web view) | Same HTML, shown in its own Servo `WebView` above the page area |
| `window.ipc.postMessage` from the toolbar and pages | No equivalent yet. Candidates: intercept a private address in `load_web_resource`, or a message hook if the API gains one. **Open question.** |
| `inject.js` and the other injected scripts | `UserContentManager` user scripts |
| Hook server (`hooks.rs`, dialogs, permissions) | `request_permission` and the other delegate calls: **the engine now asks Orbit directly**, so the permission design gets simpler and stronger |
| Ad and tracker blocking (hosts + cosmetic rules) | `load_web_resource` sees every request, so network rules can run before the request is made |
| `orbit://` pages | Same HTML; served through `load_web_resource` or the local pages server |
| Downloads, file chooser, print | Delegate hooks if present; otherwise work for Servo |
| Extensions | None, as today |
| Android app | Separate. Servo's Android story is its own project; the system WebView stays until Servo is ready there |

## Milestones

0. **Hello Servo** (this repo, `servo-spike/`): one window, one page, painted. CI builds it on
   Linux and Windows (`Servo spike` workflow, run by hand).
1. Input: mouse, wheel, keyboard, resize, hi-DPI. Then a real address and a back/forward/reload row.
2. Toolbar as a second Servo view; message path between it and Rust.
3. Tabs (many `WebView`s, show/hide), title and favicon in the strip.
4. Port the injected scripts and the blocker; port permissions to `request_permission`.
5. Downloads, find, zoom, print, bookmarks, history, profiles, the 360 pages.
6. Compare against WebView2 on a list of real sites, then decide: ship as a second build
   ("Orbit Servo") first, make it the default only if it holds up.

## Honest risks

- Site compatibility is the whole question. A browser that cannot open someone's bank is not
  usable, however private it is.
- API churn and a heavy build (Servo takes a long time to compile; CI minutes matter).
- Binary size and memory are unknown until the spike runs.
- `servo-spike/src/main.rs` has not been compiled by us. Expect the first CI run to fail on a
  signature or import; each guess is marked `API:`.

## Running the spike

```sh
cd servo-spike
cargo run --release -- https://example.com
```

Needs a C toolchain, CMake, NASM and (on Linux) the fontconfig/X11/GL development packages; see
`.github/workflows/servo-spike.yml` for the exact list.
