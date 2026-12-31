# Orbit website

Static product website for Orbit.

## Identity and visual direction

The site takes its visual language from alpine landscapes: six distinct mountain photographs, a quiet stone-and-spruce palette, Orbit blue as a restrained accent, editorial serif headings and the topographic contour drawing in the hero. The photographs establish atmosphere, while readable overlays, aligned content edges and simple separators keep the information clear.

This is a product site, not a generic software template. Decorative numbering and redundant platform labels are omitted. Links are visibly links, the browser preview is clearly labelled as local, and the page describes the system web engines and the preview's limitations directly.

Motion is deliberately restrained: short entry and reveal transitions provide orientation without competing with the content. Reduced-motion preferences are respected.

## Files

- `index.html` is the complete product site, including the embedded browser demo.
- `styles.css` contains the responsive layout, browser chrome and six mountain backgrounds.
- `script.js` handles mobile navigation, local demo tabs, address/search routing, bookmarks, Undo feedback and preview controls.
- `assets/orbit.svg` is Orbit's repository logo.
- `previews/newtab.html` is based on Orbit's actual `src/pages/newtab.html`.
- `previews/settings.html` is based on Orbit's actual `src/pages/settings.html`.

## Interactive preview

The preview loads Orbit's actual New Tab and Settings page markup and styles. The calculator, to-do list, new-tab customization and Settings controls work in local preview mode. The surrounding browser frame simulates tabs, history, bookmarks and address/search navigation. It is not connected to an installed Orbit process, native profile, password vault or operating-system features.

Bookmark changes can be undone in the preview. External destinations are shown in a restricted iframe. Some sites refuse embedded pages; the preview then offers to open the address separately.

## Site

The site has no build step, framework, web font or third-party JavaScript dependency. The six mountain photographs supplied for the design load from their original Google thumbnail URLs. Solid-color backgrounds remain as fallbacks if those image hosts are unavailable. Open `index.html` directly or serve this folder as a static website.

Descriptions of Orbit's features and platform support are based on the repository README and `docs/FEATURES.md`. Check those documents when updating this site.
