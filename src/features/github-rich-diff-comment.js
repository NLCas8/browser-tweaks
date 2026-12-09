// GitHub: comment on a block from the rich diff.
//
// GitHub only lets you comment in the source diff, because a comment belongs
// to lines. The rich diff has no line numbers, so there is no way to comment
// there. This feature bridges the two:
//
// 1. Hover a changed block in a rich diff (or the context right next to a
//    change): a blue "+" shows in the margin, in the style of GitHub's own.
// 2. Click it: the file switches to the source view, the block's source lines
//    are selected (first to last), and GitHub's own comment box opens for
//    that range, as when you select lines and click GitHub's "+" yourself.
// 3. A bar at the bottom of the window takes you back to the same block in
//    the rich view.
//
// Where the source lines come from: GitHub always draws a file's source diff
// first. In the classic view (/files) those rows stay on the page, hidden,
// while the rich view shows. The new view (/changes, commits) removes them,
// so they are read just before a rich toggle is clicked (by you or by
// github-rich-diff.js) and kept per file. Only lines in the diff's hunks are
// there, which are also the only lines GitHub lets you comment on. A block
// without known lines gets no "+".
//
// Which lines belong to a block: the text of each source line, without its
// Markdown syntax, is looked up in the text of the rendered block. An added
// block (<ins>) takes added and context lines, a removed block (<del>) takes
// removed and context lines, and a block GitHub marks as edited takes all.
// Removed lines are compared with the block's old words and added lines
// with its new words. A line too short to be sure of only counts right next
// to a line that matched.
//
// How the range is selected: a click on the line number of the first line,
// then a Shift click on the line number of the last, the same as by hand.
// GitHub's "Add comment" button then opens a comment on that whole range. In
// the new view that button is drawn in the line you hover, so the last line
// gets a hover first.
//
// If GitHub changes its HTML and this stops working, inspect a source diff
// row and update newViewLine(), classicLine() or numberCell() below, and the
// comment button lookup in openComment().

Tweaks.register({
  id: "github-rich-diff-comment",
  name: "Comment on a block from the rich diff",
  section: "github-diffs",
  description:
    "Adds a + to changed blocks in rich diffs. It opens GitHub's comment box on the block's source lines.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const PLUS = "tweaks-comment-plus";
    const BACK = "tweaks-back-to-rich";
    // A source line this short only counts when it is the whole block, so
    // short words such as "the" do not tie a line to every block.
    const MIN_MATCH = 8;
    // How long to wait for the source view (or the rich view) to show.
    const WAIT_MS = 8000;

    Tweaks.addStyle(`
      .prose-diff { position: relative; }
      .${PLUS} {
        position: absolute;
        z-index: 5;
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
      .${PLUS}:hover { transform: scale(1.2); }
      .${PLUS}[hidden] { display: none; }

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
    `);

    // ------------------------------------------------------ source lines

    // Source lines seen per file, for the new view, which removes them once
    // the rich view shows. Keyed by page path and file path.
    const sourceCache = new Map();
    const cacheKey = (file) => `${location.pathname}|${GitHub.diffFilePath(file)}`;

    // One source line: { anchor, side, type, text, oldNum, newNum }.
    // anchor is GitHub's id for the line, such as "diff-<hash>R12": side L
    // is the old file, R the new one. type is "add", "del" or "ctx".

    // A text cell of the new view, or null for any other cell. Logged in,
    // GitHub uses hashed class names, so this goes by data attributes and
    // the "+" or "-" marker first.
    function newViewLine(cell) {
      const anchor = cell.dataset.lineAnchor;
      const m = anchor && /([LR])(\d+)$/.exec(anchor);
      if (!m) return null;
      const code = cell.querySelector("code");
      if (!code && cell.dataset.diffCell !== "text") return null;
      const marker = cell.querySelector('[class*="marker" i]');
      const sign = marker?.textContent.trim();
      const type =
        sign === "+" || code?.classList.contains("addition")
          ? "add"
          : sign === "-" || code?.classList.contains("deletion")
            ? "del"
            : "ctx";
      const inner = cell.querySelector('[data-diff-text-inner], .diff-text-inner, [class*="diffTextInner"]');
      let text = (inner ?? code ?? cell).textContent;
      if (!inner && marker && text.startsWith(marker.textContent)) text = text.slice(marker.textContent.length);
      // The old and new numbers: "b:24-l:24-r:23" logged in, or the end of
      // data-grid-cell-id, "-<old>-<new>-<column>".
      const key = /l:(\d+)-r:(\d+)/.exec(cell.dataset.diffLineKey ?? "") ??
        /-(\d+)-(\d+)-\d+$/.exec(cell.dataset.gridCellId ?? "");
      const num = Number(m[2]);
      return {
        anchor,
        side: m[1],
        type,
        text,
        oldNum: type === "add" ? null : m[1] === "L" ? num : key ? Number(key[1]) : null,
        newNum: type === "del" ? null : m[1] === "R" ? num : key ? Number(key[2]) : null,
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

    // The source lines of a file that are on the page now, in order. The
    // split view of the new view has a context line in both halves, with the
    // same anchor: it is kept once.
    function readLines(file) {
      const lines = [];
      const seen = new Set();
      for (const row of file.querySelectorAll("tr")) {
        for (const cell of row.cells) {
          const line = newViewLine(cell) ?? classicLine(cell);
          if (!line || seen.has(line.anchor)) continue;
          seen.add(line.anchor);
          lines.push({ ...line, text: line.text.replace(/\n$/, "") });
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
      // A selection covers every line from first to last, so only one run
      // of lines next to each other is kept: the longest. Another match
      // further away (such as a repeated sentence) would otherwise pull in
      // all the lines between.
      const sorted = [...picked].sort((a, b) => a - b);
      let best = [];
      let run = [];
      for (const i of sorted) {
        run = run.length && i === run.at(-1) + 1 ? [...run, i] : [i];
        if (run.length > best.length) best = run;
      }
      return best.map((i) => lines[i]);
    }

    // ------------------------------------------------------ hover "+"

    const plus = document.createElement("button");
    plus.type = "button";
    plus.className = PLUS;
    plus.hidden = true;
    plus.setAttribute("aria-label", "Comment on this block");
    plus.title = "Comment on this block";
    plus.innerHTML =
      '<svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="currentColor">' +
      '<path d="M7.75 2a.75.75 0 0 1 .75.75V7h4.25a.75.75 0 0 1 0 1.5H8.5v4.25a.75.75 0 0 1-1.5 0V8.5H2.75a.75.75 0 0 1 0-1.5H7V2.75A.75.75 0 0 1 7.75 2Z"></path></svg>';
    let hovered = null;
    let hoveredLines = [];

    // The top level block of a rich diff an element is in, or null.
    function blockOf(el) {
      const article = el.closest?.(".prose-diff .markdown-body");
      if (!article || el === article) return null;
      let block = el;
      while (block && block.parentElement !== article) block = block.parentElement;
      if (!block || block.matches(".expandable, .tweaks-unchanged-bar")) return null;
      return block;
    }

    // The source lines of a block that can get a "+": a changed block, or
    // context next to a change, that is visible and has known lines.
    function plusLines(block) {
      if (block.hidden || !block.getClientRects().length) return [];
      if (!block.matches("ins, del, .changed, .vicinity")) return [];
      const file = GitHub.diffFile(block);
      return file ? blockLines(block, linesOf(file)) : [];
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
      hoveredLines = plusLines(block);
      if (hoveredLines.length) place(block);
      else plus.hidden = true;
    });

    plus.addEventListener("click", () => {
      if (hovered && hoveredLines.length) commentOn(hovered, hoveredLines);
    });

    // ------------------------------------------ to the lines and back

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

    // The visible cell of a line that holds its text (or, in the classic
    // view, its line number), or null. In the split view of the new view a
    // context line is in both halves: the new (right) half is taken.
    function lineCell(line) {
      const byId = document.getElementById(line.anchor);
      if (byId) return visible(byId) ? byId : null;
      const cells = [...document.querySelectorAll(`[data-line-anchor="${CSS.escape(line.anchor)}"]`)].filter(visible);
      const half = line.side === "L" ? "left" : "right";
      return cells.find((c) => c.dataset.diffSide === half) ?? cells.at(-1) ?? null;
    }

    // The line number cell to click to select a line.
    function numberCell(line, cell) {
      // Classic view: the anchor is on the number cell itself.
      if (cell.id === line.anchor) return cell;
      const row = cell.closest("tr");
      const half = line.side === "L" ? "left" : "right";
      const numbers = [...row.querySelectorAll('[data-diff-cell="line-number"], .diff-line-number')];
      return (
        numbers.find((td) => td.dataset.diffSide === half && td.textContent.trim()) ??
        // The unified view has the old number first and the new one second.
        (line.side === "L" ? numbers[0] : numbers.at(-1)) ??
        null
      );
    }

    // A click as a person makes it, with Shift held or not. GitHub's line
    // selection listens to the mouse and pointer events, not only to click.
    function press(el, shift) {
      const box = el.getBoundingClientRect();
      const init = {
        bubbles: true,
        cancelable: true,
        view: window,
        button: 0,
        shiftKey: shift,
        clientX: box.left + 4,
        clientY: box.top + 4,
      };
      for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
        const Event = type.startsWith("pointer") ? PointerEvent : MouseEvent;
        el.dispatchEvent(new Event(type, init));
      }
    }

    // Moves a pretend mouse over an element, for buttons that show on hover.
    function hoverOver(el) {
      const box = el.getBoundingClientRect();
      const init = { view: window, clientX: box.left + 40, clientY: box.top + 4 };
      for (const type of ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove"]) {
        const Event = type.startsWith("pointer") ? PointerEvent : MouseEvent;
        el.dispatchEvent(new Event(type, { ...init, bubbles: !type.endsWith("enter") }));
      }
    }

    // Clicks a toggle of a file the way github-rich-diff.js does, so the
    // focus guard keeps GitHub from scrolling back to the toggle.
    function clickToggle(file, btn) {
      file.dataset.tweaksAutoClick = String(Date.now());
      document.dispatchEvent(new CustomEvent("tweaks-auto-click"));
      btn.click();
    }

    async function commentOn(block, lines) {
      const file = GitHub.diffFile(block);
      const { source } = file ? GitHub.diffToggles(file) : {};
      if (!source) return;
      const blockText = plain(block.textContent);
      // Tell github-rich-diff.js this file now stays in source.
      source.dispatchEvent(new CustomEvent("tweaks-keep-source", { bubbles: true }));
      clickToggle(file, source);
      plus.hidden = true;
      hovered = null;
      showBackBar(file, blockText);

      const first = lines[0];
      const last = lines.at(-1);
      const cells = await waitFor(() => {
        const a = lineCell(first);
        const b = lineCell(last);
        return a && b ? [a, b] : null;
      });
      if (!cells) return;
      const [firstCell, lastCell] = cells;
      lastCell.closest("tr").scrollIntoView({ block: "center" });
      const firstNumber = numberCell(first, firstCell);
      const lastNumber = numberCell(last, lastCell);
      if (firstNumber) press(firstNumber, false);
      if (lastNumber && last !== first) press(lastNumber, true);
      openComment(last, lastCell);
    }

    // Opens GitHub's comment box on the selected lines, from the last line.
    function openComment(line, cell) {
      // Classic view: a button in the code cell of that side. The split view
      // has one per side, so take the one after the line's number cell.
      if (cell.id === line.anchor) {
        let code = cell.nextElementSibling;
        while (code && !code.classList.contains("blob-code")) code = code.nextElementSibling;
        (code ?? cell.closest("tr")).querySelector(".js-add-line-comment")?.click();
        return;
      }
      // New view: one "Add comment" button, drawn in the line you hover.
      hoverOver(cell);
      const find = () =>
        cell.querySelector("[data-add-comment-button]") ??
        [...cell.closest("tr").querySelectorAll("button")].find((b) => /comment/i.test(GitHub.labelOf(b)));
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
