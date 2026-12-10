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
// A link to lines of a file (#diff-<hash>R30-R33) points into the source
// diff. That file is left in the source view, so the page lands on those
// lines and stays there: switching it would remove them, and the page would
// jump somewhere else.
//
// If GitHub changes its HTML and this stops working, inspect the toggle button
// and update RICH_LABEL, SOURCE_LABEL or diffFile() in src/github.js, or
// fileKey() below.

Tweaks.register({
  id: "github-rich-diff",
  name: "Open the rich diff by default",
  section: "github-diffs",
  description:
    "Shows the rendered (rich) diff instead of the source diff for Markdown and other prose files in pull requests and commits.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const { RICH_LABEL, SOURCE_LABEL, labelOf, isActive } = GitHub;
    const fileElement = GitHub.diffFile;
    const filePath = GitHub.diffFilePath;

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

    // Only prose files are switched. GitHub also offers a rich view for other
    // files (images, notebooks, and in the new view some data files such as
    // YAML and TOML, whose rich view could keep loading forever). Those keep
    // GitHub's normal diff.
    const PROSE_FILE =
      /\.(md|markdown|mdown|mkdn|mkd|mdx|rst|adoc|asciidoc|org|textile)$/i;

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

    // Another feature switches a file to source for you (the comment button
    // of github-rich-diff-comment.js). It fires "tweaks-keep-source" on the
    // file's source button first, so that choice counts as yours.
    document.addEventListener("tweaks-keep-source", (event) => {
      const btn = event.target;
      const group = toggleGroup(btn);
      if (group) touchedGroups.add(group);
      const key = fileKey(btn);
      if (key) sourceFiles.add(key);
    });

    // Check again later in case a click did not take effect and nothing else
    // changes on the page to trigger a new check. At most one is waiting.
    function scheduleCheck() {
      if (pendingCheck) return;
      pendingCheck = setTimeout(() => {
        pendingCheck = null;
        check();
      }, RETRY_MS + 50);
    }

    // The file a link to lines points at: its hash, which is the SHA-256 of
    // the file's path. Null when the URL points at no lines.
    function linkedHash() {
      return /^#diff-([0-9a-f]{64})[LR]\d+/i.exec(location.hash)?.[1].toLowerCase() ?? null;
    }

    // SHA-256 of each file path, for files without an id (commit pages in
    // the new view). Computing it takes a moment, so it is null until ready.
    const pathHashes = new Map();

    // Whether a link to lines points at this button's file. While the hash
    // of its path is not known yet, the answer is yes, so the file is not
    // switched too early.
    function isLinked(btn) {
      const target = linkedHash();
      const file = fileElement(btn);
      if (!target || !file) return false;
      if (/^diff-[0-9a-f]{64}$/i.test(file.id)) return file.id.toLowerCase() === `diff-${target}`;
      const path = filePath(file);
      if (!path) return false;
      if (!pathHashes.has(path)) {
        pathHashes.set(path, null);
        crypto.subtle
          .digest("SHA-256", new TextEncoder().encode(path))
          .then((buf) => {
            pathHashes.set(path, [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join(""));
            check();
          })
          .catch(() => pathHashes.set(path, ""));
      }
      const hash = pathHashes.get(path);
      return hash === null || hash === target;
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
        if (isLinked(btn)) {
          // Only once the file is known for sure: from then on it counts as
          // your choice, so it stays in source when the URL changes later.
          if (pathHashes.get(filePath(fileElement(btn))) !== null) {
            touchedGroups.add(toggleGroup(btn));
            if (key) sourceFiles.add(key);
          }
          continue;
        }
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
