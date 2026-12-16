# Browser Tweaks

A Chrome extension that makes GitHub easier to use. It makes changes to
Markdown files easier to review in pull requests, and turns the
notifications inbox into a list you can work through quickly.

![The GitHub notifications inbox with Browser Tweaks: a status label, what's new, the author and column headings on each row](docs/images/notifications-after.png)

*The notifications inbox with Browser Tweaks. See before and after for [notifications](docs/reference/features.md#notifications) and [Markdown diffs](docs/reference/features.md#markdown-diffs-in-pull-requests-and-commits).*

## Features

**Notifications inbox**

- **What's new**: what others did since your last action, such as "bob
  approved" or "raj pushed 4 commits".
- **Status**: one colored label that says what a notification needs from
  you, such as "Review requested" or "Ready to merge".
- **Author column**: the author's avatar in its own column, and
  **column headings** over the list.
- **Sort by priority**: what needs you first.
- **Hotkeys**: arrow keys to move, `d` done, `m` unsubscribe, `r` read or
  unread, `u` undo.
- **Search** that filters the page as you type, and one button to mark
  all merged and closed pull requests as done.
- **Live updates**: new notifications load without a page reload, and the
  tab icon gets a dot while you have unread ones.
- Dependency updates are marked as read for you.

**Pull requests**

- **Line count** after each title in pull request lists, such as
  **+120 −30**, so small changes stand out (needs the token).
- **Quick picks** in the assignee picker: the author, you, and the three
  people who most recently committed, one click to assign. Author and you
  swap, for handing a pull request back and forth (needs the token).

**Markdown in pull requests**

- Opens the rendered (rich) diff by default, with unchanged parts folded
  away, stronger colors and table changes shown cell by cell.
- Comment on a block from the rich diff: a **+** on each changed block
  opens GitHub's comment box on that block's source lines.
- Review comments show in the rich diff too, under the block they belong
  to (needs the token).

Every tweak can be turned on or off. See the [full list](docs/reference/features.md).

## Install

You need Chrome 111 or newer, or another Chromium browser such as Edge or
Brave. The extension is not in the Chrome Web Store.

1. Download this repository (Code, Download ZIP) and unpack it.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the unpacked folder.

To update, replace the files, click the reload icon on the extension card,
and reload GitHub.

## Turn on What's new, Status, Author, review comments, line counts and quick picks

These need a read-only GitHub token:

1. Click the extension's toolbar icon to open its options.
2. Follow the link to create a token, and save it there.

Step by step: [create a GitHub token](docs/how-to/create-a-github-token.md).

## Privacy

The extension only runs on github.com. The token stays in your browser and
is only sent to GitHub's API, to read pull requests and issues. There is no
tracking and no server of our own. [More about privacy](docs/explanation/privacy.md).

## More

- [Documentation](docs/README.md): a first walkthrough, how-to guides,
  the full feature list, and how it works.
- [Issues](https://github.com/NLCas8/browser-tweaks/issues): bug reports
  and ideas are welcome.
- Want to help? See [add a feature](docs/how-to/add-a-feature.md) and
  [run the tests](docs/how-to/run-the-tests.md). For anything larger than a
  small fix, please open an issue first.
- License: [MIT](LICENSE).
