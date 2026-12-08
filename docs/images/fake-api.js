// Feeds the screenshot page (see make.py) with a made-up GitHub API, then
// runs the notification tweaks, as the extension would on github.com.
(() => {
  const NOW = Date.parse("2026-12-08T12:00:00Z");
  const t = (minutes) => new Date(NOW - minutes * 60000).toISOString();
  const user = (login) => ({ login, avatar_url: `https://avatars.example/${login}` });
  const commented = (who, m, body = "Looks good") => ({ event: "commented", actor: { login: who }, created_at: t(m), body });
  const commit = (who, m, message = "wip") => ({ event: "committed", author: { name: who }, committer: { date: t(m) }, message });
  const review = (who, m, state, body = "") => ({ event: "reviewed", user: { login: who }, submitted_at: t(m), state, body });
  const pr = (author, extra = {}) => ({ user: user(author), state: "open", requested_reviewers: [], requested_teams: [], assignees: [], ...extra });

  const items = {
    "acme/web-app/142": {
      details: pr("ann", { requested_reviewers: [{ login: "me" }] }),
      timeline: [commit("ann", 40, "feat: add toggle"), commit("ann", 30, "fix: contrast"), commented("bob", 22, "Nice, works for me")],
    },
    "acme/web-app/139": {
      details: pr("me", { mergeable: true }),
      timeline: [commented("me", 120), review("kim", 70, "approved", "LGTM"), review("bob", 56, "approved")],
    },
    "acme/web-app/88": {
      details: { user: user("lee"), state: "open", assignees: [] },
      timeline: [commented("lee", 91, "@me can you take a look?"), { event: "mentioned", actor: { login: "me" }, created_at: t(91) }],
    },
    "acme/web-app/131": {
      details: pr("ann", { state: "closed", merged: true, merged_at: t(181) }),
      timeline: [review("raj", 200, "approved"), { event: "merged", actor: { login: "ann" }, created_at: t(181) }],
    },
    "acme/api/57": {
      details: pr("raj", { requested_teams: [{ slug: "backend" }] }),
      timeline: [
        { event: "review_requested", actor: { login: "raj" }, requested_team: { slug: "backend", name: "backend" }, created_at: t(200) },
        commit("raj", 150), commit("raj", 140), commit("raj", 120), commit("raj", 90),
        review("bob", 80, "changes_requested", "Needs tests"), commented("kim", 60), commented("ann", 50), commented("kim", 40),
      ],
    },
    "acme/api/54": {
      details: pr("kim", { state: "closed" }),
      timeline: [commented("me", 400), commented("kim", 310, "Replaced by another approach"), { event: "closed", actor: { login: "kim" }, created_at: t(301) }],
    },
  };

  window.fetch = async (url) => {
    const path = String(url).replace("https://api.github.com", "").split("?")[0];
    let body = null;
    if (path === "/user") body = { login: "me" };
    const m = /^\/repos\/([^/]+\/[^/]+)\/(pulls|issues)\/(\d+)(\/timeline|\/comments)?$/.exec(path);
    const item = m && items[`${m[1]}/${m[3]}`];
    if (item) body = m[4] === "/timeline" ? item.timeline : m[4] === "/comments" ? [] : item.details;
    return {
      ok: body !== null,
      status: body === null ? 404 : 200,
      json: async () => body,
      headers: { get: () => null },
    };
  };

  // Author avatars point at a made-up address; show the local ones instead.
  new MutationObserver(() => {
    for (const img of document.querySelectorAll('img[src^="https://avatars.example/"]')) {
      const login = new URL(img.src).pathname.slice(1);
      img.src = window.DEMO_AVATARS[login];
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });

  stub.local.githubToken = "demo";
  for (const f of Tweaks.features) f.run();
})();
