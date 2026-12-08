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
// It covers what others did since your own last action (a comment, review
// or other event you made), up to the time the row was updated. With up to
// three events, they are listed one per line, short (such as "ann
// commented", without the comment itself). With more, they are summed up
// in at most three lines, most important first: a state change ("merged
// it"), each reviewer's verdict, the commits, the comments, then the rest.
// For example "robin pushed 4 commits" or "5 comments by ann and bob (1
// mentions you)". Small events such as labels, project board changes and
// cross-references are left out, unless nothing else happened. The tooltip
// lists every event that counts (up to the last 20). When nothing happened since your last action, the last
// three events before it are listed instead.
//
// ponytail: GitHub's API does not accept fine-grained tokens for the
// notifications list, so the time you last read an item is unknown, which is
// why "since your last action" is used. Only the last two pages of the
// timeline (200 events) are read.
//
// Markup: rows are found through their checkbox (see src/github.js).
// Each row has a link to the pull request or issue, and a <relative-time>
// with the time it was updated. The list goes right after the link, in the
// same flex row. GitHub's right column (avatars, reason, time) is the
// ".flex-md-row-reverse" element next to that row; the styles below give it
// a fixed width.

// Sums up what happened, as { lines, tip }. items are { time, who, text,
// kind, mentions, verb, brief } in time order (verb only for verdicts; brief
// is the text without quoted words, when it has them), without your own; kind is "comment",
// "verdict", "commit", "force_push", "state", "noise" or "other". lastMine is
// the time of your last action, or 0. Each line is a list of parts: text,
// or { name } for a login shown in bold. Kept outside run() so the tests can
// call it directly.
function summarizeActivity(items, lastMine, show = 3) {
  const MARKS = { approved: "\u2713 ", "requested changes": "\u2717 " };
  const line = (i) => [{ name: i.who }, ` ${i.text}`];
  // The short form for the list: without the quoted text, which stays in
  // the tooltip, and with a mark for a verdict.
  const brief = (i) => [MARKS[i.verb] ?? "", { name: i.who }, ` ${i.brief ?? i.text}`];
  const plain = (parts) => parts.map((p) => p.name ?? p).join("");
  const since = items.filter((i) => i.time > lastMine);
  // Nothing new since your last action: what came before it.
  const pool = since.length ? since : items;
  const real = pool.filter((i) => i.kind !== "noise");
  const shown = real.length ? real : pool;

  const MAX_TIP = 20;
  const tipLines = shown.slice(-MAX_TIP).map((i) => plain(line(i)));
  if (shown.length > MAX_TIP) tipLines.unshift(`... and ${shown.length - MAX_TIP} earlier`);
  const tip = [lastMine && since.length ? "Since your last action:" : "Latest activity:", ...tipLines].join("\n");

  if (!since.length || shown.length <= show) return { lines: shown.slice(-show).map(brief), tip };

  // "alice", "alice and bob", "alice, bob and 2 others" as parts.
  function names(list) {
    const unique = [...new Set(list.map((i) => i.who))];
    const named = unique.slice(0, 2).map((name) => ({ name }));
    if (unique.length > 2) return [named[0], ", ", named[1], ` and ${unique.length - 2} other${unique.length === 3 ? "" : "s"}`];
    return named.length === 2 ? [named[0], " and ", named[1]] : named;
  }
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const of = (kind) => shown.filter((i) => i.kind === kind);

  const lines = [];
  const state = of("state").at(-1);
  if (state) lines.push(brief(state));

  const verdicts = new Map();
  for (const i of of("verdict")) verdicts.set(i.who, i);
  if (verdicts.size) {
    lines.push(
      [...verdicts.values()].flatMap((i, n) => [
        n ? ", " : "",
        MARKS[i.verb] ?? "",
        { name: i.who },
        ` ${i.verb}${i.mentions ? " (mentions you)" : ""}`,
      ])
    );
  }

  const commits = of("commit");
  const forced = of("force_push");
  if (commits.length) {
    const who = names(commits);
    const parts = who.length === 1 ? [who[0], ` pushed ${plural(commits.length, "commit")}`] : [`${plural(commits.length, "commit")} by `, ...who];
    lines.push(forced.length ? [...parts, " (force-pushed)"] : parts);
  } else if (forced.length) {
    lines.push(brief(forced.at(-1)));
  }

  const comments = of("comment");
  if (comments.length) {
    const who = names(comments);
    const parts = who.length === 1 ? [who[0], ` left ${plural(comments.length, "comment")}`] : [`${plural(comments.length, "comment")} by `, ...who];
    const mentions = comments.filter((i) => i.mentions).length;
    lines.push(mentions ? [...parts, ` (${mentions} mention${mentions === 1 ? "s" : ""} you)`] : parts);
  }

  const other = of("other");
  if (other.length) lines.push(other.length === 1 ? brief(other[0]) : [...brief(other.at(-1)), ` (+${other.length - 1} more)`]);

  return { lines: lines.slice(0, show), tip };
}

Tweaks.register({
  id: "github-notifications-activity",
  name: "What's new",
  section: "github-notifications",
  description:
    "Under each notification, read or unread, shows what happened last, such as a new comment or a review. Needs a read-only GitHub token, saved below.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  summarize: summarizeActivity,
  async run() {
    const SHOW = 3;
    // Events a few seconds after the update time still belong to it.
    const SLACK_MS = 5000;

    const token = await GitHub.token();
    if (!token) return;

    // On wide screens the list is a column of its own between the title and
    // GitHub's right column (avatars, reason, time). Both get a fixed width,
    // the same on every row, so every list starts at the same place, and loading a list does not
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
        .notifications-list-item > div > .flex-md-row-reverse { flex: 0 0 430px; width: 430px; min-width: 0; }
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

    // Small events that rarely need you. They only show when nothing else
    // happened.
    const NOISE = new Set([
      "labeled", "unlabeled", "cross-referenced", "referenced", "connected", "disconnected",
      "milestoned", "demilestoned", "added_to_project", "added_to_project_v2", "removed_from_project_v2",
      "moved_columns_in_project", "project_v2_item_status_changed", "base_ref_changed",
      "automatic_base_change_succeeded", "automatic_base_change_failed", "head_ref_deleted",
      "head_ref_restored", "comment_deleted", "locked", "unlocked", "pinned", "unpinned",
    ]);
    const STATES = new Set(["merged", "closed", "reopened", "ready_for_review", "convert_to_draft"]);

    // Turns one timeline event into { time, who, text, kind, mentions, verb }
    // (see summarizeActivity), or null to skip it.
    function describe(e, login) {
      const who = e.actor?.login ?? e.user?.login ?? e.author?.name ?? "someone";
      const time = Date.parse(e.created_at ?? e.submitted_at ?? e.committer?.date ?? "");
      if (Number.isNaN(time)) return null;
      const quote = short(e.body) ? `: ${short(e.body)}` : "";
      const mentions = Boolean(login) && (e.body ?? "").includes(`@${login}`);
      const mention = mentions ? " (mentions you)" : "";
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
      let kind = NOISE.has(e.event) ? "noise" : STATES.has(e.event) ? "state" : "other";
      let verb;
      let brief;
      switch (e.event) {
        case "commented":
          text = `commented${mention}${quote}`;
          brief = `commented${mention}`;
          kind = "comment";
          break;
        case "code_comment":
          text = `commented on code${mention}${quote}`;
          brief = `commented on code${mention}`;
          kind = "comment";
          break;
        case "reviewed":
          verb = reviews[e.state] ?? "reviewed";
          text = `${verb}${mention}${quote}`;
          brief = `${verb}${mention}`;
          kind = e.state === "approved" || e.state === "changes_requested" ? "verdict" : "comment";
          break;
        case "committed":
          text = `pushed a commit: ${short(e.message)}`;
          brief = "pushed a commit";
          kind = "commit";
          break;
        case "head_ref_force_pushed":
          text = phrases[e.event];
          kind = "force_push";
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
      return { time, who, text, kind, mentions, verb, brief };
    }

    // Your own actions, as in the status label: tidying up, such as adding
    // a label, does not count.
    const ACTIONS = new Set([
      "commented", "code_comment", "reviewed", "head_ref_force_pushed", "ready_for_review",
      "convert_to_draft", "review_requested", "reopened", "closed", "merged",
    ]);

    async function whatsNew(info) {
      // All at once, not one after the other.
      const [login, shared, comments] = await Promise.all([
        whoAmI(),
        timeline(info),
        info.isPull ? GitHub.codeComments(info, token) : [],
      ]);
      // A copy, since the cached timeline is shared with other features.
      const events = [...shared, ...codeComments(comments, shared)];
      const until = info.updated + SLACK_MS;
      const all = events.map((e) => [e, describe(e, login)]).filter(([, d]) => d && d.time <= until);
      const lastMine = Math.max(0, ...all.filter(([e, d]) => d.who === login && ACTIONS.has(e.event)).map(([, d]) => d.time));
      const items = all.map(([, d]) => d).filter((d) => d.who !== login).sort((a, b) => a.time - b.time);
      return summarizeActivity(items, lastMine, SHOW);
    }

    function rowInfo(row) {
      const info = GitHub.itemOf(row);
      return info && !Number.isNaN(info.updated) ? info : null;
    }

    async function show(info, list) {
      try {
        const { lines, tip } = await whatsNew(info);
        for (const parts of lines) {
          const li = document.createElement("li");
          for (const part of parts) {
            if (typeof part === "string") {
              li.append(part);
            } else {
              const name = document.createElement("strong");
              name.textContent = part.name;
              li.append(name);
            }
          }
          li.title = tip;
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
