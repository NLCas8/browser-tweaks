// GitHub: load new notifications automatically.
//
// When a new notification arrives while the notifications page is open,
// GitHub shows "1 new notification" and waits for you to click it, which
// reloads the whole page (and loses your scroll position). Instead, this
// fetches the same page in the background and swaps in only the parts that
// changed: the notification list, the notice, the inbox counts in the
// sidebar, and the tab title. The rest of the page, such as the search box
// and where you scrolled to, stays as it is.
//
// It waits while that would get in your way: while you have rows ticked,
// while you are typing in a field, and while the mouse is over the list
// (rows moving under the pointer could make you click the wrong one). As
// long as the notice is shown, it checks again every few seconds.
//
// Markup: the notice is a link with the text "N new notification(s)" inside
// ".notification-recent-alerts". The groups of notifications are inside
// ".js-navigation-container.js-active-navigation-container", and the sidebar
// counts in "nav.js-notification-inboxes" and "nav.js-notification-new-filters".
// GitHub's own scripts keep working on the new rows (checked on the live
// page: ticking a row still shows GitHub's bulk bar). If GitHub changes the
// list container, nothing is swapped and the notice stays for you to click.

Tweaks.register({
  id: "github-notifications-auto-refresh",
  name: "Load new notifications automatically",
  section: "github-notifications",
  description:
    'When GitHub shows "1 new notification", loads the new notifications into the list without reloading the page. Waits while you have rows ticked, are typing, or have the mouse over the list.',
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const NOTICE = /^\d+ new notifications?$/i;
    const LIST = ".js-navigation-container.js-active-navigation-container";
    // Parts that are replaced as a whole with their new version.
    const PARTS = [".notification-recent-alerts", "nav.js-notification-inboxes", "nav.js-notification-new-filters"];
    const RETRY_MS = 3000;
    // At most one background load per this long, so a notice that does not
    // go away never makes it fetch the page over and over.
    const MIN_GAP_MS = 30000;
    let lastLoad = -Infinity;

    // Whether GitHub shows its "N new notifications" notice.
    const noticeShown = () =>
      [...document.querySelectorAll("a, button")].some(
        (el) => NOTICE.test(el.textContent.trim()) && el.offsetParent !== null
      );

    const list = () => document.querySelector(LIST);

    function inYourWay() {
      if (GitHub.rowBoxes().some((b) => b.checked)) return true;
      const active = document.activeElement;
      if (active?.matches?.("input:not([type=checkbox]):not([type=radio]), textarea, [contenteditable='true']")) return true;
      return Boolean(list()?.matches(":hover"));
    }

    // Fetches this page again and swaps in the new list. Returns whether it
    // did.
    async function refresh() {
      const res = await fetch(location.href, { credentials: "same-origin", headers: { Accept: "text/html" } });
      if (!res.ok) return false;
      const doc = new DOMParser().parseFromString(await res.text(), "text/html");
      const fresh = doc.querySelector(LIST);
      const old = list();
      // You may have started something while the page loaded.
      if (!fresh || !old || inYourWay()) return false;
      // Our own parts in the list, such as the search bar, stay where they
      // are, so they do not flicker or lose what you typed.
      const ours = [...old.children].filter((el) => [...el.classList].some((c) => c.startsWith("tweaks-")));
      old.replaceChildren(...ours, ...[...fresh.childNodes].map((n) => document.adoptNode(n)));
      for (const part of PARTS) {
        const now = document.querySelector(part);
        const next = doc.querySelector(part);
        if (now && next) now.replaceWith(document.adoptNode(next));
      }
      if (doc.title) document.title = doc.title;
      return true;
    }

    let timer = null;
    let loading = false;
    async function check() {
      timer = null;
      if (loading || !noticeShown()) return;
      // Keep checking while the notice is shown, also if the page does not
      // change again (for example when a refresh had to wait).
      timer = setTimeout(check, RETRY_MS);
      if (inYourWay() || Date.now() - lastLoad < MIN_GAP_MS) return;
      loading = true;
      lastLoad = Date.now();
      try {
        await refresh();
      } catch (err) {
        console.warn("[Browser Tweaks] could not load new notifications:", err);
      } finally {
        loading = false;
        // A check that came while loading stopped without a new timer.
        if (!timer && noticeShown()) timer = setTimeout(check, RETRY_MS);
      }
    }

    Tweaks.onDomChange(() => {
      if (!timer && !loading && noticeShown()) check();
    });
  },
});
