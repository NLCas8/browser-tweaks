# Features

Every tweak, as it is named on the options page. All are on by default,
except "Mark Dependabot pull requests as done". Tweaks marked *token* need
a [GitHub token](../how-to/create-a-github-token.md); without one they do
nothing.

## Notifications

For the inbox at [github.com/notifications](https://github.com/notifications).

| Before | After |
|---|---|
| ![The inbox as GitHub shows it](../images/notifications-before.png) | ![The same inbox with Browser Tweaks](../images/notifications-after.png) |

| Tweak | What it does |
|---|---|
| Search and select | Plain words in GitHub's search box filter the rows on the page as you type. A row stays when it holds every word. Filters such as `repo:` still go to GitHub when you press Enter. Adds a button, "Mark merged and closed as done". Both cover the page you are on and skip rows the search hides. |
| What's new (*token*) | Lists what others did since your own last action. Up to three events are shown in short, such as "ann commented". With more, they are summed up in at most three lines, such as "raj pushed 4 commits" or "3 comments by kim and ann (1 mentions you)". Labels and project board changes are left out unless nothing else happened. The tooltip has the full text. |
| Status instead of reason (*token*) | Replaces GitHub's reason (such as "review requested") with one colored label. See [status labels](#status-labels). GitHub's reason stays in the tooltip. |
| Author column (*token*) | Shows the author's avatar in its own column. GitHub's avatars then show only the other people, side by side (room for three). |
| Column headings | Adds headings above the list: Notification, What's new, Status, Author, People and Updated. Hidden on narrow screens. |
| Dot on the tab icon for unread notifications | Adds a blue dot to the notifications tab's icon while you have unread notifications. |
| Sort by priority | Adds "Priority" to GitHub's "Sort by" menu: red labels first, then amber, green, no label, and grey last. Rows do not move while the mouse is over the list. Picking one of GitHub's own orders turns it off. |
| Hotkeys | See [hotkeys](#hotkeys). |
| Mark dependency updates as read | Marks unread notifications with "chore(deps" in the title as read. |
| Mark Dependabot pull requests as done (*token*) | Marks pull requests opened by Dependabot as done, so they leave your inbox. Off by default. |
| Load new notifications automatically | When new notifications arrive, swaps in the new list without a page reload, so your scroll position and search stay. Waits while you have rows ticked, type, or have the mouse over the list. At most once every 30 seconds. |

The tweaks that mark rows press GitHub's own buttons, and wait while you
have rows ticked yourself.

### Status labels

The first label that applies wins, from top to bottom.

| Label | Color | When |
|---|---|---|
| Merged, Closed | grey | The pull request or issue is merged or closed. |
| Review requested | red | You are a requested reviewer and have not reviewed yet. |
| Re-review requested | red | You are asked again after you reviewed. |
| Changes requested | red | Your pull request got a change request, with no commits since. |
| Mentioned you | red | Someone @mentioned you after your last action. |
| New reply to you | red | Someone commented in a thread you commented in. |
| Assigned to you | red | You were assigned and did nothing on it since. |
| Team review requested | amber | A team of yours is asked, and you have not reviewed since. |
| Ready to merge | green | Your pull request is approved, without change requests or conflicts. |
| Merge conflict | amber | Your pull request has a conflict. |
| 3 new commits | amber | New commits since your last action, on someone else's pull request. |
| 2 new comments | amber | New comments since your last action. |
| Waiting on others | grey | You acted last. |
| Reviewed by *name* | grey | Your team was asked, and someone else reviewed. |
| Draft | grey | The pull request is a draft. |

When none apply, GitHub's own reason shows as before.

### Hotkeys

| Key | What it does |
|---|---|
| Up, Down | Move the highlight to the previous or next notification. |
| Space | Tick or untick the highlighted notification. |
| Enter | Open it. |
| `d` | Mark it done. |
| `m` | Unsubscribe. |
| `r` | Mark it read, or unread when it is read. |
| `u` | Undo the last `d`, `m` or `r`. |
| Esc | Remove the highlight. |

With rows ticked, `d`, `m` and `r` act on the ticked rows (then `u` cannot
undo it). The keys do nothing while you type in a field, or with Shift,
Cmd, Ctrl or Alt held. GitHub's own keys keep working.

## Pull requests

For pull request lists ([github.com/pulls](https://github.com/pulls) and
the Pull requests tab of a repository) and pull request pages.

| Tweak | What it does |
|---|---|
| Line count in pull request lists (*token*) | Shows the added and removed lines after each title, such as **+120 −30**, so small changes stand out. The tooltip has the number of files. In lists that mix issues and pull requests, only the pull requests get a count. |
| Quick picks in the assignee picker (*token*) | GitHub's assignee picker searches everyone in the organization and shows only the first 10 matches, so the person you want is often not in it. This adds a row under the search box with **Author**, **Me** and **Recent**: the three people who most recently committed to this pull request, then the authors of the most recently merged pull requests (bots left out). The row follows what you type. Click a name to assign that person: it is put in GitHub's search and GitHub's own result is clicked. Author and Me swap: clicking the author also unassigns you, and clicking yourself also unassigns the author, for handing a pull request back and forth. Someone already assigned is left as is. As with GitHub's own clicks, the change is saved when you close the picker by clicking outside it. Escape cancels it. |

## Markdown diffs in pull requests and commits

GitHub can show a changed Markdown file as the source diff (raw text, line
by line) or as the rich diff (rendered, as it looks on the page).

| Before | After |
|---|---|
| ![A changed README as GitHub shows it: the source diff, with one long table row changed](../images/rich-diff-before.png) | ![The same change with Browser Tweaks: the rich diff, unchanged parts folded away, only the changed words in the table row marked, and the blue + to comment on the table](../images/rich-diff-after.png) |

| Tweak | What it does |
|---|---|
| Open the rich diff by default | Shows the rich diff for Markdown and other prose files. Other files keep the normal diff. If you switch a file back to source, it stays that way. |
| Collapse unchanged parts | Hides unchanged sections in rich diffs, keeps some context around each change, and adds a bar to show the rest. The browser's find still finds hidden text. |
| Stronger colors | Makes added and removed text easier to see, especially on the dark theme. |
| Show table changes cell by cell | Shows one table with only the changed words, added rows and removed rows marked, instead of the old and the new table one after the other. |
| Mark new and edited diagrams | GitHub shows every mermaid (or other) diagram in a rich diff as unchanged, also a new one. This looks the diagram up in the source diff and gives it a green bar when it is new, or an orange bar when it was edited. |
| Comment on a block from the rich diff | Hover a changed block in a rich diff and click the blue **+** in the margin. The file switches to the source view, the block's source lines are selected, and GitHub's own comment box opens for those lines. A bar at the bottom takes you back to the same block in the rich diff. Only blocks whose lines are in the diff get a **+**, because those are the lines GitHub lets you comment on. |
| Show review comments in the rich diff (*token*) | Shows the review comments of a pull request right under the block they belong to, with a count that hides or shows them. Resolved threads are folded to one line. **Reply in the source diff** switches to the source view at that thread. Threads on lines that belong to no block are counted in a note at the top of the file. |
