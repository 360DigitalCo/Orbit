# Orbit design rules

Orbit follows the 360 design rules. The full document, with screenshots of the real pages, is `DESIGN-RULES.md`
in the 360 repo (`design/` next to it holds the images). This page only says where the rules live in Orbit.

There are two styles, Signature (360's own face) and Workbench (working screens), and they can be combined.

- Everything is in `src/pages/common.css`, in one design system section. Styles are token sets. Components read
  tokens and never name a style.
- Set a style with `data-style="workbench"`, `data-style="signature"` or `data-style="workbench signature"`, and
  a corner shape with `data-shape="pill"` or `data-shape="square"`, and the switch build with `data-switch="workbench"` or `data-switch="signature"`. They work on `<html>`, `<body>` or any region.
- Signature pages declare `<body data-style="signature">`: new tab, welcome, about, apps, music, traceglyph. Every
  other page follows the user's choice in Settings > Appearance (Page style, Switch style, Corner shape), which the program
  writes onto `<html>`. The prefs are `page_style`, `switch_style` and `page_shape`.
- Name things with the `c-` grammar (`c-btn`, `c-btn--primary`, `c-list__row`). A plain element, or an element
  with the right ARIA role (`role="switch"`, `role="alert"`, `role="tab"`, `role="menu"`, `role="dialog"`), is
  styled with no class. The older short names (`.btn`, `.card`, `.row`, `.sw`) still work as aliases.
- The dialog, menu and spinner are always Signature and ignore the tokens.
- `src/ripple.js` and `src/skins/windows/glue.js` set the ripple length by the size of what was pressed.
- The loading bar is in `src/ui.html` (`#loadbar`) and uses `--accent`.
- `with_boot()` in `src/main.rs` writes the theme, accent, scheme, motion, style and shape onto `<html>` so the
  first paint is already correct.

## Fixed heights

Buttons use `height: var(--btn-h)` and fields use `height: var(--field-h)`, with `box-sizing: border-box` and
`align-self: center`. Never `min-height`: in a flex row it lets a control stretch to its neighbour, which turns round
dots into ovals and makes a button taller than the field beside it. Do not add page-local control sizes.
