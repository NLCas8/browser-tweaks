// GitHub: stronger colors in rich diffs.
//
// GitHub marks changes in the rich diff with very faint colors, which are hard
// to see on the dark theme: added text gets a 15% green background, removed
// text a 10% red one, and the bars beside changed blocks are 40% strength.
// This makes them stronger. It uses GitHub's own theme colors
// (--fgColor-success, --fgColor-danger, --fgColor-attention), so it follows
// light and dark mode by itself.
//
// Markup inside .prose-diff .markdown-body:
//   > ins, > del           whole block added or removed (bar on the left)
//   > .added, > .removed   same, for some block types (lists, images)
//   > .changed             block that was edited (bar on the left); nested
//                          .changed items inside it have no bar
//   .changed ins / del     the exact words added or removed inside it
//   .changed .added etc.   added or removed list items and table parts;
//                          .added.moved is a moved list item (yellow)

Tweaks.register({
  id: "github-rich-diff-contrast",
  name: "Stronger colors",
  section: "github-diffs",
  description:
    "Makes added (green) and removed (red) text and the change bars in rich diffs easier to see, especially on the dark theme.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const green = "var(--fgColor-success, #3fb950)";
    const red = "var(--fgColor-danger, #f85149)";
    const orange = "var(--fgColor-attention, #d29922)";
    const tint = (color, percent) =>
      `color-mix(in srgb, ${color} ${percent}%, transparent)`;
    const scope = ".prose-diff .markdown-body";

    Tweaks.addStyle(`
      /* Whole blocks added or removed (top level only): only a solid bar.
         The bar already says the whole block is new or gone, so GitHub's
         background tint, underline and strike-through are removed from the
         block and from the diff markers inside it (other styling such as
         code boxes and table shading stays). */
      ${scope} > ins,
      ${scope} > .added {
        box-shadow: inset 4px 0 0 ${green} !important;
      }
      ${scope} > del,
      ${scope} > .removed {
        box-shadow: inset 4px 0 0 ${red} !important;
      }
      ${scope} > :is(ins, del, .added, .removed),
      ${scope} > :is(ins, del, .added, .removed) :is(ins, del, .added, .removed) {
        background-color: transparent !important;
        text-decoration: none !important;
      }

      /* Edited blocks (top level only): a solid bar instead of 40%.
         .changed is also used on nested list items, table cells and inline
         spans, which have no bar. */
      ${scope} > .changed {
        box-shadow: inset 4px 0 0 ${orange} !important;
      }

      /* Words, list items and table parts added or removed inside a changed
         block. GitHub's underline and strike-through are removed; the color
         alone shows the change. Moved list items (.moved) keep GitHub's
         yellow. */
      ${scope} .changed ins,
      ${scope} .changed .added:not(.moved) {
        background-color: ${tint(green, 35)} !important;
        text-decoration: none !important;
      }
      ${scope} .changed del,
      ${scope} .changed .removed {
        background-color: ${tint(red, 35)} !important;
        text-decoration: none !important;
      }
      /* GitHub also sets the lines directly on elements inside, such as
         inline code and code blocks, and a parent cannot remove those. */
      ${scope} .changed :is(ins, del, .added, .removed) * {
        text-decoration: none !important;
      }
    `);
  },
});
