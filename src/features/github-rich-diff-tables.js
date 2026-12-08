// GitHub: cell by cell table diffs.
//
// When anything in a table changes, the rich diff shows the whole old table
// struck out and then the whole new table, so you have to compare them by eye:
//
//   <div class="prose-diff"><article class="markdown-body">
//     <del><markdown-accessiblity-table><table>old</table>...</del>
//     <ins><markdown-accessiblity-table><table>new</table>...</ins>
//
// This hides that pair and shows one table instead, based on the new one:
// - rows that are the same in both stay plain,
// - rows that were edited show only the changed words, struck out in red
//   and new in green,
// - rows that were only in the old table come back, marked as removed,
// - rows that are only in the new table are marked as added.
//
// The merged table sits in a <div class="changed">, so it gets the same
// markers as GitHub's own edited blocks (and the stronger colors feature
// styles it too). If the two tables have a different number of columns, or
// no row in common, it leaves GitHub's view alone: then they really are
// different tables.
//
// If GitHub changes its HTML and this stops working, inspect a changed table
// in a rich diff and update PAIR and tableWrapper() below.

Tweaks.register({
  id: "github-rich-diff-tables",
  name: "Show table changes cell by cell",
  section: "github-diffs",
  description:
    "Shows a changed table in a rich diff as one table with only the changed cells marked, instead of the whole old table and the whole new table.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const PAIR = ".prose-diff .markdown-body > del:not([data-tweaks-table])";
    // Limit for the longest common part search (old items times new items),
    // to keep the page fast. A bigger cell gets the whole old text red and the
    // whole new text green; a bigger table keeps GitHub's view.
    const MAX_LCS = 4_000_000;

    Tweaks.onDomChange(() => {
      for (const del of document.querySelectorAll(PAIR)) {
        const ins = del.nextElementSibling;
        // GitHub may add the ins later, so only mark the del once it is there.
        if (ins?.tagName !== "INS") continue;
        del.dataset.tweaksTable = "1";
        const oldWrap = tableWrapper(del);
        const newWrap = tableWrapper(ins);
        if (!oldWrap || !newWrap) continue;

        const merged = mergeTables(oldWrap, newWrap);
        if (!merged) continue;
        const block = document.createElement("div");
        block.className = "changed";
        block.append(merged);
        ins.after(block);
        del.hidden = true;
        ins.hidden = true;
      }
    });

    // The element holding the table, if the del or ins holds nothing else.
    function tableWrapper(el) {
      if (el.children.length !== 1 || el.textContent.trim() !== el.firstElementChild.textContent.trim()) {
        return null;
      }
      const wrap = el.firstElementChild;
      if (wrap.tagName === "TABLE") return wrap;
      const table = wrap.firstElementChild;
      return wrap.children.length === 1 && table.tagName === "TABLE" ? wrap : null;
    }

    function tableOf(wrap) {
      return wrap.tagName === "TABLE" ? wrap : wrap.firstElementChild;
    }

    // Returns a copy of the new table with the changes from the old one
    // marked, or null when the tables are too different to merge.
    function mergeTables(oldWrap, newWrap) {
      const oldRows = [...tableOf(oldWrap).rows];
      const newRows = [...tableOf(newWrap).rows];
      if (oldRows[0]?.cells.length !== newRows[0]?.cells.length) return null;
      if (oldRows.length * newRows.length > MAX_LCS) return null;

      const matches = lcs(oldRows.map(rowKey), newRows.map(rowKey));
      if (matches.length === 0) return null;

      const copy = newWrap.cloneNode(true);
      const table = tableOf(copy);
      const rows = [...table.rows];

      // Walk the gaps between rows that are the same in both tables.
      let o = 0;
      let n = 0;
      for (const [oEnd, nEnd] of [...matches, [oldRows.length, newRows.length]]) {
        const removed = oldRows.slice(o, oEnd);
        const added = rows.slice(n, nEnd);
        // ponytail: rows in a gap are paired by position, and only count as
        // an edit when they share a cell. A row moved within the gap shows
        // as removed and added. Matching on the first cell would fix that.
        for (let i = 0; i < Math.max(removed.length, added.length); i++) {
          const old = removed[i];
          const row = added[i];
          if (old && row && sharesCell(old, row)) {
            diffRow(old, row);
            continue;
          }
          row?.classList.add("added");
          if (old) {
            const removedRow = old.cloneNode(true);
            removedRow.classList.add("removed");
            const next = row ?? rows[nEnd];
            if (next) next.before(removedRow);
            else rows.at(-1).after(removedRow);
          }
        }
        o = oEnd + 1;
        n = nEnd + 1;
      }
      return copy;
    }

    function rowKey(row) {
      return [...row.cells].map(cellKey).join("\u0000");
    }

    function sharesCell(oldRow, newRow) {
      return [...newRow.cells].some(
        (cell, i) => oldRow.cells[i] && cellKey(oldRow.cells[i]) === cellKey(cell)
      );
    }

    function cellKey(cell) {
      return cell.innerHTML.replace(/\s+/g, " ").trim();
    }

    // Marks the words that changed between an old row and its new version.
    function diffRow(oldRow, newRow) {
      [...newRow.cells].forEach((cell, i) => {
        const old = oldRow.cells[i];
        if (!old) {
          cell.classList.add("added");
        } else if (cellKey(old) !== cellKey(cell)) {
          diffCell(old, cell);
        }
      });
    }

    // Splits a cell into words and whole inline elements (such as `code` or
    // links), so their formatting survives, and marks the ones that changed.
    function diffCell(oldCell, newCell) {
      const a = tokens(oldCell);
      const b = tokens(newCell);
      const matches =
        a.length * b.length <= MAX_LCS ? lcs(a.map((t) => t.key), b.map((t) => t.key)) : [];

      const out = document.createDocumentFragment();
      const wrap = (tag, list) => {
        if (list.length === 0) return;
        const el = document.createElement(tag);
        el.append(...list.map((t) => t.node));
        out.append(el);
      };
      let i = 0;
      let j = 0;
      for (const [iEnd, jEnd] of [...matches, [a.length, b.length]]) {
        wrap("del", a.slice(i, iEnd));
        wrap("ins", b.slice(j, jEnd));
        if (jEnd < b.length) out.append(b[jEnd].node);
        i = iEnd + 1;
        j = jEnd + 1;
      }
      newCell.replaceChildren(out);
    }

    function tokens(cell) {
      const list = [];
      for (const node of cell.cloneNode(true).childNodes) {
        if (node.nodeType === Node.TEXT_NODE) {
          // Each word keeps the spaces after it, so a changed phrase becomes
          // one red part and one green part instead of a word-by-word mix.
          for (const word of node.data.match(/\s*\S+\s*|\s+/g) ?? []) {
            list.push({ key: word, node: document.createTextNode(word) });
          }
        } else if (node.nodeType === Node.ELEMENT_NODE) {
          list.push({ key: node.outerHTML, node });
        }
      }
      return list;
    }

    // Longest common subsequence: the [indexInA, indexInB] pairs of items
    // that are the same in both lists, in order.
    function lcs(a, b) {
      const w = b.length + 1;
      const len = new Uint32Array((a.length + 1) * w);
      for (let i = a.length - 1; i >= 0; i--) {
        for (let j = b.length - 1; j >= 0; j--) {
          len[i * w + j] =
            a[i] === b[j]
              ? len[(i + 1) * w + j + 1] + 1
              : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
        }
      }
      const pairs = [];
      let i = 0;
      let j = 0;
      while (i < a.length && j < b.length) {
        if (a[i] === b[j]) pairs.push([i++, j++]);
        else if (len[(i + 1) * w + j] >= len[i * w + j + 1]) i++;
        else j++;
      }
      return pairs;
    }
  },
});
