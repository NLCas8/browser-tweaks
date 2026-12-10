// Shared helpers for the rich diff features that work with source lines:
// github-rich-diff-comment.js (comment on a block) and
// github-rich-diff-threads.js (review threads under a block).
//
// Where the source lines come from: GitHub always draws a file's source diff
// first. In the classic view (/files) those rows stay on the page, hidden,
// while the rich view shows. The new view (/changes, commits) removes them,
// so they are read just before a rich toggle is clicked (by you or by
// github-rich-diff.js, see watch()) and kept per file. Only lines in the
// diff's hunks are there, which are also the only lines GitHub lets you
// comment on.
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
// row and update newViewLine(), classicLine() or numberCell() below.
//
// Loaded after core.js and github.js and before the features that use it.

/* exported RichDiff */
var RichDiff = (() => {
  // A source line this short only counts when it is the whole block, so
  // short words such as "the" do not tie a line to every block.
  const MIN_MATCH = 8;
  // How long to wait for the source view (or the rich view) to show.
  const WAIT_MS = 8000;
  const BACK = "tweaks-back-to-rich";
  const BAR_STYLE = `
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
  `;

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
  // Features that need source lines call watch() from run().
  let watching = false;
  function watch() {
    if (watching) return;
    watching = true;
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
  }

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

  // The top level block of a rich diff an element is in, or null.
  function blockOf(el) {
    const article = el.closest?.(".prose-diff .markdown-body");
    if (!article || el === article) return null;
    let block = el;
    while (block && block.parentElement !== article) block = block.parentElement;
    if (!block || block.matches(".expandable, .tweaks-unchanged-bar, .tweaks-threads")) return null;
    return block;
  }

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

  // The bar at the bottom of the window that takes you back to the rich
  // view, at the block you came from.
  let barFile = null;
  let barReady = false;
  function showBackBar(file, blockText) {
    if (!barReady) {
      barReady = true;
      Tweaks.addStyle(BAR_STYLE);
      // Remove the bar once its file is gone, for example on another page.
      Tweaks.onDomChange(() => {
        if (barFile && !barFile.isConnected) {
          document.querySelector(`.${BACK}`)?.remove();
          barFile = null;
        }
      });
    }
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

  // Switches the file of a rich diff block to the source view, the way
  // github-rich-diff.js clicks toggles, and tells github-rich-diff.js the file
  // now stays in source. Shows the bar back to the block. Returns false when
  // the file has no source toggle.
  function toSource(block) {
    const file = GitHub.diffFile(block);
    const { source } = file ? GitHub.diffToggles(file) : {};
    if (!source) return false;
    const blockText = plain(block.textContent);
    source.dispatchEvent(new CustomEvent("tweaks-keep-source", { bubbles: true }));
    clickToggle(file, source);
    showBackBar(file, blockText);
    return true;
  }

  return {
    watch,
    linesOf,
    plain,
    blockLines,
    blockOf,
    waitFor,
    visible,
    lineCell,
    numberCell,
    press,
    hoverOver,
    toSource,
  };
})();
