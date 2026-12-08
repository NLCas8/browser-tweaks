// GitHub: mark Dependabot pull requests as done.
//
// On the notifications page, notifications for pull requests opened by
// Dependabot are ticked and marked as done with GitHub's own "Done" button,
// so they leave your inbox. You can still find them under "Done" on GitHub.
// Read and unread rows both count. It does nothing while you have rows
// ticked yourself, and nothing on the "Done" view.
//
// Who opened a pull request is not on the page, so it is read from GitHub's
// API (GET /repos/{repo}/pulls/{num}) with the token saved on the options
// page, once per pull request. Without a token it does nothing.
//
// Markup: see the notifications part of src/github.js.

Tweaks.register({
  id: "github-notifications-dependabot-done",
  name: "Mark Dependabot pull requests as done",
  section: "github-notifications",
  description:
    "Marks notifications for pull requests opened by Dependabot as done, so they leave your inbox. Needs the GitHub token, saved below.",
  matches: (url) => url.hostname === "github.com",
  // Off until you turn it on, since it clears items from your inbox.
  defaultOn: false,
  async run() {
    const BOTS = ["dependabot[bot]"];
    // GitHub's bulk button. Not "Mark as done": that is the button in each
    // repository group's header, which clears the whole group.
    const DONE = ["Done"];

    const token = await GitHub.token();
    if (!token) return;

    // "owner/repo#12" -> promise of whether a bot opened it. A failed lookup
    // counts as no, so a broken token never clears anything.
    const byBot = new Map();
    // The pull request comes from the shared cache, so the status label and
    // this tweak ask GitHub for it only once.
    function openedByBot(item) {
      const key = `${item.repo}#${item.num}`;
      if (!byBot.has(key)) {
        byBot.set(
          key,
          GitHub.details(item, token).then(
            (pull) => BOTS.includes(pull.user?.login),
            () => false
          )
        );
      }
      return byBot.get(key);
    }

    // Each row is tried once, so a failed attempt does not repeat forever.
    const tried = new WeakSet();
    const onDoneView = () => /\bis:done\b/.test(new URLSearchParams(location.search).get("query") ?? "");

    let checking = false;
    let again = false;
    async function check() {
      if (checking) {
        again = true;
        return;
      }
      checking = true;
      try {
        do {
          again = false;
          if (onDoneView()) return;
          const rows = GitHub.rowBoxes()
            .filter((b) => !tried.has(b))
            .map((box) => ({ box, item: GitHub.itemOf(GitHub.rowOf(box)) }))
            .filter((r) => r.item?.isPull);
          const bot = await Promise.all(rows.map((r) => openedByBot(r.item)));
          // The page may have changed while the lookups ran.
          const targets = rows.filter((r, i) => bot[i] && r.box.isConnected && !tried.has(r.box)).map((r) => r.box);
          // Skipped while rows are ticked; a later page change tries again.
          if (targets.length && GitHub.pressBulk(targets, DONE)) {
            for (const b of targets) tried.add(b);
          }
        } while (again);
      } finally {
        checking = false;
      }
    }

    GitHub.onRowsChange(check);
  },
});
