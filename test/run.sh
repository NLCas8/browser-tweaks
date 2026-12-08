#!/bin/sh
# Runs test/test.html in headless Chrome and prints the results.
# Exits with 1 if any test failed or the page did not finish.
set -eu

chrome="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
page="file://$(cd "$(dirname "$0")" && pwd)/test.html"

# --no-sandbox lets it run as root on Linux (containers, CI); it only opens a local page.
# The virtual time budget lets timers run without waiting in real time, so
# the retry tests take seconds of page time but finish at once.
out=$("$chrome" --headless --no-sandbox --disable-gpu --virtual-time-budget=180000 --window-size=1280,800 \
  --dump-dom "$page" 2>/dev/null)

results=$(printf '%s\n' "$out" |
  sed -n '/<pre id="results">/,/<\/pre>/p' |
  sed -e 's/<[^>]*>//g' -e 's/&lt;/</g' -e 's/&gt;/>/g' -e 's/&amp;/\&/g' |
  grep -v '^$' || true)
printf '%s\n' "$results"

# Only the results block counts, so text in a test's markup cannot pass it.
printf '%s\n' "$results" | grep -q '^ALL PASSED'
