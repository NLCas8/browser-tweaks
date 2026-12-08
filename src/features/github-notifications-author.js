// GitHub: author column on the notifications page.
//
// GitHub shows one stack of avatars per notification, with the author mixed
// in with everyone else. This adds the author of the pull request or issue
// as its own column, right of the status label and left of GitHub's avatars,
// and hides the author's avatar in GitHub's stack, so the stack shows only
// the other people.
//
// The author comes from the pull request or issue itself (GitHub.details),
// which the status label reads too, so it costs no extra API call. The cell
// is added at once, empty and with a fixed width, so the row does not jump
// when the avatar arrives.
//
// Markup: GitHub's right column (time, avatars, reason) is the
// ".flex-md-row-reverse" element of the row. It is laid out right to left,
// so the cell goes after ".AvatarStack" in the page to show left of it. In
// the stack, each avatar is an "img.avatar" with alt "@login", in a link to
// the person's profile.

Tweaks.register({
  id: "github-notifications-author",
  name: "Author column",
  section: "github-notifications",
  description:
    "Shows the author of each pull request or issue as its own column, and leaves the author out of GitHub's avatars next to it. Needs the GitHub token, saved below.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  async run() {
    const token = await GitHub.token();
    if (!token) return;

    Tweaks.addStyle(`
      .tweaks-author {
        flex: 0 0 44px; width: 44px; height: 20px;
        display: flex; align-items: center; justify-content: center;
      }
      .tweaks-author img { width: 20px; height: 20px; border-radius: 50%; display: block; }
      .tweaks-author-in-stack { display: none !important; }
      /* GitHub overlaps the avatars, so with the author taken out one can
         hide another. Side by side instead, room for three. */
      .notifications-list-item .AvatarStack { width: 80px !important; min-width: 80px; overflow: hidden; }
      .notifications-list-item .AvatarStack-body { position: static !important; justify-content: flex-start; gap: 2px; }
      .notifications-list-item .AvatarStack-body > .avatar { margin-left: 0 !important; }
    `);

    // The author's avatar in GitHub's stack: its img alt is "@login", or its
    // link goes to the profile. Returns the part to hide: the link or span
    // around the img, or the img itself.
    function inStack(stack, login) {
      const lower = login.toLowerCase();
      const profile = (a) => {
        try {
          return new URL(a.href, location.href).pathname.replace(/\/$/, "").toLowerCase() === `/${lower}`;
        } catch {
          return false;
        }
      };
      const found = [];
      for (const img of stack.querySelectorAll("img")) {
        if ((img.getAttribute("alt") ?? "").toLowerCase() === `@${lower}`) found.push(img);
      }
      for (const a of stack.querySelectorAll("a[href]")) if (profile(a)) found.push(a);
      // Hide the outermost part inside the stack's body, so no empty link is left.
      return found.map((el) => {
        let part = el;
        while (part.parentElement && part.parentElement !== stack && !part.parentElement.matches(".AvatarStack-body")) {
          part = part.parentElement;
        }
        return part;
      });
    }

    async function show(info, cell, stack) {
      try {
        const details = await GitHub.details(info, token);
        const login = details.user?.login;
        if (!login || !cell.isConnected) return;
        const link = document.createElement("a");
        link.href = `https://github.com/${encodeURIComponent(login)}`;
        const img = document.createElement("img");
        img.alt = img.title = `@${login}, author`;
        img.width = img.height = 20;
        const src = details.user.avatar_url;
        if (typeof src === "string" && src.startsWith("https://")) {
          const url = new URL(src);
          url.searchParams.set("s", "40"); // twice the size, for sharp screens
          img.src = url.href;
        }
        link.append(img);
        cell.replaceChildren(link);
        if (stack) for (const part of inStack(stack, login)) part.classList.add("tweaks-author-in-stack");
      } catch {
        // Leave the cell empty. "What's new" shows the error under the row.
      }
    }

    Tweaks.onDomChange(() => {
      for (const box of GitHub.rowBoxes()) {
        const row = GitHub.rowOf(box);
        const info = row && GitHub.itemOf(row);
        const right = row?.querySelector(".flex-md-row-reverse");
        if (!info || Number.isNaN(info.updated) || !right) continue;
        // Once per row and update time, so a newer update loads again.
        const key = `${info.repo}#${info.num}@${info.updated}`;
        if (row.dataset.tweaksAuthor === key) continue;
        row.dataset.tweaksAuthor = key;
        const stack = right.querySelector(".AvatarStack");
        for (const el of right.querySelectorAll(".tweaks-author-in-stack")) el.classList.remove("tweaks-author-in-stack");
        let cell = right.querySelector(".tweaks-author");
        if (!cell) {
          cell = document.createElement("span");
          cell.className = "tweaks-author";
          // Right to left: after the avatars, or after the time when there are none.
          let anchor = stack ?? right.querySelector("p.note");
          while (anchor && anchor.parentElement !== right) anchor = anchor.parentElement;
          if (anchor) anchor.after(cell);
          else right.prepend(cell);
        }
        cell.replaceChildren();
        show(info, cell, stack);
      }
    });
  },
});
