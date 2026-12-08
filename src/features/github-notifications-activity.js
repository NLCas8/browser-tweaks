// GitHub: what's new in notifications.
//
// The reason GitHub shows on a notification ("review requested") is why you
// follow it, not what just happened. This adds a short list under each
// notification, read or unread, with the last few things that happened
// before it was updated, such as "alice requested changes" or a new comment.
//
// It reads the pull request or issue timeline from GitHub's API with a
// read-only token saved on the options page. Without a token it does nothing.
//
// ponytail: GitHub's API does not accept fine-grained tokens for the
// notifications list, so the time you last read an item is unknown. This
// shows the last SHOW events up to the time the row was updated, which is
// usually what made it unread, but can miss older ones if a lot happened.
//
// Markup: rows are found through their checkbox (see src/github.js).
// Each row has a link to the pull request or issue, and a <relative-time>
// with the time it was updated. The list goes right after the link, in the
// same flex row. GitHub's right column (avatars, reason, time) is the
// ".flex-md-row-reverse" element next to that row; the styles below give it
// a fixed width.

Tweaks.register({
  id: "github-notifications-activity",
  name: "What's new",
  section: "github-notifications",
  description:
    "Under each notification, read or unread, shows what happened last, such as a new comment or a review. Needs a read-only GitHub token, saved below.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  async run() {
    const SHOW = 3;
    // Events a few seconds after the update time still belong to it.
    const SLACK_MS = 5000;

    const token = await GitHub.token();
    if (!token) return;

    // On wide screens the list is a column of its own between the title and
    // GitHub's right column (avatars, reason, time). Both get a fixed width,
    // so every list starts at the same place, and loading a list does not
    // change the width of the title. Each event is one line (the full text
    // is in its tooltip), so three lines fit in a row's normal height and
    // rows do not grow, which would make the page jump while lists load.
    Tweaks.addStyle(`
      .tweaks-activity {
        list-style: none; margin: 4px 0 0; padding: 0;
        font-size: 12px; line-height: 18px; color: var(--fgColor-muted, #8b949e);
      }
      .tweaks-activity strong { color: var(--fgColor-default, inherit); }
      /* Only wide screens need the empty list to hold its place. */
      @media (max-width: 767.98px) { .tweaks-activity:empty { display: none; } }
      @media (min-width: 768px) {
        .notifications-list-item > div > .flex-md-row-reverse { flex: 0 0 auto; min-width: 360px; }
        .tweaks-activity { flex: 0 0 38%; min-width: 0; align-self: center; margin: 0; padding-left: 16px; }
        .tweaks-activity li { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      }
    `);

    const whoAmI = () => GitHub.login(token);
    const timeline = (info) => GitHub.timeline(info, token);

    // Pull requests also show their recent code comments, which are not in
    // the timeline. Comments that belong to a review already in the timeline
    // are left out, to not show them twice.
    function codeComments(data, events) {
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

    async function whatsNew(info) {
      // All at once, not one after the other.
      const [login, shared, comments] = await Promise.all([
        whoAmI(),
        timeline(info),
        info.isPull ? GitHub.codeComments(info, token) : [],
      ]);
      // A copy, since the cached timeline is shared with other features.
      const events = [...shared, ...codeComments(comments, shared)];
      return events
        .map((e) => describe(e, login))
        .filter((d) => d && d.who !== login && d.time <= info.updated + SLACK_MS)
        .sort((a, b) => a.time - b.time)
        .slice(-SHOW);
    }

    function rowInfo(row) {
      const info = GitHub.itemOf(row);
      return info && !Number.isNaN(info.updated) ? info : null;
    }

    async function show(info, list) {
      try {
        const items = await whatsNew(info);
        for (const { who, text } of items) {
          const li = document.createElement("li");
          const name = document.createElement("strong");
          name.textContent = who;
          li.append(name, ` ${text}`);
          li.title = li.textContent;
          list.append(li);
        }
        // An empty list stays, so the title keeps its width.
      } catch (err) {
        const li = document.createElement("li");
        li.textContent = `Could not load what's new (${err.message}). Check the token on the extension's options page.`;
        li.title = li.textContent;
        list.append(li);
      }
    }

    Tweaks.onDomChange(() => {
      for (const box of GitHub.rowBoxes()) {
        const row = box.closest("li") ?? box.parentElement;
        if (!row) continue;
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
