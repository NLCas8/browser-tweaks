// Tests for the core, the entry point, the options page, the background
// script, the focus guard and every feature. Each test builds a bit of
// GitHub-like markup in #fixtures and checks what the code did to it.
//
// Not covered: remembering clicks you make yourself on a source or rich
// toggle. The code only trusts real clicks (event.isTrusted), and a script
// cannot make one.

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

function assert(ok, message) {
  if (!ok) throw new Error(message);
}
// Compares plain values. Page elements would all turn into "{}" here, so
// compare those with assert(a === b) instead.
function eq(actual, expected, message) {
  if (actual instanceof Node) throw new Error(`${message}: use assert for elements`);
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${message}\n    expected ${e}\n    got      ${a}`);
}

// Waits long enough for Tweaks.onDomChange to have run (it waits up to 100 ms).
const settle = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

function fixture(html) {
  const el = document.createElement("div");
  el.innerHTML = html;
  document.getElementById("fixtures").append(el);
  return el;
}

const feature = (id) => Tweaks.features.find((f) => f.id === id);

// ---------------------------------------------------------------- core

test("core: every feature is registered with all its fields", () => {
  eq(
    Tweaks.features.map((f) => f.id),
    ["github-rich-diff", "github-collapse-unchanged", "github-rich-diff-contrast", "github-rich-diff-tables", "github-rich-diff-diagrams", "github-rich-diff-comment", "github-rich-diff-threads", "github-pulls-size", "github-pulls-assignee-quick", "github-notifications-search", "github-notifications-activity", "github-notifications-status", "github-notifications-author", "github-notifications-columns", "github-unread-favicon", "github-notifications-priority-sort", "github-notifications-hotkeys", "github-notifications-auto-read", "github-notifications-dependabot-done", "github-notifications-auto-refresh"],
    "feature ids"
  );
  for (const f of Tweaks.features) {
    assert(f.name && f.description, `${f.id} has a name and description`);
    assert(document.querySelector(`ul[data-section="${f.section}"]`), `${f.id} names a known section`);
    assert(typeof f.run === "function", `${f.id} has run()`);
    assert(f.matches(new URL("https://github.com/a/b/pull/1")), `${f.id} matches github.com`);
    assert(!f.matches(new URL("https://example.com/")), `${f.id} skips other sites`);
  }
});

test("core: loadEnabled uses defaults, and saved settings win", async () => {
  stub.saved = {};
  const defaults = await Tweaks.loadEnabled();
  for (const f of Tweaks.features) eq(defaults[f.id], f.defaultOn, `default for ${f.id}`);

  stub.saved = { features: { "github-rich-diff": false } };
  const saved = await Tweaks.loadEnabled();
  eq(saved["github-rich-diff"], false, "saved setting");
  eq(saved["github-rich-diff-tables"], true, "unsaved feature keeps its default");
  stub.saved = {};
});

test("core: onDomChange runs at once, then once per batch of changes", async () => {
  await settle(); // let the options page finish building, or it counts too
  let calls = 0;
  const observer = Tweaks.onDomChange(() => calls++);
  eq(calls, 1, "runs at once");
  const box = fixture("");
  box.append(document.createElement("p"), document.createElement("p"));
  box.append(document.createElement("p"));
  await settle();
  eq(calls, 2, "three changes, one more run");
  observer.disconnect();
});

test("core: addStyle adds a stylesheet", () => {
  const style = Tweaks.addStyle("#nothing { color: red; }");
  assert(style.isConnected && style.textContent.includes("#nothing"), "style in the page");
  style.remove();
});

// ---------------------------------------------------------------- main.js

test("main: runs only enabled features that match, and survives errors", async () => {
  const ran = [];
  const errors = [];
  const consoleError = console.error;
  console.error = (...args) => errors.push(args.join(" "));
  const fakes = [
    { id: "fake-on", defaultOn: true, matches: () => true, run: () => ran.push("on") },
    { id: "fake-off", defaultOn: false, matches: () => true, run: () => ran.push("off") },
    { id: "fake-elsewhere", defaultOn: true, matches: () => false, run: () => ran.push("elsewhere") },
    { id: "fake-broken", defaultOn: true, matches: () => true, run: () => { throw new Error("boom"); } },
    { id: "fake-after", defaultOn: true, matches: () => true, run: () => ran.push("after") },
  ];
  const real = Tweaks.features.splice(0);
  Tweaks.features.push(...fakes);
  try {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "../src/main.js";
      script.onload = resolve;
      script.onerror = reject;
      document.body.append(script);
    });
    await settle(20);
  } finally {
    Tweaks.features.splice(0, Infinity, ...real);
    console.error = consoleError;
  }
  eq(ran, ["on", "after"], "features that ran");
  assert(errors.some((e) => e.includes("fake-broken")), "the error is logged");
});

// ---------------------------------------------------------------- options page

test("options: lists every feature with its setting, and saves changes", async () => {
  await settle(20); // options.js loads the settings first
  const boxes = [...document.querySelectorAll(".features input[type=checkbox]")];
  eq(boxes.map((b) => b.id), Tweaks.features.map((f) => `feature-${f.id}`), "one checkbox per feature");
  eq(boxes.map((b) => b.checked), Tweaks.features.map((f) => f.defaultOn), "checked when on");
  const label = document.querySelector('label[for="feature-github-rich-diff-tables"]');
  assert(label.textContent.includes("cell by cell"), "label shows the name");
  for (const f of Tweaks.features) {
    const list = document.getElementById(`feature-${f.id}`).closest("ul");
    eq(list.dataset.section, f.section, `${f.id} is in its own section`);
  }
  assert(document.getElementById("other").hidden, "no Other section when every feature has one");

  boxes[0].checked = false;
  boxes[0].dispatchEvent(new Event("change"));
  await settle(20);
  eq(stub.setCalls.at(-1).features["github-rich-diff"], false, "saved the change");
  eq(stub.setCalls.at(-1).features["github-rich-diff-tables"], true, "saved the others too");
  assert(document.getElementById("status").textContent.startsWith("Saved"), "status message");
  stub.saved = {};
});

// ---------------------------------------------------------------- background

test("background: clicking the toolbar icon opens the options page", () => {
  eq(stub.clickListeners.length, 1, "one listener");
  stub.clickListeners[0]();
  eq(stub.optionsOpened, 1, "options page opened");
});

// ---------------------------------------------------------------- focus guard

const guardOn = () => Object.hasOwn(HTMLButtonElement.prototype, "focus");

test("focus guard: blocks focus on a toggle the feature just clicked, then steps aside", async () => {
  eq(guardOn(), false, "off before any file is marked");
  const box = fixture(`
    <div class="file">
      <button aria-label="Display the rich diff">rich</button>
      <button aria-label="More options">menu</button>
    </div>
    <div class="file"><button aria-label="Display the source diff">old</button></div>
    <div class="file"><button aria-label="Display the rich diff">plain</button></div>`);
  const [fresh, earlier] = box.querySelectorAll(".file");
  const [rich, menu, old, plain] = box.querySelectorAll("button");
  // Marked the way the rich diff feature does it.
  fresh.dataset.tweaksAutoClick = String(Date.now());
  earlier.dataset.tweaksAutoClick = String(Date.now() - 5500);
  document.dispatchEvent(new CustomEvent("tweaks-auto-click"));
  eq(guardOn(), true, "on at once after the signal");

  document.body.focus();
  rich.focus();
  assert(document.activeElement !== rich, "fresh auto click: no focus");
  menu.focus();
  assert(document.activeElement === menu, "other buttons still take focus");
  old.focus();
  assert(document.activeElement === old, "after 5 seconds focus works again");
  plain.focus();
  assert(document.activeElement === plain, "files that were not clicked are untouched");
  plain.blur();

  await settle(5200);
  eq(guardOn(), false, "off again once the 5 seconds are over");
  rich.focus();
  assert(document.activeElement === rich, "focus works normally again");
  rich.blur();
});

// ---------------------------------------------------------------- rich diff by default

// One file of a pull request in the classic view.
function classicFile(path, { richActive = false, prose = false } = {}) {
  const hash = crypto.randomUUID().replaceAll("-", "");
  return `
    <div id="diff-${hash}" data-tagsearch-path="${path}">
      <div class="BtnGroup">
        <button aria-label="Display the source diff" class="${richActive ? "" : "selected"}">src</button>
        <button aria-label="Display the rich diff" class="${richActive ? "selected" : ""}">rich</button>
      </div>
      ${prose ? '<div class="prose-diff"></div>' : ""}
    </div>`;
}

function countClicks(button) {
  const counter = { n: 0 };
  button.addEventListener("click", () => counter.n++);
  return counter;
}

test("rich diff: switches Markdown files once the click takes effect", async () => {
  feature("github-rich-diff").run();
  const box = fixture(classicFile("docs/README.md"));
  const rich = box.querySelector('[aria-label="Display the rich diff"]');
  const clicks = countClicks(rich);
  let guardDuringClick = null;
  rich.addEventListener("click", () => {
    guardDuringClick = guardOn();
    rich.classList.add("selected");
  });
  await settle(2000); // past one retry pause
  eq(clicks.n, 1, "clicked once");
  eq(guardDuringClick, true, "focus guard already on during the click");
  assert(box.firstElementChild.dataset.tweaksAutoClick, "file marked for the focus guard");
});

test("rich diff: leaves other files and files already showing rich alone", async () => {
  const box = fixture(
    classicFile("config.yml") +
      classicFile("a.md", { richActive: true }) +
      classicFile("b.md", { prose: true })
  );
  const counters = [...box.querySelectorAll('[aria-label="Display the rich diff"]')].map(countClicks);
  await settle(2000);
  eq(counters.map((c) => c.n), [0, 0, 0], "no clicks");
});

test("rich diff: retries a lost click, at most 5 times", async () => {
  const box = fixture(classicFile("lost.md"));
  const clicks = countClicks(box.querySelector('[aria-label="Display the rich diff"]'));
  await settle(12000);
  eq(clicks.n, 5, "clicks");
});

test("rich diff: works in the new view (tooltip names, path in a link)", async () => {
  const box = fixture(`
    <div role="region">
      <a href="#">‎docs/guide.mdx‎</a>
      <ul>
        <li><button aria-labelledby="tip-src">src</button></li>
        <li><button aria-labelledby="tip-rich" aria-pressed="false">rich</button></li>
      </ul>
      <span id="tip-src">Display the source diff</span>
      <span id="tip-rich">Display the rich diff</span>
    </div>`);
  const rich = box.querySelector('[aria-labelledby="tip-rich"]');
  const clicks = countClicks(rich);
  rich.addEventListener("click", () => rich.setAttribute("aria-pressed", "true"));
  await settle(2000);
  eq(clicks.n, 1, "clicked once");
});

test("rich diff: a link to lines keeps that file in source", async () => {
  const hex = async (text) =>
    [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))]
      .map((b) => b.toString(16).padStart(2, "0")).join("");
  const linked = await hex("docs/linked.md");
  const newViewFile = (path) => `
    <div role="region">
      <a href="#">${path}</a>
      <ul>
        <li><button aria-labelledby="tip-src">src</button></li>
        <li><button aria-label="Display the rich diff" aria-pressed="false">rich</button></li>
      </ul>
      <span id="tip-src">Display the source diff</span>
    </div>`;
  location.hash = `diff-${linked}R3-R5`;
  try {
    const box = fixture(
      `<div id="diff-${linked}" data-tagsearch-path="docs/linked.md">
        <div class="BtnGroup">
          <button aria-label="Display the source diff" class="selected">src</button>
          <button aria-label="Display the rich diff">rich</button>
        </div>
      </div>` + newViewFile("docs/linked.md") + newViewFile("docs/other.md")
    );
    const counters = [...box.querySelectorAll('[aria-label="Display the rich diff"]')].map(countClicks);
    await settle(500);
    eq(counters.map((c) => c.n), [0, 0, 1], "only the file the link does not point at is switched");
    location.hash = "";
    await settle(2000);
    eq(counters.map((c) => c.n), [0, 0, 2], "the linked files stay in source when the URL changes");
  } finally {
    location.hash = "";
  }
});

// ---------------------------------------------------------------- collapse unchanged

function richDiff(inner) {
  return `<div class="prose-diff"><article class="markdown-body">${inner}</article></div>`;
}

test("collapse: hides unchanged runs behind a bar that opens them", async () => {
  feature("github-collapse-unchanged").run();
  const box = fixture(
    richDiff(`
      <div class="expandable unchanged"><a style="display:none"></a><p>a</p><p>b</p><p>c</p></div>
      <p class="vicinity">context</p>
      <div class="changed"><p>edit</p></div>
      <div class="expandable unchanged"><p>only one</p></div>
      <div class="expandable unchanged"><a style="display:none"></a></div>
      <section class="js-render-needs-enrichment render-needs-enrichment vicinity" data-type="mermaid">
        <div class="expandable unchanged js-expandable"><div class="js-render-enrichment-target" data-plain="graph LR"></div></div>
      </section>`)
  );
  await settle();
  const [run, single, empty, diagram] = box.querySelectorAll(".expandable");
  const bars = [...box.querySelectorAll(".tweaks-unchanged-bar")];
  eq(bars.map((b) => b.textContent), ["Show 3 unchanged blocks", "Show 1 unchanged block"], "bar texts");
  eq(run.getAttribute("hidden"), "until-found", "hidden but searchable");
  eq(empty.hasAttribute("hidden"), false, "nothing visible to hide: left alone");
  eq(diagram.hasAttribute("hidden"), false, "the wrapper GitHub puts inside a diagram is left alone");

  bars[0].click();
  eq(run.hidden, false, "click opens it");
  eq(bars[0].isConnected, false, "bar removed");

  single.dispatchEvent(new Event("beforematch"));
  eq(single.hidden, false, "find in page opens it");
  eq(bars[1].isConnected, false, "its bar removed too");
});

// ---------------------------------------------------------------- stronger colors

test("contrast: solid bars and stronger colors in rich diffs", async () => {
  feature("github-rich-diff-contrast").run();
  const box = fixture(
    richDiff(`<ins><p>new block</p></ins><div class="changed"><p>a <ins>word</ins></p></div>`)
  );
  const block = box.querySelector(".markdown-body > ins");
  const edited = box.querySelector(".markdown-body > .changed");
  const word = edited.querySelector("ins");
  assert(getComputedStyle(block).boxShadow.includes("inset"), "added block gets a bar");
  eq(getComputedStyle(block).backgroundColor, "rgba(0, 0, 0, 0)", "added block has no tint");
  assert(getComputedStyle(edited).boxShadow.includes("inset"), "edited block gets a bar");
  assert(getComputedStyle(word).backgroundColor !== "rgba(0, 0, 0, 0)", "changed word is tinted");
  eq(getComputedStyle(word).textDecorationLine, "none", "no underline");
});

// ---------------------------------------------------------------- diagrams

// A classic file whose hidden source rows are the given [type, text]
// lines, with a rich diff that has one mermaid section per source.
function diagramFile(rows, sources) {
  const id = `diff-${crypto.randomUUID().replaceAll("-", "")}`;
  let oldNum = 1;
  let newNum = 1;
  const cls = { add: "blob-code-addition", del: "blob-code-deletion", ctx: "blob-code-context" };
  const html = rows
    .map(([type, text]) => {
      const left = type === "add" ? '<td class="blob-num empty-cell"></td>' : `<td id="${id}L${oldNum++}" class="blob-num"></td>`;
      const right = type === "del" ? '<td class="blob-num empty-cell"></td>' : `<td id="${id}R${newNum++}" class="blob-num"></td>`;
      return `<tr>${left}${right}<td class="blob-code ${cls[type]}"><span class="blob-code-inner"></span></td></tr>`;
    })
    .join("");
  const box = fixture(`
    <div id="${id}" class="file" data-tagsearch-path="docs/flow.md">
      <table hidden><tbody>${html}</tbody></table>
      ${richDiff(
        sources
          .map(
            () => `<section class="js-render-needs-enrichment render-needs-enrichment vicinity" data-type="mermaid">
              <div class="expandable unchanged js-expandable"><div class="js-render-enrichment-target"></div></div>
            </section>`
          )
          .join("")
      )}
    </div>`);
  // Set as text, so the source needs no escaping.
  rows.forEach(([, text], i) => (box.querySelectorAll(".blob-code-inner")[i].textContent = text));
  box.querySelectorAll("[data-type]").forEach((s, i) => {
    s.querySelector(".js-render-enrichment-target").dataset.plain = sources[i];
  });
  return [...box.querySelectorAll("[data-type]")];
}

test("diagrams: a new diagram is marked added, an edited one changed, an unchanged one stays", async () => {
  feature("github-rich-diff-diagrams").run();
  const [added, edited, same] = diagramFile(
    [
      ["add", "## Flow"],
      ["add", ""],
      ["add", "```mermaid"],
      ["add", "sequenceDiagram"],
      ["add", "    participant C as Client"],
      ["add", "    S-->>C: replace_text"],
      ["add", "```"],
      ["ctx", "```mermaid"],
      ["ctx", "graph LR"],
      ["del", "    A --> B"],
      ["add", "    A --> C"],
      ["ctx", "    C --> D"],
      ["ctx", "```"],
      ["ctx", "```mermaid"],
      ["ctx", "graph TD"],
      ["ctx", "    X --> Y"],
      ["ctx", "```"],
    ],
    [
      "sequenceDiagram\n    participant C as Client\n    S-->>C: replace_text",
      "graph LR\n    A --> C\n    C --> D",
      "graph TD\n    X --> Y",
    ]
  );
  await settle();
  assert(added.classList.contains("added") && !added.classList.contains("vicinity"), "new diagram is added");
  assert(edited.classList.contains("changed") && !edited.classList.contains("vicinity"), "edited diagram is changed");
  assert(same.classList.contains("vicinity"), "unchanged diagram stays context");
  assert(!same.classList.contains("added") && !same.classList.contains("changed"), "and gets no mark");
});

test("diagrams: a line removed at the end makes it edited; one outside the diff stays", async () => {
  feature("github-rich-diff-diagrams").run();
  const [trimmed, far] = diagramFile(
    [
      ["ctx", "```mermaid"],
      ["ctx", "graph LR"],
      ["ctx", "    A --> B"],
      ["del", "    B --> C"],
      ["ctx", "```"],
    ],
    ["graph LR\n    A --> B", "pie\n    \"a\" : 1"]
  );
  await settle();
  assert(trimmed.classList.contains("changed"), "removed last line: edited");
  assert(far.classList.contains("vicinity") && !far.classList.contains("changed"), "not in the diff: left alone");
});

// ---------------------------------------------------------------- table diffs

// A del + ins pair as GitHub renders a changed table.
const HEADER = ["Service", "What it is", "Port"];
function tablePair(oldRows, newRows, oldHeader = HEADER, newHeader = oldHeader) {
  const table = (rows, head) => `
    <markdown-accessiblity-table><table>
      <thead><tr>${head.map((c) => `<th>${c}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody>
    </table></markdown-accessiblity-table>`;
  return richDiff(`<del>${table(oldRows, oldHeader)}</del><ins>${table(newRows, newHeader)}</ins>`);
}

// The merged table as text: one line per row, with [-removed-] and {+added+}
// words, and the row's class in front when it has one.
function readMerged(box) {
  const merged = box.querySelector(".markdown-body > div.changed table");
  if (!merged) return null;
  const text = (node) =>
    [...node.childNodes]
      .map((n) =>
        n.nodeName === "DEL" ? `[-${n.textContent}-]` : n.nodeName === "INS" ? `{+${n.textContent}+}` : n.textContent
      )
      .join("")
      .trim();
  return [...merged.rows].map(
    (row) => (row.className ? `${row.className}: ` : "") + [...row.cells].map(text).join(" | ")
  );
}

test("tables: an edited cell shows only the changed words", async () => {
  feature("github-rich-diff-tables").run();
  const box = fixture(
    tablePair(
      [["<code>webapp</code>", "from the root compose file, built from your tree", "8000"], ["cache", "secrets", "8200"]],
      [["<code>webapp</code>", "built from your working tree", "8000"], ["cache", "secrets", "8200"]]
    )
  );
  await settle();
  eq(
    readMerged(box),
    [
      "Service | What it is | Port",
      "webapp | [-from the root compose file, -]built from your {+working +}tree | 8000",
      "cache | secrets | 8200",
    ],
    "merged table"
  );
  assert(box.querySelector(".markdown-body > del").hidden, "old table hidden");
  assert(box.querySelector(".markdown-body > ins").hidden, "new table hidden");
  assert(box.querySelector("div.changed code"), "inline code kept");
});

test("tables: a changed phrase is one red part and one green part", async () => {
  const box = fixture(tablePair([["a", "keep this that here", "1"]], [["a", "keep these those here", "1"]]));
  await settle();
  eq(readMerged(box)[1], "a | keep [-this that -]{+these those +}here | 1", "grouped change");
});

test("tables: removed and added rows, also at the end", async () => {
  const box = fixture(
    tablePair(
      [["a", "same", "1"], ["old", "gone", "2"], ["b", "same", "3"], ["tail", "gone too", "4"]],
      [["a", "same", "1"], ["new", "here", "5"], ["b", "same", "3"]]
    )
  );
  await settle();
  eq(
    readMerged(box),
    [
      "Service | What it is | Port",
      "a | same | 1",
      "removed: old | gone | 2",
      "added: new | here | 5",
      "b | same | 3",
      "removed: tail | gone too | 4",
    ],
    "merged table"
  );
});

test("tables: an edit in the header row", async () => {
  const rows = [["a", "same", "1"]];
  const box = fixture(tablePair(rows, rows, HEADER, ["Service", "What it does", "Port"]));
  await settle();
  eq(readMerged(box)[0], "Service | What it [-is-]{+does+} | Port", "header row");
});

test("tables: different column counts or nothing in common stay as GitHub shows them", async () => {
  const box = fixture(
    tablePair([["a", "b", "c"]], [["a", "b"]], HEADER, ["Service", "What it is"]) +
      tablePair([["a", "b", "c"]], [["x", "y", "z"]], HEADER, ["One", "Two", "Three"])
  );
  await settle();
  eq(box.querySelectorAll("div.changed").length, 0, "nothing merged");
  eq([...box.querySelectorAll(".markdown-body > del")].map((d) => d.hidden), [false, false], "originals shown");
});

test("tables: the new table can arrive later", async () => {
  const box = fixture(tablePair([["a", "1", "x"]], [["a", "2", "x"]]));
  const ins = box.querySelector(".markdown-body > ins");
  ins.remove();
  await settle();
  eq(readMerged(box), null, "nothing yet");
  box.querySelector(".markdown-body > del").after(ins);
  await settle();
  eq(readMerged(box)?.[1], "a | [-1-]{+2+} | x", "merged once it is there");
});

test("tables: a del that is not a table is left alone", async () => {
  const box = fixture(richDiff("<del><p>old text</p></del><ins><p>new text</p></ins>"));
  await settle();
  eq(box.querySelector(".markdown-body > del").hidden, false, "paragraph untouched");
});

// ---------------------------------------------------------------- comment from the rich diff

// A Markdown file in the classic view, showing its rich diff. The source rows
// stay on the page, hidden, as GitHub does. Clicking "source" shows them and
// removes the rich diff; clicking "rich" does the opposite.
function classicCommentFile() {
  const id = `diff-${crypto.randomUUID().replaceAll("-", "")}`;
  const box = fixture(`
    <div id="${id}" class="file" data-tagsearch-path="docs/install.md">
      <div class="BtnGroup">
        <button aria-label="Display the source diff">src</button>
        <button aria-label="Display the rich diff" class="selected">rich</button>
      </div>
      <table hidden><tbody>
        <tr><td class="blob-num blob-num-expandable" colspan="2"></td><td class="blob-code blob-code-hunk">@@ -5,2 +5,3 @@</td></tr>
        <tr><td id="${id}L5" class="blob-num"></td><td id="${id}R5" class="blob-num"></td>
          <td class="blob-code blob-code-context"><span class="blob-code-inner">## Install</span></td></tr>
        <tr><td id="${id}L6" class="blob-num"></td><td class="blob-num empty-cell"></td>
          <td class="blob-code blob-code-deletion"><span class="blob-code-inner">You need Chrome 110 or newer, or **another**</span><button class="js-add-line-comment"></button></td></tr>
        <tr><td class="blob-num empty-cell"></td><td id="${id}R6" class="blob-num"></td>
          <td class="blob-code blob-code-addition"><span class="blob-code-inner">You need Chrome 111 or newer, or **another**</span><button class="js-add-line-comment"></button></td></tr>
        <tr><td id="${id}L7" class="blob-num"></td><td id="${id}R7" class="blob-num"></td>
          <td class="blob-code blob-code-context"><span class="blob-code-inner">[browser](https://example.com).</span><button class="js-add-line-comment"></button></td></tr>
      </tbody></table>
    </div>`);
  const file = box.firstElementChild;
  const rich = `<div class="prose-diff"><article class="markdown-body">
      <h2 class="vicinity">Install</h2>
      <div class="changed"><p>You need Chrome <del>110</del><ins>111</ins> or newer, or <strong>another</strong> <a href="#">browser</a>.</p></div>
      <ins><p>A whole new paragraph, not in the source rows.</p></ins>
      <p class="vicinity">Context that is not in the diff.</p>
    </article></div>`;
  file.insertAdjacentHTML("beforeend", rich);
  const [source, richBtn] = file.querySelectorAll("button");
  source.addEventListener("click", () => {
    source.classList.add("selected");
    richBtn.classList.remove("selected");
    file.querySelector("table").hidden = false;
    file.querySelector(".prose-diff")?.remove();
  });
  richBtn.addEventListener("click", () => {
    richBtn.classList.add("selected");
    source.classList.remove("selected");
    file.querySelector("table").hidden = true;
    if (!file.querySelector(".prose-diff")) file.insertAdjacentHTML("beforeend", rich);
  });
  return { file, source, rich: richBtn, id };
}

const hover = (el) => el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
const plusButton = () => document.querySelector(".tweaks-comment-plus");
const plusShown = () => Boolean(plusButton()) && !plusButton().hidden;

// Records mousedown events (with Shift or not) on elements, as "name" or
// "name+shift".
function pressLog(named) {
  const log = [];
  for (const [name, el] of Object.entries(named)) {
    el.addEventListener("mousedown", (e) => log.push(e.shiftKey ? `${name}+shift` : name));
  }
  return log;
}

test("comment: a + only on blocks whose source lines are known", async () => {
  feature("github-rich-diff-comment").run();
  const { file } = classicCommentFile();
  const [heading, changed, added, context] = file.querySelector(".markdown-body").children;

  hover(changed.querySelector("del"));
  assert(plusShown(), "+ on an edited block");
  eq(plusButton().getAttribute("aria-label"), "Comment on this block", "named");
  hover(heading);
  assert(plusShown(), "+ on a context heading that is in the diff");
  hover(context);
  assert(!plusShown(), "no + on context outside the diff");
  hover(added);
  assert(!plusShown(), "no + on a block without known lines");
  hover(document.body);
  assert(!plusShown(), "hidden once the mouse leaves the rich diff");
});

test("comment: the + selects the block's lines, opens the comment box and keeps source", async () => {
  const { file, source, rich, id } = classicCommentFile();
  const changed = file.querySelector(".markdown-body > .changed");
  const richClicks = countClicks(rich);
  const log = pressLog({
    L6: file.querySelector(`#${id}L6`),
    R7: file.querySelector(`#${id}R7`),
  });
  let opened = null;
  file.querySelector(`#${id}R7`).parentElement.querySelector(".js-add-line-comment")
    .addEventListener("click", () => (opened = "R7"));

  hover(changed);
  plusButton().click();
  await settle(300);
  assert(source.classList.contains("selected"), "switched to source");
  eq(log, ["L6", "R7+shift"], "first line clicked, last line Shift clicked");
  eq(opened, "R7", "GitHub's comment button on the last line was clicked");
  assert(file.dataset.tweaksAutoClick, "file marked for the focus guard");

  await settle(2000);
  eq(richClicks.n, 0, "rich diff by default leaves the file in source");

  const back = document.querySelector(".tweaks-back-to-rich button");
  assert(back, "bar to go back");
  back.click();
  await settle(300);
  assert(rich.classList.contains("selected"), "back in the rich view");
  eq(document.querySelector(".tweaks-back-to-rich"), null, "bar gone");
});

test("comment: a repeated sentence further away does not stretch the range", async () => {
  const { file, id } = classicCommentFile();
  // Two more lines after the block: something else, then the same words again.
  file.querySelector("tbody").insertAdjacentHTML("beforeend", `
    <tr><td id="${id}L8" class="blob-num"></td><td id="${id}R8" class="blob-num"></td>
      <td class="blob-code blob-code-context"><span class="blob-code-inner">Something else entirely.</span></td></tr>
    <tr><td id="${id}L9" class="blob-num"></td><td id="${id}R9" class="blob-num"></td>
      <td class="blob-code blob-code-context"><span class="blob-code-inner">You need Chrome 111 or newer, or **another**</span><button class="js-add-line-comment"></button></td></tr>`);
  const log = pressLog({
    L6: file.querySelector(`#${id}L6`),
    R7: file.querySelector(`#${id}R7`),
    R9: file.querySelector(`#${id}R9`),
  });
  hover(file.querySelector(".markdown-body > .changed"));
  plusButton().click();
  await settle(300);
  eq(log, ["L6", "R7+shift"], "only the block's own lines");
  document.querySelector(".tweaks-back-to-rich button:last-child").click();
});

test("comment: new view, logged in markup, lines kept from before the switch to rich", async () => {
  const hash = crypto.randomUUID().replaceAll("-", "");
  // The split view as GitHub draws it logged in: hashed class names, data
  // attributes, a marker element, and a context line in both halves with
  // the same anchor.
  const text = (side, anchor, key, marker, words) => `
    <td data-diff-cell="line-number" data-diff-side="${side}">${/\d+$/.exec(anchor)[0]}</td>
    <td data-diff-cell="text" data-diff-side="${side}" data-line-anchor="diff-${hash}${anchor}" data-diff-line-key="${key}">
      <code class="diffText__x">${marker ? `<span class="diffTextMarker__x">${marker}</span>` : ""}<div data-diff-text-inner="true">${words}</div></code></td>`;
  const rows = `<table><tbody>
      <tr>${text("left", "R2", "b:2-l:2-r:2", "", "# Guide")}${text("right", "R2", "b:2-l:2-r:2", "", "# Guide")}</tr>
      <tr>${text("left", "L3", "b:3-l:3-r:2", "-", "Old intro sentence here.")}${text("right", "R3", "b:3-l:3-r:3", "+", "New intro sentence here.")}</tr>
      <tr>${text("left", "R4", "b:4-l:4-r:4", "", "And it goes on.")}${text("right", "R4", "b:4-l:4-r:4", "", "And it goes on.")}</tr>
    </tbody></table>`;
  const box = fixture(`
    <div role="region">
      <a href="#">‎guide.md‎</a>
      <ul>
        <li><button aria-labelledby="c-src" aria-pressed="true">src</button></li>
        <li><button aria-labelledby="c-rich" aria-pressed="false">rich</button></li>
      </ul>
      <span id="c-src">Display the source diff</span><span id="c-rich">Display the rich diff</span>
      <div class="content">${rows}</div>
    </div>`);
  const [source, rich] = box.querySelectorAll("button");
  const content = box.querySelector(".content");
  let opened = false;
  let log = [];
  // Like GitHub's new view: the rows go when the rich view shows.
  rich.addEventListener("click", () => {
    rich.setAttribute("aria-pressed", "true");
    source.setAttribute("aria-pressed", "false");
    content.innerHTML = richDiff(
      '<h1 class="vicinity">Guide</h1><div class="changed"><p><del>Old</del><ins>New</ins> intro sentence here. And it goes on.</p></div>'
    );
  });
  // The comment button is drawn in the line you hover.
  source.addEventListener("click", () => {
    source.setAttribute("aria-pressed", "true");
    rich.setAttribute("aria-pressed", "false");
    content.innerHTML = rows;
    const numbers = content.querySelectorAll('[data-diff-cell="line-number"]');
    log = pressLog({ L3: numbers[2], R4: numbers[5] });
    const cell = content.querySelector('[data-diff-side="right"][data-line-anchor$="R4"]');
    cell.addEventListener("mouseover", () => {
      if (cell.querySelector("button")) return;
      cell.insertAdjacentHTML("beforeend", '<button data-add-comment-button="true" aria-label="Add comment"></button>');
      cell.querySelector("button").addEventListener("click", () => (opened = true));
    });
  });

  await settle(2000); // rich diff by default switches it
  const changed = content.querySelector(".markdown-body > .changed");
  assert(changed, "rich view shows");
  hover(changed.firstElementChild);
  assert(plusShown(), "+ from the lines kept before the switch");
  plusButton().click();
  await settle(500);
  eq(source.getAttribute("aria-pressed"), "true", "switched to source");
  eq(log, ["L3", "R4+shift"], "removed line 3 to context line 4 selected, on the right half");
  eq(opened, true, "GitHub's Add comment button was clicked");
  document.querySelector(".tweaks-back-to-rich button:last-child").click();
});

// ---------------------------------------------------------------- review threads in the rich diff

function reviewThread(path, line, comments, more = {}) {
  return {
    isResolved: false,
    isOutdated: false,
    path,
    line,
    startLine: null,
    diffSide: "RIGHT",
    startDiffSide: null,
    comments: {
      nodes: comments.map(([login, html]) => ({
        author: { login, avatarUrl: "", url: `https://github.com/${login}` },
        bodyHTML: html,
        createdAt: "2026-12-01T10:00:00Z",
        url: "https://github.com/a/b/pull/7#discussion_r1",
      })),
    },
    ...more,
  };
}

test("threads: review comments show under their block, resolved ones folded", async () => {
  const nodes = [
    reviewThread("docs/install.md", 6, [["ann", "<p>Why <strong>111</strong>?</p>"], ["bob", "<p>Because.</p>"]]),
    reviewThread("docs/install.md", 5, [["carl", "<p>Typo in the heading</p>"]], { isResolved: true }),
    reviewThread("docs/install.md", 6, [["dan", "<p>old</p>"]], { isOutdated: true, line: null }),
    reviewThread("docs/install.md", 40, [["eve", "<p>Far away</p>"]]),
    reviewThread("other.md", 6, [["fay", "<p>Other file</p>"]]),
  ];
  const calls = fakeGitHub({
    "/graphql": { body: { data: { repository: { pullRequest: { reviewThreads: { pageInfo: { hasNextPage: false }, nodes } } } } } },
  });
  stub.local = { githubToken: "tok" };
  const threads = feature("github-rich-diff-threads");
  threads.pagePath = () => "/a/b/pull/7/files";
  try {
    const { file, source } = classicCommentFile();
    threads.run();
    await settle(300);
    const [heading, , changed] = file.querySelectorAll(".markdown-body > *");

    eq(calls.map((c) => [c.path, c.auth]), [["/graphql", "Bearer tok"]], "one GraphQL call with the token");
    const box = changed.nextElementSibling;
    assert(box.classList.contains("tweaks-threads"), "threads right under the edited block");
    eq(box.querySelector(".tweaks-threads-toggle").textContent.trim(), "2 comments", "count");
    eq(
      [...box.querySelectorAll(".tweaks-thread-comment")].map((c) => [c.querySelector(".tweaks-thread-meta a").textContent, c.querySelector(".tweaks-thread-body").innerHTML]),
      [["ann", "<p>Why <strong>111</strong>?</p>"], ["bob", "<p>Because.</p>"]],
      "both comments, as GitHub renders them"
    );

    const resolved = heading.nextElementSibling;
    eq(resolved.querySelector(".tweaks-thread-folded span").textContent, "Resolved: carl: Typo in the heading", "resolved thread folded");
    const full = resolved.querySelector(".tweaks-thread > div:last-child");
    eq(full.hidden, true, "its comments hidden");
    resolved.querySelector(".tweaks-thread-folded button").click();
    eq(full.hidden, false, "Show opens it");

    const note = file.querySelector(".tweaks-threads-note");
    assert(/^1 comment thread is on lines that are not shown here/.test(note.textContent), "note for the thread outside the blocks");
    const logins = [...file.querySelectorAll(".tweaks-thread-meta a:first-of-type")].map((a) => a.textContent);
    eq(logins.sort(), ["ann", "bob", "carl"], "outdated threads, other files and lines outside the blocks left out");

    const toggle = box.querySelector(".tweaks-threads-toggle");
    toggle.click();
    eq(box.querySelector(".tweaks-threads-toggle + div").hidden, true, "the count hides the threads");
    eq(toggle.getAttribute("aria-expanded"), "false", "and says so");

    box.querySelector(".tweaks-thread-foot button").click();
    await settle(300);
    assert(source.classList.contains("selected"), "Reply switches to the source view");
    document.querySelector(".tweaks-back-to-rich button:last-child").click();
  } finally {
    threads.pagePath = () => "/";
  }
});

test("threads: anything in a comment that could run code is removed", async () => {
  const nodes = [
    reviewThread("docs/install.md", 6, [
      ["gus", '<p>hi <img src="x.png" onerror="window.tweaksRan=1"><a href="javascript:window.tweaksRan=2">x</a></p><script>window.tweaksRan=3</script>'],
    ]),
  ];
  fakeGitHub({
    "/graphql": { body: { data: { repository: { pullRequest: { reviewThreads: { pageInfo: { hasNextPage: false }, nodes } } } } } },
  });
  stub.local = { githubToken: "tok" };
  const threads = feature("github-rich-diff-threads");
  threads.pagePath = () => "/a/b/pull/9/files";
  try {
    const { file } = classicCommentFile();
    await settle(300);
    const body = file.querySelector(".tweaks-thread-body");
    eq(body.innerHTML, '<p>hi <img src="x.png"><a>x</a></p>', "handlers, javascript: links and scripts gone");
    eq(window.tweaksRan, undefined, "nothing ran");
  } finally {
    threads.pagePath = () => "/";
    stub.local = {};
  }
});

test("threads: nothing without a token", async () => {
  const calls = fakeGitHub({});
  stub.local = {};
  const threads = feature("github-rich-diff-threads");
  threads.pagePath = () => "/a/b/pull/8/files";
  try {
    const { file } = classicCommentFile();
    await settle(300);
    eq(calls.length, 0, "no API call");
    eq(file.querySelector(".tweaks-threads, .tweaks-threads-note"), null, "nothing added");
  } finally {
    threads.pagePath = () => "/";
  }
});

// ---------------------------------------------------------------- notifications

function notification(id, title, icon) {
  return `<li class="notifications-list-item">
    <input type="checkbox" name="notification_ids[]" value="${id}">
    <svg class="octicon ${icon}"></svg><p class="markdown-title">${title}</p></li>`;
}

const githubSearch = '<input type="text" id="notifications-search-input" name="query" placeholder="Search notifications">';

test("notifications: search hides rows, one button next to Select all", async () => {
  feature("github-notifications-search").run();
  const box = fixture(`${githubSearch}<div class="Box"><div class="Box-header">
    <label><input type="checkbox" data-check-all> Select all</label></div><ul>
    ${notification(1, "Add login page", "octicon-git-merge")}
    ${notification(2, "Fix login bug", "octicon-git-pull-request-closed")}
    ${notification(3, "Update readme", "octicon-git-merge")}
    ${notification(4, "Login tweaks", "octicon-git-pull-request")}
  </ul></div>`);
  await settle();
  const search = box.querySelector("#notifications-search-input");
  eq(search.placeholder, "Search notifications", "GitHub's own placeholder is left alone");
  eq(document.querySelectorAll(".tweaks-notif-bar").length, 0, "no search box of our own");
  const rows = [...box.querySelectorAll("li")];
  const shown = () => rows.filter((r) => getComputedStyle(r).display !== "none").map((r) => r.textContent.trim());

  search.value = "LOGIN  fix";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  eq(shown(), ["Fix login bug"], "every word must match, any case");
  search.value = "is:unread repo:o/r login fix";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  eq(shown(), ["Fix login bug"], "GitHub's filters are left to GitHub");

  search.value = "login";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  const label = box.querySelector("label");
  const group = label.nextElementSibling;
  assert(group?.classList.contains("tweaks-notif-buttons"), "buttons right after Select all");
  eq([...group.querySelectorAll("button")].map((b) => b.textContent), ["Mark merged and closed as done"], "only the done button");

  search.value = "";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  eq(shown().length, 4, "empty search shows all");
});

test("notifications: new rows follow the search, also after the page loads with it", async () => {
  fixture("<ul><li>not a notification</li></ul>");
  await settle();
  eq(document.querySelectorAll(".tweaks-notif-buttons").length, 1, "one set of buttons");

  // As after pressing Enter: the page loads with the words in GitHub's box.
  const search = document.querySelector("#notifications-search-input");
  search.value = "readme";
  const box = fixture(`<ul>${notification(9, "Next page item", "octicon-git-merge")}</ul>`);
  await settle();
  eq(getComputedStyle(box.querySelector("li")).display, "none", "row from the next page is filtered");
  search.value = "";
  search.dispatchEvent(new Event("input", { bubbles: true }));
});

test("notifications: one button marks shown merged and closed PRs as done", async () => {
  document.getElementById("fixtures").innerHTML = "";
  const box = fixture(`${githubSearch}<div class="js-notification-bulk-action"><button>Done</button></div>
    <div class="Box"><div class="Box-header">
    <label><input type="checkbox" data-check-all> Select all</label></div><ul>
    ${notification(1, "Add login page", "octicon-git-merge")}
    ${notification(2, "Fix login bug", "octicon-git-pull-request-closed")}
    ${notification(3, "Update readme", "octicon-git-merge")}
    ${notification(4, "Login tweaks", "octicon-git-pull-request")}
  </ul></div>`);
  await settle();
  const markDone = [...box.querySelectorAll(".tweaks-notif-buttons button")].find((b) => b.textContent.includes("as done"));
  assert(markDone, "the button is there");
  const rows = [...box.querySelectorAll("li")];
  const ticked = () => rows.filter((r) => r.querySelector("input").checked).map((r) => r.querySelector("input").value);
  const pressed = [];
  box.querySelector(".js-notification-bulk-action button").addEventListener("click", () => pressed.push(ticked()));

  // You have a row ticked yourself: it refuses, so yours is not marked too.
  rows[3].querySelector("input").click();
  markDone.click();
  await settle();
  const status = box.querySelector(".tweaks-notif-status");
  eq([pressed, status.textContent], [[], "Untick your selected rows first"], "refused");
  eq(markDone.textContent, "Mark merged and closed as done", "the button keeps its label");
  rows[3].querySelector("input").click();

  // Rows hidden by the search are left alone.
  const search = box.querySelector("#notifications-search-input");
  search.value = "login";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  markDone.click();
  await settle();
  eq(pressed, [["1", "2"]], "Done pressed with the shown merged and closed PRs ticked");
  eq(status.textContent, "\u2713 Marked 2 as done", "says what it did");
  assert(status.classList.contains("tweaks-success"), "in green");

  search.value = "nothing matches this";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  for (const r of rows) if (r.querySelector("input").checked) r.querySelector("input").click();
  markDone.click();
  eq(status.textContent, "No merged or closed pull requests here", "says when there is nothing to do");
  search.value = "";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  document.getElementById("fixtures").innerHTML = "";
});

test("notifications: GitHub's bar stays hidden while a button is pressed for you", async () => {
  document.getElementById("fixtures").innerHTML = "";
  const box = fixture(`<div class="js-notifications-mark-selected-actions">
    <div class="js-notification-bulk-action"><button>Done</button></div></div>
    <ul>${notification(1, "Add login page", "octicon-git-merge")}</ul>`);
  const bar = box.querySelector(".js-notifications-mark-selected-actions");
  const seen = [];
  box.querySelector("button").addEventListener("click", () => {
    seen.push(getComputedStyle(bar).visibility);
    setTimeout(() => box.querySelector("li").remove(), 50); // GitHub removes the row
  });
  assert(GitHub.pressBulk([box.querySelector("li input")], ["Done"]), "started");
  eq(getComputedStyle(bar).visibility, "hidden", "hidden right away, before GitHub shows it");
  await settle(400);
  eq(seen, ["hidden"], "still hidden when Done is pressed");
  eq(getComputedStyle(bar).visibility, "visible", "back once the row is gone");
  document.getElementById("fixtures").innerHTML = "";
});

// ---------------------------------------------------------------- what's new in notifications

// Answers fetch calls to api.github.com from `routes`: { path: { body, link, status } }.
// A path matches exactly, or as a prefix when it ends with "*".
function fakeGitHub(routes) {
  GitHub.clearCache(); // answers cached for another test's routes would leak in
  const calls = [];
  window.fetch = async (url, options) => {
    const path = String(url).replace("https://api.github.com", "");
    calls.push({ path, auth: options?.headers?.Authorization });
    const key = Object.keys(routes).find((k) => (k.endsWith("*") ? path.startsWith(k.slice(0, -1)) : path === k));
    const route = key ? routes[key] : { status: 404 };
    const status = route.status ?? 200;
    return {
      ok: status < 300,
      status,
      json: async () => route.body,
      headers: { get: (name) => (name.toLowerCase() === "link" ? route.link ?? null : null) },
    };
  };
  return calls;
}

function notificationRow(repo, num, time, { kind = "pull", unread = true } = {}) {
  return `<li class="notifications-list-item ${unread ? "notification-unread" : "notification-read"}">
    <input type="checkbox" name="notification_ids[]" value="${repo}${num}">
    <a href="https://github.com/${repo}/${kind}/${num}?notification_referrer_id=x"><p>Item ${num}</p></a>
    <relative-time datetime="${time}"></relative-time></li>`;
}

const activity = (row) => [...row.querySelectorAll(".tweaks-activity li")].map((li) => li.textContent);
const at = (seconds) => new Date(Date.parse("2026-12-07T15:00:00Z") + seconds * 1000).toISOString();

test("options: saves the GitHub token in local storage only", async () => {
  stub.setCalls = [];
  document.getElementById("token").value = "  secret  ";
  document.getElementById("token-form").requestSubmit();
  await settle(20);
  eq(stub.local.githubToken, "secret", "saved, trimmed");
  eq(stub.setCalls.length, 0, "not in synced storage");
  eq(document.getElementById("token").value, "", "field cleared");
  eq(document.getElementById("token-status").textContent, "Token saved.", "status");
  stub.local = {};
});

test("what's new: without a token nothing is fetched", async () => {
  const calls = fakeGitHub({});
  stub.local = {};
  await feature("github-notifications-activity").run();
  const box = fixture(`<ul>${notificationRow("a/none", 1, at(0))}</ul>`);
  await settle();
  eq(calls.length, 0, "no requests");
  eq(box.querySelector(".tweaks-activity"), null, "no list");
});

test("what's new: shows the last events before the update, not mine", async () => {
  const calls = fakeGitHub({
    "/user": { body: { login: "me" } },
    "/repos/a/b/issues/5/timeline?per_page=100": {
      body: [
        { event: "commented", actor: { login: "old" }, created_at: at(-900), body: "too old to show" },
        { event: "committed", author: { name: "Cas" }, committer: { date: at(-600) }, message: "fix:  the\nthing" },
        { event: "reviewed", id: 77, user: { login: "alice" }, submitted_at: at(-60), state: "changes_requested", body: "Oversaw some" },
        { event: "commented", actor: { login: "me" }, created_at: at(-30), body: "my own" },
        { event: "mentioned", actor: { login: "me" }, created_at: at(-20) },
        { event: "assigned", actor: { login: "robin" }, created_at: at(60), assignee: { login: "x" } },
      ],
    },
    "/repos/a/b/pulls/5/comments*": {
      body: [
        { user: { login: "alice" }, created_at: at(-60), body: "part of review 77", pull_request_review_id: 77 },
        { user: { login: "robin" }, created_at: at(-10), body: "@me what about this?", pull_request_review_id: 88 },
      ],
    },
    "/repos/a/b/issues/7/timeline?per_page=100": {
      body: [{ event: "merged", actor: { login: "ann" }, created_at: at(-5) }],
    },
    "/repos/a/b/pulls/7/comments*": { body: [] },
    "/repos/a/b/issues/8/timeline?per_page=100": { body: [] },
    "/repos/a/b/issues/6/timeline?per_page=100": {
      body: [
        { event: "assigned", actor: { login: "ann" }, assignee: { login: "ann" }, created_at: at(-7) },
        { event: "cross-referenced", actor: { login: "ann" }, created_at: at(-6) },
        { event: "closed", actor: { login: "ann" }, created_at: at(-5) },
      ],
    },
  });
  stub.local = { githubToken: "tok" };
  await feature("github-notifications-activity").run();
  const box = fixture(`<ul>
    ${notificationRow("a/b", 5, at(0))}
    ${notificationRow("a/b", 6, at(0), { kind: "issues" })}
    ${notificationRow("a/b", 7, at(0), { unread: false })}
    ${notificationRow("a/b", 8, at(0), { kind: "issues" })}</ul>`);
  await settle();
  const [pull, issue, read, quiet] = box.querySelectorAll("li.notifications-list-item");
  eq(
    activity(pull),
    ["robin commented on code (mentions you)"],
    "only what came after my own comment, later ones left out"
  );
  eq(activity(issue), ["ann assigned themselves", "ann closed it"], "issues work too, in plain words, without the cross-reference");
  eq(activity(read), ["ann merged it"], "read rows too");
  const first = pull.querySelector(".tweaks-activity li");
  eq(first.title, "Since your last action:\nrobin commented on code (mentions you): @me what about this?", "the full text is in the tooltip");
  assert(quiet.querySelector(".tweaks-activity"), "an empty list stays, so the title keeps its width");
  eq(activity(quiet), [], "with nothing in it");
  assert(calls.every((c) => c.auth === "Bearer tok"), "token sent");
  assert(!calls.some((c) => c.path.startsWith("/repos/a/b/pulls/6")), "no code comments for issues");

  const before = calls.length;
  pull.append(document.createElement("span"));
  await settle();
  eq(calls.length, before, "not fetched again for the same update");
  stub.local = {};
});

test("what's new: sums up when more than three things happened", () => {
  const summarize = feature("github-notifications-activity").summarize;
  const item = (time, who, kind, text, extra = {}) => ({ time, who, kind, text, mentions: false, ...extra });
  const text = (r) => r.lines.map((parts) => parts.map((p) => p.name ?? p).join(""));
  const few = [
    item(1, "ann", "comment", "commented: hi", { brief: "commented" }),
    item(2, "bob", "noise", "added the label \"x\""),
    item(3, "ann", "commit", "pushed a commit: fix", { brief: "pushed a commit" }),
    item(4, "bob", "verdict", "requested changes: no", { brief: "requested changes", verb: "requested changes" }),
  ];
  const fewResult = summarize(few, 0);
  eq(text(fewResult), ["ann commented", "ann pushed a commit", "\u2717 bob requested changes"], "three or fewer: listed short, without the label");
  assert(fewResult.tip.includes("ann commented: hi"), "the full text stays in the tooltip");
  eq(text(summarize([few[1]], 0)), ['bob added the label "x"'], "a label shows when nothing else happened");

  const many = [
    item(1, "old", "comment", "commented: before my action"),
    item(5, "robin", "commit", "pushed a commit: a"),
    item(6, "robin", "commit", "pushed a commit: b"),
    item(7, "ann", "comment", "commented: @me look", { mentions: true }),
    item(8, "bob", "verdict", "requested changes: no", { verb: "requested changes" }),
    item(9, "bob", "comment", "commented on code: here"),
    item(10, "ann", "verdict", "approved: @me nice", { verb: "approved", mentions: true, brief: "approved (mentions you)" }),
    item(11, "robin", "force_push", "force-pushed the branch"),
    item(12, "pat", "noise", "project v2 item status changed"),
    item(13, "ann", "comment", "commented: more"),
  ];
  const r = summarize(many, 3);
  eq(text(r), ["\u2717 bob requested changes, \u2713 ann approved (mentions you)", "robin pushed 2 commits (force-pushed)", "3 comments by ann and bob (1 mentions you)"], "verdicts, commits, comments");
  assert(r.tip.startsWith("Since your last action:\nrobin pushed a commit: a"), "every event since my action in the tooltip");
  assert(!r.tip.includes("before my action") && !r.tip.includes("project v2"), "not older ones, nor small ones");

  const merged = summarize([...many, item(14, "ann", "state", "merged it")], 3);
  eq(text(merged)[0], "ann merged it", "a state change comes first");
  eq(text(merged).length, 3, "at most three lines");

  const crowd = ["a", "b", "c", "d"].map((who, i) => item(i + 1, who, "comment", "commented"));
  eq(text(summarize(crowd, 0)), ["4 comments by a, b and 2 others"], "many people");
  const quiet = summarize(many, 20);
  eq(text(quiet), ["\u2713 ann approved (mentions you)", "robin force-pushed the branch", "ann commented: more"], "nothing since my action: the last three before it");
  assert(quiet.tip.startsWith("Latest activity:"), "and the tooltip says so");
});

test("what's new: long timelines read the last two pages", async () => {
  const page = (n) => `/repositories/1/issues/9/timeline?per_page=100&page=${n}`;
  const calls = fakeGitHub({
    "/user": { body: { login: "me" } },
    "/repos/a/c/issues/9/timeline?per_page=100": {
      body: [{ event: "commented", actor: { login: "first" }, created_at: at(-50) }],
      link: `<https://api.github.com${page(2)}>; rel="next", <https://api.github.com${page(4)}>; rel="last"`,
    },
    [page(3)]: { body: [{ event: "commented", actor: { login: "third" }, created_at: at(-20) }] },
    [page(4)]: { body: [{ event: "commented", actor: { login: "last" }, created_at: at(-10) }] },
    "/repos/a/c/pulls/9/comments*": { body: [] },
  });
  stub.local = { githubToken: "tok" };
  await feature("github-notifications-activity").run();
  const box = fixture(`<ul>${notificationRow("a/c", 9, at(0))}</ul>`);
  await settle();
  eq(activity(box.querySelector("li")), ["third commented", "last commented"], "pages 3 and 4, not page 1");
  assert(!calls.some((c) => c.path === page(2)), "page 2 skipped");
  stub.local = {};
});

test("what's new: the token is only sent to GitHub's API", async () => {
  const calls = fakeGitHub({
    "/user": { body: { login: "me" } },
    "/repos/a/e/issues/2/timeline?per_page=100": {
      body: [],
      link: '<https://evil.example/timeline?page=2>; rel="last"',
    },
  });
  stub.local = { githubToken: "tok" };
  await feature("github-notifications-activity").run();
  const box = fixture(`<ul>${notificationRow("a/e", 2, at(0), { kind: "issues" })}</ul>`);
  await settle();
  assert(!calls.some((c) => c.path.includes("evil.example")), "nothing sent elsewhere");
  assert(activity(box.querySelector("li")).join().includes("outside GitHub"), "error shown");
  stub.local = {};
});

test("what's new: an API error says to check the token", async () => {
  fakeGitHub({ "/user": { status: 401 }, "/repos/a/d/issues/1/timeline?per_page=100": { status: 401 } });
  stub.local = { githubToken: "bad" };
  await feature("github-notifications-activity").run();
  const box = fixture(`<ul>${notificationRow("a/d", 1, at(0))}</ul>`);
  await settle();
  const text = activity(box.querySelector("li")).join();
  assert(text.includes("401") && text.includes("options page"), `error shown: ${text}`);
  stub.local = {};
});

test("what's new: at most eight API calls run at once", async () => {
  fakeGitHub({ "/user": { body: { login: "me" } }, "/repos/*": { body: [] } });
  const fakeFetch = window.fetch;
  let running = 0;
  let most = 0;
  let total = 0;
  window.fetch = async (...args) => {
    running++;
    total++;
    most = Math.max(most, running);
    await new Promise((resolve) => setTimeout(resolve, 10));
    running--;
    return fakeFetch(...args);
  };
  stub.local = { githubToken: "tok" };
  await feature("github-notifications-activity").run();
  const rows = Array.from({ length: 20 }, (_, i) => notificationRow("a/f", i + 1, at(0))).join("");
  fixture(`<ul>${rows}</ul>`);
  await settle(500);
  assert(total > 20, `many calls made (${total})`);
  eq(most, 8, "most calls at once");
  stub.local = {};
});

// ---------------------------------------------------------------- mark dependency updates as read

function depsPage({ withButton = true, checkedByUser = false } = {}) {
  document.getElementById("fixtures").innerHTML = ""; // no ticked rows left by other tests
  const row = (id, title, unread = true) => `<li class="${unread ? "notification-unread" : "notification-read"}">
    <input type="checkbox" name="notification_ids[]" value="${id}"> <p>${title}</p>
    <button>Mark as read</button></li>`;
  return fixture(`
    <button style="display:none">Mark as read</button>
    <div style="display:none"><details><div class="dropdown-menu" style="display:none">
      <div class="js-notification-bulk-action"><button>Mark as read</button></div></div></details></div>
    ${withButton ? `<div class="bar"><details><summary>...</summary><div class="dropdown-menu" style="display:none">
      <div class="js-notification-bulk-action"><button>Mark as read</button></div></div></details></div>` : ""}
    <ul>
      ${row("a", "chore(deps): bump uvicorn from 0.54.0 to 0.55.0")}
      ${row("b", "Chore(deps-dev): bump ty")}
      ${row("c", "chore(deps): already read", false)}
      ${row("d", "feat: add login")}
      ${row("e", "chore: tidy the deps folder")}
    </ul>`.replace('value="d">', checkedByUser ? 'value="d" checked>' : 'value="d">'));
}

const tickedIds = (box) => [...box.querySelectorAll("li input:checked")].map((b) => b.value);

test("auto read: ticks unread dependency updates and presses Mark as read", async () => {
  const box = depsPage();
  const pressed = [];
  for (const b of box.querySelectorAll("button")) b.addEventListener("click", () => pressed.push([b.closest(".bar") ? "bar" : "other", tickedIds(box)]));
  // Like GitHub: the rows turn read but stay ticked.
  box.querySelector(".bar button").addEventListener("click", () =>
    setTimeout(() => box.querySelectorAll("li:has(input:checked)").forEach((li) => li.classList.replace("notification-unread", "notification-read")), 50));
  feature("github-notifications-auto-read").run();
  await settle();
  eq(pressed, [["bar", ["a", "b"]]], "only the button in the shown bar's closed menu, with the two unread updates ticked");
  await settle(300);
  eq(tickedIds(box), [], "unticked again once GitHub marked them read");
});

test("auto read: waits while you have rows ticked, and untick when there is no button", async () => {
  // The feature still runs from the test above; a second copy would undo its ticks.
  let box = depsPage({ checkedByUser: true });
  await settle();
  eq(tickedIds(box), ["d"], "your own selection is left as it was");

  box = depsPage({ withButton: false });
  let pressed = 0;
  for (const b of box.querySelectorAll("button")) b.addEventListener("click", () => pressed++);
  let rowClicks = 0;
  box.querySelector('input[value="a"]').addEventListener("click", () => rowClicks++);
  await settle(1300); // noticing the page, then up to a second looking for the button
  eq(pressed, 0, "no hidden or row button pressed");
  eq(tickedIds(box), [], "rows unticked again");
  box.append(document.createElement("p")); // a page change, which would trigger a retry
  await settle(1300);
  eq(rowClicks, 2, "ticked and unticked once, not tried again");
  document.getElementById("fixtures").innerHTML = "";
});

test("auto read: only the title counts, not the what's new list under it", async () => {
  document.getElementById("fixtures").innerHTML = "";
  const box = fixture(`<div class="js-notification-bulk-action"><button>Mark as read</button></div><ul><li class="notification-unread">
    <input type="checkbox" name="notification_ids[]" value="x">
    <a href="https://github.com/o/r/pull/1"><p>feat: add login</p></a>
    <ul class="tweaks-activity"><li>bot pushed a commit: chore(deps): bump uvicorn</li></ul></li></ul>`);
  let pressed = 0;
  box.querySelector("button").addEventListener("click", () => pressed++);
  await settle(300);
  eq([tickedIds(box), pressed], [[], 0], "not ticked, nothing pressed");
  document.getElementById("fixtures").innerHTML = "";
});

// ---------------------------------------------------------------- mark Dependabot pull requests as done

function dependabotPage({ checkedByUser = false } = {}) {
  document.getElementById("fixtures").innerHTML = "";
  return fixture(`
    <button style="display:none">Done</button>
    <div class="bar"><span class="js-notification-bulk-action"><button>Done</button></span><span class="js-notification-bulk-action"><button>Mark as read</button></span></div>
    <ul>
      ${notificationRow("o/r", 1, at(0), { unread: false })}
      ${notificationRow("o/r", 2, at(0))}
      ${notificationRow("o/r", 3, at(0), { kind: "issues" })}
      ${notificationRow("o/r", 4, at(0))}
      ${notificationRow("o/r", 5, at(0))}
    </ul>`.replace('value="o/r2">', checkedByUser ? 'value="o/r2" checked>' : 'value="o/r2">'));
}

const botRoutes = {
  "/repos/o/r/pulls/1": { body: { user: { login: "dependabot[bot]" } } },
  "/repos/o/r/pulls/2": { body: { user: { login: "alice" } } },
  "/repos/o/r/pulls/4": { status: 404 },
  "/repos/o/r/pulls/5": { body: { user: { login: "dependabot[bot]" } } },
};

test("dependabot done: off by default", () => {
  eq(feature("github-notifications-dependabot-done").defaultOn, false, "defaultOn");
});

test("dependabot done: without a token nothing is fetched", async () => {
  const calls = fakeGitHub(botRoutes);
  stub.local = {};
  await feature("github-notifications-dependabot-done").run();
  dependabotPage();
  await settle(300);
  eq(calls.filter((c) => /^\/repos\/o\/r\/pulls\/\d+$/.test(c.path)).length, 0, "no lookups");
  eq(tickedIds(document.getElementById("fixtures")), [], "nothing ticked");
});

test("dependabot done: presses Done for pull requests a bot opened, read or not", async () => {
  const calls = fakeGitHub(botRoutes);
  stub.local = { githubToken: "tok" };
  // Keeps running for the tests below; a second copy would fight it.
  await feature("github-notifications-dependabot-done").run();
  const box = dependabotPage();
  const pressed = [];
  for (const b of box.querySelectorAll("button")) {
    b.addEventListener("click", () => pressed.push([b.closest(".bar") ? b.textContent : "other", tickedIds(box)]));
  }
  await settle(300);
  eq(pressed, [["Done", ["o/r1", "o/r5"]]], "only the bar's Done, with the two bot pull requests ticked");
  const lookups = calls.filter((c) => /^\/repos\/o\/r\/pulls\/\d+$/.test(c.path)).map((c) => c.path);
  eq(lookups.sort(), ["/repos/o/r/pulls/1", "/repos/o/r/pulls/2", "/repos/o/r/pulls/4", "/repos/o/r/pulls/5"], "one lookup per pull request, none for the issue");
  assert(calls.every((c) => c.auth === "Bearer tok"), "sent with the token");

  box.append(document.createElement("p")); // a page change
  await settle(300);
  eq(calls.filter((c) => /\/pulls\/\d+$/.test(c.path)).length, 4, "no new lookups for the same pull requests");
});

test("dependabot done: never presses a repository group's Mark as done", async () => {
  document.getElementById("fixtures").innerHTML = "";
  // No bulk bar, only the group header button that clears the whole group.
  const box = fixture(`
    <div class="js-grouped-notifications-mark-all-read-button"><button>Mark as done</button></div>
    <ul>${notificationRow("o/r", 1, at(0), { unread: false })}</ul>`);
  let pressed = 0;
  box.querySelector("button").addEventListener("click", () => pressed++);
  await settle(1300); // noticing the row, then up to a second looking for the bar
  eq([pressed, tickedIds(box)], [0, []], "group button left alone, row unticked again");
  document.getElementById("fixtures").innerHTML = "";
});

test("dependabot done: waits while you have rows ticked", async () => {
  const box = dependabotPage({ checkedByUser: true });
  let pressed = 0;
  for (const b of box.querySelectorAll("button")) b.addEventListener("click", () => pressed++);
  await settle(300);
  eq([tickedIds(box), pressed], [["o/r2"], 0], "your selection is left as it was, nothing pressed");

  box.querySelector('input[value="o/r2"]').click(); // you untick your row
  await settle(300);
  eq(pressed, 1, "then it goes ahead");
});

test("dependabot done: does nothing on the Done view", async () => {
  const before = location.href;
  history.replaceState(null, "", "?query=is%3Adone");
  try {
    const box = dependabotPage();
    let pressed = 0;
    for (const b of box.querySelectorAll("button")) b.addEventListener("click", () => pressed++);
    await settle(300);
    eq([tickedIds(box), pressed], [[], 0], "nothing ticked or pressed");
  } finally {
    history.replaceState(null, "", before);
    document.getElementById("fixtures").innerHTML = "";
    stub.local = {};
  }
});

// ---------------------------------------------------------------- status instead of reason

const ev = {
  reviewed: (who, state, t) => ({ event: "reviewed", user: { login: who }, state, submitted_at: at(t) }),
  commented: (who, t) => ({ event: "commented", actor: { login: who }, created_at: at(t) }),
  committed: (t) => ({ event: "committed", author: { name: "Someone" }, committer: { date: at(t) } }),
  mentioned: (who, t) => ({ event: "mentioned", actor: { login: who }, created_at: at(t) }),
  assigned: (who, t) => ({ event: "assigned", actor: { login: "boss" }, assignee: { login: who }, created_at: at(t) }),
  labeled: (who, t) => ({ event: "labeled", actor: { login: who }, created_at: at(t), label: { name: "x" } }),
};
const code = (id, who, t, inReplyTo) => ({ id, in_reply_to_id: inReplyTo, user: { login: who }, created_at: at(t) });
const pr = (extra = {}) => ({ state: "open", user: { login: "alice" }, requested_reviewers: [], assignees: [], ...extra });

const teamAsk = (slug, ago) => ({ event: "review_requested", actor: { login: "x" }, requested_team: { slug }, created_at: at(ago) });

test("status: picks the most urgent label", () => {
  const status = feature("github-notifications-status").status;
  const cases = [
    ["merged wins over everything", { details: pr({ merged: true, requested_reviewers: [{ login: "me" }] }) }, "Merged"],
    ["closed issue", { isPull: false, details: { state: "closed", user: { login: "x" } } }, "Closed"],
    ["review requested", { details: pr({ requested_reviewers: [{ login: "me" }] }) }, "Review requested"],
    ["re-review requested", { details: pr({ requested_reviewers: [{ login: "me" }] }), events: [ev.reviewed("me", "commented", -50)] }, "Re-review requested"],
    ["changes requested on my PR", { details: pr({ user: { login: "me" } }), events: [ev.committed(-90), ev.reviewed("bob", "changes_requested", -10)] }, "Changes requested"],
    ["changes requested, but I pushed since", { details: pr({ user: { login: "me" } }), events: [ev.reviewed("bob", "changes_requested", -90), ev.committed(-10)] }, null],
    ["mentioned after my last action", { details: pr(), events: [ev.commented("me", -90), ev.mentioned("me", -10)] }, "Mentioned you"],
    ["mention I already answered", { details: pr(), events: [ev.mentioned("me", -90), ev.commented("me", -10)] }, "Waiting on others"],
    ["reply in the conversation", { details: pr(), events: [ev.commented("me", -90), ev.commented("bob", -10)] }, "New reply to you"],
    ["two replies in my code thread", { details: pr(), events: [ev.labeled("me", -95)], comments: [code(1, "me", -90), code(2, "bob", -20, 1), code(3, "ann", -10, 1)] }, "2 new replies to you"],
    ["assigned and not acted since", { details: pr({ assignees: [{ login: "me" }] }), events: [ev.commented("me", -90), ev.assigned("me", -10)] }, "Assigned to you"],
    ["ready to merge", { details: pr({ user: { login: "me" }, mergeable: true }), events: [ev.committed(-90), ev.reviewed("bob", "approved", -10)] }, "Ready to merge"],
    ["approved, but someone else wants changes", { details: pr({ user: { login: "me" }, mergeable: true }), events: [ev.committed(-90), ev.reviewed("ann", "changes_requested", -50), ev.committed(-40), ev.reviewed("bob", "approved", -10)] }, null],
    ["merge conflict", { details: pr({ user: { login: "me" }, mergeable: false }) }, "Merge conflict"],
    ["new commits since my review", { details: pr(), events: [ev.reviewed("me", "approved", -90), ev.committed(-20), ev.committed(-10)] }, "2 new commits"],
    ["my own commits do not count on my PR", { details: pr({ user: { login: "me" } }), events: [ev.commented("me", -90), ev.committed(-10)] }, "Waiting on others"],
    ["new comment by someone, I never commented", { details: pr(), events: [ev.reviewed("me", "commented", -90), ev.commented("bob", -10)] }, "1 new comment"],
    ["adding a label does not answer a mention", { details: pr(), events: [ev.commented("me", -90), ev.mentioned("me", -50), ev.labeled("me", -10)] }, "Mentioned you"],
    ["waiting on others", { details: pr(), events: [ev.commented("bob", -90), ev.reviewed("me", "approved", -10)] }, "Waiting on others"],
    ["draft", { details: pr({ draft: true }), events: [ev.commented("bob", -10)] }, "Draft"],
    ["nothing to say keeps GitHub's reason", { details: pr(), events: [ev.commented("bob", -10)] }, null],
    ["team review requested", { reason: "review requested", details: pr({ requested_teams: [{ slug: "t" }] }), events: [teamAsk("t", -50)] }, "Team review requested"],
    ["a mention wins over a team review request", { reason: "review requested", details: pr({ requested_teams: [{ slug: "t" }] }), events: [teamAsk("t", -50), ev.mentioned("me", -10)] }, "Mentioned you"],
    ["team requested, but not my team", { reason: "subscribed", details: pr({ requested_teams: [{ slug: "t" }] }), events: [teamAsk("t", -50)] }, null],
    ["team requested again after my review", { reason: "review requested", details: pr({ requested_teams: [{ slug: "t" }] }), events: [teamAsk("t", -90), ev.reviewed("me", "approved", -50), teamAsk("t", -10)] }, "Team review requested"],
    ["a review from before the team was asked does not count", { reason: "review requested", details: pr(), events: [ev.reviewed("bob", "approved", -90), teamAsk("t", -50)] }, null],
    ["my team was asked, someone else reviewed", { reason: "review requested", details: pr(), events: [teamAsk("t", -90), ev.reviewed("bob", "approved", -50), ev.reviewed("ann", "commented", -10)] }, "Reviewed by ann"],
  ];
  for (const [name, input, want] of cases) {
    const got = status({ me: "me", isPull: true, events: [], comments: [], ...input });
    eq(got?.label ?? null, want, name);
  }
  eq(status({ me: "me", isPull: true, events: [], details: pr({ requested_reviewers: [{ login: "me" }] }) }).kind, "danger", "red when it waits on you");
  eq(status({ me: "me", isPull: true, events: [teamAsk("t", -50)], reason: "review requested", details: pr({ requested_teams: [{ slug: "t" }] }) }).kind, "attention", "amber for a team review request");
});

test("status: replaces GitHub's reason, which stays in the tooltip", async () => {
  document.getElementById("fixtures").innerHTML = "";
  fakeGitHub({
    "/user": { body: { login: "me" } },
    "/repos/s/r/pulls/1": { body: pr({ requested_reviewers: [{ login: "me" }] }) },
    "/repos/s/r/issues/1/timeline?per_page=100": { body: [] },
    "/repos/s/r/pulls/1/comments*": { body: [] },
    "/repos/s/r/pulls/2": { body: pr() },
    "/repos/s/r/issues/2/timeline?per_page=100": { body: [ev.commented("bob", -10)] },
    "/repos/s/r/pulls/2/comments*": { body: [] },
  });
  stub.local = { githubToken: "tok" };
  await feature("github-notifications-status").run();
  const row = (num) => `<li class="notifications-list-item"><div>
    <div class="flex-md-1"><input type="checkbox" name="notification_ids[]" value="s${num}">
      <a href="https://github.com/s/r/pull/${num}">Title ${num}</a></div>
    <div class="flex-md-row-reverse"><p class="note"><relative-time datetime="${at(0)}"></relative-time></p>
      <span class="f6">subscribed</span></div></div></li>`;
  const box = fixture(`<ul>${row(1)}${row(2)}</ul>`);
  await settle(300);
  const [one, two] = box.querySelectorAll("li.notifications-list-item");
  const label = one.querySelector(".tweaks-status");
  eq([label?.textContent, label?.className], ["Review requested", "tweaks-status tweaks-status-danger"], "label shown");
  eq(label.title, "GitHub's reason: subscribed", "GitHub's reason in the tooltip");
  assert(one.querySelector("span.f6").classList.contains("tweaks-reason-hidden"), "GitHub's reason hidden");
  eq(two.querySelector(".tweaks-status"), null, "nothing to say: no label");
  assert(!two.querySelector("span.f6").classList.contains("tweaks-reason-hidden"), "and GitHub's reason stays");
  stub.local = {};
  document.getElementById("fixtures").innerHTML = "";
});

// ---------------------------------------------------------------- author column

function authorRow(num, kind = "pull", people = ["alice", "bob"]) {
  const avatars = people
    .map((p) => `<a class="avatar avatar-user" href="/${p}"><img class="avatar" alt="@${p}" src="data:," width="20" height="20"></a>`)
    .join("");
  return `<li class="notifications-list-item"><div>
    <div class="flex-md-1"><input type="checkbox" name="notification_ids[]" value="au${num}">
      <a href="https://github.com/au/r/${kind}/${num}">Title ${num}</a></div>
    <div class="flex-md-row-reverse"><p class="note"><relative-time datetime="${at(0)}"></relative-time></p>
      <div class="AvatarStack AvatarStack--two"><div class="AvatarStack-body">${avatars}</div></div>
      <span class="f6">subscribed</span></div></div></li>`;
}

test("author: without a token nothing is fetched", async () => {
  document.getElementById("fixtures").innerHTML = "";
  // Other tweaks, still on from their own tests, fetch for this row, so only
  // the page is checked here.
  fakeGitHub({ "/repos/au/r/pulls/1": { body: { user: { login: "alice" } } } });
  stub.local = {};
  await feature("github-notifications-author").run();
  const box = fixture(`<ul>${authorRow(1)}</ul>`);
  await settle(300);
  eq(box.querySelector(".tweaks-author"), null, "no author cell");
  eq(box.querySelectorAll(".AvatarStack img.avatar:not([hidden])").length, 2, "GitHub's avatars stay");
  assert(!box.querySelector(".tweaks-author-in-stack"), "nobody hidden in the stack");
  document.getElementById("fixtures").innerHTML = "";
});

test("author: its own cell between the status and GitHub's avatars", async () => {
  document.getElementById("fixtures").innerHTML = "";
  const calls = fakeGitHub({
    "/repos/au/r/pulls/1": { body: { user: { login: "Alice", avatar_url: "https://avatars.githubusercontent.com/u/1?v=4" } } },
    "/repos/au/r/issues/2": { body: { user: { login: "carol", avatar_url: "https://avatars.githubusercontent.com/u/3?v=4" } } },
  });
  // Hold the answers back, to see the cell before the author is known.
  const answer = window.fetch;
  let release;
  const held = new Promise((resolve) => (release = resolve));
  window.fetch = async (...args) => {
    await held;
    return answer(...args);
  };
  stub.local = { githubToken: "tok" };
  const box = fixture(`<ul>${authorRow(1)}${authorRow(2, "issues")}</ul>`);
  await feature("github-notifications-author").run();
  await settle();
  const [one, two] = box.querySelectorAll("li.notifications-list-item");
  const cell = one.querySelector(".tweaks-author");
  assert(cell, "the cell is there before the answer");
  assert(cell.previousElementSibling === one.querySelector(".AvatarStack"), "after the avatars in the page, so left of them on screen");
  eq(cell.offsetWidth, 44, "its width is kept free while it loads");
  eq(cell.children.length, 0, "and it is empty");

  release();
  await settle(300);
  const link = cell.querySelector("a");
  const img = cell.querySelector("img");
  eq(link?.getAttribute("href"), "https://github.com/Alice", "links to the author");
  eq([img?.alt, img?.title], ["@Alice, author", "@Alice, author"], "says who it is");
  eq(img.getAttribute("src"), "https://avatars.githubusercontent.com/u/1?v=4&s=40", "the author's avatar");
  eq(cell.offsetWidth, 44, "the same width once loaded");
  const shown = (row) => [...row.querySelectorAll(".AvatarStack img")].filter((i) => i.offsetParent).map((i) => i.alt);
  eq(shown(one), ["@bob"], "the author is left out of GitHub's avatars, matched without case");
  eq(shown(two), ["@alice", "@bob"], "an author who is not in the stack hides nobody");
  eq(two.querySelector(".tweaks-author img")?.alt, "@carol, author", "issues work too");
  // The status label, still on from its own test, asks for the same answers,
  // which are shared, so each pull request or issue is fetched once.
  const details = calls.filter((c) => ["/repos/au/r/pulls/1", "/repos/au/r/issues/2"].includes(c.path));
  eq(details.map((c) => c.auth), ["Bearer tok", "Bearer tok"], "one request per row, to GitHub's API");
  window.fetch = answer;
  stub.local = {};
  document.getElementById("fixtures").innerHTML = "";
});

// ---------------------------------------------------------------- column headings

test("columns: a heading over each column, before the first group", async () => {
  document.getElementById("fixtures").innerHTML = "";
  const box = fixture(`<div style="width: 1000px"><div class="Box js-notifications-group"><ul>
    <li class="notifications-list-item"><div style="display: flex">
      <div style="display: flex; flex: 1"><input type="checkbox" name="notification_ids[]" value="c1">
        <a class="notification-list-item-link" style="flex: 1" href="https://github.com/o/r/pull/1">Title</a>
        <ul class="tweaks-activity" style="flex: 0 0 300px"><li>bob commented</li></ul></div>
      <div class="flex-md-row-reverse" style="display: flex; flex-direction: row-reverse; width: 300px">
        <p class="note" style="margin: 0; width: 100px">yesterday</p>
        <div class="AvatarStack" style="width: 70px">x</div>
        <span class="tweaks-author" style="flex: 0 0 44px">a</span>
        <span class="tweaks-status">Waiting on others</span></div>
    </div></li></ul></div></div>`);
  feature("github-notifications-columns").run();
  await settle();
  const header = box.querySelector(".tweaks-notif-columns");
  assert(header && header.nextElementSibling === box.querySelector(".js-notifications-group"), "right before the first group");
  const spans = [...header.children];
  eq(spans.map((s) => s.textContent), ["Notification", "What's new", "Status", "Author", "People", "Updated"], "the six headings");
  const rect = (el) => el.getBoundingClientRect();
  const near = (a, b) => Math.abs(a - b) < 1;
  const q = (sel) => rect(box.querySelector(sel));
  const middle = (r) => (r.left + r.right) / 2;
  assert(near(rect(spans[0]).left, q("a.notification-list-item-link").left), "Notification lines up with the title");
  assert(near(rect(spans[1]).left, q(".tweaks-activity").left), "What's new lines up with the list");
  // The Author heading is about as wide as its cell, so Status keeps a small gap to it.
  const statusEnd = rect(spans[2]).right;
  assert(statusEnd <= q(".tweaks-author").left + 0.5 && statusEnd >= q(".tweaks-author").left - 9, "Status ends at (or just before) the author");
  assert(near(middle(rect(spans[3])), middle(q(".tweaks-author"))), "Author is centered over the author");
  assert(near(middle(rect(spans[4])), middle(q(".AvatarStack"))), "People is centered over the avatars");
  assert(near(rect(spans[5]).right, q(".flex-md-row-reverse").right), "Updated ends where the time ends");
  for (let i = 2; i < 5; i++) assert(rect(spans[i]).right <= rect(spans[i + 1]).left, `${spans[i].textContent} does not touch the next heading`);

  // A width change without new elements, as when the status hides GitHub's reason.
  // The size watcher only reports when the browser draws a frame, which the
  // headless test browser often skips, so a resize event stands in for it.
  box.querySelector(".flex-md-row-reverse").style.width = "400px";
  window.dispatchEvent(new Event("resize"));
  await settle(100);
  assert(near(rect(spans[0]).left, q("a.notification-list-item-link").left), "still over the title");
  assert(near(rect(spans[1]).left, q(".tweaks-activity").left), "What's new follows its column");
  assert(near(middle(rect(spans[4])), middle(q(".AvatarStack"))), "People follows the avatars");

  box.querySelector(".tweaks-activity").remove();
  await settle();
  assert(spans[1].hidden, "no What's new list: no heading for it");

  // Without the author column (no token), Status ends at the avatars again.
  box.querySelector(".tweaks-author").remove();
  await settle();
  assert(spans[3].hidden, "no author column: no heading for it");
  assert(near(rect(spans[2]).right, q(".AvatarStack").left), "Status ends where the avatars start");

  // A narrow avatar stack: the headings move apart instead of overlapping.
  box.querySelector(".AvatarStack").style.width = "20px";
  box.querySelector(".AvatarStack").insertAdjacentHTML("afterend", '<span class="tweaks-author" style="flex: 0 0 44px">a</span>');
  await settle();
  for (let i = 2; i < 5; i++) assert(rect(spans[i]).right <= rect(spans[i + 1]).left - 7, `${spans[i].textContent} keeps a gap to the next heading`);
  document.getElementById("fixtures").innerHTML = "";
});

// ---------------------------------------------------------------- dot on the tab icon

test("favicon: reads GitHub's header", () => {
  const has = feature("github-unread-favicon").hasUnread;
  const doc = (html) => new DOMParser().parseFromString(html, "text/html");
  const header = (label) => doc(`<a id="global-nav-notifications-button" aria-labelledby="t"></a><span id="t">${label}</span>`);
  eq(has(header("You have no unread notifications(g then n)")), false, "none unread");
  eq(has(header("You have unread notifications(g then n)")), true, "unread");
  eq(has(doc('<a class="notification-indicator"><span class="mail-status unread"></span></a>')), true, "older header");
  eq(has(doc("<p>no header</p>")), null, "unknown without a header");
});

test("favicon: a dot while unread, GitHub's icon back when read", async () => {
  document.getElementById("fixtures").innerHTML = "";
  const svg = (color) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="${color}"/></svg>`)}`;
  const link = document.createElement("link");
  link.rel = "icon";
  link.href = svg("black");
  document.head.append(link);
  const box = fixture(`<a id="global-nav-notifications-button" aria-labelledby="fav-tip"></a><span id="fav-tip">You have unread notifications</span>`);
  try {
    feature("github-unread-favicon").run();
    await settle(300);
    eq(link.href, svg("black"), "no dot on other GitHub pages");
    box.insertAdjacentHTML("beforeend", '<input type="text" id="notifications-search-input">');
    await settle(300);
    assert(link.href.startsWith("data:image/png"), "our version with the dot on the notifications page");
    box.querySelector("#fav-tip").textContent = "You have no unread notifications";
    await settle(3300);
    eq(link.href, svg("black"), "GitHub's icon back");
    link.href = svg("green"); // GitHub changes its icon, as on a pull request
    box.querySelector("#fav-tip").textContent = "You have unread notifications";
    await settle(3300);
    assert(link.href.startsWith("data:image/png"), "the dot on the new icon");
    box.querySelector("#fav-tip").textContent = "You have no unread notifications";
    await settle(3300);
    eq(link.href, svg("green"), "the new icon back, not the old one");
    box.querySelector("#fav-tip").textContent = "You have unread notifications";
    await settle(3300);
    assert(link.href.startsWith("data:image/png"), "dot again");
    box.querySelector("#notifications-search-input").remove(); // GitHub moves to another page
    await settle(3300);
    eq(link.href, svg("green"), "GitHub's icon back when you leave the notifications page");
  } finally {
    link.remove();
    document.getElementById("fixtures").innerHTML = "";
  }
});

// ---------------------------------------------------------------- sort by priority

test("priority sort: a menu choice that puts what needs you first", async () => {
  document.getElementById("fixtures").innerHTML = "";
  localStorage.removeItem("tweaks-notifications-sort");
  const choice = (label, checked) => `<li class="ActionListItem" role="none"><form role="none" onsubmit="return false">
    <button type="submit" role="menuitemradio" aria-checked="${checked}" class="ActionListContent">
    <span class="ActionListItem-visual"></span><span class="ActionListItem-label">${label}</span></button></form></li>`;
  const row = (id, kind) => `<li class="notifications-list-item" id="p${id}"><input type="checkbox" name="notification_ids[]" value="p${id}">
    ${kind ? `<span class="tweaks-status tweaks-status-${kind}">x</span>` : ""}</li>`;
  const group = (rows) => `<div class="Box js-notifications-group"><ul>${rows}</ul></div>`;
  const box = fixture(`<div class="notification-sort-by"><button><span class="Button-label"><span class="color-fg-muted">Sort by:</span> <span>Newest to oldest</span></span></button>
    <div popover="auto"><ul role="menu">${choice("Newest to oldest", true)}${choice("Oldest to newest", false)}</ul></div></div>
    <div class="js-navigation-container js-active-navigation-container">
      ${group(row(1, "muted") + row(2, "") + row(3, "attention"))}
      ${group(row(4, "muted") + row(5, "danger") + row(6, "danger"))}
    </div>`);
  feature("github-notifications-priority-sort").run();
  await settle();
  const ids = () => [...box.querySelectorAll(".js-notifications-group")].map((g) => [...g.querySelectorAll("li")].map((li) => li.id.slice(1)).join(""));
  const item = box.querySelector(".tweaks-sort-priority");
  assert(item, "Priority is in GitHub's menu");
  eq(ids(), ["123", "456"], "GitHub's order until it is picked");

  item.click();
  await settle();
  eq(ids(), ["564", "321"], "red first, grey last, and the group with red on top");
  eq([...box.querySelectorAll("[role=menuitemradio]")].map((b) => b.getAttribute("aria-checked")), ["false", "false", "true"], "Priority checked");
  eq(box.querySelector(".Button-label > span:not(.color-fg-muted)").textContent, "Priority", "the button says so");

  // A label that loads later moves its row.
  box.querySelector("#p2").insertAdjacentHTML("beforeend", '<span class="tweaks-status tweaks-status-danger">x</span>');
  await settle();
  eq(ids(), ["231", "564"], "re-sorted when a label arrives; both groups now hold red, so GitHub's group order");

  box.querySelectorAll("[role=menuitemradio]")[0].click();
  await settle();
  eq(ids(), ["123", "456"], "GitHub's own order back");
  eq(localStorage.getItem("tweaks-notifications-sort"), null, "and remembered off");
  eq(box.querySelector(".Button-label > span:not(.color-fg-muted)").textContent, "Newest to oldest", "label back");
  document.getElementById("fixtures").innerHTML = "";
});

// ---------------------------------------------------------------- hotkeys

test("hotkeys: arrows move, Space ticks, Enter opens, d m r press GitHub's buttons, u undoes", async () => {
  document.getElementById("fixtures").innerHTML = "";
  const box = fixture(`<div class="bar">
      <div class="js-notification-bulk-action"><button>Done</button></div>
      <div class="js-notification-bulk-action"><button>Unsubscribe</button></div>
      <div class="js-notification-bulk-action"><button>Mark as read</button></div>
      <div class="js-notification-bulk-action"><button>Mark as unread</button></div></div>
    <ul>${notification(1, "One", "octicon-git-pull-request")}${notification(2, "Two", "octicon-git-pull-request")}${notification(3, "Three", "octicon-git-pull-request")}</ul>
    <input type="text" id="hotkey-typing">`);
  const pressed = [];
  // Each row: unread, a link, and GitHub's own hidden forms.
  for (const li of box.querySelectorAll("li")) {
    const id = li.querySelector("input").value;
    li.classList.add("notification-unread");
    const link = document.createElement("a");
    link.setAttribute("href", `https://github.com/hotkeys/test/pull/${id}`);
    link.addEventListener("click", (e) => {
      e.preventDefault();
      pressed.push(["open", [id]]);
    });
    li.append(link);
    for (const path of ["archive", "unarchive", "unsubscribe", "subscribe"]) {
      const form = document.createElement("form");
      form.setAttribute("action", `/notifications/beta/${path}`);
      form.innerHTML = "<button type=button></button>";
      form.querySelector("button").addEventListener("click", () => {
        pressed.push([path, [id]]);
        // Like GitHub: done hides the row, move to inbox shows it again.
        if (path === "archive" || path === "unsubscribe") setTimeout(() => (li.style.display = "none"), 30);
        if (path === "unarchive") setTimeout(() => (li.style.display = ""), 30);
      });
      li.append(form);
    }
  }
  for (const b of box.querySelectorAll(".bar button")) {
    b.addEventListener("click", () => {
      const ticked = [...box.querySelectorAll("li input:checked")].map((i) => i.value);
      pressed.push([b.textContent, ticked]);
      for (const id of ticked) {
        const li = box.querySelector(`li input[value="${id}"]`).closest("li");
        const read = b.textContent === "Mark as read";
        setTimeout(() => {
          li.classList.toggle("notification-unread", !read);
          li.classList.toggle("notification-read", read);
        }, 30);
      }
    });
  }
  feature("github-notifications-hotkeys").run();
  const key = (k, opts = {}, target = document.body) => target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...opts }));
  const focusedId = () => box.querySelector("li.tweaks-hotkey-focus input")?.value ?? null;
  const tickedIds = () => [...box.querySelectorAll("li input:checked")].map((i) => i.value);

  key("ArrowDown");
  eq(focusedId(), "1", "first Down highlights the first row");
  key("ArrowDown");
  key("ArrowDown");
  key("ArrowDown");
  eq(focusedId(), "3", "stops at the last row");
  key("ArrowUp");
  eq(focusedId(), "2", "Up goes back");

  key("Enter");
  eq(pressed, [["open", ["2"]]], "Enter opens the highlighted row");

  key(" ");
  eq(tickedIds(), ["2"], "Space ticks it");
  key(" ");
  eq(tickedIds(), [], "and Space again unticks it");

  key("r");
  await settle(400);
  eq(pressed.at(-1), ["Mark as read", ["2"]], "r on an unread row presses Mark as read with only that row ticked");
  eq(tickedIds(), [], "and it is unticked again");
  eq(focusedId(), "2", "the highlight stays on a row that stays");
  key("r");
  await settle(400);
  eq(pressed.at(-1), ["Mark as unread", ["2"]], "r on a read row marks it unread");
  key("u");
  await settle(400);
  eq(pressed.at(-1), ["Mark as read", ["2"]], "u undoes it");
  eq(tickedIds(), [], "nothing left ticked");

  key("d");
  await settle(600);
  eq(pressed.at(-1), ["archive", ["2"]], "d presses the row's own Done button");
  eq(focusedId(), "3", "the highlight moves to the row that took its place");
  key("u");
  await settle(600);
  eq(pressed.at(-1), ["unarchive", ["2"]], "u moves it back to the inbox");
  eq(focusedId(), "2", "and highlights it again");

  key("m");
  await settle(600);
  eq(pressed.at(-1), ["unsubscribe", ["2"]], "m presses the row's own Unsubscribe button");
  key("u");
  await settle(600);
  eq(pressed.slice(-2), [["subscribe", ["2"]], ["unarchive", ["2"]]], "u subscribes again and moves it back");

  const count = pressed.length;
  key("u");
  key("d", { metaKey: true });
  key("m", {}, box.querySelector("#hotkey-typing"));
  await settle(300);
  eq(pressed.length, count, "nothing with nothing to undo, with Cmd held, or while typing");

  box.querySelector("li.tweaks-hotkey-focus").style.display = "none"; // the search hides it
  key("d");
  await settle(300);
  eq(pressed.length, count, "nothing for a highlighted row that the search hid");
  box.querySelector("li.tweaks-hotkey-focus").style.display = "";

  key("Escape");
  eq(focusedId(), null, "Esc removes the highlight");
  document.getElementById("fixtures").innerHTML = "";
});

// ---------------------------------------------------------------- load new notifications automatically

test("auto refresh: loads new notifications into the list without a reload", async () => {
  document.getElementById("fixtures").innerHTML = "";
  const page = (rows, notice) => `
    <div class="notification-recent-alerts">${notice ? '<a href="#reload">2 new notifications</a>' : ""}</div>
    <nav class="js-notification-inboxes">Inbox ${rows.length}</nav>
    <div class="js-navigation-container js-active-navigation-container"><ul>
      ${rows.map((r) => notification(r, `Item ${r}`, "octicon-git-pull-request")).join("")}</ul></div>
    <input type="text" id="typing">`;
  const realFetch = window.fetch;
  const realTitle = document.title;
  const fetched = [];
  window.fetch = async (url) => {
    fetched.push(String(url));
    return { ok: true, text: async () => `<html><head><title>3 Notifications</title></head><body>${page([3, 2, 1], false)}</body></html>` };
  };
  const box = fixture(page([2, 1], false));
  const bar = document.createElement("div");
  bar.className = "tweaks-test-bar"; // like the search bar, which sits in the list container
  box.querySelector(".js-navigation-container").prepend(bar);
  let reloads = 0;
  const rowIds = () => [...box.querySelectorAll(".js-navigation-container li input")].map((b) => b.value);
  const showNotice = () => {
    const a = document.createElement("a");
    a.href = "#reload";
    a.textContent = "2 new notifications";
    a.addEventListener("click", (e) => {
      e.preventDefault();
      reloads++;
    });
    box.querySelector(".notification-recent-alerts").append(a);
  };
  try {
    feature("github-notifications-auto-refresh").run();

    // A ticked row: it waits.
    const row = box.querySelector(".js-navigation-container li input");
    row.click();
    showNotice();
    await settle();
    eq([fetched.length, rowIds()], [0, ["2", "1"]], "waits while a row is ticked");

    // Untick: within a few seconds it loads the page and swaps the list.
    row.click();
    await settle(3300);
    eq(fetched, [location.href], "fetched this page once");
    eq(rowIds(), ["3", "2", "1"], "the new notification is in the list");
    assert(box.querySelector(".js-navigation-container").firstElementChild === bar, "our own bar is kept, at the top");
    eq(box.querySelector(".notification-recent-alerts a"), null, "the notice is gone");
    eq(box.querySelector(".js-notification-inboxes").textContent, "Inbox 3", "sidebar counts updated");
    eq(document.title, "3 Notifications", "title updated");
    eq(reloads, 0, "GitHub's notice was never clicked, so no page reload");

    // Typing in a field: it waits, also past the 30 second gap.
    box.querySelector("#typing").focus();
    showNotice();
    await settle(31000);
    eq(fetched.length, 1, "waits while you type");
    box.querySelector("#typing").blur();
    await settle(3300);
    eq(fetched.length, 2, "then loads again");
  } finally {
    window.fetch = realFetch;
    document.title = realTitle;
    document.getElementById("fixtures").innerHTML = "";
  }
});

// ---------------------------------------------------------------- line count in pull request lists

test("pull size: without a token nothing is fetched", async () => {
  document.getElementById("fixtures").innerHTML = "";
  const calls = fakeGitHub({});
  stub.local = {};
  await feature("github-pulls-size").run();
  const box = fixture(`<ul><li><h3><a data-testid="listitem-title-link" href="https://github.com/ps/r/pull/1">One</a></h3></li></ul>`);
  await settle();
  eq(box.querySelector(".tweaks-pr-size"), null, "no badge");
  eq(calls.filter((c) => c.path.startsWith("/repos/ps/")).length, 0, "nothing fetched");
  document.getElementById("fixtures").innerHTML = "";
});

test("pull size: added and removed lines after each title, in every kind of list", async () => {
  document.getElementById("fixtures").innerHTML = "";
  const calls = fakeGitHub({
    "/repos/ps/r/pulls/1": { body: { additions: 1200, deletions: 30, changed_files: 4 } },
    "/repos/ps/r/pulls/2": { body: { additions: 5, deletions: 0, changed_files: 1 } },
    "/repos/ps/r/pulls/4": { body: { additions: 7, deletions: 2, changed_files: 2 } },
  });
  stub.local = { githubToken: "tok" };
  const box = fixture(`<ul>
    <li><h3><a data-testid="listitem-title-link" href="https://github.com/ps/r/pull/1">One</a></h3></li>
    <li><h3><a data-testid="listitem-title-link" href="https://github.com/ps/r/issues/3">An issue</a></h3></li>
  </ul>
  <div class="js-issue-row"><a id="issue_2_link" class="Link--primary js-navigation-open" href="/ps/r/pull/2">Two</a></div>
  <ul><li><h3><a class="mr-2" href="https://github.com/ps/r/pull/4">Four, in the inbox</a></h3></li></ul>`);
  await feature("github-pulls-size").run();
  await settle(300);
  const badges = [...box.querySelectorAll(".tweaks-pr-size")];
  eq(badges.map((b) => b.textContent), ["+1,200−30", "+5−0", "+7−2"], "a count for each pull request, none for the issue");
  eq(badges[0].title, "1200 lines added and 30 removed in 4 files", "tooltip");
  eq(badges[1].title, "5 lines added and 0 removed in 1 file", "one file");
  assert(badges[0].previousElementSibling.textContent === "One", "right after the title");

  // A change of the page does not add a second badge or ask again.
  box.append(document.createElement("p"));
  await settle(300);
  eq(box.querySelectorAll(".tweaks-pr-size").length, 3, "still one badge per pull request");
  eq(calls.filter((c) => c.path === "/repos/ps/r/pulls/1").length, 1, "fetched once");
  stub.local = {};
  document.getElementById("fixtures").innerHTML = "";
});

test("pull size: a failed request leaves an empty badge, and is not asked again and again", async () => {
  document.getElementById("fixtures").innerHTML = "";
  const calls = fakeGitHub({ "/repos/ps/r/pulls/9": { status: 403 } });
  stub.local = { githubToken: "tok" };
  const box = fixture(`<h3><a data-testid="listitem-title-link" href="https://github.com/ps/r/pull/9">Nine</a></h3>`);
  await feature("github-pulls-size").run();
  await settle(300);
  box.append(document.createElement("p"));
  await settle(300);
  eq([...box.querySelectorAll(".tweaks-pr-size")].map((b) => b.textContent), [""], "one empty badge");
  // Every running copy of the tweak (one per test) asks once.
  const asked = calls.filter((c) => c.path === "/repos/ps/r/pulls/9").length;
  box.append(document.createElement("p"));
  await settle(300);
  eq(calls.filter((c) => c.path === "/repos/ps/r/pulls/9").length, asked, "not asked again");
  stub.local = {};
  document.getElementById("fixtures").innerHTML = "";
});

// ---------------------------------------------------------------- quick picks in the assignee picker

// A picker like GitHub's: a dialog with a search box that shows at most
// `limit` of `everyone` matching what is typed. Clicking a person toggles
// whether they are assigned; `clicked` lists who was clicked.
function assigneePicker(title, everyone, { assigned = [], limit = 3 } = {}) {
  const box = fixture(`<div role="dialog" aria-labelledby="pick-title-${title.length}">
    <h2 id="pick-title-${title.length}">${title}</h2>
    <div data-component="FilteredActionList.Header"><input type="text" aria-label="Filter"></div>
    <ul role="listbox"></ul></div>`);
  const input = box.querySelector("input");
  const list = box.querySelector('[role="listbox"]');
  const clicked = [];
  const chosen = new Set(assigned);
  const render = () => {
    const shown = everyone.filter((login) => login.toLowerCase().includes(input.value.toLowerCase())).slice(0, limit);
    list.replaceChildren(
      ...shown.map((login) => {
        const li = document.createElement("li");
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", String(chosen.has(login)));
        li.innerHTML = `<span><img src="data:," alt=""></span><span><span class="label">${login}</span></span>`;
        li.addEventListener("click", () => {
          clicked.push(login);
          if (chosen.has(login)) chosen.delete(login);
          else chosen.add(login);
          render();
        });
        return li;
      })
    );
  };
  // GitHub searches a little later, as its answer comes from the server.
  input.addEventListener("input", () => setTimeout(render, 50));
  render();
  return { box, input, list, clicked, chosen };
}

// The quick picks as "Label: login login Label: login".
const quickRow = (box) =>
  [...(box.querySelector(".tweaks-quick-picks")?.children ?? [])].map((el) => el.textContent).join(" ");

function typeInto(input, value) {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

const QUICK_ROUTES = {
  "/user": { body: { login: "me" } },
  "/repos/aq/r/pulls/4": { body: { user: { login: "Alice", type: "User" } } },
  "/repos/aq/r/pulls/4/commits?per_page=100": {
    body: [{ author: { login: "Alice" } }, { author: { login: "carol" } }, { author: { login: "renovate[bot]", type: "Bot" } }],
  },
  "/repos/aq/r/pulls?state=closed&sort=updated&direction=desc&per_page=50": {
    body: [
      { merged_at: "2026-12-01T00:00:00Z", user: { login: "erin" } },
      { merged_at: null, user: { login: "never-merged" } },
      { merged_at: "2026-12-03T00:00:00Z", user: { login: "me" } },
      { merged_at: "2026-12-02T00:00:00Z", user: { login: "dave" } },
      { merged_at: "2026-11-01T00:00:00Z", user: { login: "frank" } },
    ],
  },
  "/repos/aq/r/issues/6": { body: { user: { login: "me" } } },
  "/repos/aq/big/pulls/7": { body: { user: { login: "Alice", type: "User" } } },
  "/repos/aq/big/pulls/7/commits?per_page=100": {
    body: [{ author: { login: "old-timer" } }],
    link: '<https://api.github.com/repos/aq/big/pulls/7/commits?per_page=100&page=3>; rel="last"',
  },
  "/repos/aq/big/pulls/7/commits?per_page=100&page=3": { body: [{ author: { login: "newest" } }] },
};

test("assignee quick: author, me and recent people under the search box", async () => {
  document.getElementById("fixtures").innerHTML = "";
  const calls = fakeGitHub(QUICK_ROUTES);
  stub.local = { githubToken: "tok" };
  const quick = feature("github-pulls-assignee-quick");
  quick.pagePath = () => "/aq/r/pull/4";
  await quick.run();
  await settle();
  eq(calls.filter((c) => c.path.startsWith("/repos/aq/")).length, 0, "nothing loaded before a picker opens");

  const { box, input } = assigneePicker("Assign up to 10 people to this pull request", ["Alice", "bob", "me"]);
  const reviewers = assigneePicker("Request up to 15 reviewers", ["Alice"]);
  await settle(300);
  eq(
    quickRow(box),
    "Author: Alice Me: me Recent: carol dave erin",
    "committers first, then merged authors by merge time, without bots, me and the author"
  );
  assert(box.querySelector(".tweaks-quick-picks").previousElementSibling.matches('[data-component="FilteredActionList.Header"]'), "right under the search box");
  eq(box.querySelector(".tweaks-quick-pick img")?.getAttribute("src"), "https://github.com/Alice.png?size=32", "with the avatar");
  eq(reviewers.box.querySelector(".tweaks-quick-picks"), null, "other pickers are left alone");

  typeInto(input, "Da");
  await settle(300);
  eq(quickRow(box), "Recent: dave", "follows what is typed");
  typeInto(input, "zed");
  await settle(300);
  eq(box.querySelector(".tweaks-quick-picks").children.length, 0, "empty, and so hidden, when nobody matches");
  eq(calls.filter((c) => c.path === "/repos/aq/r/pulls/4/commits?per_page=100").length, 1, "loaded once");
  stub.local = {};
  quick.pagePath = () => location.pathname;
  document.getElementById("fixtures").innerHTML = "";
});

test("assignee quick: author and me swap, others are only added", async () => {
  document.getElementById("fixtures").innerHTML = "";
  fakeGitHub(QUICK_ROUTES);
  stub.local = { githubToken: "tok" };
  const quick = feature("github-pulls-assignee-quick");
  quick.pagePath = () => "/aq/r/pull/4";
  await quick.run();
  // You are assigned, and the author is not among GitHub's first results.
  const { box, input, clicked, chosen } = assigneePicker(
    "Assign up to 10 people to this pull request",
    ["bob", "dave", "me", "zoe", "Alice", "carol"],
    { assigned: ["me"] }
  );
  await settle(300);
  const button = (login) => {
    const found = [...box.querySelectorAll(".tweaks-quick-pick")].find((b) => b.textContent === login);
    if (!found) throw new Error(`no button for ${login} in "${quickRow(box)}"`);
    return found;
  };

  button("Alice").click();
  await settle(700);
  eq(clicked, ["Alice", "me"], "the author is assigned and you are unassigned");
  eq([...chosen], ["Alice"], "the pull request is the author's now");
  eq(input.value, "", "the search box is emptied again");

  button("me").click();
  await settle(700);
  eq([...chosen].sort(), ["me"], "and back again");

  clicked.length = 0;
  button("carol").click();
  await settle(700);
  eq([...chosen].sort(), ["carol", "me"], "a recent person is added, nobody removed");
  button("carol").click();
  await settle(700);
  eq(clicked, ["carol"], "someone already assigned is not clicked again");

  // Two quick clicks: the second waits its turn instead of changing the
  // search the first one waits for.
  clicked.length = 0;
  const [dave, erin] = [button("dave"), button("erin")];
  dave.click();
  erin.click();
  eq(box.querySelector(".tweaks-quick-picks").getAttribute("aria-busy"), "true", "the row is busy");
  await settle(700);
  eq(clicked, ["dave"], "only the first pick ran");
  assert(!box.querySelector(".tweaks-quick-picks").hasAttribute("aria-busy"), "and the row is free again");
  stub.local = {};
  quick.pagePath = () => location.pathname;
  document.getElementById("fixtures").innerHTML = "";
});

test("assignee quick: on your own issue only Me, and without answers the picker stays as it is", async () => {
  document.getElementById("fixtures").innerHTML = "";
  fakeGitHub(QUICK_ROUTES);
  stub.local = { githubToken: "tok" };
  const quick = feature("github-pulls-assignee-quick");
  quick.pagePath = () => "/aq/r/issues/6";
  await quick.run();
  let picker = assigneePicker("Assign up to 10 people to this issue", ["me"]);
  await settle(300);
  eq(quickRow(picker.box), "Me: me Recent: dave erin frank", "no author swap on your own item");
  document.getElementById("fixtures").innerHTML = "";

  // A pull request of more than 100 commits: its newest commits are on the last page.
  quick.pagePath = () => "/aq/big/pull/7";
  await quick.run();
  picker = assigneePicker("Assign up to 10 people to this pull request", ["me"]);
  await settle(300);
  assert(quickRow(picker.box).startsWith("Author: Alice Me: me Recent: newest"), `the newest committer, got "${quickRow(picker.box)}"`);
  assert(!quickRow(picker.box).includes("old-timer"), "not the oldest");
  document.getElementById("fixtures").innerHTML = "";

  fakeGitHub({});
  quick.pagePath = () => "/aq/other/pull/1";
  await quick.run();
  picker = assigneePicker("Assign up to 10 people to this pull request", ["bob"]);
  await settle(300);
  eq(picker.box.querySelector(".tweaks-quick-picks")?.children.length ?? 0, 0, "nothing to show");
  stub.local = {};
  quick.pagePath = () => location.pathname;
  document.getElementById("fixtures").innerHTML = "";
});

// ---------------------------------------------------------------- runner

(async () => {
  const out = document.getElementById("results");
  let failed = 0;
  for (const { name, fn } of tests) {
    try {
      await fn();
      out.textContent += `ok   ${name}\n`;
    } catch (err) {
      failed++;
      out.textContent += `FAIL ${name}\n    ${err.message}\n`;
    }
  }
  out.textContent += failed ? `\n${failed} of ${tests.length} FAILED\n` : `\nALL PASSED (${tests.length})\n`;
  document.title = failed ? "FAIL" : "PASS";
})();
