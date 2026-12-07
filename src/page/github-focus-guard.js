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
//
// The guard is only in place for those 5 seconds, and only on buttons. Any
// focus() call that passes through it makes Chrome treat this file as its
// source, so warnings caused by GitHub's own styles (such as the deprecated
// "position-visibility: anchors-visible") would show up on the extension's
// Errors page. Outside the window, GitHub's focus() calls skip it entirely.
// (A call made as HTMLElement.prototype.focus.call(button) would skip it too.
// GitHub does not do that today.)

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

  function guardedFocus(options) {
    const file = this.closest("[data-tweaks-auto-click]");
    const clickedAt = Number(file?.dataset.tweaksAutoClick);
    if (
      clickedAt &&
      Date.now() - clickedAt <= GUARD_MS &&
      TOGGLE_LABEL.test(labelOf(this))
    ) {
      return;
    }
    return originalFocus.call(this, options);
  }

  // Put the guard on buttons when the feature is about to click, and take it
  // off again GUARD_MS after the last click. The feature sends a
  // "tweaks-auto-click" event right before each click. Events reach this
  // script at once, even though it runs in another context, so the guard is
  // on before the click happens. Buttons normally inherit focus() from
  // HTMLElement, so deleting our own copy restores the original.
  let removeTimer = null;
  document.addEventListener("tweaks-auto-click", () => {
    HTMLButtonElement.prototype.focus = guardedFocus;
    clearTimeout(removeTimer);
    removeTimer = setTimeout(() => {
      delete HTMLButtonElement.prototype.focus;
    }, GUARD_MS + 100);
  });
})();
