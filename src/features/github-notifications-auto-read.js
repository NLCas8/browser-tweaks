// GitHub: mark dependency updates as read.
//
// On the notifications page, unread notifications whose title holds
// "chore(deps" (Dependabot and Renovate updates, also "chore(deps-dev)") are
// ticked and marked as read with GitHub's own "Mark as read" button, so they
// stop drawing attention. It does nothing while you have rows ticked
// yourself, so it never mixes into your own selection.
//
// Markup: rows are found through their checkbox (see the search feature),
// unread rows have the class "notification-unread", and ticking a row shows
// GitHub's bar with a "Mark as read" button.

Tweaks.register({
  id: "github-notifications-auto-read",
  name: "Mark dependency updates as read",
  section: "github-notifications",
  description:
    'On the notifications page, marks unread notifications with "chore(deps" in the title (such as Dependabot updates) as read.',
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const ROW_CHECKBOX = 'input[type="checkbox"][name="notification_ids[]"]';
    const DEPS_TITLE = /\bchore\(deps[\w-]*\)/i;
    // Each row is tried once, so a failed attempt does not repeat forever.
    const tried = new WeakSet();

    const rowOf = (box) => box.closest("li") ?? box.parentElement;

    // GitHub's bulk "Mark as read" button: shown, and not inside a row.
    function markAsReadButton() {
      return [...document.querySelectorAll("button")].find(
        (b) =>
          b.textContent.trim() === "Mark as read" &&
          b.offsetParent !== null &&
          !b.closest("li")?.querySelector(ROW_CHECKBOX)
      );
    }

    Tweaks.onDomChange(() => {
      const boxes = [...document.querySelectorAll(ROW_CHECKBOX)];
      if (boxes.some((b) => b.checked)) return;
      const targets = boxes.filter((b) => {
        const row = rowOf(b);
        return !tried.has(b) && row.classList.contains("notification-unread") && DEPS_TITLE.test(row.textContent);
      });
      if (!targets.length) return;
      for (const b of targets) {
        tried.add(b);
        b.click(); // a click, so GitHub's script shows its bar
      }
      // Give GitHub a moment to show its bar, then press it. Without the
      // button, untick the rows again.
      setTimeout(() => {
        const button = markAsReadButton();
        if (button) button.click();
        else for (const b of targets) if (b.checked) b.click();
      }, 50);
    });
  },
});
