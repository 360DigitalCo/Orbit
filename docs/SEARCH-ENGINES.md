# Adding a search engine

Orbit's list of search engines is one file, [`src/search-engines.json`](../src/search-engines.json). Settings and the welcome tour read it and show each engine with its site icon, so adding one is a one-line change.

```json
{ "name": "Example Search", "url": "https://search.example.com/?q=%s", "note": "One short line about it." }
```

- `name` and `url` are required. `url` must start with `https://` and contain `%s`, where the search words go.
- `note` is optional. `icon` is optional too: an `https://` address for the engine's icon, used when it is not at `/favicon.ico` on the same host.
- Put new engines after the existing ones. 360 Search stays first because it is made by the team behind Orbit.
- **No affiliate or tracking parameters.** Orbit lists engines as plain search addresses. A test fails the build if an address carries `aff`, `ref`, `partner`, `tag`, `clid` or `utm_` parameters.
- One engine per line keeps pull requests easy to read.

To add an engine only for yourself, create a `search-engines.json` with the same format in Orbit's settings folder. Those entries are added to the list.
