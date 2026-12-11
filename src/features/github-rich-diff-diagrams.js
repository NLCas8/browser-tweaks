// GitHub: mark new and edited diagrams in rich diffs.
//
// GitHub's rich diff compares the rendered text of blocks. A diagram
// (mermaid, GeoJSON, TopoJSON, STL) has no rendered text, only an iframe,
// so GitHub never marks it as added or edited. It shows every diagram as
// context, also a brand new one:
//
//   <section class="js-render-needs-enrichment ... vicinity" data-type="mermaid">
//     <div class="expandable unchanged js-expandable">
//       <div class="js-render-enrichment-target" data-plain="<the source>">
//
// This feature looks the diagram's source (data-plain) up in the file's
// source diff (see rich-diff.js). If its lines there are all added, the
// diagram is marked as added (green bar). If some are added or removed,
// it is marked as edited (orange bar). Otherwise it stays as it is.
//
// The section is marked with a class, not wrapped in <ins>, because moving
// it would reload the iframe that draws the diagram.
//
// If GitHub changes its HTML and this stops working, inspect a diagram in
// a rich diff and update DIAGRAM and SOURCE below.

Tweaks.register({
  id: "github-rich-diff-diagrams",
  name: "Mark new and edited diagrams",
  section: "github-diffs",
  description:
    "Marks mermaid and other diagrams in rich diffs as added or edited, which GitHub shows as unchanged.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const DIAGRAM = ".prose-diff .markdown-body > section.render-needs-enrichment";
    const SOURCE = ".js-render-enrichment-target[data-plain]";
    const DONE = "tweaksDiagram";

    const isFence = (text) => /^\s*(`{3,}|~{3,})/.test(text);

    // The source lines of the diagram, in order, or [] when its lines are
    // not in the diff (an unchanged diagram away from any change).
    function diagramLines(source, lines) {
      const want = new Set(
        source
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean)
      );
      const matches = (line) => line.type !== "del" && want.has(line.text.trim());

      // The longest run of lines that are in the diagram, with removed and
      // empty lines in between. A short line such as "end" can also be
      // somewhere else, but not in the same run.
      let best = null;
      let run = null;
      lines.forEach((line, i) => {
        if (matches(line)) {
          run = run ? { ...run, end: i, hits: run.hits + 1 } : { start: i, end: i, hits: 1 };
          if (!best || run.hits > best.hits) best = run;
        } else if (!(run && (line.type === "del" || !line.text.trim()))) {
          run = null;
        }
      });
      if (!best) return [];

      // Then removed lines at either end, up to the code fence: lines
      // removed at the start or the end of the diagram.
      let { start, end } = best;
      while (start > 0 && lines[start - 1].type === "del" && !isFence(lines[start - 1].text)) start--;
      while (end < lines.length - 1 && lines[end + 1].type === "del" && !isFence(lines[end + 1].text)) end++;
      return lines.slice(start, end + 1);
    }

    function mark(section) {
      const source = section.querySelector(SOURCE)?.dataset.plain;
      const file = GitHub.diffFile(section);
      if (!source || !file) return;
      const lines = RichDiff.linesOf(file);
      // The source lines may not be read yet: try again on the next change.
      if (!lines.length) return;
      section.dataset[DONE] = "1";

      const types = new Set(diagramLines(source, lines).map((l) => l.type));
      if (!types.has("add") && !types.has("del")) return;
      const kind = types.has("ctx") || types.has("del") ? "changed" : "added";
      section.classList.remove("vicinity", "unchanged");
      section.classList.add(kind);
      section.dataset[DONE] = kind;
    }

    RichDiff.watch();
    Tweaks.onDomChange(() => {
      for (const section of document.querySelectorAll(`${DIAGRAM}:not([data-tweaks-diagram])`)) {
        mark(section);
      }
    });
  },
});
