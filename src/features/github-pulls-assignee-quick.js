// GitHub: quick picks in the assignee picker.
//
// GitHub's assignee picker searches everyone who can be assigned. In a large
// organization that is everyone in it, and GitHub shows only the first 10
// matches, so the person you want is often not in the list. Most of the time
// it is one of a few people, so this adds a row of them under the picker's
// search box:
// - Author and Me: a swap. Clicking the author assigns them and unassigns
//   you, if you were assigned, and the other way around. This is the usual
//   hand over: you review and the pull request goes back to its author, or
//   the author hands it to you.
// - Recent: the three people who most recently worked here: first who
//   committed to this pull request, then the authors of the most recently
//   merged pull requests of the repository. Bots, you and the author are
//   left out.
// The row follows what you type in the search box. A click puts the login in
// GitHub's search and clicks GitHub's own result, so GitHub does the
// assigning as if you had found the person yourself. Someone already
// assigned is not clicked again (that would unassign them). Afterwards the
// search box is emptied again, so the list shows who is assigned.
//
// The people are loaded when the picker first opens, once per pull request
// or issue while the page is open: the item itself (for its author), your
// login, the commits of the pull request, and the last 50 closed pull
// requests of the repository. Needs the GitHub token (the same read access
// to pull requests as the other tweaks). Without it, the picker stays as
// GitHub shows it.
//
// Markup (Primer SelectPanel): a role="dialog" labelled "Assign up to 10
// people to this pull request". Its search box is an input in the
// [data-component="FilteredActionList.Header"] element, and each person is
// a role="option" whose label (an element holding just the text) is the
// login. aria-selected="true" marks who is assigned.

Tweaks.register({
  id: "github-pulls-assignee-quick",
  name: "Quick picks in the assignee picker",
  section: "github-pulls",
  description:
    "Adds the author, you, and the three people who most recently committed under the search box of the assignee picker. Author and you swap with one click. Needs the GitHub token.",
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
      .tweaks-quick-picks {
        display: flex; flex-wrap: wrap; align-items: center; gap: 4px;
        padding: 6px 8px; font-size: 12px;
        border-bottom: 1px solid var(--borderColor-muted, #d8dee4);
      }
      .tweaks-quick-picks:empty { display: none; }
      .tweaks-quick-label { color: var(--fgColor-muted, #59636e); margin: 0 2px 0 4px; }
      .tweaks-quick-label:first-child { margin-left: 0; }
      .tweaks-quick-pick {
        display: inline-flex; align-items: center; gap: 4px;
        padding: 1px 8px 1px 2px; border-radius: 999px; cursor: pointer;
        font: inherit; color: var(--fgColor-default, #1f2328);
        background: var(--bgColor-neutral-muted, #818b981f);
        border: 1px solid transparent;
      }
      .tweaks-quick-pick:hover, .tweaks-quick-pick:focus-visible { border-color: var(--borderColor-accent-emphasis, #0969da); }
      .tweaks-quick-pick img { width: 16px; height: 16px; border-radius: 50%; }
      .tweaks-quick-picks[aria-busy="true"] .tweaks-quick-pick { opacity: 0.6; cursor: progress; }
    `);

    const isBot = (user) => !user?.login || user.type === "Bot" || /\[bot\]$/i.test(user.login);
    const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

    // The newest commits of a pull request, oldest first. GitHub lists them
    // oldest first, 100 to a page, so with more the last page is read.
    async function lastCommits(repo, num) {
      const first = await GitHub.api(`/repos/${repo}/pulls/${num}/commits?per_page=100`, token);
      const last = /<([^>]+)>;\s*rel="last"/.exec(first.link)?.[1];
      return last ? (await GitHub.api(last, token)).data : first.data;
    }

    // { me, author, recent: [logins] } for a pull request or issue. Each part
    // is "" or [] when it cannot be read.
    function peopleOf({ repo, num, isPull }) {
      return GitHub.cached(`quick ${repo}#${num}`, async () => {
        const quiet = (promise, empty) => promise.catch(() => empty);
        const [me, details, commits, closed] = await Promise.all([
          GitHub.login(token),
          quiet(GitHub.details({ repo, num, isPull, updated: 0 }, token), {}),
          isPull ? quiet(lastCommits(repo, num), []) : [],
          quiet(GitHub.api(`/repos/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=50`, token).then((r) => r.data), []),
        ]);
        const author = isBot(details.user) ? "" : details.user.login;
        // Commits of the pull request come oldest first.
        const committers = [...commits].reverse().map((c) => c?.author);
        const merged = closed
          .filter((p) => p?.merged_at)
          .sort((a, b) => Date.parse(b.merged_at) - Date.parse(a.merged_at))
          .map((p) => p.user);
        const recent = [];
        for (const user of [...committers, ...merged]) {
          if (recent.length === 3) break;
          if (isBot(user) || same(user.login, me) || same(user.login, author)) continue;
          if (!recent.some((login) => same(login, user.login))) recent.push(user.login);
        }
        return { me, author, recent };
      });
    }

    // The pull request or issue of this page, or null.
    function itemOfPage() {
      const m = /^\/([^/]+\/[^/]+)\/(pull|issues)\/(\d+)/.exec(self.pagePath());
      return m ? { repo: m[1], isPull: m[2] === "pull", num: Number(m[3]) } : null;
    }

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

    // GitHub's option for a login, once its search shows it, or null after
    // waiting too long.
    async function optionFor(picker, login) {
      const until = Date.now() + self.waitMs;
      while (Date.now() < until && picker.isConnected) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        const option = [...picker.querySelectorAll('[role="option"]')].find((o) => same(loginOf(o), login));
        if (option) return option;
      }
      return null;
    }

    const isChosen = (option) =>
      option.getAttribute("aria-selected") === "true" || option.getAttribute("aria-checked") === "true";

    // Assigns `add` and, when given, unassigns `remove` if they are assigned,
    // each by searching for the login and clicking GitHub's result. One at
    // a time: a second pick would change the search the first one waits
    // for. The row is marked busy, not the button, as the row's buttons are
    // made again when the search box changes.
    let picking = false;
    async function pick(picker, input, row, add, remove) {
      if (picking) return;
      picking = true;
      row.setAttribute("aria-busy", "true");
      try {
        for (const [login, want] of [[add, true], [remove, false]]) {
          if (!login) continue;
          typeIn(input, login);
          const option = await optionFor(picker, login);
          if (option && isChosen(option) !== want) option.click();
        }
        typeIn(input, "");
      } finally {
        row.removeAttribute("aria-busy");
        picking = false;
      }
    }

    // The row of quick picks under the search box, for what is typed.
    function showPicks(picker, people) {
      const input = picker.querySelector('input[type="text"], input:not([type])');
      const header = input?.closest('[data-component="FilteredActionList.Header"]') ?? input?.parentElement;
      if (!input || !header) return;
      let row = picker.querySelector(".tweaks-quick-picks");
      if (!row) {
        row = document.createElement("div");
        row.className = "tweaks-quick-picks";
        header.after(row);
      }
      const typed = input.value;
      if (row.dataset.typed === typed) return;
      row.dataset.typed = typed;

      const { me, author, recent } = people;
      const groups = [];
      // On your own pull request you are the author: then only "Me".
      if (author && !same(author, me)) {
        groups.push(["Author", [[author, me, `Assign ${author}, and unassign you if you are assigned`]]]);
      }
      if (me) {
        const swap = author && !same(author, me) ? author : "";
        groups.push(["Me", [[me, swap, swap ? `Assign you, and unassign ${swap} if assigned` : "Assign you"]]]);
      }
      if (recent.length) groups.push(["Recent", recent.map((login) => [login, "", `Assign ${login}`])]);

      const parts = [];
      for (const [name, picks] of groups) {
        const shown = picks.filter(([login]) => matches(login, typed));
        if (!shown.length) continue;
        const label = document.createElement("span");
        label.className = "tweaks-quick-label";
        label.textContent = `${name}:`;
        parts.push(label);
        for (const [login, remove, title] of shown) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "tweaks-quick-pick";
          button.title = title;
          const img = document.createElement("img");
          img.src = `https://github.com/${encodeURIComponent(login)}.png?size=32`;
          img.alt = "";
          button.append(img, login);
          // Keeps the focus in the search box, so the panel stays open.
          button.addEventListener("mousedown", (e) => e.preventDefault());
          button.addEventListener("click", () => pick(picker, input, row, login, remove));
          parts.push(button);
        }
      }
      row.replaceChildren(...parts);
    }

    let loaded = null; // { key, people }, once loaded
    let loading = null; // the key being loaded

    function update() {
      const item = itemOfPage();
      if (!item) return;
      const pickers = [...document.querySelectorAll('[role="dialog"]')].filter(isAssigneePicker);
      if (!pickers.length) return;
      // The people are loaded when a picker first opens, not for every page.
      const key = `${item.repo}#${item.num}`;
      if (loaded?.key !== key) {
        if (loading === key) return;
        loading = key;
        peopleOf(item)
          .catch(() => ({ me: "", author: "", recent: [] }))
          .then((people) => {
            if (loading !== key) return;
            loaded = { key, people };
            loading = null;
            update();
          });
        return;
      }
      for (const picker of pickers) showPicks(picker, loaded.people);
    }

    Tweaks.onDomChange(update);
    // Typing changes the search box's value, which is no change of the page.
    document.addEventListener("input", (e) => {
      if (e.target instanceof HTMLInputElement && e.target.closest('[role="dialog"]')) update();
    });
  },
});
