# Orbit website

This folder contains the static Orbit product site.

## Files

- `index.html` contains the product information and interactive browser showcase.
- `styles.css` contains the responsive site and browser-demo styling.
- `script.js` handles navigation, demo tabs, address/search routing and browser-preview controls.
- `previews/newtab.html` is built from Orbit's actual `src/pages/newtab.html`.
- `previews/settings.html` is built from Orbit's actual `src/pages/settings.html`.
- `assets/orbit.svg` is Orbit's repository logo.

The showcase embeds Orbit's actual new-tab and Settings pages, with their shared styles. Its calculator, to-do list, new-tab customization and Settings controls are interactive and save preview-only state locally. The surrounding browser controls provide local demo tabs, history, bookmarks and address/search routing. They are not connected to an installed Orbit process, native profile or password vault. External sites are loaded in a restricted frame and may refuse embedding.

The site has no build step, framework, third-party JavaScript, web font or external image dependency. Open `index.html` directly or serve this folder as a static site.

Product details are checked against the root README and `docs/FEATURES.md`. Check those documents when updating feature descriptions or platform support.
