#!/usr/bin/env python3
"""Draws the README screenshots of the notifications page.

It builds a copy of GitHub's notifications page with made-up people,
repositories and titles (no real data), styled with GitHub's own CSS, and
takes two screenshots with headless Chrome: before (GitHub as is) and after
(with the extension's notification tweaks, fed by a fake GitHub API).

Run: python3 docs/images/make.py
Needs Chrome (set CHROME to point elsewhere) and internet access for
GitHub's CSS. GitHub renames its CSS files now and then; when the
screenshots look unstyled, copy the new names from a notifications page
(the <link rel="stylesheet"> tags) into CSS below.
"""
import json, os, subprocess, pathlib

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
CSS = [
    "dark-534def0b30583f22.css",
    "primer-primitives-7b6f781f48ff31c6.css",
    "primer-tailwind-compatible-22eef556076c93ee.css",
    "global-007b689e12d361d7.css",
    "github-3fa7bbc9c92d8416.css",
    "notifications-5b97a717032c8e18.css",
]

def load_icons():
    import tempfile, urllib.request
    cache = pathlib.Path(tempfile.gettempdir()) / "octicons.json"
    if not cache.exists():
        urllib.request.urlretrieve("https://unpkg.com/@primer/octicons/build/data.json", cache)
    return json.load(open(cache))

ICONS = load_icons()

def icon(name, cls):
    path = ICONS[name]["heights"]["16"]["path"]
    return f'<svg class="octicon octicon-{name} {cls}" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">{path}</svg>'

LOGINS = ["ann", "bob", "kim", "lee", "me", "raj"]

def avatar(login):
    """A GitHub-style default avatar (an identicon): a 5 by 5 pattern,
    mirrored, in one color per person."""
    import base64, colorsys, hashlib
    h = hashlib.sha256(login.encode()).digest()
    hue = {"ann": 280, "bob": 205, "kim": 25, "lee": 140, "me": 330, "raj": 0}.get(login, h[0] * 360 / 255)
    r, g, b = colorsys.hls_to_rgb(hue / 360, 0.6, 0.55)
    color = f"#{int(r * 255):02x}{int(g * 255):02x}{int(b * 255):02x}"
    cells = []
    for col in range(3):
        for row in range(5):
            if (h[3 + col * 5 + row] % 2) == 0:
                for c in {col, 4 - col}:
                    cells.append(f'<rect x="{35 + c * 70}" y="{35 + row * 70}" width="70" height="70" fill="{color}"/>')
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420"><rect width="420" height="420" fill="#f0f0f0"/>{"".join(cells)}</svg>'
    return "data:image/svg+xml;base64," + base64.b64encode(svg.encode()).decode()

# The rows: (number, kind, state icon, title, reason, unread, minutes ago, people)
GROUPS = [
    ("acme/web-app", [
        (142, "pull", ("git-pull-request", "color-fg-open"), "Add a dark mode toggle to settings", "review requested", True, 20, ["ann", "bob", "kim"]),
        (139, "pull", ("git-pull-request", "color-fg-open"), "Fix the login redirect loop", "author", False, 55, ["kim", "bob", "me"]),
        (88, "issues", ("issue-opened", "open"), "Search results ignore the date filter", "mention", True, 90, ["lee", "me"]),
        (131, "pull", ("git-merge", "color-fg-done"), "Update the onboarding copy", "subscribed", False, 180, ["ann", "raj"]),
    ]),
    ("acme/api", [
        (57, "pull", ("git-pull-request", "color-fg-open"), "Add rate limiting to public endpoints", "review requested", True, 35, ["raj", "bob", "kim", "ann"]),
        (54, "pull", ("git-pull-request-closed", "color-fg-closed"), "Refactor the billing service", "comment", False, 300, ["kim", "me"]),
    ]),
]

def ago(minutes):
    import datetime
    t = datetime.datetime(2026, 12, 8, 12, 0, tzinfo=datetime.timezone.utc) - datetime.timedelta(minutes=minutes)
    return t.strftime("%Y-%m-%dT%H:%M:%SZ")

def human(minutes):
    return f"{minutes} minutes ago" if minutes < 60 else f"{minutes // 60} hour{'s' if minutes >= 120 else ''} ago"

def row(repo, r):
    num, kind, (ic, iccls), title, reason, unread, minutes, people = r
    stack = {2: "AvatarStack--two", 3: "AvatarStack--three-plus"}.get(min(len(people), 3), "")
    avatars = "".join(f'<a class="avatar avatar-user"><img class="avatar-user" width="24" height="24" alt="@{p}" src="{avatar(p)}"></a>' for p in people)
    forms = "".join(f'<form action="/notifications/beta/{a}" hidden><button type="button"></button></form>' for a in ["archive", "unarchive", "unsubscribe", "subscribe"])
    return f'''<li class="notifications-list-item p-0 pl-2 pb-2 pb-md-0 position-relative border-0 js-notifications-list-item js-navigation-item border-bottom color-border-muted {"notification-unread" if unread else "notification-read"}">
 <div class="d-flex flex-column flex-md-row flex-md-items-center">
  <div class="d-flex flex-row flex-md-1">
   <div class="d-flex flex-column flex-sm-row flex-self-start flex-items-center">
    <div class="notification-list-item-unread-indicator circle d-none d-md-block"></div>
    <label class="p-2 clearfix"><input class="float-left js-notification-bulk-action-check-item" type="checkbox" name="notification_ids[]" value="{repo}#{num}"></label>
   </div>
   <a href="https://github.com/{repo}/{kind}/{num}" class="d-flex flex-items-center flex-auto min-width-0 no-underline py-2 js-navigation-open notification-list-item-link wb-break-word">
    <div class="d-flex flex-column flex-md-row mr-2 flex-self-start flex-items-center"><div class="flex-shrink-0 flex-self-start text-center">{icon(ic, iccls)}</div></div>
    <div class="d-flex flex-column flex-auto">
     <div class="d-flex"><p class="m-0 f6 flex-auto">{repo} <span class="text-normal color-fg-muted">#{num}</span></p></div>
     <p class="m-0 text-normal pr-2 pr-md-0 markdown-title">{title}</p>
    </div>
    <div class="d-md-flex d-none flex-items-center min-width-0 tmp-pl-3 flex-shrink-0"></div>
   </a>
  </div>
  <div class="d-flex flex-row flex-md-row-reverse">
   <p class="note m-0 d-md-block d-none color-fg-muted text-right tmp-pr-3 flex-shrink-0 notification-list-item-hide-on-hover" style="width: 140px"><relative-time datetime="{ago(minutes)}" class="no-wrap">{human(minutes)}</relative-time></p>
   <div class="AvatarStack {stack} AvatarStack--right mr-0 clearfix d-inline-block"><div class="AvatarStack-body">{avatars}</div></div>
   <span class="f6 flex-self-center ml-2 pl-2 tmp-pr-3 flex-shrink-0">{reason}</span>
  </div>
 </div>{forms}
</li>'''

def page(after):
    groups = "".join(f'''<div class="Box tmp-mt-3 js-notifications-group">
 <div class="Box-header d-flex flex-wrap flex-items-center gap-2 p-2 tmp-pl-3"><h3 class="flex-auto min-width-0 wb-break-word m-0 f6"><a class="Link--primary no-underline">{repo}</a></h3></div>
 <div class="Box-body p-0"><ul class="list-style-none color-bg-subtle">{"".join(row(repo, r) for r in rows)}</ul></div>
</div>''' for repo, rows in GROUPS)
    css = "".join(f'<link rel="stylesheet" href="https://github.githubassets.com/assets/{c}">' for c in CSS)
    scripts = ""
    if after:
        files = ["test/chrome-stub.js", "src/core.js", "src/github.js"] + [f"src/features/{f}" for f in [
            "github-notifications-search.js", "github-notifications-activity.js", "github-notifications-status.js",
            "github-notifications-author.js", "github-notifications-columns.js", "github-notifications-priority-sort.js",
            "github-notifications-hotkeys.js"]]
        avatars = {p: avatar(p) for p in LOGINS}
        scripts = f'<script>window.DEMO_AVATARS = {json.dumps(avatars)};</script>'
        scripts += "".join(f'<script src="{ROOT / f}"></script>' for f in files)
        scripts += f'<script src="{HERE / "fake-api.js"}"></script>'
    return f'''<!doctype html>
<html lang="en" data-color-mode="dark" data-light-theme="light" data-dark-theme="dark">
<head><meta charset="utf-8">{css}</head>
<body class="logged-in env-production page-responsive notifications-v2" style="background: var(--bgColor-default)">
<div class="application-main"><main class="d-flex flex-column flex-auto">
<div class="d-flex flex-column flex-md-row p-3 width-full js-notifications-container">
<div class="col-12">
<div class="flex-auto pl-0 js-check-all-container min-width-0 pt-0">
<div>
 <input type="text" id="notifications-search-input" class="form-control width-full mb-3" placeholder="Search notifications">
 <div class="Box mx-0 mt-0 border-0"><div class="Box-header d-flex flex-items-center py-2 tmp-pl-3 rounded-2">
  <label class="h6 pl-0 tmp-pl-md-4"><input class="mr-1 js-notifications-mark-all-prompt" type="checkbox" data-check-all> <span class="js-select-all-text">Select all</span></label>
 </div></div>
 <div class="js-navigation-container js-active-navigation-container">{groups}</div>
</div></div></div></div></main></div>
{scripts}
</body></html>'''

def shoot(name, after):
    html = HERE / f".{name}.html"
    html.write_text(page(after))
    out = HERE / f"{name}.png"
    subprocess.run([CHROME, "--headless", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2",
                    "--allow-file-access-from-files", "--virtual-time-budget=8000", "--window-size=1280,560",
                    f"--screenshot={out}", f"file://{html}"], check=True, stderr=subprocess.DEVNULL)
    html.unlink()
    print("wrote", out.relative_to(ROOT))

if __name__ == "__main__":
    shoot("notifications-before", False)
    shoot("notifications-after", True)
