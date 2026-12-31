# Orbit website

This folder contains the static Orbit product site.

## Files

- `index.html` contains the product information and layout.
- `styles.css` contains the responsive site styling.
- `script.js` handles navigation and the real-page preview switcher.
- `previews/newtab.html` is rendered from Orbit's `src/pages/newtab.html`.
- `previews/settings.html` is rendered from Orbit's `src/pages/settings.html`.
- `assets/orbit.svg` is Orbit's repository logo.

The two page previews use Orbit's actual internal HTML and `src/pages/common.css`, with the theme CSS included. Their native browser bridge is intentionally inactive because these pages are being shown outside the browser. The settings preview is read-only.

The site has no build step, framework, third-party JavaScript, web font or external image dependency. Open `index.html` directly or serve this folder as a static site.

Product details are checked against the root README and `docs/FEATURES.md`. Check those documents when updating feature descriptions or platform support.
