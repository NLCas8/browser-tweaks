// GitHub: search and select on the notifications page.
//
// GitHub's notifications page can filter by repo, reason and so on, but not
// by words in the title. This adds a bar above the list with:
// - a search box that hides rows whose text does not hold every typed word
// - buttons next to "Select all" that tick the checkbox of every shown pull request that is merged
//   or closed, so GitHub's own bar can mark them done in one go
// - a button that does both and presses GitHub's own "Done" right away
//
// ponytail: the search only covers the page you are on (GitHub shows 25 or
// 50 per page). Searching all pages would need fetching the other pages.
//
// Markup: each notification is a row holding a checkbox named
// "notification_ids[]". The state of a pull request shows as an icon:
// octicon-git-merge (merged) or octicon-git-pull-request-closed (closed).
// If GitHub changes this, update ROW_CHECKBOX or STATES below.

Tweaks.register({
  id: "github-notifications-search",
  name: "Search and select",
  section: "github-notifications",
  description:
    "Adds a search box that filters the notifications on the page you are on, buttons to select all merged or closed pull requests, and one to mark them all as done.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const ROW_CHECKBOX = 'input[type="checkbox"][name="notification_ids[]"]';
    const STATES = {
      merged: ".octicon-git-merge",
      closed: ".octicon-git-pull-request-closed",
    };

    Tweaks.addStyle(`
      .tweaks-notif-bar {
        display: flex; gap: 8px; align-items: center; flex-wrap: wrap;
        margin-bottom: 12px;
      }
      .tweaks-notif-bar input[type="search"] { flex: 1; min-width: 200px; }
      .tweaks-notif-buttons {
        display: inline-flex; gap: 8px; margin-left: 16px; vertical-align: middle;
      }
      .tweaks-notif-hidden { display: none !important; }
    `);

    let query = "";

    // Rows are found through their checkbox, so the bar never depends on
    // GitHub's class names for the row itself.
    const rows = () =>
      [...document.querySelectorAll(ROW_CHECKBOX)]
        .map((box) => box.closest("li") ?? box.parentElement)
        .filter(Boolean);

    function applyFilter() {
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      for (const row of rows()) {
        const text = row.textContent.toLowerCase();
        const hide = !words.every((w) => text.includes(w));
        row.classList.toggle("tweaks-notif-hidden", hide);
      }
    }

    // Ticks the box through a click, so GitHub's script notices it and shows
    // its "Mark as done" bar.
    function select(state) {
      for (const row of rows()) {
        if (row.classList.contains("tweaks-notif-hidden")) continue;
        if (!row.querySelector(STATES[state])) continue;
        const box = row.querySelector(ROW_CHECKBOX);
        if (!box.checked) box.click();
      }
    }

    function button(label, onClick) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn btn-sm";
      b.textContent = label;
      b.addEventListener("click", () => onClick(b));
      return b;
    }

    // Shows a short message on the button, then its label again.
    function flash(b, text) {
      const label = b.dataset.label ?? (b.dataset.label = b.textContent);
      b.textContent = text;
      clearTimeout(b.tweaksTimer);
      b.tweaksTimer = setTimeout(() => (b.textContent = label), 3000);
    }

    // Ticks every shown merged or closed pull request and presses GitHub's
    // own "Done" for them. Rows hidden by the search are left alone. It
    // refuses while you have rows ticked, so your own selection is never
    // marked done with them.
    function markDone(b) {
      const boxes = rows()
        .filter((row) => !row.classList.contains("tweaks-notif-hidden"))
        .filter((row) => row.querySelector(`${STATES.merged}, ${STATES.closed}`))
        .map((row) => row.querySelector(ROW_CHECKBOX));
      if (!boxes.length) return flash(b, "No merged or closed PRs");
      const started = GitHub.pressBulk(boxes, ["Done"], (pressed) =>
        flash(b, pressed ? `Marked ${boxes.length} as done` : "Could not find GitHub's Done button")
      );
      if (!started) flash(b, "Untick your rows first");
    }

    function addBar(firstRow) {
      const bar = document.createElement("div");
      bar.className = "tweaks-notif-bar";
      const search = document.createElement("input");
      search.type = "search";
      search.className = "form-control input-sm";
      search.placeholder = "Search notifications on this page";
      search.setAttribute("aria-label", "Search notifications on this page");
      search.value = query;
      search.addEventListener("input", () => {
        query = search.value;
        applyFilter();
      });
      bar.append(search);
      // Above the box that holds the list, so it sits outside GitHub's own
      // header row with the "select all" checkbox.
      const list = firstRow.closest("ul") ?? firstRow;
      const box = list.closest(".Box") ?? list;
      box.before(bar);
    }

    // The buttons go right after GitHub's "Select all" checkbox, outside its
    // label so a click on them does not toggle it. Without that checkbox
    // they go in the search bar.
    function addButtons() {
      const group = document.createElement("span");
      group.className = "tweaks-notif-buttons";
      group.append(
        button("Select merged PRs", () => select("merged")),
        button("Select closed PRs", () => select("closed")),
        button("Mark merged and closed as done", markDone)
      );
      const selectAll = document.querySelector('input[type="checkbox"][data-check-all]');
      const spot =
        selectAll?.closest("label") ??
        selectAll ??
        [...document.querySelectorAll("label")].find((l) => l.textContent.trim() === "Select all");
      if (spot) spot.after(group);
      else document.querySelector(".tweaks-notif-bar").append(group);
    }

    Tweaks.onDomChange(() => {
      const all = rows();
      if (!all.length) return;
      if (!document.querySelector(".tweaks-notif-bar")) addBar(all[0]);
      if (!document.querySelector(".tweaks-notif-buttons")) addButtons();
      // Only classes change here, which the watcher ignores, so no loop.
      if (query) applyFilter();
    });
  },
});
