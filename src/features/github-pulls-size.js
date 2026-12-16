// GitHub: line count in pull request lists.
//
// GitHub's pull request lists do not say how big each pull request is, so
// you cannot see at a glance which ones are small. This adds the number of
// added and removed lines after each title, such as "+120 −30", with the
// number of files in the tooltip.
//
// The numbers come from the pull request itself (GitHub.details), one API
// call per pull request, shared with the other tweaks and kept for as long
// as the page is open. Needs the GitHub token.
//
// Markup: there are three kinds of list.
// - A repository's Pull requests tab (React): each title is an
//   a[data-testid="listitem-title-link"].
// - Your own list at github.com/pulls, which goes to /pulls/inbox (React):
//   each title is a link in the h3 of a list item.
// - The older github.com/pulls (classic): each title is an
//   a.js-navigation-open with id "issue_<number>_link".
// In both, the link goes to /<owner>/<repo>/pull/<number>. Lists that mix
// issues and pull requests get counts for the pull requests only.

Tweaks.register({
  id: "github-pulls-size",
  name: "Line count in pull request lists",
  section: "github-pulls",
  description:
    "Shows the number of added and removed lines after each title in pull request lists, so small changes stand out. Needs the GitHub token.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  async run() {
    const token = await GitHub.token();
    if (!token) return;

    Tweaks.addStyle(`
      .tweaks-pr-size {
        margin-left: 6px; font-size: 12px; font-weight: 400;
        white-space: nowrap; vertical-align: middle;
        font-variant-numeric: tabular-nums;
      }
      .tweaks-pr-size-add { color: var(--fgColor-success, #1a7f37); }
      .tweaks-pr-size-del { color: var(--fgColor-danger, #d1242f); margin-left: 4px; }
    `);

    // { repo, num } for a link to a pull request on github.com, or null.
    function pullOf(link) {
      let url;
      try {
        url = new URL(link.getAttribute("href"), "https://github.com");
      } catch {
        return null;
      }
      const m = /^\/([^/]+\/[^/]+)\/pull\/(\d+)\/?$/.exec(url.pathname);
      return url.hostname === "github.com" && m ? { repo: m[1], num: Number(m[2]) } : null;
    }

    async function show(pull, badge) {
      try {
        const d = await GitHub.details({ ...pull, isPull: true, updated: 0 }, token);
        if (!badge.isConnected || typeof d.additions !== "number" || typeof d.deletions !== "number") return;
        const add = document.createElement("span");
        add.className = "tweaks-pr-size-add";
        add.textContent = `+${d.additions.toLocaleString("en")}`;
        const del = document.createElement("span");
        del.className = "tweaks-pr-size-del";
        del.textContent = `−${d.deletions.toLocaleString("en")}`;
        const files = typeof d.changed_files === "number" ? ` in ${d.changed_files} ${d.changed_files === 1 ? "file" : "files"}` : "";
        badge.title = `${d.additions} lines added and ${d.deletions} removed${files}`;
        badge.replaceChildren(add, del);
      } catch {
        // Leave the badge empty. Removing it would add it again on the next
        // change of the page, and so ask again and again.
      }
    }

    Tweaks.onDomChange(() => {
      const links = document.querySelectorAll(
        'a[data-testid="listitem-title-link"], li h3 a[href*="/pull/"], a.js-navigation-open[id^="issue_"]'
      );
      for (const link of links) {
        if (link.nextElementSibling?.classList.contains("tweaks-pr-size")) continue;
        const pull = pullOf(link);
        if (!pull) continue;
        const badge = document.createElement("span");
        badge.className = "tweaks-pr-size";
        link.after(badge);
        show(pull, badge);
      }
    });
  },
});
