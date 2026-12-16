# Privacy and the GitHub token

## What the extension can reach

The extension only runs on `github.com`. Its only extension permission is
`storage`, to save your settings. Your on and off choices are saved with
Chrome sync, so they follow you to other computers where you are signed in.
There is no tracking and no server of our own.

## The token

Most tweaks work with the page alone. Seven read more from GitHub's API:
"What's new", "Status instead of reason", "Author column", "Mark
Dependabot pull requests as done", "Show review comments in the rich
diff", "Line count in pull request lists" and "Quick picks in the assignee
picker". They need a token, and only work when you save one.

- **What kind:** a fine-grained token that can only read issues and pull
  requests ([how to create one](../how-to/create-a-github-token.md)). It
  cannot change anything, so neither can the extension through the API.
- **Where it is kept:** in `chrome.storage.local`, in this browser only. It
  is not synced, and scripts on github.com cannot read it.
- **Where it is sent:** only to `https://api.github.com`. The code refuses
  any other address, also when a link in an API answer points elsewhere.

## What is read

- Your own login (`/user`), to leave out your own events.
- For each pull request or issue on the page: its timeline, its code
  comments, and the item itself (author, state, assignees, requested
  reviewers, whether it can be merged).
- On a pull request's changed files: its review threads (the comments on
  lines, and whether each thread is resolved). These come from GitHub's
  GraphQL API (`https://api.github.com/graphql`), which takes its
  questions as POST requests, also when they only read.
- In pull request lists: each pull request itself, for its added and
  removed lines.
- When you open the assignee picker: the pull request or issue (for its
  author), your login, the commits of the pull request, and the last 50
  closed pull requests of the repository (for who merged recently). Their
  avatars come from github.com, as GitHub's own avatars do.
- The author's avatar image, from GitHub's avatar server, as GitHub's own
  avatars are. No token is sent with it.

Each answer is fetched once per page and shared between the tweaks.
Nothing else leaves your browser.
