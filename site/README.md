# Orbit website

Static product website for Orbit.

## Files

- `index.html` is the product site and interactive browser preview.
- `styles.css` contains the responsive layouts, alpine field-guide identity and motion rules.
- `script.js` handles mobile navigation, active section indication, demo tabs, history, bookmarks and Undo.
- `previews/newtab.html` is based on Orbit's actual `src/pages/newtab.html`.
- `previews/settings.html` is based on Orbit's actual `src/pages/settings.html`.
- `assets/orbit.svg` is Orbit's repository logo.

## Visual identity

Six different mountain photographs are used across the six main sections. A restrained alpine palette, contour-line artwork and editorial typography connect the imagery without turning the page into a generic template. The light sections use individual overlays for legibility; Privacy and the source section use darker treatments. Background colors remain in place as image-loading fallbacks.

## Interactive preview

The preview loads Orbit's actual new-tab and Settings page markup and styles. The calculator, to-do list, new-tab customization and Settings controls work in local preview mode. The surrounding browser frame simulates tabs, history, bookmarks and address/search navigation. Closing a tab and changing a bookmark can be undone. The preview is not connected to an installed Orbit process, native profile, password vault or operating-system features.

External destinations are shown in a restricted iframe. Some sites refuse embedded pages; the preview offers a separate open action.

## Development

The site has no build step, framework, web font or third-party JavaScript dependency. Open `index.html` directly or serve this folder as a static website.

Descriptions of Orbit's features and platform support are based on the repository README and `docs/FEATURES.md`. Check those documents when updating this site.

## Motion

The hero's topographic contours draw in once. Mountain backgrounds receive a small scroll-linked shift only while their section is near the viewport. Feature, privacy and platform content reveals in reading order with a restrained stagger. All scroll movement is grouped in requestAnimationFrame, uses no video or 3D library, and is disabled for reduced-motion preferences.

