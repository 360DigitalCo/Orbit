# Orbit website

Static multi-page product website for Orbit. The site lives on the `site` branch and is served without a build step.

## Pages

- `index.html` is the overview and entry point.
- `features.html` describes browsing, reading, utilities, privacy controls and autofill.
- `explore.html` hosts the interactive local preview.
- `privacy.html` explains local data, private windows, permissions and blocker limitations.
- `platforms.html` describes the system web engines used on each platform.
- `source.html` collects the license, repository, documentation and build links.

Primary navigation uses real HTML page links. The only fragment links are in-page utility links such as the skip link and feature-page contents.

## Shared files

- `styles.css` contains the shared layout, alpine visual identity, responsive rules and motion.
- `script.js` handles shared navigation and accessible scroll reveals.
- `explore.js` runs the interactive browser preview on `explore.html`.
- `assets/orbit.svg` is Orbit's repository logo.
- `previews/newtab.html` is based on Orbit's actual New Tab page.
- `previews/settings.html` is based on Orbit's actual Settings page.

## Interactive preview

The preview loads the actual New Tab and Settings page markup in local iframes. The calculator, to-do list, new-tab customization and demo settings can be tried locally. The browser shell simulates tabs, history, bookmarks and address/search navigation. It is not connected to an installed Orbit process, native profile, password vault or operating-system features.

External destinations are shown in a restricted iframe. Some sites refuse embedded pages; the preview offers a separate open action.

## Design and development

The site's visual identity uses alpine photography, a quiet stone-and-spruce palette, Orbit blue as a restrained accent, editorial serif headings and topographic linework. Each main page has its own landscape image. Motion is limited to entrances, restrained interaction feedback and the contour illustration; reduced-motion preferences are respected.

The site has no build step, framework, web font or third-party JavaScript dependency. Open `index.html` directly or serve the `site/` folder as a static website. Product information should be checked against the repository README, `docs/FEATURES.md` and `SECURITY.md` before updates.
