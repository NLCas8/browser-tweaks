// GitHub: mark dependency updates as read.
//
// On the notifications page, unread notifications whose title holds
// "chore(deps" (Dependabot and Renovate updates, also "chore(deps-dev)") are
// ticked and marked as read with GitHub's own "Mark as read" button, so they
// stop drawing attention. It does nothing while you have rows ticked
// yourself, so it never mixes into your own selection.
//
// Markup: see the notifications part of src/github.js. Unread rows have the
// class "notification-unread".

Tweaks.register({
  id: "github-notifications-auto-read",
  name: "Mark dependency updates as read",
  section: "github-notifications",
  description:
    'On the notifications page, marks unread notifications with "chore(deps" in the title (such as Dependabot updates) as read.',
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const DEPS_TITLE = /\bchore\(deps[\w-]*\)/i;
    // Each row is tried once, so a failed attempt does not repeat forever.
    const tried = new WeakSet();

    GitHub.onRowsChange(() => {
      const targets = GitHub.rowBoxes().filter((b) => {
        const row = GitHub.rowOf(b);
        const title = (GitHub.linkOf(row) ?? row).textContent;
        return !tried.has(b) && row.classList.contains("notification-unread") && DEPS_TITLE.test(title);
      });
      // Rows skipped while you have rows ticked are tried on a later change.
      if (targets.length && GitHub.pressBulk(targets, ["Mark as read"])) {
        for (const b of targets) tried.add(b);
      }
    });
  },
});
