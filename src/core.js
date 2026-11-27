// Shared core for all features.
//
// Each feature file calls Tweaks.register({...}) with:
//   id           unique key, also used to store the on/off setting
//   name         short label shown in the options page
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
  // The observer already groups many changes into one callback, so fn runs
  // directly. This also works in background tabs, where timers such as
  // requestAnimationFrame are paused. fn must only change the page when it
  // finds something new, or it would keep triggering itself.
  function onDomChange(fn) {
    const observer = new MutationObserver(() => fn());
    observer.observe(document.body, { childList: true, subtree: true });
    fn();
    return observer;
  }

  return { register, features, loadEnabled, onDomChange };
})();
