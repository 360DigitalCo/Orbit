# Orbit website

Static product website for Orbit.

## Visual direction

The site uses a landscape-led identity: six different mountain photographs, a restrained stone-and-spruce palette, Orbit's blue accent and a custom topographic contour motif. Editorial serif headlines contrast with a system sans-serif interface. The imagery sets the atmosphere; the content and controls stay readable above it.

The design is intended to feel like a considered field guide, not a generic software landing page. Section labels, links and controls use consistent alignment and clear states. Motion is limited to a brief landscape arrival and small content reveals, with reduced-motion support.

## Files

- `index.html` is the complete product site, including the embedded browser demo.
- `styles.css` contains the browser preview, responsive layout and landscape backgrounds.
- `script.js` handles navigation, local demo tabs, address/search routing, bookmarks and preview controls.
- `assets/contours.svg` is the site's topographic line motif.
- `assets/orbit.svg` is Orbit's repository logo.
- `previews/newtab.html` is based on Orbit's actual `src/pages/newtab.html`.
- `previews/settings.html` is based on Orbit's actual `src/pages/settings.html`.

## Interactive preview

The preview loads Orbit's actual new-tab and Settings page markup and styles. The calculator, to-do list, new-tab customization and Settings controls work in local preview mode. The surrounding browser frame simulates tabs, history, bookmarks and address/search navigation. It is not connected to an installed Orbit process, native profile, password vault or operating-system features.

External destinations are shown in a restricted iframe. Some sites refuse embedded pages; the preview then offers to open the address separately.

## Site

The site has no build step, framework, web font or third-party JavaScript dependency. Six mountain photographs supplied for the design are used as decorative section backgrounds and load from their original Google thumbnail URLs; each section also has a CSS color fallback. Open `index.html` directly or serve this folder as a static website.

Descriptions of Orbit's features and platform support are based on the repository README and `docs/FEATURES.md`. Check those documents when updating this site.
