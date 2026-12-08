# Browser Tweaks

A small Chrome extension that makes GitHub nicer to use: Markdown changes in
pull requests are easier to review, and the notifications inbox is easier to
work through. Each tweak can be turned on or off on the options page (click
the toolbar icon).

It is a personal project, shared as is. It is not in the Chrome Web Store, so
you install it from this folder (see [Install](#install)).

## Features

### GitHub: Markdown diffs in pull requests and commits

GitHub can show a changed Markdown file (or other prose file) as the source
diff, with the raw text line by line, or as the rich diff, with the file
rendered as it would look on the page. These tweaks make the rich diff the
default and easier to read.

| Tweak | What it does |
|---|---|
| Open the rich diff by default | Shows the rich diff instead of the source diff for Markdown and other prose files. Other files, such as YAML, TOML, images and notebooks, keep the normal diff. If you switch a file back to source yourself, it stays that way. |
| Collapse unchanged parts | Hides unchanged sections in rich diffs, keeps the blocks around each change as context, and adds a bar to show the hidden part. Hidden text can still be found with the browser's find. |
| Stronger colors | Makes added (green) and removed (red) text and the change bars in rich diffs easier to see, especially on the dark theme. |
| Show table changes cell by cell | When a table changes, shows one table where only the changed words, added rows and removed rows are marked, instead of the whole old table followed by the whole new table. |

### GitHub: notifications

These work on your inbox at [github.com/notifications](https://github.com/notifications).

| Tweak | What it does |
|---|---|
| Search and select | Makes plain words in GitHub's own notification search box filter the rows on the page as you type (a row stays when it holds every word). Filters such as `repo:` or `is:unread` still go to GitHub when you press Enter, and the words keep filtering after the page loads. Adds buttons after GitHub's own bulk buttons (so "Done" and "Unsubscribe" stay right next to "N selected") that select all merged or closed pull requests so you can mark them done at once. A third button, "Mark merged and closed as done", does both in one click with GitHub's own "Done" button. It skips rows the search hides, and refuses while you have rows ticked yourself. The search and buttons cover the page you are on. |
| What's new | Next to each notification, read or unread, shows what others did since your own last action. Up to three events are listed, such as "alice requested changes". With more, they are summed up in at most three lines, such as "✗ bob requested changes, ✓ ann approved", "robin pushed 4 commits" and "5 comments by ann and bob (1 mentions you)". Small events such as labels and project board changes are left out unless nothing else happened. The tooltip lists all the events that count. Needs a read-only GitHub token (see [Privacy](#privacy-and-the-github-token)). |
| Status instead of reason | Replaces GitHub's reason on the right (such as "review requested") with one colored label that says what the notification needs from you now. Red: Review requested, Re-review requested, Changes requested, Mentioned you, New reply to you, Assigned to you. Green: Ready to merge. Amber: Team review requested, Merge conflict, new commits or new comments since your last action. Grey: Waiting on others, "Reviewed by" someone else when your team was asked, Merged, Closed, Draft. GitHub's reason stays in the label's tooltip, and shows as before when none of these apply. Needs the GitHub token. |
| Author column | Shows the author of each pull request or issue as its own column (a small avatar that links to their profile), between the status and GitHub's avatars. The author is left out of GitHub's avatars, so those show only the other people, side by side instead of stacked (room for three). The space for the avatar is kept free while it loads, so the row does not jump. Needs the GitHub token. |
| Column headings | Adds one row of headings above the list: Notification, What's new, Status, Author, People and Updated, each placed over its column. A heading whose column is not there (such as What's new without a token) is left out. Hidden on narrow screens. |
| Dot on the tab icon for unread notifications | On the notifications page, adds a blue dot to the tab's icon while you have unread notifications, so a pinned or background notifications tab shows when something new came in. Other GitHub tabs keep GitHub's own icon. Needs no token. |
| Sort by priority | Adds "Priority" to GitHub's own "Sort by" menu. Notifications that need you (red status) come first, then amber, green, rows without a label, and grey (nothing to do) last. Repository groups are sorted by their most urgent row. Rows do not move while the mouse is over the list. Your choice is remembered in this browser; picking one of GitHub's own orders turns it off. Uses the labels of "Status instead of reason". |
| Hotkeys | Up and Down move a highlight through the notifications. Space ticks the highlighted one and Enter opens it. `d` marks it done, `m` unsubscribes, `r` marks it read (or unread when it is read already), and `u` undoes the last `d`, `m` or `r`. With rows ticked, `d`, `m` and `r` act on the ticked rows. They press GitHub's own buttons. A short line next to the select buttons lists the keys. The keys do nothing while you type, or with Shift, Cmd, Ctrl or Alt held. GitHub's own keys keep working. |
| Mark dependency updates as read | Marks unread notifications with "chore(deps" in the title, such as Dependabot updates, as read with GitHub's own "Mark as read" action (in the "..." menu of the bar GitHub shows for ticked rows). It waits while you have rows ticked yourself. |
| Mark Dependabot pull requests as done | Marks notifications for pull requests opened by Dependabot as done with GitHub's own "Done" button, so they leave your inbox (you can still find them under Done). Read and unread rows both count, whatever the title. It waits while you have rows ticked yourself. **Off by default.** Needs the GitHub token, to look up who opened each pull request. |
| Load new notifications automatically | When a new notification arrives, GitHub shows "1 new notification", and clicking it reloads the whole page. Instead, this loads the page in the background and swaps in only the notification list, the sidebar counts and the tab title, so your scroll position and search stay. It waits while you have rows ticked, are typing in a field, or have the mouse over the list, and loads at most once every 30 seconds. |

## Install

You need Chrome 111 or newer (or another Chromium browser such as Edge or
Brave).

1. Download this repository (Code, Download ZIP) and unpack it, or clone it
   with git.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the folder that holds `manifest.json`.
5. Click the extension's toolbar icon to open the options page. All tweaks
   are on by default, except "Mark Dependabot pull requests as done".

To update, get the new files, then click the reload icon on the extension
card and reload the GitHub page.

## Privacy and the GitHub token

The extension only runs on `github.com`, and its only extension permission
is `storage` (to save your settings). Your on and off choices are saved with
Chrome sync, so they follow you to other computers where you are signed in.

Only "What's new", "Status instead of reason", "Author column" and "Mark
Dependabot pull requests as done" talk to anything outside the page, and only
if you save a token:

- **What token:** a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new)
  that can only read. Under Repository permissions, set Issues and Pull
  requests to "Read-only". Pick as resource owner yourself or the
  organization whose private repositories you want covered (an organization
  may need to approve it).
- **Where it is kept:** in `chrome.storage.local`, in this browser only. It is
  not synced. Page scripts on github.com cannot read it.
- **Where it is sent:** only to `https://api.github.com`. The code refuses
  any other address, also when a link in an API answer points elsewhere.
- **What it reads:** for "What's new", your own login (`/user`, to leave
  out your own events), and the timeline and code comments of each pull
  request or issue on the page. For the status label, the same timeline
  and comments, plus each pull request or issue itself (author, state,
  assignees, requested reviewers, whether it can be merged). For the
  author column, the author's login and avatar from that same answer (no
  extra request), and the avatar image itself from GitHub's avatar server,
  as GitHub's own avatars are; no token is sent with it. For the
  Dependabot tweak, who opened each pull request on the page
  (`/repos/{owner}/{repo}/pulls/{number}`). Each answer is fetched once per
  page and shared between the tweaks. The token is read-only, so none of
  them can change anything. Marking as read
  or done is done by pressing GitHub's own buttons on the page.

Nothing else leaves your browser. There is no tracking and no server of our
own.

## How it works

Each tweak is a "feature" file in [`src/features/`](src/features/) that
registers itself with [`src/core.js`](src/core.js). The GitHub features
share [`src/github.js`](src/github.js) for API calls (at most eight at once)
and for ticking notification rows and pressing GitHub's bulk buttons.
[`src/main.js`](src/main.js) runs the ones that are on. Features watch the
page for changes, because GitHub swaps content without a full reload.

One extra script, [`src/page/github-focus-guard.js`](src/page/github-focus-guard.js),
runs in the page's own context instead of the extension's. It stops GitHub
from scrolling to a file each time "Open the rich diff by default" switches
that file to the rich view.

When GitHub changes its HTML, a tweak can stop working. The comment at the
top of each feature file says which parts of the page it depends on.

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
2. Add the file to the `js` list of the `content_scripts` entry in
   [`manifest.json`](manifest.json), before `src/main.js`. If the feature
   runs on a new site, add a new `content_scripts` entry (or extend
   `matches`) for that site.
3. Add a `<script>` tag for it in
   [`src/options/options.html`](src/options/options.html) so it shows up on the
   options page. Set `section` in `Tweaks.register` to the `data-section` of
   the list it belongs in. For a new site or topic, add a new `<section>` with
   such a list. A feature without a known section is listed under "Other".
4. Add a `<script>` tag for it in [`test/test.html`](test/test.html) (and a
   list for a new section there too), and tests for it in
   [`test/tests.js`](test/tests.js).

## Contributing

Bug reports and ideas are welcome as
[issues](https://github.com/NLCas8/browser-tweaks/issues). For a pull
request, please open an issue first for anything larger than a small fix,
and run `./test/run.sh` before you send it.

## License

[MIT](LICENSE).
