// Shared helpers for the GitHub features: the GitHub API, and the rows and
// bulk buttons of the notifications page. Loaded after core.js and before the
// features that use it.

/* exported GitHub */
var GitHub = (() => {
  const API = "https://api.github.com";

  // The read-only token saved on the options page, or "" when there is none.
  // It lives in chrome.storage.local, so it is not synced.
  async function token() {
    const { githubToken } = await chrome.storage.local.get("githubToken");
    return githubToken ?? "";
  }

  // GETs a path (or a full api.github.com URL) and returns
  // { data, link }, where link is the Link header used for paging.
  //
  // No extension permission is needed for api.github.com: github.com pages
  // may call it, and it allows requests from any site.
  //
  // At most MAX_REQUESTS run at once, for all features together. A page with
  // many rows would otherwise send a burst of calls, which can trip GitHub's
  // secondary rate limit (403).
  const MAX_REQUESTS = 4;
  let running = 0;
  const waiting = [];
  async function api(path, auth) {
    const url = path.startsWith("http") ? path : API + path;
    // The token goes to GitHub's API only, also when a next page link says otherwise.
    if (!url.startsWith(`${API}/`)) throw new Error("a link outside GitHub's API");
    if (running >= MAX_REQUESTS) await new Promise((resolve) => waiting.push(resolve));
    running++;
    try {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${auth}`, Accept: "application/vnd.github+json" },
      });
      if (!res.ok) throw new Error(`GitHub said ${res.status}`);
      return { data: await res.json(), link: res.headers.get("link") ?? "" };
    } finally {
      running--;
      waiting.shift()?.();
    }
  }

  // ---------------------------------------------------------- notifications
  //
  // Markup: each notification is a row holding a checkbox named
  // "notification_ids[]", and a link to its pull request or issue. Ticking a
  // row shows GitHub's bar with bulk buttons such as "Mark as read" and
  // "Done", each inside an element with the class
  // "js-notification-bulk-action". If GitHub changes this, update
  // ROW_CHECKBOX or BULK_ACTION.
  //
  // Each repository group also has its own "Mark as done" button in its
  // header, which clears the whole group. That one must never be pressed, so
  // buttons are only looked for inside the bulk bar.

  const ROW_CHECKBOX = 'input[type="checkbox"][name="notification_ids[]"]';
  const BULK_ACTION = ".js-notification-bulk-action";

  const rowBoxes = () => [...document.querySelectorAll(ROW_CHECKBOX)];
  const rowOf = (box) => box.closest("li") ?? box.parentElement;
  // Only the link to the pull request or issue holds the title. The rest of
  // the row can hold other text, such as the "what's new" list.
  const linkOf = (row) => row.querySelector('a[href*="/pull/"], a[href*="/issues/"]');

  // { repo: "owner/name", num: "12", isPull } for a row, or null.
  function itemOf(row) {
    const link = linkOf(row);
    if (!link) return null;
    const m = /^\/([^/]+\/[^/]+)\/(pull|issues)\/(\d+)/.exec(new URL(link.href, location.href).pathname);
    return m && { repo: m[1], num: m[3], isPull: m[2] === "pull" };
  }

  // A shown button in GitHub's bulk bar with one of these labels.
  function bulkButton(labels) {
    return [...document.querySelectorAll(`${BULK_ACTION} button`)].find(
      (b) => labels.includes(b.textContent.trim()) && b.offsetParent !== null
    );
  }

  // Ticks the boxes and presses GitHub's bulk button with one of the labels,
  // waiting up to a second for its bar to show. Without the button, the boxes
  // are unticked again.
  //
  // Returns true when it started. Returns false, and does nothing, while any
  // row is ticked (by you, or by another feature that is still busy), so it
  // never mixes into a selection. When it started, onDone(pressed) is called
  // at the end, with whether the button was found and pressed.
  let busy = false;
  function pressBulk(boxes, labels, onDone = () => {}) {
    if (busy || rowBoxes().some((b) => b.checked)) return false;
    busy = true;
    for (const b of boxes) b.click(); // a click, so GitHub's script shows its bar
    let waits = 0;
    const look = () => {
      const button = bulkButton(labels);
      if (button) button.click();
      else if (++waits < 20) return setTimeout(look, 50);
      else for (const b of boxes) if (b.checked) b.click();
      busy = false;
      onDone(Boolean(button));
    };
    setTimeout(look, 50);
    return true;
  }

  // Calls fn now, when the page changes, and when a row is ticked or
  // unticked. Unticking does not always change the page, so a feature that
  // waited for you to clear your selection would otherwise not notice.
  function onRowsChange(fn) {
    document.addEventListener("change", (event) => {
      if (event.target.matches?.(ROW_CHECKBOX)) fn();
    });
    return Tweaks.onDomChange(fn);
  }

  return { API, token, api, ROW_CHECKBOX, rowBoxes, rowOf, linkOf, itemOf, pressBulk, onRowsChange };
})();
