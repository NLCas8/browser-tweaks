// GitHub: show the rich diff by default.
//
// GitHub always shows the source diff first for files that also have a rich
// view. This switches Markdown and other prose files to the rich view (see
// PROSE_FILE); all other files keep the normal diff. If you switch a file
// back to source by hand, it stays that way. (On
// commit pages, which have no file ids, that holds until GitHub draws the
// file again.)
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
  name: "Open the rich diff by default",
  section: "github-diffs",
  description:
    "Shows the rendered (rich) diff instead of the source diff for Markdown and other prose files in pull requests and commits.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const RICH_LABEL = /^display (the )?rich diff$/i;
    const SOURCE_LABEL = /^display (the )?source diff$/i;

    const MAX_TRIES = 5;
    // Long enough for a slow rich view to finish loading before a retry.
    const RETRY_MS = 1500;

    // Files where you picked the source view yourself, so we leave them alone
    // even after GitHub draws the file again. Holds file keys.
    const sourceFiles = new Set();
    // Toggle groups you clicked yourself (either button). The script never
    // clicks those again. This also covers pages without file ids and
    // buttons whose name was not known yet at the time of your click.
    const touchedGroups = new WeakSet();
    // Per rich button: how often we clicked it and when.
    const tries = new WeakMap();
    let pendingCheck = null;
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

    // The element that holds one whole file (header and content).
    // - pull requests: an element with id="diff-<hash>".
    // - classic commit view: an element with the "file" class.
    // - new commit view: no id or class to go by, only role="region" (one
    //   per file). Without this, commit pages found no file, so no file
    //   counted as prose and Markdown was never switched.
    function fileElement(btn) {
      let el = btn.closest('[id^="diff-"]');
      while (el && !/^diff-[0-9a-f]{32,}$/.test(el.id)) {
        el = el.parentElement?.closest('[id^="diff-"]');
      }
      return el ?? btn.closest(".file") ?? btn.closest('[role="region"]');
    }

    // Only prose files are switched. GitHub also offers a rich view for other
    // files (images, notebooks, and in the new view some data files such as
    // YAML and TOML, whose rich view could keep loading forever). Those keep
    // GitHub's normal diff.
    const PROSE_FILE =
      /\.(md|markdown|mdown|mkdn|mkd|mdx|rst|adoc|asciidoc|org|textile)$/i;

    // The path of the file, or "" when it cannot be found. The classic view
    // has it in data-tagsearch-path; the new view shows it as the text of the
    // header link, with invisible text direction marks around it.
    function filePath(file) {
      const holder = file.closest("[data-tagsearch-path]") ??
        file.querySelector("[data-tagsearch-path], [data-path], [data-file-path]");
      const fromData =
        holder?.dataset.tagsearchPath ??
        holder?.dataset.path ??
        holder?.dataset.filePath;
      if (fromData) return fromData;
      for (const link of file.querySelectorAll("a")) {
        const text = (link.title || link.textContent)
          .replace(/[‎‏‪-‮⁦-⁩]/g, "")
          .trim();
        if (/^[^\s]+\.[A-Za-z0-9]+$/.test(text)) return text;
      }
      return "";
    }

    function isProseFile(btn) {
      const file = fileElement(btn);
      return Boolean(file) && PROSE_FILE.test(filePath(file));
    }

    // Whether the file already shows its rich view. The button state alone
    // is not enough: the classic view marks the toggle as selected only for
    // the file named in the URL (short_path), even when other files show
    // their rich view too. The rendered content (.prose-diff) exists only
    // while a file shows its rich view, so it is checked as well. Without
    // this, the retries clicked those files again and again, and each click
    // scrolled the page to that file.
    function showsRich(btn) {
      return (
        isActive(btn) ||
        Boolean(fileElement(btn)?.querySelector(".prose-diff"))
      );
    }

    // A stable key for the file a button belongs to: the id of its file
    // element (see fileElement), with the page path so the same file in
    // another PR gets its own key. Pull request pages use id="diff-<hash>".
    // Where the file element has no id (commit pages in the new view), this
    // returns null and the toggle group is remembered instead.
    function fileKey(btn) {
      const el = fileElement(btn);
      return el?.id ? `${location.pathname}#${el.id}` : null;
    }

    // The element holding the source and rich buttons of one file.
    function toggleGroup(btn) {
      return btn.closest("ul, .BtnGroup") ?? btn.parentElement;
    }

    // Remember when you click a toggle yourself (isTrusted is false for
    // clicks made by this script).
    document.addEventListener(
      "click",
      (event) => {
        if (!event.isTrusted) return;
        const btn = event.target.closest?.("button");
        if (!btn) return;
        const group = toggleGroup(btn);
        const label = labelOf(btn);
        const inToggle =
          SOURCE_LABEL.test(label) ||
          RICH_LABEL.test(label) ||
          (group && [...group.querySelectorAll("button")].some(isRichToggle));
        if (!group || !inToggle) return;
        touchedGroups.add(group);
        const key = fileKey(btn);
        if (!key) return;
        if (SOURCE_LABEL.test(label)) sourceFiles.add(key);
        else if (RICH_LABEL.test(label)) sourceFiles.delete(key);
      },
      true
    );

    // Check again later in case a click did not take effect and nothing else
    // changes on the page to trigger a new check. At most one is waiting.
    function scheduleCheck() {
      if (pendingCheck) return;
      pendingCheck = setTimeout(() => {
        pendingCheck = null;
        check();
      }, RETRY_MS + 50);
    }

    function check() {
      const now = Date.now();
      for (const btn of document.querySelectorAll(
        "button[aria-label], button[aria-labelledby]"
      )) {
        if (!isRichToggle(btn) || showsRich(btn) || !isProseFile(btn)) continue;
        if (touchedGroups.has(toggleGroup(btn))) continue;
        const key = fileKey(btn);
        if (key && sourceFiles.has(key)) continue;
        const t = tries.get(btn) ?? { count: 0, last: 0 };
        if (t.count >= MAX_TRIES || now - t.last < RETRY_MS) continue;
        tries.set(btn, { count: t.count + 1, last: now });
        // Tells the focus guard (github-focus-guard.js) that GitHub's
        // coming focus() on this file's toggle comes from this click.
        const file = fileElement(btn);
        if (file) file.dataset.tweaksAutoClick = String(now);
        // Switches the focus guard on before the click.
        document.dispatchEvent(new CustomEvent("tweaks-auto-click"));
        btn.click();
        scheduleCheck();
      }
    }

    Tweaks.onDomChange(check);
  },
});
