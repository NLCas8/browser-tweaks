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
// A click can get lost, for example when it happens before GitHub's page
// script is ready (more likely when the URL has a #diff-... anchor). So
// instead of clicking once, every check clicks any rich toggle that is still
// off, with a limit per button and a pause between tries.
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

    const MAX_TRIES = 5;
    const RETRY_MS = 500;

    // Files where you picked the source view yourself, so we leave them alone.
    // Holds file keys, or the toggle group element on pages without file ids.
    const userChoseSource = new Set();
    // Per rich button: how often we clicked it and when.
    const tries = new WeakMap();
    // Per button: whether it is a rich toggle. Its name does not change, but
    // the tooltip that holds it can appear later, so an empty name is not
    // cached.
    const isRichCache = new WeakMap();

    function isRichToggle(btn) {
      if (isRichCache.has(btn)) return isRichCache.get(btn);
      const label = labelOf(btn);
      if (!label) return false;
      const rich = RICH_LABEL.test(label);
      isRichCache.set(btn, rich);
      return rich;
    }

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

    // The file key, or else the toggle group (source and rich buttons
    // together), so a choice can still be remembered on pages without ids.
    function choiceKey(btn) {
      return fileKey(btn) ?? btn.closest("ul, .BtnGroup") ?? btn;
    }

    // Remember when you click a toggle yourself (isTrusted is false for
    // clicks made by this script).
    document.addEventListener(
      "click",
      (event) => {
        if (!event.isTrusted) return;
        const btn = event.target.closest?.("button");
        if (!btn) return;
        const label = labelOf(btn);
        if (SOURCE_LABEL.test(label)) userChoseSource.add(choiceKey(btn));
        else if (RICH_LABEL.test(label)) userChoseSource.delete(choiceKey(btn));
      },
      true
    );

    function check() {
      const now = Date.now();
      for (const btn of document.querySelectorAll(
        "button[aria-label], button[aria-labelledby]"
      )) {
        if (!isRichToggle(btn) || isActive(btn)) continue;
        if (userChoseSource.has(choiceKey(btn))) continue;
        const t = tries.get(btn) ?? { count: 0, last: 0 };
        if (t.count >= MAX_TRIES || now - t.last < RETRY_MS) continue;
        tries.set(btn, { count: t.count + 1, last: now });
        btn.click();
        // Check again later in case the click did not take effect and
        // nothing else changes on the page to trigger a new check.
        setTimeout(check, RETRY_MS + 50);
      }
    }

    Tweaks.onDomChange(check);
  },
});
