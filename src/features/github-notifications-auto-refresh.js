// GitHub: load new notifications automatically.
//
// When a new notification arrives while the notifications page is open,
// GitHub shows "1 new notification" and waits for you to click it. This
// clicks it for you, so the list stays up to date without reloading the
// page. GitHub then loads the new rows itself.
//
// It waits while that would get in your way: while you have rows ticked,
// while you are typing in a field, and while the mouse is over the list
// (rows moving under the pointer could make you click the wrong one). As
// long as the notice is shown, it checks again every few seconds, and it
// clicks the same notice at most once every ten seconds while GitHub loads.
//
// Markup: the notice is found by its text ("N new notification(s)"), and
// the link or button around it is clicked.

Tweaks.register({
  id: "github-notifications-auto-refresh",
  name: "Load new notifications automatically",
  section: "github-notifications",
  description:
    'Clicks GitHub\'s "1 new notification" notice for you, so new notifications show up without reloading the page. Waits while you have rows ticked, are typing, or have the mouse over the list.',
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const NOTICE = /^\d+ new notifications?$/i;
    const RETRY_MS = 3000;
    // GitHub may keep the notice up while it loads; do not click it again.
    const LOADING_MS = 10000;
    let clickedAt = -Infinity;

    // The shown notice, as the element to click, or null.
    function notice() {
      for (const el of document.querySelectorAll("a, button")) {
        if (NOTICE.test(el.textContent.trim()) && el.offsetParent !== null) return el;
      }
      return null;
    }

    const list = () => GitHub.rowBoxes()[0]?.closest("ul") ?? null;

    function inYourWay() {
      if (GitHub.rowBoxes().some((b) => b.checked)) return true;
      const active = document.activeElement;
      if (active?.matches?.("input:not([type=checkbox]):not([type=radio]), textarea, [contenteditable='true']")) return true;
      return Boolean(list()?.matches(":hover"));
    }

    let timer = null;
    function check() {
      timer = null;
      const el = notice();
      if (!el) return;
      // Keep checking while the notice is shown, also if the page does not
      // change again.
      timer = setTimeout(check, RETRY_MS);
      if (Date.now() - clickedAt < LOADING_MS || inYourWay()) return;
      clickedAt = Date.now();
      el.click();
    }

    Tweaks.onDomChange(() => {
      if (!timer && notice()) check();
    });
  },
});
