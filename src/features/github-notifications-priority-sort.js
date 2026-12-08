// GitHub: sort notifications by priority.
//
// Adds "Priority" to GitHub's own "Sort by" menu on the notifications page.
// It sorts on the page, by the colored status label: red (needs you) first,
// then amber, green, rows without a label, and grey (nothing to do) last.
// Rows of the same color keep GitHub's order. The repository groups are
// sorted too, by their most urgent row. Your choice is remembered in this
// browser; picking one of GitHub's own orders turns it off.
//
// Rows move as their labels load, so nothing moves while the mouse is over
// the list (it could make you click the wrong row); it sorts once the mouse
// leaves.
//
// Needs "Status instead of reason" for the labels. Without them every row
// ranks the same, so GitHub's order stays.
//
// Markup: the menu is the Primer action menu in ".notification-sort-by":
// "ul[role=menu]" with "li.ActionListItem" items, each a form with a
// "button.ActionListContent" (role menuitemradio). The groups are the
// ".js-notifications-group" boxes, inside the list container; the status
// label is ".tweaks-status-{kind}".

Tweaks.register({
  id: "github-notifications-priority-sort",
  name: "Sort by priority",
  section: "github-notifications",
  description:
    'Adds "Priority" to GitHub\'s "Sort by" menu: notifications that need you (red status) come first, those with nothing to do (grey) last.',
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const KEY = "tweaks-notifications-sort";
    const LIST = ".js-navigation-container.js-active-navigation-container";
    const RANK = { danger: 0, attention: 1, success: 2, none: 3, muted: 4 };

    const on = () => localStorage.getItem(KEY) === "priority";

    function rankOf(row) {
      const label = row.querySelector(".tweaks-status");
      const kind = label && [...label.classList].find((c) => c.startsWith("tweaks-status-"))?.slice(14);
      return RANK[kind] ?? RANK.none;
    }

    // Puts children in the given order, moving only when it differs, so the
    // page watcher is not woken for nothing.
    function order(parent, sorted) {
      const now = [...parent.children].filter((c) => sorted.includes(c));
      if (now.every((c, i) => c === sorted[i])) return;
      const anchor = now.at(-1)?.nextSibling ?? null;
      for (const c of sorted) parent.insertBefore(c, anchor);
    }

    // Stable: equal ranks keep their order, which GitHub's order set first.
    function sortBy(items, rank) {
      return items
        .map((item, i) => ({ item, i, r: rank(item) }))
        .sort((a, b) => a.r - b.r || a.i - b.i)
        .map((x) => x.item);
    }

    function sortRows() {
      const list = document.querySelector(LIST);
      if (!on() || !list || list.matches(":hover")) return;
      for (const ul of list.querySelectorAll(".js-notifications-group ul")) {
        const rows = [...ul.children].filter((li) => li.matches("li.notifications-list-item"));
        // GitHub's order is kept as a number on each row, so unsorting is possible.
        rows.forEach((row, i) => (row.dataset.tweaksOrder ??= String(i)));
        order(ul, sortBy(sortBy(rows, (r) => Number(r.dataset.tweaksOrder)), rankOf));
      }
      const groups = [...list.querySelectorAll(":scope > .js-notifications-group")];
      groups.forEach((g, i) => (g.dataset.tweaksOrder ??= String(i)));
      const best = (g) => Math.min(RANK.none, ...[...g.querySelectorAll("li.notifications-list-item")].map(rankOf));
      order(list, sortBy(sortBy(groups, (g) => Number(g.dataset.tweaksOrder)), best));
    }

    function unsort() {
      const list = document.querySelector(LIST);
      if (!list) return;
      for (const ul of list.querySelectorAll(".js-notifications-group ul")) {
        const rows = [...ul.children].filter((li) => li.dataset.tweaksOrder);
        order(ul, sortBy(rows, (r) => Number(r.dataset.tweaksOrder)));
      }
      const groups = [...list.querySelectorAll(":scope > .js-notifications-group")].filter((g) => g.dataset.tweaksOrder);
      order(list, sortBy(groups, (g) => Number(g.dataset.tweaksOrder)));
    }

    // Shows which order is picked: the check mark, and the button's label.
    function showPicked(menu) {
      const priority = on();
      for (const item of menu.querySelectorAll("button.ActionListContent[role=menuitemradio]")) {
        const ours = item.classList.contains("tweaks-sort-priority");
        // GitHub's own choice is remembered, to put it back.
        if (!ours && item.dataset.tweaksChecked === undefined) item.dataset.tweaksChecked = item.getAttribute("aria-checked");
        const checked = ours ? priority : !priority && item.dataset.tweaksChecked === "true";
        item.setAttribute("aria-checked", String(checked));
      }
      const label = menu.closest(".notification-sort-by")?.querySelector(".Button-label > span:not(.color-fg-muted)");
      if (label) {
        label.dataset.tweaksLabel ??= label.textContent;
        const text = priority ? "Priority" : label.dataset.tweaksLabel;
        // Only when it differs: a new text wakes the page watcher, which
        // calls this again.
        if (label.textContent !== text) label.textContent = text;
      }
    }

    function addItem(menu) {
      const template = menu.querySelector("li.ActionListItem");
      const button = template?.querySelector("button.ActionListContent");
      if (!button) return;
      const li = document.createElement("li");
      li.className = template.className;
      li.setAttribute("role", "none");
      const item = button.cloneNode(true);
      item.removeAttribute("id");
      item.type = "button";
      item.classList.add("tweaks-sort-priority");
      item.querySelector(".ActionListItem-label").textContent = "Priority";
      li.append(item);
      menu.append(li);

      item.addEventListener("click", () => {
        localStorage.setItem(KEY, "priority");
        showPicked(menu);
        menu.closest("[popover]")?.hidePopover?.();
        sortRows();
      });
      // GitHub's own orders reload the page; this one is turned off first.
      menu.addEventListener("click", (e) => {
        const picked = e.target.closest("button.ActionListContent");
        if (picked && picked !== item) {
          localStorage.removeItem(KEY);
          showPicked(menu);
          unsort();
        }
      });
    }

    let listenedTo = null;
    Tweaks.onDomChange(() => {
      const menu = document.querySelector(".notification-sort-by ul[role=menu]");
      if (menu && !menu.querySelector(".tweaks-sort-priority")) addItem(menu);
      if (menu) showPicked(menu);
      const list = document.querySelector(LIST);
      // Sorts what loaded while the mouse was over the list.
      if (list && list !== listenedTo) {
        listenedTo = list;
        list.addEventListener("mouseleave", sortRows);
      }
      sortRows();
    });
  },
});
