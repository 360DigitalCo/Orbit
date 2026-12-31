# Orbit website

This folder contains the static, multi-page Orbit website published with GitHub Pages.

## Pages

- `index.html`: overview and pinned homepage story
- `features.html`: feature reference
- `explore.html`: interactive preview using Orbit's actual New Tab and Settings pages
- `privacy.html`: local data, permissions and privacy limitations
- `platforms.html`: platform web-engine details
- `source.html`: repository, license and build resources

## Styles and motion

The site uses plain HTML, CSS and JavaScript. There is no build step and no third-party JavaScript runtime.

- `styles.css` holds the shared layout and page styling.
- `motion.css` holds the separate homepage story and scroll-reveal styling.
- `home-ending.css` styles the rebuilt feature, platform and source sections at the end of the homepage with isolated class names.
- `script.js` handles navigation and scroll motion.
- `explore.js` handles the interactive browser demonstration.

The homepage uses CSS sticky panels for its pinned scenes. A small animation-frame loop updates only the image and content layers inside those panels. The other pages use reversible IntersectionObserver reveals. Both systems respect `prefers-reduced-motion`, and all content remains visible when JavaScript is unavailable.

The Explore page embeds the real files in `previews/`. Its browser controls are a local demonstration and do not connect to an installed Orbit profile.

## Local preview

Serve this folder with any static file server and open `index.html`. The preview pages need to be served over HTTP so their local storage and same-origin messaging work correctly.
