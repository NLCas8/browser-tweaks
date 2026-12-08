// GitHub: a dot on the tab icon when you have unread notifications.
//
// On the notifications page, the tab's icon gets a blue dot while you have
// unread notifications, so a pinned or background notifications tab shows
// when something new came in. Other GitHub tabs keep GitHub's own icon.
// GitHub's icon is kept underneath the dot, also when GitHub changes it. It
// needs no token: GitHub's header already knows.
//
// Markup: the header's notifications button is
// "#global-nav-notifications-button". Its tooltip (found through
// aria-labelledby) says "You have no unread notifications" or that you have
// unread ones. The older header has ".notification-indicator .mail-status",
// with the class "unread". The tab icons are the link[rel~="icon"] elements.
// The notifications page is told apart by its search box,
// "#notifications-search-input", or by notification rows, since GitHub
// changes pages without a full reload.

// Whether you have unread notifications, or null when the page does not say.
function githubHasUnread(doc = document) {
  const button = doc.getElementById("global-nav-notifications-button");
  if (button) {
    const id = button.getAttribute("aria-labelledby");
    const label = (id && doc.getElementById(id)?.textContent) || button.getAttribute("aria-label") || "";
    if (/unread/i.test(label)) return !/\bno unread\b/i.test(label);
  }
  const old = doc.querySelector(".notification-indicator .mail-status");
  return old ? old.classList.contains("unread") : null;
}

Tweaks.register({
  id: "github-unread-favicon",
  name: "Dot on the tab icon for unread notifications",
  section: "github-notifications",
  description: "On the notifications page, adds a blue dot to the tab's icon while you have unread notifications.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  hasUnread: githubHasUnread,
  run() {
    const SIZE = 32;
    const CHECK_MS = 3000;
    // The original icon of each link, while it shows our version.
    const originals = new WeakMap();
    // Our version of each original, so it is drawn once.
    const dotted = new Map();
    const ours = new Set();

    function draw(src) {
      if (!dotted.has(src)) {
        dotted.set(
          src,
          new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => {
              try {
                const canvas = document.createElement("canvas");
                canvas.width = canvas.height = SIZE;
                const ctx = canvas.getContext("2d");
                ctx.drawImage(img, 0, 0, SIZE, SIZE);
                // A blue dot at the top right, with a dark ring so it stands
                // out on light and dark tab bars.
                ctx.beginPath();
                ctx.arc(SIZE - 8, 8, 7, 0, 2 * Math.PI);
                ctx.fillStyle = "#2f81f7";
                ctx.fill();
                ctx.lineWidth = 2;
                ctx.strokeStyle = "#0d1117";
                ctx.stroke();
                const url = canvas.toDataURL("image/png");
                ours.add(url);
                resolve(url);
              } catch {
                resolve(null); // the icon could not be read; leave it
              }
            };
            img.onerror = () => resolve(null);
            img.src = src;
          })
        );
      }
      return dotted.get(src);
    }

    const icons = () => [...document.querySelectorAll('link[rel~="icon"]')];

    let busy = false;
    async function update() {
      const onNotifications = Boolean(document.getElementById("notifications-search-input")) || GitHub.rowBoxes().length > 0;
      // Elsewhere GitHub's own icon is put back.
      const unread = onNotifications ? githubHasUnread() : false;
      if (unread === null || busy) return;
      busy = true;
      try {
        for (const link of icons()) {
          // A new icon from GitHub replaces the one we remembered.
          if (!ours.has(link.href)) originals.set(link, link.href);
          const original = originals.get(link);
          if (!original) continue;
          const want = unread ? await draw(original) : original;
          if (want && link.href !== want) link.href = want;
        }
      } finally {
        busy = false;
      }
    }

    Tweaks.onDomChange(update);
    // The header's text and the icon's address can change without adding
    // or removing elements, which the page watcher does not see.
    setInterval(update, CHECK_MS);
  },
});
