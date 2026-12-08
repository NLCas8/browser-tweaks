# Run the tests

```sh
./test/run.sh
```

This opens [test/test.html](../../test/test.html) in headless Chrome and
prints one line per test. It ends with `ALL PASSED` and exit status 0, or
with the failed tests and exit status 1.

To see the results in a browser instead, open `test/test.html` in Chrome.

Chrome is looked for where macOS puts it. Anywhere else, point to your
Chrome or Chromium with `CHROME`:

```sh
CHROME=/usr/bin/chromium ./test/run.sh
```

The page loads the real extension files with a small fake of Chrome's
extension APIs ([test/chrome-stub.js](../../test/chrome-stub.js)). The
tests in [test/tests.js](../../test/tests.js) build GitHub-like markup and
check what each feature did to it.
