// GitHub: show review comments in the rich diff.
//
// GitHub shows review comments (threads on lines) only in the source diff.
// In the rich diff they are invisible. This feature shows each thread right
// under the block it belongs to:
//
// - Above the threads of a block: a bar with a speech bubble and the number
//   of comments. Clicking it hides or shows the threads.
// - Each thread: its comments (avatar, name, time, the comment as GitHub
//   renders it). A resolved thread is folded to one line, as GitHub does.
// - "Reply in the source diff" switches the file to the source view and
//   scrolls to the thread's line, where you answer in GitHub's own box. The
//   bar at the bottom takes you back (see src/rich-diff.js).
// - Threads on lines that belong to no block of the rich diff are counted in
//   a note at the top of the file, with a button to the source diff.
//
// Where the threads come from: GitHub's GraphQL API, with the read-only
// token from the options page, once per pull request. Only GraphQL says
// whether a thread is resolved. Without a token nothing is shown. Outdated
// threads (on lines that changed since) are left out, as in GitHub's diff.
// When you switch a file back to the rich view more than REFRESH_MS after the
// last load, the threads are loaded again, so a comment you just wrote shows.
//
// Which block a thread belongs to: its line (and first line, for a thread on
// several lines) is looked up among the block's source lines, found as
// described in src/rich-diff.js. A thread goes to the first block that has
// one of its lines.
//
// The comment text is GitHub's own rendered HTML (bodyHTML), which GitHub
// has already made safe, the same HTML it puts on its own pages. As a
// second guard, safeHtml() removes anything that could run code.
//
// If GitHub changes its HTML and this stops working, see src/rich-diff.js.

Tweaks.register({
  id: "github-rich-diff-threads",
  name: "Show review comments in the rich diff",
  section: "github-diffs",
  description:
    "Shows the review comments of a pull request under the blocks they belong to in rich diffs. Needs the GitHub token.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  // The page path. A method so the tests can pretend to be on a pull request.
  pagePath: () => location.pathname,
  run() {
    const BOX = "tweaks-threads";
    const NOTE = "tweaks-threads-note";
    const REFRESH_MS = 10_000;
    const pagePath = () => this.pagePath();
    RichDiff.watch();

    Tweaks.addStyle(`
      .${BOX} { margin: 8px 0 16px; font-size: 14px; }
      .${BOX} .tweaks-threads-toggle {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 2px 0;
        border: 0;
        background: none;
        color: var(--fgColor-muted, #59636e);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
      }
      .${BOX} .tweaks-threads-toggle:hover { color: var(--fgColor-accent, #0969da); }
      .${BOX} .tweaks-thread {
        margin-top: 8px;
        border: 1px solid var(--borderColor-default, #d0d7de);
        border-radius: 6px;
        background: var(--bgColor-default, #fff);
        overflow: hidden;
      }
      .${BOX} .tweaks-thread-comment { padding: 8px 12px; }
      .${BOX} .tweaks-thread-comment + .tweaks-thread-comment {
        border-top: 1px solid var(--borderColor-muted, #d1d9e0b3);
      }
      .${BOX} .tweaks-thread-meta {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: var(--fgColor-muted, #59636e);
      }
      .${BOX} .tweaks-thread-meta img { width: 20px; height: 20px; border-radius: 50%; }
      .${BOX} .tweaks-thread-meta a { font-weight: 600; color: var(--fgColor-default, #1f2328); }
      .${BOX} .tweaks-thread-body { margin-top: 4px; }
      .${BOX} .tweaks-thread-body > :last-child { margin-bottom: 0; }
      .${BOX} .tweaks-thread-foot,
      .${BOX} .tweaks-thread-folded {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 12px;
        background: var(--bgColor-muted, #f6f8fa);
        font-size: 12px;
        color: var(--fgColor-muted, #59636e);
      }
      .${BOX} .tweaks-thread-foot { border-top: 1px solid var(--borderColor-muted, #d1d9e0b3); }
      .${BOX} .tweaks-thread-folded span {
        flex: 1;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
      .${BOX} button.tweaks-link, .${NOTE} button {
        padding: 0;
        border: 0;
        background: none;
        color: var(--fgColor-accent, #0969da);
        font: inherit;
        cursor: pointer;
      }
      .${BOX} button.tweaks-link:hover, .${NOTE} button:hover { text-decoration: underline; }
      .${NOTE} {
        margin: 8px 16px 0;
        padding: 6px 12px;
        border: 1px solid var(--borderColor-default, #d0d7de);
        border-radius: 6px;
        background: var(--bgColor-muted, #f6f8fa);
        color: var(--fgColor-muted, #59636e);
        font-size: 12px;
      }
    `);

    const COMMENT_ICON =
      '<svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="currentColor">' +
      '<path d="M1 2.75C1 1.784 1.784 1 2.75 1h10.5c.966 0 1.75.784 1.75 1.75v7.5A1.75 1.75 0 0 1 13.25 12H9.06l-2.573 2.573A1.458 1.458 0 0 1 4 13.543V12H2.75A1.75 1.75 0 0 1 1 10.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h4.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z"></path></svg>';

    const QUERY = `query($owner: String!, $name: String!, $num: Int!, $after: String) {
      repository(owner: $owner, name: $name) {
        pullRequest(number: $num) {
          reviewThreads(first: 100, after: $after) {
            pageInfo { hasNextPage endCursor }
            nodes {
              isResolved isOutdated path line startLine diffSide startDiffSide
              comments(first: 100) {
                nodes { author { login avatarUrl url } bodyHTML createdAt url }
              }
            }
          }
        }
      }
    }`;

    // ------------------------------------------------------ loading

    // { owner, name, num } of the pull request on this page, or null.
    const pullOf = (path) => {
      const m = /^\/([^/]+)\/([^/]+)\/pull\/(\d+)(\/|$)/.exec(path);
      return m ? { owner: m[1], name: m[2], num: Number(m[3]) } : null;
    };

    // The threads of the pull request that is loading or loaded:
    // { key, at, threads }, threads being null until they are there.
    let loaded = null;
    // Goes up with each load, so each rich diff is drawn again once.
    let version = 0;

    async function load(pull) {
      const key = `${pull.owner}/${pull.name}#${pull.num}`;
      // The threads from the last load of this pull request, if any, to
      // compare with. Until the new ones are there, those stay in use.
      const before = loaded?.key === key ? loaded.threads : null;
      const state = { key, at: Date.now(), threads: before };
      loaded = state;
      const auth = await GitHub.token();
      if (!auth) return;
      const threads = [];
      let after = null;
      try {
        // At most 10 pages of 100 threads.
        for (let page = 0; page < 10; page++) {
          const data = await GitHub.graphql(QUERY, { owner: pull.owner, name: pull.name, num: pull.num, after }, auth);
          const list = data?.repository?.pullRequest?.reviewThreads;
          if (!list) break;
          threads.push(...list.nodes);
          if (!list.pageInfo.hasNextPage) break;
          after = list.pageInfo.endCursor;
        }
      } catch {
        // No access (a token for other repositories) or GitHub is down:
        // the rich diff stays as GitHub shows it.
        return;
      }
      if (loaded !== state) return;
      state.threads = threads.filter((t) => !t.isOutdated && t.line != null && t.comments.nodes.length);
      // Drawn again only when something changed, so a thread you opened
      // stays open.
      if (JSON.stringify(state.threads) === JSON.stringify(before)) return;
      version++;
      draw();
    }

    // Load again when you go back to the rich view after a while, for
    // example after writing a comment in the source view.
    document.addEventListener(
      "click",
      (event) => {
        const btn = event.target.closest?.("button");
        if (!btn || !GitHub.RICH_LABEL.test(GitHub.labelOf(btn))) return;
        const pull = pullOf(pagePath());
        if (pull && loaded && Date.now() - loaded.at > REFRESH_MS) load(pull);
      },
      true
    );

    // ------------------------------------------------------ drawing

    // Whether a thread has a line in a block's source lines. LEFT is the old
    // file, RIGHT the new one.
    function touches(thread, lines) {
      const on = (side, num) =>
        num != null &&
        lines.some((l) => (side === "LEFT" ? l.oldNum === num && l.type !== "add" : l.newNum === num && l.type !== "del"));
      return on(thread.diffSide, thread.line) || on(thread.startDiffSide ?? thread.diffSide, thread.startLine);
    }

    // GitHub's comment HTML as page nodes. GitHub has made it safe already;
    // as a second guard, anything that could run code is removed. It is
    // parsed with DOMParser, which loads and runs nothing while parsing.
    function safeHtml(html) {
      const doc = new DOMParser().parseFromString(html, "text/html");
      for (const el of doc.body.querySelectorAll("script, style, iframe, frame, object, embed, link, meta, base, form")) {
        el.remove();
      }
      for (const el of doc.body.querySelectorAll("*")) {
        for (const attr of [...el.attributes]) {
          const value = attr.value.trim().toLowerCase();
          if (attr.name.startsWith("on") || value.startsWith("javascript:") || value.startsWith("data:text/html")) {
            el.removeAttribute(attr.name);
          }
        }
      }
      return [...doc.body.childNodes];
    }

    const plainText = (html) =>
      new DOMParser().parseFromString(html, "text/html").body.textContent.trim().replace(/\s+/g, " ");

    function commentEl(c) {
      const box = document.createElement("div");
      box.className = "tweaks-thread-comment";
      const meta = document.createElement("div");
      meta.className = "tweaks-thread-meta";
      if (c.author?.avatarUrl) {
        const img = document.createElement("img");
        img.src = c.author.avatarUrl;
        img.alt = "";
        meta.append(img);
      }
      const who = document.createElement("a");
      who.href = c.author?.url ?? "#";
      who.textContent = c.author?.login ?? "ghost";
      const when = document.createElement("relative-time");
      when.setAttribute("datetime", c.createdAt);
      when.textContent = new Date(c.createdAt).toLocaleString();
      const link = document.createElement("a");
      link.href = c.url;
      link.append(when);
      meta.append(who, link);
      const body = document.createElement("div");
      body.className = "tweaks-thread-body";
      body.append(...safeHtml(c.bodyHTML));
      box.append(meta, body);
      return box;
    }

    function threadEl(thread, block, lines) {
      const box = document.createElement("div");
      box.className = "tweaks-thread";
      const comments = thread.comments.nodes;
      const full = document.createElement("div");
      full.append(...comments.map(commentEl));
      const foot = document.createElement("div");
      foot.className = "tweaks-thread-foot";
      const reply = document.createElement("button");
      reply.type = "button";
      reply.className = "tweaks-link";
      reply.textContent = "Reply in the source diff";
      reply.addEventListener("click", () => toThread(block, lines, thread));
      foot.append(reply);
      full.append(foot);

      if (thread.isResolved) {
        const folded = document.createElement("div");
        folded.className = "tweaks-thread-folded";
        const text = document.createElement("span");
        text.textContent = `Resolved: ${comments[0].author?.login ?? "ghost"}: ${plainText(comments[0].bodyHTML)}`;
        const show = document.createElement("button");
        show.type = "button";
        show.className = "tweaks-link";
        show.textContent = "Show";
        show.addEventListener("click", () => {
          const open = full.hidden;
          full.hidden = !open;
          show.textContent = open ? "Hide" : "Show";
        });
        folded.append(text, show);
        full.hidden = true;
        box.append(folded);
      }
      box.append(full);
      return box;
    }

    function boxEl(threads, block, lines) {
      const box = document.createElement("div");
      box.className = BOX;
      const count = threads.reduce((n, t) => n + t.comments.nodes.length, 0);
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "tweaks-threads-toggle";
      toggle.setAttribute("aria-expanded", "true");
      toggle.innerHTML = COMMENT_ICON;
      toggle.append(` ${count} ${count === 1 ? "comment" : "comments"}`);
      const list = document.createElement("div");
      list.append(...threads.map((t) => threadEl(t, block, lines)));
      toggle.addEventListener("click", () => {
        list.hidden = !list.hidden;
        toggle.setAttribute("aria-expanded", String(!list.hidden));
      });
      box.append(toggle, list);
      return box;
    }

    // Switches to the source view and scrolls to the thread's line. GitHub
    // draws the thread right under it.
    async function toThread(block, lines, thread) {
      const line = lines.find((l) =>
        thread.diffSide === "LEFT" ? l.oldNum === thread.line && l.type !== "add" : l.newNum === thread.line && l.type !== "del"
      );
      if (!RichDiff.toSource(block) || !line) return;
      const cell = await RichDiff.waitFor(() => RichDiff.lineCell(line));
      cell?.closest("tr").scrollIntoView({ block: "start" });
    }

    // Per article: the version and number of visible blocks it was drawn
    // for, so it is drawn again only when either changes (such as when the
    // table tweak replaces a table, or new threads are loaded).
    const drawnFor = new WeakMap();

    function draw() {
      const pull = pullOf(pagePath());
      if (!pull) return;
      const key = `${pull.owner}/${pull.name}#${pull.num}`;
      if (loaded?.key !== key) {
        load(pull);
        return;
      }
      if (!loaded.threads) return;
      for (const article of document.querySelectorAll(".prose-diff .markdown-body")) {
        const file = GitHub.diffFile(article);
        if (!file) continue;
        const path = GitHub.diffFilePath(file);
        const blocks = [...article.children].filter(
          (b) => !b.hidden && !b.matches(`.expandable, .${BOX}, .tweaks-unchanged-bar`) && b.getClientRects().length
        );
        const stamp = `${version}:${blocks.length}`;
        if (drawnFor.get(article) === stamp) continue;
        drawnFor.set(article, stamp);
        for (const old of article.querySelectorAll(`:scope > .${BOX}`)) old.remove();
        article.closest(".prose-diff").querySelector(`:scope > .${NOTE}`)?.remove();

        const threads = loaded.threads.filter((t) => t.path === path);
        if (!threads.length) continue;
        const lines = RichDiff.linesOf(file);
        const left = new Set(threads);
        for (const block of blocks) {
          if (!left.size) break;
          const blockLines = RichDiff.blockLines(block, lines);
          if (!blockLines.length) continue;
          const mine = [...left].filter((t) => touches(t, blockLines));
          if (!mine.length) continue;
          for (const t of mine) left.delete(t);
          // A removed table and its new version stay next to each other for
          // the table tweak, so the box goes after both.
          const after = block.tagName === "DEL" && block.nextElementSibling?.tagName === "INS" ? block.nextElementSibling : block;
          after.after(boxEl(mine, block, blockLines));
        }
        if (left.size) {
          const note = document.createElement("div");
          note.className = NOTE;
          const n = left.size;
          note.append(`${n} comment ${n === 1 ? "thread is" : "threads are"} on lines that are not shown here. `);
          const show = document.createElement("button");
          show.type = "button";
          show.textContent = "Show the source diff";
          show.addEventListener("click", () => RichDiff.toSource(blocks[0] ?? article));
          note.append(show);
          article.before(note);
        }
      }
    }
    Tweaks.onDomChange(draw);
  },
});
