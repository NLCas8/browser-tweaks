// GitHub: your team in the assignee picker.
//
// GitHub's assignee picker searches everyone who can be assigned. In a large
// organization that is everyone in it, and GitHub shows only the first 10
// matches, so the people you work with are often not in the list at all.
// This adds a "Team" row under the picker's search box with the members of
// the repository's team, filtered by what you type. Clicking a name puts
// that exact login in GitHub's search and clicks GitHub's own result for it,
// so GitHub assigns the person as if you had found them yourself. Someone
// who is already assigned is not clicked again (that would unassign them).
// In GitHub's own list, team members are also moved to the top.
//
// The team is made of the teams with access to the repository
// (GET /repos/<repo>/teams), leaving out:
// - teams that can only read (such as a security team that sees every
//   repository), and
// - teams of more than 100 members (such as "everyone"), which say nothing
//   about who works on the repository.
// Loaded when the picker first opens, once per repository while the page is
// open. Needs the GitHub token, with read access to the repository's
// Administration (to list its teams) and the organization's Members (to list
// who is in them). Without that, the picker stays as GitHub shows it.
//
// The order in GitHub's list is changed with CSS only (flex "order"), so
// GitHub's own code, which owns the list, is not disturbed. The arrow keys
// still follow GitHub's order.
//
// Markup (Primer SelectPanel): a role="dialog" labelled "Assign up to 10
// people to this pull request". Its search box is an input in the
// [data-component="FilteredActionList.Header"] element, and each person is
// a role="option" whose label (an element holding just the text) is the
// login. Options sit right in the role="listbox" while you search, and in
// role="group" lists before that.

Tweaks.register({
  id: "github-pulls-assignee-team",
  name: "Your team in the assignee picker",
  section: "github-pulls",
  description:
    "Adds the repository's team under the search box of the assignee picker, so you do not have to search everyone in the organization. Needs the GitHub token, with read access to Administration and Members.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  // The page path. A method so the tests can pretend to be on a pull request.
  pagePath: () => location.pathname,
  // How long to wait for GitHub's search result after a click on a name.
  waitMs: 4000,
  async run() {
    const token = await GitHub.token();
    if (!token) return;
    const self = this;

    Tweaks.addStyle(`
      :is([role="listbox"], [role="group"], ul):has(> [data-tweaks-team]) {
        display: flex !important; flex-direction: column;
      }
      [data-tweaks-team="1"] { order: -1; }
      [data-tweaks-team][aria-selected="true"], [data-tweaks-team][aria-checked="true"] { order: -2; }
      .tweaks-team-picks {
        display: flex; flex-wrap: wrap; align-items: center; gap: 4px;
        padding: 6px 8px; font-size: 12px;
        border-bottom: 1px solid var(--borderColor-muted, #d8dee4);
      }
      .tweaks-team-picks-label { color: var(--fgColor-muted, #59636e); margin-right: 2px; }
      .tweaks-team-pick {
        display: inline-flex; align-items: center; gap: 4px;
        padding: 1px 8px 1px 2px; border-radius: 999px; cursor: pointer;
        font: inherit; color: var(--fgColor-default, #1f2328);
        background: var(--bgColor-neutral-muted, #818b981f);
        border: 1px solid transparent;
      }
      .tweaks-team-pick:hover, .tweaks-team-pick:focus-visible { border-color: var(--borderColor-accent-emphasis, #0969da); }
      .tweaks-team-pick img { width: 16px; height: 16px; border-radius: 50%; }
      .tweaks-team-picks[aria-busy="true"] .tweaks-team-pick { opacity: 0.6; cursor: progress; }
    `);

    // The members of the repository's team, as [{ login, avatar }] sorted by
    // login. Empty when they cannot be read, such as without the permissions.
    function teamOf(repo) {
      return GitHub.cached(`team ${repo}`, async () => {
        const org = repo.split("/")[0];
        // One page only: a repository with more than 100 teams misses the rest.
        const teams = (await GitHub.api(`/repos/${repo}/teams?per_page=100`, token)).data;
        const people = new Map();
        await Promise.all(
          teams.map(async (team) => {
            if (typeof team?.slug !== "string" || team.permission === "pull") return;
            // One team that cannot be read does not take the others down.
            const res = await GitHub.api(`/orgs/${org}/teams/${encodeURIComponent(team.slug)}/members?per_page=100`, token).catch(() => null);
            if (!res || /rel="next"/.test(res.link)) return; // unreadable, or too big to say anything
            for (const m of res.data) {
              if (typeof m?.login !== "string") continue;
              const avatar = typeof m.avatar_url === "string" && m.avatar_url.startsWith("https://") ? m.avatar_url : "";
              people.set(m.login.toLowerCase(), { login: m.login, avatar });
            }
          })
        );
        return [...people.values()].sort((a, b) => a.login.localeCompare(b.login));
      }).catch(() => []);
    }

    // The repository of this page, for a pull request or issue, or null.
    const repoOfPage = () => /^\/([^/]+\/[^/]+)\/(?:pull|issues)\/\d+/.exec(self.pagePath())?.[1] ?? null;

    // Whether an open picker is the assignee picker, from its title or label.
    function isAssigneePicker(el) {
      const label = [el.getAttribute("aria-label") ?? ""];
      for (const id of (el.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean)) {
        label.push(document.getElementById(id)?.textContent ?? "");
      }
      const title = el.querySelector("h1, h2, h3, h4");
      if (title) label.push(title.textContent);
      return label.some((text) => /\bassign/i.test(text));
    }

    // The login of an option: the first element that holds just a login.
    function loginOf(option) {
      for (const el of option.querySelectorAll("*")) {
        if (el.children.length) continue;
        const text = el.textContent.trim();
        if (/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(text)) return text;
      }
      return "";
    }

    // Whether a login matches what is typed: every word of it is in the
    // login, ignoring case, spaces and dashes.
    const squash = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
    function matches(login, typed) {
      const words = typed.split(/\s+/).map(squash).filter(Boolean);
      return words.every((w) => squash(login).includes(w));
    }

    // Types a value in GitHub's search box. React keeps its own copy of the
    // value, so the browser's own setter is used and an input event sent.
    function typeIn(input, value) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }

    // Puts the login in the search box, waits for GitHub's result for it,
    // and clicks it, unless that person is already assigned. One at a time:
    // a second pick would change the search the first one waits for. The
    // row is marked busy, not the button, as the row's buttons are made
    // again when the search box changes.
    let picking = false;
    async function pick(picker, input, login, row) {
      if (picking) return;
      picking = true;
      row.setAttribute("aria-busy", "true");
      typeIn(input, login);
      const until = Date.now() + self.waitMs;
      while (Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        const option = [...picker.querySelectorAll('[role="option"]')].find(
          (o) => loginOf(o).toLowerCase() === login.toLowerCase()
        );
        if (!option) continue;
        if (option.getAttribute("aria-selected") !== "true" && option.getAttribute("aria-checked") !== "true") option.click();
        break;
      }
      row.removeAttribute("aria-busy");
      picking = false;
    }

    // The row of team members under the search box, for what is typed.
    function showPicks(picker, people) {
      const input = picker.querySelector('input[type="text"], input:not([type])');
      const header = input?.closest('[data-component="FilteredActionList.Header"]') ?? input?.parentElement;
      if (!input || !header) return;
      let row = picker.querySelector(".tweaks-team-picks");
      if (!row) {
        row = document.createElement("div");
        row.className = "tweaks-team-picks";
        header.after(row);
      }
      const typed = input.value;
      if (row.dataset.typed === typed) return;
      row.dataset.typed = typed;
      const shown = people.filter((p) => matches(p.login, typed)).slice(0, 12);
      const label = document.createElement("span");
      label.className = "tweaks-team-picks-label";
      label.textContent = shown.length ? "Team:" : "Team: nobody matches";
      const buttons = shown.map((p) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "tweaks-team-pick";
        button.title = `Assign ${p.login}`;
        if (p.avatar) {
          const img = document.createElement("img");
          const url = new URL(p.avatar);
          url.searchParams.set("s", "32");
          img.src = url.href;
          img.alt = "";
          button.append(img);
        }
        button.append(p.login);
        // Keeps the focus in the search box, so the panel stays open.
        button.addEventListener("mousedown", (e) => e.preventDefault());
        button.addEventListener("click", () => pick(picker, input, p.login, row));
        return button;
      });
      row.replaceChildren(label, ...buttons);
    }

    // Moves team members to the top of GitHub's own list.
    function order(picker, logins) {
      for (const option of picker.querySelectorAll('[role="option"]')) {
        const value = logins.has(loginOf(option).toLowerCase()) ? "1" : "0";
        if (option.dataset.tweaksTeam !== value) option.dataset.tweaksTeam = value;
      }
    }

    let team = null; // { repo, people, logins }, once loaded
    let loading = null; // the repository being loaded

    function update() {
      const repo = repoOfPage();
      if (!repo) return;
      const pickers = [...document.querySelectorAll('[role="dialog"]')].filter(isAssigneePicker);
      if (!pickers.length) return;
      // The team is loaded when a picker first opens, not for every page.
      if (team?.repo !== repo) {
        if (loading === repo) return;
        loading = repo;
        teamOf(repo).then((people) => {
          if (loading !== repo) return;
          team = { repo, people, logins: new Set(people.map((p) => p.login.toLowerCase())) };
          loading = null;
          update();
        });
        return;
      }
      if (!team.people.length) return;
      for (const picker of pickers) {
        showPicks(picker, team.people);
        order(picker, team.logins);
      }
    }

    Tweaks.onDomChange(update);
    // Typing changes the search box's value, which is no change of the page.
    document.addEventListener("input", (e) => {
      if (e.target instanceof HTMLInputElement && e.target.closest('[role="dialog"]')) update();
    });
  },
});
