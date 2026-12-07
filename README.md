# Browser Tweaks

A personal Chrome extension with small tweaks for websites. Each tweak is a
"feature" that can be turned on or off on the options page (click the toolbar
icon).

## Features

| Feature | What it does |
|---|---|
| GitHub: rich diff by default | Shows the rendered diff for Markdown and other prose files in pull requests and commits, instead of the source diff. Other files, such as YAML, TOML, images and notebooks, keep the normal diff. |
| GitHub: collapse unchanged parts of rich diffs | Hides unchanged sections in rich diffs, keeps the blocks around each change as context, and adds a bar to show the hidden part. |
| GitHub: stronger colors in rich diffs | Makes added (green) and removed (red) text and the change bars in rich diffs easier to see, especially on the dark theme. |
| GitHub: cell by cell table diffs | When a table changes in a rich diff, shows one table where only the changed words, added rows and removed rows are marked, instead of the whole old table followed by the whole new table. |
| GitHub: search and select notifications | Adds a search box above the notifications list that hides rows whose text does not hold every word you type, plus buttons that select all merged or closed pull requests so you can mark them done at once. The search covers the page you are on. |
| GitHub: what's new in notifications | Under each unread notification, shows the last few things that happened, such as "alice requested changes" or a new comment, instead of only the reason you follow it. Needs a read-only GitHub token, saved on the options page. |

## Install (unpacked)

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this folder.

After you change the code, click the reload icon on the extension card, then
reload the web page.

## Logo

The logo is [`icons/logo.svg`](icons/logo.svg). Chrome needs PNG files, so
after changing the SVG, run `./icons/render.sh` to draw them again.

## Tests

```sh
./test/run.sh
```

This opens [`test/test.html`](test/test.html) in headless Chrome and prints
one line per test. The page loads the real extension files, with a small fake
of Chrome's extension APIs ([`test/chrome-stub.js`](test/chrome-stub.js)), and
the tests in [`test/tests.js`](test/tests.js) build GitHub-like markup and
check what each feature did to it. You can also open the page in Chrome
yourself to see the results.

Both `test/run.sh` and `icons/render.sh` look for Chrome where macOS puts
it. Anywhere else, point them at your Chrome or Chromium with `CHROME`:

```sh
CHROME=/usr/bin/chromium ./test/run.sh
```

## Add a feature

1. Create `src/features/<site>-<name>.js` and call `Tweaks.register({...})`.
   See [`src/core.js`](src/core.js) for the fields, and
   [`src/features/github-rich-diff.js`](src/features/github-rich-diff.js) for
   an example.
2. Add the file to `content_scripts.js` in [`manifest.json`](manifest.json),
   before `src/main.js`. If the feature runs on a new site, add a new
   `content_scripts` entry (or extend `matches`) for that site.
3. Add a `<script>` tag for it in
   [`src/options/options.html`](src/options/options.html) so it shows up on the
   options page.
4. Add a `<script>` tag for it in [`test/test.html`](test/test.html), and
   tests for it in [`test/tests.js`](test/tests.js).

## License

[MIT](LICENSE).
