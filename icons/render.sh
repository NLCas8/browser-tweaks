#!/bin/sh
# Draws icon-16/32/48/128.png from logo.svg. Run it after changing logo.svg.
# Headless Chrome draws the SVG on a canvas at each size (screenshots are not
# reliable at tiny window sizes) and prints the PNGs as base64 text.
set -eu
cd "$(dirname "$0")"
chrome="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
[ -x "$chrome" ] || { echo "Chrome not found at $chrome (set CHROME)" >&2; exit 1; }

cat > _render.html <<'HTML'
<pre id="out"></pre>
<script>
(async () => {
  const img = new Image();
  img.src = "logo.svg";
  await img.decode();
  let text = "";
  for (const n of [16, 32, 48, 128]) {
    const c = document.createElement("canvas");
    c.width = c.height = n;
    c.getContext("2d").drawImage(img, 0, 0, n, n);
    text += `${n} ${c.toDataURL("image/png").split(",")[1]}\n`;
  }
  document.getElementById("out").textContent = text;
})();
</script>
HTML
trap 'rm -f _render.html' EXIT

written=$("$chrome" --headless --no-sandbox --disable-gpu --allow-file-access-from-files \
  --virtual-time-budget=5000 --dump-dom "file://$PWD/_render.html" 2>/dev/null |
  sed -e 's/.*<pre id="out">//' -e 's/<\/pre>.*//' |
  while read -r n b64; do
    case "$n" in
      (16|32|48|128) printf '%s' "$b64" | base64 -d > "icon-$n.png" && echo "icon-$n.png" ;;
    esac
  done)
printf '%s\n' "$written"

# A pipeline hides failures, so check the result instead.
if [ "$(printf '%s\n' "$written" | grep -c png)" -ne 4 ]; then
  echo "Expected 4 PNG files. Only the files listed above (if any) were redrawn." >&2
  exit 1
fi
