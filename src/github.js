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
  // secondary rate limit (403). GitHub allows far more at once (100), but
  // there is no need to come close.
  const MAX_REQUESTS = 8;
  let running = 0;
  const waiting = [];
  async function limited(fn) {
    if (running >= MAX_REQUESTS) await new Promise((resolve) => waiting.push(resolve));
    running++;
    try {
      return await fn();
    } finally {
      running--;
      waiting.shift()?.();
    }
  }

  async function api(path, auth) {
    const url = path.startsWith("http") ? path : API + path;
    // The token goes to GitHub's API only, also when a next page link says otherwise.
    if (!url.startsWith(`${API}/`)) throw new Error("a link outside GitHub's API");
    return limited(async () => {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${auth}`, Accept: "application/vnd.github+json" },
      });
      if (!res.ok) throw new Error(`GitHub said ${res.status}`);
      return { data: await res.json(), link: res.headers.get("link") ?? "" };
    });
  }

  // Runs a GraphQL query (a read: GitHub's GraphQL API answers POST
  // requests for reads too) and returns its data. Used where the REST API
  // lacks a field, such as whether a review thread is resolved.
  async function graphql(query, variables, auth) {
    return limited(async () => {
      const res = await fetch(`${API}/graphql`, {
        method: "POST",
        headers: { Authorization: `Bearer ${auth}`, "Content-Type": "application/json" },
        body: JSON.stringify({ query, variables }),
      });
      if (!res.ok) throw new Error(`GitHub said ${res.status}`);
      const body = await res.json();
      if (body.errors?.length) throw new Error(`GitHub said ${body.errors[0].message}`);
      return body.data;
    });
  }

  // ------------------------------------------------------------ cached data
  //
  // Several features need the same data for a row, so each request is made
  // once per page and shared. Keys hold the time the row was updated, so a
  // newer update loads again. A failed request is not kept.

  const cache = new Map();
  function cached(key, load) {
    if (!cache.has(key)) {
      cache.set(
        key,
        load().catch((err) => {
          cache.delete(key);
          throw err;
        })
      );
    }
    return cache.get(key);
  }
  const clearCache = () => cache.clear();

  // Your own login, or "" when it cannot be read.
  const login = (auth) => cached("login", () => api("/user", auth).then((r) => r.data.login)).catch(() => "");

  // The last events of an issue or pull request, oldest first. The timeline
  // is 100 events per page, so the newest are on the last page. The page
  // before it is read too, in case the last one holds only a few.
  function timeline({ repo, num, updated }, auth) {
    return cached(`timeline ${repo}#${num}@${updated}`, async () => {
      const first = await api(`/repos/${repo}/issues/${num}/timeline?per_page=100`, auth);
      const last = /<([^>]+)>;\s*rel="last"/.exec(first.link)?.[1];
      if (!last) return first.data;
      const lastUrl = new URL(last);
      const page = Number(lastUrl.searchParams.get("page"));
      const urls = [lastUrl.href];
      if (page > 2) {
        const before = new URL(lastUrl);
        before.searchParams.set("page", page - 1);
        urls.unshift(before.href);
      }
      const pages = await Promise.all(urls.map((u) => api(u, auth).then((r) => r.data)));
      return (page === 2 ? [first.data] : []).concat(pages).flat();
    });
  }

  // Code comments of a pull request from the last day before its update.
  // Replies to code comments are not in the timeline.
  function codeComments({ repo, num, updated }, auth) {
    return cached(`comments ${repo}#${num}@${updated}`, async () => {
      const since = new Date(updated - 24 * 3600 * 1000).toISOString();
      return (await api(`/repos/${repo}/pulls/${num}/comments?since=${since}&per_page=100`, auth)).data;
    });
  }

  // The pull request or issue itself: author, state, assignees, and for
  // pull requests the requested reviewers, draft and mergeable.
  function details({ repo, num, isPull, updated }, auth) {
    const path = `/repos/${repo}/${isPull ? "pulls" : "issues"}/${num}`;
    return cached(`details ${repo}#${num}@${updated}`, async () => (await api(path, auth)).data);
  }

  // ------------------------------------------------------------ diff files
  //
  // Helpers for the files of a pull request or commit diff, shared by the
  // rich diff features. GitHub has two diff views:
  // - classic view (/pull/N/files, logged out, some commits): each file is an
  //   element with id="diff-<hash>" (or class "file"), the path is in
  //   data-tagsearch-path, and the source/rich toggle has an aria-label.
  // - new "Files changed" view (/pull/N/changes, commits): each file is a
  //   role="region" without an id, the path is the text of the header link,
  //   and the toggle takes its name from a tooltip (aria-labelledby).

  const RICH_LABEL = /^display (the )?rich diff$/i;
  const SOURCE_LABEL = /^display (the )?source diff$/i;

  // The accessible name of a button, from aria-label or aria-labelledby.
  function labelOf(el) {
    const direct = el.getAttribute("aria-label");
    if (direct) return direct.trim();
    const ids = el.getAttribute("aria-labelledby");
    if (!ids) return "";
    return ids
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ")
      .trim();
  }

  // Whether a toggle button is the one switched on.
  function isActive(btn) {
    return (
      btn.getAttribute("aria-pressed") === "true" ||
      btn.getAttribute("aria-current") === "true" ||
      btn.classList.contains("selected")
    );
  }

  // The element that holds one whole file (header and content), for any
  // element inside it.
  // - pull requests: an element with id="diff-<hash>".
  // - classic commit view: an element with the "file" class.
  // - new commit view: no id or class to go by, only role="region" (one
  //   per file).
  function diffFile(el) {
    let file = el.closest('[id^="diff-"]');
    while (file && !/^diff-[0-9a-f]{32,}$/.test(file.id)) {
      file = file.parentElement?.closest('[id^="diff-"]');
    }
    return file ?? el.closest(".file") ?? el.closest('[role="region"]');
  }

  // The path of a file element, or "" when it cannot be found. The classic
  // view has it in data-tagsearch-path; the new view shows it as the text of
  // the header link, with invisible text direction marks around it.
  function diffFilePath(file) {
    const holder = file.closest("[data-tagsearch-path]") ??
      file.querySelector("[data-tagsearch-path], [data-path], [data-file-path]");
    const fromData =
      holder?.dataset.tagsearchPath ??
      holder?.dataset.path ??
      holder?.dataset.filePath;
    if (fromData) return fromData;
    for (const link of file.querySelectorAll("a")) {
      const text = (link.title || link.textContent)
        .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
        .trim();
      if (/^[^\s]+\.[A-Za-z0-9]+$/.test(text)) return text;
    }
    return "";
  }

  // The source and rich toggle buttons of a file, each null when missing.
  function diffToggles(file) {
    const buttons = [...file.querySelectorAll("button[aria-label], button[aria-labelledby]")];
    const find = (re) => buttons.find((b) => re.test(labelOf(b))) ?? null;
    return { source: find(SOURCE_LABEL), rich: find(RICH_LABEL) };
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

  // { repo: "owner/name", num: "12", isPull, link, updated } for a row, or
  // null. updated is the time the row was last updated, in milliseconds, or
  // NaN when the row shows none.
  function itemOf(row) {
    const link = linkOf(row);
    if (!link) return null;
    const m = /^\/([^/]+\/[^/]+)\/(pull|issues)\/(\d+)/.exec(new URL(link.href, location.href).pathname);
    const time = row.querySelector("relative-time[datetime]")?.getAttribute("datetime");
    return m && { repo: m[1], num: m[3], isPull: m[2] === "pull", link, updated: Date.parse(time ?? "") };
  }

  // A shown button in GitHub's bulk bar with one of these labels.
  // GitHub keeps some actions, such as "Mark as read", in a "..." menu of
  // the bar. A button in a closed menu counts when the menu itself is shown.
  function bulkButton(labels) {
    const shown = (b) => (b.closest(".dropdown-menu")?.parentElement ?? b).offsetParent !== null;
    return [...document.querySelectorAll(`${BULK_ACTION} button`)].find(
      (b) => labels.includes(b.textContent.trim()) && shown(b)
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
  //
  // Ticking rows makes GitHub swap "Select all" for "N selected" and show its
  // bar of bulk buttons (Done, Unsubscribe and so on). While a feature drives
  // that bar, it is kept out of sight with visibility: hidden, which still
  // lets the button be clicked, until GitHub has handled the rows (they are
  // gone or unticked), for at most HIDE_MS.
  const HIDE_MS = 5000;
  const HIDING = "tweaks-bulk-hidden";
  let styled = false;
  let press = 0;
  function hideBar() {
    if (!styled) {
      styled = true;
      Tweaks.addStyle(`
        html.${HIDING} .js-notifications-mark-selected-actions { visibility: hidden !important; }
        html.${HIDING} .js-count-selected-text { display: none !important; }
        html.${HIDING} .js-select-all-text { display: inline !important; }
        html.${HIDING} ${ROW_CHECKBOX}:checked { opacity: 0; }
      `);
    }
    press++; // only the latest press shows the bar again
    document.documentElement.classList.add(HIDING);
  }
  // A row is handled when GitHub removed it ("Done") or changed its state
  // ("Mark as read" keeps the row, and its tick). Rows still ticked then are
  // unticked, so they do not stay selected.
  function showBarWhenDone(boxes) {
    const mine = press;
    const until = Date.now() + HIDE_MS;
    const before = new Map(boxes.map((b) => [b, rowOf(b)?.className]));
    const handled = (b) => !b.isConnected || !b.checked || rowOf(b)?.className !== before.get(b);
    const wait = () => {
      if (!boxes.every(handled) && Date.now() <= until) return setTimeout(wait, 100);
      for (const b of boxes) if (b.isConnected && b.checked) b.click();
      // GitHub can draw a row again, ticked; its new box is unticked too.
      const values = new Set(boxes.map((b) => b.value));
      for (const b of rowBoxes()) if (values.has(b.value) && b.checked) b.click();
      if (mine === press) document.documentElement.classList.remove(HIDING);
    };
    wait();
  }

  let busy = false;
  function pressBulk(boxes, labels, onDone = () => {}) {
    if (busy || rowBoxes().some((b) => b.checked)) return false;
    busy = true;
    hideBar();
    for (const b of boxes) b.click(); // a click, so GitHub's script shows its bar
    let waits = 0;
    const look = () => {
      const button = bulkButton(labels);
      if (button) button.click();
      else if (++waits < 20) return setTimeout(look, 50);
      else for (const b of boxes) if (b.checked) b.click();
      busy = false;
      showBarWhenDone(boxes);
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

  return {
    API,
    token,
    api,
    graphql,
    cached,
    clearCache,
    login,
    timeline,
    codeComments,
    details,
    RICH_LABEL,
    SOURCE_LABEL,
    labelOf,
    isActive,
    diffFile,
    diffFilePath,
    diffToggles,
    ROW_CHECKBOX,
    rowBoxes,
    rowOf,
    linkOf,
    itemOf,
    bulkButton,
    pressBulk,
    onRowsChange,
  };
})();
