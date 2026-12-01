// GitHub focus guard. Runs in the page's own context ("world": "MAIN" in
// manifest.json), not in the extension's isolated context, because it must
// change what GitHub's own scripts get when they call focus().
//
// Why: about a second after a source/rich toggle click, when the new view has
// loaded, GitHub calls focus() on that file's toggle button. Focusing an
// element scrolls it into view, so every automatic click of the "rich diff by
// default" feature pulled the page to that file, also while you were moving
// to another file through the file tree.
//
// How: that feature marks each file it clicks with data-tweaks-auto-click
// (the time of the click). For 5 seconds after that, focus() on that file's
// source or rich toggle does nothing: no scroll, and your own focus stays
// where it is. Every other focus() call is untouched, including other buttons
// in the file such as menus that hand focus back when they close. The guard
// does nothing on pages where the feature is off, because then no file is
// marked.

(() => {
  const GUARD_MS = 5000;
  const TOGGLE_LABEL = /^display (the )?(source|rich) diff$/i;
  const originalFocus = HTMLElement.prototype.focus;

  // The accessible name of a button, from aria-label or aria-labelledby.
  function labelOf(el) {
    const direct = el.getAttribute("aria-label");
    if (direct) return direct.trim();
    const ids = el.getAttribute("aria-labelledby");
    if (!ids) return "";
    return ids
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ")
      .trim();
  }

  HTMLElement.prototype.focus = function focus(options) {
    if (this instanceof HTMLButtonElement) {
      const file = this.closest("[data-tweaks-auto-click]");
      const clickedAt = Number(file?.dataset.tweaksAutoClick);
      if (
        clickedAt &&
        Date.now() - clickedAt <= GUARD_MS &&
        TOGGLE_LABEL.test(labelOf(this))
      ) {
        return;
      }
    }
    return originalFocus.call(this, options);
  };
})();
