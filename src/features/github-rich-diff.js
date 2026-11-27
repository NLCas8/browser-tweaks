// GitHub: show the rich diff by default.
//
// GitHub always shows the source diff first for files that also have a rich
// view (Markdown, images, notebooks). This switches each such file to the rich
// view. If you switch a file back to source by hand, it stays that way.
//
// It supports both GitHub diff views:
// - classic view (/pull/N/files, commits): the toggle has an aria-label and
//   shows its state with the "selected" class or aria-current.
// - new "Files changed" view (/pull/N/changes): the toggle is a segmented
//   control whose name comes from a tooltip via aria-labelledby, and shows its
//   state with aria-pressed. Files are rendered lazily while you scroll, so a
//   file's buttons can be created again later.
//
// If GitHub changes its HTML and this stops working, inspect the toggle button
// and update RICH_LABEL, SOURCE_LABEL or fileKey() below.

Tweaks.register({
  id: "github-rich-diff",
  name: "GitHub: rich diff by default",
  description:
    "Shows the rendered (rich) diff instead of the source diff for Markdown and other prose files in pull requests and commits.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const RICH_LABEL = /^display (the )?rich diff$/i;
    const SOURCE_LABEL = /^display (the )?source diff$/i;

    // Files where you picked the source view yourself, so we leave them alone.
    const userChoseSource = new Set();
    // Buttons we already clicked, so we never click the same one twice.
    const clicked = new WeakSet();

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

    function isActive(btn) {
      return (
        btn.getAttribute("aria-pressed") === "true" ||
        btn.getAttribute("aria-current") === "true" ||
        btn.classList.contains("selected")
      );
    }

    // A stable key for the file a button belongs to. Both views wrap each
    // file in an element with id="diff-<hash>". The page path is included so
    // the same file in another PR or commit gets its own key.
    // Other elements also have ids starting with "diff-" (such as the file
    // tree), so only accept "diff-" followed by a long hash.
    function fileKey(btn) {
      let el = btn.closest('[id^="diff-"]');
      while (el && !/^diff-[0-9a-f]{32,}$/.test(el.id)) {
        el = el.parentElement?.closest('[id^="diff-"]');
      }
      return el ? `${location.pathname}#${el.id}` : null;
    }

    // Remember when you click a toggle yourself (isTrusted is false for
    // clicks made by this script).
    document.addEventListener(
      "click",
      (event) => {
        if (!event.isTrusted) return;
        const btn = event.target.closest?.("button");
        if (!btn) return;
        const key = fileKey(btn);
        if (!key) return;
        const label = labelOf(btn);
        if (SOURCE_LABEL.test(label)) userChoseSource.add(key);
        else if (RICH_LABEL.test(label)) userChoseSource.delete(key);
      },
      true
    );

    Tweaks.onDomChange(() => {
      for (const btn of document.querySelectorAll(
        "button[aria-label], button[aria-labelledby]"
      )) {
        if (clicked.has(btn) || !RICH_LABEL.test(labelOf(btn))) continue;
        clicked.add(btn);
        if (isActive(btn)) continue;
        const key = fileKey(btn);
        if (key && userChoseSource.has(key)) continue;
        btn.click();
      }
    });
  },
});
