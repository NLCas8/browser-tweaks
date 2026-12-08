// GitHub: status instead of reason.
//
// GitHub shows why you follow a notification ("review requested"), which
// stays the same long after you reviewed. This replaces it with one label
// that says what the notification needs from you now, such as "Re-review
// requested", "New reply to you" or "Waiting on others". GitHub's own reason
// stays in the label's tooltip. When nothing below applies, GitHub's reason
// is left as it is.
//
// The labels, from most to least urgent (the first that applies wins):
//   Merged, Closed                 nothing to do (grey)
//   Review requested               you are a requested reviewer, not reviewed yet (red)
//   Re-review requested            requested again after you reviewed (red)
//   Changes requested              your pull request, no commits since (red)
//   Mentioned you                  an @mention after your last action (red)
//   New reply to you               a comment in a thread you commented in (red)
//   Assigned to you                you did nothing on it since (red)
//   Team review requested          a team of yours is requested, you did not review (amber)
//   Ready to merge                 your pull request, approved, no conflicts (green)
//   Merge conflict                 your pull request (amber)
//   N new commits                  since your last action, not your own pull request (amber)
//   N new comments                 since your last action (amber)
//   Waiting on others              you acted last (grey)
//   Reviewed by alice              your team was asked, someone else reviewed (grey)
//   Draft                          (grey)
//
// ponytail: GitHub's API does not accept fine-grained tokens for the
// notifications list, so the time you last read an item is unknown. "New"
// means since your own last action on it (a comment, review or other event
// you made). Commits carry no GitHub login, so your own commits do not count
// as an action. Only the last two pages of the timeline (200 events) and the
// code comments of the last day before the update are read. Which teams you
// are in is unknown too, so a team review request counts as yours when
// GitHub's reason is "review requested". GitHub works out "mergeable" in the
// background, so it can be unknown for a moment, and then neither "Ready to
// merge" nor "Merge conflict" shows.
//
// Markup: GitHub's right column (avatars, reason, time) is the
// ".flex-md-row-reverse" element of the row; the reason is its "span.f6".

// What a notification needs from you, as { label, kind }, or null when
// nothing applies. kind is "danger", "attention", "success" or "muted".
// Kept outside run() so the tests can call it directly.
function notificationStatus({ me, isPull, details, events, comments = [], reason = "" }) {
  const timeOf = (e) => Date.parse(e.submitted_at ?? e.created_at ?? e.committer?.date ?? "") || 0;
  const actorOf = (e) => e.actor?.login ?? e.user?.login;
  // Only events that answer something count as your action. Tidying up,
  // such as adding a label, does not, or it would hide a mention or reply
  // you have not answered.
  const ACTIONS = new Set([
    "commented", "reviewed", "head_ref_force_pushed", "ready_for_review", "convert_to_draft",
    "review_requested", "reopened", "closed", "merged",
  ]);
  const mine = (e) => actorOf(e) === me && ACTIONS.has(e.event);

  const myTimes = [...events.filter(mine), ...comments.filter((c) => c.user?.login === me)].map(timeOf);
  const lastMine = Math.max(0, ...myTimes);
  const after = (t) => (e) => timeOf(e) > t;
  const count = (n, word) => `${n} new ${word}${n === 1 ? "" : "s"}`;

  // 13: merged or closed.
  if (details.merged || details.merged_at) return { label: "Merged", kind: "muted" };
  if (details.state === "closed") return { label: "Closed", kind: "muted" };

  const isAuthor = details.user?.login === me;
  const myReviews = events.filter((e) => e.event === "reviewed" && actorOf(e) === me);

  // 1 and 2: review requested, or requested again.
  if ((details.requested_reviewers ?? []).some((r) => r.login === me)) {
    return { label: myReviews.length ? "Re-review requested" : "Review requested", kind: "danger" };
  }

  // Team review requests that reached you (used further down).
  const viaTeam = /review requested/i.test(reason);
  const teamAsks = events.filter((e) => e.event === "review_requested" && e.requested_team);
  const stillAsked = new Set((details.requested_teams ?? []).map((t) => t.slug));
  const lastTeamAsk = Math.max(0, ...teamAsks.filter((e) => stillAsked.has(e.requested_team.slug)).map(timeOf));

  // The current verdict of each other reviewer: their last approval,
  // request for changes or dismissal.
  const verdicts = new Map();
  for (const e of events) {
    if (e.event !== "reviewed" || actorOf(e) === me) continue;
    if (["approved", "changes_requested", "dismissed"].includes(e.state)) verdicts.set(actorOf(e), e);
  }
  const lastCommit = Math.max(0, ...events.filter((e) => e.event === "committed").map(timeOf));
  const changes = [...verdicts.values()].filter((e) => e.state === "changes_requested");

  // 3: changes requested on your pull request, and no commits since.
  if (isPull && isAuthor && changes.some((e) => timeOf(e) > lastCommit)) {
    return { label: "Changes requested", kind: "danger" };
  }

  // 4: mentioned after your last action.
  if (events.some((e) => e.event === "mentioned" && actorOf(e) === me && timeOf(e) > lastMine)) {
    return { label: "Mentioned you", kind: "danger" };
  }

  // 5: a reply in a conversation or code thread you commented in.
  const othersComments = events.filter((e) => e.event === "commented" && actorOf(e) !== me);
  const othersCode = comments.filter((c) => c.user?.login !== me);
  const iCommented = events.some((e) => e.event === "commented" && actorOf(e) === me);
  const threadOf = (c) => c.in_reply_to_id ?? c.id;
  const myThreads = new Set(comments.filter((c) => c.user?.login === me).map(threadOf));
  const replies = [
    ...(iCommented ? othersComments.filter(after(lastMine)) : []),
    ...othersCode.filter((c) => myThreads.has(threadOf(c)) && timeOf(c) > lastMine),
  ];
  if (replies.length) {
    return { label: replies.length === 1 ? "New reply to you" : `${replies.length} new replies to you`, kind: "danger" };
  }

  // 6: assigned to you, and you did nothing since.
  if ((details.assignees ?? []).some((a) => a.login === me)) {
    const assigned = Math.max(
      0,
      ...events.filter((e) => e.event === "assigned" && e.assignee?.login === me).map(timeOf)
    );
    if (lastMine <= assigned) return { label: "Assigned to you", kind: "danger" };
  }

  // A team of yours is asked, and you have not reviewed since. Below the
  // red labels, since it is amber.
  if (viaTeam && lastTeamAsk && !myReviews.some((e) => timeOf(e) > lastTeamAsk)) {
    return { label: "Team review requested", kind: "attention" };
  }

  if (isPull && isAuthor) {
    // 7: approved, nobody asks for changes, and no conflicts.
    const approved = [...verdicts.values()].some((e) => e.state === "approved");
    if (approved && !changes.length && !details.draft && details.mergeable === true) {
      return { label: "Ready to merge", kind: "success" };
    }
    // 10: merge conflict.
    if (details.mergeable === false) return { label: "Merge conflict", kind: "attention" };
  }

  // 8 and 9: new commits or comments since your last action. Without any
  // action of yours there is nothing to compare with.
  if (lastMine) {
    const commits = isPull && !isAuthor ? events.filter((e) => e.event === "committed" && timeOf(e) > lastMine) : [];
    if (commits.length) return { label: count(commits.length, "commit"), kind: "attention" };
    const newComments = [...othersComments, ...othersCode].filter(after(lastMine));
    if (newComments.length) return { label: count(newComments.length, "comment"), kind: "attention" };
  }

  // 12: you acted last, and nobody else did anything that counts since.
  // Commits on your own pull request are taken to be yours.
  const COUNTS = new Set(["commented", "reviewed", "committed", "head_ref_force_pushed", "ready_for_review", "reopened"]);
  const byOthers = (e) => (e.event === "committed" ? !isAuthor : actorOf(e) !== me);
  if (lastMine && !events.some((e) => COUNTS.has(e.event) && byOthers(e) && timeOf(e) > lastMine)) {
    return { label: "Waiting on others", kind: "muted" };
  }

  // Your team was asked, and someone else gave the review since.
  const lastAsk = Math.max(0, ...teamAsks.map(timeOf));
  const othersReviews = events.filter((e) => e.event === "reviewed" && actorOf(e) !== me && timeOf(e) > lastAsk);
  if (viaTeam && lastAsk && !myReviews.some((e) => timeOf(e) > lastAsk) && othersReviews.length) {
    return { label: `Reviewed by ${actorOf(othersReviews.at(-1))}`, kind: "muted" };
  }

  // 14: draft.
  if (details.draft) return { label: "Draft", kind: "muted" };
  return null;
}

Tweaks.register({
  id: "github-notifications-status",
  name: "Status instead of reason",
  section: "github-notifications",
  description:
    'Replaces GitHub\'s reason (such as "review requested") with what the notification needs from you now, such as "Re-review requested", "New reply to you" or "Waiting on others". Needs the GitHub token, saved below.',
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  status: notificationStatus,
  async run() {
    const token = await GitHub.token();
    if (!token) return;

    Tweaks.addStyle(`
      .tweaks-status {
        display: inline-block; white-space: nowrap;
        padding: 0 7px; border: 1px solid; border-radius: 2em;
        font-size: 12px; font-weight: 500; line-height: 18px;
        /* GitHub's right column has a fixed width, so every row lines up. */
        max-width: 150px; overflow: hidden; text-overflow: ellipsis;
      }
      .tweaks-status-danger { color: var(--fgColor-danger, #f85149); }
      .tweaks-status-attention { color: var(--fgColor-attention, #d29922); }
      .tweaks-status-success { color: var(--fgColor-success, #3fb950); }
      .tweaks-status-muted { color: var(--fgColor-muted, #8b949e); }
      .tweaks-reason-hidden { display: none !important; }
      @media (min-width: 768px) {
        .notifications-list-item > div > .flex-md-row-reverse { flex: 0 0 430px; width: 430px; min-width: 0; }
      }
    `);

    async function show(info, reason) {
      try {
        const [me, events, details, comments] = await Promise.all([
          GitHub.login(token),
          GitHub.timeline(info, token),
          GitHub.details(info, token),
          info.isPull ? GitHub.codeComments(info, token) : [],
        ]);
        const status =
          me && notificationStatus({ me, isPull: info.isPull, details, events, comments, reason: reason.textContent });
        if (!status || !reason.isConnected) return;
        const label = document.createElement("span");
        label.className = `tweaks-status tweaks-status-${status.kind}`;
        label.textContent = status.label;
        label.title = `GitHub's reason: ${reason.textContent.trim()}`;
        reason.after(label);
        reason.classList.add("tweaks-reason-hidden");
      } catch {
        // Leave GitHub's reason. "What's new" shows the error under the row.
      }
    }

    Tweaks.onDomChange(() => {
      for (const box of GitHub.rowBoxes()) {
        const row = GitHub.rowOf(box);
        const info = row && GitHub.itemOf(row);
        const reason = row?.querySelector(".flex-md-row-reverse > span.f6");
        if (!info || Number.isNaN(info.updated) || !reason) continue;
        // Once per row and update time, so a newer update loads again.
        const key = `${info.repo}#${info.num}@${info.updated}`;
        if (row.dataset.tweaksStatus === key) continue;
        row.dataset.tweaksStatus = key;
        row.querySelector(".tweaks-status")?.remove();
        reason.classList.remove("tweaks-reason-hidden");
        show(info, reason);
      }
    });
  },
});
