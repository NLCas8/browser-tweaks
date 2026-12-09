// GitHub: comment on a line from the rich diff.
//
// GitHub only lets you comment on a line in the source diff, because a
// comment belongs to a line number. The rich diff has no line numbers, so
// there is no way to comment there. This feature bridges the two:
//
// 1. Hover a changed block in a rich diff (or the context right next to a
//    change): a blue "+" shows in the margin, in the style of GitHub's own.
// 2. Click it: a small "source peek" opens under the block. It lists the
//    Markdown source lines of that block, in GitHub's diff colors, each with
//    its own "+".
// 3. Click the "+" of a line: the file switches to the source view, the page
//    scrolls to that line, and GitHub's own comment box opens there. A bar at
//    the bottom of the window takes you back to the same block in the rich
//    view.
//
// Where the source lines come from: GitHub always draws a file's source diff
// first. In the classic view (/files) those rows stay on the page, hidden,
// while the rich view shows. The new view (/changes, commits) removes them,
// so they are read just before a rich toggle is clicked (by you or by
// github-rich-diff.js) and kept per file. Only lines in the diff's hunks are
// there, which are also the only lines GitHub lets you comment on.
//
// Which lines belong to a block: the text of each source line, without its
// Markdown syntax, is looked up in the text of the rendered block. An added
// block (<ins>) takes added and context lines, a removed block (<del>) takes
// removed and context lines, and a block GitHub marks as edited takes all.
// Removed lines are compared with the block's old words and added lines
// with its new words. A line too short to be sure of only counts right next
// to a line that matched.
//
// If GitHub changes its HTML and this stops working, inspect a source diff
// row and update newViewLine() or classicLine() below, and the comment
// button lookup in openComment().

Tweaks.register({
  id: "github-rich-diff-comment",
  name: "Comment on a line from the rich diff",
  section: "github-diffs",
  description:
    "Adds a + to changed blocks in rich diffs. It shows the block's source lines, and clicking a line opens GitHub's comment box on that line.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const PLUS = "tweaks-comment-plus";
    const PEEK = "tweaks-source-peek";
    const BACK = "tweaks-back-to-rich";
    const FLASH = "tweaks-line-flash";
    // A source line this short only counts when it is the whole block, so
    // short words such as "the" do not tie a line to every block.
    const MIN_MATCH = 8;
    // How long to wait for the source view (or the rich view) to show.
    const WAIT_MS = 8000;

    const PLUS_ICON =
      '<svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="currentColor">' +
      '<path d="M7.75 2a.75.75 0 0 1 .75.75V7h4.25a.75.75 0 0 1 0 1.5H8.5v4.25a.75.75 0 0 1-1.5 0V8.5H2.75a.75.75 0 0 1 0-1.5H7V2.75A.75.75 0 0 1 7.75 2Z"></path></svg>';

    Tweaks.addStyle(`
      .prose-diff { position: relative; }
      .${PLUS}, .${PEEK} .tweaks-peek-plus {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 20px;
        height: 20px;
        padding: 0;
        border: 0;
        border-radius: 6px;
        background: var(--bgColor-accent-emphasis, #0969da);
        color: var(--fgColor-onEmphasis, #fff);
        cursor: pointer;
        transition: transform 0.1s ease-in-out;
      }
      .${PLUS}:hover, .${PEEK} .tweaks-peek-plus:hover { transform: scale(1.2); }
      .${PLUS} { position: absolute; z-index: 5; }
      .${PLUS}[hidden] { display: none; }

      .${PEEK} {
        margin: 8px 0 16px;
        border: 1px solid var(--borderColor-default, #d0d7de);
        border-radius: 6px;
        overflow: hidden;
        background: var(--bgColor-default, #fff);
        font-family: var(--fontStack-monospace, ui-monospace, SFMono-Regular, Menlo, monospace);
        font-size: 12px;
        line-height: 20px;
      }
      .${PEEK} .tweaks-peek-head {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 4px 8px;
        border-bottom: 1px solid var(--borderColor-default, #d0d7de);
        background: var(--bgColor-muted, #f6f8fa);
        color: var(--fgColor-muted, #59636e);
        font-family: var(--fontStack-sansSerif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
      }
      .${PEEK} .tweaks-peek-head span { flex: 1; }
      .${PEEK} .tweaks-peek-head button {
        padding: 0 6px;
        border: 0;
        background: none;
        color: var(--fgColor-accent, #0969da);
        font: inherit;
        cursor: pointer;
      }
      .${PEEK} .tweaks-peek-line {
        display: grid;
        grid-template-columns: 44px 44px 1fr;
        position: relative;
      }
      .${PEEK} .tweaks-peek-num {
        padding: 0 8px;
        text-align: right;
        color: var(--fgColor-muted, #59636e);
        user-select: none;
      }
      .${PEEK} .tweaks-peek-code {
        position: relative;
        padding: 0 8px 0 22px;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        color: var(--fgColor-default, #1f2328);
      }
      .${PEEK} .tweaks-peek-code::before {
        content: attr(data-marker);
        position: absolute;
        left: 8px;
      }
      .${PEEK} .tweaks-peek-plus {
        position: absolute;
        left: 78px;
        top: 0;
        opacity: 0;
      }
      .${PEEK} .tweaks-peek-line:hover .tweaks-peek-plus,
      .${PEEK} .tweaks-peek-plus:focus-visible { opacity: 1; }
      .${PEEK} .add .tweaks-peek-code {
        background: var(--diffBlob-additionLine-bgColor, var(--diffBlob-addition-bgColor-line, #dafbe1));
      }
      .${PEEK} .add .tweaks-peek-num {
        background: var(--diffBlob-additionNum-bgColor, var(--diffBlob-addition-bgColor-num, #aceebb));
      }
      .${PEEK} .del .tweaks-peek-code {
        background: var(--diffBlob-deletionLine-bgColor, var(--diffBlob-deletion-bgColor-line, #ffebe9));
      }
      .${PEEK} .del .tweaks-peek-num {
        background: var(--diffBlob-deletionNum-bgColor, var(--diffBlob-deletion-bgColor-num, #ffcecb));
      }

      .${BACK} {
        position: fixed;
        bottom: 16px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 100;
        display: flex;
        border-radius: 6px;
        box-shadow: var(--shadow-floating-large, 0 8px 24px rgba(140, 149, 159, 0.2));
      }
      .${BACK} button {
        padding: 5px 12px;
        border: 1px solid var(--borderColor-default, #d0d7de);
        background: var(--bgColor-default, #fff);
        color: var(--fgColor-default, #1f2328);
        font: inherit;
        font-size: 14px;
        cursor: pointer;
      }
      .${BACK} button:first-child { border-radius: 6px 0 0 6px; }
      .${BACK} button:last-child { border-left: 0; border-radius: 0 6px 6px 0; }
      .${BACK} button:hover { background: var(--bgColor-muted, #f6f8fa); }

      .${FLASH} > td { box-shadow: inset 0 0 0 9999px var(--bgColor-attention-muted, rgba(212, 167, 44, 0.3)); }
    `);

    // ------------------------------------------------------ source lines

    // Source lines seen per file, for the new view, which removes them once
    // the rich view shows. Keyed by page path and file path.
    const sourceCache = new Map();
    const cacheKey = (file) => `${location.pathname}|${GitHub.diffFilePath(file)}`;

    // One source line: { anchor, side, type, text, oldNum, newNum }.
    // anchor is GitHub's id for the line, such as "diff-<hash>R12": side L
    // is the old file, R the new one. type is "add", "del" or "ctx".

    // A text cell of the new view, or null for any other cell.
    function newViewLine(cell) {
      const anchor = cell.dataset.lineAnchor;
      const m = anchor && /([LR])(\d+)$/.exec(anchor);
      if (!m) return null;
      const code = cell.querySelector("code");
      const type = code?.classList.contains("addition")
        ? "add"
        : code?.classList.contains("deletion")
          ? "del"
          : "ctx";
      const text = (cell.querySelector(".diff-text-inner") ?? code ?? cell).textContent;
      // data-grid-cell-id ends with "-<old>-<new>-<column>".
      const ids = /-(\d+)-(\d+)-\d+$/.exec(cell.dataset.gridCellId ?? "");
      const num = Number(m[2]);
      return {
        anchor,
        side: m[1],
        type,
        text,
        oldNum: type === "add" ? null : m[1] === "L" ? num : ids ? Number(ids[1]) : null,
        newNum: type === "del" ? null : m[1] === "R" ? num : ids ? Number(ids[2]) : null,
      };
    }

    // A code cell of the classic view, or null for any other cell. Its line
    // numbers are the cells before it, with ids "diff-<hash>L12" and
    // "diff-<hash>R12".
    function classicLine(cell) {
      if (!cell.classList.contains("blob-code")) return null;
      const type = cell.classList.contains("blob-code-addition")
        ? "add"
        : cell.classList.contains("blob-code-deletion")
          ? "del"
          : cell.classList.contains("blob-code-context")
            ? "ctx"
            : null;
      if (!type) return null;
      const ids = [];
      for (let el = cell.previousElementSibling; el && !el.classList.contains("blob-code"); el = el.previousElementSibling) {
        if (el.id) ids.push(el.id);
      }
      const left = ids.find((id) => /L\d+$/.test(id));
      const right = ids.find((id) => /R\d+$/.test(id));
      const anchor = type === "del" ? left : right;
      // The left half of a context line in the split view: the right half
      // has the same line.
      if (!anchor) return null;
      const num = (id) => (id ? Number(/\d+$/.exec(id)[0]) : null);
      return {
        anchor,
        side: type === "del" ? "L" : "R",
        type,
        text: (cell.querySelector(".blob-code-inner") ?? cell).textContent,
        oldNum: type === "add" ? null : num(left),
        newNum: type === "del" ? null : num(right),
      };
    }

    // The source lines of a file that are on the page now, in order.
    function readLines(file) {
      const lines = [];
      for (const row of file.querySelectorAll("tr")) {
        const found = [...row.cells].map((c) => newViewLine(c) ?? classicLine(c)).filter(Boolean);
        // The split view has a context line in both halves: keep the new one.
        const hasNewContext = found.some((l) => l.type === "ctx" && l.side === "R");
        for (const l of found) {
          if (l.type === "ctx" && l.side === "L" && hasNewContext) continue;
          lines.push({ ...l, text: l.text.replace(/\n$/, "") });
        }
      }
      return lines;
    }

    // The source lines of a file: from the page when they are there, else
    // the ones kept from before.
    function linesOf(file) {
      // Only keep the lines of the page you are on, so the cache does not
      // grow while you move from pull request to pull request.
      for (const key of sourceCache.keys()) {
        if (!key.startsWith(`${location.pathname}|`)) sourceCache.delete(key);
      }
      const fresh = readLines(file);
      if (fresh.length) {
        sourceCache.set(cacheKey(file), fresh);
        return fresh;
      }
      return sourceCache.get(cacheKey(file)) ?? [];
    }

    // Keep a file's source lines just before it switches to the rich view.
    // This runs in the capture phase, so before GitHub handles the click.
    document.addEventListener(
      "click",
      (event) => {
        const btn = event.target.closest?.("button");
        if (!btn || !GitHub.RICH_LABEL.test(GitHub.labelOf(btn))) return;
        const file = GitHub.diffFile(btn);
        if (file) linesOf(file);
      },
      true
    );

    // ---------------------------------------------- lines of a block

    // Text without Markdown syntax, HTML tags, link targets, spaces and
    // punctuation, so the source and the rendered text can be compared.
    function plain(text) {
      return text
        .toLowerCase()
        .replace(/<\/?[a-z][a-z0-9-]*(\s[^>]*)?\/?>/g, " ")
        .replace(/\]\([^)]*\)/g, " ")
        .replace(/\]\[[^\]]*\]/g, " ")
        .replace(/[^\p{L}\p{N}]+/gu, "");
    }

    // Which line types a block can hold.
    function typesOf(block) {
      if (block.tagName === "INS") return ["add", "ctx"];
      if (block.tagName === "DEL") return ["del", "ctx"];
      if (block.classList.contains("vicinity")) return ["ctx"];
      return ["add", "del", "ctx"];
    }

    function isChanged(block) {
      return block.matches("ins, del, .changed");
    }

    // The old and the new text of a block, without Markdown syntax. In an
    // edited block GitHub puts removed and added words side by side
    // ("<del>110</del><ins>111</ins>"), so a source line only matches once
    // the other side's words are left out.
    function textsOf(block) {
      const without = (selector) => {
        const copy = block.cloneNode(true);
        for (const el of copy.querySelectorAll(selector)) el.remove();
        return plain(copy.textContent);
      };
      return { old: without("ins, .added"), new: without("del, .removed") };
    }

    // The source lines of a rendered block, in order.
    function blockLines(block, lines) {
      const texts = textsOf(block);
      if (!texts.old && !texts.new) return [];
      const types = typesOf(block);
      // Where a line's text should be found: removed lines in the old text,
      // added lines in the new text, context in either.
      const textsFor = (line) =>
        line.type === "del" ? [texts.old] : line.type === "add" ? [texts.new] : [texts.old, texts.new];
      const inBlock = (i, strong) => {
        const line = lines[i];
        if (!types.includes(line.type)) return false;
        const p = plain(line.text);
        if (!p) return false;
        return textsFor(line).some((t) => p === t || ((!strong || p.length >= MIN_MATCH) && t.includes(p)));
      };

      const picked = new Set();
      lines.forEach((_, i) => {
        if (inBlock(i, true)) picked.add(i);
      });
      // Then lines right next to those whose text is in the block too, even
      // when short, such as the last word of a wrapped paragraph.
      for (let grew = true; grew; ) {
        grew = false;
        for (const i of [...picked]) {
          for (const j of [i - 1, i + 1]) {
            if (j >= 0 && j < lines.length && !picked.has(j) && inBlock(j, false)) {
              picked.add(j);
              grew = true;
            }
          }
        }
      }
      return [...picked].sort((a, b) => a - b).map((i) => lines[i]);
    }

    // ------------------------------------------------------ hover "+"

    const plus = document.createElement("button");
    plus.type = "button";
    plus.className = PLUS;
    plus.hidden = true;
    plus.setAttribute("aria-label", "Comment on a source line of this block");
    plus.title = "Comment on a source line of this block";
    plus.innerHTML = PLUS_ICON;
    let hovered = null;

    // The top level block of a rich diff an element is in, or null.
    function blockOf(el) {
      const article = el.closest?.(".prose-diff .markdown-body");
      if (!article || el === article) return null;
      let block = el;
      while (block && block.parentElement !== article) block = block.parentElement;
      if (!block || block.classList.contains(PEEK) || block.matches(".expandable, .tweaks-unchanged-bar")) {
        return null;
      }
      return block;
    }

    // Whether a block gets a "+": a changed block always (if its lines are
    // not known, its peek offers the source view), context only with lines.
    function wantsPlus(block) {
      if (block.hidden || !block.getClientRects().length) return false;
      if (isChanged(block)) return true;
      if (!block.classList.contains("vicinity")) return false;
      const file = GitHub.diffFile(block);
      return Boolean(file) && blockLines(block, linesOf(file)).length > 0;
    }

    function place(block) {
      const prose = block.closest(".prose-diff");
      if (plus.parentElement !== prose) prose.append(plus);
      // An <ins> or <del> around a whole block has the box of its child.
      const box = (block.matches("ins, del") ? block.firstElementChild ?? block : block).getBoundingClientRect();
      const outer = prose.getBoundingClientRect();
      plus.style.top = `${box.top - outer.top + 2}px`;
      plus.style.left = `${Math.max(2, box.left - outer.left - 24)}px`;
      plus.hidden = false;
    }

    document.addEventListener("mouseover", (event) => {
      if (event.target === plus || plus.contains(event.target)) return;
      const block = blockOf(event.target);
      if (!block) {
        // Keep it while moving through the margin to the "+".
        if (hovered && event.target.closest?.(".prose-diff") === hovered.closest(".prose-diff")) return;
        hovered = null;
        plus.hidden = true;
        return;
      }
      if (block === hovered) return;
      hovered = block;
      if (wantsPlus(block)) place(block);
      else plus.hidden = true;
    });

    plus.addEventListener("click", () => {
      if (hovered) togglePeek(hovered);
    });

    // ------------------------------------------------------ source peek

    function togglePeek(block) {
      const next = block.nextElementSibling;
      if (next?.classList.contains(PEEK)) {
        next.remove();
        return;
      }
      const file = GitHub.diffFile(block);
      if (!file) return;
      const lines = blockLines(block, linesOf(file));
      const peek = document.createElement("div");
      peek.className = PEEK;

      const head = document.createElement("div");
      head.className = "tweaks-peek-head";
      const note = document.createElement("span");
      head.append(note);
      peek.append(head);

      if (lines.length) {
        note.textContent = "Source lines. Pick a line to comment on.";
        for (const line of lines) peek.append(peekLine(file, block, line));
      } else {
        note.textContent = "The source lines of this block are not known.";
        const show = document.createElement("button");
        show.type = "button";
        show.textContent = "Show the source diff";
        show.addEventListener("click", () => goToLine(file, block, null));
        head.append(show);
      }
      const close = document.createElement("button");
      close.type = "button";
      close.textContent = "Close";
      close.addEventListener("click", () => peek.remove());
      head.append(close);
      block.after(peek);
    }

    function peekLine(file, block, line) {
      const row = document.createElement("div");
      row.className = `tweaks-peek-line ${line.type}`;
      const oldNum = document.createElement("span");
      oldNum.className = "tweaks-peek-num";
      oldNum.textContent = line.oldNum ?? "";
      const newNum = document.createElement("span");
      newNum.className = "tweaks-peek-num";
      newNum.textContent = line.newNum ?? "";
      const code = document.createElement("span");
      code.className = "tweaks-peek-code";
      code.dataset.marker = { add: "+", del: "-", ctx: " " }[line.type];
      code.textContent = line.text;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tweaks-peek-plus";
      const num = line.side === "L" ? line.oldNum : line.newNum;
      btn.setAttribute("aria-label", `Comment on line ${num}`);
      btn.title = `Comment on line ${num}`;
      btn.innerHTML = PLUS_ICON;
      btn.addEventListener("click", () => goToLine(file, block, line));
      row.append(oldNum, newNum, code, btn);
      return row;
    }

    // ------------------------------------------- to the line and back

    // Resolves with what find() returns once it is truthy, or null after
    // WAIT_MS.
    function waitFor(find) {
      return new Promise((resolve) => {
        const start = Date.now();
        const look = () => {
          const found = find();
          if (found) resolve(found);
          else if (Date.now() - start > WAIT_MS) resolve(null);
          else setTimeout(look, 100);
        };
        look();
      });
    }

    const visible = (el) => Boolean(el?.isConnected && el.getClientRects().length);

    // The visible source row of a line, or null.
    function rowOf(anchor) {
      const cell =
        document.getElementById(anchor) ??
        document.querySelector(`[data-line-anchor="${CSS.escape(anchor)}"]`);
      const row = cell?.closest("tr");
      return visible(row) ? row : null;
    }

    // Clicks a toggle of a file the way github-rich-diff.js does, so the
    // focus guard keeps GitHub from scrolling back to the toggle.
    function clickToggle(file, btn) {
      file.dataset.tweaksAutoClick = String(Date.now());
      document.dispatchEvent(new CustomEvent("tweaks-auto-click"));
      btn.click();
    }

    async function goToLine(file, block, line) {
      const { source } = GitHub.diffToggles(file);
      if (!source) return;
      const blockText = plain(block.textContent);
      // Tell github-rich-diff.js this file now stays in source.
      source.dispatchEvent(new CustomEvent("tweaks-keep-source", { bubbles: true }));
      clickToggle(file, source);
      plus.hidden = true;
      hovered = null;
      showBackBar(file, blockText);
      if (!line) return;

      const row = await waitFor(() => rowOf(line.anchor));
      if (!row) return;
      row.scrollIntoView({ block: "center" });
      row.classList.add(FLASH);
      setTimeout(() => row.classList.remove(FLASH), 1500);
      openComment(row, line);
    }

    // Opens GitHub's comment box on a source row.
    function openComment(row, line) {
      // Classic view: a button in the code cell of that side. The split view
      // has one per side, so take the one after the line's number cell.
      const numCell = document.getElementById(line.anchor);
      if (numCell) {
        let cell = numCell.nextElementSibling;
        while (cell && !cell.classList.contains("blob-code")) cell = cell.nextElementSibling;
        const add = cell?.querySelector(".js-add-line-comment") ?? row.querySelector(".js-add-line-comment");
        add?.click();
        return;
      }
      // New view: the button shows when you hover or focus the line.
      const cell = row.querySelector(`[data-line-anchor="${CSS.escape(line.anchor)}"]`);
      if (!cell) return;
      for (const type of ["pointerover", "mouseover", "mouseenter", "mousemove"]) {
        cell.dispatchEvent(new MouseEvent(type, { bubbles: type !== "mouseenter" }));
      }
      cell.focus({ preventScroll: true });
      const find = () =>
        [...row.querySelectorAll("button")].find((b) => /comment/i.test(GitHub.labelOf(b)));
      waitFor(find).then((add) => add?.click());
    }

    // The bar at the bottom of the window that takes you back to the rich
    // view, at the block you came from.
    let barFile = null;
    function showBackBar(file, blockText) {
      document.querySelector(`.${BACK}`)?.remove();
      barFile = file;
      const bar = document.createElement("div");
      bar.className = BACK;
      const back = document.createElement("button");
      back.type = "button";
      back.textContent = "Back to the rich diff";
      const dismiss = document.createElement("button");
      dismiss.type = "button";
      dismiss.textContent = "×";
      dismiss.setAttribute("aria-label", "Close");
      dismiss.addEventListener("click", () => bar.remove());
      back.addEventListener("click", async () => {
        bar.remove();
        const { rich } = GitHub.diffToggles(file);
        if (!rich) return;
        clickToggle(file, rich);
        // The same block in the rich view (the new view draws it again).
        const block = await waitFor(() =>
          [...file.querySelectorAll(".prose-diff .markdown-body > *")].find(
            (b) => visible(b) && plain(b.textContent) === blockText
          )
        );
        block?.scrollIntoView({ block: "center" });
      });
      bar.append(back, dismiss);
      document.body.append(bar);
    }

    // Remove the bar once its file is gone, for example on another page.
    Tweaks.onDomChange(() => {
      if (barFile && !barFile.isConnected) {
        document.querySelector(`.${BACK}`)?.remove();
        barFile = null;
      }
    });
  },
});
