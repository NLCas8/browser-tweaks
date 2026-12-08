// GitHub: search and select on the notifications page.
//
// GitHub's notifications search understands filters such as "repo:" and
// "is:unread", but ignores plain words. This makes the plain words in
// GitHub's own search box filter the rows on the page as you type: a row
// stays when its text holds every word. Filters still go to GitHub when you
// press Enter, and the words keep filtering after the page loads. It also
// adds, next to "Select all":
// - buttons that tick the checkbox of every shown pull request that is
//   merged or closed, so GitHub's own bar can mark them done in one go
// - a button that does both and presses GitHub's own "Done" right away
//
// ponytail: the words only filter the page you are on (GitHub shows 25 or
// 50 per page). Searching all pages would need fetching the other pages.
//
// Markup: GitHub's search box is "#notifications-search-input". Each
// notification is a row holding a checkbox named "notification_ids[]". The state of a pull request shows as an icon:
// octicon-git-merge (merged) or octicon-git-pull-request-closed (closed).
// If GitHub changes this, update ROW_CHECKBOX or STATES below.

Tweaks.register({
  id: "github-notifications-search",
  name: "Search and select",
  section: "github-notifications",
  description:
    "Makes plain words in GitHub's notification search filter the notifications on the page as you type, and adds buttons to select all merged or closed pull requests, and one to mark them all as done.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const ROW_CHECKBOX = 'input[type="checkbox"][name="notification_ids[]"]';
    const SEARCH = "#notifications-search-input";
    const STATES = {
      merged: ".octicon-git-merge",
      closed: ".octicon-git-pull-request-closed",
    };

    Tweaks.addStyle(`
      .tweaks-notif-buttons {
        display: inline-flex; gap: 8px; align-items: center; flex-wrap: wrap;
        margin-left: 16px; vertical-align: middle;
      }
      .tweaks-notif-status {
        display: inline-flex; gap: 4px; align-items: center;
        font-size: 12px; color: var(--fgColor-muted, #8b949e);
        opacity: 0; transition: opacity 0.2s;
      }
      .tweaks-notif-status.tweaks-shown { opacity: 1; }
      .tweaks-notif-status.tweaks-success { color: var(--fgColor-success, #3fb950); }
      .tweaks-notif-status.tweaks-warning { color: var(--fgColor-attention, #d29922); }
      .tweaks-notif-hidden { display: none !important; }
    `);

    // Rows are found through their checkbox, so the bar never depends on
    // GitHub's class names for the row itself.
    const rows = () =>
      [...document.querySelectorAll(ROW_CHECKBOX)]
        .map((box) => box.closest("li") ?? box.parentElement)
        .filter(Boolean);

    // The plain words in GitHub's search box, without filters such as
    // "repo:x" or "is:unread".
    const words = () =>
      (document.querySelector(SEARCH)?.value ?? "")
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w && !w.includes(":"));

    function applyFilter() {
      const want = words();
      for (const row of rows()) {
        const text = row.textContent.toLowerCase();
        const hide = !want.every((w) => text.includes(w));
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
      b.addEventListener("click", () => onClick());
      return b;
    }

    // Shows a short message next to the buttons for a few seconds. kind is
    // "success", "warning" or "" (muted).
    let statusTimer;
    function flash(text, kind = "") {
      const status = document.querySelector(".tweaks-notif-status");
      if (!status) return;
      status.textContent = `${kind === "success" ? "\u2713 " : ""}${text}`;
      status.className = `tweaks-notif-status tweaks-shown${kind ? ` tweaks-${kind}` : ""}`;
      clearTimeout(statusTimer);
      statusTimer = setTimeout(() => status.classList.remove("tweaks-shown"), 4000);
    }

    // Ticks every shown merged or closed pull request and presses GitHub's
    // own "Done" for them. Rows hidden by the search are left alone. It
    // refuses while you have rows ticked, so your own selection is never
    // marked done with them.
    function markDone() {
      const boxes = rows()
        .filter((row) => !row.classList.contains("tweaks-notif-hidden"))
        .filter((row) => row.querySelector(`${STATES.merged}, ${STATES.closed}`))
        .map((row) => row.querySelector(ROW_CHECKBOX));
      if (!boxes.length) return flash("No merged or closed pull requests here");
      const started = GitHub.pressBulk(boxes, ["Done"], (pressed) =>
        pressed
          ? flash(`Marked ${boxes.length} as done`, "success")
          : flash("Could not find GitHub's Done button", "warning")
      );
      if (!started) flash("Untick your selected rows first", "warning");
    }

    // The buttons go right after GitHub's "Select all" checkbox, outside its
    // label so a click on them does not toggle it. Without that checkbox
    // they go above the list.
    function addButtons(firstRow) {
      const group = document.createElement("span");
      group.className = "tweaks-notif-buttons";
      group.append(
        button("Select merged PRs", () => select("merged")),
        button("Select closed PRs", () => select("closed")),
        button("Mark merged and closed as done", markDone)
      );
      const status = document.createElement("span");
      status.className = "tweaks-notif-status";
      status.setAttribute("role", "status");
      group.append(status);
      const selectAll = document.querySelector('input[type="checkbox"][data-check-all]');
      const spot =
        selectAll?.closest("label") ??
        selectAll ??
        [...document.querySelectorAll("label")].find((l) => l.textContent.trim() === "Select all");
      if (spot) spot.after(group);
      else (firstRow.closest(".Box") ?? firstRow.closest("ul") ?? firstRow).before(group);
    }

    // GitHub's box can be drawn again, so the typing is heard on the page.
    document.addEventListener("input", (e) => {
      if (e.target.matches?.(SEARCH)) applyFilter();
    });

    Tweaks.onDomChange(() => {
      const all = rows();
      if (!all.length) return;
      if (!document.querySelector(".tweaks-notif-buttons")) addButtons(all[0]);
      // Tell that plain words filter this page.
      const box = document.querySelector(SEARCH);
      if (box && !box.dataset.tweaksHint) {
        box.dataset.tweaksHint = "1";
        box.placeholder = "Search notifications, plain words filter this page";
      }
      // Only classes change here, which the watcher ignores, so no loop.
      applyFilter();
    });
  },
});
