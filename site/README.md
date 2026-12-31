# Orbit website

This folder contains the static, multi-page Orbit website published with GitHub Pages.

## Pages

- `index.html`: overview, with the interactive New Tab and Settings preview near the top
- `features.html`: feature reference
- `explore.html`: full interactive preview using Orbit's actual New Tab and Settings pages
- `privacy.html`: local data, permissions and privacy limitations
- `platforms.html`: platform web-engine details
- `source.html`: repository, license and build resources

## Styles and motion

The site uses plain HTML, CSS and JavaScript. There is no build step and no third-party JavaScript runtime.

- `styles.css` holds the shared layout and page styling.
- `motion.css` holds the homepage privacy scene and reversible scroll-reveal styling used across the interior pages.
- `home.css` styles the homepage layout and its early browser preview.
- `script.js` handles navigation and scroll motion.
- `explore.js` powers the interactive browser demonstration on both the homepage and Explore page.

The homepage preview embeds Orbit's actual New Tab page from `previews/newtab.html`. Its surrounding tabs, address bar and browser controls are a local demonstration. It does not connect to an installed Orbit profile. The Settings page can be opened from the demo controls.

## Local preview

Serve this folder with any static file server and open `index.html`. The preview pages need to be served over HTTP so their local storage and same-origin messaging work correctly.
