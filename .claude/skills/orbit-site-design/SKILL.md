---
name: orbit-site-design
description: Use when designing, building, animating, reviewing, or updating the Orbit website in site/. Preserve its alpine field-guide identity, accurate product information, real browser previews, static architecture, accessibility, and restrained motion.
---

# Orbit website design skill

Use this skill for changes to `site/`. The repository is also a Rust browser project, so keep website work separate from application code unless the request explicitly includes both.

## Inspect before changing

1. Read `site/README.md`, then inspect the current `site/index.html`, `site/styles.css`, and `site/script.js`.
2. Read the actual Orbit New Tab and Settings source when changing their previews. The previews must remain based on the product's real pages, not invented screenshots or mock UI.
3. Check the current `site` branch and its latest files before editing. Preserve existing user changes. Do not push website changes to `master`.
4. Confirm what the current project actually uses before proposing a tool or dependency. The website is static HTML, CSS, and JavaScript with no build step.

## Identity and design system

Orbit's website uses an alpine field-guide identity. Keep new work consistent with that identity rather than applying a generic SaaS landing-page template.

- Keep the six distinct mountain photographs, the topographic contour drawing, generous landscape composition, readable overlays, aligned content edges, and quiet separators.
- Use the existing palette in `:root`: page `#edf0eb`, paper `#fbfcf9`, ink `#202d2c`, muted `#586865`, quiet `#7b8984`, line `#d4ddd7`, spruce accent `#386b66`, accent-dark `#28534f`, and dark `#192a2b`. Add or change tokens only when the design needs a coherent new role.
- Body type uses the system sans-serif stack. Display headings use the existing Georgia/serif treatment. Avoid remote font dependencies and do not add a third font without a clear reason.
- Use a consistent spacing rhythm, with 8px as the starting grid and 4px increments for optical adjustments. Preserve established spacing where it is part of a deliberate composition.
- Keep the existing editorial section structure. Use cards only when content genuinely benefits from containment. Do not add generic bento grids, nested cards, arbitrary number labels, decorative dots, emoji icons, glow effects, gradients, or glass panels.
- Existing section labels are enough. Do not multiply uppercase tracked labels, badges, or decorative metadata.
- Keep the copy concrete and verifiable. Do not invent testimonials, usage statistics, pricing, awards, download availability, platform support, or privacy promises.

## Product accuracy

- Keep the interactive browser preview clearly identified as a local preview. It is not a running Orbit process and is not connected to an installed profile or native browser features.
- Preserve the actual New Tab and Settings page previews and their working local controls.
- Describe system web engines and platform differences accurately.
- Do not overstate the built-in blocker. It is not a full replacement for uBlock Origin.
- Preserve accurate privacy details and link claims to relevant source documentation.

## Motion and interaction

The current site already has a native motion system. Extend it only when the effect strengthens the alpine identity or clarifies an interaction.

- The hero copy enters once, topographic contours draw once, nearby mountain layers receive a very small scroll-linked shift, and selected content reveals once in reading order.
- Keep scroll work grouped in `requestAnimationFrame`; use `IntersectionObserver` to limit work to nearby sections. Use passive scroll listeners. Avoid continuous animation loops, expensive layout reads, and movement that competes with reading.
- Prefer opacity and transform for motion. Keep hover and focus transitions short and restrained. Do not animate every element just because a motion library is available.
- Respect `prefers-reduced-motion` for entrance, scroll, reveal, hover, and smooth-scroll behavior. Reduced motion should show content directly, not leave elements hidden.
- Keep interactions reversible where appropriate, keyboard-operable, and clear on touch devices. Preserve visible focus states, meaningful labels, and sufficiently large touch targets.

## Frameworks and component references

- Keep this site as static HTML/CSS/JS. Do not migrate it to Next.js, React, Tailwind, or a bundler as part of ordinary website work.
- Do not add Framer Motion just to follow a generic setup recipe. Native CSS transitions and the existing small JavaScript motion controller fit this no-build site and avoid a runtime dependency. Reconsider only when a requested interaction clearly exceeds those tools and the user approves the architectural change.
- Treat 21st.dev as an optional source of component ideas, not a package or a template to paste wholesale. Inspect whether a pattern actually suits Orbit, then adapt its structure and states to the existing tokens, semantics, and copy. Do not import a component that introduces unnecessary dependencies or generic visual treatment.
- Do not add external JavaScript, analytics, tracking, or remote font services.

## Build and review loop

1. State the intended user benefit and the specific page area before making a broad visual change.
2. Make a coherent set of changes that fits the current architecture. Keep HTML semantic and CSS rules understandable.
3. Check links, image paths, iframe behavior, responsive rules, and JavaScript syntax. Do not claim checks that were not run.
4. Review the rendered page at desktop, tablet, and narrow mobile widths when browser preview tools are available. Look for horizontal overflow, cropped text, poor contrast, broken previews, layout jumps, and animation that obscures content.
5. Test keyboard navigation, visible focus, menu dismissal, touch behavior, and reduced-motion mode.
6. Check console/network errors and page weight when those tools are available. Keep images efficient and lazy-load below-the-fold media where that does not create a blank or jarring first view.
7. Report what changed and distinguish code-level checks from actual visual or deployment verification.

The goal is a recognizably Orbit website that feels considered and production-ready, not a showcase of frameworks or effects.
