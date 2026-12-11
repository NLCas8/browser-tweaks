// GitHub: collapse unchanged parts of rich diffs.
//
// The rich diff renders the whole document. GitHub's markup already groups
// each run of unchanged blocks into a wrapper:
//
//   <div class="prose-diff">
//     <article class="markdown-body">
//       <div class="expandable unchanged js-expandable">...</div>  <- unchanged run
//       <h2 class="vicinity">...</h2>                               <- context
//       <div class="changed">...</div>                              <- the change
//
// Blocks right next to a change are marked "vicinity" and stay outside the
// wrappers, so they act as context.
//
// GitHub also puts such a wrapper inside every rendered diagram (mermaid,
// GeoJSON, TopoJSON, STL), around the diagram's source, even when the
// diagram is new:
//
//   <section class="js-render-needs-enrichment ... vicinity" data-type="mermaid">
//     <div class="expandable unchanged js-expandable">...</div>
//
// That wrapper is not a run of unchanged blocks, so it is left alone. This feature hides each wrapper and puts
// a "Show N unchanged blocks" bar in its place. Clicking the bar expands it.
//
// Wrappers are hidden with hidden="until-found", so find in page (Cmd+F) and
// links to a heading inside them still work: Chrome opens the wrapper by
// itself and fires "beforematch", and then the bar is removed.
//
// If GitHub changes its HTML and this stops working, inspect a rich diff and
// update WRAPPER below.

Tweaks.register({
  id: "github-collapse-unchanged",
  name: "Collapse unchanged parts",
  section: "github-diffs",
  description:
    "Hides unchanged sections in rich diffs and keeps the blocks around each change, with a bar to show the hidden part.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const WRAPPER = ".prose-diff .expandable.unchanged:not(.render-needs-enrichment *)";
    const BAR = "tweaks-unchanged-bar";

    Tweaks.addStyle(`
      .${BAR} {
        display: block;
        width: 100%;
        margin: 8px 0;
        padding: 6px 12px;
        border: 1px dashed var(--borderColor-default, #d0d7de);
        border-radius: 6px;
        background: var(--bgColor-muted, #f6f8fa);
        color: var(--fgColor-accent, #0969da);
        font: inherit;
        font-size: 12px;
        text-align: center;
        cursor: pointer;
      }
      .${BAR}:hover { text-decoration: underline; }
    `);

    // Number of blocks the reader would see, ignoring hidden ones such as
    // the heading permalink anchors GitHub puts in these wrappers.
    function visibleBlockCount(wrapper) {
      return [...wrapper.children].filter(
        (el) => getComputedStyle(el).display !== "none"
      ).length;
    }

    function collapse(wrapper) {
      wrapper.dataset.tweaksCollapse = "1";
      const count = visibleBlockCount(wrapper);
      if (count === 0) return;

      const bar = document.createElement("button");
      bar.type = "button";
      bar.className = BAR;
      bar.textContent = `Show ${count} unchanged ${count === 1 ? "block" : "blocks"}`;
      const expand = () => {
        // Removing a focused bar would send keyboard focus back to the top
        // of the page, so move it to the opened section instead.
        const hadFocus = document.activeElement === bar;
        wrapper.hidden = false;
        wrapper.style.removeProperty("display");
        bar.remove();
        if (hadFocus) {
          wrapper.tabIndex = -1;
          wrapper.focus({ preventScroll: true });
        }
      };
      bar.addEventListener("click", expand);
      // Fired when find in page or a link opens the wrapper by itself.
      wrapper.addEventListener("beforematch", expand, { once: true });

      wrapper.setAttribute("hidden", "until-found");
      // GitHub's base CSS sets display: none !important on every [hidden]
      // element, inside a cascade layer, so no stylesheet rule can override
      // it. That would stop find in page from searching inside. An inline
      // style does win, and Chrome's own until-found style
      // (content-visibility: hidden) then hides the content but keeps it
      // searchable.
      wrapper.style.setProperty("display", "block", "important");
      wrapper.before(bar);
    }

    Tweaks.onDomChange(() => {
      for (const wrapper of document.querySelectorAll(
        `${WRAPPER}:not([data-tweaks-collapse])`
      )) {
        collapse(wrapper);
      }
    });
  },
});
