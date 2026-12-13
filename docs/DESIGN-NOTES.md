# Design notes

How Orbit decides what the browser should feel like, written in our own words. The ideas come from
common browser practice and from the public design write-ups on chromium.org (the "For Developers" and
"User Experience" sections). Orbit borrows no Chromium code, text, images, icons or names.

## Principles Orbit follows

1. **The page comes first.** Keep the frame quiet: no branding in the tab strip or window frame, no
   features that need a tour. A control earns a place on the toolbar only if many people use it.
2. **Good defaults over settings.** Most people should never open Settings. When they do, the common
   things come first and the rarely used ones are out of the way.
3. **One box for addresses and searches.** One word with no dot is a search. A single word followed by a
   slash (`intranet/`) is an address. Anything else with a dot and no spaces is an address.
4. **Never shift the page under the reader.** Find in page, link previews and notices float over the
   page instead of resizing it.
5. **Tell people what they can do, not what went wrong.** Messages are short, plain and positive,
   written in sentence case, with an action when there is one. No jargon, no blame, no exclamation marks.
6. **A notice is never a security signal.** Anything a page can imitate (a link preview, a title) is
   treated as a hint only.
7. **Private means the whole window.** Private browsing is per window, never mixed with normal tabs.
8. **Everything works from the keyboard,** and nobody has to learn a shortcut to do anything.
9. **Look at home on each system.** Use the system font and follow the platform's window conventions.
10. **Stay responsive.** Slow work runs off the interface thread; nothing should freeze the window.

## Where Orbit already matches (checked in the code)

| Area | State |
|---|---|
| Address bar | One word with no dot is a search; dotted words and local addresses are URLs; a trailing slash forces an address (added with this note). |
| Keyboard | Tab switching (Ctrl+Tab, Ctrl+1 to 8, Ctrl+9), close, reopen, focus address bar, find, history, downloads, bookmarks bar toggle all use the shortcuts people already know on Windows and Linux (Cmd on macOS). |
| Page zoom | Remembered per site (pages on one site share a level; another subdomain keeps its own), so low-vision users set it once. |
| History | Bookmarked pages carry a star; browsing view leaves a little space after 30 minutes or more between visits; when searching, bookmarked pages come first. |
| Downloads | The list can be searched, as well as opened with Ctrl+J. |
| Page layout | History, Downloads and Bookmarks use a top bar (title, search, actions) over one centred column, with "Today - date" headings, the time at the left of each history row, and the file icon, name, source and "Show in folder" on each download. The connection-error page is left-aligned with a short "Try:" list, an error code and a blue Reload button. |
| Private windows | Private is a window property with its own storage. |
| Engine | Pages are drawn by the system web engine; Orbit does not ship or modify one. |
| Branding | No other browser's name, logo or icons are used. |

## Worth a look next (not changed, to keep this small)

- Tab strip: confirm no branding sits in the frame and that tabs keep shrinking instead of scrolling early.
- Settings: order sections by how often people need them (basics first, advanced last).
- Messages: one pass over every message for sentence case, short sentences and a next step.
- Tab-level download notices and a "downloads" shortcut from the notice.

## Licensing and credit (not legal advice)

- Ideas, layouts and common shortcuts are not copyrightable, so following design principles needs no
  credit.
- Chromium's source is under a BSD licence. Its notice has to be kept only by people who redistribute
  Chromium source or binaries. Orbit does neither: on Windows it asks the WebView2 runtime that is
  installed on the system, and on other systems it uses WebKit. That is already stated on the credits page.
- The chromium.org website text is under Creative Commons Attribution 2.5. Do not paste its text or
  images into Orbit or its docs. These notes paraphrase and say where the ideas came from.
- Do not use the Chromium or Chrome names or logos as Orbit's own, or imply endorsement. Naming them
  to say what Orbit can import from, or what a shortcut matches, is fine.
- If Orbit ever bundles a Chromium-based engine (for example CEF), the BSD notice and the notices of
  its bundled libraries must be reproduced in the credits page. Revisit this note then.
- Orbit's own dependencies keep their own credits on the credits page.

## Keyboard and popups (checked against Chromium's behaviour)

- **Reserved shortcuts.** Chromium never lets a page take over new tab, new window, close tab, close window, reopen tab, next/previous tab and the private window (its `IsReservedCommandOrKey` list in `browser_command_controller.cc`). Orbit's injected script now handles the same set before the page's own key handlers run. Every other shortcut still lets the page handle the key first.
- **Only real key presses.** A page script cannot fake a shortcut: synthetic key events are ignored.
- **Fast sequences.** After Ctrl+T, Ctrl+Tab or Ctrl+W the next tab takes keyboard focus a moment later, so keys typed in between still reach the old page. Orbit accepts keys from the tab that was active in the last 1.5 seconds.
- **Popups over a page.** Menus and dialogs are drawn inside the page (`mirror.js`). They are now built with DOM calls and an adopted stylesheet, so pages with Trusted Types or a strict style policy (most large sites) work. A failure only affects that one site, not the whole session.
