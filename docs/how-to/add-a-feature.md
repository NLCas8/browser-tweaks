# Add a feature

1. Create `src/features/<site>-<name>.js` and call `Tweaks.register({...})`.
   See [src/core.js](../../src/core.js) for the fields, and
   [github-rich-diff.js](../../src/features/github-rich-diff.js) for an
   example. Start the file with a comment that says what it does and which
   parts of the page it depends on.
2. Add the file to the `js` list of the `content_scripts` entry in
   [manifest.json](../../manifest.json), before `src/main.js`. For a new
   site, add a new `content_scripts` entry (or extend `matches`).
3. Add a `<script>` tag for it in
   [src/options/options.html](../../src/options/options.html), so it shows
   on the options page. Set `section` in `Tweaks.register` to the
   `data-section` of the list it belongs in. For a new site or topic, add a
   new `<section>` with such a list. A feature without a known section is
   listed under "Other".
4. Add a `<script>` tag for it in [test/test.html](../../test/test.html)
   (and a list for a new section there too), add its id to the list of
   feature ids in [test/tests.js](../../test/tests.js), and write tests for
   it there.
5. [Run the tests](run-the-tests.md).
6. Add it to [the feature list](../reference/features.md), and to the main
   README when it is worth a line there.
