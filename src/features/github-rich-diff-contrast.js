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
//   .changed               block that was edited (bar on the left)
//   .changed ins / del     the exact words added or removed inside it
//   .added / .removed      added or removed parts inside lists and tables

Tweaks.register({
  id: "github-rich-diff-contrast",
  name: "GitHub: stronger colors in rich diffs",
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
      /* Bars beside whole blocks: solid instead of 40%. */
      ${scope} > ins {
        box-shadow: inset 4px 0 0 ${green} !important;
        background-color: ${tint(green, 10)} !important;
      }
      ${scope} > del {
        box-shadow: inset 4px 0 0 ${red} !important;
        background-color: ${tint(red, 10)} !important;
      }
      ${scope} .changed {
        box-shadow: inset 4px 0 0 ${orange} !important;
      }

      /* Words added or removed inside a changed block, lists and tables. */
      ${scope} .changed ins,
      ${scope} .added {
        background-color: ${tint(green, 35)} !important;
        text-decoration-line: underline;
        text-decoration-color: ${green} !important;
        text-decoration-thickness: 2px;
      }
      ${scope} .changed del,
      ${scope} .removed {
        background-color: ${tint(red, 35)} !important;
        text-decoration-line: line-through;
        text-decoration-color: ${red} !important;
        text-decoration-thickness: 2px;
      }
    `);
  },
});
