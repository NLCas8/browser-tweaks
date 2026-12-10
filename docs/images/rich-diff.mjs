// Draws the rich diff screenshots: a Markdown file changed in a public pull
// request of this repository, before (GitHub as is, the source diff) and
// after (with the extension's diff tweaks). Only the changed file is in the
// picture, so no names or avatars.
//
// Run: node docs/images/rich-diff.mjs   (Node 22 or newer, and Chrome)
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
// A pull request that changes a row of the feature table in README.md.
const PAGE = process.env.PAGE ?? "https://github.com/NLCas8/browser-tweaks/pull/26/files";
const FILE = process.env.FILE ?? "README.md";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), "tweaks-shot-"));
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--hide-scrollbars", "about:blank"], { stdio: "ignore" });
// Chrome and its temporary profile go away however the script ends: done,
// failed, or stopped with Ctrl+C.
process.on("exit", () => {
  chrome.kill();
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
});
process.on("SIGINT", () => process.exit(130));
let port;
for (let i = 0; i < 100 && !port; i++) {
  await sleep(100);
  const f = join(profile, "DevToolsActivePort");
  if (existsSync(f)) port = readFileSync(f, "utf8").split("\n")[0];
}
if (!port) throw new Error(`Chrome did not start: ${CHROME}`);
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0;
const waiting = new Map();
ws.addEventListener("message", (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && waiting.has(msg.id)) waiting.get(msg.id)(msg), waiting.delete(msg.id);
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const n = ++id;
    waiting.set(n, (msg) => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result.value;

await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 2, mobile: false });
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });

async function open() {
  await send("Page.navigate", { url: PAGE });
  await sleep(6000);
}

// Hovers the first changed block of the rich diff, so the comment "+" shows
// in the picture.
const hoverChangedBlock = `(() => {
  const block = [...document.querySelectorAll(".prose-diff .markdown-body > :is(ins, del, .changed)")]
    .find((b) => b.getClientRects().length);
  block?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
})()`;

// The changed file's box, as a clip for the screenshot. before runs in the
// page after scrolling and just before the picture is taken.
async function shoot(name, before = "") {
  const rect = await evaluate(`(() => {
    const file = [...document.querySelectorAll(".file, [data-file-path], copilot-diff-entry")]
      .find((f) => (f.getAttribute("data-tagsearch-path") ?? f.getAttribute("data-file-path") ?? f.textContent).includes(${JSON.stringify(FILE)}));
    if (!file) return null;
    // Sticky headers would be drawn over the file in a tall screenshot.
    for (const el of document.querySelectorAll("*")) {
      if (["sticky", "fixed"].includes(getComputedStyle(el).position)) el.style.setProperty("position", "static", "important");
    }
    file.scrollIntoView();
    const r = file.getBoundingClientRect();
    return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: Math.min(r.height, 1000) };
  })()`);
  if (!rect) throw new Error(`no file ${FILE} on the page`);
  if (before) await evaluate(before);
  const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { ...rect, scale: 1 } });
  writeFileSync(join(HERE, `${name}.png`), Buffer.from(data, "base64"));
  console.log(`wrote docs/images/${name}.png`);
}

try {
  await open();
  await shoot("rich-diff-before");

  // The extension's diff tweaks, loaded into the page as Chrome would.
  await open();
  const files = ["test/chrome-stub.js", "src/core.js", "src/github.js", "src/rich-diff.js", "src/page/github-focus-guard.js",
    "src/features/github-rich-diff.js", "src/features/github-collapse-unchanged.js",
    "src/features/github-rich-diff-contrast.js", "src/features/github-rich-diff-tables.js",
    "src/features/github-rich-diff-comment.js", "src/main.js"];
  await evaluate(files.map((f) => readFileSync(join(ROOT, f), "utf8")).join("\n;\n"));
  await sleep(8000);
  await shoot("rich-diff-after", hoverChangedBlock);
} finally {
  ws.close();
}
process.exit(0);
