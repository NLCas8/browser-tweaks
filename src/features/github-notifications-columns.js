// GitHub: column headings on the notifications page.
//
// Adds one row of headings above the notifications list: Notification,
// What's new, Status, Author, People and Updated. Each heading is placed over its
// column by measuring the first row that has that column, so it follows
// GitHub's layout and the other tweaks (a heading whose column is on no row,
// such as "What's new" without a token, is left out). It is measured again
// when the page, the window size or a column's width changes. On narrow
// screens, where GitHub stacks the parts of a row, the headings are hidden.
//
// Markup: a row is "li.notifications-list-item". In it, the title link is
// "a.notification-list-item-link", and the right column (time, avatars,
// reason) is ".flex-md-row-reverse", with the avatars in ".AvatarStack".
// The "Author column" tweak adds ".tweaks-author" left of the avatars.
// The headings go right before the first ".js-notifications-group" box.

Tweaks.register({
  id: "github-notifications-columns",
  name: "Column headings",
  section: "github-notifications",
  description: "Adds headings above the notifications list: Notification, What's new, Status, Author, People and Updated.",
  matches: (url) => url.hostname === "github.com",
  defaultOn: true,
  run() {
    Tweaks.addStyle(`
      .tweaks-notif-columns {
        position: relative; height: 20px; margin-top: 12px;
        font-size: 12px; font-weight: 600; color: var(--fgColor-muted, #8b949e);
      }
      .tweaks-notif-columns > span { position: absolute; top: 0; white-space: nowrap; }
      .tweaks-notif-columns > span[hidden] { display: none; }
      @media (max-width: 767px) { .tweaks-notif-columns { display: none; } }
    `);

    // Each heading: where its column is in a row, and which edge to line up
    // with. GitHub's time is right aligned, the status label sits right
    // against the author (or the avatars, without the author column), and
    // the author and the avatars are lined up by their middle.
    const author = (row) => row.querySelector(".flex-md-row-reverse .tweaks-author");
    const avatars = (row) => row.querySelector(".flex-md-row-reverse .AvatarStack");
    const COLUMNS = [
      { text: "Notification", find: (row) => row.querySelector("a.notification-list-item-link"), align: "left" },
      { text: "What's new", find: (row) => row.querySelector(".tweaks-activity"), align: "left" },
      { text: "Status", find: (row) => author(row) ?? avatars(row), align: "before" },
      { text: "Author", find: author, align: "center" },
      { text: "People", find: avatars, align: "center" },
      { text: "Updated", find: (row) => row.querySelector(".flex-md-row-reverse"), align: "right" },
    ];

    function build() {
      const header = document.createElement("div");
      header.className = "tweaks-notif-columns";
      header.setAttribute("aria-hidden", "true"); // GitHub's rows already say what each part is
      for (const c of COLUMNS) {
        const span = document.createElement("span");
        span.textContent = c.text;
        header.append(span);
      }
      return header;
    }

    function place() {
      const group = document.querySelector(".js-notifications-group");
      const rows = [...document.querySelectorAll(".js-notifications-group li.notifications-list-item")];
      if (!group || !rows.length) return;
      let header = document.querySelector(".tweaks-notif-columns");
      if (header?.nextElementSibling !== group) {
        header ??= build();
        group.before(header);
      }
      const inUse = [header];
      const base = header.getBoundingClientRect();
      if (!base.width) return watchOnly(inUse); // hidden on narrow screens
      COLUMNS.forEach((c, i) => {
        const span = header.children[i];
        // The first row that has this column, since not every row has
        // avatars or a "What's new" list.
        const el = rows.map((row) => c.find(row)).find((e) => e?.getBoundingClientRect().width);
        inUse.push(el);
        const box = el?.getBoundingClientRect();
        span.hidden = !box?.width;
        if (span.hidden) return;
        const left = box.left - base.left;
        const right = base.right - box.right;
        span.style.left = span.style.right = span.style.transform = "";
        if (c.align === "left") span.style.left = `${left}px`;
        if (c.align === "right") span.style.right = `${right}px`;
        if (c.align === "before") span.style.right = `${base.right - box.left}px`;
        if (c.align === "center") {
          span.style.left = `${left + box.width / 2}px`;
          span.style.transform = "translateX(-50%)";
        }
      });
      // The headings on the right sit close together. When one would touch
      // the next (a narrow avatar stack, for example), it moves left, so
      // there is always GAP pixels between them.
      const GAP = 8;
      const onRight = [...header.children].slice(2).filter((s) => !s.hidden);
      let limit = Infinity;
      for (const span of onRight.reverse()) {
        const box = span.getBoundingClientRect();
        if (box.right > limit - GAP) {
          span.style.left = span.style.transform = "";
          span.style.right = `${base.right - (limit - GAP)}px`;
        }
        limit = Math.min(box.left, limit - GAP - box.width);
      }
      watchOnly(inUse);
    }

    // Column widths also change without elements being added, for example
    // when the status label hides GitHub's reason with a class. So the
    // measured parts are watched for size changes too.
    // Only the parts in use are watched: others are let go, so rows that
    // GitHub removed are not kept. Watching an element reports it once,
    // so parts already watched are not watched again (that would loop).
    let watched = new Set();
    // Placing only moves the headings, which never changes the size of a
    // watched part, so this does not loop.
    const sizes = new ResizeObserver(() => place());
    function watchOnly(els) {
      const now = new Set(els.filter(Boolean));
      for (const el of watched) if (!now.has(el)) sizes.unobserve(el);
      for (const el of now) if (!watched.has(el)) sizes.observe(el);
      watched = now;
    }

    Tweaks.onDomChange(place);
    window.addEventListener("resize", place);
  },
});
