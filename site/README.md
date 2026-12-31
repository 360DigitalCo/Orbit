# Orbit website

Static product website for Orbit.

## Identity and visual direction

The site takes its visual language from alpine landscapes: six distinct mountain photographs, a quiet stone-and-spruce palette, Orbit blue as a restrained accent, editorial serif headings and the topographic contour drawing in the hero. The photographs establish atmosphere, while readable overlays, aligned content edges and simple separators keep the information clear.

This is a product site rather than a generic software template. Decorative numbering and redundant platform labels are omitted. Links read as links, the browser preview is clearly labelled as local, and the page describes the system web engines and preview limitations directly.

Motion stays connected to the landscape identity: the contour lines draw in once, nearby mountain backgrounds shift by a few pixels while scrolling, and section content appears in reading order. Updates are grouped through requestAnimationFrame, active backgrounds are limited to sections near the viewport, and reduced-motion preferences disable these effects.

## Files

- `index.html` is the product site and interactive browser preview.
- `styles.css` contains the responsive layouts, alpine field-guide identity, six mountain backgrounds and motion rules.
- `script.js` handles mobile navigation, active section indication, demo tabs, history, bookmarks, Undo, menu focus and preview feedback.
- `assets/orbit.svg` is Orbit's repository logo.
- `previews/newtab.html` is based on Orbit's actual `src/pages/newtab.html`.
- `previews/settings.html` is based on Orbit's actual `src/pages/settings.html`.

## Interactive preview

The preview loads Orbit's actual New Tab and Settings page markup and styles. The calculator, to-do list, new-tab customization and Settings controls work in local preview mode. The surrounding browser shell simulates tabs, history, bookmarks and address/search navigation. Closing a tab and changing a bookmark can be undone. The preview is not connected to an installed Orbit process, native profile, password vault or operating-system features.

External destinations are shown in a restricted iframe. Some sites refuse embedded pages; the preview offers a separate open action.

## Development

The site has no build step, framework, web font or third-party JavaScript dependency. Open `index.html` directly or serve this folder as a static website.

The repository includes a scoped Claude Code design skill at `../.claude/skills/orbit-site-design/SKILL.md`. It records the site's design tokens, product constraints, motion approach, review checklist and guidance for using external component references selectively. It is scoped to the website and does not change the Rust application's architecture.

Descriptions of Orbit's features and platform support are based on the repository README and `docs/FEATURES.md`. Check those documents when updating this site.
