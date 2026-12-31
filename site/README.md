# Orbit website

Static product website for Orbit.

## Files

- `index.html` is the complete product site, including the embedded browser demo.
- `styles.css` contains the responsive design system, browser chrome and motion rules.
- `script.js` handles the mobile navigation, local demo tabs, address/search routing and preview controls.
- `previews/newtab.html` is based on Orbit's actual `src/pages/newtab.html`.
- `previews/settings.html` is based on Orbit's actual `src/pages/settings.html`.
- `assets/orbit.svg` is Orbit's repository logo.

## Interactive preview

The preview loads Orbit's actual new-tab and Settings page markup and styles. The calculator, to-do list, new-tab customization and Settings controls work in local preview mode. The surrounding browser frame simulates tabs, history, bookmarks and address/search navigation. It is not connected to an installed Orbit process, native profile, password vault or operating-system features.

External destinations are shown in a restricted iframe. Some sites refuse embedded pages; the preview then offers to open the address separately.

## Site

The site has no build step, framework, web font or third-party JavaScript dependency. Its visual direction uses six distinct mountain photographs, a restrained alpine palette, topographic linework and editorial typography. The supplied image thumbnail URLs are used as section backgrounds, with solid-color fallbacks. Motion is limited to subtle section reveals and interface feedback, and reduced-motion preferences are respected. Open `index.html` directly or serve this folder as a static website.

Descriptions of Orbit's features and platform support are based on the repository README and `docs/FEATURES.md`. Check those documents when updating this site.
