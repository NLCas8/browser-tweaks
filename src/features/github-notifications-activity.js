// GitHub: what's new in notifications.
//
// The reason GitHub shows on a notification ("review requested") is why you
// follow it, not what just happened. This adds a short list under each
// unread notification with the last few things that happened before it was
// updated, such as "alice requested changes" or a new comment.
//
// It reads the pull request or issue timeline from GitHub's API with a
// read-only token saved on the options page. Without a token it does nothing.
//
// ponytail: GitHub's API does not accept fine-grained tokens for the
// notifications list, so the time you last read an item is unknown. This
// shows the last SHOW events up to the time the row was updated, which is
// usually what made it unread, but can miss older ones if a lot happened.
//
// Markup: rows are found through their checkbox (see the search feature).
// Each row has a link to the pull request or issue, and a <relative-time>
// with the time it was updated. Unread rows have the class
// "notification-unread".

Tweaks.register({
  id: "github-notifications-activity",
  name: "What's new",
  section: "github-notifications",
  description:
    "Under each unread notification, shows what happened last, such as a new comment or a review. Needs a read-only GitHub token, saved below.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  async run() {
    const API = "https://api.github.com";
    const ROW_CHECKBOX = 'input[type="checkbox"][name="notification_ids[]"]';
    const SHOW = 3;
    // Events a few seconds after the update time still belong to it.
    const SLACK_MS = 5000;

    const { githubToken: token } = await chrome.storage.local.get("githubToken");
    if (!token) return;

    Tweaks.addStyle(`
      .tweaks-activity {
        list-style: none; margin: 4px 0 0; padding: 0;
        font-size: 12px; color: var(--fgColor-muted, #8b949e);
      }
      .tweaks-activity strong { color: var(--fgColor-default, inherit); }
    `);

    // No extension permission is needed for api.github.com: github.com pages
    // may call it, and it allows requests from any site. If either changes,
    // rows show the "Could not load" message.
    //
    // At most MAX_REQUESTS run at once. A page with many unread rows would
    // otherwise send a burst of calls, which can trip GitHub's secondary
    // rate limit (403).
    const MAX_REQUESTS = 4;
    let running = 0;
    const waiting = [];
    async function api(path) {
      const url = path.startsWith("http") ? path : API + path;
      // The token goes to GitHub's API only, also when a next page link says otherwise.
      if (!url.startsWith(`${API}/`)) throw new Error("a link outside GitHub's API");
      if (running >= MAX_REQUESTS) await new Promise((resolve) => waiting.push(resolve));
      running++;
      try {
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
        });
        if (!res.ok) throw new Error(`GitHub said ${res.status}`);
        return { data: await res.json(), link: res.headers.get("link") ?? "" };
      } finally {
        running--;
        waiting.shift()?.();
      }
    }

    let me = null;
    const whoAmI = () => (me ??= api("/user").then((r) => r.data.login, () => ""));

    // The timeline is oldest first, 100 per page, so the newest events are on
    // the last page. The page before it is read too, in case the last one
    // holds only a few.
    async function timeline(repo, num) {
      const first = await api(`/repos/${repo}/issues/${num}/timeline?per_page=100`);
      const last = /<([^>]+)>;\s*rel="last"/.exec(first.link)?.[1];
      if (!last) return first.data;
      const lastUrl = new URL(last);
      const page = Number(lastUrl.searchParams.get("page"));
      const urls = [lastUrl.href];
      if (page > 2) {
        const before = new URL(lastUrl);
        before.searchParams.set("page", page - 1);
        urls.unshift(before.href);
      }
      const pages = await Promise.all(urls.map((u) => api(u).then((r) => r.data)));
      return (page === 2 ? [first.data] : []).concat(pages).flat();
    }

    // Replies to code comments are not in the timeline, so pull requests also
    // read the code comments of the last day. Comments that belong to a
    // review already in the timeline are left out, to not show them twice.
    async function codeComments(repo, num, updated, events) {
      const since = new Date(updated - 24 * 3600 * 1000).toISOString();
      const { data } = await api(`/repos/${repo}/pulls/${num}/comments?since=${since}&per_page=100`);
      const reviews = new Set(events.filter((e) => e.event === "reviewed").map((e) => e.id));
      return data
        .filter((c) => !reviews.has(c.pull_request_review_id))
        .map((c) => ({ event: "code_comment", user: c.user, created_at: c.created_at, body: c.body }));
    }

    function short(text) {
      const s = (text ?? "").replace(/\s+/g, " ").trim();
      return s.length > 90 ? `${s.slice(0, 89)}…` : s;
    }

    // Turns one timeline event into { time, who, text }, or null to skip it.
    function describe(e, login) {
      const who = e.actor?.login ?? e.user?.login ?? e.author?.name ?? "someone";
      const time = Date.parse(e.created_at ?? e.submitted_at ?? e.committer?.date ?? "");
      if (Number.isNaN(time)) return null;
      const quote = short(e.body) ? `: ${short(e.body)}` : "";
      const mention = login && (e.body ?? "").includes(`@${login}`) ? " (mentions you)" : "";
      const reviews = {
        approved: "approved",
        changes_requested: "requested changes",
        commented: "reviewed",
        dismissed: "had a review dismissed",
      };
      const phrases = {
        "cross-referenced": "mentioned it in another issue or pull request",
        head_ref_deleted: "deleted the branch",
        head_ref_force_pushed: "force-pushed the branch",
        head_ref_restored: "restored the branch",
        ready_for_review: "marked it ready for review",
        convert_to_draft: "turned it into a draft",
        review_request_removed: "removed a review request",
        renamed: "renamed it",
      };
      let text;
      switch (e.event) {
        case "commented":
          text = `commented${mention}${quote}`;
          break;
        case "code_comment":
          text = `commented on code${mention}${quote}`;
          break;
        case "reviewed":
          text = `${reviews[e.state] ?? "reviewed"}${mention}${quote}`;
          break;
        case "committed":
          text = `pushed a commit: ${short(e.message)}`;
          break;
        case "review_requested":
          text = `asked ${e.requested_reviewer?.login ?? e.requested_team?.name ?? "someone"} for a review`;
          break;
        case "assigned":
        case "unassigned": {
          const target = e.assignee?.login === who ? "themselves" : e.assignee?.login ?? "someone";
          text = `${e.event} ${target}`;
          break;
        }
        case "labeled":
          text = `added the label "${e.label?.name}"`;
          break;
        case "merged":
        case "closed":
        case "reopened":
          text = `${e.event} it`;
          break;
        // The comment or review itself says more than these.
        case "mentioned":
        case "subscribed":
        case "unsubscribed":
          return null;
        default:
          text = phrases[e.event] ?? (e.event ?? "changed it").replace(/_/g, " ");
      }
      return { time, who, text };
    }

    async function whatsNew({ repo, num, isPull, updated }) {
      const login = await whoAmI();
      const events = await timeline(repo, num);
      if (isPull) events.push(...(await codeComments(repo, num, updated, events)));
      return events
        .map((e) => describe(e, login))
        .filter((d) => d && d.who !== login && d.time <= updated + SLACK_MS)
        .sort((a, b) => a.time - b.time)
        .slice(-SHOW);
    }

    function rowInfo(row) {
      const link = row.querySelector('a[href*="/pull/"], a[href*="/issues/"]');
      const time = row.querySelector("relative-time[datetime]")?.getAttribute("datetime");
      if (!link || !time) return null;
      const m = /^\/([^/]+\/[^/]+)\/(pull|issues)\/(\d+)/.exec(new URL(link.href, location.href).pathname);
      if (!m) return null;
      return { link, repo: m[1], isPull: m[2] === "pull", num: m[3], updated: Date.parse(time) };
    }

    async function show(info, list) {
      try {
        const items = await whatsNew(info);
        for (const { who, text } of items) {
          const li = document.createElement("li");
          const name = document.createElement("strong");
          name.textContent = who;
          li.append(name, ` ${text}`);
          list.append(li);
        }
        if (!items.length) list.remove();
      } catch (err) {
        const li = document.createElement("li");
        li.textContent = `Could not load what's new (${err.message}). Check the token on the extension's options page.`;
        list.append(li);
      }
    }

    Tweaks.onDomChange(() => {
      for (const box of document.querySelectorAll(ROW_CHECKBOX)) {
        const row = box.closest("li") ?? box.parentElement;
        if (!row || !row.classList.contains("notification-unread")) continue;
        const info = rowInfo(row);
        if (!info) continue;
        // Once per row and update time, so a newer update loads again.
        const key = `${info.repo}#${info.num}@${info.updated}`;
        if (row.dataset.tweaksActivity === key) continue;
        row.dataset.tweaksActivity = key;
        row.querySelector(".tweaks-activity")?.remove();
        const list = document.createElement("ul");
        list.className = "tweaks-activity";
        info.link.after(list);
        show(info, list);
      }
    });
  },
});
