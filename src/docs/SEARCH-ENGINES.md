# Adding a search engine

Orbit's list of search engines is one file, [`src/search-engines.json`](../src/search-engines.json). Settings and the welcome tour read it and show each engine with its site icon and its shortcut, so adding one is a one-line change.

## Steps

1. Open `src/search-engines.json` and copy one line.
2. Paste it after the last engine (add a comma to the line above; a stray comma after the last line is tolerated).
3. Change it to your engine:

   ```json
   { "name": "Example Search", "shortcut": "@example", "url": "https://search.example.com/?q=%s", "note": "One short line about it." }
   ```

4. Check it: `shortcut` is lower case, starts with `@`, and is 2 to 20 letters, digits, `-` or `_`. No other engine may already use it. `url` starts with `https://` and contains `%s` where the search words go, with no affiliate or tracking parameters.
5. Open a pull request (one engine per pull request keeps review easy). `cargo test` checks all of the above, so the build tells you if something is off.

## The fields

- `name` (required): shown in Settings, the welcome tour, the address bar and the new tab page.
- `shortcut` (required): what you type in the address bar to use this engine once. `@360 cats` searches 360 Search for "cats"; typing `@360` and a space does the same. Typing just `@` and a few letters lists the matching engines.
- `url` (required): must start with `https://` and contain `%s`.
- `note` (optional): one short line.
- `icon` (optional): an `https://` address for the engine's icon, used when it is not at `/favicon.ico` on the same host.

`@tabs`, `@bookmarks` and `@history` are reserved: they search your open tabs, your bookmarks and your history (for example `@history invoice`), so no engine can use them.

An engine without a valid, unique `shortcut` is skipped and the reason is printed to Orbit's console.

## Rules

- Put new engines after the existing ones. 360 Search stays first (shortcut `@360`) because it is made by the team behind Orbit.
- **No affiliate or tracking parameters.** Orbit lists engines as plain search addresses. A test fails the build if an address carries `aff`, `ref`, `partner`, `tag`, `clid` or `utm_` parameters.

## Only for yourself

Create a `search-engines.json` in the same format in Orbit's settings folder. Those entries are added to the list, with the same rules.
