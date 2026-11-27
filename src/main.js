// Entry point for content scripts. Loaded last, after core.js and all features.

(async () => {
  const enabled = await Tweaks.loadEnabled();
  const url = new URL(location.href);
  for (const feature of Tweaks.features) {
    if (!enabled[feature.id] || !feature.matches(url)) continue;
    try {
      feature.run();
    } catch (err) {
      console.error(`[Browser Tweaks] ${feature.id} failed:`, err);
    }
  }
})();
