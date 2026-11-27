// GitHub: show the rich diff by default.
//
// GitHub always shows the source diff first for files that also have a rich
// view (Markdown, images, notebooks). This clicks each file's
// "Display the rich diff" toggle once. If you switch a file back to source by
// hand, it stays that way, because each button is marked after the first click.
//
// If GitHub changes its HTML and this stops working, inspect the toggle button
// and update SELECTOR below.

Tweaks.register({
  id: "github-rich-diff",
  name: "GitHub: rich diff by default",
  description:
    "Shows the rendered (rich) diff instead of the source diff for Markdown and other prose files in pull requests and commits.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    const SELECTOR = [
      'button[aria-label="Display the rich diff"]',
      'button[aria-label="Display rich diff"]',
    ]
      .map((s) => `${s}:not([data-tweaks-rich-diff])`)
      .join(",");

    Tweaks.onDomChange(() => {
      document.querySelectorAll(SELECTOR).forEach((btn) => {
        btn.dataset.tweaksRichDiff = "1";
        // Skip buttons that already show the rich view as active.
        if (btn.getAttribute("aria-pressed") === "true") return;
        btn.click();
      });
    });
  },
});
