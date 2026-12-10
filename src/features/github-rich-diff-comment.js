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
// How a block's source lines are found: see src/rich-diff.js. A block
// without known lines gets no "+".
//
// How the range is selected: a click on the line number of the first line,
// then a Shift click on the line number of the last, the same as by hand.
// GitHub's "Add comment" button then opens a comment on that whole range. In
// the new view that button is drawn in the line you hover, so the last line
// gets a hover first.
//
// If GitHub changes its HTML and this stops working, see src/rich-diff.js,
// and the comment button lookup in openComment() below.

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
    RichDiff.watch();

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
    `);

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

    // The source lines of a block that can get a "+": a changed block, or
    // context next to a change, that is visible and has known lines.
    function plusLines(block) {
      if (block.hidden || !block.getClientRects().length) return [];
      if (!block.matches("ins, del, .changed, .vicinity")) return [];
      const file = GitHub.diffFile(block);
      return file ? RichDiff.blockLines(block, RichDiff.linesOf(file)) : [];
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
      const block = RichDiff.blockOf(event.target);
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

    async function commentOn(block, lines) {
      if (!RichDiff.toSource(block)) return;
      plus.hidden = true;
      hovered = null;

      const first = lines[0];
      const last = lines.at(-1);
      const cells = await RichDiff.waitFor(() => {
        const a = RichDiff.lineCell(first);
        const b = RichDiff.lineCell(last);
        return a && b ? [a, b] : null;
      });
      if (!cells) return;
      const [firstCell, lastCell] = cells;
      lastCell.closest("tr").scrollIntoView({ block: "center" });
      const firstNumber = RichDiff.numberCell(first, firstCell);
      const lastNumber = RichDiff.numberCell(last, lastCell);
      if (firstNumber) RichDiff.press(firstNumber, false);
      if (lastNumber && last !== first) RichDiff.press(lastNumber, true);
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
      RichDiff.hoverOver(cell);
      const find = () =>
        cell.querySelector("[data-add-comment-button]") ??
        [...cell.closest("tr").querySelectorAll("button")].find((b) => /comment/i.test(GitHub.labelOf(b)));
      RichDiff.waitFor(find).then((add) => add?.click());
    }
  },
});
