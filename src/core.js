// Shared core for all features.
//
// Each feature file calls Tweaks.register({...}) with:
//   id           unique key, also used to store the on/off setting
//   name         short label shown in the options page
//   section      which section of the options page it is listed in, for
//                example "github-diffs" (see src/options/options.html)
//   description  one sentence shown in the options page
//   matches      function(url) returning true when the feature applies to a page
//   defaultOn    whether the feature is on before the user changes anything
//   run          function() that starts the feature on a matching page
//
// main.js loads the settings and runs every enabled feature that matches.

/* exported Tweaks */
var Tweaks = (() => {
  const features = [];

  function register(feature) {
    features.push(feature);
  }

  // Settings are stored as { features: { [id]: boolean } } in chrome.storage.sync.
  async function loadEnabled() {
    const { features: saved = {} } = await chrome.storage.sync.get("features");
    const enabled = {};
    for (const f of features) {
      enabled[f.id] = f.id in saved ? saved[f.id] : f.defaultOn;
    }
    return enabled;
  }

  // Calls fn now and whenever the page changes. Sites like GitHub swap
  // content without a full page reload, so features must keep watching.
  //
  // Changes are batched so fn runs at most once per frame, which keeps
  // scrolling smooth on big pages. requestAnimationFrame runs before the next
  // paint, so there is no flash of the old content. Chrome pauses it in
  // background tabs, so a short timer runs fn there instead; whichever fires
  // first wins. fn must only change the page when it finds something new, or
  // it would keep triggering itself.
  function onDomChange(fn) {
    let queued = false;
    const flush = () => {
      if (!queued) return;
      queued = false;
      fn();
    };
    const observer = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(flush);
      setTimeout(flush, 100);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    fn();
    return observer;
  }

  // Adds a stylesheet to the page. Features use this for their CSS.
  function addStyle(css) {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    return style;
  }

  return { register, features, loadEnabled, onDomChange, addStyle };
})();
