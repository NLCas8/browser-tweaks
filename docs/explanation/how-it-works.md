# How it works

Browser Tweaks is a set of small, separate tweaks. Each one changes one
thing on a GitHub page, and each can be turned off on its own.

## Features and the core

Each tweak is a "feature" file in [src/features/](../../src/features/)
that registers itself with [src/core.js](../../src/core.js).
[src/main.js](../../src/main.js) runs the ones that are turned on and
match the page. The options page lists the same files, so a new feature
shows up there without extra work.

GitHub swaps content without full page loads. So features do not run once
and stop: they watch the page for changes and apply themselves again to
new content.

## Pressing GitHub's own buttons

The notification tweaks never change your notifications through an API.
Marking as read or done is done by ticking rows and pressing GitHub's own
buttons on the page. That way the token can stay read-only, and GitHub
stays the one place that changes anything. While a tweak does this, it
hides GitHub's bar for a moment, so the page does not flicker, and it never
touches rows you ticked yourself.

The shared parts for this, and for API calls (at most eight at once, each
answer fetched once per page), are in [src/github.js](../../src/github.js).

## Why "since your last action"

GitHub's API does not accept fine-grained tokens for the notifications
list, so the time you last read a notification is unknown. "What's new"
and the status label therefore count from your own last action on it (a
comment, review or other event), which the timeline does show.

## The page script

One script, [src/page/github-focus-guard.js](../../src/page/github-focus-guard.js),
runs in the page's own context instead of the extension's. It stops GitHub
from scrolling to a file each time "Open the rich diff by default" switches
that file to the rich view.

## When GitHub changes

The tweaks depend on GitHub's HTML, which GitHub can change at any time.
When that happens a tweak stops working, but it should not break the page.
The comment at the top of each feature file says which parts of the page
it depends on, so it is clear what to update.
