// GitHub: simple hotkeys on the notifications page.
//
// The arrow keys move a highlight through the notifications, and one key
// acts on the highlighted one:
//   Up, Down   move to the previous or next notification
//   Enter      open it
//   d          mark as done
//   m          unsubscribe
//   r          mark as read
//   u          mark as unread
//   Esc        remove the highlight
// When you have rows ticked, d, m, r and u act on the ticked rows instead.
// The actions press GitHub's own buttons, so they do what GitHub does.
// After done or unsubscribe the row leaves the list, and the highlight moves
// to the next one. Rows hidden by the search are skipped. The keys do
// nothing while you type in a field, or with Shift, Cmd, Ctrl or Alt held, so
// browser shortcuts keep working. GitHub's own keys (j, k, x, e and so on)
// keep working too.
//
// Markup: see the notifications part of src/github.js. The highlight is our
// own class, "tweaks-hotkey-focus", on the row.

Tweaks.register({
  id: "github-notifications-hotkeys",
  name: "Hotkeys",
  section: "github-notifications",
  description:
    "Arrow keys move through the notifications. Enter opens one, d marks it done, m unsubscribes, r marks it read and u unread.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const FOCUS = "tweaks-hotkey-focus";
    const ACTIONS = {
      d: { labels: ["Done"], leaves: true },
      m: { labels: ["Unsubscribe"], leaves: true },
      r: { labels: ["Mark as read"], leaves: false },
      u: { labels: ["Mark as unread"], leaves: false },
    };

    Tweaks.addStyle(`
      li.notifications-list-item.${FOCUS} {
        outline: 2px solid var(--focus-outlineColor, #1f6feb); outline-offset: -2px;
      }
      .tweaks-hotkey-help { font-size: 12px; color: var(--fgColor-muted, #8b949e); }
      .tweaks-hotkey-help kbd { font-size: 11px; }
      .tweaks-hotkey-help kbd:not(:first-child) { margin-left: 10px; }
    `);

    // Only the notifications page has notification rows.
    const onPage = () => GitHub.rowBoxes().length > 0;
    // Rows you can see: not hidden by the search or otherwise.
    const rows = () =>
      GitHub.rowBoxes()
        .map((b) => GitHub.rowOf(b))
        .filter((r) => r?.getClientRects().length);
    // The highlighted row, while you can still see it: a row the search
    // hid since is not acted on.
    const focused = () => {
      const row = document.querySelector(`li.${FOCUS}`);
      return row?.getClientRects().length ? row : null;
    };

    function focus(row) {
      document.querySelector(`li.${FOCUS}`)?.classList.remove(FOCUS);
      if (!row) return;
      row.classList.add(FOCUS);
      row.scrollIntoView({ block: "nearest" });
    }

    function move(step) {
      const all = rows();
      if (!all.length) return;
      const at = all.indexOf(focused());
      const next = at < 0 ? (step > 0 ? 0 : all.length - 1) : Math.min(all.length - 1, Math.max(0, at + step));
      focus(all[next]);
    }

    function act({ labels, leaves }) {
      const ticked = GitHub.rowBoxes().filter((b) => b.checked);
      if (ticked.length) {
        // Your own selection: GitHub's bar is already there. The highlight
        // is left as it is.
        GitHub.bulkButton(labels)?.click();
        return;
      }
      const row = focused();
      const box = row?.querySelector(GitHub.ROW_CHECKBOX);
      if (!box) return;
      const before = rows();
      const at = before.indexOf(row);
      GitHub.pressBulk([box], labels, (pressed) => {
        if (!pressed || !leaves) return;
        // The row leaves the list; highlight the one that took its place.
        const wait = (tries) => {
          if (row.isConnected && row.getClientRects().length && tries) return setTimeout(() => wait(tries - 1), 100);
          const now = rows();
          focus(now[Math.min(at, now.length - 1)] ?? null);
        };
        wait(30);
      });
    }

    function typing(target) {
      return target?.closest?.("input, textarea, select, [contenteditable=''], [contenteditable='true']");
    }

    document.addEventListener("keydown", (e) => {
      if (!onPage() || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || typing(e.target)) return;
      const key = e.key;
      let handled = true;
      if (key === "ArrowDown") move(1);
      else if (key === "ArrowUp") move(-1);
      else if (key === "Enter" && focused()) GitHub.linkOf(focused())?.click();
      else if (key === "Escape" && focused()) focus(null);
      else if (ACTIONS[key] && (focused() || GitHub.rowBoxes().some((b) => b.checked))) act(ACTIONS[key]);
      else handled = false;
      if (handled) e.preventDefault();
    });

    // A short line that lists the keys, next to the select buttons.
    Tweaks.onDomChange(() => {
      if (!onPage() || document.querySelector(".tweaks-hotkey-help")) return;
      const spot = document.querySelector(".tweaks-notif-buttons");
      if (!spot) return;
      const help = document.createElement("span");
      help.className = "tweaks-hotkey-help";
      const keys = [["↑↓", "move"], ["Enter", "open"], ["d", "done"], ["m", "unsubscribe"], ["r", "read"], ["u", "unread"]];
      keys.forEach(([k, what]) => {
        const kbd = document.createElement("kbd");
        kbd.textContent = k;
        help.append(kbd, ` ${what}`);
      });
      spot.append(help);
    });
  },
});
