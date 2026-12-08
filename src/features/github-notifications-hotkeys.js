// GitHub: simple hotkeys on the notifications page.
//
// The arrow keys move a highlight through the notifications, and one key
// acts on the highlighted one:
//   Up, Down   move to the previous or next notification
//   Space      tick or untick it
//   Enter      open it
//   d          mark as done
//   m          unsubscribe
//   r          mark as read, or as unread when it is read
//   u          undo the last d, m or r
//   Esc        remove the highlight
// When you have rows ticked, d, m and r act on the ticked rows instead (then
// u cannot undo it). The actions press GitHub's own buttons, so they do what
// GitHub does: d and m use the row's own buttons, r uses GitHub's bar for
// ticked rows (the row is ticked for a moment, out of sight). After done or
// unsubscribe the row leaves the list, and the highlight moves to the next
// one. Rows hidden by the search are skipped. The keys do nothing while you
// type in a field, or with Shift, Cmd, Ctrl or Alt held, so other shortcuts
// keep working. GitHub's own keys (j, k, x, e and so on) keep working too.
//
// Markup: each row holds hidden forms with GitHub's own buttons, such as
// "form[action$='/archive']" (Done), "/unarchive" (Move to inbox),
// "/unsubscribe" and "/subscribe". A row marked done stays in the page with
// the class "notification-archived", hidden. The highlight is our own class,
// "tweaks-hotkey-focus", on the row.

Tweaks.register({
  id: "github-notifications-hotkeys",
  name: "Hotkeys",
  section: "github-notifications",
  description:
    "Arrow keys move through the notifications. Space ticks one, Enter opens it, d marks it done, m unsubscribes, r marks it read or unread, and u undoes.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const FOCUS = "tweaks-hotkey-focus";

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
    const shown = (row) => Boolean(row?.isConnected && row.getClientRects().length);
    // Rows you can see: not hidden by the search, nor marked done.
    const rows = () =>
      GitHub.rowBoxes()
        .map((b) => GitHub.rowOf(b))
        .filter(shown);
    // The highlighted row, while you can still see it: a row the search
    // hid since is not acted on.
    const focused = () => {
      const row = document.querySelector(`li.${FOCUS}`);
      return shown(row) ? row : null;
    };
    const ticked = () => GitHub.rowBoxes().filter((b) => b.checked);
    // One of the row's own hidden buttons, by the end of its form's address.
    const rowButton = (row, path) => row.querySelector(`form[action$="${path}"] button`);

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

    // After done or unsubscribe the row leaves; highlight the one that took
    // its place.
    function focusAfter(row, at) {
      const wait = (tries) => {
        if (shown(row) && tries) return setTimeout(() => wait(tries - 1), 100);
        const now = rows();
        focus(now[Math.min(at, now.length - 1)] ?? null);
      };
      wait(30);
    }

    // What u undoes: { row, undo }.
    let last = null;

    function leave(path, undoPaths) {
      const row = focused();
      const button = row && rowButton(row, path);
      if (!button) return;
      const at = rows().indexOf(row);
      button.click();
      last = {
        row,
        undo() {
          // One after the other, so GitHub gets them in order.
          undoPaths.forEach((p, i) => setTimeout(() => rowButton(row, p)?.click(), i * 300));
          // Shown again once GitHub has put it back.
          const wait = (tries) => {
            if (!shown(row) && tries) return setTimeout(() => wait(tries - 1), 100);
            if (shown(row)) focus(row);
          };
          wait(30);
        },
      };
      focusAfter(row, at);
    }

    function readOrUnread(row) {
      const label = row.classList.contains("notification-unread") ? "Mark as read" : "Mark as unread";
      const box = row.querySelector(GitHub.ROW_CHECKBOX);
      if (!box) return;
      // Undoable only once GitHub's button was really pressed.
      GitHub.pressBulk([box], [label], (pressed) => {
        if (pressed) last = { row, undo: () => shown(row) && readOrUnread(row) };
      });
    }

    function act(key) {
      const mine = ticked();
      if (mine.length) {
        // Your own selection: GitHub's bar is already there.
        const labels = { d: ["Done"], m: ["Unsubscribe"], r: ["Mark as read"] }[key];
        const button = GitHub.bulkButton(labels);
        if (button) {
          button.click();
          last = null; // ticked rows cannot be undone
        }
        return;
      }
      if (key === "d") leave("/archive", ["/unarchive"]);
      else if (key === "m") leave("/unsubscribe", ["/subscribe", "/unarchive"]);
      else if (key === "r" && focused()) readOrUnread(focused());
    }

    function undo() {
      if (!last) return;
      const { undo: run } = last;
      last = null;
      run();
    }

    const typing = (target) =>
      target?.closest?.("input, textarea, select, [contenteditable=''], [contenteditable='true']");

    // Before GitHub's own key handling, so Enter and Space reach us.
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || typing(e.target) || !onPage()) return;
        const row = focused();
        const key = e.key;
        let handled = true;
        if (key === "ArrowDown") move(1);
        else if (key === "ArrowUp") move(-1);
        else if (key === " " && row) row.querySelector(GitHub.ROW_CHECKBOX)?.click();
        else if (key === "Enter" && row) GitHub.linkOf(row)?.click();
        else if (key === "Escape" && row) focus(null);
        else if ((key === "d" || key === "m" || key === "r") && (row || ticked().length)) act(key);
        else if (key === "u" && last) undo();
        else handled = false;
        if (handled) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      true
    );

    // A short line that lists the keys, next to the select buttons.
    Tweaks.onDomChange(() => {
      if (!onPage() || document.querySelector(".tweaks-hotkey-help")) return;
      const spot = document.querySelector(".tweaks-notif-buttons");
      if (!spot) return;
      const help = document.createElement("span");
      help.className = "tweaks-hotkey-help";
      const keys = [
        ["↑↓", "move"],
        ["Space", "select"],
        ["Enter", "open"],
        ["d", "done"],
        ["m", "unsubscribe"],
        ["r", "read or unread"],
        ["u", "undo"],
      ];
      for (const [k, what] of keys) {
        const kbd = document.createElement("kbd");
        kbd.textContent = k;
        help.append(kbd, ` ${what}`);
      }
      spot.append(help);
    });
  },
});
