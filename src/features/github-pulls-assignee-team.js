// GitHub: the repository's team first in the assignee picker.
//
// GitHub's assignee picker lists everyone who can be assigned. In a large
// organization that is everyone in it, so the people you work with drown in
// the list. This puts the members of the repository's teams at the top of
// the picker, above a line, with everyone else below it. Nobody is hidden,
// so you can still assign anyone.
//
// The teams are the teams with access to the repository
// (GET /repos/<repo>/teams). A team of more than 100 members is skipped:
// such a team (such as "everyone") says nothing about who works on the
// repository. Loaded when the picker first opens, once per repository while
// the page is open. Needs the GitHub token, with read access to the
// repository's Administration (to list its teams) and the organization's
// Members (to list who is in them).
// Without that, the picker stays as GitHub shows it.
//
// The order is changed with CSS only (flex "order"), so GitHub's own code,
// which owns the list, is not disturbed. Moving with the arrow keys still
// follows GitHub's order.
//
// Markup: GitHub has had two pickers, and this looks for either.
// - Classic: a details menu with the title "Assign up to 10 people ...",
//   each person a .select-menu-item.
// - React: a dialog (Primer SelectPanel) whose title says "Assign", each
//   person an element with role="option" or role="menuitemcheckbox".
// A person is matched by the alt "@login" of the avatar, or by an element
// whose whole text is the login.

Tweaks.register({
  id: "github-pulls-assignee-team",
  name: "Team first in the assignee picker",
  section: "github-pulls",
  description:
    "Puts the members of the repository's teams at the top of the assignee picker, so you do not have to search everyone in the organization. Needs the GitHub token, with read access to Administration and Members.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  // The page path. A method so the tests can pretend to be on a pull request.
  pagePath: () => location.pathname,
  async run() {
    const token = await GitHub.token();
    if (!token) return;
    const self = this;

    Tweaks.addStyle(`
      :is([role="listbox"], [role="menu"], ul, .select-menu-list):has(> [data-tweaks-team]) {
        display: flex !important; flex-direction: column;
      }
      [data-tweaks-team="1"] { order: -1; }
      [data-tweaks-team][aria-checked="true"], [data-tweaks-team][aria-selected="true"] { order: -2; }
      [data-tweaks-team-first-other] { border-top: 1px solid var(--borderColor-default, #d0d7de); }
    `);

    // The logins (lower case) in the repository's teams. An empty set when
    // they cannot be read, such as without the permissions.
    function teamOf(repo) {
      return GitHub.cached(`team ${repo}`, async () => {
        const org = repo.split("/")[0];
        // One page only: a repository with more than 100 teams misses the rest.
        const teams = (await GitHub.api(`/repos/${repo}/teams?per_page=100`, token)).data;
        const logins = new Set();
        await Promise.all(
          teams.map(async (team) => {
            if (typeof team?.slug !== "string") return;
            const res = await GitHub.api(`/orgs/${org}/teams/${encodeURIComponent(team.slug)}/members?per_page=100`, token);
            if (/rel="next"/.test(res.link)) return; // too big to say anything
            for (const m of res.data) if (m?.login) logins.add(m.login.toLowerCase());
          })
        );
        return logins;
      }).catch(() => new Set());
    }

    // The repository of this page, for a pull request or issue, or null.
    const repoOfPage = () => /^\/([^/]+\/[^/]+)\/(?:pull|issues)\/\d+/.exec(self.pagePath())?.[1] ?? null;

    // Whether an open picker is the assignee picker, from its title or label.
    function isAssigneePicker(el) {
      const label = [el.id, el.getAttribute("aria-label") ?? "", el.dataset.testid ?? ""];
      for (const id of (el.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean)) {
        label.push(document.getElementById(id)?.textContent ?? "");
      }
      const title = el.querySelector("h1, h2, h3, h4, .select-menu-title, [id$='title'], [class*='Title']");
      if (title) label.push(title.textContent);
      return label.some((text) => /assign/i.test(text));
    }

    // Whether an option is one of the logins: its avatar's alt is "@login",
    // or one of its elements holds just the login.
    function inTeam(option, logins) {
      for (const img of option.querySelectorAll("img[alt]")) {
        if (logins.has(img.alt.replace(/^@/, "").trim().toLowerCase())) return true;
      }
      for (const el of option.querySelectorAll("*")) {
        if (el.children.length) continue;
        const text = el.textContent.trim().replace(/^@/, "").toLowerCase();
        if (text && logins.has(text)) return true;
      }
      return false;
    }

    const OPTION = '[role="option"], [role="menuitemcheckbox"], [role="menuitemradio"], .select-menu-item';
    const PICKER = 'details[open], [role="dialog"], [data-testid*="assignee" i]';

    let team = null; // { repo, logins }, once loaded
    let loading = null; // the repository being loaded

    function mark() {
      const repo = repoOfPage();
      if (!repo) return;
      const pickers = [...document.querySelectorAll(PICKER)].filter(isAssigneePicker);
      if (!pickers.length) return;
      // The teams are loaded when a picker first opens, not for every page.
      if (team?.repo !== repo) {
        if (loading === repo) return;
        loading = repo;
        teamOf(repo).then((logins) => {
          if (loading !== repo) return;
          team = { repo, logins };
          loading = null;
          mark();
        });
        return;
      }
      if (!team.logins.size) return;
      for (const picker of pickers) {
        let anyTeam = false;
        let firstOther = null;
        for (const option of picker.querySelectorAll(OPTION)) {
          const value = inTeam(option, team.logins) ? "1" : "0";
          if (option.dataset.tweaksTeam !== value) option.dataset.tweaksTeam = value;
          // People already assigned stay on top, so the line goes above the
          // first other person who is not.
          const chosen = option.matches('[aria-checked="true"], [aria-selected="true"]');
          if (value === "1") anyTeam = true;
          else if (!chosen) firstOther ??= option;
          if (option !== firstOther) delete option.dataset.tweaksTeamFirstOther;
        }
        if (firstOther) {
          if (anyTeam) firstOther.dataset.tweaksTeamFirstOther = "";
          else delete firstOther.dataset.tweaksTeamFirstOther;
        }
      }
    }

    Tweaks.onDomChange(mark);
  },
});
